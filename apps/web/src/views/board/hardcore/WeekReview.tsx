import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  cancelCard,
  getGetLeftBehindCardsQueryKey,
  postponeCard,
  useGetHardcoreWeek,
} from "@kan/api-client/hooks";
import { addDays, getWeekMonday } from "@kan/shared/utils";

import type { TodayData } from "../today/useToday";
import type { WeekSuggestion } from "./weekReviewRules";
import type { BoardDetail } from "~/utils/boardCache";
import { useLocalisation } from "~/hooks/useLocalisation";
import { usePopup } from "~/providers/popup";
import { getApiBadRequestMessage } from "~/utils/apiError";
import { useBoardCache } from "~/utils/boardCache";
import { toAppleHue } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import { useWeekReport } from "../components/WeekReport";
import { flattenCards } from "../planner/plannerUtils";
import { CardTitle, chip, primary, secondary } from "../today/DecisionRow";
import { reasonLabel } from "./HardcoreLock";
import { risingReason, weekSuggestions } from "./weekReviewRules";

const NEUTRAL = "#8e8e93";
const ORANGE = "#ff9f0a";
const GREEN = "#30d158";

type Step = 1 | 2 | 3 | 4;
type Destination = "next_week" | "backlog" | "cancel";

/**
 * "Revisar e planejar a semana": how the week went, what made it late (the
 * reasons given in Hardcore Mode), what goes on, and what to change next
 * week. Opened by the week review routine; done, it checks the routine off.
 */
export function WeekReview({
  board,
  today,
  routinePublicId,
  canEdit,
  onClose,
  onDone,
}: {
  board: BoardDetail;
  today: TodayData;
  /** The routine checked off at the end. */
  routinePublicId: string | null;
  canEdit: boolean;
  onClose: () => void;
  /** Leaves the review for the planner, to plan next week. */
  onDone: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const { dateLocale } = useLocalisation();
  const queryClient = useQueryClient();
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();
  const panelRef = useRef<HTMLDivElement>(null);
  const weekStart = getWeekMonday(today.clock.today);
  const nextMonday = addDays(weekStart, 7);
  const [step, setStep] = useState<Step>(1);
  const [decisions, setDecisions] = useState<Record<string, Destination>>({});
  const [chosen, setChosen] = useState<Record<number, boolean>>({});

  const report = useWeekReport(board.publicId, weekStart);
  const week = useGetHardcoreWeek(
    board.publicId,
    { weekStart },
    { query: { select: (res) => res.data } },
  );

  useEffect(() => {
    panelRef.current
      ?.querySelector<HTMLElement>("[data-autofocus]")
      ?.focus({ preventScroll: true });
  }, [step]);

  const dayName = (index: number) =>
    format(new Date(`${addDays(weekStart, index)}T12:00:00`), "EEE", {
      locale: dateLocale,
    });
  const dayNameLong = (index: number) =>
    format(new Date(`${addDays(weekStart, index)}T12:00:00`), "EEEE", {
      locale: dateLocale,
    });

  // Cards late this week that are still open on the board.
  const allCards = useMemo(() => flattenCards(board.lists), [board.lists]);
  const openLate = useMemo(
    () =>
      (week.data?.cards ?? []).flatMap((card) => {
        const onBoard = allCards.find(
          (item) => item.publicId === card.publicId,
        );
        if (!onBoard || onBoard.status === "done") return [];
        return [
          {
            ...card,
            hue: toAppleHue(onBoard.labels[0]?.colourCode) ?? NEUTRAL,
          },
        ];
      }),
    [week.data, allCards],
  );
  const backlogList = board.lists.find((list) => list.kind === "backlog");
  const missing = openLate.filter((card) => !decisions[card.publicId]).length;

  const onError = (error: unknown) =>
    showPopup({
      header: t`Unable to save`,
      message:
        getApiBadRequestMessage(error) ??
        t`Please try again later, or contact customer support.`,
      icon: "error",
    });

  const apply = useMutation({
    mutationFn: async () => {
      for (const card of openLate) {
        const decision = decisions[card.publicId];
        if (decision === "next_week")
          await postponeCard(card.publicId, {
            date: nextMonday,
            reason: t`Late during the week`,
          });
        else if (decision === "backlog" && backlogList)
          await postponeCard(card.publicId, {
            listPublicId: backlogList.publicId,
            reason: t`Late during the week`,
          });
        else if (decision === "cancel")
          await cancelCard(card.publicId, { reason: t`Late during the week` });
      }
    },
    onSuccess: () => setStep(4),
    onError,
    onSettled: () =>
      Promise.all([
        boardCache.invalidate(),
        queryClient.invalidateQueries({
          queryKey: getGetLeftBehindCardsQueryKey(board.publicId),
        }),
      ]),
  });

  const finish = () => {
    if (routinePublicId)
      today.toggleRoutine(routinePublicId, today.clock.today, true);
    onDone();
  };

  const suggestionText = (suggestion: WeekSuggestion) => {
    switch (suggestion.kind) {
      case "checklist":
        return {
          title: t`Build the card's checklist before putting it in the day`,
          why: t`You said "I got stuck" ${suggestion.count} times, on cards with no checklist.`,
        };
      case "more_time":
        return {
          title: suggestion.project
            ? t`Plan 30 min more on ${suggestion.project} cards`
            : t`Plan 30 min more per card`,
          why: t`You said "I underestimated the time" ${suggestion.count} times.`,
        };
      case "lighter_day":
        return {
          title: t`Keep ${dayNameLong(suggestion.weekday)} lighter`,
          why: t`It was the day the app locked most: ${suggestion.count} times.`,
        };
      case "rest":
        return {
          title: t`Plan fewer cards for the end of the day`,
          why: t`You said "Tired" ${suggestion.count} times.`,
        };
    }
  };

  let body: ReactNode = null;

  if (step === 1) {
    const data = report.data;
    const total = data?.totals.planned ?? 0;
    const done = data?.totals.done ?? 0;
    const max = Math.max(1, ...(data?.days ?? []).map((day) => day.planned));
    const worst = (data?.days ?? [])
      .map((day, index) => ({ ...day, index }))
      .filter((day) => day.planned > 0)
      .sort((a, b) => a.done / a.planned - b.done / b.planned)[0];
    body = (
      <>
        <StepHead
          title={t`How the week went`}
          hint={
            data
              ? [
                  t`${done} of ${total} cards delivered (${total ? Math.round((done / total) * 100) : 0}%).`,
                  worst
                    ? t`Worst day: ${dayNameLong(worst.index)}, ${worst.done} of ${worst.planned}.`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" ")
              : t`Loading…`
          }
        />
        <div className="flex h-36 items-end gap-2 px-6" aria-hidden="true">
          {(data?.days ?? []).map((day, index) => {
            const locks = week.data?.byWeekday[index] ?? 0;
            return (
              <div
                key={day.date}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-[11px] text-dark-800"
              >
                <span
                  className="relative w-full rounded-md bg-dark-300"
                  style={{ height: `${(day.planned / max) * 100}%` }}
                >
                  <span
                    className="absolute inset-x-0 bottom-0 rounded-md"
                    style={{
                      height: `${day.planned ? (day.done / day.planned) * 100 : 0}%`,
                      backgroundColor: GREEN,
                    }}
                  />
                </span>
                <span className="first-letter:uppercase">{dayName(index)}</span>
                <span style={{ color: locks ? ORANGE : undefined }}>
                  {locks ? t`locked ${locks}×` : " "}
                </span>
              </div>
            );
          })}
        </div>
        <p className="sr-only">
          {(data?.days ?? [])
            .map(
              (day, index) =>
                `${dayNameLong(index)}: ${day.done}/${day.planned}`,
            )
            .join(", ")}
        </p>
        <Footer>
          <span className="text-xs text-dark-800">
            {t`It's the week report the app already has.`}
          </span>
          <button
            type="button"
            data-autofocus
            onClick={() => setStep(2)}
            className={primary}
          >
            {t`Continue`}
          </button>
        </Footer>
      </>
    );
  }

  if (step === 2) {
    const data = week.data;
    const max = Math.max(
      1,
      ...(data?.reasons ?? []).flatMap((item) => [item.count, item.previous]),
    );
    const rising = data ? risingReason(data) : null;
    body = (
      <>
        <StepHead
          title={t`What made you late`}
          hint={
            !data
              ? t`Loading…`
              : data.locks === 0
                ? t`The app didn't lock this week.`
                : [
                    t`The app locked ${data.locks} times this week (last week: ${data.previousLocks}).`,
                    data.averageMinutesToRelease !== null
                      ? t`On average you took ${data.averageMinutesToRelease} min to unlock it.`
                      : null,
                    data.snoozes
                      ? t`You postponed ${data.snoozes} time(s).`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" ")
          }
        />
        {data && data.reasons.length > 0 && (
          <div className="mx-6 mb-2 rounded-[14px] bg-dark-100 px-4 py-3">
            <h3 className="mb-2 text-[13px] font-semibold text-dark-1000">
              {t`Reasons this week`}
            </h3>
            <ul className="grid gap-2">
              {data.reasons.map((item) => (
                <li
                  key={item.reason}
                  className="flex items-center gap-3 text-[13px]"
                >
                  <span className="w-44 shrink-0 text-dark-800">
                    {reasonLabel(item.reason)}
                  </span>
                  <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-dark-300">
                    <span
                      className="absolute inset-y-0 left-0 rounded-full"
                      style={{
                        width: `${(item.count / max) * 100}%`,
                        backgroundColor: ORANGE,
                      }}
                    />
                    <span
                      className="absolute inset-y-0 w-0.5 bg-dark-900"
                      style={{ left: `${(item.previous / max) * 100}%` }}
                    />
                  </span>
                  <span className="w-6 text-right text-xs text-dark-800 tabular-nums">
                    {item.count}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-dark-700">
              {t`The orange bar is this week. The line is last week.`}
            </p>
          </div>
        )}
        {rising && (
          <p
            className="mx-6 mb-2 rounded-[14px] px-4 py-3 text-[13.5px] font-semibold text-dark-1000"
            style={{ backgroundColor: "rgba(255,159,10,.12)" }}
          >
            {t`"${reasonLabel(rising.reason)}" went from ${rising.previous} to ${rising.count}.`}
          </p>
        )}
        {data && data.notes.length > 0 && (
          <div className="mx-6 rounded-[14px] bg-dark-100 px-4 py-3">
            <h3 className="mb-1 text-[13px] font-semibold text-dark-1000">
              {t`What you wrote`}
            </h3>
            <ul className="divide-y divide-dark-300">
              {data.notes.map((note, index) => (
                <li key={index} className="flex gap-3 py-2 text-[13px]">
                  <span className="w-20 shrink-0 text-xs text-dark-700 tabular-nums">
                    {format(new Date(`${note.date}T12:00:00`), "EEE", {
                      locale: dateLocale,
                    })}{" "}
                    {note.time}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-dark-800">
                      {reasonLabel(note.reason)} · {note.cardTitle}
                    </span>
                    <span className="text-dark-1000">“{note.note}”</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Footer>
          <button
            type="button"
            onClick={() => setStep(1)}
            className={secondary}
          >
            {t`Back`}
          </button>
          <button
            type="button"
            data-autofocus
            onClick={() => setStep(openLate.length ? 3 : 4)}
            className={primary}
          >
            {t`Continue`}
          </button>
        </Footer>
      </>
    );
  }

  if (step === 3)
    body = (
      <>
        <StepHead
          title={t`What carries on next week`}
          hint={t`The cards that ran late most come first. If a card is late every week, maybe it's time to cancel it.`}
        />
        <ul className="grid gap-1.5 px-6">
          {openLate.map((card, index) => {
            const decision = decisions[card.publicId];
            const options: { value: Destination; label: string }[] = [
              { value: "next_week", label: t`Next week` },
              ...(backlogList
                ? [{ value: "backlog" as const, label: t`Backlog` }]
                : []),
              { value: "cancel", label: t`Cancel it` },
            ];
            return (
              <li
                key={card.publicId}
                className="grid gap-2 rounded-[14px] bg-dark-100 px-3 py-2.5"
              >
                <span className="min-w-0">
                  <CardTitle title={card.title} hue={card.hue} />
                  <span
                    className="mt-0.5 block pl-4 text-xs"
                    style={{ color: ORANGE }}
                  >
                    {[
                      card.count === 1
                        ? t`Late once`
                        : t`Late ${card.count} times`,
                      ...card.reasons.map(
                        (item) => `${reasonLabel(item.reason)} ${item.count}×`,
                      ),
                    ].join(" · ")}
                  </span>
                </span>
                <span
                  role="radiogroup"
                  aria-label={t`Where it goes`}
                  className="flex flex-wrap gap-1 pl-4"
                >
                  {options.map((option, optionIndex) => (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={decision === option.value}
                      data-autofocus={
                        index === 0 && optionIndex === 0 ? true : undefined
                      }
                      onClick={() =>
                        setDecisions((all) => ({
                          ...all,
                          [card.publicId]: option.value,
                        }))
                      }
                      className={twMerge(
                        chip,
                        "focus-visible:ring-2 focus-visible:ring-dark-1000 focus-visible:outline-none",
                        decision === option.value &&
                          (option.value === "cancel"
                            ? "bg-[#ff375f] text-[#fff] hover:bg-[#ff375f] hover:text-[#fff]"
                            : "bg-dark-1000 text-dark-50 hover:bg-dark-1000 hover:text-dark-50"),
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </span>
              </li>
            );
          })}
        </ul>
        <Footer>
          <button
            type="button"
            onClick={() => setStep(2)}
            className={secondary}
          >
            {t`Back`}
          </button>
          <span className="flex items-center gap-3">
            <span className="text-xs text-dark-800">
              {missing ? t`${missing} left to decide` : ""}
            </span>
            <button
              type="button"
              disabled={missing > 0 || apply.isPending || !canEdit}
              onClick={() => apply.mutate()}
              className={primary}
            >
              {t`Continue`}
            </button>
          </span>
        </Footer>
      </>
    );

  if (step === 4) {
    const suggestions = week.data ? weekSuggestions(week.data) : [];
    body = (
      <>
        <StepHead
          title={t`Plan next week`}
          hint={
            suggestions.length
              ? t`From what made you late, the app suggests a few changes. Pick the ones you'll do.`
              : t`Nothing repeated enough this week to suggest a change.`
          }
        />
        <ul className="grid gap-1.5 px-6">
          {suggestions.map((suggestion, index) => {
            const text = suggestionText(suggestion);
            const on = !!chosen[index];
            return (
              <li
                key={suggestion.kind}
                className="flex items-center gap-3 rounded-[14px] bg-dark-100 px-3 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-semibold text-dark-1000">
                    {text.title}
                  </span>
                  <span className="block text-xs text-dark-800">
                    {text.why}
                  </span>
                </span>
                <button
                  type="button"
                  aria-pressed={on}
                  data-autofocus={index === 0 ? true : undefined}
                  onClick={() => setChosen((all) => ({ ...all, [index]: !on }))}
                  className={twMerge(
                    chip,
                    "focus-visible:ring-2 focus-visible:ring-dark-1000 focus-visible:outline-none",
                    on &&
                      "bg-[#30d158] font-semibold text-[#000] hover:bg-[#30d158] hover:text-[#000]",
                  )}
                >
                  {on ? t`✓ I'll do it` : t`I'll do it`}
                </button>
              </li>
            );
          })}
        </ul>
        <Footer>
          <button
            type="button"
            onClick={() => setStep(openLate.length ? 3 : 2)}
            className={secondary}
          >
            {t`Back`}
          </button>
          <button
            type="button"
            data-autofocus={suggestions.length ? undefined : true}
            onClick={finish}
            className={primary}
          >
            {t`Plan the week`}
          </button>
        </Footer>
      </>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--titlebar-height,0px)+0.625rem)] z-[45] flex justify-center px-3">
      <motion.div
        ref={panelRef}
        initial={reduceMotion ? false : { opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={
          reduceMotion ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }
        }
        style={{ borderRadius: 34 }}
        role="dialog"
        aria-modal="true"
        aria-label={t`Review and plan the week`}
        className="follows-theme island-surface pointer-events-auto flex max-h-[calc(100dvh-5.75rem-var(--titlebar-height,0px))] w-full max-w-[44rem] flex-col overflow-y-auto shadow-float"
      >
        <header className="flex items-start gap-4 px-6 pt-5 pb-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-dark-800">
              {t`Week of ${format(new Date(`${weekStart}T12:00:00`), "d MMM", { locale: dateLocale })} to ${format(new Date(`${addDays(weekStart, 6)}T12:00:00`), "d MMM", { locale: dateLocale })}`}
            </p>
            <h1 className="text-[26px] leading-8 font-bold tracking-tight text-dark-1000">
              {t`Review and plan the week`}
            </h1>
          </div>
          <button type="button" onClick={onClose} className={secondary}>
            {t`Not now`}
          </button>
        </header>
        <div className="flex gap-1.5 px-6 pb-4" aria-hidden="true">
          {[1, 2, 3, 4].map((index) => (
            <span
              key={index}
              className={twMerge(
                "h-1 flex-1 rounded-full bg-dark-300 transition-colors",
                index <= step && "bg-dark-1000",
              )}
            />
          ))}
        </div>
        {body}
      </motion.div>
    </div>
  );
}

/** The island's call when the week review routine is due. */
export function WeekReviewCall({ onStart }: { onStart: () => void }) {
  const reduceMotion = useReducedMotion();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--titlebar-height,0px)+0.625rem)] z-[46] flex justify-center px-3">
      <motion.div
        role="status"
        initial={reduceMotion ? false : { opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className="follows-theme island-surface pointer-events-auto flex items-center gap-3 rounded-full py-1.5 pr-1.5 pl-4 shadow-float"
      >
        <span
          aria-hidden="true"
          className="h-2 w-2 rounded-full bg-[#ffd60a]"
        />
        <span className="text-[13px] font-semibold text-dark-1000">
          {t`Time to review and plan the week`}
        </span>
        <button
          type="button"
          onClick={onStart}
          className={twMerge(primary, "h-8 px-3 text-[12.5px]")}
        >
          {t`Start`}
        </button>
      </motion.div>
    </div>
  );
}

function StepHead({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="px-6">
      <h2 className="text-[17px] font-semibold text-dark-1000">{title}</h2>
      <p className="mt-0.5 mb-3 text-[13px] text-dark-800">{hint}</p>
    </div>
  );
}

function Footer({ children }: { children: ReactNode }) {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-3 px-6 pt-4 pb-5">
      {children}
    </footer>
  );
}
