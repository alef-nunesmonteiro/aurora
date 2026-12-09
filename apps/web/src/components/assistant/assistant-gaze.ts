/**
 * Where Aurora's eyes look: the pointer, or for a moment the caret while
 * you type. Shared by every logo on screen, so they all look at the same
 * thing. Also carries the "hop" (a message was sent) to every logo.
 */
const HOP_EVENT = "aurora:hop";
const TYPING_HOLD_MS = 1200;

let target: { x: number; y: number } | null = null;
let typingUntil = 0;
let listening = false;

const listen = () => {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener(
    "pointermove",
    (event) => {
      if (Date.now() < typingUntil) return;
      target = { x: event.clientX, y: event.clientY };
    },
    { passive: true },
  );
};

/** The point the eyes should face, or null before the pointer has moved. */
export const gazeTarget = () => {
  listen();
  return target;
};

/** Field styles that change where the text lands, copied to the mirror. */
const MIRRORED = [
  "boxSizing",
  "width",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "letterSpacing",
  "lineHeight",
  "textTransform",
  "wordSpacing",
  "tabSize",
] as const;

/**
 * Where the caret is on screen: a hidden copy of the field with the same
 * font, padding and wrapping, holding the text up to the caret and a marker.
 */
const caretPoint = (field: HTMLTextAreaElement | HTMLInputElement) => {
  const box = field.getBoundingClientRect();
  const style = getComputedStyle(field);
  const mirror = document.createElement("div");
  for (const key of MIRRORED) mirror.style[key] = style[key];
  Object.assign(mirror.style, {
    position: "fixed",
    visibility: "hidden",
    top: "0",
    left: "-9999px",
    whiteSpace: field instanceof HTMLTextAreaElement ? "pre-wrap" : "pre",
    overflowWrap: "break-word",
  });
  const caret = field.selectionEnd ?? field.value.length;
  mirror.textContent = field.value.slice(0, caret);
  const marker = document.createElement("span");
  marker.textContent = "​";
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  const x = marker.offsetLeft - field.scrollLeft;
  const y = marker.offsetTop - field.scrollTop + marker.offsetHeight / 2;
  mirror.remove();
  return {
    x: box.left + Math.min(Math.max(x, 0), box.width),
    y: box.top + Math.min(Math.max(y, 0), box.height),
  };
};

/**
 * Look at the caret for a moment: as you type, and as it moves with the
 * arrows or a click, the eyes follow the letters being written.
 */
export const lookAtCaret = (field: HTMLTextAreaElement | HTMLInputElement) => {
  target = caretPoint(field);
  typingUntil = Date.now() + TYPING_HOLD_MS;
};

/** Whether you're typing right now (the eyes blink faster). */
export const isTyping = () => Date.now() < typingUntil;

/** Every logo hops once, with a green glow: a message went out. */
export const hop = () => {
  typingUntil = 0;
  window.dispatchEvent(new Event(HOP_EVENT));
};

export const onHop = (handler: () => void) => {
  window.addEventListener(HOP_EVENT, handler);
  return () => window.removeEventListener(HOP_EVENT, handler);
};
