import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const endpoint = new URL(
  "/api/ledger",
  process.env.APP_URL || "http://127.0.0.1:3000",
);
const email = randomUUID() + "@example.invalid",
  password = randomUUID();
async function post(body, cookie) {
  const r = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
  return {
    status: r.status,
    data: await r.json(),
    cookie: r.headers.get("set-cookie")?.split(";")[0],
  };
}
const account = await post({ action: "register", email, password });
assert.equal(account.status, 200);
const owner = account.data.id;
const plan = {
  id: randomUUID(),
  amount: "8000000",
  title: "آزمون اقساط",
  first: "1405/09/25",
  count: 12,
  interval: 1,
};
for (let i = 0; i < 2; i++) {
  assert.equal(
    (await post({ action: "create", owner, plan }, account.cookie)).status,
    200,
  );
  assert.equal(
    (
      await post(
        { action: "pay", owner, planId: plan.id, index: 0 },
        account.cookie,
      )
    ).status,
    200,
  );
}
assert.equal((await post({ action: "logout" }, account.cookie)).status, 200);
assert.equal(
  (await post({ action: "read", owner }, account.cookie)).status,
  401,
);
const login = await post({ action: "login", email, password });
assert.equal(login.status, 200);
const { data } = await post({ action: "read", owner }, login.cookie);
assert.deepEqual(data.plans, [plan]);
assert.deepEqual(data.paid, [plan.id + ":0"]);
const other = await post({
  action: "register",
  email: "other-" + email,
  password,
});
assert.equal((await post({ action: "read", owner }, other.cookie)).status, 401);
assert.deepEqual(
  (await post({ action: "read", owner: other.data.id }, other.cookie)).data,
  { plans: [], paid: [] },
);
console.log(
  "PASS HTTP + PostgreSQL: signup, login, plan creation, payment, retry deduplication, logout, session revocation and account isolation.",
);
