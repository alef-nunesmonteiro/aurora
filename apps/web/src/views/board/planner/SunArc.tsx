import { t } from "@lingui/core/macro";
import { useEffect, useRef, useState } from "react";

// Manaus, where the board's default time zone is. Good to a few minutes
// anywhere in the same time zone.
const LATITUDE = -3.1;
const LONGITUDE = -60.02;

const RAD = Math.PI / 180;

/**
 * Sunrise and sunset for a day (NOAA's simplified solar equations), as
 * Dates. Accurate to a minute or two, plenty for a sense of the day.
 */
export const sunTimes = (
  date: Date,
  latitude = LATITUDE,
  longitude = LONGITUDE,
) => {
  const start = Date.UTC(date.getFullYear(), 0, 0);
  const dayOfYear = Math.floor(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - start) /
      86_400_000,
  );
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  const equationOfTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const declination =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const hourAngle =
    Math.acos(
      Math.cos(90.833 * RAD) /
        (Math.cos(latitude * RAD) * Math.cos(declination)) -
        Math.tan(latitude * RAD) * Math.tan(declination),
    ) / RAD;
  const noonUtcMinutes = 720 - 4 * longitude - equationOfTime;
  const midnightUtc = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  );
  // The local calendar day maps to these UTC minutes (west of Greenwich the
  // values land later the same UTC day).
  return {
    sunrise: new Date(midnightUtc + (noonUtcMinutes - 4 * hourAngle) * 60_000),
    sunset: new Date(midnightUtc + (noonUtcMinutes + 4 * hourAngle) * 60_000),
  };
};

const formatTime = (date: Date) =>
  date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

const durationLabel = (ms: number) => {
  const minutes = Math.max(Math.round(ms / 60_000), 0);
  const hours = Math.floor(minutes / 60);
  return hours
    ? `${hours}h${String(minutes % 60).padStart(2, "0")}`
    : `${minutes}min`;
};

// The whole day as one curve, like the Weather app's sunrise and sunset
// tile: midnight to midnight left to right, the horizon across the card,
// the sun riding above it by day and dipping below it at night.
const HEIGHT = 52;
const HORIZON = 30;
const AMPLITUDE = 20;
const DAY_MS = 86_400_000;

/** A half sun on the horizon with an arrow: up for sunrise, down for sunset. */
function HorizonSunIcon({ setting = false }: { setting?: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className="h-3.5 w-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M1.5 12.5h13" />
      <path d="M4.5 12.5a3.5 3.5 0 0 1 7 0" />
      <path d="M8 2.5v4" />
      <path d={setting ? "M6.2 4.8 8 6.5l1.8-1.7" : "M6.2 4.2 8 2.5l1.8 1.7"} />
    </svg>
  );
}

const OPEN_STORAGE_KEY = "kan_sun-arc-open";

/**
 * Sun arc: one quiet line by default (the next sunrise or sunset and how long
 * until it), so the agenda keeps the room. A click opens the full card with
 * the day's curve; a click on its header folds it again.
 */
export function SunArc() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(interval);
  }, []);

  // Opens with the app; folding it holds until the next launch.
  const [isOpen, setIsOpen] = useState(true);
  useEffect(() => {
    try {
      setIsOpen(sessionStorage.getItem(OPEN_STORAGE_KEY) !== "0");
    } catch {
      // Stays open.
    }
  }, []);
  const toggle = (open: boolean) => {
    setIsOpen(open);
    try {
      sessionStorage.setItem(OPEN_STORAGE_KEY, open ? "1" : "0");
    } catch {
      // Not remembered.
    }
  };

  // Drawn at the card's real width, so the curve runs edge to edge.
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(300);
  useEffect(() => {
    const element = boxRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setWidth(Math.max(element.clientWidth, 120)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [isOpen]);

  const { sunrise, sunset } = sunTimes(now);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const at = (date: Date) => (date.getTime() - midnight.getTime()) / DAY_MS;
  const rise = at(sunrise);
  const set = at(sunset);
  const noon = (rise + set) / 2;
  // Zero at sunrise and sunset, positive by day, negative at night.
  const offset = Math.cos(2 * Math.PI * (rise - noon));
  const peak = 1 - offset;
  const height = (fraction: number) =>
    (Math.cos(2 * Math.PI * (fraction - noon)) - offset) / peak;
  const point = (fraction: number) => ({
    x: fraction * width,
    y: HORIZON - height(fraction) * AMPLITUDE,
  });
  const curve = (from: number, to: number) => {
    const steps = 140;
    let path = "";
    for (let i = 0; i <= steps; i += 1) {
      const { x, y } = point(from + ((to - from) * i) / steps);
      path += `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    }
    return path;
  };

  const nowFraction = Math.min(Math.max(at(now), 0), 1);
  const sun = point(nowFraction);
  const isDay = nowFraction >= rise && nowFraction <= set;
  const isEvening = nowFraction > set;
  // The headline is the next change of light (tomorrow's sunrise at night).
  const next = isDay
    ? sunset
    : isEvening
      ? sunTimes(tomorrow).sunrise
      : sunrise;
  const dayFill = `${curve(rise, set)}L${(set * width).toFixed(1)},${HORIZON}L${(rise * width).toFixed(1)},${HORIZON}Z`;

  const untilNext = t`In ${durationLabel(next.getTime() - now.getTime())}`;

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => toggle(true)}
        aria-expanded={false}
        aria-label={t`Show sun arc`}
        className="dark flex w-full items-center gap-2 rounded-column bg-gradient-to-b from-[#1b2a44] to-[#0d1424] px-3 py-1.5 text-left text-xs text-white/70 transition-colors hover:text-white"
      >
        <HorizonSunIcon setting={isDay} />
        <span>{isDay ? t`Sunset` : t`Sunrise`}</span>
        <span className="font-mono text-white tabular-nums">
          {formatTime(next)}
        </span>
        <span className="ml-auto text-white/50 tabular-nums">{untilNext}</span>
      </button>
    );
  }

  return (
    <section
      aria-label={t`Sun arc`}
      className="dark relative overflow-hidden rounded-panel bg-gradient-to-b from-[#1b2a44] to-[#0d1424] px-3.5 pt-2.5 pb-2"
    >
      <button
        type="button"
        onClick={() => toggle(false)}
        aria-expanded
        aria-label={t`Hide sun arc`}
        className="flex w-full items-end justify-between gap-3 text-left"
      >
        <span className="block">
          <span className="flex items-center gap-1 text-caption font-semibold tracking-[0.06em] text-white/55 uppercase">
            <HorizonSunIcon setting={isDay} />
            {isDay ? t`Sunset` : t`Sunrise`}
          </span>
          <span className="mt-0.5 block text-[26px] leading-none font-light tracking-tight text-white tabular-nums">
            {formatTime(next)}
          </span>
        </span>
        <span className="pb-0.5 text-xs text-white/60 tabular-nums">
          {untilNext}
        </span>
      </button>

      <div ref={boxRef} className="-mx-3.5 mt-1.5">
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className="block overflow-visible"
          role="img"
          aria-label={
            isDay
              ? t`${Math.round(((nowFraction - rise) / (set - rise)) * 100)}% of the daylight gone`
              : t`Night`
          }
        >
          <defs>
            <linearGradient id="sun-arc-fill" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor="#8fd0ff"
                stopOpacity={isDay ? 0.4 : 0.15}
              />
              <stop offset="100%" stopColor="#8fd0ff" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="sun-arc-stroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#5b7cc4" />
              <stop offset="50%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#ffb36b" />
            </linearGradient>
            <radialGradient id="sun-arc-glow">
              <stop offset="0%" stopColor="#ffe08a" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#ffe08a" stopOpacity="0" />
            </radialGradient>
          </defs>

          <path d={dayFill} fill="url(#sun-arc-fill)" />
          <path
            d={curve(0, 1)}
            fill="none"
            strokeWidth="2"
            stroke="rgba(255,255,255,0.16)"
          />
          {isDay ? (
            // By day the part already gone is bright.
            <path
              d={curve(0, nowFraction)}
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
              stroke="url(#sun-arc-stroke)"
            />
          ) : (
            // At night the day fades and the way toward sunrise lights up.
            <path
              d={curve(isEvening ? set : 0, nowFraction)}
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
              stroke="#7aa2ff"
              strokeOpacity="0.85"
            />
          )}
          <line
            x1="0"
            x2={width}
            y1={HORIZON}
            y2={HORIZON}
            strokeWidth="1"
            stroke="rgba(255,255,255,0.3)"
          />

          {isDay && (
            <circle cx={sun.x} cy={sun.y} r="15" fill="url(#sun-arc-glow)" />
          )}
          <circle
            cx={sun.x}
            cy={sun.y}
            r="4.5"
            fill={isDay ? "#ffffff" : "#c9d3e6"}
            stroke={isDay ? "#ffe08a" : "rgba(0,0,0,0.45)"}
            strokeWidth="2"
          />
        </svg>
      </div>

      <p className="mt-1 flex items-center gap-1 font-mono text-caption text-white/50 tabular-nums">
        <HorizonSunIcon setting={!isDay} />
        {isDay
          ? t`Sunrise ${formatTime(sunrise)}`
          : t`Sunset ${formatTime(sunset)}`}
      </p>
    </section>
  );
}
