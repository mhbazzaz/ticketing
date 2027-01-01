import { Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { AbstractRepository, bindSql } from "../core";
import { Filter } from "./reports.dto";
@Injectable()
export class ReportsRepository extends AbstractRepository {
  async dashboard(uid: number) {
    return (
      await this.orm.execute(sql`with totals as (
select status,agent,count(*)::int n,
count(*) filter(where coalesce(answered,now())>due) as late,
sum(missed_replies+case when next_due<now() then 1 else 0 end) as missed,
count(*) filter(where coalesce(resolved_at,now())>resolve_due) as delayed,
sum(score) score,count(score) votes from tickets where (not (select restricted_agent(${uid})) or visible_ticket(${uid},id)) group by status,agent)
select coalesce(sum(n),0)::int total,
coalesce(sum(n) filter(where status not in ('resolved','closed')),0)::int active,
coalesce(sum(late),0)::int late,coalesce(sum(missed),0)::int missed,
coalesce(sum(delayed),0)::int delayed,round(sum(score)/nullif(sum(votes),0),1)::float satisfaction,
(select jsonb_object_agg(status,amount) from (select status,sum(n) amount from totals group by status) s) statuses,
(select jsonb_object_agg(agent,amount) from (select agent,sum(n) amount from totals where agent is not null and status not in ('resolved','closed') group by agent) a) workload
from totals`)
    ).rows[0];
  }
  async summarize(f: Filter, uid: number) {
    const group = {
      tag: "coalesce(g.name,'بدون برچسب')",
      day: "to_char(t.created at time zone 'Asia/Tehran','YYYY-MM-DD')",
      agent: "coalesce(u.name,'بدون مسئول')",
      category: "category",
      channel: "channel",
      priority: "priority",
      status: "status",
    }[f.group];
    const grouped = `select ${group} label,count(*)::int total,
count(*) filter(where status in ('resolved','closed'))::int finished,
round(avg(extract(epoch from (answered-t.created))/60),1) response_minutes,
round(avg(extract(epoch from (resolved_at-t.created))/60),1) resolution_minutes,
count(*) filter(where coalesce(answered,now())>due or missed_replies>0 or next_due<now() or coalesce(resolved_at,now())>resolve_due)::int late,
round(avg(score),2) satisfaction
from tickets t left join users u on u.id=t.agent ${f.group === "tag" ? "left join ticket_tags tt on tt.ticket=t.id left join tags g on g.id=tt.tag" : ""} where (not (select restricted_agent($3)) or visible_ticket($3,t.id)) and ($1::date is null or t.created>=($1::date::timestamp at time zone 'Asia/Tehran')) and ($2::date is null or t.created<(($2::date+1)::timestamp at time zone 'Asia/Tehran')) group by 1`;
    const args = [f.from, f.to, uid];
    if (!f.page)
      return (
        await this.orm.execute(bindSql(grouped + " order by 1", args))
      ).rows;
    const size = f.size ?? 10;
    const total = Number(
      (
        await this.orm.execute(
          bindSql(`select count(*)::int total from (${grouped}) s`, args),
        )
      ).rows[0].total,
    );
    const rows = (
      await this.orm.execute(
        bindSql(
          `select * from (${grouped}) s order by 1 limit $4 offset $5`,
          [...args, size, (f.page - 1) * size],
        ),
      )
    ).rows;
    return { rows, total, page: f.page, size };
  }
}
