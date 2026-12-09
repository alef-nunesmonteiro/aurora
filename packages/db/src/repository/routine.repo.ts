import { and, asc, eq, gte, inArray, isNull, max } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import { routineChecks, routines } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

/** A board's routines with their checks since `fromDate` (YYYY-MM-DD). */
export const listForBoard = async (
  db: dbClient,
  input: { boardId: number; fromDate: string },
) => {
  const rows = await db
    .select()
    .from(routines)
    .where(and(eq(routines.boardId, input.boardId), isNull(routines.deletedAt)))
    .orderBy(asc(routines.index), asc(routines.id));
  const ids = rows.map((routine) => routine.id);
  const checks = ids.length
    ? await db
        .select({
          routineId: routineChecks.routineId,
          date: routineChecks.date,
        })
        .from(routineChecks)
        .where(
          and(
            inArray(routineChecks.routineId, ids),
            gte(routineChecks.date, input.fromDate),
          ),
        )
    : [];
  return rows.map((routine) => ({
    ...routine,
    checks: checks
      .filter((check) => check.routineId === routine.id)
      .map((check) => check.date),
  }));
};

export const getByPublicId = async (db: dbClient, publicId: string) => {
  const [routine] = await db
    .select()
    .from(routines)
    .where(and(eq(routines.publicId, publicId), isNull(routines.deletedAt)));
  return routine ?? null;
};

export const create = async (
  db: dbClient,
  input: {
    boardId: number;
    name: string;
    project: string | null;
    weekdays: number[];
    time: string | null;
    note: string | null;
    createdBy: string;
  },
) => {
  // New routines go to the end of the list.
  const [last] = await db
    .select({ index: max(routines.index) })
    .from(routines)
    .where(
      and(eq(routines.boardId, input.boardId), isNull(routines.deletedAt)),
    );
  const [routine] = await db
    .insert(routines)
    .values({
      ...input,
      publicId: generateUID(),
      index: (last?.index ?? -1) + 1,
    })
    .returning();
  return routine;
};

/**
 * Puts a board's routines in the given order (by public ID); any left out
 * keep their place after them.
 */
export const setOrder = async (
  db: dbClient,
  input: { boardId: number; publicIds: string[] },
) =>
  db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: routines.id, publicId: routines.publicId })
      .from(routines)
      .where(
        and(eq(routines.boardId, input.boardId), isNull(routines.deletedAt)),
      )
      .orderBy(asc(routines.index), asc(routines.id));
    const position = new Map(
      input.publicIds.map((publicId, index) => [publicId, index]),
    );
    const ordered = [
      ...rows
        .filter((row) => position.has(row.publicId))
        .sort(
          (a, b) =>
            (position.get(a.publicId) ?? 0) - (position.get(b.publicId) ?? 0),
        ),
      ...rows.filter((row) => !position.has(row.publicId)),
    ];
    for (const [index, row] of ordered.entries()) {
      await tx.update(routines).set({ index }).where(eq(routines.id, row.id));
    }
  });

export const update = async (
  db: dbClient,
  id: number,
  input: Partial<{
    name: string;
    project: string | null;
    weekdays: number[];
    time: string | null;
    note: string | null;
  }>,
) => {
  const [routine] = await db
    .update(routines)
    .set(input)
    .where(eq(routines.id, id))
    .returning();
  return routine;
};

export const softDelete = async (db: dbClient, id: number) => {
  await db
    .update(routines)
    .set({ deletedAt: new Date() })
    .where(eq(routines.id, id));
};

/** Marks a day done, or undone. */
export const setCheck = async (
  db: dbClient,
  input: { routineId: number; date: string; done: boolean },
) => {
  if (input.done) {
    await db
      .insert(routineChecks)
      .values({ routineId: input.routineId, date: input.date })
      .onConflictDoNothing();
  } else {
    await db
      .delete(routineChecks)
      .where(
        and(
          eq(routineChecks.routineId, input.routineId),
          eq(routineChecks.date, input.date),
        ),
      );
  }
};
