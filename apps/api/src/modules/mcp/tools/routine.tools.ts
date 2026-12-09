import { UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import { InsightsQuerySchema } from "../../planner/dto/planner.dto.js";
import {
  CreateRoutineSchema,
  RoutineCheckSchema,
  RoutineOrderSchema,
  UpdateRoutineSchema,
} from "../../planner/dto/routine.dto.js";
import { PlannerService } from "../../planner/planner.service.js";
import { RoutineService } from "../../planner/routine.service.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { boardPublicId, routinePublicId } from "./public-ids.js";

const BoardSchema = z.object({ boardPublicId });
const CreateSchema = CreateRoutineSchema.extend({ boardPublicId });
const UpdateSchema = UpdateRoutineSchema.extend({
  boardPublicId,
  routinePublicId,
});
const RoutineIdSchema = z.object({ boardPublicId, routinePublicId });
const OrderSchema = RoutineOrderSchema.extend({ boardPublicId });
const CheckSchema = RoutineCheckSchema.extend({
  boardPublicId,
  routinePublicId,
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe("Day (YYYY-MM-DD) in the board's time zone."),
});
const InsightsSchema = InsightsQuerySchema.extend({ boardPublicId });

type McpRequest = { user?: unknown } | undefined;

@UseFilters(McpExceptionFilter)
@McpController()
export class RoutineTools {
  constructor(
    private readonly routineService: RoutineService,
    private readonly plannerService: PlannerService,
  ) {}

  @Tool({
    name: "list_routines",
    description:
      "A board's recurring routines (habits such as gym or a weekly report), with weekdays, time, which are due and done today, streak and four-week completion rate.",
    parameters: BoardSchema,
  })
  async list(
    @Payload() args: z.infer<typeof BoardSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.routineService.list({ ...args, userId: user.id });
  }

  @Tool({
    name: "create_routine",
    description:
      "Create a recurring routine on a board. weekdays uses 0 = Monday … 6 = Sunday; time is HH:MM in the board's time zone.",
    parameters: CreateSchema,
  })
  async create(
    @Payload() args: z.infer<typeof CreateSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.routineService.create({ ...args, userId: user.id });
  }

  @Tool({
    name: "update_routine",
    description:
      "Edit a routine's name, project, weekdays, time or note. Fields left out stay as they are.",
    parameters: UpdateSchema,
  })
  async update(
    @Payload() args: z.infer<typeof UpdateSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.routineService.update({ ...args, userId: user.id });
  }

  @Tool({
    name: "delete_routine",
    description: "Delete a routine and its check history.",
    parameters: RoutineIdSchema,
  })
  async remove(
    @Payload() args: z.infer<typeof RoutineIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.routineService.remove({ ...args, userId: user.id });
  }

  @Tool({
    name: "reorder_routines",
    description:
      "Put a board's routines in a new order: pass every routine's public ID in the order wanted.",
    parameters: OrderSchema,
  })
  async reorder(
    @Payload() args: z.infer<typeof OrderSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.routineService.reorder({ ...args, userId: user.id });
  }

  @Tool({
    name: "check_routine",
    description:
      "Mark a routine done (done: true) or not done (done: false) on a day.",
    parameters: CheckSchema,
  })
  async check(
    @Payload() args: z.infer<typeof CheckSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.routineService.check({ ...args, userId: user.id });
  }

  @Tool({
    name: "get_board_insights",
    description:
      "Patterns over recent weeks (default 8, max 26): deliveries per project and weekday, and recurring activities. Use it for the weekly review.",
    parameters: InsightsSchema,
  })
  async insights(
    @Payload() args: z.infer<typeof InsightsSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.plannerService.insights({
      boardPublicId: args.boardPublicId,
      weeks: args.weeks ?? 8,
      userId: user.id,
    });
  }
}
