import { Module } from "@nestjs/common";

import { WeekController } from "./week.controller.js";
import { WeekScheduler } from "./week.scheduler.js";
import { WeekService } from "./week.service.js";

@Module({
  controllers: [WeekController],
  providers: [WeekService, WeekScheduler],
  exports: [WeekService],
})
export class WeekModule {}
