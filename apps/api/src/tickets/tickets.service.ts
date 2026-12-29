import { checkContract } from "../portal.repository";
import { watch } from "./tools.repository";
import { saveAnswers } from "../organization.repository";
import {
  Injectable,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import { User, staff, permit, parse, Connection } from "../core";
import {
  queue,
  cursor,
  historyPage,
  create,
  patch,
  message,
  score,
  Create,
} from "./tickets.dto";
import { TicketsRepository } from "./tickets.repository";
const labels: Record<string, string> = {
  tags: "برچسب‌ها",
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

@Injectable()
export class Tickets {
  constructor(private repo: TicketsRepository) {}
  private authorize(u: User) {
    if (u.role !== "customer") permit(u, "tickets");
  }
  queue(u: User, data: unknown) {
    this.authorize(u);
    const input = parse(queue, data);
    const parts = input.cursor?.split("|");
    if (parts && parts.length !== 2) throw new BadRequestException();
    const after = parts
      ? parse(cursor, { time: parts[0], id: parts[1] })
      : undefined;
    return this.repo.queue(u, input, after);
  }
  active(u: User) {
    this.authorize(u);
    return this.repo.active(u);
  }
  list(u: User) {
    this.authorize(u);
    return this.repo.list(u);
  }
  detail(u: User, key: number, query: unknown) {
    this.authorize(u);
    return this.repo.detail(u, key, parse(historyPage, query));
  }
  download(u: User, key: number, mid: number) {
    this.authorize(u);
    return this.repo.download(u, key, mid);
  }
  rate(u: User, key: number, data: unknown) {
    return this.repo.rate(u, key, parse(score, data).score);
  }
  async open(u: User, data: unknown) {
    this.authorize(u);
    const input = parse(create, data);
    const owner = u.role === "customer" ? u.id : input.owner;
    if (!owner) throw new BadRequestException();
    if (u.role === "customer" && !["portal", "chat"].includes(input.channel))
      throw new BadRequestException();

    return this.repo.transaction(async (db) => {
      const ticket = await this.insert(db, u.id, owner, input);
      if (u.role === "agent") await this.repo.get(db, u, ticket.id);
      return ticket;
    });
  }
  async insert(
    db: Connection,
    author: number,
    owner: number,
    input: Create,
    provider?: Create["channel"] | "sms" | "messenger" | "whatsapp",
  ) {
    if (
      !provider &&
      !(await this.repo.formAllowed(db, author, owner, input.category))
    )
      throw new BadRequestException("فرم در دسترس نیست");
    const service = await this.repo.customer(db, owner, input.category);
    if (service.field && !input.answer) throw new BadRequestException();
    const label = await checkContract(db, owner, input.category, input.kind);
    const ticket = await this.repo.insert(db, owner, {
      ...input,
      channel: provider || input.channel,
    });
    if (label) await this.repo.tag(db, ticket.id, label);
    if (!provider)
      await saveAnswers(
        db,
        ticket.id,
        input.category,
        input.answers ?? {},
        author,
        input.uploads ?? {},
        input.answer,
        service.field,
      );
    await this.repo.append(db, ticket.id, author, {
      ...input,
      body: service.field
        ? service.field + " — " + input.answer + "\n" + input.body
        : input.body,
      internal: false,
    });

    if (!provider) await this.repo.runEngine(db, ticket.id, "created");
    if (input.channel === "chat")
      await this.repo.runEngine(db, ticket.id, "chat");
    return ticket;
  }
  async follow(
    db: Connection,
    owner: number,
    key: number,
    body: string,
    file?: Create["file"],
  ) {
    await this.repo.append(db, key, owner, { body, file, internal: false });
    await this.repo.onReply(db, key, true);
    await this.repo.runEngine(db, key, "reply");
  }
  async reply(u: User, key: number, data: unknown) {
    this.authorize(u);
    const m = parse(message, data);
    if (m.internal || m.mentions?.length) staff(u);
    return this.repo.transaction(async (db) => {
      const t = await this.repo.get(db, u, key, true);
      if (
        !m.internal &&
        u.role !== "customer" &&
        ["pending", "rejected"].includes(t.approval)
      )
        throw new ConflictException();
      if (m.mentions?.length) await watch(db, key, m.mentions, true);
      await this.repo.append(db, key, u.id, m);
      if (!m.internal && u.role !== "customer")
        await this.repo.notifyReply(db, t.owner, key);
      if (!m.internal) {
        await this.repo.onReply(db, key, u.role === "customer");
        if (u.role !== "customer") await this.repo.enqueue(db, key, m.body);
      }
      await this.repo.runEngine(db, key, "reply");
      return { id: key };
    });
  }
  async update(u: User, key: number, data: unknown) {
    this.authorize(u);
    staff(u);
    const { version, ...change } = parse(patch, data);
    if (!Object.keys(change).length) throw new BadRequestException();
    if (change.agent !== undefined) permit(u, "assign");
    return this.repo.transaction(async (db) => {
      const old = await this.repo.get(db, u, key, true);
      if (version !== undefined && version !== old.version)
        throw new ConflictException("تیکت تغییر کرده است. صفحه را تازه کنید.");
      const t = { ...old, ...change };

      if (
        old.approval === "pending" &&
        ["closed", "resolved"].includes(t.status)
      )
        throw new ConflictException();
      if (change.tags) {
        const tags = [...new Set(change.tags)];
        if ((await this.repo.replaceTags(db, key, tags)) !== tags.length)
          throw new BadRequestException();
      }
      const assignee = await this.repo.change(db, key, t, change.category);
      await this.repo.append(db, key, u.id, {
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
      await this.repo.runEngine(db, key, "updated");
      if (t.agent !== old.agent) await this.repo.runEngine(db, key, "assigned");
      if (t.status !== old.status) await this.repo.runEngine(db, key, "status");
      return { id: key };
    });
  }
}
