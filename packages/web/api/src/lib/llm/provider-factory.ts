import type { LLMConfig, LLMProvider, ProviderKind } from "./types.js";
import { AzureOpenAIProvider } from "./azure-openai.js";
import { AzureFoundryProvider } from "./azure-foundry.js";
import { AzureServerlessProvider } from "./azure-serverless.js";
import { OpenAICompatibleProvider } from "./openai-compatible.js";

export function detectProviderKind(endpoint: string): ProviderKind {
  if (endpoint.includes(".openai.azure.com")) return "azure-openai";
  if (endpoint.includes(".services.ai.azure.com")) return "azure-foundry";
  if (endpoint.includes(".inference.ai.azure.com")) return "azure-serverless";
  return "openai-compatible";
}

export function createProvider(config: LLMConfig): LLMProvider {
  const kind = config.kind ?? detectProviderKind(config.endpoint);

  switch (kind) {
    case "azure-openai":
      return new AzureOpenAIProvider(config);
    case "azure-foundry":
      return new AzureFoundryProvider(config);
    case "azure-serverless":
      return new AzureServerlessProvider(config);
    case "openai-compatible":
      return new OpenAICompatibleProvider(config);
    default:
      throw new Error(`Unknown provider kind: ${kind as string}`);
  }
}

/**
 * Build an LLMConfig from the server environment variables.
 * Returns null if required vars are missing (demo mode).
 */
export function configFromEnv(): LLMConfig | null {
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const apiKey = process.env.AZURE_OPENAI_API_KEY;
  const fallback = process.env.AZURE_OPENAI_DEPLOYMENT;

  const chatDeployment = process.env.AZURE_OPENAI_CHAT_DEPLOYMENT ?? fallback;
  const codexDeployment = process.env.AZURE_OPENAI_CODEX_DEPLOYMENT ?? fallback;
  const inspireDeployment = process.env.AZURE_OPENAI_INSPIRE_DEPLOYMENT;

  if (!endpoint || !apiKey || (!chatDeployment && !codexDeployment)) {
    return null;
  }

  return {
    endpoint: endpoint.replace(/\/+$/, ""),
    apiKey,
    chatDeployment: chatDeployment ?? "",
    codexDeployment: codexDeployment ?? "",
    inspireDeployment: inspireDeployment ?? undefined,
  };
}
