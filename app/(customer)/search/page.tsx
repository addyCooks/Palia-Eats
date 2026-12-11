import type { Metadata } from "next";
import Link from "next/link";
import type { MessageKey } from "@/lib/i18n/messages";
import { getT } from "@/lib/i18n/server";
import { Search } from "lucide-react";
import { getActiveRestaurants, getPublicDishes } from "@/lib/queries/public";
import { activeFilterCount, matchesFilters, NO_FILTERS, parseFilters, priceBounds, searchHref, SORTS, type Sort } from "@/lib/search/filters";
import { rupees } from "@/lib/utils/format";
import { dishPhoto, restaurantCover } from "@/lib/utils/placeholder";
import { DishPlateCard } from "@/components/menu/DishPlateCard";
import { FiltersSheet } from "@/components/search/FiltersSheet";
import { RecentSearches, RememberSearch } from "@/components/search/RecentSearches";
import { Photo } from "@/components/ui/Photo";
import { ProblemScreen, problemActionClass } from "@/components/ui/ProblemScreen";
import { publicRating } from "@/lib/utils/rating";

// BUG-029: /search accepts many combinable query params with no canonical tag, so search
// engines could index countless near-duplicate, thin-content URL permutations instead of
// just the one page that matters here.
export async function generateMetadata({ searchParams }: PageProps<"/search">): Promise<Metadata> {
  const params = await searchParams;
  const raw = typeof params.q === "string" ? params.q.slice(0, 60) : "";
  const filtered = raw.length > 0 || activeFilterCount(parseFilters(params)) > 0;
  const t = await getT();
  return {
    title: t("nav.search"),
    description: t("search.meta_desc"),
    alternates: { canonical: "/search" },
    robots: filtered ? { index: false, follow: true } : undefined,
  };
}

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const t = await getT();
  const params = await searchParams;
  const raw = typeof params.q === "string" ? params.q.slice(0, 60) : "";
  const filters = parseFilters(params);
  const { sort } = filters;
  const filtering = activeFilterCount(filters) > 0;

  // Every matching dish (up to 200) is loaded, so the filters sheet can count them.
  const [{ dishes, query }, restaurants] = await Promise.all([
    getPublicDishes({ search: raw, limit: 200 }),
    getActiveRestaurants(),
  ]);

  // A dish's category is its own menu section (e.g. "Desserts"), not its restaurant's
  // cuisine tags — a cafe tagged "Desserts" still sells sandwiches. Options: most common first.
  const categoryCounts = new Map<string, number>();
  for (const dish of dishes) {
    const name = dish.menu_categories?.name;
    if (name) categoryCounts.set(name, (categoryCounts.get(name) ?? 0) + 1);
  }
  const categories = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
  const filterable = dishes.map((dish) => ({
    price: Number(dish.price),
    is_veg: dish.is_veg,
    contains_egg: dish.contains_egg,
    category: dish.menu_categories?.name ?? null,
  }));
  const matching = dishes.filter((_, i) => matchesFilters(filterable[i], filters));

  const needle = query.toLowerCase();
  const matchingRestaurantIds = new Set(matching.map((dish) => dish.restaurant_id));
  const matchingRestaurants = needle
    ? restaurants.filter(
        (r) =>
          (!filters.category.length || matchingRestaurantIds.has(r.id)) &&
          [r.name, r.tagline ?? "", r.area ?? "", ...r.cuisine_tags].some((text) => text.toLowerCase().includes(needle)),
      )
    : [];

  // No search and no filters: "Popular right now" shows the first dozen (bestsellers first).
  const browsing = !query && !filtering;
  const sorted = [...(browsing ? matching.slice(0, 12) : matching)].sort((a, b) => {
    // Restaurants with fewer than 5 ratings count as "not rated yet" here too.
    if (sort === "rating") return Number(publicRating(b.restaurants)?.avg ?? 0) - Number(publicRating(a.restaurants)?.avg ?? 0);
    if (sort === "fastest") return (a.prep_minutes ?? 999) - (b.prep_minutes ?? 999);
    if (sort === "price") return a.price - b.price;
    return 0;
  });

  const sortHref = (key: Sort) => searchHref(query, { ...filters, sort: key });

  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-5 px-4 pb-28 pt-6 sm:px-6 lg:px-12 lg:pb-12">
      <h1 className="sr-only">{t("nav.search")}</h1>
      <form action="/search" role="search">
        {/* A new search keeps the chosen filters */}
        {filters.sort !== "relevance" && <input type="hidden" name="sort" value={filters.sort} />}
        {filters.diet.length > 0 && <input type="hidden" name="diet" value={filters.diet.join(",")} />}
        {filters.category.length > 0 && <input type="hidden" name="category" value={filters.category.join(",")} />}
        {filters.min !== null && <input type="hidden" name="min" value={filters.min} />}
        {filters.max !== null && <input type="hidden" name="max" value={filters.max} />}
        <label className="flex h-[52px] items-center gap-3 rounded-[14px] border-2 border-brand bg-surface pl-4 pr-2 text-base lg:h-[60px] lg:border-0 lg:pl-5 lg:text-lg lg:shadow-[0_4px_14px_rgba(120,70,0,.06)]">
          <Search className="size-5 shrink-0" aria-hidden />
          <span className="sr-only">{t("home.search_sr")}</span>
          <input
            name="q"
            type="search"
            defaultValue={query}
            autoFocus={!query}
            placeholder={t("srch.placeholder")}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent font-medium outline-none placeholder:font-normal placeholder:text-stone-500"
          />
          {query && (
            <Link href="/search" className="hidden text-[13px] text-stone-500 hover:text-foreground sm:block">
              {t("home.clear")}
            </Link>
          )}
          <button
            type="submit"
            className="hidden h-11 rounded-[10px] bg-brand px-5 text-[15px] font-bold text-on-brand hover:bg-brand-dark sm:block"
          >
            {t("nav.search")}
          </button>
        </label>
      </form>

      {query ? <RememberSearch q={query} /> : <RecentSearches />}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {browsing ? (
          <h2 className="text-[13px] font-semibold tracking-[.5px] text-stone-500">{t("srch.popular")}</h2>
        ) : (
          <p className="text-base">
            <b className="font-semibold">
              {matching.length === 1 ? t("menu.dish_one") : t("menu.dish_many", { n: matching.length })}
            </b>{" "}
            <span className="text-stone-600">
              {query
                ? matchingRestaurants.length === 1
                  ? t("srch.and_rest_one", { q: query })
                  : t("srch.and_rest_many", { n: matchingRestaurants.length, q: query })
                : matching.length === 1
                  ? t("srch.match_one")
                  : t("srch.match_many")}
            </span>
          </p>
        )}
        <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <FiltersSheet query={query} filters={filters} dishes={filterable} categories={categories} bounds={priceBounds(filterable)} />
          <nav aria-label={t("sort.nav")} className="flex gap-2">
            {SORTS.map((s) => (
              <Link
                key={s.key}
                href={sortHref(s.key)}
                aria-current={s.key === sort ? "page" : undefined}
                className={`flex h-9 shrink-0 items-center rounded-[10px] px-3.5 text-[13px] font-medium ${
                  s.key === sort ? "bg-deep text-brand" : "bg-surface text-stone-700"
                }`}
              >
                {t(`sort.${s.key}` as MessageKey)}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      {!browsing && matching.length === 0 && matchingRestaurants.length === 0 ? (
        <ProblemScreen
          glyph="?"
          title={query ? t("srch.none_title_q", { q: query }) : t("srch.none_title")}
          action={
            <Link href="/#restaurants" className={problemActionClass}>
              {t("srch.browse")}
            </Link>
          }
          secondary={
            filtering ? (
              <Link href={searchHref(query, NO_FILTERS)}>{t("srch.clear_filters")}</Link>
            ) : (
              <Link href="/search">{t("srch.clear_search")}</Link>
            )
          }
        >
          {filtering ? t("srch.none_filters_body") : t("srch.none_body")}
        </ProblemScreen>
      ) : (
        <>

          {/* Phones: compact "matches" list (v2 8b) */}
          <ul className="stagger flex flex-col gap-2.5 sm:hidden">
            {matchingRestaurants.map((restaurant) => (
              <li key={restaurant.id}>
                <Link
                  href={`/restaurants/${restaurant.slug}`}
                  className="flex items-center gap-3 rounded-2xl bg-surface py-2.5 pl-2.5 pr-3.5 shadow-card"
                >
                  <span className="relative size-12 shrink-0 overflow-hidden rounded-full">
                    <Photo src={restaurant.logo_url ?? restaurantCover(restaurant)} alt="" sizes="48px" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[15px] font-semibold">{restaurant.name}</span>
                    <span className="truncate text-xs text-stone-500">
                      {restaurant.area ? t("srch.restaurant_area", { area: restaurant.area }) : t("orders.restaurant")}
                    </span>
                  </span>
                  {publicRating(restaurant) && (
                    <span className="text-sm font-bold">★ {publicRating(restaurant)!.avg}</span>
                  )}
                </Link>
              </li>
            ))}
            {sorted.map((dish) => (
              <li key={dish.id}>
                <Link
                  href={`/restaurants/${dish.restaurants.slug}#dish-${dish.id}`}
                  className="flex items-center gap-3 rounded-2xl bg-surface py-2.5 pl-2.5 pr-3.5 shadow-card"
                >
                  <span className="relative size-12 shrink-0 overflow-hidden rounded-full">
                    <Photo src={dishPhoto(dish)} alt="" sizes="48px" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[15px] font-semibold">{dish.name}</span>
                    <span className="truncate text-xs text-stone-500">{dish.restaurants.name}</span>
                  </span>
                  <span className="text-sm font-bold tabular-nums">{rupees(dish.price)}</span>
                </Link>
              </li>
            ))}
          </ul>

          {/* Laptops and tablets: plate cards (v2 8a) */}
          {matchingRestaurants.length > 0 && (
            <div className="hidden flex-wrap gap-2.5 sm:flex">
              {matchingRestaurants.map((restaurant) => (
                <Link
                  key={restaurant.id}
                  href={`/restaurants/${restaurant.slug}`}
                  className="flex h-11 items-center gap-2.5 rounded-xl bg-surface pl-1.5 pr-4 text-sm font-semibold shadow-card hover:bg-muted"
                >
                  <span className="relative size-8 overflow-hidden rounded-full">
                    <Photo src={restaurant.logo_url ?? restaurantCover(restaurant)} alt="" sizes="32px" />
                  </span>
                  {restaurant.name}
                </Link>
              ))}
            </div>
          )}
          <ul className="stagger hidden grid-cols-2 gap-x-[22px] gap-y-[84px] pt-16 sm:grid md:grid-cols-3 lg:grid-cols-4">
            {sorted.map((dish) => (
              <li key={dish.id}>
                <DishPlateCard dish={dish} />
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
