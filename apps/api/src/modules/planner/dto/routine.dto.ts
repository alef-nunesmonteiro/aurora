import { createZodDto } from "nestjs-zod";
import { z } from "zod";

const weekdays = z
  .array(z.number().int().min(0).max(6))
  .min(1)
  .max(7)
  .describe("Weekdays it runs on: 0 = Monday ... 6 = Sunday.");
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .nullable()
  .describe("Time of day, HH:MM in the board's time zone.");

export const CreateRoutineSchema = z.object({
  name: z.string().min(1).max(255).describe("What gets done."),
  project: z.string().max(64).nullable().optional(),
  weekdays,
  time: time.optional(),
  note: z.string().max(2000).nullable().optional(),
});

export class CreateRoutineDto extends createZodDto(CreateRoutineSchema) {}

export const UpdateRoutineSchema = CreateRoutineSchema.partial();

export class UpdateRoutineDto extends createZodDto(UpdateRoutineSchema) {}

export const RoutineOrderSchema = z.object({
  publicIds: z
    .array(z.string().length(12))
    .max(200)
    .describe("The board's routines in their new order."),
});

export class RoutineOrderDto extends createZodDto(RoutineOrderSchema) {}

export const RoutineCheckSchema = z.object({
  done: z.boolean().describe("Whether the routine was done that day."),
});

export class RoutineCheckDto extends createZodDto(RoutineCheckSchema) {}

const routineSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  project: z.string().nullable(),
  weekdays: z.array(z.number().int()),
  time: z.string().nullable(),
  note: z.string().nullable(),
  checks: z
    .array(z.string())
    .describe("Days done (YYYY-MM-DD) in the last twelve weeks."),
  startsOn: z
    .string()
    .describe(
      "First day the routine counts (YYYY-MM-DD): the day it was created, or its oldest check.",
    ),
  isDueToday: z.boolean(),
  isDoneToday: z.boolean(),
  streak: z
    .number()
    .int()
    .describe("Scheduled days done in a row, counting back from today."),
  rate: z
    .number()
    .describe("Share of scheduled days done in the last four weeks, 0-1."),
  occurrences: z
    .number()
    .int()
    .describe(
      "How many of its last twelve scheduled days count (today only once done).",
    ),
  missed: z.number().int().describe("Of those, the days it wasn't done."),
  isNeglected: z
    .boolean()
    .describe(
      "Due today and missed on most of its recent days: worth asking whether it still makes sense.",
    ),
  suggestedWeekdays: z
    .array(z.number().int())
    .nullable()
    .describe(
      "The weekdays it actually gets done on (0 = Monday), when that's fewer than it's set to; else null.",
    ),
});

export const RoutineSchema = routineSchema;

export class RoutineDto extends createZodDto(RoutineSchema) {}

export const RoutineListSchema = z.object({
  today: z.string(),
  timezone: z.string(),
  routines: z.array(routineSchema),
  days: z
    .array(
      z.object({
        date: z.string(),
        due: z
          .number()
          .int()
          .describe("Routines scheduled that day; 0 for a day still to come."),
        done: z.number().int().describe("Of those, how many were done."),
      }),
    )
    .describe("The last twelve weeks, Monday to Sunday, oldest first."),
  dayStreak: z.object({
    count: z
      .number()
      .int()
      .describe(
        "Days in a row with the whole routine done; days with nothing due don't break it, nor does today until it ends.",
      ),
    best: z
      .number()
      .int()
      .describe("The longest such run in the last twelve weeks."),
  }),
});

export class RoutineListDto extends createZodDto(RoutineListSchema) {}

export const RoutineSuccessSchema = z.object({ success: z.boolean() });

export class RoutineSuccessDto extends createZodDto(RoutineSuccessSchema) {}
