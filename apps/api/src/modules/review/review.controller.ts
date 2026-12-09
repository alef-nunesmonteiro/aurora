import { Body, Param, Post } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import {
  CancelCardDto,
  CancelCardResponseDto,
  CompleteCardResponseDto,
  PostponeCardDto,
  PostponeCardResponseDto,
} from "./dto/review.dto.js";
import { ReviewService } from "./review.service.js";

@AuthenticatedController("Cards", "cards")
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Post(":cardPublicId/complete")
  @ApiOperation({
    operationId: "completeCard",
    summary: "Mark a card done and move it to the done list",
  })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 201, type: CompleteCardResponseDto })
  async complete(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
  ) {
    return this.reviewService.complete({
      cardPublicId,
      userId: user.id,
      userName: user.name,
    });
  }

  @Post(":cardPublicId/postpone")
  @ApiOperation({
    operationId: "postponeCard",
    summary: "Postpone a card to another day or the backlog",
  })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 201, type: PostponeCardResponseDto })
  async postpone(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: PostponeCardDto,
  ) {
    return this.reviewService.postpone({
      cardPublicId,
      ...input,
      userId: user.id,
      userName: user.name,
    });
  }

  @Post(":cardPublicId/cancel")
  @ApiOperation({
    operationId: "cancelCard",
    summary: "Cancel a card: archive it with a reason",
  })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 201, type: CancelCardResponseDto })
  async cancel(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: CancelCardDto,
  ) {
    return this.reviewService.cancel({
      cardPublicId,
      ...input,
      userId: user.id,
      userName: user.name,
    });
  }
}
