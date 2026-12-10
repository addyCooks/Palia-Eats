"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPanelRestaurant } from "@/lib/panel/session";
import { isUuid } from "@/lib/validation/menu";
import { handleOrderEvent } from "@/lib/orders/events";
import { MAX_REASON_LENGTH } from "@/lib/orders/cancel-reasons";
import { parseClosedDays } from "@/lib/validation/restaurant";
import { emailRestaurantReady } from "@/lib/email/application-emails";

export type PanelActionResult = { error?: string };

const SESSION_EXPIRED = "Your session has expired. Please open the link from your email again.";

// What the restaurant is allowed to set. The database checks the order of steps:
// placed -> cooking -> out for delivery -> delivered (or cancelled), plus ONE step back to
// undo a mistaken tap ("pending" = back to New).
const SETTABLE_STATUSES = ["pending", "preparing", "out_for_delivery", "delivered", "cancelled"] as const;
type SettableStatus = (typeof SETTABLE_STATUSES)[number];

// Everything below runs with the service-role client (the restaurant has no account),
// so EVERY query is limited to the restaurant found from the signed panel link.

export async function setAcceptingOrders(accepting: boolean): Promise<PanelActionResult> {
  const restaurant = await getPanelRestaurant();
  if (!restaurant) return { error: SESSION_EXPIRED };

  const admin = createAdminClient();
  const { error } = await admin
    .from("restaurants")
    .update({ is_accepting_orders: Boolean(accepting) })
    .eq("id", restaurant.id);
  if (error) return { error: "Could not change this. Please try again." };

  revalidatePath("/panel", "layout");
  revalidatePath(`/restaurants/${restaurant.slug}`);
  revalidatePath("/");
  return {};
}

// The Monday "your week" email: the restaurant can switch it off (and on again).
export async function setWeeklySummary(enabled: boolean): Promise<PanelActionResult> {
  const restaurant = await getPanelRestaurant();
  if (!restaurant) return { error: SESSION_EXPIRED };

  const { error } = await createAdminClient()
    .from("restaurant_private")
    .update({ weekly_summary: Boolean(enabled) })
    .eq("restaurant_id", restaurant.id);
  if (error) return { error: "Could not change this. Please try again." };

  revalidatePath("/panel/settings");
  return {};
}

export async function updateOrderStatus(input: {
  orderId: string;
  status: string;
  reason?: string;
  // A step back to undo a mistaken tap: no emails (the customer already heard about it).
  undo?: boolean;
}): Promise<PanelActionResult> {
  const restaurant = await getPanelRestaurant();
  if (!restaurant) return { error: SESSION_EXPIRED };

  if (!isUuid(String(input?.orderId)) || !SETTABLE_STATUSES.includes(input.status as SettableStatus)) {
    return { error: "That change isn't allowed." };
  }

  const status = input.status as SettableStatus;
  const reason = status === "cancelled" ? String(input.reason ?? "").trim().slice(0, MAX_REASON_LENGTH) || null : null;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("orders")
    .update({ status, rejection_reason: reason, cancelled_by: status === "cancelled" ? "restaurant" : null })
    .eq("id", input.orderId)
    .eq("restaurant_id", restaurant.id)
    .select("id");

  if (error) {
    // Raised by the database rule that stops orders going backwards.
    if (error.message.includes("Invalid order status change")) {
      return { error: "This order has already moved on. The list has been refreshed." };
    }
    return { error: "Could not update the order. Please try again." };
  }
  if (!data?.length) return { error: "Order not found." };

  if (!input.undo) after(() => handleOrderEvent({ type: "status_changed", orderId: input.orderId, status }));
  revalidatePath("/panel");
  return {};
}

export async function setPanelItemAvailability(input: {
  itemId: string;
  available: boolean;
}): Promise<PanelActionResult> {
  const restaurant = await getPanelRestaurant();
  if (!restaurant) return { error: SESSION_EXPIRED };
  if (!isUuid(String(input?.itemId))) return { error: "Missing item." };

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("menu_items")
    .update({ is_available: Boolean(input.available) })
    .eq("id", input.itemId)
    .eq("restaurant_id", restaurant.id)
    .select("id");
  if (error || !data?.length) return { error: "Could not update the item." };

  revalidatePath("/panel/menu");
  revalidatePath(`/restaurants/${restaurant.slug}`);
  return {};
}

export type PanelHoursState = { error?: string; saved?: boolean } | undefined;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// The restaurant sets its own opening hours and days off. (Delivery fee and minimum
// order stay with PaliaEats.) Leave both times empty for "open all day".
export async function updatePanelHours(
  _prev: PanelHoursState,
  formData: FormData,
): Promise<PanelHoursState> {
  const restaurant = await getPanelRestaurant();
  if (!restaurant) return { error: SESSION_EXPIRED };

  const opening = String(formData.get("opening_time") ?? "").trim();
  const closing = String(formData.get("closing_time") ?? "").trim();
  if ((opening && !TIME_PATTERN.test(opening)) || (closing && !TIME_PATTERN.test(closing))) {
    return { error: "Please enter valid times." };
  }
  if (Boolean(opening) !== Boolean(closing)) {
    return { error: "Set both the opening and closing time, or leave both empty." };
  }
  if (opening && closing && opening === closing) {
    return { error: "Opening and closing time can't be the same. Leave both empty for open all day." };
  }

  const { error } = await createAdminClient()
    .from("restaurants")
    .update({
      opening_time: opening || null,
      closing_time: closing || null,
      closed_days: parseClosedDays(formData),
    })
    .eq("id", restaurant.id);
  if (error) return { error: "Could not save. Please try again." };

  revalidatePath("/panel", "layout");
  revalidatePath(`/restaurants/${restaurant.slug}`);
  revalidatePath("/");
  return { saved: true };
}

// A newly approved restaurant (still hidden while setting up) tells the admin its menu
// is ready to go on the website. The admin then makes it visible.
export async function panelReadyToGoLive(): Promise<PanelActionResult> {
  const restaurant = await getPanelRestaurant();
  if (!restaurant) return { error: SESSION_EXPIRED };
  if (!restaurant.setting_up) return {};

  const admin = createAdminClient();
  const { count } = await admin
    .from("menu_items")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restaurant.id);
  if (!count) return { error: "Add at least one dish to your menu first." };

  after(() => emailRestaurantReady({ id: restaurant.id, name: restaurant.name, dishes: count }));
  return {};
}

// Loyalty nudge: entirely the restaurant's own choice. Counting is automatic; honouring the
// reward (often "free item", not a fixed amount) stays a human call -- see redeemLoyaltyReward.
export async function setLoyaltySettings(input: {
  enabled: boolean;
  ordersRequired: number;
  rewardText: string;
}): Promise<PanelActionResult> {
  const restaurant = await getPanelRestaurant();
  if (!restaurant) return { error: SESSION_EXPIRED };

  const ordersRequired = Math.round(Number(input.ordersRequired));
  if (!Number.isFinite(ordersRequired) || ordersRequired < 1 || ordersRequired > 50) {
    return { error: "Choose a number of orders between 1 and 50." };
  }
  const rewardText = String(input.rewardText ?? "").trim().slice(0, 120);
  if (input.enabled && !rewardText) {
    return { error: "Say what the reward is, e.g. \"Free Gulab Jamun\"." };
  }

  const { error } = await createAdminClient()
    .from("restaurants")
    .update({
      loyalty_enabled: Boolean(input.enabled),
      loyalty_orders_required: ordersRequired,
      loyalty_reward_text: rewardText || null,
    })
    .eq("id", restaurant.id);
  if (error) return { error: "Could not save. Please try again." };

  revalidatePath("/panel/settings");
  revalidatePath(`/restaurants/${restaurant.slug}`);
  return {};
}

export type LoyaltyCustomer = { customerId: string; customerName: string; phone: string | null; progress: number };

// Everyone who has ordered here, with their progress since their last redemption.
export async function getLoyaltyProgress(): Promise<LoyaltyCustomer[]> {
  const restaurant = await getPanelRestaurant();
  if (!restaurant) return [];

  const { data } = await createAdminClient().rpc("list_loyalty_progress", { p_restaurant_id: restaurant.id });
  const rows = (data ?? []) as {
    customer_id: string;
    customer_name: string | null;
    phone: string | null;
    progress: number;
  }[];
  return rows
    .map((row) => ({
      customerId: row.customer_id,
      customerName: row.customer_name ?? "Customer",
      phone: row.phone,
      progress: Number(row.progress),
    }))
    .sort((a, b) => b.progress - a.progress);
}

// The restaurant has handed over the reward in person; this resets that customer's count.
export async function redeemLoyaltyReward(customerId: string): Promise<PanelActionResult> {
  const restaurant = await getPanelRestaurant();
  if (!restaurant) return { error: SESSION_EXPIRED };
  if (!isUuid(customerId)) return { error: "Could not find that customer." };

  const { error } = await createAdminClient()
    .from("loyalty_redemptions")
    .insert({ restaurant_id: restaurant.id, customer_id: customerId });
  if (error) return { error: "Could not save. Please try again." };

  revalidatePath("/panel/settings");
  return {};
}
