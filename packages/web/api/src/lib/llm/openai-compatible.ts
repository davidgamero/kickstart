import type {
  ChatCompletionOptions,
  ChatCompletionResult,
  ChatMessage,
  CodexCompletionOptions,
  CodexCompletionResult,
  LLMConfig,
  LLMProvider,
} from "./types.js";

export class OpenAICompatibleProvider implements LLMProvider {
  readonly kind = "openai-compatible" as const;

  constructor(private readonly config: LLMConfig) {}

  getModelName(): string {
    return this.config.chatDeployment ?? "";
  }

  async chatCompletion(
    messages: ChatMessage[],
    options: ChatCompletionOptions = {},
  ): Promise<ChatCompletionResult> {
    const model = options.deployment || this.config.chatDeployment;
    if (!model) {
      throw new Error("No model configured. Set AZURE_OPENAI_DEPLOYMENT.");
    }

    const body: Record<string, unknown> = {
      model,
      messages,
      max_completion_tokens: options.maxTokens ?? 2048,
      stream: false,
    };
    if (options.temperature !== undefined) body.temperature = options.temperature;
    if (options.responseFormat) body.response_format = options.responseFormat;
    if (options.tools?.length) body.tools = options.tools;

    const response = await fetch(this.getChatUrl(), {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`OpenAI-compatible Chat error (${response.status}): ${text}`);
    }

    const data = (await response.json()) as {
      choices: Array<{
        message: { content: string | null; tool_calls?: ChatCompletionResult["toolCalls"] };
        finish_reason: string;
      }>;
    };

    const choice = data.choices[0];
    return {
      content: choice.message.content ?? "",
      finishReason: choice.finish_reason,
      toolCalls: choice.message.tool_calls,
    };
  }

  async *chatCompletionStream(
    messages: ChatMessage[],
    options: ChatCompletionOptions = {},
  ): AsyncGenerator<string> {
    const model = options.deployment || this.config.chatDeployment;
    if (!model) {
      throw new Error("No model configured. Set AZURE_OPENAI_DEPLOYMENT.");
    }

    const response = await fetch(this.getChatUrl(), {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({
        model,
        messages,
        ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
        ...(options.responseFormat ? { response_format: options.responseFormat } : {}),
        ...(options.tools?.length ? { tools: options.tools } : {}),
        max_completion_tokens: options.maxTokens ?? 2048,
        stream: true,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`OpenAI-compatible Chat error (${response.status}): ${text}`);
    }

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop()!;

      for (const line of lines) {
        if (line.startsWith("data: ") && line !== "data: [DONE]") {
          try {
            const parsed = JSON.parse(line.slice(6)) as {
              choices?: Array<{ delta?: { content?: string } }>;
            };
            const content = parsed.choices?.[0]?.delta?.content;
            if (content) yield content;
          } catch {
            // skip malformed SSE lines
          }
        }
      }
    }
  }

  async codexCompletion(
    input: ChatMessage[],
    options: CodexCompletionOptions = {},
  ): Promise<CodexCompletionResult> {
    const messages = this.codexFallbackMessages(input, options);
    const result = await this.chatCompletion(messages, {
      temperature: options.temperature,
      maxTokens: options.maxOutputTokens,
    });

    return {
      content: result.content,
      responseId: "openai-chat-fallback",
      status: "completed",
    };
  }

  async *codexCompletionStream(
    input: ChatMessage[],
    options: CodexCompletionOptions = {},
  ): AsyncGenerator<string> {
    const messages = this.codexFallbackMessages(input, options);
    yield* this.chatCompletionStream(messages, {
      temperature: options.temperature,
      maxTokens: options.maxOutputTokens,
    });
  }

  private getEndpoint(): string {
    return this.config.endpoint.replace(/\/+$/, "");
  }

  private getChatUrl(): string {
    const base = this.getEndpoint();
    if (base.endsWith("/v1")) {
      return `${base}/chat/completions`;
    }
    return `${base}/v1/chat/completions`;
  }

  private getHeaders(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.config.apiKey}`,
    };
  }

  private codexFallbackMessages(
    input: ChatMessage[],
    options: CodexCompletionOptions,
  ): ChatMessage[] {
    const nonSystem = input.filter((m) => m.role !== "system");
    if (!options.instructions) return nonSystem;
    return [{ role: "system", content: options.instructions }, ...nonSystem];
  }
}
