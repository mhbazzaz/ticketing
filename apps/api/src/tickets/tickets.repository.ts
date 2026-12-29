import type { Ticket } from "@desk/contracts";
import { Injectable } from "@nestjs/common";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  getTableColumns,
  inArray,
  isNull,
  notInArray,
  SQL,
  sql,
} from "drizzle-orm";
import { filePolicy } from "../accounts/policy";
import { AbstractRepository, Connection, one, User } from "../core";
import {
  messages,
  services,
  ticket_tags,
  tickets,
  users,
} from "../database/schema";
import { Create, HistoryPage, Message, Queue } from "./tickets.dto";

const finished = ["closed", "resolved"];
const due = sql`least(case when ${tickets.answered} is null then ${tickets.due} end,${tickets.next_due},${tickets.resolve_due})`;
@Injectable()
export class TicketsRepository extends AbstractRepository {
  async queue(u: User, input: Queue, after?: { time: string; id: number }) {
    const filters: SQL[] = [];
    if (u.role === "agent")
      filters.push(sql`visible_ticket(${u.id},${tickets.id})`);
    if (u.role === "customer") filters.push(eq(tickets.owner, u.id));
    else {
      if (input.tag)
        filters.push(
          sql`exists(select from ticket_tags where ticket=${tickets.id} and tag=${input.tag})`,
        );
      if (input.company) filters.push(eq(users.company, input.company));
      if (input.team)
        filters.push(
          sql`coalesce((select team from ticket_team where ticket=${tickets.id}),(select team from service_routes where category=${tickets.category}))=${input.team}`,
        );
      if (input.field) {
        const value = input.value
          ? sql`and v.answer=${input.value}`
          : sql.empty();
        filters.push(
          sql`exists(select from field_values v where v.ticket=${tickets.id} and field_allowed(${u.id},v.field,false) and v.field=${input.field} ${value})`,
        );
      }
      if (input.agent) filters.push(eq(tickets.agent, input.agent));
      if (input.approval) filters.push(eq(tickets.approval, input.approval));
      if (input.attachment)
        filters.push(
          sql`exists(select from messages where ticket=${tickets.id} and attachment is not null)`,
        );
      if (input.waiting) filters.push(eq(tickets.status, "waiting"));
      if (input.unassigned) filters.push(isNull(tickets.agent));
      if (input.sla)
        filters.push(
          {
            overdue: sql`${due}<now()`,
            soon: sql`${due} between now() and now()+interval '1 hour'`,
            ok: sql`${due}>now()+interval '1 hour'`,
          }[input.sla],
        );
      for (const k of ["created", "updated", "resolved"] as const) {
        const col = k === "resolved" ? tickets.resolved_at : tickets[k];
        const from = input[`${k}From`],
          to = input[`${k}To`];
        if (from)
          filters.push(
            sql`${col}>=(${from}::date::timestamp at time zone 'Asia/Tehran')`,
          );
        if (to)
          filters.push(
            sql`${col}<((${to}::date+1)::timestamp at time zone 'Asia/Tehran')`,
          );
      }
    }
    for (const k of ["channel", "category", "status", "priority"] as const) {
      const v = input[k];
      if (v) filters.push(eq(tickets[k], v));
    }
    if (input.view === "mine") filters.push(eq(tickets.agent, u.id));
    if (input.view === "unassigned") filters.push(isNull(tickets.agent));
    if (
      input.view === "active" ||
      input.view === "overdue" ||
      (u.role !== "customer" && input.sla)
    )
      filters.push(notInArray(tickets.status, finished));
    if (input.view === "finished")
      filters.push(inArray(tickets.status, finished));
    if (input.view === "overdue" || input.sla)
      filters.push(
        sql`not exists(select from pauses where ticket=${tickets.id})`,
      );
    if (input.view === "overdue")
      filters.push(sql`${due}<statement_timestamp()`);
    if (/^#[0-9]{1,10}$/.test(input.q))
      filters.push(sql`${tickets.id}=${input.q.slice(1)}::bigint`);
    else if (input.q) {
      const term = input.q
        .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
        .replaceAll("٬", "");
      filters.push(
        sql`(strpos(lower(${tickets.subject}),lower(${term}))>0 or strpos(lower(${users.name}),lower(${term}))>0 or strpos(lower(${tickets.category}),lower(${term}))>0 or strpos(${tickets.id}::text,${term})>0)`,
      );
    }
    const oldest = input.sort === "oldest";
    const order = oldest ? asc : desc;
    if (after) {
      const comparison = oldest ? sql`>` : sql`<`;
      filters.push(
        sql`(${tickets.updated},${tickets.id}) ${comparison} (${after.time}::timestamptz,${after.id})`,
      );
    }
    // Keep PostgreSQL microseconds in the cursor even though JS Date stores milliseconds.
    const rows = await this.orm
      .select({
        ...getTableColumns(tickets),
        customer: users.name,
        stamp: sql<string>`to_char(${tickets.updated} at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      })
      .from(tickets)
      .innerJoin(users, eq(users.id, tickets.owner))
      .where(and(...filters))
      .orderBy(order(tickets.updated), order(tickets.id))
      .limit(input.take + 1);
    const last = rows[input.take - 1];
    return {
      items: rows.slice(0, input.take).map(({ stamp, ...item }) => item),
      next: rows.length > input.take ? last.stamp + "|" + last.id : null,
    };
  }
  active(u: User) {
    return one<{ count: number }>(
      this.orm,
      sql`select count(*)::int as count from tickets where status not in ('resolved','closed') and visible_ticket(${u.id},id)`,
    );
  }

  list(u: User) {
    return this.orm
      .select({ ...getTableColumns(tickets), customer: users.name })
      .from(tickets)
      .innerJoin(users, eq(users.id, tickets.owner))
      .where(sql`visible_ticket(${u.id},${tickets.id})`)
      .orderBy(desc(tickets.updated), desc(tickets.id));
  }
  async formAllowed(
    db: Connection,
    author: number,
    owner: number,
    category: string,
  ) {
    return (
      await db.execute<{ ok: boolean }>(
        sql`select form_allowed(${author},${owner},${category}) ok`,
      )
    ).rows[0].ok;
  }
  runEngine(
    db: Connection,
    key: number,
    event: "created" | "chat" | "reply" | "updated" | "assigned" | "status",
  ) {
    return db.execute(sql`select run_engine(${key},${event})`);
  }
  notifyReply(db: Connection, owner: number, key: number) {
    return db.execute(
      sql`select desk_notice(${owner},${key},'پاسخ جدید دریافت کردید')`,
    );
  }
  tag(db: Connection, ticket: number, tag: number) {
    return db.insert(ticket_tags).values({ ticket, tag });
  }
  async replaceTags(db: Connection, key: number, tags: number[]) {
    await db.delete(ticket_tags).where(eq(ticket_tags.ticket, key));
    return (
      await db.execute(
        sql`insert into ticket_tags select ${key},id from tags where id=any(${sql.param(tags)})`,
      )
    ).rowCount;
  }
  async get(db: Connection, u: User, key: number, lock = false) {
    return one<Ticket>(
      db,
      sql`select t.*,u.name customer from tickets t join users u on u.id=t.owner where t.id=${key} and visible_ticket(${u.id},t.id) ${lock ? sql`for update of t` : sql.empty()}`,
    );
  }
  async append(db: Connection, key: number, author: number, m: Message) {
    if (m.file)
      await filePolicy(db, m.file.name, Buffer.from(m.file.data, "base64"));
    await db.insert(messages).values({
      ticket: key,
      author,
      body: m.body,
      internal: m.internal,
      filename: m.file?.name,
      attachment: m.file ? Buffer.from(m.file.data, "base64") : null,
    });
  }

  async detail(u: User, key: number, page: HistoryPage) {
    const take = page.take ?? (page.before ? 50 : undefined);
    const result = await one<{ ticket: Ticket; messages: { id: number }[] }>(
      this.orm,
      sql`select to_jsonb(t)||jsonb_build_object('customer',u.name,
'answers',coalesce((select jsonb_agg(jsonb_build_object('name',f.name,'answer',v.answer)||case when f.kind='file' then jsonb_build_object('file',true,'id',f.id) else '{}'::jsonb end order by f.id) from field_values v join fields f on v.field=f.id where v.ticket=t.id and field_allowed(${u.id},f.id,false)),'[]'::jsonb))
||case when ${u.role === "customer" ? u.id : null}::int is null then jsonb_build_object('tags',array(select tag from ticket_tags where ticket=t.id order by tag)) else '{}'::jsonb end ticket,
coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from (
  select msg.id,a.name,msg.author,msg.body,msg.created,msg.internal,msg.filename
  from messages msg join users a on a.id=msg.author
  where msg.ticket=t.id and (not msg.internal or ${u.role === "customer" ? u.id : null}::int is null)
    and (${sql.param(page.before)}::int is null or msg.id<${sql.param(page.before)})
  order by msg.id desc limit ${take ? take + 1 : null}
) m),'[]'::jsonb) messages
from tickets t join users u on u.id=t.owner where t.id=${key} and visible_ticket(${u.id},t.id)`,
    );
    if (!take) return result;
    const more = result.messages.length > take;
    if (more) result.messages.shift();
    return { ...result, before: more ? result.messages[0].id : null };
  }
  async download(u: User, key: number, mid: number) {
    const file = await one<{ attachment: Buffer; filename: string }>(
      this.orm,
      sql`select attachment,filename from messages m join tickets t on t.id=m.ticket where ticket=${key} and m.id=${mid} and visible_ticket(${u.id},t.id) and attachment is not null and (${u.role === "customer" ? u.id : null}::int is null or (t.owner=${u.role === "customer" ? u.id : null} and not internal))`,
    );

    return file;
  }
  rate(u: User, key: number, score: number) {
    return this.required(
      this.orm
        .update(tickets)
        .set({ score })
        .where(
          and(
            eq(tickets.id, key),
            eq(tickets.owner, u.id),
            inArray(tickets.status, finished),
          ),
        )
        .returning({ score: tickets.score }),
    );
  }

  async customer(db: Connection, owner: number, category: string) {
    return this.required(
      db
        .select({ field: services.field })
        .from(services)
        .where(
          and(
            eq(services.category, category),
            exists(
              db
                .select({ id: users.id })
                .from(users)
                .where(and(eq(users.id, owner), eq(users.role, "customer"))),
            ),
          ),
        )
        .for("share", { of: services }),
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
      sql`insert into tickets(subject,category,priority,owner,agent,channel,due,followup,resolve_due)
select ${input.subject},${input.category},${input.priority},${owner},r.agent,${input.channel},now()+make_interval(hours=>coalesce(r.hours,${{ urgent: 1, high: 4, normal: 24, low: 48 }[input.priority]}::int)),coalesce(r.followup,8),now()+make_interval(hours=>coalesce(r.resolution,72))
from (select 1) a left join rules r on r.category=${input.category} returning id`,
    );

    return ticket;
  }
  async onReply(db: Connection, key: number, customer: boolean) {
    if (customer)
      await db.execute(
        sql`select desk_notice(p,${key},'مشتری پاسخ داد') from (select agent p from tickets where id=${key} union select person from watchers where ticket=${key}) a where p is not null`,
      );
    await db.execute(sql`update tickets set updated=statement_timestamp(),status=case when ${customer} then 'open' else 'waiting' end,score=null,
resolved_at=null,
next_due=case when ${customer} and answered is not null then coalesce(next_due,service_deadline(statement_timestamp(),followup,calendar,category)) end,
missed_replies=missed_replies+case when not ${customer} and next_due<statement_timestamp() then 1 else 0 end,
answered=case when ${customer} then answered else coalesce(answered,statement_timestamp()) end where id=${key}`);
  }
  async change(db: Connection, key: number, t: Ticket, category?: string) {
    if (category)
      await one(
        db,
        sql`select category from services where category=${t.category} for share`,
      );
    const assignee = t.agent
      ? await one<{ name: string }>(
          db,
          sql`select name from users where id=${t.agent} and role!='customer'`,
        )
      : null;
    await db.execute(sql`update tickets set status=${t.status},priority=${t.priority},agent=${t.agent},category=${t.category},updated=statement_timestamp(),
resolved_at=case when ${t.status} in ('resolved','closed') then coalesce(resolved_at,statement_timestamp()) end,
score=case when ${t.status} in ('resolved','closed') then score end where id=${key}`);

    return assignee;
  }
  async enqueue(db: Connection, key: number, text: string) {
    await db.execute(
      sql`insert into outbox(kind,payload) select channel,jsonb_build_object('to',address,'text',${text}::text,'subject','Re: [#'||id||'] '||subject,'ticket',id) from tickets join destinations on ticket=id where id=${key} and channel in ('email','sms','whatsapp','messenger')`,
    );
  }
}
