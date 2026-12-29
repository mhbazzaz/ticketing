import { ForbiddenException, Injectable } from "@nestjs/common";
import { and, eq, gt, desc, sql } from "drizzle-orm";
import { z } from "zod";
import { AbstractRepository, Connection, User, one, permit } from "../core";
import {
  messages,
  services,
  tickets,
  users,
  visitors,
} from "../database/schema";
import { manageInput, start } from "./widget.dto";

@Injectable()
export class WidgetRepository extends AbstractRepository {
  async allow(origin: string) {
    return (
      await this.orm.execute<{
        widget: { service: boolean; identified: boolean };
        name: string;
      }>(
        sql`select widget,name from integrations cross join branding where ${origin}=any(origins)`,
      )
    ).rows[0];
  }

  async categories() {
    const rows = await this.orm
      .select({ category: services.category })
      .from(services)
      .orderBy(services.category);
    return rows.map((r) => r.category);
  }
  async createVisitor(
    db: Connection,
    origin: string,
    digest: string,
    d: z.infer<typeof start>,
  ) {
    if (d.email) {
      const [blocked] = await db
        .select({ ticket: visitors.ticket })
        .from(visitors)
        .where(
          and(
            eq(visitors.blocked, true),
            eq(visitors.origin, origin),
            sql`lower(${visitors.email})=lower(${d.email})`,
          ),
        )
        .limit(1);
      if (blocked) throw new ForbiddenException();
    }
    const user = await this.required(
      db
        .insert(users)
        .values({
          name: d.name ?? "مهمان",
          email: "visitor:" + digest,
          password: "!",
          role: "customer",
        })
        .returning({ id: users.id }),
    );
    return user.id;
  }
  async attachVisitor(
    db: Connection,
    ticket: number,
    origin: string,
    hash: string,
    email?: string,
  ) {
    await db.insert(visitors).values({ ticket, origin, hash, email });
    await db.execute(sql`select run_engine(${ticket},'created')`);
  }
  lockConversation(db: Connection, hash: string, origin: string) {
    return this.required(
      db
        .select({
          ticket: visitors.ticket,
          owner: tickets.owner,
          archived: visitors.archived,
        })
        .from(visitors)
        .innerJoin(tickets, eq(visitors.ticket, tickets.id))
        .where(
          and(
            eq(visitors.hash, hash),
            eq(visitors.origin, origin),
            gt(visitors.expires, sql`now()`),
            eq(visitors.blocked, false),
          ),
        )
        .for("update"),
    );
  }
  file(db: Connection, ticket: number, mid: number) {
    return one(
      db,
      sql`select filename,encode(attachment,'base64') data from messages where ticket=${ticket} and id=${mid} and not internal and attachment is not null`,
    );
  }
  rate(db: Connection, ticket: number, score: number) {
    return db.update(tickets).set({ score }).where(eq(tickets.id, ticket));
  }
  history(db: Connection, ticket: number, owner: number) {
    return db
      .select({
        id: messages.id,
        body: messages.body,
        created: messages.created,
        mine: eq(messages.author, owner),
        filename: messages.filename,
      })
      .from(messages)
      .where(and(eq(messages.ticket, ticket), eq(messages.internal, false)))
      .orderBy(desc(messages.id))
      .limit(100);
  }
  async list(u: User) {
    return (
      await this.orm.execute(
        sql`select t.id,t.created,t.answered,t.status,t.score,t.subject,t.agent,u.name,v.email,v.blocked,v.archived,v.ticket is not null as visitor from tickets t left join visitors v on v.ticket=t.id join users u on u.id=t.owner where visible_ticket(${u.id},t.id) and channel='chat' order by t.updated desc limit 200`,
      )
    ).rows;
  }
  async manage(u: User, d: z.infer<typeof manageInput>) {
    return this.transaction(async (db) => {
      await one(
        db,
        sql`select id from tickets where id=${d.ticket} and channel='chat' for update`,
      );
      if (d.action === "team") {
        permit(u, "assign");
        return one(
          db,
          sql`insert into ticket_team values(${d.ticket},${sql.param(d.team)}) on conflict(ticket) do update set team=${sql.param(d.team)} returning ticket`,
        );
      }
      if (d.action === "convert")
        return one(
          db,
          sql`update tickets set channel='portal',updated=now() where id=${d.ticket} returning id`,
        );
      return one(
        db,
        sql`update visitors set archived=${d.action !== "resume"},blocked=${d.action === "block"} where ticket=${d.ticket} returning ticket`,
      );
    });
  }
}
