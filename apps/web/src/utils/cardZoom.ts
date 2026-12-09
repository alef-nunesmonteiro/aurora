/**
 * The zoom a card opens with (the iOS 18 zoom transition): the card you
 * clicked grows into the card panel. Cards say where they are with
 * `data-card-zoom="<publicId>"`; a click on one is remembered here, and the
 * panel, as it opens, draws a plain surface growing from that spot to its
 * own place before its content fades in.
 */

interface Origin {
  publicId: string;
  rect: DOMRect;
  element: HTMLElement;
  at: number;
}

let origin: Origin | null = null;
let isListening = false;

/** Starts remembering which card was clicked (once per page). */
export const listenForCardClicks = () => {
  if (isListening || typeof document === "undefined") return;
  isListening = true;
  document.addEventListener(
    "click",
    (event) => {
      const element = (
        event.target as HTMLElement | null
      )?.closest<HTMLElement>("[data-card-zoom]");
      const publicId = element?.dataset.cardZoom;
      if (!element || !publicId) return;
      origin = {
        publicId,
        rect: element.getBoundingClientRect(),
        element,
        at: Date.now(),
      };
    },
    true,
  );
};

/** iOS's sheet and zoom curve: quick to leave, long, soft landing. */
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
export const ZOOM_MS = 680;

/**
 * Lifts the card just clicked (if it was this card, a moment ago) and grows
 * it into `target`: you see the card itself rise, then it melts into the
 * panel's surface as it reaches its place. Returns whether it zoomed.
 */
export const zoomFromCard = (
  publicId: string,
  target: { left: number; top: number; width: number; height: number },
) => {
  const from = origin;
  origin = null;
  if (
    from?.publicId !== publicId ||
    Date.now() - from.at > 1500 ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return false;

  const { rect } = from;
  const ghost = document.createElement("div");
  Object.assign(ghost.style, {
    position: "fixed",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    borderRadius: "12px",
    background: "#26262a",
    overflow: "hidden",
    zIndex: "60",
    pointerEvents: "none",
  });
  // The card itself rides along at its own size, so you see it lift.
  const copy = from.element.cloneNode(true) as HTMLElement;
  Object.assign(copy.style, {
    position: "absolute",
    left: "0",
    top: "0",
    width: `${rect.width}px`,
    margin: "0",
    visibility: "visible",
    transformOrigin: "0 0",
  });
  ghost.appendChild(copy);
  document.body.appendChild(ghost);
  from.element.style.visibility = "hidden";

  const frame = (box: {
    left: number;
    top: number;
    width: number;
    height: number;
  }) => ({
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  });
  // A beat of lift (a bit bigger, a deeper shadow), then the long glide.
  const lift = 1.04;
  const lifted = {
    left: rect.left - (rect.width * (lift - 1)) / 2,
    top: rect.top - (rect.height * (lift - 1)) / 2,
    width: rect.width * lift,
    height: rect.height * lift,
  };
  const grow = ghost.animate(
    [
      {
        ...frame(rect),
        borderRadius: "12px",
        background: "#26262a",
        boxShadow: "0 2px 8px -2px rgba(0,0,0,0.6)",
        offset: 0,
      },
      {
        ...frame(lifted),
        borderRadius: "13px",
        background: "#2c2c31",
        boxShadow: "0 18px 36px -10px rgba(0,0,0,0.85)",
        offset: 0.14,
      },
      {
        ...frame(target),
        borderRadius: "20px",
        background: "#141416",
        boxShadow: "0 24px 48px -12px rgba(0,0,0,0.8)",
        offset: 1,
      },
    ],
    { duration: ZOOM_MS, easing: EASE, fill: "forwards" },
  );
  // The card's face fades as it grows, leaving the panel's surface.
  copy.animate(
    [
      { opacity: 1, transform: "scale(1)" },
      { opacity: 1, transform: `scale(${lift})`, offset: 0.14 },
      { opacity: 0, transform: `scale(${lift * 1.15})`, offset: 0.55 },
      { opacity: 0, transform: `scale(${lift * 1.15})` },
    ],
    { duration: ZOOM_MS, easing: "ease-out", fill: "forwards" },
  );
  grow.onfinish = () => {
    from.element.style.visibility = "";
    // The panel's content is fading in on top: the copy steps aside.
    const fade = ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 200,
      easing: "ease-out",
      fill: "forwards",
    });
    fade.onfinish = () => ghost.remove();
  };
  return true;
};
