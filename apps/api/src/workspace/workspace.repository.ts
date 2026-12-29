import { ConflictException, Injectable } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { AbstractRepository, one } from "../core";
import { articles, flows, rules, services, tickets } from "../database/schema";
import * as dto from "./workspace.dto";
@Injectable()
export class WorkspaceRepository extends AbstractRepository {
  services(uid: number | null) {
    return this.orm
      .select()
      .from(services)
      .where(
        sql`(${uid}::int is null or form_allowed(${uid},${uid},${services.category})) and not exists(select from companies c join users u on u.company=c.id where u.id=${uid} and cardinality(c.services)>0 and not ${services.category}=any(c.services))`,
      )
      .orderBy(services.category);
  }
  async service(s: z.infer<typeof dto.service>) {
    return this.transaction(async (db) => {
      await db.execute(sql`select pg_advisory_xact_lock(716813)`);
      const [result] = await db
        .insert(services)
        .values(s)
        .onConflictDoNothing()
        .returning({ category: services.category });
      if (!result)
        throw new ConflictException("خدمتی با این نام از قبل وجود دارد");
      return result;
    });
  }
  updateService(current: string, s: z.infer<typeof dto.service>) {
    return this.transaction(async (db) => {
      await db.execute(sql`select pg_advisory_xact_lock(716813)`);
      await this.required(
        db
          .select({ category: services.category })
          .from(services)
          .where(eq(services.category, current))
          .for("update"),
      );
      if (s.category !== current) {
        const [clash] = await db
          .select()
          .from(services)
          .where(eq(services.category, s.category));
        if (clash)
          throw new ConflictException("خدمتی با این نام از قبل وجود دارد");

        for (const table of [tickets, articles, rules])
          await db
            .update(table)
            .set({ category: s.category })
            .where(eq(table.category, current));
      }
      return this.required(
        db
          .update(services)
          .set(s)
          .where(eq(services.category, current))
          .returning({ category: services.category }),
      );
    });
  }
  removeService(category: string) {
    return this.transaction(async (db) => {
      await this.required(
        db
          .select({ category: services.category })
          .from(services)
          .where(eq(services.category, category))
          .for("update"),
      );
      const [used] = await db
        .select({ id: tickets.id })
        .from(tickets)
        .where(eq(tickets.category, category))
        .limit(1);
      if (used)
        throw new ConflictException(
          "این خدمت در تیکت‌ها استفاده شده و حذف نمی‌شود",
        );

      await db.delete(flows).where(eq(flows.category, category));
      await db.delete(rules).where(eq(rules.category, category));
      return this.required(
        db
          .delete(services)
          .where(eq(services.category, category))
          .returning({ category: services.category }),
      );
    });
  }
  rules() {
    return this.orm.select().from(rules);
  }
  rule(r: z.infer<typeof dto.rule>) {
    return one<{ category: string }>(
      this.orm,
      sql`insert into rules(category,agent,hours,followup,resolution,calendar) select ${r.category},id,${r.hours},${r.followup},${r.resolution},${r.calendar} from users where id=${r.agent} and role!='customer' on conflict(category) do update set agent=${r.agent},hours=${r.hours},followup=${r.followup},resolution=${r.resolution},calendar=${r.calendar} returning category`,
    );
  }
  removeRule(category: string) {
    return this.required(
      this.orm
        .delete(rules)
        .where(eq(rules.category, category))
        .returning({ category: rules.category }),
    );
  }
}
