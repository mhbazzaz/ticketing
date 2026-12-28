import { Injectable } from "@nestjs/common";
import { Database } from "../core";
import { Filter } from "./reports.dto";
@Injectable()
export class ReportsRepository {
  constructor(private db: Database) {}
  async summarize(f: Filter) {
    const group = {
      day: "to_char(t.created at time zone 'Asia/Tehran','YYYY-MM-DD')",
      agent: "coalesce(u.name,'بدون مسئول')",
      category: "category",
      channel: "channel",
      priority: "priority",
      status: "status",
    }[f.group];
    return (
      await this.db.query(
        `select ${group} label,count(*)::int total,
count(*) filter(where status in ('resolved','closed'))::int finished,
round(avg(extract(epoch from (answered-t.created))/60),1) response_minutes,
round(avg(extract(epoch from (resolved_at-t.created))/60),1) resolution_minutes,
count(*) filter(where coalesce(answered,now())>due or missed_replies>0 or next_due<now() or coalesce(resolved_at,now())>resolve_due)::int late,
round(avg(score),2) satisfaction
from tickets t left join users u on u.id=t.agent where ($1::date is null or t.created>=($1::date::timestamp at time zone 'Asia/Tehran')) and ($2::date is null or t.created<(($2::date+1)::timestamp at time zone 'Asia/Tehran')) group by 1 order by 1`,
        [f.from, f.to],
      )
    ).rows;
  }
}
