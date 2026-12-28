import { Injectable } from "@nestjs/common";
import { z } from "zod";
import * as dto from "./workspace.dto";
import { Database, one } from "../core";
@Injectable()
export class WorkspaceRepository {
  constructor(private db: Database) {}
  async articles(category?: string) {
    if (category)
      return (
        await this.db.query(
          "select * from articles where category=$1 order by id desc limit 2",
          [category],
        )
      ).rows;
    return (await this.db.query("select * from articles order by id desc"))
      .rows;
  }
  article(a: z.infer<typeof dto.article>) {
    return one<{ id: number }>(
      this.db,
      "insert into articles(title,body,category) values($1,$2,$3) on conflict(title) do update set body=$2,category=$3 returning id",
      [a.title, a.body, a.category],
    );
  }
  removeArticle(id: number) {
    return one<{ id: number }>(
      this.db,
      "delete from articles where id=$1 returning id",
      [id],
    );
  }
  async services() {
    return (await this.db.query("select * from services order by category"))
      .rows;
  }
  service(s: z.infer<typeof dto.service>) {
    return one<{ category: string }>(
      this.db,
      "insert into services(category,description,field) values($1,$2,$3) on conflict(category) do update set description=$2,field=$3 returning category",
      [s.category, s.description, s.field],
    );
  }
  async rules() {
    return (await this.db.query("select * from rules")).rows;
  }
  rule(r: z.infer<typeof dto.rule>) {
    return one<{ category: string }>(
      this.db,
      "insert into rules(category,agent,hours,followup,resolution,calendar) select $1,id,$3,$4,$5,$6 from users where id=$2 and role!='customer' on conflict(category) do update set agent=$2,hours=$3,followup=$4,resolution=$5,calendar=$6 returning category",
      [r.category, r.agent, r.hours, r.followup, r.resolution, r.calendar],
    );
  }
  removeRule(category: string) {
    return one<{ category: string }>(
      this.db,
      "delete from rules where category=$1 returning category",
      [category],
    );
  }
}
