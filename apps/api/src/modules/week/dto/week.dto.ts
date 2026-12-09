import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { listKinds } from "@kan/db/schema";
import { isValidTimeZone, isValidTitlePattern } from "@kan/shared/utils";

const listKindSchema = z
  .enum(listKinds)
  .describe(
    "List role in the week: normal, inbox (unplanned cards), day (one weekday), waiting, backlog or done.",
  );

const weekdaySchema = z.number().int().min(1).max(7);

export const BoardWeekSchema = z.object({
  weekMode: z.boolean(),
  timezone: z.string(),
  titlePattern: z
    .string()
    .nullable()
    .describe("Regular expression card titles must match, or null."),
  titlePatternHint: z
    .string()
    .nullable()
    .describe("The title pattern in words, shown to people."),
  today: z.string().describe("Today's date in the board time zone."),
  weekStart: z
    .string()
    .describe("Monday of the week the day lists should show (YYYY-MM-DD)."),
  lists: z.array(
    z.object({
      publicId: z.string(),
      name: z.string(),
      index: z.number(),
      kind: listKindSchema,
      date: z.string().nullable(),
      weekday: weekdaySchema
        .nullable()
        .describe("ISO weekday of a day list: 1 = Monday … 7 = Sunday."),
    }),
  ),
});

export class BoardWeekDto extends createZodDto(BoardWeekSchema) {}

export const ConfigureWeekSchema = z.object({
  weekMode: z
    .boolean()
    .optional()
    .describe("Turn the week planner and the Sunday 20:00 rollover on or off."),
  timezone: z
    .string()
    .refine(isValidTimeZone, "Unknown time zone")
    .optional()
    .describe("IANA time zone for the board, e.g. America/Manaus."),
  titlePattern: z
    .string()
    .trim()
    .refine(isValidTitlePattern, "Not a valid regular expression")
    .nullable()
    .optional()
    .transform((value) => (value === "" ? null : value))
    .describe(
      "Regular expression every card title on this board must match (JavaScript syntax, e.g. one that requires a leading [Project] tag). null or empty turns the check off.",
    ),
  titlePatternHint: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .optional()
    .transform((value) => (value === "" ? null : value))
    .describe(
      "The pattern in words, shown as a hint and in errors, e.g. '[Projeto] Ddd DD/MM HH:MM · ID Nome · entrega DD/MM'.",
    ),
  lists: z
    .array(
      z
        .object({
          listPublicId: z.string().min(12).describe("Public ID of the list."),
          kind: listKindSchema,
          weekday: weekdaySchema
            .optional()
            .describe(
              "ISO weekday for a day list (1 = Monday … 7 = Sunday). Required when kind is day.",
            ),
        })
        .refine((list) => list.kind !== "day" || list.weekday !== undefined, {
          message: "Day lists need a weekday",
          path: ["weekday"],
        }),
    )
    .optional()
    .describe(
      "Lists to set the kind of. Lists left out keep their current kind.",
    ),
});

export class ConfigureWeekDto extends createZodDto(ConfigureWeekSchema) {}

export const RolloverResponseSchema = z.object({
  rolledOver: z
    .boolean()
    .describe("False when the day lists already show this week."),
  weekStart: z.string(),
  movedToDone: z.number().int(),
  movedToInbox: z.number().int(),
  keptOngoing: z
    .number()
    .int()
    .describe("Ongoing cards that stayed on their weekday for next week."),
});

export class RolloverResponseDto extends createZodDto(RolloverResponseSchema) {}

export const LeftBehindResponseSchema = z.object({
  today: z.string().describe("Today's date in the board time zone."),
  parkAfterDays: z
    .number()
    .int()
    .describe(
      "Cards left behind longer than this go to the backlog on their own.",
    ),
  cards: z.array(
    z.object({
      publicId: z.string(),
      title: z.string(),
      status: z.string(),
      postponedCount: z.number().int(),
      startAt: z.iso.datetime().nullable(),
      endAt: z.iso.datetime().nullable(),
      dueDate: z.iso.datetime().nullable(),
      listPublicId: z.string(),
      listName: z.string(),
      plannedDay: z
        .string()
        .describe(
          "The day it was planned for: its slot's day, else its day list's date.",
        ),
      daysAgo: z.number().int().describe("Days since the planned day."),
    }),
  ),
});

export class LeftBehindResponseDto extends createZodDto(
  LeftBehindResponseSchema,
) {}

const dayDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .describe("Day in YYYY-MM-DD, in the board's time zone. Defaults to today.");

export const DayQuerySchema = z.object({ date: dayDate.optional() });
export class DayQueryDto extends createZodDto(DayQuerySchema) {}

export const BoardDaySchema = z.object({
  date: z.string().describe("The day, YYYY-MM-DD in the board's time zone."),
  plannedAt: z.iso
    .datetime()
    .nullable()
    .describe("When the day was planned (Começar o dia), or null."),
  closedAt: z.iso
    .datetime()
    .nullable()
    .describe("When the day was closed (Encerrar o dia), or null."),
  note: z
    .string()
    .nullable()
    .describe("The line written when closing the day, or null."),
});

export const CloseDaySchema = z.object({
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .describe("One line about the day, if any."),
});
export class CloseDayDto extends createZodDto(CloseDaySchema) {}

export class BoardDayDto extends createZodDto(BoardDaySchema) {}

export const DayStreakQuerySchema = z.object({
  weeks: z.coerce
    .number()
    .int()
    .min(1)
    .max(52)
    .optional()
    .describe("How many weeks back to look, 12 by default."),
});
export class DayStreakQueryDto extends createZodDto(DayStreakQuerySchema) {}

export const DayStreakSchema = z.object({
  today: z.string().describe("Today's date in the board time zone."),
  current: z
    .number()
    .int()
    .describe(
      "Days in a row closed with 'Encerrar o dia'. Days with nothing planned are skipped; one missed day doesn't break it, two in a row do; today counts once closed.",
    ),
  best: z.number().int().describe("The longest run in the weeks looked at."),
  todayCounts: z
    .boolean()
    .describe("Today has something planned, so it counts for the streak."),
  todayClosed: z.boolean(),
  days: z.array(
    z.object({
      date: z.string(),
      counts: z
        .boolean()
        .describe("The day had something planned (or was planned or closed)."),
      closed: z.boolean(),
    }),
  ),
});
export class DayStreakDto extends createZodDto(DayStreakSchema) {}
