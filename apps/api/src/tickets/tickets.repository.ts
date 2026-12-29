import { filePolicy } from "../accounts/policy";
import { Injectable } from "@nestjs/common";
import { Database, Connection, one, User } from "../core";
import type { Ticket } from "@desk/contracts";
import { Queue, HistoryPage, Message, Create } from "./tickets.dto";
const select =
  "select t.*,u.name customer from tickets t join users u on u.id=t.owner";
@Injectable()
export class TicketsRepository {
  constructor(private db: Database) {}
  async queue(u: User, input: Queue, after?: { time: string; id: number }) {
    const values: unknown[] = [];
    const bind = (v: unknown) => {
      values.push(v);
      return "$" + values.length;
    };
    const clauses = ["true"];
    if (u.role === "agent")
      clauses.push("visible_ticket(" + bind(u.id) + ",t.id)");
    if (u.role === "customer") clauses.push("t.owner=" + bind(u.id));
    if (input.tag && u.role !== "customer")
      clauses.push(
        "exists(select from ticket_tags where ticket=t.id and tag=" +
          bind(input.tag) +
          ")",
      );
    if (u.role !== "customer") {
      if (input.company) clauses.push("u.company=" + bind(input.company));
      if (input.team)
        clauses.push(
          "coalesce((select team from ticket_team where ticket=t.id),(select team from service_routes where category=t.category)) in (" +
            bind(input.team) +
            ")",
        );
      if (input.field)
        clauses.push(
          "exists(select from field_values v where v.ticket=t.id and field_allowed(" +
            bind(u.id) +
            ",v.field,false) and v.field=" +
            bind(input.field) +
            (input.value ? " and v.answer=" + bind(input.value) : "") +
            ")",
        );
      if (input.agent) clauses.push("t.agent=" + bind(input.agent));
      if (input.approval) clauses.push("t.approval=" + bind(input.approval));
      if (input.attachment)
        clauses.push(
          "exists(select from messages where ticket=t.id and attachment is not null)",
        );
      if (input.waiting) clauses.push("t.status='waiting'");
      if (input.unassigned) clauses.push("t.agent is null");
      if (input.sla) {
        const due =
          "least(case when answered is null then due end,next_due,resolve_due)";
        clauses.push(
          "status not in ('resolved','closed')",
          due +
            {
              overdue: "<now()",
              soon: " between now() and now()+interval '1 hour'",
              ok: ">now()+interval '1 hour'",
            }[input.sla],
        );
      }
      for (const k of ["created", "updated", "resolved"] as const) {
        const col = k === "resolved" ? "t.resolved_at" : "t." + k;
        const a = input[`${k}From`],
          b = input[`${k}To`];
        if (a)
          clauses.push(
            col +
              ">=(" +
              bind(a) +
              "::date::timestamp at time zone 'Asia/Tehran')",
          );
        if (b)
          clauses.push(
            col +
              "<((" +
              bind(b) +
              "::date+1)::timestamp at time zone 'Asia/Tehran')",
          );
      }
    }
    if (input.channel) clauses.push("t.channel=" + bind(input.channel));
    if (input.category) clauses.push("t.category=" + bind(input.category));
    const dir = input.sort === "oldest" ? "asc" : "desc";
    if (input.status) clauses.push("t.status=" + bind(input.status));
    if (input.priority) clauses.push("t.priority=" + bind(input.priority));
    if (input.view === "mine") clauses.push("t.agent=" + bind(u.id));
    if (input.view === "unassigned") clauses.push("t.agent is null");
    if (input.view === "active" || input.view === "overdue")
      clauses.push("status not in ('resolved','closed')");
    if (input.view === "finished")
      clauses.push("status in ('resolved','closed')");
    if (input.view === "overdue" || input.sla)
      clauses.push("not exists(select from pauses where ticket=t.id)");
    if (input.view === "overdue")
      clauses.push(
        "least(case when answered is null then due end,next_due,resolve_due)<statement_timestamp()",
      );
    if (/^#[0-9]{1,10}$/.test(input.q))
      clauses.push("t.id=" + bind(input.q.slice(1)) + "::bigint");
    else if (input.q) {
      const term = bind(
        input.q
          .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
          .replaceAll("٬", ""),
      );
      clauses.push(
        `(strpos(lower(t.subject),lower(${term}))>0 or strpos(lower(u.name),lower(${term}))>0 or strpos(lower(category),lower(${term}))>0 or strpos(t.id::text,${term})>0)`,
      );
    }
    if (after)
      clauses.push(
        "(updated,t.id)" +
          (dir === "asc" ? ">" : "<") +
          "(" +
          bind(after.time) +
          "::timestamptz," +
          bind(after.id) +
          ")",
      );
    const { rows } = await this.db.query<Ticket & { stamp: string }>(
      `select t.*,u.name customer,to_char(updated at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') stamp from tickets t join users u on u.id=t.owner where ${clauses.join(" and ")} order by updated ${dir},t.id ${dir} limit ${bind(input.take + 1)}`,
      values,
    );
    const last = rows[input.take - 1];
    return {
      items: rows.slice(0, input.take).map(({ stamp, ...item }) => item),
      next: rows.length > input.take ? last.stamp + "|" + last.id : null,
    };
  }
  active(u: User) {
    return one<{ count: number }>(
      this.db,
      "select count(*)::int as count from tickets where status not in ('resolved','closed') and visible_ticket($1,id)",
      [u.id],
    );
  }
  async list(u: User) {
    return (
      await this.db.query(
        select + " where visible_ticket($1,t.id) order by updated desc,id desc",
        [u.id],
      )
    ).rows;
  }
  async get(db: Connection, u: User, key: number, lock = false) {
    return one<Ticket>(
      db,
      select +
        " where t.id=$1 and visible_ticket($2,t.id)" +
        (lock ? " for update of t" : ""),
      [key, u.id],
    );
  }
  async append(db: Connection, key: number, author: number, m: Message) {
    if (m.file)
      await filePolicy(db, m.file.name, Buffer.from(m.file.data, "base64"));
    await db.query(
      "insert into messages(ticket,author,body,internal,filename,attachment) values($1,$2,$3,$4,$5,$6)",
      [
        key,
        author,
        m.body,
        m.internal,
        m.file?.name,
        m.file ? Buffer.from(m.file.data, "base64") : null,
      ],
    );
  }

  transaction<T>(fn: (db: Connection) => Promise<T>) {
    return this.db.transaction(fn);
  }
  async detail(u: User, key: number, page: HistoryPage) {
    const take = page.take ?? (page.before ? 50 : undefined);
    const result = await one<{ ticket: Ticket; messages: { id: number }[] }>(
      this.db,
      `select to_jsonb(t)||jsonb_build_object('customer',u.name,
'answers',coalesce((select jsonb_agg(jsonb_build_object('name',f.name,'answer',v.answer)||case when f.kind='file' then jsonb_build_object('file',true,'id',f.id) else '{}'::jsonb end order by f.id) from field_values v join fields f on v.field=f.id where v.ticket=t.id and field_allowed($5,f.id,false)),'[]'::jsonb))
||case when $2::int is null then jsonb_build_object('tags',array(select tag from ticket_tags where ticket=t.id order by tag)) else '{}'::jsonb end ticket,
coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from (
  select msg.id,a.name,msg.author,msg.body,msg.created,msg.internal,msg.filename
  from messages msg join users a on a.id=msg.author
  where msg.ticket=t.id and (not msg.internal or $2::int is null)
    and ($3::int is null or msg.id<$3)
  order by msg.id desc limit $4
) m),'[]'::jsonb) messages
from tickets t join users u on u.id=t.owner where t.id=$1 and visible_ticket($5,t.id)`,
      [
        key,
        u.role === "customer" ? u.id : null,
        page.before,
        take ? take + 1 : null,
        u.id,
      ],
    );
    if (!take) return result;
    const more = result.messages.length > take;
    if (more) result.messages.shift();
    return { ...result, before: more ? result.messages[0].id : null };
  }
  async download(u: User, key: number, mid: number) {
    const file = await one<{ attachment: Buffer; filename: string }>(
      this.db,
      "select attachment,filename from messages m join tickets t on t.id=m.ticket where ticket=$1 and m.id=$2 and visible_ticket($4,t.id) and attachment is not null and ($3::int is null or (t.owner=$3 and not internal))",
      [key, mid, u.role === "customer" ? u.id : null, u.id],
    );

    return file;
  }
  rate(u: User, key: number, score: number) {
    return one<{ score: number }>(
      this.db,
      "update tickets set score=$1 where id=$2 and owner=$3 and status in ('resolved','closed') returning score",
      [score, key, u.id],
    );
  }

  async customer(db: Connection, owner: number, category: string) {
    return one<{ field: string }>(
      db,
      "select field from services where category=$1 and exists(select from users where id=$2 and role='customer') for share of services",
      [category, owner],
    );
  }
  async insert(
    db: Connection,
    owner: number,
    input: Omit<Create, "channel"> & {
      channel: Create["channel"] | "messenger" | "whatsapp" | "sms";
    },
  ) {
    const ticket = await one<{ id: number }>(
      db,
      `insert into tickets(subject,category,priority,owner,agent,channel,due,followup,resolve_due)
select $1,$2,$3,$4,r.agent,$5,now()+make_interval(hours=>coalesce(r.hours,$6::int)),coalesce(r.followup,8),now()+make_interval(hours=>coalesce(r.resolution,72))
from (select 1) a left join rules r on r.category=$2 returning id`,
      [
        input.subject,
        input.category,
        input.priority,
        owner,
        input.channel,
        { urgent: 1, high: 4, normal: 24, low: 48 }[input.priority],
      ],
    );

    return ticket;
  }
  async onReply(db: Connection, key: number, customer: boolean) {
    if (customer)
      await db.query(
        "select desk_notice(p,$1,'مشتری پاسخ داد') from (select agent p from tickets where id=$1 union select person from watchers where ticket=$1) a where p is not null",
        [key],
      );
    await db.query(
      `update tickets set updated=statement_timestamp(),status=case when $2 then 'open' else 'waiting' end,score=null,
resolved_at=null,
next_due=case when $2 and answered is not null then coalesce(next_due,service_deadline(statement_timestamp(),followup,calendar,category)) end,
missed_replies=missed_replies+case when not $2 and next_due<statement_timestamp() then 1 else 0 end,
answered=case when $2 then answered else coalesce(answered,statement_timestamp()) end where id=$1`,
      [key, customer],
    );
  }
  async change(db: Connection, key: number, t: Ticket, category?: string) {
    if (category)
      await one(
        db,
        "select category from services where category=$1 for share",
        [t.category],
      );
    const assignee = t.agent
      ? await one<{ name: string }>(
          db,
          "select name from users where id=$1 and role!='customer'",
          [t.agent],
        )
      : null;
    await db.query(
      `update tickets set status=$2,priority=$3,agent=$4,category=$5,updated=statement_timestamp(),
resolved_at=case when $2 in ('resolved','closed') then coalesce(resolved_at,statement_timestamp()) end,
score=case when $2 in ('resolved','closed') then score end where id=$1`,
      [key, t.status, t.priority, t.agent, t.category],
    );

    return assignee;
  }
  async enqueue(db: Connection, key: number, text: string) {
    await db.query(
      "insert into outbox(kind,payload) select channel,jsonb_build_object('to',address,'text',$2::text,'subject','Re: [#'||id||'] '||subject,'ticket',id) from tickets join destinations on ticket=id where id=$1 and channel in ('email','sms','whatsapp','messenger')",
      [key, text],
    );
  }
}
