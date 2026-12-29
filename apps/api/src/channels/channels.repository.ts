import { Injectable } from "@nestjs/common";
import { and, eq, gt, sql } from "drizzle-orm";
import { filePolicy } from "../accounts/policy";
import { AbstractRepository, Connection, one } from "../core";
import {
  calls,
  destinations,
  endpoints,
  intake,
  integrations,
  issues,
  mailboxes,
  messages,
  outbox,
  ticket_team,
} from "../database/schema";
import { Event, Job } from "./channels.dto";
@Injectable()
export class ChannelsRepository extends AbstractRepository {
  settings() {
    return this.required(this.orm.select().from(integrations));
  }
  recordCall(
    external_id: string,
    caller: string,
    recipient: string,
    ticket: number,
  ) {
    return this.orm
      .insert(calls)
      .values({ external_id, caller, recipient, ticket, direction: "inbound" })
      .onConflictDoNothing();
  }
  async receive(
    e: Event,
    create: (db: Connection, id: number) => Promise<{ id: number }>,
    follow: (db: Connection, owner: number, key: number) => Promise<void>,
  ) {
    return this.transaction(async (db) => {
      const claimed = await db
        .insert(intake)
        .values({ channel: e.channel, external_id: e.id })
        .onConflictDoNothing();
      if (!claimed.rowCount)
        return one<{ ticket: number }>(
          db,
          sql`select ticket from intake where channel=${e.channel} and external_id=${e.id}`,
        );
      const user = await one<{ id: number }>(
        db,
        sql`insert into users(email,name,password,role) values(${"provider:" + e.channel + ":" + e.from},${e.from},'!','customer') on conflict(email) do update set name=excluded.name returning id`,
      );
      const ref =
        e.channel === "email"
          ? e.subject.match(/\[#(\d{1,9})\]/)?.[1]
          : undefined;
      const existing = (
        await db.execute<{
          id: number;
        }>(sql`select id from tickets join destinations on ticket=id
where owner=${user.id} and channel=${e.channel} and address=${e.from} and ((channel='email' and id=${sql.param(ref)}) or
(channel in ('sms','whatsapp','messenger') and status not in ('resolved','closed'))) order by updated desc limit 1 for update of tickets`)
      ).rows[0];
      const { id } = existing || (await create(db, user.id));
      if (existing) await follow(db, user.id, id);
      else
        await db.insert(destinations).values({ ticket: id, address: e.from });
      for (const f of e.files ?? []) await filePolicy(db, f.name, f.data);
      for (const file of e.files ?? [])
        await db.insert(messages).values({
          ticket: id,
          author: user.id,
          body: "پیوست ایمیل",
          filename: file.name,
          attachment: file.data,
        });
      if (!existing && e.team)
        await db
          .insert(ticket_team)
          .values({ ticket: id, team: e.team })
          .onConflictDoUpdate({
            target: ticket_team.ticket,
            set: { team: e.team },
          });
      if (!existing) await db.execute(sql`select run_engine(${id},'created')`);
      await db
        .update(intake)
        .set({ ticket: id })
        .where(
          and(eq(intake.channel, e.channel), eq(intake.external_id, e.id)),
        );
      return { ticket: id };
    });
  }
  async callback(id: number) {
    return one<{ id: string }>(
      this.orm,
      sql`insert into outbox(kind,payload) select 'voice',jsonb_build_object('to',address,'ticket',ticket) from destinations join tickets on tickets.id=ticket where ticket=${id} and channel='phone' returning id`,
    );
  }
  async claim(): Promise<Job | undefined> {
    return (
      await this.orm
        .execute<Job>(sql`update outbox set lease=gen_random_uuid(),attempts=attempts+1,available=now()+interval '2 minutes'
where id=(select id from outbox where sent is null and not failed and available<=now() order by available,id for update skip locked limit 1) returning *`)
    ).rows[0];
  }
  async finish(j: Job, success: boolean) {
    await this.orm
      .execute(sql`update outbox set lease=null,sent=case when ${success} then now() end,failed=not ${success} and attempts>=6,
available=now()+make_interval(secs=>least(3600,power(3,least(attempts,8))::int)),payload=case when ${success} or (attempts>=6 and payload?'recovery') then '{}'::jsonb else payload end where id=${j.id} and lease=${j.lease}::uuid and sent is null`);
  }
  async jobs() {
    return (
      await this.orm.execute(
        sql`select id,kind,delivery,attempts,available,failed,sent,payload->>'ticket' ticket from outbox order by id desc limit 100`,
      )
    ).rows;
  }
  retry(id: number) {
    return one<{ id: string }>(
      this.orm,
      sql`update outbox set attempts=0,failed=false,available=now() where id=${id} and failed and payload!='{}' returning id`,
    );
  }

  mailboxes() {
    return this.orm.select().from(mailboxes).where(eq(mailboxes.enabled, true));
  }
  checked(alias: string, problem: boolean) {
    return this.orm
      .update(mailboxes)
      .set({ last_check: sql`now()`, problem })
      .where(eq(mailboxes.alias, alias));
  }
  markPending(job: Job, receipt: string) {
    return this.orm
      .update(outbox)
      .set({ receipt, delivery: "pending" })
      .where(and(eq(outbox.id, job.id), eq(outbox.lease, job.lease)));
  }
  pendingReceipts() {
    return this.orm
      .select({ receipt: outbox.receipt })
      .from(outbox)
      .where(
        and(
          eq(outbox.delivery, "pending"),
          gt(outbox.sent, sql`now()-interval '48 hours'`),
        ),
      )
      .orderBy(outbox.sent)
      .limit(100);
  }
  delivery(receipt: string, delivery: string) {
    return this.orm
      .update(outbox)
      .set({ delivery })
      .where(eq(outbox.receipt, receipt));
  }
  async endpoint(id?: number) {
    if (id === undefined) return;
    return (
      await this.orm
        .select({ url: endpoints.url, alias: endpoints.alias })
        .from(endpoints)
        .where(and(eq(endpoints.id, id), eq(endpoints.enabled, true)))
    )[0];
  }
  async linkIssue(id: number | undefined, url: string) {
    if (id !== undefined)
      await this.orm.update(issues).set({ url }).where(eq(issues.id, id));
  }
}
