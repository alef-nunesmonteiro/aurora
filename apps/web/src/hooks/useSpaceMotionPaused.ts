import { useSyncExternalStore } from "react";

const STORAGE_KEY = "kan_space-motion-paused";
const CHANGE_EVENT = `${STORAGE_KEY}-change`;

const getSnapshot = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
};

export const setSpaceMotionPaused = (paused: boolean) => {
  try {
    localStorage.setItem(STORAGE_KEY, String(paused));
  } catch {
    // Without storage the scenes keep moving, which is the default.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

const subscribe = (onStoreChange: () => void) => {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) onStoreChange();
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener(CHANGE_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(CHANGE_EVENT, onStoreChange);
  };
};

/** Whether the viewer paused the animated backdrops, remembered per browser. */
export const useSpaceMotionPaused = () =>
  useSyncExternalStore(subscribe, getSnapshot, () => false);
