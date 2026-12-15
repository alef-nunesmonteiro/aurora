import { execFile } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { createLogger } from "@kan/logger";

const logger = createLogger("assistant-key-vault");

/**
 * The user's own API keys (OpenAI, Gemini), kept on this computer only. On
 * Windows they're encrypted with DPAPI for this user account (the same lock
 * Windows uses for saved passwords), so the file is useless anywhere else.
 */
export type KeyProvider = "openai" | "gemini";

const KEYS_FILE = join(homedir(), ".aurora", "keys.json");
const IS_WINDOWS = process.platform === "win32";

/** Read once, then kept in memory: decrypting goes through PowerShell. */
const cache = new Map<KeyProvider, string>();

const powershell = (script: string, input: string) =>
  new Promise<string>((resolve, reject) => {
    const child = execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { windowsHide: true, timeout: 15_000 },
      (error, stdout) =>
        error ? reject(new Error(error.message)) : resolve(stdout.trim()),
    );
    child.stdin?.end(input);
  });

// The secret travels on stdin, never on the command line.
const PROTECT =
  "Add-Type -AssemblyName System.Security; $t=[Console]::In.ReadToEnd();" +
  "[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect(" +
  "[Text.Encoding]::UTF8.GetBytes($t),$null,'CurrentUser'))";
const UNPROTECT =
  "Add-Type -AssemblyName System.Security; $b=[Console]::In.ReadToEnd().Trim();" +
  "[Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect(" +
  "[Convert]::FromBase64String($b),$null,'CurrentUser'))";

const readFile = (): Partial<Record<KeyProvider, string>> => {
  try {
    return JSON.parse(readFileSync(KEYS_FILE, "utf8")) as Partial<
      Record<KeyProvider, string>
    >;
  } catch {
    return {};
  }
};

const writeFile = (value: Partial<Record<KeyProvider, string>>) => {
  mkdirSync(dirname(KEYS_FILE), { recursive: true });
  writeFileSync(KEYS_FILE, JSON.stringify(value, null, 2), { mode: 0o600 });
  try {
    chmodSync(KEYS_FILE, 0o600);
  } catch {
    // Windows ignores the mode; DPAPI is the lock there.
  }
};

/** The key already read this run (resolveActiveModel reads it first). */
export const cachedKey = (provider: KeyProvider) => cache.get(provider) ?? null;

export const hasKey = (provider: KeyProvider) =>
  cache.has(provider) || !!readFile()[provider];

export async function getKey(provider: KeyProvider): Promise<string | null> {
  const cached = cache.get(provider);
  if (cached) return cached;
  const stored = readFile()[provider];
  if (!stored) return null;
  try {
    const key = IS_WINDOWS ? await powershell(UNPROTECT, stored) : stored;
    if (key) cache.set(provider, key);
    return key || null;
  } catch (error) {
    logger.warn({ error, provider }, "Couldn't read the saved key");
    return null;
  }
}

export async function saveKey(provider: KeyProvider, key: string) {
  const stored = IS_WINDOWS ? await powershell(PROTECT, key) : key;
  writeFile({ ...readFile(), [provider]: stored });
  cache.set(provider, key);
}

export function deleteKey(provider: KeyProvider) {
  const { [provider]: _removed, ...rest } = readFile();
  writeFile(rest);
  cache.delete(provider);
}

/** "sk-…a1b2": enough to recognize it, never the whole key. */
export const maskKey = (key: string) =>
  key.length > 8 ? `${key.slice(0, 3)}…${key.slice(-4)}` : "…";
