import { Subscription } from "./providers";
import { HttpBridge, Kavenegar } from "./providers";
import { Injectable, Logger } from "@nestjs/common";
import { ChannelsRepository } from "./channels.repository";
import {
  DeliveryStrategy,
  MessagingStrategy,
  MailStrategy,
  VoiceStrategy,
} from "./delivery.strategy";
@Injectable()
export class OutboxService {
  private receipts = 0;
  private running = false;
  private timer?: NodeJS.Timeout;
  private readonly strategies: Record<string, DeliveryStrategy> = {
    messenger: new HttpBridge(),
    pbx: new HttpBridge(),
    email: new MailStrategy(),
    sms: new MessagingStrategy(),
    whatsapp: new MessagingStrategy(),
    voice: new VoiceStrategy(),
  };
  constructor(private repo: ChannelsRepository) {}
  onApplicationBootstrap() {
    if (process.env.OUTBOX_ENABLED === "true")
      this.timer = setInterval(
        () =>
          this.drain().catch(() => Logger.error("Delivery worker unavailable")),
        1000,
      );
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async drain() {
    if (this.running) return;
    this.running = true;
    try {
      if (process.env.KAVENEGAR_KEY && Date.now() > this.receipts) {
        this.receipts = Date.now() + 60000;
        await new Kavenegar(this.repo.db)
          .refresh()
          .catch(() => Logger.warn("Receipt unavailable"));
      }
      for (let i = 0; i < 20; i++) {
        const job = await this.repo.claim();
        if (!job) break;
        let sent = false;
        try {
          if (
            job.kind === "sms" &&
            (await this.repo.db.query("select sms from integrations")).rows[0]
              .sms === "kavenegar"
          )
            await new Kavenegar(this.repo.db).send(job);
          else {
            if (job.kind === "email" && !job.payload.recovery)
              job.payload.text = (
                await this.repo.db.query("select template from integrations")
              ).rows[0].template.replaceAll(
                "{{message}}",
                () => job.payload.text,
              );
            if (["issue", "webhook"].includes(job.kind))
              await new Subscription(this.repo.db).send(job);
            else await this.strategies[job.kind].send(job);
          }
          sent = true;
        } catch {
          Logger.warn("Delivery failed for job " + job.id);
        }
        await this.repo.finish(job, sent);
      }
    } finally {
      this.running = false;
    }
  }
}
