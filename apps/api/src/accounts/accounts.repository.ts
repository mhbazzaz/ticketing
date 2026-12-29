import { Injectable } from "@nestjs/common";
import { Database, one, User } from "../core";
type Account = User & {
  directory_dn: string | null;
  active: boolean;
  locked: Date | null;
  password_date: Date;
  password: string;
  mfa: string | null;
  pending: string | null;
};
@Injectable()
export class AccountsRepository {
  constructor(readonly db: Database) {}
  async health() {
    await this.db.query("select 1");
    return { ok: true };
  }
  async byEmail(email: string): Promise<Account | undefined> {
    return (await this.db.query("select * from users where email=$1", [email]))
      .rows[0];
  }
  async user(id: number) {
    return one<Account>(this.db, "select * from users where id=$1", [id]);
  }
  async current(token: string) {
    return (
      await this.db.query(
        "select id,name,email,role,permissions,mfa is not null mfa_enabled from users join sessions on users.id=uid where active and token=$1 and expires>now()",
        [token],
      )
    ).rows[0];
  }
  async create(name: string, email: string, hash: string, role: string) {
    return (
      await this.db.query(
        "insert into users(name,email,password,role) values($1,$2,$3,$4) on conflict do nothing returning id",
        [name, email, hash, role],
      )
    ).rows[0];
  }
  async people(staffOnly: boolean, uid: number) {
    return (
      await this.db.query(
        "select id,name,email,role,permissions from users where (not $1::boolean and visible_company($2,company)) or role!='customer' order by name,id",
        [staffOnly, uid],
      )
    ).rows;
  }
  access(id: number, permissions: string[]) {
    return one<{ id: number }>(
      this.db,
      "update users set profile=null,permissions=$2 where id=$1 and role='agent' returning id",
      [id, permissions],
    );
  }
  async start(
    id: number,
    token: string,
    hash: string,
    mfa: string | null,
    step: number | null,
  ) {
    return this.db.transaction(async (db) => {
      await db.query(
        "delete from sessions where token in (select token from sessions where expires<=now() order by expires limit 100 for update skip locked)",
      );
      const ok = await db.query(
        "update users set failures=0,locked=null,last_step=$4 where active and (locked is null or locked<=now()) and id=$1 and password=$2 and mfa is not distinct from $3 and ($4::bigint is null or last_step is null or last_step<$4)",
        [id, hash, mfa, step],
      );
      if (!ok.rowCount) return false;
      await db.query(
        "delete from sessions where token in(select token from sessions where uid=$1 and (select sessions>0 from security_settings) order by expires desc offset (select greatest(sessions-1,0) from security_settings))",
        [id],
      );
      await db.query("insert into sessions(token,uid) values($1,$2)", [
        token,
        id,
      ]);
      return true;
    });
  }
  async end(token: string) {
    await this.db.query("delete from sessions where token=$1", [token]);
  }
  async enroll(id: number, key: string, password: string) {
    return one<{ id: number }>(
      this.db,
      "update users set pending=$2 where id=$1 and mfa is null and password=$3 returning id",
      [id, key, password],
    );
  }
  async configure(id: number, key: string, enabled: boolean, step: number) {
    return this.db.transaction(async (db) => {
      const ok = await db.query(
        enabled
          ? "update users set mfa=pending,pending=null,last_step=$3 where id=$1 and pending=$2 and mfa is null"
          : "update users set mfa=null,last_step=null where id=$1 and mfa=$2 and last_step<$3",
        [id, key, step],
      );
      if (ok.rowCount)
        await db.query("delete from sessions where uid=$1", [id]);
      return ok.rowCount;
    });
  }
  async recovery(email: string, digest: string, link: string) {
    await this.db.transaction(async (db) => {
      const r = await db.query(
        "update users set recovery=$1,recovery_until=now()+interval '15 minutes' where email=$2 and directory_dn is null returning id",
        [digest, email],
      );
      if (r.rowCount)
        await db.query(
          "insert into audit_events(actor,event) values($1,'reset.request')",
          [r.rows[0].id],
        );
      if (r.rowCount)
        await db.query("insert into outbox(kind,payload) values('email',$1)", [
          {
            to: email,
            subject: "بازیابی رمز عبور رسا",
            text: link,
            recovery: true,
          },
        ]);
    });
  }
  async replace(token: string, hash: string) {
    return this.db.transaction(async (db) => {
      const user = (
        await db.query(
          "update users set password=$2,password_date=now(),locked=null,failures=0,recovery=null,recovery_until=null,pending=null where recovery=$1 and recovery_until>now() returning id",
          [token, hash],
        )
      ).rows[0];
      if (user)
        await db.query(
          "insert into audit_events(actor,event) values($1,'reset.complete')",
          [user.id],
        );
      if (user) await db.query("delete from sessions where uid=$1", [user.id]);
      return !!user;
    });
  }
}
