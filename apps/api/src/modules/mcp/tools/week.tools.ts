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
  CloseDaySchema,
  ConfigureWeekSchema,
  DayQuerySchema,
  DayStreakQuerySchema,
} from "../../week/dto/week.dto.js";
import { WeekService } from "../../week/week.service.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { boardPublicId } from "./public-ids.js";

const BoardIdSchema = z.object({ boardPublicId });
const BoardDaySchema = DayQuerySchema.extend(BoardIdSchema.shape);
const DayStreakWithBoardSchema = DayStreakQuerySchema.extend(
  BoardIdSchema.shape,
);
const CloseBoardDaySchema = BoardDaySchema.extend(CloseDaySchema.shape);
const ConfigureWeekWithBoardSchema = ConfigureWeekSchema.extend(
  BoardIdSchema.shape,
);

type McpRequest = { user?: unknown } | undefined;

@UseFilters(McpExceptionFilter)
@McpController()
export class WeekTools {
  constructor(private readonly weekService: WeekService) {}

  @Tool({
    name: "get_board_week",
    description:
      "Get a board's week planner and method settings: week mode, time zone, card title pattern (and its hint), today's date there, the Monday of the planned week, and each list's kind (inbox, day, waiting, backlog, done or normal) with the date of day lists.",
    parameters: BoardIdSchema,
  })
  async getBoardWeek(
    @Payload() args: z.infer<typeof BoardIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.weekService.get({ ...args, userId: user.id });
  }

  @Tool({
    name: "configure_board_week",
    description:
      "Set up a board's week planner and method: turn week mode on or off, set the time zone, set the card title pattern (regular expression plus a hint in words; null turns it off), and mark lists as inbox, day (with an ISO weekday, 1 = Monday … 7 = Sunday), waiting, backlog, done or normal. Day lists get the planned week's date and are renamed like 'Seg 30/11'. A board can have one inbox and one done list.",
    parameters: ConfigureWeekWithBoardSchema,
  })
  async configureBoardWeek(
    @Payload() args: z.infer<typeof ConfigureWeekWithBoardSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.weekService.configure({ ...args, userId: user.id });
  }

  @Tool({
    name: "rollover_board_week",
    description:
      "Turn the week over now (it also happens on its own every Sunday at 20:00): cards with status done in the day lists go to the done list, ongoing cards stay on their weekday, the others go to the inbox to be planned again, and the day lists take next week's dates. Does nothing if the week already turned.",
    parameters: BoardIdSchema,
  })
  async rolloverBoardWeek(
    @Payload() args: z.infer<typeof BoardIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.weekService.rollover({ ...args, userId: user.id });
  }

  @Tool({
    name: "get_left_behind_cards",
    description:
      "Cards planned for a day that has passed and still open, oldest first, each with the day it was planned for (plannedDay) and how many days ago. Nothing moves them to today on its own: each one waits for a decision, made with schedule_card (today or another day), postpone_card (another day list or the backlog) or cancel_card. Cards left behind longer than parkAfterDays go to the backlog by themselves.",
    parameters: BoardIdSchema,
  })
  async getLeftBehindCards(
    @Payload() args: z.infer<typeof BoardIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.weekService.leftBehind({ ...args, userId: user.id });
  }

  @Tool({
    name: "get_board_day",
    description:
      "Whether a day (today by default) was planned with 'Planejar o dia' and closed with 'Encerrar o dia' on a board: the times (or null) and the note written when closing. Until a day is planned, the app opens the planning ritual when it starts.",
    parameters: BoardDaySchema,
  })
  async getBoardDay(
    @Payload() args: z.infer<typeof BoardDaySchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.weekService.day({ ...args, userId: user.id });
  }

  @Tool({
    name: "plan_board_day",
    description:
      "Mark a day (today by default) as planned, as 'Começar o dia' does at the end of the planning ritual. Decide the cards from get_left_behind_cards and give today's cards a time first. Planning again keeps the first time.",
    parameters: BoardDaySchema,
  })
  async planBoardDay(
    @Payload() args: z.infer<typeof BoardDaySchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.weekService.planDay({ ...args, userId: user.id });
  }

  @Tool({
    name: "close_board_day",
    description:
      "Close a day (today by default), as 'Encerrar o dia' does, with an optional one-line note. Refused while any card planned for that day is still open: deliver it (complete_card), postpone it (postpone_card, e.g. with tomorrow's date) or cancel it (cancel_card) first. Closing again updates the note.",
    parameters: CloseBoardDaySchema,
  })
  async closeBoardDay(
    @Payload() args: z.infer<typeof CloseBoardDaySchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.weekService.closeDay({ ...args, userId: user.id });
  }

  @Tool({
    name: "get_day_streak",
    description:
      "The flame: how many days in a row were closed with 'Encerrar o dia', the best run, whether today counts and is closed, and each day of the last weeks (counts = had something planned; closed). Days with nothing planned are skipped; one missed day doesn't break the streak, two in a row do.",
    parameters: DayStreakWithBoardSchema,
  })
  async getDayStreak(
    @Payload() args: z.infer<typeof DayStreakWithBoardSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.weekService.dayStreak({ ...args, userId: user.id });
  }
}
