// BUG-015: a customer who replies STOP must be able to get back in. The trap this test
// guards against: an opt-in word that is ALSO one of the bot's own greeting words (like
// "start") would silently swallow that command for every customer, not just ones re-opting
// in — "start" is deliberately handled separately in lib/whatsapp/handler.ts for this reason.
import assert from "node:assert/strict";
import { test } from "node:test";
import { GREETINGS, OPT_IN_WORDS, OPT_OUT_WORDS } from "../lib/whatsapp/opt-words.ts";

test("WhatsApp opt-in/opt-out words never collide with the bot's own commands", () => {
  assert.ok(GREETINGS.includes("start"), "this test assumes 'start' is a bot greeting");
  for (const word of OPT_IN_WORDS) {
    assert.ok(!GREETINGS.includes(word), `"${word}" collides with a bot greeting`);
  }
  for (const word of OPT_OUT_WORDS) {
    assert.ok(!GREETINGS.includes(word), `"${word}" collides with a bot greeting`);
  }
  for (const word of OPT_IN_WORDS) {
    assert.ok(!OPT_OUT_WORDS.includes(word), `"${word}" is both an opt-in and opt-out word`);
  }
});
