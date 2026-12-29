import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from "@nestjs/common";
import { z } from "zod";
import {
  Current,
  Database,
  User,
  staff,
  permit,
  id,
  title,
  parse,
  one,
} from "../core";
import { fields, priority } from "../tickets/tickets.dto";

const match = z
  .object({
    priority: priority.optional(),
    status: fields.shape.status.optional(),
    channel: title.optional(),
    team: id.optional(),
    company: id.optional(),
    tag: id.optional(),
    business: z.boolean().optional(),
    type: z.enum(["customer", "provider"]).optional(),
    field: id.optional(),
    answer: z.string().min(1).max(4000).optional(),
  })
  .strict()
  .refine((c) => !!c.field === !!c.answer);
const actions = z
  .object({
    priority: priority.optional(),
    status: fields.shape.status.optional(),
    team: id.optional(),
    agent: id.optional(),
    strategy: z
      .enum(["fixed", "least_open", "round_robin", "skill"])
      .optional(),
    tag: id.optional(),
    watcher: id.optional(),
    notify: id.optional(),
    notifyTeam: id.optional(),
    field: id.optional(),
    answer: z.string().min(1).max(4000).optional(),
    task: title.optional(),
    person: id.optional(),
    hours: id.max(8760).optional(),
    escalate: id.optional(),
    macro: id.optional(),
    webhook: id.optional(),
    approvers: z
      .array(
        z.string().regex(/^(role:(admin|agent)|(user|team):[1-9][0-9]{0,8})$/),
      )
      .min(1)
      .max(20)
      .optional(),
    parallel: z.boolean().optional(),
    pause: z.boolean().optional(),
  })
  .strict()
  .refine(
    (a) =>
      Object.keys(a).length > 0 &&
      !!a.answer === !!a.field &&
      (!a.task || (a.hours && a.person)) &&
      (!a.strategy || (a.strategy === "fixed" ? a.agent : a.team)),
  );
const rule = z.object({
  name: title,
  event: z.enum([
    "created",
    "updated",
    "reply",
    "status",
    "assigned",
    "breach",
    "approval",
    "survey",
    "chat",
  ]),
  position: z.number().int().min(0).max(10000),
  enabled: z.boolean(),
  stop: z.boolean(),
  category: title.nullable(),
  conditions: match,
  actions,
});
@Controller("engine")
export class Engine {
  constructor(private db: Database) {}
  @Get() async list(@Current() u: User) {
    staff(u, true);
    return {
      rules: (
        await this.db.query("select * from engine_rules order by position,id")
      ).rows,
      hooks: (
        await this.db.query("select id,name from endpoints where enabled")
      ).rows,
      skills: (await this.db.query("select * from skills")).rows,
    };
  }
  @Post("skills") async skills(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const f = parse(
      z.object({ person: id, category: title, enabled: z.boolean() }),
      data,
    );
    return one(
      this.db,
      f.enabled
        ? "insert into skills select id,$2 from users where id=$1 and role!='customer' on conflict(person,category) do update set person=excluded.person returning *"
        : "delete from skills where person=$1 and category=$2 returning *",
      [f.person, f.category],
    );
  }
  @Post() async create(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const r = parse(rule, data),
      a = r.actions;
    if (a.macro && !["created", "chat"].includes(r.event))
      throw new BadRequestException();
    return this.db.transaction(async (db) => {
      for (const selector of a.approvers ?? [])
        if (
          !(
            await db.query(
              "select from users where staff_matches(id,$1) limit 1",
              [selector],
            )
          ).rowCount
        )
          throw new BadRequestException("تأییدکننده مجاز پیدا نشد");
      for (const uid of [a.agent, a.person, a.escalate, a.watcher, a.notify])
        if (uid)
          await one(
            db,
            "select id from users where id=$1 and (role='admin' or role='agent' and 'tickets'=any(permissions))",
            [uid],
          );
      if (a.team) await one(db, "select id from teams where id=$1", [a.team]);
      return one(
        db,
        "insert into engine_rules(name,actor,event,position,enabled,stop,category,conditions,actions) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id",
        [
          r.name,
          u.id,
          r.event,
          r.position,
          r.enabled,
          r.stop,
          r.category,
          r.conditions,
          r.actions,
        ],
      );
    });
  }
  @Post(":id/enabled") enable(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    staff(u, true);
    return one(
      this.db,
      "update engine_rules set enabled=$2 where id=$1 returning id",
      [key, parse(z.object({ enabled: z.boolean() }), data).enabled],
    );
  }
  @Delete(":id") remove(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    staff(u, true);
    return one(this.db, "delete from engine_rules where id=$1 returning id", [
      key,
    ]);
  }
  @Get("pending/:id") async pending(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "approve");
    return (
      await this.db.query(
        "select id,stage,selector,actor,approved,comment,decided,staff_matches($2,selector) and decided is null and stage=(select min(stage) from signoffs where ticket=$1 and decided is null) eligible from signoffs where ticket=$1 order by id",
        [key, u.id],
      )
    ).rows;
  }
}
