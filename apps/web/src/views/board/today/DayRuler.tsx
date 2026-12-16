import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { plural, t } from "@lingui/core/macro";
import { useEffect, useRef, useState } from "react";
import { HiCheck } from "react-icons/hi2";

import { analyseDay, timeToMinutes } from "@kan/shared/utils";

import type { ScheduledCard } from "../planner/plannerUtils";
import type { TodayData } from "./useToday";
import { usePopup } from "~/providers/popup";
import { projectColour } from "~/utils/cardProject";
import { toAppleHue } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import { minutesLabel, splitPlannerTitle } from "../planner/plannerUtils";

const NEUTRAL = "#8e8e93";
const hueOf = (card: ScheduledCard) =>
  toAppleHue(projectColour(card)) ?? NEUTRAL;
const clockLabel = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
/** Same grid as the planner: quarter hours, never shorter than one. */
const STEP = 15;
const MIN_BLOCK = 15;
const snap = (minutes: number) => Math.round(minutes / STEP) * STEP;
/** One lane's height, and the hover's wait before opening and closing. */
const LANE = 44;
const OPEN_DELAY = 180;
const CLOSE_DELAY = 260;
/** Apple's spring-like curve, the same the sheet and panels use. */
const EASE = "cubic-bezier(0.32,0.72,0,1)";

/** Each block in the first lane where it doesn't touch the one before. */
function laneOf(blocks: { id: string; start: number; end: number }[]) {
  const ends: number[] = [];
  const lanes: Record<string, number> = {};
  for (const block of [...blocks].sort(
    (a, b) => a.start - b.start || b.end - a.end,
  )) {
    let lane = ends.findIndex((end) => end <= block.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = block.end;
    lanes[block.id] = lane;
  }
  return { lanes, count: Math.max(1, ends.length) };
}

type DragMode = "move" | "start" | "end";
interface Drag {
  id: string;
  mode: DragMode;
  x: number;
  perMinute: number;
  from: { start: number; end: number };
  start: number;
  end: number;
}

/** Where a block lands when one edge or the whole of it moves by `delta`. */
function shift(
  mode: DragMode,
  from: { start: number; end: number },
  delta: number,
  bounds: [number, number],
) {
  const [lo, hi] = bounds;
  const length = from.end - from.start;
  if (mode === "move") {
    const start = Math.min(hi - length, Math.max(lo, from.start + delta));
    return { start, end: start + length };
  }
  if (mode === "start")
    return {
      start: Math.min(from.end - MIN_BLOCK, Math.max(lo, from.start + delta)),
      end: from.end,
    };
  return {
    start: from.start,
    end: Math.max(from.start + MIN_BLOCK, Math.min(hi, from.end + delta)),
  };
}

/**
 * "Seu dia": today's blocks on a ruler, quarter-hour ticks, the routines as
 * dotted marks, a dotted now line with its time, and the current block
 * framed in blue. The method's checks for the day show on the right.
 *
 * Closed, it's one lane where blocks that cross overlap, see-through. A
 * pointer resting on it (or Edit, or focus) opens it into as many lanes as
 * the crossings need, on Apple's curve; only then, with `onRetime`, a block's
 * body drags it to another time and its edges stretch it, in quarter hours,
 * and arrows do the same from the keyboard.
 */
export function DayRuler({
  data,
  timeZone,
  onRetime,
}: {
  data: TodayData;
  timeZone: string;
  onRetime?: (card: ScheduledCard, start: number, end: number) => void;
}) {
  const [tip, setTip] = useState<{ text: string; at: number } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  // Open: the lanes are out. Pinned: opened by Edit, so leaving doesn't close.
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  const trackRef = useRef<HTMLDivElement>(null);
  const { showPopup } = usePopup();
  const [from, to] = data.range;
  const at = (minutes: number) =>
    Math.min(100, Math.max(0, ((minutes - from) / (to - from)) * 100));
  const step = to - from <= 600 ? 60 : 120;
  const hours: number[] = [];
  // Hours too close to an edge would be cut in half, so they go unlabelled.
  for (let h = Math.ceil(from / step) * step; h <= to; h += step)
    if (h - from >= 15 && to - h >= 15) hours.push(h);
  const nowAt = at(data.clock.minutes);
  const plannedMinutes = data.blocks.reduce(
    (sum, card) => sum + card.endMinutes - card.startMinutes,
    0,
  );

  // The planner's own checks for a day: too many cards, overlaps, no free hour.
  const analysis = analyseDay(
    data.blocks.flatMap((card) =>
      card.startAt && card.endAt
        ? [
            {
              id: card.publicId,
              startAt: new Date(card.startAt),
              endAt: new Date(card.endAt),
            },
          ]
        : [],
    ),
    { date: data.clock.today, timeZone, cardCount: data.blocks.length },
  );
  const live = data.blocks.map((card) => ({
    id: card.publicId,
    start: drag?.id === card.publicId ? drag.start : card.startMinutes,
    end: drag?.id === card.publicId ? drag.end : card.endMinutes,
  }));
  // Where two blocks cross: counted for the header, marked on the ticks.
  const clashes = live.flatMap((a, index) =>
    live
      .slice(index + 1)
      .filter((b) => a.start < b.end && b.start < a.end)
      .map((b) => [Math.max(a.start, b.start), Math.min(a.end, b.end)]),
  );
  const { lanes, count: laneCount } = laneOf(live);
  const warning = clashes.length
    ? plural(clashes.length, { one: "# conflict", other: "# conflicts" })
    : analysis.warnings.includes("no-free-hour")
      ? t`No free hour left`
      : analysis.warnings.includes("too-many-cards")
        ? t`More than six cards`
        : null;

  const span = (minutes: number) => ({
    onMouseEnter: (text: string) => setTip({ text, at: at(minutes) }),
  });

  // Esc drops a drag, or closes the lanes Edit opened, before the sheet
  // sees it, so Today stays open.
  useEffect(() => {
    if (!drag && !pinned) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (drag) {
        setDrag(null);
        setTip(null);
        return;
      }
      setPinned(false);
      setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [drag, pinned]);

  const openSoon = () => {
    clearTimeout(hoverTimer.current);
    if (!open) hoverTimer.current = setTimeout(() => setOpen(true), OPEN_DELAY);
  };
  const closeSoon = () => {
    clearTimeout(hoverTimer.current);
    if (open && !pinned)
      hoverTimer.current = setTimeout(() => {
        setOpen(false);
        setTip(null);
      }, CLOSE_DELAY);
  };

  const commit = (card: ScheduledCard, start: number, end: number) => {
    if (!onRetime) return;
    if (start === card.startMinutes && end === card.endMinutes) return;
    const before = { start: card.startMinutes, end: card.endMinutes };
    const { task } = splitPlannerTitle(card.title);
    onRetime(card, start, end);
    showPopup({
      header:
        end - start === before.end - before.start
          ? t`Moved to ${clockLabel(start)}`
          : t`Now ${clockLabel(start)}–${clockLabel(end)}`,
      message: task,
      icon: "success",
      action: {
        label: t`Undo`,
        // The day's midnight stays put, so the card as it was is enough.
        onClick: () => onRetime(card, before.start, before.end),
      },
    });
  };

  const onBlockDown = (
    event: PointerEvent<HTMLDivElement>,
    card: ScheduledCard,
  ) => {
    if (event.button !== 0 || !trackRef.current) return;
    // Closed (a touch, or a click before the hover opened it): open first.
    if (!open) {
      event.preventDefault();
      setOpen(true);
      setPinned(true);
      return;
    }
    const edge = (event.target as HTMLElement).dataset.edge;
    const mode: DragMode =
      edge === "start" ? "start" : edge === "end" ? "end" : "move";
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const range = { start: card.startMinutes, end: card.endMinutes };
    setDrag({
      id: card.publicId,
      mode,
      x: event.clientX,
      perMinute: trackRef.current.clientWidth / (to - from),
      from: range,
      ...range,
    });
  };
  const onBlockMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const delta = snap((event.clientX - drag.x) / drag.perMinute);
    const next = shift(drag.mode, drag.from, delta, [from, to]);
    if (next.start === drag.start && next.end === drag.end) return;
    setDrag({ ...drag, ...next });
    setTip({
      text: `${clockLabel(next.start)}–${clockLabel(next.end)}`,
      at: at(next.start),
    });
  };
  const onBlockUp = (
    event: PointerEvent<HTMLDivElement>,
    card: ScheduledCard,
  ) => {
    if (!drag) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDrag(null);
    commit(card, drag.start, drag.end);
  };
  const onBlockKey = (
    event: KeyboardEvent<HTMLDivElement>,
    card: ScheduledCard,
  ) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const delta = event.key === "ArrowLeft" ? -STEP : STEP;
    const next = shift(
      event.shiftKey ? "end" : "move",
      { start: card.startMinutes, end: card.endMinutes },
      delta,
      [from, to],
    );
    commit(card, next.start, next.end);
    setTip({
      text: `${clockLabel(next.start)}–${clockLabel(next.end)}`,
      at: at(next.start),
    });
  };

  return (
    <section aria-label={t`Your day`} className="">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h3 className="flex items-baseline gap-2 text-[15px] font-semibold text-dark-1000">
          {t`Your day`}
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-dark-800">
            <i className="inline-block h-2.5 border-l-2 border-dotted border-[#92e82a]" />
            {t`Routine`}
          </span>
        </h3>
        <span
          className={twMerge(
            "text-xs text-dark-800",
            warning && "text-[#ff9f0a]",
          )}
        >
          {warning ??
            (plannedMinutes
              ? t`${minutesLabel(plannedMinutes)} planned`
              : t`Nothing planned yet`)}
          {onRetime && data.blocks.length > 0 && (
            <button
              type="button"
              aria-expanded={open && pinned}
              onClick={() => {
                clearTimeout(hoverTimer.current);
                const next = !(open && pinned);
                setPinned(next);
                setOpen(next);
              }}
              className="ml-3 font-semibold text-[#0a84ff] hover:underline"
            >
              {open && pinned
                ? t({ message: "Done", context: "finish editing" })
                : t`Edit`}
            </button>
          )}
        </span>
      </div>

      <div className="[scrollbar-width:none] overflow-x-auto">
        <div
          className="relative min-w-[620px] pt-7"
          onMouseEnter={openSoon}
          onMouseLeave={() => !drag && closeSoon()}
          onFocus={() => {
            clearTimeout(hoverTimer.current);
            setOpen(true);
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) closeSoon();
          }}
        >
          {/* The now line's time, above the track. */}
          <span
            className="absolute top-1 z-10 -translate-x-1/2 rounded-md bg-dark-300 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-dark-1000 tabular-nums"
            style={{ left: `${Math.min(97, Math.max(3, nowAt))}%` }}
          >
            {clockLabel(data.clock.minutes)}
          </span>
          <div
            ref={trackRef}
            className="relative transition-[height] duration-[480ms] ease-(--ruler-ease) motion-reduce:transition-none"
            style={
              {
                height: open ? laneCount * LANE : LANE,
                "--ruler-ease": EASE,
              } as CSSProperties
            }
            onMouseLeave={() => !drag && setTip(null)}
            role="presentation"
          >
            {drag && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute h-9 rounded-block border border-dashed border-white/35"
                style={{
                  top: 4 + (open ? (lanes[drag.id] ?? 0) * LANE : 0),
                  left: `${at(drag.from.start)}%`,
                  width: `${at(drag.from.end) - at(drag.from.start)}%`,
                }}
              />
            )}
            {data.blocks.map((card) => {
              const { task } = splitPlannerTitle(card.title);
              const isDone = card.status === "done";
              const isLive =
                data.current?.card.publicId === card.publicId &&
                data.current.state === "live";
              const dragging = drag?.id === card.publicId;
              const start = dragging ? drag.start : card.startMinutes;
              const end = dragging ? drag.end : card.endMinutes;
              const editable = !!onRetime && !isDone && !!card.startAt;
              const lane = open ? (lanes[card.publicId] ?? 0) : 0;
              const label = `${task}, ${clockLabel(start)}–${clockLabel(end)}`;
              return (
                <div
                  key={card.publicId}
                  onMouseEnter={() =>
                    !drag && span(card.startMinutes).onMouseEnter(label)
                  }
                  {...(editable && {
                    role: "slider",
                    tabIndex: 0,
                    "aria-label": task,
                    "aria-valuemin": from,
                    "aria-valuemax": to,
                    "aria-valuenow": start,
                    "aria-valuetext": `${clockLabel(start)}–${clockLabel(end)}`,
                    "aria-keyshortcuts":
                      "ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight",
                    onFocus: () => span(start).onMouseEnter(label),
                    onBlur: () => setTip(null),
                    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) =>
                      onBlockKey(event, card),
                    onPointerDown: (event: PointerEvent<HTMLDivElement>) =>
                      onBlockDown(event, card),
                    onPointerMove: onBlockMove,
                    onPointerUp: (event: PointerEvent<HTMLDivElement>) =>
                      onBlockUp(event, card),
                    onPointerCancel: () => setDrag(null),
                  })}
                  className={twMerge(
                    "group/rb absolute h-9 overflow-hidden rounded-block bg-dark-300 px-2 py-1 text-[11px] leading-[14px] font-semibold whitespace-nowrap text-dark-1000 outline-none",
                    isDone && "opacity-40",
                    isLive &&
                      "bg-[#0a84ff]/15 pl-3 shadow-[inset_0_0_0_2px_#0a84ff]",
                    editable &&
                      "cursor-grab touch-none hover:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.35)] focus-visible:shadow-[0_0_0_2px_#0a84ff]",
                    editable &&
                      isLive &&
                      "hover:shadow-[inset_0_0_0_2px_#0a84ff]",
                    dragging &&
                      "z-[8] cursor-grabbing shadow-[0_6px_18px_rgba(0,0,0,0.5),inset_0_0_0_1px_rgba(255,255,255,0.5)]",
                  )}
                  style={{
                    top: 4 + lane * LANE,
                    left: `${at(start)}%`,
                    width: `${Math.max(0.5, at(end) - at(start))}%`,
                    // Lanes slide out one after another, on the track's curve.
                    transition: dragging
                      ? "box-shadow 150ms"
                      : `top 480ms ${EASE} ${lane * 40}ms, box-shadow 150ms`,
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 opacity-30"
                    style={{ backgroundColor: hueOf(card) }}
                  />
                  {editable &&
                    (["start", "end"] as const).map((edge) => (
                      <span
                        key={edge}
                        aria-hidden="true"
                        data-edge={edge}
                        className={twMerge(
                          "absolute inset-y-0 z-[2] w-2.5 cursor-ew-resize opacity-0 transition-opacity group-hover/rb:opacity-100 group-focus-visible/rb:opacity-100 after:pointer-events-none after:absolute after:top-1/2 after:h-4 after:w-1 after:-translate-y-1/2 after:rounded-sm after:bg-white",
                          edge === "start"
                            ? "left-0 after:left-[3px]"
                            : "right-0 after:right-[3px]",
                          dragging && "opacity-100",
                          !open && "pointer-events-none opacity-0",
                        )}
                      />
                    ))}
                  <span className="pointer-events-none relative block font-mono font-medium text-white/60">
                    {clockLabel(start)}
                  </span>
                  <span
                    className={twMerge(
                      "pointer-events-none relative",
                      isDone && "line-through",
                    )}
                  >
                    {isDone && (
                      <HiCheck className="mr-0.5 inline h-3 w-3 align-[-2px]" />
                    )}
                    {task}
                  </span>
                </div>
              );
            })}
            {data.routines.map((routine) =>
              routine.time ? (
                <span
                  key={routine.publicId}
                  onMouseEnter={() =>
                    span(timeToMinutes(routine.time ?? "")).onMouseEnter(
                      `${routine.name}, ${routine.time}`,
                    )
                  }
                  className={twMerge(
                    "absolute -inset-y-0.5 w-2 -translate-x-1/2 before:absolute before:inset-y-0 before:left-1/2 before:border-l-2 before:border-dotted before:border-[#92e82a]",
                    routine.done && "opacity-35 before:border-solid",
                  )}
                  style={{ left: `${at(timeToMinutes(routine.time))}%` }}
                />
              ) : null,
            )}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 z-[1] rounded-lg bg-black/40"
              style={{ width: `${nowAt}%` }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-1 -bottom-4 z-[2] w-0 border-l-2 border-dotted border-white"
              style={{ left: `${nowAt}%` }}
            />
            {tip && (
              <span
                className="pointer-events-none absolute top-full z-20 mt-1 -translate-x-1/2 rounded-lg bg-dark-300 px-2 py-1 text-xs font-medium whitespace-nowrap text-dark-1000 shadow-lg"
                style={{ left: `${tip.at}%` }}
              >
                {tip.text}
              </span>
            )}
          </div>
          {/* Quarter-hour ticks, longer on the hour. */}
          <div
            aria-hidden="true"
            className="relative mt-1 h-2.5"
            style={{
              background: `repeating-linear-gradient(90deg, rgba(255,255,255,.28) 0 1px, transparent 1px calc(100% / ${(to - from) / 60})) top left / 100% 10px no-repeat, repeating-linear-gradient(90deg, rgba(255,255,255,.12) 0 1px, transparent 1px calc(100% / ${(to - from) / 15})) bottom left / 100% 5px no-repeat`,
            }}
          >
            {/* Where blocks cross, an orange dash on the ruler. */}
            {clashes.map(([start, end]) => (
              <span
                key={`${start}-${end}`}
                className="absolute -top-[3px] h-[3px] rounded-full bg-[#ff9f0a]"
                style={{
                  left: `${at(start ?? 0)}%`,
                  width: `${at(end ?? 0) - at(start ?? 0)}%`,
                }}
              />
            ))}
          </div>
          <div className="relative mt-1 h-3.5" aria-hidden="true">
            {hours.map((minutes) => (
              <span
                key={minutes}
                className="absolute -translate-x-1/2 font-mono text-[11px] leading-[14px] text-dark-800"
                style={{ left: `${at(minutes)}%` }}
              >
                {String(Math.floor(minutes / 60) % 24).padStart(2, "0")}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
