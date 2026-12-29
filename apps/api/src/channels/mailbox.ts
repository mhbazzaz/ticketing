import { Injectable, Logger } from "@nestjs/common";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { createHash } from "node:crypto";
import { Database } from "../core";
import { ChannelsService } from "./channels.service";
type Box = { alias: string; category: string; team: number | null };
export async function decode(source: Buffer, alias: string) {
  const m = await simpleParser(source, { maxHtmlLengthToParse: 500000 });
  const from = m.from?.value[0]?.address?.toLowerCase();
  if (!from || m.headers.has("x-auto-response-suppress")) return;
  const files = m.attachments
    .filter((f) => f.size <= 2097152)
    .slice(0, 8)
    .map((f) => ({
      name: (f.filename || "attachment").slice(0, 180),
      data: f.content,
    }));
  const digest = createHash("sha256")
    .update(alias)
    .update(m.messageId || source)
    .digest("hex");
  return {
    files,
    mail: {
      id: digest,
      from,
      subject: (m.subject?.trim() || "ایمیل").slice(0, 180).padEnd(2, "."),
      body: (m.text?.trim() || "پیوست").slice(0, 12000),
      autoSubmitted: m.headers.get("auto-submitted"),
      precedence: m.headers.get("precedence"),
    },
  };
}
@Injectable()
export class Mailbox {
  constructor(
    private db: Database,
    private channels: ChannelsService,
  ) {}
  private timer?: NodeJS.Timeout;
  private busy = false;
  onApplicationBootstrap() {
    if (process.env.IMAP_ENABLED === "true")
      this.timer = setInterval(
        () => this.poll().catch(() => Logger.error("Mailbox poll failed")),
        60000,
      );
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async poll() {
    if (this.busy) return;
    this.busy = true;
    try {
      for (const box of (
        await this.db.query<Box>("select * from mailboxes where enabled")
      ).rows) {
        let problem = false;
        try {
          await this.read(box);
        } catch {
          problem = true;
        }
        await this.db.query(
          "update mailboxes set last_check=now(),problem=$1 where alias=$2",
          [problem, box.alias],
        );
      }
    } finally {
      this.busy = false;
    }
  }
  async read(box: Box) {
    const { host, user, pass, port } = JSON.parse(
      process.env["IMAP_" + box.alias] || "{}",
    );
    if (!host || !user || !pass) throw Error();
    const client = new ImapFlow({
      host,
      port: port || 993,
      secure: true,
      auth: { user, pass },
      logger: false,
      socketTimeout: 30000,
    });
    client.on("error", () => client.close());
    try {
      await client.connect();
      await client.mailboxOpen("INBOX");
      const ids = await client.search(
        { seen: false, smaller: 4000000 },
        { uid: true },
      );
      let failed = false;
      for (const uid of (ids || []).slice(0, 25)) {
        try {
          const item = await client.fetchOne(
            String(uid),
            { source: true },
            { uid: true },
          );
          if (!item || !item.source) continue;
          const d = await decode(item.source, box.alias);
          if (d && d.mail.from !== user.toLowerCase())
            await this.channels.mail(d.mail, {
              category: box.category,
              team: box.team,
              files: d.files,
            });
          await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
        } catch {
          failed = true;
        }
      }
      if (failed) throw Error();
    } finally {
      client.close();
    }
  }
}
