import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { cardStatuses } from "@kan/db/schema";

const listRefSchema = z.object({ publicId: z.string(), name: z.string() });

export const CompleteCardResponseSchema = z.object({
  status: z.enum(cardStatuses),
  list: listRefSchema.describe("The list the card is in now."),
});

export class CompleteCardResponseDto extends createZodDto(
  CompleteCardResponseSchema,
) {}

export const PostponeCardFields = z.object({
  listPublicId: z
    .string()
    .min(12)
    .optional()
    .describe(
      "Public ID of the list to postpone the card to: a day list or the backlog on week-mode boards. Get list IDs and kinds from get_board_week. Moving to the backlog takes the card's time slot away.",
    ),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
    .optional()
    .describe(
      "Day to postpone the card to (YYYY-MM-DD, today or later, board time zone). A card with a time slot keeps its time and length on that day (today at a time already gone: the next quarter hour, or no time if the day can't hold it), and moves to that day's list if the board has one. Give listPublicId, date, or both.",
    ),
  reason: z
    .string()
    .trim()
    .max(500)
    .optional()
    .describe(
      "Why the card is postponed, if said. Kept in its activity and shown in the week report.",
    ),
});

export const givesListOrDate = (input: {
  listPublicId?: string;
  date?: string;
}) => !!input.listPublicId || !!input.date;
export const postponeTargetMessage = {
  message: "Give a list or a date to postpone the card to",
};

export const PostponeCardSchema = PostponeCardFields.refine(
  givesListOrDate,
  postponeTargetMessage,
);

export class PostponeCardDto extends createZodDto(PostponeCardSchema) {}

export const PostponeCardResponseSchema = z.object({
  list: listRefSchema,
  postponedCount: z
    .number()
    .int()
    .describe("Times the card has been postponed, this one included."),
  startAt: z.iso
    .datetime()
    .nullable()
    .describe("The card's time slot now, or null."),
  endAt: z.iso.datetime().nullable(),
});

export class PostponeCardResponseDto extends createZodDto(
  PostponeCardResponseSchema,
) {}

export const CancelCardSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "Say why the card is cancelled")
    .max(500)
    .describe("Why the card is cancelled. Kept in the card's activity."),
});

export class CancelCardDto extends createZodDto(CancelCardSchema) {}

export const CancelCardResponseSchema = z.object({ success: z.boolean() });

export class CancelCardResponseDto extends createZodDto(
  CancelCardResponseSchema,
) {}
