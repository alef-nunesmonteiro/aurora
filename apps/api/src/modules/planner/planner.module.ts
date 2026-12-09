import { Module } from "@nestjs/common";

import { CardModule } from "../card/card.module.js";
import {
  BoardAgendaController,
  CardScheduleController,
} from "./planner.controller.js";
import { PlannerService } from "./planner.service.js";
import { RoutineController } from "./routine.controller.js";
import { RoutineService } from "./routine.service.js";

@Module({
  imports: [CardModule],
  controllers: [
    CardScheduleController,
    BoardAgendaController,
    RoutineController,
  ],
  providers: [PlannerService, RoutineService],
  exports: [PlannerService, RoutineService],
})
export class PlannerModule {}
