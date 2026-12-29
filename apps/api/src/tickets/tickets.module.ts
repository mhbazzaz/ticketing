import { TicketToolsRepository } from "./tools.repository";
import { TicketTools } from "./tools";
import { LiveController } from "./live.controller";
import { LiveService } from "./live.service";
import { Module } from "@nestjs/common";
import { TicketController } from "./tickets.controller";
import { Tickets } from "./tickets.service";
import { TicketsRepository } from "./tickets.repository";
@Module({
  imports: [],
  controllers: [TicketTools, TicketController, LiveController],
  providers: [TicketToolsRepository, TicketsRepository, Tickets, LiveService],
  exports: [Tickets],
})
export class TicketsModule {}
