import { relations } from "drizzle-orm";
import {
  bigint,
  bigserial,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { boards } from "./boards";
import { users } from "./users";

/**
 * A routine: something done on set weekdays (a habit, a daily check-in),
 * tracked by day rather than as a card that gets finished once.
 */
export const routines = pgTable(
  "routine",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    boardId: bigint("boardId", { mode: "number" })
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    project: varchar("project", { length: 64 }),
    // Weekdays it runs on, 0 = Monday ... 6 = Sunday.
    weekdays: integer("weekdays").array().notNull(),
    // Optional time of day, HH:MM in the board's time zone.
    time: varchar("time", { length: 5 }),
    note: text("note"),
    index: integer("index").notNull().default(0),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    deletedAt: timestamp("deletedAt"),
  },
  (table) => [index("routine_board_id_idx").on(table.boardId)],
).enableRLS();

/** A day a routine was done (YYYY-MM-DD in the board's time zone). */
export const routineChecks = pgTable(
  "routine_check",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    routineId: bigint("routineId", { mode: "number" })
      .notNull()
      .references(() => routines.id, { onDelete: "cascade" }),
    date: varchar("date", { length: 10 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [unique("routine_check_day").on(table.routineId, table.date)],
).enableRLS();

export const routinesRelations = relations(routines, ({ one, many }) => ({
  board: one(boards, { fields: [routines.boardId], references: [boards.id] }),
  checks: many(routineChecks),
}));

export const routineChecksRelations = relations(routineChecks, ({ one }) => ({
  routine: one(routines, {
    fields: [routineChecks.routineId],
    references: [routines.id],
  }),
}));
