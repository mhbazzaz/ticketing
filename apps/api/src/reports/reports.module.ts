import { BoardsRepository } from "./boards.repository";
import { Boards } from "./boards";
import { Module } from "@nestjs/common";
import { ReportsController } from "./reports.controller";
import { ReportsService } from "./reports.service";
import { ReportsRepository } from "./reports.repository";
@Module({
  imports: [],
  controllers: [Boards, ReportsController],
  providers: [BoardsRepository, ReportsRepository, ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
