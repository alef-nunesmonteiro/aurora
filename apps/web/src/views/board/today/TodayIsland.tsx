import type { Transition } from "framer-motion";
import { t } from "@lingui/core/macro";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { HiCheck, HiOutlineWindow } from "react-icons/hi2";

import { timeToMinutes } from "@kan/shared/utils";

import type { ScheduledCard } from "../planner/plannerUtils";
import type { IslandPlacement } from "./today";
import type { TodayData } from "./useToday";
import { useCardReview } from "~/hooks/useCardReview";
import { projectColour } from "~/utils/cardProject";
import { focusedMs, formatRemaining } from "~/utils/lockIn";
import { toAppleHue } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import { minutesLabel, splitPlannerTitle } from "../planner/plannerUtils";
import { blockProgress } from "./today";

/** The Activity-style ring colours the dashboard uses. */
const RING = { cards: "#fa114f", routines: "#92e82a", focus: "#1eeaef" };
const NEUTRAL = "#8e8e93";

const hueOf = (card: ScheduledCard) =>
  toAppleHue(projectColour(card)) ?? NEUTRAL;

const clockLabel = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/**
 * Shows or hides the desktop app's floating window (the day over other
 * apps). Only in the desktop app, which is the only place it exists.
 */
export function FloatButton({ className }: { className?: string } = {}) {
  const bridge =
    typeof window === "undefined" ? undefined : window.auroraDesktop?.float;
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    if (!bridge?.isOpen || !bridge.onChange) return;
    void bridge.isOpen().then(setIsOpen);
    return bridge.onChange(setIsOpen);
  }, [bridge]);
  if (!bridge?.toggle) return null;
  const label = isOpen
    ? t`Hide the floating window`
    : t`Float the day over other apps`;
  return (
    <button
      type="button"
      onClick={() => void bridge.toggle?.()}
      aria-label={label}
      aria-pressed={isOpen}
      title={label}
      className={twMerge(
        "grid h-7 w-7 shrink-0 place-items-center rounded-full text-dark-800 transition-colors hover:bg-dark-200 hover:text-dark-1000",
        className,
        isOpen && "bg-[#0a84ff]/15 text-[#0a84ff] hover:text-[#0a84ff]",
      )}
    >
      <HiOutlineWindow className="h-4 w-4" />
    </button>
  );
}

/** Deliveries, routine and focus as three small concentric rings. */
export function MiniRings({
  rings,
  size,
}: {
  rings: TodayData["rings"];
  size: number;
}) {
  const shares = [
    {
      colour: RING.cards,
      share: rings.deliveries.total
        ? rings.deliveries.done / rings.deliveries.total
        : 0,
    },
    {
      colour: RING.routines,
      share: rings.routine.total ? rings.routine.done / rings.routine.total : 0,
    },
    { colour: RING.focus, share: rings.focus.minutes / rings.focus.goal },
  ];
  const stroke = size / 9;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="shrink-0 -rotate-90"
      aria-hidden="true"
    >
      {shares.map(({ colour, share }, index) => {
        const radius = size / 2 - stroke / 2 - index * (stroke + 1.2);
        const circumference = 2 * Math.PI * radius;
        const shown = Math.min(Math.max(share, 0), 1);
        return (
          <g key={colour}>
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={colour}
              strokeOpacity={0.25}
              strokeWidth={stroke}
            />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={colour}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${circumference * shown} ${circumference}`}
              opacity={shown > 0 ? 1 : 0}
              className="transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none"
            />
          </g>
        );
      })}
    </svg>
  );
}

/** Today in one line: the blocks in their project hue, routines, now. */
export function DayStrip({
  data,
  quiet = false,
}: {
  data: TodayData;
  /** Only the block running now in full colour; the rest a 16% tint. */
  quiet?: boolean;
}) {
  const [from, to] = data.range;
  const at = (minutes: number) =>
    Math.min(100, Math.max(0, ((minutes - from) / (to - from)) * 100));
  const step = to - from <= 600 ? 60 : 120;
  const hours: number[] = [];
  for (let h = Math.ceil(from / step) * step; h <= to; h += step) hours.push(h);
  const nowAt = at(data.clock.minutes);
  return (
    <div className="relative pt-1.5" aria-hidden="true">
      <div className="relative h-3 overflow-hidden rounded-xs bg-white/[0.07]">
        {data.blocks.map((card) => {
          const { task } = splitPlannerTitle(card.title);
          const isDone = card.status === "done";
          const isLive =
            data.current?.card.publicId === card.publicId &&
            data.current.state === "live";
          return (
            <span
              key={card.publicId}
              title={`${task}, ${clockLabel(card.startMinutes)}–${clockLabel(card.endMinutes)}`}
              className={twMerge(
                "absolute inset-y-0 grid place-items-center rounded-xs",
                isDone ? "opacity-60" : "opacity-85",
                isLive && "opacity-100 shadow-[inset_0_0_0_1.5px_#0a84ff]",
                quiet && !isLive && "opacity-100",
              )}
              style={{
                left: `${at(card.startMinutes)}%`,
                width: `${at(card.endMinutes) - at(card.startMinutes)}%`,
                backgroundColor:
                  quiet && !isLive
                    ? `color-mix(in srgb, ${hueOf(card)} 16%, transparent)`
                    : hueOf(card),
                boxShadow:
                  quiet && !isLive ? `inset 2px 0 0 ${hueOf(card)}` : undefined,
              }}
            >
              {isDone && <HiCheck className="h-2.5 w-2.5 text-[#fff]" />}
            </span>
          );
        })}
        <span
          className="absolute inset-y-0 left-0 bg-black/25"
          style={{ width: `${nowAt}%` }}
        />
      </div>
      {data.routines.map((routine) =>
        routine.time ? (
          <span
            key={routine.publicId}
            title={`${routine.name}, ${routine.time}`}
            className={twMerge(
              "absolute top-0 h-[5px] w-[5px] -translate-x-1/2 rounded-full bg-[#92e82a]",
              routine.done && "opacity-40",
            )}
            style={{ left: `${at(timeToMinutes(routine.time))}%` }}
          />
        ) : null,
      )}
      <span
        className="absolute top-[3px] h-[17px] w-0.5 -translate-x-1/2 rounded-full bg-white"
        style={{ left: `${nowAt}%` }}
      >
        <span className="absolute -top-[3px] left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-white" />
      </span>
      <div className="relative mt-1 h-3.5">
        {hours.map((minutes) => {
          const left = at(minutes);
          return (
            <span
              key={minutes}
              className={twMerge(
                "absolute text-[11px] leading-[14px] font-medium text-dark-800 tabular-nums",
                // The first and last hours stay inside the strip.
                left <= 0
                  ? "translate-x-0"
                  : left >= 100
                    ? "-translate-x-full"
                    : "-translate-x-1/2",
              )}
              style={{ left: `${left}%` }}
            >
              {String(Math.floor(minutes / 60) % 24).padStart(2, "0")}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The Today island. One element that moves between three places, changing
 * shape on the way: over the board with the day strip, beside the bottom
 * island as a pill, or inside the bottom island as its rings and time.
 */
export function TodayIsland({
  placement,
  data,
  onOpen,
  onPlan,
  onCloseDay,
  onSnoozeClose,
}: {
  placement: IslandPlacement;
  data: TodayData;
  /** Opens today's plan. */
  onOpen: () => void;
  /** Opens "Planejar o dia", for a day not planned yet. */
  onPlan?: () => void;
  /** Opens "Encerrar o dia", once the day's last block is over. */
  onCloseDay?: () => void;
  /** Asks again in a while. */
  onSnoozeClose?: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const { complete } = useCardReview();
  // Just a short fade when the island changes place: no stretching morph.
  const transition: Transition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.18, ease: "easeOut" };

  const { current, session, now, clock } = data;
  const lockLeft = session
    ? session.durationMinutes * 60_000 - focusedMs(session, now)
    : null;

  // What the island says, from the most important thing down.
  let title = t`Nothing scheduled now`;
  let detail =
    data.blocks.length === 0
      ? t`No blocks planned yet`
      : t`Nothing else on the plan today`;
  let short = "";
  if (session && lockLeft !== null) {
    title = t`Lock-in`;
    detail = current ? splitPlannerTitle(current.card.title).task : "";
    short = formatRemaining(lockLeft);
  } else if (current) {
    const { project, task } = splitPlannerTitle(current.card.title);
    const projectName = project ?? current.card.labels[0]?.name ?? "";
    title = task;
    if (current.state === "live") {
      const left = minutesLabel(current.card.endMinutes - clock.minutes);
      const percent = Math.round(
        blockProgress(current.card, clock.minutes) * 100,
      );
      detail = [projectName, t`${left} left`, t`${percent}% of the block`]
        .filter(Boolean)
        .join(", ");
      short = `−${left}`;
    } else if (current.state === "late") {
      detail = [projectName, t`Running late`].filter(Boolean).join(", ");
      short = t`Late`;
    } else {
      const starts = clockLabel(current.card.startMinutes);
      detail = [projectName, t`Starts at ${starts}`].filter(Boolean).join(", ");
      short = starts;
    }
  }

  const openLabel = t`Open Today`;
  const hasFloat =
    typeof window !== "undefined" && !!window.auroraDesktop?.float?.toggle;
  // Today not planned yet (the board passes onPlan only then): the island
  // offers to plan it. The day strip only shows when there is something on
  // it (timed routines count).
  const hasStrip =
    data.blocks.length > 0 || data.routines.some((routine) => routine.time);
  // The day's rituals: closing it once the last block is over, else
  // planning it while it isn't planned.
  const planButton =
    !session && onCloseDay ? (
      <span className="flex items-center gap-1">
        {onSnoozeClose && (
          <button
            type="button"
            onClick={onSnoozeClose}
            title={t`Ask again in 30 minutes`}
            className="h-8 shrink-0 rounded-full px-2 text-[11px] font-medium text-dark-800 transition-colors hover:text-dark-1000"
          >
            {t`In 30 min`}
          </button>
        )}
        <button
          type="button"
          onClick={onCloseDay}
          className="h-8 shrink-0 rounded-full bg-[#bf5af2] px-3.5 text-xs font-semibold text-[#fff] transition-transform hover:bg-[#c86ff5] active:scale-95 motion-reduce:transition-none"
        >
          {t`Close the day`}
        </button>
      </span>
    ) : (
      !session &&
      onPlan && (
        <button
          type="button"
          onClick={onPlan}
          data-tour="plan"
          className="h-8 shrink-0 rounded-full bg-[#0a84ff] px-3.5 text-xs font-semibold text-[#fff] transition-transform hover:bg-[#2a95ff] active:scale-95 motion-reduce:transition-none"
        >
          {t`Plan the day`}
        </button>
      )
    );
  const deliver = current &&
    current.state !== "soon" &&
    !session &&
    !planButton && (
      <button
        type="button"
        onClick={() => complete.mutate({ cardPublicId: current.card.publicId })}
        disabled={complete.isPending}
        aria-label={t`Mark ${title} done`}
        title={t`Done`}
        className={twMerge(
          "grid shrink-0 place-items-center rounded-full bg-[#30d158] text-[#000] transition-transform hover:scale-105 active:scale-95 disabled:opacity-50 motion-reduce:transition-none",
          placement === "top" ? "h-8 w-8" : "h-7 w-7",
        )}
      >
        <HiCheck className="h-4 w-4" />
      </button>
    );

  // The same ritual, small, for the island beside or inside the bottom one.
  const ritual = session
    ? null
    : onCloseDay
      ? { label: t`Close the day`, colour: "#bf5af2", onClick: onCloseDay }
      : onPlan
        ? { label: t`Plan the day`, colour: "#0a84ff", onClick: onPlan }
        : null;
  const compactRitual = ritual && (
    <button
      type="button"
      onClick={ritual.onClick}
      style={{ backgroundColor: ritual.colour }}
      className="h-7 shrink-0 rounded-full px-2.5 text-[11px] font-semibold text-[#fff] transition-transform active:scale-95 motion-reduce:transition-none"
    >
      {ritual.label}
    </button>
  );

  if (placement === "merged")
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={transition}
        className="flex items-center"
      >
        <button
          type="button"
          onClick={onOpen}
          aria-label={`${openLabel}: ${title}`}
          title={title}
          className={twMerge(
            "inline-flex h-9 items-center gap-1.5 rounded-full px-2 text-xs font-medium text-dark-1000 transition-colors hover:bg-dark-200",
            session && "text-[#ffd60a]",
          )}
        >
          <MiniRings rings={data.rings} size={22} />
          {short && <span className="font-mono tabular-nums">{short}</span>}
        </button>
        {compactRitual}
      </motion.div>
    );

  if (placement === "docked")
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={transition}
        style={{ borderRadius: 20 }}
        className={twMerge(
          "follows-theme island-surface pointer-events-auto flex h-10 max-w-[15rem] items-center gap-1 py-1 pr-1.5 pl-1 shadow-lift",
          session && "shadow-[0_0_0_1.5px_#ffd60a]",
        )}
      >
        <button
          type="button"
          onClick={onOpen}
          aria-label={`${openLabel}: ${title}`}
          className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-full pr-1.5 pl-1 text-left hover:bg-dark-200"
        >
          <MiniRings rings={data.rings} size={24} />
          <span className="min-w-0 truncate text-xs font-semibold text-dark-1000">
            {title}
          </span>
          {short && (
            <span
              className={twMerge(
                "shrink-0 font-mono text-[11px] text-dark-800 tabular-nums",
                session && "text-[#ffd60a]",
              )}
            >
              {short}
            </span>
          )}
        </button>
        {deliver}
        {compactRitual}
      </motion.div>
    );

  return (
    <motion.div
      data-tour="today"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={transition}
      style={{ borderRadius: 26 }}
      className={twMerge(
        "follows-theme island-surface pointer-events-auto w-[min(46rem,calc(100vw-1.5rem))] px-2.5 pt-1.5 shadow-lift",
        session &&
          "shadow-[0_0_0_2px_#ffd60a,0_12px_30px_-10px_rgba(255,214,10,0.35)]",
        hasStrip ? "pb-2" : "pb-1.5",
      )}
    >
      <div className="relative flex h-[34px] items-center gap-1.5">
        <button
          type="button"
          onClick={onOpen}
          aria-label={`${openLabel}: ${title}`}
          className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-column text-left"
        >
          <MiniRings rings={data.rings} size={28} />
          <span
            className={twMerge(
              "min-w-0 flex-1 text-center",
              // Room on both sides for the plan button, so the text stays
              // in the middle.
              // (and the float button beside it, in the desktop app).
              planButton &&
                (onCloseDay
                  ? hasFloat
                    ? "px-52"
                    : "px-44"
                  : hasFloat
                    ? "px-32"
                    : "px-24"),
            )}
          >
            <span className="block truncate text-[13px] leading-4 font-semibold text-dark-1000">
              {title}
            </span>
            <span className="block truncate text-[11px] leading-[14px] text-dark-800">
              {detail}
            </span>
          </span>
          {session && (
            <span className="shrink-0 pr-1 font-mono text-[15px] font-semibold text-[#ffd60a] tabular-nums">
              {short}
            </span>
          )}
          {/* Balances the rings so the text sits in the middle. */}
          {!session && !deliver && !hasFloat && (
            <span aria-hidden="true" className="w-7 shrink-0" />
          )}
        </button>
        {deliver}
        {!planButton && <FloatButton />}
        {/* The float button stays beside the day's ritual: planning the
            day must not hide the way to float it. */}
        {planButton && (
          <span className="absolute top-1/2 right-0 flex -translate-y-1/2 items-center gap-1">
            {planButton}
            <FloatButton />
          </span>
        )}
      </div>
      {hasStrip && (
        <button
          type="button"
          onClick={onOpen}
          aria-label={openLabel}
          data-tour="day-strip"
          className="block w-full rounded-lg text-left"
        >
          <DayStrip data={data} />
        </button>
      )}
    </motion.div>
  );
}
