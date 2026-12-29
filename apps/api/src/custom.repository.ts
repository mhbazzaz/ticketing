import { BadRequestException, Injectable } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { AbstractRepository, User, id, one, parse, title } from "./core";
import { addInput, agendaInput, defineInput, roles } from "./custom.dto";
import { menu_items, print_settings } from "./database/schema";

@Injectable()
export class CustomRepository extends AbstractRepository {
  async layout(u: User) {
    return {
      menu: await this.orm
        .select()
        .from(menu_items)
        .where(eq(menu_items.role, u.role))
        .orderBy(menu_items.position, menu_items.section),
      print: await this.required(this.orm.select().from(print_settings)),
    };
  }
  async save(kind: string, data: unknown) {
    if (kind === "form") {
      const f = parse(
        z.object({ category: title, roles, companies: z.array(id).max(500) }),
        data,
      );
      return one(
        this.orm,
        sql`insert into form_access values(${f.category},${sql.param(f.roles)},${sql.param(f.companies)}) on conflict(category) do update set roles=${sql.param(f.roles)},companies=${sql.param(f.companies)} returning *`,
      );
    }
    if (kind === "menu") {
      const d = parse(
        z.object({
          role: z.enum(["admin", "agent", "customer"]),
          section: z.number().int().min(0).max(16),
          label: title,
          hidden: z.boolean(),
          position: z.number().int().min(0).max(999),
        }),
        data,
      );
      return one(
        this.orm,
        sql`insert into menu_items values(${d.role},${d.section},${d.label},${d.position},${d.hidden && d.section !== 9 && d.section !== 16}) on conflict(role,section) do update set label=${d.label},position=${d.position},hidden=${d.hidden && d.section !== 9 && d.section !== 16} returning *`,
      );
    }
    if (kind === "print") {
      const p = parse(
        z.object({
          fields: z.array(id),
          attributes: z.array(
            z.enum([
              "category",
              "status",
              "priority",
              "created",
              "customer",
              "channel",
            ]),
          ),
        }),
        data,
      );
      return one(
        this.orm,
        sql`update print_settings set fields=${sql.param(p.fields)},attributes=${sql.param(p.attributes)} returning *`,
      );
    }
    throw new BadRequestException();
  }
  async print(u: User, ticket: number) {
    await one(
      this.orm,
      sql`select id from tickets where id=${ticket} and visible_ticket(${u.id},id)`,
    );
    return {
      answers: (
        await this.orm.execute(
          sql`select name,answer from fields f join field_values v on f.id=v.field cross join print_settings p where v.ticket=${ticket} and f.id=any(p.fields) and not f.staff_only and field_allowed(${u.id},f.id,false) and field_allowed((select owner from tickets where id=${ticket}),f.id,false)`,
        )
      ).rows,
      messages: (
        await this.orm.execute(
          sql`select m.id,m.body,u.name,m.created from messages m join users u on u.id=m.author where ticket=${ticket} and not m.internal order by m.id`,
        )
      ).rows,
    };
  }
  async modules(u: User) {
    return (
      await this.orm.execute(
        sql`select id,name,fields,has_role(${u.id},writers) writable from modules where has_role(${u.id},readers) order by name`,
      )
    ).rows;
  }
  async define(m: z.infer<typeof defineInput>) {
    return one(
      this.orm,
      sql`insert into modules(name,fields,readers,writers) values(${m.name},${sql.param(m.fields)},${sql.param(m.readers)},${sql.param(m.writers)}) returning id`,
    );
  }
  async list(u: User, module: number) {
    return (
      await this.orm.execute(
        sql`select r.* from records r join modules m on m.id=module where module=${module} and has_role(${u.id},readers) and (r.company is null or visible_company(${u.id},r.company)) and (ticket is null or (visible_ticket(${u.id},ticket) and ${sql.param(u.role === "admin" || u.permissions?.includes("tickets"))})) order by id desc limit 500`,
      )
    ).rows;
  }
  async add(u: User, module: number, d: z.infer<typeof addInput>) {
    return one(
      this.orm,
      sql`insert into records(module,content,ticket,company,author) select m.id,${sql.param(d.content)}::jsonb,${d.ticket},${d.company},${u.id} from modules m where m.id=${module} and has_role(${u.id},readers) and has_role(${u.id},writers) and (select array_agg(k) from jsonb_object_keys(${sql.param(d.content)}::jsonb) k)<@m.fields and (${d.ticket}::int is null or visible_ticket(${u.id},${d.ticket})) and (${d.company}::int is null or (visible_company(${u.id},${d.company}) and (${d.ticket}::int is null or exists(select from tickets t join users c on t.owner=c.id where t.id=${d.ticket} and c.company=${d.company})))) returning id`,
    );
  }
  async agenda(u: User, f: z.infer<typeof agendaInput>) {
    const events = (
      await this.orm.execute(sql`with agenda as (
select ticket,title,kind,person,due from activities where not done
union all select id,subject,'sla',agent,coalesce(next_due,case when answered is null then due else resolve_due end) from tickets where status not in ('resolved','closed'))
select * from agenda where due is not null and visible_ticket(${u.id},ticket) and (${sql.param(f.agent)}::int is null or person=${sql.param(f.agent)}) and (${sql.param(f.team)}::int is null or person in(select person from members where team=${sql.param(f.team)}) or ticket in(select ticket from ticket_team where team=${sql.param(f.team)})) order by due limit 500`)
    ).rows;
    return {
      events,
      teams: (
        await this.orm.execute(sql`select id,name from teams order by name`)
      ).rows,
      shifts: (
        await this.orm.execute(
          sql`select s.*,t.name team from shifts s join teams t on t.shift=s.id where (${sql.param(f.team)}::int is null or t.id=${sql.param(f.team)}) and (${sql.param(f.agent)}::int is null or t.id in(select team from members where person=${sql.param(f.agent)}))`,
        )
      ).rows,
    };
  }
  async report(u: User, field: number) {
    return (
      await this.orm.execute(
        sql`select answer,count(*)::int total from field_values where field=${field} and field_allowed(${u.id},field,false) and visible_ticket(${u.id},ticket) group by answer order by total desc`,
      )
    ).rows;
  }
}
