import type {
  ChatCompletionOptions,
  ChatCompletionResult,
  ChatMessage,
  CodexCompletionOptions,
  CodexCompletionResult,
  LLMConfig,
  LLMProvider,
} from "./types.js";

export class AzureServerlessProvider implements LLMProvider {
  readonly kind = "azure-serverless" as const;

  private readonly endpoint: string;
  private readonly apiKey: string;

  constructor(private readonly config: LLMConfig) {
    this.endpoint = config.endpoint.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
  }

  getModelName(): string {
    try {
      const host = new URL(this.endpoint).hostname;
      const [firstLabel] = host.split(".");
      if (!firstLabel) return this.config.chatDeployment ?? "serverless";

      const parts = firstLabel.split("-");
      const last = parts[parts.length - 1];
      if (parts.length > 1 && /^[a-z]{5}$/i.test(last)) {
        return parts.slice(0, -1).join("-");
      }

      return firstLabel;
    } catch {
      return this.config.chatDeployment ?? "serverless";
    }
  }

  async chatCompletion(
    messages: ChatMessage[],
    options: ChatCompletionOptions = {},
  ): Promise<ChatCompletionResult> {
    const response = await fetch(this.getChatCompletionsUrl(), {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(this.buildChatBody(messages, options, false)),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Azure Serverless Chat error (${response.status}): ${text}`);
    }

    const data = (await response.json()) as {
      choices: Array<{
        message: { content: string | null; tool_calls?: ChatCompletionResult["toolCalls"] };
        finish_reason: string | null;
      }>;
    };

    const choice = data.choices?.[0];
    return {
      content: choice?.message?.content ?? "",
      finishReason: choice?.finish_reason ?? "stop",
      toolCalls: choice?.message?.tool_calls,
    };
  }

  async *chatCompletionStream(
    messages: ChatMessage[],
    options: ChatCompletionOptions = {},
  ): AsyncGenerator<string> {
    const response = await fetch(this.getChatCompletionsUrl(), {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(this.buildChatBody(messages, options, true)),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Azure Serverless Chat error (${response.status}): ${text}`);
    }

    const reader = response.body?.getReader();
    if (!reader) return;

    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith("data: ") || line === "data: [DONE]") continue;

        try {
          const parsed = JSON.parse(line.slice(6)) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const content = parsed.choices?.[0]?.delta?.content;
          if (content) yield content;
        } catch {
          // no-op
        }
      }
    }
  }

  async codexCompletion(
    input: ChatMessage[],
    options: CodexCompletionOptions = {},
  ): Promise<CodexCompletionResult> {
    const messages = this.buildCodexMessages(input, options.instructions);
    const chat = await this.chatCompletion(messages, {
      temperature: options.temperature,
      maxTokens: options.maxOutputTokens,
    });

    return {
      content: chat.content,
      responseId: "serverless-chat-fallback",
      status: "completed",
    };
  }

  async *codexCompletionStream(
    input: ChatMessage[],
    options: CodexCompletionOptions = {},
  ): AsyncGenerator<string> {
    const messages = this.buildCodexMessages(input, options.instructions);
    yield* this.chatCompletionStream(messages, {
      temperature: options.temperature,
      maxTokens: options.maxOutputTokens,
    });
  }

  private getChatCompletionsUrl(): string {
    return `${this.endpoint}/v1/chat/completions`;
  }

  private getHeaders(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.apiKey}`,
    };
  }

  private buildChatBody(
    messages: ChatMessage[],
    options: ChatCompletionOptions,
    stream: boolean,
  ): Record<string, unknown> {
    const body: Record<string, unknown> = {
      messages,
      stream,
      max_completion_tokens: options.maxTokens ?? 2048,
    };

    if (options.temperature !== undefined) body.temperature = options.temperature;
    if (options.responseFormat) body.response_format = options.responseFormat;
    if (options.tools?.length) body.tools = options.tools;

    return body;
  }

  private buildCodexMessages(
    input: ChatMessage[],
    instructions?: string,
  ): ChatMessage[] {
    if (!instructions) return input;
    return [
      { role: "system", content: instructions },
      ...input.filter((m) => m.role !== "system"),
    ];
  }
}
