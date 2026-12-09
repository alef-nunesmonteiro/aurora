import { t } from "@lingui/core/macro";
import { useEffect, useState } from "react";
import {
  HiCheck,
  HiOutlineBolt,
  HiOutlinePause,
  HiOutlinePlay,
} from "react-icons/hi2";

import { useGetCard } from "@kan/api-client/hooks";

import { useCardReview } from "~/hooks/useCardReview";
import {
  awayMs,
  focusedMs,
  formatRemaining,
  isoWeek,
  useLockIn,
  useNow,
} from "~/utils/lockIn";
import { twMerge } from "~/utils/twMerge";
import { splitPlannerTitle } from "~/views/board/planner/plannerUtils";
import { SubtaskList } from "~/views/board/planner/SubtaskList";

const stripHtml = (html: string) =>
  html
    .replace(/<(br|\/p|\/li|\/h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

function Chip({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "warning" | "danger";
}) {
  return (
    <span
      className={twMerge(
        "inline-flex items-center rounded-full px-2.5 py-1 text-[11px] ring-1",
        tone === "neutral" && "text-dark-950 ring-dark-400",
        tone === "warning" &&
          "bg-amber-500/10 text-amber-300 ring-amber-500/30",
        tone === "danger" && "bg-red-500/10 text-red-300 ring-red-500/30",
      )}
    >
      {children}
    </span>
  );
}

/**
 * Lock-in: one card floating over everything, with the time left, when the
 * session started, its due date, how many weeks it has been carried over,
 * its description and its subtasks. Esc folds it into the island.
 */
export function LockInOverlay() {
  const lockIn = useLockIn();
  const { session } = lockIn;
  const now = useNow(!!session);
  const { complete } = useCardReview();
  const [isConfirmingAbandon, setIsConfirmingAbandon] = useState(false);
  const { data: card, refetch } = useGetCard(session?.cardPublicId ?? "", {
    query: {
      enabled: !!session && session.cardPublicId.length >= 12,
      select: (res) => res.data,
    },
  });

  // Strict: Esc doesn't close anything, it only pauses (and the time away
  // starts counting). In a browser tab, leaving the tab counts as away too.
  // In the desktop app, going to another window is often the work itself:
  // the session keeps running and the floating window comes up over the
  // other apps, then goes away again on the way back.
  const isRunning = !!session && !session.pausedAt;
  useEffect(() => {
    if (!isRunning) return;
    const float =
      typeof window === "undefined" ? undefined : window.auroraDesktop?.float;
    let floatedByUs = false;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        lockIn.pause();
      }
    };
    const onLeave = () => {
      if (!float?.toggle || !float.isOpen) return;
      void float.isOpen().then((open) => {
        if (open) return;
        floatedByUs = true;
        void float.toggle?.();
      });
    };
    const onBack = () => {
      if (!floatedByUs || !float?.toggle || !float.isOpen) return;
      floatedByUs = false;
      void float.isOpen().then((open) => {
        if (open) void float.toggle?.();
      });
    };
    const onHidden = () => {
      if (document.visibilityState !== "hidden") return onBack();
      if (float?.toggle) onLeave();
      else lockIn.pause();
    };
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("blur", onLeave);
    window.addEventListener("focus", onBack);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("blur", onLeave);
      window.removeEventListener("focus", onBack);
    };
  }, [isRunning, lockIn]);

  if (!session) return null;

  const isPaused = !!session.pausedAt;
  const focused = focusedMs(session, now);
  const away = awayMs(session, now);
  const remaining = session.durationMinutes * 60_000 - focused;
  const total = session.durationMinutes * 60_000;
  const elapsedRatio = Math.min(Math.max(1 - remaining / total, 0), 1);
  const isOver = remaining < 0;
  const circumference = 2 * Math.PI * 54;

  const today = new Date(now);
  const currentWeek = isoWeek(today);
  const createdWeek = card ? isoWeek(new Date(card.createdAt)) : null;
  const due = card?.dueDate ? new Date(card.dueDate) : null;
  const dueWeek = due ? isoWeek(due) : null;
  const weeksLate =
    dueWeek !== null && due && due < today ? currentWeek - dueWeek : 0;
  const isOverdue = !!due && due < today && card?.status !== "done";
  const { project, task } = splitPlannerTitle(card?.title ?? "");
  const description = card?.description ? stripHtml(card.description) : "";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t`Lock-in`}
      className="dark fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
    >
      <section className="flex max-h-[88vh] w-[min(42rem,100%)] flex-col overflow-hidden rounded-ring bg-dark-100 ring-1 shadow-float ring-white/10">
        <header className="flex items-center gap-2 px-6 pt-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/15 px-2.5 py-1 text-[11px] font-semibold text-blue-300">
            <HiOutlineBolt className="h-3.5 w-3.5" />
            {t`Lock-in`}
          </span>
          <span
            className={twMerge(
              "ml-auto font-mono text-[11px] tabular-nums",
              away > 0 ? "text-orange-300" : "text-dark-800",
            )}
            title={t`Time away from the card`}
          >
            {t`Away ${formatRemaining(away)}`}
            {session.pauses > 0 &&
              ` · ${session.pauses === 1 ? t`1 pause` : t`${session.pauses} pauses`}`}
          </span>
        </header>

        <div className="flex flex-col gap-5 overflow-y-auto px-6 pt-3 pb-6">
          <div className="flex items-center gap-6">
            <div className="relative h-32 w-32 shrink-0">
              <svg
                viewBox="0 0 120 120"
                className="h-full w-full -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="60"
                  cy="60"
                  r="54"
                  fill="none"
                  strokeWidth="6"
                  className="stroke-dark-300"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="54"
                  fill="none"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * elapsedRatio}
                  className={twMerge(
                    "transition-[stroke-dashoffset] duration-1000 ease-linear",
                    isOver ? "stroke-orange-400" : "stroke-blue-500",
                  )}
                />
              </svg>
              <span
                className={twMerge(
                  "absolute inset-0 flex items-center justify-center font-mono text-2xl text-dark-1000 tabular-nums",
                  isOver && "text-orange-300",
                )}
              >
                {formatRemaining(remaining)}
              </span>
            </div>
            <div className="min-w-0">
              {project && <p className="text-xs text-dark-800">{project}</p>}
              <h2 className="text-xl leading-snug font-semibold text-dark-1000">
                {task || t`Loading…`}
              </h2>
              {isPaused && (
                <p className="mt-1 text-sm font-medium text-orange-300">
                  {t`Paused. Every second away counts.`}
                </p>
              )}
              <p className="mt-1 text-xs text-dark-800">
                {isOver
                  ? t`Over the ${session.durationMinutes} minutes you planned.`
                  : t`${session.durationMinutes} minutes planned.`}{" "}
                {t`Focused ${formatRemaining(focused)}.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Chip>
              {t`Started at ${new Date(session.startedAt).toLocaleTimeString(
                undefined,
                { hour: "2-digit", minute: "2-digit" },
              )}`}
            </Chip>
            {due && (
              <Chip tone={isOverdue ? "danger" : "neutral"}>
                {t`Due ${due.toLocaleDateString(undefined, {
                  weekday: "short",
                  day: "2-digit",
                  month: "2-digit",
                })}`}
              </Chip>
            )}
            {createdWeek !== null && (
              <Chip>{t`Created in week ${createdWeek}`}</Chip>
            )}
            {dueWeek !== null && dueWeek !== createdWeek && (
              <Chip>{t`Due in week ${dueWeek}`}</Chip>
            )}
            <Chip
              tone={
                weeksLate >= 2
                  ? "danger"
                  : weeksLate === 1
                    ? "warning"
                    : "neutral"
              }
            >
              {weeksLate > 0
                ? weeksLate === 1
                  ? t`Now week ${currentWeek}, 1 week late`
                  : t`Now week ${currentWeek}, ${weeksLate} weeks late`
                : t`Now week ${currentWeek}`}
            </Chip>
            {card && card.postponedCount > 0 && (
              <Chip tone={card.postponedCount >= 3 ? "danger" : "warning"}>
                {card.postponedCount === 1
                  ? t`Postponed once`
                  : t`Postponed ${card.postponedCount} times`}
              </Chip>
            )}
          </div>

          {description && (
            <p className="max-h-40 overflow-y-auto text-sm leading-relaxed whitespace-pre-line text-dark-950">
              {description}
            </p>
          )}

          {card && card.checklists.length > 0 && (
            <div className="rounded-column bg-dark-200/60 p-3 ring-1 ring-white/5">
              <p className="px-1 pb-1.5 text-xs font-medium text-dark-900">
                {t`Subtasks`}
              </p>
              <SubtaskList
                card={card}
                canEdit
                onChanged={() => void refetch()}
              />
            </div>
          )}
        </div>

        <footer className="flex items-center gap-2 border-t border-white/5 px-6 py-4">
          {/* Giving up only shows while paused: no easy way out mid-focus. */}
          {!isPaused ? (
            <span className="mr-auto" />
          ) : isConfirmingAbandon ? (
            <div className="mr-auto flex items-center gap-2">
              <span className="text-xs text-dark-900">
                {t`Give up? It's logged as abandoned.`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsConfirmingAbandon(false);
                  lockIn.abandon();
                }}
                className="rounded-full px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/10"
              >
                {t`Give up`}
              </button>
              <button
                type="button"
                onClick={() => setIsConfirmingAbandon(false)}
                className="rounded-full px-3 py-1.5 text-xs font-medium text-dark-950 hover:bg-dark-300"
              >
                {t`Keep going`}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsConfirmingAbandon(true)}
              className="mr-auto rounded-full px-3 py-2 text-xs font-medium text-dark-800 hover:bg-dark-300 hover:text-dark-950"
            >
              {t`Give up`}
            </button>
          )}
          <button
            type="button"
            onClick={isPaused ? lockIn.resume : lockIn.pause}
            className={twMerge(
              "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium",
              isPaused
                ? "bg-orange-500 text-white hover:bg-orange-400"
                : "text-dark-950 ring-1 ring-dark-400 hover:bg-dark-300",
            )}
          >
            {isPaused ? (
              <HiOutlinePlay className="h-4 w-4" />
            ) : (
              <HiOutlinePause className="h-4 w-4" />
            )}
            {isPaused ? t`Back to the card` : t`Pause`}
          </button>
          <button
            type="button"
            disabled={!card || card.status === "done" || complete.isPending}
            onClick={() =>
              complete.mutate(
                { cardPublicId: session.cardPublicId, title: card?.title },
                { onSuccess: lockIn.complete },
              )
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] px-4 py-2 text-sm font-medium text-white hover:bg-[#0077ed] disabled:opacity-50"
          >
            <HiCheck className="h-4 w-4" />
            {t`Complete the card`}
          </button>
        </footer>
      </section>
    </div>
  );
}

/** Pick how long to lock in on a card, then start. */
export function LockInPicker({
  cardPublicId,
  onStarted,
}: {
  cardPublicId: string;
  onStarted?: () => void;
}) {
  const { start } = useLockIn();
  const [pending, setPending] = useState<number | null>(null);
  const begin = (minutes: number) => setPending(minutes);
  if (pending !== null)
    return (
      <div className="flex flex-col gap-2 p-3">
        <p className="text-xs font-semibold text-light-1000 dark:text-dark-1000">
          {t`Lock in for ${pending} minutes?`}
        </p>
        <p className="text-[11px] leading-relaxed text-light-900 dark:text-dark-900">
          {t`The whole app locks on this card until you finish it or give up. Pausing is allowed, but the time away is counted.`}
        </p>
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setPending(null)}
            className="h-8 rounded-block px-3 text-xs font-medium text-light-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-300"
          >
            {t`Back`}
          </button>
          <button
            type="button"
            onClick={() => {
              start(cardPublicId, pending);
              onStarted?.();
            }}
            className="h-8 rounded-block bg-[#0071e3] px-3 text-xs font-medium text-white hover:bg-[#0077ed]"
          >
            {t`Lock and start`}
          </button>
        </div>
      </div>
    );
  return (
    <div className="flex flex-col gap-2 p-3">
      <p className="text-xs font-medium text-light-1000 dark:text-dark-1000">
        {t`How long will you focus?`}
      </p>
      <div className="grid grid-cols-3 gap-1.5">
        {[25, 50, 90].map((minutes) => (
          <button
            key={minutes}
            type="button"
            onClick={() => begin(minutes)}
            className="rounded-card bg-light-200 px-2 py-2 font-mono text-sm text-light-1000 hover:bg-light-300 dark:bg-dark-300 dark:text-dark-1000 dark:hover:bg-dark-400"
          >
            {minutes}′
          </button>
        ))}
      </div>
      <form
        className="flex items-center gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          const value = Number(
            new FormData(event.currentTarget).get("minutes"),
          );
          if (value > 0 && value <= 480) begin(Math.round(value));
        }}
      >
        <input
          name="minutes"
          type="number"
          min={1}
          max={480}
          placeholder={t`Minutes`}
          aria-label={t`Minutes`}
          className="h-8 min-w-0 flex-1 rounded-block border-0 bg-light-200 px-2 text-sm text-light-1000 ring-1 ring-light-300 focus:ring-blue-500 dark:bg-dark-200 dark:text-dark-1000 dark:ring-dark-400"
        />
        <button
          type="submit"
          className="h-8 rounded-block bg-[#0071e3] px-3 text-xs font-medium text-white hover:bg-[#0077ed]"
        >
          {t`Start`}
        </button>
      </form>
    </div>
  );
}

/** The Lock-in pill for a card's header, with its time picker. */
export function LockInButton({ cardPublicId }: { cardPublicId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        title={t`Lock in on this card`}
        className="inline-flex h-7 items-center gap-1 rounded-full bg-blue-500/15 px-2.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-500/25 dark:text-blue-300"
      >
        <HiOutlineBolt className="h-3.5 w-3.5" />
        {t`Lock-in`}
      </button>
      {isOpen && (
        <div className="absolute top-9 right-0 z-30 w-60 rounded-column bg-light-50 shadow-lg ring-1 ring-light-300 dark:bg-dark-200 dark:ring-dark-400">
          <LockInPicker
            cardPublicId={cardPublicId}
            onStarted={() => setIsOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
