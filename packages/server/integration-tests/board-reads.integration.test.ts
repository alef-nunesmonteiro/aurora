import { beforeEach, describe, expect, it } from "vitest";

import * as boardRepo from "@kan/db/repository/board.repo";
import * as cardRepo from "@kan/db/repository/card.repo";
import * as plannerRepo from "@kan/db/repository/planner.repo";
import {
  boards,
  cardActivities,
  cards,
  cardsToLabels,
  cardToWorkspaceMembers,
  labels,
  lists,
  workspaceMembers,
} from "@kan/db/schema";

import type { TestDbClient } from "./test-db";
import { createTestDb, seedTestData } from "./test-db";

const noFilters: {
  members: string[];
  labels: string[];
  lists: string[];
  dueDate: [];
} = {
  members: [],
  labels: [],
  lists: [],
  dueDate: [],
};

describe("board reads", () => {
  let db: TestDbClient;
  let userId: string;
  let boardId: number;
  let listId: number;

  const addBoard = async (n: number, workspaceId: number) => {
    const [board] = await db
      .insert(boards)
      .values({
        publicId: `board${n}000000`.slice(0, 12),
        name: `Board ${n}`,
        slug: `board-${n}`,
        workspaceId,
        createdBy: userId,
      })
      .returning();
    const [list] = await db
      .insert(lists)
      .values({
        publicId: `list${n}0000000`.slice(0, 12),
        name: "Todo",
        index: 0,
        boardId: board!.id,
        createdBy: userId,
      })
      .returning();
    return { board: board!, list: list! };
  };

  const addCard = async (
    publicId: string,
    values: Partial<typeof cards.$inferInsert> = {},
  ) => {
    const [card] = await db
      .insert(cards)
      .values({
        publicId,
        title: publicId,
        index: 0,
        listId,
        createdBy: userId,
        ...values,
      })
      .returning();
    return card!;
  };

  beforeEach(async () => {
    db = await createTestDb();
    const { user, workspace } = await seedTestData(db);
    userId = user.id;
    const { board, list } = await addBoard(1, workspace.id);
    boardId = board.id;
    listId = list.id;

    // A second board whose card carries the label and the assignee.
    const other = await addBoard(2, workspace.id);
    const [label] = await db
      .insert(labels)
      .values({ publicId: "label1234567", name: "Urgent", boardId: board.id })
      .returning();
    const [member] = await db.select().from(workspaceMembers);
    const otherCard = await addCard("othercard123", { listId: other.list.id });
    await db
      .insert(cardsToLabels)
      .values({ cardId: otherCard.id, labelId: label!.id });
    await db
      .insert(cardToWorkspaceMembers)
      .values({ cardId: otherCard.id, workspaceMemberId: member!.id });
  });

  const boardCards = async (filters: Partial<typeof noFilters>) => {
    const board = await boardRepo.getByPublicId(db, "board1000000", userId, {
      ...noFilters,
      ...filters,
      type: "regular",
    });
    return board!.lists.flatMap((list) => list.cards.map((c) => c.publicId));
  };

  it("shows no card when the label filter matches none on this board", async () => {
    await addCard("plaincard123");

    expect(await boardCards({})).toEqual(["plaincard123"]);
    expect(await boardCards({ labels: ["label1234567"] })).toEqual([]);
    expect(await boardCards({ members: ["wm1234567890"] })).toEqual([]);
    // A label no card carries anywhere used to show every card.
    expect(await boardCards({ labels: ["unusedlabel1"] })).toEqual([]);
  });

  it("filters this board's cards by label or assignee", async () => {
    const [label] = await db.select().from(labels);
    const [member] = await db.select().from(workspaceMembers);
    await addCard("plaincard123");
    const labelled = await addCard("labelled1234");
    const assigned = await addCard("assigned1234");
    await db
      .insert(cardsToLabels)
      .values({ cardId: labelled.id, labelId: label!.id });
    await db
      .insert(cardToWorkspaceMembers)
      .values({ cardId: assigned.id, workspaceMemberId: member!.id });

    expect(await boardCards({ labels: ["label1234567"] })).toEqual([
      "labelled1234",
    ]);
    expect(
      (
        await boardCards({
          labels: ["label1234567"],
          members: ["wm1234567890"],
        })
      ).sort(),
    ).toEqual(["assigned1234", "labelled1234"]);
  });

  it("reads insights only from cards that can count in the range", async () => {
    const from = new Date("2026-11-01T00:00:00Z");
    const before = new Date("2026-10-01T12:00:00Z");
    const inside = new Date("2026-11-10T12:00:00Z");

    await addCard("open12345678", { createdAt: before });
    await addCard("olddone12345", {
      status: "done",
      startAt: before,
      dueDate: before,
    });
    await addCard("placedin1234", { status: "done", startAt: inside });
    const delivered = await addCard("delivered123", {
      status: "done",
      dueDate: before,
    });
    await db.insert(cardActivities).values({
      publicId: "activity1234",
      type: "card.updated.status",
      toStatus: "done",
      cardId: delivered.id,
      createdBy: userId,
      createdAt: inside,
    });

    const data = await plannerRepo.getInsightData(db, { boardId, from });

    expect(data.cards.map((card) => card.publicId).sort()).toEqual([
      "delivered123",
      "open12345678",
      "placedin1234",
    ]);
    expect(data.events).toHaveLength(1);
  });

  it("brings a card's history only when asked", async () => {
    const card = await addCard("history12345");
    await db.insert(cardActivities).values({
      publicId: "created12345",
      type: "card.created",
      cardId: card.id,
      createdBy: userId,
    });

    const plain = await cardRepo.getWithListAndMembersByPublicId(
      db,
      "history12345",
    );
    const full = await cardRepo.getWithListAndMembersByPublicId(
      db,
      "history12345",
      { withActivities: true },
    );

    expect(plain!.activities).toEqual([]);
    expect(full!.activities.map((a) => a.type)).toEqual(["card.created"]);
  });
});
