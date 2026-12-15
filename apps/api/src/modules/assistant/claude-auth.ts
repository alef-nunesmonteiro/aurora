import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { ChildProcess } from "node:child_process";

import { createLogger } from "@kan/logger";

const logger = createLogger("assistant-claude-auth");

/**
 * Signing in to Claude without an API key: Anthropic's `ant` CLI opens the
 * browser (OAuth), stores the sign-in in the user's profile, and hands out
 * short-lived access tokens. The API runs on the user's computer, so it can
 * drive the CLI for the panel's "Sign in with Claude" button.
 */

export type ClaudeModelKey = "haiku" | "sonnet" | "opus";
export const CLAUDE_MODELS: Record<ClaudeModelKey, string> = {
  haiku: "claude-haiku-5-5",
  sonnet: "claude-sonnet-5-5",
  opus: "claude-opus-5-5",
};

export type LoginState = "idle" | "waiting" | "failed";
export type ClaudeProblem = "timeout" | "failed" | "no_credits" | null;

export interface Skill {
  /** The phrase that turns it on, e.g. "fechar o dia". */
  trigger: string;
  steps: string[];
}

interface Settings {
  model: ClaudeModelKey;
  /** The user chose the local model even while signed in. */
  localOnly: boolean;
  /** Guardrail: tool steps the model may take for one question. */
  maxSteps: number;
  /** Guardrail: changes the user may confirm in one day. */
  dailyChanges: number;
  /** The user's shortcuts: a phrase and the steps to follow. */
  skills: Skill[];
  /** Changes confirmed today, for the daily guardrail. */
  changes: { date: string; count: number };
  /** A cloud model with the user's own key answers instead of Claude/local. */
  cloud: "openai" | "gemini" | null;
  /** The chosen Ollama model; empty means ASSISTANT_MODEL or the default. */
  ollamaModel: string;
  openaiModel: string;
  geminiModel: string;
}

export const DEFAULT_OPENAI_MODEL = "gpt-5-mini";
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
/** Model names as providers write them: letters, digits, . : _ - / */
const cleanModel = (value: unknown, fallback: string) =>
  typeof value === "string" && /^[\w.:/-]{1,100}$/.test(value.trim())
    ? value.trim()
    : fallback;

export const STEP_LIMITS = { min: 1, max: 10, fallback: 5 } as const;
export const DAILY_LIMITS = { min: 1, max: 200, fallback: 30 } as const;

const clampInt = (
  value: unknown,
  { min, max, fallback }: { min: number; max: number; fallback: number },
) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback;

const cleanSkills = (value: unknown): Skill[] =>
  Array.isArray(value)
    ? value
        .flatMap((item): Skill[] => {
          const { trigger, steps } = (item ?? {}) as Partial<Skill>;
          const cleanSteps = Array.isArray(steps)
            ? steps.map((step) => String(step).trim()).filter(Boolean)
            : [];
          return typeof trigger === "string" &&
            trigger.trim() &&
            cleanSteps.length
            ? [
                {
                  trigger: trigger.trim().slice(0, 80),
                  steps: cleanSteps.slice(0, 12),
                },
              ]
            : [];
        })
        .slice(0, 30)
    : [];

const SETTINGS_FILE = join(homedir(), ".aurora", "assistant.json");
const TOKEN_TTL_MS = 4 * 60_000;
const STATUS_TTL_MS = 15_000;

/** The CLI: where we install it, else `ant` on PATH. */
function antCommand() {
  const local = join(
    homedir(),
    ".local",
    "bin",
    process.platform === "win32" ? "ant.exe" : "ant",
  );
  return existsSync(local) ? local : "ant";
}

function runAnt(args: string[], timeoutMs = 10_000) {
  return new Promise<{ ok: boolean; stdout: string; stderr: string }>(
    (resolve) => {
      // The sign-in, not a stray key, is what these commands should use.
      const env = { ...process.env };
      delete env.ANTHROPIC_API_KEY;
      delete env.ANTHROPIC_AUTH_TOKEN;
      execFile(
        antCommand(),
        args,
        { timeout: timeoutMs, env, windowsHide: true },
        (error, stdout, stderr) =>
          resolve({
            ok: !error,
            stdout: String(stdout),
            stderr: String(stderr),
          }),
      );
    },
  );
}

let cliChecked: boolean | null = null;
/** Whether the `ant` CLI is installed here (asked once). */
export async function hasClaudeCli() {
  cliChecked ??= (await runAnt(["--version"], 5_000)).ok;
  return cliChecked;
}

let signedInCache: { value: boolean; at: number } | null = null;
/** Whether a Console sign-in is active (`ant auth status`, cached briefly). */
export async function isSignedIn(): Promise<boolean> {
  if (signedInCache && Date.now() - signedInCache.at < STATUS_TTL_MS)
    return signedInCache.value;
  let value = false;
  if (await hasClaudeCli()) {
    const { stdout } = await runAnt(["auth", "status"]);
    // Only the Credentials block counts: an "(active) * Profile" row there.
    value = /\(active\)\s*\*\s*Profile/i.test(stdout);
  }
  signedInCache = { value, at: Date.now() };
  return value;
}

let token: { value: string; at: number } | null = null;
/** A fresh access token for the sign-in; the CLI refreshes it when needed. */
export async function claudeAccessToken(): Promise<string> {
  if (token && Date.now() - token.at < TOKEN_TTL_MS) return token.value;
  const { ok, stdout } = await runAnt([
    "auth",
    "print-credentials",
    "--access-token",
  ]);
  const value = stdout.trim();
  if (!ok || !value) throw new Error("Not signed in to Claude");
  token = { value, at: Date.now() };
  return value;
}

let login: ChildProcess | null = null;
let loginState: LoginState = "idle";
let problem: ClaudeProblem = null;

export const claudeLoginState = () => ({ login: loginState, problem });

/** Opens the browser to sign in; the panel polls the status until done. */
export function startClaudeLogin() {
  if (login) return;
  problem = null;
  loginState = "waiting";
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  const child = spawn(antCommand(), ["auth", "login", "--timeout", "5m"], {
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  login = child;
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => (output += String(chunk)));
  child.stderr.on("data", (chunk: Buffer) => (output += String(chunk)));
  child.on("error", (error) => {
    logger.warn({ error }, "Couldn't start ant auth login");
    loginState = "failed";
    problem = "failed";
    login = null;
  });
  child.on("exit", (code, signal) => {
    login = null;
    signedInCache = null;
    token = null;
    if (code === 0) {
      loginState = "idle";
      return;
    }
    // Cancelled from the panel: back to the start, nothing to report.
    if (signal) {
      loginState = "idle";
      return;
    }
    logger.warn({ code, output: output.slice(-500) }, "Claude sign-in failed");
    loginState = "failed";
    problem = /timed out/i.test(output) ? "timeout" : "failed";
  });
}

export function cancelClaudeLogin() {
  login?.kill();
  login = null;
  loginState = "idle";
}

export async function claudeLogout() {
  await runAnt(["auth", "logout"]);
  signedInCache = null;
  token = null;
  problem = null;
  loginState = "idle";
}

/** The API said the Console organization has no credits left. */
export function markNoCredits() {
  problem = "no_credits";
}

export function readSettings(): Settings {
  try {
    const stored = JSON.parse(
      readFileSync(SETTINGS_FILE, "utf8"),
    ) as Partial<Settings>;
    return {
      model:
        stored.model && stored.model in CLAUDE_MODELS ? stored.model : "haiku",
      localOnly: stored.localOnly === true,
      maxSteps: clampInt(stored.maxSteps, STEP_LIMITS),
      dailyChanges: clampInt(stored.dailyChanges, DAILY_LIMITS),
      skills: cleanSkills(stored.skills),
      changes:
        stored.changes && typeof stored.changes.date === "string"
          ? {
              date: stored.changes.date,
              count: clampInt(stored.changes.count, {
                min: 0,
                max: 100_000,
                fallback: 0,
              }),
            }
          : { date: "", count: 0 },
      cloud:
        stored.cloud === "openai" || stored.cloud === "gemini"
          ? stored.cloud
          : null,
      ollamaModel: cleanModel(stored.ollamaModel, ""),
      openaiModel: cleanModel(stored.openaiModel, DEFAULT_OPENAI_MODEL),
      geminiModel: cleanModel(stored.geminiModel, DEFAULT_GEMINI_MODEL),
    };
  } catch {
    return {
      model: "haiku",
      localOnly: false,
      maxSteps: STEP_LIMITS.fallback,
      dailyChanges: DAILY_LIMITS.fallback,
      skills: [],
      changes: { date: "", count: 0 },
      cloud: null,
      ollamaModel: "",
      openaiModel: DEFAULT_OPENAI_MODEL,
      geminiModel: DEFAULT_GEMINI_MODEL,
    };
  }
}

export function writeSettings(change: Partial<Settings>, retryClaude = true) {
  const merged = { ...readSettings(), ...change };
  const next: Settings = {
    ...merged,
    maxSteps: clampInt(merged.maxSteps, STEP_LIMITS),
    dailyChanges: clampInt(merged.dailyChanges, DAILY_LIMITS),
    skills: cleanSkills(merged.skills),
  };
  try {
    mkdirSync(dirname(SETTINGS_FILE), { recursive: true });
    writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2));
  } catch (error) {
    logger.warn({ error }, "Couldn't save the assistant settings");
  }
  // A new choice gives Claude another try after a credits problem.
  if (retryClaude && problem === "no_credits") problem = null;
  return next;
}

/** Changes confirmed on `today` (the counter starts over each day). */
export function changesToday(today: string) {
  const { changes } = readSettings();
  return changes.date === today ? changes.count : 0;
}

/** Counts `count` more confirmed changes on `today`. */
export function addChanges(today: string, count: number) {
  writeSettings(
    { changes: { date: today, count: changesToday(today) + count } },
    false,
  );
}

/** The skills whose phrase is in the message, for the model to follow. */
export function skillsFor(text: string) {
  const lower = text.toLowerCase();
  return readSettings().skills.filter((skill) =>
    lower.includes(skill.trigger.toLowerCase()),
  );
}
