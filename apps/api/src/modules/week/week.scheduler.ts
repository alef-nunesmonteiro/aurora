import type {
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from "@nestjs/common";
import { Injectable } from "@nestjs/common";

import { WeekService } from "./week.service.js";

const CHECK_EVERY_MS = 5 * 60_000;
const FIRST_CHECK_MS = 30_000;

/**
 * Rolls week-mode boards over once their Sunday 20:00 has passed, and moves
 * cards left behind for weeks to the backlog. A day's leftovers stay where
 * they are: deciding where they go is the person's call. Polling
 * instead of firing a cron at 20:00 also catches up a week missed while the
 * computer was off; the rollover itself is idempotent.
 */
@Injectable()
export class WeekScheduler
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly weekService: WeekService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === "test") return;

    const run = async () => {
      await this.weekService.rolloverDueBoards();
      await this.weekService.parkStaleLeftBehind();
    };
    this.timers.push(
      setTimeout(() => void run(), FIRST_CHECK_MS).unref(),
      setInterval(() => void run(), CHECK_EVERY_MS).unref(),
    );
  }

  onApplicationShutdown() {
    for (const timer of this.timers) clearTimeout(timer);
  }
}
