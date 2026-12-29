import {
  Controller,
  Get,
  Post,
  Body,
  Delete,
  Param,
  ParseIntPipe,
} from "@nestjs/common";
import {
  Current,
  Database,
  User,
  permit,
  parse,
  id,
  title,
  one,
} from "../core";
import { z } from "zod";
const keys = z.enum([
  "day",
  "agent",
  "category",
  "status",
  "priority",
  "channel",
  "age",
  "survey",
  "source",
  "direction",
  "article",
  "outcome",
]);
const widget = z
  .object({
    dataset: z.enum(["tickets", "surveys", "calls", "knowledge"]),
    group: keys,
    second: keys.optional(),
    metric: z.enum([
      "count",
      "response",
      "resolution",
      "late",
      "csat",
      "duration",
      "points",
    ]),
    chart: z.enum(["table", "line", "bar", "kpi"]),
    wide: z.boolean(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    category: title.optional(),
  })
  .refine((w) => {
    const allowed = {
      tickets: [
        "day",
        "agent",
        "category",
        "status",
        "priority",
        "channel",
        "age",
      ],
      surveys: ["day", "agent", "category", "survey", "source"],
      calls: ["day", "agent", "category", "direction"],
      knowledge: ["day", "category", "article", "outcome"],
    }[w.dataset];
    return (
      allowed.includes(w.group) &&
      (!w.second || allowed.includes(w.second)) &&
      (!w.from || !w.to || w.from <= w.to) &&
      (w.metric === "count" ||
        {
          tickets: ["response", "resolution", "late", "csat"],
          knowledge: [],
          calls: ["duration"],
          surveys: ["points"],
        }[w.dataset].includes(w.metric as never))
    );
  });
const board = z.object({
  id: id.optional(),
  version: id.optional(),
  name: title,
  team: id.nullable(),
  person: id.nullable(),
  editable: z.boolean(),
  widgets: z.array(widget).min(1).max(16),
});
const shared =
  "(person=$1 or team in(select team from members where person=$1))";
@Controller("boards")
export class Boards {
  constructor(private db: Database) {}
  @Get() async list(@Current() u: User) {
    permit(u, "reports");
    return {
      boards: (
        await this.db.query(
          `select * from boards where owner=$1 or ${shared} order by id`,
          [u.id],
        )
      ).rows,
      teams: (
        await this.db.query(
          "select id,name from teams where $1 or id in(select team from members where person=$2)",
          [u.role === "admin", u.id],
        )
      ).rows,
    };
  }
  @Post() save(@Current() u: User, @Body() data: unknown) {
    permit(u, "reports");
    const b = parse(board, data);
    const args = [
      u.id,
      b.name,
      JSON.stringify(b.widgets),
      b.team,
      b.person,
      b.editable,
    ];
    if (!b.id)
      return one(
        this.db,
        "insert into boards(owner,name,widgets,team,person,editable) values($1,$2,$3,$4,$5,$6) returning *",
        args,
      );
    return one(
      this.db,
      `update boards set name=$2,widgets=$3,team=case when owner=$1 then $4 else team end,person=case when owner=$1 then $5 else person end,editable=case when owner=$1 then $6 else editable end,version=version+1 where id=$7 and version=$8 and (owner=$1 or (editable and ${shared})) returning *`,
      [...args, b.id, b.version],
    );
  }
  @Delete(":id") remove(
    @Current() u: User,
    @Param("id", ParseIntPipe) n: number,
  ) {
    permit(u, "reports");
    return one(
      this.db,
      "delete from boards where owner=$1 and id=$2 returning id",
      [u.id, n],
    );
  }
  @Post("query") async query(@Current() u: User, @Body() data: unknown) {
    permit(u, "reports");
    const { label, widget: w } = parse(
      z.object({ widget, label: z.string().max(2000).optional() }),
      data,
    );
    const kb = w.dataset === "knowledge";
    const date = {
      tickets: "t.created",
      surveys: "a.created",
      calls: "c.created",
      knowledge: "e.created",
    }[w.dataset];
    const dims = {
      day: `to_char(${date} at time zone 'Asia/Tehran','YYYY-MM-DD')`,
      agent: "coalesce(u.name,'بدون مسئول')",
      category: kb ? "k.category" : "coalesce(t.category,'—')",
      status: "t.status",
      priority: "t.priority",
      channel: "t.channel",
      age: "case when t.status in ('closed','resolved') then 'پایان‌یافته' when now()-t.created<interval '24 hours' then 'کمتر از یک روز' when now()-t.created<interval '7 days' then 'یک تا هفت روز' else 'بیش از یک هفته' end",
      survey: "s.title",
      source: "a.source",
      direction: "c.direction",
      article: "k.title",
      outcome: "case when e.solved then 'حل شد' else 'نمایش' end",
    };
    const group = w.second
      ? `concat_ws(' / ',${dims[w.group]},${dims[w.second]})`
      : dims[w.group];
    const metric = {
      count: "count(*)",
      response: "avg(extract(epoch from (t.answered-t.created))/60)",
      resolution: "avg(extract(epoch from (t.resolved_at-t.created))/60)",
      late: "100*avg(case when coalesce(t.answered,now())>t.due or t.missed_replies>0 or t.next_due<now() or coalesce(t.resolved_at,now())>t.resolve_due then 1 else 0 end)",
      csat: "avg(t.score)",
      points: "avg(a.score)",
      duration: "avg(c.duration)",
    }[w.metric];
    const src =
      {
        tickets: "tickets t",
        surveys:
          "answers a join surveys s on s.id=a.survey join tickets t on t.id=a.ticket",
        calls: "calls c left join tickets t on t.id=c.ticket",
        knowledge: "article_events e join articles k on k.id=e.article",
      }[w.dataset] +
      (kb
        ? ""
        : ` left join users u on u.id=${w.dataset === "calls" ? "c" : "t"}.agent`);
    const detail = {
      tickets: "t.id,t.subject",
      surveys: "t.id,s.title,a.source,a.score",
      calls: "t.id,c.direction,c.duration",
      knowledge: "k.id,k.title,e.solved",
    }[w.dataset];
    if (label !== undefined && !kb) permit(u, "tickets");
    if (label !== undefined && w.dataset === "surveys") permit(u, "surveys");
    const base = `from ${src} where ${kb ? "visible_company($4,k.company) and exists(select from portals p where p.id=k.portal and visible_company($4,p.company))" : w.dataset === "calls" ? "(visible_ticket($4,t.id) or (t.id is null and not exists(select from access_rules where person=$4)))" : "visible_ticket($4,t.id)"} and ($1::date is null or ${date}>=($1::date::timestamp at time zone 'Asia/Tehran')) and ($2::date is null or ${date}<(($2::date+1)::timestamp at time zone 'Asia/Tehran')) and ($3::text is null or ${dims.category}=$3)`;
    const args = [w.from, w.to, w.category, u.id];
    return (
      await this.db.query(
        label === undefined
          ? `select ${group} label,round((${metric})::numeric,2)::float value,count(*)::int total ${base} group by 1 order by 1`
          : `select ${detail},${date} created ${base} and ${group}=$5 order by ${date} desc limit 200`,
        label === undefined ? args : [...args, label],
      )
    ).rows;
  }
}
