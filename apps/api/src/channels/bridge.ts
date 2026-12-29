import {
  Controller,
  Post,
  Get,
  Body,
  Headers,
  Param,
  SetMetadata,
  UnauthorizedException,
  ForbiddenException,
} from "@nestjs/common";
import { Current, User, staff, permit, body, title, parse } from "../core";
import { z } from "zod";
import { createHmac, timingSafeEqual } from "node:crypto";
import { ChannelsService } from "./channels.service";
import { config, mailbox, pbx, phoneInput, dialInput } from "./bridge.dto";
import { BridgeRepository } from "./bridge.repository";
export function sign(secret: string, stamp: string, data: unknown) {
  return createHmac("sha256", secret)
    .update(stamp + "." + JSON.stringify(data))
    .digest("hex");
}
export function verify(
  secret: string | undefined,
  stamp: string,
  signature: string,
  data: unknown,
) {
  if (
    !secret ||
    secret.length < 32 ||
    !/^\d{10}$/.test(stamp) ||
    Math.abs(Date.now() / 1000 - Number(stamp)) > 300 ||
    !signature ||
    !/^[a-f0-9]{64}$/.test(signature) ||
    !timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(sign(secret, stamp, data)),
    )
  )
    throw new UnauthorizedException();
}
export { phone } from "./bridge.dto";
@Controller()
export class Bridge {
  constructor(
    private repository: BridgeRepository,
    private channels: ChannelsService,
  ) {}
  @Get("integrations") async settings(@Current() u: User) {
    staff(u, true);
    return this.repository.settings();
  }
  @Post("integrations") save(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const c = parse(config, data);
    return this.repository.save(c);
  }
  @Post("mailboxes") box(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const b = parse(mailbox, data);
    return this.repository.box(b);
  }
  @Post("phonebook") phone(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const p = parse(phoneInput, data);
    return this.repository.phone(p);
  }
  @Post("dial") dial(@Current() u: User, @Body() data: unknown) {
    permit(u, "tickets");
    const d = parse(dialInput, data);
    return this.repository.dial(u, d);
  }
  @Get("calls") async log(@Current() u: User) {
    permit(u, "tickets");
    return this.repository.log(u);
  }
  @SetMetadata("provider", true)
  @Post("hooks/bridge/:kind")
  async ingest(
    @Param("kind") kind: string,
    @Body() data: unknown,
    @Headers("x-time") stamp: string,
    @Headers("x-signature") sig: string,
  ) {
    const cfg = await this.repository.settingsForInbound();
    if (kind === "messenger" && cfg.messenger) {
      verify(process.env.MESSENGER_SECRET, stamp, sig, data);
      return this.channels.receive({
        ...parse(z.object({ from: title, id: title, body }), data),
        channel: "messenger",
        subject: "پیام جدید",
      });
    }
    if (kind !== "pbx" || !cfg.pbx) throw new ForbiddenException();
    verify(process.env.PBX_SECRET, stamp, sig, data);
    const c = parse(pbx, data);
    const ticket =
      c.direction === "inbound"
        ? (
            await this.channels.receive({
              id: "pbx:" + c.id,
              from: c.from,
              channel: "phone",
              subject: "تماس تلفنی",
              body: c.from,
            })
          ).ticket
        : c.ticket;
    return this.repository.ingest(c, ticket);
  }
}
