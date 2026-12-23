import {
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import type {
  CartItem,
  Product,
} from "../types";
import { CartContext } from "./cart-context";

const CART_STORAGE_KEY = "cafe_cart_v1";

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isValidCartItem(
  value: unknown,
): value is CartItem {
  if (!isRecord(value) || !isRecord(value.product)) {
    return false;
  }

  const product = value.product;
  const category = product.category;

  return (
    typeof value.quantity === "number" &&
    Number.isInteger(value.quantity) &&
    value.quantity > 0 &&
    typeof product.id === "number" &&
    Number.isInteger(product.id) &&
    typeof product.name === "string" &&
    (product.description === null || typeof product.description === "string") &&
    typeof product.price === "number" &&
    Number.isFinite(product.price) &&
    (product.imageUrl === null || typeof product.imageUrl === "string") &&
    typeof product.isAvailable === "boolean" &&
    Number.isInteger(product.categoryId) &&
    isRecord(category) &&
    Number.isInteger(category.id) &&
    typeof category.name === "string"
  );
}

function loadCartFromStorage(): CartItem[] {
  try {
    const stored = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!stored) {
      return [];
    }

    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter(isValidCartItem)
      : [];
  } catch {
    return [];
  }
}

export function CartProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [items, setItems] =
    useState<CartItem[]>(loadCartFromStorage);

  useEffect(() => {
    try {
      if (items.length === 0) {
        window.localStorage.removeItem(CART_STORAGE_KEY);
      } else {
        window.localStorage.setItem(
          CART_STORAGE_KEY,
          JSON.stringify(items),
        );
      }
    } catch (error) {
      console.warn("Unable to persist cart contents", error);
    }
  }, [items]);

  function addItem(product: Product) {
    setItems((current) => {
      const existing =
        current.find(
          (item) =>
            item.product.id === product.id,
        );

      if (existing) {
        return current.map((item) =>
          item.product.id === product.id
            ? {
                ...item,
                quantity:
                  item.quantity + 1,
              }
            : item,
        );
      }

      return [
        ...current,
        {
          product,
          quantity: 1,
        },
      ];
    });
  }

  function removeItem(productId: number) {
    setItems((current) =>
      current.filter(
        (item) =>
          item.product.id !== productId,
      ),
    );
  }

  function updateQuantity(
    productId: number,
    quantity: number,
  ) {
    if (quantity <= 0) {
      removeItem(productId);
      return;
    }

    setItems((current) =>
      current.map((item) =>
        item.product.id === productId
          ? {
              ...item,
              quantity,
            }
          : item,
      ),
    );
  }

  function clearCart() {
    setItems([]);
  }

  const totalPrice = useMemo(
    () =>
      items.reduce(
        (sum, item) =>
          sum +
          item.product.price *
            item.quantity,
        0,
      ),
    [items],
  );

  const totalItems = useMemo(
    () =>
      items.reduce(
        (sum, item) =>
          sum + item.quantity,
        0,
      ),
    [items],
  );

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        totalPrice,
        totalItems,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
