import type { Transition } from "framer-motion";
import { t } from "@lingui/core/macro";
import { format } from "date-fns";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef } from "react";
import { HiXMark } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { ScheduledCard } from "../planner/plannerUtils";
import type { PlannerActions } from "../planner/usePlannerActions";
import type { TodayData } from "./useToday";
import { useLocalisation } from "~/hooks/useLocalisation";
import { RoutinesView } from "../components/RoutinesView";
import { Consistency } from "./Consistency";
import { DayRuler } from "./DayRuler";
import { Deliveries } from "./Deliveries";
import { LateCards } from "./LateCards";
import { NowCard } from "./NowCard";
import { FloatButton } from "./TodayIsland";
import { TodayRings } from "./TodayRings";
import { TodayRoutine } from "./TodayRoutine";

/**
 * The Today island grown into its full view. It shares the island's layoutId,
 * so opening it is the island itself stretching out from wherever it was:
 * over the board, beside the bottom island, or inside it.
 */
export function TodaySheet({
  data,
  boardPublicId,
  timeZone,
  canEdit,
  onClose,
  onCloseDay,
  onOpenPlanner,
  tab,
  onTabChange,
  onRetime,
  actions,
  backlogListPublicId = null,
}: {
  data: TodayData;
  /** "today" is the day itself; "routines" lists and edits the routines. */
  tab: TodayTab;
  onTabChange: (tab: TodayTab) => void;
  /** Moves or stretches a block of today from the ruler. */
  onRetime?: (card: ScheduledCard, start: number, end: number) => void;
  /** The planner's actions, for "Passou do horário" (later today). */
  actions?: PlannerActions;
  /** Where "Backlog" sends a late card, if the board has one. */
  backlogListPublicId?: string | null;
  /** Opens "Encerrar o dia", while today isn't closed. */
  onCloseDay?: () => void;
  /** Opens the whole day in the planner. */
  onOpenPlanner?: () => void;
  boardPublicId: string;
  timeZone: string;
  canEdit: boolean;
  onClose: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const { dateLocale } = useLocalisation();
  const closeRef = useRef<HTMLButtonElement>(null);
  const transition: Transition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.2, ease: "easeOut" };

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);

  // Noon keeps the board's date whatever the machine's offset.
  const dateLabel = format(
    new Date(`${data.clock.today}T12:00:00`),
    "EEEE, d MMM",
    {
      locale: dateLocale,
    },
  );

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--titlebar-height,0px)+0.625rem)] z-[45] flex justify-center px-3">
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={transition}
        style={{ borderRadius: 34 }}
        role="dialog"
        aria-modal="true"
        aria-label={t`Today`}
        className="follows-theme island-surface pointer-events-auto flex h-[calc(100dvh-5.75rem-var(--titlebar-height,0px))] w-full max-w-[67.5rem] flex-col overflow-hidden shadow-float"
      >
        <motion.div className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-center gap-4 px-6 pt-5 pb-3">
            <h1 className="text-[26px] leading-8 font-bold tracking-tight text-dark-1000 first-letter:uppercase">
              {dateLabel}
            </h1>
            <TodayTabs tab={tab} onChange={onTabChange} />
            <span className="flex-1" />
            {onCloseDay && (
              <button
                type="button"
                onClick={onCloseDay}
                className="h-7 rounded-full bg-dark-300 px-3 text-xs font-semibold text-dark-1000 transition-colors hover:bg-dark-400"
              >
                {t`Close the day`}
              </button>
            )}
            <FloatButton className="bg-dark-300 text-dark-900 hover:bg-dark-400" />
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label={t`Close`}
              className="grid h-7 w-7 place-items-center rounded-full bg-dark-300 text-dark-900 transition-colors hover:bg-dark-400 hover:text-dark-1000"
            >
              <HiXMark className="h-4 w-4" />
            </button>
          </header>
          {tab === "routines" ? (
            <div
              id="today-panel-routines"
              role="tabpanel"
              aria-labelledby="today-tab-routines"
              className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-6 pb-6"
            >
              <Consistency data={data} />
              <RoutinesView
                boardPublicId={boardPublicId}
                canEdit={canEdit}
                embedded
              />
            </div>
          ) : (
            <div
              id="today-panel-today"
              role="tabpanel"
              aria-labelledby="today-tab-today"
              className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-6 pb-6"
            >
              <div className="rounded-panel bg-dark-100 px-4 pt-3.5 pb-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
                <DayRuler
                  data={data}
                  timeZone={timeZone}
                  onRetime={canEdit ? onRetime : undefined}
                />
                <div className="mt-3 border-t border-white/10" />
                <NowCard data={data} canEdit={canEdit} />
              </div>
              {actions && (
                <LateCards
                  data={data}
                  boardPublicId={boardPublicId}
                  backlogListPublicId={backlogListPublicId}
                  actions={actions}
                  canEdit={canEdit}
                />
              )}
              {/* Deliveries on the left; the day's rings and routine
                beside them, under them on a narrow window. */}
              <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <Deliveries
                  data={data}
                  canEdit={canEdit}
                  onOpenPlanner={onOpenPlanner}
                />
                <div className="grid gap-3">
                  <TodayRings data={data} />
                  <TodayRoutine
                    data={data}
                    boardPublicId={boardPublicId}
                    canEdit={canEdit}
                    onOpenRoutines={() => {
                      onTabChange("routines");
                      requestAnimationFrame(() =>
                        document.getElementById("today-tab-routines")?.focus(),
                      );
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </div>
  );
}

export type TodayTab = "today" | "routines";

const TABS: { key: TodayTab; label: () => string }[] = [
  { key: "today", label: () => t`Today` },
  { key: "routines", label: () => t`Routine` },
];

/** Today and Routine, side by side under the date, Apple's segmented style. */
function TodayTabs({
  tab,
  onChange,
}: {
  tab: TodayTab;
  onChange: (tab: TodayTab) => void;
}) {
  const reduceMotion = useReducedMotion();
  const move = (step: number) => {
    const index = TABS.findIndex((item) => item.key === tab);
    const next = TABS[(index + step + TABS.length) % TABS.length];
    if (!next) return;
    onChange(next.key);
    document.getElementById(`today-tab-${next.key}`)?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label={t`Today sections`}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") move(1);
        else if (event.key === "ArrowLeft") move(-1);
        else return;
        event.preventDefault();
      }}
      className="flex shrink-0 gap-0.5 rounded-full bg-dark-300 p-[3px]"
    >
      {TABS.map((item) => {
        const selected = item.key === tab;
        return (
          <button
            key={item.key}
            id={`today-tab-${item.key}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`today-panel-${item.key}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.key)}
            className={twMerge(
              "relative rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors",
              selected
                ? "text-dark-1000"
                : "text-dark-900 hover:text-dark-1000",
            )}
          >
            {selected && (
              <motion.span
                layoutId="today-tab"
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: "spring", bounce: 0.15, duration: 0.35 }
                }
                className="absolute inset-0 rounded-full bg-dark-400"
              />
            )}
            <span className="relative">{item.label()}</span>
          </button>
        );
      })}
    </div>
  );
}
