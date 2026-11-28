/**
 * @file Recently viewed products (per user/guest, newest first, capped).
 */

import { T, TABLES, ensureReadySync, storage, userKey, readList, emit } from './_internal.js';

const PREFIX = 'recent';
const MAX = 20;

/**
 * Record a product view (moves it to the front).
 * @param {string} productId
 * @returns {string[]} updated ids
 */
export function trackView(productId) {
  if (!productId) return getRecentlyViewedIds();
  const key = userKey(PREFIX);
  const ids = readList(key).filter((x) => typeof x === 'string' && x !== productId);
  ids.unshift(String(productId));
  const next = ids.slice(0, MAX);
  storage.set(key, next);
  emit('recently:changed', { ids: next });
  return next;
}

/**
 * Recently viewed ids, newest first.
 * @param {number} [n=MAX]
 * @returns {string[]}
 */
export function getRecentlyViewedIds(n = MAX) {
  return readList(userKey(PREFIX)).filter((x) => typeof x === 'string').slice(0, Math.max(0, n));
}

/**
 * Recently viewed products (existing, active), newest first.
 * @param {number} [n=8]
 * @param {{exclude?: string}} [opts] e.g. exclude the product being viewed
 * @returns {object[]}
 */
export function getRecentlyViewed(n = 8, opts = {}) {
  ensureReadySync();
  const t = T(TABLES.products);
  const out = [];
  for (const id of getRecentlyViewedIds(MAX)) {
    if (id === opts.exclude) continue;
    const p = t.find(id);
    if (p && p.active !== false && p.status !== 'archived') out.push(p);
    if (out.length >= n) break;
  }
  return out;
}

/** Forget the history. */
export function clearRecentlyViewed() {
  storage.set(userKey(PREFIX), []);
  emit('recently:changed', { ids: [] });
}
