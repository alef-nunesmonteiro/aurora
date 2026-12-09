import { t } from "@lingui/core/macro";
import { format, parseISO } from "date-fns";
import { useState } from "react";
import {
  HiChevronLeft,
  HiChevronRight,
  HiOutlineClipboardDocument,
} from "react-icons/hi2";

import type { WeekReportDtoOutput } from "@kan/api-client";
import { useGetWeekReport } from "@kan/api-client/hooks";
import { addDays } from "@kan/shared/utils";

import Button from "~/components/Button";
import { useLocalisation } from "~/hooks/useLocalisation";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { twMerge } from "~/utils/twMerge";
import { splitPlannerTitle } from "../planner/plannerUtils";

type Report = WeekReportDtoOutput;
type ReportCard = Report["cards"][number];
type Outcome = ReportCard["outcome"];

const OUTCOMES: Outcome[] = [
  "postponed",
  "pending",
  "scheduled",
  "done",
  "cancelled",
];

const outcomeLabel = (outcome: Outcome) =>
  ({
    postponed: t`Postponed`,
    pending: t`Pending`,
    scheduled: t`Scheduled`,
    done: t`Done`,
    cancelled: t`Cancelled`,
  })[outcome];

const OUTCOME_DOT: Record<Outcome, string> = {
  postponed: "bg-yellow-500",
  pending: "bg-light-700 dark:bg-dark-700",
  scheduled: "bg-blue-500",
  done: "bg-green-500",
  cancelled: "bg-red-500",
};

/** A week's report from the API; `weekStart` is its Monday, or this week. */
export const useWeekReport = (boardPublicId: string, weekStart?: string) =>
  useGetWeekReport(boardPublicId, weekStart ? { weekStart } : {}, {
    query: {
      enabled: boardPublicId.length >= 12,
      select: (res) => res.data,
    },
  });

/** One card's line: its title, and why it moved or was cancelled. */
function ReportLine({
  card,
  onOpen,
}: {
  card: ReportCard;
  onOpen?: (cardPublicId: string) => void;
}) {
  const { project, task } = splitPlannerTitle(card.title);
  const reasons = [
    ...card.postponements.flatMap((p) => (p.reason ? [p.reason] : [])),
    ...(card.cancelReason ? [card.cancelReason] : []),
  ];
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen?.(card.publicId)}
        disabled={!onOpen}
        className="w-full rounded-md px-2 py-1 text-left enabled:hover:bg-light-200 dark:enabled:hover:bg-dark-200"
      >
        <span className="flex items-baseline gap-2">
          <span
            title={card.title}
            className={twMerge(
              "min-w-0 flex-1 truncate text-sm text-light-1000 dark:text-dark-1000",
              card.outcome === "done" && "text-light-900 dark:text-dark-900",
            )}
          >
            {project && (
              <span className="mr-1 inline-flex rounded-xs px-1 py-px align-[1px] text-caption font-semibold ring-1 ring-light-400 dark:ring-dark-500">
                {project}
              </span>
            )}
            {task}
          </span>
          {card.postponements.length > 0 && (
            <span className="shrink-0 font-mono text-[11px] text-yellow-700 tabular-nums dark:text-yellow-300">
              {card.postponements.length}×
            </span>
          )}
        </span>
        {reasons.map((reason, i) => (
          <span
            key={i}
            className="block truncate text-xs text-light-800 dark:text-dark-800"
          >
            “{reason}”
          </span>
        ))}
      </button>
    </li>
  );
}

/**
 * The week's cards by where they ended: postponed, still pending, done and
 * cancelled, each with the reasons given.
 */
export function WeekOutcomes({
  report,
  onOpenCard,
  className,
  outcomes = OUTCOMES,
}: {
  report: Report;
  onOpenCard?: (cardPublicId: string) => void;
  className?: string;
  /** Which groups to show, in order. */
  outcomes?: Outcome[];
}) {
  return (
    <div className={twMerge("flex flex-col gap-3", className)}>
      {outcomes.map((outcome) => {
        const cards = report.cards.filter((card) => card.outcome === outcome);
        if (!cards.length) return null;
        return (
          <section key={outcome}>
            <h3 className="flex items-center gap-1.5 px-2 pb-1 text-xs font-semibold text-light-900 dark:text-dark-900">
              <span
                className={twMerge(
                  "h-1.5 w-1.5 rounded-full",
                  OUTCOME_DOT[outcome],
                )}
                aria-hidden="true"
              />
              {outcomeLabel(outcome)}
              <span className="font-mono font-normal tabular-nums">
                {cards.length}
              </span>
            </h3>
            <ul>
              {cards.map((card) => (
                <ReportLine
                  key={card.publicId}
                  card={card}
                  onOpen={onOpenCard}
                />
              ))}
            </ul>
          </section>
        );
      })}
      {report.cards.length === 0 && (
        <p className="px-2 text-sm text-light-800 dark:text-dark-800">
          {t`Nothing planned this week.`}
        </p>
      )}
    </div>
  );
}

/** Planned versus done, a bar per day. */
function DayBars({ report }: { report: Report }) {
  const { dateLocale } = useLocalisation();
  const max = Math.max(1, ...report.days.map((day) => day.planned));
  return (
    <div className="flex h-28 items-end gap-2">
      {report.days.map((day) => (
        <div
          key={day.date}
          className="flex flex-1 flex-col items-center gap-1"
          title={t`${day.done} of ${day.planned} done`}
        >
          <div className="relative w-full flex-1">
            <div
              className="absolute inset-x-0 bottom-0 rounded-sm bg-light-300 dark:bg-dark-300"
              style={{ height: `${(day.planned / max) * 100}%` }}
            />
            <div
              className="absolute inset-x-0 bottom-0 rounded-sm bg-green-500"
              style={{ height: `${(day.done / max) * 100}%` }}
            />
          </div>
          <span className="font-mono text-[11px] text-light-900 tabular-nums dark:text-dark-900">
            {day.done}/{day.planned}
          </span>
          <span className="text-[11px] text-light-800 capitalize dark:text-dark-800">
            {format(parseISO(day.date), "EEE", { locale: dateLocale })}
          </span>
        </div>
      ))}
    </div>
  );
}

/** The report as plain text, to paste anywhere. */
const toText = (report: Report, range: string) => {
  const { totals } = report;
  const percent = totals.planned
    ? Math.round((totals.done / totals.planned) * 100)
    : 0;
  const lines = [
    `${t`Week report`} · ${range}`,
    "",
    t`In the week ${totals.planned} · Done ${totals.done} (${percent}%) · Scheduled ${totals.scheduled} · Postponed ${totals.postponed} · Pending ${totals.pending} · Cancelled ${totals.cancelled}`,
  ];
  for (const outcome of OUTCOMES) {
    const cards = report.cards.filter((card) => card.outcome === outcome);
    if (!cards.length) continue;
    lines.push("", `${outcomeLabel(outcome)} (${cards.length})`);
    for (const card of cards) {
      lines.push(`- ${card.title}`);
      for (const p of card.postponements)
        if (p.reason) lines.push(`  · ${t`postponed`}: ${p.reason}`);
      if (card.cancelReason)
        lines.push(`  · ${t`cancelled`}: ${card.cancelReason}`);
    }
  }
  return lines.join("\n");
};

/**
 * The week report: planned versus done by day, then every card by where it
 * ended, with the reasons for postponing. Copies as text.
 */
export function WeekReportModal({
  boardPublicId,
  onOpenCard,
}: {
  boardPublicId: string;
  onOpenCard?: (cardPublicId: string) => void;
}) {
  const { closeModal } = useModal();
  const { showPopup } = usePopup();
  const { dateLocale } = useLocalisation();
  const [weekStart, setWeekStart] = useState<string | undefined>();
  const { data: report, isLoading } = useWeekReport(boardPublicId, weekStart);

  const range = report
    ? `${format(parseISO(report.weekStart), "d MMM", { locale: dateLocale })} – ${format(parseISO(report.weekEnd), "d MMM", { locale: dateLocale })}`
    : "";
  const percent = report?.totals.planned
    ? Math.round((report.totals.done / report.totals.planned) * 100)
    : 0;

  const copy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(toText(report, range));
      showPopup({
        header: t`Report copied`,
        message: t`Paste it wherever you need.`,
        icon: "success",
      });
    } catch {
      showPopup({
        header: t`Unable to copy the report`,
        message: t`Please try again.`,
        icon: "error",
      });
    }
  };

  return (
    <div className="flex max-h-[80vh] flex-col p-5">
      <div className="flex items-center gap-2 pb-3">
        <h2 className="flex-1 text-sm font-semibold text-neutral-900 dark:text-dark-1000">
          {t`Week report`}
        </h2>
        <button
          type="button"
          onClick={() => report && setWeekStart(addDays(report.weekStart, -7))}
          aria-label={t`Previous week`}
          className="rounded-md p-1 text-light-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-200"
        >
          <HiChevronLeft className="h-4 w-4" />
        </button>
        <span className="min-w-28 text-center text-xs text-light-900 tabular-nums dark:text-dark-900">
          {range}
        </span>
        <button
          type="button"
          onClick={() => report && setWeekStart(addDays(report.weekStart, 7))}
          aria-label={t`Next week`}
          className="rounded-md p-1 text-light-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-200"
        >
          <HiChevronRight className="h-4 w-4" />
        </button>
      </div>

      {isLoading || !report ? (
        <div className="h-48 animate-pulse rounded bg-light-200 dark:bg-dark-200" />
      ) : (
        <div className="min-h-0 overflow-y-auto">
          <div className="grid grid-cols-3 gap-2 pb-4 text-center sm:grid-cols-6">
            {[
              [t`In the week`, report.totals.planned],
              [t`Done`, `${report.totals.done} · ${percent}%`],
              [t`Scheduled`, report.totals.scheduled],
              [t`Postponed`, report.totals.postponed],
              [t`Pending`, report.totals.pending],
              [t`Cancelled`, report.totals.cancelled],
            ].map(([label, value]) => (
              <div
                key={String(label)}
                className="rounded-md bg-light-200/70 px-1 py-2 dark:bg-dark-200/60"
              >
                <div className="font-mono text-sm text-light-1000 tabular-nums dark:text-dark-1000">
                  {value}
                </div>
                <div className="text-[11px] text-light-800 dark:text-dark-800">
                  {label}
                </div>
              </div>
            ))}
          </div>
          <h3 className="pb-2 text-xs font-semibold text-light-900 dark:text-dark-900">
            {t`Planned versus done`}
          </h3>
          <DayBars report={report} />
          <WeekOutcomes
            report={report}
            className="pt-4"
            onOpenCard={
              onOpenCard
                ? (id) => {
                    closeModal();
                    onOpenCard(id);
                  }
                : undefined
            }
          />
        </div>
      )}

      <div className="mt-5 flex justify-end gap-2">
        <Button size="sm" variant="secondary" onClick={() => closeModal()}>
          {t`Close`}
        </Button>
        <Button
          size="sm"
          onClick={() => void copy()}
          disabled={!report}
          iconLeft={<HiOutlineClipboardDocument className="h-4 w-4" />}
        >
          {t`Copy report`}
        </Button>
      </div>
    </div>
  );
}
