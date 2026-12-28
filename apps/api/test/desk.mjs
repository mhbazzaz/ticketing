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
test("knowledge publishing and logout", async () => {
  const a = { title: prefix, category: "help", body: "steps" };
  await request("client", "articles", a, 403);
  const article = await request("agent", "articles", a);
  assert.ok(
    (await request("client", "articles")).find((x) => x.id === article.id),
  );
  await request("admin", "articles/" + article.id, undefined, 200, "DELETE");
  const old = cookies.client;
  await request("client", "logout", {});
  cookies.client = old;
  await request("client", "me", undefined, 401);
});
