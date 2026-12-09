import { useEffect, useId, useRef } from "react";

import { StreakMascot } from "~/components/StreakMascot";
import { useLogoLevel } from "~/utils/streakLevel";
import { twMerge } from "~/utils/twMerge";
import { gazeTarget, isTyping, onHop } from "./assistant-gaze";

/** How far the eyes travel, in the logo's own units (the card is 224 wide). */
const REACH_X = 26;
const REACH_Y = 18;
/** Beyond this distance (px) the eyes are fully turned. */
const FULL_TURN_PX = 260;

/**
 * The Aurora icon (public/icon.svg): one black card with two eyes, tilted a
 * little, over the day sky. Alive, the eyes follow the pointer (or the
 * caret while you type), blink now and then, and the logo hops with a green
 * glow when a message goes out. Busy, the eyes look around on their own.
 * With a long routine streak it takes the streak's look instead
 * (StreakMascot).
 */
export function AssistantLogo({
  className,
  alive = false,
  busy = false,
  bounce = false,
  sleepy = false,
}: {
  className?: string;
  alive?: boolean;
  busy?: boolean;
  /** Keeps hopping: something new is waiting. */
  bounce?: boolean;
  /** The model is off: the eyes half close and stop blinking. */
  sleepy?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const level = useLogoLevel();
  const clipId = `assistant-logo-clip-${id}`;
  const skyId = `assistant-logo-sky-${id}`;
  const svgRef = useRef<SVGSVGElement>(null);
  const eyesRef = useRef<SVGGElement>(null);

  // Follow the gaze target, every frame while alive.
  useEffect(() => {
    const eyesNode = eyesRef.current;
    if (!alive || !eyesNode) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const aim = () => {
      const svg = svgRef.current;
      const eyes = eyesRef.current;
      const target = gazeTarget();
      if (svg && eyes && target) {
        const box = svg.getBoundingClientRect();
        const dx = target.x - (box.left + box.width / 2);
        const dy = target.y - (box.top + box.height / 2);
        const distance = Math.hypot(dx, dy) || 1;
        const reach = Math.min(1, distance / FULL_TURN_PX);
        eyes.setAttribute(
          "transform",
          `translate(${((dx / distance) * REACH_X * reach).toFixed(1)} ${((dy / distance) * REACH_Y * reach).toFixed(1)})`,
        );
      }
      frame = requestAnimationFrame(aim);
    };
    frame = requestAnimationFrame(aim);
    return () => {
      cancelAnimationFrame(frame);
      eyesNode.removeAttribute("transform");
    };
  }, [alive, level]);

  // Blink now and then; more often while you type.
  useEffect(() => {
    if (!alive) return;
    let timer: ReturnType<typeof setTimeout>;
    const blink = () => {
      const svg = svgRef.current;
      if (svg) {
        svg.classList.remove("blink");
        void svg.getBoundingClientRect();
        svg.classList.add("blink");
      }
      timer = setTimeout(
        blink,
        isTyping() ? 900 + Math.random() * 600 : 2200 + Math.random() * 3200,
      );
    };
    timer = setTimeout(blink, 1200 + Math.random() * 1500);
    return () => clearTimeout(timer);
  }, [alive, level]);

  // Hop when a message goes out.
  useEffect(
    () =>
      onHop(() => {
        const svg = svgRef.current;
        if (!svg) return;
        svg.classList.remove("hop");
        void svg.getBoundingClientRect();
        svg.classList.add("hop");
      }),
    [],
  );

  // Past the first level the logo has grown up with the streak.
  if (level > 0)
    return (
      <StreakMascot
        level={level}
        className={twMerge("h-[34px] w-[34px] flex-none", className)}
      />
    );

  return (
    <svg
      ref={svgRef}
      viewBox="-150 -150 300 300"
      aria-hidden="true"
      data-busy={busy}
      data-bounce={bounce}
      data-sleepy={sleepy}
      className={twMerge(
        "assistant-logo h-[34px] w-[34px] flex-none overflow-visible",
        className,
      )}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="-150" y="-150" width="300" height="300" rx="82" />
        </clipPath>
        <linearGradient id={skyId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#bfe4ff" />
          <stop offset="1" stopColor="#45b0ff" />
        </linearGradient>
      </defs>
      <g className="body">
        <g clipPath={`url(#${clipId})`}>
          <rect
            x="-150"
            y="-150"
            width="300"
            height="300"
            fill={`url(#${skyId})`}
          />
          <g transform="rotate(6 0 30)">
            <rect
              x="-112"
              y="-70"
              width="224"
              height="200"
              rx="64"
              fill="#141416"
            />
            <g ref={eyesRef}>
              <g className="eyes">
                <rect
                  className="eye"
                  x="-62"
                  y="0"
                  width="40"
                  height="72"
                  rx="20"
                  fill="#fff"
                />
                <rect
                  className="eye"
                  x="0"
                  y="0"
                  width="40"
                  height="72"
                  rx="20"
                  fill="#fff"
                />
              </g>
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
