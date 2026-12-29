import { Inject, NotFoundException } from "@nestjs/common";
import { Connection, Database } from "./database";

// Domain repositories own their access predicates. Never expose an unscoped
// findById or update method to request handlers.
export abstract class AbstractRepository {
  constructor(@Inject(Database) protected readonly db: Database) {}
  protected get orm() {
    return this.db.orm;
  }
  transaction<T>(work: (tx: Connection) => Promise<T>) {
    return this.db.transaction(work);
  }
  protected async required<T>(query: PromiseLike<T[]>): Promise<T> {
    const [row] = await query;
    if (!row) throw new NotFoundException();
    return row;
  }
}
