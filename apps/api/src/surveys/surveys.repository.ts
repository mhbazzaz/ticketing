import { Injectable } from "@nestjs/common";
import { and, desc, eq, sql } from "drizzle-orm";
import { AbstractRepository, one } from "../core";
import { answers, surveys, tickets, users } from "../database/schema";
import { Survey } from "./surveys.dto";
@Injectable()
export class SurveysRepository extends AbstractRepository {
  list(all: boolean) {
    return this.orm
      .select()
      .from(surveys)
      .where(all ? undefined : eq(surveys.active, true))
      .orderBy(desc(surveys.id));
  }
  save(s: Omit<Survey, "id">) {
    return this.required(
      this.orm.insert(surveys).values(s).returning({ id: surveys.id }),
    );
  }
  close(id: number) {
    return this.required(
      this.orm
        .update(surveys)
        .set({ active: false })
        .where(eq(surveys.id, id))
        .returning({ id: surveys.id }),
    );
  }
  survey(id: number) {
    return this.required(
      this.orm
        .select()
        .from(surveys)
        .where(and(eq(surveys.id, id), eq(surveys.active, true))),
    );
  }
  results(id: number, uid: number) {
    return this.orm
      .select({
        ticket: answers.ticket,
        answers: answers.answers,
        created: answers.created,
        source: answers.source,
        score: answers.score,
        category: tickets.category,
        agent: users.name,
      })
      .from(answers)
      .innerJoin(tickets, eq(tickets.id, answers.ticket))
      .leftJoin(users, eq(users.id, tickets.agent))
      .where(
        and(eq(answers.survey, id), sql`visible_ticket(${uid},${tickets.id})`),
      )
      .orderBy(desc(answers.created));
  }
  async completed(ticket: number, uid: number | null) {
    const rows = await this.orm
      .select({ survey: answers.survey })
      .from(answers)
      .innerJoin(tickets, eq(tickets.id, answers.ticket))
      .where(
        and(
          eq(answers.ticket, ticket),
          sql`visible_ticket(${uid},${tickets.id})`,
        ),
      );
    return rows.map((r) => r.survey);
  }
  submit(
    id: number,
    uid: number,
    ticket: number,
    answers: unknown[],
    source: string,
    score: number | null,
  ) {
    return one<{ ticket: number }>(
      this.orm,
      sql`insert into answers(survey,ticket,answers,source,actor,score)
select ${id},t.id,${JSON.stringify(answers)},${source},${uid},${score} from tickets t join surveys s on s.id=${id} where t.id=${ticket} and visible_ticket(${uid},t.id) and (${source}='phone' or owner=${uid}) and status in ('closed','resolved') and active for share of s,t on conflict do nothing returning ticket`,
    );
  }
}
