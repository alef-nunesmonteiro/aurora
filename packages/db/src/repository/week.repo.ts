import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  max,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import type { ListKind } from "@kan/db/schema";
import {
  boardDays,
  boards,
  cardActivities,
  cards,
  lists,
} from "@kan/db/schema";
import {
  formatDayListName,
  generateUID,
  getIsoWeekday,
  getWeekdayDate,
} from "@kan/shared/utils";

import { activeCard } from "./card.repo";

export const getBoardWeek = (db: dbClient, boardPublicId: string) =>
  db.query.boards.findFirst({
    columns: {
      id: true,
      publicId: true,
      workspaceId: true,
      createdBy: true,
      type: true,
      visibility: true,
      weekMode: true,
      timezone: true,
      titlePattern: true,
      titlePatternHint: true,
    },
    with: {
      lists: {
        columns: {
          id: true,
          publicId: true,
          name: true,
          index: true,
          kind: true,
          date: true,
        },
        where: isNull(lists.deletedAt),
        orderBy: asc(lists.index),
      },
    },
    where: and(eq(boards.publicId, boardPublicId), isNull(boards.deletedAt)),
  });

export const configureWeek = async (
  db: dbClient,
  input: {
    boardId: number;
    weekMode?: boolean;
    timezone?: string;
    titlePattern?: string | null;
    titlePatternHint?: string | null;
    lists: { id: number; kind: ListKind; date: string | null; name?: string }[];
  },
) => {
  await db.transaction(async (tx) => {
    if (
      input.weekMode !== undefined ||
      input.timezone !== undefined ||
      input.titlePattern !== undefined ||
      input.titlePatternHint !== undefined
    )
      await tx
        .update(boards)
        .set({
          weekMode: input.weekMode,
          timezone: input.timezone,
          titlePattern: input.titlePattern,
          titlePatternHint: input.titlePatternHint,
          updatedAt: new Date(),
        })
        .where(eq(boards.id, input.boardId));

    for (const list of input.lists)
      await tx
        .update(lists)
        .set({
          kind: list.kind,
          date: list.date,
          name: list.name,
          updatedAt: new Date(),
        })
        .where(and(eq(lists.id, list.id), eq(lists.boardId, input.boardId)));
  });
};

export const getWeekModeBoards = (db: dbClient) =>
  db.query.boards.findMany({
    columns: { id: true, publicId: true, timezone: true },
    where: and(
      eq(boards.weekMode, true),
      eq(boards.isArchived, false),
      eq(boards.type, "regular"),
      isNull(boards.deletedAt),
    ),
  });

export class RolloverConfigError extends Error {
  constructor(public readonly missing: ("inbox" | "done")[]) {
    super(`Board has no ${missing.join(" or ")} list`);
  }
}

export interface RolloverResult {
  rolledOver: boolean;
  movedToDone: number;
  movedToInbox: number;
  keptOngoing: number;
}

/**
 * Turns the week over: day lists dated before `weekStart` move their cards out
 * (done ones to the done list, the rest to the inbox) and take the date of the
 * same weekday in the week starting `weekStart`. Running it again for the same
 * week does nothing, and the board row lock keeps two runs from overlapping.
 */
export const rollover = async (
  db: dbClient,
  input: { boardId: number; weekStart: string; userId: string | null },
): Promise<RolloverResult> =>
  db.transaction(async (tx) => {
    await tx
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.id, input.boardId))
      .for("update");

    const staleDayLists = await tx
      .select({ id: lists.id, date: lists.date })
      .from(lists)
      .where(
        and(
          eq(lists.boardId, input.boardId),
          eq(lists.kind, "day"),
          lt(lists.date, input.weekStart),
          isNull(lists.deletedAt),
        ),
      );

    if (!staleDayLists.length)
      return {
        rolledOver: false,
        movedToDone: 0,
        movedToInbox: 0,
        keptOngoing: 0,
      };

    const staleIds = staleDayLists.map((list) => list.id);
    const cardsToMove = await tx
      .select({
        id: cards.id,
        listId: cards.listId,
        status: cards.status,
        isOngoing: cards.isOngoing,
      })
      .from(cards)
      .innerJoin(lists, eq(lists.id, cards.listId))
      .where(and(inArray(cards.listId, staleIds), activeCard))
      .orderBy(asc(lists.index), asc(cards.index));

    const targets = await tx
      .select({ id: lists.id, kind: lists.kind })
      .from(lists)
      .where(
        and(
          eq(lists.boardId, input.boardId),
          inArray(lists.kind, ["inbox", "done"]),
          isNull(lists.deletedAt),
        ),
      )
      .orderBy(asc(lists.index));
    const inboxId = targets.find((list) => list.kind === "inbox")?.id;
    const doneId = targets.find((list) => list.kind === "done")?.id;

    // Ongoing cards that aren't done stay in their list, which becomes the
    // same weekday next week.
    const toDone = cardsToMove.filter((card) => card.status === "done");
    const toInbox = cardsToMove.filter(
      (card) => card.status !== "done" && !card.isOngoing,
    );

    const missing: ("inbox" | "done")[] = [];
    if (toInbox.length && !inboxId) missing.push("inbox");
    if (toDone.length && !doneId) missing.push("done");
    if (missing.length) throw new RolloverConfigError(missing);

    const moveTo = async (targetListId: number, moving: typeof cardsToMove) => {
      if (!moving.length) return;

      const [last] = await tx
        .select({ index: max(cards.index) })
        .from(cards)
        .where(and(eq(cards.listId, targetListId), activeCard));
      let nextIndex = (last?.index ?? -1) + 1;

      for (const card of moving)
        await tx
          .update(cards)
          .set({
            listId: targetListId,
            index: nextIndex++,
            updatedAt: new Date(),
          })
          .where(eq(cards.id, card.id));

      await tx.insert(cardActivities).values(
        moving.map((card) => ({
          publicId: generateUID(),
          type: "card.updated.list" as const,
          cardId: card.id,
          fromListId: card.listId,
          toListId: targetListId,
          createdBy: input.userId,
        })),
      );
    };

    if (doneId) await moveTo(doneId, toDone);
    if (inboxId) await moveTo(inboxId, toInbox);

    for (const list of staleDayLists) {
      if (!list.date) continue;
      const date = getWeekdayDate(input.weekStart, getIsoWeekday(list.date));
      await tx
        .update(lists)
        .set({ date, name: formatDayListName(date), updatedAt: new Date() })
        .where(eq(lists.id, list.id));
    }

    return {
      rolledOver: true,
      movedToDone: toDone.length,
      movedToInbox: toInbox.length,
      keptOngoing: cardsToMove.length - toDone.length - toInbox.length,
    };
  });

/**
 * The open cards whose planned day may have passed: a slot that started
 * before `before`, or a day list dated before `today`. Ongoing cards and the
 * backlog, waiting and done lists are left out; nothing here moves a card.
 */
export const getLeftBehindCandidates = (
  db: dbClient,
  input: { boardId: number; today: string; before: Date },
) =>
  db
    .select({
      id: cards.id,
      publicId: cards.publicId,
      title: cards.title,
      status: cards.status,
      postponedCount: cards.postponedCount,
      startAt: cards.startAt,
      endAt: cards.endAt,
      dueDate: cards.dueDate,
      listPublicId: lists.publicId,
      listName: lists.name,
      listKind: lists.kind,
      listDate: lists.date,
    })
    .from(cards)
    .innerJoin(lists, eq(lists.id, cards.listId))
    .where(
      and(
        eq(lists.boardId, input.boardId),
        isNull(lists.deletedAt),
        notInArray(lists.kind, ["backlog", "waiting", "done"]),
        activeCard,
        ne(cards.status, "done"),
        eq(cards.isOngoing, false),
        or(
          lt(cards.startAt, input.before),
          and(eq(lists.kind, "day"), lt(lists.date, input.today)),
        ),
      ),
    )
    .orderBy(asc(cards.startAt), asc(cards.index));

/** Regular boards in use with a backlog list, and that list (the first). */
export const getBoardsWithBacklog = async (db: dbClient) => {
  const rows = await db
    .select({
      id: boards.id,
      publicId: boards.publicId,
      timezone: boards.timezone,
      backlogListId: lists.id,
    })
    .from(boards)
    .innerJoin(lists, eq(lists.boardId, boards.id))
    .where(
      and(
        eq(lists.kind, "backlog"),
        isNull(lists.deletedAt),
        eq(boards.isArchived, false),
        eq(boards.type, "regular"),
        isNull(boards.deletedAt),
      ),
    )
    .orderBy(asc(boards.id), asc(lists.index));

  const byBoard = new Map<number, (typeof rows)[number]>();
  for (const row of rows) if (!byBoard.has(row.id)) byBoard.set(row.id, row);
  return [...byBoard.values()];
};

/**
 * Moves cards to the top of a backlog list, in the order given, and takes
 * their slot away: a card in the backlog waits to be planned again.
 */
export const parkInBacklog = async (
  db: dbClient,
  input: { cardIds: number[]; backlogListId: number; userId: string | null },
): Promise<number> => {
  if (!input.cardIds.length) return 0;

  return db.transaction(async (tx) => {
    const moving = await tx
      .select({ id: cards.id, listId: cards.listId })
      .from(cards)
      .where(and(inArray(cards.id, input.cardIds), activeCard));
    if (!moving.length) return 0;
    const order = new Map(input.cardIds.map((id, i) => [id, i]));
    moving.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

    // Room at the top of the backlog.
    await tx
      .update(cards)
      .set({ index: sql`${cards.index} + ${moving.length}` })
      .where(and(eq(cards.listId, input.backlogListId), activeCard));

    let index = 0;
    for (const card of moving)
      await tx
        .update(cards)
        .set({
          listId: input.backlogListId,
          index: index++,
          startAt: null,
          endAt: null,
          updatedAt: new Date(),
        })
        .where(eq(cards.id, card.id));

    await tx.insert(cardActivities).values(
      moving.map((card) => ({
        publicId: generateUID(),
        type: "card.updated.list" as const,
        cardId: card.id,
        fromListId: card.listId,
        toListId: input.backlogListId,
        createdBy: input.userId,
      })),
    );

    return moving.length;
  });
};

/** One person's day on a board: when they planned and closed it, if ever. */
export const getBoardDay = (
  db: dbClient,
  input: { boardId: number; userId: string; date: string },
) =>
  db.query.boardDays.findFirst({
    columns: { date: true, plannedAt: true, closedAt: true, note: true },
    where: and(
      eq(boardDays.boardId, input.boardId),
      eq(boardDays.userId, input.userId),
      eq(boardDays.date, input.date),
    ),
  });

/** Marks the day planned now; planning it again keeps the first time. */
export const markDayPlanned = async (
  db: dbClient,
  input: { boardId: number; userId: string; date: string },
) => {
  await db
    .insert(boardDays)
    .values({ ...input, plannedAt: new Date() })
    .onConflictDoUpdate({
      target: [boardDays.boardId, boardDays.userId, boardDays.date],
      set: { plannedAt: sql`coalesce(${boardDays.plannedAt}, now())` },
    });
  return getBoardDay(db, input);
};

/** Marks the day closed now, with its note; closing again updates both. */
export const markDayClosed = async (
  db: dbClient,
  input: { boardId: number; userId: string; date: string; note: string | null },
) => {
  const { note, ...day } = input;
  await db
    .insert(boardDays)
    .values({ ...day, closedAt: new Date(), note })
    .onConflictDoUpdate({
      target: [boardDays.boardId, boardDays.userId, boardDays.date],
      set: { closedAt: new Date(), note },
    });
  return getBoardDay(db, day);
};

/** One person's days on a board between two dates (YYYY-MM-DD), inclusive. */
export const getBoardDaysInRange = (
  db: dbClient,
  input: { boardId: number; userId: string; from: string; to: string },
) =>
  db
    .select({
      date: boardDays.date,
      plannedAt: boardDays.plannedAt,
      closedAt: boardDays.closedAt,
    })
    .from(boardDays)
    .where(
      and(
        eq(boardDays.boardId, input.boardId),
        eq(boardDays.userId, input.userId),
        gte(boardDays.date, input.from),
        lte(boardDays.date, input.to),
      ),
    );

/**
 * The first day this person planned or closed on the board, if any: the
 * flame only counts from there, so days before the ritual existed aren't
 * misses.
 */
export const getFirstUsedBoardDay = async (
  db: dbClient,
  input: { boardId: number; userId: string },
) => {
  const [row] = await db
    .select({ date: boardDays.date })
    .from(boardDays)
    .where(
      and(
        eq(boardDays.boardId, input.boardId),
        eq(boardDays.userId, input.userId),
        or(isNotNull(boardDays.plannedAt), isNotNull(boardDays.closedAt)),
      ),
    )
    .orderBy(asc(boardDays.date))
    .limit(1);
  return row?.date ?? null;
};

/**
 * When the board's cards were scheduled to start, in [start, end): archived
 * ones too, since a card cancelled or done still had its place in its day.
 */
export const getSlotStartsInRange = async (
  db: dbClient,
  input: { boardId: number; start: Date; end: Date },
) => {
  const rows = await db
    .select({ startAt: cards.startAt })
    .from(cards)
    .innerJoin(lists, eq(lists.id, cards.listId))
    .where(
      and(
        eq(lists.boardId, input.boardId),
        isNull(cards.deletedAt),
        gte(cards.startAt, input.start),
        lt(cards.startAt, input.end),
      ),
    );
  return rows.flatMap((row) => (row.startAt ? [row.startAt] : []));
};
