import {
  Controller,
  Post,
  Get,
  Param,
  Query,
  Body,
  Headers,
  SetMetadata,
  UnauthorizedException,
  ForbiddenException,
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  BadRequestException,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { mergeMap, catchError } from "rxjs";
import { z } from "zod";
import { isIP } from "node:net";
import { createHash, randomBytes } from "node:crypto";
import {
  Current,
  Database,
  User,
  staff,
  permit,
  id,
  title,
  parse,
  one,
} from "../core";
import { access } from "./accounts.dto";
import { Directory } from "./directory";
const resources = [
  "tickets",
  "messages",
  "customers",
  "companies",
  "articles",
  "reports",
] as const;
const scopes = z.enum(resources);
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const strings = z.array(z.string().trim().min(1).max(120)).max(150);
const whole = z.number().int().min(0);
const policy = z.object({
  minimum: whole.min(10).max(64),
  complex: z.boolean(),
  expiry: whole.max(3650),
  sessions: whole.max(100),
  attempts: whole.min(3).max(100),
  ips: strings.refine((list) => list.every((v) => isIP(v))),
  extensions: strings,
  mime: strings,
  retention: whole.min(1).max(3650),
  directory: z.boolean(),
});
const list = z.array(id).max(200);
const rule = z.object({
  person: id,
  teams: list,
  companies: list,
  personal: z.boolean(),
  managed: z.boolean(),
  profile: id.nullable(),
  active: z.boolean(),
  unit: id.nullable(),
});
const url = z.url({ protocol: /^https$/ }).max(1000);
const endpoint = z.object({
  name: title,
  url,
  alias: z.string().regex(/^[A-Z][A-Z0-9_]{0,40}$/),
  enabled: z.boolean(),
  events: z
    .array(z.enum(["created", "updated", "reply", "breach", "survey"]))
    .max(5),
});
@Injectable()
export class Audit implements NestInterceptor {
  constructor(private db: Database) {}
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest();
    const route = String(req.route.path).replace(/^\//, "");
    const write = (event: string) =>
      this.db.query(
        "insert into audit_events(actor,event,ip) values($1,$2,$3)",
        [req.user?.id, event, req.ip],
      );
    return next.handle().pipe(
      mergeMap(async (result) => {
        const event =
          route === "logout"
            ? "logout"
            : route === "mfa/confirm"
              ? result?.enabled
                ? "mfa.enable"
                : "mfa.disable"
              : route === "reports/csv"
                ? "ticket.export"
                : route === "agents/:id/access"
                  ? "permission.change"
                  : route === "control/:kind"
                    ? "settings." + req.params.kind
                    : route === "articles" && req.method === "POST"
                      ? "article." + String(req.body.state ?? "published")
                      : route === "knowledge/:id/decision"
                        ? req.body.approve
                          ? "article.published"
                          : "article.rejected"
                        : req.method !== "GET" &&
                            /^(integrations|mailboxes|sso|layout|portal\/settings|organization|engine|closing|services)/.test(
                              route,
                            )
                          ? "settings.change"
                          : null;
        if (event) await write(event);
        return result;
      }),
      catchError(async (err) => {
        if (err instanceof UnauthorizedException && /^(hooks|v1)/.test(route))
          await write("integration.auth_failure");
        throw err;
      }),
    );
  }
}
@Controller()
export class Governance {
  constructor(private db: Database) {}
  @Get("control") async control(@Current() u: User) {
    staff(u, true);
    const rows = async (sql: string) => (await this.db.query(sql)).rows;
    return {
      policy: (await rows("select * from security_settings"))[0],
      roles: await rows("select * from custom_roles"),
      rules: await rows(
        "select u.id person,u.name,u.profile,u.active,u.unit,u.role,r.teams,r.companies,r.personal,r.managed from users u left join access_rules r on r.person=u.id order by u.name",
      ),
      units: await rows("select * from units order by id"),
      keys: await rows(
        "select id,name,last_used,scopes,revoked from api_keys order by id desc",
      ),
      hooks: await rows("select * from endpoints"),
      tags: await rows("select * from tag_skills"),
    };
  }
  @Get("audit") async events(@Current() u: User, @Query() data: unknown) {
    permit(u, "audit");
    const f = parse(
      z.object({
        actor: z.coerce.number().int().positive().optional(),
        event: z.string().max(120).optional(),
        day: z.iso.date().optional(),
      }),
      data,
    );
    return (
      await this.db.query(
        "select e.*,u.name from audit_events e left join users u on e.actor=u.id where ($1::int is null or actor=$1) and ($2::text is null or event ilike '%'||$2||'%') and ($3::date is null or (e.created at time zone 'Asia/Tehran')::date=$3) and created>=now()-make_interval(days=>(select retention from security_settings)) order by e.id desc limit 300",
        [f.actor, f.event, f.day],
      )
    ).rows;
  }
  @Get("login-history") async history(@Current() u: User) {
    staff(u);
    return (
      await this.db.query(
        "select created,ip,event from audit_events where actor=$1 and event like 'login.%' order by id desc limit 25",
        [u.id],
      )
    ).rows;
  }
  @Post("availability") available(@Current() u: User, @Body() data: unknown) {
    permit(u, "tickets");
    return one(
      this.db,
      "insert into availability values($1,$2) on conflict(person) do update set online=$2 returning online",
      [u.id, parse(z.object({ online: z.boolean() }), data).online],
    );
  }
  @Post("control/:kind") async save(
    @Current() u: User,
    @Param("kind") kind: string,
    @Body() data: unknown,
  ) {
    staff(u, true);
    switch (kind) {
      case "policy": {
        const p = parse(policy, data);
        await this.db.query(
          "update security_settings set minimum=$1,complex=$2,expiry=$3,sessions=$4,attempts=$5,ips=$6,extensions=$7,mime=$8,retention=$9,directory=$10",
          [
            p.minimum,
            p.complex,
            p.expiry,
            p.sessions,
            p.attempts,
            p.ips,
            p.extensions,
            p.mime,
            p.retention,
            p.directory,
          ],
        );
        await this.db.query(
          "delete from audit_events where created<now()-make_interval(days=>$1)",
          [p.retention],
        );
        return { saved: true };
      }
      case "sync":
        return new Directory().sync(this.db);
      case "role": {
        const r = parse(access.extend({ name: title }), data);
        return this.db.transaction(async (db) => {
          const role = await one<{ id: number }>(
            db,
            "insert into custom_roles(name,permissions) values($1,$2) on conflict(name) do update set permissions=$2 returning id",
            [r.name, r.permissions],
          );
          await db.query("update users set permissions=$2 where profile=$1", [
            role.id,
            r.permissions,
          ]);
          return role;
        });
      }
      case "unit": {
        const r = parse(
          z.object({ name: title, parent: id.nullable(), manager: id }),
          data,
        );
        return one(
          this.db,
          "insert into units(name,parent,manager) select $1,$2,id from users where id=$3 and role<>'customer' returning id",
          [r.name, r.parent, r.manager],
        );
      }
      case "scope": {
        const r = parse(rule, data);
        return this.db.transaction(async (db) => {
          const person = await one<{ role: string }>(
            db,
            "update users set unit=$1,active=$2,profile=case when role='agent' then $3::int end,permissions=case when role='agent' and $3::int is not null then (select permissions from custom_roles where id=$3) else permissions end where id=$4 and role<>'admin' returning role",
            [r.unit, r.active, r.profile, r.person],
          );
          if (!r.active)
            await db.query("delete from sessions where uid=$1", [r.person]);
          if (person.role === "agent")
            await db.query(
              "insert into access_rules values($1,$2,$3,$4,$5) on conflict(person) do update set companies=$2,teams=$3,personal=$4,managed=$5",
              [r.person, r.companies, r.teams, r.personal, r.managed],
            );
          return person;
        });
      }
      case "skills": {
        const r = parse(z.object({ person: id, tags: list }), data);
        return this.db.transaction(async (db) => {
          await db.query("delete from tag_skills where person=$1", [r.person]);
          await db.query(
            "insert into tag_skills select $1,unnest($2::int[]) on conflict do nothing",
            [r.person, r.tags],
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
          this.db,
          "update companies set domains=$1,services=$2 where id=$3 returning id",
          [r.domains, r.services, r.id],
        );
      }
      case "key": {
        const r = parse(
          z.object({ name: title, scopes: z.array(scopes).min(1).max(6) }),
          data,
        );
        const token = randomBytes(32).toString("hex");
        await this.db.query(
          "insert into api_keys(name,scopes,digest) values($1,$2,$3)",
          [r.name, r.scopes, digest(token)],
        );
        return { token };
      }
      case "revoke":
        return one(
          this.db,
          "update api_keys set revoked=true where id=$1 returning id",
          [parse(z.object({ id }), data).id],
        );
      case "hook": {
        const r = parse(endpoint, data);
        if (
          !process.env.HOOK_ORIGINS?.split(",").includes(new URL(r.url).origin)
        )
          throw new ForbiddenException();
        return one(
          this.db,
          "insert into endpoints(name,url,alias,enabled,events) values($1,$2,$3,$4,$5) returning id",
          [r.name, r.url, r.alias, r.enabled, r.events],
        );
      }
      case "disable":
        return one(
          this.db,
          "update endpoints set enabled=false where id=$1 returning id",
          [parse(z.object({ id }), data).id],
        );
      default:
        throw new BadRequestException();
    }
  }
  @Get("issues/:ticket") async issues(
    @Current() u: User,
    @Param("ticket") ticket: string,
  ) {
    permit(u, "tickets");
    return (
      await this.db.query(
        "select id,url,title from issues where ticket=$1 and visible_ticket($2,ticket)",
        [parse(z.coerce.number().int().positive(), ticket), u.id],
      )
    ).rows;
  }
  @Post("issues") async issue(@Current() u: User, @Body() data: unknown) {
    permit(u, "tickets");
    const r = parse(z.object({ ticket: id, title, url: url.optional() }), data);
    return this.db.transaction(async (db) => {
      const issue = await one<{ id: number }>(
        db,
        "insert into issues(ticket,url,title,actor) select $1,$2,$3,$4 where visible_ticket($4,$1) returning id",
        [r.ticket, r.url, r.title, u.id],
      );
      if (!r.url)
        await db.query("insert into outbox(kind,payload) values('issue',$1)", [
          { issue: issue.id, ticket: r.ticket, title: r.title },
        ]);
      return issue;
    });
  }
  @SetMetadata("provider", true) @Get("openapi.json") spec() {
    return {
      openapi: "3.0.3",
      info: { title: "Rasa Desk", version: "1" },
      servers: [{ url: "/api" }],
      components: {
        securitySchemes: { token: { type: "http", scheme: "bearer" } },
      },
      security: [{ token: [] }],
      paths: Object.fromEntries(
        resources.map((r) => [
          "/v1/" + r,
          {
            get: {
              summary: "Read " + r,
              parameters: [
                { name: "after", in: "query", schema: { type: "integer" } },
              ],
              responses: {
                "200": { description: "Up to 100 rows" },
                "401": { description: "Unauthorized" },
                "403": { description: "Missing scope" },
              },
            },
          },
        ]),
      ),
    };
  }
  @SetMetadata("provider", true)
  @Throttle({ default: { limit: 100, ttl: 60000 } })
  @Get("v1/:resource")
  async read(
    @Param("resource") resource: string,
    @Headers("authorization") auth: string,
    @Query("after") after?: string,
  ) {
    const r = parse(scopes, resource);
    if (!/^Bearer [a-f0-9]{64}$/.test(auth ?? ""))
      throw new UnauthorizedException();
    const key = (
      await this.db.query(
        "update api_keys set last_used=now() where digest=$1 and not revoked returning scopes",
        [digest(auth.slice(7))],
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
      await this.db.query(source + " and id>$1 order by id limit 100", [
        parse(z.coerce.number().int().min(0), after ?? 0),
      ])
    ).rows;
  }
}
