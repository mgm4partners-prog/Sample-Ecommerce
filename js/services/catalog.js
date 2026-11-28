/**
 * @file Product catalog: listing with filters, facets, sorting and
 * pagination; product/category/brand lookups; suggestions.
 *
 * Facet semantics (standard "faceted navigation" behaviour):
 *  - Every facet is computed over the products matching ALL active filters
 *    EXCEPT the facet's own filter, so selecting "Brand A" still shows counts
 *    for "Brand B" (OR within a facet, AND across facets).
 *  - `priceRange` ignores the price filter itself so the slider bounds are
 *    stable while dragging.
 *  - The category facet ignores the selected category and counts each product
 *    for its category and every ancestor.
 *
 * The search index is built once and cached; it is invalidated by
 * `catalog:changed` and also self-validates against a cheap signature of the
 * products table (count + latest updatedAt) so a db.reset() is picked up.
 */

import {
  T, TABLES, ServiceError, ready, ensureReadySync, emit, bus,
  toInt, toNum, toList, clampNum, orderDate
} from './_internal.js';
import { buildIndex, searchIndex, normalize } from './search.js';

const MAX_PAGE_SIZE = 100;
const INACTIVE = new Set(['draft', 'archived', 'inactive']);

/** Sort keys accepted by listProducts. */
export const SORTS = Object.freeze(['relevance', 'price-asc', 'price-desc', 'rating', 'newest', 'popular', 'name']);

/* ------------------------------------------------------------------------ */
/* Raw accessors                                                            */
/* ------------------------------------------------------------------------ */

/**
 * Is the product visible on the storefront?
 * @param {object} p
 * @returns {boolean}
 */
export function isActive(p) {
  return !!p && p.active !== false && !INACTIVE.has(p.status);
}

function allProducts(includeInactive = false) {
  ensureReadySync();
  const rows = T(TABLES.products).all();
  return includeInactive ? rows : rows.filter(isActive);
}

/* ------------------------------------------------------------------------ */
/* Search index cache                                                       */
/* ------------------------------------------------------------------------ */

let indexCache = null; // { sig, index }

function productsSignature(rows) {
  let latest = '';
  for (const p of rows) {
    const u = p.updatedAt || p.createdAt || '';
    if (u > latest) latest = u;
  }
  return `${rows.length}|${latest}`;
}

/**
 * Cached search index over active products (with brand/category names).
 * @returns {import('./search.js').SearchIndex}
 */
export function getIndex() {
  const rows = allProducts();
  const sig = productsSignature(rows);
  if (indexCache && indexCache.sig === sig) return indexCache.index;
  const brands = new Map(listBrands().map((b) => [b.id, b.name]));
  const categories = new Map(listCategories().map((c) => [c.id, c.name]));
  const index = buildIndex(rows, { brands, categories });
  indexCache = { sig, index };
  return index;
}

/** Drop cached derived data (index, popularity). */
export function invalidateCache() {
  indexCache = null;
  salesCache = null;
}

try {
  bus.on('catalog:changed', invalidateCache);
  bus.on('orders:changed', () => { salesCache = null; });
} catch {
  /* bus unavailable in some test harnesses */
}

/* ------------------------------------------------------------------------ */
/* Popularity                                                               */
/* ------------------------------------------------------------------------ */

let salesCache = null; // { sig, map: Map<productId, qty> }

/**
 * Units sold per product across non-cancelled/refunded orders (cached).
 * @returns {Map<string, number>}
 */
export function salesByProduct() {
  ensureReadySync();
  let orders = [];
  try {
    orders = T(TABLES.orders).all();
  } catch {
    orders = [];
  }
  const sig = `${orders.length}|${orders.length ? orderDate(orders[orders.length - 1]) : ''}`;
  if (salesCache && salesCache.sig === sig) return salesCache.map;
  const map = new Map();
  for (const o of orders) {
    if (o.status === 'cancelled' || o.status === 'refunded') continue;
    for (const l of o.lines || []) map.set(l.productId, (map.get(l.productId) || 0) + (l.qty || 0));
  }
  salesCache = { sig, map };
  return map;
}

/**
 * Popularity score blending sales, review volume and rating.
 * @param {object} p
 * @param {Map<string, number>} [sales]
 * @returns {number}
 */
export function popularity(p, sales = salesByProduct()) {
  const sold = sales.get(p.id) || 0;
  const reviews = p.reviewCount || 0;
  const rating = p.rating || 0;
  return sold * 4 + Math.log1p(reviews) * rating * 3 + (p.featured ? 2 : 0);
}

/* ------------------------------------------------------------------------ */
/* Categories & brands                                                      */
/* ------------------------------------------------------------------------ */

/** @returns {object[]} all categories */
export function listCategories() {
  ensureReadySync();
  return T(TABLES.categories).all();
}

/** @returns {object[]} all brands sorted by name */
export function listBrands() {
  ensureReadySync();
  return T(TABLES.brands).all().slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/**
 * Category by id or slug.
 * @param {string} idOrSlug
 * @returns {object|null}
 */
export function getCategory(idOrSlug) {
  if (!idOrSlug) return null;
  ensureReadySync();
  const t = T(TABLES.categories);
  return t.find(idOrSlug) || t.where((c) => c.slug === idOrSlug)[0] || null;
}

/**
 * Brand by id or slug.
 * @param {string} idOrSlug
 * @returns {object|null}
 */
export function getBrand(idOrSlug) {
  if (!idOrSlug) return null;
  ensureReadySync();
  const t = T(TABLES.brands);
  return t.find(idOrSlug) || t.where((b) => b.slug === idOrSlug)[0] || null;
}

/**
 * Categories as a tree: roots with nested `children` arrays (sorted by name).
 * Orphans whose parent is missing are treated as roots. Each node also gets
 * `productCount` (active products in the node and its descendants).
 * @returns {object[]}
 */
export function getCategoryTree() {
  const cats = listCategories();
  const nodes = new Map(cats.map((c) => [c.id, { ...c, children: [], productCount: 0 }]));
  const roots = [];
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : null;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  // Count products per category, then propagate to ancestors.
  for (const p of allProducts()) {
    for (const id of ancestorIds(p.categoryId, nodes)) {
      const n = nodes.get(id);
      if (n) n.productCount += 1;
    }
  }
  const sortRec = (list) => {
    list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    list.forEach((n) => sortRec(n.children));
  };
  sortRec(roots);
  return roots;
}

/**
 * Category id plus ancestors (cycle-safe).
 * @param {string} id
 * @param {Map<string, object>} byId
 * @returns {string[]}
 */
function ancestorIds(id, byId) {
  const out = [];
  const seen = new Set();
  let cur = id;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    out.push(cur);
    const c = byId.get(cur);
    cur = c ? c.parentId : null;
  }
  return out;
}

/**
 * Breadcrumb path from root to the category (inclusive).
 * @param {string} idOrSlug
 * @returns {object[]}
 */
export function getCategoryPath(idOrSlug) {
  const start = getCategory(idOrSlug);
  if (!start) return [];
  const byId = new Map(listCategories().map((c) => [c.id, c]));
  return ancestorIds(start.id, byId).map((id) => byId.get(id)).filter(Boolean).reverse();
}

/**
 * Ids of a category and all of its descendants.
 * @param {string} idOrSlug
 * @returns {Set<string>}
 */
export function descendantIds(idOrSlug) {
  const root = getCategory(idOrSlug);
  const out = new Set();
  if (!root) return out;
  const children = new Map();
  for (const c of listCategories()) {
    if (!c.parentId) continue;
    if (!children.has(c.parentId)) children.set(c.parentId, []);
    children.get(c.parentId).push(c.id);
  }
  const stack = [root.id];
  while (stack.length) {
    const id = stack.pop();
    if (out.has(id)) continue;
    out.add(id);
    for (const child of children.get(id) || []) stack.push(child);
  }
  return out;
}

/* ------------------------------------------------------------------------ */
/* listProducts                                                             */
/* ------------------------------------------------------------------------ */

/**
 * Normalise listProducts options (accepts strings from the URL query).
 * Brand / category may be given as id or slug.
 * @param {object} opts
 * @returns {object}
 */
export function normalizeQuery(opts = {}) {
  const q = String(opts.q ?? '').trim();
  const brandIds = toList(opts.brandIds ?? opts.brand).map((b) => {
    const brand = getBrand(b);
    return brand ? brand.id : b;
  });
  const catRaw = opts.categoryId ?? opts.cat ?? null;
  const category = catRaw ? getCategory(catRaw) : null;
  let minPrice = toInt(opts.minPrice ?? opts.min);
  let maxPrice = toInt(opts.maxPrice ?? opts.max);
  if (minPrice !== null && minPrice < 0) minPrice = 0;
  if (maxPrice !== null && maxPrice < 0) maxPrice = 0;
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) [minPrice, maxPrice] = [maxPrice, minPrice];
  const minRating = toNum(opts.minRating ?? opts.rating);
  const inStockRaw = opts.inStock ?? opts.stock;
  const inStock = inStockRaw === true || inStockRaw === 'true' || inStockRaw === '1' || inStockRaw === 1;
  let sort = SORTS.includes(opts.sort) ? opts.sort : (q ? 'relevance' : 'popular');
  return {
    q,
    categoryId: category ? category.id : (catRaw ? String(catRaw) : null),
    categoryMissing: !!catRaw && !category,
    brandIds,
    minPrice,
    maxPrice,
    minRating: minRating !== null ? clampNum(minRating, 0, 5) : null,
    inStock,
    onSale: opts.onSale === true || opts.onSale === 'true' || opts.onSale === '1',
    tags: toList(opts.tags).map((t) => t.toLowerCase()),
    colors: toList(opts.colors).map((c) => c.toLowerCase()),
    sizes: toList(opts.sizes).map((s) => s.toLowerCase()),
    sort,
    page: Math.max(1, toInt(opts.page, 1)),
    pageSize: clampNum(toInt(opts.pageSize, 24) || 24, 1, MAX_PAGE_SIZE),
    includeInactive: !!opts.includeInactive
  };
}

/**
 * Build predicate functions per filter so facets can exclude their own.
 * @param {object} nq normalised query
 * @returns {Object<string, (p: object) => boolean>}
 */
function buildPredicates(nq) {
  const preds = {};
  if (nq.categoryId) {
    const ids = nq.categoryMissing ? new Set() : descendantIds(nq.categoryId);
    preds.category = (p) => ids.has(p.categoryId);
  }
  if (nq.brandIds.length) {
    const set = new Set(nq.brandIds);
    preds.brand = (p) => set.has(p.brandId);
  }
  if (nq.minPrice !== null || nq.maxPrice !== null) {
    const lo = nq.minPrice ?? 0;
    const hi = nq.maxPrice ?? Infinity;
    preds.price = (p) => p.price >= lo && p.price <= hi;
  }
  if (nq.minRating !== null && nq.minRating > 0) preds.rating = (p) => (p.rating || 0) >= nq.minRating;
  if (nq.inStock) preds.stock = (p) => (p.stock || 0) > 0;
  if (nq.onSale) preds.sale = (p) => !!p.compareAtPrice && p.compareAtPrice > p.price;
  if (nq.tags.length) {
    const set = new Set(nq.tags);
    preds.tags = (p) => (p.tags || []).some((t) => set.has(String(t).toLowerCase()));
  }
  if (nq.colors.length) {
    const set = new Set(nq.colors);
    preds.colors = (p) => (p.colors || []).some((c) => set.has(colorKey(c)));
  }
  if (nq.sizes.length) {
    const set = new Set(nq.sizes);
    preds.sizes = (p) => (p.sizes || []).some((s) => set.has(String(s).toLowerCase()));
  }
  return preds;
}

/** Colors may be strings or `{name, hex}` objects; key by lower-case name. */
function colorKey(c) {
  if (c && typeof c === 'object') return String(c.name ?? c.id ?? c.hex ?? '').toLowerCase();
  return String(c).toLowerCase();
}

function colorLabel(c) {
  if (c && typeof c === 'object') return String(c.name ?? c.id ?? c.hex ?? '');
  return String(c);
}

/**
 * Filter with every predicate except `skip`.
 * @param {object[]} rows
 * @param {Object<string, Function>} preds
 * @param {string|null} skip
 * @returns {object[]}
 */
function applyPreds(rows, preds, skip = null) {
  const fns = Object.entries(preds).filter(([k]) => k !== skip).map(([, fn]) => fn);
  if (!fns.length) return rows;
  return rows.filter((p) => fns.every((fn) => fn(p)));
}

/**
 * Compute facets for the current query.
 * @param {object[]} base products after the text query (before filters)
 * @param {Object<string, Function>} preds
 * @returns {object}
 */
function computeFacets(base, preds) {
  // Brands
  const brandRows = applyPreds(base, preds, 'brand');
  const brandCounts = new Map();
  for (const p of brandRows) brandCounts.set(p.brandId, (brandCounts.get(p.brandId) || 0) + 1);
  const brandsById = new Map(listBrands().map((b) => [b.id, b]));
  const brands = [...brandCounts].map(([id, count]) => ({
    id,
    name: brandsById.get(id)?.name || String(id),
    slug: brandsById.get(id)?.slug || null,
    count
  })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  // Categories (count product for its category + ancestors)
  const catRows = applyPreds(base, preds, 'category');
  const catsById = new Map(listCategories().map((c) => [c.id, c]));
  const catCounts = new Map();
  for (const p of catRows) {
    for (const id of ancestorIds(p.categoryId, catsById)) catCounts.set(id, (catCounts.get(id) || 0) + 1);
  }
  const categories = [...catCounts].map(([id, count]) => {
    const c = catsById.get(id);
    return { id, name: c?.name || String(id), slug: c?.slug || null, parentId: c?.parentId ?? null, count };
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  // Colors
  const colorRows = applyPreds(base, preds, 'colors');
  const colorCounts = new Map();
  for (const p of colorRows) {
    const seen = new Set();
    for (const c of p.colors || []) {
      const key = colorKey(c);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const cur = colorCounts.get(key) || { id: key, name: colorLabel(c), count: 0 };
      if (c && typeof c === 'object' && c.hex) cur.hex = c.hex;
      cur.count += 1;
      colorCounts.set(key, cur);
    }
  }
  const colors = [...colorCounts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  // Tags
  const tagRows = applyPreds(base, preds, 'tags');
  const tagCounts = new Map();
  for (const p of tagRows) {
    for (const t of new Set((p.tags || []).map((x) => String(x).toLowerCase()))) {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
  }
  const tags = [...tagCounts].map(([id, count]) => ({ id, name: id, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 40);

  // Sizes
  const sizeRows = applyPreds(base, preds, 'sizes');
  const sizeCounts = new Map();
  for (const p of sizeRows) {
    for (const s of new Set((p.sizes || []).map((x) => String(x)))) {
      const key = s.toLowerCase();
      const cur = sizeCounts.get(key) || { id: key, name: s, count: 0 };
      cur.count += 1;
      sizeCounts.set(key, cur);
    }
  }
  const sizes = [...sizeCounts.values()];

  // Price range (ignores price filter)
  const priceRows = applyPreds(base, preds, 'price');
  let min = Infinity;
  let max = -Infinity;
  for (const p of priceRows) {
    if (p.price < min) min = p.price;
    if (p.price > max) max = p.price;
  }
  const priceRange = priceRows.length ? { min, max } : { min: 0, max: 0 };

  // Ratings ("4 & up" style buckets, ignoring rating filter)
  const ratingRows = applyPreds(base, preds, 'rating');
  const ratings = [4, 3, 2, 1].map((r) => ({
    id: String(r),
    value: r,
    name: `${r} & up`,
    count: ratingRows.filter((p) => (p.rating || 0) >= r).length
  }));

  const stockRows = applyPreds(base, preds, 'stock');
  const availability = {
    inStock: stockRows.filter((p) => (p.stock || 0) > 0).length,
    outOfStock: stockRows.filter((p) => !(p.stock > 0)).length
  };

  return { brands, categories, colors, tags, sizes, priceRange, ratings, availability };
}

/**
 * Sort comparator factory.
 * @param {string} sort
 * @param {Map<string, number>} scores search scores (relevance)
 * @returns {(a: object, b: object) => number}
 */
function comparator(sort, scores) {
  const tie = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  switch (sort) {
    case 'price-asc': return (a, b) => a.price - b.price || tie(a, b);
    case 'price-desc': return (a, b) => b.price - a.price || tie(a, b);
    case 'rating': return (a, b) => (b.rating || 0) - (a.rating || 0) || (b.reviewCount || 0) - (a.reviewCount || 0) || tie(a, b);
    case 'newest': return (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')) || tie(a, b);
    case 'name': return (a, b) => String(a.name).localeCompare(String(b.name)) || tie(a, b);
    case 'relevance':
      if (scores && scores.size) {
        const sales = salesByProduct();
        return (a, b) => (scores.get(b.id) || 0) - (scores.get(a.id) || 0)
          || popularity(b, sales) - popularity(a, sales) || tie(a, b);
      }
    // falls through: relevance without a query behaves like popular
    case 'popular':
    default: {
      const sales = salesByProduct();
      const memo = new Map();
      const pop = (p) => {
        if (!memo.has(p.id)) memo.set(p.id, popularity(p, sales));
        return memo.get(p.id);
      };
      return (a, b) => pop(b) - pop(a) || tie(a, b);
    }
  }
}

/**
 * List products with filters, facets, sorting and pagination.
 * See module docs for facet semantics. Accepts URL-ish aliases too
 * (`cat`, `brand`, `min`, `max`, `rating`, `stock`).
 *
 * @param {object} [opts]
 * @param {string} [opts.q]
 * @param {string} [opts.categoryId] id or slug; includes descendants
 * @param {string[]|string} [opts.brandIds] ids or slugs (array or comma list)
 * @param {number} [opts.minPrice] cents
 * @param {number} [opts.maxPrice] cents
 * @param {number} [opts.minRating]
 * @param {boolean} [opts.inStock]
 * @param {boolean} [opts.onSale]
 * @param {string[]|string} [opts.tags]
 * @param {string[]|string} [opts.colors]
 * @param {string[]|string} [opts.sizes]
 * @param {'relevance'|'price-asc'|'price-desc'|'rating'|'newest'|'popular'|'name'} [opts.sort]
 * @param {number} [opts.page=1]
 * @param {number} [opts.pageSize=24]
 * @returns {Promise<{items:object[], total:number, page:number, pageSize:number, pages:number,
 *   facets:object, query:object}>}
 */
export async function listProducts(opts = {}) {
  await ready();
  const nq = normalizeQuery(opts);
  let base = allProducts(nq.includeInactive);

  let scores = null;
  if (nq.q) {
    const hits = nq.includeInactive
      ? searchIndex(buildIndex(base), nq.q)
      : searchIndex(getIndex(), nq.q);
    scores = new Map(hits.map((r) => [r.id, r.score]));
    base = base.filter((p) => scores.has(p.id));
  }

  const preds = buildPredicates(nq);
  const filtered = applyPreds(base, preds);
  const facets = computeFacets(base, preds);

  const sorted = filtered.slice().sort(comparator(nq.sort, scores));
  const total = sorted.length;
  const pages = Math.max(1, Math.ceil(total / nq.pageSize));
  const page = Math.min(nq.page, pages);
  const start = (page - 1) * nq.pageSize;
  const items = sorted.slice(start, start + nq.pageSize);

  return {
    items,
    total,
    page,
    pageSize: nq.pageSize,
    pages,
    facets,
    query: { ...nq }
  };
}

/* ------------------------------------------------------------------------ */
/* Single products & collections                                            */
/* ------------------------------------------------------------------------ */

/**
 * Product by id, slug or SKU (inactive products are returned too so that old
 * order/wishlist links still resolve; check `isActive`).
 * @param {string} idOrSlug
 * @returns {Promise<object|null>}
 */
export async function getProduct(idOrSlug) {
  await ready();
  return getProductSync(idOrSlug);
}

/**
 * Synchronous variant of getProduct (used by cart/wishlist rendering).
 * @param {string} idOrSlug
 * @returns {object|null}
 */
export function getProductSync(idOrSlug) {
  if (idOrSlug === null || idOrSlug === undefined || idOrSlug === '') return null;
  ensureReadySync();
  const t = T(TABLES.products);
  const key = String(idOrSlug);
  return t.find(key) || t.where((p) => p.slug === key || p.sku === key)[0] || null;
}

/**
 * Several products by id, preserving order and skipping missing ones.
 * @param {string[]} ids
 * @returns {object[]}
 */
export function getProductsByIds(ids) {
  ensureReadySync();
  const t = T(TABLES.products);
  return (ids || []).map((id) => t.find(id)).filter(Boolean);
}

/**
 * Similarity score between two products (category, brand, tags, price).
 * @param {object} a
 * @param {object} b
 * @param {Map<string,object>} [catsById]
 * @returns {number}
 */
export function similarity(a, b, catsById) {
  let s = 0;
  if (a.categoryId === b.categoryId) s += 6;
  else if (catsById) {
    const pa = catsById.get(a.categoryId)?.parentId;
    const pb = catsById.get(b.categoryId)?.parentId;
    if (pa && pa === pb) s += 3;
  }
  if (a.brandId === b.brandId) s += 2;
  const ta = new Set((a.tags || []).map((t) => String(t).toLowerCase()));
  let shared = 0;
  for (const t of b.tags || []) if (ta.has(String(t).toLowerCase())) shared += 1;
  s += Math.min(shared, 4) * 1.5;
  const pa = a.price || 1;
  const ratio = Math.min(pa, b.price || 1) / Math.max(pa, b.price || 1);
  s += ratio * 2;
  s += (b.rating || 0) * 0.2;
  if ((b.stock || 0) <= 0) s -= 3;
  return s;
}

/**
 * Related products (same/sibling category, brand, shared tags, similar price).
 * @param {string} productId
 * @param {number} [n=8]
 * @returns {Promise<object[]>}
 */
export async function getRelated(productId, n = 8) {
  await ready();
  const base = getProductSync(productId);
  if (!base) return [];
  const catsById = new Map(listCategories().map((c) => [c.id, c]));
  return allProducts()
    .filter((p) => p.id !== base.id)
    .map((p) => ({ p, s: similarity(base, p, catsById) }))
    .filter((x) => x.s > 2)
    .sort((x, y) => y.s - x.s || (x.p.id < y.p.id ? -1 : 1))
    .slice(0, Math.max(0, n))
    .map((x) => x.p);
}

/**
 * Featured products (falls back to top rated if not enough flagged).
 * @param {number} [n=8]
 * @returns {Promise<object[]>}
 */
export async function getFeatured(n = 8) {
  await ready();
  const rows = allProducts();
  const featured = rows.filter((p) => p.featured).sort(comparator('popular'));
  if (featured.length >= n) return featured.slice(0, n);
  const ids = new Set(featured.map((p) => p.id));
  const fill = rows.filter((p) => !ids.has(p.id)).sort(comparator('rating'));
  return featured.concat(fill).slice(0, n);
}

/**
 * Newest products.
 * @param {number} [n=8]
 * @returns {Promise<object[]>}
 */
export async function getNewArrivals(n = 8) {
  await ready();
  return allProducts().sort(comparator('newest')).slice(0, n);
}

/**
 * Best sellers by units sold, then popularity.
 * @param {number} [n=8]
 * @returns {Promise<object[]>}
 */
export async function getBestSellers(n = 8) {
  await ready();
  const sales = salesByProduct();
  return allProducts()
    .sort((a, b) => (sales.get(b.id) || 0) - (sales.get(a.id) || 0) || popularity(b, sales) - popularity(a, sales))
    .slice(0, n);
}

/**
 * Discounted products, biggest percentage savings first.
 * @param {number} [n=8]
 * @returns {Promise<object[]>}
 */
export async function getOnSale(n = 8) {
  await ready();
  const pct = (p) => (p.compareAtPrice - p.price) / p.compareAtPrice;
  return allProducts()
    .filter((p) => p.compareAtPrice && p.compareAtPrice > p.price)
    .sort((a, b) => pct(b) - pct(a) || (a.id < b.id ? -1 : 1))
    .slice(0, n);
}

/**
 * Autocomplete: best matching products for a (partial) query.
 * Returns product objects ordered by search score; empty for < 2 chars.
 * @param {string} q
 * @param {number} [n=8]
 * @returns {Promise<object[]>}
 */
export async function suggest(q, n = 8) {
  await ready(40);
  const norm = normalize(q);
  if (norm.length < 2) return [];
  const hits = searchIndex(getIndex(), norm);
  const t = T(TABLES.products);
  const out = [];
  for (const h of hits) {
    const p = t.find(h.id);
    if (p && isActive(p)) out.push(p);
    if (out.length >= n) break;
  }
  return out;
}

/**
 * Autocomplete across products, categories and brands, for richer dropdowns.
 * @param {string} q
 * @param {number} [n=8]
 * @returns {Promise<{products:object[], categories:object[], brands:object[]}>}
 */
export async function suggestAll(q, n = 8) {
  const products = await suggest(q, n);
  const norm = normalize(q);
  if (norm.length < 2) return { products, categories: [], brands: [] };
  const matchName = (name) => {
    const nn = normalize(name);
    return nn.startsWith(norm) || nn.includes(` ${norm}`);
  };
  return {
    products,
    categories: listCategories().filter((c) => matchName(c.name)).slice(0, 4),
    brands: listBrands().filter((b) => matchName(b.name)).slice(0, 4)
  };
}

/* ------------------------------------------------------------------------ */
/* Admin product management                                                 */
/* ------------------------------------------------------------------------ */

function slugify(s) {
  return normalize(s).replace(/ /g, '-').slice(0, 80);
}

/**
 * Validate & normalise product input for create/update.
 * @param {object} input
 * @param {boolean} partial
 * @returns {object}
 */
function cleanProduct(input, partial) {
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);
  const fail = (field, msg) => { throw new ServiceError(msg, 'invalid', { field }); };
  if (!partial || has('name')) {
    const name = String(input.name ?? '').trim();
    if (name.length < 2) fail('name', 'Product name is required.');
    out.name = name;
  }
  if (!partial || has('price')) {
    const price = toInt(input.price);
    if (price === null || price < 0) fail('price', 'Price must be a non-negative amount in cents.');
    out.price = price;
  }
  if (has('compareAtPrice')) {
    const c = toInt(input.compareAtPrice);
    out.compareAtPrice = c && c > 0 ? c : null;
  }
  if (!partial || has('stock')) {
    const stock = toInt(input.stock, 0);
    if (stock < 0) fail('stock', 'Stock cannot be negative.');
    out.stock = stock;
  }
  if (!partial || has('categoryId')) {
    if (!getCategory(input.categoryId)) fail('categoryId', 'Please choose a valid category.');
    out.categoryId = getCategory(input.categoryId).id;
  }
  if (!partial || has('brandId')) {
    if (!getBrand(input.brandId)) fail('brandId', 'Please choose a valid brand.');
    out.brandId = getBrand(input.brandId).id;
  }
  for (const k of ['tags', 'colors', 'sizes']) if (has(k)) out[k] = toList(input[k]);
  for (const k of ['description', 'sku', 'status', 'currency']) if (has(k)) out[k] = String(input[k] ?? '').trim();
  if (has('featured')) out.featured = !!input.featured;
  if (has('active')) out.active = !!input.active;
  if (has('specs') && input.specs && typeof input.specs === 'object') out.specs = { ...input.specs };
  if (has('images') && Array.isArray(input.images)) out.images = input.images.slice();
  if (has('weightGrams')) out.weightGrams = Math.max(0, toInt(input.weightGrams, 0));
  if (has('slug')) out.slug = slugify(input.slug);
  if (out.compareAtPrice && out.price !== undefined && out.compareAtPrice <= out.price) out.compareAtPrice = null;
  return out;
}

function uniqueSlug(base, exceptId = null) {
  const t = T(TABLES.products);
  let slug = base || 'product';
  let i = 2;
  while (t.where((p) => p.slug === slug && p.id !== exceptId).length) slug = `${base}-${i++}`;
  return slug;
}

/**
 * Admin: create a product. Emits `catalog:changed`.
 * @param {object} input
 * @returns {Promise<object>}
 */
export async function createProduct(input = {}) {
  await ready();
  const clean = cleanProduct(input, false);
  const t = T(TABLES.products);
  const seq = t.count() + 1;
  const product = t.insert({
    sku: clean.sku || `SKU-N${String(seq).padStart(5, '0')}`,
    currency: 'USD',
    rating: 0,
    reviewCount: 0,
    tags: [],
    colors: [],
    sizes: [],
    description: '',
    specs: {},
    images: [{ hue: (seq * 47) % 360, label: clean.name }],
    featured: false,
    compareAtPrice: null,
    weightGrams: 500,
    ...clean,
    slug: uniqueSlug(clean.slug || slugify(clean.name))
  });
  invalidateCache();
  emit('catalog:changed', { type: 'create', productId: product.id });
  return product;
}

/**
 * Admin: update a product. Emits `catalog:changed`.
 * @param {string} id
 * @param {object} patch
 * @returns {Promise<object>}
 */
export async function updateProduct(id, patch = {}) {
  await ready();
  const existing = getProductSync(id);
  if (!existing) throw new ServiceError('Product not found.', 'not_found');
  const clean = cleanProduct(patch, true);
  if (clean.slug) clean.slug = uniqueSlug(clean.slug, existing.id);
  if (clean.compareAtPrice === undefined && clean.price !== undefined
    && existing.compareAtPrice && existing.compareAtPrice <= clean.price) clean.compareAtPrice = null;
  const updated = T(TABLES.products).update(existing.id, clean);
  invalidateCache();
  emit('catalog:changed', { type: 'update', productId: existing.id });
  return updated;
}

/**
 * Admin: delete a product. Products referenced by orders are archived
 * instead of removed so order history stays intact.
 * @param {string} id
 * @returns {Promise<{removed: boolean, archived: boolean}>}
 */
export async function deleteProduct(id) {
  await ready();
  const p = getProductSync(id);
  if (!p) return { removed: false, archived: false };
  const referenced = T(TABLES.orders).where((o) => (o.lines || []).some((l) => l.productId === p.id)).length > 0;
  if (referenced) {
    T(TABLES.products).update(p.id, { status: 'archived', active: false });
  } else {
    T(TABLES.products).remove(p.id);
  }
  invalidateCache();
  emit('catalog:changed', { type: referenced ? 'archive' : 'delete', productId: p.id });
  return { removed: !referenced, archived: referenced };
}
