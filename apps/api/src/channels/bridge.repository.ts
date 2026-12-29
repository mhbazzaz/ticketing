import { Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { AbstractRepository, User, one } from "../core";
import { integrations, mailboxes, phonebook, teams } from "../database/schema";
import { config, dialInput, mailbox, pbx, phoneInput } from "./bridge.dto";

@Injectable()
export class BridgeRepository extends AbstractRepository {
  async settings() {
    return {
      settings: await this.settingsForInbound(),
      boxes: await this.orm.select().from(mailboxes).orderBy(mailboxes.alias),
      teams: await this.orm
        .select({ id: teams.id, name: teams.name })
        .from(teams),
    };
  }
  save(c: z.infer<typeof config>) {
    return this.required(this.orm.update(integrations).set(c).returning());
  }
  box(b: z.infer<typeof mailbox>) {
    const { alias, ...settings } = b;
    return this.required(
      this.orm
        .insert(mailboxes)
        .values(b)
        .onConflictDoUpdate({ target: mailboxes.alias, set: settings })
        .returning({ id: mailboxes.id }),
    );
  }
  phone(p: z.infer<typeof phoneInput>) {
    return this.required(
      this.orm
        .insert(phonebook)
        .values(p)
        .onConflictDoUpdate({
          target: phonebook.person,
          set: { phone: p.phone },
        })
        .returning({ person: phonebook.person }),
    );
  }
  async dial(u: User, d: z.infer<typeof dialInput>) {
    return one(
      this.orm,
      sql`insert into outbox(kind,payload) select case when pbx then 'pbx' else 'voice' end,jsonb_build_object('to',phone,'agent',${u.id}::int,'ticket',${sql.param(d.ticket)}::int) from phonebook,integrations where person=${d.person} and visible_company(${u.id},(select company from users where id=${d.person})) and (${sql.param(d.ticket)}::int is null or exists(select from tickets where id=${sql.param(d.ticket)} and owner=${d.person})) returning id`,
    );
  }
  async log(u: User) {
    return (
      await this.orm.execute(
        sql`select c.*,u.name from calls c left join phonebook p on p.phone=case when direction='inbound' then caller else recipient end left join users u on u.id=p.person where visible_ticket(${u.id},c.ticket) or (c.ticket is null and not exists(select from access_rules where person=${u.id})) order by c.created desc limit 200`,
      )
    ).rows;
  }
  settingsForInbound() {
    return this.required(this.orm.select().from(integrations));
  }
  async ingest(c: z.infer<typeof pbx>, ticket: number | undefined) {
    return one(
      this.orm,
      sql`insert into calls(external_id,direction,caller,recipient,duration,agent,ticket,recording) values(${"pbx:" + c.id},${c.direction},${c.from},${c.to},${sql.param(c.duration)},${sql.param(c.agent)},${sql.param(ticket)},${sql.param(c.recording)}) on conflict(external_id) do update set duration=coalesce(${sql.param(c.duration)},calls.duration),recording=coalesce(${sql.param(c.recording)},calls.recording),agent=coalesce(${sql.param(c.agent)},calls.agent) returning id,ticket`,
    );
  }
}
