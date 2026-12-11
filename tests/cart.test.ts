// Tests for lib/cart/cart.ts (BUG-031): the cart must keep each line's photo, and reading an
// older cart saved before this fix (no imageUrl field) must not drop its items.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_CART, addToCart, parseCart, type CartRestaurant } from "../lib/cart/cart.ts";

const restaurant: CartRestaurant = {
  id: "r1",
  slug: "brown-pizza",
  name: "Brown Pizza",
  deliveryFee: 30,
  minOrderAmount: 100,
};

test("addToCart keeps the dish's photo on the line", () => {
  const cart = addToCart(EMPTY_CART, restaurant, {
    id: "d1",
    name: "Margherita",
    price: 199,
    isVeg: true,
    imageUrl: "/dishes/margherita.jpg",
  });
  assert.equal(cart.items[0].imageUrl, "/dishes/margherita.jpg");
});

test("addToCart defaults imageUrl to null when the caller doesn't pass one", () => {
  const cart = addToCart(EMPTY_CART, restaurant, { id: "d1", name: "Margherita", price: 199, isVeg: true });
  assert.equal(cart.items[0].imageUrl, null);
});

test("parseCart backfills imageUrl: null on a cart saved before BUG-031", () => {
  const saved = JSON.stringify({
    restaurant,
    items: [{ menuItemId: "d1", name: "Margherita", price: 199, isVeg: true, quantity: 2, variant: "full" }],
  });
  const cart = parseCart(saved);
  assert.equal(cart.items.length, 1, "the pre-existing item must not be dropped");
  assert.equal(cart.items[0].imageUrl, null);
});

test("parseCart still backfills variant: full on a cart saved before half plates existed", () => {
  const saved = JSON.stringify({
    restaurant,
    items: [{ menuItemId: "d1", name: "Margherita", price: 199, isVeg: true, quantity: 1 }],
  });
  const cart = parseCart(saved);
  assert.equal(cart.items[0].variant, "full");
});

test("parseCart keeps a real imageUrl from a newer saved cart", () => {
  const saved = JSON.stringify({
    restaurant,
    items: [
      { menuItemId: "d1", name: "Margherita", price: 199, isVeg: true, quantity: 1, variant: "full", imageUrl: "/dishes/margherita.jpg" },
    ],
  });
  const cart = parseCart(saved);
  assert.equal(cart.items[0].imageUrl, "/dishes/margherita.jpg");
});
