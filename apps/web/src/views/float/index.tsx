import { plural, t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  HiArrowTopRightOnSquare,
  HiCheck,
  HiChevronDown,
  HiChevronUp,
  HiMinus,
  HiOutlineBolt,
  HiOutlineCalendarDays,
  HiOutlineQueueList,
  HiPause,
  HiPlay,
  HiPlus,
  HiXMark,
} from "react-icons/hi2";

import { scheduleCard, useGetBoard } from "@kan/api-client/hooks";

import type { ScheduledCard } from "~/views/board/planner/plannerUtils";
import { useBoardEvents } from "~/hooks/useBoardEvents";
import { useCardReview } from "~/hooks/useCardReview";
import { projectColour } from "~/utils/cardProject";
import { useBoardCache } from "~/utils/boardCache";
import { getLastBoard } from "~/utils/lastBoard";
import { focusedMs, formatRemaining, useLockIn } from "~/utils/lockIn";
import { toAppleHue } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import {
  minutesLabel,
  splitPlannerTitle,
} from "~/views/board/planner/plannerUtils";
import { dayRisk } from "~/views/board/risk";
import { blockProgress } from "~/views/board/today/today";
import { DayStrip } from "~/views/board/today/TodayIsland";
import { useToday } from "~/views/board/today/useToday";

const LOCK_IN_MINUTES = 25;
const SIZE_KEY = "kan_float-size";
const SIZES = ["time", "card", "list"] as const;
type FloatSize = (typeof SIZES)[number];
const readSize = (): FloatSize => {
  try {
    const saved = localStorage.getItem(SIZE_KEY);
    return SIZES.find((size) => size === saved) ?? "card";
  } catch {
    return "card";
  }
};
/** The step of the list's −/+ buttons, and the shortest a block can be. */
const STEP_MINUTES = 15;

interface BlockMove {
  publicId: string;
  startMinutes: number;
  endMinutes: number;
}

/**
 * Where the blocks after `from` go when a block now ends at `end`: each
 * one that would overlap is pushed to start where the one before it ends.
 * A gap stops the push; shrinking a block pulls nothing back.
 */
const pushAfter = (
  blocks: ScheduledCard[],
  from: number,
  end: number,
): BlockMove[] => {
  const moves: BlockMove[] = [];
  let cursor = end;
  for (const block of blocks.slice(from)) {
    if (block.startMinutes >= cursor) break;
    const shift = cursor - block.startMinutes;
    moves.push({
      publicId: block.publicId,
      startMinutes: block.startMinutes + shift,
      endMinutes: block.endMinutes + shift,
    });
    cursor = block.endMinutes + shift;
  }
  return moves;
};

const NOTICED_KEY = "kan_float-noticed";
const QUIET_KEY = "kan_float-quiet-day";

const clockLabel = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Notices already shown today, so a reload never repeats one. */
const readNoticed = (day: string): Set<string> => {
  try {
    const saved = JSON.parse(localStorage.getItem(NOTICED_KEY) ?? "{}") as {
      day?: string;
      ids?: string[];
    };
    return new Set(saved.day === day ? (saved.ids ?? []) : []);
  } catch {
    return new Set();
  }
};
const saveNoticed = (day: string, ids: Set<string>) => {
  try {
    localStorage.setItem(NOTICED_KEY, JSON.stringify({ day, ids: [...ids] }));
  } catch {
    // Not kept: a reload may repeat a notice.
  }
};

/** A countdown ring for Lock-in: full at the start, empty at the end. */
function CountdownRing({ share, size }: { share: number; size: number }) {
  const radius = 15;
  const length = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 38 38" width={size} height={size} aria-hidden="true">
      <circle
        cx="19"
        cy="19"
        r={radius}
        fill="none"
        strokeWidth="5"
        className="stroke-dark-300"
      />
      <circle
        cx="19"
        cy="19"
        r={radius}
        fill="none"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={length}
        strokeDashoffset={length * (1 - share)}
        transform="rotate(-90 19 19)"
        className="stroke-blue-500 transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"
      />
    </svg>
  );
}

/**
 * The floating window of the desktop app: an island of Aurora over other
 * apps, with the block running now, Lock-in, the day's trail, and the
 * Windows notices for the moments that matter.
 */
export default function FloatView() {
  const [boardId] = useState(() =>
    typeof window === "undefined" ? null : getLastBoard(),
  );
  const { data: board, error } = useGetBoard(
    boardId ?? "",
    { type: "regular", cardView: "summary" },
    {
      query: {
        enabled: !!boardId,
        // Changes arrive through the board's events; this only backs them up.
        refetchInterval: 5 * 60_000,
        select: (res) => res.data,
      },
    },
  );
  useBoardEvents(boardId ?? undefined);
  const data = useToday(board);
  const lockIn = useLockIn();
  const { complete } = useCardReview();
  // Three sizes: the day as a list, what's on now, or just the time.
  const [size, setSize] = useState<FloatSize>(readSize);
  // In the list, what's already over folds into one line until opened.
  const [showEarlier, setShowEarlier] = useState(false);
  const resize = (step: 1 | -1) => {
    const next =
      SIZES[
        Math.min(SIZES.length - 1, Math.max(0, SIZES.indexOf(size) + step))
      ] ?? "card";
    setSize(next);
    try {
      localStorage.setItem(SIZE_KEY, next);
    } catch {
      // Not kept: it opens at the middle size next time.
    }
  };
  const desktop =
    typeof window === "undefined" ? undefined : window.auroraDesktop;

  // The list's edits: new times for some blocks, saved like a drag in the
  // planner (same day, so each block just shifts by minutes).
  const boardCache = useBoardCache();
  const move = useMutation({
    mutationFn: (moves: BlockMove[]) =>
      Promise.all(
        moves.map((next) => {
          const block = data.blocks.find(
            (item) => item.publicId === next.publicId,
          );
          if (!block?.startAt) return Promise.resolve();
          const start = Date.parse(block.startAt);
          const shift = (next.startMinutes - block.startMinutes) * 60_000;
          const length = (next.endMinutes - next.startMinutes) * 60_000;
          return scheduleCard(next.publicId, {
            startAt: new Date(start + shift).toISOString(),
            endAt: new Date(start + shift + length).toISOString(),
          });
        }),
      ),
    onSettled: () => boardId && boardCache.invalidate(boardId),
  });

  const { current, session, now, clock } = data;
  const lockLeft = session
    ? session.durationMinutes * 60_000 - focusedMs(session, now)
    : null;
  const next = data.blocks.find(
    (block) => block.startMinutes > clock.minutes && block.status !== "done",
  );

  // ---------- what the window says ----------
  let title = t`Nothing planned`;
  let detail = t`Plan it in Aurora`;
  let time = "";
  let state: "block" | "lock" | "free" = "free";
  if (session && lockLeft !== null) {
    state = "lock";
    const task = current ? splitPlannerTitle(current.card.title).task : "";
    title = task ? t`Lock-in · ${task}` : t`Lock-in`;
    detail = t`Notices wait until you finish`;
    time = formatRemaining(lockLeft);
  } else if (current && current.state !== "soon") {
    state = "block";
    const { project, task } = splitPlannerTitle(current.card.title);
    const until = clockLabel(current.card.endMinutes);
    title = task;
    detail = [project ?? current.card.labels[0]?.name, t`until ${until}`]
      .filter(Boolean)
      .join(" · ");
    time = minutesLabel(Math.max(0, current.card.endMinutes - clock.minutes));
  } else if (next || data.blocks.length > 0) {
    title = t`Nothing now`;
    if (next) {
      const task = splitPlannerTitle(next.title).task;
      const at = clockLabel(next.startMinutes);
      detail = t`Next: ${task} · ${at}`;
      time = minutesLabel(next.startMinutes - clock.minutes);
    } else detail = t`Nothing else on the plan today`;
  }

  // ---------- the window fits its content ----------
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = rootRef.current;
    if (!element || !desktop?.float) return;
    const fit = () =>
      void desktop.float?.resize(
        Math.ceil(element.offsetWidth),
        Math.ceil(element.offsetHeight),
      );
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [desktop, size]);

  // ---------- Windows notices ----------
  const held = useRef<string[]>([]);
  const wasLocked = useRef(false);
  const notice = (
    id: string,
    title: string,
    body: string,
    actions: { id: string; label: string }[],
    always = false,
  ) => {
    const noticed = readNoticed(clock.today);
    if (noticed.has(id)) return;
    noticed.add(id);
    saveNoticed(clock.today, noticed);
    // Lock-in holds everything but its own end, and sums it up after.
    if (session && !always) {
      held.current.push(id);
      return;
    }
    void desktop?.notify?.show({ id, title, body, actions });
  };

  const blocksKey = data.blocks
    .map((block) => `${block.publicId}:${block.startMinutes}:${block.status}`)
    .join("|");
  useEffect(() => {
    if (!desktop?.notify || !board) return;
    const minutes = clock.minutes;
    for (const block of data.blocks) {
      if (block.status === "done") continue;
      const task = splitPlannerTitle(block.title).task;
      const project = splitPlannerTitle(block.title).project ?? "";
      const span = `${clockLabel(block.startMinutes)}–${clockLabel(block.endMinutes)}`;
      if (minutes >= block.startMinutes - 5 && minutes < block.startMinutes)
        notice(
          `start:${block.publicId}:${block.startMinutes}`,
          t`Starts in 5 min: ${task}`,
          [project, span].filter(Boolean).join(" · "),
          [
            { id: `start:${block.publicId}`, label: t`Start now` },
            { id: `snooze:${block.publicId}`, label: t`Snooze 15 min` },
          ],
        );
      if (minutes >= block.endMinutes && minutes < block.endMinutes + 30)
        notice(
          `end:${block.publicId}:${block.endMinutes}`,
          t`Time's up: ${task}`,
          t`Did you deliver it?`,
          [
            { id: `done:${block.publicId}`, label: t`I delivered it` },
            { id: `open:${block.publicId}`, label: t`Reschedule` },
          ],
        );
    }
    let quietDay: string | null = null;
    try {
      quietDay = localStorage.getItem(QUIET_KEY);
    } catch {
      // Ignore.
    }
    if (quietDay !== clock.today && dayRisk(data.blocks, minutes))
      notice(
        `risk:${clock.today}`,
        t`Today won't fit`,
        t`Some cards won't fit in the hours left. Move one to tomorrow.`,
        [
          { id: "today", label: t`See the day` },
          { id: "quiet", label: t`Not today` },
        ],
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock.minutes, clock.today, blocksKey, !!board, !!desktop]);

  // Lock-in: its own end, and the held notices once it's over.
  const sessionStart = session?.startedAt;
  useEffect(() => {
    if (session && lockLeft !== null && lockLeft <= 0)
      notice(
        `lockend:${session.startedAt}`,
        t`Lock-in done · ${session.durationMinutes} min`,
        title,
        [
          { id: "dismiss", label: t`Break for 5 min` },
          { id: `lockin:${session.cardPublicId}`, label: t`One more Lock-in` },
        ],
        true,
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockLeft !== null && lockLeft <= 0, sessionStart]);
  useEffect(() => {
    if (session) {
      wasLocked.current = true;
      return;
    }
    if (!wasLocked.current) return;
    wasLocked.current = false;
    const count = held.current.length;
    held.current = [];
    if (count === 0 || !desktop?.notify) return;
    void desktop.notify.show({
      id: `held:${Date.now()}`,
      title: plural(count, {
        one: "# notification while you focused",
        other: "# notifications while you focused",
      }),
      body: t`Open Today to see them.`,
      actions: [
        { id: "today", label: t`See them` },
        { id: "dismiss", label: t`Dismiss` },
      ],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!session]);

  // The buttons on a notice, back from Windows.
  const openInAurora = (path: string) =>
    void desktop?.float?.openInAurora(path);
  const boardPath = board ? `/boards/${board.publicId}` : "/boards";
  const startLockIn = (cardPublicId: string) =>
    lockIn.start(cardPublicId, LOCK_IN_MINUTES);
  const actionRef = useRef<(actionId: string) => void>(() => undefined);
  const onAction = (actionId: string) => {
    const [kind, cardId] = actionId.split(":");
    if (kind === "start" && cardId) startLockIn(cardId);
    else if (kind === "lockin" && cardId) startLockIn(cardId);
    else if (kind === "done" && cardId)
      complete.mutate({ cardPublicId: cardId });
    else if (kind === "open" && cardId)
      openInAurora(`${boardPath}?planner=1&cardId=${cardId}`);
    else if (kind === "today") openInAurora(`${boardPath}?today=1`);
    else if (kind === "quiet") {
      try {
        localStorage.setItem(QUIET_KEY, clock.today);
      } catch {
        // Ignore.
      }
    } else if (kind === "snooze" && cardId) {
      const block = data.blocks.find((item) => item.publicId === cardId);
      if (block)
        setTimeout(() => {
          const task = splitPlannerTitle(block.title).task;
          void desktop?.notify?.show({
            id: `snoozed:${cardId}:${Date.now()}`,
            title: t`Time to start: ${task}`,
            body: clockLabel(block.startMinutes),
            actions: [{ id: `start:${cardId}`, label: t`Start now` }],
          });
        }, 15 * 60_000);
    }
  };
  useLayoutEffect(() => {
    actionRef.current = onAction;
  });
  useEffect(
    () =>
      desktop?.notify?.onAction((_noticeId, actionId) =>
        actionRef.current(actionId),
      ),
    [desktop],
  );

  // Esc makes it smaller; Enter delivers the block running now.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") resize(-1);
      else if (event.key === "Enter" && current && size !== "time")
        complete.mutate({ cardPublicId: current.card.publicId });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const lockShare =
    session && lockLeft !== null
      ? Math.max(0, lockLeft) / (session.durationMinutes * 60_000)
      : 0;
  const ringSize = size === "time" ? 22 : 34;
  // One ring, in blue: Lock-in counting down, or the block running now.
  const ring = (
    <CountdownRing
      share={
        state === "lock"
          ? lockShare
          : state === "block" && current
            ? 1 - blockProgress(current.card, clock.minutes)
            : 0
      }
      size={ringSize}
    />
  );

  const action =
    "flex h-8 flex-1 items-center justify-center gap-1.5 rounded-block bg-dark-200 text-callout font-medium text-fg transition-[background-color,transform] duration-150 ease-out hover:bg-dark-300 enabled:active:scale-[0.97] disabled:opacity-50 motion-reduce:transition-none";
  // The one filled action: the accent, as everywhere in Aurora.
  const primary = "bg-accent text-on-accent hover:bg-accent-hover";

  // Close, smaller, bigger: the three lights, like a Mac window. Only this
  // bar drags the window, so every button below takes the pointer.
  const lights = (
    <div className="group/lights flex items-center gap-1.5 [-webkit-app-region:no-drag]">
      {(
        [
          {
            colour: "#ff5f57",
            label: t`Close the floating window`,
            icon: <HiXMark className="h-2 w-2" />,
            onClick: () => void desktop?.float?.hide(),
            disabled: false,
          },
          {
            colour: "#febc2e",
            label: t`Smaller`,
            icon: <HiMinus className="h-2 w-2" />,
            onClick: () => resize(-1),
            disabled: size === "time",
          },
          {
            colour: "#28c840",
            label: t`Bigger`,
            icon: <HiPlus className="h-2 w-2" />,
            onClick: () => resize(1),
            disabled: size === "list",
          },
        ] as const
      ).map((light) => (
        <button
          key={light.colour}
          type="button"
          onClick={light.onClick}
          disabled={light.disabled}
          aria-label={light.label}
          title={light.label}
          style={{ backgroundColor: light.disabled ? "#3a3b40" : light.colour }}
          className="grid h-3 w-3 place-items-center rounded-full text-black/70 transition-[filter] hover:brightness-110 disabled:cursor-default"
        >
          <span className="opacity-0 transition-opacity group-hover/lights:opacity-100">
            {!light.disabled && light.icon}
          </span>
        </button>
      ))}
    </div>
  );

  const actions = (
    <div className="flex gap-1.5">
      {state === "block" && current && (
        <>
          <button
            type="button"
            className={action}
            onClick={() => startLockIn(current.card.publicId)}
          >
            <HiOutlineBolt className="h-3.5 w-3.5 text-blue-300" />
            {t`Lock-in`}
          </button>
          <button
            type="button"
            disabled={complete.isPending}
            className={twMerge(action, primary)}
            onClick={() =>
              complete.mutate({ cardPublicId: current.card.publicId })
            }
          >
            <HiCheck className="h-3.5 w-3.5" />
            {t`I delivered it`}
          </button>
        </>
      )}
      {state === "lock" && session && (
        <>
          <button
            type="button"
            className={action}
            onClick={() =>
              session.pausedAt ? lockIn.resume() : lockIn.pause()
            }
          >
            {session.pausedAt ? (
              <HiPlay className="h-3.5 w-3.5" />
            ) : (
              <HiPause className="h-3.5 w-3.5" />
            )}
            {session.pausedAt ? t`Resume` : t`Pause`}
          </button>
          <button
            type="button"
            disabled={complete.isPending}
            className={twMerge(action, primary)}
            onClick={() => {
              lockIn.complete();
              complete.mutate({ cardPublicId: session.cardPublicId });
            }}
          >
            <HiCheck className="h-3.5 w-3.5" />
            {t`I delivered it`}
          </button>
        </>
      )}
      {state === "free" && (
        <button
          type="button"
          className={action}
          onClick={() => openInAurora(`${boardPath}?planner=1`)}
        >
          <HiOutlineCalendarDays className="h-3.5 w-3.5" />
          {t`Plan the next block`}
        </button>
      )}
    </div>
  );

  const shell = twMerge(
    "dark relative inline-flex flex-col rounded-panel bg-black text-dark-1000 shadow-[0_0_0_1px_rgba(255,255,255,0.08)] select-none",
  );

  // The smallest: the lights and the time, nothing else.
  if (size === "time")
    return (
      <div
        ref={rootRef}
        role="region"
        aria-label="Aurora"
        className={twMerge(
          shell,
          "flex-row items-center gap-2.5 py-2 pr-3 pl-3",
        )}
      >
        <div className="absolute inset-0 rounded-panel [-webkit-app-region:drag]" />
        <div className="relative">{lights}</div>
        <span className="pointer-events-none relative">{ring}</span>
        <span
          className={twMerge(
            "pointer-events-none relative font-mono text-[15px] font-semibold tabular-nums",
            state === "lock" && "text-blue-300",
            !time && "text-dark-800",
          )}
        >
          {time || "—"}
        </span>
      </div>
    );

  const header = (
    <div className="relative flex items-center gap-2.5 px-3 pt-2.5 pb-1">
      <div className="absolute inset-0 [-webkit-app-region:drag]" />
      <div className="relative">{lights}</div>
      <p className="pointer-events-none relative flex-1 truncate text-center text-xs font-semibold text-dark-800">
        {t`Today`}
      </p>
      <button
        type="button"
        onClick={() => resize(size === "list" ? -1 : 1)}
        aria-label={size === "list" ? t`Show only now` : t`Show the whole day`}
        aria-pressed={size === "list"}
        title={size === "list" ? t`Show only now` : t`Show the whole day`}
        className={twMerge(
          "relative grid h-5 w-5 place-items-center rounded-full text-dark-800 transition-colors [-webkit-app-region:no-drag] hover:bg-dark-200 hover:text-dark-1000",
          size === "list" && "text-[#0a84ff] hover:text-[#0a84ff]",
        )}
      >
        <HiOutlineQueueList className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={() => openInAurora(boardPath)}
        aria-label={t`Open in Aurora`}
        title={t`Open in Aurora`}
        className="relative grid h-5 w-5 place-items-center rounded-full text-dark-800 transition-colors [-webkit-app-region:no-drag] hover:bg-dark-200 hover:text-dark-1000"
      >
        <HiArrowTopRightOnSquare className="h-3 w-3" />
      </button>
    </div>
  );

  const summary = (
    <div className="flex items-center gap-2.5" aria-live="polite">
      <span className="shrink-0">{ring}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold" title={title}>
          {title}
        </p>
        <p className="truncate text-xs text-dark-800">
          {error ? t`Can't reach Aurora` : detail}
        </p>
      </div>
      {time && (
        <span
          className={twMerge(
            "shrink-0 font-mono text-xl font-semibold tabular-nums",
            state === "lock" && "text-blue-300",
            !!error && "text-dark-700",
          )}
        >
          {time}
        </span>
      )}
    </div>
  );

  // The middle size: what's on now, the day's trail and its actions.
  if (size === "card")
    return (
      <div
        ref={rootRef}
        role="region"
        aria-label="Aurora"
        className={twMerge(shell, "w-[360px]")}
      >
        {header}
        <div className="flex flex-col gap-2.5 px-2.5 pt-1 pb-2.5">
          {summary}
          {data.blocks.length > 0 && <DayStrip data={data} quiet />}
          {actions}
        </div>
      </div>
    );

  // The tallest: the whole day in order of time, sized to fit with no
  // scroll. What's over folds into one line; free time shows between blocks.
  const sorted = [...data.blocks].sort(
    (a, b) => a.startMinutes - b.startMinutes,
  );
  const isOver = (block: ScheduledCard) =>
    block.status === "done" || block.endMinutes <= clock.minutes;
  const openAt = sorted.findIndex((block) => !isOver(block));
  const foldAt = openAt === -1 ? sorted.length : openAt;
  const earlierDone = sorted
    .slice(0, foldAt)
    .filter((block) => block.status === "done").length;
  const earlierOpen = foldAt - earlierDone;
  const delivered = sorted.filter((block) => block.status === "done").length;
  const plannedLabel = minutesLabel(
    sorted.reduce(
      (sum, block) => sum + block.endMinutes - block.startMinutes,
      0,
    ),
  );
  const totalBlocks = sorted.length;
  const lastEarlier = sorted[foldAt - 1];
  const foldUntil = lastEarlier ? clockLabel(lastEarlier.endMinutes) : "";
  return (
    <div
      ref={rootRef}
      role="region"
      aria-label="Aurora"
      className={twMerge(shell, "w-[320px]")}
    >
      {header}
      <div
        className="flex items-center gap-2.5 px-2.5 pt-1 pb-2"
        aria-live="polite"
      >
        <span className="shrink-0">{ring}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{t`Today`}</p>
          <p className="truncate text-xs text-dark-800">
            {error
              ? t`Can't reach Aurora`
              : t`${delivered} of ${totalBlocks} delivered · ${plannedLabel} planned`}
          </p>
        </div>
      </div>
      <ol className="mx-1.5 flex flex-col gap-px border-t border-white/[0.08] py-1.5">
        {foldAt > 0 && (
          <li>
            <button
              type="button"
              onClick={() => setShowEarlier(!showEarlier)}
              aria-expanded={showEarlier}
              className="flex w-full items-center gap-2.5 rounded-card px-2 py-1.5 text-left transition-colors hover:bg-dark-200"
            >
              <span className="w-9 shrink-0" />
              <HiCheck className="h-3.5 w-3.5 shrink-0 text-success" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-callout font-medium text-dark-900">
                  {earlierOpen > 0
                    ? t`${earlierDone} delivered · ${earlierOpen} pending`
                    : t`${earlierDone} delivered`}
                </span>
                <span className="block truncate text-caption text-dark-800">
                  {t`Until ${foldUntil}`}
                </span>
              </span>
              <HiChevronDown
                className={twMerge(
                  "h-3.5 w-3.5 shrink-0 text-dark-800 transition-transform duration-200 ease-out motion-reduce:transition-none",
                  showEarlier && "rotate-180",
                )}
              />
            </button>
          </li>
        )}
        {sorted.length === 0 && (
          <li className="px-2 py-3 text-center text-xs text-dark-800">
            {t`Nothing planned`}
          </li>
        )}
        {sorted.map((block, index) => {
          if (index < foldAt && !showEarlier) return null;
          const isDone = block.status === "done";
          const isFuture = !isDone && block.startMinutes > clock.minutes;
          const canEdit = !isDone && block.endMinutes > clock.minutes;
          const before = sorted[index - 1];
          const after = sorted[index + 1];
          const canSwap = (first?: ScheduledCard, second?: ScheduledCard) =>
            !!first &&
            !!second &&
            first.status !== "done" &&
            second.status !== "done" &&
            first.startMinutes > clock.minutes &&
            second.startMinutes > clock.minutes;
          // Trade places with the next block: it starts where this one did,
          // this one after it (keeping the gap between them), and whatever
          // follows is pushed if they now overlap.
          const swapDown = (at: number) => {
            const first = sorted[at];
            const second = sorted[at + 1];
            if (!first || !second) return;
            const gap = Math.max(0, second.startMinutes - first.endMinutes);
            const secondEnd =
              first.startMinutes + (second.endMinutes - second.startMinutes);
            const firstStart = secondEnd + gap;
            const firstEnd =
              firstStart + (first.endMinutes - first.startMinutes);
            move.mutate([
              {
                publicId: second.publicId,
                startMinutes: first.startMinutes,
                endMinutes: secondEnd,
              },
              {
                publicId: first.publicId,
                startMinutes: firstStart,
                endMinutes: firstEnd,
              },
              ...pushAfter(sorted, at + 2, firstEnd),
            ]);
          };
          const lengthen = (delta: number) => {
            const end = Math.max(
              block.startMinutes + STEP_MINUTES,
              block.endMinutes + delta,
            );
            if (end === block.endMinutes) return;
            move.mutate([
              {
                publicId: block.publicId,
                startMinutes: block.startMinutes,
                endMinutes: end,
              },
              ...pushAfter(sorted, index + 1, end),
            ]);
          };
          const isNow =
            !isDone &&
            block.startMinutes <= clock.minutes &&
            clock.minutes < block.endMinutes;
          const isPast = !isDone && block.endMinutes <= clock.minutes;
          const { project, task } = splitPlannerTitle(block.title);
          const previous = sorted[index - 1];
          const freeMinutes =
            previous && (index !== foldAt || showEarlier)
              ? block.startMinutes - previous.endMinutes
              : 0;
          const freeLabel = minutesLabel(freeMinutes);
          return [
            freeMinutes >= 15 && (
              <li
                key={`free:${block.publicId}:${block.startMinutes}`}
                className="flex h-[18px] items-center gap-2.5 px-2"
              >
                <span className="w-9 shrink-0" />
                <span
                  aria-hidden="true"
                  className="ml-[1.5px] h-full w-1 shrink-0 border-l border-dashed border-dark-500"
                />
                <span className="text-caption text-dark-700">
                  {t`${freeLabel} free`}
                </span>
              </li>
            ),
            <li
              key={`${block.publicId}:${block.startMinutes}`}
              className="group/row relative"
            >
              <button
                type="button"
                onClick={() =>
                  openInAurora(
                    `${boardPath}?planner=1&cardId=${block.publicId}`,
                  )
                }
                className={twMerge(
                  "flex w-full items-center gap-2.5 rounded-card px-2 py-1.5 text-left transition-colors hover:bg-dark-200",
                  isNow && "bg-dark-200 ring-1 ring-accent",
                  // Room for the controls, so they never cover the title.
                  canEdit &&
                    "group-focus-within/row:pr-[118px] group-hover/row:pr-[118px]",
                )}
              >
                <span className="flex w-9 shrink-0 flex-col items-end font-mono text-caption text-dark-800 tabular-nums">
                  <span
                    className={twMerge(
                      "font-semibold text-dark-950",
                      (isDone || isPast) && "text-dark-800",
                    )}
                  >
                    {clockLabel(block.startMinutes)}
                  </span>
                  <span>{clockLabel(block.endMinutes)}</span>
                </span>
                <span
                  aria-hidden="true"
                  className="h-7 w-1 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      toAppleHue(projectColour(block)) ?? "#8e8e93",
                    opacity: isDone || isPast ? 0.4 : 1,
                  }}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={twMerge(
                      "block truncate text-[13px] font-medium",
                      isDone && "text-dark-700",
                      isPast && "text-dark-800",
                    )}
                  >
                    {task}
                  </span>
                  {(project ?? block.labels[0]?.name) && (
                    <span className="block truncate text-[11px] text-dark-800">
                      {project ?? block.labels[0]?.name}
                    </span>
                  )}
                </span>
                {isDone && (
                  <HiCheck className="h-3.5 w-3.5 shrink-0 text-success" />
                )}
                {isNow && (
                  <span className="shrink-0 font-mono text-callout font-semibold text-accent-text tabular-nums group-focus-within/row:hidden group-hover/row:hidden">
                    {minutesLabel(
                      Math.max(0, block.endMinutes - clock.minutes),
                    )}
                  </span>
                )}
              </button>
              {canEdit && (
                <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-0.5 rounded-full bg-dark-300 p-0.5 opacity-0 shadow-card transition-opacity duration-150 group-focus-within/row:opacity-100 group-hover/row:opacity-100 motion-reduce:transition-none">
                  {[
                    {
                      key: "up",
                      label: t`Move ${task} earlier`,
                      icon: <HiChevronUp className="h-3.5 w-3.5" />,
                      onClick: () => swapDown(index - 1),
                      disabled: !isFuture || !canSwap(before, block),
                    },
                    {
                      key: "down",
                      label: t`Move ${task} later`,
                      icon: <HiChevronDown className="h-3.5 w-3.5" />,
                      onClick: () => swapDown(index),
                      disabled: !isFuture || !canSwap(block, after),
                    },
                    {
                      key: "shorter",
                      label: t`${STEP_MINUTES} min shorter`,
                      icon: <HiMinus className="h-3.5 w-3.5" />,
                      onClick: () => lengthen(-STEP_MINUTES),
                      disabled:
                        block.endMinutes - block.startMinutes <= STEP_MINUTES,
                    },
                    {
                      key: "longer",
                      label: t`${STEP_MINUTES} min longer`,
                      icon: <HiPlus className="h-3.5 w-3.5" />,
                      onClick: () => lengthen(STEP_MINUTES),
                      disabled: false,
                    },
                  ].map((control) => (
                    <button
                      key={control.key}
                      type="button"
                      onClick={control.onClick}
                      disabled={control.disabled || move.isPending}
                      aria-label={control.label}
                      title={control.label}
                      className="grid h-6 w-6 place-items-center rounded-full text-dark-900 transition-colors hover:bg-dark-400 hover:text-dark-1000 disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      {control.icon}
                    </button>
                  ))}
                </div>
              )}
            </li>,
          ];
        })}
      </ol>
      <div className="px-2.5 pt-1 pb-2.5">{actions}</div>
    </div>
  );
}
