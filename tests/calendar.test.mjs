import test from "node:test";
import assert from "node:assert/strict";
import { due, key, greg, length } from "../public/calendar.js";
test("12 Shamsi monthly payments stay on day 25 across Nowruz", () => {
  const plan = { first: "1403/11/25", interval: 1 };
  const dates = Array.from({ length: 12 }, (_, i) => key(due(plan, i)));
  assert.equal(dates[11], "1404/10/25");
  assert.ok(dates.every((s) => s.endsWith("/25")));
});
test("leap Esfand, month-end clamp, next anchored date and Gregorian equivalents", () => {
  assert.equal(length(1403, 12), 30);
  assert.equal(length(1404, 12), 29);
  const plan = { first: "1403/06/31", interval: 6 };
  assert.equal(key(due(plan, 1)), "1403/12/30");
  assert.equal(key(due(plan, 2)), "1404/06/31");
  assert.equal(greg([1404, 1, 1]), "2025-03-21");
  assert.equal(greg([1403, 12, 30]), "2025-03-20");
});
