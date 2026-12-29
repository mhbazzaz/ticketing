import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { filePolicy } from "./accounts/policy";
import { oidcEnabled } from "./accounts/sso";
import {
  AbstractRepository,
  Connection,
  User,
  bindSql,
  one,
  parse,
} from "./core";
import { branding, bulletins, resources } from "./database/schema";
import { brand, bulletin, contract, resource } from "./portal.dto";
const today = "(now() at time zone 'Asia/Tehran')::date";
const scope =
  "(company is null or company=(select company from users where id=$1))";
export async function checkContract(
  db: Connection,
  owner: number,
  category: string,
  kind?: string,
) {
  const policy = await one<{
    contracts: boolean;
    complaint: number | null;
    purchase: string | null;
  }>(db, sql`select contracts,complaint,purchase from branding for share`);
  if (
    (kind === "complaint" && !policy.complaint) ||
    (kind === "purchase" && category !== policy.purchase)
  )
    throw new BadRequestException();
  if (policy.contracts) {
    const customer = await one<{ company: number }>(
      db,
      sql`select company from users where id=${owner} for share`,
    );
    const allowed = await db.execute(
      bindSql(
        `with eligible as (select c.id from contracts c join coverage v on c.id=v.contract
 where c.company=$1 and v.category=$2 and ${today} between c.starts and c.ends and (c.quota is null or c.used<c.quota)
 order by c.ends,c.id limit 1 for update of c)
 update contracts c set used=used+1 from eligible where c.id=eligible.id and (c.quota is null or c.used<c.quota) returning c.id`,
        [customer.company, category],
      ),
    );
    if (!allowed.rowCount)
      throw new ForbiddenException(
        "قرارداد فعال یا سهمیه برای این خدمت ندارید",
      );
  }
  return kind === "complaint" ? policy.complaint : null;
}
@Injectable()
export class PortalRepository extends AbstractRepository {
  async branding() {
    return one(
      this.orm,
      sql`select name,color,logo,icon,greeting,${oidcEnabled()}::boolean sso from branding`,
    );
  }
  async home(u: User) {
    const admin = u.role === "admin";
    const policy = await one(
      this.orm,
      bindSql(
        "select contracts,sections,purchase," +
          (admin ? "complaint" : "complaint is not null complaint") +
          " from branding",
      ),
    );
    const notices = await this.orm.execute(
      bindSql(
        `select id,title,body,starts::text,ends::text,portal from bulletins where $2 or
 (${today} between starts and ends and ${scope} and (portal is null or exists(select from portals p where p.id=bulletins.portal and (p.company is null or p.company=(select company from users where id=$1))))) order by id desc`,
        [u.id, admin],
      ),
    );
    const files = await this.orm.execute(
      bindSql(
        "select id,title,filename from resources where $2 or " +
          scope +
          " order by id desc",
        [u.id, admin],
      ),
    );
    const plans = await this.orm.execute(
      bindSql(
        `select c.id,c.starts::text,c.ends::text,c.quota,c.used,c.ends-${today} remaining,array(select category from coverage where contract=c.id) categories,
 case when $2 then c.company end company from contracts c where $2 or (company=(select company from users where id=$1) and ${today} between starts and ends) order by ends`,
        [u.id, admin],
      ),
    );
    return {
      policy,
      plans: plans.rows,
      notices: notices.rows,
      files: files.rows,
    };
  }
  save(b: z.infer<typeof brand>) {
    return this.required(
      this.orm.update(branding).set(b).returning({ name: branding.name }),
    );
  }
  async addContract(c: z.infer<typeof contract>) {
    return this.transaction(async (db) => {
      const result = await one<{ id: number }>(
        db,
        sql`insert into contracts(company,starts,ends,quota) values(${c.company},${c.starts},${c.ends},${c.quota}) returning id`,
      );
      const rows = await db.execute(
        sql`insert into coverage select ${result.id},category from services where category=any(${sql.param(c.categories)})`,
      );
      if (rows.rowCount !== c.categories.length)
        throw new BadRequestException();
      return result;
    });
  }
  news(n: z.infer<typeof bulletin>) {
    return this.required(
      this.orm.insert(bulletins).values(n).returning({ id: bulletins.id }),
    );
  }
  async upload(data: unknown) {
    const f = parse(resource, data),
      bytes = Buffer.from(f.data, "base64");
    await filePolicy(this.orm, f.filename, bytes);
    if (!bytes.length || bytes.length > 2097152)
      throw new BadRequestException();
    return this.required(
      this.orm
        .insert(resources)
        .values({
          title: f.title,
          filename: f.filename,
          company: f.company,
          content: bytes,
        })
        .returning({ id: resources.id }),
    );
  }
  async download(u: User, key: number) {
    return await one<{ content: Buffer; filename: string }>(
      this.orm,
      bindSql(
        "select filename,content from resources where id=$2 and ($3 or " +
          scope +
          ")",
        [u.id, key, u.role === "admin"],
      ),
    );
  }
  async remove(kind: string, key: number) {
    if (kind !== "news" && kind !== "files") throw new BadRequestException();
    const table = kind === "news" ? bulletins : resources;
    return this.required(
      this.orm
        .delete(table)
        .where(eq(table.id, key))
        .returning({ id: table.id }),
    );
  }
}
