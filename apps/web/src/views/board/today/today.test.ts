import { describe, expect, it } from "vitest";

import type { PlannerCard, ScheduledCard } from "../planner/plannerUtils";
import {
  blockProgress,
  currentBlock,
  dayRings,
  dayShare,
  DOCKED_WIDTH,
  firstLine,
  focusByDay,
  islandPlacement,
  isLate,
  rulerRange,
  scheduledByDay,
  shadeLevel,
  stepsProgress,
  todayBlocks,
  weekdayStrength,
} from "./today";

const block = (
  publicId: string,
  startMinutes: number,
  endMinutes: number,
  status: "pending" | "doing" | "done" = "pending",
) =>
  ({
    publicId,
    status,
    startMinutes,
    endMinutes,
    date: "2026-11-30",
  }) as unknown as ScheduledCard;

const card = (
  publicId: string,
  startAt: string | null,
  endAt: string | null,
  status: "pending" | "doing" | "done" = "pending",
) =>
  ({
    publicId,
    status,
    startAt,
    endAt,
    title: publicId,
    labels: [],
    list: { publicId: "list", name: "List", kind: "day", date: null },
  }) as unknown as PlannerCard;

describe("todayBlocks", () => {
  it("keeps today's scheduled cards, earliest first", () => {
    // Manaus is UTC-4: 13:00Z is 09:00 there.
    const blocks = todayBlocks(
      [
        card("later", "2026-11-30T17:00:00Z", "2026-11-30T18:00:00Z"),
        card("first", "2026-11-30T13:00:00Z", "2026-11-30T14:30:00Z"),
        card("tomorrow", "2026-12-01T13:00:00Z", "2026-12-01T14:00:00Z"),
        card("unscheduled", null, null),
      ],
      "America/Manaus",
      "2026-11-30",
    );
    expect(blocks.map((b) => b.publicId)).toEqual(["first", "later"]);
    expect(blocks[0]?.startMinutes).toBe(540);
  });
});

describe("currentBlock", () => {
  const blocks = [
    block("a", 540, 630),
    block("b", 630, 675),
    block("c", 780, 840),
  ];

  it("picks the block in progress", () => {
    expect(currentBlock(blocks, 600)).toMatchObject({
      card: { publicId: "a" },
      state: "live",
    });
  });

  it("picks a block left behind undone before the next one", () => {
    expect(currentBlock(blocks, 700)).toMatchObject({
      card: { publicId: "a" },
      state: "late",
    });
  });

  it("skips done blocks", () => {
    const withDone = [
      block("a", 540, 630, "done"),
      block("b", 630, 675, "done"),
      block("c", 780, 840),
    ];
    expect(currentBlock(withDone, 700)).toMatchObject({
      card: { publicId: "c" },
      state: "soon",
    });
  });

  it("is empty when everything is done", () => {
    expect(currentBlock([block("a", 540, 630, "done")], 600)).toBeNull();
  });
});

describe("blockProgress", () => {
  it("is the share of the block that has passed", () => {
    expect(blockProgress(block("a", 540, 630), 600)).toBeCloseTo(2 / 3);
    expect(blockProgress(block("a", 540, 630), 500)).toBe(0);
    expect(blockProgress(block("a", 540, 630), 700)).toBe(1);
  });
});

describe("rulerRange", () => {
  it("spans the day's blocks and the clock, half an hour either side", () => {
    expect(
      rulerRange([block("a", 540, 630), block("c", 915, 945)], 600),
    ).toEqual([510, 990]);
  });

  it("stretches to the clock when it is outside the blocks", () => {
    expect(rulerRange([block("a", 540, 630)], 1200)).toEqual([510, 1230]);
  });

  it("falls back to 08:00-18:00 on an empty day", () => {
    expect(rulerRange([], 600)).toEqual([480, 1080]);
  });
});

describe("islandPlacement", () => {
  const wide = { viewportWidth: 1440, bottomBarWidth: 560 };

  it("sits over the board when the board has the screen", () => {
    expect(
      islandPlacement({ view: "board", hasSidePanel: false, ...wide }),
    ).toBe("top");
  });

  it("docks beside the bottom island when a panel shares the screen", () => {
    expect(
      islandPlacement({ view: "board", hasSidePanel: true, ...wide }),
    ).toBe("docked");
    expect(
      islandPlacement({ view: "dashboard", hasSidePanel: false, ...wide }),
    ).toBe("docked");
  });

  it("merges into the bottom island when there's no room beside it", () => {
    const tight = 560 + DOCKED_WIDTH * 2 - 2;
    expect(
      islandPlacement({
        view: "board",
        hasSidePanel: false,
        viewportWidth: tight,
        bottomBarWidth: 560,
      }),
    ).toBe("merged");
  });
});

describe("firstLine", () => {
  it("is the first non-empty line of the description, as text", () => {
    expect(
      firstLine("<p></p><p>Filtros funcionando &amp; testados</p><p>resto</p>"),
    ).toBe("Filtros funcionando & testados");
  });

  it("is empty without a description", () => {
    expect(firstLine(null)).toBeNull();
    expect(firstLine("<p> </p>")).toBeNull();
  });
});

describe("stepsProgress", () => {
  const summary = (count: number, completed: number) => ({
    checklistItemCount: count,
    completedChecklistItemCount: completed,
  });

  it("counts subtasks as steps and a card without them as one", () => {
    expect(
      stepsProgress([
        { status: "pending", summary: summary(3, 1) },
        { status: "pending", summary: summary(0, 0) },
      ]),
    ).toEqual({ done: 1, total: 4, share: 0.25 });
  });

  it("counts every step of a delivered card", () => {
    expect(
      stepsProgress([
        { status: "done", summary: summary(3, 1) },
        { status: "done", summary: null },
      ]),
    ).toEqual({ done: 4, total: 4, share: 1 });
  });
});

describe("dayShare and shadeLevel", () => {
  it("leaves a day with nothing due apart from one with nothing done", () => {
    expect(dayShare({ date: "2026-11-30", due: 0, done: 0 })).toBeNull();
    expect(dayShare({ date: "2026-11-30", due: 4, done: 0 })).toBe(0);
    expect(dayShare({ date: "2026-11-30", due: 4, done: 3 })).toBe(0.75);
  });

  it("shades from none to all", () => {
    expect([0, 0.2, 0.5, 0.75, 1].map(shadeLevel)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("weekdayStrength", () => {
  // Two weeks from Monday the 16th; Mondays all done, Fridays half.
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = `2026-11-${String(16 + i).padStart(2, "0")}`;
    const weekday = i % 7;
    if (weekday >= 5) return { date, due: 0, done: 0 };
    return { date, due: 2, done: weekday === 0 ? 2 : weekday === 4 ? 1 : 2 };
  });

  it("finds the best and the worst weekday", () => {
    const strength = weekdayStrength(days, "2026-11-30");
    expect(strength?.best.weekday).toBe(0);
    expect(strength?.worst).toEqual({ weekday: 4, share: 0.5 });
  });

  it("has nothing to say when every weekday goes the same", () => {
    const even = days.map((day) => ({ ...day, done: day.due }));
    expect(weekdayStrength(even, "2026-11-30")).toBeNull();
  });

  it("leaves today out until it ends", () => {
    const strength = weekdayStrength(
      [{ date: "2026-11-30", due: 2, done: 0 }],
      "2026-11-30",
    );
    expect(strength).toBeNull();
  });
});

describe("focusByDay", () => {
  it("adds up each day's lock-ins on this device", () => {
    const at = (day: number, hour: number) =>
      new Date(2026, 10, day, hour).getTime();
    expect(
      focusByDay([
        { endedAt: at(29, 9), focusedMs: 25 * 60_000 },
        { endedAt: at(29, 15), focusedMs: 50 * 60_000 },
        { endedAt: at(30, 10), focusedMs: 30 * 60_000 },
      ]),
    ).toEqual({ "2026-11-29": 75, "2026-11-30": 30 });
  });
});

describe("scheduledByDay and dayRings", () => {
  it("groups cards by their day in the board's time zone", () => {
    const byDay = scheduledByDay(
      [
        card("a", "2026-11-29T13:00:00Z", "2026-11-29T14:00:00Z", "done"),
        // 02:00Z on the 30th is still the 29th in Manaus.
        card("b", "2026-11-30T02:00:00Z", "2026-11-30T02:30:00Z"),
        card("c", "2026-11-30T13:00:00Z", "2026-11-30T14:00:00Z"),
        card("none", null, null),
      ],
      "America/Manaus",
    );
    expect(byDay.get("2026-11-29")?.map((c) => c.publicId)).toEqual(["a", "b"]);
    expect(byDay.get("2026-11-30")?.map((c) => c.publicId)).toEqual(["c"]);
  });

  it("fills each ring, capping focus at its goal", () => {
    expect(
      dayRings({
        cards: [{ status: "done" }, { status: "pending" }],
        routine: { date: "2026-11-29", due: 4, done: 1 },
        focusMinutes: 300,
        focusGoal: 120,
      }),
    ).toEqual({ deliveries: 0.5, routine: 0.25, focus: 1 });
  });
});

describe("isLate", () => {
  // 21:00 on the board's clock.
  const now = 21 * 60;

  it("is a block whose time is over and still open", () => {
    expect(isLate(block("a", 12 * 60, 13 * 60), now)).toBe(true);
    expect(isLate(block("b", 20 * 60, now), now)).toBe(true);
  });

  it("isn't a block still running or ahead", () => {
    expect(isLate(block("c", 20 * 60, 22 * 60), now)).toBe(false);
    expect(isLate(block("d", 22 * 60, 23 * 60), now)).toBe(false);
  });

  it("isn't a delivered or ongoing block", () => {
    expect(isLate(block("e", 12 * 60, 13 * 60, "done"), now)).toBe(false);
    expect(
      isLate({ ...block("f", 12 * 60, 13 * 60), isOngoing: true }, now),
    ).toBe(false);
  });
});
