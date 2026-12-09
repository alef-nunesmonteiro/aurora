/** Ring colours, like the Activity rings: one hue each, readable on black. */
export const RING = {
  cards: "#fa114f",
  routines: "#92e82a",
  focus: "#1eeaef",
} as const;

/**
 * One activity ring: a faint track and the share done over it, starting at
 * the top. Drawn in an SVG whose centre is `centre`; the default fits a
 * 120x120 viewBox.
 */
export function RingArc({
  radius,
  share,
  colour,
  centre = 60,
  width = 12,
}: {
  radius: number;
  share: number;
  colour: string;
  centre?: number;
  width?: number;
}) {
  const circumference = 2 * Math.PI * radius;
  const shown = Math.min(Math.max(share, 0), 1);
  return (
    <>
      <circle
        cx={centre}
        cy={centre}
        r={radius}
        fill="none"
        stroke={colour}
        strokeOpacity="0.18"
        strokeWidth={width}
      />
      <circle
        cx={centre}
        cy={centre}
        r={radius}
        fill="none"
        stroke={colour}
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={`${circumference * shown} ${circumference}`}
        transform={`rotate(-90 ${centre} ${centre})`}
        className="transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none"
        opacity={shown > 0 ? 1 : 0}
      />
    </>
  );
}
