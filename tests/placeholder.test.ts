// Tests for lib/utils/placeholder.ts dish-photo matching (BUG-007): an unmatched dessert
// name must not fall through to a random photo, and a veg dish must never be shown with
// a non-veg-coded stock photo (butter chicken / chicken wings).
import assert from "node:assert/strict";
import { test } from "node:test";
import { dishPhoto, isLocalPhoto, placeholderForDish } from "../lib/utils/placeholder.ts";

const NON_VEG_PHOTOS = ["/placeholders/butter-chicken.jpg", "/placeholders/chicken-wings.jpg"];

test("common dessert words match the sweets photo directly, no hash fallback needed", () => {
  for (const name of ["Brownie", "Chocolate Mousse", "Caramel Pudding", "Vanilla Cupcake", "Choco Donut"]) {
    assert.equal(placeholderForDish(name), "/placeholders/gulab-jamun.jpg", `expected ${name} to match the sweets keywords`);
  }
});

test("a veg dish never gets a non-veg-coded photo, even when nothing matches a keyword", () => {
  for (let i = 0; i < 300; i++) {
    // Keep the name free of digits: the wings keyword list includes a bare "65" (for
    // "Chicken 65"), which would otherwise coincidentally match a numbered test name.
    const photo = dishPhoto({ image_url: null, name: "Zzzzz Unmatched Food", id: `unmatched-dish-${i}`, is_veg: true });
    assert.ok(!NON_VEG_PHOTOS.includes(photo), `veg dish #${i} got a non-veg photo: ${photo}`);
  }
});

test("a plain cold drink is no longer forced onto the dessert photo", () => {
  // Previously any name containing "drink" always mapped to the sweets/dessert photo.
  const photo = placeholderForDish("Cold Drink");
  assert.notEqual(photo, "/placeholders/gulab-jamun.jpg");
});

test("isLocalPhoto: bundled photos (placeholders, per-dish stock photos) are optimizable, uploads are not (BUG-019)", () => {
  assert.equal(isLocalPhoto("/placeholders/butter-chicken.jpg"), true);
  assert.equal(isLocalPhoto("/dishes/paneer-thali.jpg"), true);
  assert.equal(isLocalPhoto("https://example.supabase.co/storage/v1/object/public/restaurant-media/x.jpg"), false);
});
