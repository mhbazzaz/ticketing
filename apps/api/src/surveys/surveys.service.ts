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
    return this.repo.results(id);
  }
  completed(u: User, ticket: number) {
    return this.repo.completed(ticket, u.id);
  }
  async submit(u: User, id: number, data: unknown) {
    const { ticket, answers } = parse(dto.response, data);
    const { questions } = await this.repo.survey(id);
    if (
      questions.length !== answers.length ||
      questions.some((q, i) => {
        const a = answers[i];
        return q.type === "rating"
          ? typeof a !== "number"
          : typeof a !== "string" ||
              (q.type === "choice" && !q.options.includes(a));
      })
    )
      throw new BadRequestException();
    return this.repo.submit(id, u.id, ticket, answers);
  }
}
