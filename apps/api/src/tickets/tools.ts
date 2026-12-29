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
  User,
  Current,
  Database,
  Connection,
  permit,
  staff,
  one,
  parse,
  title,
  id,
  body,
} from "../core";
import { queue } from "./tickets.dto";
import type {
  Macro,
  ViewLibrary,
  Collaboration,
  NotificationFeed,
} from "@desk/contracts";
const macro = z.object({
  id: id.optional(),
  title,
  body,
  category: title.nullable(),
  tags: z.array(z.string().trim().min(1).max(64)).max(25),
  active: z.boolean(),
});
const view = z.object({
  id: id.optional(),
  name: title,
  filters: queue.omit({ cursor: true, take: true }),
  columns: z
    .array(z.enum(["customer", "priority", "status", "number", "time"]))
    .max(5),
  pinned: z.boolean(),
  team: id.nullable(),
});
const task = z
  .object({
    kind: z.enum(["task", "call", "meeting"]),
    invites: z.array(id).max(25).default([]),
    title,
    person: id,
    due: z.iso.datetime(),
    reminder: z.iso.datetime().nullable(),
  })
  .refine((t) => !t.reminder || Date.parse(t.reminder) <= Date.parse(t.due));
const hours = id.max(8760).nullable();
const allowed =
  "(role='admin' or (role='agent' and 'tickets'=any(permissions)))";
export async function watch(
  db: Connection,
  ticket: number,
  people: number[],
  mention: boolean,
) {
  const users = [...new Set(people)];
  if (!users.length) return;
  const found = await db.query(
    "select id from users where id=any($1) and " + allowed,
    [users],
  );
  if (found.rowCount !== users.length) throw new BadRequestException();
  await db.query(
    "insert into watchers select $1,unnest($2::int[]) on conflict do nothing",
    [ticket, users],
  );
  if (mention)
    await db.query(
      "select desk_notice(p,$1,'در گفتگو از شما نام برده شد') from unnest($2::int[]) p",
      [ticket, users],
    );
}
@Controller()
export class TicketTools {
  constructor(private db: Database) {}
  @Get("viewing/:id") async viewers(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "tickets");
    return (
      await this.db.query(
        "select id,name from viewing join users on person=id where ticket=$1 and touched>now()-interval '45 seconds' and person<>$2 and " +
          allowed,
        [key, u.id],
      )
    ).rows;
  }
  @Post("viewing/:id") async viewTicket(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "tickets");
    return one(
      this.db,
      "insert into viewing(person,ticket) select $1,id from tickets where id=$2 on conflict(person) do update set ticket=$2,touched=now() returning ticket",
      [u.id, key],
    );
  }
  @Get("macros") async macros(@Current() u: User): Promise<Macro[]> {
    if (!u.permissions?.includes("macros")) permit(u, "tickets");
    else staff(u);
    return (
      await this.db.query(
        "select * from macros where active or $1 order by title",
        [u.role === "admin" || u.permissions?.includes("macros")],
      )
    ).rows;
  }
  @Post("macros") saveMacro(@Current() u: User, @Body() data: unknown) {
    permit(u, "macros");
    const m = parse(macro, data),
      args = [m.title, m.body, m.category, m.tags, m.active];
    return m.id
      ? one(
          this.db,
          "update macros set title=$1,body=$2,category=$3,tags=$4,active=$5 where id=$6 returning *",
          [...args, m.id],
        )
      : one(
          this.db,
          "insert into macros(title,body,category,tags,active) values($1,$2,$3,$4,$5) returning *",
          args,
        );
  }
  @Delete("macros/:id") removeMacro(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "macros");
    return one(this.db, "delete from macros where id=$1 returning id", [key]);
  }
  @Post("macros/:id/render") async render(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    permit(u, "tickets");
    const { ticket } = parse(z.object({ ticket: id }), data);
    const m = await one<{ body: string; customer: string; subject: string }>(
      this.db,
      "select m.body,t.subject,u.name customer from macros m,tickets t join users u on t.owner=u.id where m.active and m.id=$1 and t.id=$2",
      [key, ticket],
    );
    const fields: Record<string, string> = {
      customer_name: m.customer,
      subject: m.subject,
      ticket_id: String(ticket),
      agent_name: u.name,
    };
    return {
      body: m.body.replace(
        /\{\{(customer_name|subject|ticket_id|agent_name)\}\}/g,
        (_, k) => fields[k],
      ),
    };
  }
  @Get("views") async views(@Current() u: User): Promise<ViewLibrary> {
    permit(u, "tickets");
    return {
      views: (
        await this.db.query(
          "select * from saved_views where owner=$1 or team in(select team from members where person=$1) order by pinned desc,name",
          [u.id],
        )
      ).rows,
      teams: (
        await this.db.query(
          "select id,name from teams join members on team=id where person=$1 order by name",
          [u.id],
        )
      ).rows,
      companies: (
        await this.db.query(
          "select id,name from companies where visible_company($1,id) order by name",
          [u.id],
        )
      ).rows,
    };
  }
  @Post("views") async saveView(@Current() u: User, @Body() data: unknown) {
    permit(u, "tickets");
    const v = parse(view, data);
    const args = [u.id, v.team, v.name, v.filters, v.columns, v.pinned];
    const ok =
      "($2::int is null or exists(select from members where person=$1 and team=$2))";
    return v.id
      ? one(
          this.db,
          "update saved_views set team=$2,name=$3,filters=$4,columns=$5,pinned=$6 where id=$7 and owner=$1 and " +
            ok +
            " returning *",
          [...args, v.id],
        )
      : one(
          this.db,
          "insert into saved_views(owner,team,name,filters,columns,pinned) select $1,$2,$3,$4,$5,$6 where " +
            ok +
            " returning *",
          args,
        );
  }
  @Delete("views/:id") removeView(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "tickets");
    return one(
      this.db,
      "delete from saved_views where id=$1 and owner=$2 returning id",
      [key, u.id],
    );
  }
  @Get("collaboration/:id") async collaboration(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ): Promise<Collaboration> {
    permit(u, "tickets");
    return one(
      this.db,
      "select array(select person from watchers where ticket=$1) watchers,coalesce((select jsonb_agg(a order by a.due) from activities a where ticket=$1),'[]') activities from tickets where id=$1",
      [key],
    );
  }
  @Post("collaboration/:id") async follow(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    permit(u, "tickets");
    const w = parse(z.object({ person: id, watch: z.boolean() }), data);
    return this.db.transaction(async (db) => {
      await one(db, "select id from tickets where id=$1 for update", [key]);
      if (w.watch) await watch(db, key, [w.person], false);
      else
        await db.query("delete from watchers where ticket=$1 and person=$2", [
          key,
          w.person,
        ]);
      return w;
    });
  }
  @Get("activities") async activities(@Current() u: User) {
    permit(u, "tickets");
    return (
      await this.db.query(
        "select * from activities where person=$1 and visible_ticket($1,ticket) and not done order by due limit 100",
        [u.id],
      )
    ).rows;
  }
  @Post("activities/:ticket") add(
    @Current() u: User,
    @Param("ticket", ParseIntPipe) ticket: number,
    @Body() data: unknown,
  ) {
    permit(u, "tickets");
    const a = parse(task, data);
    return this.db.transaction(async (db) => {
      const result = await one(
        db,
        "insert into activities(ticket,title,kind,person,due,reminder) select t.id,$2,$3,u.id,$5,$6 from users u,tickets t where t.id=$1 and u.id=$4 and " +
          allowed +
          " returning *",
        [ticket, a.title, a.kind, a.person, a.due, a.reminder],
      );
      await db.query(
        "select desk_notice($1,$2,'فعالیت جدید برای شما ثبت شد')",
        [a.person, ticket],
      );
      for (const guest of new Set(a.invites)) {
        if (guest === a.person) continue;
        await one(
          db,
          "insert into activities(ticket,title,kind,person,due,reminder) select $1,$2,$3,id,$5,$6 from users where id=$4 and visible_ticket($4,$1) and " +
            allowed +
            " returning id",
          [ticket, a.title, a.kind, guest, a.due, a.reminder],
        );
        await db.query("select desk_notice($1,$2,'دعوت به فعالیت')", [
          guest,
          ticket,
        ]);
      }
      return result;
    });
  }
  @Post("activity/:id/done") done(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "tickets");
    return one(
      this.db,
      "update activities set done=true where id=$1 and visible_ticket($2,ticket) and (person=$2 or $3) returning id",
      [key, u.id, u.role === "admin"],
    );
  }
  @Get("notices") async notices(@Current() u: User): Promise<NotificationFeed> {
    if (u.role !== "customer") permit(u, "tickets");
    const pref = await this.db.query(
      "select mail,inbox,sms from preferences where person=$1",
      [u.id],
    );
    return {
      ...(pref.rows[0] ?? { mail: false, inbox: true, sms: false }),
      items: (
        await this.db.query(
          "select id,ticket,body,seen,created from notices where person=$1 and visible_ticket($1,ticket) order by id desc limit 100",
          [u.id],
        )
      ).rows,
    };
  }
  @Post("notices/read") async read(@Current() u: User) {
    await this.db.query(
      "update notices set seen=true where person=$1 and not seen",
      [u.id],
    );
    return { ok: true };
  }
  @Post("preferences") savePreferences(
    @Current() u: User,
    @Body() data: unknown,
  ) {
    const p = parse(
      z.object({
        mail: z.boolean(),
        inbox: z.boolean(),
        sms: z.boolean().default(false),
      }),
      data,
    );
    return one(
      this.db,
      "insert into preferences values($1,$2,$3,$4) on conflict(person) do update set mail=$2,inbox=$3,sms=$4 returning mail,inbox,sms",
      [u.id, p.mail, p.inbox, p.sms],
    );
  }
  @Get("closing") closing(@Current() u: User) {
    staff(u, true);
    return one(this.db, "select resolved,waiting from closing_policy");
  }
  @Post("closing") policy(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const p = parse(z.object({ resolved: hours, waiting: hours }), data);
    return one(
      this.db,
      "update closing_policy set resolved=$1,waiting=$2,actor=$3 returning resolved,waiting",
      [p.resolved, p.waiting, u.id],
    );
  }
}
