import type {
  ChatCompletionOptions,
  ChatCompletionResult,
  ChatMessage,
  CodexCompletionOptions,
  CodexCompletionResult,
  LLMConfig,
  LLMProvider,
} from "./types.js";

const CHAT_API_VERSION = "2024-12-01-preview";
const RESPONSES_API_VERSION = "2025-03-01-preview";

export class AzureOpenAIProvider implements LLMProvider {
  readonly kind = "azure-openai" as const;

  constructor(private readonly config: LLMConfig) {}

  getModelName(): string {
    return this.config.chatDeployment ?? "";
  }

  async chatCompletion(
    messages: ChatMessage[],
    options: ChatCompletionOptions = {},
  ): Promise<ChatCompletionResult> {
    const deployment = options.deployment || this.config.chatDeployment;
    if (!deployment) {
      throw new Error(
        "No chat deployment configured. Set AZURE_OPENAI_CHAT_DEPLOYMENT or AZURE_OPENAI_DEPLOYMENT.",
      );
    }

    const url = `${this.getEndpoint()}/openai/deployments/${deployment}/chat/completions?api-version=${CHAT_API_VERSION}`;

    const body: Record<string, unknown> = {
      messages,
      max_completion_tokens: options.maxTokens ?? 2048,
      stream: false,
    };
    if (options.temperature !== undefined) body.temperature = options.temperature;
    if (options.responseFormat) body.response_format = options.responseFormat;
    if (options.tools?.length) body.tools = options.tools;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": this.config.apiKey,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Azure OpenAI Chat error (${response.status}): ${text}`);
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
    const deployment = options.deployment || this.config.chatDeployment;
    if (!deployment) {
      throw new Error(
        "No chat deployment configured. Set AZURE_OPENAI_CHAT_DEPLOYMENT or AZURE_OPENAI_DEPLOYMENT.",
      );
    }

    const url = `${this.getEndpoint()}/openai/deployments/${deployment}/chat/completions?api-version=${CHAT_API_VERSION}`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": this.config.apiKey,
      },
      body: JSON.stringify({
        messages,
        ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
        ...(options.responseFormat ? { response_format: options.responseFormat } : {}),
        max_completion_tokens: options.maxTokens ?? 2048,
        stream: true,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Azure OpenAI Chat error (${response.status}): ${text}`);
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
    const deployment = this.getCodexDeployment();

    const url = `${this.getEndpoint()}/openai/deployments/${deployment}/responses?api-version=${RESPONSES_API_VERSION}`;

    const body: Record<string, unknown> = {
      input: input.filter((m) => m.role !== "system"),
      stream: false,
    };
    if (options.instructions) {
      body.instructions = options.instructions;
    } else {
      const systemMsg = input.find((m) => m.role === "system");
      if (systemMsg) body.instructions = systemMsg.content;
    }
    if (options.temperature !== undefined) body.temperature = options.temperature;
    if (options.maxOutputTokens !== undefined) body.max_output_tokens = options.maxOutputTokens;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": this.config.apiKey,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Azure OpenAI Codex error (${response.status}): ${text}`);
    }

    const data = (await response.json()) as {
      id: string;
      status: string;
      output: Array<{
        type: string;
        content?: Array<{ type: string; text: string }>;
      }>;
    };

    const textParts = data.output
      .filter((o) => o.type === "message" && o.content)
      .flatMap((o) => o.content!.filter((c) => c.type === "output_text").map((c) => c.text));

    return {
      content: textParts.join(""),
      responseId: data.id,
      status: data.status,
    };
  }

  async *codexCompletionStream(
    input: ChatMessage[],
    options: CodexCompletionOptions = {},
  ): AsyncGenerator<string> {
    const deployment = this.getCodexDeployment();

    const url = `${this.getEndpoint()}/openai/deployments/${deployment}/responses?api-version=${RESPONSES_API_VERSION}`;

    const body: Record<string, unknown> = {
      input: input.filter((m) => m.role !== "system"),
      stream: true,
    };
    if (options.instructions) {
      body.instructions = options.instructions;
    } else {
      const systemMsg = input.find((m) => m.role === "system");
      if (systemMsg) body.instructions = systemMsg.content;
    }
    if (options.temperature !== undefined) body.temperature = options.temperature;
    if (options.maxOutputTokens !== undefined) body.max_output_tokens = options.maxOutputTokens;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": this.config.apiKey,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Azure OpenAI Codex error (${response.status}): ${text}`);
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
              type?: string;
              delta?: string;
            };
            if (parsed.type === "response.output_text.delta" && parsed.delta) {
              yield parsed.delta;
            }
          } catch {
            // skip malformed SSE lines
          }
        }
      }
    }
  }

  private getEndpoint(): string {
    return this.config.endpoint.replace(/\/+$/, "");
  }

  private getCodexDeployment(): string {
    const deployment = this.config.codexDeployment || this.config.chatDeployment;
    if (!deployment) {
      throw new Error(
        "No codex deployment configured. Set AZURE_OPENAI_CODEX_DEPLOYMENT or AZURE_OPENAI_DEPLOYMENT.",
      );
    }
    return deployment;
  }
}
