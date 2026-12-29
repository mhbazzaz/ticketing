import { Injectable, Logger } from "@nestjs/common";
import { parse, User, permit, staff } from "../core";
import * as dto from "./automation.dto";
import { AutomationRepository } from "./automation.repository";
@Injectable()
export class AutomationService {
  constructor(private repo: AutomationRepository) {}
  private timer?: NodeJS.Timeout;
  private running = false;
  private async sweep() {
    if (this.running) return;
    this.running = true;
    try {
      await this.repo.scheduled();
      for (let n = 0; n < 20; n++) {
        if ((await this.repo.escalate()) !== 250) break;
      }
    } finally {
      this.running = false;
    }
  }
  onApplicationBootstrap() {
    this.timer = setInterval(
      () => this.sweep().catch(() => Logger.error("SLA check failed")),
      60000,
    );
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  list(u: User) {
    staff(u, true);
    return this.repo.list();
  }
  save(u: User, data: unknown) {
    staff(u, true);
    return this.repo.save(parse(dto.flow, data));
  }
  remove(u: User, id: number) {
    staff(u, true);
    return this.repo.remove(id);
  }
  holiday(u: User, date: string, remove = false) {
    staff(u, true);
    return this.repo.holiday(parse(dto.day, date), remove);
  }
  decide(u: User, id: number, data: unknown) {
    permit(u, "approve");
    const d = parse(dto.decision, data);
    return this.repo.decide(id, u.id, d.approve, d.comment);
  }
  async check(u: User) {
    staff(u, true);
    return {
      count: await this.repo.escalate(),
      closed: await this.repo.scheduled(),
    };
  }
}
