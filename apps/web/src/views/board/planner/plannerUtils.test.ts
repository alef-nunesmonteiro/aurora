import { describe, expect, it } from "vitest";

import type { ScheduledCard } from "./plannerUtils";
import { freeGaps, GRID_START_MINUTES, nearestFreeStart } from "./plannerUtils";

const h = (hours: number) => hours * 60;
const block = (start: number, end: number) =>
  ({ startMinutes: h(start), endMinutes: h(end) }) as ScheduledCard;

// Busy 09:00–10:00, 12:00–13:30 and 15:00–16:00: 13:30–15:00 is a 90-minute hole.
const day = [block(9, 10), block(15, 16), block(12, 13.5)];

describe("nearestFreeStart", () => {
  it("keeps the time asked for when it's free", () => {
    expect(nearestFreeStart(day, 60, h(10.5))).toBe(h(10.5));
  });

  it("slides off a busy block to the nearest free start", () => {
    // Dropped on the 15:00 meeting: right after it is nearer than before.
    expect(nearestFreeStart(day, 60, h(15.5))).toBe(h(16));
    // On the 09:00 block at 09:15: 10:00 (45 min away) beats 08:00 (75).
    expect(nearestFreeStart(day, 60, h(9.25))).toBe(h(10));
  });

  it("skips a hole too small and goes where it fits", () => {
    // 2h on the 13:30 hole (1h30): 16:00 is the nearest that holds it.
    expect(nearestFreeStart(day, 120, h(13.5))).toBe(h(16));
  });

  it("never starts before `fromMinutes`", () => {
    expect(nearestFreeStart(day, 30, h(6), h(10.6))).toBe(h(10.75));
  });

  it("is null when nothing holds it", () => {
    expect(nearestFreeStart([block(5, 26)], 60, h(9))).toBeNull();
  });
});

describe("freeGaps", () => {
  it("lists the stretches that hold the duration", () => {
    expect(freeGaps(day, 90)).toEqual([
      [GRID_START_MINUTES, h(9)],
      [h(10), h(12)],
      [h(13.5), h(15)],
      [h(16), h(26)],
    ]);
  });
});
