import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export const HAPTIC_EVENT = "kan:haptic";

/** Ask for the page's light wave from a point on screen (a held button). */
export const emitHaptic = (x: number, y: number) =>
  window.dispatchEvent(
    new CustomEvent<{ x: number; y: number }>(HAPTIC_EVENT, {
      detail: { x, y },
    }),
  );

interface Flash {
  id: number;
  x: number;
  y: number;
}

/**
 * What a press feels like without vibration, kept quiet: a soft bloom of
 * light right where it landed, gone in half a second. Nothing under reduced
 * motion.
 */
export function HapticFlash() {
  const [flashes, setFlashes] = useState<Flash[]>([]);
  useEffect(() => {
    let next = 0;
    const onHaptic = (event: Event) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const { x, y } = (event as CustomEvent<{ x: number; y: number }>).detail;
      const id = (next += 1);
      setFlashes((current) => [...current.slice(-2), { id, x, y }]);
      setTimeout(
        () => setFlashes((current) => current.filter((f) => f.id !== id)),
        600,
      );
    };
    window.addEventListener(HAPTIC_EVENT, onHaptic);
    return () => window.removeEventListener(HAPTIC_EVENT, onHaptic);
  }, []);

  if (flashes.length === 0 || typeof document === "undefined") return null;

  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[90] overflow-hidden"
    >
      {flashes.map((flash) => (
        <div
          key={flash.id}
          className="absolute h-40 w-40 -translate-x-1/2 -translate-y-1/2 animate-[haptic-flash_500ms_ease-out_forwards] rounded-full mix-blend-screen"
          style={{
            left: flash.x,
            top: flash.y,
            backgroundImage:
              "radial-gradient(closest-side, rgba(255,255,255,0.16), rgba(90,169,255,0.06) 55%, transparent)",
          }}
        />
      ))}
    </div>,
    document.body,
  );
}
