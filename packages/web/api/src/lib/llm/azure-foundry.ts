import type {
  ChatCompletionOptions,
  ChatCompletionResult,
  ChatMessage,
  CodexCompletionOptions,
  CodexCompletionResult,
  LLMConfig,
  LLMProvider,
} from "./types.js";

export class AzureFoundryProvider implements LLMProvider {
  readonly kind = "azure-foundry" as const;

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
      throw new Error(
        "No chat model configured. Set chatDeployment for Azure AI Foundry provider.",
      );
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

    const response = await fetch(this.getChatCompletionsUrl(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": this.config.apiKey,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Azure AI Foundry Chat error (${response.status}): ${text}`);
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
      throw new Error(
        "No chat model configured. Set chatDeployment for Azure AI Foundry provider.",
      );
    }

    const response = await fetch(this.getChatCompletionsUrl(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": this.config.apiKey,
      },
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
      throw new Error(`Azure AI Foundry Chat error (${response.status}): ${text}`);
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
          }
        }
      }
    }
  }

  async codexCompletion(
    input: ChatMessage[],
    options: CodexCompletionOptions = {},
  ): Promise<CodexCompletionResult> {
    const result = await this.chatCompletion(this.getCodexFallbackMessages(input, options), {
      temperature: options.temperature,
      maxTokens: options.maxOutputTokens,
    });

    return {
      content: result.content,
      responseId: "foundry-chat-fallback",
      status: "completed",
    };
  }

  async *codexCompletionStream(
    input: ChatMessage[],
    options: CodexCompletionOptions = {},
  ): AsyncGenerator<string> {
    const messages = this.getCodexFallbackMessages(input, options);
    yield* this.chatCompletionStream(messages, {
      temperature: options.temperature,
      maxTokens: options.maxOutputTokens,
    });
  }

  private getEndpoint(): string {
    return this.config.endpoint.replace(/\/+$/, "").replace(/\/models$/, "");
  }

  private getChatCompletionsUrl(): string {
    return `${this.getEndpoint()}/models/chat/completions`;
  }

  private getCodexFallbackMessages(
    input: ChatMessage[],
    options: CodexCompletionOptions,
  ): ChatMessage[] {
    const nonSystemMessages = input.filter((message) => message.role !== "system");
    if (!options.instructions) {
      return nonSystemMessages;
    }
    return [
      {
        role: "system",
        content: options.instructions,
      },
      ...nonSystemMessages,
    ];
  }
}
