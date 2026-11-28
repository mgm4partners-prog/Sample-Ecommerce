/**
 * @file Recommendations built from catalog similarity, the shopper's own
 * signals (recently viewed, wishlist, cart, past orders) and order
 * co-occurrence ("frequently bought together").
 */

import { T, TABLES, ready, sessionUserId, hash32, orderDate } from './_internal.js';
import {
  getRelated, getBestSellers, isActive, similarity, listCategories, salesByProduct, popularity
} from './catalog.js';
import { getRecentlyViewedIds } from './recently.js';
import { getWishlist } from './wishlist.js';
import { getCart } from './cart.js';

/**
 * Products similar to `productId`, diversified so no more than half of the
 * results share the source's brand.
 * @param {string} productId
 * @param {number} [n=8]
 * @returns {Promise<object[]>}
 */
export async function forProduct(productId, n = 8) {
  const pool = await getRelated(productId, n * 3);
  const src = T(TABLES.products).find(productId);
  if (!src) return pool.slice(0, n);
  const maxSameBrand = Math.max(1, Math.floor(n / 2));
  const out = [];
  const deferred = [];
  let sameBrand = 0;
  for (const p of pool) {
    if (p.brandId === src.brandId) {
      if (sameBrand >= maxSameBrand) {
        deferred.push(p);
        continue;
      }
      sameBrand += 1;
    }
    out.push(p);
    if (out.length >= n) break;
  }
  return out.concat(deferred).slice(0, n);
}

/**
 * Personalised picks for the current shopper. Builds a weighted interest
 * profile over categories/brands/tags from views (1), wishlist (2), cart (3)
 * and purchases (3, decaying with age), then scores active, in-stock
 * products not already owned/in cart. Falls back to best sellers.
 * @param {number} [n=8]
 * @returns {Promise<object[]>}
 */
export async function forUser(n = 8) {
  await ready();
  const products = T(TABLES.products);
  const signals = []; // [productId, weight]
  getRecentlyViewedIds(20).forEach((id, i) => signals.push([id, 1 * (1 - i / 25)]));
  getWishlist().forEach((id) => signals.push([id, 2]));
  const inCart = new Set(getCart().items.map((i) => i.productId));
  inCart.forEach((id) => signals.push([id, 3]));

  const uid = sessionUserId();
  const purchased = new Set();
  if (uid) {
    const now = Date.now();
    for (const o of T(TABLES.orders).where((x) => x.userId === uid && x.status !== 'cancelled')) {
      const ageDays = Math.max(0, (now - Date.parse(orderDate(o))) / 86400000);
      const decay = 1 / (1 + ageDays / 60);
      for (const l of o.lines || []) {
        purchased.add(l.productId);
        signals.push([l.productId, 3 * decay]);
      }
    }
  }

  if (!signals.length) return getBestSellers(n);

  const cats = new Map();
  const brands = new Map();
  const tags = new Map();
  const bump = (m, k, w) => m.set(k, (m.get(k) || 0) + w);
  const catsById = new Map(listCategories().map((c) => [c.id, c]));
  for (const [id, w] of signals) {
    const p = products.find(id);
    if (!p) continue;
    bump(cats, p.categoryId, w);
    const parent = catsById.get(p.categoryId)?.parentId;
    if (parent) bump(cats, parent, w * 0.4);
    bump(brands, p.brandId, w * 0.6);
    for (const t of p.tags || []) bump(tags, String(t).toLowerCase(), w * 0.3);
  }

  const seen = new Set(signals.map(([id]) => id));
  const sales = salesByProduct();
  const scored = [];
  for (const p of products.all()) {
    if (!isActive(p) || (p.stock || 0) <= 0 || inCart.has(p.id) || purchased.has(p.id)) continue;
    let s = (cats.get(p.categoryId) || 0) * 3;
    const parent = catsById.get(p.categoryId)?.parentId;
    if (parent) s += (cats.get(parent) || 0);
    s += (brands.get(p.brandId) || 0) * 1.5;
    for (const t of p.tags || []) s += tags.get(String(t).toLowerCase()) || 0;
    if (s <= 0) continue;
    if (seen.has(p.id)) s *= 0.6; // already seen: still relevant, less novel
    s += popularity(p, sales) * 0.05;
    scored.push({ p, s });
  }
  scored.sort((a, b) => b.s - a.s || (a.p.id < b.p.id ? -1 : 1));
  const out = scored.slice(0, n).map((x) => x.p);
  if (out.length < n) {
    const have = new Set(out.map((p) => p.id));
    for (const p of await getBestSellers(n * 2)) {
      if (out.length >= n) break;
      if (!have.has(p.id) && !inCart.has(p.id)) out.push(p);
    }
  }
  return out;
}

/**
 * Products frequently bought together with `productId`, from order
 * co-occurrence (lift-weighted). When order data is thin, fills with
 * complementary items from sibling categories at a lower price point, picked
 * deterministically per product so the suggestion is stable.
 * @param {string} productId
 * @param {number} [n=3]
 * @returns {Promise<object[]>}
 */
export async function frequentlyBoughtTogether(productId, n = 3) {
  await ready();
  const products = T(TABLES.products);
  const src = products.find(productId);
  if (!src) return [];

  const co = new Map();
  const freq = new Map();
  let baskets = 0;
  for (const o of T(TABLES.orders).all()) {
    if (o.status === 'cancelled') continue;
    const ids = [...new Set((o.lines || []).map((l) => l.productId))];
    if (ids.length < 2) continue;
    baskets += 1;
    for (const id of ids) freq.set(id, (freq.get(id) || 0) + 1);
    if (!ids.includes(productId)) continue;
    for (const id of ids) if (id !== productId) co.set(id, (co.get(id) || 0) + 1);
  }

  const out = [];
  const used = new Set([productId]);
  if (co.size && baskets) {
    const srcFreq = freq.get(productId) || 1;
    const ranked = [...co].map(([id, c]) => {
      const lift = (c / srcFreq) / ((freq.get(id) || 1) / baskets);
      return { id, score: c * Math.log2(1 + lift) };
    }).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
    for (const { id } of ranked) {
      const p = products.find(id);
      if (p && isActive(p) && (p.stock || 0) > 0) {
        out.push(p);
        used.add(id);
      }
      if (out.length >= n) return out;
    }
  }

  // Complementary fallback.
  const catsById = new Map(listCategories().map((c) => [c.id, c]));
  const parent = catsById.get(src.categoryId)?.parentId || src.categoryId;
  const candidates = products.all().filter((p) => !used.has(p.id) && isActive(p) && (p.stock || 0) > 0
    && p.categoryId !== src.categoryId
    && (catsById.get(p.categoryId)?.parentId || p.categoryId) === parent
    && p.price <= src.price * 0.8);
  const pool = candidates.length >= n ? candidates : products.all().filter((p) => !used.has(p.id)
    && isActive(p) && (p.stock || 0) > 0 && p.price <= src.price && p.categoryId !== src.categoryId);
  const seed = hash32(productId);
  pool
    .map((p) => ({ p, s: similarity(src, p, catsById) + ((hash32(p.id) ^ seed) % 1000) / 1000 }))
    .sort((a, b) => b.s - a.s)
    .slice(0, n - out.length)
    .forEach(({ p }) => out.push(p));
  return out;
}
