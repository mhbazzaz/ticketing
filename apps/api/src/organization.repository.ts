import type { IntakeField, Organization, Tag } from "@desk/contracts";
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { and, eq, getTableColumns, sql } from "drizzle-orm";
import { z } from "zod";
import { filePolicy } from "./accounts/policy";
import {
  AbstractRepository,
  Connection,
  User,
  id,
  one,
  parse,
  pgCode,
} from "./core";
import {
  companies,
  members as memberships,
  service_routes,
  shifts,
  tags,
  teams,
  users,
} from "./database/schema";
import { field, item, route, shift, tag, team } from "./organization.dto";
export async function saveAnswers(
  db: Connection,
  ticket: number,
  category: string,
  answers: Record<string, string>,
  actor: number,
  uploads: Record<string, { name: string; data: string }>,
  legacy?: string,
  legacyName?: string,
) {
  const fields = (
    await db.execute<IntakeField & { legacy: boolean }>(
      sql`select * from fields where (category=${category} or id in(select field from shared_fields where category=${category})) and field_allowed(${actor},id,true) order by id for share`,
    )
  ).rows;
  const pending = new Set([...Object.keys(answers), ...Object.keys(uploads)]);
  const resolved = new Map<number, string>();
  const ids: number[] = [],
    values: string[] = [];
  for (const f of fields) {
    const key = String(f.id);
    const logic = f.logic,
      match = logic && resolved.get(logic.field) === logic.value;
    if (
      logic &&
      ((logic.action === "show" && !match) ||
        (logic.action === "hide" && match))
    )
      continue;
    if (!f.legacy) pending.delete(key);
    if (
      (uploads[key] && f.kind !== "file") ||
      (f.kind === "file" && answers[key] !== undefined)
    )
      throw new BadRequestException();
    const value = (
      f.legacy
        ? legacyName === f.name
          ? legacy
          : undefined
        : f.kind === "file"
          ? uploads[key]?.name
          : (answers[key] ?? f.preset)
    )?.trim();
    if (!value) {
      if (!f.legacy && (f.required || (logic?.action === "require" && match)))
        throw new BadRequestException("فیلد الزامی است • " + f.name);
      continue;
    }
    if (
      (f.kind === "number" && !/^-?\d+(\.\d+)?$/.test(value)) ||
      (f.kind === "select" && !f.options.includes(value))
    )
      throw new BadRequestException("مقدار نامعتبر • " + f.name);
    if (
      (f.kind === "date" && !z.iso.date().safeParse(value).success) ||
      (f.kind === "checkbox" && value !== "true")
    )
      throw new BadRequestException();
    if (f.kind === "multi") {
      let choices: unknown;
      try {
        choices = JSON.parse(value);
      } catch {
        throw new BadRequestException();
      }
      if (
        !Array.isArray(choices) ||
        !choices.length ||
        new Set(choices).size !== choices.length ||
        choices.some((v) => !f.options.includes(v))
      )
        throw new BadRequestException();
    }
    resolved.set(f.id, value);
    ids.push(f.id);
    values.push(value);
  }
  if (pending.size) throw new BadRequestException();
  if (ids.length)
    await db.execute(
      sql`insert into field_values select ${ticket},* from unnest(${sql.param(ids)}::int[],${sql.param(values)}::text[])`,
    );
  for (const [key, f] of Object.entries(uploads)) {
    const bytes = Buffer.from(f.data, "base64");
    await filePolicy(db, f.name, bytes);
    await db.execute(
      sql`insert into field_files values(${ticket},${key},${sql.param(bytes)})`,
    );
  }
}
@Injectable()
export class OrganizationRepository extends AbstractRepository {
  async organization(): Promise<Organization> {
    return {
      companies: await this.orm
        .select()
        .from(companies)
        .orderBy(companies.name),
      customers: await this.orm
        .select({ id: users.id, name: users.name, company: users.company })
        .from(users)
        .where(eq(users.role, "customer"))
        .orderBy(users.name),
      teams: await this.orm
        .select({
          ...getTableColumns(teams),
          members: sql<
            number[]
          >`array(select person from members where team=${teams.id} order by person)`,
        })
        .from(teams)
        .orderBy(teams.name),
      shifts: await this.orm.select().from(shifts).orderBy(shifts.name),
      routes: await this.orm
        .select()
        .from(service_routes)
        .orderBy(service_routes.category),
    };
  }
  tags(): Promise<Tag[]> {
    return this.orm.select().from(tags).orderBy(tags.name);
  }
  async file(u: User, ticket: number, field: number) {
    return await one<{ content: Buffer; answer: string }>(
      this.orm,
      sql`select content,answer from field_files join field_values using(ticket,field) where ticket=${ticket} and field=${field} and visible_ticket(${u.id},ticket) and field_allowed(${u.id},field,false)`,
    );
  }
  async fields(u: User): Promise<IntakeField[]> {
    return (
      await this.orm.execute<IntakeField>(
        sql`select f.id,f.name,x.category,f.kind,f.hint,f.options,f.required,f.staff_only,f.preset,f.logic,field_allowed(${u.id},id,true) editable from fields f cross join lateral (select f.category union select category from shared_fields where field=f.id) x where not legacy and field_allowed(${u.id},id,false) and (logic is null or field_allowed(${u.id},(logic->>'field')::int,true)) and (${u.role !== "customer"} or form_allowed(${u.id},${u.id},x.category)) order by id`,
      )
    ).rows;
  }
  remove(key: number) {
    return this.required(
      this.orm.delete(tags).where(eq(tags.id, key)).returning({ id: tags.id }),
    );
  }
  async save(kind: string, data: unknown) {
    try {
      return await this.transaction(async (db) => {
        switch (kind) {
          case "tags": {
            const t = parse(tag.extend({ id: id.optional() }), data);
            const values = { name: t.name, color: t.color };
            return t.id
              ? this.required(
                  db
                    .update(tags)
                    .set(values)
                    .where(eq(tags.id, t.id))
                    .returning(),
                )
              : this.required(db.insert(tags).values(values).returning());
          }
          case "companies":
            return this.required(
              db.insert(companies).values(parse(item, data)).returning(),
            );

          case "customer": {
            const c = parse(z.object({ id, company: id }), data);
            return this.required(
              db
                .update(users)
                .set({ company: c.company })
                .where(and(eq(users.id, c.id), eq(users.role, "customer")))
                .returning({ id: users.id, company: users.company }),
            );
          }
          case "teams": {
            const t = parse(team, data);
            const members = [
              ...new Set(t.lead ? [...t.members, t.lead] : t.members),
            ];
            const result = await this.required(
              db
                .insert(teams)
                .values({ name: t.name, lead: t.lead, shift: t.shift })
                .onConflictDoUpdate({
                  target: teams.name,
                  set: { lead: t.lead, shift: t.shift },
                })
                .returning({ id: teams.id }),
            );
            await db.delete(memberships).where(eq(memberships.team, result.id));
            const added = await db.execute(
              sql`insert into members select ${result.id},id from users where id=any(${sql.param(members)}) and role!='customer'`,
            );
            if (added.rowCount !== members.length)
              throw new BadRequestException();
            return result;
          }
          case "shifts": {
            const s = parse(shift, data);
            if (
              !(
                await db.execute(
                  sql`select from pg_timezone_names where name=${s.zone}`,
                )
              ).rowCount
            )
              throw new BadRequestException("منطقه زمانی نامعتبر است");
            return one(
              db,
              sql`insert into shifts(name,zone,week) values(${s.name},${s.zone},${sql.param(s.week)}) on conflict(name) do update set zone=${s.zone},week=${sql.param(s.week)} returning id`,
            );
          }
          case "routes": {
            const r = parse(route, data);
            return one(
              db,
              sql`insert into service_routes(category,team,shift) values(${r.category},${r.team},${r.shift}) on conflict(category) do update set team=${r.team},shift=${r.shift} returning *`,
            );
          }
          case "fields": {
            const f = parse(field, data);
            await one(
              db,
              sql`select category from services where category=${f.category} for update`,
            );
            if (f.logic)
              await one(
                db,
                sql`select id from fields where category=${f.category} and id=${f.logic.field} and not legacy and (not staff_only or ${f.staff_only}) and editors=${sql.param(f.editors)} and viewers=${sql.param(f.viewers)}`,
              );
            const result = await one<{ id: number }>(
              db,
              sql`insert into fields(category,name,kind,hint,options,required,staff_only,preset,logic,viewers,editors) values(${f.category},${f.name},${f.kind},${f.hint},${sql.param(f.options)},${f.required},${f.staff_only},${f.preset},${sql.param(f.logic)},${sql.param(f.viewers)},${sql.param(f.editors)}) returning id`,
            );
            await db.execute(
              sql`insert into shared_fields select ${result.id},unnest(${sql.param(f.share)}::text[]) on conflict do nothing`,
            );
            return result;
          }
          default:
            throw new BadRequestException();
        }
      });
    } catch (e) {
      if (["23505", "23503"].includes(String(pgCode(e))))
        throw new ConflictException("نام تکراری یا ارجاع نامعتبر است");
      throw e;
    }
  }
}
