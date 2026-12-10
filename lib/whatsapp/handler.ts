import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { handleBotMessage } from "@/lib/whatsapp/bot";
import { sendWhatsApp } from "@/lib/whatsapp/client";
import type { Inbound } from "@/lib/whatsapp/inbound";
import { toNationalNumber } from "@/lib/whatsapp/phone";
import { OPT_IN_WORDS, OPT_OUT_WORDS } from "@/lib/whatsapp/opt-words";
import { recordInbound } from "@/lib/whatsapp/sessions";

// Matches both bot customers (by WhatsApp number) and website customers (by mobile number).
function profileFilter(message: Inbound): string {
  const filters = [`whatsapp_phone.eq.${message.from}`];
  const national = toNationalNumber(message.from);
  if (national) filters.push(`phone.eq.${national}`);
  return filters.join(",");
}

// Handles one person asking us to stop sending WhatsApp updates.
async function handleOptOut(message: Inbound): Promise<void> {
  const admin = createAdminClient();
  await admin.from("profiles").update({ whatsapp_opt_in: false }).or(profileFilter(message));

  await sendWhatsApp(message.from, {
    type: "text",
    body: "Done. You won't get order updates on WhatsApp any more. You can still check your orders on the website.",
  });
}

// BUG-015: the only way back in for a bot-only customer (their website login is a throwaway,
// undeliverable address) — without this, STOP is permanent.
async function handleOptIn(message: Inbound, confirm: boolean): Promise<void> {
  const admin = createAdminClient();
  await admin.from("profiles").update({ whatsapp_opt_in: true }).or(profileFilter(message));

  if (confirm) {
    await sendWhatsApp(message.from, {
      type: "text",
      body: "You're back on! You'll get order updates on WhatsApp again.",
    });
  }
}

// Processes messages received from WhatsApp. Runs after the webhook has already answered
// "200 OK", so slow work here can never make WhatsApp retry. Never throws.
export async function processInbound(messages: Inbound[]): Promise<void> {
  const admin = createAdminClient();

  for (const message of messages) {
    try {
      // WhatsApp sometimes delivers the same message twice: handle each id once.
      const { error } = await admin.from("whatsapp_processed").insert({ message_id: message.id });
      if (error) {
        if (error.code === "23505") continue; // already handled
        console.error("[whatsapp] Could not mark message handled:", error.message);
        continue;
      }

      await recordInbound(message.from);

      const typed = message.kind === "text" ? (message.text ?? "").trim().toLowerCase() : "";
      if (OPT_OUT_WORDS.includes(typed)) {
        await handleOptOut(message);
        continue;
      }
      if (OPT_IN_WORDS.includes(typed)) {
        await handleOptIn(message, true);
        continue;
      }
      // "start" re-opts someone in too, but silently — the bot's own greeting below is
      // reply enough, and it still has to run so "start" keeps showing the restaurant list.
      if (typed === "start") await handleOptIn(message, false);
      await handleBotMessage(message);
    } catch (error) {
      console.error("[whatsapp] Could not process a message:", error instanceof Error ? error.message : error);
    }
  }

  // Housekeeping: forget message ids older than a week.
  await admin
    .from("whatsapp_processed")
    .delete()
    .lt("created_at", new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString());
}
