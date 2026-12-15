import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import * as cardRepo from "@kan/db/repository/card.repo";
import * as cardActivityRepo from "@kan/db/repository/cardActivity.repo";
import * as plannerRepo from "@kan/db/repository/planner.repo";
import * as weekRepo from "@kan/db/repository/week.repo";
import {
  assertBoardAccess,
  assertCanEdit,
} from "@kan/server/utils/permissions";
import {
  addDays,
  getZonedTime,
  getZonedToday,
  zonedDateTimeToUtc,
} from "@kan/shared/utils";

import { findDoneList } from "../../common/done-list.js";
import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";
import { CardService } from "../card/card.service.js";

// On a week-mode board a card is postponed to a day or to the backlog.
const POSTPONE_KINDS = ["day", "backlog"];
// A slot moved to a time of today that has passed starts at the next quarter.
const QUARTER_MS = 15 * 60_000;

const WEEKDAYS = /^(seg|ter|qua|qui|sex|s[áa]b|dom)\.?\s+(\d{1,2})\/(\d{1,2})\b/i;

/**
 * The day a list stands for: its date, or the date in a name like
 * "Qua 16/12" on boards whose day lists are plain lists. The year is the
 * one that puts it closest to today. Null when the list is no day at all.
 */
export const dayOfList = (
  list: { kind: string; date: string | null; name: string },
  today: string,
) => {
  if (list.date) return list.date;
  const match = WEEKDAYS.exec(list.name.trim());
  if (!match) return null;
  const [day, month] = [Number(match[2]), Number(match[3])];
  if (!day || !month || month > 12 || day > 31) return null;
  const year = Number(today.slice(0, 4));
  const pad = (value: number) => String(value).padStart(2, "0");
  const candidates = [year - 1, year, year + 1].map(
    (y) => `${y}-${pad(month)}-${pad(day)}`,
  );
  const distance = (date: string) =>
    Math.abs(Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`));
  return candidates.sort((a, b) => distance(a) - distance(b))[0] ?? null;
};

interface ReviewInput {
  cardPublicId: string;
  userId: string;
  userName: string;
}

/**
 * The daily review's three outcomes for a card: done, postponed or cancelled.
 * Moves, status changes and archiving go through CardService, so they log the
 * same activity and fire the same webhooks as editing the card by hand.
 */
@Injectable()
export class ReviewService {
  constructor(private readonly cardService: CardService) {}

  async complete(input: ReviewInput) {
    const { card, board } = await this.getReviewableCard(input);
    const doneList = findDoneList(board.lists);
    const moveTo =
      doneList && doneList.publicId !== card.listPublicId
        ? doneList
        : undefined;

    await this.cardService.update({
      cardPublicId: input.cardPublicId,
      status: "done",
      listPublicId: moveTo?.publicId,
      userId: input.userId,
      userName: input.userName,
    });

    return {
      status: "done" as const,
      list: moveTo
        ? { publicId: moveTo.publicId, name: moveTo.name }
        : { publicId: card.listPublicId, name: card.listName },
    };
  }

  async postpone(
    input: ReviewInput & {
      listPublicId?: string;
      date?: string;
      reason?: string;
    },
  ) {
    const { card, board } = await this.getReviewableCard(input);
    const timeZone = board.timezone;
    const current = board.lists.find(
      (list) => list.publicId === card.listPublicId,
    );

    if (!input.listPublicId && !input.date)
      throw new BadRequestException(
        "Give a list or a date to postpone the card to.",
      );
    if (input.date && input.date < getZonedToday(new Date(), timeZone))
      throw new BadRequestException(
        `${input.date} has passed: postpone to today or a later day.`,
      );

    const named = input.listPublicId
      ? board.lists.find((list) => list.publicId === input.listPublicId)
      : undefined;
    if (input.listPublicId && !named)
      throw new BadRequestException(
        `List ${input.listPublicId} is not on this card's board`,
      );
    const dayList = input.date
      ? board.lists.find(
          (list) => list.kind === "day" && list.date === input.date,
        )
      : undefined;
    const target = named ?? dayList ?? current;
    if (!target) throw new NotFoundException("The card's list was not found");

    const slot = await plannerRepo.getSchedule(db, card.id);
    const hasSlot = !!slot?.startAt && !!slot.endAt;
    const moves = target.publicId !== card.listPublicId;
    // Moving to another day's list moves the time with it: a timed card
    // left at today's time would stay in today's planner.
    // Postponing takes the card off today: to another day's list, the time
    // goes along; to a list that is no day ahead (waiting, an old day), the
    // time is taken away, so the card leaves the planner.
    const today = getZonedToday(new Date(), timeZone);
    const listDay = moves ? dayOfList(target, today) : null;
    const date =
      input.date ?? (listDay && listDay >= today ? listDay : undefined);
    const dropsTime =
      !input.date && moves && hasSlot && !date && target.kind !== "backlog";

    if (!moves && !input.date)
      throw new BadRequestException(`The card is already in ${target.name}`);
    if (input.date && !hasSlot && !moves)
      throw new BadRequestException(
        `The card has no time and the board has no list for ${input.date}: postpone it to a list instead.`,
      );
    if (moves && board.weekMode && !POSTPONE_KINDS.includes(target.kind))
      throw new BadRequestException(
        `Postpone to a day list or the backlog, not ${target.name}. Get the lists with get_board_week.`,
      );

    if (moves)
      await this.cardService.update({
        cardPublicId: input.cardPublicId,
        listPublicId: target.publicId,
        userId: input.userId,
        userName: input.userName,
      });

    // The backlog has no times; a new day keeps the time and the length.
    let startAt = slot?.startAt ?? null;
    let endAt = slot?.endAt ?? null;
    if ((target.kind === "backlog" || dropsTime) && hasSlot) {
      startAt = null;
      endAt = null;
      await plannerRepo.setSchedule(db, {
        cardId: card.id,
        startAt,
        endAt,
        userId: input.userId,
        type: "card.updated.schedule.removed",
      });
    } else if (date && slot?.startAt && slot.endAt) {
      const length = slot.endAt.getTime() - slot.startAt.getTime();
      const time = getZonedTime(slot.startAt, timeZone);
      let start: Date | null = zonedDateTimeToUtc(date, time, timeZone);
      // Today at a time already gone: the next quarter hour instead, or no
      // time at all when what's left of the day can't hold it.
      const now = new Date();
      if (start < now) {
        const next = new Date(
          Math.ceil(now.getTime() / QUARTER_MS) * QUARTER_MS,
        );
        const dayEnd = zonedDateTimeToUtc(
          addDays(date, 1),
          "00:00",
          timeZone,
        );
        start = next.getTime() + length <= dayEnd.getTime() ? next : null;
      }
      startAt = start;
      endAt = start ? new Date(start.getTime() + length) : null;
      await plannerRepo.setSchedule(db, {
        cardId: card.id,
        startAt,
        endAt,
        userId: input.userId,
        type: start
          ? "card.updated.schedule.updated"
          : "card.updated.schedule.removed",
      });
    }

    const postponedCount = await cardRepo.incrementPostponedCount(db, card.id);
    await cardActivityRepo.create(db, {
      type: "card.postponed",
      cardId: card.id,
      createdBy: input.userId,
      fromListId: current?.id,
      toListId: target.id,
      reason: input.reason || undefined,
    });
    publishBoardChange(card.boardId, input.cardPublicId);

    return {
      list: { publicId: target.publicId, name: target.name },
      postponedCount,
      startAt: startAt?.toISOString() ?? null,
      endAt: endAt?.toISOString() ?? null,
    };
  }

  async cancel(input: ReviewInput & { reason: string }) {
    const { card } = await this.getReviewableCard(input);

    await this.cardService.archive(input);
    await cardActivityRepo.create(db, {
      type: "card.cancelled",
      cardId: card.id,
      createdBy: input.userId,
      reason: input.reason,
    });
    publishBoardChange(card.boardId, input.cardPublicId);

    return { success: true };
  }

  private async getReviewableCard(input: {
    cardPublicId: string;
    userId: string;
  }) {
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );
    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    await assertCanEdit(
      db,
      input.userId,
      card.workspaceId,
      "card:edit",
      card.createdBy,
    );
    await assertBoardAccess(db, input.userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    if (card.archivedAt)
      throw new BadRequestException(
        `The card is archived. Unarchive it before reviewing it.`,
      );

    const board = await weekRepo.getBoardWeek(db, card.boardPublicId);
    if (!board)
      throw new NotFoundException(
        `Board with public ID ${card.boardPublicId} not found`,
      );

    return { card, board };
  }
}
