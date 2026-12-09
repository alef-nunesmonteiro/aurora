import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useState } from "react";
import {
  HiOutlineCalendarDays,
  HiOutlineChartBar,
  HiOutlineClock,
  HiOutlineFolder,
  HiOutlineSun,
} from "react-icons/hi2";

import type { DeliveryDay } from "./DeliveryGrid";
import { toIntlLocale } from "~/utils/locale";
import { twMerge } from "~/utils/twMerge";
import { DeliveryGrid } from "./DeliveryGrid";
import { LineChart } from "./LineChart";

export interface DeliveryStats {
  today: string;
  days: DeliveryDay[];
  weeks: string[];
  projects: { name: string; weekly: number[]; total: number }[];
}

export interface ThreadSummary {
  publicId: string;
  title: string;
  updatedAt: string;
}

/** The API names a thread "New conversation" until its first message. */
export const threadTitle = (title: string) =>
  title === "New conversation" ? t`New conversation` : title;

const greeting = (name: string) => {
  const hour = new Date().getHours();
  const first = name.split(" ")[0] ?? name;
  if (hour < 5) return first ? t`Good evening, ${first}` : t`Good evening`;
  if (hour < 12) return first ? t`Good morning, ${first}` : t`Good morning`;
  if (hour < 18) return first ? t`Good afternoon, ${first}` : t`Good afternoon`;
  return first ? t`Good evening, ${first}` : t`Good evening`;
};

function Section({
  icon,
  title,
  aside,
  children,
}: {
  icon: ReactNode;
  title: string;
  aside?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-concentric bg-(--isl-row) p-3">
      <h5 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold">
        <span className="text-(--isl-fg2)">{icon}</span>
        {title}
        {aside && (
          <em className="ml-auto font-medium text-(--isl-fg2) not-italic">
            {aside}
          </em>
        )}
      </h5>
      {children}
    </section>
  );
}

/** The project whose deliveries grew the most, shown in the accent first. */
const defaultHighlight = (projects: DeliveryStats["projects"]) =>
  [...projects].sort(
    (a, b) =>
      (b.weekly.at(-1) ?? 0) -
      (b.weekly[0] ?? 0) -
      ((a.weekly.at(-1) ?? 0) - (a.weekly[0] ?? 0)),
  )[0]?.name;

function ProjectLines({ stats }: { stats: DeliveryStats }) {
  const { i18n } = useLingui();
  const fallback = defaultHighlight(stats.projects);
  const [hovered, setHovered] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const highlight = hovered ?? picked ?? fallback;
  const current = stats.projects.find((p) => p.name === highlight);

  // The month shows on the first week and wherever it changes.
  const monthOf = (week: string | undefined) =>
    week ? new Date(`${week}T12:00:00Z`).getUTCMonth() : -1;
  const labels = stats.weeks.map((week, i) => {
    const date = new Date(`${week}T12:00:00Z`);
    const withMonth = monthOf(stats.weeks[i - 1]) !== date.getUTCMonth();
    return date.toLocaleDateString(toIntlLocale(i18n.locale), {
      day: "numeric",
      ...(withMonth && { month: "short" }),
      timeZone: "UTC",
    });
  });

  const from = current?.weekly[0] ?? 0;
  const to = current?.weekly.at(-1) ?? 0;

  return (
    <>
      <LineChart
        series={stats.projects.map((p) => ({ key: p.name, values: p.weekly }))}
        labels={labels}
        highlight={highlight}
        ariaLabel={t`Cards delivered per project, per week`}
      />
      <div
        className="mt-2 flex flex-wrap gap-3 text-[11.5px] text-(--isl-fg2)"
        onMouseLeave={() => setHovered(null)}
      >
        {stats.projects.map((project) => {
          const on = project.name === highlight;
          return (
            <button
              key={project.name}
              type="button"
              aria-pressed={on}
              onMouseEnter={() => setHovered(project.name)}
              onFocus={() => setHovered(project.name)}
              onBlur={() => setHovered(null)}
              onClick={() => setPicked(project.name)}
              className={twMerge(
                "inline-flex items-center gap-1.5 opacity-55 transition-opacity",
                on && "opacity-100",
              )}
            >
              <i
                className="h-0.5 w-2.5 rounded-sm"
                style={{ background: on ? "#0a84ff" : "var(--isl-sep)" }}
              />
              {project.name}{" "}
              <b className="font-semibold text-(--isl-fg)">{project.total}</b>
            </button>
          );
        })}
      </div>
      {current && (
        <p className="mt-2 text-xs text-(--isl-fg2)">
          <b className="font-semibold text-(--isl-fg)">{current.name}</b>{" "}
          {t`went from ${from} to ${to} deliveries a week.`}
        </p>
      )}
    </>
  );
}

const relativeDay = (iso: string, locale: string) => {
  const date = new Date(iso);
  const today = new Date();
  const days = Math.round(
    (new Date(today.toDateString()).getTime() -
      new Date(date.toDateString()).getTime()) /
      86_400_000,
  );
  if (days <= 0) return t`Today`;
  if (days === 1) return t`Yesterday`;
  return date.toLocaleDateString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
};

/** The panel's start: when you deliver, per project, and recent threads. */
export function AssistantHome({
  userName,
  stats,
  statsLoading,
  threads,
  onPickDay,
  onOpenThread,
  onShowAll,
}: {
  userName: string;
  stats: DeliveryStats | undefined;
  statsLoading: boolean;
  threads: ThreadSummary[];
  onPickDay: (day: DeliveryDay, label: string) => void;
  onOpenThread: (thread: ThreadSummary) => void;
  /** Opens the history with every conversation. */
  onShowAll: () => void;
}) {
  const { i18n } = useLingui();
  const hasDeliveries = !!stats?.days.some((day) => day.delivered > 0);

  return (
    <>
      <div className="flex items-center gap-3 px-1 pt-1.5 pb-0.5">
        <div>
          <h3 className="text-[17px] font-semibold">{greeting(userName)}</h3>
          <p className="mt-0.5 text-xs text-(--isl-fg2)">
            {statsLoading
              ? t`Gathering your deliveries…`
              : hasDeliveries
                ? t`Ask about your cards or tap a day to see what you delivered.`
                : t`Ask about your cards or ask me to create one.`}
          </p>
        </div>
      </div>

      <Section
        icon={<HiOutlineCalendarDays className="h-4 w-4" />}
        title={t`When you deliver`}
        aside={t`20 weeks`}
      >
        <DeliveryGrid
          days={stats?.days ?? []}
          today={stats?.today ?? ""}
          loading={statsLoading}
          onPickDay={onPickDay}
        />
      </Section>

      {stats && stats.projects.length > 0 && (
        <Section
          icon={<HiOutlineFolder className="h-4 w-4" />}
          title={t`Cards delivered per project`}
          aside={t`per week`}
        >
          <ProjectLines stats={stats} />
        </Section>
      )}

      {threads.length > 0 && (
        <div>
          <h6 className="m-1 flex items-center justify-between text-[11px] font-semibold text-(--isl-fg2)">
            {t`Recent`}
            <button
              type="button"
              onClick={onShowAll}
              className="font-medium text-(--isl-fg2) hover:text-(--isl-fg)"
            >
              {t`See all`}
            </button>
          </h6>
          {threads.slice(0, 3).map((thread) => (
            <button
              key={thread.publicId}
              type="button"
              onClick={() => onOpenThread(thread)}
              className="flex w-full items-center gap-2.5 rounded-block px-2 py-2.5 text-left transition-colors hover:bg-(--isl-row)"
            >
              <span className="min-w-0 flex-1 truncate font-medium">
                {threadTitle(thread.title)}
              </span>
              <small className="text-[11px] text-(--isl-fg2)">
                {relativeDay(thread.updatedAt, toIntlLocale(i18n.locale))}
              </small>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** A new, empty conversation: what the assistant does, and a few starts. */
export function AssistantFresh({ onAsk }: { onAsk: (text: string) => void }) {
  const chips = [
    { icon: HiOutlineSun, text: t`What do I have today?` },
    {
      icon: HiOutlineCalendarDays,
      text: t`Move my overdue cards to Monday morning`,
    },
    {
      icon: HiOutlineChartBar,
      text: t`How much did I deliver in the last few weeks?`,
    },
    {
      icon: HiOutlineClock,
      text: t`Create a card: call the accountant tomorrow at 10am`,
    },
  ];
  return (
    <>
      <div className="flex items-center gap-3 px-1 pt-1.5 pb-0.5">
        <div>
          <h3 className="text-[17px] font-semibold">{t`What shall we organize?`}</h3>
          <p className="mt-0.5 text-xs text-(--isl-fg2)">
            {t`I read and move your cards. I ask before changing anything.`}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        {chips.map(({ icon: Icon, text }) => (
          <button
            key={text}
            type="button"
            onClick={() => onAsk(text)}
            className="flex w-full items-center gap-2.5 rounded-block p-2.5 text-left font-medium transition-colors hover:bg-(--isl-row)"
          >
            <Icon className="h-4 w-4 flex-none text-(--isl-fg2)" />
            {text}
          </button>
        ))}
      </div>
    </>
  );
}
