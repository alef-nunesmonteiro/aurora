import { i18n } from "@lingui/core";
import { t } from "@lingui/core/macro";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HiCheck } from "react-icons/hi2";

import { useGetDayStreak } from "@kan/api-client/hooks";
import { addDays } from "@kan/shared/utils";

import type { DotState } from "~/utils/routineStreak";
import { toIntlLocale } from "~/utils/locale";
import {
  nextMilestone,
  previousMilestone,
  STREAK_MILESTONES,
  streakTierOf,
  weekdayOf,
} from "~/utils/routineStreak";
import { logoLevelOf, setLogoLevel } from "~/utils/streakLevel";
import { twMerge } from "~/utils/twMerge";

/**
 * Every ten days in a row the flame climbs a level: a stronger colour, and a
 * warmer sky once the day's routine is done.
 */
export const TIERS = [
  { color: "#ffb340", warm: 0.24 },
  { color: "#ff9f0a", warm: 0.3 },
  { color: "#ff7a1a", warm: 0.36 },
  { color: "#ff5530", warm: 0.42 },
  { color: "#ff2d55", warm: 0.48 },
  { color: "#d94fe0", warm: 0.54 },
] as const;
const milestoneName = (days: number) =>
  ({
    3: t`three days`,
    7: t`one week`,
    14: t`two weeks`,
    30: t`one month`,
  })[days] ?? t`${days} days`;

export function Flame({
  lit,
  className,
}: {
  lit: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        d="M12 2.5c.6 3-1.2 4.6-2.7 6.3C7.8 10.5 6.5 12.3 6.5 15a5.5 5.5 0 0 0 11 0c0-2.4-1-4.1-2.1-5.6-.3 1.3-1 2.3-2 2.8.4-3.4-.4-7-1.4-9.7Z"
        className={twMerge(
          "transition-[fill] duration-500",
          lit ? "fill-[var(--streak-tier)]" : "fill-dark-700",
        )}
      />
      <path
        d="M12 13.2c.2 1.2-.5 1.9-1.1 2.6-.5.6-.9 1.2-.9 2a2 2 0 0 0 4 0c0-1.3-.8-2.4-2-4.6Z"
        className={twMerge(
          "transition-[fill] duration-500",
          lit ? "fill-[#ffd60a]" : "fill-dark-400",
        )}
      />
    </svg>
  );
}

function WeekDots({
  dots,
  lightUp = false,
}: {
  dots: DotState[];
  /** Done days light up one by one, Monday to today. */
  lightUp?: boolean;
}) {
  // Narrow weekday names in the app's language, Monday first.
  const labels = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(toIntlLocale(i18n.locale), {
      weekday: "narrow",
    }).format(new Date(Date.UTC(2024, 0, 1 + i, 12))),
  );
  return (
    <div className="grid grid-cols-7 gap-1">
      {dots.map((state, i) => (
        <div
          key={i}
          className="flex flex-col items-center gap-1.5 text-[10px] font-semibold text-dark-800"
        >
          <span
            style={
              lightUp ? { animationDelay: `${250 + i * 60}ms` } : undefined
            }
            className={twMerge(
              "flex h-6 w-6 items-center justify-center rounded-full bg-dark-200",
              state === "done" && "bg-[var(--streak-tier)] text-[#000]",
              state === "done" &&
                lightUp &&
                "animate-[streak-dot_350ms_ease-out_both] motion-reduce:animate-none",
              state === "today" &&
                "ring-2 ring-[var(--streak-tier)] ring-inset",
              state === "missed" && "bg-[#ff375f]/30",
            )}
          >
            {state === "done" && <HiCheck className="h-3 w-3" />}
          </span>
          {labels[i]}
        </div>
      ))}
    </div>
  );
}

/** A number that rolls from one value to the next, digit by digit. */
function RollingNumber({ from, to }: { from: number; to: number }) {
  const [rolled, setRolled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setRolled(true), 300);
    return () => clearTimeout(timer);
  }, []);
  const a = String(from);
  const b = String(to);
  const width = Math.max(a.length, b.length);
  const pa = a.padStart(width, " ");
  const pb = b.padStart(width, " ");
  return (
    <span className="flex h-16 justify-center overflow-hidden font-mono text-[56px] leading-[64px] font-bold text-[var(--streak-tier)] tabular-nums">
      {[...pb].map((digit, i) => (
        <span key={i} className="block h-16 overflow-hidden">
          <span
            className="flex flex-col transition-transform duration-700 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
            style={{
              transform:
                rolled && pa[i] !== digit ? "translateY(-64px)" : undefined,
            }}
          >
            <span>{pa[i] === " " ? " " : pa[i]}</span>
            {pa[i] !== digit && <span>{digit}</span>}
          </span>
        </span>
      ))}
    </span>
  );
}

interface Moment {
  from: number;
  to: number;
  tierUp: boolean;
  record: number | null;
  dots: DotState[];
}

interface StreakDay {
  date: string;
  counts: boolean;
  closed: boolean;
}

/** This week's dots, Monday to Sunday, from the streak's days. */
const weekDotsOf = (days: StreakDay[], today: string): DotState[] => {
  const monday = addDays(today, -weekdayOf(today));
  const byDate = new Map(days.map((day) => [day.date, day]));
  return Array.from({ length: 7 }, (_, i): DotState => {
    const date = addDays(monday, i);
    const day = byDate.get(date);
    if (date > today || !day) return "rest";
    if (day.closed) return "done";
    if (date === today) return "today";
    return day.counts ? "missed" : "rest";
  });
};

/**
 * The flame in the bottom island: days in a row closed with "Encerrar o
 * dia". It lights up once today is closed. A click shows the last weeks of
 * closed and missed days, and offers to close today while it's open.
 */
export function StreakFlame({
  boardPublicId,
  onCloseDay,
}: {
  boardPublicId: string;
  /** Opens "Encerrar o dia", while today is open. */
  onCloseDay?: () => void;
}) {
  const { data } = useGetDayStreak(boardPublicId, undefined, {
    query: { enabled: boardPublicId.length >= 12, select: (res) => res.data },
  });
  const today = data?.today ?? null;
  const streak = data?.current ?? 0;
  const best = data?.best ?? 0;
  const isComplete = !!data?.todayClosed;
  const tier = TIERS[streakTierOf(streak)] ?? TIERS[0];
  const days = useMemo(() => data?.days ?? [], [data]);
  const dots = useMemo<DotState[]>(
    () => (today ? weekDotsOf(days, today) : []),
    [days, today],
  );

  // The logo grows with the streak, everywhere in the app.
  useEffect(() => {
    if (data) setLogoLevel(logoLevelOf(streak));
  }, [data, streak]);

  // The tier colour is shared, so the sky and the flame agree.
  useEffect(() => {
    document.documentElement.style.setProperty("--streak-tier", tier.color);
  }, [tier.color]);

  const [isOpen, setIsOpen] = useState(false);
  const [moment, setMoment] = useState<Moment | null>(null);
  // The sky warms once the day is closed, more at every level, and glows
  // brighter for the moment itself (SkyBackdrop reads the variable).
  const warmth = isComplete
    ? Math.min(0.75, tier.warm + (moment ? 0.35 : 0))
    : 0;
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--streak-warm", String(warmth));
    return () => root.setProperty("--streak-warm", "0");
  }, [warmth]);
  const boxRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const wasComplete = useRef<boolean | null>(null);

  // Closing the day while the app is open plays the moment; loading a day
  // that was already closed doesn't.
  useEffect(() => {
    if (!data) return;
    if (wasComplete.current === false && isComplete)
      setMoment({
        from: Math.max(streak - 1, 0),
        to: streak,
        tierUp: streakTierOf(streak) > streakTierOf(streak - 1),
        record: streak >= best && streak > 1 ? streak : null,
        dots,
      });
    wasComplete.current = isComplete;
  }, [data, isComplete, streak, best, dots]);

  useEffect(() => {
    if (!moment) return;
    const timer = setTimeout(
      () => setMoment(null),
      moment.tierUp || moment.record ? 6000 : 4600,
    );
    return () => clearTimeout(timer);
  }, [moment]);

  useEffect(() => {
    if (!isOpen && !moment) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (moment) setMoment(null);
      else {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        boxRef.current?.contains(target) ||
        buttonRef.current?.contains(target)
      )
        return;
      setIsOpen(false);
    };
    document.addEventListener("keydown", onKey);
    if (isOpen) document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [isOpen, moment]);

  if (!data || !today) return null;

  const next = nextMilestone(streak);
  const toBest = best - streak;
  // The last weeks as columns, Monday on top.
  const weeks: StreakDay[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const closedCount = days.filter((day) => day.closed).length;
  const missedCount = days.filter(
    (day) => day.counts && !day.closed && day.date !== today,
  ).length;

  return (
    <>
      <div className="relative">
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setIsOpen((open) => !open)}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          title={t`Days in a row you closed the day`}
          className={twMerge(
            "inline-flex h-9 items-center gap-1 rounded-full pr-3 pl-2 text-xs font-medium text-dark-900 transition-colors hover:bg-dark-200 hover:text-dark-1000",
            isOpen && "bg-dark-200 text-dark-1000",
          )}
        >
          <span className="relative h-5 w-5">
            <Flame lit={isComplete} className="absolute inset-0 h-5 w-5" />
          </span>
          <span
            className={twMerge(
              "font-mono text-[13px] font-semibold tabular-nums",
              isComplete && "text-[var(--streak-tier)]",
            )}
          >
            {streak}
          </span>
        </button>

        {isOpen && (
          <div
            ref={boxRef}
            role="dialog"
            aria-label={t`Days closed`}
            className="follows-theme island-surface absolute right-0 bottom-full mb-3 w-[min(23rem,calc(100vw-2rem))] origin-bottom-right animate-[card-modal-in_200ms_ease-out] rounded-panel p-3.5 text-dark-1000 shadow-float motion-reduce:animate-none"
          >
            <div className="flex items-center gap-2.5 px-1 pb-3">
              <Flame lit={isComplete} className="h-8 w-8" />
              <div>
                <p
                  className={twMerge(
                    "font-mono text-[28px] leading-none font-bold tabular-nums",
                    isComplete && "text-[var(--streak-tier)]",
                  )}
                >
                  {streak}
                </p>
                <p className="mt-1 text-xs text-dark-800">
                  {streak === 1
                    ? t`day closed in a row`
                    : t`days closed in a row`}{" "}
                  · {t`best ${best}`}
                </p>
              </div>
            </div>
            <div className="px-1 pb-3">
              <WeekDots dots={dots} />
            </div>
            <div
              className="mx-1 mb-1 flex gap-[3px]"
              role="img"
              aria-label={t`Last ${weeks.length} weeks: ${closedCount} days closed, ${missedCount} missed`}
            >
              {weeks.map((week) => (
                <div key={week[0]?.date} className="flex flex-col gap-[3px]">
                  {week.map((day) => (
                    <span
                      key={day.date}
                      title={day.date}
                      className={twMerge(
                        "h-[9px] w-[9px] rounded-[2px] bg-dark-200",
                        day.closed && "bg-[var(--streak-tier)]",
                        !day.closed &&
                          day.counts &&
                          day.date !== today &&
                          "bg-[#ff375f]/45",
                        day.date === today &&
                          !day.closed &&
                          "ring-1 ring-[var(--streak-tier)] ring-inset",
                      )}
                    />
                  ))}
                </div>
              ))}
            </div>
            <p className="mx-1 mb-3 flex gap-3 text-[10px] text-dark-800">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-[2px] bg-[var(--streak-tier)]" />
                {t`Closed`}
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-[2px] bg-[#ff375f]/45" />
                {t`Missed`}
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-[2px] bg-dark-200" />
                {t`Nothing planned`}
              </span>
            </p>
            <p className="mx-1 mb-2 flex justify-between text-[11px] text-dark-800">
              {toBest > 0 && toBest <= 3 ? (
                <>
                  <span>
                    {t`Your best is`} <b className="text-dark-1000">{best}</b>
                  </span>
                  <span>
                    {toBest === 1 ? t`1 day to go` : t`${toBest} days to go`}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {t`Next milestone:`}{" "}
                    <b className="text-dark-1000">{milestoneName(next)}</b>
                  </span>
                  <span>
                    {next - streak === 1
                      ? t`1 day to go`
                      : t`${next - streak} days to go`}
                  </span>
                </>
              )}
            </p>
            <div className="mx-1 mt-1.5 flex items-center justify-between gap-3 border-t border-dark-300 pt-2.5 text-[11px] text-dark-800">
              <span>
                {isComplete
                  ? t`Today is closed.`
                  : data.todayCounts
                    ? t`One miss doesn't break it; two in a row do.`
                    : t`Nothing planned today: the streak carries on.`}
              </span>
              {!isComplete && data.todayCounts && onCloseDay && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onCloseDay();
                  }}
                  className="h-7 shrink-0 rounded-full bg-[#bf5af2] px-3 text-[11px] font-semibold text-[#fff]"
                >
                  {t`Close the day`}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {typeof document !== "undefined" &&
        createPortal(
          <>
            {moment && (
              <DayCompleteMoment
                moment={moment}
                onClose={() => setMoment(null)}
              />
            )}
          </>,
          document.body,
        )}
    </>
  );
}

function DayCompleteMoment({
  moment,
  onClose,
}: {
  moment: Moment;
  onClose: () => void;
}) {
  const next = nextMilestone(moment.to);
  const previous = previousMilestone(moment.to);
  const isMilestone = STREAK_MILESTONES.includes(moment.to);
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setGrown(true), 1100);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[85] flex justify-center px-3">
      <button
        type="button"
        onClick={onClose}
        aria-live="polite"
        className="follows-theme island-surface pointer-events-auto relative w-[min(29rem,100%)] animate-[island-open_420ms_cubic-bezier(0.23,1,0.32,1)_both] rounded-t-[28px] px-6 pt-6 pb-5 text-center text-dark-1000 shadow-[0_-10px_44px_-6px_color-mix(in_srgb,var(--streak-tier)_55%,transparent)] motion-reduce:animate-none"
      >
        <Flame
          lit
          className="mx-auto h-16 w-16 animate-[island-pop_500ms_cubic-bezier(0.34,1.4,0.64,1)_150ms_both] motion-reduce:animate-none"
        />
        <RollingNumber from={moment.from} to={moment.to} />
        <p className="text-[15px] font-semibold">{t`days closed in a row`}</p>
        <p className="mt-1 text-xs text-dark-800">
          {moment.record ? t`New record.` : t`Day closed. See you tomorrow.`}
        </p>
        <div className="mt-4">
          <WeekDots dots={moment.dots} lightUp />
        </div>
        {moment.tierUp && (
          <p className="mt-3 inline-flex animate-[island-content-in_400ms_ease-out_1s_both] rounded-xl bg-[color-mix(in_srgb,var(--streak-tier)_14%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--streak-tier)] motion-reduce:animate-none">
            {t`Level ${streakTierOf(moment.to) + 1}: the flame changed colour`}
          </p>
        )}
        <div className="mx-auto mt-3 max-w-[18.75rem] text-left text-[11px] text-dark-800">
          {isMilestone ? (
            <p className="text-center font-semibold text-dark-1000">
              {t`Milestone: ${milestoneName(moment.to)}`}
            </p>
          ) : (
            <>
              <p className="flex justify-between">
                <span>
                  {t`Next milestone:`}{" "}
                  <b className="text-dark-1000">{milestoneName(next)}</b>
                </span>
                <span>
                  {next - moment.to === 1
                    ? t`1 day`
                    : t`${next - moment.to} days`}
                </span>
              </p>
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-dark-200">
                <span
                  className="block h-full rounded-full bg-[var(--streak-tier)] transition-[width] duration-700 ease-out"
                  style={{
                    width: `${(((grown ? moment.to : moment.from) - previous) / (next - previous)) * 100}%`,
                  }}
                />
              </span>
            </>
          )}
        </div>
      </button>
    </div>
  );
}
