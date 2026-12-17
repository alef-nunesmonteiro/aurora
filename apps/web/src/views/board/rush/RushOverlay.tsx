import { t } from "@lingui/core/macro";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  HiCheck,
  HiChevronDown,
  HiChevronUp,
  HiFire,
  HiForward,
} from "react-icons/hi2";

import {
  createChecklist,
  createChecklistItem,
  updateChecklistItem,
  useGetCard,
} from "@kan/api-client/hooks";

import type { BoardDetail } from "~/utils/boardCache";
import type { RushCard, RushState } from "~/utils/rush";
import { useCardReview } from "~/hooks/useCardReview";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { projectColour } from "~/utils/cardProject";
import { toAppleHue } from "~/utils/projectHue";
import {
  MAX_RUSH_CARDS,
  RUSH_DURATIONS,
  rushBudgets,
  rushDaysThisWeek,
  rushesThisWeek,
  useRush,
} from "~/utils/rush";
import { twMerge } from "~/utils/twMerge";
import { flattenCards, minutesLabel } from "../planner/plannerUtils";
import { CardTitle, primary, secondary } from "../today/DecisionRow";

const RED = "#ff453a";
const NEUTRAL = "#8e8e93";

/**
 * A card's steps (its checklists), read from the card itself: the board
 * loads cards without their checklists.
 */
const useCardSteps = (publicId: string | undefined) => {
  const detail = useGetCard(publicId ?? "", {
    query: {
      enabled: !!publicId && publicId.length >= 12,
      select: (res) => res.data,
    },
  });
  const checklists = detail.data?.checklists ?? [];
  return {
    checklists,
    steps: checklists.flatMap((checklist) => checklist.items),
    isLoading: detail.isLoading,
    refetch: detail.refetch,
  };
};

/** "Passou a manhã", "a tarde", "o dia": the coach knows what time it is. */
const startLine = () => {
  const hour = new Date().getHours();
  if (hour < 12)
    return t`You slacker. Wasted the whole morning and now you want a miracle? Let's go, damn it.`;
  if (hour < 18)
    return t`You slacker. Wasted the whole afternoon and now you want a miracle? Let's go, damn it.`;
  return t`You slacker. Wasted the whole day and now you want to sleep? Let's go, damn it.`;
};

const pushLines = () => [
  t`Focus, damn it. This is the moment.`,
  t`Put the phone down, for crying out loud. Just this card.`,
  t`You can do it, man. It's your last breath. Let's go.`,
  t`Nobody's doing it for you. Get on with it.`,
  t`Does it hurt? Good. Keep going, damn it.`,
];

/**
 * Rush mode: the screen goes black with a red edge. Pick up to three cards
 * and their order, write each one's steps, choose the time, then one card at
 * a time against a burning fuse.
 */
export function RushOverlay({
  board,
  canEdit,
}: {
  board: BoardDetail;
  canEdit: boolean;
}) {
  const rush = useRush();
  const reduceMotion = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const cards = useMemo(() => flattenCards(board.lists), [board.lists]);
  const state = rush.state;

  useEffect(() => {
    if (state) panelRef.current?.focus();
  }, [state?.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Only on the board it was started on.
  if (state?.boardPublicId !== board.publicId) return null;

  const live = (publicId: string) =>
    cards.find((card) => card.publicId === publicId);
  const hueOf = (publicId: string) => {
    const card = live(publicId);
    return toAppleHue(card ? projectColour(card) : null) ?? NEUTRAL;
  };
  const showWeek = state.phase !== "run";
  const weekCount =
    rushesThisWeek() +
    (state.phase === "setup" || state.phase === "time" ? 1 : 0);

  return (
    <div
      className="fixed inset-0 z-[70] overflow-y-auto bg-black px-3 py-[calc(var(--titlebar-height,0px)+1.5rem)]"
      style={{
        boxShadow: `inset 0 0 0 3px ${RED}, inset 0 0 120px rgba(255,69,58,.28)`,
      }}
    >
      <motion.div
        ref={panelRef}
        tabIndex={-1}
        initial={reduceMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
        role="dialog"
        aria-modal="true"
        aria-label={t`Rush mode`}
        style={{ borderRadius: 34 }}
        className="dark mx-auto flex min-h-[min(40rem,calc(100dvh-3rem))] w-full max-w-[40rem] flex-col bg-black text-dark-1000 ring-1 ring-[#ff453a]/30 outline-none"
      >
        <header className="flex items-center gap-1.5 px-6 pt-5">
          <HiFire className="h-4 w-4" style={{ color: RED }} />
          <p
            className="text-xs font-semibold tracking-wide uppercase"
            style={{ color: RED }}
          >
            {state.phase === "run"
              ? t`Rush · card ${state.index + 1} of ${state.cards.length}`
              : t`Rush mode`}
          </p>
          {showWeek && (
            <p className="ml-auto text-xs font-semibold text-[#ff8a80]">
              {t`Rush no. ${weekCount} this week`}
            </p>
          )}
        </header>
        {state.phase === "setup" && (
          <Setup
            state={state}
            hueOf={hueOf}
            canEdit={canEdit}
            onCancel={rush.close}
            onNext={(picked) =>
              rush.update({
                phase: "time",
                from: state.from,
                boardPublicId: state.boardPublicId,
                candidates: state.candidates,
                picked,
                durationMinutes: 60,
              })
            }
            onPick={(picked) => rush.update({ ...state, picked })}
          />
        )}
        {state.phase === "time" && (
          <Time
            state={state}
            onBack={() =>
              rush.update({
                phase: "setup",
                from: state.from,
                boardPublicId: state.boardPublicId,
                candidates: state.candidates,
                picked: state.picked,
              })
            }
            onDuration={(durationMinutes) =>
              rush.update({ ...state, durationMinutes })
            }
            onStart={(chosen) =>
              rush.start(
                chosen,
                state.durationMinutes,
                state.from,
                state.boardPublicId,
              )
            }
          />
        )}
        {state.phase === "run" && (
          <Run
            state={state}
            hueOf={hueOf}
            canEdit={canEdit}
            onUpdate={rush.update}
          />
        )}
        {state.phase === "end" && <End state={state} onClose={rush.close} />}
      </motion.div>
    </div>
  );
}

function Head({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="px-6 pt-1">
      <h1 className="text-[26px] leading-8 font-bold tracking-tight">
        {title}
      </h1>
      {hint && <p className="mt-1 text-[13px] text-dark-800">{hint}</p>}
    </div>
  );
}

function Bar({ step }: { step: number }) {
  return (
    <div className="flex gap-1.5 px-6 pt-3 pb-4" aria-hidden="true">
      {[1, 2].map((index) => (
        <span
          key={index}
          className="h-1 flex-1 rounded-full bg-dark-300"
          style={index <= step ? { background: RED } : undefined}
        />
      ))}
    </div>
  );
}

function Footer({ children }: { children: React.ReactNode }) {
  return (
    <footer className="mt-auto flex flex-wrap items-center justify-between gap-3 px-6 pt-4 pb-5">
      {children}
    </footer>
  );
}

/** Step 1: which cards, in what order, and each one's steps. */
function Setup({
  state,
  hueOf,
  canEdit,
  onCancel,
  onNext,
  onPick,
}: {
  state: Extract<RushState, { phase: "setup" }>;
  hueOf: (publicId: string) => string;
  canEdit: boolean;
  onCancel: () => void;
  onNext: (picked: string[]) => void;
  onPick: (picked: string[]) => void;
}) {
  const [tried, setTried] = useState(false);
  // How many steps each picked card has, as its own row reports it.
  const [stepCounts, setStepCounts] = useState<Record<string, number>>({});
  const picked = state.picked;
  const rest = state.candidates.filter(
    (card) => !picked.includes(card.publicId),
  );
  const ordered = [
    ...picked
      .map((id) => state.candidates.find((card) => card.publicId === id))
      .filter((card): card is RushCard => !!card),
    ...rest,
  ];
  const missing = picked.filter((id) => !stepCounts[id]);

  const toggle = (publicId: string) => {
    if (picked.includes(publicId))
      onPick(picked.filter((id) => id !== publicId));
    else if (picked.length < MAX_RUSH_CARDS) onPick([...picked, publicId]);
  };
  const move = (from: number, by: number) => {
    const to = from + by;
    if (to < 0 || to >= picked.length) return;
    const next = picked.map((id, index) =>
      index === from ? picked[to] : index === to ? picked[from] : id,
    );
    onPick(next.filter((id): id is string => !!id));
  };

  return (
    <>
      <Head
        title={t`Which cards, in what order?`}
        hint={t`Up to 3. Write each one's steps: a card only counts as done with all of them checked.`}
      />
      <Bar step={1} />
      {ordered.length === 0 ? (
        <p className="px-6 text-[13px] text-dark-800">
          {t`Nothing left for today. Plan the day first, then come back to rush.`}
        </p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-2 px-6">
          {ordered.map((card) => {
            const position = picked.indexOf(card.publicId);
            const isPicked = position >= 0;
            const needsStep =
              isPicked && tried && missing.includes(card.publicId);
            return (
              <li
                key={card.publicId}
                className={twMerge(
                  "min-w-0 rounded-[14px] bg-dark-100 ring-1 ring-dark-300 transition-colors",
                  isPicked && "bg-[#ff453a]/10 ring-[#ff453a]/60",
                  needsStep && "ring-2 ring-[#ff453a]",
                )}
              >
                <div className="flex items-center gap-2 px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggle(card.publicId)}
                    aria-pressed={isPicked}
                    disabled={!isPicked && picked.length >= MAX_RUSH_CARDS}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left text-[13.5px] font-semibold disabled:opacity-40"
                  >
                    <span
                      aria-hidden="true"
                      className={twMerge(
                        "grid h-6 w-6 shrink-0 place-items-center rounded-lg text-xs font-bold ring-1 ring-dark-400",
                        isPicked && "text-white ring-0",
                      )}
                      style={isPicked ? { background: RED } : undefined}
                    >
                      {isPicked ? position + 1 : ""}
                    </span>
                    <span className="min-w-0 flex-1">
                      <CardTitle
                        title={card.title}
                        hue={hueOf(card.publicId)}
                      />
                    </span>
                    <span className="shrink-0 text-xs font-medium text-dark-800 tabular-nums">
                      {minutesLabel(card.minutes)}
                    </span>
                  </button>
                  {isPicked && picked.length > 1 && (
                    <span className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => move(position, -1)}
                        disabled={position === 0}
                        aria-label={t`Do it earlier`}
                        className="grid h-7 w-7 place-items-center rounded-lg bg-dark-300 text-dark-900 hover:bg-dark-400 hover:text-dark-1000 disabled:opacity-30"
                      >
                        <HiChevronUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(position, 1)}
                        disabled={position === picked.length - 1}
                        aria-label={t`Do it later`}
                        className="grid h-7 w-7 place-items-center rounded-lg bg-dark-300 text-dark-900 hover:bg-dark-400 hover:text-dark-1000 disabled:opacity-30"
                      >
                        <HiChevronDown className="h-4 w-4" />
                      </button>
                    </span>
                  )}
                </div>
                {isPicked && (
                  <Steps
                    publicId={card.publicId}
                    onCount={(count) =>
                      setStepCounts((all) =>
                        all[card.publicId] === count
                          ? all
                          : { ...all, [card.publicId]: count },
                      )
                    }
                    title={card.title}
                    canEdit={canEdit}
                    needsStep={needsStep}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Footer>
        <button type="button" onClick={onCancel} className={secondary}>
          {t`Leave the rush`}
        </button>
        <span className="flex items-center gap-3">
          <span className="text-xs text-dark-800 tabular-nums">
            {t`${picked.length} of 3`}
          </span>
          <button
            type="button"
            disabled={picked.length === 0}
            onClick={() => {
              if (missing.length) setTried(true);
              else onNext(picked);
            }}
            className={primary}
          >
            {t`Next`}
          </button>
        </span>
      </Footer>
    </>
  );
}

/** A picked card's steps, and a field to add one. */
function Steps({
  publicId,
  onCount,
  title,
  canEdit,
  needsStep,
}: {
  publicId: string;
  onCount: (count: number) => void;
  title: string;
  canEdit: boolean;
  needsStep: boolean;
}) {
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();
  const [text, setText] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const { checklists, steps, refetch } = useCardSteps(publicId);
  useEffect(() => onCount(steps.length), [steps.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async () => {
    const value = text.trim();
    if (!value || isSaving) return;
    setIsSaving(true);
    try {
      const first = checklists[0];
      const checklistPublicId =
        first?.publicId ??
        (await createChecklist(publicId, { name: t`Steps` })).data.publicId;
      await createChecklistItem(checklistPublicId, { title: value });
      setText("");
      await Promise.all([refetch(), boardCache.invalidate()]);
    } catch {
      showPopup({
        header: t`Unable to add the step`,
        message: t`Please try again.`,
        icon: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="px-3 pb-3 pl-12">
      {steps.length > 0 && (
        <ul className="mb-2 grid gap-1">
          {steps.map((step) => (
            <li
              key={step.publicId}
              className="flex items-center gap-2 text-[13px] text-dark-900"
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-dark-600"
              />
              {step.title}
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          disabled={!canEdit || isSaving}
          maxLength={500}
          aria-label={t`New step for ${title}`}
          placeholder={
            steps.length
              ? t`One more step`
              : t`First step, e.g. open the document`
          }
          className="h-8 min-w-0 flex-1 rounded-lg border-0 bg-black px-3 text-[13px] text-dark-1000 ring-1 ring-dark-400 placeholder:text-dark-700 focus:ring-2 focus:ring-[#ff453a]"
        />
        <button
          type="submit"
          disabled={!text.trim() || !canEdit || isSaving}
          className="h-8 shrink-0 rounded-full bg-dark-300 px-3 text-xs font-semibold text-dark-1000 hover:bg-dark-400 disabled:opacity-40"
        >
          {t`Add`}
        </button>
      </form>
      {needsStep && (
        <p className="mt-1.5 text-xs font-medium text-[#ff8a80]">
          {t`Write at least one step.`}
        </p>
      )}
    </div>
  );
}

/** Step 2: how long, split by each card's size. */
function Time({
  state,
  onBack,
  onDuration,
  onStart,
}: {
  state: Extract<RushState, { phase: "time" }>;
  onBack: () => void;
  onDuration: (minutes: number) => void;
  onStart: (cards: RushCard[]) => void;
}) {
  const [line] = useState(startLine);
  const chosen = state.picked
    .map((id) => state.candidates.find((card) => card.publicId === id))
    .filter((card): card is RushCard => !!card);
  const usual = chosen.reduce((sum, card) => sum + card.minutes, 0);
  const budgets = rushBudgets(chosen, state.durationMinutes);
  const short = usual - state.durationMinutes;

  return (
    <>
      <Head title={t`How much time do you have?`} />
      <Bar step={2} />
      <p className="mx-6 mb-4 rounded-[16px] bg-[#ff453a]/10 px-4 py-3.5 text-lg leading-snug font-bold ring-1 ring-[#ff453a]/35">
        {line}
      </p>
      <div
        role="radiogroup"
        aria-label={t`Rush length`}
        className="grid grid-cols-4 gap-2 px-6"
      >
        {RUSH_DURATIONS.map((minutes) => {
          const isOn = minutes === state.durationMinutes;
          return (
            <button
              key={minutes}
              type="button"
              role="radio"
              aria-checked={isOn}
              onClick={() => onDuration(minutes)}
              className={twMerge(
                "rounded-[14px] bg-dark-100 py-3 text-lg font-bold ring-1 ring-dark-300 transition-colors hover:bg-dark-200",
                isOn && "bg-[#ff453a]/10 ring-[#ff453a]",
              )}
            >
              {minutes}
              <span className="block text-[11px] font-medium text-dark-800">
                {t`min`}
              </span>
            </button>
          );
        })}
      </div>
      <ul className="mx-6 mt-4 grid grid-cols-[minmax(0,1fr)] gap-1 rounded-[14px] bg-dark-100 px-4 py-3">
        {chosen.map((card, index) => (
          <li
            key={card.publicId}
            className="flex items-center justify-between gap-3 text-[13px]"
          >
            <span className="min-w-0 truncate font-semibold">
              {index + 1}. {card.title}
            </span>
            <span className="shrink-0 text-dark-800 tabular-nums">
              {minutesLabel(Math.round((budgets[index] ?? 0) / 60_000))}
            </span>
          </li>
        ))}
      </ul>
      <p className="mx-6 mt-3 text-[13px] text-dark-800">
        {short > 0
          ? t`${short} min less than usual. That's the miracle. Time left on a card goes to the next one.`
          : t`That's enough time. No excuses.`}
      </p>
      <Footer>
        <button type="button" onClick={onBack} className={secondary}>
          {t`Back`}
        </button>
        <button
          type="button"
          onClick={() => onStart(chosen)}
          className={twMerge(
            primary,
            "inline-flex items-center gap-1.5 text-white",
          )}
          style={{ background: RED }}
        >
          <HiFire className="h-4 w-4" />
          {t`Start the rush`}
        </button>
      </Footer>
    </>
  );
}

/** The fuse: a ring that burns down, with the spark at its tip. */
function Fuse({ left, total }: { left: number; total: number }) {
  const r = 88;
  const length = 2 * Math.PI * r;
  const frac = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  const angle = -Math.PI / 2 + 2 * Math.PI * frac;
  const seconds = Math.ceil(left / 1000);
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(
    seconds % 60,
  ).padStart(2, "0")}`;
  return (
    <div
      role="timer"
      aria-label={t`${Math.ceil(seconds / 60)} minutes left on this card`}
      className="relative mx-auto h-44 w-44 shrink-0 sm:h-[200px] sm:w-[200px]"
    >
      <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90">
        <circle
          cx="100"
          cy="100"
          r={r}
          fill="none"
          strokeWidth="8"
          className="stroke-dark-300"
        />
        <circle
          cx="100"
          cy="100"
          r={r}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          stroke={RED}
          strokeDasharray={length}
          strokeDashoffset={length * (1 - frac)}
          className="transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
        />
      </svg>
      {left > 0 && (
        <span
          aria-hidden="true"
          className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ffd60a] transition-[left,top] duration-1000 ease-linear motion-reduce:transition-none"
          style={{
            left: `${50 + 44 * Math.cos(angle)}%`,
            top: `${50 + 44 * Math.sin(angle)}%`,
            boxShadow:
              "0 0 12px 4px rgba(255,159,10,.9), 0 0 24px 8px rgba(255,69,58,.55)",
          }}
        />
      )}
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className="text-[40px] leading-none font-extrabold tracking-tight tabular-nums">
          {clock}
        </span>
        <span className="mt-1 text-xs text-dark-800">
          {left > 0 ? t`on this card` : t`Fuse burned`}
        </span>
      </div>
    </div>
  );
}

/** One card at a time, against the fuse. */
function Run({
  state,
  hueOf,
  canEdit,
  onUpdate,
}: {
  state: Extract<RushState, { phase: "run" }>;
  hueOf: (publicId: string) => string;
  canEdit: boolean;
  onUpdate: (next: RushState) => void;
}) {
  const boardCache = useBoardCache();
  const { complete } = useCardReview();
  const [now, setNow] = useState(() => Date.now());
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [lineIndex, setLineIndex] = useState(state.index);
  const cardSteps = useCardSteps(state.cards[state.index]?.publicId);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  // A new line from the coach every five minutes.
  useEffect(() => {
    const id = window.setInterval(
      () => setLineIndex((index) => index + 1),
      5 * 60_000,
    );
    return () => window.clearInterval(id);
  }, []);

  const current = state.cards[state.index] ?? state.cards[0];
  if (!current) return null;
  const budget =
    (rushBudgets(state.cards, state.durationMinutes)[state.index] ?? 0) +
    state.bonusMs;
  const left = Math.max(0, budget - (now - state.cardStartedAt));
  const steps = cardSteps.steps.map((step) => ({
    ...step,
    completed: ticked[step.publicId] ?? step.completed,
  }));
  const doneCount = steps.filter((step) => step.completed).length;
  const allDone = steps.length > 0 && doneCount === steps.length;
  const lines = pushLines();
  const line =
    left > 0
      ? lines[lineIndex % lines.length]
      : t`Time's up, damn it. Finish this thing or skip it.`;

  const advance = (outcome: "done" | "skipped") => {
    const done =
      outcome === "done" ? [...state.done, current.publicId] : state.done;
    const skipped =
      outcome === "skipped"
        ? [...state.skipped, current.publicId]
        : state.skipped;
    const next = state.index + 1;
    setTicked({});
    if (next >= state.cards.length)
      onUpdate({
        phase: "end",
        from: state.from,
        boardPublicId: state.boardPublicId,
        cards: state.cards,
        done,
        skipped,
      });
    else
      onUpdate({
        ...state,
        index: next,
        cardStartedAt: Date.now(),
        bonusMs: left,
        done,
        skipped,
      });
  };

  const toggle = (publicId: string, completed: boolean) => {
    setTicked((all) => ({ ...all, [publicId]: completed }));
    void updateChecklistItem(publicId, { completed })
      .then(() => Promise.all([cardSteps.refetch(), boardCache.invalidate()]))
      .catch(() => setTicked((all) => ({ ...all, [publicId]: !completed })));
  };

  return (
    <>
      <div className="px-6 pt-4">
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-6">
          <Fuse left={left} total={budget} />
          <div className="w-full min-w-0 flex-1">
            <p className="text-lg leading-snug font-bold">
              <CardTitle title={current.title} hue={hueOf(current.publicId)} />
            </p>
            <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-1.5">
              {steps.map((step) => (
                <li key={step.publicId}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-[12px] bg-dark-100 px-3 py-2 text-[13.5px] focus-within:ring-2 focus-within:ring-dark-1000">
                    <input
                      type="checkbox"
                      checked={step.completed}
                      disabled={!canEdit}
                      onChange={(event) =>
                        toggle(step.publicId, event.target.checked)
                      }
                      className="h-5 w-5 shrink-0 rounded-full border-2 border-dark-400 text-[#30d158] focus:ring-0"
                    />
                    <span
                      className={twMerge(
                        step.completed && "text-dark-700 line-through",
                      )}
                    >
                      {step.title}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-center gap-1.5" aria-hidden="true">
              {state.cards.map((card, index) => (
                <span
                  key={card.publicId}
                  className={twMerge(
                    "rounded-full bg-dark-200 px-2.5 py-0.5 text-xs font-semibold text-dark-800 tabular-nums",
                    index < state.index && "line-through",
                    index === state.index && "text-white",
                  )}
                  style={
                    index === state.index ? { background: RED } : undefined
                  }
                >
                  {index + 1}
                </span>
              ))}
              {state.bonusMs >= 60_000 && (
                <span className="ml-2 text-xs font-medium text-[#30d158]">
                  {t`+${Math.round(state.bonusMs / 60_000)} min left over from the last card`}
                </span>
              )}
            </div>
          </div>
        </div>
        <p
          aria-live="polite"
          className="mt-5 rounded-[16px] bg-[#ff453a]/10 px-4 py-3 text-[15px] leading-snug font-bold ring-1 ring-[#ff453a]/35"
        >
          {line}
        </p>
      </div>
      <Footer>
        <span className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdate({
                phase: "end",
                from: state.from,
                boardPublicId: state.boardPublicId,
                cards: state.cards,
                done: state.done,
                skipped: [
                  ...state.skipped,
                  ...state.cards
                    .slice(state.index)
                    .map((card) => card.publicId),
                ],
              })
            }
            className={secondary}
          >
            {t`Give up`}
          </button>
          <button
            type="button"
            onClick={() => advance("skipped")}
            className={twMerge(secondary, "inline-flex items-center gap-1.5")}
          >
            <HiForward className="h-4 w-4" />
            {t`Skip`}
          </button>
        </span>
        <span className="flex items-center gap-3">
          {!allDone && (
            <span className="text-xs text-dark-800 tabular-nums">
              {t`${doneCount} of ${steps.length} steps`}
            </span>
          )}
          <button
            type="button"
            disabled={!allDone || !canEdit || complete.isPending}
            onClick={() =>
              complete.mutate(
                { cardPublicId: current.publicId, title: current.title },
                { onSuccess: () => advance("done") },
              )
            }
            className={twMerge(
              primary,
              "inline-flex items-center gap-1.5 bg-[#30d158] text-black",
            )}
          >
            <HiCheck className="h-4 w-4" />
            {t`Complete card`}
          </button>
        </span>
      </Footer>
    </>
  );
}

/** How it went, and the week's rushes. */
function End({
  state,
  onClose,
}: {
  state: Extract<RushState, { phase: "end" }>;
  onClose: () => void;
}) {
  const done = state.done.length;
  const total = state.cards.length;
  const missed = total - done;
  const days = rushDaysThisWeek();
  const count = rushesThisWeek();
  const labels = [t`Mon`, t`Tue`, t`Wed`, t`Thu`, t`Fri`, t`Sat`, t`Sun`];

  return (
    <>
      <div className="grid justify-items-center px-6 pt-10 text-center">
        <span
          className="grid h-14 w-14 place-items-center rounded-full text-black"
          style={{ background: done ? "#30d158" : RED }}
        >
          {done ? (
            <HiCheck className="h-7 w-7" />
          ) : (
            <HiFire className="h-7 w-7" />
          )}
        </span>
        <h1 className="mt-4 text-[22px] font-bold tracking-tight">
          {done === total
            ? t`Miracle done, damn it. ${done} of ${total}.`
            : t`${done} of ${total}. So close, damn it.`}
        </h1>
        <p className="mt-1 max-w-sm text-[13px] text-dark-800">
          {missed === 0
            ? t`The cards are already done. Now you can sleep.`
            : missed === 1
              ? t`The card left over is still to decide: move it to another day.`
              : t`The ${missed} cards left over are still to decide: move them to another day.`}
        </p>
        <ul className="mt-6 flex gap-1.5" aria-label={t`Rushes this week`}>
          {labels.map((label, index) => (
            <li
              key={label}
              className="grid w-9 justify-items-center gap-1 text-[11px] text-dark-800"
            >
              <span
                className={twMerge(
                  "grid h-9 w-9 place-items-center rounded-[10px] bg-dark-100",
                  days.has(index) && "bg-[#ff453a]/10 ring-1 ring-[#ff453a]/40",
                )}
              >
                {days.has(index) && (
                  <HiFire className="h-4 w-4" style={{ color: RED }} />
                )}
              </span>
              {label}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-dark-800">
          {t`Rush no. ${count} this week`}
        </p>
      </div>
      <Footer>
        <span />
        <button
          type="button"
          data-autofocus
          onClick={onClose}
          className={primary}
        >
          {t`Continue`}
        </button>
      </Footer>
    </>
  );
}
