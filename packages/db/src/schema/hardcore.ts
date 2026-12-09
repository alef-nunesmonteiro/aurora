import { relations } from "drizzle-orm";
import {
  bigint,
  bigserial,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { boards } from "./boards";
import { cards } from "./cards";
import { users } from "./users";

/**
 * Why Hardcore Mode locked the app: the day fell behind, yesterday left
 * cards undone, or the day is ending with cards still late.
 */
export const hardcoreTriggers = ["behind", "yesterday", "evening"] as const;
export type HardcoreTrigger = (typeof hardcoreTriggers)[number];
export const hardcoreTriggerEnum = pgEnum("hardcore_trigger", hardcoreTriggers);

/** The reasons a person can give for a late card. */
export const delayReasons = [
  "ran_out_of_time",
  "got_stuck",
  "something_came_up",
  "underestimated",
  "tired",
  "distracted",
] as const;
export type DelayReason = (typeof delayReasons)[number];
export const delayReasonEnum = pgEnum("delay_reason", delayReasons);

/**
 * One time Hardcore Mode locked the app for a person on a board's day
 * (YYYY-MM-DD in the board's time zone). It ends when a card is done.
 */
export const hardcoreSessions = pgTable(
  "hardcore_session",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    boardId: bigint("boardId", { mode: "number" })
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    userId: uuid("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: varchar("date", { length: 10 }).notNull(),
    trigger: hardcoreTriggerEnum("trigger").notNull(),
    startedAt: timestamp("startedAt").defaultNow().notNull(),
    // "Estou numa reunião": the lock comes back 30 minutes later.
    snoozedAt: timestamp("snoozedAt"),
    releasedAt: timestamp("releasedAt"),
    // The card whose delivery released the app.
    releasedByCardId: bigint("releasedByCardId", {
      mode: "number",
    }).references(() => cards.id, { onDelete: "set null" }),
  },
  (table) => [
    unique("hardcore_session_day_trigger").on(
      table.boardId,
      table.userId,
      table.date,
      table.trigger,
    ),
  ],
).enableRLS();

/** The reason given for one late card while the app was locked. */
export const hardcoreDelayReasons = pgTable(
  "hardcore_delay_reason",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    sessionId: bigint("sessionId", { mode: "number" })
      .notNull()
      .references(() => hardcoreSessions.id, { onDelete: "cascade" }),
    cardId: bigint("cardId", { mode: "number" })
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    reason: delayReasonEnum("reason").notNull(),
    note: text("note"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [
    unique("hardcore_delay_reason_card").on(table.sessionId, table.cardId),
    index("hardcore_delay_reason_card_idx").on(table.cardId),
  ],
).enableRLS();

export const hardcoreSessionsRelations = relations(
  hardcoreSessions,
  ({ one, many }) => ({
    board: one(boards, {
      fields: [hardcoreSessions.boardId],
      references: [boards.id],
    }),
    reasons: many(hardcoreDelayReasons),
  }),
);

export const hardcoreDelayReasonsRelations = relations(
  hardcoreDelayReasons,
  ({ one }) => ({
    session: one(hardcoreSessions, {
      fields: [hardcoreDelayReasons.sessionId],
      references: [hardcoreSessions.id],
    }),
    card: one(cards, {
      fields: [hardcoreDelayReasons.cardId],
      references: [cards.id],
    }),
  }),
);
