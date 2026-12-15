import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { IpcMainInvokeEvent } from "electron";
import { app, ipcMain } from "electron";

/**
 * "Configure it for me": writes Aurora into Claude Desktop's config, the same
 * entry the page shows to paste by hand. The rest of the file is kept as is,
 * with a backup beside it; a file that isn't valid JSON is never touched.
 */
const CONFIG = path.join(
  app.getPath("appData"),
  "Claude",
  "claude_desktop_config.json",
);
// Only this app's own MCP address and one of its own keys.
const URL_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}\/api\/v1\/mcp$/;
const KEY_PATTERN = /^kan_[\w-]{10,200}$/;

type Status = "missing" | "configured" | "not_configured" | "invalid";
type Result = { ok: true } | { ok: false; reason: "invalid" | "failed" };

interface Config {
  mcpServers?: Record<string, unknown>;
  [key: string]: unknown;
}

const read = async (): Promise<Config | null | "invalid"> => {
  if (!existsSync(CONFIG)) return null;
  try {
    const parsed: unknown = JSON.parse(await readFile(CONFIG, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Config)
      : "invalid";
  } catch {
    return "invalid";
  }
};

const status = async (): Promise<Status> => {
  const config = await read();
  if (config === "invalid") return "invalid";
  if (!config)
    return existsSync(path.dirname(CONFIG)) ? "not_configured" : "missing";
  return config.mcpServers && "aurora" in config.mcpServers
    ? "configured"
    : "not_configured";
};

const configure = async (url: string, key: string): Promise<Result> => {
  const config = await read();
  if (config === "invalid") return { ok: false, reason: "invalid" };
  try {
    await mkdir(path.dirname(CONFIG), { recursive: true });
    if (config) await copyFile(CONFIG, `${CONFIG}.aurora-backup`);
    const next: Config = {
      ...(config ?? {}),
      mcpServers: {
        ...(config?.mcpServers ?? {}),
        aurora: {
          command: "npx",
          args: [
            "-y",
            "mcp-remote",
            url,
            "--header",
            "Authorization:${AURORA_AUTH}",
          ],
          env: { AURORA_AUTH: `Bearer ${key}` },
        },
      },
    };
    await writeFile(CONFIG, `${JSON.stringify(next, null, 2)}\n`);
    return { ok: true };
  } catch (error) {
    console.warn("Couldn't write Claude Desktop's config:", error);
    return { ok: false, reason: "failed" };
  }
};

export const registerClaudeDesktop = (
  fromKan: (event: IpcMainInvokeEvent) => boolean,
) => {
  ipcMain.handle("claude-desktop:status", (event) =>
    fromKan(event) ? status() : null,
  );
  ipcMain.handle(
    "claude-desktop:configure",
    (event, url: unknown, key: unknown): Promise<Result> | Result => {
      if (
        !fromKan(event) ||
        typeof url !== "string" ||
        typeof key !== "string" ||
        !URL_PATTERN.test(url) ||
        !KEY_PATTERN.test(key)
      )
        return { ok: false, reason: "failed" };
      return configure(url, key);
    },
  );
};
