import { Injectable, OnModuleDestroy, NotFoundException } from "@nestjs/common";
import { Pool } from "pg";
import { drizzle, NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql, SQL, DrizzleQueryError } from "drizzle-orm";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "./schema";

export type Connection = NodePgDatabase<typeof schema>;

export function pgCode(error: unknown) {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  return cause instanceof Error && "code" in cause
    ? String(cause.code)
    : undefined;
}

export async function one<
  T extends Record<string, unknown> = Record<string, unknown>,
>(db: Connection, statement: SQL): Promise<T> {
  const [row] = (await db.execute<T>(statement)).rows;
  if (!row) throw new NotFoundException();
  return row as T;
}

// Composed projections and reports use numbered references shared by several
// fragments. Only repository-owned SQL is accepted here. Values are always bound.
export function bindSql(
  template: string,
  values: readonly unknown[] = [],
): SQL {
  const pieces = template.split(/\$(\d+)/g);
  return sql.join(
    pieces.map((part, i) => {
      if (i % 2 === 0) return sql.raw(part);
      const index = Number(part) - 1;
      if (index < 0 || index >= values.length)
        throw new Error("Missing query parameter");
      return sql.param(values[index]);
    }),
  );
}

@Injectable()
export class Database implements OnModuleDestroy {
  readonly pool: Pool;
  readonly orm: Connection;
  constructor() {
    if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
    this.pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: z.coerce
        .number()
        .int()
        .min(2)
        .max(100)
        .default(12)
        .parse(process.env.DB_POOL_SIZE),
      connectionTimeoutMillis: 5000,
      idle_in_transaction_session_timeout: 30000,
    });
    this.pool.on("error", () =>
      console.error("Idle database connection closed"),
    );
    this.orm = drizzle(this.pool, { schema });
  }
  transaction<T>(fn: (tx: Connection) => Promise<T>) {
    return this.orm.transaction(async (tx) => {
      await tx.execute(sql`set local lock_timeout='5s'`);
      return fn(tx);
    });
  }
  async migrate() {
    await this.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(716812)`);
      await tx.execute(
        sql`create table if not exists migrations(version text primary key,applied timestamptz default now())`,
      );
      for (const version of [
        "schema.sql",
        ...Array.from(
          { length: 15 },
          (_, i) => "migrations/" + String(i + 2).padStart(3, "0") + ".sql",
        ),
      ]) {
        const applied = await tx
          .insert(schema.migrations)
          .values({ version })
          .onConflictDoNothing()
          .returning({ version: schema.migrations.version });
        if (applied.length)
          await tx.execute(
            sql.raw(readFileSync(join(__dirname, "..", "..", version), "utf8")),
          );
      }
    });
  }
  async onModuleDestroy() {
    await this.pool.end();
  }
}
