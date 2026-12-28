import { Injectable } from "@nestjs/common";
import { Database, one } from "../core";
import { Survey } from "./surveys.dto";
@Injectable()
export class SurveysRepository {
  constructor(private db: Database) {}
  async list(all: boolean) {
    return (
      await this.db.query(
        "select * from surveys where active or $1 order by id desc",
        [all],
      )
    ).rows;
  }
  save(s: Omit<Survey, "id">) {
    return one<{ id: number }>(
      this.db,
      "insert into surveys(title,questions) values($1,$2) returning id",
      [s.title, JSON.stringify(s.questions)],
    );
  }
  close(id: number) {
    return one<{ id: number }>(
      this.db,
      "update surveys set active=false where id=$1 returning id",
      [id],
    );
  }
  survey(id: number) {
    return one<Survey>(
      this.db,
      "select * from surveys where id=$1 and active",
      [id],
    );
  }
  async results(id: number) {
    return (
      await this.db.query(
        "select ticket,answers,created from answers where survey=$1 order by created desc",
        [id],
      )
    ).rows;
  }
  async completed(ticket: number, uid: number) {
    return (
      await this.db.query(
        "select survey from answers a join tickets t on a.ticket=t.id where owner=$1 and ticket=$2",
        [uid, ticket],
      )
    ).rows.map((r) => r.survey);
  }
  submit(id: number, uid: number, ticket: number, answers: unknown[]) {
    return one<{ ticket: number }>(
      this.db,
      `insert into answers(survey,ticket,answers)
select $1,t.id,$4 from tickets t join surveys s on s.id=$1 where t.id=$2 and owner=$3 and status in ('closed','resolved') and active for share of s,t on conflict do nothing returning ticket`,
      [id, ticket, uid, JSON.stringify(answers)],
    );
  }
}
