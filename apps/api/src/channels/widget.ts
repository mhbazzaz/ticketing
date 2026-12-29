import {
  Body,
  Controller,
  Post,
  Get,
  Param,
  Options,
  Headers,
  Res,
  SetMetadata,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import type { Response } from "express";
import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import {
  Current,
  Database,
  User,
  permit,
  title,
  parse,
  body,
  id,
  one,
} from "../core";
import { Tickets } from "../tickets/tickets.service";
import { message } from "../tickets/tickets.dto";
const visitor = SetMetadata("provider", true);
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const start = z.object({
  name: title.optional(),
  email: z.email().max(254).optional(),
  category: title.optional(),
  body,
  file: message.shape.file,
});
const token = z.string().regex(/^[a-f0-9]{64}$/);
@Controller()
export class Widget {
  constructor(
    private db: Database,
    private tickets: Tickets,
  ) {}
  private async allow(origin: string, r: Response) {
    const cfg = (
      await this.db.query(
        "select widget,name from integrations cross join branding where $1=any(origins)",
        [origin],
      )
    ).rows[0];
    if (!cfg || !origin) throw new ForbiddenException();
    r.set({
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      Vary: "Origin",
    });
    return cfg;
  }
  @visitor @Options("widget/:action") async options(
    @Headers("origin") origin: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.allow(origin, res);
  }
  @visitor @Post("widget/:action") async chat(
    @Param("action") action: string,
    @Headers("origin") origin: string,
    @Res({ passthrough: true }) res: Response,
    @Body() data: unknown,
  ) {
    const cfg = await this.allow(origin, res);
    if (action === "config")
      return {
        ...cfg,
        services: cfg.widget.service
          ? (
              await this.db.query(
                "select category from services order by category",
              )
            ).rows.map((x) => x.category)
          : [],
      };
    if (action === "start") {
      const d = parse(start, data);
      if (cfg.widget.identified && (!d.name || !d.email))
        throw new ForbiddenException();
      const key = randomBytes(32).toString("hex");
      return this.db.transaction(async (db) => {
        if (
          d.email &&
          (
            await db.query(
              "select 1 from visitors where blocked and origin=$1 and lower(email)=lower($2)",
              [origin, d.email],
            )
          ).rowCount
        )
          throw new ForbiddenException();
        const { id: owner } = await one<{ id: number }>(
          db,
          "insert into users(name,email,password,role) values($1,$2,'!','customer') returning id",
          [d.name ?? "مهمان", "visitor:" + hash(key)],
        );
        const t = await this.tickets.insert(
          db,
          owner,
          owner,
          {
            category: cfg.widget.service && d.category ? d.category : "سایر",
            channel: "chat",
            body: d.body,
            file: d.file,
            subject: "گفتگوی وب · " + d.body.slice(0, 100),
            priority: "normal",
            answer: d.name ?? "مهمان",
          },
          "chat",
        );
        await db.query(
          "insert into visitors(ticket,origin,hash,email) values($1,$2,$3,$4)",
          [t.id, origin, hash(key), d.email],
        );
        await db.query("select run_engine($1,'created')", [t.id]);
        return { ticket: t.id, token: key };
      });
    }
    const d = parse(z.object({ token }), data);
    return this.db.transaction(async (db) => {
      const t = await one<{
        ticket: number;
        owner: number;
        archived: boolean;
        status: string;
      }>(
        db,
        "select ticket,owner,archived,status from visitors join tickets on ticket=id where hash=$1 and origin=$2 and expires>now() and not blocked for update",
        [hash(d.token), origin],
      );
      if (action === "file") {
        const { mid } = parse(z.object({ mid: id }), data);
        return one(
          db,
          "select filename,encode(attachment,'base64') data from messages where ticket=$1 and id=$2 and not internal and attachment is not null",
          [t.ticket, mid],
        );
      }
      if (action === "send") {
        if (t.archived) throw new ConflictException();
        const m = parse(message.pick({ body: true, file: true }), data);
        await this.tickets.follow(db, t.owner, t.ticket, m.body, m.file);
      } else if (action === "rate") {
        const { score } = parse(z.object({ score: id.max(5) }), data);
        await db.query("update tickets set score=$1 where id=$2", [
          score,
          t.ticket,
        ]);
      } else if (action !== "read") throw new ForbiddenException();
      const rows = (
        await db.query(
          "select id,body,created,author=$1 as mine,filename from messages where ticket=$2 and not internal order by id desc limit 100",
          [t.owner, t.ticket],
        )
      ).rows;
      return { archived: t.archived, messages: rows.reverse() };
    });
  }
  @Get("chats") async list(@Current() u: User) {
    permit(u, "tickets");
    permit(u, "chat");
    return (
      await this.db.query(
        `select t.id,t.created,t.answered,t.status,t.score,t.subject,t.agent,u.name,v.email,v.blocked,v.archived,v.ticket is not null as visitor from tickets t left join visitors v on v.ticket=t.id join users u on u.id=t.owner where visible_ticket($1,t.id) and channel='chat' order by t.updated desc limit 200`,
        [u.id],
      )
    ).rows;
  }
  @Post("chats") manage(@Current() u: User, @Body() data: unknown) {
    permit(u, "tickets");
    permit(u, "chat");
    const d = parse(
      z.object({
        ticket: id,
        action: z.enum(["archive", "block", "team", "resume", "convert"]),
        team: id.optional(),
      }),
      data,
    );
    return this.db.transaction(async (db) => {
      await one(
        db,
        "select id from tickets where id=$1 and channel='chat' for update",
        [d.ticket],
      );
      if (d.action === "team") {
        permit(u, "assign");
        return one(
          db,
          "insert into ticket_team values($1,$2) on conflict(ticket) do update set team=$2 returning ticket",
          [d.ticket, d.team],
        );
      }
      if (d.action === "convert")
        return one(
          db,
          "update tickets set channel='portal',updated=now() where id=$1 returning id",
          [d.ticket],
        );
      return one(
        db,
        "update visitors set archived=$2,blocked=$3 where ticket=$1 returning ticket",
        [d.ticket, d.action !== "resume", d.action === "block"],
      );
    });
  }
}
