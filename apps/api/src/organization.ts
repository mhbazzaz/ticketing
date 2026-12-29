import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from "@nestjs/common";
import { z } from "zod";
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
  Connection,
} from "./core";
import type { Organization, Tag, IntakeField } from "@desk/contracts";

const item = z.object({ name: title });
const tag = item.extend({ color: z.string().regex(/^#[0-9a-f]{6}$/i) });
const time = z.iso.time({ precision: -1 });
const shift = item.extend({
  zone: title.default("Asia/Tehran"),
  week: z
    .record(
      z.string().regex(/^[0-6]$/),
      z.tuple([time, time]).refine(([a, b]) => a < b),
    )
    .refine((w) =>
      Object.values(w).some(
        ([a, b]) =>
          Date.parse("2000-01-01T" + b + "Z") -
            Date.parse("2000-01-01T" + a + "Z") >=
          3600000,
      ),
    ),
});
const field = item
  .extend({
    category: title,
    kind: z.enum(["text", "textarea", "select", "number"]),
    hint: z.string().trim().max(300).default(""),
    options: z.array(z.string().trim().min(1).max(100)).max(100).default([]),
    required: z.boolean().default(false),
    staff_only: z.boolean().default(false),
  })
  .refine((f) => f.kind !== "select" || f.options.length > 0);
const team = item.extend({
  lead: id.nullable(),
  members: z.array(id).max(500),
  shift: id.nullable(),
});
const route = z.object({
  category: title,
  team: id.nullable(),
  shift: id.nullable(),
});

export async function saveAnswers(
  db: Connection,
  ticket: number,
  category: string,
  answers: Record<string, string>,
  customer: boolean,
  legacy?: string,
  legacyName?: string,
) {
  const fields = (
    await db.query<IntakeField & { legacy: boolean }>(
      "select * from fields where category=$1 and (not staff_only or not $2) for share",
      [category, customer],
    )
  ).rows;
  const pending = new Set(Object.keys(answers));
  const ids: number[] = [],
    values: string[] = [];
  for (const f of fields) {
    const key = String(f.id);
    if (!f.legacy) pending.delete(key);
    const value = (
      f.legacy ? (legacyName === f.name ? legacy : undefined) : answers[key]
    )?.trim();
    if (!value) {
      if (!f.legacy && f.required)
        throw new BadRequestException("فیلد الزامی است • " + f.name);
      continue;
    }
    if (
      (f.kind === "number" && !/^-?\d+(\.\d+)?$/.test(value)) ||
      (f.kind === "select" && !f.options.includes(value))
    )
      throw new BadRequestException("مقدار نامعتبر • " + f.name);
    ids.push(f.id);
    values.push(value);
  }
  if (pending.size) throw new BadRequestException();
  if (ids.length)
    await db.query(
      "insert into field_values select $1,* from unnest($2::int[],$3::text[])",
      [ticket, ids, values],
    );
}

@Controller()
export class OrganizationController {
  constructor(private db: Database) {}
  @Get("organization") async organization(
    @Current() u: User,
  ): Promise<Organization> {
    staff(u, true);
    const rows = async (sql: string) => (await this.db.query(sql)).rows;
    return {
      companies: await rows("select * from companies order by name"),
      customers: await rows(
        "select id,name,company from users where role='customer' order by name",
      ),
      teams: await rows(
        "select t.*,array(select person from members where team=t.id order by person) members from teams t order by name",
      ),
      shifts: await rows("select * from shifts order by name"),
      routes: await rows("select * from service_routes order by category"),
    };
  }
  @Get("tags") async tags(@Current() u: User): Promise<Tag[]> {
    permit(u, "tickets");
    return (await this.db.query("select * from tags order by name")).rows;
  }
  @Get("fields") async fields(@Current() u: User): Promise<IntakeField[]> {
    if (u.role !== "customer") permit(u, "tickets");
    return (
      await this.db.query(
        "select id,name,category,kind,hint,options,required,staff_only from fields where not legacy and (not staff_only or not $1) order by id",
        [u.role === "customer"],
      )
    ).rows;
  }
  @Delete("tags/:id") remove(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    staff(u, true);
    return one(this.db, "delete from tags where id=$1 returning id", [key]);
  }
  @Post("organization/:kind") async save(
    @Current() u: User,
    @Param("kind") kind: string,
    @Body() data: unknown,
  ) {
    staff(u, true);
    try {
      return await this.db.transaction(async (db) => {
        switch (kind) {
          case "tags": {
            const t = parse(tag.extend({ id: id.optional() }), data);
            return t.id
              ? one(
                  db,
                  "update tags set name=$1,color=$2 where id=$3 returning *",
                  [t.name, t.color, t.id],
                )
              : one(
                  db,
                  "insert into tags(name,color) values($1,$2) returning *",
                  [t.name, t.color],
                );
          }
          case "companies":
            return one(
              db,
              "insert into companies(name) values($1) returning *",
              [parse(item, data).name],
            );
          case "customer": {
            const c = parse(z.object({ id, company: id }), data);
            return one(
              db,
              "update users set company=$1 where id=$2 and role='customer' returning id,company",
              [c.company, c.id],
            );
          }
          case "teams": {
            const t = parse(team, data);
            const members = [
              ...new Set(t.lead ? [...t.members, t.lead] : t.members),
            ];
            const result = await one<{ id: number }>(
              db,
              "insert into teams(name,lead,shift) values($1,$2,$3) on conflict(name) do update set lead=$2,shift=$3 returning id",
              [t.name, t.lead, t.shift],
            );
            await db.query("delete from members where team=$1", [result.id]);
            const added = await db.query(
              "insert into members select $1,id from users where id=any($2) and role!='customer'",
              [result.id, members],
            );
            if (added.rowCount !== members.length)
              throw new BadRequestException();
            return result;
          }
          case "shifts": {
            const s = parse(shift, data);
            if (
              !(
                await db.query("select from pg_timezone_names where name=$1", [
                  s.zone,
                ])
              ).rowCount
            )
              throw new BadRequestException("منطقه زمانی نامعتبر است");
            return one(
              db,
              "insert into shifts(name,zone,week) values($1,$2,$3) on conflict(name) do update set zone=$2,week=$3 returning id",
              [s.name, s.zone, s.week],
            );
          }
          case "routes": {
            const r = parse(route, data);
            return one(
              db,
              "insert into service_routes(category,team,shift) values($1,$2,$3) on conflict(category) do update set team=$2,shift=$3 returning *",
              [r.category, r.team, r.shift],
            );
          }
          case "fields": {
            const f = parse(field, data);
            await one(
              db,
              "select category from services where category=$1 for update",
              [f.category],
            );
            return one(
              db,
              "insert into fields(category,name,kind,hint,options,required,staff_only) values($1,$2,$3,$4,$5,$6,$7) returning id",
              [
                f.category,
                f.name,
                f.kind,
                f.hint,
                f.options,
                f.required,
                f.staff_only,
              ],
            );
          }
          default:
            throw new BadRequestException();
        }
      });
    } catch (e) {
      if (
        e instanceof Error &&
        "code" in e &&
        ["23505", "23503"].includes(String(e.code))
      )
        throw new ConflictException("نام تکراری یا ارجاع نامعتبر است");
      throw e;
    }
  }
}
