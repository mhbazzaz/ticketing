import { Client } from "ldapts";
import { Database } from "../core";
import { z } from "zod";
export class Directory {
  constructor(
    private create = () => {
      const url = process.env.LDAP_URL;
      if (!url?.startsWith("ldaps://")) throw Error();
      return new Client({ url, connectTimeout: 5000, timeout: 10000 });
    },
  ) {}
  async verify(dn: string, password: string) {
    const c = this.create();
    try {
      await c.bind(dn, password);
      return true;
    } catch {
      return false;
    } finally {
      await c.unbind();
    }
  }
  async sync(db: Database) {
    const c = this.create();
    const {
      LDAP_BASE,
      LDAP_BIND_DN,
      LDAP_BIND_PASSWORD,
      LDAP_MAIL = "mail",
      LDAP_NAME = "displayName",
      LDAP_FILTER = "(&(objectClass=person)(mail=*))",
    } = process.env;
    if (!LDAP_BASE || !LDAP_BIND_DN || !LDAP_BIND_PASSWORD) throw Error();
    try {
      await c.bind(LDAP_BIND_DN, LDAP_BIND_PASSWORD);
      const { searchEntries } = await c.search(LDAP_BASE, {
        scope: "sub",
        filter: LDAP_FILTER,
        attributes: [LDAP_MAIL, LDAP_NAME],
        paged: { pageSize: 250 },
      });
      return db.transaction(async (tx) => {
        let synced = 0;
        for (const e of searchEntries) {
          const mail = z.email().safeParse(e[LDAP_MAIL]);
          if (!mail.success || !e.dn || typeof e[LDAP_NAME] !== "string")
            continue;
          const r = await tx.query(
            "insert into users(directory_dn,email,name,password,role,permissions) values($1,$2,$3,'!','agent','{}') on conflict(email) do update set name=$3 where users.directory_dn=$1",
            [e.dn, mail.data.toLowerCase(), e[LDAP_NAME]],
          );
          synced += r.rowCount ?? 0;
        }
        return { synced };
      });
    } finally {
      await c.unbind();
    }
  }
}
