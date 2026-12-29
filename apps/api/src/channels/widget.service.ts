import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { id, parse } from "../core";
import { message } from "../tickets/tickets.dto";
import { Tickets } from "../tickets/tickets.service";
import { hash, start, token } from "./widget.dto";
import { WidgetRepository } from "./widget.repository";

@Injectable()
export class WidgetService {
  constructor(
    private repo: WidgetRepository,
    private tickets: Tickets,
  ) {}
  async chat(
    action: string,
    origin: string,
    data: unknown,
    cfg: NonNullable<Awaited<ReturnType<WidgetRepository["allow"]>>>,
  ) {
    if (action === "config")
      return {
        ...cfg,
        services: cfg.widget.service ? await this.repo.categories() : [],
      };
    if (action === "start") {
      const d = parse(start, data);
      if (cfg.widget.identified && (!d.name || !d.email))
        throw new ForbiddenException();
      const key = randomBytes(32).toString("hex");
      return this.repo.transaction(async (db) => {
        const digest = hash(key);
        const owner = await this.repo.createVisitor(db, origin, digest, d);
        const t = await this.tickets.insert(
          db,
          owner,
          owner,
          {
            category: cfg.widget.service && d.category ? d.category : "سایر",
            channel: "chat",
            body: d.body,
            file: d.file,
            subject: "گفتگوی وب · " + d.body.slice(0, 100),
            priority: "normal",
            answer: d.name ?? "مهمان",
          },
          "chat",
        );
        await this.repo.attachVisitor(db, t.id, origin, digest, d.email);
        return { ticket: t.id, token: key };
      });
    }
    const d = parse(z.object({ token }), data);
    return this.repo.transaction(async (db) => {
      const t = await this.repo.lockConversation(db, hash(d.token), origin);
      if (action === "file") {
        const { mid } = parse(z.object({ mid: id }), data);
        return this.repo.file(db, t.ticket, mid);
      }
      if (action === "send") {
        if (t.archived) throw new ConflictException();
        const m = parse(message.pick({ body: true, file: true }), data);
        await this.tickets.follow(db, t.owner, t.ticket, m.body, m.file);
      } else if (action === "rate") {
        const { score } = parse(z.object({ score: id.max(5) }), data);

        await this.repo.rate(db, t.ticket, score);
      } else if (action !== "read") throw new ForbiddenException();
      const rows = await this.repo.history(db, t.ticket, t.owner);
      return { archived: t.archived, messages: rows.reverse() };
    });
  }
}
