import type { OpenAIToolDefinition, ToolCall } from "@kickstart/core";

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export interface ChatCompletionOptions {
  temperature?: number;
  maxTokens?: number;
  responseFormat?: { type: string };
  deployment?: string;
  tools?: OpenAIToolDefinition[];
}

export interface ChatCompletionResult {
  content: string;
  finishReason: string;
  toolCalls?: ToolCall[];
}

export interface CodexCompletionOptions {
  instructions?: string;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface CodexCompletionResult {
  content: string;
  responseId: string;
  status: string;
}

export type ProviderKind = "azure-openai" | "azure-foundry" | "azure-serverless" | "openai-compatible";

export interface LLMConfig {
  kind?: ProviderKind;
  endpoint: string;
  apiKey: string;
  /**
   * Azure OpenAI: deployment name (required).
   * AI Foundry unified: model name for routing (required).
   * AI Foundry serverless: ignored (endpoint is per-model).
   */
  chatDeployment?: string;
  /**
   * Falls back to chatDeployment. Only Azure OpenAI supports the
   * Responses API; other providers use Chat Completions fallback.
   */
  codexDeployment?: string;
  inspireDeployment?: string;
}

export interface LLMProvider {
  readonly kind: ProviderKind;
  getModelName(): string;

  chatCompletion(
    messages: ChatMessage[],
    options?: ChatCompletionOptions,
  ): Promise<ChatCompletionResult>;

  chatCompletionStream(
    messages: ChatMessage[],
    options?: ChatCompletionOptions,
  ): AsyncGenerator<string>;

  /**
   * Code generation. Uses Responses API on Azure OpenAI,
   * Chat Completions fallback on other providers.
   */
  codexCompletion(
    input: ChatMessage[],
    options?: CodexCompletionOptions,
  ): Promise<CodexCompletionResult>;

  codexCompletionStream(
    input: ChatMessage[],
    options?: CodexCompletionOptions,
  ): AsyncGenerator<string>;
}
