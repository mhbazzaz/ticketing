import { WidgetService } from "./widget.service";
import { WidgetRepository } from "./widget.repository";
import { BridgeRepository } from "./bridge.repository";
import { Widget } from "./widget";
import { Mailbox } from "./mailbox";
import { Bridge } from "./bridge";
import { TicketsModule } from "../tickets/tickets.module";
import { OutboxService } from "./outbox.service";
import { Module } from "@nestjs/common";
import { ChannelsController } from "./channels.controller";
import { ChannelsService } from "./channels.service";
import { ChannelsRepository } from "./channels.repository";
@Module({
  imports: [TicketsModule],
  controllers: [Widget, Bridge, ChannelsController],
  providers: [
    WidgetService,
    WidgetRepository,
    BridgeRepository,
    Mailbox,
    ChannelsRepository,
    ChannelsService,
    OutboxService,
  ],
  exports: [ChannelsService],
})
export class ChannelsModule {}
