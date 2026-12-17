import type { ReactNode } from "react";
import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { ProjectDemo } from "./ProjectDemo";
import {
  areTipsOff,
  isTourSeen,
  markTourSeen,
  TOUR_EVENT,
  turnTipsOff,
} from "./tour-store";

interface Step {
  /** The `data-tour` of what this step lights up; steps without one on screen are skipped. */
  target: string;
  title: () => string;
  text: () => string;
  /** A short animation under the text. */
  demo?: () => ReactNode;
}

const STEPS: Step[] = [
  {
    target: "today",
    title: () => t`Your day at a glance`,
    text: () =>
      t`What's happening now and what comes next. Click it to open the whole day.`,
  },
  {
    target: "plan",
    title: () => t`Plan the day`,
    text: () =>
      t`Each morning, pick what goes in today and give each card a time. It takes a minute.`,
  },
  {
    target: "day-strip",
    title: () => t`The line of your day`,
    text: () =>
      t`Each color is a card at its time. Rest the pointer on it to adjust: drag to change the time, pull the ends for how long it takes.`,
  },
  {
    target: "lists",
    title: () => t`Your lists`,
    text: () =>
      t`A card is a task. Drag it between lists to change its day. Rest the pointer on a card to complete, postpone or delete it.`,
  },
  {
    target: "lists",
    title: () => t`Every card has a project`,
    text: () =>
      t`The project goes in front of the card's name. Click the dashed button or type [ and pick from the list. The card takes the project's color.`,
    demo: () => <ProjectDemo />,
  },
  {
    target: "planner",
    title: () => t`The planner`,
    text: () =>
      t`Your week in hours. Drag a card to a time and stretch its bottom edge to say how long it takes.`,
  },
  {
    target: "assistant",
    title: () => t`Ask Aurora`,
    text: () =>
      t`The board's assistant. Write "what do I have today?" or "move the late ones to tomorrow". It shows what will change and only changes it when you approve.`,
  },
];

const PAD = 8;
const GAP = 14;

/**
 * Something else is in front of the board: the planner, "Plan the day", the
 * workspace window, a card, or any dialog. The tour never shows over them.
 */
const boardCovered = () => {
  const query = new URLSearchParams(window.location.search);
  if (["plan", "planner", "workspace", "cardId"].some((key) => query.has(key)))
    return true;
  return [...document.querySelectorAll('[aria-modal="true"]')].some(
    (el) =>
      el.id !== "board-tour" &&
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
  );
};

const find = (target: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`)].find(
    (element) => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0;
    },
  ) ?? null;

/**
 * The first time a board opens: the screen dims and one real part of it at
 * a time lights up, with a note on what it's for. Back, Skip, Esc and the
 * arrows work; once seen it doesn't come back on its own.
 */
export function BoardTour({ ready }: { ready: boolean }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const [tipPos, setTipPos] = useState({ top: 0, left: 0 });

  // Only the steps whose part is on screen now.
  const steps = running ? STEPS.filter((step) => find(step.target)) : [];
  const step = steps[Math.min(index, steps.length - 1)];

  const start = useCallback(() => {
    // Seen as soon as it shows: closing the app mid-tour doesn't bring it
    // back. Only "Show the tour again" in the user menu does.
    markTourSeen();
    setIndex(0);
    setRunning(true);
  }, []);

  // First time on a board, once it has loaded; again when asked.
  useEffect(() => {
    if (!ready || isTourSeen() || areTipsOff()) return;
    // Waits while something covers the board: the tour lights up the board.
    let timer: ReturnType<typeof setTimeout>;
    const tryStart = () => {
      if (boardCovered()) timer = setTimeout(tryStart, 1000);
      else start();
    };
    timer = setTimeout(tryStart, 600);
    return () => clearTimeout(timer);
  }, [ready, start]);

  useEffect(() => {
    const onReplay = () => {
      // The workspace window over the board closes first.
      if (typeof router.query.workspace === "string") {
        const { workspace: _workspace, ...query } = router.query;
        void router.push({ pathname: router.pathname, query }, undefined, {
          shallow: true,
        });
      }
      const tryStart = () => {
        if (boardCovered()) setTimeout(tryStart, 500);
        else start();
      };
      setTimeout(tryStart, 300);
    };
    window.addEventListener(TOUR_EVENT, onReplay);
    return () => window.removeEventListener(TOUR_EVENT, onReplay);
  }, [router, start]);

  const finish = useCallback(() => {
    setRunning(false);
    markTourSeen();
  }, []);

  // Follow the lit part as the window changes.
  useLayoutEffect(() => {
    if (!running || !step) return;
    const measure = () => {
      const element = find(step.target);
      if (!element) return;
      element.scrollIntoView({ block: "nearest", inline: "nearest" });
      setBox(element.getBoundingClientRect());
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [running, step]);

  // The note goes below the lit part, or above when there's no room, or
  // beside it when the part sits on the window's edge.
  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!box || !tip) return;
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    let top = box.bottom + PAD + GAP;
    let left = box.left + box.width / 2 - width / 2;
    if (top + height > window.innerHeight - 12)
      top = box.top - PAD - GAP - height;
    if (box.left > window.innerWidth - 120) {
      left = box.left - PAD - GAP - width;
      top = box.top + box.height / 2 - height / 2;
    }
    setTipPos({
      top: Math.min(Math.max(12, top), window.innerHeight - height - 12),
      left: Math.min(Math.max(12, left), window.innerWidth - width - 12),
    });
    nextRef.current?.focus({ preventScroll: true });
  }, [box, index]);

  useEffect(() => {
    if (!running) return;
    const onKey = (event: KeyboardEvent) => {
      // Keys belong to whatever covers the board while the tour waits.
      if (boardCovered()) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish();
      } else if (event.key === "ArrowRight") {
        setIndex((current) => {
          if (current >= steps.length - 1) {
            finish();
            return current;
          }
          return current + 1;
        });
      } else if (event.key === "ArrowLeft") {
        setIndex((current) => Math.max(0, current - 1));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [running, steps.length, finish]);

  // Opened something over the board mid-tour: it steps aside until that
  // closes, then picks up where it was.
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    if (!running) return;
    const check = () => setCovered(boardCovered());
    check();
    const timer = setInterval(check, 400);
    return () => clearInterval(timer);
  }, [running]);

  if (!running || !step || !box || covered) return null;
  const last = index >= steps.length - 1;

  return (
    <>
      {/* The lit part: everything else under a dark veil. */}
      <div
        aria-hidden="true"
        className="pointer-events-auto fixed z-[90] rounded-[18px] shadow-[0_0_0_9999px_rgba(0,0,0,0.62),0_0_0_2px_rgba(255,255,255,0.5)] transition-all duration-[450ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
        style={{
          top: box.top - PAD,
          left: box.left - PAD,
          width: box.width + PAD * 2,
          height: box.height + PAD * 2,
        }}
      />
      <div
        ref={tipRef}
        id="board-tour"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        className="follows-theme fixed z-[91] w-[min(320px,calc(100vw-24px))] rounded-panel bg-dark-100 p-4 text-dark-1000 ring-1 shadow-float ring-white/10 transition-[top,left] duration-[450ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
        style={tipPos}
      >
        <p className="text-[11.5px] font-semibold text-dark-800">
          {t`${index + 1} of ${steps.length}`}
        </p>
        <h3 id="tour-title" className="mt-0.5 mb-1 text-base font-semibold">
          {step.title()}
        </h3>
        <p id="tour-text" className="text-[13px] text-dark-900">
          {step.text()}
        </p>
        {step.demo?.()}
        <button
          type="button"
          onClick={() => {
            turnTipsOff();
            setRunning(false);
          }}
          className="mt-2 text-xs text-dark-800 underline underline-offset-2 hover:text-dark-1000"
        >
          {t`Don't show tips again`}
        </button>
        <div className="mt-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={finish}
            className="h-8 rounded-full px-3 text-xs font-semibold text-dark-800 hover:text-dark-1000"
          >
            {t`Skip`}
          </button>
          <span className="flex-1" />
          {index > 0 && (
            <button
              type="button"
              onClick={() => setIndex(index - 1)}
              className="h-8 rounded-full bg-dark-300 px-3.5 text-xs font-semibold hover:bg-dark-400"
            >
              {t`Back`}
            </button>
          )}
          <button
            ref={nextRef}
            type="button"
            onClick={() => (last ? finish() : setIndex(index + 1))}
            className="h-8 rounded-full bg-dark-1000 px-3.5 text-xs font-semibold text-dark-50 hover:opacity-90"
          >
            {last ? t`Start using it` : t`Next`}
          </button>
        </div>
      </div>
    </>
  );
}
