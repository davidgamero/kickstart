import type {
  ChatMessage,
  ChatCompletionOptions,
  ChatCompletionResult,
  CodexCompletionOptions,
  CodexCompletionResult,
  LLMConfig,
  LLMProvider,
} from "./types.js";
import { createProvider, configFromEnv } from "./provider-factory.js";
import { sanitizeToolOutput } from "../sanitize-tool-output.js";

export type {
  ChatMessage,
  ChatCompletionOptions,
  ChatCompletionResult,
  CodexCompletionOptions,
  CodexCompletionResult,
  LLMConfig,
  LLMProvider,
};
export { createProvider, configFromEnv } from "./provider-factory.js";
export type { ProviderKind } from "./types.js";

const CONFIG_TTL_MS = 60 * 60 * 1000; // 1 hour

interface StoredConfig {
  config: LLMConfig;
  createdAt: number;
}

const userConfigs = new Map<string, StoredConfig>();

const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of userConfigs) {
    if (now - entry.createdAt > CONFIG_TTL_MS * 2) {
      userConfigs.delete(id);
    }
  }
}, 5 * 60_000);
cleanupInterval.unref();

export function storeUserConfig(configId: string, config: LLMConfig): void {
  userConfigs.set(configId, { config, createdAt: Date.now() });
}

export function getUserConfig(configId: string): LLMConfig | null {
  const entry = userConfigs.get(configId);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > CONFIG_TTL_MS) {
    userConfigs.delete(configId);
    return null;
  }
  return entry.config;
}

/**
 * Resolve an LLMProvider for a request. Priority:
 *   1. User-provided configId (per-session)
 *   2. Server env vars (operator config)
 *   3. null (demo mode)
 */
export function resolveProvider(configId?: string): LLMProvider | null {
  if (configId) {
    const userCfg = getUserConfig(configId);
    if (userCfg) return createProvider(userCfg);
  }

  const envCfg = configFromEnv();
  if (envCfg) return createProvider(envCfg);

  return null;
}

let _serverProvider: LLMProvider | null | undefined;

function getServerProvider(): LLMProvider {
  if (_serverProvider === undefined) {
    const envCfg = configFromEnv();
    _serverProvider = envCfg ? createProvider(envCfg) : null;
  }
  if (!_serverProvider) {
    throw new Error(
      "Missing LLM configuration. Set AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_API_KEY, " +
      "and at least one deployment/model name (AZURE_OPENAI_DEPLOYMENT). " +
      "Works with Azure OpenAI, Azure AI Foundry, or any OpenAI-compatible endpoint (LiteLLM, Ollama, etc.).",
    );
  }
  return _serverProvider;
}

export function isConfigured(): boolean {
  return configFromEnv() !== null;
}

export function getChatDeploymentName(): string {
  return (
    process.env.AZURE_OPENAI_CHAT_DEPLOYMENT ??
    process.env.AZURE_OPENAI_DEPLOYMENT ??
    "unknown"
  );
}

export function getInspireDeploymentName(): string {
  return (
    process.env.AZURE_OPENAI_INSPIRE_DEPLOYMENT ??
    process.env.AZURE_OPENAI_CHAT_DEPLOYMENT ??
    process.env.AZURE_OPENAI_DEPLOYMENT ??
    ""
  );
}

export async function chatCompletion(
  messages: ChatMessage[],
  options: ChatCompletionOptions = {},
  explicitProvider?: LLMProvider,
): Promise<ChatCompletionResult> {
  return (explicitProvider ?? getServerProvider()).chatCompletion(messages, options);
}

export async function* chatCompletionStream(
  messages: ChatMessage[],
  options: ChatCompletionOptions = {},
): AsyncGenerator<string> {
  yield* getServerProvider().chatCompletionStream(messages, options);
}

export async function chatCompletionWithTools(
  messages: ChatMessage[],
  options: ChatCompletionOptions,
  executeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>,
  maxToolRounds = 5,
  explicitProvider?: LLMProvider,
): Promise<ChatCompletionResult> {
  const provider = explicitProvider ?? getServerProvider();
  const workingMessages: ChatMessage[] = [...messages];

  for (let round = 0; round < maxToolRounds; round++) {
    const result = await provider.chatCompletion(workingMessages, options);

    if (result.finishReason !== "tool_calls" || !result.toolCalls?.length) {
      return result;
    }

    workingMessages.push({
      role: "assistant",
      content: null,
      tool_calls: result.toolCalls,
    });

    for (const toolCall of result.toolCalls) {
      let toolResult: unknown;
      try {
        const args = JSON.parse(toolCall.function.arguments) as Record<string, unknown>;
        toolResult = await executeTool(toolCall.function.name, args);
      } catch (err) {
        toolResult = { error: err instanceof Error ? err.message : String(err) };
      }

      workingMessages.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: sanitizeToolOutput(toolResult),
      });
    }
  }

  return provider.chatCompletion(workingMessages, { ...options, tools: undefined });
}

export async function codexCompletion(
  input: ChatMessage[],
  options: CodexCompletionOptions = {},
): Promise<CodexCompletionResult> {
  return getServerProvider().codexCompletion(input, options);
}

export async function* codexCompletionStream(
  input: ChatMessage[],
  options: CodexCompletionOptions = {},
): AsyncGenerator<string> {
  yield* getServerProvider().codexCompletionStream(input, options);
}
