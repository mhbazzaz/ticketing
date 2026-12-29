import { BadRequestException, Injectable } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { AbstractRepository, User, bindSql, one, parse } from "../core";
import { endpoints, engine_rules, skills } from "../database/schema";
import { rule, skillsInput } from "./engine.dto";

@Injectable()
export class EngineRepository extends AbstractRepository {
  async list() {
    return {
      rules: await this.orm
        .select()
        .from(engine_rules)
        .orderBy(engine_rules.position, engine_rules.id),
      hooks: await this.orm
        .select({ id: endpoints.id, name: endpoints.name })
        .from(endpoints)
        .where(eq(endpoints.enabled, true)),
      skills: await this.orm.select().from(skills),
    };
  }
  async skills(f: z.infer<typeof skillsInput>) {
    return one(
      this.orm,
      bindSql(
        f.enabled
          ? "insert into skills select id,$2 from users where id=$1 and role!='customer' on conflict(person,category) do update set person=excluded.person returning *"
          : "delete from skills where person=$1 and category=$2 returning *",
        [f.person, f.category],
      ),
    );
  }
  async create(u: User, data: unknown) {
    const r = parse(rule, data),
      a = r.actions;
    if (a.macro && !["created", "chat"].includes(r.event))
      throw new BadRequestException();
    return this.transaction(async (db) => {
      for (const selector of a.approvers ?? [])
        if (
          !(
            await db.execute(
              sql`select from users where staff_matches(id,${selector}) limit 1`,
            )
          ).rowCount
        )
          throw new BadRequestException("تأییدکننده مجاز پیدا نشد");
      for (const uid of [a.agent, a.person, a.escalate, a.watcher, a.notify])
        if (uid)
          await one(
            db,
            sql`select id from users where id=${uid} and (role='admin' or role='agent' and 'tickets'=any(permissions))`,
          );
      if (a.team) await one(db, sql`select id from teams where id=${a.team}`);
      return one(
        db,
        sql`insert into engine_rules(name,actor,event,position,enabled,stop,category,conditions,actions) values(${r.name},${u.id},${r.event},${r.position},${r.enabled},${r.stop},${r.category},${sql.param(r.conditions)},${sql.param(r.actions)}) returning id`,
      );
    });
  }
  enable(key: number, data: unknown) {
    const change = parse(z.object({ enabled: z.boolean() }), data);
    return this.required(
      this.orm
        .update(engine_rules)
        .set(change)
        .where(eq(engine_rules.id, key))
        .returning({ id: engine_rules.id }),
    );
  }
  remove(key: number) {
    return this.required(
      this.orm
        .delete(engine_rules)
        .where(eq(engine_rules.id, key))
        .returning({ id: engine_rules.id }),
    );
  }
  async pending(u: User, key: number) {
    return (
      await this.orm.execute(
        sql`select id,stage,selector,actor,approved,comment,decided,staff_matches(${u.id},selector) and decided is null and stage=(select min(stage) from signoffs where ticket=${key} and decided is null) eligible from signoffs where ticket=${key} order by id`,
      )
    ).rows;
  }
}
