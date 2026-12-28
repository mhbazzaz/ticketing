import { Module } from "@nestjs/common";
import { SurveysController } from "./surveys.controller";
import { SurveysService } from "./surveys.service";
import { SurveysRepository } from "./surveys.repository";
@Module({
  imports: [],
  controllers: [SurveysController],
  providers: [SurveysRepository, SurveysService],
  exports: [SurveysService],
})
export class SurveysModule {}
