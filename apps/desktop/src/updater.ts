import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import type { IpcMainInvokeEvent, WebContents } from "electron";
import { app, ipcMain } from "electron";

/**
 * Updates from the GitHub releases: the latest release's installer, checked
 * against the digest GitHub keeps for it, then run silently. Its NSIS setup
 * closes nothing (Aurora quits first), installs over this copy and starts
 * Aurora again; the data in %APPDATA%\Aurora stays.
 */
const REPO = "alef-nunesmonteiro/aurora";
const LATEST = `https://api.github.com/repos/${REPO}/releases/latest`;
const EVERY = 6 * 60 * 60 * 1000;

export interface UpdateInfo {
  current: string;
  latest: string;
  notes: string;
  url: string;
}
type Status =
  | { state: "idle" | "checking" | "none" | "error"; current: string }
  | ({ state: "available"; failed?: boolean } & UpdateInfo)
  | ({ state: "downloading"; progress: number } & UpdateInfo)
  | ({ state: "installing" } & UpdateInfo);

interface Asset {
  name: string;
  size: number;
  browser_download_url: string;
  digest?: string | null;
}
interface Release {
  tag_name: string;
  body?: string | null;
  html_url: string;
  draft: boolean;
  prerelease: boolean;
  assets: Asset[];
}

/** "0.1.10" > "0.1.9": numeric parts, missing ones are 0. */
export const isNewer = (latest: string, current: string) => {
  const a = latest.replace(/^v/, "").split(/[.-]/).map(Number);
  const b = current.replace(/^v/, "").split(/[.-]/).map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (Number.isNaN(x) || Number.isNaN(y)) return false;
    if (x !== y) return x > y;
  }
  return false;
};

let status: Status = { state: "idle", current: app.getVersion() };
let asset: Asset | null = null;
let listeners: WebContents[] = [];

const publish = (next: Status) => {
  status = next;
  listeners = listeners.filter((contents) => !contents.isDestroyed());
  for (const contents of listeners) contents.send("update:state", status);
};

const info = (release: Release): UpdateInfo => ({
  current: app.getVersion(),
  latest: release.tag_name.replace(/^v/, ""),
  // The first lines after the title: what changed, short.
  notes: (release.body ?? "").slice(0, 2000),
  url: release.html_url,
});

export const checkForUpdate = async (): Promise<Status> => {
  if (status.state === "downloading" || status.state === "installing")
    return status;
  publish({ state: "checking", current: app.getVersion() });
  try {
    const response = await fetch(LATEST, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "Aurora-desktop",
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`GitHub ${response.status}`);
    const release = (await response.json()) as Release;
    const setup = release.assets.find((item) =>
      /^Aurora-Setup-.+\.exe$/i.test(item.name),
    );
    if (
      release.draft ||
      release.prerelease ||
      !setup ||
      !isNewer(release.tag_name, app.getVersion())
    ) {
      publish({ state: "none", current: app.getVersion() });
      return status;
    }
    asset = setup;
    publish({ state: "available", ...info(release) });
  } catch (error) {
    console.warn("Update check failed:", error);
    publish({ state: "error", current: app.getVersion() });
  }
  return status;
};

/** Downloads the installer, checks it, quits Aurora and runs the setup. */
const install = async (quit: () => void) => {
  if (status.state !== "available" || !asset) return;
  const { failed: _failed, ...release } = status;
  const dir = path.join(app.getPath("temp"), "aurora-update");
  const file = path.join(dir, asset.name);
  try {
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    publish({ ...release, state: "downloading", progress: 0 });
    const response = await fetch(asset.browser_download_url, {
      headers: { "User-Agent": "Aurora-desktop" },
    });
    if (!response.ok || !response.body)
      throw new Error(`Download ${response.status}`);
    const hash = createHash("sha256");
    const out = createWriteStream(file);
    const reader = response.body.getReader();
    let received = 0;
    let shown = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      received += value.length;
      if (!out.write(value))
        await new Promise<void>((resolve) => out.once("drain", resolve));
      const progress = Math.floor((received / asset.size) * 100);
      if (progress > shown) {
        shown = progress;
        publish({ ...release, state: "downloading", progress });
      }
    }
    await new Promise<void>((resolve, reject) =>
      out.end((error?: Error | null) => (error ? reject(error) : resolve())),
    );
    if (received !== asset.size) throw new Error("Incomplete download");
    const digest = asset.digest?.replace(/^sha256:/, "");
    if (digest && digest !== hash.digest("hex"))
      throw new Error("The installer doesn't match GitHub's digest");

    publish({ ...release, state: "installing" });
    // Silent over this install; --force-run starts Aurora when it's done.
    spawn(file, ["--updated", "/S", "--force-run"], {
      detached: true,
      stdio: "ignore",
    }).unref();
    setTimeout(quit, 500);
  } catch (error) {
    console.warn("Update failed:", error);
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    publish({ ...release, state: "available", failed: true });
  }
};

/**
 * The page's side: the state, a check on demand, the install. Only the
 * installed app updates itself; a dev copy just reports its version.
 */
export const registerUpdater = (
  fromKan: (event: IpcMainInvokeEvent) => boolean,
  quit: () => void,
) => {
  ipcMain.handle("update:state", (event) => {
    // A dev copy (start-kan) updates by recompiling: no menu entry there.
    if (!fromKan(event) || !app.isPackaged) return null;
    if (!listeners.includes(event.sender)) listeners.push(event.sender);
    return status;
  });
  ipcMain.handle("update:check", (event) =>
    fromKan(event) && app.isPackaged ? checkForUpdate() : status,
  );
  ipcMain.handle("update:install", (event) => {
    if (fromKan(event) && app.isPackaged) void install(quit);
  });
  if (!app.isPackaged) return;
  setTimeout(() => void checkForUpdate(), 20_000);
  setInterval(() => void checkForUpdate(), EVERY);
};
