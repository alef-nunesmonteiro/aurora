import { plural, t } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useEffect, useMemo, useRef, useState } from "react";

import { toIntlLocale } from "~/utils/locale";
import { twMerge } from "~/utils/twMerge";

const WEEKS = 20;
/** Blues from faint to bright: the one accent, in steps. */
const LEVEL_COLOURS = ["", "#0a3d75", "#0b5cae", "#0a84ff", "#64b5ff"];

export interface DeliveryDay {
  date: string;
  delivered: number;
}

const toDate = (date: string) => new Date(`${date}T12:00:00Z`);

/**
 * When cards get delivered, GitHub style: a column per week, a row per
 * weekday. Hover shows the day; a click (or Enter) asks about it; the
 * arrow keys walk the grid.
 */
export function DeliveryGrid({
  days,
  today,
  loading = false,
  onPickDay,
}: {
  days: DeliveryDay[];
  today: string;
  loading?: boolean;
  onPickDay: (day: DeliveryDay, label: string) => void;
}) {
  const { i18n } = useLingui();
  const [shown, setShown] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(
    null,
  );
  const cells = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const timer = setTimeout(() => setShown(true), 80);
    return () => clearTimeout(timer);
  }, []);

  const max = Math.max(1, ...days.map((day) => day.delivered));
  const level = (n: number) =>
    n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4));
  const label = (date: string) =>
    toDate(date).toLocaleDateString(toIntlLocale(i18n.locale), {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  const countText = (n: number) =>
    plural(n, { 0: "no cards", one: "# card", other: "# cards" });

  const weekdayNames = useMemo(
    () =>
      // 2024-01-01 was a Monday.
      Array.from({ length: 7 }, (_, i) =>
        new Date(Date.UTC(2024, 0, 1 + i, 12)).toLocaleDateString(
          toIntlLocale(i18n.locale),
          {
            weekday: "short",
            timeZone: "UTC",
          },
        ),
      ),
    [i18n.locale],
  );

  const insight = useMemo(() => {
    const totals = Array.from({ length: 7 }, () => 0);
    days.forEach((day, i) => {
      totals[i % 7] = (totals[i % 7] ?? 0) + day.delivered;
    });
    const [first, second] = totals
      .map((total, weekday) => ({ total, weekday }))
      .sort((a, b) => b.total - a.total);
    if (!first?.total || !second?.total) return null;
    const long = (weekday: number) =>
      new Date(Date.UTC(2024, 0, 1 + weekday, 12)).toLocaleDateString(
        toIntlLocale(i18n.locale),
        { weekday: "long", timeZone: "UTC" },
      );
    return { first: long(first.weekday), second: long(second.weekday) };
  }, [days, i18n.locale]);

  const isUsable = (index: number) => {
    const day = days[index];
    return !!day && day.date <= today;
  };

  const showTip = (index: number) => {
    const day = days[index];
    const el = cells.current[index];
    if (!day || !el) return;
    const rect = el.getBoundingClientRect();
    setTip({
      x: rect.left + rect.width / 2,
      y: rect.top - 6,
      text: `${label(day.date)} · ${countText(day.delivered)}`,
    });
  };

  const move = (index: number, key: string) => {
    const week = Math.floor(index / 7);
    const weekday = index % 7;
    const next =
      key === "ArrowRight"
        ? (week + 1) * 7 + weekday
        : key === "ArrowLeft"
          ? (week - 1) * 7 + weekday
          : key === "ArrowDown" && weekday < 6
            ? index + 1
            : key === "ArrowUp" && weekday > 0
              ? index - 1
              : -1;
    if (next < 0 || !isUsable(next)) return;
    setFocus(next);
    cells.current[next]?.focus();
    showTip(next);
  };

  // The newest usable day takes the tab stop until another one is focused.
  const lastUsable = days.reduce(
    (last, day, i) => (day.date <= today ? i : last),
    -1,
  );
  const tabStop = focus ?? lastUsable;
  const empty = !loading && days.every((day) => day.delivered === 0);

  return (
    <div>
      <div
        role="grid"
        aria-label={t`Cards delivered per day, last 20 weeks`}
        className="grid items-center gap-[3px]"
        style={{ gridTemplateColumns: `22px repeat(${WEEKS}, 1fr)` }}
        onMouseLeave={() => setTip(null)}
      >
        {Array.from({ length: 7 }, (_, weekday) => (
          <div key={weekday} role="row" className="contents">
            <span className="text-[10px] text-(--isl-fg3)">
              {weekday % 2 === 0 ? weekdayNames[weekday] : ""}
            </span>
            {Array.from({ length: WEEKS }, (_, week) => {
              const index = week * 7 + weekday;
              const day = days[index];
              if (loading || !day)
                return (
                  <i
                    key={week}
                    className={twMerge(
                      "aspect-square rounded-[3px] bg-(--isl-hover)",
                      loading && "animate-pulse",
                    )}
                  />
                );
              if (day.date > today)
                return <i key={week} className="invisible aspect-square" />;
              const l = level(day.delivered);
              return (
                <button
                  key={week}
                  ref={(el) => {
                    cells.current[index] = el;
                  }}
                  type="button"
                  role="gridcell"
                  tabIndex={index === tabStop ? 0 : -1}
                  aria-label={`${label(day.date)}, ${countText(day.delivered)}`}
                  onMouseEnter={() => showTip(index)}
                  onFocus={() => {
                    setFocus(index);
                    showTip(index);
                  }}
                  onBlur={() => setTip(null)}
                  onKeyDown={(event) => {
                    if (event.key.startsWith("Arrow")) {
                      event.preventDefault();
                      move(index, event.key);
                    }
                  }}
                  onClick={() => {
                    setTip(null);
                    onPickDay(day, label(day.date));
                  }}
                  style={{
                    backgroundColor: l ? LEVEL_COLOURS[l] : undefined,
                    transitionDelay: `${index * 4}ms`,
                  }}
                  className={twMerge(
                    "aspect-square scale-[.6] cursor-pointer rounded-[3px] bg-(--isl-hover) opacity-0 outline-offset-1 transition-[opacity,transform] duration-300 ease-[cubic-bezier(.22,1,.36,1)] hover:outline hover:outline-1 hover:outline-(--isl-fg) focus-visible:outline focus-visible:outline-1 focus-visible:outline-(--isl-fg)",
                    shown && "scale-100 opacity-100",
                  )}
                />
              );
            })}
          </div>
        ))}
      </div>

      {!empty && (
        <div className="mt-2 flex items-center justify-end gap-[3px] text-[10px] text-(--isl-fg3)">
          {t`Fewer cards`}
          {LEVEL_COLOURS.map((colour, i) => (
            <i
              key={i}
              className="h-[9px] w-[9px] rounded-[2px] bg-(--isl-hover)"
              style={colour ? { backgroundColor: colour } : undefined}
            />
          ))}
          {t`More cards`}
        </div>
      )}

      <p className="mt-2 text-xs text-(--isl-fg2)">
        {empty ? (
          t`Deliver your first card to see your days here.`
        ) : insight ? (
          <>
            {t`You deliver the most on`}{" "}
            <b className="font-semibold text-(--isl-fg)">
              {t`${insight.first} and ${insight.second}`}
            </b>
            .
          </>
        ) : null}
      </p>

      {tip && (
        <div
          className="pointer-events-none fixed z-[90] -translate-x-1/2 -translate-y-full rounded-block bg-(--isl-hover) px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap text-(--isl-fg) shadow-[0_8px_20px_rgba(0,0,0,0.5)]"
          style={{ left: tip.x, top: tip.y }}
        >
          {tip.text}
        </div>
      )}
    </div>
  );
}
