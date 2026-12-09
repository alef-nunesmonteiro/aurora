import { useId } from "react";

import { twMerge } from "~/utils/twMerge";

/**
 * The Aurora card in one colour, its eyes cut out: a faint white like the
 * corner "Aurora" mark, turning to the same liquid chrome when the pointer
 * finds it, while the eyes look around.
 */
export function AskMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const maskId = `ask-mark-eyes-${id}`;
  const chromeId = `ask-mark-chrome-${id}`;
  return (
    <svg
      viewBox="-120 -110 240 240"
      aria-hidden="true"
      className={twMerge(
        "ask-mark h-[17px] w-[17px] overflow-visible",
        className,
      )}
    >
      <defs>
        <linearGradient id={chromeId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff9d4d" />
          <stop offset="0.35" stopColor="#fff6e8" />
          <stop offset="0.65" stopColor="#8ec5ff" />
          <stop offset="1" stopColor="#b9a6ff" />
        </linearGradient>
        <mask id={maskId}>
          <rect x="-150" y="-150" width="300" height="300" fill="#fff" />
          <g className="ask-mark-eyes">
            <rect x="-62" y="0" width="40" height="72" rx="20" fill="#000" />
            <rect x="12" y="0" width="40" height="72" rx="20" fill="#000" />
          </g>
        </mask>
      </defs>
      <g transform="rotate(6 0 30)">
        <rect
          className="ask-mark-rest"
          x="-112"
          y="-70"
          width="224"
          height="200"
          rx="64"
          mask={`url(#${maskId})`}
        />
        <rect
          className="ask-mark-chrome"
          x="-112"
          y="-70"
          width="224"
          height="200"
          rx="64"
          fill={`url(#${chromeId})`}
          mask={`url(#${maskId})`}
        />
      </g>
    </svg>
  );
}
