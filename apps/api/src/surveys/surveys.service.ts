import { BadRequestException, Injectable } from "@nestjs/common";
import { parse, permit, User } from "../core";
import * as dto from "./surveys.dto";
import { SurveysRepository } from "./surveys.repository";
@Injectable()
export class SurveysService {
  constructor(private repo: SurveysRepository) {}
  list(u: User) {
    return this.repo.list(
      u.role === "admin" ||
        (u.role === "agent" && !!u.permissions?.includes("surveys")),
    );
  }
  save(u: User, data: unknown) {
    permit(u, "surveys");
    return this.repo.save(parse(dto.survey, data));
  }
  close(u: User, id: number) {
    permit(u, "surveys");
    return this.repo.close(id);
  }
  results(u: User, id: number) {
    permit(u, "surveys");
    return this.repo.results(id, u.id);
  }
  completed(u: User, ticket: number) {
    if (u.role !== "customer") {
      permit(u, "tickets");
      permit(u, "surveys");
      return this.repo.completed(ticket, u.id);
    }
    return this.repo.completed(ticket, u.id);
  }
  async submit(u: User, id: number, data: unknown) {
    const { ticket, answers, source } = parse(dto.response, data);
    if (source === "phone") {
      permit(u, "surveys");
      permit(u, "tickets");
    }
    const { questions } = await this.repo.survey(id);
    if (questions.length !== answers.length) throw new BadRequestException();
    let score: number | null = questions.some((q) => q.scores) ? 0 : null;
    questions.forEach((q, i) => {
      const a = answers[i];
      if (a === null && q.required === false) return;
      if (q.type === "text" && typeof a === "string") return;
      if (q.type === "yesno" && (a === "بله" || a === "خیر")) return;
      if (
        typeof a === "number" &&
        (q.type === "nps" || (q.type === "rating" && a >= 1 && a <= 5))
      )
        return;
      const picks =
        q.type === "multi" && Array.isArray(a)
          ? a
          : q.type === "choice" && typeof a === "string"
            ? [a]
            : [];
      if (!picks.length || new Set(picks).size !== picks.length)
        throw new BadRequestException();
      for (const v of picks) {
        const index = q.options?.indexOf(v) ?? -1;
        if (index < 0) throw new BadRequestException();
        if (q.scores) score = (score ?? 0) + q.scores[index];
      }
    });
    return this.repo.submit(id, u.id, ticket, answers, source, score);
  }
}
