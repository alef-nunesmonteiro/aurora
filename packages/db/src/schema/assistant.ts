import { relations } from "drizzle-orm";
import {
  bigint,
  bigserial,
  index,
  jsonb,
  pgEnum,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./users";
import { workspaces } from "./workspaces";

export const assistantMessageRoles = ["user", "assistant", "tool"] as const;
export type AssistantMessageRole = (typeof assistantMessageRoles)[number];
export const assistantMessageRoleEnum = pgEnum(
  "assistant_message_role",
  assistantMessageRoles,
);

/** A conversation with the in-app assistant, private to its user. */
export const assistantThreads = pgTable(
  "assistant_thread",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    userId: uuid("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: bigint("workspaceId", { mode: "number" })
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 255 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
    deletedAt: timestamp("deletedAt"),
  },
  (table) => [
    index("assistant_thread_user_workspace_idx").on(
      table.userId,
      table.workspaceId,
    ),
  ],
).enableRLS();

/**
 * One turn in a thread. `parts` holds what was said and done: text, tool
 * steps, and proposals waiting for the user's confirmation.
 */
export const assistantMessages = pgTable(
  "assistant_message",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    threadId: bigint("threadId", { mode: "number" })
      .notNull()
      .references(() => assistantThreads.id, { onDelete: "cascade" }),
    role: assistantMessageRoleEnum("role").notNull(),
    parts: jsonb("parts").notNull().default([]),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [index("assistant_message_thread_idx").on(table.threadId)],
).enableRLS();

export const assistantThreadsRelations = relations(
  assistantThreads,
  ({ many }) => ({ messages: many(assistantMessages) }),
);

export const assistantMessagesRelations = relations(
  assistantMessages,
  ({ one }) => ({
    thread: one(assistantThreads, {
      fields: [assistantMessages.threadId],
      references: [assistantThreads.id],
    }),
  }),
);
