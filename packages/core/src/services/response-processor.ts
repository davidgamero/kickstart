/**
 * @module @kickstart/core/services/response-processor
 *
 * Parses JSON envelope responses from the LLM.
 * The LLM outputs structured JSON with conversational text and A2UI v0.9 messages.
 * No regex. No markdown fences. Just JSON.
 */

import { logger } from "../telemetry/index.js";
import { interpolateA2UIMessage } from "../engine/data-binding.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A2UI v0.9 message types that can appear in the envelope. */
export type A2UIMessageType =
  | "createSurface"
  | "updateComponents"
  | "updateDataModel"
  | "deleteSurface";

/** A single A2UI message in the flat LLM-output format ({ type, surfaceId, ... }). */
export interface A2UIMessage {
  type: A2UIMessageType;
  surfaceId: string;
  [key: string]: unknown;
}

/**
 * A2UI v0.9 wire-format message as expected by the client-side MessageProcessor.
 * Each message has `version: "v0.9"` and exactly one operation key
 * (createSurface, updateComponents, updateDataModel, or deleteSurface).
 */
export interface A2UIv09Message {
  version: "v0.9";
  createSurface?: { surfaceId: string; catalogId: string; [key: string]: unknown };
  updateComponents?: { surfaceId: string; components: unknown[] };
  updateDataModel?: { surfaceId: string; path?: string; value?: unknown };
  deleteSurface?: { surfaceId: string };
}

/** An action the frontend should execute. */
export interface Action {
  type: string;
  [key: string]: unknown;
}

/** Result of processing an LLM JSON envelope response. */
export interface ProcessedResponse {
  /** Conversational text to display to the user. */
  message: string;
  /** A2UI messages in flat LLM format. */
  a2uiMessages: A2UIMessage[];
  /** A2UI messages converted to v0.9 wire format for the client MessageProcessor. */
  a2uiV09Messages: A2UIv09Message[];
  /** Actions for the frontend to execute. */
  actions: Action[];
  /** Original JSON string for debugging. */
  raw: string;
}

// ---------------------------------------------------------------------------
// Valid A2UI message types
// ---------------------------------------------------------------------------

const VALID_A2UI_TYPES = new Set<string>([
  "createSurface",
  "updateComponents",
  "updateDataModel",
  "deleteSurface",
]);

// ---------------------------------------------------------------------------
// Processing
// ---------------------------------------------------------------------------

/**
 * Parse a JSON envelope from LLM output.
 *
 * Expected format:
 * ```json
 * {
 *   "message": "conversational text",
 *   "a2ui": [ ...A2UI v0.9 messages... ],
 *   "actions": [ ...frontend actions... ]
 * }
 * ```
 *
 * Graceful fallbacks:
 * - Invalid JSON → treat entire response as plain text message
 * - Missing `a2ui` → just a text message, no components
 * - Missing `message` → empty text, just components
 * - Malformed A2UI messages → skip bad messages, keep the rest
 */
export function processResponse(
  jsonString: string,
  dataModel?: Record<string, unknown>,
): ProcessedResponse {
  const raw = jsonString;

  // Attempt JSON parse
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    logger.warn('processResponse: not valid JSON, treating as plain text');
    // Not valid JSON — treat the whole thing as plain text
    return { message: jsonString.trim(), a2uiMessages: [], a2uiV09Messages: [], actions: [], raw };
  }

  // Must be a non-array object
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { message: jsonString.trim(), a2uiMessages: [], a2uiV09Messages: [], actions: [], raw };
  }

  const envelope = parsed as Record<string, unknown>;

  // Extract message — string or empty
  const message =
    typeof envelope.message === "string" ? envelope.message : "";

  // Extract and validate A2UI messages
  const rawA2UI = validateA2UIMessages(envelope.a2ui);
  // Interpolate data paths in component props when a data model is provided
  const a2uiMessages = dataModel
    ? rawA2UI.map(msg => interpolateA2UIMessage(msg, dataModel))
    : rawA2UI;

  // Extract and validate actions
  const actions = validateActions(envelope.actions);

  const result = { message, a2uiMessages, a2uiV09Messages: a2uiMessages.map(toV09Format), actions, raw };
  logger.track('conversation.turn', {
    messageLength: message.length,
    a2uiMessages: a2uiMessages.length,
    actions: actions.length,
  });
  return result;
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

function validateA2UIMessages(raw: unknown): A2UIMessage[] {
  if (!Array.isArray(raw)) return [];

  const valid: A2UIMessage[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null || Array.isArray(item))
      continue;
    const msg = item as Record<string, unknown>;

    // Must have valid type and surfaceId
    if (typeof msg.type !== "string" || !VALID_A2UI_TYPES.has(msg.type))
      continue;
    if (typeof msg.surfaceId !== "string" || msg.surfaceId.length === 0)
      continue;

    valid.push(msg as A2UIMessage);
  }

  return valid;
}

function validateActions(raw: unknown): Action[] {
  if (!Array.isArray(raw)) return [];

  const valid: Action[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null || Array.isArray(item))
      continue;
    const action = item as Record<string, unknown>;
    if (typeof action.type !== "string") continue;

    valid.push(action as Action);
  }

  return valid;
}

// ---------------------------------------------------------------------------
// LLM flat format → A2UI v0.9 wire format
// ---------------------------------------------------------------------------

function toV09Format(msg: A2UIMessage): A2UIv09Message {
  const { type, surfaceId, ...rest } = msg;

  switch (type) {
    case "createSurface":
      return {
        version: "v0.9",
        createSurface: { surfaceId, catalogId: String(rest.catalogId ?? "kickstart"), ...rest },
      };
    case "updateComponents":
      return {
        version: "v0.9",
        updateComponents: { surfaceId, components: Array.isArray(rest.components) ? rest.components : [] },
      };
    case "updateDataModel":
      return {
        version: "v0.9",
        updateDataModel: { surfaceId, path: rest.path as string | undefined, value: rest.value },
      };
    case "deleteSurface":
      return {
        version: "v0.9",
        deleteSurface: { surfaceId },
      };
    default:
      return { version: "v0.9", createSurface: { surfaceId, catalogId: "kickstart" } };
  }
}
