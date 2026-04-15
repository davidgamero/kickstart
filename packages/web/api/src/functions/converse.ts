/**
 * @module @kickstart/api/functions/converse
 *
 * POST /api/converse — Main LLM proxy endpoint for the web surface.
 *
 * Accepts a user message, manages session state, calls Azure OpenAI with
 * response_format: json_object, and returns the response as typed SSE events.
 * The LLM outputs a JSON envelope: { message, a2ui, actions }.
 */

import { app } from "@azure/functions";
import type { HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import {
  Phase,
  getPhaseDefinition,
  getPhaseOrder,
  processResponse,
  defaultRegistry,
  buildSystemPrompt,
  resolveSkills,
  defaultKitRegistry,
  InMemoryArtifactStore,
  transition,
} from "@kickstart/core";
import type { ToolContext, ConversationState, Action } from "@kickstart/core";
import { getSession, createSession, addMessage } from "../lib/session-store.js";
import { chatCompletion, chatCompletionWithTools, resolveProvider } from "../lib/openai-client.js";
import { checkContentSafety } from "../lib/content-safety.js";
import { checkRateLimit, rateLimitResponse } from "../lib/rate-limiter.js";
import { safeErrorResponse, safeStreamError } from "../lib/error-response.js";
import { chatCompletionWithAutoContinue, isTruncated } from "../lib/auto-continue.js";
import { sanitizeToolOutput } from "../lib/sanitize-tool-output.js";

interface ConverseRequest {
  sessionId?: string;
  message: string;
  configId?: string;
  targetPhase?: string;
}

interface ConverseResponse {
  sessionId: string;
  phase: string;
  message: string;
  model?: string;
  a2ui?: object[];
}

// ---------------------------------------------------------------------------
// Phase transition detection
// ---------------------------------------------------------------------------

const VALID_PHASES = new Set<string>(getPhaseOrder());

/**
 * Detect a navigation intent in the user message.
 * The client sends synthesised prompts like:
 *   "User is ready to move to design. Continue the conversation."
 * We also accept an explicit `targetPhase` field in the request body.
 */
function detectTargetPhase(message: string, explicit?: string): Phase | undefined {
  if (explicit && VALID_PHASES.has(explicit)) return explicit as Phase;

  const match = message.match(/move to (\w+)/i);
  if (match) {
    const candidate = match[1].toLowerCase();
    if (VALID_PHASES.has(candidate)) return candidate as Phase;
  }
  return undefined;
}

/**
 * Advance engine state to the target phase.
 * Uses sequential ADVANCE transitions so phaseStatus stays consistent.
 * Returns the (possibly mutated) engine state — callers must persist it.
 */
function advanceToPhase(state: ConversationState, target: Phase): ConversationState {
  const order = getPhaseOrder();
  const targetIdx = order.indexOf(target);
  const currentIdx = order.indexOf(state.currentPhase);

  if (targetIdx <= currentIdx) return state; // Already at or past target

  let next = state;
  while (order.indexOf(next.currentPhase) < targetIdx && !next.isComplete) {
    next = transition(next, { type: "ADVANCE" });
  }
  return next;
}

/**
 * Extract a navigate target from the LLM's actions array.
 * Returns the first valid navigate action's phase, or undefined.
 */
function extractNavigateAction(actions: Action[]): Phase | undefined {
  for (const action of actions) {
    if (action.type === "navigate" && typeof action.phase === "string") {
      const candidate = (action.phase as string).toLowerCase();
      if (VALID_PHASES.has(candidate)) return candidate as Phase;
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------

app.http("converse", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "converse",
  handler: async (
    request: HttpRequest,
    context: InvocationContext,
  ): Promise<HttpResponseInit> => {
    // Rate limit check
    const rateCheck = checkRateLimit(request);
    if (!rateCheck.allowed) {
      return rateLimitResponse(rateCheck.retryAfterMs!);
    }

    try {
      const body = (await request.json()) as ConverseRequest;

      if (!body.message?.trim()) {
        return { status: 400, jsonBody: { error: "message is required" } };
      }

      // Content safety pre-flight check
      const safetyResult = await checkContentSafety(body.message);
      if (!safetyResult.safe) {
        return { status: 400, jsonBody: { error: safetyResult.error } };
      }

      // Resolve LLM provider based on configId
      const provider = resolveProvider(body.configId);
      if (!provider) {
        return { status: 503, jsonBody: { error: "No LLM configured. Provide a configId or set server environment variables." } };
      }

      // Get or create session
      let session = body.sessionId
        ? getSession(body.sessionId)
        : undefined;
      if (!session) {
        session = createSession();
      }

      const { state, engineState } = session;

      // Add user message to history
      addMessage(state.sessionId, "user", body.message);

      // Detect phase navigation intent and advance engine state before
      // building the system prompt so the LLM gets the correct phase context.
      const targetPhase = detectTargetPhase(body.message, body.targetPhase);
      if (targetPhase && targetPhase !== engineState.currentPhase) {
        const advanced = advanceToPhase(engineState, targetPhase);
        Object.assign(engineState, advanced);
        session.state.currentPhase = engineState.currentPhase;
        context.log(`[converse] Phase advanced to ${engineState.currentPhase}`);
      }

      const currentPhase = engineState.currentPhase as Phase;
      const resolvedSkills = resolveSkills(currentPhase, defaultKitRegistry.getAll());
      const freshSystemPrompt = buildSystemPrompt({
        phase: currentPhase,
        appDefinition: state.appDefinition,
        kitPrompts: resolvedSkills.prompts,
      });

      // Build messages array for OpenAI, replacing the stored system prompt
      // with the freshly resolved one (phase + kit skills).
      const messages: import("../lib/openai-client.js").ChatMessage[] = state.messages.map((m, idx) => ({
        role: m.role as "system" | "user" | "assistant",
        content: idx === 0 && m.role === "system" ? freshSystemPrompt : m.content,
      }));

      // Check if client wants SSE streaming
      const wantsStream = request.headers
        .get("accept")
        ?.includes("text/event-stream");

      // Create a session-scoped ToolContext for artifact isolation
      const toolContext: ToolContext = {
        artifactStore: new InMemoryArtifactStore(),
      };

      if (wantsStream) {
        return handleStreaming(messages, state.sessionId, engineState, context, toolContext, provider);
      }

      // Non-streaming: call OpenAI with JSON object format + tool support
      const toolDefs = defaultRegistry.toOpenAIFormat();
      const result = await chatCompletionWithTools(
        messages,
        {
          responseFormat: { type: "json_object" },
          tools: toolDefs,
        },
        async (name, args) => {
          const tool = defaultRegistry.get(name);
          if (!tool) throw new Error(`Unknown tool: ${name}`);
          if (tool.requireApproval) {
            return { error: `Tool "${name}" requires user approval before execution.`, requiresApproval: true };
          }
          return tool.execute(args, toolContext);
        },
        5,
        provider,
      );

      // Auto-continue: if the response was truncated, request continuation
      let finalContent = result.content;
      if (isTruncated(result)) {
        const continueMessages: import("../lib/openai-client.js").ChatMessage[] = [
          ...messages,
          { role: "assistant", content: result.content },
        ];
        const continued = await chatCompletionWithAutoContinue(
          continueMessages,
          { responseFormat: { type: "json_object" } },
          { continuationPrompt: "Your previous response was cut off mid-JSON. Continue the JSON output exactly where you left off — do not repeat any content." },
          provider,
        );
        finalContent = result.content + continued.content;
      }

      // Parse the JSON envelope
      const processed = processResponse(finalContent);

      // Check LLM response for navigate actions and advance phase for next turn
      const llmNavigate = extractNavigateAction(processed.actions);
      if (llmNavigate && llmNavigate !== engineState.currentPhase) {
        const advanced = advanceToPhase(engineState, llmNavigate);
        Object.assign(engineState, advanced);
        session.state.currentPhase = engineState.currentPhase;
        context.log(`[converse] LLM navigate action → phase ${engineState.currentPhase}`);
      }

      addMessage(state.sessionId, "assistant", processed.message);

      const responseBody: ConverseResponse = {
        sessionId: state.sessionId,
        phase: engineState.currentPhase,
        message: processed.message,
        model: provider.getModelName(),
        a2ui: processed.a2uiV09Messages,
      };

      return { status: 200, jsonBody: responseBody };
    } catch (err) {
      return safeErrorResponse(err, context, "Converse error");
    }
  },
});

/** Handle SSE streaming response with typed events. */
function handleStreaming(
  messages: import("../lib/openai-client.js").ChatMessage[],
  sessionId: string,
  engineState: { currentPhase: string },
  context: InvocationContext,
  toolContext: ToolContext,
  provider: import("../lib/openai-client.js").LLMProvider,
): HttpResponseInit {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        // Resolve any tool calls first (non-streaming rounds), then stream final response
        const toolDefs = defaultRegistry.toOpenAIFormat();
        let workingMessages = [...messages];
        let toolRoundsComplete = false;

        // Run tool resolution rounds (non-streaming)
        for (let round = 0; round < 5 && !toolRoundsComplete; round++) {
          const probe = await chatCompletion(workingMessages, {
            responseFormat: { type: "json_object" },
            tools: toolDefs,
          }, provider);

          if (probe.finishReason !== "tool_calls" || !probe.toolCalls?.length) {
            // Auto-continue: if truncated, keep requesting until complete
            let fullContent = probe.content;
            if (isTruncated(probe)) {
              const contMessages = [...workingMessages, { role: "assistant" as const, content: probe.content }];
              const contResult = await chatCompletionWithAutoContinue(
                contMessages,
                { responseFormat: { type: "json_object" } },
                { continuationPrompt: "Your previous response was cut off mid-JSON. Continue the JSON output exactly where you left off — do not repeat any content." },
                provider,
              );
              fullContent = probe.content + contResult.content;
            }

            // No more tool calls — stream the final content
            const chunks = fullContent.match(/.{1,50}/g) ?? [fullContent];
            for (const chunk of chunks) {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ delta: chunk })}\n\n`),
              );
            }

            const processed = processResponse(fullContent);
            addMessage(sessionId, "assistant", processed.message);

            // Advance phase if LLM emitted a navigate action
            const llmNav = extractNavigateAction(processed.actions);
            if (llmNav && llmNav !== engineState.currentPhase) {
              const advanced = advanceToPhase(
                engineState as ConversationState,
                llmNav,
              );
              Object.assign(engineState, advanced);
              context.log(`[converse/stream] LLM navigate action → phase ${engineState.currentPhase}`);
            }

            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ content: processed.message })}\n\n`,
              ),
            );

            if (processed.a2uiV09Messages.length > 0) {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ a2ui: processed.a2uiV09Messages })}\n\n`,
                ),
              );
            }

            const phaseDef = getPhaseDefinition(engineState.currentPhase as import("@kickstart/core").Phase);
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  sessionId,
                  phase: engineState.currentPhase,
                  phaseLabel: phaseDef.label,
                  model: provider.getModelName(),
                })}\n\n`,
              ),
            );

            toolRoundsComplete = true;
            break;
          }

          // Emit tool execution status to client
          for (const tc of probe.toolCalls) {
            controller.enqueue(
              encoder.encode(
                `event: tool_call\ndata: ${JSON.stringify({ name: tc.function.name })}\n\n`,
              ),
            );
          }

          // Append assistant tool-call message
          workingMessages.push({
            role: "assistant",
            content: null,
            tool_calls: probe.toolCalls,
          });

          // Execute tools and append sanitized results
          for (const tc of probe.toolCalls) {
            let toolResult: unknown;
            try {
              const tool = defaultRegistry.get(tc.function.name);
              if (!tool) throw new Error(`Unknown tool: ${tc.function.name}`);
              if (tool.requireApproval) {
                toolResult = { error: `Tool "${tc.function.name}" requires user approval before execution.`, requiresApproval: true };
              } else {
                const args = JSON.parse(tc.function.arguments) as Record<string, unknown>;
                toolResult = await tool.execute(args, toolContext);
              }
            } catch (err) {
              toolResult = { error: err instanceof Error ? err.message : String(err) };
            }

            const sanitized = sanitizeToolOutput(toolResult);

            controller.enqueue(
              encoder.encode(
                `event: tool_result\ndata: ${JSON.stringify({ name: tc.function.name, result: sanitized })}\n\n`,
              ),
            );

            workingMessages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: sanitized,
            });
          }
        }

        controller.close();
      } catch (err) {
        const safeMsg = safeStreamError(err, context, "Stream error");
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ error: safeMsg })}\n\n`),
        );
        controller.close();
      }
    },
  });

  return {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    },
    body: stream,
  };
}
