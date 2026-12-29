import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Database } from "../dist/core.js";
if (
  !process.env.TEST_DATABASE_URL ||
  !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith("_test")
)
  throw Error("Empty disposable _test database required");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const db = new Database();
try {
  await db.query(
    "create table migrations(version text primary key,applied timestamptz default now())",
  );
  for (const file of [
    "schema.sql",
    "migrations/002.sql",
    "migrations/003.sql",
    "migrations/004.sql",
  ]) {
    await db.query(
      readFileSync(new URL("../" + file, import.meta.url), "utf8"),
    );
    await db.query("insert into migrations(version) values($1)", [file]);
  }
  await db.query(`insert into users(name,email,password,role) values('Legacy','old@example.org','!','customer');
insert into services values('old-service','test','serial');
insert into tickets(owner,subject,category,priority,due) values(1,'test','old-service','normal',now());
insert into messages(ticket,author,body) values(1,1,E'serial — AA-123\\nHello');
insert into articles(title,category,body) values('Old guide','old-service','Text');
insert into surveys(title,questions) values('survey','[{"type":"rating","label":"value"}]');
insert into answers(survey,ticket,answers) values(1,1,'[5]');`);
  await Promise.all([db.migrate(), db.migrate()]);
  const row = (
    await db.query(
      "select (select answer from field_values limit 1) answer,(select source from answers limit 1) source,(select state from articles limit 1) state,(select count(*)::int from migrations) applied",
    )
  ).rows[0];
  assert.equal(row.answer, "AA-123");
  assert.equal(row.source, "portal");
  assert.equal(row.state, "published");
  console.log(row);
} finally {
  await db.end();
}
