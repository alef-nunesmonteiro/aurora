import { describe, expect, it } from "vitest";

import {
  analyseDay,
  getZonedDayRange,
  getZonedTime,
  rescheduleTitle,
  zonedDateTimeToUtc,
} from "./agenda";

const TZ = "America/Manaus"; // UTC-4

const at = (date: string, time: string) => zonedDateTimeToUtc(date, time, TZ);
const block = (id: string, start: string, end: string) => ({
  id,
  startAt: at("2026-11-30", start),
  endAt: at("2026-11-30", end),
});

describe("zoned times", () => {
  it("converts a Manaus wall clock to UTC and back", () => {
    const instant = zonedDateTimeToUtc("2026-11-30", "08:50", TZ);
    expect(instant.toISOString()).toBe("2026-11-30T12:50:00.000Z");
    expect(getZonedTime(instant, TZ)).toBe("08:50");
  });

  it("handles zones with daylight saving time", () => {
    // São Paulo has no DST now; New York does: 1 Jul is EDT (UTC-4).
    expect(
      zonedDateTimeToUtc(
        "2026-07-01",
        "09:00",
        "America/New_York",
      ).toISOString(),
    ).toBe("2026-07-01T13:00:00.000Z");
    expect(
      zonedDateTimeToUtc(
        "2026-12-01",
        "09:00",
        "America/New_York",
      ).toISOString(),
    ).toBe("2026-12-01T14:00:00.000Z");
  });

  it("returns a day's range in the zone", () => {
    const range = getZonedDayRange("2026-11-30", TZ);
    expect(range.start.toISOString()).toBe("2026-11-30T04:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-12-01T04:00:00.000Z");
  });
});

describe("rescheduleTitle", () => {
  const slot = { date: "2026-11-30", startTime: "09:00", endTime: "10:00" };

  it("rewrites the day and time of a method title", () => {
    expect(
      rescheduleTitle(
        "[Escola] Dom 29/11 10:50–11:50 · Revisar a ementa · entrega 29/11",
        slot,
      ),
    ).toBe("[Escola] Seg 30/11 09:00–10:00 · Revisar a ementa · entrega 29/11");
  });

  it("adds the time when the title only has the day", () => {
    expect(rescheduleTitle("[PDI] Dom 29/11 · Fichamento", slot)).toBe(
      "[PDI] Seg 30/11 09:00–10:00 · Fichamento",
    );
  });

  it("works without the project tag", () => {
    expect(rescheduleTitle("Sáb 05/12 15:00 · Óticas", slot)).toBe(
      "Seg 30/11 09:00–10:00 · Óticas",
    );
  });

  it("leaves other titles alone", () => {
    expect(rescheduleTitle("[Falcon] Em andamento · Apostila", slot)).toBe(
      "[Falcon] Em andamento · Apostila",
    );
    expect(rescheduleTitle("Revisar MR", slot)).toBe("Revisar MR");
  });
});

describe("analyseDay", () => {
  it("finds overlaps", () => {
    const result = analyseDay(
      [
        block("a", "08:00", "09:30"),
        block("b", "09:00", "10:00"),
        block("c", "10:00", "11:00"),
      ],
      { date: "2026-11-30", timeZone: TZ, cardCount: 3 },
    );
    expect(result.overlaps).toEqual([["a", "b"]]);
    expect(result.warnings).toContain("overlap");
    expect(result.scheduledMinutes).toBe(210);
  });

  it("warns about more than six cards", () => {
    const result = analyseDay([], {
      date: "2026-11-30",
      timeZone: TZ,
      cardCount: 7,
    });
    expect(result.warnings).toEqual(["too-many-cards"]);
    expect(result.longestFreeMinutes).toBe(15 * 60);
  });

  it("warns when there's no free hour between 07:00 and 22:00", () => {
    const blocks = [];
    for (let hour = 7; hour < 22; hour++) {
      const start = `${String(hour).padStart(2, "0")}:00`;
      const end = `${String(hour).padStart(2, "0")}:50`;
      blocks.push(block(`b${hour}`, start, end));
    }
    const result = analyseDay(blocks, {
      date: "2026-11-30",
      timeZone: TZ,
      cardCount: 6,
    });
    expect(result.longestFreeMinutes).toBe(10);
    expect(result.warnings).toEqual(["no-free-hour"]);
  });

  it("is happy with a reasonable day", () => {
    const result = analyseDay(
      [block("a", "08:00", "09:00"), block("b", "14:00", "15:30")],
      { date: "2026-11-30", timeZone: TZ, cardCount: 4 },
    );
    expect(result.warnings).toEqual([]);
  });
});
