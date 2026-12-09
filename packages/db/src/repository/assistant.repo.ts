import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  or,
} from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import type { AssistantMessageRole } from "@kan/db/schema";
import {
  assistantMessages,
  assistantThreads,
  boards,
  cardActivities,
  cards,
  lists,
} from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import { activeCard } from "./card.repo";

/** A user's threads in a workspace, most recently active first. */
export const listThreads = (
  db: dbClient,
  input: { userId: string; workspaceId: number; limit: number },
) =>
  db
    .select({
      publicId: assistantThreads.publicId,
      title: assistantThreads.title,
      createdAt: assistantThreads.createdAt,
      updatedAt: assistantThreads.updatedAt,
    })
    .from(assistantThreads)
    .where(
      and(
        eq(assistantThreads.userId, input.userId),
        eq(assistantThreads.workspaceId, input.workspaceId),
        isNull(assistantThreads.deletedAt),
      ),
    )
    .orderBy(desc(assistantThreads.updatedAt))
    .limit(input.limit);

export const createThread = async (
  db: dbClient,
  input: { userId: string; workspaceId: number; title: string },
) => {
  const [thread] = await db
    .insert(assistantThreads)
    .values({ publicId: generateUID(), ...input })
    .returning();
  if (!thread) throw new Error("Unable to create assistant thread");
  return thread;
};

/** A thread, only if it belongs to the user and isn't deleted. */
export const getThread = (
  db: dbClient,
  input: { publicId: string; userId: string },
) =>
  db.query.assistantThreads.findFirst({
    where: and(
      eq(assistantThreads.publicId, input.publicId),
      eq(assistantThreads.userId, input.userId),
      isNull(assistantThreads.deletedAt),
    ),
  });

export const touchThread = (
  db: dbClient,
  input: { threadId: number; title?: string },
) =>
  db
    .update(assistantThreads)
    .set({
      updatedAt: new Date(),
      ...(input.title && { title: input.title }),
    })
    .where(eq(assistantThreads.id, input.threadId));

export const softDeleteThread = (db: dbClient, threadId: number) =>
  db
    .update(assistantThreads)
    .set({ deletedAt: new Date() })
    .where(eq(assistantThreads.id, threadId));

export const listMessages = (db: dbClient, threadId: number) =>
  db
    .select({
      id: assistantMessages.id,
      publicId: assistantMessages.publicId,
      role: assistantMessages.role,
      parts: assistantMessages.parts,
      createdAt: assistantMessages.createdAt,
    })
    .from(assistantMessages)
    .where(eq(assistantMessages.threadId, threadId))
    .orderBy(asc(assistantMessages.createdAt), asc(assistantMessages.id));

export const createMessage = async (
  db: dbClient,
  input: { threadId: number; role: AssistantMessageRole; parts: unknown[] },
) => {
  const [message] = await db
    .insert(assistantMessages)
    .values({ publicId: generateUID(), ...input })
    .returning();
  if (!message) throw new Error("Unable to create assistant message");
  return message;
};

export const updateMessageParts = (
  db: dbClient,
  input: { messageId: number; parts: unknown[] },
) =>
  db
    .update(assistantMessages)
    .set({ parts: input.parts })
    .where(eq(assistantMessages.id, input.messageId));

/**
 * What the delivery stats are built from: the cards of the given boards
 * (archived too, finished cards often get archived) with their first label
 * and board name, and every time one was marked done since `from`.
 */
export const getDeliveryData = async (
  db: dbClient,
  input: { boardIds: number[]; from: Date },
) => {
  if (!input.boardIds.length) return { cards: [], events: [] };
  const rows = await db
    .select({
      id: cards.id,
      title: cards.title,
      status: cards.status,
      boardName: boards.name,
    })
    .from(cards)
    .innerJoin(lists, eq(cards.listId, lists.id))
    .innerJoin(boards, eq(lists.boardId, boards.id))
    .where(
      and(inArray(lists.boardId, input.boardIds), isNull(cards.deletedAt)),
    );

  const ids = rows.map((card) => card.id);
  const labelRows = ids.length
    ? await db.query.cardsToLabels.findMany({
        columns: { cardId: true },
        with: { label: { columns: { name: true } } },
        where: (table) => inArray(table.cardId, ids),
      })
    : [];
  const firstLabel = new Map<number, string>();
  for (const row of labelRows)
    if (!firstLabel.has(row.cardId)) firstLabel.set(row.cardId, row.label.name);

  const events = ids.length
    ? await db
        .select({
          cardId: cardActivities.cardId,
          createdAt: cardActivities.createdAt,
        })
        .from(cardActivities)
        .where(
          and(
            inArray(cardActivities.cardId, ids),
            gte(cardActivities.createdAt, input.from),
            eq(cardActivities.type, "card.updated.status"),
            eq(cardActivities.toStatus, "done"),
          ),
        )
    : [];

  return {
    cards: rows.map((card) => ({
      ...card,
      firstLabel: firstLabel.get(card.id) ?? null,
    })),
    events,
  };
};

/** A card's slot and list, to put it back when a move is undone. */
export const getCardPlacement = (db: dbClient, cardPublicId: string) =>
  db
    .select({
      startAt: cards.startAt,
      endAt: cards.endAt,
      listPublicId: lists.publicId,
    })
    .from(cards)
    .innerJoin(lists, eq(cards.listId, lists.id))
    .where(and(eq(cards.publicId, cardPublicId), isNull(cards.deletedAt)))
    .then((rows) => rows[0]);

/**
 * A board's open cards that are late: due, or given a slot, before `before`
 * (the start of today in the board's time zone) and still not done.
 */
export const getOverdueCards = (
  db: dbClient,
  input: { boardId: number; before: Date; limit: number },
) =>
  db
    .select({
      publicId: cards.publicId,
      title: cards.title,
      status: cards.status,
      dueDate: cards.dueDate,
      startAt: cards.startAt,
      endAt: cards.endAt,
      listName: lists.name,
    })
    .from(cards)
    .innerJoin(lists, eq(cards.listId, lists.id))
    .where(
      and(
        eq(lists.boardId, input.boardId),
        isNull(lists.deletedAt),
        activeCard,
        ne(cards.status, "done"),
        or(lt(cards.dueDate, input.before), lt(cards.startAt, input.before)),
      ),
    )
    .orderBy(asc(cards.dueDate), asc(cards.startAt))
    .limit(input.limit);

/** A board's open cards (not done, not archived), for duplicate checks. */
export const getOpenCards = (
  db: dbClient,
  input: { boardId: number; limit: number },
) =>
  db
    .select({
      publicId: cards.publicId,
      title: cards.title,
      status: cards.status,
      listName: lists.name,
      createdAt: cards.createdAt,
    })
    .from(cards)
    .innerJoin(lists, eq(cards.listId, lists.id))
    .where(
      and(
        eq(lists.boardId, input.boardId),
        isNull(lists.deletedAt),
        activeCard,
        ne(cards.status, "done"),
      ),
    )
    .orderBy(asc(cards.createdAt))
    .limit(input.limit);

/** A thread's new name, without moving it up the list. */
export const renameThread = (
  db: dbClient,
  input: { threadId: number; title: string },
) =>
  db
    .update(assistantThreads)
    .set({ title: input.title })
    .where(eq(assistantThreads.id, input.threadId));
