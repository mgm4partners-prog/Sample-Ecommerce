/**
 * Tests for js/services/catalog.js — listing, filters, facets, sorting,
 * pagination and lookups over the seeded product table.
 */
import { describe, it, expect, beforeAll } from './framework.js';
import * as catalog from '../js/services/catalog.js';
import { categories } from '../js/data/categories.js';
import { brands } from '../js/data/brands.js';
import { resetData, isSorted } from './helpers.js';

const {
  listProducts, getProduct, getRelated, getFeatured, getNewArrivals, getBestSellers, getOnSale,
  getCategory, getCategoryTree, getCategoryPath, getBrand, listBrands, listCategories, suggest
} = catalog;

/** All descendant category ids of `id` (inclusive). */
function descendants(id) {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of categories) {
      if (c.parentId && out.has(c.parentId) && !out.has(c.id)) { out.add(c.id); grew = true; }
    }
  }
  return out;
}

/** Fetch every matching product by walking pages. */
async function listAll(opts) {
  const first = await listProducts({ ...opts, page: 1, pageSize: 100 });
  const items = [...first.items];
  for (let p = 2; p <= first.pages; p++) items.push(...(await listProducts({ ...opts, page: p, pageSize: 100 })).items);
  return { ...first, items };
}

describe('services/catalog', () => {
  beforeAll(resetData);

  describe('listProducts() defaults', () => {
    let res;
    beforeAll(async () => { res = await listProducts({}); });

    it('returns the documented shape', () => {
      ['items', 'total', 'page', 'pageSize', 'pages', 'facets'].forEach((k) => expect(res).toHaveProperty(k));
      expect(Array.isArray(res.items)).toBe(true);
    });

    it('defaults to page 1 and pageSize 24', () => {
      expect(res.page).toBe(1);
      expect(res.pageSize).toBe(24);
      expect(res.items).toHaveLength(24);
    });

    it('covers the whole seeded catalog', () => {
      expect(res.total).toBeGreaterThanOrEqual(500);
      expect(res.total).toBeLessThanOrEqual(600);
    });

    it('computes pages = ceil(total / pageSize)', () => {
      expect(res.pages).toBe(Math.ceil(res.total / res.pageSize));
    });

    it('returns full product objects', () => {
      const p = res.items[0];
      ['id', 'name', 'slug', 'price', 'brandId', 'categoryId'].forEach((k) => expect(p).toHaveProperty(k));
    });
  });

  describe('pagination', () => {
    it('pages do not overlap and cover everything', async () => {
      const { items, total } = await listAll({ sort: 'name' });
      expect(items).toHaveLength(total);
      expect(new Set(items.map((p) => p.id)).size).toBe(total);
    });

    it('the last page holds the remainder', async () => {
      const r1 = await listProducts({ pageSize: 50 });
      const last = await listProducts({ pageSize: 50, page: r1.pages });
      const expected = r1.total - (r1.pages - 1) * 50;
      expect(last.items).toHaveLength(expected);
    });

    it('a page beyond the end returns no extra items', async () => {
      const r = await listProducts({ pageSize: 50, page: 9999 });
      // Either clamped to the last page or empty — never invented items.
      expect(r.items.length).toBeLessThanOrEqual(50);
      if (r.items.length) expect(r.page).toBe(r.pages);
    });

    it('treats page < 1 as page 1', async () => {
      const a = await listProducts({ page: 0, sort: 'name' });
      const b = await listProducts({ page: 1, sort: 'name' });
      expect(a.items.map((p) => p.id)).toEqual(b.items.map((p) => p.id));
    });

    it('honours a custom pageSize', async () => {
      const r = await listProducts({ pageSize: 10 });
      expect(r.items).toHaveLength(10);
      expect(r.pageSize).toBe(10);
    });

    it('accepts numeric strings from the URL', async () => {
      const r = await listProducts({ page: '2', pageSize: '12' });
      expect(r.page).toBe(2);
      expect(r.items).toHaveLength(12);
    });
  });

  describe('sorting', () => {
    const opts = { pageSize: 100 };
    it('price-asc', async () => {
      const { items } = await listProducts({ ...opts, sort: 'price-asc' });
      expect(isSorted(items, (p) => p.price, 'asc')).toBe(true);
    });
    it('price-desc', async () => {
      const { items } = await listProducts({ ...opts, sort: 'price-desc' });
      expect(isSorted(items, (p) => p.price, 'desc')).toBe(true);
    });
    it('price-asc first page starts at the global minimum', async () => {
      const all = await listAll({});
      const min = Math.min(...all.items.map((p) => p.price));
      const { items } = await listProducts({ sort: 'price-asc' });
      expect(items[0].price).toBe(min);
    });
    it('rating (high to low)', async () => {
      const { items } = await listProducts({ ...opts, sort: 'rating' });
      expect(isSorted(items, (p) => p.rating, 'desc')).toBe(true);
    });
    it('newest first', async () => {
      const { items } = await listProducts({ ...opts, sort: 'newest' });
      expect(isSorted(items, (p) => Date.parse(p.createdAt), 'desc')).toBe(true);
    });
    it('name (A to Z, case-insensitive)', async () => {
      const { items } = await listProducts({ ...opts, sort: 'name' });
      const names = items.map((p) => p.name.toLowerCase());
      for (let i = 1; i < names.length; i++) expect(names[i - 1].localeCompare(names[i]) <= 0).toBe(true);
    });
    it('popular returns a full page', async () => {
      const { items } = await listProducts({ sort: 'popular' });
      expect(items).toHaveLength(24);
    });
    it('an unknown sort falls back without throwing', async () => {
      const r = await listProducts({ sort: 'bogus' });
      expect(r.items.length).toBeGreaterThan(0);
    });
    it('sorting is consistent across pages', async () => {
      const p1 = await listProducts({ sort: 'price-asc', page: 1, pageSize: 20 });
      const p2 = await listProducts({ sort: 'price-asc', page: 2, pageSize: 20 });
      expect(p1.items[19].price).toBeLessThanOrEqual(p2.items[0].price);
    });
  });

  describe('filters', () => {
    it('categoryId includes subcategories', async () => {
      const parent = categories.find((c) => !c.parentId && categories.some((k) => k.parentId === c.id));
      const allowed = descendants(parent.id);
      const { items, total } = await listAll({ categoryId: parent.id });
      expect(total).toBeGreaterThan(0);
      items.forEach((p) => expect(allowed.has(p.categoryId)).toBe(true));
    });

    it('a leaf category returns only that category', async () => {
      const leaf = categories.find((c) => c.parentId && !categories.some((k) => k.parentId === c.id));
      const { items } = await listAll({ categoryId: leaf.id });
      items.forEach((p) => expect(p.categoryId).toBe(leaf.id));
    });

    it('an unknown category yields no results', async () => {
      const r = await listProducts({ categoryId: '__no_such_category__' });
      expect(r.total).toBe(0);
      expect(r.items).toEqual([]);
    });

    it('brandIds filters to any of the given brands', async () => {
      const ids = brands.slice(0, 3).map((b) => b.id);
      const { items, total } = await listAll({ brandIds: ids });
      expect(total).toBeGreaterThan(0);
      items.forEach((p) => expect(ids).toContain(p.brandId));
    });

    it('an empty brandIds array does not filter', async () => {
      const a = await listProducts({ brandIds: [] });
      const b = await listProducts({});
      expect(a.total).toBe(b.total);
    });

    it('minPrice / maxPrice are inclusive bounds in cents', async () => {
      const { items, total } = await listAll({ minPrice: 2000, maxPrice: 5000 });
      expect(total).toBeGreaterThan(0);
      items.forEach((p) => {
        expect(p.price).toBeGreaterThanOrEqual(2000);
        expect(p.price).toBeLessThanOrEqual(5000);
      });
    });

    it('a product priced exactly at the bound is included', async () => {
      const { items } = await listProducts({ pageSize: 1, sort: 'price-asc', minPrice: 3000 });
      const exact = items[0].price;
      const r = await listAll({ minPrice: exact, maxPrice: exact });
      expect(r.items.some((p) => p.price === exact)).toBe(true);
    });

    it('minRating filters by rating', async () => {
      const { items, total } = await listAll({ minRating: 4 });
      expect(total).toBeGreaterThan(0);
      items.forEach((p) => expect(p.rating).toBeGreaterThanOrEqual(4));
    });

    it('inStock excludes out-of-stock items', async () => {
      const { items } = await listAll({ inStock: true });
      items.forEach((p) => expect(p.stock).toBeGreaterThan(0));
    });

    it('tags filter matches products carrying the tag', async () => {
      const { items: sample } = await listProducts({ pageSize: 100 });
      const tag = sample.find((p) => p.tags && p.tags.length).tags[0];
      const { items, total } = await listAll({ tags: [tag] });
      expect(total).toBeGreaterThan(0);
      items.forEach((p) => expect(p.tags.map((t) => t.toLowerCase())).toContain(tag.toLowerCase()));
    });

    it('colors filter matches products available in the color', async () => {
      const { items: sample } = await listProducts({ pageSize: 100 });
      const color = sample.find((p) => p.colors && p.colors.length).colors[0];
      const { items, total } = await listAll({ colors: [color] });
      expect(total).toBeGreaterThan(0);
      items.forEach((p) => expect(p.colors.map((c) => c.toLowerCase())).toContain(color.toLowerCase()));
    });

    it('filters combine with AND semantics', async () => {
      const brandId = brands[0].id;
      const { items } = await listAll({ brandIds: [brandId], minRating: 3, inStock: true });
      items.forEach((p) => {
        expect(p.brandId).toBe(brandId);
        expect(p.rating).toBeGreaterThanOrEqual(3);
        expect(p.stock).toBeGreaterThan(0);
      });
    });

    it('an impossible price range returns nothing', async () => {
      const r = await listProducts({ minPrice: 999999999 });
      expect(r.total).toBe(0);
      expect(r.pages).toBeGreaterThanOrEqual(0);
    });

    it('q restricts to matching products', async () => {
      const { items: sample } = await listProducts({ pageSize: 1, sort: 'name' });
      const word = sample[0].name.split(/\s+/).find((w) => w.length >= 4) || sample[0].name;
      const r = await listProducts({ q: word, pageSize: 100 });
      expect(r.total).toBeGreaterThan(0);
      expect(r.items.map((p) => p.id)).toContain(sample[0].id);
    });

    it('q with gibberish returns no results', async () => {
      const r = await listProducts({ q: 'qzxqzxqzx' });
      expect(r.total).toBe(0);
    });
  });

  describe('facets', () => {
    let res;
    beforeAll(async () => { res = await listProducts({}); });

    it('brand facets have id, name and positive counts', () => {
      expect(res.facets.brands.length).toBeGreaterThan(0);
      res.facets.brands.forEach((b) => {
        expect(typeof b.id).toBe('string');
        expect(typeof b.name).toBe('string');
        expect(b.count).toBeGreaterThan(0);
      });
    });

    it('brand facet counts sum to the total for an unfiltered list', () => {
      const s = res.facets.brands.reduce((a, b) => a + b.count, 0);
      expect(s).toBe(res.total);
    });

    it('brand facet counts match a filtered listing', async () => {
      const facet = res.facets.brands[0];
      const r = await listProducts({ brandIds: [facet.id] });
      expect(r.total).toBe(facet.count);
    });

    it('category and color facets are arrays', () => {
      expect(Array.isArray(res.facets.categories)).toBe(true);
      expect(Array.isArray(res.facets.colors)).toBe(true);
      expect(res.facets.categories.length).toBeGreaterThan(0);
      expect(res.facets.colors.length).toBeGreaterThan(0);
    });

    it('priceRange spans the catalog', async () => {
      const { min, max } = res.facets.priceRange;
      expect(min).toBeLessThanOrEqual(max);
      const asc = await listProducts({ sort: 'price-asc', pageSize: 1 });
      const desc = await listProducts({ sort: 'price-desc', pageSize: 1 });
      expect(min).toBe(asc.items[0].price);
      expect(max).toBe(desc.items[0].price);
    });

    it('facets reflect the q filter', async () => {
      const r = await listProducts({ q: res.items[0].name });
      const s = r.facets.brands.reduce((a, b) => a + b.count, 0);
      expect(s).toBeLessThan(res.total);
    });
  });

  describe('single product lookups', () => {
    let sample;
    beforeAll(async () => { sample = (await listProducts({ pageSize: 5, sort: 'name' })).items; });

    it('getProduct by id', async () => {
      const p = await getProduct(sample[0].id);
      expect(p.id).toBe(sample[0].id);
    });

    it('getProduct by slug', async () => {
      const p = await getProduct(sample[1].slug);
      expect(p.id).toBe(sample[1].id);
    });

    it('getProduct returns a falsy value for unknown ids', async () => {
      expect(await getProduct('__nope__')).toBeFalsy();
      expect(await getProduct('')).toBeFalsy();
    });

    it('getRelated excludes the product itself and respects n', async () => {
      const rel = await getRelated(sample[0].id, 5);
      expect(rel.length).toBeLessThanOrEqual(5);
      expect(rel.length).toBeGreaterThan(0);
      expect(rel.map((p) => p.id)).not.toContain(sample[0].id);
      expect(new Set(rel.map((p) => p.id)).size).toBe(rel.length);
    });

    it('getRelated favours the same category or brand', async () => {
      const p = sample[0];
      const rel = await getRelated(p.id, 8);
      const similar = rel.filter((r) => r.categoryId === p.categoryId || r.brandId === p.brandId);
      expect(similar.length).toBeGreaterThan(0);
    });
  });

  describe('collections', () => {
    it('getFeatured returns featured products', async () => {
      const list = await getFeatured(6);
      expect(list.length).toBeGreaterThan(0);
      expect(list.length).toBeLessThanOrEqual(6);
      list.forEach((p) => expect(p.featured).toBe(true));
    });

    it('getNewArrivals is sorted newest first', async () => {
      const list = await getNewArrivals(10);
      expect(list).toHaveLength(10);
      expect(isSorted(list, (p) => Date.parse(p.createdAt), 'desc')).toBe(true);
    });

    it('getBestSellers returns n unique products', async () => {
      const list = await getBestSellers(8);
      expect(list).toHaveLength(8);
      expect(new Set(list.map((p) => p.id)).size).toBe(8);
    });

    it('getOnSale returns discounted products only', async () => {
      const list = await getOnSale(12);
      expect(list.length).toBeGreaterThan(0);
      list.forEach((p) => expect(p.compareAtPrice).toBeGreaterThan(p.price));
    });
  });

  describe('categories and brands', () => {
    it('listCategories / listBrands return the seed data', () => {
      expect(listCategories().length).toBe(categories.length);
      expect(listBrands().length).toBe(brands.length);
    });

    it('getCategory / getBrand by id', () => {
      expect(getCategory(categories[0].id).id).toBe(categories[0].id);
      expect(getBrand(brands[0].id).id).toBe(brands[0].id);
      expect(getCategory('__nope__')).toBeFalsy();
      expect(getBrand('__nope__')).toBeFalsy();
    });

    it('getCategoryTree nests children under roots', () => {
      const tree = getCategoryTree();
      const roots = categories.filter((c) => !c.parentId);
      expect(tree).toHaveLength(roots.length);
      const count = (nodes) => nodes.reduce((n, c) => n + 1 + count(c.children || []), 0);
      expect(count(tree)).toBe(categories.length);
    });

    it('getCategoryPath returns root → leaf', () => {
      const leaf = categories.find((c) => c.parentId);
      const path = getCategoryPath(leaf.id);
      expect(path[path.length - 1].id).toBe(leaf.id);
      expect(path[0].parentId).toBeFalsy();
      for (let i = 1; i < path.length; i++) expect(path[i].parentId).toBe(path[i - 1].id);
    });

    it('getCategoryPath for a root is just the root', () => {
      const root = categories.find((c) => !c.parentId);
      expect(getCategoryPath(root.id).map((c) => c.id)).toEqual([root.id]);
    });

    it('getCategoryPath for an unknown id is empty', () => {
      expect(getCategoryPath('__nope__')).toEqual([]);
    });
  });

  describe('suggest()', () => {
    it('returns at most n suggestions', async () => {
      const list = await suggest('a', 5);
      expect(list.length).toBeLessThanOrEqual(5);
    });

    it('returns relevant suggestions for a product-name prefix', async () => {
      const { items } = await listProducts({ pageSize: 1, sort: 'name' });
      const prefix = items[0].name.split(/\s+/)[0].slice(0, 4);
      const list = await suggest(prefix, 8);
      expect(list.length).toBeGreaterThan(0);
    });

    it('returns [] for an empty query', async () => {
      expect(await suggest('', 8)).toEqual([]);
    });
  });
});
