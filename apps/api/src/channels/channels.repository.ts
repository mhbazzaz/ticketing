import { filePolicy } from "../accounts/policy";
import { Injectable } from "@nestjs/common";
import { Database, Connection, one } from "../core";
import { Event, Job } from "./channels.dto";
@Injectable()
export class ChannelsRepository {
  constructor(readonly db: Database) {}
  async receive(
    e: Event,
    create: (db: Connection, id: number) => Promise<{ id: number }>,
    follow: (db: Connection, owner: number, key: number) => Promise<void>,
  ) {
    return this.db.transaction(async (db) => {
      const claimed = await db.query(
        "insert into intake(channel,external_id) values($1,$2) on conflict do nothing",
        [e.channel, e.id],
      );
      if (!claimed.rowCount)
        return one<{ ticket: number }>(
          db,
          "select ticket from intake where channel=$1 and external_id=$2",
          [e.channel, e.id],
        );
      const user = await one<{ id: number }>(
        db,
        "insert into users(email,name,password,role) values($1,$2,'!','customer') on conflict(email) do update set name=excluded.name returning id",
        ["provider:" + e.channel + ":" + e.from, e.from],
      );
      const ref =
        e.channel === "email"
          ? e.subject.match(/\[#(\d{1,9})\]/)?.[1]
          : undefined;
      const existing = (
        await db.query(
          `select id from tickets join destinations on ticket=id
where owner=$1 and channel=$2 and address=$3 and ((channel='email' and id=$4) or
(channel in ('sms','whatsapp','messenger') and status not in ('resolved','closed'))) order by updated desc limit 1 for update of tickets`,
          [user.id, e.channel, e.from, ref],
        )
      ).rows[0];
      const { id } = existing || (await create(db, user.id));
      if (existing) await follow(db, user.id, id);
      else
        await db.query(
          "insert into destinations(ticket,address) values($1,$2)",
          [id, e.from],
        );
      for (const f of e.files ?? []) await filePolicy(db, f.name, f.data);
      for (const file of e.files ?? [])
        await db.query(
          "insert into messages(ticket,author,body,filename,attachment) values($1,$2,'پیوست ایمیل',$3,$4)",
          [id, user.id, file.name, file.data],
        );
      if (!existing && e.team)
        await db.query(
          "insert into ticket_team values($1,$2) on conflict(ticket) do update set team=$2",
          [id, e.team],
        );
      if (!existing) await db.query("select run_engine($1,'created')", [id]);
      await db.query(
        "update intake set ticket=$3 where channel=$1 and external_id=$2",
        [e.channel, e.id, id],
      );
      return { ticket: id };
    });
  }
  async callback(id: number) {
    return one<{ id: string }>(
      this.db,
      "insert into outbox(kind,payload) select 'voice',jsonb_build_object('to',address,'ticket',ticket) from destinations join tickets on tickets.id=ticket where ticket=$1 and channel='phone' returning id",
      [id],
    );
  }
  async claim(): Promise<Job | undefined> {
    return (
      await this.db
        .query(`update outbox set lease=gen_random_uuid(),attempts=attempts+1,available=now()+interval '2 minutes'
where id=(select id from outbox where sent is null and not failed and available<=now() order by available,id for update skip locked limit 1) returning *`)
    ).rows[0];
  }
  async finish(j: Job, success: boolean) {
    await this.db.query(
      `update outbox set lease=null,sent=case when $2 then now() end,failed=not $2 and attempts>=6,
available=now()+make_interval(secs=>least(3600,power(3,least(attempts,8))::int)),payload=case when $2 or (attempts>=6 and payload?'recovery') then '{}'::jsonb else payload end where id=$1 and lease=$3::uuid and sent is null`,
      [j.id, success, j.lease],
    );
  }
  async jobs() {
    return (
      await this.db.query(
        "select id,kind,delivery,attempts,available,failed,sent,payload->>'ticket' ticket from outbox order by id desc limit 100",
      )
    ).rows;
  }
  retry(id: number) {
    return one<{ id: string }>(
      this.db,
      "update outbox set attempts=0,failed=false,available=now() where id=$1 and failed and payload!='{}' returning id",
      [id],
    );
  }
}
