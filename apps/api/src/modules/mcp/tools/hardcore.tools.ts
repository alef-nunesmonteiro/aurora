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
  DelayReasonsSchema,
  HardcoreDayQuerySchema,
  HardcoreWeekQuerySchema,
  ReleaseHardcoreSchema,
  StartHardcoreSchema,
} from "../../hardcore/dto/hardcore.dto.js";
import { HardcoreService } from "../../hardcore/hardcore.service.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { boardPublicId } from "./public-ids.js";

const sessionPublicId = z
  .string()
  .min(12)
  .describe(
    "The Hardcore session's 12-character public ID. Get it from get_hardcore_day or start_hardcore.",
  );

const DaySchema = HardcoreDayQuerySchema.extend({ boardPublicId });
const StartSchema = StartHardcoreSchema.extend({ boardPublicId });
const ReasonsSchema = DelayReasonsSchema.extend({
  boardPublicId,
  sessionPublicId,
});
const SessionSchema = z.object({ boardPublicId, sessionPublicId });
const ReleaseSchema = ReleaseHardcoreSchema.extend({
  boardPublicId,
  sessionPublicId,
});
const WeekSchema = HardcoreWeekQuerySchema.extend({ boardPublicId });

type McpRequest = { user?: unknown } | undefined;

@UseFilters(McpExceptionFilter)
@McpController()
export class HardcoreTools {
  constructor(private readonly hardcoreService: HardcoreService) {}

  @Tool({
    name: "get_hardcore_day",
    description:
      "Hardcore Mode on a day (today by default): the times the app locked because the day was late, the one locking it now, whether the day's one snooze was used, and whether the day and the day before were closed.",
    parameters: DaySchema,
  })
  async day(
    @Payload() args: z.infer<typeof DaySchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.hardcoreService.day({ ...args, userId: user.id });
  }

  @Tool({
    name: "start_hardcore",
    description:
      "Lock the app with Hardcore Mode. trigger: behind (the day is late), yesterday (cards planned for yesterday left undone) or evening (the day is ending with cards late). Each trigger locks once a day; a closed day never locks.",
    parameters: StartSchema,
  })
  async start(
    @Payload() args: z.infer<typeof StartSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.hardcoreService.start({ ...args, userId: user.id });
  }

  @Tool({
    name: "save_delay_reasons",
    description:
      "Say why each late card is late, while Hardcore Mode is on: ran_out_of_time, got_stuck, something_came_up, underestimated, tired or distracted, with an optional note. Giving a card's reason again replaces it.",
    parameters: ReasonsSchema,
  })
  async saveReasons(
    @Payload() args: z.infer<typeof ReasonsSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.hardcoreService.saveReasons({ ...args, userId: user.id });
  }

  @Tool({
    name: "snooze_hardcore",
    description:
      'Unlock Hardcore Mode for 30 minutes ("Estou numa reunião"). Only once a day.',
    parameters: SessionSchema,
  })
  async snooze(
    @Payload() args: z.infer<typeof SessionSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.hardcoreService.snooze({ ...args, userId: user.id });
  }

  @Tool({
    name: "release_hardcore",
    description:
      "Release the app from Hardcore Mode with a delivered card. The card must already be done (complete_card). Leave cardPublicId out only when no card is left open for today: with nothing left to deliver, the app is released.",
    parameters: ReleaseSchema,
  })
  async release(
    @Payload() args: z.infer<typeof ReleaseSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.hardcoreService.release({ ...args, userId: user.id });
  }

  @Tool({
    name: "get_hardcore_week",
    description:
      "What made a week late (this week by default), next to the week before: how often the app locked and when, the reasons given, the cards most often late and the notes written. Used in the week review.",
    parameters: WeekSchema,
  })
  async week(
    @Payload() args: z.infer<typeof WeekSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.hardcoreService.week({ ...args, userId: user.id });
  }
}
