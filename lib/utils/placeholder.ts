// Stand-in photos (public/placeholders) for dishes and restaurants that don't have their
// own picture yet. A dish gets the closest match by name; anything else gets a steady
// pick (the same dish always shows the same photo).

const PHOTOS = {
  butterChicken: "/placeholders/butter-chicken.jpg",
  wings: "/placeholders/chicken-wings.jpg",
  chinese: "/placeholders/chinese-platter.jpg",
  sweets: "/placeholders/gulab-jamun.jpg",
  pasta: "/placeholders/pasta.jpg",
  southIndian: "/placeholders/dosa.jpg",
  biryani: "/placeholders/biryani.jpg",
} as const;

const ALL = Object.values(PHOTOS);

const KEYWORDS: [RegExp, string][] = [
  [/gulab|jamun|rasgull|rasmalai|kheer|halwa|phirni|sweet|dessert|mithai|ladoo|laddu|barfi|jalebi|ice ?cream|kulfi|cake|shake|lassi|brownie|chocolate|pudding|custard|donut|doughnut|cookie|cupcake|waffle|pancake|fudge|tart|pastry/i, PHOTOS.sweets],
  [/noodle|chow ?mein|manchurian|momo|chilli|chili|fried rice|hakka|schezwan|szechuan|spring roll|chinese|dim ?sum|thukpa/i, PHOTOS.chinese],
  [/pasta|penne|spaghetti|macaroni|pizza|margherita|farmhouse|pepperoni|cheese|sandwich|burger|garlic bread|fries|wrap|roll/i, PHOTOS.pasta],
  [/wing|tikka|tandoor|kebab|kabab|seekh|fry|fried|lollipop|65|grill|bbq|roast|leg|drumstick/i, PHOTOS.wings],
  [/dosa|idli|vada|wada|uttapam|sambar|sambhar|upma|appam|medu/i, PHOTOS.southIndian],
  [/biryani|pulao|pilaf|yakhni/i, PHOTOS.biryani],
  [/curry|masala|butter|paneer|dal|daal|korma|kadai|kadhai|rice|thali|chicken|mutton|egg|naan|roti|paratha|sabzi|kofta|chana|rajma|keema|handi/i, PHOTOS.butterChicken],
];

// Stock photos that never look like a meat dish — the only pool a veg item's unmatched
// fallback may land in, so a vegetarian dish can never be shown with a non-veg photo.
const VEG_SAFE_PHOTOS = [PHOTOS.sweets, PHOTOS.pasta, PHOTOS.southIndian] as const;

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

export function placeholderForDish(name: string, id = "", isVeg = false): string {
  for (const [pattern, photo] of KEYWORDS) {
    if (pattern.test(name)) return photo;
  }
  const pool = isVeg ? VEG_SAFE_PHOTOS : ALL;
  return pool[hash(id || name) % pool.length];
}

export function dishPhoto(item: { image_url: string | null; name: string; id?: string; is_veg?: boolean }): string {
  return item.image_url || placeholderForDish(item.name, item.id, item.is_veg);
}

type CoverSource = { cover_url: string | null; id: string; name?: string; cuisine_tags?: string[]; tagline?: string | null };

// A restaurant's cover, else a stand-in that suits its name and cuisines (a pizza place
// gets the pasta/pizza photo), else a steady pick.
export function restaurantCover(restaurant: CoverSource): string {
  if (restaurant.cover_url) return restaurant.cover_url;
  const words = [restaurant.name, ...(restaurant.cuisine_tags ?? []), restaurant.tagline].filter(Boolean).join(" ");
  for (const [pattern, photo] of KEYWORDS) {
    if (words && pattern.test(words)) return photo;
  }
  return ALL[hash(restaurant.id) % ALL.length];
}

// Round avatar for a restaurant: its logo, else its cover, else a stand-in photo.
export function restaurantAvatar(restaurant: CoverSource & { logo_url: string | null }): string {
  return restaurant.logo_url || restaurantCover(restaurant);
}

export const isPlaceholder = (src: string) => src.startsWith("/placeholders/");

// BUG-019: anything bundled under public/ (placeholders, and the per-dish stock photos
// under /dishes/) is a plain file on disk that Next can resize/compress on the fly. An
// uploaded photo's image_url is a Supabase Storage URL instead, already sized at upload time.
export const isLocalPhoto = (src: string) => src.startsWith("/placeholders/") || src.startsWith("/dishes/");
