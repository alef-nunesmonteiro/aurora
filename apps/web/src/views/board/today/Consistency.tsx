import { t } from "@lingui/core/macro";
import { useState } from "react";

import type { RoutineDay } from "./today";
import type { TodayData } from "./useToday";
import { RING, RingArc } from "~/components/RingArc";
import { twMerge } from "~/utils/twMerge";
import { dayRings, dayShare, shadeLevel, weekdayStrength } from "./today";

const MODE_STORAGE_KEY = "kan_today-consistency-mode";
type Mode = "grid" | "rings";

const SHADES = [
  "bg-white/[0.07]",
  "bg-[#92e82a]/25",
  "bg-[#92e82a]/45",
  "bg-[#92e82a]/70",
  "bg-[#92e82a]",
];

const readMode = (): Mode => {
  try {
    return localStorage.getItem(MODE_STORAGE_KEY) === "rings"
      ? "rings"
      : "grid";
  } catch {
    return "grid";
  }
};

const weekdayNames = () => [
  t`Monday`,
  t`Tuesday`,
  t`Wednesday`,
  t`Thursday`,
  t`Friday`,
  t`Saturday`,
  t`Sunday`,
];
const weekdayInitials = () => [t`M`, "", t`W`, "", t`F`, "", t`S`];

const percent = (share: number) => `${Math.round(share * 100)}%`;
const dayOfMonth = (date: string) => Number(date.slice(8, 10));

/**
 * "Consistência": the routine over the last twelve weeks, as a grid shaded by
 * how much of each day's routine got done, or as each day's three rings.
 */
export function Consistency({ data }: { data: TodayData }) {
  const [mode, setMode] = useState<Mode>(readMode);
  const days = data.routineList?.days ?? [];
  const today = data.clock.today;
  const strength = weekdayStrength(days, today);
  const names = weekdayNames();

  const choose = (next: Mode) => {
    setMode(next);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      // Not remembered.
    }
  };

  const tip = (day: RoutineDay) => {
    const share = dayShare(day);
    return share === null
      ? t`${day.date}: no routine due`
      : t`${day.date}: ${percent(share)} of the routine`;
  };

  return (
    <section
      aria-label={t`Consistency`}
      className="rounded-panel bg-dark-100 px-4 py-3.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
    >
      <div className="flex items-center gap-3">
        <h3 className="text-[15px] font-semibold text-dark-1000">
          {t`Consistency`}
        </h3>
        <span className="text-xs text-dark-800">
          {mode === "grid" ? t`12 weeks of routine` : t`Day by day`}
        </span>
        <span className="flex-1" />
        <div
          role="group"
          aria-label={t`Show as`}
          className="flex rounded-block bg-dark-300 p-0.5"
        >
          {(
            [
              ["grid", t`Grid`],
              ["rings", t`Rings`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => choose(value)}
              className={twMerge(
                "h-6 rounded-block px-2.5 text-xs font-medium text-dark-800 transition-colors",
                mode === value && "bg-dark-500 text-dark-1000 shadow-sm",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-x-8 gap-y-3">
        {mode === "grid" ? (
          <div className="flex gap-1.5">
            <div
              aria-hidden="true"
              className="grid grid-rows-7 gap-[3px] text-caption leading-3 text-dark-800"
            >
              {weekdayInitials().map((initial, index) => (
                <span key={index} className="flex h-3.5 items-center">
                  {initial}
                </span>
              ))}
            </div>
            <div
              role="img"
              aria-label={t`Routine done per day over the last twelve weeks`}
              className="grid grid-flow-col grid-rows-7 gap-[3px]"
            >
              {days.map((day) => {
                const share = dayShare(day);
                const isFuture = day.date > today;
                return (
                  <span
                    key={day.date}
                    title={isFuture ? undefined : tip(day)}
                    className={twMerge(
                      "h-3.5 w-3.5 rounded-xs transition-colors duration-500 motion-reduce:transition-none",
                      isFuture || share === null
                        ? "bg-white/[0.03]"
                        : SHADES[shadeLevel(share)],
                      day.date === today &&
                        "ring-1 ring-white/70 ring-offset-1 ring-offset-dark-100",
                    )}
                  />
                );
              })}
            </div>
          </div>
        ) : (
          <RingDays data={data} />
        )}

        {strength && (
          <dl className="flex gap-6 text-xs">
            <div>
              <dt className="text-dark-800">{t`Strongest`}</dt>
              <dd className="mt-0.5 font-semibold text-dark-1000">
                {names[strength.best.weekday]}{" "}
                <span className="tabular-nums" style={{ color: RING.routines }}>
                  {percent(strength.best.share)}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-dark-800">{t`Weakest`}</dt>
              <dd className="mt-0.5 font-semibold text-dark-1000">
                {names[strength.worst.weekday]}{" "}
                <span className="tabular-nums" style={{ color: RING.cards }}>
                  {percent(strength.worst.share)}
                </span>
              </dd>
            </div>
          </dl>
        )}
      </div>
    </section>
  );
}

/** The last days' three rings, newest on the right; older ones fall off. */
function RingDays({ data }: { data: TodayData }) {
  const today = data.clock.today;
  const days = (data.routineList?.days ?? [])
    .filter((day) => day.date <= today)
    .slice(-28);

  return (
    <div className="flex min-w-0 flex-1 justify-end overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_2.5rem)]">
      <ul className="flex shrink-0 gap-1.5">
        {days.map((day) => {
          const isToday = day.date === today;
          const rings = isToday
            ? {
                deliveries: data.rings.deliveries.total
                  ? data.rings.deliveries.done / data.rings.deliveries.total
                  : 0,
                routine: dayShare(day) ?? 0,
                focus: Math.min(
                  1,
                  data.rings.focus.minutes / data.rings.focus.goal,
                ),
              }
            : dayRings({
                cards: data.byDay.get(day.date) ?? [],
                routine: day,
                focusMinutes: data.focusDays[day.date] ?? 0,
                focusGoal: data.rings.focus.goal,
              });
          return (
            <li
              key={day.date}
              title={t`${day.date}: deliveries ${percent(rings.deliveries)}, routine ${percent(rings.routine)}, focus ${percent(rings.focus)}`}
              className={twMerge(
                "flex flex-col items-center gap-1 rounded-lg px-0.5 pb-0.5",
                isToday && "bg-white/[0.06]",
              )}
            >
              <span
                className={twMerge(
                  "text-caption text-dark-800 tabular-nums",
                  isToday && "font-semibold text-dark-1000",
                )}
              >
                {dayOfMonth(day.date)}
              </span>
              <svg
                viewBox="0 0 26 26"
                className="h-[26px] w-[26px]"
                aria-hidden="true"
              >
                <RingArc
                  centre={13}
                  radius={11}
                  width={3}
                  share={rings.deliveries}
                  colour={RING.cards}
                />
                <RingArc
                  centre={13}
                  radius={7.5}
                  width={3}
                  share={rings.routine}
                  colour={RING.routines}
                />
                <RingArc
                  centre={13}
                  radius={4}
                  width={3}
                  share={rings.focus}
                  colour={RING.focus}
                />
              </svg>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
