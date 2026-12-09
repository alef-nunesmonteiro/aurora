import type { DragEndEvent } from "@dnd-kit/core";
import type { ReactNode } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { t } from "@lingui/core/macro";
import { useEffect, useMemo, useState } from "react";
import {
  HiMinus,
  HiOutlineArrowsPointingOut,
  HiOutlineQuestionMarkCircle,
  HiPlus,
  HiXMark,
} from "react-icons/hi2";

import type { InsightsDtoOutput } from "@kan/api-client";
import { useGetBoardInsights } from "@kan/api-client/hooks";

import { twMerge } from "~/utils/twMerge";
import { IslandActions, useCloseIslandActions } from "./IslandActions";
import { LoadError } from "./LoadError";

const RANGES = [4, 8, 12] as const;

const FOCUS_GOAL_STORAGE_KEY = "kan_focus-goal-minutes";
const FOCUS_GOALS = [30, 60, 90, 120, 180, 240] as const;
const DEFAULT_FOCUS_GOAL = 120;

const weekdayShort = () => [
  t`Mon`,
  t`Tue`,
  t`Wed`,
  t`Thu`,
  t`Fri`,
  t`Sat`,
  t`Sun`,
];

const shortDate = (date: string) => {
  const [, month, day] = date.split("-");
  return `${day}/${month}`;
};

/** Today on this device, YYYY-MM-DD. */
const localDay = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const minutesLabel = (minutes: number) => {
  const rounded = Math.round(minutes);
  if (rounded < 60) return `${rounded}min`;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest ? `${hours}h${String(rest).padStart(2, "0")}` : `${hours}h`;
};

/**
 * The range trimmed to when tracking began: weeks before the first delivery
 * would only be empty bars that look like a broken chart.
 */
const trimToHistory = (data: InsightsDtoOutput) => {
  const first = data.byDay.find((day) => day.delivered > 0)?.date ?? null;
  if (!first) return { ...data, start: data.from, trackedWeeks: data.weeks };
  const byWeek = data.byWeek.filter(
    (week, index) =>
      (data.byWeek[index + 1]?.weekStart ?? "9999-99-99") > first,
  );
  const start = byWeek[0]?.weekStart ?? data.from;
  return {
    ...data,
    byWeek,
    byDay: data.byDay.filter((day) => day.date >= start),
    start,
    trackedWeeks: Math.max(byWeek.length, 1),
  };
};
type Trimmed = ReturnType<typeof trimToHistory>;

function Tile({
  title,
  children,
  className,
  aside,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  aside?: ReactNode;
}) {
  return (
    <section
      className={twMerge(
        "glass flex h-full flex-col gap-4 rounded-panel p-5",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 pr-8">
        <h3 className="text-sm text-dark-900">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A week's share of blocked time that got done, or null with nothing blocked. */
const shareOf = (week: { plannedMinutes: number; doneMinutes: number }) =>
  week.plannedMinutes > 0
    ? Math.min(1, week.doneMinutes / week.plannedMinutes)
    : null;

/** Shades for a day's deliveries, light enough to read on the glass. */
const heatClass = (count: number) =>
  count === 0
    ? "bg-dark-1000/[0.06]"
    : count === 1
      ? "bg-[#1a4f8f]"
      : count === 2
        ? "bg-[#1f6fc6]"
        : count <= 4
          ? "bg-[#3b8ff0]"
          : "bg-[#7ab8ff]";

/**
 * The page's question, answered big: of the time blocked in the planner,
 * how much became delivered cards. Beside it, the week in three numbers.
 */
function Summary({
  data,
  onOpenPlanner,
}: {
  data: Trimmed;
  onOpenPlanner?: () => void;
}) {
  const current = data.byWeek[data.byWeek.length - 1];
  const shares = data.byWeek.map(shareOf);
  const known = shares.filter((share): share is number => share !== null);
  const average = known.length
    ? known.reduce((sum, share) => sum + share, 0) / known.length
    : null;
  const share = current ? shareOf(current) : null;
  // A week still under way isn't compared with whole weeks: on a Monday it
  // would always look like a collapse.
  const weekEnd = current ? new Date(`${current.weekStart}T00:00:00`) : null;
  weekEnd?.setDate(weekEnd.getDate() + 7);
  const inProgress = !!weekEnd && weekEnd > new Date();
  const points =
    share !== null && average !== null && !inProgress
      ? Math.round((share - average) * 100)
      : null;
  const delivered = current?.delivered ?? 0;
  const deliveredAverage =
    data.byWeek.reduce((sum, week) => sum + week.delivered, 0) /
    data.trackedWeeks;
  const deliveredDelta = Math.round(delivered - deliveredAverage);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <section className="glass rounded-panel p-5 lg:col-span-2">
        <h3 className="pr-8 text-sm font-semibold text-dark-1000">
          {t`Of what you planned, how much got done`}
        </h3>
        {known.length === 0 ? (
          <div className="py-4">
            <p className="text-[15px] font-semibold text-dark-1000">
              {t`Nothing planned yet`}
            </p>
            <p className="mt-1 mb-3 max-w-md text-sm text-dark-900">
              {t`This compares the time you block in the planner with what becomes a delivery. Block a card at a time to start.`}
            </p>
            {onOpenPlanner && (
              <button
                type="button"
                onClick={onOpenPlanner}
                className="rounded-full bg-dark-1000 px-4 py-1.5 text-[13px] font-semibold text-dark-50 transition-opacity hover:opacity-90"
              >
                {t`Open the planner`}
              </button>
            )}
          </div>
        ) : (
          <div className="mt-4 grid items-center gap-6 sm:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)]">
            <div>
              <p className="text-5xl font-semibold tracking-tight text-dark-1000 tabular-nums">
                {share === null ? "—" : Math.round(share * 100)}
                <span className="ml-0.5 text-xl font-medium text-dark-900">
                  %
                </span>
              </p>
              <p className="mt-2 text-sm text-dark-900">
                {current && current.plannedMinutes > 0
                  ? inProgress
                    ? t`This week so far: ${minutesLabel(current.doneMinutes)} of ${minutesLabel(current.plannedMinutes)} blocked`
                    : t`This week: ${minutesLabel(current.doneMinutes)} of ${minutesLabel(current.plannedMinutes)} blocked`
                  : t`Nothing blocked this week yet`}
              </p>
              {points !== null && average !== null && (
                <p className="mt-1 text-sm text-dark-900">
                  <span
                    className={
                      points >= 0 ? "text-[#30d158]" : "text-[#ff9f0a]"
                    }
                  >
                    {points >= 0 ? "▲" : "▼"} {t`${Math.abs(points)} points`}
                  </span>{" "}
                  {t`vs the average of ${Math.round(average * 100)}%`}
                </p>
              )}
            </div>
            <div className="relative flex h-36 items-end gap-2 pt-5">
              {average !== null && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 border-t border-dashed border-dark-1000/25"
                  style={{
                    bottom: `calc(1.25rem + ${average} * (100% - 2.5rem))`,
                  }}
                />
              )}
              {data.byWeek.map((week, index) => {
                const weekShare = shares[index] ?? null;
                const isLast = index === data.byWeek.length - 1;
                const label =
                  weekShare === null
                    ? t`Week of ${shortDate(week.weekStart)}: nothing blocked`
                    : t`Week of ${shortDate(week.weekStart)}: ${minutesLabel(week.doneMinutes)} of ${minutesLabel(week.plannedMinutes)} (${Math.round(weekShare * 100)}%)`;
                return (
                  <div
                    key={week.weekStart}
                    tabIndex={0}
                    role="img"
                    aria-label={label}
                    title={label}
                    className="flex h-full min-w-0 flex-1 flex-col items-center gap-1.5 rounded-xs outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span className="relative flex w-full flex-1 items-end overflow-hidden rounded-xs bg-dark-1000/[0.06]">
                      <span
                        className={twMerge(
                          "w-full rounded-xs transition-[height] duration-500",
                          isLast ? "bg-accent" : "bg-accent/60",
                        )}
                        style={{ height: `${(weekShare ?? 0) * 100}%` }}
                      />
                    </span>
                    <span className="text-caption text-dark-900 tabular-nums">
                      {shortDate(week.weekStart)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
      <section className="glass flex flex-col rounded-panel px-5 py-3">
        {[
          {
            label: t`Delivered this week`,
            value: String(delivered),
            note: inProgress
              ? t`week under way · average ${deliveredAverage.toFixed(0)}`
              : t`average ${deliveredAverage.toFixed(0)}`,
            delta:
              inProgress || deliveredDelta === 0
                ? null
                : deliveredDelta > 0
                  ? { text: `▲ ${deliveredDelta}`, good: true }
                  : { text: `▼ ${Math.abs(deliveredDelta)}`, good: false },
          },
          {
            label: t`Postponed in the period`,
            note: t`times a card was pushed back`,
            value: String(data.totals.postponed),
            warn: data.totals.postponed > 0,
          },
          {
            label: t`Open cards`,
            note: t`across every project`,
            value: String(data.totals.open),
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="flex items-baseline justify-between gap-3 border-t border-dark-1000/[0.08] py-3 first:border-t-0"
          >
            <div className="min-w-0">
              <p className="text-sm text-dark-900">{stat.label}</p>
              <p className="text-[11px] text-dark-900">{stat.note}</p>
            </div>
            <div className="text-right">
              <p
                className={twMerge(
                  "text-2xl font-semibold tracking-tight text-dark-1000 tabular-nums",
                  stat.warn && "text-[#ff9f0a]",
                )}
              >
                {stat.value}
              </p>
              {stat.delta && (
                <p
                  className={twMerge(
                    "text-[11px]",
                    stat.delta.good ? "text-[#30d158]" : "text-[#ff9f0a]",
                  )}
                >
                  {stat.delta.text}
                </p>
              )}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}

/** Projects, the most stuck first: where the work stalls. */
function Stalls({ data }: { data: Trimmed }) {
  const projects = [...data.byProject].sort(
    (a, b) => b.open + b.postponed - (a.open + a.postponed),
  );
  const max = Math.max(
    ...projects.map(
      (project) => project.delivered + project.open + project.postponed,
    ),
    1,
  );
  return (
    <Tile
      title={t`Where it stalls`}
      aside={
        <span className="text-[11px] text-dark-900">
          {t`by project, most stuck first`}
        </span>
      }
    >
      {projects.length === 0 ? (
        <p className="text-sm text-dark-900">{t`No projects yet.`}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {projects.map((project) => {
            const total = project.delivered + project.open + project.postponed;
            const label = t`${project.project}: ${project.delivered} delivered, ${project.open} open, ${project.postponed} postponed`;
            return (
              <li
                key={project.project}
                title={label}
                className="flex items-center gap-3 py-1"
              >
                <span className="w-40 shrink-0 truncate text-sm text-dark-1000">
                  {project.project}
                </span>
                <span role="img" aria-label={label} className="min-w-0 flex-1">
                  <span
                    className="flex h-2.5 gap-0.5"
                    style={{ width: `${(total / max) * 100}%` }}
                  >
                    {(
                      [
                        [project.delivered, "bg-accent"],
                        [project.open, "bg-dark-800"],
                        [project.postponed, "bg-[#ff9f0a]"],
                      ] as const
                    ).map(([value, color]) =>
                      value > 0 ? (
                        <span
                          key={color}
                          className={twMerge("rounded-xs", color)}
                          style={{ flex: value }}
                        />
                      ) : null,
                    )}
                  </span>
                </span>
                <span
                  className={twMerge(
                    "w-24 shrink-0 text-right font-mono text-[11px] tabular-nums",
                    project.postponed > 0 ? "text-[#ff9f0a]" : "text-dark-900",
                  )}
                >
                  {project.postponed === 0
                    ? t`on track`
                    : project.postponed === 1
                      ? t`1 postponed`
                      : t`${project.postponed} postponed`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-auto flex items-center gap-3 text-[11px] text-dark-900">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-xs bg-accent" />
          {t`Delivered`}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-xs bg-dark-800" />
          {t`Open`}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-xs bg-[#ff9f0a]" />
          {t`Postponed`}
        </span>
      </p>
    </Tile>
  );
}

/**
 * Days with deliveries, a row per weekday, with each weekday's average at
 * the end of its row. A table holds the same numbers for the keyboard and
 * screen readers.
 */
function WhenYouDeliver({ data }: { data: Trimmed }) {
  const [asTable, setAsTable] = useState(false);
  const today = localDay();
  const labels = weekdayShort();
  const weeks = Array.from(
    { length: Math.ceil(data.byDay.length / 7) },
    (_, week) => data.byDay.slice(week * 7, week * 7 + 7),
  );
  const averages = labels.map(
    (_, weekday) =>
      (data.byWeekday.find((day) => day.weekday === weekday)?.delivered ?? 0) /
      data.trackedWeeks,
  );
  const best = Math.max(...averages);
  const cellLabel = (date: string, count: number) =>
    count === 1
      ? t`${shortDate(date)}: 1 card delivered`
      : t`${shortDate(date)}: ${count} cards delivered`;

  return (
    <Tile
      title={t`When you deliver`}
      aside={
        <button
          type="button"
          aria-pressed={asTable}
          onClick={() => setAsTable((on) => !on)}
          className="text-[11px] font-medium text-accent hover:underline"
        >
          {asTable ? t`Show the map` : t`Show as a table`}
        </button>
      }
    >
      {asTable ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <caption className="pb-2 text-left text-[11px] text-dark-900">
              {t`Cards delivered per day, week by week`}
            </caption>
            <thead>
              <tr className="text-dark-900">
                <th className="py-1 text-left font-normal">{t`Day`}</th>
                {weeks.map((week) => (
                  <th
                    key={week[0]?.date}
                    className="py-1 text-right font-normal"
                  >
                    {week[0] ? shortDate(week[0].date) : ""}
                  </th>
                ))}
                <th className="py-1 text-right font-normal">{t`Average`}</th>
              </tr>
            </thead>
            <tbody>
              {labels.map((label, weekday) => (
                <tr key={label} className="border-t border-dark-1000/[0.08]">
                  <td className="py-1 text-dark-900">{label}</td>
                  {weeks.map((week) => (
                    <td
                      key={week[0]?.date}
                      className="py-1 text-right text-dark-1000"
                    >
                      {week[weekday]?.delivered ?? ""}
                    </td>
                  ))}
                  <td className="py-1 text-right text-dark-1000">
                    {averages[weekday]?.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex gap-1.5">
          <div className="grid grid-rows-7 gap-1 text-caption text-dark-900">
            {labels.map((label) => (
              <span key={label} className="flex h-4 items-center">
                {label.slice(0, 1)}
              </span>
            ))}
          </div>
          <div className="grid auto-cols-[1rem] grid-flow-col grid-rows-7 gap-1">
            {weeks.flatMap((week) =>
              week.map((day) => (
                <span
                  key={day.date}
                  tabIndex={day.date > today ? -1 : 0}
                  role="img"
                  aria-label={cellLabel(day.date, day.delivered)}
                  title={cellLabel(day.date, day.delivered)}
                  className={twMerge(
                    "size-4 rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-dark-1000",
                    day.date > today
                      ? "bg-dark-1000/[0.03]"
                      : heatClass(day.delivered),
                    day.date === today && "ring-1 ring-dark-900",
                  )}
                />
              )),
            )}
          </div>
          <div className="ml-auto grid grid-rows-7 gap-1 text-right font-mono text-[11px] tabular-nums">
            {averages.map((average, weekday) => (
              <span
                key={labels[weekday]}
                className={twMerge(
                  "flex h-4 items-center justify-end",
                  average === best && best > 0
                    ? "font-semibold text-dark-1000"
                    : "text-dark-900",
                )}
              >
                {average.toFixed(1)}
              </span>
            ))}
          </div>
        </div>
      )}
      <p className="mt-auto text-[11px] text-dark-900">
        {t`The number at the end of each row is that weekday's average.`}
      </p>
    </Tile>
  );
}

/** Each routine's scheduled days in the period, done in green, and its streak. */
function Routines({ data }: { data: Trimmed }) {
  return (
    <Tile title={t`Routines`}>
      {data.routines.length === 0 ? (
        <p className="text-sm text-dark-900">
          {t`No routines yet. Create them in the Routine view.`}
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {data.routines.map((routine) => {
            const done = routine.occurrences.filter((day) => day.done).length;
            return (
              <li
                key={routine.name}
                className="flex items-center gap-3 py-1"
                title={t`${routine.name}: ${done} of ${routine.occurrences.length} done`}
              >
                <span className="min-w-0 flex-1 truncate text-sm text-dark-1000">
                  {routine.name}
                </span>
                <span
                  role="img"
                  aria-label={t`${done} of ${routine.occurrences.length} done`}
                  className="flex shrink-0 gap-[3px]"
                >
                  {routine.occurrences.slice(-21).map((day) => (
                    <span
                      key={day.date}
                      className={twMerge(
                        "h-3.5 w-[7px] rounded-[2px]",
                        day.done ? "bg-[#30d158]" : "bg-dark-1000/[0.08]",
                      )}
                    />
                  ))}
                </span>
                <span className="w-20 shrink-0 text-right font-mono text-[11px] text-dark-900 tabular-nums">
                  {routine.streak === 0
                    ? t`streak reset`
                    : routine.streak === 1
                      ? t`1 in a row`
                      : t`${routine.streak} in a row`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-auto flex items-center gap-3 text-[11px] text-dark-900">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-xs bg-[#30d158]" />
          {t`Done`}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-xs bg-dark-1000/[0.08]" />
          {t`Not done`}
        </span>
      </p>
    </Tile>
  );
}

/** The cards pushed back the most: where procrastination piles up. */
function MostPostponed({
  data,
  onOpenCard,
}: {
  data: Trimmed;
  onOpenCard?: (cardPublicId: string) => void;
}) {
  return (
    <Tile title={t`Most postponed`}>
      {data.mostPostponed.length === 0 ? (
        <p className="text-sm text-dark-800">
          {t`Nothing has been postponed in this period. Nice.`}
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {data.mostPostponed.map((card) => (
            <li key={card.publicId}>
              <button
                type="button"
                onClick={() => onOpenCard?.(card.publicId)}
                className="flex w-full items-center gap-3 rounded-concentric px-2 py-1.5 text-left hover:bg-dark-200"
              >
                <span
                  className={twMerge(
                    "flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-1.5 font-mono text-xs font-semibold tabular-nums",
                    card.postponed >= 3
                      ? "bg-red-500/20 text-red-300"
                      : "bg-amber-500/15 text-amber-300",
                  )}
                  title={
                    card.postponed === 1
                      ? t`Postponed once`
                      : t`Postponed ${card.postponed} times`
                  }
                >
                  {card.postponed}×
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-dark-1000">
                    {card.title}
                  </span>
                  <span className="block truncate text-[11px] text-dark-800">
                    {card.project}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {data.mostPostponed.length > 0 && (
        <p className="mt-auto text-[11px] text-dark-800">
          {t`Cards not done yet, by times postponed in this period. Open one and break it into a smaller first step.`}
        </p>
      )}
    </Tile>
  );
}

type BlockId = "summary" | "stalls" | "when" | "postponed" | "routines";
const DEFAULT_ORDER: BlockId[] = [
  "summary",
  "stalls",
  "when",
  "postponed",
  "routines",
];
// A new key: the old order named blocks that no longer exist.
const ORDER_STORAGE_KEY = "kan_dashboard-order-v3";
/** Blocks that take the whole row; the others sit two to a row. */
const WIDE: BlockId[] = ["summary"];

const readOrder = (): BlockId[] => {
  try {
    const stored = JSON.parse(
      localStorage.getItem(ORDER_STORAGE_KEY) ?? "[]",
    ) as BlockId[];
    const known = stored.filter((id) => DEFAULT_ORDER.includes(id));
    if (known.length === 0) return DEFAULT_ORDER;
    // Blocks added since the order was saved go at the end.
    return [...known, ...DEFAULT_ORDER.filter((id) => !known.includes(id))];
  } catch {
    return DEFAULT_ORDER;
  }
};

const readFocusGoal = () => {
  try {
    const stored = Number(localStorage.getItem(FOCUS_GOAL_STORAGE_KEY));
    return FOCUS_GOALS.find((goal) => goal === stored) ?? DEFAULT_FOCUS_GOAL;
  } catch {
    return DEFAULT_FOCUS_GOAL;
  }
};

/** A dashboard block you can drag by its handle to rearrange. */
function SortableBlock({ id, children }: { id: BlockId; children: ReactNode }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      // Move only, never scale: blocks have different sizes, and dnd-kit's
      // scale would stretch one into the shape of the slot it passes over.
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={twMerge(
        "group/block relative min-w-0",
        WIDE.includes(id) && "lg:col-span-2",
        isDragging && "z-20 scale-[1.02] rounded-panel opacity-90 shadow-float",
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={t`Move this block`}
        title={t`Drag to move`}
        className="absolute top-3.5 right-3.5 z-10 flex h-7 w-7 cursor-grab items-center justify-center rounded-full bg-dark-300/80 text-dark-900 opacity-0 transition-opacity group-hover/block:opacity-100 hover:text-dark-1000 focus-visible:opacity-100 active:cursor-grabbing"
      >
        <HiOutlineArrowsPointingOut className="h-3.5 w-3.5 rotate-45" />
      </button>
      {children}
    </div>
  );
}

/** What each part of the dashboard means. */
function DashboardHelp({ onClose }: { onClose: () => void }) {
  const items: [string, string][] = [
    [
      t`Of what you planned, how much got done`,
      t`Of the time you blocked in the planner each week, the share that belonged to cards now done. The dashed line is the average of the period.`,
    ],
    [
      t`Where it stalls`,
      t`Projects, grouped by the [Project] at the start of the title or by the first label, the most stuck first: delivered, open and postponed.`,
    ],
    [
      t`When you deliver`,
      t`Each square is a day; the brighter, the more you delivered. The number at the end of each row is that weekday's average.`,
    ],
    [
      t`Most postponed`,
      t`The cards not done yet that were pushed back the most. A card that keeps moving usually needs a smaller first step.`,
    ],
    [
      t`Routines`,
      t`Each scheduled day of a routine in the period, done in green, and how many in a row are done.`,
    ],
  ];
  return (
    <div className="glass rounded-panel p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-dark-1000">
          {t`How the dashboard works`}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={t`Close`}
          className="flex h-7 w-7 items-center justify-center rounded-full text-dark-900 hover:bg-dark-300 hover:text-dark-1000"
        >
          <HiXMark className="h-4 w-4" />
        </button>
      </div>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {items.map(([term, text]) => (
          <div key={term}>
            <dt className="text-xs font-medium text-dark-1000">{term}</dt>
            <dd className="mt-0.5 text-xs leading-relaxed text-dark-900">
              {text}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-dark-800">
        {t`Drag a block by the handle at its top right to rearrange the dashboard.`}
      </p>
    </div>
  );
}

/**
 * The board's dashboard, around one question: of what you planned, how much
 * got done. Then where work stalls, when you deliver, what keeps slipping and
 * the routines.
 * Its blocks can be rearranged; the order is remembered.
 */
export function InsightsView({
  boardPublicId,
  onOpenCard,
  onOpenPlanner,
  strongGlass = false,
}: {
  boardPublicId: string;
  onOpenCard?: (cardPublicId: string) => void;
  onOpenPlanner?: () => void;
  /** Hold the glass as firm as the list columns over a moving sky. */
  strongGlass?: boolean;
}) {
  const [weeks, setWeeks] = useState<(typeof RANGES)[number]>(8);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const closeIslandActions = useCloseIslandActions();
  const [order, setOrder] = useState<BlockId[]>(DEFAULT_ORDER);
  const [focusGoal, setFocusGoal] = useState<number>(DEFAULT_FOCUS_GOAL);
  useEffect(() => {
    setOrder(readOrder());
    setFocusGoal(readFocusGoal());
  }, []);
  const changeFocusGoal = (minutes: number) => {
    setFocusGoal(minutes);
    try {
      localStorage.setItem(FOCUS_GOAL_STORAGE_KEY, String(minutes));
    } catch {
      // Not remembered.
    }
  };

  const {
    data: raw,
    isLoading,
    isError,
    isRefetching,
    refetch,
  } = useGetBoardInsights(
    boardPublicId,
    { weeks },
    {
      query: {
        enabled: boardPublicId.length >= 12,
        select: (res) => res.data,
      },
    },
  );
  const data = useMemo(() => (raw ? trimToHistory(raw) : null), [raw]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setOrder((current) => {
      const next = arrayMove(
        current,
        current.indexOf(active.id as BlockId),
        current.indexOf(over.id as BlockId),
      );
      try {
        localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Not remembered.
      }
      return next;
    });
  };

  const blocks = (insights: Trimmed): Record<BlockId, ReactNode> => ({
    summary: <Summary data={insights} onOpenPlanner={onOpenPlanner} />,
    stalls: <Stalls data={insights} />,
    when: <WhenYouDeliver data={insights} />,
    postponed: <MostPostponed data={insights} onOpenCard={onOpenCard} />,
    routines: <Routines data={insights} />,
  });

  return (
    // Follows the theme like the lists beside it.
    <div
      data-strong-glass={strongGlass || undefined}
      className="follows-theme z-0 mx-3 mt-[calc(var(--titlebar-height,0px)+0.5rem)] mb-[51px] min-h-0 flex-1 overflow-y-auto md:mx-4"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-4 pb-4">
        {/* Its controls live in the island: hold Dashboard. */}
        <IslandActions view="dashboard">
          <div className="flex flex-col gap-1">
            {data && (
              <p className="px-2.5 pb-1 text-xs text-dark-800">
                {t`Since ${shortDate(data.start)}`}
              </p>
            )}
            <div
              role="tablist"
              aria-label={t`Period`}
              className="flex items-center gap-0.5 rounded-full bg-dark-200 p-0.5"
            >
              {RANGES.map((range) => (
                <button
                  key={range}
                  type="button"
                  role="tab"
                  aria-selected={weeks === range}
                  onClick={() => setWeeks(range)}
                  className={twMerge(
                    "flex-1 rounded-full px-3 py-1.5 text-xs font-medium text-dark-900 hover:text-dark-1000",
                    weeks === range && "bg-dark-400 text-dark-1000",
                  )}
                >
                  {t`${range} weeks`}
                </button>
              ))}
            </div>
            {/* The focus goal the day's rings measure against (Today). */}
            <div className="mt-1 flex items-center gap-2 px-2.5 py-1.5 text-[13px] text-dark-1000">
              <span className="flex-1">{t`Focus goal`}</span>
              <button
                type="button"
                onClick={() =>
                  changeFocusGoal(
                    FOCUS_GOALS[
                      FOCUS_GOALS.indexOf(
                        focusGoal as (typeof FOCUS_GOALS)[number],
                      ) - 1
                    ] ?? focusGoal,
                  )
                }
                aria-label={t`Lower the focus goal`}
                className="flex h-6 w-6 items-center justify-center rounded-full text-dark-900 hover:bg-dark-300 hover:text-dark-1000"
              >
                <HiMinus className="h-3.5 w-3.5" />
              </button>
              <span className="w-10 text-center font-mono text-xs tabular-nums">
                {minutesLabel(focusGoal)}
              </span>
              <button
                type="button"
                onClick={() =>
                  changeFocusGoal(
                    FOCUS_GOALS[
                      FOCUS_GOALS.indexOf(
                        focusGoal as (typeof FOCUS_GOALS)[number],
                      ) + 1
                    ] ?? focusGoal,
                  )
                }
                aria-label={t`Raise the focus goal`}
                className="flex h-6 w-6 items-center justify-center rounded-full text-dark-900 hover:bg-dark-300 hover:text-dark-1000"
              >
                <HiPlus className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsHelpOpen((open) => !open);
                closeIslandActions();
              }}
              aria-expanded={isHelpOpen}
              className="mt-1 flex w-full items-center gap-2.5 rounded-concentric px-2.5 py-2 text-left text-[13px] text-dark-1000 hover:bg-dark-200"
            >
              <HiOutlineQuestionMarkCircle className="h-4 w-4 text-dark-900" />
              {isHelpOpen
                ? t`Hide how the dashboard works`
                : t`How the dashboard works`}
            </button>
          </div>
        </IslandActions>

        {isHelpOpen && <DashboardHelp onClose={() => setIsHelpOpen(false)} />}

        {isError && !data ? (
          <LoadError
            title={t`Couldn't load the dashboard`}
            onRetry={() => void refetch()}
            isRetrying={isRefetching}
          />
        ) : isLoading || !data ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="glass h-48 animate-pulse rounded-panel lg:col-span-2" />
            <div className="glass h-56 animate-pulse rounded-panel" />
            <div className="glass h-56 animate-pulse rounded-panel" />
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onDragEnd}
          >
            <SortableContext items={order} strategy={rectSortingStrategy}>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {order.map((id) => (
                  <SortableBlock key={id} id={id}>
                    {blocks(data)[id]}
                  </SortableBlock>
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>
    </div>
  );
}
