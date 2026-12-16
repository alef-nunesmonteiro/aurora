import { contextBridge, ipcRenderer } from "electron";

/**
 * What the desktop app offers the Kan page: a sign-in kept encrypted by
 * Windows (Electron's safeStorage, DPAPI), readable only by this account.
 */
interface Credentials {
  email: string;
  password: string;
}

contextBridge.exposeInMainWorld("auroraDesktop", {
  credentials: {
    get: (): Promise<Credentials | null> =>
      ipcRenderer.invoke("credentials:get"),
    save: (credentials: Credentials): Promise<void> =>
      ipcRenderer.invoke("credentials:save", credentials),
    clear: (): Promise<void> => ipcRenderer.invoke("credentials:clear"),
  },
  // The assistant's local model: start Ollama when the assistant opens.
  assistant: {
    wake: (): Promise<void> => ipcRenderer.invoke("assistant:wake"),
  },
  // The Claude panel: open or close it, and follow its state.
  claude: {
    toggle: (): Promise<void> => ipcRenderer.invoke("claude:toggle"),
    isOpen: (): Promise<boolean> => ipcRenderer.invoke("claude:is-open"),
    onChange: (listener: (isOpen: boolean) => void) => {
      const handler = (_event: unknown, isOpen: boolean) => listener(isOpen);
      ipcRenderer.on("claude:state", handler);
      return () => {
        ipcRenderer.removeListener("claude:state", handler);
      };
    },
  },
  // The floating window: fit it to its content, hide it, open Aurora.
  float: {
    resize: (width: number, height: number): Promise<void> =>
      ipcRenderer.invoke("float:resize", width, height),
    hide: (): Promise<void> => ipcRenderer.invoke("float:hide"),
    openInAurora: (target: string): Promise<void> =>
      ipcRenderer.invoke("float:open-in-aurora", target),
    toggle: (): Promise<void> => ipcRenderer.invoke("float:toggle"),
    isOpen: (): Promise<boolean> => ipcRenderer.invoke("float:is-open"),
    onChange: (listener: (isOpen: boolean) => void) => {
      const handler = (_event: unknown, isOpen: boolean) => listener(isOpen);
      ipcRenderer.on("float:state", handler);
      return () => {
        ipcRenderer.removeListener("float:state", handler);
      };
    },
  },
  // Windows notices with buttons; a press comes back as an action.
  notify: {
    show: (notice: {
      id: string;
      title: string;
      body: string;
      actions: { id: string; label: string }[];
    }): Promise<void> => ipcRenderer.invoke("notify:show", notice),
    onAction: (listener: (noticeId: string, actionId: string) => void) => {
      const handler = (_event: unknown, noticeId: string, actionId: string) =>
        listener(noticeId, actionId);
      ipcRenderer.on("notify:action", handler);
      return () => {
        ipcRenderer.removeListener("notify:action", handler);
      };
    },
  },
  // Writing Aurora into Claude Desktop's config (MCP).
  claudeDesktop: {
    status: (): Promise<string | null> =>
      ipcRenderer.invoke("claude-desktop:status"),
    configure: (url: string, key: string): Promise<unknown> =>
      ipcRenderer.invoke("claude-desktop:configure", url, key),
  },
  // Updates from the GitHub releases: the state, a check, the install.
  update: {
    state: (): Promise<unknown> => ipcRenderer.invoke("update:state"),
    check: (): Promise<unknown> => ipcRenderer.invoke("update:check"),
    install: (): Promise<void> => ipcRenderer.invoke("update:install"),
    onChange: (listener: (state: unknown) => void) => {
      const handler = (_event: unknown, state: unknown) => listener(state);
      ipcRenderer.on("update:state", handler);
      return () => {
        ipcRenderer.removeListener("update:state", handler);
      };
    },
  },
});
