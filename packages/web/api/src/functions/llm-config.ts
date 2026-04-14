import { app } from "@azure/functions";
import type { HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { createProvider, storeUserConfig } from "../lib/openai-client.js";
import type { LLMConfig } from "../lib/openai-client.js";
import { safeErrorResponse } from "../lib/error-response.js";

interface LLMConfigRequest {
  endpoint: string;
  apiKey: string;
  chatDeployment?: string;
  codexDeployment?: string;
  model?: string;
}

app.http("llm-config", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "llm-config",
  handler: async (
    request: HttpRequest,
    context: InvocationContext,
  ): Promise<HttpResponseInit> => {
    try {
      const body = (await request.json()) as LLMConfigRequest;

      if (!body.endpoint?.trim()) {
        return { status: 400, jsonBody: { error: "endpoint is required" } };
      }
      if (!body.apiKey?.trim()) {
        return { status: 400, jsonBody: { error: "apiKey is required" } };
      }

      const config: LLMConfig = {
        endpoint: body.endpoint.trim(),
        apiKey: body.apiKey.trim(),
        chatDeployment: body.chatDeployment?.trim() || body.model?.trim() || "",
        codexDeployment: body.codexDeployment?.trim() || "",
      };

      let provider;
      try {
        provider = createProvider(config);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { status: 400, jsonBody: { error: msg } };
      }

      try {
        await provider.chatCompletion(
          [{ role: "user", content: "test" }],
          { maxTokens: 1, temperature: 0 },
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          status: 422,
          jsonBody: {
            error: "Connection test failed. Check your endpoint, API key, and deployment name.",
            detail: msg,
          },
        };
      }

      const configId = crypto.randomUUID();
      storeUserConfig(configId, config);

      return {
        status: 200,
        jsonBody: {
          configId,
          provider: provider.kind,
          model: provider.getModelName(),
        },
      };
    } catch (err) {
      return safeErrorResponse(err, context, "LLM config error");
    }
  },
});
