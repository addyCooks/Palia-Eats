"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getCurrentUser, getProfile } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { handleOrderEvent } from "@/lib/orders/events";
import { isUuid } from "@/lib/validation/menu";
import { REFRESH_CART_CODES, orderErrorMessage } from "@/lib/orders/errors";
import { getT } from "@/lib/i18n/server";

export type PlaceOrderInput = {
  restaurantId: string;
  items: { id: string; quantity: number; variant?: "full" | "half" }[];
  addressId: string;
  notes: string;
  expectedTotal: number;
  applyCredit?: boolean;
};

export type PlaceOrderResult =
  | { orderId: string }
  | { error: string; refreshCart?: boolean };

// Hands the order to the database function place_order(), which re-checks prices,
// availability, hours and totals. This file only validates the shape of the request.
export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const t = await getT();
  const profile = await getProfile();
  if (!profile) return { error: orderErrorMessage("not_authenticated", null, t) };

  const validItems =
    Array.isArray(input?.items) &&
    input.items.length > 0 &&
    input.items.length <= 50 &&
    input.items.every(
      (item) =>
        isUuid(String(item?.id)) &&
        Number.isInteger(item.quantity) &&
        item.quantity >= 1 &&
        item.quantity <= 20 &&
        (item.variant === undefined || item.variant === "full" || item.variant === "half"),
    );

  if (
    !validItems ||
    !isUuid(String(input.restaurantId)) ||
    !isUuid(String(input.addressId)) ||
    typeof input.expectedTotal !== "number" ||
    !Number.isFinite(input.expectedTotal)
  ) {
    return { error: orderErrorMessage("invalid_items", null, t) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("place_order", {
    p_restaurant_id: input.restaurantId,
    p_items: input.items.map((item) => ({ id: item.id, quantity: item.quantity, variant: item.variant ?? "full" })),
    p_address_id: input.addressId,
    p_notes: String(input.notes ?? "").slice(0, 400) || null,
    p_expected_total: Math.round(input.expectedTotal * 100) / 100,
    p_apply_credit: Boolean(input.applyCredit),
  });

  if (error || !data) {
    return {
      error: orderErrorMessage(error?.message ?? "", error?.details, t),
      refreshCart: REFRESH_CART_CODES.includes(error?.message ?? ""),
    };
  }

  // Tell the restaurant (and confirm to the customer) AFTER the response is sent, so
  // email trouble can never slow down or break placing an order.
  const user = await getCurrentUser();
  const orderId = data as string;
  after(() => handleOrderEvent({ type: "placed", orderId, customerEmail: user?.email ?? null }));

  return { orderId };
}

// Lets a customer cancel their OWN order while it's still pending/accepted (before the
// kitchen starts cooking) — the cancel_order() database function (see
// supabase/migrations/0022_customer_order_cancel.sql) does the actual enforcement; this
// only validates the request shape and tells the restaurant right away.
export async function cancelMyOrder(orderId: string): Promise<{ error?: string }> {
  const t = await getT();
  const user = await getCurrentUser();
  if (!user) return { error: orderErrorMessage("not_authenticated", null, t) };
  if (!isUuid(String(orderId))) return { error: t("ord.cancel_error") };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_order", { p_order_id: orderId });

  if (error) return { error: orderErrorMessage(error.message, null, t) };

  after(() => handleOrderEvent({ type: "status_changed", orderId, status: "cancelled" }));
  revalidatePath(`/orders/${orderId}`);
  return {};
}
