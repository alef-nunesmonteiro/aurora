import { Body, Delete, Get, Param, Patch, Post, Put } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import {
  CreateRoutineDto,
  RoutineCheckDto,
  RoutineDto,
  RoutineListDto,
  RoutineOrderDto,
  RoutineSuccessDto,
  UpdateRoutineDto,
} from "./dto/routine.dto.js";
import { RoutineService } from "./routine.service.js";

@AuthenticatedController("Routines", "boards")
export class RoutineController {
  constructor(private readonly routineService: RoutineService) {}

  @Get(":boardPublicId/routines")
  @ApiOperation({
    operationId: "getRoutines",
    summary: "List a board's routines with their streaks",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: RoutineListDto })
  list(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
  ) {
    return this.routineService.list({ boardPublicId, userId: user.id });
  }

  @Post(":boardPublicId/routines")
  @ApiOperation({ operationId: "createRoutine", summary: "Create a routine" })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 201, type: RoutineDto })
  create(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Body() input: CreateRoutineDto,
  ) {
    return this.routineService.create({
      boardPublicId,
      userId: user.id,
      ...input,
    });
  }

  @Put(":boardPublicId/routines/order")
  @ApiOperation({
    operationId: "reorderRoutines",
    summary: "Put a board's routines in a new order",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: RoutineSuccessDto })
  reorder(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Body() input: RoutineOrderDto,
  ) {
    return this.routineService.reorder({
      boardPublicId,
      userId: user.id,
      publicIds: input.publicIds,
    });
  }

  @Patch(":boardPublicId/routines/:routinePublicId")
  @ApiOperation({ operationId: "updateRoutine", summary: "Edit a routine" })
  @ApiParam({ name: "boardPublicId" })
  @ApiParam({ name: "routinePublicId" })
  @ZodResponse({ status: 200, type: RoutineSuccessDto })
  update(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Param("routinePublicId") routinePublicId: string,
    @Body() input: UpdateRoutineDto,
  ) {
    return this.routineService.update({
      boardPublicId,
      routinePublicId,
      userId: user.id,
      ...input,
    });
  }

  @Delete(":boardPublicId/routines/:routinePublicId")
  @ApiOperation({ operationId: "deleteRoutine", summary: "Delete a routine" })
  @ApiParam({ name: "boardPublicId" })
  @ApiParam({ name: "routinePublicId" })
  @ZodResponse({ status: 200, type: RoutineSuccessDto })
  remove(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Param("routinePublicId") routinePublicId: string,
  ) {
    return this.routineService.remove({
      boardPublicId,
      routinePublicId,
      userId: user.id,
    });
  }

  @Put(":boardPublicId/routines/:routinePublicId/checks/:date")
  @ApiOperation({
    operationId: "checkRoutine",
    summary: "Mark a routine done or not done on a day",
  })
  @ApiParam({ name: "boardPublicId" })
  @ApiParam({ name: "routinePublicId" })
  @ApiParam({ name: "date", description: "YYYY-MM-DD" })
  @ZodResponse({ status: 200, type: RoutineSuccessDto })
  check(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Param("routinePublicId") routinePublicId: string,
    @Param("date") date: string,
    @Body() input: RoutineCheckDto,
  ) {
    return this.routineService.check({
      boardPublicId,
      routinePublicId,
      date,
      done: input.done,
      userId: user.id,
    });
  }
}
