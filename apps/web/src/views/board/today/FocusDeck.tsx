import type { PanInfo } from "framer-motion";
import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "framer-motion";
import { useEffect, useRef, useState } from "react";
import {
  HiArrowDown,
  HiArrowLeft,
  HiArrowRight,
  HiCheck,
  HiOutlineCalendar,
  HiXMark,
} from "react-icons/hi2";

import type { DayChoice } from "./DayPicker";
import { twMerge } from "~/utils/twMerge";
import { splitPlannerTitle } from "../planner/plannerUtils";
import { DayPicker } from "./DayPicker";
import {
  dropReasons,
  postponeReasons,
  primary,
  secondary,
} from "./DecisionRow";

/** A card waiting for a decision, as the deck shows it. */
export interface DeckCard {
  id: string;
  title: string;
  hue: string;
  /** Where it came from: "Era para seg 14/12 · 17:00–18:15". */
  meta: string;
  postponedCount?: number;
  /** Its length when it has a time ("1h15"): another day keeps it. */
  durationLabel: string | null;
}

type Side = "quick" | "other" | "drop";
type Outcome = Side | "deliver";

/** How far a card goes before letting go decides it. */
const SIDE_PX = 120;
const DOWN_PX = 110;

const sideOf = (x: number, y: number): Side | null =>
  y > DOWN_PX && Math.abs(x) < y
    ? "drop"
    : x > SIDE_PX
      ? "quick"
      : x < -SIDE_PX
        ? "other"
        : null;

const zone =
  "absolute top-0 bottom-[62px] flex w-[8.25rem] flex-col items-center justify-center gap-1.5 rounded-[20px] p-2.5 text-center text-dark-800 shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.10)] transition-[transform,background-color,box-shadow] duration-200 motion-reduce:transition-none";
const zoneHot =
  "scale-[1.03] bg-white/5 shadow-[inset_0_0_0_2px_rgba(255,255,255,0.6)]";
const keyButton =
  "flex h-[34px] items-center justify-center gap-1.5 rounded-[10px] bg-dark-300 text-[13px] font-medium text-dark-1000 transition-colors hover:bg-dark-400 disabled:opacity-35";

/**
 * The card in focus: what waits for a decision comes one card at a time.
 * Thrown right it takes the quick way (today, tomorrow, later today: the
 * place says); left, it asks which day; down, it asks why and drops it.
 * The three ways stay on screen, and the buttons and arrow keys do the same.
 * Each decision is saved as it's made; on an error the card comes back.
 */
export function FocusDeck({
  cards,
  quick,
  dropLabel = t`Drop`,
  minDate,
  firstDate,
  hasBacklog,
  askWhy = false,
  className,
  disabled = false,
  onQuick,
  onOtherDay,
  onBacklog,
  onDrop,
  onDeliver,
}: {
  cards: DeckCard[];
  /** The way right: its name, a line on what it does for this card, its icon. */
  quick: {
    label: string;
    hint: (card: DeckCard) => string;
    icon: ReactNode;
    /** When the quick way can't be taken for this card (the hint says why). */
    disabled?: (card: DeckCard) => boolean;
  };
  /** Offers an optional reason on the card, sent with the way it goes. */
  askWhy?: boolean;
  /** Where it sits: margins over the default (24px each side). */
  className?: string;
  dropLabel?: string;
  /** The first day "another day" offers, and the one it marks. */
  minDate: string;
  firstDate?: string;
  hasBacklog: boolean;
  disabled?: boolean;
  onQuick: (card: DeckCard, reason?: string) => Promise<unknown>;
  onOtherDay: (
    card: DeckCard,
    date: string,
    reason?: string,
  ) => Promise<unknown>;
  onBacklog: (card: DeckCard, reason?: string) => Promise<unknown>;
  onDrop: (card: DeckCard, reason: string) => Promise<unknown>;
  onDeliver?: (card: DeckCard) => Promise<unknown>;
}) {
  const reduceMotion = useReducedMotion();
  // Decided here, before the list comes back from the server.
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [counts, setCounts] = useState<Record<Outcome, number>>({
    quick: 0,
    other: 0,
    drop: 0,
    deliver: 0,
  });
  const [hot, setHot] = useState<Side | null>(null);
  const [sheet, setSheet] = useState<"other" | "drop" | null>(null);
  const [dropWhy, setDropWhy] = useState<string | null>(null);
  const [dropOther, setDropOther] = useState("");
  const [moving, setMoving] = useState(false);
  const [why, setWhy] = useState<string | undefined>(undefined);
  const cardRef = useRef<HTMLDivElement>(null);

  const visible = cards.filter((card) => !gone.has(card.id));
  const top = visible[0];

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);
  const opacity = useMotionValue(1);
  const rotate = useTransform(x, [-240, 240], [-12, 12]);
  const quickStamp = useTransform(x, [0, SIDE_PX], [0, 1]);
  const otherStamp = useTransform(x, [0, -SIDE_PX], [0, 1]);
  const dropStamp = useTransform(y, [30, DOWN_PX], [0, 1]);

  // A new card on top starts in the middle, with the focus on it.
  const topId = top?.id;
  useEffect(() => {
    x.set(0);
    y.set(0);
    scale.set(1);
    opacity.set(1);
    setWhy(undefined);
    if (topId) cardRef.current?.focus({ preventScroll: true });
  }, [topId, x, y, scale, opacity]);

  const ease = reduceMotion ? { duration: 0 } : undefined;
  const springBack = () => {
    void animate(x, 0, ease ?? { type: "spring", stiffness: 420, damping: 26 });
    void animate(y, 0, ease ?? { type: "spring", stiffness: 420, damping: 26 });
    void animate(scale, 1, ease ?? { duration: 0.25 });
    void animate(opacity, 1, ease ?? { duration: 0.25 });
  };
  const holdAside = () => {
    void animate(scale, 0.9, ease ?? { duration: 0.25 });
    void animate(opacity, 0.15, ease ?? { duration: 0.25 });
  };

  // Out it goes, then the decision is saved; if saving fails it comes back.
  const settle = async (
    outcome: Outcome,
    card: DeckCard,
    save: () => Promise<unknown>,
  ) => {
    setMoving(true);
    setSheet(null);
    const to =
      outcome === "quick"
        ? { x: 700, y: 0 }
        : outcome === "other"
          ? { x: -700, y: 0 }
          : outcome === "drop"
            ? { x: 0, y: 500 }
            : { x: 0, y: -500 };
    opacity.set(1);
    scale.set(1);
    await Promise.all([
      animate(x, to.x, ease ?? { duration: 0.3, ease: "easeIn" }),
      animate(y, to.y, ease ?? { duration: 0.3, ease: "easeIn" }),
    ]);
    setGone((current) => new Set(current).add(card.id));
    setCounts((current) => ({ ...current, [outcome]: current[outcome] + 1 }));
    setHot(null);
    setMoving(false);
    try {
      await save();
    } catch {
      setGone((current) => {
        const next = new Set(current);
        next.delete(card.id);
        return next;
      });
      setCounts((current) => ({
        ...current,
        [outcome]: Math.max(0, current[outcome] - 1),
      }));
    }
  };

  const go = (side: Side) => {
    if (!top || disabled || moving || sheet) return;
    if (side === "quick") {
      if (quick.disabled?.(top)) return springBack();
      return void settle("quick", top, () => onQuick(top, why));
    }
    holdAside();
    setDropWhy(null);
    setDropOther("");
    setSheet(side);
  };
  const back = () => {
    setSheet(null);
    setHot(null);
    springBack();
    cardRef.current?.focus({ preventScroll: true });
  };

  const onDrag = (_: unknown, info: PanInfo) => {
    const side = sideOf(info.offset.x, info.offset.y);
    setHot(side === "quick" && top && quick.disabled?.(top) ? null : side);
  };
  const onDragEnd = (_: unknown, info: PanInfo) => {
    const side = sideOf(info.offset.x, info.offset.y);
    setHot(null);
    if (side) go(side);
    else springBack();
  };

  if (!top)
    return (
      <div className="flex h-[22rem] flex-col items-center justify-center gap-1.5 px-6 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-[#30d158] text-[#000]">
          <HiCheck className="h-7 w-7" />
        </span>
        <h3 className="mt-1 text-xl font-bold text-dark-1000">
          {t`All decided`}
        </h3>
        <p className="text-[13px] text-dark-800">
          {[
            counts.quick && `${counts.quick} · ${quick.label}`,
            counts.other && `${counts.other} · ${t`Another day`}`,
            counts.drop && `${counts.drop} · ${dropLabel}`,
            counts.deliver && `${counts.deliver} · ${t`Delivered`}`,
          ]
            .filter(Boolean)
            .join("   ")}
        </p>
      </div>
    );

  const { project, task } = splitPlannerTitle(top.title);
  const cardName = top.title;
  const quickName = quick.label;
  const length = top.durationLabel;
  const under = visible.slice(1, 3);

  return (
    <div className={twMerge("relative mx-6 mt-1 h-[22rem]", className)}>
      <div
        aria-hidden="true"
        className={twMerge(zone, "left-0", hot === "other" && zoneHot)}
      >
        <span
          className={twMerge(
            "grid h-[42px] w-[42px] place-items-center rounded-full bg-dark-200 transition-colors",
            hot === "other" && "bg-dark-1000 text-dark-50",
          )}
        >
          <HiOutlineCalendar className="h-5 w-5" />
        </span>
        <b className="text-sm font-semibold text-dark-1000">{t`Another day`}</b>
        <small className="text-xs">{t`you pick the day`}</small>
        <span className="rounded-full bg-dark-200 px-2 font-mono text-xs">
          {counts.other}
        </span>
      </div>
      <div
        aria-hidden="true"
        className={twMerge(zone, "right-0", hot === "quick" && zoneHot)}
      >
        <span
          className={twMerge(
            "grid h-[42px] w-[42px] place-items-center rounded-full bg-dark-200 transition-colors",
            hot === "quick" && "bg-[#0071e3] text-[#fff]",
          )}
        >
          {quick.icon}
        </span>
        <b className="text-sm font-semibold text-dark-1000">{quick.label}</b>
        <small className="text-xs">{quick.hint(top)}</small>
        <span className="rounded-full bg-dark-200 px-2 font-mono text-xs">
          {counts.quick}
        </span>
      </div>
      <div
        aria-hidden="true"
        className={twMerge(
          "absolute inset-x-[9.125rem] bottom-0 flex h-[50px] items-center justify-center gap-2 rounded-[14px] text-[13px] text-dark-800 shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.10)] transition-colors",
          hot === "drop" &&
            "bg-[#ff453a]/12 text-dark-1000 shadow-[inset_0_0_0_2px_rgba(255,69,58,0.85)]",
        )}
      >
        <HiXMark className="h-4 w-4" />
        {t`Let go here to drop it`}
      </div>

      <div className="absolute inset-x-[9.125rem] top-0 bottom-[62px]">
        {/* The next ones peek out underneath. */}
        {under
          .slice()
          .reverse()
          .map((card, index) => (
            <div
              key={card.id}
              aria-hidden="true"
              style={{
                transform: `translateY(${(under.length - index) * 12}px) scale(${1 - (under.length - index) * 0.05})`,
                opacity: 0.45 - (under.length - index - 1) * 0.15,
              }}
              className="absolute inset-x-0 top-1/2 -mt-[7.5rem] h-[13rem] rounded-[22px] bg-dark-200 shadow-[0_18px_50px_rgba(0,0,0,0.5)]"
            />
          ))}
        <motion.div
          key={top.id}
          ref={cardRef}
          tabIndex={0}
          role="group"
          aria-roledescription={t`card to decide`}
          aria-label={t`${cardName}. Right arrow: ${quickName}. Left arrow: another day. Down arrow: ${dropLabel}.`}
          drag={!disabled && !moving && !sheet}
          dragMomentum={false}
          dragElastic={0.9}
          onDrag={onDrag}
          onDragEnd={onDragEnd}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            const side =
              event.key === "ArrowRight"
                ? "quick"
                : event.key === "ArrowLeft"
                  ? "other"
                  : event.key === "ArrowDown"
                    ? "drop"
                    : null;
            if (!side) return;
            event.preventDefault();
            go(side);
          }}
          style={{ x, y, rotate, scale, opacity }}
          className="absolute inset-x-0 top-1/2 -mt-[7.5rem] cursor-grab touch-none rounded-[22px] bg-dark-200 p-[18px] shadow-[0_18px_50px_rgba(0,0,0,0.5),inset_0_0_0_1px_rgba(255,255,255,0.07)] outline-none focus-visible:ring-2 focus-visible:ring-blue-400 active:cursor-grabbing"
        >
          <motion.span
            aria-hidden="true"
            style={{ opacity: quickStamp }}
            className="pointer-events-none absolute top-3.5 right-3.5 rounded-lg bg-[#0071e3] px-2.5 py-0.5 text-xs font-bold text-[#fff] uppercase"
          >
            {quick.label}
          </motion.span>
          <motion.span
            aria-hidden="true"
            style={{ opacity: otherStamp }}
            className="pointer-events-none absolute top-3.5 left-3.5 rounded-lg bg-dark-1000 px-2.5 py-0.5 text-xs font-bold text-dark-50 uppercase"
          >
            {t`Another day`}
          </motion.span>
          <motion.span
            aria-hidden="true"
            style={{ opacity: dropStamp }}
            className="pointer-events-none absolute bottom-3.5 left-1/2 -translate-x-1/2 rounded-lg bg-[#ff453a] px-2.5 py-0.5 text-xs font-bold text-[#fff] uppercase"
          >
            {dropLabel}
          </motion.span>

          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-dark-800">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: top.hue }}
            />
            {project ?? t`No project`}
          </span>
          <h3 className="mt-1 mb-2.5 line-clamp-2 text-[19px] leading-[25px] font-semibold tracking-tight text-dark-1000">
            {task}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full bg-dark-300 px-2 py-0.5 text-xs text-dark-800">
              {top.meta}
            </span>
            {!!top.postponedCount && (
              <span
                className={twMerge(
                  "rounded-full bg-dark-300 px-2 py-0.5 text-xs text-dark-800",
                  top.postponedCount >= 3 && "bg-[#ffd60a]/10 text-[#ffd60a]",
                )}
              >
                {t`postponed ${top.postponedCount}×`}
              </span>
            )}
          </div>
          {askWhy && (
            <div
              role="group"
              aria-label={t`Why it moves (optional)`}
              className="mt-3 flex flex-wrap items-center gap-1"
            >
              <span className="mr-1 text-xs text-dark-800">{t`Why?`}</span>
              {postponeReasons().map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={why === option}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => setWhy(why === option ? undefined : option)}
                  className="h-6 rounded-full bg-dark-300 px-2.5 text-[11px] font-medium text-dark-900 hover:bg-dark-400 aria-pressed:bg-dark-1000 aria-pressed:text-dark-50"
                >
                  {option}
                </button>
              ))}
            </div>
          )}
          <div className="mt-3.5 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={disabled || moving}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => go("other")}
              className={keyButton}
            >
              <HiArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t`Another day`}
            </button>
            <button
              type="button"
              disabled={disabled || moving}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => go("drop")}
              className={keyButton}
            >
              <HiArrowDown className="h-4 w-4" aria-hidden="true" />
              {dropLabel}
            </button>
            <button
              type="button"
              disabled={disabled || moving}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => go("quick")}
              title={quick.hint(top)}
              aria-disabled={quick.disabled?.(top) || undefined}
              className={twMerge(
                keyButton,
                quick.disabled?.(top) && "cursor-not-allowed opacity-35",
              )}
            >
              {quick.label}
              <HiArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {onDeliver && (
            <button
              type="button"
              disabled={disabled || moving}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => void settle("deliver", top, () => onDeliver(top))}
              className="mt-2.5 text-xs text-dark-800 underline underline-offset-2 hover:text-dark-1000"
            >
              {t`I delivered it`}
            </button>
          )}
        </motion.div>

        {sheet && (
          <div className="absolute inset-x-0 top-1/2 z-20 -translate-y-1/2 rounded-[22px] bg-dark-200 p-4 shadow-[0_18px_50px_rgba(0,0,0,0.5),inset_0_0_0_1px_rgba(255,255,255,0.08)]">
            {sheet === "other" ? (
              <DayPicker
                initialReason={why}
                minDate={minDate}
                firstDate={firstDate}
                hasBacklog={hasBacklog}
                disabled={disabled}
                note={
                  length
                    ? t`Same time and the same length (${length}).`
                    : t`It goes to that day without a time.`
                }
                onCancel={back}
                onPick={(choice: DayChoice, reason) =>
                  void settle("other", top, () =>
                    "backlog" in choice
                      ? onBacklog(top, reason)
                      : onOtherDay(top, choice.date, reason),
                  )
                }
              />
            ) : (
              <div
                role="group"
                aria-label={t`Why drop it?`}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    back();
                  }
                }}
              >
                <h4 className="text-[15px] font-semibold text-dark-1000">
                  {t`Why drop it?`}
                </h4>
                <p className="mt-0.5 mb-2.5 text-xs text-dark-800">
                  {t`The card is cancelled and the reason stays in its history.`}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[...dropReasons(), t`Another reason`].map(
                    (option, index) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={dropWhy === option}
                        autoFocus={index === 0}
                        onClick={() => setDropWhy(option)}
                        className="h-7 rounded-full bg-dark-300 px-3 text-xs font-medium text-dark-900 hover:bg-dark-400 aria-pressed:bg-dark-1000 aria-pressed:text-dark-50"
                      >
                        {option}
                      </button>
                    ),
                  )}
                </div>
                {dropWhy === t`Another reason` && (
                  <>
                    <label className="sr-only" htmlFor="deck-drop-why">
                      {t`Another reason`}
                    </label>
                    <input
                      id="deck-drop-why"
                      autoFocus
                      maxLength={500}
                      value={dropOther}
                      onChange={(event) => setDropOther(event.target.value)}
                      placeholder={t`Another reason`}
                      className="mt-2 h-8 w-full rounded-[10px] border-0 bg-dark-300 px-3 text-[13px] text-dark-1000 placeholder:text-dark-700"
                    />
                  </>
                )}
                <div className="mt-3.5 flex justify-end gap-2">
                  <button type="button" onClick={back} className={secondary}>
                    {t`Back`}
                  </button>
                  <button
                    type="button"
                    disabled={
                      disabled ||
                      !dropWhy ||
                      (dropWhy === t`Another reason` && !dropOther.trim())
                    }
                    onClick={() => {
                      const reason =
                        dropWhy === t`Another reason`
                          ? dropOther.trim()
                          : (dropWhy ?? "");
                      void settle("drop", top, () => onDrop(top, reason));
                    }}
                    className={twMerge(
                      primary,
                      "bg-[#ff453a] text-[#fff] dark:bg-[#ff453a] dark:text-[#fff]",
                    )}
                  >
                    {dropLabel}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
