import { Body, Get, Param, Post, Put, Query } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import {
  BoardDayDto,
  BoardWeekDto,
  CloseDayDto,
  ConfigureWeekDto,
  DayQueryDto,
  DayStreakDto,
  DayStreakQueryDto,
  LeftBehindResponseDto,
  RolloverResponseDto,
} from "./dto/week.dto.js";
import { WeekService } from "./week.service.js";

@AuthenticatedController("Boards", "boards")
export class WeekController {
  constructor(private readonly weekService: WeekService) {}

  @Get(":boardPublicId/week")
  @ApiOperation({
    operationId: "getBoardWeek",
    summary: "Get a board's week planner settings",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: BoardWeekDto })
  async get(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
  ) {
    return this.weekService.get({ boardPublicId, userId: user.id });
  }

  @Put(":boardPublicId/week")
  @ApiOperation({
    operationId: "configureBoardWeek",
    summary: "Configure a board's week planner",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: BoardWeekDto })
  async configure(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Body() input: ConfigureWeekDto,
  ) {
    return this.weekService.configure({
      boardPublicId,
      ...input,
      userId: user.id,
    });
  }

  @Post(":boardPublicId/rollover")
  @ApiOperation({
    operationId: "rolloverBoardWeek",
    summary: "Turn a board's week over",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 201, type: RolloverResponseDto })
  async rollover(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
  ) {
    return this.weekService.rollover({ boardPublicId, userId: user.id });
  }

  @Get(":boardPublicId/left-behind")
  @ApiOperation({
    operationId: "getLeftBehindCards",
    summary: "Open cards whose planned day has passed",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: LeftBehindResponseDto })
  async leftBehind(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
  ) {
    return this.weekService.leftBehind({ boardPublicId, userId: user.id });
  }

  @Get(":boardPublicId/day")
  @ApiOperation({
    operationId: "getBoardDay",
    summary: "Whether a day was planned and closed",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: BoardDayDto })
  async day(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: DayQueryDto,
  ) {
    return this.weekService.day({ boardPublicId, ...query, userId: user.id });
  }

  @Post(":boardPublicId/day/plan")
  @ApiOperation({
    operationId: "planBoardDay",
    summary: "Mark a day as planned",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 201, type: BoardDayDto })
  async planDay(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: DayQueryDto,
  ) {
    return this.weekService.planDay({
      boardPublicId,
      ...query,
      userId: user.id,
    });
  }

  @Post(":boardPublicId/day/close")
  @ApiOperation({
    operationId: "closeBoardDay",
    summary: "Close a day once nothing planned for it is left open",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 201, type: BoardDayDto })
  async closeDay(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: DayQueryDto,
    @Body() body: CloseDayDto,
  ) {
    return this.weekService.closeDay({
      boardPublicId,
      ...query,
      ...body,
      userId: user.id,
    });
  }

  @Get(":boardPublicId/day/streak")
  @ApiOperation({
    operationId: "getDayStreak",
    summary: "Days in a row closed with Encerrar o dia",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: DayStreakDto })
  async dayStreak(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: DayStreakQueryDto,
  ) {
    return this.weekService.dayStreak({
      boardPublicId,
      ...query,
      userId: user.id,
    });
  }
}
