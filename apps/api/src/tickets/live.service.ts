import { MessageEvent, Injectable, Logger } from "@nestjs/common";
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
  private readonly changes = new Subject<number>();
  private client?: Client;
  private stopped = false;
  async onApplicationBootstrap() {
    const c = (this.client = new Client({
      connectionString: process.env.DATABASE_URL,
    }));
    c.on("notification", (event) => this.changes.next(Number(event.payload)));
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
    await c.query("listen desk_change");
  }
  async onModuleDestroy() {
    this.stopped = true;
    this.changes.complete();
    await this.client?.end();
  }
  events(owner: number | null): Observable<MessageEvent> {
    return merge(
      this.changes.pipe(
        filter((id) => owner === null || id === owner),
        map(() => ({ data: "refresh" })),
      ),
      interval(20000).pipe(map(() => ({ data: "ping" }))),
    ).pipe(takeUntil(timer(300000)));
  }
}
