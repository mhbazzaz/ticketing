import { Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { AbstractRepository } from "./abstract.repository";

@Injectable()
export class VisibilityRepository extends AbstractRepository {
  async canViewTicket(person: number, ticket: number) {
    return (
      await this.orm.execute<{ ok: boolean }>(
        sql`select visible_ticket(${person},${ticket}) ok`,
      )
    ).rows[0].ok;
  }
}
