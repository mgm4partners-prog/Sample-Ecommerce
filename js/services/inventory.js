/**
 * @file Inventory: stock reads, audited adjustments, low-stock report.
 *
 * Every change goes through `adjustStock`/`setStock`, which writes an entry to
 * the `stock_history` table: `{ productId, delta, before, after, reason,
 * orderId?, userId, at }`. Stock never goes below zero: an adjustment that
 * would do so is rejected (orders.js validates up-front, but this is the last
 * line of defence). Emits `catalog:changed` with `{ type:'stock', productId }`.
 */

import {
  T, TABLES, ServiceError, ready, ensureReadySync, emit, sessionUserId, nowIso, toInt
} from './_internal.js';

/** Max history rows retained per product (older ones are pruned). */
const HISTORY_LIMIT = 200;

/**
 * Current stock for a product (0 for unknown products).
 * @param {string} productId
 * @returns {number}
 */
export function getStock(productId) {
  ensureReadySync();
  const p = T(TABLES.products).find(productId);
  return p ? Math.max(0, toInt(p.stock, 0)) : 0;
}

/**
 * Stock status label for UI badges.
 * @param {string} productId
 * @param {number} [threshold=5]
 * @returns {'in_stock'|'low_stock'|'out_of_stock'}
 */
export function stockStatus(productId, threshold = 5) {
  const s = getStock(productId);
  if (s <= 0) return 'out_of_stock';
  if (s <= threshold) return 'low_stock';
  return 'in_stock';
}

/**
 * Apply a stock delta synchronously (used by orders to keep a batch atomic).
 * @param {string} productId
 * @param {number} delta
 * @param {string} reason
 * @param {{orderId?: string, silent?: boolean}} [meta]
 * @returns {{productId:string, before:number, after:number}}
 * @throws {ServiceError} not_found | invalid | insufficient_stock
 */
export function applyStockDelta(productId, delta, reason, meta = {}) {
  ensureReadySync();
  const d = toInt(delta);
  if (d === null) throw new ServiceError('Stock change must be a whole number.', 'invalid');
  const products = T(TABLES.products);
  const p = products.find(productId);
  if (!p) throw new ServiceError('Product not found.', 'not_found', { productId });
  const before = Math.max(0, toInt(p.stock, 0));
  const after = before + d;
  if (after < 0) {
    throw new ServiceError(`Only ${before} of "${p.name}" left in stock.`, 'insufficient_stock',
      { productId, available: before, requested: -d });
  }
  if (d !== 0) {
    products.update(productId, { stock: after });
    recordHistory({
      productId, delta: d, before, after,
      reason: String(reason || 'adjustment').slice(0, 120),
      orderId: meta.orderId || null
    });
    if (!meta.silent) emit('catalog:changed', { type: 'stock', productId, stock: after });
  }
  return { productId, before, after };
}

function recordHistory(entry) {
  const t = T(TABLES.stockHistory);
  t.insert({ ...entry, userId: sessionUserId(), at: nowIso() });
  // Prune: keep the newest HISTORY_LIMIT rows for this product.
  const rows = t.where((r) => r.productId === entry.productId);
  if (rows.length > HISTORY_LIMIT) {
    rows.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    for (const r of rows.slice(0, rows.length - HISTORY_LIMIT)) t.remove(r.id);
  }
}

/**
 * Adjust stock by `delta` (positive = restock, negative = remove).
 * @param {string} productId
 * @param {number} delta
 * @param {string} [reason='manual adjustment']
 * @returns {Promise<{productId:string, before:number, after:number}>}
 */
export async function adjustStock(productId, delta, reason = 'manual adjustment') {
  await ready();
  return applyStockDelta(productId, delta, reason);
}

/**
 * Set absolute stock (records the implied delta).
 * @param {string} productId
 * @param {number} qty
 * @param {string} [reason='stock count']
 * @returns {Promise<{productId:string, before:number, after:number}>}
 */
export async function setStock(productId, qty, reason = 'stock count') {
  await ready();
  const target = toInt(qty);
  if (target === null || target < 0) throw new ServiceError('Stock must be a non-negative whole number.', 'invalid');
  return applyStockDelta(productId, target - getStock(productId), reason);
}

/**
 * Products at or below the threshold, lowest stock first.
 * @param {number} [threshold=5]
 * @returns {object[]} products (with `stock`)
 */
export function lowStock(threshold = 5) {
  ensureReadySync();
  const th = Math.max(0, toInt(threshold, 5));
  return T(TABLES.products)
    .where((p) => p.active !== false && p.status !== 'archived' && toInt(p.stock, 0) <= th)
    .sort((a, b) => toInt(a.stock, 0) - toInt(b.stock, 0) || String(a.name).localeCompare(String(b.name)));
}

/**
 * Stock movement history for a product, newest first.
 * @param {string} productId
 * @returns {object[]}
 */
export function stockHistory(productId) {
  ensureReadySync();
  return T(TABLES.stockHistory)
    .where((r) => r.productId === productId)
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/**
 * Inventory summary for the admin dashboard.
 * @param {number} [threshold=5]
 * @returns {{products:number, units:number, value:number, outOfStock:number, lowStock:number}}
 *   `value` = sum(price * stock) in cents
 */
export function inventorySummary(threshold = 5) {
  ensureReadySync();
  let units = 0;
  let value = 0;
  let out = 0;
  let low = 0;
  const rows = T(TABLES.products).where((p) => p.active !== false && p.status !== 'archived');
  for (const p of rows) {
    const s = Math.max(0, toInt(p.stock, 0));
    units += s;
    value += s * (p.price || 0);
    if (s === 0) out += 1;
    else if (s <= threshold) low += 1;
  }
  return { products: rows.length, units, value, outOfStock: out, lowStock: low };
}
