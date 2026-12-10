import { slugify } from "../utils/format.ts"; // relative so the plain-Node tests can load this file
import { isOwnImageUrl } from "./menu.ts";

export type RestaurantInput = {
  name: string;
  slug: string;
  tagline: string | null;
  description: string | null;
  about: string | null;
  cuisine_tags: string[];
  phone: string | null;
  address_text: string | null;
  opening_time: string | null;
  closing_time: string | null;
  closed_days: number[];
  min_order_amount: number;
  delivery_fee: number;
  brand: string;
  brandDark: string;
  template_key: string | null;
  logo_url: string | null;
  cover_url: string | null;
  notification_email: string | null;
  notification_phone: string | null;
  is_active: boolean;
  is_accepting_orders: boolean;
  area: string | null;
  fssai_number: string | null;
  owner_name: string | null;
  // COMMISSION OFF: commission_percent: number;
};

type ParseResult =
  | { ok: true; data: RestaurantInput }
  | { ok: false; error: string };

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function text(formData: FormData, key: string): string | null {
  const value = String(formData.get(key) ?? "").trim();
  return value === "" ? null : value;
}

function money(formData: FormData, key: string): number | null {
  const raw = String(formData.get(key) ?? "").trim();
  if (raw === "") return 0;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100; // keep 2 decimal places
}

// The "closed on" checkboxes: weekday numbers 0 (Sunday) to 6 (Saturday).
export function parseClosedDays(formData: FormData): number[] {
  const days = formData
    .getAll("closed_days")
    .map((value) => Number(value))
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
  return [...new Set(days)].sort();
}

// Reads the admin's restaurant form and checks every field.
export function parseRestaurantForm(formData: FormData): ParseResult {
  const name = text(formData, "name");
  if (!name) return { ok: false, error: "Restaurant name is required." };

  const slug = text(formData, "slug") ?? slugify(name);
  if (!SLUG_PATTERN.test(slug)) {
    return {
      ok: false,
      error: "Web address can only use lowercase letters, numbers and dashes.",
    };
  }

  const minOrder = money(formData, "min_order_amount");
  const deliveryFee = money(formData, "delivery_fee");
  if (minOrder === null || deliveryFee === null) {
    return {
      ok: false,
      error: "Minimum order and delivery fee must be valid amounts, like 30 or 49.50.",
    };
  }

  const brand = text(formData, "brand") ?? "#ea580c";
  const brandDark = text(formData, "brandDark") ?? brand;
  if (!COLOR_PATTERN.test(brand) || !COLOR_PATTERN.test(brandDark)) {
    return { ok: false, error: "Brand colors must be valid colors." };
  }

  const notificationEmail = text(formData, "notification_email");
  if (notificationEmail && !EMAIL_PATTERN.test(notificationEmail)) {
    return { ok: false, error: "The notification email doesn't look right." };
  }

  const logoUrl = text(formData, "logo_url");
  const coverUrl = text(formData, "cover_url");
  if ((logoUrl && !isOwnImageUrl(logoUrl)) || (coverUrl && !isOwnImageUrl(coverUrl))) {
    return { ok: false, error: "Invalid image. Please upload it again." };
  }

/* COMMISSION OFF: PaliaEats' share of each delivered order (default 8%).
  // PaliaEats' share of each delivered order (default 8%).
  const commissionRaw = String(formData.get("commission_percent") ?? "").trim();
  const commission = commissionRaw === "" ? 8 : Number(commissionRaw);
  if (!Number.isFinite(commission) || commission < 0 || commission > 50) {
    return { ok: false, error: "Commission must be between 0 and 50 percent." };
  }
*/

  const openingTime = text(formData, "opening_time");
  const closingTime = text(formData, "closing_time");
  if ((openingTime && !TIME_PATTERN.test(openingTime)) || (closingTime && !TIME_PATTERN.test(closingTime))) {
    return { ok: false, error: "Opening and closing time must be valid times." };
  }
  if (Boolean(openingTime) !== Boolean(closingTime)) {
    return { ok: false, error: "Set both the opening and closing time, or leave both empty." };
  }
  if (openingTime && closingTime && openingTime === closingTime) {
    return { ok: false, error: "Opening and closing time can't be the same. Leave both empty for open all day." };
  }

  const area = text(formData, "area");
  const ownerName = text(formData, "owner_name");
  if ((area && area.length > 60) || (ownerName && ownerName.length > 80)) {
    return { ok: false, error: "Area or owner name is too long." };
  }

  // Optional food licence number: 14 digits.
  const fssai = String(formData.get("fssai_number") ?? "").replace(/\s/g, "");
  if (fssai && !/^\d{14}$/.test(fssai)) {
    return { ok: false, error: "The FSSAI licence number has 14 digits." };
  }

  const cuisineTags = String(formData.get("cuisine_tags") ?? "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

  return {
    ok: true,
    data: {
      name,
      slug,
      tagline: text(formData, "tagline"),
      description: text(formData, "description"),
      about: text(formData, "about"),
      cuisine_tags: cuisineTags,
      phone: text(formData, "phone"),
      address_text: text(formData, "address_text"),
      opening_time: openingTime,
      closing_time: closingTime,
      closed_days: parseClosedDays(formData),
      min_order_amount: minOrder,
      delivery_fee: deliveryFee,
      brand,
      brandDark,
      template_key: text(formData, "template_key"),
      logo_url: logoUrl,
      cover_url: coverUrl,
      notification_email: notificationEmail,
      notification_phone: text(formData, "notification_phone"),
      is_active: formData.get("is_active") === "on",
      is_accepting_orders: formData.get("is_accepting_orders") === "on",
      area,
      fssai_number: fssai || null,
      owner_name: ownerName,
      // COMMISSION OFF: commission_percent: Math.round(commission * 100) / 100,
    },
  };
}
