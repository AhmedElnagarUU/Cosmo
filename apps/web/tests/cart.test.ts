import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { CART_MAX_LINES, useCart, type CartLine } from '@/lib/cart';

const panadol = { id: 'p1', nameAr: 'بنادول', nameEn: 'Panadol' };
const line = (productId: string, quantity = 1, mustHave = false): CartLine => ({ productId, nameAr: productId, nameEn: productId, quantity, mustHave });
const open = (user = 'u1') => renderHook(() => useCart(user)).result;
beforeEach(() => localStorage.clear());

describe('the cart (CUS-05)', () => {
  it('adds a product once and then counts up', () => {
    const cart = open();
    act(() => cart.current.add(panadol));
    act(() => cart.current.add(panadol, 4));
    expect(cart.current.cart.lines).toEqual([{ productId: 'p1', nameAr: 'بنادول', nameEn: 'Panadol', productType: undefined, quantity: 5, mustHave: false }]);
  });

  it('survives closing the app, and belongs to one person', () => {
    const cart = open();
    act(() => cart.current.add(panadol));
    expect(open().current.cart.lines).toHaveLength(1);
    expect(open('u2').current.cart.lines).toEqual([]);
  });

  it('is the same on every part of the screen', () => {
    const [button, badge] = [open(), open()];
    act(() => button.current.add(panadol));
    expect(badge.current.cart.lines).toHaveLength(1);
    act(() => badge.current.clear());
    expect(button.current.cart.lines).toEqual([]);
  });

  it('opens empty when the saved cart is broken', () => {
    localStorage.setItem('cosmo.cart.u1', '{"lines":[');
    expect(open().current.cart).toEqual({ paymentChoice: 'on_arrival', lines: [] });
  });

  it('adds a whole list: sums, keeps "must have", and stops at the limit', () => {
    const cart = open();
    act(() => cart.current.add(panadol, 2));
    act(() => void cart.current.addMany([line('p1', 3, true), line('p2')], { customerId: 'c1' }));
    expect(cart.current.cart).toMatchObject({ customerId: 'c1', lines: [{ productId: 'p1', quantity: 5, mustHave: true }, { productId: 'p2', quantity: 1 }] });

    const many = Array.from({ length: CART_MAX_LINES }, (_, i) => line(`x${i}`));
    let added = true;
    act(() => void (added = cart.current.addMany(many)));
    expect(added).toBe(false);
    expect(cart.current.cart.lines).toHaveLength(2);
    act(() => void (added = cart.current.addMany(many, { empty: true })));
    expect(added).toBe(true);
    expect(cart.current.cart.lines).toHaveLength(CART_MAX_LINES);
  });
});
