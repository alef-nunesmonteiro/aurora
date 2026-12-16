import type { LanguageModel } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { ServiceUnavailableException } from "@nestjs/common";
import { createOllama } from "ai-sdk-ollama";

import { createLogger } from "@kan/logger";

import {
  CLAUDE_MODELS,
  claudeAccessToken,
  claudeLoginState,
  isSignedIn,
  readSettings,
} from "./claude-auth.js";
import { cachedKey, getKey, hasKey } from "./key-vault.js";

const logger = createLogger("assistant-model");

export const DEFAULT_ASSISTANT_MODEL = "qwen3:4b";
export const DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434";
/** Tokens the local model reads at once: system, tools, history and results. */
const OLLAMA_CONTEXT = 16_384;
// How long the model stays in memory after the last question. It holds a few
// gigabytes, so it goes soon; loading it again takes seconds.
const KEEP_ALIVE = "5m";

/** Whether the local model is already in memory (Ollama's /api/ps). */
export async function isModelLoaded(): Promise<boolean> {
  try {
    const response = await fetch(`${getBaseUrl()}/api/ps`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return false;
    const body = (await response.json()) as {
      models?: { name?: string; model?: string }[];
    };
    const wanted = getModelName();
    return (body.models ?? []).some((model) =>
      [model.name, model.model].some(
        (name) => name === wanted || name === `${wanted}:latest`,
      ),
    );
  } catch {
    return false;
  }
}

let warming: Promise<void> | null = null;
/**
 * Loads the local model ahead of the first question (an empty generate
 * request), once at a time; the panel asks for it when it opens.
 */
export function warmUpModel() {
  warming ??= fetch(`${getBaseUrl()}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: getModelName(), keep_alive: KEEP_ALIVE }),
  })
    .then(() => undefined)
    .catch((error: unknown) => logger.debug({ error }, "Warm-up failed"))
    .finally(() => {
      warming = null;
    });
  return warming;
}
export const DEFAULT_CLAUDE_MODEL = "claude-haiku-5-5";
const ANTHROPIC_URL = "https://api.anthropic.com";

export type AssistantProvider = "anthropic" | "ollama" | "openai" | "gemini";

/** The local model's name: the panel's pick, then ASSISTANT_MODEL. */
export const getModelName = () =>
  readSettings().ollamaModel ||
  process.env.ASSISTANT_MODEL?.trim() ||
  DEFAULT_ASSISTANT_MODEL;

/** The models pulled in Ollama, for the panel's menu (empty if it's off). */
export async function listLocalModels(): Promise<
  { name: string; size: number }[]
> {
  try {
    const response = await fetch(`${getBaseUrl()}/api/tags`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return [];
    const body = (await response.json()) as {
      models?: { name?: string; size?: number }[];
    };
    return (body.models ?? [])
      .flatMap((model) =>
        model.name ? [{ name: model.name, size: model.size ?? 0 }] : [],
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

/** The panel's choice wins; then ASSISTANT_CLAUDE_MODEL; then Haiku. */
const getClaudeModelName = () =>
  readSettings().model !== "haiku"
    ? CLAUDE_MODELS[readSettings().model]
    : process.env.ASSISTANT_CLAUDE_MODEL?.trim() || DEFAULT_CLAUDE_MODEL;

const getAnthropicKey = () => process.env.ANTHROPIC_API_KEY?.trim() ?? "";

const getBaseUrl = () =>
  (process.env.OLLAMA_BASE_URL?.trim() || DEFAULT_OLLAMA_BASE_URL).replace(
    /\/+$/,
    "",
  );

/**
 * Which model answers first: Claude when there's a key or a sign-in (unless
 * ASSISTANT_PROVIDER=ollama, the panel's "local only", or no credits left),
 * the local model otherwise.
 */
export const getPreferredProvider = async (): Promise<AssistantProvider> => {
  // The user's own key, picked in the panel, comes first.
  const { cloud } = readSettings();
  if (cloud && hasKey(cloud)) return cloud;
  const wanted = process.env.ASSISTANT_PROVIDER?.trim().toLowerCase();
  if (wanted === "ollama" || readSettings().localOnly) return "ollama";
  if (claudeLoginState().problem === "no_credits") return "ollama";
  if (getAnthropicKey()) return "anthropic";
  return (await isSignedIn()) ? "anthropic" : "ollama";
};

/** "claude-haiku-5-5" reads as "Claude Haiku 5.5". */
export const claudeLabel = (model: string) =>
  model
    .replace(/^claude-/, "")
    .replace(/-(\d+)-(\d+)$/, " $1.$2")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .replace(/^/, "Claude ");

/**
 * Whether Ollama answers and has the model pulled. A short timeout: the
 * panel asks this on open, and a stopped Ollama must not hang it.
 */
export async function checkModel(): Promise<{
  online: boolean;
  reason: "offline" | "missing_model" | null;
}> {
  try {
    const response = await fetch(`${getBaseUrl()}/api/tags`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return { online: false, reason: "offline" };
    const body = (await response.json()) as {
      models?: { name?: string; model?: string }[];
    };
    const wanted = getModelName();
    const names = (body.models ?? []).flatMap((model) => [
      model.name,
      model.model,
    ]);
    const hasModel = names.some(
      (name) => name === wanted || name === `${wanted}:latest`,
    );
    return hasModel
      ? { online: true, reason: null }
      : { online: false, reason: "missing_model" };
  } catch (error) {
    logger.debug({ error }, "Ollama is not reachable");
    return { online: false, reason: "offline" };
  }
}

/** Whether Anthropic's API can be reached (any answer means the internet is up). */
async function canReachAnthropic() {
  try {
    await fetch(ANTHROPIC_URL, {
      method: "HEAD",
      signal: AbortSignal.timeout(1500),
    });
    return true;
  } catch (error) {
    logger.debug({ error }, "Anthropic is not reachable");
    return false;
  }
}

export interface ActiveModel {
  provider: AssistantProvider;
  /** What the panel shows: "Claude Haiku 5.5" or "qwen3.5:2b". */
  name: string;
  local: boolean;
  online: boolean;
  reason: "offline" | "missing_model" | null;
}

/**
 * The model that will answer now: Claude if it's preferred and reachable,
 * else the local model, so no internet still leaves an assistant.
 */
export async function resolveActiveModel(): Promise<ActiveModel> {
  const preferred = await getPreferredProvider();
  if (preferred === "openai" || preferred === "gemini") {
    // Read now, so getLanguageModel finds it without waiting.
    const online = !!(await getKey(preferred));
    const settings = readSettings();
    return {
      provider: preferred,
      name:
        preferred === "openai" ? settings.openaiModel : settings.geminiModel,
      local: false,
      online,
      reason: online ? null : "offline",
    };
  }
  if (preferred === "anthropic" && (await canReachAnthropic())) {
    return {
      provider: "anthropic",
      name: claudeLabel(getClaudeModelName()),
      local: false,
      online: true,
      reason: null,
    };
  }
  const { online, reason } = await checkModel();
  return {
    provider: "ollama",
    name: getModelName(),
    local: true,
    online,
    reason,
  };
}

export const getLanguageModel = (
  provider: AssistantProvider = "ollama",
): LanguageModel =>
  provider === "openai"
    ? createOpenAI({ apiKey: cachedKey("openai") ?? "" })(
        readSettings().openaiModel,
      )
    : provider === "gemini"
      ? createGoogleGenerativeAI({ apiKey: cachedKey("gemini") ?? "" })(
          readSettings().geminiModel,
        )
      : provider === "anthropic"
        ? createAnthropic(
            // A key in the environment, else the browser sign-in's short-lived
            // token, asked for before each request.
            getAnthropicKey()
              ? { apiKey: getAnthropicKey() }
              : { authToken: () => claudeAccessToken() },
          )(getClaudeModelName())
        : // Ollama's default window is small: the tools and the board's cards
          // alone filled it ("the prompt is longer than the context length").
          createOllama({ baseURL: getBaseUrl() })(getModelName(), {
            options: { num_ctx: OLLAMA_CONTEXT },
            // Small models "think" for thousands of tokens before each answer and
            // tool call: 36 s for a one-line reply, against 0.4 s without.
            think: false,
            // Stays in memory between questions instead of the default 5 minutes.
            keep_alive: KEEP_ALIVE,
          });

/** Throws a 503 the panel shows as "the local model isn't running". */
export async function assertModelOnline(): Promise<ActiveModel> {
  const active = await resolveActiveModel();
  if (active.online) return active;
  throw new ServiceUnavailableException({
    statusCode: 503,
    code: active.reason === "missing_model" ? "model_missing" : "model_offline",
    message:
      active.reason === "missing_model"
        ? `The model ${getModelName()} isn't installed in Ollama. Run "ollama pull ${getModelName()}".`
        : "The local model isn't running. Start Ollama and try again.",
  });
}
