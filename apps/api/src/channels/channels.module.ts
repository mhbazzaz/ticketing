import { TicketsModule } from "../tickets/tickets.module";
import { OutboxService } from "./outbox.service";
import { Module } from "@nestjs/common";
import { ChannelsController } from "./channels.controller";
import { ChannelsService } from "./channels.service";
import { ChannelsRepository } from "./channels.repository";
@Module({
  imports: [TicketsModule],
  controllers: [ChannelsController],
  providers: [ChannelsRepository, ChannelsService, OutboxService],
  exports: [ChannelsService],
})
export class ChannelsModule {}
