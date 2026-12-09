import { describe, expect, it } from "vitest";

import {
  addDays,
  formatDayListName,
  getIsoWeekday,
  getPlannedWeekMonday,
  getWeekdayDate,
  getZonedToday,
  isValidTimeZone,
} from "./week";

const TZ = "America/Manaus"; // UTC-4, no DST

describe("week helpers", () => {
  it("formats day list names in Portuguese", () => {
    expect(formatDayListName("2026-11-30")).toBe("Seg 30/11");
    expect(formatDayListName("2026-12-05")).toBe("Sáb 05/12");
    expect(formatDayListName("2026-12-06")).toBe("Dom 06/12");
  });

  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("returns ISO weekdays", () => {
    expect(getIsoWeekday("2026-11-30")).toBe(1);
    expect(getIsoWeekday("2026-12-06")).toBe(7);
    expect(getWeekdayDate("2026-11-30", 5)).toBe("2026-12-04");
  });

  it("uses the board time zone for today", () => {
    // 02:00 UTC on Dec 1st is still Nov 30th in Manaus.
    expect(getZonedToday(new Date("2026-12-01T02:00:00Z"), TZ)).toBe(
      "2026-11-30",
    );
  });

  it("keeps the current week until Sunday 20:00", () => {
    // Sunday Dec 6th 19:59 in Manaus.
    expect(getPlannedWeekMonday(new Date("2026-12-06T23:59:00Z"), TZ)).toBe(
      "2026-11-30",
    );
  });

  it("moves to next week from Sunday 20:00", () => {
    expect(getPlannedWeekMonday(new Date("2026-12-07T00:00:00Z"), TZ)).toBe(
      "2026-12-07",
    );
    // Wednesday stays on its own week.
    expect(getPlannedWeekMonday(new Date("2026-12-02T15:00:00Z"), TZ)).toBe(
      "2026-11-30",
    );
  });

  it("validates time zones", () => {
    expect(isValidTimeZone("America/Manaus")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
  });
});
