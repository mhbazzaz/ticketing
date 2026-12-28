import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
  throw Error("Use a dedicated _test database");
const email = randomUUID() + "@example.org",
  password = randomUUID(),
  base = "http://127.0.0.1:4111/";
const server = spawn(process.execPath, ["dist/main.js"], {
  env: {
    ...process.env,
    DATABASE_URL: url,
    PORT: "4111",
    ADMIN_PASSWORD: "",
    DEMO_PASSWORD: "",
    OUTBOX_ENABLED: "false",
  },
  stdio: ["ignore", "ignore", "inherit"],
});
let cookie = "";
async function request(path, data) {
  const r = await fetch(base + path, {
    method: data ? "POST" : "GET",
    headers: { "content-type": "application/json", "x-desk": "1", cookie },
    body: JSON.stringify(data),
  });
  if (!r.ok) throw Error(path + " " + r.status);
  if (r.headers.has("set-cookie"))
    cookie = r.headers.get("set-cookie").split(";")[0];
  return r.json();
}
async function benchmark(name, total, parallel, fn) {
  let next = 0;
  const times = [],
    start = performance.now();
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      while (true) {
        const n = next++;
        if (n >= total) return;
        const at = performance.now();
        await fn(n);
        times.push(performance.now() - at);
      }
    }),
  );
  times.sort((a, b) => a - b);
  const quantile = (q) => Math.round(times[Math.ceil(total * q) - 1]);
  console.log(
    JSON.stringify({
      name,
      total,
      parallel,
      rps: Math.round((total * 1000) / (performance.now() - start)),
      p50: quantile(0.5),
      p95: quantile(0.95),
      p99: quantile(0.99),
    }),
  );
  assert.equal(times.length, total);
  assert.ok(quantile(0.95) < Number(process.env.LOAD_P95_MS || 3000));
}
try {
  for (let i = 0; i < 120; i++) {
    if (await fetch(base + "me").catch(() => null)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  await request("register", { email, password, name: "Load user" });
  await request("login", { email, password });
  const keys = [];
  await benchmark("create", 120, 12, async (i) =>
    keys.push(
      (
        await request("tickets", {
          subject: "load " + i,
          category: "سایر",
          body: "sample",
          priority: "normal",
          channel: "chat",
        })
      ).id,
    ),
  );
  assert.equal(new Set(keys).size, 120);
  await benchmark("paged queue", 250, 12, async () =>
    assert.equal((await request("tickets/queue")).items.length, 50),
  );
  await benchmark("queue", 250, 12, async () =>
    assert.equal((await request("tickets")).length, 120),
  );
  await benchmark("thread", 400, 20, async (i) =>
    assert.equal(
      (await request("tickets/" + keys[i % 120])).messages.length,
      1,
    ),
  );
  await benchmark("concurrent replies", 100, 10, (i) =>
    request("tickets/" + keys[0] + "/messages", { body: "message " + i }),
  );
  const path = "tickets/" + keys[0];
  const full = await request(path);
  assert.equal(full.messages.length, 101);
  const latest = await request(path + "?take=50");
  const previous = await request(path + "?take=50&before=" + latest.before);
  const first = await request(path + "?take=50&before=" + previous.before);
  assert.equal(first.before, null);
  assert.deepEqual(
    [...first.messages, ...previous.messages, ...latest.messages],
    full.messages,
  );
} finally {
  server.kill();
}
