import { Injectable } from "@nestjs/common";
import {
  and,
  count,
  eq,
  gt,
  ilike,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { AbstractRepository, one, User } from "../core";
import {
  audit_events,
  oidc_links,
  oidc_requests,
  outbox,
  security_settings,
  sessions,
  users,
} from "../database/schema";
import { passwordPolicy } from "./policy";
const identity = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  permissions: users.permissions,
};
@Injectable()
export class AccountsRepository extends AbstractRepository {
  async health() {
    await this.orm.execute(sql`select 1`);
    return { ok: true };
  }

  settings() {
    return this.required(this.orm.select().from(security_settings));
  }
  checkPassword(password: string) {
    return passwordPolicy(this.orm, password);
  }
  async byEmail(email: string) {
    return (
      await this.orm.select().from(users).where(eq(users.email, email))
    )[0];
  }
  user(id: number) {
    return this.required(this.orm.select().from(users).where(eq(users.id, id)));
  }
  async current(token: string) {
    return (
      await this.orm
        .select({ ...identity, mfa_enabled: isNotNull(users.mfa) })
        .from(users)
        .innerJoin(sessions, eq(users.id, sessions.uid))
        .where(
          and(
            eq(users.active, true),
            eq(sessions.token, token),
            gt(sessions.expires, sql`now()`),
          ),
        )
    )[0];
  }
  async create(
    name: string,
    email: string,
    password: string,
    role: User["role"],
  ) {
    return (
      await this.orm
        .insert(users)
        .values({ name, email, password, role })
        .onConflictDoNothing()
        .returning({ id: users.id })
    )[0];
  }
  people(staffOnly: boolean, uid: number) {
    return this.orm
      .select(identity)
      .from(users)
      .where(this.visiblePeople(staffOnly, uid))
      .orderBy(users.name, users.id);
  }
  async directory(
    staffOnly: boolean,
    uid: number,
    page: number,
    size: number,
    q?: string,
    role?: User["role"],
  ) {
    const term = q?.replace(/[%_\\]/g, "\\$&");
    const where = and(
      this.visiblePeople(staffOnly, uid),
      role ? eq(users.role, role) : undefined,
      term
        ? or(
            ilike(users.name, "%" + term + "%"),
            ilike(users.email, "%" + term + "%"),
          )
        : undefined,
    );
    const [{ total }] = await this.orm
      .select({ total: count() })
      .from(users)
      .where(where);
    const items = await this.orm
      .select(identity)
      .from(users)
      .where(where)
      .orderBy(users.name, users.id)
      .limit(size)
      .offset((page - 1) * size);
    return { items, total: Number(total), page, size };
  }
  private visiblePeople(staffOnly: boolean, uid: number) {
    return or(
      ne(users.role, "customer"),
      staffOnly ? undefined : sql`visible_company(${uid},${users.company})`,
    );
  }
  access(id: number, permissions: string[]) {
    return this.required(
      this.orm
        .update(users)
        .set({ profile: null, permissions })
        .where(and(eq(users.id, id), eq(users.role, "agent")))
        .returning({ id: users.id }),
    );
  }
  audit(actor: number | null, event: string, ip: string | undefined) {
    return this.orm.insert(audit_events).values({ actor, event, ip });
  }
  failedLogin(uid: number | null, ip: string) {
    return this.transaction(async (tx) => {
      const r = await tx.execute(
        sql`update users set failures=case when failures+1>=attempts then 0 else failures+1 end,locked=case when failures+1>=attempts then now()+interval '15 minutes' end from security_settings where id=${uid} and (locked is null or locked<=now()) returning locked`,
      );

      await tx
        .insert(audit_events)
        .values({ actor: uid, event: "login.failure", ip });
      if (r.rows[0]?.locked)
        await tx
          .insert(audit_events)
          .values({ actor: uid, event: "lockout", ip });
    });
  }
  async start(
    id: number,
    token: string,
    hash: string,
    mfa: string | null,
    step: number | null,
  ) {
    return this.transaction(async (db) => {
      await db.execute(
        sql`delete from sessions where token in (select token from sessions where expires<=now() order by expires limit 100 for update skip locked)`,
      );
      const ok = await db.execute(
        sql`update users set failures=0,locked=null,last_step=${step} where active and (locked is null or locked<=now()) and id=${id} and password=${hash} and mfa is not distinct from ${mfa} and (${step}::bigint is null or last_step is null or last_step<${step})`,
      );
      if (!ok.rowCount) return false;
      await db.execute(
        sql`delete from sessions where token in(select token from sessions where uid=${id} and (select sessions>0 from security_settings) order by expires desc offset (select greatest(sessions-1,0) from security_settings))`,
      );

      await db.insert(sessions).values({ token, uid: id });
      return true;
    });
  }
  async end(token: string) {
    await this.orm.delete(sessions).where(eq(sessions.token, token));
  }
  enroll(id: number, pending: string, password: string) {
    return this.required(
      this.orm
        .update(users)
        .set({ pending })
        .where(
          and(
            eq(users.id, id),
            isNull(users.mfa),
            eq(users.password, password),
          ),
        )
        .returning({ id: users.id }),
    );
  }
  configure(id: number, key: string, enabled: boolean, step: number) {
    return this.transaction(async (db) => {
      const ok = await db
        .update(users)
        .set(
          enabled
            ? { mfa: users.pending, pending: null, last_step: String(step) }
            : { mfa: null, last_step: null },
        )
        .where(
          and(
            eq(users.id, id),
            enabled
              ? and(eq(users.pending, key), isNull(users.mfa))
              : and(eq(users.mfa, key), lt(users.last_step, String(step))),
          ),
        );
      if (ok.rowCount) await db.delete(sessions).where(eq(sessions.uid, id));
      return ok.rowCount;
    });
  }
  recovery(email: string, recovery: string, link: string) {
    return this.transaction(async (db) => {
      const [user] = await db
        .update(users)
        .set({ recovery, recovery_until: sql`now()+interval '15 minutes'` })
        .where(and(eq(users.email, email), isNull(users.directory_dn)))
        .returning({ id: users.id });
      if (!user) return;
      await db
        .insert(audit_events)
        .values({ actor: user.id, event: "reset.request" });
      await db.insert(outbox).values({
        kind: "email",
        payload: {
          to: email,
          subject: "بازیابی رمز عبور رسا",
          text: link,
          recovery: true,
        },
      });
    });
  }
  replace(token: string, password: string) {
    return this.transaction(async (db) => {
      const [user] = await db
        .update(users)
        .set({
          password,
          password_date: sql`now()`,
          locked: null,
          failures: 0,
          recovery: null,
          recovery_until: null,
          pending: null,
        })
        .where(
          and(eq(users.recovery, token), gt(users.recovery_until, sql`now()`)),
        )
        .returning({ id: users.id });
      if (!user) return false;
      await db
        .insert(audit_events)
        .values({ actor: user.id, event: "reset.complete" });
      await db.delete(sessions).where(eq(sessions.uid, user.id));
      return true;
    });
  }

  unlink(person: number) {
    return this.required(
      this.orm
        .delete(oidc_links)
        .where(eq(oidc_links.person, person))
        .returning({ person: oidc_links.person }),
    );
  }
  link(person: number, issuer: string, subject: string) {
    return one(
      this.orm,
      sql`insert into oidc_links(person,issuer,subject) select id,${issuer},${subject} from users where id=${person} and role='agent' on conflict(person) do update set issuer=excluded.issuer,subject=excluded.subject returning person`,
    );
  }
  async rememberChallenge(
    digest: string,
    state: string,
    nonce: string,
    verifier: string,
  ) {
    await this.orm
      .delete(oidc_requests)
      .where(lt(oidc_requests.expires, sql`now()`));
    await this.orm
      .insert(oidc_requests)
      .values({ digest, state, nonce, verifier });
  }
  async consumeChallenge(digest: string) {
    const t = oidc_requests;
    return (
      await this.orm
        .delete(t)
        .where(and(eq(t.digest, digest), gt(t.expires, sql`now()`)))
        .returning({ state: t.state, nonce: t.nonce, verifier: t.verifier })
    )[0];
  }
  async linkedAccount(
    issuer: string | undefined,
    subject: string,
    ip: string | undefined,
  ) {
    return (
      await this.orm.execute<{ id: number; password: string }>(
        sql`select u.id,u.password from oidc_links l join users u on u.id=l.person cross join security_settings s where l.issuer=${issuer} and l.subject=${subject} and u.active and u.role='agent' and u.mfa is null and (cardinality(s.ips)=0 or ${ip}=any(s.ips))`,
      )
    ).rows[0];
  }
}
