import { Injectable, ForbiddenException } from "@nestjs/common";
import { Database, one } from "../core";
import { z } from "zod";
import { flow } from "./automation.dto";
@Injectable()
export class AutomationRepository {
  constructor(private db: Database) {}
  async list() {
    const [flows, days] = await Promise.all([
      this.db.query("select * from flows order by id desc"),
      this.db.query("select day::text from holidays order by day"),
    ]);
    return { flows: flows.rows, days: days.rows.map((r) => r.day) };
  }
  save(f: z.infer<typeof flow>) {
    return one<{ id: number }>(
      this.db,
      `insert into flows(category,priority,channel,agent,approval,escalate)
select category,$2,$3,$4,$5,$6 from services where category=$1 and
($4::int is null or exists(select from users where id=$4 and role!='customer')) and ($6::int is null or exists(select from users where id=$6 and role!='customer')) returning id`,
      [f.category, f.priority, f.channel, f.agent, f.approval, f.escalate],
    );
  }
  remove(id: number) {
    return one<{ id: number }>(
      this.db,
      "delete from flows where id=$1 returning id",
      [id],
    );
  }
  async holiday(day: string, remove: boolean) {
    await this.db.query(
      remove
        ? "delete from holidays where day=$1"
        : "insert into holidays values($1) on conflict do nothing",
      [day],
    );
  }
  decide(id: number, actor: number, approve: boolean, comment: string) {
    return this.db.transaction(async (db) => {
      await one(
        db,
        "select id from tickets where id=$1 and approval='pending' for update",
        [id],
      );
      const steps = await db.query(
        "select id,stage,staff_matches($2,selector) allowed from signoffs where ticket=$1 and decided is null order by stage,id",
        [id, actor],
      );
      if (steps.rows.length) {
        const step = steps.rows.find(
          (s) => s.stage === steps.rows[0].stage && s.allowed,
        );
        if (!step) throw new ForbiddenException();
        await db.query(
          "update signoffs set actor=$2,approved=$3,comment=$4,decided=now() where id=$1",
          [step.id, actor, approve, comment],
        );
        if (!approve)
          await db.query(
            "update signoffs set decided=now() where ticket=$1 and decided is null",
            [id],
          );
      }
      await db.query(
        "insert into messages(ticket,author,internal,body) values($1,$2,true,$3)",
        [
          id,
          actor,
          (approve ? "درخواست تأیید شد" : "درخواست رد شد") +
            (comment ? " · " + comment : ""),
        ],
      );
      if (approve && steps.rows.length > 1) {
        await db.query("select alert_approvers($1)", [id]);
        await db.query("update tickets set updated=now() where id=$1", [id]);
        return { id };
      }
      const result = await one(
        db,
        `with ended as (delete from pauses where ticket=$1 returning started),
      offset_time as (select coalesce(now()-(select started from ended),interval '0') elapsed)
      update tickets set updated=clock_timestamp(),approval=$2,status=case when $3 then 'working' else 'closed' end,
      due=due+elapsed,next_due=next_due+elapsed,resolve_due=resolve_due+elapsed,resolved_at=case when not $3 then now() end
      from offset_time where id=$1 returning id`,
        [id, approve ? "approved" : "rejected", approve],
      );
      await db.query("select run_engine($1,'approval')", [id]);
      return result;
    });
  }
  async scheduled() {
    await this.db.query(
      "delete from audit_events where id in(select id from audit_events where created<now()-make_interval(days=>(select retention from security_settings)) order by created limit 1000 for update skip locked)",
    );
    await this.db.query(`with due as (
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

    await this.db.query(`with due as (
      select id from activities where not done and reminder<=now() order by reminder limit 250 for update skip locked
    ),claimed as (update activities set reminder=null from due where activities.id=due.id returning person,ticket)
    select desk_notice(person,ticket,'یادآوری فعالیت') from claimed`);
    return (
      await this.db.query(`with ready as (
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
      await this.db.query(`with ready as (
select id from tickets where supervisor is not null and escalated is null and not exists(select from pauses where ticket=tickets.id) and status not in ('resolved','closed')
and least(case when answered is null then due end,next_due,resolve_due)<now()
order by least(case when answered is null then due end,next_due,resolve_due),id limit 250 for update skip locked)
update tickets t set agent=supervisor,priority='urgent',updated=clock_timestamp(),escalated=clock_timestamp() from ready where t.id=ready.id`)
    ).rowCount;
  }
}
