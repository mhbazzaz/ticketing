import { oidcEnabled } from "./accounts/sso";
import { filePolicy } from "./accounts/policy";
import {
  Body,
  Controller,
  Get,
  Post,
  Delete,
  Param,
  ParseIntPipe,
  SetMetadata,
  StreamableFile,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import { z } from "zod";
import {
  Connection,
  User,
  staff,
  Current,
  Database,
  parse,
  one,
  title,
  id,
  body,
} from "./core";
const asset = z
  .url({ protocol: /^https$/ })
  .max(500)
  .nullable();
const brand = z.object({
  name: title,
  color: z
    .string()
    .regex(/^#[a-f0-9]{6}$/i)
    .nullable(),
  icon: asset,
  logo: asset,
  greeting: title,
  sections: z
    .array(z.enum(["knowledge", "tickets", "announcements", "surveys"]))
    .max(4),
  contracts: z.boolean(),
  complaint: id.nullable(),
  purchase: title.nullable(),
});
const windowFields = { starts: z.iso.date(), ends: z.iso.date() };
const contract = z.object({
  ...windowFields,
  company: id,
  quota: id.nullable(),
  categories: z.array(title).nonempty().max(250),
});
const bulletin = z.object({
  ...windowFields,
  company: id.nullable(),
  portal: id.nullable(),
  title,
  body,
});
const resource = z.object({
  title,
  company: id.nullable(),
  filename: title,
  data: z.base64().max(2796204),
});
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
  }>(db, "select contracts,complaint,purchase from branding for share");
  if (
    (kind === "complaint" && !policy.complaint) ||
    (kind === "purchase" && category !== policy.purchase)
  )
    throw new BadRequestException();
  if (policy.contracts) {
    const customer = await one<{ company: number }>(
      db,
      "select company from users where id=$1 for share",
      [owner],
    );
    const allowed = await db.query(
      `with eligible as (select c.id from contracts c join coverage v on c.id=v.contract
 where c.company=$1 and v.category=$2 and ${today} between c.starts and c.ends and (c.quota is null or c.used<c.quota)
 order by c.ends,c.id limit 1 for update of c)
 update contracts c set used=used+1 from eligible where c.id=eligible.id and (c.quota is null or c.used<c.quota) returning c.id`,
      [customer.company, category],
    );
    if (!allowed.rowCount)
      throw new ForbiddenException(
        "قرارداد فعال یا سهمیه برای این خدمت ندارید",
      );
  }
  return kind === "complaint" ? policy.complaint : null;
}

@Controller()
export class Portal {
  constructor(private db: Database) {}
  @SetMetadata("public", true) @Get("branding") branding() {
    return one(
      this.db,
      "select name,color,logo,icon,greeting,$1::boolean sso from branding",
      [oidcEnabled()],
    );
  }
  @Get("portal") async home(@Current() u: User) {
    const admin = u.role === "admin";
    const policy = await one(
      this.db,
      "select contracts,sections,purchase," +
        (admin ? "complaint" : "complaint is not null complaint") +
        " from branding",
    );
    const notices = await this.db.query(
      `select id,title,body,starts::text,ends::text,portal from bulletins where $2 or
 (${today} between starts and ends and ${scope} and (portal is null or exists(select from portals p where p.id=bulletins.portal and (p.company is null or p.company=(select company from users where id=$1))))) order by id desc`,
      [u.id, admin],
    );
    const files = await this.db.query(
      "select id,title,filename from resources where $2 or " +
        scope +
        " order by id desc",
      [u.id, admin],
    );
    const plans = await this.db.query(
      `select c.id,c.starts::text,c.ends::text,c.quota,c.used,c.ends-${today} remaining,array(select category from coverage where contract=c.id) categories,
 case when $2 then c.company end company from contracts c where $2 or (company=(select company from users where id=$1) and ${today} between starts and ends) order by ends`,
      [u.id, admin],
    );
    return {
      policy,
      plans: plans.rows,
      notices: notices.rows,
      files: files.rows,
    };
  }
  @Post("portal/settings") save(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const b = parse(brand, data);
    return one(
      this.db,
      "update branding set name=$1,color=$2,logo=$3,icon=$4,greeting=$5,sections=$6,contracts=$7,complaint=$8,purchase=$9 returning name",
      [
        b.name,
        b.color,
        b.logo,
        b.icon,
        b.greeting,
        b.sections,
        b.contracts,
        b.complaint,
        b.purchase,
      ],
    );
  }
  @Post("portal/contracts") addContract(
    @Current() u: User,
    @Body() data: unknown,
  ) {
    staff(u, true);
    const c = parse(contract, data);
    if (c.ends < c.starts) throw new BadRequestException();
    return this.db.transaction(async (db) => {
      const result = await one<{ id: number }>(
        db,
        "insert into contracts(company,starts,ends,quota) values($1,$2,$3,$4) returning id",
        [c.company, c.starts, c.ends, c.quota],
      );
      const rows = await db.query(
        "insert into coverage select $1,category from services where category=any($2)",
        [result.id, c.categories],
      );
      if (rows.rowCount !== c.categories.length)
        throw new BadRequestException();
      return result;
    });
  }
  @Post("portal/news") news(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const n = parse(bulletin, data);
    if (n.ends < n.starts) throw new BadRequestException();
    return one(
      this.db,
      "insert into bulletins(title,body,starts,ends,company,portal) values($1,$2,$3,$4,$5,$6) returning id",
      [n.title, n.body, n.starts, n.ends, n.company, n.portal],
    );
  }
  @Post("portal/files") async upload(
    @Current() u: User,
    @Body() data: unknown,
  ) {
    staff(u, true);
    const f = parse(resource, data),
      bytes = Buffer.from(f.data, "base64");
    await filePolicy(this.db, f.filename, bytes);
    if (!bytes.length || bytes.length > 2097152)
      throw new BadRequestException();
    return one(
      this.db,
      "insert into resources(title,filename,content,company) values($1,$2,$3,$4) returning id",
      [f.title, f.filename, bytes, f.company],
    );
  }
  @Get("portal/files/:id") async download(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    const f = await one<{ content: Buffer; filename: string }>(
      this.db,
      "select filename,content from resources where id=$2 and ($3 or " +
        scope +
        ")",
      [u.id, key, u.role === "admin"],
    );
    return new StreamableFile(f.content, {
      type: "application/octet-stream",
      disposition:
        "attachment; filename*=UTF-8''" + encodeURIComponent(f.filename),
    });
  }
  @Delete("portal/:kind/:id") remove(
    @Current() u: User,
    @Param("kind") kind: string,
    @Param("id", ParseIntPipe) key: number,
  ) {
    staff(u, true);
    if (kind !== "news" && kind !== "files") throw new BadRequestException();
    return one(
      this.db,
      "delete from " +
        (kind === "news" ? "bulletins" : "resources") +
        " where id=$1 returning id",
      [key],
    );
  }
}
