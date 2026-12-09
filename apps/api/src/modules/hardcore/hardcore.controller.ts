import { Body, Get, Param, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import {
  DelayReasonsDto,
  HardcoreDayDto,
  HardcoreDayQueryDto,
  HardcoreSessionDto,
  HardcoreWeekDto,
  HardcoreWeekQueryDto,
  ReleaseHardcoreDto,
  StartHardcoreDto,
} from "./dto/hardcore.dto.js";
import { HardcoreService } from "./hardcore.service.js";

@AuthenticatedController("Hardcore Mode", "boards")
export class HardcoreController {
  constructor(private readonly hardcoreService: HardcoreService) {}

  @Get(":boardPublicId/hardcore")
  @ApiOperation({
    operationId: "getHardcoreDay",
    summary: "The day's Hardcore Mode locks and whether one is on now",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: HardcoreDayDto })
  day(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: HardcoreDayQueryDto,
  ) {
    return this.hardcoreService.day({
      boardPublicId,
      userId: user.id,
      ...query,
    });
  }

  @Post(":boardPublicId/hardcore")
  @ApiOperation({
    operationId: "startHardcore",
    summary: "Lock the app because the day is late",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 201, type: HardcoreSessionDto })
  start(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Body() body: StartHardcoreDto,
  ) {
    return this.hardcoreService.start({
      boardPublicId,
      userId: user.id,
      ...body,
    });
  }

  @Post(":boardPublicId/hardcore/:sessionPublicId/reasons")
  @ApiOperation({
    operationId: "saveDelayReasons",
    summary: "Say why each late card is late",
  })
  @ApiParam({ name: "boardPublicId" })
  @ApiParam({ name: "sessionPublicId" })
  @ZodResponse({ status: 201, type: HardcoreSessionDto })
  saveReasons(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Param("sessionPublicId") sessionPublicId: string,
    @Body() body: DelayReasonsDto,
  ) {
    return this.hardcoreService.saveReasons({
      boardPublicId,
      sessionPublicId,
      userId: user.id,
      ...body,
    });
  }

  @Post(":boardPublicId/hardcore/:sessionPublicId/snooze")
  @ApiOperation({
    operationId: "snoozeHardcore",
    summary: "Unlock for 30 minutes, once a day",
  })
  @ApiParam({ name: "boardPublicId" })
  @ApiParam({ name: "sessionPublicId" })
  @ZodResponse({ status: 201, type: HardcoreSessionDto })
  snooze(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Param("sessionPublicId") sessionPublicId: string,
  ) {
    return this.hardcoreService.snooze({
      boardPublicId,
      sessionPublicId,
      userId: user.id,
    });
  }

  @Post(":boardPublicId/hardcore/:sessionPublicId/release")
  @ApiOperation({
    operationId: "releaseHardcore",
    summary: "Release the app once a card is delivered",
  })
  @ApiParam({ name: "boardPublicId" })
  @ApiParam({ name: "sessionPublicId" })
  @ZodResponse({ status: 201, type: HardcoreSessionDto })
  release(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Param("sessionPublicId") sessionPublicId: string,
    @Body() body: ReleaseHardcoreDto,
  ) {
    return this.hardcoreService.release({
      boardPublicId,
      sessionPublicId,
      userId: user.id,
      ...body,
    });
  }

  @Get(":boardPublicId/hardcore/week")
  @ApiOperation({
    operationId: "getHardcoreWeek",
    summary: "What made the week late, for the week review",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: HardcoreWeekDto })
  week(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: HardcoreWeekQueryDto,
  ) {
    return this.hardcoreService.week({
      boardPublicId,
      userId: user.id,
      ...query,
    });
  }
}
