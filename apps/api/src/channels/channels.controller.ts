import {
  Controller,
  Get,
  Post,
  Body,
  Headers,
  Header,
  Param,
  ParseIntPipe,
  SetMetadata,
} from "@nestjs/common";
import { Current, User } from "../core";
import { ChannelsService } from "./channels.service";
const provider = SetMetadata("provider", true);
@Controller()
export class ChannelsController {
  constructor(private service: ChannelsService) {}
  @provider @Post("hooks/email") email(
    @Headers("authorization") auth: string,
    @Body() data: unknown,
  ) {
    return this.service.email(auth, data);
  }
  @provider
  @Post("hooks/messages")
  @Header("Content-Type", "text/xml")
  messages(
    @Headers("x-twilio-signature") sig: string,
    @Body() data: Record<string, string>,
  ) {
    return this.service.twilio("messages", sig, data);
  }
  @provider @Post("hooks/voice") @Header("Content-Type", "text/xml") voice(
    @Headers("x-twilio-signature") sig: string,
    @Body() data: Record<string, string>,
  ) {
    return this.service.twilio("voice", sig, data);
  }
  @Post("callback/:id") callback(
    @Current() u: User,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.service.callback(u, id);
  }
  @Get("deliveries") jobs(@Current() u: User) {
    return this.service.jobs(u);
  }
  @Post("deliveries/:id") retry(
    @Current() u: User,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.service.retry(u, id);
  }
}
