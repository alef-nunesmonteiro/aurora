import { Module } from "@nestjs/common";

import { HardcoreController } from "./hardcore.controller.js";
import { HardcoreService } from "./hardcore.service.js";

@Module({
  controllers: [HardcoreController],
  providers: [HardcoreService],
  exports: [HardcoreService],
})
export class HardcoreModule {}
