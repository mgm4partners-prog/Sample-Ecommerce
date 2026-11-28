/**
 * @file Pure pricing engine. All amounts are integer cents.
 *
 * Order of operations:
 *   1. subtotal  = sum(line price * qty)
 *   2. discount  = coupon discount on merchandise (percent | fixed), capped at
 *                  the subtotal so the merchandise total never goes negative
 *   3. shipping  = method price, waived when the discounted subtotal reaches
 *                  the method's `freeOver`, the store-wide free-shipping
 *                  threshold, or a valid 'shipping' coupon is applied
 *   4. tax       = round((subtotal - discount) * regional rate). Shipping is
 *                  not taxed (simplification documented here on purpose).
 *   5. total     = subtotal - discount + shipping + tax  (>= 0)
 *
 * Nothing here touches the DB, storage or the clock unless `now` is omitted
 * (then `Date.now()` is used for coupon expiry).
 */

import { taxRates } from '../data/shipping.js';

/**
 * @typedef {object} Coupon
 * @property {string} code
 * @property {'percent'|'fixed'|'shipping'} type
 * @property {number} value percent (10 = 10%, 0.1 also accepted) or cents
 * @property {number} [minSubtotal] cents
 * @property {string|null} [expiresAt] ISO
 * @property {boolean} [active]
 * @property {number} [maxDiscount] optional cap in cents (percent coupons)
 * @property {number} [usageLimit] optional total redemptions allowed
 * @property {number} [timesUsed]
 */

/**
 * Coerce to a non-negative integer number of cents.
 * @param {*} v
 * @returns {number}
 */
export function cents(v) {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n);
}

/**
 * Line amount: explicit `lineTotal`, else unit `price` (or `product.price`)
 * multiplied by `qty`.
 * @param {{lineTotal?:number, price?:number, qty?:number, product?:{price:number}}} line
 * @returns {number} cents
 */
export function lineAmount(line) {
  if (!line) return 0;
  const qty = Math.max(0, Math.floor(Number(line.qty ?? 1) || 0));
  if (typeof line.lineTotal === 'number' && Number.isFinite(line.lineTotal)) return cents(line.lineTotal);
  const unit = line.price ?? (line.product ? line.product.price : 0);
  return cents(cents(unit) * qty);
}

/**
 * Sum of line amounts.
 * @param {Array} lines
 * @returns {number}
 */
export function calcSubtotal(lines) {
  if (!Array.isArray(lines)) return 0;
  return lines.reduce((s, l) => s + lineAmount(l), 0);
}

/**
 * Check whether a coupon may be applied.
 * @param {Coupon|null} coupon
 * @param {number} subtotal cents
 * @param {number|Date} [now] timestamp for expiry checks
 * @returns {{ok: boolean, message: string, code?: string}}
 */
export function validateCoupon(coupon, subtotal, now = Date.now()) {
  if (!coupon) return { ok: false, code: 'not_found', message: 'Coupon not found.' };
  if (coupon.active === false) return { ok: false, code: 'inactive', message: 'This coupon is no longer active.' };
  const t = now instanceof Date ? now.getTime() : Number(now);
  if (coupon.startsAt) {
    const start = Date.parse(coupon.startsAt);
    if (Number.isFinite(start) && t < start) return { ok: false, code: 'not_started', message: 'This coupon is not active yet.' };
  }
  if (coupon.expiresAt) {
    const exp = Date.parse(coupon.expiresAt);
    if (Number.isFinite(exp) && t > exp) return { ok: false, code: 'expired', message: 'This coupon has expired.' };
  }
  if (Number.isFinite(coupon.usageLimit) && coupon.usageLimit >= 0
    && (coupon.timesUsed || 0) >= coupon.usageLimit) {
    return { ok: false, code: 'exhausted', message: 'This coupon has reached its usage limit.' };
  }
  if (!['percent', 'fixed', 'shipping'].includes(coupon.type)) {
    return { ok: false, code: 'invalid', message: 'This coupon cannot be applied.' };
  }
  const min = cents(coupon.minSubtotal);
  if (min > 0 && cents(subtotal) < min) {
    return {
      ok: false,
      code: 'min_subtotal',
      message: `Spend at least $${(min / 100).toFixed(2)} to use this coupon.`
    };
  }
  return { ok: true, code: 'ok', message: coupon.description || `Coupon ${coupon.code} applied.` };
}

/**
 * Normalise a percent coupon value to a ratio in [0, 1].
 * 10 -> 0.10, 0.1 -> 0.10, 150 -> 1.
 * @param {number} value
 * @returns {number}
 */
export function percentRatio(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const ratio = n <= 1 ? n : n / 100;
  return Math.min(1, ratio);
}

/**
 * Merchandise discount for a (valid) coupon. Shipping coupons return 0 here;
 * their effect is applied to shipping.
 * @param {Coupon} coupon
 * @param {number} subtotal
 * @returns {number} cents, 0..subtotal
 */
export function couponDiscount(coupon, subtotal) {
  const sub = cents(subtotal);
  if (!coupon || sub === 0) return 0;
  let d = 0;
  if (coupon.type === 'percent') {
    d = Math.round(sub * percentRatio(coupon.value));
    if (Number.isFinite(coupon.maxDiscount) && coupon.maxDiscount > 0) d = Math.min(d, cents(coupon.maxDiscount));
  } else if (coupon.type === 'fixed') {
    d = cents(coupon.value);
  }
  return Math.min(sub, Math.max(0, d));
}

/**
 * Resolve the tax rate for a region.
 * @param {string|null} region
 * @param {{taxRate?: number, rates?: {default:number, byRegion?:object}}} [opts]
 *   `taxRate` overrides the default (non-regional) rate (store settings).
 * @returns {number} ratio, e.g. 0.08
 */
export function taxRateFor(region, opts = {}) {
  const rates = opts.rates || taxRates || { default: 0.08, byRegion: {} };
  const byRegion = rates.byRegion || {};
  if (region && Object.prototype.hasOwnProperty.call(byRegion, region)) {
    const r = Number(byRegion[region]);
    if (Number.isFinite(r) && r >= 0) return r;
  }
  const fallback = Number.isFinite(opts.taxRate) ? opts.taxRate : Number(rates.default);
  return Number.isFinite(fallback) && fallback >= 0 ? fallback : 0;
}

/**
 * Shipping cost after thresholds and shipping coupons.
 * @param {{priceCents:number, freeOver?:number|null}|null} method
 * @param {number} merchandise discounted subtotal (cents)
 * @param {{freeShippingThreshold?: number|null, freeShippingCoupon?: boolean, hasItems?: boolean}} [opts]
 * @returns {number}
 */
export function calcShipping(method, merchandise, opts = {}) {
  if (!method || opts.hasItems === false) return 0;
  const price = cents(method.priceCents);
  if (price === 0) return 0;
  if (opts.freeShippingCoupon) return 0;
  const m = cents(merchandise);
  if (Number.isFinite(method.freeOver) && method.freeOver !== null && m >= cents(method.freeOver)) return 0;
  const store = opts.freeShippingThreshold;
  // Store-wide threshold applies to the cheapest/standard tier only:
  // express methods (freeOver === null) still cost money above it.
  if (Number.isFinite(store) && store > 0 && m >= store && method.freeOver !== null) return 0;
  return price;
}

/**
 * Compute order totals. Pure.
 *
 * @param {object} input
 * @param {Array} input.lines lines with `price`+`qty`, `lineTotal`, or `product`
 * @param {Coupon|null} [input.coupon] validated against subtotal/expiry here too;
 *   an invalid coupon simply yields no discount (see `couponStatus`).
 * @param {{priceCents:number, freeOver?:number|null}|null} [input.shippingMethod]
 * @param {string|null} [input.region] tax region
 * @param {number} [input.taxRate] default tax rate override (store settings)
 * @param {number|null} [input.freeShippingThreshold] store-wide threshold (cents)
 * @param {number} [input.now] timestamp for coupon expiry
 * @returns {{subtotal:number, discount:number, shipping:number, shippingDiscount:number,
 *   tax:number, taxRate:number, total:number, couponStatus:{ok:boolean,message:string}|null}}
 */
export function calcTotals({
  lines = [],
  coupon = null,
  shippingMethod = null,
  region = null,
  taxRate,
  freeShippingThreshold,
  now
} = {}) {
  const subtotal = calcSubtotal(lines);
  const hasItems = subtotal > 0 || (Array.isArray(lines) && lines.some((l) => (l && Number(l.qty) > 0)));

  let couponStatus = null;
  let valid = false;
  if (coupon) {
    couponStatus = validateCoupon(coupon, subtotal, now === undefined ? Date.now() : now);
    valid = couponStatus.ok && hasItems;
  }

  const discount = valid ? couponDiscount(coupon, subtotal) : 0;
  const merchandise = Math.max(0, subtotal - discount);

  const baseShipping = hasItems && shippingMethod ? cents(shippingMethod.priceCents) : 0;
  const shipping = calcShipping(shippingMethod, merchandise, {
    freeShippingThreshold,
    freeShippingCoupon: valid && coupon.type === 'shipping',
    hasItems
  });

  const rate = taxRateFor(region, { taxRate });
  const tax = Math.max(0, Math.round(merchandise * rate));
  const total = Math.max(0, merchandise + shipping + tax);

  return {
    subtotal,
    discount,
    shipping,
    shippingDiscount: Math.max(0, baseShipping - shipping),
    tax,
    taxRate: rate,
    total,
    couponStatus
  };
}

/**
 * Amount still needed to qualify for free shipping (0 when already free or
 * when no threshold applies). Handy for "Spend $X more" banners.
 * @param {number} merchandise discounted subtotal
 * @param {{freeOver?:number|null}|null} method
 * @param {number|null} [storeThreshold]
 * @returns {number} cents
 */
export function amountToFreeShipping(merchandise, method, storeThreshold = null) {
  const candidates = [];
  if (method && Number.isFinite(method.freeOver) && method.freeOver !== null) candidates.push(cents(method.freeOver));
  if (Number.isFinite(storeThreshold) && storeThreshold > 0 && (!method || method.freeOver !== null)) {
    candidates.push(cents(storeThreshold));
  }
  if (!candidates.length) return 0;
  const target = Math.min(...candidates);
  return Math.max(0, target - cents(merchandise));
}

/**
 * Percent saved between compare-at and current price (0 if none).
 * @param {number} price
 * @param {number|null} compareAtPrice
 * @returns {number} integer percent
 */
export function savingsPercent(price, compareAtPrice) {
  const p = cents(price);
  const c = cents(compareAtPrice);
  if (!c || c <= p) return 0;
  return Math.round(((c - p) / c) * 100);
}
