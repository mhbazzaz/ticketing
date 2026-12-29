import { EngineRepository } from "./engine.repository";
import { Engine } from "./engine";
import { Module } from "@nestjs/common";
import { AutomationController } from "./automation.controller";
import { AutomationService } from "./automation.service";
import { AutomationRepository } from "./automation.repository";
@Module({
  imports: [],
  controllers: [Engine, AutomationController],
  providers: [EngineRepository, AutomationRepository, AutomationService],
  exports: [AutomationService],
})
export class AutomationModule {}
