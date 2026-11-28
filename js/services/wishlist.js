/**
 * @file Wishlist (product ids), per user, in storage under
 * `wishlist:<userId|guest>`. The guest list is merged into the account on
 * login/register. Emits `wishlist:changed` with `{ ids, productId?, added? }`.
 */

import { T, TABLES, ensureReadySync, emit, bus, storage, userKey, sessionUserId, readList } from './_internal.js';

const PREFIX = 'wishlist';
const MAX_ITEMS = 200;

function load(userId = sessionUserId()) {
  return readList(userKey(PREFIX, userId)).filter((x) => typeof x === 'string');
}

function save(ids, userId = sessionUserId()) {
  storage.set(userKey(PREFIX, userId), ids.slice(0, MAX_ITEMS));
}

/**
 * Wishlisted product ids, most recently added first.
 * @returns {string[]}
 */
export function getWishlist() {
  return load();
}

/**
 * Wishlisted products that still exist.
 * @returns {object[]}
 */
export function getWishlistProducts() {
  ensureReadySync();
  const t = T(TABLES.products);
  return load().map((id) => t.find(id)).filter(Boolean);
}

/**
 * @param {string} id product id
 * @returns {boolean}
 */
export function isWishlisted(id) {
  return load().includes(id);
}

/**
 * Add or remove a product.
 * @param {string} id product id
 * @returns {boolean} true if the product is now in the wishlist
 */
export function toggleWishlist(id) {
  if (!id) return false;
  const ids = load();
  const idx = ids.indexOf(id);
  let added;
  if (idx >= 0) {
    ids.splice(idx, 1);
    added = false;
  } else {
    ensureReadySync();
    if (!T(TABLES.products).find(id)) return false; // unknown product
    ids.unshift(id);
    added = true;
  }
  save(ids);
  emit('wishlist:changed', { ids: ids.slice(), productId: id, added });
  return added;
}

/**
 * Remove a product if present.
 * @param {string} id
 * @returns {boolean} whether it was removed
 */
export function removeFromWishlist(id) {
  return isWishlisted(id) ? !toggleWishlist(id) : false;
}

/** Empty the wishlist. */
export function clearWishlist() {
  save([]);
  emit('wishlist:changed', { ids: [] });
}

/**
 * Merge guest wishlist into a user's (union, user order first).
 * @param {string} userId
 * @returns {string[]}
 */
export function mergeGuestWishlist(userId) {
  const guest = load(null);
  if (!userId || !guest.length) return load(userId);
  const mine = load(userId);
  const merged = mine.concat(guest.filter((id) => !mine.includes(id)));
  save(merged, userId);
  save([], null);
  return merged;
}

try {
  bus.on('auth:changed', (payload) => {
    const type = payload && payload.type;
    if ((type === 'login' || type === 'register') && payload.user) mergeGuestWishlist(payload.user.id);
    if (type === 'login' || type === 'register' || type === 'logout') emit('wishlist:changed', { ids: getWishlist() });
  });
} catch {
  /* bus unavailable */
}
