import { useId } from "react";

import { twMerge } from "~/utils/twMerge";

/**
 * The streak's character, one look per level: the card with two eyes at 0,
 * 10 and 20 days, an inverted triangle with one heavy-lidded eye at 50, and a
 * white skull at 100. The sky behind it warms from day to dusk, then goes
 * black. Animations live in globals.css under `.streak-mascot`.
 */
const LEVELS = [
  { sky: ["#bfe4ff", "#45b0ff"], aura: null, card: 64 },
  { sky: ["#ffe7b8", "#ffa34d"], aura: "#ffb340", card: 64 },
  { sky: ["#ffb37a", "#e8551f"], aura: "#ff8a2a", card: 52 },
  { sky: ["#ff7a45", "#d61f45"], aura: null, card: 0 },
  { sky: ["#2c2c30", "#000000"], aura: null, card: 0 },
] as const;

const FACE = "#141416";

const EYES = [
  <>
    <rect className="eye" x="-62" y="0" width="40" height="72" rx="20" />
    <rect className="eye" x="0" y="0" width="40" height="72" rx="20" />
  </>,
  <>
    <path
      className="eye"
      d="M-62 14 L-22 14 L-22 56 Q-22 72 -38 72 L-46 72 Q-62 72 -62 56 Z"
    />
    <path
      className="eye"
      d="M0 14 L40 14 L40 56 Q40 72 24 72 L16 72 Q0 72 0 56 Z"
    />
  </>,
  <>
    <path
      className="eye"
      d="M-62 24 L-22 36 L-22 56 Q-22 72 -38 72 L-46 72 Q-62 72 -62 56 Z"
    />
    <path
      className="eye"
      d="M0 36 L40 24 L40 56 Q40 72 24 72 L16 72 Q0 72 0 56 Z"
    />
  </>,
];

const TRIANGLE = "M-86 -64 L86 -64 L0 80 Z";
const SKULL =
  "M0 -128.2 C59.8 -128.2 107.3 -90.2 107.3 -23.8 C107.3 19 99.8 38 99.8 61.8 C99.8 83.6 88.3 90.2 61.8 90.2 C46.5 90.2 46.5 104.5 46.5 114 C46.5 125.4 26.6 129.2 0 129.2 C-26.6 129.2 -46.5 125.4 -46.5 114 C-46.5 104.5 -46.5 90.2 -61.8 90.2 C-88.3 90.2 -99.8 83.6 -99.8 61.8 C-99.8 38 -107.3 19 -107.3 -23.8 C-107.3 -90.2 -59.8 -128.2 0 -128.2 Z";
const SKULL_HOLES = [
  "M-71.2 9.5 C-44.6 20.9 -23.8 28.5 -16.1 38 C-12.3 53.2 -33.2 64.6 -56 64.6 C-77 64.6 -84.5 49.4 -80.8 30.4 C-78.8 19 -77 11.4 -71.2 9.5 Z",
  "M71.2 9.5 C44.6 20.9 23.8 28.5 16.1 38 C12.3 53.2 33.2 64.6 56 64.6 C77 64.6 84.5 49.4 80.8 30.4 C78.8 19 77 11.4 71.2 9.5 Z",
  "M0 46 C5 54 10 64 10 71 C10 77 5 80 0 80 C-5 80 -10 77 -10 71 C-10 64 -5 54 0 46 Z",
];

export const MASCOT_LEVEL_COUNT = LEVELS.length;

export function StreakMascot({
  level,
  lit = true,
  className,
}: {
  /** 0 to 4, from `streakTierOf`. */
  level: number;
  /** Off until today's routine is done: the character waits in grey. */
  lit?: boolean;
  className?: string;
}) {
  const index = Math.max(0, Math.min(LEVELS.length - 1, level));
  const look = LEVELS[index] ?? LEVELS[0];
  const id = useId().replace(/:/g, "");

  return (
    <svg
      viewBox="-150 -150 300 300"
      aria-hidden="true"
      className={twMerge(
        "streak-mascot transition-[filter,opacity] duration-500",
        `streak-mascot-${index}`,
        !lit && "opacity-70 grayscale",
        className,
      )}
    >
      <defs>
        <clipPath id={`${id}c`}>
          <rect x="-150" y="-150" width="300" height="300" rx="82" />
        </clipPath>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={look.sky[0]} />
          <stop offset="1" stopColor={look.sky[1]} />
        </linearGradient>
        {look.aura && (
          <radialGradient
            id={`${id}a`}
            cx="0"
            cy="30"
            r="150"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor={look.aura} stopOpacity=".9" />
            <stop offset=".6" stopColor={look.aura} stopOpacity=".25" />
            <stop offset="1" stopColor={look.aura} stopOpacity="0" />
          </radialGradient>
        )}
      </defs>
      <g clipPath={`url(#${id}c)`}>
        <rect
          x="-150"
          y="-150"
          width="300"
          height="300"
          fill={`url(#${id}s)`}
        />
        {look.aura && (
          <circle
            className="aura"
            cx="0"
            cy="30"
            r="150"
            fill={`url(#${id}a)`}
          />
        )}
        {index <= 2 && (
          <g className="body">
            <g transform="rotate(6 0 30)">
              <rect
                x="-112"
                y="-70"
                width="224"
                height="200"
                rx={look.card}
                fill={FACE}
              />
              <g className="eyes" fill="#fff">
                {EYES[index]}
              </g>
            </g>
          </g>
        )}
        {index === 3 && (
          <g transform="translate(0 -2)">
            <defs>
              <mask
                id={`${id}t`}
                maskUnits="userSpaceOnUse"
                x="-150"
                y="-150"
                width="300"
                height="300"
              >
                <path
                  d={TRIANGLE}
                  fill="#fff"
                  stroke="#fff"
                  strokeWidth="48"
                  strokeLinejoin="round"
                />
              </mask>
            </defs>
            <path
              d={TRIANGLE}
              fill={FACE}
              stroke={FACE}
              strokeWidth="48"
              strokeLinejoin="round"
            />
            <g mask={`url(#${id}t)`}>
              <g className="wander">
                <g className="lid" transform="translate(0 -10)">
                  <path
                    d="M-30 0 C-25 -14 -13 -22 0 -22 C13 -22 25 -14 30 0 C25 14 13 22 0 22 C-13 22 -25 14 -30 0 Z"
                    fill="#fff"
                  />
                  <path
                    d="M-36 -30 L36 -30 L36 -12 C22 -5 -22 -5 -36 -12 Z"
                    fill={FACE}
                  />
                </g>
              </g>
            </g>
          </g>
        )}
        {index === 4 && (
          <g className="skull">
            <g transform="translate(0 2) scale(.8)">
              <defs>
                <mask
                  id={`${id}k`}
                  maskUnits="userSpaceOnUse"
                  x="-200"
                  y="-200"
                  width="400"
                  height="400"
                >
                  <rect
                    x="-200"
                    y="-200"
                    width="400"
                    height="400"
                    fill="#fff"
                  />
                  {SKULL_HOLES.map((d) => (
                    <path key={d} d={d} fill="#000" />
                  ))}
                </mask>
              </defs>
              <path d={SKULL} fill="#fff" mask={`url(#${id}k)`} />
            </g>
          </g>
        )}
      </g>
    </svg>
  );
}
