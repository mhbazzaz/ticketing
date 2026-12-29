import type {
  Collaboration,
  Macro,
  NotificationFeed,
  ViewLibrary,
} from "@desk/contracts";
import { BadRequestException, Injectable } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  AbstractRepository,
  bindSql,
  Connection,
  id,
  one,
  parse,
  User,
} from "../core";
import { macros, notices, saved_views } from "../database/schema";
import {
  followInput,
  macro,
  policyInput,
  savePreferencesInput,
  task,
  view,
} from "./tools.dto";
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
  const found = await db.execute(
    bindSql("select id from users where id=any($1) and " + allowed, [users]),
  );
  if (found.rowCount !== users.length) throw new BadRequestException();
  await db.execute(
    sql`insert into watchers select ${ticket},unnest(${sql.param(users)}::int[]) on conflict do nothing`,
  );
  if (mention)
    await db.execute(
      sql`select desk_notice(p,${ticket},'در گفتگو از شما نام برده شد') from unnest(${sql.param(users)}::int[]) p`,
    );
}
@Injectable()
export class TicketToolsRepository extends AbstractRepository {
  async viewers(u: User, key: number) {
    return (
      await this.orm.execute(
        bindSql(
          "select id,name from viewing join users on person=id where ticket=$1 and touched>now()-interval '45 seconds' and person<>$2 and " +
            allowed,
          [key, u.id],
        ),
      )
    ).rows;
  }
  async viewTicket(u: User, key: number) {
    return one(
      this.orm,
      sql`insert into viewing(person,ticket) select ${u.id},id from tickets where id=${key} on conflict(person) do update set ticket=${key},touched=now() returning ticket`,
    );
  }
  async macros(u: User): Promise<Macro[]> {
    return (
      await this.orm.execute<Macro>(
        sql`select * from macros where active or ${sql.param(u.role === "admin" || u.permissions?.includes("macros"))} order by title`,
      )
    ).rows;
  }
  async saveMacro(data: unknown) {
    const m = parse(macro, data),
      args = [m.title, m.body, m.category, m.tags, m.active];
    return m.id
      ? one(
          this.orm,
          bindSql(
            "update macros set title=$1,body=$2,category=$3,tags=$4,active=$5 where id=$6 returning *",
            [...args, m.id],
          ),
        )
      : one(
          this.orm,
          bindSql(
            "insert into macros(title,body,category,tags,active) values($1,$2,$3,$4,$5) returning *",
            args,
          ),
        );
  }
  removeMacro(key: number) {
    return this.required(
      this.orm
        .delete(macros)
        .where(eq(macros.id, key))
        .returning({ id: macros.id }),
    );
  }
  async render(u: User, key: number, data: unknown) {
    const { ticket } = parse(z.object({ ticket: id }), data);
    const m = await one<{ body: string; customer: string; subject: string }>(
      this.orm,
      sql`select m.body,t.subject,u.name customer from macros m,tickets t join users u on t.owner=u.id where m.active and m.id=${key} and t.id=${ticket}`,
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
  async views(u: User): Promise<ViewLibrary> {
    return {
      views: (
        await this.orm.execute<ViewLibrary["views"][number]>(
          sql`select * from saved_views where owner=${u.id} or team in(select team from members where person=${u.id}) order by pinned desc,name`,
        )
      ).rows,
      teams: (
        await this.orm.execute<ViewLibrary["teams"][number]>(
          sql`select id,name from teams join members on team=id where person=${u.id} order by name`,
        )
      ).rows,
      companies: (
        await this.orm.execute<ViewLibrary["companies"][number]>(
          sql`select id,name from companies where visible_company(${u.id},id) order by name`,
        )
      ).rows,
    };
  }
  async saveView(u: User, v: z.infer<typeof view>) {
    const args = [u.id, v.team, v.name, v.filters, v.columns, v.pinned];
    const ok =
      "($2::int is null or exists(select from members where person=$1 and team=$2))";
    return v.id
      ? one(
          this.orm,
          bindSql(
            "update saved_views set team=$2,name=$3,filters=$4,columns=$5,pinned=$6 where id=$7 and owner=$1 and " +
              ok +
              " returning *",
            [...args, v.id],
          ),
        )
      : one(
          this.orm,
          bindSql(
            "insert into saved_views(owner,team,name,filters,columns,pinned) select $1,$2,$3,$4,$5,$6 where " +
              ok +
              " returning *",
            args,
          ),
        );
  }
  removeView(u: User, key: number) {
    return this.required(
      this.orm
        .delete(saved_views)
        .where(and(eq(saved_views.id, key), eq(saved_views.owner, u.id)))
        .returning({ id: saved_views.id }),
    );
  }
  async collaboration(key: number): Promise<Collaboration> {
    return one(
      this.orm,
      sql`select array(select person from watchers where ticket=${key}) watchers,coalesce((select jsonb_agg(a order by a.due) from activities a where ticket=${key}),'[]') activities from tickets where id=${key}`,
    );
  }
  async follow(key: number, w: z.infer<typeof followInput>) {
    return this.transaction(async (db) => {
      await one(db, sql`select id from tickets where id=${key} for update`);
      if (w.watch) await watch(db, key, [w.person], false);
      else
        await db.execute(
          sql`delete from watchers where ticket=${key} and person=${w.person}`,
        );
      return w;
    });
  }
  async activities(u: User) {
    return (
      await this.orm.execute(
        sql`select * from activities where person=${u.id} and visible_ticket(${u.id},ticket) and not done order by due limit 100`,
      )
    ).rows;
  }
  async add(u: User, ticket: number, a: z.infer<typeof task>) {
    return this.transaction(async (db) => {
      const result = await one(
        db,
        bindSql(
          "insert into activities(ticket,title,kind,person,due,reminder) select t.id,$2,$3,u.id,$5,$6 from users u,tickets t where t.id=$1 and u.id=$4 and " +
            allowed +
            " returning *",
          [ticket, a.title, a.kind, a.person, a.due, a.reminder],
        ),
      );
      await db.execute(
        sql`select desk_notice(${a.person},${ticket},'فعالیت جدید برای شما ثبت شد')`,
      );
      for (const guest of new Set(a.invites)) {
        if (guest === a.person) continue;
        await one(
          db,
          bindSql(
            "insert into activities(ticket,title,kind,person,due,reminder) select $1,$2,$3,id,$5,$6 from users where id=$4 and visible_ticket($4,$1) and " +
              allowed +
              " returning id",
            [ticket, a.title, a.kind, guest, a.due, a.reminder],
          ),
        );
        await db.execute(
          sql`select desk_notice(${guest},${ticket},'دعوت به فعالیت')`,
        );
      }
      return result;
    });
  }
  async done(u: User, key: number) {
    return one(
      this.orm,
      sql`update activities set done=true where id=${key} and visible_ticket(${u.id},ticket) and (person=${u.id} or ${u.role === "admin"}) returning id`,
    );
  }
  async notices(u: User): Promise<NotificationFeed> {
    const pref = await this.orm.execute<Omit<NotificationFeed, "items">>(
      sql`select mail,inbox,sms from preferences where person=${u.id}`,
    );
    return {
      ...(pref.rows[0] ?? { mail: false, inbox: true, sms: false }),
      items: (
        await this.orm.execute<NotificationFeed["items"][number]>(
          sql`select id,ticket,body,seen,created from notices where person=${u.id} and visible_ticket(${u.id},ticket) order by id desc limit 100`,
        )
      ).rows,
    };
  }
  async read(u: User) {
    await this.orm
      .update(notices)
      .set({ seen: true })
      .where(and(eq(notices.person, u.id), eq(notices.seen, false)));
    return { ok: true };
  }
  async savePreferences(u: User, p: z.infer<typeof savePreferencesInput>) {
    return one(
      this.orm,
      sql`insert into preferences values(${u.id},${p.mail},${p.inbox},${p.sms}) on conflict(person) do update set mail=${p.mail},inbox=${p.inbox},sms=${p.sms} returning mail,inbox,sms`,
    );
  }
  async closing() {
    return one(this.orm, sql`select resolved,waiting from closing_policy`);
  }
  async policy(u: User, p: z.infer<typeof policyInput>) {
    return one(
      this.orm,
      sql`update closing_policy set resolved=${p.resolved},waiting=${p.waiting},actor=${u.id} returning resolved,waiting`,
    );
  }
}
