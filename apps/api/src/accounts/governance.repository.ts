import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { desc, eq, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  AbstractRepository,
  User,
  bindSql,
  id,
  one,
  parse,
  title,
} from "../core";
import {
  api_keys,
  audit_events,
  custom_roles,
  endpoints,
  security_settings,
  sessions,
  tag_skills,
  units,
  users,
} from "../database/schema";
import { access } from "./accounts.dto";
import {
  digest,
  endpoint,
  eventsInput,
  issueInput,
  list,
  policy,
  rule,
  scopes,
  strings,
} from "./governance.dto";

@Injectable()
export class GovernanceRepository extends AbstractRepository {
  async control() {
    return {
      policy: await this.required(this.orm.select().from(security_settings)),
      roles: await this.orm.select().from(custom_roles),
      rules: (
        await this.orm.execute(
          sql`select u.id person,u.name,u.profile,u.active,u.unit,u.role,r.teams,r.companies,r.personal,r.managed from users u left join access_rules r on r.person=u.id order by u.name`,
        )
      ).rows,
      units: await this.orm.select().from(units).orderBy(units.id),
      keys: await this.orm
        .select({
          id: api_keys.id,
          name: api_keys.name,
          last_used: api_keys.last_used,
          scopes: api_keys.scopes,
          revoked: api_keys.revoked,
        })
        .from(api_keys)
        .orderBy(desc(api_keys.id)),
      hooks: await this.orm.select().from(endpoints),
      tags: await this.orm.select().from(tag_skills),
    };
  }
  async events(u: User, f: z.infer<typeof eventsInput>) {
    return (
      await this.orm.execute(
        sql`select e.*,u.name from audit_events e left join users u on e.actor=u.id where (${sql.param(f.actor)}::int is null or actor=${sql.param(f.actor)}) and (${sql.param(f.event)}::text is null or event ilike '%'||${sql.param(f.event)}||'%') and (${sql.param(f.day)}::date is null or (e.created at time zone 'Asia/Tehran')::date=${sql.param(f.day)}) and created>=now()-make_interval(days=>(select retention from security_settings)) order by e.id desc limit 300`,
      )
    ).rows;
  }
  async history(u: User) {
    return (
      await this.orm.execute(
        sql`select created,ip,event from audit_events where actor=${u.id} and event like 'login.%' order by id desc limit 25`,
      )
    ).rows;
  }
  async available(u: User, data: unknown) {
    const { online } = parse(z.object({ online: z.boolean() }), data);
    return one(
      this.orm,
      sql`insert into availability(person,online) values(${u.id},${online}) on conflict(person) do update set online=excluded.online returning online`,
    );
  }
  async save(kind: string, data: unknown) {
    switch (kind) {
      case "policy": {
        const p = parse(policy, data);
        return this.transaction(async (tx) => {
          await tx.update(security_settings).set(p);
          await tx
            .delete(audit_events)
            .where(
              sql`${audit_events.created}<now()-make_interval(days=>${p.retention})`,
            );
          return { saved: true };
        });
      }

      case "role": {
        const r = parse(access.extend({ name: title }), data);
        return this.transaction(async (db) => {
          const role = await one<{ id: number }>(
            db,
            sql`insert into custom_roles(name,permissions) values(${r.name},${sql.param(r.permissions)}) on conflict(name) do update set permissions=${sql.param(r.permissions)} returning id`,
          );
          await db.execute(
            sql`update users set permissions=${sql.param(r.permissions)} where profile=${role.id}`,
          );
          return role;
        });
      }
      case "unit": {
        const r = parse(
          z.object({ name: title, parent: id.nullable(), manager: id }),
          data,
        );
        return one(
          this.orm,
          sql`insert into units(name,parent,manager) select ${r.name},${r.parent},id from users where id=${r.manager} and role<>'customer' returning id`,
        );
      }
      case "scope": {
        const r = parse(rule, data);
        return this.transaction(async (db) => {
          const person = await one<{ role: string }>(
            db,
            sql`update users set unit=${r.unit},active=${r.active},profile=case when role='agent' then ${r.profile}::int end,permissions=case when role='agent' and ${r.profile}::int is not null then (select permissions from custom_roles where id=${r.profile}) else permissions end where id=${r.person} and role<>'admin' returning role`,
          );
          if (!r.active)
            await db.delete(sessions).where(eq(sessions.uid, r.person));
          if (person.role === "agent")
            await db.execute(
              sql`insert into access_rules values(${r.person},${sql.param(r.companies)},${sql.param(r.teams)},${r.personal},${r.managed}) on conflict(person) do update set companies=${sql.param(r.companies)},teams=${sql.param(r.teams)},personal=${r.personal},managed=${r.managed}`,
            );
          return person;
        });
      }
      case "skills": {
        const r = parse(z.object({ person: id, tags: list }), data);
        return this.transaction(async (db) => {
          await db.delete(tag_skills).where(eq(tag_skills.person, r.person));
          await db.execute(
            sql`insert into tag_skills select ${r.person},unnest(${sql.param(r.tags)}::int[]) on conflict do nothing`,
          );
          return { saved: true };
        });
      }
      case "company": {
        const r = parse(
          z.object({ id, domains: strings, services: strings }),
          data,
        );
        return one(
          this.orm,
          sql`update companies set domains=${sql.param(r.domains)},services=${sql.param(r.services)} where id=${r.id} returning id`,
        );
      }
      case "key": {
        const r = parse(
          z.object({ name: title, scopes: z.array(scopes).min(1).max(6) }),
          data,
        );
        const token = randomBytes(32).toString("hex");
        await this.orm.execute(
          sql`insert into api_keys(name,scopes,digest) values(${r.name},${sql.param(r.scopes)},${digest(token)})`,
        );
        return { token };
      }
      case "revoke":
        return one(
          this.orm,
          sql`update api_keys set revoked=true where id=${parse(z.object({ id }), data).id} returning id`,
        );
      case "hook": {
        const r = parse(endpoint, data);
        if (
          !process.env.HOOK_ORIGINS?.split(",").includes(new URL(r.url).origin)
        )
          throw new ForbiddenException();
        return one(
          this.orm,
          sql`insert into endpoints(name,url,alias,enabled,events) values(${r.name},${r.url},${r.alias},${r.enabled},${sql.param(r.events)}) returning id`,
        );
      }
      case "disable":
        return one(
          this.orm,
          sql`update endpoints set enabled=false where id=${parse(z.object({ id }), data).id} returning id`,
        );
      default:
        throw new BadRequestException();
    }
  }
  async issues(u: User, ticket: string) {
    return (
      await this.orm.execute(
        sql`select id,url,title from issues where ticket=${parse(z.coerce.number().int().positive(), ticket)} and visible_ticket(${u.id},ticket)`,
      )
    ).rows;
  }
  async issue(u: User, r: z.infer<typeof issueInput>) {
    return this.transaction(async (db) => {
      const issue = await one<{ id: number }>(
        db,
        sql`insert into issues(ticket,url,title,actor) select ${r.ticket},${sql.param(r.url)},${r.title},${u.id} where visible_ticket(${u.id},${r.ticket}) returning id`,
      );
      if (!r.url)
        await db.execute(
          sql`insert into outbox(kind,payload) values('issue',${sql.param({ issue: issue.id, ticket: r.ticket, title: r.title })})`,
        );
      return issue;
    });
  }
  async read(
    auth: string,
    after: string | undefined,
    r: z.infer<typeof scopes>,
  ) {
    const key = (
      await this.orm.execute<{ scopes: string[] }>(
        sql`update api_keys set last_used=now() where digest=${digest(auth.slice(7))} and not revoked returning scopes`,
      )
    ).rows[0];
    if (!key) throw new UnauthorizedException();
    if (!key.scopes.includes(r)) throw new ForbiddenException();
    const source = {
      tickets:
        "select id,owner,subject,agent,channel,category,priority,status,created,updated from tickets where true",
      messages:
        "select id,author,ticket,body,created from messages where not internal",
      customers:
        "select id,name,email,company from users where role='customer'",
      companies: "select id,name from companies where true",
      articles:
        "select id,title,body,slug from articles where state='published' and visibility='public' and portal in(select id from portals where company is null)",
      reports:
        "select id,category,score,answered-created response_time,resolved_at-created resolution_time from tickets where true",
    }[r];
    return (
      await this.orm.execute(
        bindSql(source + " and id>$1 order by id limit 100", [
          parse(z.coerce.number().int().min(0), after ?? 0),
        ]),
      )
    ).rows;
  }

  syncDirectory(
    entries: { directory_dn: string; email: string; name: string }[],
  ) {
    return this.transaction(async (tx) => {
      let synced = 0;
      for (const entry of entries) {
        const r = await tx
          .insert(users)
          .values({ ...entry, password: "!", role: "agent", permissions: [] })
          .onConflictDoUpdate({
            target: users.email,
            set: { name: entry.name },
            setWhere: eq(users.directory_dn, entry.directory_dn),
          });
        synced += r.rowCount ?? 0;
      }
      return { synced };
    });
  }
}
