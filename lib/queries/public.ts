import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth/session";
import type { MenuCategory, MenuItem, Restaurant } from "@/types/app";

// Reads for the public website. Only restaurants marked visible (is_active) are returned to
// an ordinary visitor. An admin also sees hidden ones (e.g. a restaurant still "setting up", or
// a not-yet-public demo restaurant) here, in search, and on a restaurant's own page, so the
// admin can browse the site as it will look once everything is live — handy for a demo video
// or a screenshot. This never affects ordering: place_order_core re-checks is_active itself in
// the database, so a hidden restaurant still can't actually receive an order, no matter who
// viewed the page or what it showed them.
async function visibleToViewer() {
  const profile = await getProfile();
  return profile?.role === "admin";
}

export async function getActiveRestaurants(): Promise<Restaurant[]> {
  const supabase = await createClient();
  let query = supabase.from("restaurants").select("*");
  if (!(await visibleToViewer())) query = query.eq("is_active", true);
  const { data, error } = await query.order("name");

  if (error) throw new Error(`Could not load restaurants: ${error.message}`);
  return (data ?? []) as Restaurant[];
}

export type PublicDish = MenuItem & {
  restaurants: { name: string; slug: string; rating_avg: number | null; rating_count: number; theme: Restaurant["theme"] };
  menu_categories: { name: string } | null;
};

// Dishes for the home page and search: available dishes of visible restaurants.
// Without a search: bestsellers first. With one: dish names and descriptions that match.
export async function getPublicDishes({ search = "", limit = 8 }: { search?: string; limit?: number } = {}) {
  const supabase = await createClient();
  // Keep only characters that can't break the filter syntax.
  const q = search.replace(/[^\p{L}\p{N} '-]/gu, "").trim().slice(0, 40);

  let query = supabase
    .from("menu_items")
    .select("*, restaurants!inner(name, slug, rating_avg, rating_count, theme, is_active), menu_categories(name)")
    .eq("is_available", true)
    .order("is_bestseller", { ascending: false })
    .order("sort_order")
    .limit(limit);
  if (!(await visibleToViewer())) query = query.eq("restaurants.is_active", true);
  if (q) query = query.or(`name.ilike.*${q}*,description.ilike.*${q}*`);

  const { data, error } = await query;
  if (error) throw new Error(`Could not load dishes: ${error.message}`);
  return { dishes: (data ?? []) as PublicDish[], query: q };
}

export async function getRestaurantBySlug(slug: string): Promise<Restaurant | null> {
  const supabase = await createClient();
  let query = supabase.from("restaurants").select("*").eq("slug", slug);
  if (!(await visibleToViewer())) query = query.eq("is_active", true);
  const { data, error } = await query.maybeSingle();

  if (error) throw new Error(`Could not load restaurant: ${error.message}`);
  return data as Restaurant | null;
}

export async function getPublicMenu(restaurantId: string) {
  const supabase = await createClient();

  const [categories, items] = await Promise.all([
    supabase
      .from("menu_categories")
      .select("*")
      .eq("restaurant_id", restaurantId)
      .order("sort_order")
      .order("name"),
    supabase
      .from("menu_items")
      .select("*")
      .eq("restaurant_id", restaurantId)
      .order("sort_order")
      .order("name"),
  ]);

  if (categories.error) throw new Error(`Could not load menu: ${categories.error.message}`);
  if (items.error) throw new Error(`Could not load menu: ${items.error.message}`);

  return {
    categories: (categories.data ?? []) as MenuCategory[],
    items: (items.data ?? []) as MenuItem[],
  };
}
