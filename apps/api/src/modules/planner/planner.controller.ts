import { Body, Delete, Get, Param, Put, Query } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import {
  DayAgendaDto,
  DayAgendaQueryDto,
  InsightsDto,
  InsightsQueryDto,
  ScheduleCardDto,
  ScheduleResponseDto,
  WeekAgendaDto,
  WeekAgendaQueryDto,
  WeekReportDto,
  WeekReportQueryDto,
} from "./dto/planner.dto.js";
import { PlannerService } from "./planner.service.js";

@AuthenticatedController("Cards", "cards")
export class CardScheduleController {
  constructor(private readonly plannerService: PlannerService) {}

  @Put(":cardPublicId/schedule")
  @ApiOperation({
    operationId: "scheduleCard",
    summary: "Give a card a time slot",
  })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: ScheduleResponseDto })
  async schedule(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: ScheduleCardDto,
  ) {
    return this.plannerService.schedule({
      cardPublicId,
      ...input,
      userId: user.id,
      userName: user.name,
    });
  }

  @Delete(":cardPublicId/schedule")
  @ApiOperation({
    operationId: "unscheduleCard",
    summary: "Remove a card's time slot",
  })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: ScheduleResponseDto })
  async unschedule(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
  ) {
    return this.plannerService.unschedule({
      cardPublicId,
      userId: user.id,
      userName: user.name,
    });
  }
}

@AuthenticatedController("Boards", "boards")
export class BoardAgendaController {
  constructor(private readonly plannerService: PlannerService) {}

  @Get(":boardPublicId/agenda")
  @ApiOperation({
    operationId: "getDayAgenda",
    summary: "Get a board's agenda for one day",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: DayAgendaDto })
  async day(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: DayAgendaQueryDto,
  ) {
    return this.plannerService.day({
      boardPublicId,
      date: query.date,
      userId: user.id,
    });
  }

  @Get(":boardPublicId/agenda/week")
  @ApiOperation({
    operationId: "getWeekAgenda",
    summary: "Get a board's agenda for a week",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: WeekAgendaDto })
  async week(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: WeekAgendaQueryDto,
  ) {
    return this.plannerService.week({
      boardPublicId,
      weekStart: query.weekStart,
      userId: user.id,
    });
  }

  @Get(":boardPublicId/insights")
  @ApiOperation({
    operationId: "getBoardInsights",
    summary:
      "Deliveries per project and weekday, and recurring activities, over recent weeks",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: InsightsDto })
  async insights(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: InsightsQueryDto,
  ) {
    return this.plannerService.insights({
      boardPublicId,
      weeks: query.weeks ?? 8,
      userId: user.id,
    });
  }

  @Get(":boardPublicId/report/week")
  @ApiOperation({
    operationId: "getWeekReport",
    summary:
      "A week's report: planned versus done by day, and what was postponed (with the reasons), left pending or cancelled",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: WeekReportDto })
  async weekReport(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: WeekReportQueryDto,
  ) {
    return this.plannerService.weekReport({
      boardPublicId,
      weekStart: query.weekStart,
      userId: user.id,
    });
  }
}
