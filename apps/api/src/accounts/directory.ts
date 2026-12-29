import type { GovernanceRepository } from "./governance.repository";
import { Client } from "ldapts";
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
  async sync(repo: GovernanceRepository) {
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
      const entries = [];
      for (const e of searchEntries) {
        const mail = z.email().safeParse(e[LDAP_MAIL]);
        const name = e[LDAP_NAME];
        if (mail.success && e.dn && typeof name === "string")
          entries.push({
            directory_dn: e.dn,
            email: mail.data.toLowerCase(),
            name,
          });
      }
      return await repo.syncDirectory(entries);
    } finally {
      await c.unbind();
    }
  }
}
