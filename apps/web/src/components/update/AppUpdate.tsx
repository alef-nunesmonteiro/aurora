import { t } from "@lingui/core/macro";
import { useEffect, useState } from "react";
import { HiOutlineArrowDownTray, HiXMark } from "react-icons/hi2";

import { twMerge } from "~/utils/twMerge";

const DISMISSED_KEY = "aurora:update-dismissed";

const desktopUpdate = () =>
  typeof window === "undefined" ? undefined : window.auroraDesktop?.update;

/** The installed app's update state; null outside the desktop app. */
export function useAppUpdate() {
  const [state, setState] = useState<AuroraUpdateState | null>(null);
  useEffect(() => {
    const update = desktopUpdate();
    if (!update) return;
    let alive = true;
    void update.state().then((value) => {
      if (alive) setState(value);
    });
    const off = update.onChange(setState);
    return () => {
      alive = false;
      off();
    };
  }, []);
  return {
    state,
    check: () => void desktopUpdate()?.check(),
    install: () => void desktopUpdate()?.install(),
  };
}

type Pending = Extract<AuroraUpdateState, { latest: string }>;
const pending = (state: AuroraUpdateState | null): state is Pending =>
  !!state && "latest" in state;

function Progress({ state }: { state: Pending }) {
  if (state.state === "installing")
    return (
      <p className="mt-2 text-xs text-light-900 dark:text-dark-900">
        {t`Ready. Restarting Aurora…`}
      </p>
    );
  const progress = state.progress ?? 0;
  return (
    <div className="mt-2">
      <div
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t`Downloading the update`}
        className="h-1.5 overflow-hidden rounded-full bg-light-300 dark:bg-dark-300"
      >
        <div
          className="h-full rounded-full bg-blue-500 transition-[width] duration-200"
          style={{ width: `${progress}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-light-900 dark:text-dark-900">
        {t`Downloading… ${progress}%`}
      </p>
    </div>
  );
}

/** In the user menu: the new version, or "Check for updates". */
export function UpdateMenuCard() {
  const { state, check, install } = useAppUpdate();
  if (!state) return null;
  if (!pending(state))
    return (
      <button
        type="button"
        onClick={(event) => {
          // Checks without closing the menu, so the answer shows here.
          event.preventDefault();
          check();
        }}
        className="w-full px-2.5 pb-1 text-center text-xs text-light-800 hover:text-light-1000 dark:text-dark-800 dark:hover:text-dark-1000"
      >
        {state.state === "checking"
          ? t`Checking…`
          : state.state === "none"
            ? t`You're on the latest version`
            : state.state === "error"
              ? t`Couldn't check. Try again`
              : t`Check for updates`}
      </button>
    );
  return (
    <div className="m-1 rounded-lg bg-blue-500/10 p-2.5 ring-1 ring-blue-500/30">
      <p className="text-[13px] font-semibold text-neutral-900 dark:text-dark-1000">
        {t`Aurora ${state.latest} is available`}
      </p>
      {state.state === "available" ? (
        <>
          {state.failed && (
            <p className="mt-0.5 text-xs text-red-500">
              {t`The download failed. Check your internet and try again.`}
            </p>
          )}
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              install();
            }}
            className="mt-2 rounded-md bg-blue-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-600"
          >
            {t`Update now`}
          </button>
        </>
      ) : (
        <Progress state={state} />
      )}
    </div>
  );
}

/**
 * The notice when a new version shows up. "Later" hides it until the next
 * version; the user menu keeps offering it.
 */
export function UpdateToast() {
  const { state, install } = useAppUpdate();
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(DISMISSED_KEY));
    } catch {
      // Blocked storage: the notice shows each time, nothing worse.
    }
  }, []);
  if (!pending(state)) return null;
  const busy = state.state !== "available";
  if (!busy && dismissed === state.latest) return null;

  const later = () => {
    setDismissed(state.latest);
    try {
      localStorage.setItem(DISMISSED_KEY, state.latest);
    } catch {
      // Hidden for this session only.
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={twMerge(
        "fixed right-4 bottom-20 z-[80] flex w-[min(360px,calc(100vw-32px))] gap-3 rounded-panel bg-light-50 p-3.5 ring-1 shadow-float ring-light-300 dark:bg-dark-100 dark:ring-dark-300",
      )}
    >
      <span
        aria-hidden="true"
        className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-blue-500/15 text-blue-600 dark:text-blue-300"
      >
        <HiOutlineArrowDownTray className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-semibold text-neutral-900 dark:text-dark-1000">
          {t`Aurora ${state.latest} is available`}
        </p>
        <p className="text-xs text-light-900 dark:text-dark-900">
          {t`You're on ${state.current}. It takes about 30 seconds and Aurora restarts on its own. Your data stays.`}
        </p>
        {state.failed && (
          <p className="mt-1 text-xs text-red-500">
            {t`The download failed. Check your internet and try again.`}
          </p>
        )}
        {busy ? (
          <Progress state={state} />
        ) : (
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={install}
              className="rounded-md bg-blue-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-600"
            >
              {t`Update now`}
            </button>
            <button
              type="button"
              onClick={later}
              className="rounded-md px-3 py-1.5 text-xs font-semibold text-light-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-200"
            >
              {t`Later`}
            </button>
          </div>
        )}
      </div>
      {!busy && (
        <button
          type="button"
          onClick={later}
          aria-label={t`Close`}
          className="-mt-1 -mr-1 h-7 w-7 flex-none rounded-md text-light-800 hover:bg-light-200 dark:text-dark-800 dark:hover:bg-dark-200"
        >
          <HiXMark className="mx-auto h-4 w-4" />
        </button>
      )}
    </div>
  );
}
