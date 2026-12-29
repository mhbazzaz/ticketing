import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  BadRequestException,
  ParseIntPipe,
} from "@nestjs/common";
import {
  Database,
  User,
  Current,
  staff,
  permit,
  id,
  parse,
  title,
  one,
} from "./core";
import { z } from "zod";
const roles = z
  .array(z.string().regex(/^(customer|admin|agent|profile:[1-9][0-9]*)$/))
  .max(100);
@Controller()
export class Custom {
  constructor(private db: Database) {}
  @Get("layout") async layout(@Current() u: User) {
    return {
      menu: (
        await this.db.query(
          "select * from menu_items where role=$1 order by position,section",
          [u.role],
        )
      ).rows,
      print: await one(this.db, "select * from print_settings"),
    };
  }
  @Post("layout/:kind") save(
    @Current() u: User,
    @Param("kind") kind: string,
    @Body() data: unknown,
  ) {
    staff(u, true);
    if (kind === "form") {
      const f = parse(
        z.object({ category: title, roles, companies: z.array(id).max(500) }),
        data,
      );
      return one(
        this.db,
        "insert into form_access values($1,$2,$3) on conflict(category) do update set roles=$2,companies=$3 returning *",
        [f.category, f.roles, f.companies],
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
        this.db,
        "insert into menu_items values($1,$2,$3,$4,$5) on conflict(role,section) do update set label=$3,position=$4,hidden=$5 returning *",
        [
          d.role,
          d.section,
          d.label,
          d.position,
          d.hidden && d.section !== 9 && d.section !== 16,
        ],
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
        this.db,
        "update print_settings set fields=$1,attributes=$2 returning *",
        [p.fields, p.attributes],
      );
    }
    throw new BadRequestException();
  }
  @Get("print/:id") async print(
    @Current() u: User,
    @Param("id", ParseIntPipe) ticket: number,
  ) {
    if (u.role !== "customer") permit(u, "tickets");
    await one(
      this.db,
      "select id from tickets where id=$1 and visible_ticket($2,id)",
      [ticket, u.id],
    );
    return {
      answers: (
        await this.db.query(
          "select name,answer from fields f join field_values v on f.id=v.field cross join print_settings p where v.ticket=$1 and f.id=any(p.fields) and not f.staff_only and field_allowed($2,f.id,false) and field_allowed((select owner from tickets where id=$1),f.id,false)",
          [ticket, u.id],
        )
      ).rows,
      messages: (
        await this.db.query(
          "select m.id,m.body,u.name,m.created from messages m join users u on u.id=m.author where ticket=$1 and not m.internal order by m.id",
          [ticket],
        )
      ).rows,
    };
  }
  @Get("modules") async modules(@Current() u: User) {
    permit(u, "modules");
    return (
      await this.db.query(
        "select id,name,fields,has_role($1,writers) writable from modules where has_role($1,readers) order by name",
        [u.id],
      )
    ).rows;
  }
  @Post("modules") define(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const m = parse(
      z.object({
        name: title,
        fields: z
          .array(title)
          .min(1)
          .max(30)
          .refine((a) => a.length === new Set(a).size),
        readers: roles,
        writers: roles,
      }),
      data,
    );
    return one(
      this.db,
      "insert into modules(name,fields,readers,writers) values($1,$2,$3,$4) returning id",
      [m.name, m.fields, m.readers, m.writers],
    );
  }
  @Get("records/:module") async list(
    @Current() u: User,
    @Param("module", ParseIntPipe) module: number,
  ) {
    permit(u, "modules");
    return (
      await this.db.query(
        "select r.* from records r join modules m on m.id=module where module=$1 and has_role($2,readers) and (r.company is null or visible_company($2,r.company)) and (ticket is null or (visible_ticket($2,ticket) and $3)) order by id desc limit 500",
        [
          module,
          u.id,
          u.role === "admin" || u.permissions?.includes("tickets"),
        ],
      )
    ).rows;
  }
  @Post("records/:module") async add(
    @Current() u: User,
    @Param("module", ParseIntPipe) module: number,
    @Body() data: unknown,
  ) {
    permit(u, "modules");
    const d = parse(
      z.object({
        content: z.record(z.string(), z.string().max(4000)),
        ticket: id.nullable(),
        company: id.nullable(),
      }),
      data,
    );
    if (d.ticket) permit(u, "tickets");
    return one(
      this.db,
      `insert into records(module,content,ticket,company,author) select m.id,$2::jsonb,$3,$4,$5 from modules m where m.id=$1 and has_role($5,readers) and has_role($5,writers) and (select array_agg(k) from jsonb_object_keys($2::jsonb) k)<@m.fields and ($3::int is null or visible_ticket($5,$3)) and ($4::int is null or (visible_company($5,$4) and ($3 is null or exists(select from tickets t join users c on t.owner=c.id where t.id=$3 and c.company=$4)))) returning id`,
      [module, d.content, d.ticket, d.company, u.id],
    );
  }
  @Get("agenda") async agenda(@Current() u: User, @Query() data: unknown) {
    permit(u, "tickets");
    const n = z.coerce.number().int().positive().optional();
    const f = parse(z.object({ team: n, agent: n }), data);
    const events = (
      await this.db.query(
        `with agenda as (
select ticket,title,kind,person,due from activities where not done
union all select id,subject,'sla',agent,coalesce(next_due,case when answered is null then due else resolve_due end) from tickets where status not in ('resolved','closed'))
select * from agenda where due is not null and visible_ticket($1,ticket) and ($2::int is null or person=$2) and ($3::int is null or person in(select person from members where team=$3) or ticket in(select ticket from ticket_team where team=$3)) order by due limit 500`,
        [u.id, f.agent, f.team],
      )
    ).rows;
    return {
      events,
      teams: (await this.db.query("select id,name from teams order by name"))
        .rows,
      shifts: (
        await this.db.query(
          "select s.*,t.name team from shifts s join teams t on t.shift=s.id where ($1::int is null or t.id=$1) and ($2::int is null or t.id in(select team from members where person=$2))",
          [f.team, f.agent],
        )
      ).rows,
    };
  }
  @Get("field-report/:id") async report(
    @Current() u: User,
    @Param("id", ParseIntPipe) field: number,
  ) {
    permit(u, "reports");
    permit(u, "tickets");
    return (
      await this.db.query(
        "select answer,count(*)::int total from field_values where field=$1 and field_allowed($2,field,false) and visible_ticket($2,ticket) group by answer order by total desc",
        [field, u.id],
      )
    ).rows;
  }
}
