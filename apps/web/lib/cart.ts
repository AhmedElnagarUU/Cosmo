'use client';

import { useCallback, useEffect, useState } from 'react';

// The cart lives on the phone, so it survives closing the app (CUS-05).
// It holds only choices. Every price is calculated by the backend.
export interface CartLine {
  productId: string;
  nameAr: string;
  nameEn: string;
  productType?: 'medicine' | 'cosmetic';
  quantity: number;
  mustHave: boolean;
}
export interface Cart {
  customerId?: string;
  paymentChoice: 'on_arrival' | 'credit';
  lines: CartLine[];
}

// The same limit as the backend (cartSchema)
export const CART_MAX_LINES = 200;

const EMPTY: Cart = { paymentChoice: 'on_arrival', lines: [] };
const key = (userId: string) => `cosmo.cart.${userId}`;
const EVENT = 'cosmo-cart-changed';

function read(userId: string): Cart {
  try {
    const raw = localStorage.getItem(key(userId));
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Cart) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

export function useCart(userId: string) {
  const [cart, setCart] = useState<Cart>(EMPTY);

  useEffect(() => {
    setCart(read(userId));
    const sync = () => setCart(read(userId));
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [userId]);

  const save = useCallback(
    (next: Cart) => {
      setCart(next);
      try {
        localStorage.setItem(key(userId), JSON.stringify(next));
      } catch {}
      window.dispatchEvent(new Event(EVENT));
    },
    [userId],
  );

  const add = (p: { id: string; nameAr: string; nameEn: string; productType?: 'medicine' | 'cosmetic' }, quantity = 1) => {
    const current = read(userId);
    const existing = current.lines.find((l) => l.productId === p.id);
    const lines = existing
      ? current.lines.map((l) => (l.productId === p.id ? { ...l, quantity: l.quantity + quantity } : l))
      : [...current.lines, { productId: p.id, nameAr: p.nameAr, nameEn: p.nameEn, productType: p.productType, quantity, mustHave: false }];
    save({ ...current, lines });
  };

  // Many products at once, for example from a shortage list. A product already in the cart gets the sum.
  // empty starts a new cart. Returns false, and changes nothing, when the cart would be too long.
  const addMany = (lines: CartLine[], options: { customerId?: string; empty?: boolean } = {}): boolean => {
    const current = options.empty ? EMPTY : read(userId);
    const merged = new Map(current.lines.map((l) => [l.productId, l]));
    for (const l of lines) {
      const old = merged.get(l.productId);
      merged.set(l.productId, old ? { ...old, quantity: Math.min(100_000, old.quantity + l.quantity), mustHave: old.mustHave || l.mustHave } : l);
    }
    if (merged.size > CART_MAX_LINES) return false;
    save({ ...current, ...(options.customerId && { customerId: options.customerId }), lines: [...merged.values()] });
    return true;
  };

  return { cart, save, add, addMany, clear: () => save({ ...EMPTY, customerId: undefined }) };
}
