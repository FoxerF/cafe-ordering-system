import { createContext } from "react";

import type {
  CartItem,
  Product,
} from "../types";

interface CartContextValue {
  items: CartItem[];
  addItem: (product: Product) => void;
  removeItem: (productId: number) => void;
  updateQuantity: (
    productId: number,
    quantity: number,
  ) => void;
  clearCart: () => void;
  totalPrice: number;
  totalItems: number;
}

export const CartContext =
  createContext<CartContextValue | undefined>(
    undefined,
  );
