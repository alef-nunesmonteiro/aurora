import {
  bigint,
  bigserial,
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
 * One person's day on a board (YYYY-MM-DD in the board's time zone): when
 * they planned it and when they closed it. No row means neither happened.
 */
export const boardDays = pgTable(
  "board_day",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    boardId: bigint("boardId", { mode: "number" })
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    userId: uuid("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: varchar("date", { length: 10 }).notNull(),
    plannedAt: timestamp("plannedAt"),
    closedAt: timestamp("closedAt"),
    // The line written when closing the day, if any.
    note: text("note"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [
    unique("board_day_user_date").on(table.boardId, table.userId, table.date),
  ],
).enableRLS();
