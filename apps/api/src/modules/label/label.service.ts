import { Injectable, InternalServerErrorException } from "@nestjs/common";

import * as boardRepo from "@kan/db/repository/board.repo";
import * as cardRepo from "@kan/db/repository/card.repo";
import * as cardActivityRepo from "@kan/db/repository/cardActivity.repo";
import * as labelRepo from "@kan/db/repository/label.repo";
import {
  assertBoardAccess,
  assertPermission,
} from "@kan/server/utils/permissions";
import { isSameProject, renameTitleProject } from "@kan/shared/utils";

import { assertFound } from "../../common/assert-found.util.js";
import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";

@Injectable()
export class LabelService {
  async byPublicId(input: { labelPublicId: string; userId: string }) {
    const label = await assertFound(
      labelRepo.getWorkspaceAndLabelIdByLabelPublicId(db, input.labelPublicId),
      `Label with public ID ${input.labelPublicId} not found`,
    );

    await assertPermission(db, input.userId, label.workspaceId, "board:view");
    await assertBoardAccess(db, input.userId, {
      id: label.boardId,
      workspaceId: label.workspaceId,
      type: label.boardType,
    });

    const result = await assertFound(
      labelRepo.getByPublicId(db, input.labelPublicId),
      `Label with public ID ${input.labelPublicId} not found`,
    );

    return {
      publicId: result.publicId,
      name: result.name,
      colourCode: result.colourCode,
    };
  }

  async create(input: {
    name: string;
    boardPublicId: string;
    colourCode: string;
    userId: string;
  }) {
    const board = await assertFound(
      boardRepo.getWorkspaceAndBoardIdByBoardPublicId(db, input.boardPublicId),
      `Board with public ID ${input.boardPublicId} not found`,
    );

    await assertPermission(db, input.userId, board.workspaceId, "board:edit");
    await assertBoardAccess(db, input.userId, board);

    const result = await labelRepo.create(db, {
      name: input.name,
      colourCode: input.colourCode,
      createdBy: input.userId,
      boardId: board.id,
    });

    if (!result)
      throw new InternalServerErrorException("Failed to create label");

    publishBoardChange(board.id);

    return {
      publicId: result.publicId,
      name: result.name,
      colourCode: result.colourCode,
    };
  }

  async update(input: {
    labelPublicId: string;
    name: string;
    colourCode: string;
    userId: string;
  }) {
    const label = await assertFound(
      labelRepo.getWorkspaceAndLabelIdByLabelPublicId(db, input.labelPublicId),
      `Label with public ID ${input.labelPublicId} not found`,
    );

    await assertPermission(db, input.userId, label.workspaceId, "board:edit");
    await assertBoardAccess(db, input.userId, {
      id: label.boardId,
      workspaceId: label.workspaceId,
      type: label.boardType,
    });

    const result = await labelRepo.update(db, {
      labelPublicId: input.labelPublicId,
      name: input.name,
      colourCode: input.colourCode,
    });

    if (!result)
      throw new InternalServerErrorException("Failed to update label");

    // A label is the project of the cards whose title starts with its name:
    // renamed, "[Old] task" becomes "[New] task" on every card of the board.
    const retitledCards =
      label.name && !isSameProject(label.name, input.name)
        ? await this.renameProjectInTitles({
            boardId: label.boardId,
            from: label.name,
            to: input.name,
            userId: input.userId,
          })
        : 0;

    publishBoardChange(label.boardId);

    return {
      publicId: result.publicId,
      name: result.name,
      colourCode: result.colourCode,
      retitledCards,
    };
  }

  async delete(input: { labelPublicId: string; userId: string }) {
    const label = await assertFound(
      labelRepo.getWorkspaceAndLabelIdByLabelPublicId(db, input.labelPublicId),
      `Label with public ID ${input.labelPublicId} not found`,
    );

    await assertPermission(db, input.userId, label.workspaceId, "board:edit");
    await assertBoardAccess(db, input.userId, {
      id: label.boardId,
      workspaceId: label.workspaceId,
      type: label.boardType,
    });

    await cardRepo.hardDeleteAllCardLabelRelationships(db, label.id);

    await labelRepo.softDelete(db, {
      labelId: label.id,
      deletedAt: new Date(),
      deletedBy: input.userId,
    });

    publishBoardChange(label.boardId);

    return { success: true };
  }

  private async renameProjectInTitles(input: {
    boardId: number;
    from: string;
    to: string;
    userId: string;
  }) {
    const cards = await cardRepo.getByBoardIdAndTitleProject(db, {
      boardId: input.boardId,
      project: input.from,
    });
    const updates = cards
      .map((card) => ({
        id: card.id,
        fromTitle: card.title,
        title: renameTitleProject(card.title, input.from, input.to),
      }))
      .filter((update) => update.title !== update.fromTitle);

    await cardRepo.bulkUpdateTitles(db, updates);
    if (updates.length)
      await cardActivityRepo.bulkCreate(
        db,
        updates.map((update) => ({
          type: "card.updated.title" as const,
          cardId: update.id,
          createdBy: input.userId,
          fromTitle: update.fromTitle,
          toTitle: update.title,
        })),
      );

    return updates.length;
  }
}
