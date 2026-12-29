import { Database } from "../dist/core.js";
import { performance } from "node:perf_hooks";
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
  throw Error("Dedicated _test database required");
process.env.DATABASE_URL = url;
const pool = new Database();
await pool.migrate();
const db = await pool.pool.connect();
try {
  await db.query("begin");
  const uid = (
    await db.query(
      "insert into users(name,email,password,role) values('Test',gen_random_uuid()::text,'!','customer') returning id",
    )
  ).rows[0].id;
  await db.query(
    `insert into tickets(subject,owner,agent,category,priority,due,updated,status)
select 'Example '||n,$1,case when n%50=0 then $1::int end,'سایر','normal',now()+interval '1 day',now()-n*interval '1 second',case when n%10=0 then 'open' else 'closed' end from generate_series(1,50000) n`,
    [uid],
  );
  await db.query("analyze tickets");
  const ticket = (
    await db.query("select max(id) id from tickets where owner=$1", [uid])
  ).rows[0].id;
  await db.query(
    `insert into messages(ticket,author,body)
    select $1,$2,repeat('message ',64) from generate_series(1,5000)`,
    [ticket, uid],
  );
  await db.query("analyze messages");
  const history =
    "select id,author,body,created,filename from messages where ticket=$1 order by id desc";
  for (const [caseName, query] of Object.entries({
    history,
    historyPage: history + " limit 51",
    queue:
      "select t.*,u.name customer from tickets t join users u on u.id=t.owner where owner=$1 order by updated desc,t.id desc",
    page: "select t.*,u.name customer from tickets t join users u on u.id=t.owner where owner=$1 order by updated desc,t.id desc limit 51",
    assigned:
      "select * from tickets where agent=$1 order by updated desc,id desc limit 51",
    report:
      "select status,count(*) from tickets where owner=$1 group by status",
  })) {
    const args = [caseName.startsWith("history") ? ticket : uid];
    const plan = (
      await db.query("explain(analyze,buffers,format json) " + query, args)
    ).rows[0]["QUERY PLAN"][0];
    const start = performance.now();
    const result = await db.query(query, args);
    const elapsed = performance.now() - start;
    console.log(
      JSON.stringify({
        caseName,
        rows: result.rowCount,
        ms: Math.round(elapsed * 100) / 100,
        sqlMs: plan["Execution Time"],
        bytes: Buffer.byteLength(JSON.stringify(result.rows)),
        indexes: [
          ...JSON.stringify(plan).matchAll(/"Index Name":"([^"]+)"/g),
        ].map((m) => m[1]),
      }),
    );
  }
} finally {
  await db.query("rollback");
  db.release();
  await pool.onModuleDestroy();
}
