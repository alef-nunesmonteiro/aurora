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

interface Window {
  auroraDesktop?: {
    credentials: {
      get: () => Promise<AuroraDesktopCredentials | null>;
      save: (credentials: AuroraDesktopCredentials) => Promise<void>;
      clear: () => Promise<void>;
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
    /** Windows notifications, and the button the person pressed on one. */
    notify?: {
      show: (notice: AuroraDesktopNotice) => Promise<void>;
      onAction: (
        listener: (noticeId: string, actionId: string) => void,
      ) => () => void;
    };
  };
}
