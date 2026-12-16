/** Exposed by the Aurora desktop app's preload (apps/desktop). */
interface AuroraDesktopCredentials {
  email: string;
  password: string;
}

/** A Windows notification from the floating window, with its buttons. */
interface AuroraDesktopNotice {
  id: string;
  title: string;
  body: string;
  actions: { id: string; label: string }[];
}

/** Updates from the GitHub releases, as the desktop app reports them. */
type AuroraUpdateState =
  | { state: "idle" | "checking" | "none" | "error"; current: string }
  | {
      state: "available" | "downloading" | "installing";
      current: string;
      latest: string;
      notes: string;
      url: string;
      progress?: number;
      failed?: boolean;
    };

interface Window {
  auroraDesktop?: {
    credentials: {
      get: () => Promise<AuroraDesktopCredentials | null>;
      save: (credentials: AuroraDesktopCredentials) => Promise<void>;
      clear: () => Promise<void>;
    };
    /** Starts Ollama, if it's closed, for the assistant's local model. */
    assistant?: {
      wake: () => Promise<void>;
    };
    claude: {
      toggle: () => Promise<void>;
      isOpen: () => Promise<boolean>;
      onChange: (listener: (isOpen: boolean) => void) => () => void;
    };
    /** The floating window: always on top, over other apps. */
    float?: {
      resize: (width: number, height: number) => Promise<void>;
      hide: () => Promise<void>;
      openInAurora: (path: string) => Promise<void>;
      /** From the main window: show or hide it, and follow its state. */
      toggle?: () => Promise<void>;
      isOpen?: () => Promise<boolean>;
      onChange?: (listener: (isOpen: boolean) => void) => () => void;
    };
    /** Writes Aurora into Claude Desktop's config, keeping the rest. */
    claudeDesktop?: {
      status: () => Promise<
        "missing" | "configured" | "not_configured" | "invalid" | null
      >;
      configure: (
        url: string,
        key: string,
      ) => Promise<{ ok: true } | { ok: false; reason: "invalid" | "failed" }>;
    };
    /** Installed app only: check, download and install a new release. */
    update?: {
      state: () => Promise<AuroraUpdateState | null>;
      check: () => Promise<AuroraUpdateState>;
      install: () => Promise<void>;
      onChange: (listener: (state: AuroraUpdateState) => void) => () => void;
    };
    /** Windows notifications, and the button the person pressed on one. */
    notify?: {
      show: (notice: AuroraDesktopNotice) => Promise<void>;
      onAction: (
        listener: (noticeId: string, actionId: string) => void,
      ) => () => void;
    };
  };
}
