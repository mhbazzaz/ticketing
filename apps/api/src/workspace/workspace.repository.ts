import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import * as dto from "./workspace.dto";
import { Database, one } from "../core";
@Injectable()
export class WorkspaceRepository {
  constructor(private db: Database) {}
  async services(uid: number | null) {
    return (
      await this.db.query(
        "select * from services where ($1::int is null or form_allowed($1,$1,category)) and not exists(select from companies c join users u on u.company=c.id where u.id=$1 and cardinality(c.services)>0 and not category=any(c.services)) order by category",
        [uid],
      )
    ).rows;
  }
  async service(s: z.infer<typeof dto.service>) {
    return this.db.transaction(async (db) => {
      await db.query("select pg_advisory_xact_lock(716813)");
      const result = await db.query(
        "insert into services(category,description,field) values($1,$2,$3) on conflict do nothing returning category",
        [s.category, s.description, s.field],
      );
      if (!result.rowCount)
        throw new ConflictException("خدمتی با این نام از قبل وجود دارد");
      return result.rows[0];
    });
  }
  updateService(current: string, s: z.infer<typeof dto.service>) {
    return this.db.transaction(async (db) => {
      await db.query("select pg_advisory_xact_lock(716813)");
      const found = await db.query(
        "select category from services where category=$1 for update",
        [current],
      );
      if (!found.rowCount) throw new NotFoundException();
      if (s.category !== current) {
        const clash = await db.query(
          "select 1 from services where category=$1",
          [s.category],
        );
        if (clash.rowCount)
          throw new ConflictException("خدمتی با این نام از قبل وجود دارد");
        await db.query("update tickets set category=$1 where category=$2", [
          s.category,
          current,
        ]);
        await db.query("update articles set category=$1 where category=$2", [
          s.category,
          current,
        ]);
        await db.query("update rules set category=$1 where category=$2", [
          s.category,
          current,
        ]);
      }
      return one<{ category: string }>(
        db,
        "update services set category=$1,description=$2,field=$3 where category=$4 returning category",
        [s.category, s.description, s.field, current],
      );
    });
  }
  removeService(category: string) {
    return this.db.transaction(async (db) => {
      const found = await db.query(
        "select category from services where category=$1 for update",
        [category],
      );
      if (!found.rowCount) throw new NotFoundException();
      const used = await db.query(
        "select 1 from tickets where category=$1 limit 1",
        [category],
      );
      if (used.rowCount)
        throw new ConflictException(
          "این خدمت در تیکت‌ها استفاده شده و حذف نمی‌شود",
        );
      await db.query("delete from flows where category=$1", [category]);
      await db.query("delete from rules where category=$1", [category]);
      return one<{ category: string }>(
        db,
        "delete from services where category=$1 returning category",
        [category],
      );
    });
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
