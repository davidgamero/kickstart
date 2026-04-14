/**
 * Backwards-compatible re-export layer.
 *
 * All consumers import from this file. The actual implementation now
 * lives in ./llm/ with multi-provider support. This file preserves
 * the existing import paths so no consumer files need to change.
 */

export type {
  ChatMessage,
  ChatCompletionOptions,
  ChatCompletionResult,
  CodexCompletionOptions,
  CodexCompletionResult,
  LLMConfig,
  LLMProvider,
  ProviderKind,
} from "./llm/index.js";

export {
  chatCompletion,
  chatCompletionStream,
  chatCompletionWithTools,
  codexCompletion,
  codexCompletionStream,
  isConfigured,
  getChatDeploymentName,
  getInspireDeploymentName,
  resolveProvider,
  storeUserConfig,
  getUserConfig,
  createProvider,
  configFromEnv,
} from "./llm/index.js";
