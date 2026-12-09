import { BadRequestException, UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import {
  DayAgendaQuerySchema,
  ScheduleCardSchema,
  WeekAgendaQuerySchema,
} from "../../planner/dto/planner.dto.js";
import { PlannerService } from "../../planner/planner.service.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { boardPublicId, cardPublicId } from "./public-ids.js";

const CardIdSchema = z.object({ cardPublicId });
const ScheduleWithIdSchema = z.object({
  cardPublicId,
  startAt: ScheduleCardSchema.shape.startAt,
  endAt: ScheduleCardSchema.shape.endAt,
});
const DayAgendaWithBoardSchema = DayAgendaQuerySchema.extend({ boardPublicId });
const WeekAgendaWithBoardSchema = WeekAgendaQuerySchema.extend({
  boardPublicId,
});

type McpRequest = { user?: unknown } | undefined;

@UseFilters(McpExceptionFilter)
@McpController()
export class PlannerTools {
  constructor(private readonly plannerService: PlannerService) {}

  @Tool({
    name: "schedule_card",
    description:
      "Give a card a time slot (ISO 8601 with offset, e.g. 2026-11-30T08:50:00-04:00). On week-mode boards the card moves to that day's list, and a title like '[Projeto] Ddd DD/MM HH:MM–HH:MM · …' gets its day and time rewritten. Overlaps are allowed; get_day_agenda reports them.",
    parameters: ScheduleWithIdSchema,
  })
  async scheduleCard(
    @Payload() args: z.infer<typeof ScheduleWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    if (args.endAt <= args.startAt)
      throw new BadRequestException("endAt must be after startAt");
    return this.plannerService.schedule({
      ...args,
      userId: user.id,
      userName: user.name,
    });
  }

  @Tool({
    name: "unschedule_card",
    description:
      "Remove a card's time slot. The card stays in its list and keeps its title.",
    parameters: CardIdSchema,
  })
  async unscheduleCard(
    @Payload() args: z.infer<typeof CardIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.plannerService.unschedule({
      ...args,
      userId: user.id,
      userName: user.name,
    });
  }

  @Tool({
    name: "get_day_agenda",
    description:
      "A board's agenda for one day (YYYY-MM-DD in the board's time zone; default today): scheduled cards with their times, the day list's cards still without a slot, overlapping pairs, and the method's capacity checks (more than 6 cards, overlaps, no free hour between 07:00 and 22:00). Use it to plan and review the day.",
    parameters: DayAgendaWithBoardSchema,
  })
  async getDayAgenda(
    @Payload() args: z.infer<typeof DayAgendaWithBoardSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.plannerService.day({ ...args, userId: user.id });
  }

  @Tool({
    name: "get_week_agenda",
    description:
      "A board's agenda for a whole week (weekStart = Monday, YYYY-MM-DD; default the planned week): the day agenda for each of the seven days.",
    parameters: WeekAgendaWithBoardSchema,
  })
  async getWeekAgenda(
    @Payload() args: z.infer<typeof WeekAgendaWithBoardSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.plannerService.week({ ...args, userId: user.id });
  }
}
