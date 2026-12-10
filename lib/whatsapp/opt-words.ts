// The WhatsApp opt-out/opt-in keywords (BUG-015), split out as a dependency-free module so
// they can be checked against the bot's own command words in a plain test — accidentally
// adding one of those here would silently swallow a real bot command (see "start" in
// lib/whatsapp/handler.ts, which deliberately is NOT in OPT_IN_WORDS for this reason).

// The bot's own greeting words (lib/whatsapp/bot.ts) — any of these opens the restaurant
// list. Kept here, not just in bot.ts, so this file (and its test) can check against the
// real list without pulling in bot.ts's database/network imports.
export const GREETINGS = ["hi", "hii", "hello", "hey", "hola", "namaste", "start", "menu", "order", "restaurants", "0"];

export const OPT_OUT_WORDS = ["stop", "unsubscribe", "stop updates", "opt out", "optout"];

// "start" is deliberately not here: it's also the bot's own greeting, so re-opting in on
// "start" must never swallow that — it still has to show the restaurant list as always.
// These other words have no meaning to the bot otherwise, so we confirm and stop.
export const OPT_IN_WORDS = ["resume", "subscribe", "opt in", "optin"];
