/**
 * @file Product comparison (max 4 products, device-wide in storage).
 * Emits `compare:changed` with `{ ids }`.
 */

import { T, TABLES, ensureReadySync, emit, storage, readList } from './_internal.js';
import { toast } from './notifications.js';

const KEY = 'compare';
/** Maximum number of products that can be compared at once. */
export const MAX_COMPARE = 4;

function load() {
  return readList(KEY).filter((x) => typeof x === 'string').slice(0, MAX_COMPARE);
}

function save(ids) {
  storage.set(KEY, ids);
  emit('compare:changed', { ids: ids.slice() });
}

/**
 * Product ids being compared (in insertion order).
 * @returns {string[]}
 */
export function getCompare() {
  return load();
}

/**
 * Products being compared (existing only).
 * @returns {object[]}
 */
export function getCompareProducts() {
  ensureReadySync();
  const t = T(TABLES.products);
  return load().map((id) => t.find(id)).filter(Boolean);
}

/** @param {string} id @returns {boolean} */
export function isCompared(id) {
  return load().includes(id);
}

/**
 * Add/remove a product. When the list is full, nothing is added, a warning
 * toast is shown and false is returned.
 * @param {string} id
 * @returns {boolean} true if the product is now in the compare list
 */
export function toggleCompare(id) {
  if (!id) return false;
  const ids = load();
  if (ids.includes(id)) {
    save(ids.filter((x) => x !== id));
    return false;
  }
  if (ids.length >= MAX_COMPARE) {
    toast(`You can compare up to ${MAX_COMPARE} products.`, 'warning');
    return false;
  }
  ensureReadySync();
  if (!T(TABLES.products).find(id)) return false;
  save(ids.concat(id));
  return true;
}

/** Clear the compare list. */
export function clearCompare() {
  save([]);
}

/**
 * Build a comparison matrix: union of spec keys with each product's value
 * and a flag for rows where values differ (UI can highlight differences).
 * @returns {{products: object[], rows: {key: string, values: string[], differs: boolean}[]}}
 */
export function compareMatrix() {
  const products = getCompareProducts();
  const keys = [];
  const seen = new Set();
  for (const p of products) {
    for (const k of Object.keys(p.specs || {})) {
      if (!seen.has(k)) {
        seen.add(k);
        keys.push(k);
      }
    }
  }
  const rows = keys.map((key) => {
    const values = products.map((p) => (p.specs && p.specs[key] !== undefined ? String(p.specs[key]) : '—'));
    return { key, values, differs: new Set(values).size > 1 };
  });
  return { products, rows };
}
