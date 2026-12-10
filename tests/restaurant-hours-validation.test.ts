// BUG-011: the admin restaurant form let opening_time and closing_time be set to the same
// value (and skipped format checks entirely), which is how Brown Pizza ended up with
// 10:00 == 10:00 and a nonsensical "10:00 AM – 10:00 AM" on its storefront.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRestaurantForm } from "../lib/validation/restaurant.ts";
import { hasHoursWindow } from "../lib/utils/hours.ts";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  data.set("name", "Test Kitchen");
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

test("admin restaurant form rejects bad opening/closing times", () => {
  assert.equal(parseRestaurantForm(form({})).ok, true);
  assert.equal(parseRestaurantForm(form({ opening_time: "10:00", closing_time: "22:00" })).ok, true);

  const sameTime = parseRestaurantForm(form({ opening_time: "10:00", closing_time: "10:00" }));
  assert.equal(sameTime.ok, false);

  const onlyOpening = parseRestaurantForm(form({ opening_time: "10:00" }));
  assert.equal(onlyOpening.ok, false);

  const badFormat = parseRestaurantForm(form({ opening_time: "25:00", closing_time: "22:00" }));
  assert.equal(badFormat.ok, false);
});

test("hasHoursWindow: equal times is open all day, not a real window", () => {
  assert.equal(hasHoursWindow({ opening_time: "10:00", closing_time: "10:00" }), false);
  assert.equal(hasHoursWindow({ opening_time: "10:00", closing_time: "22:00" }), true);
  assert.equal(hasHoursWindow({ opening_time: null, closing_time: null }), false);
  assert.equal(hasHoursWindow({ opening_time: "10:00", closing_time: null }), false);
});
