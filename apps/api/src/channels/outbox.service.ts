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
  private running = false;
  private timer?: NodeJS.Timeout;
  private readonly strategies: Record<string, DeliveryStrategy> = {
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
      for (let i = 0; i < 20; i++) {
        const job = await this.repo.claim();
        if (!job) break;
        let sent = false;
        try {
          await this.strategies[job.kind].send(job);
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
