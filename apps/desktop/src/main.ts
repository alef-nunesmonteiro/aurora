import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { connect } from "node:net";
import path from "node:path";
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  Notification,
  safeStorage,
  screen,
  session,
  shell,
  Tray,
  WebContentsView,
} from "electron";

import { registerClaudeDesktop } from "./claude-desktop";
import { startBundledServer, stopBundledServer } from "./server";
import { registerUpdater } from "./updater";

/**
 * Aurora.key on the desktop: one window over the local Kan (web on :3000,
 * API on :4000). On launch it starts whatever isn't running yet with the
 * repo's own scripts (tooling/windows/start-kan.ps1), shows a quiet splash
 * until the web answers, then opens the workspace page. Closing the
 * window keeps it in the tray, so Kan (and its MCP) stays up; the tray can
 * quit the app, or quit and stop Kan too.
 */

// The installed app runs its own server (see server.ts); from a checkout it
// uses the repo's scripts. AURORA_WEB_PORT / AURORA_API_PORT move it, e.g. to
// try an installed build beside the one running from source.
const WEB_PORT = Number(process.env.AURORA_WEB_PORT) || 3000;
const API_PORT = Number(process.env.AURORA_API_PORT) || 4000;
const WEB = `http://localhost:${WEB_PORT}`;
const BUNDLED = app.isPackaged;
const APP_ID = "key.aurora.desktop";
const SHORTCUT = "CommandOrControl+Alt+K";
// The checkout that runs Kan: apps/desktop sits two levels below it.
const REPO = process.env.KAN_ROOT ?? path.resolve(__dirname, "..", "..", "..");
const SCRIPTS = path.join(REPO, "tooling", "windows");
const ASSETS = path.join(__dirname, "..", "assets");

// No Windows title bar: the window buttons float over the page's top-right
// corner, and two thin strips along the top edge drag the window, left and
// right of the middle, where the Today island sits.
const TITLE_BAR_HEIGHT = 34;
const DRAG_STRIPS = `
:root { --titlebar-height: ${TITLE_BAR_HEIGHT}px; }
html::before,
html::after {
  content: "";
  position: fixed;
  top: 0;
  height: ${TITLE_BAR_HEIGHT}px;
  z-index: 2147483647;
  -webkit-app-region: drag;
}
html::before { left: 0; width: calc(50% - 400px); }
html::after { left: calc(50% + 400px); right: 140px; }
`;

// ---------- state: window size and the Claude panel, between launches ----------

interface State {
  bounds?: { x: number; y: number; width: number; height: number };
  maximized?: boolean;
  zoom?: number;
  claudeUrl?: string;
  claudeOpen?: boolean;
  /** Where the floating window was left, and whether it was showing. */
  floatPosition?: { x: number; y: number };
  floatOpen?: boolean;
}

const statePath = () => path.join(app.getPath("userData"), "state.json");

const readState = (): State => {
  try {
    return JSON.parse(readFileSync(statePath(), "utf8")) as State;
  } catch {
    return {};
  }
};

let state: State = {};
const saveState = () => {
  try {
    mkdirSync(path.dirname(statePath()), { recursive: true });
    writeFileSync(statePath(), JSON.stringify(state));
  } catch {
    // A lost window size is no reason to fail.
  }
};

// ---------- Kan: start it if it isn't up, wait for it ----------

const isListening = (port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });

const runScript = (name: string) =>
  new Promise<void>((resolve) => {
    const child = spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-WindowStyle",
        "Hidden",
        "-File",
        path.join(SCRIPTS, name),
      ],
      { windowsHide: true, stdio: "ignore" },
    );
    child.once("exit", () => resolve());
    child.once("error", () => resolve());
  });

// ---------- The assistant's local model: start Ollama if it's closed ----------

const OLLAMA_APP = path.join(
  process.env.LOCALAPPDATA ?? "",
  "Programs",
  "Ollama",
  "ollama app.exe",
);

/** Ollama answers on 11434; when it's closed the assistant can't reply. */
const ensureOllama = async () => {
  if (await isListening(11434)) return;
  if (!existsSync(OLLAMA_APP)) return;
  const child = spawn(OLLAMA_APP, [], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.once("error", () => undefined);
  child.unref();
};

const waitForWeb = async (timeoutMs: number) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isListening(WEB_PORT)) return true;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return false;
};

const ensureKan = async () => {
  const [api, web] = await Promise.all([
    isListening(API_PORT),
    isListening(WEB_PORT),
  ]);
  if (api && web) return true;
  if (BUNDLED) {
    startBundledServer({
      resources: process.resourcesPath,
      userData: app.getPath("userData"),
      webPort: WEB_PORT,
      apiPort: API_PORT,
    });
    return waitForWeb(3 * 60_000);
  }
  // The script leaves running parts alone and starts the rest detached, so
  // Kan outlives this window (the MCP needs it).
  void runScript("start-kan.ps1");
  return waitForWeb(5 * 60_000);
};

// ---------- the sign-in, kept encrypted by Windows ----------

interface Credentials {
  email: string;
  password: string;
}

const vaultPath = () => path.join(app.getPath("userData"), "sign-in.bin");

// Only the Kan page may ask, never claude.ai or anything else.
const fromKan = (event: Electron.IpcMainInvokeEvent) =>
  event.senderFrame?.url.startsWith(WEB) ?? false;

const registerVault = () => {
  ipcMain.handle("credentials:get", (event): Credentials | null => {
    if (!fromKan(event) || !safeStorage.isEncryptionAvailable()) return null;
    try {
      const text = safeStorage.decryptString(readFileSync(vaultPath()));
      const parsed = JSON.parse(text) as Partial<Credentials>;
      return typeof parsed.email === "string" &&
        typeof parsed.password === "string"
        ? { email: parsed.email, password: parsed.password }
        : null;
    } catch {
      return null;
    }
  });
  ipcMain.handle("credentials:save", (event, value: unknown) => {
    if (!fromKan(event) || !safeStorage.isEncryptionAvailable()) return;
    const { email, password } = (value ?? {}) as Partial<Credentials>;
    if (typeof email !== "string" || typeof password !== "string") return;
    writeFileSync(
      vaultPath(),
      safeStorage.encryptString(JSON.stringify({ email, password })),
    );
  });
  ipcMain.handle("credentials:clear", (event) => {
    if (!fromKan(event)) return;
    rmSync(vaultPath(), { force: true });
  });
  // The page's Claude bubble.
  ipcMain.handle("assistant:wake", async (event) => {
    if (fromKan(event)) await ensureOllama();
  });
  ipcMain.handle("claude:toggle", (event) => {
    if (fromKan(event)) toggleClaude();
  });
  ipcMain.handle("claude:is-open", (event) =>
    fromKan(event) ? !!state.claudeOpen : false,
  );
};

// ---------- zoom: Ctrl +, Ctrl −, Ctrl 0, kept between launches ----------

const ZOOM_STEPS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5];

const setZoom = (factor: number) => {
  if (!kan) return;
  kan.webContents.setZoomFactor(factor);
  state.zoom = factor;
  saveState();
};

const stepZoom = (direction: 1 | -1) => {
  if (!kan) return;
  const current = kan.webContents.getZoomFactor();
  const index = ZOOM_STEPS.findIndex((step) => step >= current - 0.001);
  const from = index === -1 ? ZOOM_STEPS.length - 1 : index;
  const next =
    ZOOM_STEPS[Math.min(Math.max(from + direction, 0), ZOOM_STEPS.length - 1)];
  if (next !== undefined) setZoom(next);
};

// ---------- Claude: claude.ai in a panel on the right ----------

const CLAUDE_HOME = "https://claude.ai/projects";
const CLAUDE_WIDTH = 440;
const CLAUDE_SHORTCUT = "CommandOrControl+Shift+Space";
// Where claude.ai may take you inside the panel: itself and sign-in pages.
const CLAUDE_HOSTS = [
  "claude.ai",
  "anthropic.com",
  "accounts.google.com",
  "appleid.apple.com",
];

// Sign-in providers an SSO login may pass through (and their pop-ups).
const AUTH_HOSTS = [
  "login.microsoftonline.com",
  "login.microsoft.com",
  "login.live.com",
  "okta.com",
  "oktapreview.com",
  "onelogin.com",
  "auth0.com",
  "pingone.com",
  "duosecurity.com",
  "accounts.google.com",
];
const AUTH_PATH = /\/(sso|saml|oauth2?|openid|auth|login|signin)(\/|\?|$)/i;

const isAuthUrl = (url: string) => {
  try {
    const { hostname, pathname } = new URL(url);
    return (
      AUTH_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`)) ||
      AUTH_PATH.test(pathname)
    );
  } catch {
    return false;
  }
};

const isClaudeUrl = (url: string) => {
  try {
    const host = new URL(url).hostname;
    return CLAUDE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
};

let claude: WebContentsView | null = null;
let claudeBar: WebContentsView | null = null;
let claudeTeardown: ReturnType<typeof setTimeout> | undefined;
// 0 closed … 1 open: the panel slides in while Kan narrows to make room.
let panel = 0;
let slide: ReturnType<typeof setInterval> | undefined;

const GAP = 8; // around the panel
const BAR_HEIGHT = 34; // the panel's own bar: reload and close
// claude.ai treats Electron's own user agent as an unknown browser at
// sign-in; present the Chrome it runs on.
const chromeUserAgent = () =>
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;

const layout = () => {
  if (!win) return;
  const [width = 0, height = 0] = win.getContentSize();
  const room = Math.round(panel * (CLAUDE_WIDTH + GAP));
  kan?.setBounds({ x: 0, y: 0, width: width - room, height });
  if (!claude || !claudeBar) return;
  const x = width - room + (panel > 0 ? 0 : GAP);
  const top = TITLE_BAR_HEIGHT;
  claudeBar.setBounds({ x, y: top, width: CLAUDE_WIDTH, height: BAR_HEIGHT });
  claude.setBounds({
    x,
    y: top + BAR_HEIGHT + 4,
    width: CLAUDE_WIDTH,
    height: height - top - BAR_HEIGHT - 4 - GAP,
  });
};

const createClaude = () => {
  const view = new WebContentsView({
    webPreferences: {
      partition: "persist:claude",
      contextIsolation: true,
      sandbox: true,
    },
  });
  view.setBackgroundColor("#262624");
  view.setBorderRadius(16);
  view.webContents.setUserAgent(chromeUserAgent());
  const remember = (_event: unknown, url: string) => {
    if (!url.startsWith("https://claude.ai/")) return;
    state.claudeUrl = url;
    saveState();
  };
  view.webContents.on("did-navigate", remember);
  view.webContents.on("did-navigate-in-page", remember);
  // Like Kan's: the sign-in reaches the disk right away, not on a timer.
  view.webContents.on("did-navigate", () => {
    void view.webContents.session.cookies.flushStore();
  });
  // Sign-in pop-ups stay in the app; other new windows (links in a chat)
  // open in the browser.
  view.webContents.setWindowOpenHandler(({ url }) => {
    if (isClaudeUrl(url) || isAuthUrl(url)) return { action: "allow" };
    void shell.openExternal(url);
    return { action: "deny" };
  });
  view.webContents.on("did-create-window", (child) => {
    child.webContents.setUserAgent(chromeUserAgent());
  });
  // The panel itself goes wherever claude.ai sends it: an SSO sign-in
  // passes through the company's identity provider and must come back here,
  // so navigation is never pushed out to the browser.
  void view.webContents.loadURL(state.claudeUrl ?? CLAUDE_HOME, {
    userAgent: chromeUserAgent(),
  });
  return view;
};

// The bar over the panel: a local page whose buttons are links the app
// catches (aurora://reload, aurora://close).
const createClaudeBar = () => {
  const view = new WebContentsView({
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  view.setBackgroundColor("#00000000");
  view.webContents.on("will-navigate", (event, url) => {
    event.preventDefault();
    if (url === "aurora://close") toggleClaude(false);
    else if (url === "aurora://reload") claude?.webContents.reload();
    else if (url === "aurora://home")
      void claude?.webContents.loadURL(CLAUDE_HOME, {
        userAgent: chromeUserAgent(),
      });
  });
  void view.webContents.loadFile(path.join(ASSETS, "claude-bar.html"));
  return view;
};

const animatePanel = (to: 0 | 1, done?: () => void) => {
  clearInterval(slide);
  const from = panel;
  const startedAt = Date.now();
  const duration = 260;
  slide = setInterval(() => {
    const t = Math.min(1, (Date.now() - startedAt) / duration);
    const eased = 1 - (1 - t) ** 3; // ease-out
    panel = from + (to - from) * eased;
    layout();
    if (t >= 1) {
      clearInterval(slide);
      done?.();
    }
  }, 1000 / 60);
};

const toggleClaude = (open?: boolean) => {
  if (!win) return;
  const shouldOpen = open ?? !state.claudeOpen;
  if (shouldOpen === state.claudeOpen && (panel === 1) === shouldOpen) return;
  clearTimeout(claudeTeardown);
  if (shouldOpen) {
    claude ??= createClaude();
    claudeBar ??= createClaudeBar();
    win.contentView.addChildView(claude);
    win.contentView.addChildView(claudeBar);
    animatePanel(1, () => claude?.webContents.focus());
  } else if (claude && claudeBar) {
    const [view, bar] = [claude, claudeBar];
    animatePanel(0, () => {
      win?.contentView.removeChildView(view);
      win?.contentView.removeChildView(bar);
      kan?.webContents.focus();
    });
    // Hidden, claude.ai still holds a whole page in memory. A minute later
    // it goes; the sign-in stays in its partition and the last chat's
    // address in state, so opening it again lands in the same place.
    claudeTeardown = setTimeout(() => {
      if (state.claudeOpen || claude !== view) return;
      view.webContents.close();
      bar.webContents.close();
      claude = null;
      claudeBar = null;
    }, 60_000);
  }
  state.claudeOpen = shouldOpen;
  saveState();
  tray?.setContextMenu(buildTrayMenu());
  kan?.webContents.send("claude:state", shouldOpen);
};

// ---------- the window ----------

let win: BrowserWindow | null = null;
let kan: WebContentsView | null = null;
let tray: Tray | null = null;
let isQuitting = false;

const isKanUrl = (url: string) => url.startsWith(WEB);

/**
 * Trello's sign-in for the board import: it has to stay in the app, because
 * it ends on Aurora's own page, which saves the token with the app's session
 * (in the browser nobody is signed in to Aurora).
 */
const isTrelloAuthUrl = (url: string) => {
  try {
    const { hostname, pathname } = new URL(url);
    return (
      (hostname === "trello.com" || hostname === "api.trello.com") &&
      pathname.includes("/authorize")
    );
  } catch {
    return false;
  }
};

const showWindow = () => {
  // A window that was closed for good (a quit that never finished) comes
  // back new, instead of crashing on the destroyed one.
  if (!win || win.isDestroyed()) {
    isQuitting = false;
    createWindow();
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
};

const toggleWindow = () => {
  if (win && !win.isDestroyed() && win.isVisible() && win.isFocused())
    win.hide();
  else showWindow();
};

const createWindow = () => {
  state = readState();
  win = new BrowserWindow({
    width: state.bounds?.width ?? 1440,
    height: state.bounds?.height ?? 900,
    x: state.bounds?.x,
    y: state.bounds?.y,
    minWidth: 900,
    minHeight: 600,
    title: "Aurora",
    // The cotoco icon, as on the Start menu shortcut (Alt+Tab shows this
    // one); only the tray keeps the plain icon.
    icon: path.join(ASSETS, "icon-cotoco.ico"),
    backgroundColor: "#151311",
    autoHideMenuBar: true,
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#00000000",
      symbolColor: "#ececf1",
      height: TITLE_BAR_HEIGHT,
    },
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.removeMenu();
  if (state.maximized) win.maximize();
  // The window's own page stays empty (Kan lives in a view inside it), so
  // "ready-to-show" may never come: show it once the view paints, or after 3 s.
  let shown = false;
  const firstShow = () => {
    if (shown || !win) return;
    shown = true;
    win.show();
  };
  setTimeout(firstShow, 3000);

  // Kan in its own view, so the Claude panel can push it aside.
  kan = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, "preload.js"),
    },
  });
  kan.setBackgroundColor("#151311");
  win.contentView.addChildView(kan);
  kan.webContents.once("did-finish-load", firstShow);
  const page = kan.webContents;
  layout();

  page.on("did-finish-load", () => {
    void page.insertCSS(DRAG_STRIPS);
    page.setZoomFactor(state.zoom ?? 1);
  });
  // Without a menu the browser's zoom keys are gone: bring them back.
  // (Ctrl + wheel stays the planner's own zoom.)
  const onKeys = (event: Electron.Event, input: Electron.Input) => {
    if (input.type !== "keyDown" || !(input.control || input.meta)) return;
    if (input.shift && input.key === " ") toggleClaude();
    else if (input.key === "=" || input.key === "+") stepZoom(1);
    else if (input.key === "-") stepZoom(-1);
    else if (input.key === "0") setZoom(1);
    else return;
    event.preventDefault();
  };
  page.on("before-input-event", onKeys);
  page.setVisualZoomLevelLimits(1, 1).catch(() => undefined);

  // Remember where it sits and the page you were on.
  const rememberBounds = () => {
    if (!win || win.isMinimized()) return;
    state.maximized = win.isMaximized();
    if (!state.maximized) state.bounds = win.getBounds();
    saveState();
  };
  win.on("resize", rememberBounds);
  win.on("resize", layout);
  win.on("maximize", layout);
  win.on("unmaximize", layout);
  win.on("move", rememberBounds);
  // Cookies reach the disk on a timer; after each page, write them now, so
  // the session survives the app being closed (or killed) right after.
  page.on("did-navigate", () => {
    void session.defaultSession.cookies.flushStore();
  });

  // Links out of Kan open in the browser.
  page.setWindowOpenHandler(({ url }) => {
    if (isKanUrl(url) || isTrelloAuthUrl(url)) return { action: "allow" };
    void shell.openExternal(url);
    return { action: "deny" };
  });

  // Closing hides it in the tray; Kan keeps running.
  win.on("close", (event) => {
    if (isQuitting) return;
    event.preventDefault();
    win?.hide();
  });
  win.on("closed", () => {
    win = null;
    kan = null;
    claude = null;
    claudeBar = null;
    panel = 0;
  });

  void page.loadFile(path.join(ASSETS, "splash.html"));
  const openKan = () => {
    if (!win) return;
    // Always the workspace page: it opens fast, unlike a board with its sky.
    void page.loadURL(`${WEB}/boards`);
    if (state.claudeOpen) {
      state.claudeOpen = false;
      toggleClaude(true);
    }
  };
  void ensureKan().then(async (ready) => {
    if (!win) return;
    if (ready) return openKan();
    // Still not up: say so, start it once more, and keep checking every few
    // seconds; the board opens by itself the moment Kan answers.
    void page.loadFile(path.join(ASSETS, "splash.html"), {
      query: { failed: "1" },
    });
    if (!BUNDLED) void runScript("start-kan.ps1");
    while (win && !(await isListening(WEB_PORT)))
      await new Promise((resolve) => setTimeout(resolve, 3000));
    openKan();
  });
};

// ---------- the floating window: Aurora over other apps ----------

const FLOAT_SHORTCUT = "CommandOrControl+Alt+F";
const PROTOCOL = "aurora-key";
let float: BrowserWindow | null = null;

/** The bottom-right corner, above the taskbar, unless it was moved. */
const floatPosition = (width: number, height: number) => {
  const saved = state.floatPosition;
  if (saved) {
    const onScreen = screen
      .getAllDisplays()
      .some(
        ({ workArea: area }) =>
          saved.x >= area.x - 40 &&
          saved.y >= area.y - 40 &&
          saved.x + width <= area.x + area.width + 40 &&
          saved.y + height <= area.y + area.height + 40,
      );
    if (onScreen) return saved;
  }
  const area = screen.getPrimaryDisplay().workArea;
  return {
    x: area.x + area.width - width - 16,
    y: area.y + area.height - height - 16,
  };
};

const createFloat = () => {
  const width = 360;
  const height = 132;
  const { x, y } = floatPosition(width, height);
  float = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    backgroundColor: "#00000000",
    title: "Aurora",
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, "preload.js"),
    },
  });
  // Above other apps, below a full-screen game or presentation.
  float.setAlwaysOnTop(true, "floating");
  void float.loadURL(`${WEB}/float`);
  float.once("ready-to-show", () => float?.showInactive());
  float.on("moved", () => {
    if (!float) return;
    const [left, top] = float.getPosition();
    state.floatPosition = { x: left ?? 0, y: top ?? 0 };
    saveState();
  });
  float.on("closed", () => {
    float = null;
  });
  // Links leave for the browser, never open inside the little window.
  float.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
};

const setFloatOpen = (open: boolean) => {
  state.floatOpen = open;
  saveState();
  if (open) {
    if (!float) createFloat();
    else float.showInactive();
  } else float?.hide();
  tray?.setContextMenu(buildTrayMenu());
  kan?.webContents.send("float:state", open);
};
const toggleFloat = () => setFloatOpen(!float?.isVisible());

const XML_ESCAPES: Record<string, string> = {
  "<": "&lt;",
  ">": "&gt;",
  "&": "&amp;",
  '"': "&quot;",
  "'": "&apos;",
};
const escapeXml = (text: string) =>
  text.replace(/[<>&"']/g, (char) => XML_ESCAPES[char] ?? char);

// Shown notices, kept so they aren't collected before they're read.
const notices = new Map<string, Notification>();

interface Notice {
  id: string;
  title: string;
  body: string;
  actions: { id: string; label: string }[];
}

/**
 * A Windows toast with buttons. Each button launches aurora-key://notice?...,
 * which reaches this single instance as a second launch.
 */
const showNotice = (notice: Notice) => {
  if (!Notification.isSupported()) return;
  const link = (actionId: string) =>
    escapeXml(
      `${PROTOCOL}://notice?n=${encodeURIComponent(notice.id)}&a=${encodeURIComponent(actionId)}`,
    );
  const buttons = notice.actions
    .slice(0, 5)
    .map(
      (action) =>
        `<action content="${escapeXml(action.label)}" activationType="protocol" arguments="${link(action.id)}"/>`,
    )
    .join("");
  const toastXml = `<toast activationType="protocol" launch="${link("open")}"><visual><binding template="ToastGeneric"><text>${escapeXml(notice.title)}</text><text>${escapeXml(notice.body)}</text></binding></visual><actions>${buttons}</actions></toast>`;
  const toast = new Notification({ toastXml });
  notices.set(notice.id, toast);
  toast.on("close", () => notices.delete(notice.id));
  toast.show();
  setTimeout(removeStrayShortcut, 3000);
};

/** A press on a notice: tell the floating window, open Aurora for the body. */
const handleProtocol = (url: string) => {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== `${PROTOCOL}:` || parsed.hostname !== "notice")
      return;
    const noticeId = parsed.searchParams.get("n") ?? "";
    const actionId = parsed.searchParams.get("a") ?? "";
    if (actionId === "open") showWindow();
    else float?.webContents.send("notify:action", noticeId, actionId);
  } catch {
    // Not ours.
  }
};

const registerFloat = () => {
  ipcMain.handle("float:resize", (event, width: unknown, height: unknown) => {
    if (!fromKan(event) || !float || event.sender !== float.webContents) return;
    if (typeof width !== "number" || typeof height !== "number") return;
    const [x = 0, y = 0] = float.getPosition();
    const [oldWidth = 0, oldHeight = 0] = float.getSize();
    const next = {
      width: Math.min(480, Math.max(80, Math.round(width))),
      height: Math.min(680, Math.max(36, Math.round(height))),
    };
    // Grows from its bottom-right corner, so it stays in its corner.
    float.setBounds({
      x: x + oldWidth - next.width,
      y: y + oldHeight - next.height,
      ...next,
    });
  });
  ipcMain.handle("float:hide", (event) => {
    if (fromKan(event)) setFloatOpen(false);
  });
  // The Today island's button, in the main window.
  ipcMain.handle("float:toggle", (event) => {
    if (fromKan(event)) toggleFloat();
  });
  ipcMain.handle("float:is-open", (event) =>
    fromKan(event) ? !!float?.isVisible() : false,
  );
  ipcMain.handle("float:open-in-aurora", (event, target: unknown) => {
    if (!fromKan(event) || typeof target !== "string") return;
    if (!target.startsWith("/")) return;
    showWindow();
    void kan?.webContents.loadURL(`${WEB}${target}`);
  });
  ipcMain.handle("notify:show", (event, notice: unknown) => {
    if (!fromKan(event)) return;
    const value = notice as Partial<Notice> | null;
    if (
      !value ||
      typeof value.id !== "string" ||
      typeof value.title !== "string" ||
      typeof value.body !== "string" ||
      !Array.isArray(value.actions)
    )
      return;
    showNotice({
      id: value.id,
      title: value.title,
      body: value.body,
      actions: value.actions.filter(
        (action): action is Notice["actions"][number] =>
          typeof action?.id === "string" && typeof action?.label === "string",
      ),
    });
  });
};

// ---------- the tray ----------

const quit = async (stopKan: boolean) => {
  isQuitting = true;
  if (BUNDLED) stopBundledServer();
  else if (stopKan) await runScript("stop-kan.ps1");
  app.quit();
};

const buildTrayMenu = () =>
  Menu.buildFromTemplate([
    { label: "Abrir o Aurora", click: showWindow },
    {
      label: "Flutuante",
      type: "checkbox",
      accelerator: "CommandOrControl+Alt+F",
      checked: !!float?.isVisible(),
      click: toggleFloat,
    },
    {
      label: "Claude",
      type: "checkbox",
      accelerator: "CommandOrControl+Shift+Space",
      checked: !!state.claudeOpen,
      click: () => {
        showWindow();
        toggleClaude();
      },
    },
    { type: "separator" },
    {
      label: "Aumentar o zoom",
      accelerator: "CommandOrControl+=",
      click: () => stepZoom(1),
    },
    {
      label: "Diminuir o zoom",
      accelerator: "CommandOrControl+-",
      click: () => stepZoom(-1),
    },
    {
      label: "Zoom normal",
      accelerator: "CommandOrControl+0",
      click: () => setZoom(1),
    },
    { type: "separator" },
    {
      label: "Iniciar com o Windows",
      type: "checkbox",
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => {
        app.setLoginItemSettings({ openAtLogin: item.checked });
      },
    },
    { type: "separator" },
    { label: "Sair", click: () => void quit(false) },
    { label: "Sair e desligar o Kan", click: () => void quit(true) },
  ]);

const createTray = () => {
  const icon = nativeImage
    .createFromPath(path.join(ASSETS, "icon.png"))
    .resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip("Aurora");
  tray.setContextMenu(buildTrayMenu());
  tray.on("click", toggleWindow);
};

// ---------- the Start menu: "Aurora", pinned with its own icon ----------

/**
 * Writes the Start menu shortcut with the app's id, so the window and a
 * pinned taskbar icon are one app with Aurora's icon (pinning the bare
 * electron.exe shows Electron's).
 */
/**
 * Showing a notice makes Electron write its own Start menu shortcut with our
 * app id, named "Electron" and pointing at bare electron.exe. Windows then
 * lists that one instead of Aurora.lnk, so it goes. Only one with our id.
 */
const removeStrayShortcut = () => {
  if (process.platform !== "win32" || BUNDLED) return;
  const stray = path.join(
    app.getPath("appData"),
    "Microsoft",
    "Windows",
    "Start Menu",
    "Programs",
    "Electron.lnk",
  );
  if (!existsSync(stray)) return;
  try {
    if (shell.readShortcutLink(stray).appUserModelId === APP_ID)
      rmSync(stray, { force: true });
  } catch {
    // Unreadable: not ours to touch.
  }
};

const writeStartMenuShortcut = () => {
  // The installer makes the shortcut for the installed app.
  if (process.platform !== "win32" || BUNDLED) return;
  const link = path.join(
    app.getPath("appData"),
    "Microsoft",
    "Windows",
    "Start Menu",
    "Programs",
    "Aurora.lnk",
  );
  // Only when missing, or when the installer asks: a test run from another
  // checkout must never repoint the shortcut you pinned.
  const reinstall = process.argv.includes("--install-shortcut");
  removeStrayShortcut();
  if (existsSync(link) && !reinstall) return;
  shell.writeShortcutLink(link, "create", {
    target: process.execPath,
    args: `"${app.getAppPath()}"`,
    cwd: app.getAppPath(),
    // The taskbar draws this shortcut's icon for every window with the same
    // app id (not the window's own), so the cotoco has to be here.
    icon: path.join(ASSETS, "icon-cotoco.ico"),
    iconIndex: 0,
    appUserModelId: APP_ID,
    description: "Aurora",
  });
};

// ---------- the app ----------

// A separate profile (sign-in, data, single-instance lock), to try a build
// beside the Aurora already open.
if (process.env.AURORA_PROFILE)
  app.setPath("userData", path.resolve(process.env.AURORA_PROFILE));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // A second launch: a notice's button (aurora-key://...), or just reopening.
  app.on("second-instance", (_event, argv) => {
    const url = argv.find((arg) => arg.startsWith(`${PROTOCOL}://`));
    if (url) handleProtocol(url);
    else showWindow();
  });
  // Notices' buttons come back through this protocol. In development the
  // app is electron.exe plus this folder, so both are registered.
  if (process.defaultApp)
    app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [
      path.resolve(app.getAppPath()),
    ]);
  else app.setAsDefaultProtocolClient(PROTOCOL);
  // Named, so the shortcut Electron makes for notices is Aurora.lnk (the
  // same one), not a second "Electron.lnk" that hides Aurora in search.
  app.setName("Aurora");
  app.setAppUserModelId(APP_ID);
  nativeTheme.themeSource = "dark";

  void app.whenReady().then(() => {
    if (!BUNDLED && !existsSync(path.join(SCRIPTS, "start-kan.ps1")))
      console.warn(`Kan scripts not found under ${SCRIPTS}; set KAN_ROOT.`);
    writeStartMenuShortcut();
    // Ollama starts when the assistant opens (assistant:wake), not here:
    // most days it's never asked, and its model holds gigabytes of memory.
    registerVault();
    registerFloat();
    registerUpdater(fromKan, () => void quit(false));
    registerClaudeDesktop(fromKan);
    createWindow();
    createTray();
    if (state.floatOpen) setFloatOpen(true);
    globalShortcut.register(FLOAT_SHORTCUT, toggleFloat);
    globalShortcut.register(SHORTCUT, toggleWindow);
    // From anywhere: bring Aurora up with Claude open (or close the panel).
    globalShortcut.register(CLAUDE_SHORTCUT, () => {
      if (!win?.isVisible() || !win.isFocused()) {
        showWindow();
        toggleClaude(true);
      } else toggleClaude();
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
    void session.defaultSession.cookies.flushStore();
    void session.fromPartition("persist:claude").cookies.flushStore();
  });
  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
    // The installed app's server lives and dies with it.
    stopBundledServer();
  });
  // The window only hides, so the app lives on in the tray.
  app.on("window-all-closed", () => undefined);
}
