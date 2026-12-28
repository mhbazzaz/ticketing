import { Injectable } from "@nestjs/common";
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
  decide(id: number, actor: number, approve: boolean) {
    return this.db.transaction(async (db) => {
      const result = await one<{ id: number }>(
        db,
        "update tickets set updated=clock_timestamp(),approval=$2,status=case when $3 then 'working' else 'closed' end,resolved_at=case when not $3 then now() end where id=$1 and approval='pending' returning id",
        [id, approve ? "approved" : "rejected", approve],
      );
      await db.query(
        "insert into messages(ticket,author,internal,body) values($1,$2,true,$3)",
        [id, actor, approve ? "درخواست تأیید شد" : "درخواست رد شد"],
      );
      return result;
    });
  }
  async escalate() {
    return (
      await this.db.query(`with ready as (
select id from tickets where supervisor is not null and escalated is null and status not in ('resolved','closed')
and least(case when answered is null then due end,next_due,resolve_due)<now()
order by least(case when answered is null then due end,next_due,resolve_due),id limit 250 for update skip locked)
update tickets t set agent=supervisor,priority='urgent',updated=clock_timestamp(),escalated=clock_timestamp() from ready where t.id=ready.id`)
    ).rowCount;
  }
}
