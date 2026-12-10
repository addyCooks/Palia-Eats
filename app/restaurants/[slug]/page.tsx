import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFavouriteState } from "@/lib/queries/favourites";
import { getActiveRestaurants, getPublicMenu, getRestaurantBySlug } from "@/lib/queries/public";
import { getReminderState } from "@/lib/queries/reminders";
import { getMyLoyaltyProgress } from "@/lib/queries/account";
import { getRestaurantStatus } from "@/lib/utils/hours";
import { LiveUpdates } from "@/components/LiveUpdates";
import { FunnelBeacon } from "@/components/analytics/FunnelBeacon";
import { JsonLd } from "@/components/seo/JsonLd";
import { restaurantJsonLd } from "@/lib/seo/jsonld";
import { publicRating } from "@/lib/utils/rating";
import { restaurantUrl } from "@/lib/utils/site";
import { ClosedScreen } from "@/components/restaurant/ClosedScreen";
import { Storefront } from "@/components/storefronts/Storefront";

export async function generateMetadata({
  params,
}: PageProps<"/restaurants/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const restaurant = await getRestaurantBySlug(slug);
  if (!restaurant) return { title: "Restaurant not found" };

  const description =
    restaurant.tagline ?? restaurant.description ?? `Order online from ${restaurant.name}.`;

  // The share picture comes from opengraph-image.tsx next to this file.
  return {
    title: restaurant.name,
    description,
    alternates: { canonical: `/restaurants/${restaurant.slug}` },
    openGraph: { title: restaurant.name, description, type: "website", url: `/restaurants/${restaurant.slug}` },
    twitter: { card: "summary_large_image", title: restaurant.name, description },
  };
}

export default async function RestaurantPage({ params, searchParams }: PageProps<"/restaurants/[slug]">) {
  const { slug } = await params;
  const { menu } = await searchParams;

  const restaurant = await getRestaurantBySlug(slug);
  if (!restaurant) notFound();

  // Only an admin can ever reach a hidden (is_active = false) restaurant here (see
  // getRestaurantBySlug). Say so plainly: a real customer can never see this page, and
  // place_order_core blocks ordering from it regardless, so there is nothing to click here.
  const hiddenPreview = !restaurant.is_active && (
    <p
      role="status"
      className="bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-900 dark:bg-amber-900 dark:text-amber-100"
    >
      Admin preview — hidden from customers, ordering is off.
    </p>
  );

  // Not taking orders: the closed screen first (v2 8f), unless they chose to see the menu.
  const status = getRestaurantStatus(restaurant);
  if (!status.canOrder && menu !== "1") {
    const [others, reminder] = await Promise.all([getActiveRestaurants(), getReminderState(restaurant.id)]);
    const openElsewhere = others.filter(
      (other) => other.id !== restaurant.id && getRestaurantStatus(other).canOrder,
    ).length;
    return (
      <>
        {hiddenPreview}
        <FunnelBeacon event="restaurant_view" />
        <JsonLd data={restaurantJsonLd({ url: restaurantUrl(restaurant.slug), restaurant, rating: publicRating(restaurant) })} />
        {/* Opens the menu by itself when the restaurant switches orders back on */}
        <LiveUpdates tables={[{ table: "restaurants", filter: `id=eq.${restaurant.id}` }]} />
        <ClosedScreen restaurant={restaurant} status={status} openElsewhere={openElsewhere} reminder={reminder} />
      </>
    );
  }

  const [{ categories, items }, favourites, loyalty] = await Promise.all([
    getPublicMenu(restaurant.id),
    getFavouriteState(restaurant.id),
    restaurant.loyalty_enabled ? getMyLoyaltyProgress(restaurant.id) : Promise.resolve(null),
  ]);

  return (
    <>
      {hiddenPreview}
      <FunnelBeacon event="restaurant_view" />
      <JsonLd
        data={restaurantJsonLd({
          url: restaurantUrl(restaurant.slug),
          restaurant,
          rating: publicRating(restaurant),
          categories,
          dishes: items,
        })}
      />
      {/* Instant updates for EVERY storefront design: when the restaurant opens, closes
          or marks a dish sold out, this page changes immediately. */}
      <LiveUpdates
        tables={[
          { table: "restaurants", filter: `id=eq.${restaurant.id}` },
          { table: "menu_items", filter: `restaurant_id=eq.${restaurant.id}` },
        ]}
      />
      <Storefront restaurant={restaurant} categories={categories} items={items} favourites={favourites} loyalty={loyalty} />
    </>
  );
}
