/**
 * Tests for js/services/cart.js — cart persistence, merging, coupons, totals
 * and change events.
 */
import { describe, it, expect, beforeEach, beforeAll, createSpy } from './framework.js';
import * as cart from '../js/services/cart.js';
import { listProducts } from '../js/services/catalog.js';
import { coupons } from '../js/data/coupons.js';
import { shippingMethods } from '../js/data/shipping.js';
import { bus } from '../js/core/events.js';
import { resetData } from './helpers.js';

const {
  getCart, addToCart, updateQty, removeFromCart, clearCart, applyCoupon, removeCoupon,
  getCartDetails, setShippingMethod, cartCount
} = cart;

/** Coupons usable right now, cheapest minimum first. */
const usableCoupons = coupons
  .filter((c) => c.active !== false && (!c.expiresAt || Date.parse(c.expiresAt) > Date.now()))
  .sort((a, b) => (a.minSubtotal || 0) - (b.minSubtotal || 0));

describe('services/cart', () => {
  let stocked; // in-stock products with stock >= 5, sorted by price desc
  let opt; // a stocked product with >= 2 colors and >= 2 sizes (options are validated)

  beforeAll(async () => {
    await resetData();
    const res = await listProducts({ inStock: true, pageSize: 100, sort: 'price-desc' });
    stocked = res.items.filter((p) => p.stock >= 5);
    const all = await listProducts({ inStock: true, pageSize: 100, sort: 'name' });
    opt = all.items.find((p) => p.stock >= 5 && p.colors.length >= 2 && p.sizes.length >= 2);
  });

  beforeEach(async () => {
    await resetData();
    await clearCart();
  });

  describe('basic operations', () => {
    it('starts empty', async () => {
      const c = await getCart();
      expect(c.items).toEqual([]);
      expect(c.couponCode == null).toBe(true);
      expect(await cartCount()).toBe(0);
    });

    it('addToCart adds a line with a key', async () => {
      await addToCart(stocked[0].id, 2);
      const c = await getCart();
      expect(c.items).toHaveLength(1);
      expect(c.items[0].productId).toBe(stocked[0].id);
      expect(c.items[0].qty).toBe(2);
      expect(typeof c.items[0].key).toBe('string');
    });

    it('defaults qty to 1', async () => {
      await addToCart(stocked[0].id);
      expect((await getCart()).items[0].qty).toBe(1);
    });

    it('merges repeated adds of the same product+options', async () => {
      const [color] = opt.colors;
      const [size] = opt.sizes;
      await addToCart(opt.id, 1, { color, size });
      await addToCart(opt.id, 2, { color, size });
      const c = await getCart();
      expect(c.items).toHaveLength(1);
      expect(c.items[0].qty).toBe(3);
    });

    it('keeps different options as separate lines with distinct keys', async () => {
      const [c1, c2] = opt.colors;
      const [s1, s2] = opt.sizes;
      await addToCart(opt.id, 1, { color: c1, size: s1 });
      await addToCart(opt.id, 1, { color: c2, size: s1 });
      await addToCart(opt.id, 1, { color: c1, size: s2 });
      const c = await getCart();
      expect(c.items).toHaveLength(3);
      expect(new Set(c.items.map((i) => i.key)).size).toBe(3);
    });

    it('stores selected options on the line', async () => {
      await addToCart(opt.id, 1, { color: opt.colors[1], size: opt.sizes[1] });
      const line = (await getCart()).items[0];
      expect(line.color).toBe(opt.colors[1]);
      expect(line.size).toBe(opt.sizes[1]);
    });

    it('ignores options the product does not offer', async () => {
      try { await addToCart(opt.id, 1, { color: '__no_such_color__', size: opt.sizes[0] }); } catch { /* rejecting is acceptable */ }
      (await getCart()).items.forEach((l) => expect(l.color).not.toBe('__no_such_color__'));
    });

    it('cartCount sums quantities across lines', async () => {
      await addToCart(stocked[0].id, 2);
      await addToCart(stocked[1].id, 3);
      expect(await cartCount()).toBe(5);
    });

    it('updateQty changes quantity', async () => {
      await addToCart(stocked[0].id, 1);
      const { key } = (await getCart()).items[0];
      await updateQty(key, 4);
      expect((await getCart()).items[0].qty).toBe(4);
    });

    it('updateQty to 0 never leaves a zero-quantity line', async () => {
      await addToCart(stocked[0].id, 2);
      const { key } = (await getCart()).items[0];
      await updateQty(key, 0);
      (await getCart()).items.forEach((i) => expect(i.qty).toBeGreaterThanOrEqual(1));
    });

    it('updateQty with a negative value never produces negative quantities', async () => {
      await addToCart(stocked[0].id, 2);
      const { key } = (await getCart()).items[0];
      await updateQty(key, -5);
      (await getCart()).items.forEach((i) => expect(i.qty).toBeGreaterThanOrEqual(1));
    });

    it('updateQty on an unknown key does nothing harmful', async () => {
      await addToCart(stocked[0].id, 1);
      try { await updateQty('__nope__', 3); } catch { /* rejecting is acceptable */ }
      const c = await getCart();
      expect(c.items).toHaveLength(1);
      expect(c.items[0].qty).toBe(1);
    });

    it('removeFromCart removes only that line', async () => {
      await addToCart(stocked[0].id, 1);
      await addToCart(stocked[1].id, 1);
      const [first] = (await getCart()).items;
      await removeFromCart(first.key);
      const c = await getCart();
      expect(c.items).toHaveLength(1);
      expect(c.items[0].key).not.toBe(first.key);
    });

    it('clearCart empties everything', async () => {
      await addToCart(stocked[0].id, 1);
      await addToCart(stocked[1].id, 1);
      await clearCart();
      expect((await getCart()).items).toEqual([]);
      expect(await cartCount()).toBe(0);
    });

    it('does not add unknown products', async () => {
      try { await addToCart('__no_such_product__', 1); } catch { /* rejecting is acceptable */ }
      expect((await getCart()).items).toHaveLength(0);
    });

    it('never exceeds available stock', async () => {
      const p = stocked[stocked.length - 1];
      try { await addToCart(p.id, p.stock + 50); } catch { /* rejecting is acceptable */ }
      (await getCart()).items.forEach((i) => expect(i.qty).toBeLessThanOrEqual(p.stock));
    });

    it('persists in storage (survives re-reading)', async () => {
      await addToCart(stocked[0].id, 2);
      const a = await getCart();
      const b = await getCart();
      expect(b).toEqual(a);
    });

    it('getCart returns a copy that callers cannot corrupt', async () => {
      await addToCart(stocked[0].id, 1);
      const c = await getCart();
      c.items[0].qty = 999;
      c.items.push({ productId: 'evil', qty: 1, key: 'evil' });
      const fresh = await getCart();
      expect(fresh.items).toHaveLength(1);
      expect(fresh.items[0].qty).toBe(1);
    });
  });

  describe('events', () => {
    it('emits cart:changed on add, update, remove and clear', async () => {
      const spy = createSpy();
      const off = bus.on('cart:changed', spy);
      try {
        await addToCart(stocked[0].id, 1);
        const n1 = spy.callCount;
        expect(n1).toBeGreaterThanOrEqual(1);
        const { key } = (await getCart()).items[0];
        await updateQty(key, 2);
        const n2 = spy.callCount;
        expect(n2).toBeGreaterThan(n1);
        await removeFromCart(key);
        const n3 = spy.callCount;
        expect(n3).toBeGreaterThan(n2);
        await addToCart(stocked[0].id, 1);
        const n4 = spy.callCount;
        await clearCart();
        expect(spy.callCount).toBeGreaterThan(n4);
      } finally {
        off();
      }
    });
  });

  describe('coupons', () => {
    it('rejects unknown codes', async () => {
      await addToCart(stocked[0].id, 1);
      const r = await applyCoupon('NOT-A-REAL-CODE');
      expect(r.ok).toBe(false);
      expect(typeof r.message).toBe('string');
      expect((await getCart()).couponCode == null).toBe(true);
    });

    it('rejects an empty code', async () => {
      const r = await applyCoupon('');
      expect(r.ok).toBe(false);
    });

    it.skipIf(!usableCoupons.length, 'no usable seed coupon')('applies a valid coupon (case-insensitive)', async () => {
      const c = usableCoupons[0];
      const p = stocked[0];
      const qty = Math.min(5, Math.max(1, Math.ceil(((c.minSubtotal || 0) + 1) / p.price)));
      await addToCart(p.id, qty);
      const r = await applyCoupon(`  ${c.code.toLowerCase()} `);
      expect(r.ok).toBe(true);
      expect(String((await getCart()).couponCode).toUpperCase()).toBe(c.code.toUpperCase());
    });

    it.skipIf(!usableCoupons.some((c) => c.minSubtotal > 0), 'no coupon with a minimum')('refuses a coupon below its minimum subtotal', async () => {
      const c = usableCoupons.find((x) => x.minSubtotal > 0);
      const cheapest = stocked.slice().sort((a, b) => a.price - b.price)[0];
      if (cheapest.price >= c.minSubtotal) return; // cannot construct the scenario
      await addToCart(cheapest.id, 1);
      const r = await applyCoupon(c.code);
      expect(r.ok).toBe(false);
    });

    it('refuses expired seed coupons', async () => {
      const expired = coupons.find((c) => c.expiresAt && Date.parse(c.expiresAt) < Date.now());
      if (!expired) return; // seed data has none
      await addToCart(stocked[0].id, 5);
      expect((await applyCoupon(expired.code)).ok).toBe(false);
    });

    it.skipIf(!usableCoupons.length, 'no usable seed coupon')('removeCoupon clears the code', async () => {
      const c = usableCoupons[0];
      await addToCart(stocked[0].id, 5);
      await applyCoupon(c.code);
      await removeCoupon();
      expect((await getCart()).couponCode == null).toBe(true);
    });
  });

  describe('getCartDetails()', () => {
    it('returns zero totals for an empty cart', async () => {
      const d = await getCartDetails();
      expect(d.lines).toEqual([]);
      expect(d.subtotal).toBe(0);
      expect(d.total).toBe(0);
      expect(d.itemCount).toBe(0);
    });

    it('resolves products and computes line totals', async () => {
      await addToCart(stocked[0].id, 2);
      await addToCart(stocked[1].id, 1);
      const d = await getCartDetails();
      expect(d.lines).toHaveLength(2);
      d.lines.forEach((l) => {
        expect(l.product).toBeTruthy();
        expect(l.lineTotal).toBe(l.product.price * l.qty);
      });
      expect(d.subtotal).toBe(stocked[0].price * 2 + stocked[1].price);
      expect(d.itemCount).toBe(3);
    });

    it('satisfies total = subtotal - discount + shipping + tax', async () => {
      await addToCart(stocked[0].id, 1);
      await addToCart(stocked[2].id, 2);
      const d = await getCartDetails();
      expect(d.total).toBe(d.subtotal - d.discount + d.shipping + d.tax);
      ['subtotal', 'discount', 'shipping', 'tax', 'total'].forEach((k) => {
        expect(Number.isInteger(d[k])).toBe(true);
        expect(d[k]).toBeGreaterThanOrEqual(0);
      });
    });

    it.skipIf(!usableCoupons.some((c) => c.type !== 'shipping'), 'no discount coupon')('reflects an applied coupon in discount', async () => {
      const c = usableCoupons.find((x) => x.type !== 'shipping');
      const p = stocked[0];
      await addToCart(p.id, Math.min(5, Math.max(1, Math.ceil(((c.minSubtotal || 0) + 1) / p.price))));
      expect((await applyCoupon(c.code)).ok).toBe(true);
      const d = await getCartDetails();
      expect(d.discount).toBeGreaterThan(0);
      expect(d.coupon).toBeTruthy();
    });

    it('setShippingMethod changes shippingMethodId', async () => {
      await addToCart(stocked[stocked.length - 1].id, 1);
      const target = shippingMethods[shippingMethods.length - 1];
      await setShippingMethod(target.id);
      const d = await getCartDetails();
      expect(d.shippingMethodId).toBe(target.id);
    });

    it('a more expensive method never costs less shipping', async () => {
      const cheap = stocked.slice().sort((a, b) => a.price - b.price)[0];
      await addToCart(cheap.id, 1);
      const sorted = shippingMethods.slice().sort((a, b) => a.priceCents - b.priceCents);
      await setShippingMethod(sorted[0].id);
      const a = await getCartDetails();
      await setShippingMethod(sorted[sorted.length - 1].id);
      const b = await getCartDetails();
      expect(b.shipping).toBeGreaterThanOrEqual(a.shipping);
    });
  });
});
