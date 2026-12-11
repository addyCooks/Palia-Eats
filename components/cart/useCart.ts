"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  EMPTY_CART,
  addToCart,
  cartCount,
  cartSubtotal,
  cartTotal,
  setQuantity,
  type CartRestaurant,
  type PlateSize,
} from "@/lib/cart/cart";
import {
  getCartSnapshot,
  getServerCartSnapshot,
  saveCart,
  subscribeToCart,
} from "@/lib/cart/store";
import { trackFunnel } from "@/lib/analytics/funnel";

type ItemToAdd = { id: string; name: string; price: number; isVeg: boolean; variant?: PlateSize; imageUrl?: string | null };

// The one hook every cart component uses.
export function useCart() {
  const cart = useSyncExternalStore(subscribeToCart, getCartSnapshot, getServerCartSnapshot);

  const addItem = useCallback((restaurant: CartRestaurant, item: ItemToAdd) => {
    saveCart(addToCart(getCartSnapshot(), restaurant, item));
    trackFunnel("add_to_cart");
  }, []);

  // `key` is the line's lineKey() (dish + plate size).
  const changeQuantity = useCallback((key: string, quantity: number) => {
    saveCart(setQuantity(getCartSnapshot(), key, quantity));
  }, []);

  const clearCart = useCallback(() => saveCart(EMPTY_CART), []);

  return {
    cart,
    count: cartCount(cart),
    subtotal: cartSubtotal(cart),
    total: cartTotal(cart),
    addItem,
    changeQuantity,
    clearCart,
  };
}
