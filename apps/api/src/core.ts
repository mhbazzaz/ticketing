import {
  BadRequestException,
  ForbiddenException,
  Global,
  Injectable,
  Module,
  createParamDecorator,
  ExecutionContext,
  NotFoundException,
} from "@nestjs/common";
import { Pool, PoolClient } from "pg";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { User } from "@desk/contracts";
export type { User };
export const Current = createParamDecorator(
  (_, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().user,
);
export function staff(u: User, admin = false) {
  if (u.role === "customer" || (admin && u.role !== "admin"))
    throw new ForbiddenException();
}
export function parse<T>(schema: z.ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new BadRequestException("اطلاعات واردشده معتبر نیست");
  return result.data;
}
export const title = z.string().trim().min(2).max(180);
export const body = z.string().trim().min(1).max(12000);
export const id = z.number().int().positive().max(2147483647);
export type Connection = Pool | PoolClient;
export async function one<T>(
  db: Connection,
  sql: string,
  args: unknown[] = [],
): Promise<T> {
  const row = (await db.query(sql, args)).rows[0];
  if (!row) throw new NotFoundException();
  return row;
}
@Injectable()
export class Database extends Pool {
  constructor() {
    if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
    super({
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
    this.on("error", () => console.error("Idle database connection closed"));
  }
  async migrate() {
    await this.transaction(async (db) => {
      await db.query("select pg_advisory_xact_lock(716812)");
      await db.query(
        "create table if not exists migrations(version text primary key,applied timestamptz default now())",
      );
      for (const file of [
        "schema.sql",
        "migrations/002.sql",
        "migrations/003.sql",
        "migrations/004.sql",
        "migrations/005.sql",
        "migrations/006.sql",
        "migrations/007.sql",
        "migrations/008.sql",
        "migrations/009.sql",
        "migrations/010.sql",
        "migrations/011.sql",
        "migrations/012.sql",
        "migrations/013.sql",
        "migrations/014.sql",
        "migrations/015.sql",
        "migrations/016.sql",
      ]) {
        const applied = await db.query(
          "insert into migrations(version) values($1) on conflict do nothing returning version",
          [file],
        );
        if (applied.rowCount)
          await db.query(readFileSync(join(__dirname, "..", file), "utf8"));
      }
    });
  }
  async transaction<T>(fn: (db: PoolClient) => Promise<T>) {
    const db = await this.connect();
    try {
      await db.query("begin");
      await db.query("set local lock_timeout='5s'");
      const value = await fn(db);
      await db.query("commit");
      return value;
    } catch (e) {
      await db.query("rollback");
      throw e;
    } finally {
      db.release();
    }
  }
  async onModuleDestroy() {
    await this.end();
  }
}
@Global()
@Module({ providers: [Database], exports: [Database] })
export class CoreModule {}

export function permit(u: User, right: string) {
  if (
    u.role !== "admin" &&
    (u.role !== "agent" || !u.permissions?.includes(right))
  )
    throw new ForbiddenException();
}
