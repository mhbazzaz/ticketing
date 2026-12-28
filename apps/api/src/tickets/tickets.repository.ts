import { Injectable } from "@nestjs/common";
import { Database, Connection, one, User } from "../core";
import type { Ticket } from "@desk/contracts";
import { Message, Create } from "./tickets.dto";
const select =
  "select t.*,u.name customer from tickets t join users u on u.id=t.owner";
@Injectable()
export class TicketsRepository {
  constructor(private db: Database) {}
  async list(u: User) {
    return (
      await this.db.query(
        select +
          " where ($1::int is null or owner=$1) order by updated desc,id desc",
        [u.role === "customer" ? u.id : null],
      )
    ).rows;
  }
  async get(db: Connection, u: User, key: number, lock = false) {
    return one<Ticket>(
      db,
      select +
        " where t.id=$1 and ($2::int is null or owner=$2)" +
        (lock ? " for update of t" : ""),
      [key, u.role === "customer" ? u.id : null],
    );
  }
  async append(db: Connection, key: number, author: number, m: Message) {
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
  async detail(u: User, key: number) {
    const ticket = await this.get(this.db, u, key);
    const messages = (
      await this.db.query(
        "select m.id,name,author,body,created,internal,filename from messages m join users u on u.id=author where ticket=$1 and (not internal or $2) order by m.id",
        [key, u.role !== "customer"],
      )
    ).rows;
    return { ticket, messages };
  }

  async download(u: User, key: number, mid: number) {
    await this.get(this.db, u, key);
    const file = await one<{ attachment: Buffer; filename: string }>(
      this.db,
      "select attachment,filename from messages where ticket=$1 and id=$2 and attachment is not null and (not internal or $3)",
      [key, mid, u.role !== "customer"],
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
    await one(db, "select id from users where id=$1 and role='customer'", [
      owner,
    ]);
    const service = await one<{ field: string }>(
      db,
      "select field from services where category=$1",
      [category],
    );

    return service;
  }
  async insert(
    db: Connection,
    owner: number,
    input: Omit<Create, "channel"> & {
      channel: Create["channel"] | "whatsapp" | "sms";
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
    await db.query(
      `update tickets set updated=now(),status=case when $2 then 'open' else 'waiting' end,score=null,
resolved_at=null,
next_due=case when $2 and answered is not null then coalesce(next_due,deadline(now(),followup,calendar)) end,
missed_replies=missed_replies+case when not $2 and next_due<now() then 1 else 0 end,
answered=case when $2 then answered else coalesce(answered,now()) end where id=$1`,
      [key, customer],
    );
  }
  async change(db: Connection, key: number, t: Ticket, category?: string) {
    if (category)
      await one(db, "select category from services where category=$1", [
        t.category,
      ]);
    const assignee = t.agent
      ? await one<{ name: string }>(
          db,
          "select name from users where id=$1 and role!='customer'",
          [t.agent],
        )
      : null;
    await db.query(
      `update tickets set status=$2,priority=$3,agent=$4,category=$5,updated=now(),
resolved_at=case when $2 in ('resolved','closed') then coalesce(resolved_at,now()) end,
score=case when $2 in ('resolved','closed') then score end where id=$1`,
      [key, t.status, t.priority, t.agent, t.category],
    );

    return assignee;
  }
  async enqueue(db: Connection, key: number, text: string) {
    await db.query(
      "insert into outbox(kind,payload) select channel,jsonb_build_object('to',address,'text',$2::text,'subject','Re: [#'||id||'] '||subject,'ticket',id) from tickets join destinations on ticket=id where id=$1 and channel in ('email','sms','whatsapp')",
      [key, text],
    );
  }
}
