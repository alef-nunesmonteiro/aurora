import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { cardStatuses } from "@kan/db/schema";

const instant = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value));
const date = z.iso.date();

export const ScheduleCardSchema = z
  .object({
    startAt: instant.describe(
      "Start of the slot in ISO 8601, e.g. 2026-11-30T08:50:00-04:00 (Manaus).",
    ),
    endAt: instant.describe("End of the slot in ISO 8601."),
  })
  .refine((slot) => slot.endAt > slot.startAt, {
    message: "endAt must be after startAt",
    path: ["endAt"],
  })
  .refine(
    (slot) => slot.endAt.getTime() - slot.startAt.getTime() <= 86_400_000,
    { message: "A slot can't be longer than 24 hours", path: ["endAt"] },
  );

export class ScheduleCardDto extends createZodDto(ScheduleCardSchema) {}

const listRefSchema = z.object({ publicId: z.string(), name: z.string() });

export const ScheduleResponseSchema = z.object({
  startAt: z.iso.datetime().nullable(),
  endAt: z.iso.datetime().nullable(),
  title: z
    .string()
    .describe("The title, rewritten when it follows the method."),
  list: listRefSchema.describe("The list the card is in now."),
});

export class ScheduleResponseDto extends createZodDto(ScheduleResponseSchema) {}

export const DayAgendaQuerySchema = z.object({
  date: date
    .optional()
    .describe(
      "Day in YYYY-MM-DD, in the board's time zone. Defaults to today.",
    ),
});

export class DayAgendaQueryDto extends createZodDto(DayAgendaQuerySchema) {}

export const WeekAgendaQuerySchema = z.object({
  weekStart: date
    .optional()
    .describe("Monday of the week (YYYY-MM-DD). Defaults to the planned week."),
});

export class WeekAgendaQueryDto extends createZodDto(WeekAgendaQuerySchema) {}

const agendaCardSchema = z.object({
  publicId: z.string(),
  title: z.string(),
  status: z.enum(cardStatuses),
  isOngoing: z.boolean(),
  postponedCount: z.number().int(),
  startAt: z.iso.datetime().nullable(),
  endAt: z.iso.datetime().nullable(),
  startTime: z.string().nullable().describe("HH:MM in the board's time zone."),
  endTime: z.string().nullable(),
  list: z.object({ publicId: z.string(), name: z.string() }),
  labels: z.array(
    z.object({
      publicId: z.string(),
      name: z.string(),
      colourCode: z.string().nullable(),
    }),
  ),
});

const capacitySchema = z.object({
  cardCount: z.number().int(),
  scheduledMinutes: z.number().int(),
  busyMinutes: z.number().int(),
  longestFreeMinutes: z
    .number()
    .int()
    .describe("Longest free stretch between 07:00 and 22:00."),
  overlaps: z
    .array(z.array(z.string()).length(2))
    .describe("Pairs of card public IDs whose slots overlap."),
  warnings: z
    .array(z.enum(["too-many-cards", "overlap", "no-free-hour"]))
    .describe(
      "The method's checks: more than 6 cards, overlapping slots, no free hour between 07:00 and 22:00.",
    ),
});

export const DayAgendaSchema = z.object({
  date: z.string(),
  timezone: z.string(),
  dayList: listRefSchema
    .nullable()
    .describe("The day list for this date, if any."),
  scheduled: z.array(agendaCardSchema),
  unscheduled: z
    .array(agendaCardSchema)
    .describe("Cards in the day list without a slot yet."),
  capacity: capacitySchema,
  reviewTime: z.string().describe("Daily review time (HH:MM)."),
});

export class DayAgendaDto extends createZodDto(DayAgendaSchema) {}

export const WeekAgendaSchema = z.object({
  weekStart: z.string(),
  timezone: z.string(),
  days: z.array(DayAgendaSchema),
});

export class WeekAgendaDto extends createZodDto(WeekAgendaSchema) {}

export const InsightsQuerySchema = z.object({
  weeks: z.coerce
    .number()
    .int()
    .min(1)
    .max(26)
    .optional()
    .describe("How many weeks back to look, this one included. Defaults to 8."),
});

export class InsightsQueryDto extends createZodDto(InsightsQuerySchema) {}

export const InsightsSchema = z.object({
  timezone: z.string(),
  weeks: z.number().int(),
  from: z.string().describe("Monday of the first week (YYYY-MM-DD)."),
  totals: z.object({
    delivered: z.number().int(),
    postponed: z.number().int(),
    cancelled: z.number().int(),
    open: z.number().int().describe("Cards not done right now."),
  }),
  byProject: z.array(
    z.object({
      project: z
        .string()
        .describe("The [Project] title prefix, else the first label."),
      delivered: z.number().int(),
      open: z.number().int(),
      postponed: z.number().int(),
    }),
  ),
  byWeekday: z.array(
    z.object({
      weekday: z.number().int().describe("0 = Monday ... 6 = Sunday."),
      delivered: z.number().int(),
    }),
  ),
  byWeek: z.array(
    z.object({
      weekStart: z.string(),
      delivered: z.number().int(),
      plannedMinutes: z
        .number()
        .int()
        .describe("Time blocked out in the planner that week."),
      doneMinutes: z
        .number()
        .int()
        .describe("Of that time, what belonged to cards now done."),
    }),
  ),
  mostPostponed: z
    .array(
      z.object({
        publicId: z.string(),
        title: z.string(),
        project: z.string(),
        postponed: z.number().int(),
      }),
    )
    .describe("Up to five cards not done yet, most postponed first."),
  byDay: z
    .array(z.object({ date: z.string(), delivered: z.number().int() }))
    .describe("Every day of the range, oldest first."),
  routines: z.array(
    z.object({
      name: z.string(),
      project: z.string().nullable(),
      time: z
        .string()
        .nullable()
        .describe("The start time it's most often scheduled at, HH:MM."),
      occurrences: z.array(z.object({ date: z.string(), done: z.boolean() })),
      doneCount: z.number().int(),
      streak: z
        .number()
        .int()
        .describe("Most recent occurrences in a row that were done."),
    }),
  ),
});

export class InsightsDto extends createZodDto(InsightsSchema) {}

export const WeekReportQuerySchema = z.object({
  weekStart: date
    .optional()
    .describe("Monday of the week (YYYY-MM-DD). Defaults to this week."),
});

export class WeekReportQueryDto extends createZodDto(WeekReportQuerySchema) {}

const reportCardSchema = z.object({
  publicId: z.string(),
  title: z.string(),
  status: z.enum(cardStatuses),
  outcome: z
    .enum(["done", "scheduled", "postponed", "pending", "cancelled"])
    .describe(
      "Where the card stands: done; scheduled (open, with a time on the agenda); postponed (open, moved on at least once, no time yet); pending (open, no time yet); or cancelled.",
    ),
  day: date.nullable().describe("The week's day it was planned for, if any."),
  listName: z.string().nullable(),
  postponedCount: z.number().int(),
  postponements: z
    .array(
      z.object({
        at: z.iso.datetime(),
        from: z.string().nullable(),
        to: z.string().nullable(),
        reason: z.string().nullable(),
      }),
    )
    .describe("This week's postponements, oldest first."),
  cancelReason: z.string().nullable(),
});

export const WeekReportSchema = z.object({
  timezone: z.string(),
  weekStart: date,
  weekEnd: date,
  totals: z.object({
    planned: z.number().int(),
    done: z.number().int(),
    postponed: z.number().int(),
    scheduled: z
      .number()
      .int()
      .describe("Open cards with a time on the agenda."),
    pending: z.number().int(),
    cancelled: z.number().int(),
  }),
  days: z
    .array(
      z.object({
        date,
        planned: z.number().int(),
        done: z.number().int(),
      }),
    )
    .describe("Planned versus done, day by day, Monday first."),
  cards: z.array(reportCardSchema),
});

export class WeekReportDto extends createZodDto(WeekReportSchema) {}
