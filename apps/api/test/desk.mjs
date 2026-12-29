import { GovernanceRepository } from "../dist/accounts/governance.repository.js";
import { drizzle } from "drizzle-orm/node-postgres";
function testDatabase(client) {
  const orm = drizzle(client);
  return { orm, transaction: (fn) => orm.transaction(fn) };
}
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
  throw Error("Provide TEST_DATABASE_URL ending in _test");
const password = randomUUID(),
  base = "http://127.0.0.1:4099/",
  prefix = randomUUID();
const email = (role) => prefix + role + "@example.org";
const server = spawn(process.execPath, ["dist/main.js"], {
  env: {
    ...process.env,
    DATABASE_URL: url,
    PORT: "4099",
    INBOUND_EMAIL_TOKEN: prefix,
    PBX_SECRET: prefix,
    HOOK_ORIGINS: "https://delivery.example.org",
    MESSENGER_SECRET: prefix,
    OUTBOX_ENABLED: "false",
    TWILIO_AUTH_TOKEN: prefix,
    PUBLIC_URL: "https://desk.example.org",
    ADMIN_EMAIL: email("admin"),
    ADMIN_PASSWORD: password,
    DEMO_PASSWORD: "",
  },
  stdio: ["ignore", "ignore", "inherit"],
});
after(() => server.kill());
const cookies = {};
async function request(
  who,
  path,
  data,
  expected = data ? 201 : 200,
  method = data ? "POST" : "GET",
) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      "x-desk": "1",
      cookie: cookies[who] || "",
    },
    body: JSON.stringify(data),
  });
  const raw = await res.text();
  assert.equal(res.status, expected, path + " " + raw);
  if (res.headers.has("set-cookie"))
    cookies[who] = res.headers.get("set-cookie").split(";")[0];
  return raw && res.headers.get("content-type")?.includes("json")
    ? JSON.parse(raw)
    : raw;
}
before(async () => {
  for (let i = 0; i < 80; i++) {
    if (await fetch(base + "me").catch(() => null)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  for (const who of ["admin", "client", "other", "agent"]) {
    const user = { name: who, email: email(who), password };
    if (who !== "admin")
      await request("admin", who === "agent" ? "agents" : "register", user);
    await request(who, "login", user);
  }
});
let key, agent;
const input = {
  subject: "invoice",
  category: prefix,
  priority: "urgent",
  body: "help",
};
test("requires login and validates input", async () => {
  await request("guest", "tickets", undefined, 401);
  await request("client", "tickets", { ...input, priority: "bad" }, 400);
  await request("client", "people", undefined, 403);
  await request("agent", "agents", {}, 403);
});
test("admin routing assigns the right agent and SLA", async () => {
  agent = await request("agent", "me");
  await request(
    "agent",
    "services",
    { category: prefix, description: "tests" },
    403,
  );
  await request("admin", "services", {
    category: prefix,
    description: "tests",
    field: "Product",
  });
  await request("client", "tickets", input, 400);
  input.answer = "Desk";
  await request("admin", "rules", {
    category: prefix,
    agent: agent.id,
    hours: 3,
    followup: 2,
    resolution: 48,
  });
  const { id } = await request("client", "tickets", input);
  key = "tickets/" + id;
  const { ticket } = await request("agent", key);
  assert.equal(
    Date.parse(ticket.resolve_due) - Date.parse(ticket.created),
    172800000,
  );
  assert.equal(ticket.agent, agent.id);
  assert.equal(Date.parse(ticket.due) - Date.parse(ticket.created), 10800000);
});
test("customer isolation and staff-only updates", async () => {
  assert.deepEqual(await request("other", "tickets"), []);
  await request("other", key, undefined, 404);
  await request("other", key + "/messages", { body: "hi" }, 404);
  await request("client", key, { status: "closed" }, 403, "PATCH");
  await request(
    "client",
    key + "/messages",
    { internal: true, body: "hi" },
    403,
  );
});
test("internal note and its attachment stay private", async () => {
  await request("agent", key + "/messages", {
    internal: true,
    body: "private",
    file: { name: "a.txt", data: "YWJj" },
  });
  const a = await request("agent", key),
    c = await request("client", key);
  assert.equal(c.messages.length, 1);
  assert.equal(c.ticket.answered, null);
  const path = key + "/files/" + a.messages.at(-1).id;
  await request("client", path, undefined, 404);
  assert.equal(await request("agent", path), "abc");
});
test("reply, resolution, feedback and reopen", async () => {
  await request("agent", key + "/messages", { body: "fixed" });
  const { ticket } = await request("client", key);
  assert.equal(ticket.status, "waiting");
  assert.ok(ticket.answered);
  await request("client", key + "/score", { score: 5 }, 404);
  await request("agent", key, { status: "resolved" }, 200, "PATCH");
  await request("other", key + "/score", { score: 1 }, 404);
  assert.equal(
    (await request("client", key + "/score", { score: 5 })).score,
    5,
  );
  await request("client", key + "/messages", { body: "more" });
  const updated = await request("client", key);
  assert.equal(updated.ticket.status, "open");
  assert.equal(updated.ticket.score, null);
  assert.equal(
    Date.parse(updated.ticket.next_due) - Date.parse(updated.ticket.updated),
    7200000,
  );
  await request("agent", key + "/messages", { body: "follow up" });
  assert.equal((await request("client", key)).ticket.next_due, null);
});
test("history pages remain stable across replies and skip private notes", async () => {
  const all = (await request("client", key)).messages;
  const latest = await request("client", key + "?take=2");
  assert.deepEqual(latest.messages, all.slice(-2));
  assert.equal(latest.before, all.at(-2).id);
  await request("agent", key + "/messages", { body: "new reply" });
  const older = await request(
    "client",
    key + "?take=2&before=" + latest.before,
  );
  assert.deepEqual(older.messages, all.slice(0, -2));
  assert.equal(older.before, null);
  await request("client", key + "?take=101", undefined, 400);
  await request("client", key + "?before=-1", undefined, 400);
});
test("knowledge publishing and logout", async () => {
  const a = { title: prefix, category: "help", body: "steps" };
  await request("client", "articles", a, 403);
  const article = await request("agent", "articles", a);
  const suggestions = await request("client", "articles?category=help");
  assert.equal(suggestions[0].id, article.id);
  assert.ok(
    suggestions.length <= 2 && suggestions.every((x) => x.category === "help"),
  );
  assert.ok(
    (await request("client", "articles")).find((x) => x.id === article.id),
  );
  await request("admin", "articles/" + article.id, undefined, 200, "DELETE");
  const old = cookies.client;
  await request("client", "logout", {});
  cookies.client = old;
  await request("client", "me", undefined, 401);
});
import pg from "pg";
import { TOTP, Secret } from "otpauth";
import twilio from "twilio";
const db = new pg.Pool({ connectionString: url });
after(() => db.end());
test("permission updates take effect on active sessions", async () => {
  await request("admin", "agents/" + agent.id + "/access", {
    permissions: ["tickets"],
  });
  await request("agent", "reports", undefined, 403);
  await request("agent", key, { agent: agent.id }, 403, "PATCH");
  await request("admin", "agents/" + agent.id + "/access", {
    permissions: ["tickets", "reports", "assign"],
  });
  assert.ok(
    (await request("agent", "reports?group=category")).some(
      (r) => r.label === prefix,
    ),
  );
  assert.match(await request("agent", "reports/csv"), /response_minutes/);
});
test("business hours skip weekends and holidays", async () => {
  await request("admin", "automation/holidays/2030-01-05", {});
  const { rows } = await db.query(
    "select deadline('2030-01-02 16:00+03:30',2,true) at time zone 'Asia/Tehran' as due",
  );
  assert.equal(rows[0].due.getDay(), 0);
  assert.equal(rows[0].due.getHours(), 10);
  await request(
    "admin",
    "automation/holidays/2030-01-05",
    undefined,
    200,
    "DELETE",
  );
});
test("workflow gates public replies, records approval and escalates exactly once", async () => {
  const admin = await request("admin", "me");
  const rule = await request("admin", "automation", {
    category: prefix,
    agent: agent.id,
    priority: "urgent",
    channel: null,
    escalate: admin.id,
    approval: true,
  });
  const { id } = await request("other", "tickets", input);
  await request(
    "agent",
    "tickets/" + id + "/messages",
    { body: "answer" },
    409,
  );
  await request("agent", "automation/decision/" + id, { approve: true }, 403);
  await request("admin", "automation/decision/" + id, { approve: true });
  await db.query(
    "update tickets set due=now()-interval '1 minute' where id=$1",
    [id],
  );
  assert.ok((await request("admin", "automation/check", {})).count >= 1);
  assert.equal((await request("admin", "automation/check", {})).count, 0);
  assert.equal(
    (await request("other", "tickets/" + id)).ticket.agent,
    admin.id,
  );
  await request("admin", "automation/" + rule.id, undefined, 200, "DELETE");
});
test("survey enforces ownership, answers and single submission", async () => {
  const { id: ticket } = await request("other", "tickets", input);
  await request(
    "admin",
    "tickets/" + ticket,
    { status: "resolved" },
    200,
    "PATCH",
  );
  const { id } = await request("admin", "surveys", {
    title: prefix,
    questions: [
      { type: "choice", label: "Choice", options: ["yes", "no"] },
      { type: "rating", label: "Rate" },
    ],
  });
  const path = "surveys/" + id;
  await request("other", path, { ticket, answers: ["invalid", 3] }, 400);
  await request("other", path, { ticket, answers: ["yes", 4] });
  await request("other", path, { ticket, answers: ["yes", 4] }, 404);
  await request("other", path, undefined, 403);
  assert.equal((await request("admin", path)).length, 1);
  await request("admin", path, undefined, 200, "DELETE");
});
test("inbound duplicates and note visibility in outbox", async () => {
  const msg = {
    id: prefix,
    from: "sender@example.org",
    subject: "Refund",
    body: "test",
  };
  const receive = async () => {
    const r = await fetch(base + "hooks/email", {
      method: "POST",
      headers: {
        authorization: "Bearer " + prefix,
        "content-type": "application/json",
      },
      body: JSON.stringify(msg),
    });
    assert.equal(r.status, 201);
    return r.json();
  };
  await request("guest", "hooks/email", msg, 401);
  msg.autoSubmitted = "auto-replied";
  assert.equal((await receive()).ignored, true);
  delete msg.autoSubmitted;
  const [a, b] = await Promise.all([receive(), receive()]);
  assert.equal(a.ticket, b.ticket);
  const path = "tickets/" + a.ticket + "/messages";
  await request("agent", path, { internal: true, body: "internal" });
  await request("agent", path, { body: "public" });
  const jobs = (
    await db.query("select payload from outbox where payload->>'ticket'=$1", [
      String(a.ticket),
    ])
  ).rows;
  assert.equal(jobs.length, 1);
  msg.id = randomUUID();
  msg.subject = "Re: [#" + a.ticket + "] Refund";
  assert.equal((await receive()).ticket, a.ticket);
  assert.equal(
    (await request("admin", "tickets/" + a.ticket)).ticket.status,
    "open",
  );
  assert.equal(jobs[0].payload.text, "public");
});
test("Twilio-signed form inputs create SMS, WhatsApp and call tickets", async () => {
  for (const [route, data, kind] of [
    [
      "messages",
      { From: "+15551234567", MessageSid: prefix, Body: "text" },
      "sms",
    ],
    [
      "messages",
      { From: "whatsapp:+15551234567", MessageSid: prefix, Body: "hello" },
      "whatsapp",
    ],
    ["voice", { From: "+15551234567", CallSid: prefix }, "phone"],
  ]) {
    const path = "hooks/" + route;
    const signature = twilio.getExpectedTwilioSignature(
      prefix,
      "https://desk.example.org/api/" + path,
      data,
    );
    const r = await fetch(base + path, {
      method: "POST",
      headers: { "x-twilio-signature": signature },
      body: new URLSearchParams(data),
    });
    assert.equal(r.status, 201);
    assert.match(await r.text(), /Response/);
    const ticket = (
      await db.query(
        "select ticket from intake where channel=$1 and external_id=$2",
        [kind, prefix],
      )
    ).rows[0].ticket;
    if (kind === "phone") await request("agent", "callback/" + ticket, {});
    else
      await request("agent", "tickets/" + ticket + "/messages", {
        body: "thanks",
      });
    assert.equal(
      (
        await db.query("select kind from outbox where payload->>'ticket'=$1", [
          String(ticket),
        ])
      ).rows[0].kind,
      kind === "phone" ? "voice" : kind,
    );
  }
});
test("single-use recovery expires sessions and MFA prevents OTP reuse", async () => {
  const addr = email("other");
  await request("guest", "forgot", { email: addr });
  const token = (
    await db.query(
      "select payload->>'text' link from outbox where payload->>'to'=$1 order by id desc limit 1",
      [addr],
    )
  ).rows[0].link.split("=")[1];
  const next = randomUUID();
  await request("guest", "reset", { token, password: next });
  await request("guest", "reset", { token, password: next }, 400);
  await request("other", "me", undefined, 401);
  await request("other", "login", { email: addr, password: next });
  const { secret } = await request("other", "mfa/start", { password: next });
  const otp = new TOTP({ secret: Secret.fromBase32(secret) });
  await request("other", "mfa/confirm", { code: otp.generate() });
  await request("other", "login", { email: addr, password: next }, 401);
  const code = otp.generate({ timestamp: Date.now() + 30000 });
  await request("other", "login", { email: addr, password: next, code });
  await request("other", "login", { email: addr, password: next, code }, 401);
});
import { ChannelsRepository } from "../dist/channels/channels.repository.js";
import { OutboxService } from "../dist/channels/outbox.service.js";
import { createServer } from "node:net";
test("SMTP strategy delivers through local server, clears payload and retries failures", async () => {
  const smtp = createServer((socket) => {
    socket.write("220 local test\r\n");
    let buf = "",
      reading = false;
    socket.on("data", (data) => {
      buf += data;
      while (buf.includes("\r\n")) {
        const i = buf.indexOf("\r\n"),
          line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (reading) {
          if (line !== ".") continue;
          reading = false;
          socket.write("250 OK\r\n");
          continue;
        }
        if (line === "DATA") {
          socket.write("354 Continue\r\n");
          reading = true;
        } else if (line === "QUIT") socket.end("221 bye\r\n");
        else socket.write("250 OK\r\n");
      }
    });
  });
  await new Promise((resolve) => smtp.listen(0, "127.0.0.1", resolve));
  try {
    process.env.MAIL_FROM = "desk@example.org";
    process.env.SMTP_URL = "smtp://127.0.0.1:" + smtp.address().port;
    const conn = await db.connect();
    try {
      await conn.query("begin");
      await conn.query("lock table outbox in share row exclusive mode");
      await conn.query(
        "update outbox set available=now()+interval '1 hour' where sent is null",
      );
      const id = (
        await conn.query(
          "insert into outbox(kind,payload) values('email',$1) returning id",
          [
            {
              to: "recipient@example.org",
              text: "hello",
              subject: "local test",
            },
          ],
        )
      ).rows[0].id;
      const local = new ChannelsRepository(testDatabase(conn));
      const send = new OutboxService(local);
      delete process.env.MAIL_FROM;
      await send.drain();
      const row = async () =>
        (await conn.query("select * from outbox where id=$1", [id])).rows[0];
      assert.equal((await row()).attempts, 1);
      assert.equal((await row()).sent, null);
      process.env.MAIL_FROM = "desk@example.org";
      await conn.query("update outbox set available=now() where id=$1", [id]);
      await send.drain();
      assert.ok((await row()).sent);
      assert.deepEqual((await row()).payload, {});
    } finally {
      await conn.query("rollback");
      conn.release();
    }
  } finally {
    smtp.close();
  }
});
test("stable cursors, filters and dashboard cover the entire queue", async () => {
  const owner = (await request("admin", key)).ticket.owner;
  const marker = randomUUID();
  await db.query(
    "insert into tickets(subject,owner,category,priority,due,updated) select $1||n,$2,'سایر','normal',now(),now() from generate_series(1,110)n",
    [marker, owner],
  );
  const path =
    "tickets/queue?q=" + marker + "&priority=normal&status=open&take=50";
  const ids = new Set();
  let cursor = "";
  for (const size of [50, 50, 10]) {
    const page = await request(
      "admin",
      path + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
    );
    assert.equal(page.items.length, size);
    page.items.forEach((t) => ids.add(t.id));
    cursor = page.next;
  }
  assert.equal(cursor, null);
  assert.equal(ids.size, 110);
  await request("admin", "tickets/queue?take=101", undefined, 400);
  await request("admin", "tickets/queue?cursor=invalid", undefined, 400);
  const stats = await request("admin", "reports/dashboard");
  assert.equal(
    stats.total,
    Number((await db.query("select count(*) from tickets")).rows[0].count),
  );
  assert.ok(stats.active >= 110);
});
test("two changes to one ticket version commit once", async () => {
  const { ticket } = await request("admin", key);
  const result = await Promise.all(
    ["normal", "high"].map((priority) =>
      fetch(base + key, {
        method: "PATCH",
        headers: {
          cookie: cookies.admin,
          "x-desk": "1",
          "content-type": "application/json",
        },
        body: JSON.stringify({ priority, version: ticket.version }),
      }),
    ),
  );
  assert.deepEqual(result.map((r) => r.status).sort(), [200, 409]);
  assert.equal(
    (await request("admin", key)).ticket.version,
    ticket.version + 1,
  );
});
test("outbox workers skip locked jobs and stale completion cannot overwrite a newer claim", async () => {
  const c = await db.connect();
  const d = await db.connect();
  try {
    const ids = (
      await db.query(
        "insert into outbox(kind,payload,available) values ('email','{}','-infinity'),('email','{}','-infinity') returning id",
      )
    ).rows.map((r) => r.id);
    await c.query("begin");
    await d.query("begin");
    const a = new ChannelsRepository(testDatabase(c)),
      b = new ChannelsRepository(testDatabase(d));
    const first = await a.claim(),
      second = await b.claim();
    assert.deepEqual([first.id, second.id], ids);
    await c.query("update outbox set available='-infinity' where id=$1", [
      first.id,
    ]);
    const again = await a.claim();
    await a.finish(first, true);
    assert.equal(
      (await c.query("select sent from outbox where id=$1", [first.id])).rows[0]
        .sent,
      null,
    );
    await a.finish(again, true);
    assert.ok(
      (await c.query("select sent from outbox where id=$1", [first.id])).rows[0]
        .sent,
    );
    await c.query("rollback");
    await d.query("rollback");
    await db.query("delete from outbox where id=any($1::bigint[])", [ids]);
  } finally {
    await c.query("rollback");
    await d.query("rollback");
    c.release();
    d.release();
  }
});

import { TicketsRepository } from "../dist/tickets/tickets.repository.js";
test("service field stays stable during ticket creation while other readers proceed", async () => {
  const { ticket } = await request("admin", key);
  const reader = await db.connect();
  try {
    await reader.query("begin");
    const repo = new TicketsRepository(testDatabase(db));
    await repo.customer(drizzle(reader), ticket.owner, prefix);
    await db.query("select from services where category=$1 for share nowait", [
      prefix,
    ]);
    await assert.rejects(
      db.query(
        "select from services where category=$1 for no key update nowait",
        [prefix],
      ),
      { code: "55P03" },
    );
  } finally {
    await reader.query("rollback");
    reader.release();
  }
  await db.query(
    "select from services where category=$1 for no key update nowait",
    [prefix],
  );
});
test("service rename preserves routing, shift deadlines and team membership", async () => {
  const original = prefix + "-previous",
    category = prefix + "-shift";
  await request("admin", "services", {
    category: original,
    description: "test",
  });
  await request("admin", "automation", {
    category: original,
    agent: agent.id,
    priority: null,
    channel: null,
    escalate: null,
    approval: false,
  });
  const shift = await request("admin", "organization/shifts", {
    name: original,
    zone: "UTC",
    week: { 1: ["09:00", "12:00"], 2: ["10:00", "14:00"] },
  });
  const team = await request("admin", "organization/teams", {
    name: original,
    lead: agent.id,
    shift: shift.id,
    members: [],
  });
  await request("admin", "organization/routes", {
    category: original,
    team: team.id,
    shift: null,
  });
  await request(
    "admin",
    "services/" + original,
    { category, description: "renamed" },
    200,
    "PATCH",
  );
  const {
    rows: [result],
  } = await db.query(
    "select service_deadline('2026-01-05 11:00Z',3,false,$1) due, (select count(*)::int from flows where category=$1) flows",
    [category],
  );
  assert.equal(result.flows, 1);
  assert.equal(result.due.toISOString(), "2026-01-06T12:00:00.000Z");
  assert.deepEqual(
    (await request("admin", "organization")).teams.find((t) => t.id === team.id)
      .members,
    [agent.id],
  );
  await request(
    "admin",
    "organization/shifts",
    { name: original, week: {} },
    400,
  );
});
test("intake validates answers and separates customer fields, staff tags and companies", async () => {
  const customer = { name: "tester", email: email("tester"), password };
  await request("tester", "register", customer);
  await request("tester", "login", customer);
  const owner = (await request("tester", "me")).id;
  const category = prefix + "-forms";
  await request("admin", "services", { category, description: "form" });
  const company = await request("admin", "organization/companies", {
    name: category,
  });
  await request("admin", "organization/customer", {
    id: owner,
    company: company.id,
  });
  await request("tester", "organization", undefined, 403);
  await request("agent", "organization/companies", { name: category }, 403);
  const publicField = await request("admin", "organization/fields", {
    name: "model",
    category,
    kind: "select",
    options: ["alpha", "beta"],
    required: true,
  });
  const hidden = await request("admin", "organization/fields", {
    name: "cost",
    category,
    kind: "number",
    staff_only: true,
  });
  assert.ok(
    !(await request("tester", "fields")).some((f) => f.id === hidden.id),
  );
  const payload = {
    subject: "device",
    category,
    priority: "normal",
    body: "broken",
  };
  await request("tester", "tickets", payload, 400);
  await request(
    "tester",
    "tickets",
    { ...payload, answers: { [publicField.id]: "gamma" } },
    400,
  );
  const answers = { [publicField.id]: "alpha", [hidden.id]: "45" };
  await request("tester", "tickets", { ...payload, answers }, 400);
  const { id } = await request("admin", "tickets", {
    ...payload,
    answers,
    owner,
  });
  const path = "tickets/" + id;
  const tag = await request("admin", "organization/tags", {
    name: category,
    color: "#ac3321",
  });
  await request("agent", path, { tags: [tag.id] }, 200, "PATCH");
  assert.equal((await request("agent", path)).ticket.answers.length, 2);
  const detail = (await request("tester", path)).ticket;
  assert.equal(detail.tags, undefined);
  assert.deepEqual(detail.answers, [{ name: "model", answer: "alpha" }]);
  await request("tester", "tags", undefined, 403);
  assert.equal(
    (await request("admin", "tickets/queue?tag=" + tag.id)).items[0].id,
    id,
  );
  assert.ok(
    (await request("admin", "reports?group=tag")).some(
      (r) => r.label === category,
    ),
  );
  await request("admin", "tags/" + tag.id, undefined, 200, "DELETE");
  assert.deepEqual((await request("agent", path)).ticket.tags, []);
});
test("canned replies, mentions, private views and notification delivery", async () => {
  const payload = {
    title: "introduction",
    body: "{{agent_name}} {{customer_name}} {{ticket_id}} {{subject}}",
    category: null,
    tags: ["intro"],
    active: true,
  };
  await request("tester", "macros", undefined, 403);
  await request("agent", "macros", payload, 403);
  const m = await request("admin", "macros", payload);
  const { id } = await request("tester", "tickets", {
    subject: "example",
    body: "Hello",
    priority: "high",
    category: "مالی",
  });
  const text = await request("agent", "macros/" + m.id + "/render", {
    ticket: id,
  });
  assert.equal(text.body, "agent tester " + id + " example");
  await request("admin", "macros/" + m.id, undefined, 200, "DELETE");
  const path = "tickets/" + id + "/messages";
  const customer = await request("tester", "me");
  await request("tester", path, { body: "no", mentions: [agent.id] }, 403);
  await request("admin", path, { body: "no", mentions: [customer.id] }, 400);
  await request("agent", "preferences", { inbox: true, mail: true });
  await request("admin", path, {
    body: "internal",
    internal: true,
    mentions: [agent.id, agent.id],
  });
  await request("tester", "collaboration/" + id, undefined, 403);
  assert.deepEqual((await request("agent", "collaboration/" + id)).watchers, [
    agent.id,
  ]);
  assert.ok(
    (await request("agent", "notices")).items.some(
      (n) => n.ticket === id && n.body.includes("نام برده"),
    ),
  );
  assert.ok(
    !(await request("tester", "notices")).items.some((n) =>
      n.body.includes("نام برده"),
    ),
  );
  assert.equal(
    (
      await db.query(
        "select id from outbox where payload->>'ticket'=$1 and payload->>'to'=$2",
        [String(id), agent.email],
      )
    ).rowCount,
    1,
  );
  await request("agent", "preferences", { inbox: true, mail: false });
  const data = {
    name: prefix,
    team: null,
    columns: ["number"],
    pinned: true,
    filters: { category: "مالی", sort: "oldest", priority: "high" },
  };
  const v = await request("agent", "views", data);
  assert.ok(
    !(await request("admin", "views")).views.some((x) => x.id === v.id),
  );
  await request("admin", "views/" + v.id, undefined, 404, "DELETE");
  await request("agent", "views", { ...data, id: v.id, name: "new view" });
  await request("agent", "views/" + v.id, undefined, 200, "DELETE");
  assert.ok(
    (
      await request(
        "agent",
        "tickets/queue?" + new URLSearchParams(data.filters),
      )
    ).items.some((t) => t.id === id),
  );
});
test("concurrent maintenance sends one reminder and closes a resolved ticket once", async () => {
  const { id } = await request("tester", "tickets", {
    subject: "automation",
    body: "test",
    priority: "normal",
    category: "مالی",
  });
  const a = await request("agent", "activities/" + id, {
    kind: "meeting",
    person: agent.id,
    title: "meeting",
    due: new Date(Date.now() + 3600000).toISOString(),
    reminder: new Date(Date.now() - 1000).toISOString(),
  });
  await request("admin", "closing", { waiting: null, resolved: 1 });
  try {
    await db.query(
      "update tickets set status='resolved',updated=now()-interval '2 hours' where id=$1",
      [id],
    );
    await Promise.all([
      request("admin", "automation/check", {}),
      request("admin", "automation/check", {}),
    ]);
    assert.equal(
      (await request("agent", "tickets/" + id)).ticket.status,
      "closed",
    );
    assert.equal(
      (await request("agent", "notices")).items.filter(
        (n) => n.ticket === id && n.body.includes("یادآوری"),
      ).length,
      1,
    );
    assert.equal(
      (
        await db.query("select id from messages where ticket=$1 and internal", [
          id,
        ])
      ).rowCount,
      1,
    );
    await request("agent", "activity/" + a.id + "/done", {});
  } finally {
    await request("admin", "closing", { waiting: null, resolved: null });
  }
});
test("staff presence excludes the viewer and is hidden from customers", async () => {
  const ticket = key.split("/").at(-1);
  await request("tester", "viewing/" + ticket, undefined, 403);
  await request("agent", "viewing/" + ticket, {});
  assert.ok(
    (await request("admin", "viewing/" + ticket)).some(
      (p) => p.id === agent.id,
    ),
  );
  assert.ok(
    !(await request("agent", "viewing/" + ticket)).some(
      (p) => p.id === agent.id,
    ),
  );
});
test("knowledge review, company scope, public access and deflection", async () => {
  const data = {
    title: prefix + "guide",
    body: "## Repair\n\n**device**",
    category: "فنی",
    tags: ["device"],
    visibility: "public",
    state: "review",
  };
  await request("admin", "agents/" + agent.id + "/access", {
    permissions: ["tickets", "kb_edit"],
  });
  await request("agent", "articles", { ...data, state: "published" }, 403);
  const { id: article } = await request("agent", "articles", data);
  const exists = async (who, path) =>
    (await request(who, path)).some((a) => a.id === article);
  assert.ok(!(await exists("guest", "help")));
  assert.ok(!(await exists("tester", "articles?manage=1")));
  await request(
    "agent",
    "knowledge/" + article + "/decision",
    { approve: true, comment: "approve" },
    403,
  );
  await request("admin", "knowledge/" + article + "/decision", {
    approve: true,
    comment: "approved",
  });
  assert.ok(await exists("guest", "help"));
  assert.ok(
    await exists(
      "tester",
      "knowledge/suggest?category=" + encodeURIComponent("فنی") + "&q=device",
    ),
  );
  await request("tester", "knowledge/" + article + "/event", {
    kind: "solved",
  });
  await request("tester", "knowledge/" + article + "/event", {
    kind: "rating",
    helpful: false,
  });
  const report = (await request("admin", "knowledge/metrics")).find(
    (a) => a.id === article,
  );
  assert.equal(report.solved, 1);
  assert.equal(report.negative, 1);
  await request("admin", "articles", {
    ...data,
    id: article,
    visibility: "company",
    company: 1,
    state: "published",
  });
  assert.ok(!(await exists("tester", "articles")));
  assert.ok(!(await exists("guest", "help")));
  await request(
    "tester",
    "knowledge/" + article + "/event",
    { kind: "rating", helpful: true },
    404,
  );
  await request("admin", "articles", {
    ...data,
    id: article,
    visibility: "staff",
    state: "published",
  });
  assert.ok(!(await exists("tester", "articles")));
  assert.ok(await exists("agent", "articles"));
});
test("portal audiences, complaint tags and one remaining contract slot", async () => {
  const { company } = (
    await db.query("select company from users where email=$1", [
      email("tester"),
    ])
  ).rows[0];
  const tag = await request("admin", "organization/tags", {
    name: prefix + "complaint",
    color: "#da437a",
  });
  const settings = {
    name: "Rasa",
    color: null,
    logo: null,
    icon: null,
    greeting: "Welcome",
    contracts: true,
    complaint: tag.id,
    purchase: "مالی",
    sections: ["tickets", "knowledge"],
  };
  const dates = { starts: "2020-01-01", ends: "2099-12-30" };
  const item = await request("admin", "portal/news", {
    company,
    portal: null,
    title: prefix,
    body: "updates",
    ...dates,
  });
  const hidden = await request("admin", "portal/files", {
    title: prefix,
    company: 1,
    filename: "test.txt",
    data: "YQ==",
  });
  await request("tester", "portal/files/" + hidden.id, undefined, 404);
  assert.ok(
    (await request("tester", "portal")).notices.some((n) => n.id === item.id),
  );
  const data = {
    subject: "portal",
    category: "مالی",
    priority: "high",
    body: "test",
    kind: "complaint",
  };
  await request("tester", "portal/settings", settings, 403);
  await request("admin", "portal/settings", settings);
  try {
    await request("tester", "tickets", data, 403);
    const plan = await request("admin", "portal/contracts", {
      ...dates,
      company,
      categories: ["مالی"],
      quota: 1,
    });
    await request("tester", "tickets", { ...data, category: "فنی" }, 403);
    const attempts = await Promise.all(
      [1, 2].map(() =>
        fetch(base + "tickets", {
          method: "POST",
          headers: {
            "x-desk": "1",
            "content-type": "application/json",
            cookie: cookies.tester,
          },
          body: JSON.stringify(data),
        }),
      ),
    );
    assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 403]);
    const { id } = await attempts.find((r) => r.ok).json();
    assert.ok(
      (await request("admin", "tickets/" + id)).ticket.tags.includes(tag.id),
    );
    assert.equal(
      (await request("tester", "portal")).plans.find((p) => p.id === plan.id)
        .used,
      1,
    );
  } finally {
    await request("admin", "portal/settings", {
      ...settings,
      contracts: false,
    });
  }
});
test("ordered automation routes by team, stops and enforces sequential approvals", async () => {
  const admin = await request("admin", "me");
  await request("admin", "agents/" + agent.id + "/access", {
    permissions: ["tickets", "approve"],
  });
  const category = prefix + "engine";
  await request("admin", "services", { category, description: "test" });
  const team = await request("admin", "organization/teams", {
    name: category,
    lead: agent.id,
    shift: null,
    members: [admin.id],
  });
  const payload = {
    name: "routing",
    category,
    event: "created",
    position: 1,
    enabled: true,
    stop: true,
    conditions: { priority: "high" },
    actions: {
      team: team.id,
      strategy: "round_robin",
      priority: "urgent",
      approvers: ["user:" + agent.id, "role:admin"],
      pause: true,
    },
  };
  const rule = await request("admin", "engine", payload);
  await request("admin", "engine", {
    ...payload,
    position: 2,
    conditions: {},
    actions: { priority: "low" },
  });
  const create = () =>
    request("tester", "tickets", {
      category,
      subject: "check",
      body: "test",
      priority: "high",
    });
  const first = await create(),
    second = await create();
  const path = "tickets/" + first.id;
  const a = (await request("admin", path)).ticket,
    b = (await request("admin", "tickets/" + second.id)).ticket;
  assert.notEqual(a.agent, b.agent);
  assert.equal(a.priority, "urgent");
  assert.equal(a.approval, "pending");
  const target = "automation/decision/" + first.id;
  await request("admin", target, { approve: true }, 403);
  await request("agent", target, { approve: true, comment: "phase one" });
  assert.equal((await request("admin", path)).ticket.approval, "pending");
  await request("admin", target, { approve: true, comment: "phase two" });
  assert.equal((await request("admin", path)).ticket.approval, "approved");
  assert.ok(
    !(await request("tester", path)).messages.some((m) =>
      m.body.includes("phase"),
    ),
  );
  await request("admin", "engine/" + rule.id + "/enabled", { enabled: false });
  await request("admin", "engine", {
    ...payload,
    position: 0,
    actions: { team: team.id, strategy: "least_open" },
  });
  const loads = (
    await db.query(
      "select u.id from users u left join tickets t on t.agent=u.id and t.status not in ('resolved','closed') where u.id=any($1) group by u.id order by count(t.id),u.id",
      [[admin.id, agent.id]],
    )
  ).rows;
  const third = await create();
  assert.equal(
    (await request("admin", "tickets/" + third.id)).ticket.agent,
    loads[0].id,
  );
});
test("phone survey scores multiple choices once, accepts zero NPS and rejects impersonation", async () => {
  const ticket = (await request("tester", "tickets", input)).id;
  await request(
    "admin",
    "tickets/" + ticket,
    { status: "resolved" },
    200,
    "PATCH",
  );
  const { id } = await request("admin", "surveys", {
    title: prefix,
    questions: [
      { type: "multi", label: "choose", options: ["a", "b"], scores: [3, 7] },
      { type: "text", label: "comment", required: false },
      { type: "nps", label: "NPS" },
      { type: "yesno", label: "OK" },
    ],
  });
  const path = "surveys/" + id,
    data = { ticket, source: "phone", answers: [["a", "b"], null, 0, "بله"] };
  await request("tester", path, data, 403);
  await request(
    "admin",
    path,
    { ...data, answers: [["a", "a"], null, 0, "بله"] },
    400,
  );
  await request("admin", path, data);
  const [row] = await request("admin", path);
  assert.equal(Number(row.score), 10);
  assert.equal(row.source, "phone");
  await request("tester", path, { ...data, source: "portal" }, 404);
});
test("board ACL, version conflict and drilldown", async () => {
  const widget = {
    dataset: "surveys",
    group: "source",
    metric: "points",
    chart: "bar",
    wide: true,
  };
  const b = await request("admin", "boards", {
    name: prefix,
    widgets: [widget],
    team: null,
    person: null,
    editable: false,
  });
  await request("tester", "boards", undefined, 403);
  await request("admin", "boards", b);
  await request("admin", "boards", b, 404);
  const rows = await request("admin", "boards/query", { widget });
  assert.equal(rows.find((r) => r.label === "phone").value, 10);
  assert.ok(
    (await request("admin", "boards/query", { widget, label: "phone" })).length,
  );
  for (const [dataset, group, metric] of [
    ["knowledge", "article", "count"],
    ["tickets", "age", "late"],
    ["calls", "direction", "duration"],
  ])
    await request("admin", "boards/query", {
      widget: { ...widget, dataset, group, metric },
    });
  await request("admin", "boards/" + b.id, undefined, 200, "DELETE");
});
import { sign } from "../dist/channels/bridge.js";
import { decode } from "../dist/channels/mailbox.js";
import { HttpBridge, Kavenegar } from "../dist/channels/providers.js";
test("widget requires matching origin and private token, isolates notes and blocks", async () => {
  const origin = "https://desk.example.org";
  const { settings } = await request("admin", "integrations");
  await request("admin", "integrations", {
    ...settings,
    origins: [origin, "https://other.example.org"],
    pbx: true,
    messenger: true,
  });
  const widget = (action, data, site = origin) =>
    fetch(base + "widget/" + action, {
      method: "POST",
      headers: { origin: site, "content-type": "application/json" },
      body: JSON.stringify(data),
    });
  assert.equal(
    (await widget("start", { body: "hello" }, "https://unknown.example.org"))
      .status,
    403,
  );
  const start = await widget("start", { body: "hello", email: email("admin") });
  assert.equal(start.status, 201);
  const { token, ticket } = await start.json();
  assert.equal(
    (await widget("read", { token }, "https://other.example.org")).status,
    404,
  );
  await db.query(
    "insert into messages(ticket,body,author,internal) select id,'secret',owner,true from tickets where id=$1",
    [ticket],
  );
  assert.equal(
    (await (await widget("read", { token })).json()).messages.length,
    1,
  );
  await request("admin", "chats", { ticket, action: "block" });
  assert.equal((await widget("send", { token, body: "test" })).status, 404);
});
test("signed bridge events are idempotent and messenger threads continue", async () => {
  const post = async (kind, data, secret = prefix) => {
    const stamp = String(Math.floor(Date.now() / 1000));
    return fetch(base + "hooks/bridge/" + kind, {
      method: "POST",
      headers: {
        "x-signature": sign(secret, stamp, data),
        "x-time": stamp,
        "content-type": "application/json",
      },
      body: JSON.stringify(data),
    });
  };
  const call = { id: prefix, from: "+989121112222", to: "+989121112223" };
  assert.equal((await post("pbx", call, "wrong")).status, 401);
  const first = await (await post("pbx", call)).json();
  assert.ok(first.ticket);
  assert.equal(
    (await (await post("pbx", { ...call, duration: 50 })).json()).ticket,
    first.ticket,
  );
  const msg = { id: prefix, from: "visitor", body: "hello" };
  const a = await (await post("messenger", msg)).json();
  assert.ok(a.ticket);
  assert.equal(
    (await (await post("messenger", { ...msg, id: randomUUID() })).json())
      .ticket,
    a.ticket,
  );
});
test("MIME parsing and outbound bridges use local fakes", async () => {
  const parsed = await decode(
    Buffer.from(
      "From: user@example.org\r\nSubject: Help\r\nContent-Type: text/html\r\n\r\n<p>Hi</p>",
    ),
    "TEST",
  );
  assert.equal(parsed.mail.body, "Hi");
  process.env.PBX_SECRET = prefix;
  process.env.PBX_URL = "https://example.org/call";
  await new HttpBridge(async (url, opts) => {
    assert.equal(
      opts.headers["x-signature"],
      sign(prefix, opts.headers["x-time"], JSON.parse(opts.body)),
    );
    return new Response();
  }).send({ id: "42", kind: "pbx", payload: { to: "+989121112222" } });
  process.env.KAVENEGAR_KEY = prefix;
  const k = new Kavenegar(new ChannelsRepository(testDatabase(db)), async () =>
    Response.json({
      return: { status: 200 },
      entries: [{ messageid: 7, status: 10 }],
    }),
  );
  assert.equal((await k.request("status", {}))[0].status, 10);
});
import { Subscription } from "../dist/channels/providers.js";
import { Directory } from "../dist/accounts/directory.js";
test("scoped API keys are hashed, audited and immediately revocable", async () => {
  const { token } = await request("admin", "control/key", {
    name: "Reports client",
    scopes: ["tickets"],
  });
  const read = (path) =>
    fetch(base + "v1/" + path, {
      headers: { authorization: "Bearer " + token },
    });
  assert.equal((await read("tickets")).status, 200);
  assert.equal((await read("messages")).status, 403);
  const key = (await db.query("select * from api_keys limit 1")).rows[0];
  assert.notEqual(token, key.digest);
  assert.ok(key.last_used);
  await request("admin", "control/revoke", { id: key.id });
  assert.equal((await read("tickets")).status, 401);
  await request("tester", "audit", undefined, 403);
  const events = (await request("admin", "audit")).map((e) => e.event);
  for (const name of [
    "login.success",
    "settings.key",
    "settings.revoke",
    "integration.auth_failure",
    "permission.change",
  ])
    assert.ok(events.includes(name), name);
});
test("company boundary overrides assignments, watcher status and reports", async () => {
  const agent = await request("agent", "me");
  const { id } = await request("tester", "tickets", input);
  const company = (
    await db.query(
      "select company from users join tickets on owner=users.id where tickets.id=$1",
      [id],
    )
  ).rows[0].company;
  const { id: other } = await request("admin", "organization/companies", {
    name: randomUUID(),
  });
  const profile = (
    await request("admin", "control/role", {
      name: "Scoped",
      permissions: ["tickets", "reports", "surveys"],
    })
  ).id;
  const change = (companies) =>
    request("admin", "control/scope", {
      person: agent.id,
      teams: [],
      companies,
      personal: true,
      managed: false,
      profile,
      unit: null,
      active: true,
    });
  await db.query("update tickets set agent=$1 where id=$2", [agent.id, id]);
  await db.query("insert into watchers values($1,$2) on conflict do nothing", [
    id,
    agent.id,
  ]);
  await change([other]);
  await request("agent", "tickets/" + id, undefined, 404);
  await request("agent", "collaboration/" + id, undefined, 404);
  assert.equal((await request("agent", "tickets/queue")).items.length, 0);
  assert.equal((await request("agent", "reports/dashboard")).total, 0);
  await change([company]);
  assert.equal((await request("agent", "tickets/" + id)).ticket.id, id);
  await request("agent", "tickets/queue?attachment=yes");
  await db.query("delete from access_rules where person=$1", [agent.id]);
});
test("signed subscription fails closed then retries with stable ID", async () => {
  const host = "https://delivery.example.org";
  process.env.HOOK_ORIGINS = host;
  process.env.HOOK_LOCAL = prefix;
  const { id } = await request("admin", "control/hook", {
    name: "Local",
    alias: "LOCAL",
    url: host + "/receiver",
    enabled: true,
    events: ["created"],
  });
  const { id: ticket } = await request("tester", "tickets", input);
  const job = (
    await db.query(
      "select * from outbox where kind='webhook' and payload->>'ticket'=$1",
      [String(ticket)],
    )
  ).rows[0];
  assert.equal(job.payload.endpoint, id);
  let attempts = 0;
  const delivery = new Subscription(
    new ChannelsRepository(testDatabase(db)),
    async (url, r) => {
      const data = JSON.parse(r.body);
      assert.equal(data.id, job.id);
      assert.equal(
        sign(prefix, r.headers["x-time"], data),
        r.headers["x-signature"],
      );
      assert.equal(data.body, undefined);
      return new Response(null, { status: ++attempts === 1 ? 503 : 204 });
    },
  );
  await assert.rejects(delivery.send(job));
  await delivery.send(job);
  assert.equal(attempts, 2);
});
test("directory sync maps contacts without granting staff rights", async () => {
  const mail = email("ldap"),
    dn = "cn=agent,dc=example";
  Object.assign(process.env, {
    LDAP_BASE: "dc=example",
    LDAP_BIND_DN: "service",
    LDAP_BIND_PASSWORD: prefix,
  });
  const directory = new Directory(() => ({
    async bind(name, p) {
      if (![dn, "service"].includes(name) || p !== prefix) throw Error();
    },
    async unbind() {},
    async search() {
      return { searchEntries: [{ dn, mail, displayName: "Directory agent" }] };
    },
  }));
  const repo = new GovernanceRepository(testDatabase(db));
  assert.equal((await directory.sync(repo)).synced, 1);
  assert.ok(await directory.verify(dn, prefix));
  assert.equal(await directory.verify(dn, "bad"), false);
  assert.deepEqual(
    (await db.query("select permissions from users where email=$1", [mail]))
      .rows[0].permissions,
    [],
  );
});
test("conditional, typed and shared fields enforce view, edit, upload and print scope", async () => {
  const category = prefix + "-advanced";
  await request("admin", "services", { category, description: "advanced" });
  const add = async (name, kind, config = {}) =>
    (
      await request("admin", "organization/fields", {
        name,
        kind,
        category,
        ...config,
      })
    ).id;
  const parent = await add("Option", "select", {
      options: ["yes", "no"],
      preset: "no",
    }),
    child = await add("Reason", "text", {
      logic: { field: parent, action: "show", value: "yes" },
      required: true,
    }),
    multi = await add("Options", "multi", { options: ["aa", "bb"] }),
    file = await add("Upload", "file"),
    date = await add("Date", "date"),
    secret = await add("Private", "text", { viewers: ["admin"] });
  const path = "tickets";
  const create = (answers, status = 400, uploads = {}) =>
    request("tester", path, { ...input, category, answers, uploads }, status);
  await create({ [parent]: "yes" });
  await create({ [parent]: "no", [child]: "not displayed" });
  await create({ [secret]: "blocked" });
  await create({ [multi]: '["invalid"]' });
  await create({ [date]: "2025-02-29" });
  const { id } = await create(
    { [parent]: "yes", [child]: "visible", [multi]: '["aa","bb"]' },
    201,
    { [file]: { name: "doc.txt", data: "YWJj" } },
  );
  assert.equal(await request("tester", "field-file/" + id + "/" + file), "abc");
  await request("other", "field-file/" + id + "/" + file, undefined, 404);
  await request("admin", "layout/print", {
    fields: [child, secret],
    attributes: ["created"],
  });
  await db.query(
    "insert into messages(ticket,author,internal,body) select id,owner,true,'secret' from tickets where id=$1",
    [id],
  );
  const printed = await request("tester", "print/" + id);
  assert.equal(printed.answers[0].answer, "visible");
  assert.ok(!printed.messages.some((m) => m.body === "secret"));
  await request("admin", "layout/form", {
    category,
    roles: ["admin"],
    companies: [],
  });
  await create({});
  assert.ok(
    !(await request("tester", "services")).some((s) => s.category === category),
  );
});
test("module records, menu and agenda enforce permissions", async () => {
  const { id } = await request("admin", "modules", {
    name: prefix,
    fields: ["asset"],
    readers: ["admin"],
    writers: ["admin"],
  });
  await request("admin", "records/" + id, {
    content: { asset: "terminal" },
    ticket: null,
    company: null,
  });
  assert.equal(
    (await request("admin", "records/" + id))[0].content.asset,
    "terminal",
  );
  await request("tester", "records/" + id, undefined, 403);
  await request("admin", "layout/menu", {
    section: 3,
    role: "admin",
    label: "Metrics",
    hidden: false,
    position: 1,
  });
  assert.equal((await request("admin", "layout")).menu[0].label, "Metrics");
  assert.ok((await request("admin", "agenda")).events.length);
});
import { Sso } from "../dist/accounts/sso.js";
import { AccountsRepository } from "../dist/accounts/accounts.repository.js";
test("OIDC uses the linked agent and consumes the challenge once", async () => {
  process.env.OIDC_ISSUER = "https://issuer.example.org";
  process.env.PUBLIC_URL = "https://desk.example.org";
  const person = (await request("agent", "me")).id;
  const subject = randomUUID();
  await db.query("insert into oidc_links values($1,$2,$3)", [
    person,
    process.env.OIDC_ISSUER,
    subject,
  ]);
  const repo = new AccountsRepository(testDatabase(db));
  let state;
  const provider = {
    authorization: async (url, s) => {
      state = s;
      return "https://issuer.example.org/auth";
    },
    exchange: async (url, c) => {
      assert.equal(c.state, state);
      assert.ok(c.nonce && c.verifier);
      return subject;
    },
  };
  const sso = new Sso(repo, provider);
  const cookies = {},
    res = {
      cookie(k, v) {
        cookies[k] = v;
      },
      clearCookie() {},
      redirect(url) {
        return url;
      },
    };
  assert.equal(await sso.begin(res), "https://issuer.example.org/auth");
  const req = {
    cookies,
    ip: "127.0.0.1",
    originalUrl: "/sso/callback?state=" + state,
  };
  assert.equal(await sso.finish(req, res), "/");
  assert.equal(cookies.sid.length, 64);
  await assert.rejects(sso.finish(req, res));
});
test("attachment policies, operator audit and personal permissions", async () => {
  const policy = (await request("admin", "control")).policy;
  assert.deepEqual((await request("tester", "me")).permissions, []);
  const { id } = await request("tester", "tickets", input);
  try {
    await request("admin", "control/policy", {
      ...policy,
      extensions: ["txt"],
      mime: ["text/plain"],
    });
    const path = "tickets/" + id + "/messages";
    await request(
      "tester",
      path,
      { body: "text", file: { name: "doc.zip", data: "YWJj" } },
      403,
    );
    await request("tester", path, {
      body: "text",
      file: { name: "doc.txt", data: "YWJj" },
    });
  } finally {
    await request("admin", "control/policy", policy);
  }
});
