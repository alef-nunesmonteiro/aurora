import { and, asc, eq, gte, isNull, lte, sql } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import type { DelayReason, HardcoreTrigger } from "@kan/db/schema";
import {
  cards,
  checklists,
  hardcoreDelayReasons,
  hardcoreSessions,
} from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

/** A person's Hardcore sessions on a board between two days, inclusive. */
export const listSessions = async (
  db: dbClient,
  input: { boardId: number; userId: string; from: string; to: string },
) =>
  db.query.hardcoreSessions.findMany({
    where: and(
      eq(hardcoreSessions.boardId, input.boardId),
      eq(hardcoreSessions.userId, input.userId),
      gte(hardcoreSessions.date, input.from),
      lte(hardcoreSessions.date, input.to),
    ),
    orderBy: asc(hardcoreSessions.startedAt),
    with: {
      reasons: {
        columns: { reason: true, note: true, createdAt: true },
        orderBy: asc(hardcoreDelayReasons.createdAt),
        with: {
          card: {
            columns: { publicId: true, title: true },
            with: {
              checklists: {
                columns: { id: true },
                where: isNull(checklists.deletedAt),
              },
            },
          },
        },
      },
    },
  });

export type HardcoreSessionRow = Awaited<
  ReturnType<typeof listSessions>
>[number];

export const getByPublicId = async (db: dbClient, publicId: string) => {
  const [session] = await db
    .select()
    .from(hardcoreSessions)
    .where(eq(hardcoreSessions.publicId, publicId));
  return session ?? null;
};

/**
 * Starts the day's session for a trigger. A trigger locks once a day: if the
 * session already exists, it comes back as it is.
 */
export const start = async (
  db: dbClient,
  input: {
    boardId: number;
    userId: string;
    date: string;
    trigger: HardcoreTrigger;
  },
) => {
  await db
    .insert(hardcoreSessions)
    .values({ ...input, publicId: generateUID() })
    .onConflictDoNothing({
      target: [
        hardcoreSessions.boardId,
        hardcoreSessions.userId,
        hardcoreSessions.date,
        hardcoreSessions.trigger,
      ],
    });
  const [session] = await db
    .select()
    .from(hardcoreSessions)
    .where(
      and(
        eq(hardcoreSessions.boardId, input.boardId),
        eq(hardcoreSessions.userId, input.userId),
        eq(hardcoreSessions.date, input.date),
        eq(hardcoreSessions.trigger, input.trigger),
      ),
    );
  return session ?? null;
};

export const snooze = async (db: dbClient, sessionId: number) => {
  const [session] = await db
    .update(hardcoreSessions)
    .set({ snoozedAt: new Date() })
    .where(eq(hardcoreSessions.id, sessionId))
    .returning();
  return session ?? null;
};

export const release = async (
  db: dbClient,
  /** Null when nothing was left for today to deliver. */
  input: { sessionId: number; cardId: number | null },
) => {
  const [session] = await db
    .update(hardcoreSessions)
    .set({ releasedAt: new Date(), releasedByCardId: input.cardId })
    .where(eq(hardcoreSessions.id, input.sessionId))
    .returning();
  return session ?? null;
};

/** Saves the reason for each card; giving one again replaces it. */
export const saveReasons = async (
  db: dbClient,
  input: {
    sessionId: number;
    reasons: { cardId: number; reason: DelayReason; note: string | null }[];
  },
) => {
  if (!input.reasons.length) return;
  await db
    .insert(hardcoreDelayReasons)
    .values(
      input.reasons.map((item) => ({ ...item, sessionId: input.sessionId })),
    )
    .onConflictDoUpdate({
      target: [hardcoreDelayReasons.sessionId, hardcoreDelayReasons.cardId],
      set: {
        reason: sql`excluded."reason"`,
        note: sql`excluded."note"`,
      },
    });
};

/** A card's internal ID, status and board, by its public ID. */
export const getCard = async (db: dbClient, cardPublicId: string) => {
  const card = await db.query.cards.findFirst({
    columns: { id: true, publicId: true, title: true, status: true },
    where: and(eq(cards.publicId, cardPublicId), isNull(cards.deletedAt)),
    with: { list: { columns: { boardId: true } } },
  });
  return card
    ? {
        id: card.id,
        publicId: card.publicId,
        title: card.title,
        status: card.status,
        boardId: card.list.boardId,
      }
    : null;
};
