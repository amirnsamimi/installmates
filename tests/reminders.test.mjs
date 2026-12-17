import test from "node:test";
import assert from "node:assert/strict";
import { hasDue, validEndpoint } from "../core/push.mjs";
const plan = { body: JSON.stringify({id:"a", first:"1405/09/25", count:2, interval:1}) };
test("only unpaid installments due on the selected Persian day trigger reminders", () => {
  assert.equal(hasDue([plan], [], "1405/10/25"), true);
  assert.equal(hasDue([plan], [{plan:"a",idx:1}], "1405/10/25"), false);
  assert.equal(hasDue([plan], [], "1405/10/26"), false);
});
test("push subscriptions require an HTTPS browser push service", () => {
  assert.ok(validEndpoint("https://fcm.googleapis.com/fcm/send/example"));
  for (const url of ["https://example.com/push","http://web.push.apple.com/example","https://fcm.googleapis.com.evil.example/test"])
    assert.equal(validEndpoint(url), false);
});
