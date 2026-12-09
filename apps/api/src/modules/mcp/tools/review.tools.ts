import { UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import {
  CancelCardSchema,
  givesListOrDate,
  PostponeCardFields,
  postponeTargetMessage,
} from "../../review/dto/review.dto.js";
import { ReviewService } from "../../review/review.service.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { cardPublicId } from "./public-ids.js";

const CardIdSchema = z.object({ cardPublicId });
const PostponeWithIdSchema = PostponeCardFields.extend(
  CardIdSchema.shape,
).refine(givesListOrDate, postponeTargetMessage);
const CancelWithIdSchema = CancelCardSchema.extend(CardIdSchema.shape);

type McpRequest = { user?: unknown } | undefined;

@UseFilters(McpExceptionFilter)
@McpController()
export class ReviewTools {
  constructor(private readonly reviewService: ReviewService) {}

  @Tool({
    name: "complete_card",
    description:
      "Daily review: mark a card done (status done) and move it to the board's done list.",
    parameters: CardIdSchema,
  })
  async completeCard(
    @Payload() args: z.infer<typeof CardIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.reviewService.complete({
      ...args,
      userId: user.id,
      userName: user.name,
    });
  }

  @Tool({
    name: "postpone_card",
    description:
      "Daily review: postpone a card to another day or the backlog, and count the postponement (shown as 'adiado N×'). Give a date (the card keeps its time and length on that day, or starts at the next quarter hour when that time of today has passed, and moves to that day's list if there is one), a list (a day list or the backlog; the backlog takes the time slot away), or both. Get the lists from get_board_week, and the cards waiting for this decision from get_left_behind_cards.",
    parameters: PostponeWithIdSchema,
  })
  async postponeCard(
    @Payload() args: z.infer<typeof PostponeWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.reviewService.postpone({
      ...args,
      userId: user.id,
      userName: user.name,
    });
  }

  @Tool({
    name: "cancel_card",
    description:
      "Daily review: cancel a card. It's archived (so it can be unarchived) and the reason is kept in its activity.",
    parameters: CancelWithIdSchema,
  })
  async cancelCard(
    @Payload() args: z.infer<typeof CancelWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.reviewService.cancel({
      ...args,
      userId: user.id,
      userName: user.name,
    });
  }
}
