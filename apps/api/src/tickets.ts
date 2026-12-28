import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  StreamableFile,
} from "@nestjs/common";
import { z } from "zod";
import {
  Database,
  Connection,
  one,
  Current,
  User,
  staff,
  parse,
  title,
  body,
  id,
} from "./core";
import type { Ticket } from "@desk/contracts";
const labels: Record<string, string> = {
  agent: "کارشناس",
  priority: "اولویت",
  category: "دسته‌بندی",
  status: "وضعیت",
  open: "باز",
  waiting: "منتظر مشتری",
  working: "در حال بررسی",
  closed: "بسته",
  resolved: "حل‌شده",
  low: "کم",
  normal: "عادی",
  high: "زیاد",
  urgent: "فوری",
};
const priority = z.enum(["low", "normal", "high", "urgent"]);
const fields = z.object({
  status: z.enum(["open", "working", "waiting", "resolved", "closed"]),
  priority,
  agent: id.nullable(),
  category: title,
});
const message = z.object({
  body,
  internal: z.boolean().default(false),
  file: z.object({ name: title, data: z.base64().max(2800000) }).optional(),
});
const create = message
  .omit({ internal: true })
  .extend({
    subject: title,
    category: title,
    priority,
    answer: title.optional(),
    owner: id.optional(),
    channel: z.enum(["portal", "chat", "phone", "email"]).default("portal"),
  });
const select =
  "select t.*,u.name customer from tickets t join users u on u.id=t.owner";
@Injectable()
export class Tickets {
  constructor(private db: Database) {}
  async list(u: User) {
    return (
      await this.db.query(
        select +
          " where ($1::int is null or owner=$1) order by updated desc,id desc",
        [u.role === "customer" ? u.id : null],
      )
    ).rows;
  }
  async get(db: Connection, u: User, key: number, lock = false) {
    return one<Ticket>(
      db,
      select +
        " where t.id=$1 and ($2::int is null or owner=$2)" +
        (lock ? " for update of t" : ""),
      [key, u.role === "customer" ? u.id : null],
    );
  }
  private async append(
    db: Connection,
    key: number,
    author: number,
    m: z.infer<typeof message>,
  ) {
    await db.query(
      "insert into messages(ticket,author,body,internal,filename,attachment) values($1,$2,$3,$4,$5,$6)",
      [
        key,
        author,
        m.body,
        m.internal,
        m.file?.name,
        m.file ? Buffer.from(m.file.data, "base64") : null,
      ],
    );
  }
  async open(u: User, data: unknown) {
    const input = parse(create, data);
    const owner = u.role === "customer" ? u.id : input.owner;
    if (!owner) throw new BadRequestException();
    if (u.role === "customer" && !["portal", "chat"].includes(input.channel))
      throw new BadRequestException();
    return this.db.transaction(async (db) => {
      await one(db, "select id from users where id=$1 and role='customer'", [
        owner,
      ]);
      const service = await one<{ field: string }>(
        db,
        "select field from services where category=$1",
        [input.category],
      );
      if (service.field && !input.answer) throw new BadRequestException();
      const ticket = await one<{ id: number }>(
        db,
        `insert into tickets(subject,category,priority,owner,agent,channel,due,followup,resolve_due)
select $1,$2,$3,$4,r.agent,$5,now()+make_interval(hours=>coalesce(r.hours,$6::int)),coalesce(r.followup,8),now()+make_interval(hours=>coalesce(r.resolution,72))
from (select 1) a left join rules r on r.category=$2 returning id`,
        [
          input.subject,
          input.category,
          input.priority,
          owner,
          input.channel,
          { urgent: 1, high: 4, normal: 24, low: 48 }[input.priority],
        ],
      );
      await this.append(db, ticket.id, u.id, {
        ...input,
        body: service.field
          ? service.field + " — " + input.answer + "\n" + input.body
          : input.body,
        internal: false,
      });
      return ticket;
    });
  }
  async reply(u: User, key: number, data: unknown) {
    const m = parse(message, data);
    if (m.internal) staff(u);
    return this.db.transaction(async (db) => {
      await this.get(db, u, key, true);
      await this.append(db, key, u.id, m);
      if (!m.internal)
        await db.query(
          `update tickets set updated=now(),status=case when $2 then 'open' else 'waiting' end,score=null,
resolved_at=null,
next_due=case when $2 and answered is not null then coalesce(next_due,now()+make_interval(hours=>followup)) end,
missed_replies=missed_replies+case when not $2 and next_due<now() then 1 else 0 end,
answered=case when $2 then answered else coalesce(answered,now()) end where id=$1`,
          [key, u.role === "customer"],
        );
      return { id: key };
    });
  }
  async update(u: User, key: number, data: unknown) {
    staff(u);
    const change = parse(fields.partial().strict(), data);
    return this.db.transaction(async (db) => {
      const old = await this.get(db, u, key, true);
      const t = { ...old, ...change };
      if (change.category)
        await one(db, "select category from services where category=$1", [
          t.category,
        ]);
      const assignee = t.agent
        ? await one<{ name: string }>(
            db,
            "select name from users where id=$1 and role!='customer'",
            [t.agent],
          )
        : null;
      await db.query(
        `update tickets set status=$2,priority=$3,agent=$4,category=$5,updated=now(),
resolved_at=case when $2 in ('resolved','closed') then coalesce(resolved_at,now()) end,
score=case when $2 in ('resolved','closed') then score end where id=$1`,
        [key, t.status, t.priority, t.agent, t.category],
      );
      await this.append(db, key, u.id, {
        internal: true,
        body:
          "تغییر مشخصات تیکت‌ • " +
          Object.entries(change)
            .map(
              ([k, v]) =>
                labels[k] +
                " ← " +
                (k === "agent"
                  ? (assignee?.name ?? "بدون مسئول")
                  : (labels[String(v)] ?? v)),
            )
            .join(" / "),
      });
      return { id: key };
    });
  }
}
@Controller("tickets")
class TicketController {
  constructor(
    private tickets: Tickets,
    private db: Database,
  ) {}
  @Get() list(@Current() u: User) {
    return this.tickets.list(u);
  }
  @Post() open(@Current() u: User, @Body() data: unknown) {
    return this.tickets.open(u, data);
  }
  @Get(":id") async detail(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    const ticket = await this.tickets.get(this.db, u, key);
    const messages = (
      await this.db.query(
        "select m.id,name,author,body,created,internal,filename from messages m join users u on u.id=author where ticket=$1 and (not internal or $2) order by m.id",
        [key, u.role !== "customer"],
      )
    ).rows;
    return { ticket, messages };
  }
  @Get(":id/files/:mid") async download(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Param("mid", ParseIntPipe) mid: number,
  ) {
    await this.tickets.get(this.db, u, key);
    const file = await one<{ attachment: Buffer; filename: string }>(
      this.db,
      "select attachment,filename from messages where ticket=$1 and id=$2 and attachment is not null and (not internal or $3)",
      [key, mid, u.role !== "customer"],
    );
    return new StreamableFile(file.attachment, {
      type: "application/octet-stream",
      disposition:
        "attachment; filename*=UTF-8''" + encodeURIComponent(file.filename),
    });
  }
  @Patch(":id") update(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    return this.tickets.update(u, key, data);
  }
  @Post(":id/messages") reply(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    return this.tickets.reply(u, key, data);
  }
  @Post(":id/score") rate(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    const { score } = parse(z.object({ score: id.max(5) }), data);
    return one<{ score: number }>(
      this.db,
      "update tickets set score=$1 where id=$2 and owner=$3 and status in ('resolved','closed') returning score",
      [score, key, u.id],
    );
  }
}
@Module({
  controllers: [TicketController],
  providers: [Tickets],
  exports: [Tickets],
})
export class TicketModule {}
