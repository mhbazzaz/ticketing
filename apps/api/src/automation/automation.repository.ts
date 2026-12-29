import { ForbiddenException, Injectable } from "@nestjs/common";
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { AbstractRepository, one } from "../core";
import { flows, holidays } from "../database/schema";
import { flow } from "./automation.dto";
@Injectable()
export class AutomationRepository extends AbstractRepository {
  async list() {
    const [items, days] = await Promise.all([
      this.orm.select().from(flows).orderBy(desc(flows.id)),
      this.orm.select().from(holidays).orderBy(holidays.day),
    ]);
    return { flows: items, days: days.map((r) => r.day) };
  }
  save(f: z.infer<typeof flow>) {
    return one<{ id: number }>(
      this.orm,
      sql`insert into flows(category,priority,channel,agent,approval,escalate)
select category,${f.priority},${f.channel},${f.agent},${f.approval},${f.escalate} from services where category=${f.category} and
(${f.agent}::int is null or exists(select from users where id=${f.agent} and role!='customer')) and (${f.escalate}::int is null or exists(select from users where id=${f.escalate} and role!='customer')) returning id`,
    );
  }

  remove(id: number) {
    return this.required(
      this.orm
        .delete(flows)
        .where(eq(flows.id, id))
        .returning({ id: flows.id }),
    );
  }
  async holiday(day: string, remove: boolean) {
    if (remove) await this.orm.delete(holidays).where(eq(holidays.day, day));
    else await this.orm.insert(holidays).values({ day }).onConflictDoNothing();
  }
  decide(id: number, actor: number, approve: boolean, comment: string) {
    return this.transaction(async (db) => {
      await one(
        db,
        sql`select id from tickets where id=${id} and approval='pending' for update`,
      );
      const steps = await db.execute(
        sql`select id,stage,staff_matches(${actor},selector) allowed from signoffs where ticket=${id} and decided is null order by stage,id`,
      );
      if (steps.rows.length) {
        const step = steps.rows.find(
          (s) => s.stage === steps.rows[0].stage && s.allowed,
        );
        if (!step) throw new ForbiddenException();
        await db.execute(
          sql`update signoffs set actor=${actor},approved=${approve},comment=${comment},decided=now() where id=${sql.param(step.id)}`,
        );
        if (!approve)
          await db.execute(
            sql`update signoffs set decided=now() where ticket=${id} and decided is null`,
          );
      }
      await db.execute(
        sql`insert into messages(ticket,author,internal,body) values(${id},${actor},true,${
          (approve ? "درخواست تأیید شد" : "درخواست رد شد") +
          (comment ? " · " + comment : "")
        })`,
      );
      if (approve && steps.rows.length > 1) {
        await db.execute(sql`select alert_approvers(${id})`);
        await db.execute(sql`update tickets set updated=now() where id=${id}`);
        return { id };
      }
      const result = await one(
        db,
        sql`with ended as (delete from pauses where ticket=${id} returning started),
      offset_time as (select coalesce(now()-(select started from ended),interval '0') elapsed)
      update tickets set updated=clock_timestamp(),approval=${approve ? "approved" : "rejected"},status=case when ${approve} then 'working' else 'closed' end,
      due=due+elapsed,next_due=next_due+elapsed,resolve_due=resolve_due+elapsed,resolved_at=case when not ${approve} then now() end
      from offset_time where id=${id} returning id`,
      );
      await db.execute(sql`select run_engine(${id},'approval')`);
      return result;
    });
  }
  async scheduled() {
    await this.orm.execute(
      sql`delete from audit_events where id in(select id from audit_events where created<now()-make_interval(days=>(select retention from security_settings)) order by created limit 1000 for update skip locked)`,
    );
    await this.orm.execute(sql`with due as (
      select t.id,t.agent,d.deadline from tickets t
      cross join lateral (select least(case when t.answered is null then t.due end,t.next_due,t.resolve_due) deadline) d
      where t.status not in ('resolved','closed') and not exists(select from pauses where ticket=t.id) and d.deadline<now()
      and not exists(select from missed_deadlines m where m.ticket=t.id and m.deadline=d.deadline)
      order by d.deadline,t.id limit 250 for update of t skip locked
    ),claimed as (
      insert into missed_deadlines select id,deadline from due on conflict do nothing returning ticket
    )
    select desk_notice(person,ticket,'مهلت رسیدگی گذشت') from (
      select c.ticket,d.agent person from claimed c join due d on c.ticket=d.id
      union select ticket,person from claimed join watchers using(ticket)
    ) recipients where person is not null`);

    await this.orm.execute(sql`with due as (
      select id from activities where not done and reminder<=now() order by reminder limit 250 for update skip locked
    ),claimed as (update activities set reminder=null from due where activities.id=due.id returning person,ticket)
    select desk_notice(person,ticket,'یادآوری فعالیت') from claimed`);
    return (
      await this.orm.execute(sql`with ready as (
      select t.id,c.actor from tickets t cross join closing_policy c
      where t.status in ('waiting','resolved') and t.approval<>'pending'
       and t.updated<=now()-make_interval(hours=>case t.status when 'resolved' then c.resolved else c.waiting end)
      order by t.updated,t.id limit 250 for update of t skip locked
    ),closed as (
      update tickets t set status='closed',resolved_at=coalesce(t.resolved_at,now()),updated=now(),next_due=null
      from ready r where t.id=r.id returning t.id,r.actor)
    insert into messages(ticket,author,internal,body) select id,actor,true,'تیکت به‌صورت خودکار بسته شد' from closed`)
    ).rowCount;
  }
  async escalate() {
    return (
      await this.orm.execute(sql`with ready as (
select id from tickets where supervisor is not null and escalated is null and not exists(select from pauses where ticket=tickets.id) and status not in ('resolved','closed')
and least(case when answered is null then due end,next_due,resolve_due)<now()
order by least(case when answered is null then due end,next_due,resolve_due),id limit 250 for update skip locked)
update tickets t set agent=supervisor,priority='urgent',updated=clock_timestamp(),escalated=clock_timestamp() from ready where t.id=ready.id`)
    ).rowCount;
  }
}
