import { describe, expect, it } from "vitest";

import type { HardcoreWeekDtoOutput } from "@kan/api-client";

import {
  dueWeekReview,
  isWeekReviewRoutine,
  risingReason,
  weekSuggestions,
} from "./weekReviewRules";

const week = (
  overrides: Partial<HardcoreWeekDtoOutput> = {},
): HardcoreWeekDtoOutput => ({
  weekStart: "2026-12-07",
  weekEnd: "2026-12-13",
  locks: 0,
  previousLocks: 0,
  byTrigger: { behind: 0, yesterday: 0, evening: 0 },
  byWeekday: [0, 0, 0, 0, 0, 0, 0],
  byHour: [],
  snoozes: 0,
  averageMinutesToRelease: null,
  reasons: [],
  cards: [],
  notes: [],
  ...overrides,
});

describe("isWeekReviewRoutine", () => {
  it("finds the week review routine by its name", () => {
    expect(isWeekReviewRoutine("Revisar e planejar a semana")).toBe(true);
    expect(isWeekReviewRoutine("Planejar a semana")).toBe(true);
    expect(isWeekReviewRoutine("Aula na FPFtech")).toBe(false);
    expect(isWeekReviewRoutine("Revisar o código")).toBe(false);
  });
});

describe("dueWeekReview", () => {
  const routine = {
    name: "Revisar e planejar a semana",
    time: "19:30",
    done: false,
  };

  it("is due once its time has passed and it isn't done", () => {
    expect(dueWeekReview([routine], 19 * 60 + 29)).toBeNull();
    expect(dueWeekReview([routine], 19 * 60 + 30)).toBe(routine);
    expect(dueWeekReview([{ ...routine, done: true }], 20 * 60)).toBeNull();
  });
});

describe("weekSuggestions", () => {
  it("suggests a checklist when got_stuck repeats on cards without one", () => {
    const result = weekSuggestions(
      week({
        reasons: [{ reason: "got_stuck", count: 3, previous: 1 }],
        cards: [
          {
            publicId: "card_a",
            title: "[Falcon] Endpoint",
            count: 3,
            reasons: [{ reason: "got_stuck", count: 3 }],
            hasChecklist: false,
          },
        ],
      }),
    );
    expect(result).toContainEqual({ kind: "checklist", count: 3 });
  });

  it("suggests more time on the project underestimated most", () => {
    const result = weekSuggestions(
      week({
        reasons: [{ reason: "underestimated", count: 4, previous: 6 }],
        cards: [
          {
            publicId: "card_a",
            title: "[Falcon] Endpoint",
            count: 3,
            reasons: [{ reason: "underestimated", count: 3 }],
            hasChecklist: true,
          },
          {
            publicId: "card_b",
            title: "[Agentes] Curso",
            count: 1,
            reasons: [{ reason: "underestimated", count: 1 }],
            hasChecklist: true,
          },
        ],
      }),
    );
    expect(result).toContainEqual({
      kind: "more_time",
      project: "Falcon",
      count: 4,
    });
  });

  it("suggests a lighter day where it locked at least twice", () => {
    expect(
      weekSuggestions(week({ byWeekday: [0, 1, 0, 3, 1, 0, 0] })),
    ).toContainEqual({ kind: "lighter_day", weekday: 3, count: 3 });
    expect(weekSuggestions(week({ byWeekday: [1, 1, 1, 1, 1, 0, 0] }))).toEqual(
      [],
    );
  });

  it("says nothing on a calm week", () => {
    expect(weekSuggestions(week())).toEqual([]);
  });
});

describe("risingReason", () => {
  it("is the reason that grew most since last week", () => {
    expect(
      risingReason(
        week({
          reasons: [
            { reason: "underestimated", count: 4, previous: 6 },
            { reason: "got_stuck", count: 3, previous: 1 },
            { reason: "tired", count: 2, previous: 1 },
          ],
        }),
      ),
    ).toEqual({ reason: "got_stuck", count: 3, previous: 1 });
  });
});
