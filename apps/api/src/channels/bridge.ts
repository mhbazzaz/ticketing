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
import {
  Current,
  Database,
  User,
  staff,
  permit,
  id,
  body,
  title,
  parse,
  one,
} from "../core";
import { z } from "zod";
import { createHmac, timingSafeEqual } from "node:crypto";
import { ChannelsService } from "./channels.service";
export const phone = z.string().regex(/^\+[1-9]\d{6,14}$/);
const config = z.object({
  sms: z.enum(["twilio", "kavenegar"]),
  pbx: z.boolean(),
  messenger: z.boolean(),
  origins: z
    .array(
      z.url().refine((v) => {
        const u = new URL(v);
        return (
          u.origin === v &&
          (u.protocol === "https:" ||
            ["localhost", "127.0.0.1"].includes(u.hostname))
        );
      }),
    )
    .max(50),
  template: z.string().max(4000).includes("{{message}}"),
  widget: z.object({
    label: title,
    side: z.enum(["left", "right"]),
    greeting: title,
    agent: title,
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    service: z.boolean(),
    identified: z.boolean(),
  }),
});
const mailbox = z.object({
  alias: z.string().regex(/^[A-Z][A-Z0-9_]{0,40}$/),
  category: title,
  team: id.nullable(),
  enabled: z.boolean(),
});
const pbx = z.object({
  id: title,
  from: phone,
  to: phone,
  duration: z.number().int().nonnegative().optional(),
  recording: z.url({ protocol: /^https$/ }).optional(),
  agent: id.optional(),
  direction: z.enum(["inbound", "outbound"]).default("inbound"),
  ticket: id.optional(),
});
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
@Controller()
export class Bridge {
  constructor(
    private db: Database,
    private channels: ChannelsService,
  ) {}
  @Get("integrations") async settings(@Current() u: User) {
    staff(u, true);
    return {
      settings: (await this.db.query("select * from integrations")).rows[0],
      boxes: (await this.db.query("select * from mailboxes order by alias"))
        .rows,
      teams: (await this.db.query("select id,name from teams")).rows,
    };
  }
  @Post("integrations") save(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const c = parse(config, data);
    return one(
      this.db,
      "update integrations set sms=$1,pbx=$2,messenger=$3,origins=$4,widget=$5,template=$6 returning *",
      [c.sms, c.pbx, c.messenger, c.origins, c.widget, c.template],
    );
  }
  @Post("mailboxes") box(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const b = parse(mailbox, data);
    return one(
      this.db,
      "insert into mailboxes(alias,category,team,enabled) values($1,$2,$3,$4) on conflict(alias) do update set category=$2,team=$3,enabled=$4 returning id",
      [b.alias, b.category, b.team, b.enabled],
    );
  }
  @Post("phonebook") phone(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const p = parse(z.object({ person: id, phone }), data);
    return one(
      this.db,
      "insert into phonebook values($1,$2) on conflict(person) do update set phone=$2 returning person",
      [p.person, p.phone],
    );
  }
  @Post("dial") dial(@Current() u: User, @Body() data: unknown) {
    permit(u, "tickets");
    const d = parse(z.object({ person: id, ticket: id.optional() }), data);
    return one(
      this.db,
      `insert into outbox(kind,payload) select case when pbx then 'pbx' else 'voice' end,jsonb_build_object('to',phone,'agent',$2::int,'ticket',$3::int) from phonebook,integrations where person=$1 and visible_company($2,(select company from users where id=$1)) and ($3::int is null or exists(select from tickets where id=$3 and owner=$1)) returning id`,
      [d.person, u.id, d.ticket],
    );
  }
  @Get("calls") async log(@Current() u: User) {
    permit(u, "tickets");
    return (
      await this.db.query(
        "select c.*,u.name from calls c left join phonebook p on p.phone=case when direction='inbound' then caller else recipient end left join users u on u.id=p.person where visible_ticket($1,c.ticket) or (c.ticket is null and not exists(select from access_rules where person=$1)) order by c.created desc limit 200",
        [u.id],
      )
    ).rows;
  }
  @SetMetadata("provider", true)
  @Post("hooks/bridge/:kind")
  async ingest(
    @Param("kind") kind: string,
    @Body() data: unknown,
    @Headers("x-time") stamp: string,
    @Headers("x-signature") sig: string,
  ) {
    const cfg = (await this.db.query("select * from integrations")).rows[0];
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
    return one(
      this.db,
      `insert into calls(external_id,direction,caller,recipient,duration,agent,ticket,recording) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(external_id) do update set duration=coalesce($5,calls.duration),recording=coalesce($8,calls.recording),agent=coalesce($6,calls.agent) returning id,ticket`,
      [
        "pbx:" + c.id,
        c.direction,
        c.from,
        c.to,
        c.duration,
        c.agent,
        ticket,
        c.recording,
      ],
    );
  }
}
