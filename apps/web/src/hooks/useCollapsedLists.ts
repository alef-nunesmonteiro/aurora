import { useCallback, useMemo, useSyncExternalStore } from "react";

const STORAGE_KEY = "kan_collapsed-lists";
const CHANGE_EVENT = `${STORAGE_KEY}-change`;

// The raw string is the snapshot, so it stays referentially stable between reads.
const getSnapshot = (): string | null => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

const parse = (raw: string | null): Set<string> => {
  if (!raw) return new Set();
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((id): id is string => typeof id === "string"))
      : new Set();
  } catch {
    return new Set();
  }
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

const toggleCollapsedList = (listPublicId: string) => {
  const collapsed = parse(getSnapshot());
  if (collapsed.has(listPublicId)) collapsed.delete(listPublicId);
  else collapsed.add(listPublicId);

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...collapsed]));
  } catch {
    // Collapsing is a convenience; without storage the lists stay expanded.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

/** Which lists the viewer has collapsed, remembered per browser. */
export const useCollapsedLists = () => {
  const raw = useSyncExternalStore(subscribe, getSnapshot, () => null);
  const collapsed = useMemo(() => parse(raw), [raw]);

  const isCollapsed = useCallback(
    (listPublicId: string) => collapsed.has(listPublicId),
    [collapsed],
  );

  return { isCollapsed, toggleCollapsed: toggleCollapsedList };
};
