// CI only. Run against a fresh disposable local stack with Mailpit.
import assert from "node:assert/strict";
const base = "http://127.0.0.1:3000";
assert.ok((await fetch(base)).ok);
const email = process.env.ADMIN_EMAIL;
const post = (path, data) =>
  fetch(base + "/api/" + path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-desk": "1" },
    body: JSON.stringify(data),
  });
const login = await post("login", {
  email,
  password: process.env.ADMIN_PASSWORD,
});
assert.equal(login.status, 201);
const cookie = login.headers.get("set-cookie").split(";")[0];
const response = await fetch(base + "/api/tickets/queue", {
  headers: { cookie },
});
assert.equal(response.status, 200);
assert.deepEqual((await response.json()).items, []);
assert.equal((await post("forgot", { email })).status, 201);
for (let n = 0; n < 30; n++) {
  const r = await fetch("http://127.0.0.1:8025/api/v1/messages");
  if (r.ok && (await r.json()).total > 0) {
    console.log("Web proxy, login, database, worker and local mail passed");
    process.exit(0);
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
throw Error("Local mail did not arrive");
