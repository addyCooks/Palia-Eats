// BUG-014: nudge toward prices a cash-only business can actually collect exactly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isRoundCashAmount } from "../lib/validation/menu.ts";

test("isRoundCashAmount: round rupee or 50-paise steps only", () => {
  assert.equal(isRoundCashAmount(199), true);
  assert.equal(isRoundCashAmount(99.5), true);
  assert.equal(isRoundCashAmount(0), true);
  assert.equal(isRoundCashAmount(90.99), false);
  assert.equal(isRoundCashAmount(10.25), false);
  assert.equal(isRoundCashAmount(329.5), true);
});
