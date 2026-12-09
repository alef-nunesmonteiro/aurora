import dynamic from "next/dynamic";

/**
 * The text editors, loaded on their own so Tiptap stays out of the board's
 * first load. They're fetched once the page is idle, so an opened card
 * rarely waits for them.
 */
const loadEditor = () => import("./Editor");
const loadPlainTextEditor = () => import("./PlainTextEditor");

export const LazyEditor = dynamic(loadEditor, { ssr: false });

export const LazyPlainTextEditor = dynamic(loadPlainTextEditor, {
  ssr: false,
});

if (typeof window !== "undefined") {
  const preload = () => {
    void loadEditor();
    void loadPlainTextEditor();
  };
  if ("requestIdleCallback" in window) window.requestIdleCallback(preload);
  else setTimeout(preload, 2_000);
}
