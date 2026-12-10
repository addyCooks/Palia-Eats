import { createClient } from "@/lib/supabase/server";
import type { Address } from "@/types/app";

// Row Level Security makes sure these only ever return the logged-in user's own addresses.

export async function getMyAddresses(): Promise<Address[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_addresses")
    .select("*")
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Could not load addresses: ${error.message}`);
  return (data ?? []) as Address[];
}

export async function getMyAddress(id: string): Promise<Address | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_addresses")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`Could not load address: ${error.message}`);
  return data as Address | null;
}

export type ReferralInfo = { referralCode: string; creditBalance: number };

// A customer's own invite code and spare credit. referral_code/credit_balance are never
// client-writable (see migration 0021), so this is read-only by construction.
export async function getMyReferralInfo(): Promise<ReferralInfo | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("referral_code, credit_balance")
    .single();

  if (error) throw new Error(`Could not load referral info: ${error.message}`);
  if (!data?.referral_code) return null;
  return { referralCode: data.referral_code, creditBalance: Number(data.credit_balance) };
}

export type LoyaltyProgress = { ordersRequired: number; rewardText: string; progress: number };

// A customer's own progress toward a restaurant's optional loyalty reward. Null when the
// restaurant doesn't run one, or the visitor isn't logged in (the storefront is public).
export async function getMyLoyaltyProgress(restaurantId: string): Promise<LoyaltyProgress | null> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const { data: row, error } = await supabase
    .rpc("my_loyalty_progress", { p_restaurant_id: restaurantId })
    .single();
  const data = row as { enabled: boolean; orders_required: number; reward_text: string | null; progress: number } | null;
  if (error || !data || !data.enabled) return null;
  return {
    ordersRequired: data.orders_required,
    rewardText: data.reward_text ?? "",
    progress: Number(data.progress),
  };
}
