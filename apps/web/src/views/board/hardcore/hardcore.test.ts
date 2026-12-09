import { describe, expect, it } from "vitest";

import type { ScheduledCard } from "../planner/plannerUtils";
import type { HardcoreDayState } from "./hardcore";
import { hardcoreTrigger, lateCards, nextSlots } from "./hardcore";

const block = (
  publicId: string,
  startMinutes: number,
  endMinutes: number,
  status: "pending" | "doing" | "done" = "pending",
) =>
  ({
    publicId,
    status,
    isOngoing: false,
    date: "2026-12-08",
    startMinutes,
    endMinutes,
  }) as unknown as ScheduledCard;

const state = (
  overrides: Partial<HardcoreDayState> = {},
): HardcoreDayState => ({
  dayClosed: false,
  yesterdayClosed: false,
  usedTriggers: [],
  ...overrides,
});

const at = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

describe("hardcoreTrigger", () => {
  const day = [
    block("a", at("09:00"), at("10:00")),
    block("b", at("10:00"), at("11:00")),
    block("c", at("13:00"), at("14:00")),
    block("d", at("15:00"), at("16:00"), "done"),
  ];

  it("locks when 3 cards are past their time and none is done", () => {
    const blocks = [
      block("a", at("09:00"), at("10:00")),
      block("b", at("10:00"), at("11:00")),
      block("c", at("11:00"), at("12:00")),
    ];
    expect(
      hardcoreTrigger({
        blocks,
        minutes: at("12:10"),
        yesterdayLate: 0,
        state: state(),
      }),
    ).toBe("behind");
  });

  it("doesn't lock with 3 late cards when one of the day is done", () => {
    const blocks = [
      block("a", at("09:00"), at("10:00")),
      block("b", at("10:00"), at("11:00")),
      block("c", at("11:00"), at("12:00")),
      block("d", at("08:00"), at("08:30"), "done"),
    ];
    expect(
      hardcoreTrigger({
        blocks,
        minutes: at("12:10"),
        yesterdayLate: 0,
        state: state(),
      }),
    ).toBeNull();
  });

  it("locks past 70% of the workday with under half done", () => {
    // 70% of 08:00–18:00 is 15:00.
    expect(
      hardcoreTrigger({
        blocks: day,
        minutes: at("15:00"),
        yesterdayLate: 0,
        state: state(),
      }),
    ).toBe("behind");
    expect(
      hardcoreTrigger({
        blocks: day,
        minutes: at("14:59"),
        yesterdayLate: 0,
        state: state(),
      }),
    ).toBeNull();
  });

  it("doesn't lock past 70% when half the day is done", () => {
    const blocks = [
      block("a", at("09:00"), at("10:00"), "done"),
      block("b", at("10:00"), at("11:00")),
    ];
    expect(
      hardcoreTrigger({
        blocks,
        minutes: at("16:00"),
        yesterdayLate: 0,
        state: state(),
      }),
    ).toBeNull();
  });

  it("locks once a day per trigger", () => {
    expect(
      hardcoreTrigger({
        blocks: day,
        minutes: at("15:30"),
        yesterdayLate: 0,
        state: state({ usedTriggers: ["behind"] }),
      }),
    ).toBeNull();
  });

  it("from 18:00 it's the evening lock, not the behind one", () => {
    expect(
      hardcoreTrigger({
        blocks: day,
        minutes: at("18:10"),
        yesterdayLate: 0,
        state: state({ usedTriggers: ["behind"] }),
      }),
    ).toBe("evening");
  });

  it("no evening lock when nothing is late", () => {
    const blocks = [block("a", at("09:00"), at("10:00"), "done")];
    expect(
      hardcoreTrigger({
        blocks,
        minutes: at("18:10"),
        yesterdayLate: 0,
        state: state(),
      }),
    ).toBeNull();
  });

  it("locks for yesterday's cards unless yesterday was closed", () => {
    expect(
      hardcoreTrigger({
        blocks: [],
        minutes: at("08:10"),
        yesterdayLate: 2,
        state: state(),
      }),
    ).toBe("yesterday");
    expect(
      hardcoreTrigger({
        blocks: [],
        minutes: at("08:10"),
        yesterdayLate: 2,
        state: state({ yesterdayClosed: true }),
      }),
    ).toBeNull();
  });

  it("a closed day never locks", () => {
    expect(
      hardcoreTrigger({
        blocks: day,
        minutes: at("18:30"),
        yesterdayLate: 3,
        state: state({ dayClosed: true }),
      }),
    ).toBeNull();
  });
});

describe("lateCards", () => {
  it("lists cards past their time that aren't done", () => {
    const blocks = [
      block("a", at("09:00"), at("10:00")),
      block("b", at("10:00"), at("11:00"), "done"),
      block("c", at("11:00"), at("12:00")),
    ];
    expect(lateCards(blocks, at("11:30")).map((card) => card.publicId)).toEqual(
      ["a"],
    );
  });
});

describe("nextSlots", () => {
  it("puts the cards one after the other from the next quarter", () => {
    expect(
      nextSlots({ durations: [60, 30], minutes: at("14:20"), busy: [] }),
    ).toEqual([
      { startMinutes: at("14:30"), endMinutes: at("15:30") },
      { startMinutes: at("15:30"), endMinutes: at("16:00") },
    ]);
  });

  it("goes around the day's other blocks", () => {
    expect(
      nextSlots({
        durations: [60],
        minutes: at("14:20"),
        busy: [{ startMinutes: at("15:00"), endMinutes: at("16:00") }],
      }),
    ).toEqual([{ startMinutes: at("16:00"), endMinutes: at("17:00") }]);
  });

  it("returns null for a card that doesn't fit before the end of the day", () => {
    expect(
      nextSlots({
        durations: [60, 60],
        minutes: at("16:20"),
        busy: [],
        dayEnd: at("18:00"),
      }),
    ).toEqual([{ startMinutes: at("16:30"), endMinutes: at("17:30") }, null]);
  });
});
