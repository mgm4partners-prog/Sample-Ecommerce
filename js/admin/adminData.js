/**
 * ShopLite admin — data access helpers.
 *
 * The services layer covers storefront needs (listing, checkout, ...). The
 * admin also needs raw CRUD over whole tables (create/edit products, manage
 * coupons, moderate reviews, list customers). Those operations go straight to
 * the mock backend via `db.table(name)` — which is part of the core contract —
 * and then emit the standard bus events so storefront caches stay fresh.
 *
 * Aggregations shared by several admin pages (customer roll-ups, revenue
 * filtering, lookups by id) also live here so every page computes them the
 * same way.
 *
 * @module admin/adminData
 */
import { db } from '../core/db.js';
import { bus } from '../core/events.js';
import { listOrders } from '../services/orders.js';
import {
  createProduct as catalogCreate,
  updateProduct as catalogUpdate,
  deleteProduct as catalogDelete,
} from '../services/catalog.js';

/**
 * Table names used by the services layer (mirrors services/_internal.js).
 * Kept here so admin code never hard-codes strings in many places.
 */
export const TABLES = Object.freeze({
  products: 'products',
  categories: 'categories',
  brands: 'brands',
  reviews: 'reviews',
  coupons: 'coupons',
  users: 'users',
  orders: 'orders',
  stockHistory: 'stock_history',
});

/** Order statuses that do not count as revenue. */
export const NON_REVENUE_STATUSES = new Set(['cancelled', 'refunded']);

/**
 * Get a db Table by logical name.
 * @param {keyof typeof TABLES} name
 */
export function table(name) {
  return db.table(TABLES[name] || name);
}

/**
 * Read every row of a table; never throws.
 * @param {keyof typeof TABLES} name
 * @returns {Promise<object[]>}
 */
export async function allRows(name) {
  try {
    const rows = await table(name).all();
    return Array.isArray(rows) ? rows : [];
  } catch (err) {
    console.warn(`[admin] could not read table "${name}"`, err);
    return [];
  }
}

/** @returns {Promise<object[]>} every product (including out of stock) */
export const allProducts = () => allRows('products');
/** @returns {Promise<object[]>} every review (all moderation states) */
export const allReviews = () => allRows('reviews');
/** @returns {Promise<object[]>} every coupon */
export const allCoupons = () => allRows('coupons');
/** @returns {Promise<object[]>} every category */
export const allCategories = () => allRows('categories');
/** @returns {Promise<object[]>} every brand */
export const allBrands = () => allRows('brands');

/**
 * Every user account with secrets stripped (password hash/salt never leave
 * this module).
 * @returns {Promise<object[]>}
 */
export async function allUsers() {
  const rows = await allRows('users');
  // eslint-disable-next-line no-unused-vars
  return rows.map(({ passwordHash, salt, password, ...safe }) => safe);
}

/**
 * Every order, newest first. Combines the service listing (which may include
 * analytics-seeded historical orders) with the raw table, de-duplicated by id.
 * @returns {Promise<object[]>}
 */
export async function allOrders() {
  const byId = new Map();
  try {
    const listed = await listOrders();
    (Array.isArray(listed) ? listed : listed?.items || []).forEach((o) => o && byId.set(o.id, o));
  } catch (err) {
    console.warn('[admin] listOrders failed, falling back to table', err);
  }
  (await allRows('orders')).forEach((o) => { if (o && !byId.has(o.id)) byId.set(o.id, o); });
  return [...byId.values()].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/**
 * Build a Map keyed by `key` (default `id`).
 * @template T
 * @param {T[]} rows
 * @param {string} [key='id']
 * @returns {Map<string, T>}
 */
export function indexBy(rows, key = 'id') {
  const map = new Map();
  for (const r of rows || []) if (r && r[key] !== undefined) map.set(r[key], r);
  return map;
}

/** @returns {number} order grand total in cents */
export function orderTotal(order) {
  return Number(order?.totals?.total ?? order?.total ?? 0) || 0;
}

/** @returns {number} number of units in an order */
export function orderUnits(order) {
  return (order?.lines || []).reduce((a, l) => a + (Number(l.qty) || 0), 0);
}

/** @returns {boolean} whether the order counts toward revenue */
export function isRevenueOrder(order) {
  return !NON_REVENUE_STATUSES.has(order?.status);
}

/**
 * Best-effort display name for the person behind an order.
 * @param {object} order
 * @param {Map<string, object>} [usersById]
 * @returns {string}
 */
export function orderCustomerName(order, usersById) {
  const u = usersById && order?.userId ? usersById.get(order.userId) : null;
  return u?.name || order?.address?.name || order?.address?.fullName || order?.customerName || 'Guest';
}

/**
 * Best-effort email for the person behind an order.
 * @param {object} order
 * @param {Map<string, object>} [usersById]
 * @returns {string}
 */
export function orderCustomerEmail(order, usersById) {
  const u = usersById && order?.userId ? usersById.get(order.userId) : null;
  return u?.email || order?.address?.email || order?.email || '';
}

/**
 * Derive a stable customer id for orders without an account (guests and
 * analytics-generated history): their userId if any, else a slug of the name.
 * @param {object} order
 * @returns {string}
 */
export function customerKeyFor(order) {
  if (order?.userId) return String(order.userId);
  const name = String(order?.address?.name || order?.address?.fullName || 'guest').toLowerCase();
  return `guest:${name.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'guest'}`;
}

/**
 * Roll orders up into one record per customer. Registered users without
 * orders are included; order-only customers (guests / generated history)
 * are synthesised from the order address.
 *
 * @param {object[]} users  safe user records
 * @param {object[]} orders
 * @returns {Array<{ id:string, name:string, email:string, role:string, isGuest:boolean,
 *   createdAt:string|null, orders:number, spent:number, aov:number, lastOrderAt:string|null,
 *   firstOrderAt:string|null, region:string, orderList:object[] }>}
 */
export function buildCustomers(users, orders) {
  const map = new Map();
  for (const u of users || []) {
    map.set(String(u.id), {
      id: String(u.id), name: u.name || '(no name)', email: u.email || '', role: u.role || 'customer',
      phone: u.phone || '', isGuest: false, createdAt: u.createdAt || null,
      orders: 0, spent: 0, aov: 0, lastOrderAt: null, firstOrderAt: null, region: '', orderList: [],
    });
  }
  for (const o of orders || []) {
    const key = customerKeyFor(o);
    let c = map.get(key);
    if (!c) {
      c = {
        id: key, name: o.address?.name || o.address?.fullName || 'Guest', email: o.address?.email || o.email || '',
        role: 'guest', phone: o.address?.phone || '', isGuest: true, createdAt: null,
        orders: 0, spent: 0, aov: 0, lastOrderAt: null, firstOrderAt: null, region: '', orderList: [],
      };
      map.set(key, c);
    }
    c.orderList.push(o);
    c.orders += 1;
    if (isRevenueOrder(o)) c.spent += orderTotal(o);
    const at = o.createdAt || null;
    if (at && (!c.lastOrderAt || at > c.lastOrderAt)) { c.lastOrderAt = at; c.region = o.address?.region || o.address?.state || c.region; }
    if (at && (!c.firstOrderAt || at < c.firstOrderAt)) c.firstOrderAt = at;
  }
  for (const c of map.values()) {
    const paidOrders = c.orderList.filter(isRevenueOrder).length;
    c.aov = paidOrders ? Math.round(c.spent / paidOrders) : 0;
    if (!c.createdAt) c.createdAt = c.firstOrderAt;
    c.orderList.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }
  return [...map.values()];
}

/* ------------------------------------------------------------------------ */
/* Mutations (admin-only writes)                                             */
/* ------------------------------------------------------------------------ */

/** Notify the app that catalog data changed (search indexes, caches). */
export function emitCatalogChanged(detail = {}) {
  bus.emit('catalog:changed', { source: 'admin', ...detail });
}

/**
 * Create a product (validated by the catalog service, which throws a
 * ServiceError with `details.field` on invalid input).
 * @param {object} data product fields
 * @returns {Promise<object>} the stored product
 */
export async function createProduct(data) {
  return catalogCreate(data);
}

/**
 * Patch a product (validated by the catalog service).
 * @param {string} id
 * @param {object} patch
 * @returns {Promise<object|null>}
 */
export async function updateProduct(id, patch) {
  return catalogUpdate(id, patch);
}

/**
 * Patch many products at once (bulk actions).
 * @param {string[]} ids
 * @param {object|((p:object)=>object)} patch static patch or per-product fn
 * @returns {Promise<number>} number of updated rows
 */
export async function updateProducts(ids, patch) {
  const t = table('products');
  let n = 0;
  for (const id of ids) {
    const p = typeof patch === 'function' ? patch(await t.find(id)) : patch;
    if (!p) continue;
    try {
      if (await catalogUpdate(id, p)) n += 1;
    } catch (err) {
      console.warn('[admin] bulk update skipped', id, err);
    }
  }
  return n;
}

/**
 * Delete products. Products referenced by orders are archived instead
 * (handled by the catalog service) so order history stays intact.
 * @param {string[]} ids
 * @returns {Promise<{removed:number, archived:number}>}
 */
export async function removeProducts(ids) {
  let removed = 0;
  let archived = 0;
  for (const id of ids) {
    const r = await catalogDelete(id);
    if (r?.removed) removed += 1;
    if (r?.archived) archived += 1;
  }
  return { removed, archived };
}

/**
 * Generate the next free product id in the `p_0001` style.
 * @param {object[]} products
 * @returns {string}
 */
export function nextProductId(products) {
  let max = 0;
  for (const p of products || []) {
    const m = /^p_(\d+)$/.exec(String(p.id));
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `p_${String(max + 1).padStart(4, '0')}`;
}

/**
 * Generate a unique SKU from a product name.
 * @param {string} name
 * @param {object[]} products existing products (to avoid collisions)
 * @returns {string}
 */
export function suggestSku(name, products) {
  const base = String(name || 'ITEM').toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 6) || 'ITEM';
  const taken = new Set((products || []).map((p) => p.sku));
  for (let i = 1; i < 10000; i++) {
    const sku = `SKU-${base}-${String(i).padStart(3, '0')}`;
    if (!taken.has(sku)) return sku;
  }
  return `SKU-${base}-${Date.now()}`;
}
