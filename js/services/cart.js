/**
 * @file Shopping cart.
 *
 * Storage: one cart per user in `storage` under `cart:<userId>` and
 * `cart:guest` for anonymous visitors. On `auth:changed` (login/register) the
 * guest cart is merged into the account cart (quantities summed per line key,
 * clamped to stock and the per-line max) and then emptied.
 *
 * Line key: `${productId}|${color}|${size}` so the same product in different
 * variants occupies separate lines.
 *
 * All mutating functions emit `cart:changed` with `{ reason, cart }`.
 */

import {
  T, TABLES, ServiceError, ready, ensureReadySync, emit, bus, storage,
  userKey, sessionUserId, toInt
} from './_internal.js';
import { calcTotals, validateCoupon, calcSubtotal, amountToFreeShipping } from './pricing.js';
import { getSettings } from './settings.js';
import { shippingMethods } from '../data/shipping.js';

const PREFIX = 'cart';
const HARD_MAX_QTY = 99;

/**
 * @typedef {object} CartItem
 * @property {string} key
 * @property {string} productId
 * @property {number} qty
 * @property {string|null} [color]
 * @property {string|null} [size]
 * @property {string} [addedAt]
 */

/**
 * @typedef {object} Cart
 * @property {CartItem[]} items
 * @property {string|null} couponCode
 * @property {string|null} shippingMethodId
 * @property {string|null} region
 */

/* ------------------------------------------------------------------------ */
/* Persistence                                                              */
/* ------------------------------------------------------------------------ */

function emptyCart() {
  return { items: [], couponCode: null, shippingMethodId: null, region: null };
}

/**
 * Read and sanitise a stored cart.
 * @param {string|null} [userId]
 * @returns {Cart}
 */
function load(userId = sessionUserId()) {
  const raw = storage.get(userKey(PREFIX, userId), null);
  if (!raw || typeof raw !== 'object') return emptyCart();
  const items = Array.isArray(raw.items) ? raw.items
    .filter((i) => i && i.productId && toInt(i.qty, 0) > 0)
    .map((i) => ({
      key: lineKey(i.productId, i.color, i.size),
      productId: String(i.productId),
      qty: Math.min(HARD_MAX_QTY, toInt(i.qty, 1)),
      color: i.color ?? null,
      size: i.size ?? null,
      addedAt: i.addedAt || null
    })) : [];
  return {
    items,
    couponCode: typeof raw.couponCode === 'string' && raw.couponCode ? raw.couponCode : null,
    shippingMethodId: raw.shippingMethodId || null,
    region: raw.region || null
  };
}

function save(cart, reason, userId = sessionUserId()) {
  storage.set(userKey(PREFIX, userId), cart);
  if (reason) emit('cart:changed', { reason, cart: cloneCart(cart) });
  return cloneCart(cart);
}

function cloneCart(cart) {
  return {
    ...cart,
    items: cart.items.map((i) => ({ ...i }))
  };
}

/**
 * Stable line key for a product variant.
 * @param {string} productId
 * @param {string|null} [color]
 * @param {string|null} [size]
 * @returns {string}
 */
export function lineKey(productId, color = null, size = null) {
  return `${productId}|${color ?? ''}|${size ?? ''}`;
}

function product(id) {
  ensureReadySync();
  return T(TABLES.products).find(id) || null;
}

/** Max quantity allowed for a line, considering stock and settings. */
function maxQtyFor(p) {
  const perLine = getSettings().maxQtyPerLine || 10;
  const stock = Math.max(0, toInt(p?.stock, 0));
  return Math.min(perLine, stock, HARD_MAX_QTY);
}

/* ------------------------------------------------------------------------ */
/* Public API                                                               */
/* ------------------------------------------------------------------------ */

/**
 * Current cart (a copy; mutate via the API).
 * @returns {Cart}
 */
export function getCart() {
  return cloneCart(load());
}

/**
 * Number of units in the cart.
 * @returns {number}
 */
export function cartCount() {
  return load().items.reduce((s, i) => s + i.qty, 0);
}

/**
 * Add a product (variant) to the cart. Quantity is clamped to available stock
 * and the per-line maximum; the result says whether it was clamped.
 *
 * @param {string} productId
 * @param {number} [qty=1]
 * @param {{color?: string|null, size?: string|null}} [options]
 * @returns {{ok: boolean, message: string, qty: number, key: string|null, cart: Cart}}
 */
export function addToCart(productId, qty = 1, options = {}) {
  const p = product(productId);
  const cart = load();
  if (!p || p.active === false || p.status === 'archived' || p.status === 'draft') {
    return { ok: false, message: 'This product is not available.', qty: 0, key: null, cart: cloneCart(cart) };
  }
  const want = toInt(qty, 1);
  if (want === null || want < 1) {
    return { ok: false, message: 'Quantity must be at least 1.', qty: 0, key: null, cart: cloneCart(cart) };
  }
  const color = normalizeOption(options.color, p.colors);
  const size = normalizeOption(options.size, p.sizes);
  if (Array.isArray(p.sizes) && p.sizes.length > 1 && options.size && size === null) {
    return { ok: false, message: 'Please choose a valid size.', qty: 0, key: null, cart: cloneCart(cart) };
  }

  const max = maxQtyFor(p);
  // Stock is shared across variants of the same product.
  const inCartOther = cart.items.filter((i) => i.productId === p.id).reduce((s, i) => s + i.qty, 0);
  const key = lineKey(p.id, color, size);
  const existing = cart.items.find((i) => i.key === key);
  const stockLeft = Math.max(0, toInt(p.stock, 0) - inCartOther);
  if (stockLeft <= 0) {
    return { ok: false, message: max === 0 ? 'Sorry, this item is out of stock.' : 'You already have all available stock in your cart.', qty: existing ? existing.qty : 0, key, cart: cloneCart(cart) };
  }
  const current = existing ? existing.qty : 0;
  const allowed = Math.min(want, stockLeft, Math.max(0, max - current));
  if (allowed <= 0) {
    return { ok: false, message: `You can buy at most ${max} of this item.`, qty: current, key, cart: cloneCart(cart) };
  }
  if (existing) existing.qty += allowed;
  else cart.items.push({ key, productId: p.id, qty: allowed, color, size, addedAt: new Date().toISOString() });
  const saved = save(cart, 'add');
  const clamped = allowed < want;
  return {
    ok: true,
    message: clamped ? `Only ${allowed} could be added (limited stock).` : `${p.name} added to cart.`,
    qty: current + allowed,
    key,
    cart: saved
  };
}

/** Match an option case-insensitively against the product's list. */
function normalizeOption(value, list) {
  if (value === undefined || value === null || value === '') {
    return Array.isArray(list) && list.length === 1 ? optionName(list[0]) : null;
  }
  if (!Array.isArray(list) || !list.length) return null;
  const v = String(value).toLowerCase();
  const hit = list.find((x) => optionName(x).toLowerCase() === v);
  return hit !== undefined ? optionName(hit) : null;
}

function optionName(x) {
  return x && typeof x === 'object' ? String(x.name ?? x.id ?? '') : String(x);
}

/**
 * Set quantity for a line. qty <= 0 removes it; qty is clamped to stock.
 * @param {string} key
 * @param {number} qty
 * @returns {{ok: boolean, message: string, qty: number, cart: Cart}}
 */
export function updateQty(key, qty) {
  const cart = load();
  const line = cart.items.find((i) => i.key === key);
  if (!line) return { ok: false, message: 'Item is no longer in your cart.', qty: 0, cart: cloneCart(cart) };
  const n = toInt(qty, 0);
  if (n <= 0) {
    cart.items = cart.items.filter((i) => i.key !== key);
    return { ok: true, message: 'Item removed.', qty: 0, cart: save(cart, 'remove') };
  }
  const p = product(line.productId);
  const others = cart.items.filter((i) => i.productId === line.productId && i.key !== key)
    .reduce((s, i) => s + i.qty, 0);
  const max = p ? Math.min(maxQtyFor(p), Math.max(0, toInt(p.stock, 0) - others)) : 0;
  if (max <= 0) {
    cart.items = cart.items.filter((i) => i.key !== key);
    return { ok: false, message: 'This item is out of stock and was removed.', qty: 0, cart: save(cart, 'remove') };
  }
  line.qty = Math.min(n, max);
  const saved = save(cart, 'update');
  return {
    ok: line.qty === n,
    message: line.qty === n ? 'Quantity updated.' : `Only ${line.qty} available.`,
    qty: line.qty,
    cart: saved
  };
}

/**
 * Remove a line.
 * @param {string} key
 * @returns {Cart}
 */
export function removeFromCart(key) {
  const cart = load();
  const before = cart.items.length;
  cart.items = cart.items.filter((i) => i.key !== key);
  return before === cart.items.length ? cloneCart(cart) : save(cart, 'remove');
}

/**
 * Empty the cart (keeps the chosen shipping method/region, drops coupon).
 * @returns {Cart}
 */
export function clearCart() {
  const cart = load();
  return save({ ...emptyCart(), shippingMethodId: cart.shippingMethodId, region: cart.region }, 'clear');
}

/**
 * Find a coupon by code (case-insensitive).
 * @param {string} code
 * @returns {object|null}
 */
export function findCoupon(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return null;
  ensureReadySync();
  return T(TABLES.coupons).where((x) => String(x.code).toUpperCase() === c)[0] || null;
}

/** Subtotal of the stored cart using current product prices. */
function currentSubtotal(cart) {
  return calcSubtotal(cart.items.map((i) => ({ price: product(i.productId)?.price || 0, qty: i.qty })));
}

/**
 * Apply a coupon code to the cart after validating it (active, not expired,
 * minimum subtotal, usage limit).
 * @param {string} code
 * @returns {{ok: boolean, message: string}}
 */
export function applyCoupon(code) {
  const cart = load();
  if (!cart.items.length) return { ok: false, message: 'Add items to your cart before applying a coupon.' };
  const coupon = findCoupon(code);
  if (!coupon) return { ok: false, message: 'That coupon code is not valid.' };
  const res = validateCoupon(coupon, currentSubtotal(cart));
  if (!res.ok) return { ok: false, message: res.message };
  if (cart.couponCode === coupon.code) return { ok: true, message: `Coupon ${coupon.code} is already applied.` };
  cart.couponCode = coupon.code;
  save(cart, 'coupon');
  return { ok: true, message: coupon.description ? `${coupon.code}: ${coupon.description}` : `Coupon ${coupon.code} applied.` };
}

/**
 * Remove the applied coupon.
 * @returns {Cart}
 */
export function removeCoupon() {
  const cart = load();
  if (!cart.couponCode) return cloneCart(cart);
  cart.couponCode = null;
  return save(cart, 'coupon');
}

/**
 * Available shipping methods.
 * @returns {object[]}
 */
export function listShippingMethods() {
  return Array.isArray(shippingMethods) ? shippingMethods.slice() : [];
}

function resolveMethod(id) {
  const methods = listShippingMethods();
  return methods.find((m) => m.id === id) || methods[0] || null;
}

/**
 * Choose a shipping method.
 * @param {string} id
 * @returns {Cart}
 * @throws {ServiceError} for unknown ids
 */
export function setShippingMethod(id) {
  if (!listShippingMethods().some((m) => m.id === id)) throw new ServiceError('Unknown shipping method.', 'invalid');
  const cart = load();
  cart.shippingMethodId = id;
  return save(cart, 'shipping');
}

/**
 * Set the tax region used for estimates (checkout sets it from the address).
 * @param {string|null} region
 * @returns {Cart}
 */
export function setRegion(region) {
  const cart = load();
  cart.region = region ? String(region) : null;
  return save(cart, 'region');
}

/**
 * Cart with resolved products and computed totals. Lines whose product was
 * deleted are dropped (and the stored cart is repaired). Lines exceeding
 * stock are flagged with `issue` but kept so the user can fix them.
 *
 * @param {{region?: string, shippingMethodId?: string}} [overrides]
 * @returns {Promise<{lines:object[], subtotal:number, discount:number, shipping:number,
 *   tax:number, total:number, itemCount:number, coupon:object|null, couponMessage:string|null,
 *   shippingMethodId:string|null, shippingMethod:object|null, region:string|null,
 *   freeShippingRemaining:number, hasIssues:boolean}>}
 */
export async function getCartDetails(overrides = {}) {
  await ready(60);
  return getCartDetailsSync(overrides);
}

/**
 * Synchronous body of getCartDetails (used by orders.js).
 * @param {{region?: string, shippingMethodId?: string}} [overrides]
 * @returns {object}
 */
export function getCartDetailsSync(overrides = {}) {
  const cart = load();
  const lines = [];
  let repaired = false;
  for (const item of cart.items) {
    const p = product(item.productId);
    if (!p) {
      repaired = true;
      continue;
    }
    const stock = Math.max(0, toInt(p.stock, 0));
    let issue = null;
    if (p.active === false || p.status === 'archived' || p.status === 'draft') issue = 'unavailable';
    else if (stock === 0) issue = 'out_of_stock';
    else if (item.qty > stock) issue = 'insufficient_stock';
    lines.push({
      key: item.key,
      product: p,
      productId: p.id,
      qty: item.qty,
      color: item.color,
      size: item.size,
      price: p.price,
      lineTotal: p.price * item.qty,
      available: stock,
      issue
    });
  }
  if (repaired) {
    cart.items = cart.items.filter((i) => product(i.productId));
    save(cart, 'repair');
  }

  const settings = getSettings();
  const method = resolveMethod(overrides.shippingMethodId || cart.shippingMethodId);
  const region = overrides.region || cart.region || settings.defaultRegion || null;
  let coupon = cart.couponCode ? findCoupon(cart.couponCode) : null;
  const totals = calcTotals({
    lines,
    coupon,
    shippingMethod: method,
    region,
    taxRate: settings.taxRate,
    freeShippingThreshold: settings.freeShippingThreshold
  });
  let couponMessage = null;
  if (cart.couponCode && !coupon) couponMessage = 'Coupon no longer exists.';
  else if (totals.couponStatus && !totals.couponStatus.ok) couponMessage = totals.couponStatus.message;
  if (couponMessage) coupon = coupon ? { ...coupon, invalid: true } : null;

  return {
    lines,
    subtotal: totals.subtotal,
    discount: totals.discount,
    shipping: totals.shipping,
    shippingDiscount: totals.shippingDiscount,
    tax: totals.tax,
    taxRate: totals.taxRate,
    total: totals.total,
    itemCount: lines.reduce((s, l) => s + l.qty, 0),
    coupon,
    couponCode: cart.couponCode,
    couponMessage,
    shippingMethodId: method ? method.id : null,
    shippingMethod: method,
    region,
    freeShippingRemaining: amountToFreeShipping(totals.subtotal - totals.discount, method, settings.freeShippingThreshold),
    hasIssues: lines.some((l) => l.issue)
  };
}

/* ------------------------------------------------------------------------ */
/* Guest -> account merge                                                   */
/* ------------------------------------------------------------------------ */

/**
 * Merge the guest cart into a user's cart and empty the guest cart.
 * Quantities are summed per line key and clamped to stock / per-line max.
 * The user's coupon wins; otherwise the guest coupon is carried over.
 * @param {string} userId
 * @returns {Cart} merged cart
 */
export function mergeGuestCart(userId) {
  if (!userId) return getCart();
  const guest = load(null);
  if (!guest.items.length && !guest.couponCode) return cloneCart(load(userId));
  const mine = load(userId);
  for (const g of guest.items) {
    const p = product(g.productId);
    if (!p) continue;
    const existing = mine.items.find((i) => i.key === g.key);
    const sameProduct = mine.items.filter((i) => i.productId === g.productId && i.key !== g.key)
      .reduce((s, i) => s + i.qty, 0);
    const cap = Math.min(maxQtyFor(p), Math.max(0, toInt(p.stock, 0) - sameProduct));
    if (cap <= 0) continue;
    if (existing) existing.qty = Math.min(cap, existing.qty + g.qty);
    else mine.items.push({ ...g, qty: Math.min(cap, g.qty) });
  }
  if (!mine.couponCode && guest.couponCode) mine.couponCode = guest.couponCode;
  if (!mine.shippingMethodId && guest.shippingMethodId) mine.shippingMethodId = guest.shippingMethodId;
  storage.set(userKey(PREFIX, null), emptyCart());
  return save(mine, null, userId);
}

try {
  bus.on('auth:changed', (payload) => {
    const type = payload && payload.type;
    const user = payload && payload.user;
    if ((type === 'login' || type === 'register') && user && user.id) {
      const merged = mergeGuestCart(user.id);
      emit('cart:changed', { reason: 'merge', cart: merged });
    } else if (type === 'logout') {
      emit('cart:changed', { reason: 'logout', cart: getCart() });
    }
  });
} catch {
  /* bus unavailable */
}
