import { MessageEvent, Injectable, Logger } from "@nestjs/common";
import { Database } from "../core";
import { mergeMap } from "rxjs";
import { Client } from "pg";
import {
  Subject,
  filter,
  interval,
  merge,
  map,
  takeUntil,
  timer,
  Observable,
} from "rxjs";
@Injectable()
export class LiveService {
  constructor(private db: Database) {}
  private readonly changes = new Subject<{ owner: number; ticket: number }>();
  private readonly presence = new Subject<number>();
  private client?: Client;
  private stopped = false;
  async onApplicationBootstrap() {
    const c = (this.client = new Client({
      connectionString: process.env.DATABASE_URL,
    }));
    c.on("notification", (event) => {
      try {
        const change = JSON.parse(event.payload || "{}");
        if (event.channel === "desk_presence") {
          if (Number.isInteger(change)) this.presence.next(change);
          return;
        }
        if (Number.isInteger(change.ticket)) this.changes.next(change);
      } catch {
        Logger.warn("Invalid ticket notification");
      }
    });
    c.on("error", () => Logger.warn("Live updates disconnected"));
    c.once("end", () => {
      if (!this.stopped)
        setTimeout(
          () =>
            this.onApplicationBootstrap().catch(() =>
              Logger.warn("Retrying live updates"),
            ),
          3000,
        ).unref();
    });
    await c.connect();
    await c.query("listen desk_change; listen desk_presence");
  }
  async onModuleDestroy() {
    this.stopped = true;
    this.changes.complete();
    this.presence.complete();
    await this.client?.end();
  }
  events(owner: number | null, agent: number | null): Observable<MessageEvent> {
    return merge(
      this.changes.pipe(
        filter((event) => owner === null || event.owner === owner),
        map((event) => ({ data: String(event.ticket) })),
      ),
      this.presence.pipe(
        filter(() => owner === null),
        map((ticket) => ({ data: "view:" + ticket })),
      ),
      interval(20000).pipe(map(() => ({ data: "ping" }))),
    ).pipe(
      mergeMap(async (e) =>
        agent &&
        e.data !== "ping" &&
        !(
          await this.db.query("select visible_ticket($1,$2) ok", [
            agent,
            Number(String(e.data).replace("view:", "")),
          ])
        ).rows[0].ok
          ? null
          : e,
      ),
      filter((e) => e !== null),
      takeUntil(timer(300000)),
    );
  }
}
