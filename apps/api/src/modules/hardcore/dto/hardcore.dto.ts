import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { delayReasons, hardcoreTriggers } from "@kan/db/schema";

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("Day (YYYY-MM-DD) in the board's time zone.");

const triggerSchema = z
  .enum(hardcoreTriggers)
  .describe(
    "Why the app locked: behind (the day is late), yesterday (cards left undone yesterday) or evening (the day is ending with cards late).",
  );

const reasonSchema = z
  .enum(delayReasons)
  .describe(
    "ran_out_of_time, got_stuck, something_came_up, underestimated, tired or distracted.",
  );

export const HardcoreDayQuerySchema = z.object({
  date: date.optional().describe("Day to look at; today by default."),
});
export class HardcoreDayQueryDto extends createZodDto(HardcoreDayQuerySchema) {}

export const StartHardcoreSchema = z.object({
  trigger: triggerSchema,
  date: date.optional().describe("Day the lock is for; today by default."),
});
export class StartHardcoreDto extends createZodDto(StartHardcoreSchema) {}

export const DelayReasonsSchema = z.object({
  reasons: z
    .array(
      z.object({
        cardPublicId: z.string().length(12),
        reason: reasonSchema,
        note: z.string().max(500).nullable().optional(),
      }),
    )
    .min(1)
    .max(50)
    .describe("One reason per late card. Giving one again replaces it."),
});
export class DelayReasonsDto extends createZodDto(DelayReasonsSchema) {}

export const ReleaseHardcoreSchema = z.object({
  cardPublicId: z
    .string()
    .length(12)
    .optional()
    .describe(
      "The card that was delivered. It must be done. Leave it out only when no card is left open for today: then nothing is left to deliver and the app is released.",
    ),
});
export class ReleaseHardcoreDto extends createZodDto(ReleaseHardcoreSchema) {}

export const HardcoreWeekQuerySchema = z.object({
  weekStart: date
    .optional()
    .describe("Monday of the week; this week by default."),
});
export class HardcoreWeekQueryDto extends createZodDto(
  HardcoreWeekQuerySchema,
) {}

export const HardcoreSessionSchema = z.object({
  publicId: z.string(),
  date: z.string(),
  trigger: triggerSchema,
  startedAt: z.iso.datetime(),
  snoozedAt: z.iso.datetime().nullable(),
  snoozeEndsAt: z.iso
    .datetime()
    .nullable()
    .describe("When a snoozed lock comes back."),
  releasedAt: z.iso.datetime().nullable(),
  locked: z
    .boolean()
    .describe("Whether the app is locked by this session right now."),
  reasons: z.array(
    z.object({
      cardPublicId: z.string(),
      reason: reasonSchema,
      note: z.string().nullable(),
    }),
  ),
});
export class HardcoreSessionDto extends createZodDto(HardcoreSessionSchema) {}

export const HardcoreDaySchema = z.object({
  date: z.string(),
  sessions: z.array(HardcoreSessionSchema),
  locked: HardcoreSessionSchema.nullable().describe(
    "The session locking the app now, if any.",
  ),
  snoozeUsed: z
    .boolean()
    .describe("Whether the one snooze of the day was already used."),
  dayClosed: z.boolean().describe("Whether the day was closed."),
  yesterdayClosed: z
    .boolean()
    .describe("Whether the day before was closed: then it never locks."),
});
export class HardcoreDayDto extends createZodDto(HardcoreDaySchema) {}

const reasonCount = z.object({
  reason: reasonSchema,
  count: z.number().int(),
  previous: z.number().int().describe("The same count the week before."),
});

export const HardcoreWeekSchema = z.object({
  weekStart: z.string(),
  weekEnd: z.string(),
  locks: z.number().int().describe("Times the app locked this week."),
  previousLocks: z.number().int().describe("Times it locked the week before."),
  byTrigger: z.object({
    behind: z.number().int(),
    yesterday: z.number().int(),
    evening: z.number().int(),
  }),
  byWeekday: z
    .array(z.number().int())
    .length(7)
    .describe("Locks per day, Monday first."),
  byHour: z
    .array(z.object({ hour: z.number().int(), count: z.number().int() }))
    .describe("Locks per hour of the day they started, board time."),
  snoozes: z.number().int(),
  averageMinutesToRelease: z
    .number()
    .nullable()
    .describe("From lock to a delivered card, on average."),
  reasons: z.array(reasonCount).describe("Most given first."),
  cards: z
    .array(
      z.object({
        publicId: z.string(),
        title: z.string(),
        count: z.number().int().describe("Times it was late this week."),
        reasons: z.array(
          z.object({ reason: reasonSchema, count: z.number().int() }),
        ),
        hasChecklist: z.boolean(),
      }),
    )
    .describe("Cards late this week, most often first."),
  notes: z
    .array(
      z.object({
        date: z.string(),
        time: z.string().describe("HH:MM, board time."),
        reason: reasonSchema,
        note: z.string(),
        cardTitle: z.string(),
      }),
    )
    .describe("What was written, newest first."),
});
export class HardcoreWeekDto extends createZodDto(HardcoreWeekSchema) {}
