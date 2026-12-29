import { Injectable } from "@nestjs/common";
import { parse, permit, User } from "../core";
import { filter } from "./reports.dto";
import { ReportsRepository } from "./reports.repository";
@Injectable()
export class ReportsService {
  constructor(private repo: ReportsRepository) {}
  dashboard(u: User) {
    permit(u, "reports");
    return this.repo.dashboard(u.id);
  }
  summary(u: User, data: unknown) {
    permit(u, "reports");
    return this.repo.summarize(parse(filter, data), u.id);
  }
  async csv(u: User, data: unknown) {
    const rows = await this.summary(u, data);
    const escape = (s: unknown) =>
      '"' +
      String(s ?? "")
        .replace(/^([\s]*[=+@-])/, "'$1")
        .replaceAll('"', '""') +
      '"';
    return (
      "\ufeff" +
      [
        "group,total,finished,response_minutes,resolution_minutes,late,satisfaction",
        ...rows.map((row) => Object.values(row).map(escape).join(",")),
      ].join("\r\n")
    );
  }
}
