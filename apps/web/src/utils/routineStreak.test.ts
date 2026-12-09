import { describe, expect, it } from "vitest";

import {
  countStreak,
  historyCells,
  nextMilestone,
  previousMilestone,
  streakTierOf,
  weekdayOf,
  weekDots,
} from "./routineStreak";

// 2026-11-30 is a Monday; the days run Monday to today (Sunday 2026-12-06).
const week = (rows: [number, number][], start = 30) =>
  rows.map(([due, done], i) => ({
    date:
      i + start <= 30 ? `2026-11-${i + start}` : `2026-12-0${i + start - 30}`,
    due,
    done,
  }));

describe("weekdayOf", () => {
  it("counts Monday as 0 and Sunday as 6", () => {
    expect(weekdayOf("2026-11-30")).toBe(0);
    expect(weekdayOf("2026-12-06")).toBe(6);
  });
});

describe("countStreak", () => {
  it("counts complete days back from yesterday, leaving today out", () => {
    const days = week([
      [2, 2],
      [2, 2],
      [2, 2],
      [2, 2],
      [2, 2],
      [2, 2],
      [2, 0],
    ]);
    expect(countStreak(days, "2026-12-06")).toBe(6);
  });

  it("stops at the first day with something left undone", () => {
    const days = week([
      [2, 2],
      [2, 1],
      [2, 2],
      [2, 2],
      [2, 2],
      [2, 2],
      [2, 0],
    ]);
    expect(countStreak(days, "2026-12-06")).toBe(4);
  });

  it("skips days with nothing due instead of breaking", () => {
    const days = week([
      [2, 2],
      [0, 0],
      [2, 2],
      [0, 0],
      [2, 2],
      [2, 2],
      [2, 0],
    ]);
    expect(countStreak(days, "2026-12-06")).toBe(4);
  });

  it("is zero with no history", () => {
    expect(countStreak([], "2026-12-06")).toBe(0);
  });
});

describe("weekDots", () => {
  const days = week([
    [2, 2],
    [2, 1],
    [0, 0],
    [2, 2],
    [2, 2],
    [2, 2],
    [2, 1],
  ]);

  it("marks done, missed, rest and today", () => {
    expect(weekDots(days, "2026-12-06", false)).toEqual([
      "done",
      "missed",
      "rest",
      "done",
      "done",
      "done",
      "today",
    ]);
  });

  it("fills today once it's complete", () => {
    expect(weekDots(days, "2026-12-06", true)[6]).toBe("done");
  });

  it("leaves days still to come empty", () => {
    expect(weekDots(days.slice(0, 3), "2026-12-02", false)).toEqual([
      "done",
      "missed",
      "today",
      "rest",
      "rest",
      "rest",
      "rest",
    ]);
  });
});

describe("tiers and milestones", () => {
  it("climbs a level every ten days, up to the last", () => {
    expect(streakTierOf(0)).toBe(0);
    expect(streakTierOf(9)).toBe(0);
    expect(streakTierOf(10)).toBe(1);
    expect(streakTierOf(19)).toBe(1);
    expect(streakTierOf(20)).toBe(2);
    expect(streakTierOf(500)).toBe(5);
  });

  it("finds the next and previous milestones", () => {
    expect(nextMilestone(0)).toBe(3);
    expect(nextMilestone(3)).toBe(7);
    expect(nextMilestone(13)).toBe(14);
    expect(nextMilestone(365)).toBe(465);
    expect(previousMilestone(2)).toBe(0);
    expect(previousMilestone(14)).toBe(14);
    expect(previousMilestone(20)).toBe(14);
  });
});

describe("historyCells", () => {
  it("tracks the run day by day and resets on a miss", () => {
    const days = week([
      [1, 1],
      [1, 1],
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
      [1, 0],
    ]);
    expect(
      historyCells(days, "2026-12-06").map((c) => [c.state, c.run]),
    ).toEqual([
      ["done", 1],
      ["done", 2],
      ["rest", 2],
      ["missed", 0],
      ["done", 1],
      ["partial", 0],
      ["today", 0],
    ]);
  });
});
