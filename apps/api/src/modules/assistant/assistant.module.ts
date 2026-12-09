import { Module } from "@nestjs/common";

import { BoardModule } from "../board/board.module.js";
import { CardModule } from "../card/card.module.js";
import { PlannerModule } from "../planner/planner.module.js";
import { AssistantController } from "./assistant.controller.js";
import { AssistantService } from "./assistant.service.js";

@Module({
  imports: [BoardModule, CardModule, PlannerModule],
  controllers: [AssistantController],
  providers: [AssistantService],
})
export class AssistantModule {}
