/**
 * @module @kickstart/api/functions/action
 *
 * POST /api/action — A2UI action processing endpoint.
 *
 * Receives action events from the frontend (fired by A2UI components),
 * routes them by type, and returns updated state.
 *
 * Action routing:
 * - reply    → Translate action to natural language, re-prompt LLM
 * - navigate → Update phase intent, re-prompt LLM framed as navigation
 * - api      → Stubbed — returns not_implemented until APIConnector (B-11) ships
 *
 * Per decision F17: ALL action types re-prompt the LLM. The LLM stays
 * in full control of state transitions.
 */

import { app } from "@azure/functions";
import type { HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import {
  getPhaseDefinition,
  getPhaseOrder,
  processResponse,
  transition,
  buildSystemPrompt,
  resolveSkills,
  defaultKitRegistry,
} from "@kickstart/core";
import type { Phase, PhaseItem, ConversationState, Action } from "@kickstart/core";
import type { A2UIMessage } from "@kickstart/core";
import { getSession, addMessage } from "../lib/session-store.js";
import { chatCompletion, resolveProvider } from "../lib/openai-client.js";
import type { LLMProvider } from "../lib/openai-client.js";
import { checkRateLimit, rateLimitResponse } from "../lib/rate-limiter.js";
import { safeErrorResponse } from "../lib/error-response.js";

// ---------------------------------------------------------------------------
// Request / response types
// ---------------------------------------------------------------------------

/** Action object from A2UI — mirrors A2uiClientAction shape. */
interface A2UIAction {
  /** Action name — may carry routing prefix (navigate:, nav:, api:). */
  name: string;
  /** Free-form context payload from the component. */
  context?: Record<string, unknown>;
}

interface ActionRequest {
  sessionId: string;
  action: A2UIAction;
  /** Optional caller-supplied context (current phase, extra state). */
  context?: {
    phase?: string;
    [key: string]: unknown;
  };
  /** Optional per-user LLM config ID. */
  configId?: string;
}

interface ActionResponse {
  success: boolean;
  /** Human-readable LLM reply (reply / navigate actions). */
  message?: string;
  /** Current phase after processing. */
  phase?: string;
  /** A2UI messages from the LLM response. */
  a2uiMessages?: A2UIMessage[];
  /** Populated for api actions — status info. */
  status?: string;
  /** Model used for the completion (informational). */
  model?: string;
}

// ---------------------------------------------------------------------------
// Routing helpers (mirrors useActionDispatch prefix logic)
// ---------------------------------------------------------------------------

type ActionCategory = "reply" | "navigate" | "api";

const PREFIX_MAP: Array<[string, ActionCategory]> = [
  ["navigate:", "navigate"],
  ["nav:", "navigate"],
  ["api:", "api"],
];

function categorize(actionName: string): ActionCategory {
  for (const [prefix, category] of PREFIX_MAP) {
    if (actionName.startsWith(prefix)) return category;
  }
  return "reply";
}

function stripPrefix(name: string): string {
  return name.replace(/^(navigate:|nav:|api:)/, "");
}

/**
 * Translate an A2UI action into a natural language string for the LLM.
 * Mirrors actionToMessage() in useActionDispatch — keep in sync.
 */
function actionToMessage(action: A2UIAction): string {
  const cleanName = stripPrefix(action.name);

  const contextParts: string[] = [];
  if (action.context && typeof action.context === "object") {
    for (const [key, value] of Object.entries(action.context)) {
      if (value !== undefined && value !== null && value !== "") {
        contextParts.push(`${key}: ${String(value)}`);
      }
    }
  }

  return contextParts.length > 0
    ? `[Action: ${cleanName}] ${contextParts.join(", ")}`
    : `[Action: ${cleanName}]`;
}

// ---------------------------------------------------------------------------
// Phase advancement
// ---------------------------------------------------------------------------

const VALID_PHASES = new Set<string>(getPhaseOrder());

function advanceToPhase(state: ConversationState, target: Phase): ConversationState {
  const order = getPhaseOrder();
  const targetIdx = order.indexOf(target);
  const currentIdx = order.indexOf(state.currentPhase);
  if (targetIdx <= currentIdx) return state;

  let next = state;
  while (order.indexOf(next.currentPhase) < targetIdx && !next.isComplete) {
    next = transition(next, { type: "ADVANCE" });
  }
  return next;
}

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
// LLM call helper — shared by reply + navigate
// ---------------------------------------------------------------------------

async function callLLM(
  sessionId: string,
  userMessage: string,
  engineState: { currentPhase: string },
  context: InvocationContext,
  provider: LLMProvider,
): Promise<{ message: string; a2uiMessages: A2UIMessage[]; phase: string; model: string }> {
  addMessage(sessionId, "user", userMessage);

  const session = getSession(sessionId);
  if (!session) throw new Error("Session disappeared during LLM call");

  // Rebuild system prompt for the current phase (session stores the
  // original Discover prompt — we need the phase-accurate one).
  const currentPhase = engineState.currentPhase as Phase;
  const resolvedSkills = resolveSkills(currentPhase, defaultKitRegistry.getAll());
  const freshSystemPrompt = buildSystemPrompt({
    phase: currentPhase,
    appDefinition: session.state.appDefinition,
    kitPrompts: resolvedSkills.prompts,
  });

  const messages = session.state.messages.map((m, idx) => ({
    role: m.role as "system" | "user" | "assistant",
    content: idx === 0 && m.role === "system" ? freshSystemPrompt : m.content,
  }));

  // Build phase indicator A2UI message
  const phases: PhaseItem[] = getPhaseOrder().map((phase) => ({
    id: phase,
    label: getPhaseDefinition(phase as Phase).label,
    status:
      session.engineState.phaseStatus[phase as Phase] === "active"
        ? ("active" as const)
        : session.engineState.phaseStatus[phase as Phase] === "complete"
          ? ("complete" as const)
          : ("pending" as const),
  }));

  const phaseA2ui: A2UIMessage[] = [
    {
      type: "createSurface",
      surfaceId: "phase-indicator",
      component: "ConversationPhase",
      phases,
      currentPhase: engineState.currentPhase,
    } as unknown as A2UIMessage,
  ];

  const result = await chatCompletion(messages, {
    responseFormat: { type: "json_object" },
  }, provider);

  const processed = processResponse(result.content);
  addMessage(sessionId, "assistant", processed.message);

  // Advance phase if LLM emitted a navigate action
  const llmNav = extractNavigateAction(processed.actions);
  if (llmNav && llmNav !== engineState.currentPhase) {
    const advanced = advanceToPhase(engineState as ConversationState, llmNav);
    Object.assign(engineState, advanced);
    context.log(`[action] LLM navigate action → phase ${engineState.currentPhase}`);
  }

  context.log(`[action] LLM response for session ${sessionId}, phase=${engineState.currentPhase}`);

  return {
    message: processed.message,
    a2uiMessages: [...phaseA2ui, ...processed.a2uiMessages],
    phase: engineState.currentPhase,
    model: provider.getModelName(),
  };
}

// ---------------------------------------------------------------------------
// Azure Function registration
// ---------------------------------------------------------------------------

app.http("action", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "action",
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
      // --- Parse & validate request ---
      let body: ActionRequest;
      try {
        body = (await request.json()) as ActionRequest;
      } catch {
        return {
          status: 400,
          jsonBody: { error: "Invalid JSON body" },
        };
      }

      if (!body.sessionId?.trim()) {
        return { status: 400, jsonBody: { error: "sessionId is required" } };
      }

       if (!body.action?.name?.trim()) {
         return { status: 400, jsonBody: { error: "action.name is required" } };
       }

       // --- Resolve provider (with 503 fallback) ---
       const provider = resolveProvider(body.configId);
       if (!provider) {
         return {
           status: 503,
           jsonBody: { error: "No LLM configured. Provide a configId or set server environment variables." },
         };
       }

       // --- Resolve session ---
      const session = getSession(body.sessionId);
      if (!session) {
        return {
          status: 404,
          jsonBody: { error: `Session not found: ${body.sessionId}` },
        };
      }

      const { engineState } = session;
      const category = categorize(body.action.name);

      context.log(
        `[action] session=${body.sessionId} action="${body.action.name}" category=${category}`,
      );

      // --- Route by action category ---

      if (category === "api") {
        // Stubbed until APIConnector (B-11) ships
        const response: ActionResponse = {
          success: false,
          status: "not_implemented",
          message: "API actions require APIConnector (B-11)",
          phase: engineState.currentPhase,
        };
        return { status: 200, jsonBody: response };
      }

      if (category === "navigate") {
        const targetPhase = stripPrefix(body.action.name);

        // Advance engine state so the LLM gets the correct phase prompt
        if (VALID_PHASES.has(targetPhase)) {
          const advanced = advanceToPhase(engineState, targetPhase as Phase);
          Object.assign(engineState, advanced);
          session.state.currentPhase = engineState.currentPhase;
          context.log(`[action] Phase advanced to ${engineState.currentPhase}`);
        }

        const baseMessage = actionToMessage(body.action);
        const navMessage = `${baseMessage} — User is requesting to navigate to the "${targetPhase}" phase. Please acknowledge and guide them accordingly.`;

        const llmResult = await callLLM(
          body.sessionId,
          navMessage,
          engineState,
          context,
          provider,
        );

        const response: ActionResponse = {
          success: true,
          message: llmResult.message,
          phase: llmResult.phase,
          a2uiMessages: llmResult.a2uiMessages,
          model: llmResult.model,
        };
        return { status: 200, jsonBody: response };
      }

      // Default: reply — translate to message and re-prompt LLM
      const userMessage = actionToMessage(body.action);
      const llmResult = await callLLM(
        body.sessionId,
        userMessage,
        engineState,
        context,
        provider,
      );

      const response: ActionResponse = {
        success: true,
        message: llmResult.message,
        phase: llmResult.phase,
        a2uiMessages: llmResult.a2uiMessages,
        model: llmResult.model,
      };
      return { status: 200, jsonBody: response };
    } catch (err) {
      return safeErrorResponse(err, context, "[action] error");
    }
  },
});
