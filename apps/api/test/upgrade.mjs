import { sql, eq, getTableColumns, getTableName } from "drizzle-orm";
import schema from "../dist/database/schema.js";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Database, bindSql } from "../dist/core.js";
if (
  !process.env.TEST_DATABASE_URL ||
  !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith("_test")
)
  throw Error("Empty disposable _test database required");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const db = new Database();
try {
  await db.pool.query(
    "create table migrations(version text primary key,applied timestamptz default now())",
  );
  for (const file of [
    "schema.sql",
    "migrations/002.sql",
    "migrations/003.sql",
    "migrations/004.sql",
  ]) {
    await db.pool.query(
      readFileSync(new URL("../" + file, import.meta.url), "utf8"),
    );
    await db.pool.query("insert into migrations(version) values($1)", [file]);
  }
  await db.pool
    .query(`insert into users(name,email,password,role) values('Legacy','old@example.org','!','customer');
insert into services values('old-service','test','serial');
insert into tickets(owner,subject,category,priority,due) values(1,'test','old-service','normal',now());
insert into messages(ticket,author,body) values(1,1,E'serial — AA-123\\nHello');
insert into articles(title,category,body) values('Old guide','old-service','Text');
insert into surveys(title,questions) values('survey','[{"type":"rating","label":"value"}]');
insert into answers(survey,ticket,answers) values(1,1,'[5]');`);
  await Promise.all([db.migrate(), db.migrate()]);
  const row = (
    await db.pool.query(
      "select (select answer from field_values limit 1) answer,(select source from answers limit 1) source,(select state from articles limit 1) state,(select count(*)::int from migrations) applied",
    )
  ).rows[0];
  assert.equal(row.answer, "AA-123");
  assert.equal(row.source, "portal");
  assert.equal(row.state, "published");
  assert.equal(row.applied, 16);
  const actual = (
    await db.pool.query(
      `select c.relname as table_name,a.attname as column_name,
       a.attnotnull as required,a.atthasdef as has_default,
       format_type(a.atttypid,null) as type
       from pg_attribute a join pg_class c on c.oid=a.attrelid
       where c.relnamespace='public'::regnamespace and c.relkind='r'
       and a.attnum>0 and not a.attisdropped`,
    )
  ).rows;
  const columns = new Map(
    actual.map((c) => [c.table_name + "." + c.column_name, c]),
  );
  for (const table of Object.values(schema)) {
    for (const col of Object.values(getTableColumns(table))) {
      const key = getTableName(table) + "." + col.name;
      const live = columns.get(key);
      assert.ok(live, key);
      assert.equal(col.notNull, live.required, key);
      assert.equal(col.hasDefault, live.has_default, key);
      const type = col.getSQLType();
      assert.equal(type === "serial" ? "integer" : type, live.type, key);
      columns.delete(key);
    }
  }
  assert.deepEqual([...columns.keys()], []);
  const value = "quoted ' value with $2";
  const projection = bindSql(
    "select $2::text as first,$1::int[] as ids,$2::text as repeated",
    [[1, 2], value],
  );
  assert.deepEqual((await db.orm.execute(projection)).rows, [
    { first: value, ids: [1, 2], repeated: value },
  ]);
  assert.throws(() => bindSql("select $1"), /Missing query parameter/);
  const probe = "rollback-test";
  await assert.rejects(
    db.transaction(async (tx) => {
      assert.equal(
        (await tx.execute(sql`show lock_timeout`)).rows[0].lock_timeout,
        "5s",
      );
      await tx
        .insert(schema.services)
        .values({ category: probe, description: probe });
      throw new Error("intentional rollback");
    }),
    /intentional rollback/,
  );
  assert.deepEqual(
    await db.orm
      .select()
      .from(schema.services)
      .where(eq(schema.services.category, probe)),
    [],
  );
  console.log(row, actual.length + " mapped columns verified");
} finally {
  await db.onModuleDestroy();
}
