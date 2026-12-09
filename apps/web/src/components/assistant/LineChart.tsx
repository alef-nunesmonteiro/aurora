import { useEffect, useState } from "react";

const W = 360;
const H = 100;
const ACCENT = "#0a84ff";

export interface LineSeries {
  key: string;
  values: number[];
}

/** A smooth path through the points, curving between each pair. */
function pathOf(points: [number, number][]) {
  const [first, ...rest] = points;
  if (!first) return "";
  let d = `M${first[0]},${first[1]}`;
  let previous = first;
  for (const point of rest) {
    const cx = (previous[0] + point[0]) / 2;
    d += ` C${cx},${previous[1]} ${cx},${point[1]} ${point[0]},${point[1]}`;
    previous = point;
  }
  return d;
}

/**
 * Lines over a few weeks. One series is in the accent, the others stay
 * grey behind it; each line draws itself in when it appears.
 */
export function LineChart({
  series,
  labels,
  highlight,
  fill = false,
  ariaLabel,
}: {
  series: LineSeries[];
  labels: string[];
  highlight?: string;
  /** A faint area under the highlighted line. */
  fill?: boolean;
  ariaLabel: string;
}) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setDrawn(true), 80);
    return () => clearTimeout(timer);
  }, []);

  const n = Math.max(labels.length, 2);
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const x = (i: number) => i * (W / (n - 1));
  const y = (v: number) => H - (v / max) * (H - 8) - 4;
  // The highlighted line goes last so it's drawn on top.
  const ordered = [...series].sort(
    (a, b) => Number(a.key === highlight) - Number(b.key === highlight),
  );

  return (
    <svg
      viewBox={`0 0 ${W} ${H + 18}`}
      role="img"
      aria-label={ariaLabel}
      data-drawn={drawn}
      className="block h-[120px] w-full overflow-visible"
    >
      {[0, 0.5, 1].map((f) => (
        <line
          key={f}
          x1="0"
          x2={W}
          y1={y(max * f)}
          y2={y(max * f)}
          stroke="var(--isl-sep)"
          strokeWidth="1"
          strokeDasharray="2 4"
        />
      ))}
      {ordered.map((s) => {
        const on = s.key === highlight;
        const colour = on ? ACCENT : "var(--isl-sep)";
        const points = s.values.map((v, i) => [x(i), y(v)] as [number, number]);
        const d = pathOf(points);
        const last = points.at(-1);
        return (
          <g key={s.key} className="transition-opacity duration-200">
            {fill && on && (
              <path
                d={`${d} L${W},${H} L0,${H}Z`}
                fill={ACCENT}
                opacity=".12"
              />
            )}
            <path
              className="assistant-line"
              d={d}
              fill="none"
              stroke={colour}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ ["--len" as string]: W * 2.2 }}
            />
            {last && (
              <circle
                cx={last[0]}
                cy={last[1]}
                r="3"
                fill={colour}
                className={
                  drawn
                    ? "opacity-100 transition-opacity delay-[900ms] duration-300"
                    : "opacity-0"
                }
              />
            )}
          </g>
        );
      })}
      {labels.map((label, i) =>
        label ? (
          <text
            key={i}
            x={x(i)}
            y={H + 14}
            textAnchor={
              i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"
            }
            fontSize="10"
            fill="var(--isl-fg3)"
          >
            {label}
          </text>
        ) : null,
      )}
    </svg>
  );
}
