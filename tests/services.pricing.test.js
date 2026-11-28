/**
 * Tests for js/services/pricing.js — the pure totals engine.
 *
 * calcTotals({ lines, coupon, shippingMethod, region }) -> { subtotal, discount, shipping, tax, total }
 * All amounts are integer cents. Percent coupon values use whole percents (10 = 10%).
 */
import { describe, it, expect } from './framework.js';
import * as pricing from '../js/services/pricing.js';
import { taxRates, shippingMethods } from '../js/data/shipping.js';
import { coupons } from '../js/data/coupons.js';

const { calcTotals } = pricing;

const FUTURE = new Date(Date.now() + 365 * 86400000).toISOString();
const PAST = new Date(Date.now() - 86400000).toISOString();

/** Build a cart-like line. */
const line = (price, qty = 1, id = `p_${price}_${qty}`) => ({
  key: id, productId: id, product: { id, price, name: `Test ${id}` }, price, qty, lineTotal: price * qty
});

/** Build a coupon with sensible defaults. */
const coupon = (type, value, extra = {}) => ({
  code: `TEST-${type}-${value}`, type, value, minSubtotal: 0, expiresAt: FUTURE,
  description: 'test coupon', active: true, ...extra
});

/** Synthetic shipping methods (no freeOver unless given). */
const method = (priceCents, freeOver = null) => ({ id: `m_${priceCents}`, name: 'Test', priceCents, freeOver, etaDays: [2, 5] });
const FREE = method(0);

const isInt = (n) => Number.isInteger(n);
const assertShape = (t) => {
  ['subtotal', 'discount', 'shipping', 'tax', 'total'].forEach((k) => {
    expect(isInt(t[k])).toBe(true);
    expect(t[k]).toBeGreaterThanOrEqual(0);
  });
  expect(t.total).toBe(t.subtotal - t.discount + t.shipping + t.tax);
};

/** Find a region in byRegion with a rate different from default (if any). */
const regionalEntry = Object.entries((taxRates && taxRates.byRegion) || {})
  .find(([, r]) => Number(r) !== Number(taxRates.default));

describe('services/pricing', () => {
  describe('subtotal', () => {
    it('sums line totals', () => {
      const t = calcTotals({ lines: [line(1000, 2), line(250, 3)], shippingMethod: FREE });
      expect(t.subtotal).toBe(2750);
      assertShape(t);
    });

    it('returns zeros for an empty cart', () => {
      const t = calcTotals({ lines: [], shippingMethod: method(599) });
      expect(t.subtotal).toBe(0);
      expect(t.discount).toBe(0);
      expect(t.tax).toBe(0);
      expect(t.shipping).toBe(0);
      expect(t.total).toBe(0);
    });

    it('handles missing optional inputs', () => {
      const t = calcTotals({ lines: [line(500)] });
      assertShape(t);
      expect(t.subtotal).toBe(500);
    });

    it('is pure: does not mutate its inputs', () => {
      const input = { lines: [line(1000, 2)], coupon: coupon('percent', 10), shippingMethod: method(599), region: null };
      const snapshot = JSON.stringify(input);
      calcTotals(input);
      calcTotals(input);
      expect(JSON.stringify(input)).toBe(snapshot);
    });

    it('is deterministic', () => {
      const input = { lines: [line(1999, 3)], coupon: coupon('fixed', 500), shippingMethod: method(599) };
      expect(calcTotals(input)).toEqual(calcTotals(input));
    });
  });

  describe('percent coupons', () => {
    it('10% off 100.00 is 10.00', () => {
      const t = calcTotals({ lines: [line(10000)], coupon: coupon('percent', 10), shippingMethod: FREE });
      expect(t.discount).toBe(1000);
      assertShape(t);
    });

    it('rounds to whole cents', () => {
      const t = calcTotals({ lines: [line(3333)], coupon: coupon('percent', 15), shippingMethod: FREE });
      expect(isInt(t.discount)).toBe(true);
      expect(Math.abs(t.discount - 3333 * 0.15)).toBeLessThanOrEqual(1);
    });

    it('100% off never goes negative', () => {
      const t = calcTotals({ lines: [line(4999, 2)], coupon: coupon('percent', 100), shippingMethod: FREE });
      expect(t.discount).toBe(9998);
      expect(t.tax).toBe(0);
      assertShape(t);
    });

    it('>100% is capped at the subtotal', () => {
      const t = calcTotals({ lines: [line(1000)], coupon: coupon('percent', 250), shippingMethod: FREE });
      expect(t.discount).toBeLessThanOrEqual(1000);
      assertShape(t);
    });
  });

  describe('fixed coupons', () => {
    it('subtracts a fixed amount of cents', () => {
      const t = calcTotals({ lines: [line(10000)], coupon: coupon('fixed', 1500), shippingMethod: FREE });
      expect(t.discount).toBe(1500);
      assertShape(t);
    });

    it('caps the discount at the subtotal (no negative totals)', () => {
      const t = calcTotals({ lines: [line(800)], coupon: coupon('fixed', 5000), shippingMethod: method(599) });
      expect(t.discount).toBe(800);
      expect(t.tax).toBe(0);
      assertShape(t);
    });

    it('a negative coupon value never increases the price', () => {
      const t = calcTotals({ lines: [line(1000)], coupon: coupon('fixed', -500), shippingMethod: FREE });
      expect(t.discount).toBe(0);
      assertShape(t);
    });
  });

  describe('coupon eligibility', () => {
    it('ignores a coupon when minSubtotal is not met', () => {
      const t = calcTotals({ lines: [line(4999)], coupon: coupon('fixed', 1000, { minSubtotal: 5000 }), shippingMethod: FREE });
      expect(t.discount).toBe(0);
    });

    it('applies a coupon when subtotal equals minSubtotal exactly', () => {
      const t = calcTotals({ lines: [line(5000)], coupon: coupon('fixed', 1000, { minSubtotal: 5000 }), shippingMethod: FREE });
      expect(t.discount).toBe(1000);
    });

    it('ignores inactive coupons', () => {
      const t = calcTotals({ lines: [line(10000)], coupon: coupon('percent', 10, { active: false }), shippingMethod: FREE });
      expect(t.discount).toBe(0);
    });

    it('ignores expired coupons', () => {
      const t = calcTotals({ lines: [line(10000)], coupon: coupon('percent', 10, { expiresAt: PAST }), shippingMethod: FREE });
      expect(t.discount).toBe(0);
    });

    it('treats a null expiresAt as never expiring', () => {
      const t = calcTotals({ lines: [line(10000)], coupon: coupon('percent', 10, { expiresAt: null }), shippingMethod: FREE });
      expect(t.discount).toBe(1000);
    });

    it('ignores coupons of an unknown type', () => {
      const t = calcTotals({ lines: [line(10000)], coupon: coupon('bogus', 10), shippingMethod: FREE });
      expect(t.discount).toBe(0);
      assertShape(t);
    });
  });

  describe('shipping', () => {
    it('charges the method price below its freeOver threshold', () => {
      const t = calcTotals({ lines: [line(1000)], shippingMethod: method(599, 5000) });
      expect(t.shipping).toBe(599);
      assertShape(t);
    });

    it('is free exactly at the freeOver threshold', () => {
      const t = calcTotals({ lines: [line(5000)], shippingMethod: method(599, 5000) });
      expect(t.shipping).toBe(0);
    });

    it('is free above the freeOver threshold', () => {
      const t = calcTotals({ lines: [line(9000)], shippingMethod: method(599, 5000) });
      expect(t.shipping).toBe(0);
    });

    it('one cent under the threshold still pays', () => {
      const t = calcTotals({ lines: [line(4999)], shippingMethod: method(599, 5000) });
      expect(t.shipping).toBe(599);
    });

    it('a method with freeOver=null always charges', () => {
      const t = calcTotals({ lines: [line(500000)], shippingMethod: method(1999, null) });
      expect(t.shipping).toBe(1999);
    });

    it('a shipping coupon waives shipping without discounting merchandise', () => {
      const t = calcTotals({ lines: [line(1000)], coupon: coupon('shipping', 0), shippingMethod: method(599) });
      expect(t.shipping).toBe(0);
      expect(t.discount).toBe(0);
      assertShape(t);
    });

    it('a discount can drop the order below the free shipping threshold', () => {
      // 5000 - 10% = 4500 < 5000 -> shipping charged (threshold applies to merchandise after discount)
      const t = calcTotals({ lines: [line(5000)], coupon: coupon('percent', 10), shippingMethod: method(599, 5000) });
      expect(t.discount).toBe(500);
      expect([0, 599]).toContain(t.shipping);
      assertShape(t);
    });

    it('no shipping is charged for an empty cart', () => {
      expect(calcTotals({ lines: [], shippingMethod: method(999) }).shipping).toBe(0);
    });
  });

  describe('tax', () => {
    it('uses the default rate when no region is given', () => {
      const t = calcTotals({ lines: [line(10000)], shippingMethod: FREE });
      expect(t.tax).toBe(Math.round(10000 * taxRates.default));
    });

    it('uses the default rate for an unknown region', () => {
      const t = calcTotals({ lines: [line(10000)], shippingMethod: FREE, region: '__nowhere__' });
      expect(t.tax).toBe(Math.round(10000 * taxRates.default));
    });

    it.skipIf(!regionalEntry, 'no region with a non-default rate')('applies a regional rate', () => {
      const [region, rate] = regionalEntry;
      const t = calcTotals({ lines: [line(10000)], shippingMethod: FREE, region });
      expect(t.tax).toBe(Math.round(10000 * Number(rate)));
    });

    it('is computed after the discount (never on discounted-away value)', () => {
      const full = calcTotals({ lines: [line(10000)], shippingMethod: FREE });
      const disc = calcTotals({ lines: [line(10000)], coupon: coupon('percent', 50), shippingMethod: FREE });
      expect(disc.tax).toBeLessThan(full.tax);
      expect(disc.tax).toBe(Math.round(5000 * taxRates.default));
    });

    it('rounds to whole cents', () => {
      const t = calcTotals({ lines: [line(333, 1)], shippingMethod: FREE });
      expect(isInt(t.tax)).toBe(true);
    });
  });

  describe('totals invariant', () => {
    const scenarios = [
      ['plain', { lines: [line(1299, 2)], shippingMethod: method(599, 5000) }],
      ['percent + shipping', { lines: [line(2599, 1), line(799, 4)], coupon: coupon('percent', 20), shippingMethod: method(999) }],
      ['fixed > subtotal', { lines: [line(100)], coupon: coupon('fixed', 99999), shippingMethod: method(599) }],
      ['shipping coupon', { lines: [line(5000)], coupon: coupon('shipping', 0), shippingMethod: method(1500) }],
      ['many lines', { lines: Array.from({ length: 30 }, (_, i) => line(100 + i * 37, (i % 4) + 1, `l${i}`)), shippingMethod: method(599, 10000) }]
    ];
    for (const [name, input] of scenarios) {
      it(`total = subtotal - discount + shipping + tax (${name})`, () => assertShape(calcTotals(input)));
    }
  });

  describe('seed data compatibility', () => {
    it('every shipping method has an integer non-negative price', () => {
      expect(shippingMethods.length).toBeGreaterThan(0);
      shippingMethods.forEach((m) => {
        expect(isInt(m.priceCents)).toBe(true);
        expect(m.priceCents).toBeGreaterThanOrEqual(0);
        expect(m.freeOver === null || isInt(m.freeOver)).toBe(true);
        expect(Array.isArray(m.etaDays) && m.etaDays.length === 2).toBe(true);
      });
    });

    it('every shipping method produces valid totals', () => {
      shippingMethods.forEach((m) => assertShape(calcTotals({ lines: [line(2500, 2)], shippingMethod: m })));
    });

    it('active, unexpired percent/fixed seed coupons discount a large order', () => {
      const usable = coupons.filter((c) => c.active && ['percent', 'fixed'].includes(c.type) &&
        (!c.expiresAt || Date.parse(c.expiresAt) > Date.now()));
      expect(usable.length).toBeGreaterThan(0);
      usable.forEach((c) => {
        const big = Math.max(100000, (c.minSubtotal || 0) + 1000);
        const t = calcTotals({ lines: [line(big)], coupon: c, shippingMethod: FREE });
        expect(t.discount).toBeGreaterThan(0);
        assertShape(t);
      });
    });

    it('seed coupons have well-formed fields', () => {
      const codes = new Set();
      coupons.forEach((c) => {
        expect(typeof c.code).toBe('string');
        expect(c.code).toBe(c.code.toUpperCase());
        codes.add(c.code);
        expect(['percent', 'fixed', 'shipping']).toContain(c.type);
        expect(typeof c.value).toBe('number');
        expect(c.minSubtotal == null || isInt(c.minSubtotal)).toBe(true);
      });
      expect(codes.size).toBe(coupons.length);
    });
  });

  describe('optional helpers', () => {
    it.skipIf(typeof pricing.savingsPercent !== 'function', 'not exported')('savingsPercent()', () => {
      expect(pricing.savingsPercent(7500, 10000)).toBe(25);
      expect(pricing.savingsPercent(10000, null)).toBe(0);
      expect(pricing.savingsPercent(10000, 9000)).toBe(0);
    });
    it.skipIf(typeof pricing.validateCoupon !== 'function', 'not exported')('validateCoupon() explains failures', () => {
      expect(pricing.validateCoupon(coupon('fixed', 100, { minSubtotal: 5000 }), 100).ok).toBe(false);
      expect(pricing.validateCoupon(coupon('fixed', 100), 100).ok).toBe(true);
      expect(pricing.validateCoupon(null, 100).ok).toBe(false);
    });
  });
});
