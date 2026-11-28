/**
 * Tests for the seed data in js/data — products (determinism, uniqueness,
 * field validity), categories, brands and reviews.
 */
import { describe, it, expect } from './framework.js';
import { generateProducts, products } from '../js/data/products.js';
import { categories } from '../js/data/categories.js';
import { brands } from '../js/data/brands.js';
import { generateReviews } from '../js/data/reviews.js';
import { ISO_RE } from './helpers.js';

const categoryIds = new Set(categories.map((c) => c.id));
const brandIds = new Set(brands.map((b) => b.id));
const isInt = (n) => Number.isInteger(n);

/** Run `check` over every product and report the first offender clearly. */
function every(list, label, check) {
  const bad = list.find((p) => !check(p));
  if (bad) throw new Error(`${label} failed for ${bad.id}: ${JSON.stringify(bad).slice(0, 300)}`);
}

describe('data/products', () => {
  describe('generation', () => {
    it('exports 600 products by default', () => {
      expect(products).toHaveLength(600);
      expect(generateProducts()).toHaveLength(600);
    });

    it('honours a custom count', () => {
      expect(generateProducts(10)).toHaveLength(10);
      expect(generateProducts(1)).toHaveLength(1);
    });

    it('is deterministic across calls', () => {
      expect(generateProducts(600)).toEqual(generateProducts(600));
    });

    it('the exported constant equals a fresh generation', () => {
      expect(generateProducts()).toEqual(products);
    });

    it('a smaller run is a prefix of the full run', () => {
      const small = generateProducts(25);
      expect(small.map((p) => p.id)).toEqual(products.slice(0, 25).map((p) => p.id));
    });

    it('does not depend on Math.random', () => {
      const original = Math.random;
      Math.random = () => 0.5;
      try {
        const a = generateProducts(20);
        Math.random = () => 0.123;
        const b = generateProducts(20);
        expect(a).toEqual(b);
      } finally {
        Math.random = original;
      }
    });
  });

  describe('uniqueness', () => {
    const uniq = (key) => new Set(products.map((p) => p[key])).size;
    it('ids are unique', () => expect(uniq('id')).toBe(products.length));
    it('skus are unique', () => expect(uniq('sku')).toBe(products.length));
    it('slugs are unique', () => expect(uniq('slug')).toBe(products.length));
    it('ids follow p_NNNN', () => every(products, 'id format', (p) => /^p_\d{4}$/.test(p.id)));
    it('skus start with SKU-', () => every(products, 'sku format', (p) => /^SKU-[A-Z0-9-]+$/.test(p.sku)));
    it('slugs are url-safe', () => every(products, 'slug format', (p) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug)));
  });

  describe('field validity', () => {
    it('names are non-empty strings', () => every(products, 'name', (p) => typeof p.name === 'string' && p.name.trim().length > 2));
    it('descriptions are non-empty strings', () => every(products, 'description', (p) => typeof p.description === 'string' && p.description.length > 10));
    it('price is a positive integer (cents)', () => every(products, 'price', (p) => isInt(p.price) && p.price > 0));
    it('compareAtPrice is null or a larger integer', () =>
      every(products, 'compareAtPrice', (p) => p.compareAtPrice === null || (isInt(p.compareAtPrice) && p.compareAtPrice > p.price)));
    it('some, but not all, products are on sale', () => {
      const sale = products.filter((p) => p.compareAtPrice !== null).length;
      expect(sale).toBeGreaterThan(0);
      expect(sale).toBeLessThan(products.length);
    });
    it('currency is USD', () => every(products, 'currency', (p) => p.currency === 'USD'));
    it('rating is 0-5 with one decimal', () =>
      every(products, 'rating', (p) => typeof p.rating === 'number' && p.rating >= 0 && p.rating <= 5 && Math.round(p.rating * 10) === p.rating * 10));
    it('reviewCount is a non-negative integer', () => every(products, 'reviewCount', (p) => isInt(p.reviewCount) && p.reviewCount >= 0));
    it('stock is a non-negative integer', () => every(products, 'stock', (p) => isInt(p.stock) && p.stock >= 0));
    it('some products are out of stock, most are in stock', () => {
      const out = products.filter((p) => p.stock === 0).length;
      expect(out).toBeLessThan(products.length / 2);
    });
    it('brandId references an existing brand', () => every(products, 'brandId', (p) => brandIds.has(p.brandId)));
    it('categoryId references an existing category', () => every(products, 'categoryId', (p) => categoryIds.has(p.categoryId)));
    it('tags, colors and sizes are string arrays', () =>
      every(products, 'arrays', (p) => ['tags', 'colors', 'sizes'].every((k) => Array.isArray(p[k]) && p[k].every((v) => typeof v === 'string'))));
    it('specs is a plain object of primitive values', () =>
      every(products, 'specs', (p) => p.specs && typeof p.specs === 'object' && !Array.isArray(p.specs) &&
        Object.values(p.specs).every((v) => ['string', 'number', 'boolean'].includes(typeof v))));
    it('images have a hue (0-360) and a label', () =>
      every(products, 'images', (p) => Array.isArray(p.images) && p.images.length >= 1 &&
        p.images.every((img) => typeof img.hue === 'number' && img.hue >= 0 && img.hue <= 360 && typeof img.label === 'string')));
    it('featured is boolean and some products are featured', () => {
      every(products, 'featured', (p) => typeof p.featured === 'boolean');
      expect(products.some((p) => p.featured)).toBe(true);
    });
    it('createdAt is an ISO timestamp not in the future', () =>
      every(products, 'createdAt', (p) => ISO_RE.test(p.createdAt) && Date.parse(p.createdAt) <= Date.now() + 86400000));
    it('weightGrams is a positive number', () => every(products, 'weightGrams', (p) => typeof p.weightGrams === 'number' && p.weightGrams > 0));
    it('uses many brands and categories', () => {
      expect(new Set(products.map((p) => p.brandId)).size).toBeGreaterThan(20);
      expect(new Set(products.map((p) => p.categoryId)).size).toBeGreaterThan(15);
    });
    it('contains no real-looking personal data (no @ in text fields)', () =>
      every(products, 'no emails', (p) => !/@/.test(p.name + p.description)));
  });
});

describe('data/categories', () => {
  it('has roughly 40 categories', () => {
    expect(categories.length).toBeGreaterThanOrEqual(25);
    expect(categories.length).toBeLessThanOrEqual(80);
  });
  it('ids and slugs are unique', () => {
    expect(new Set(categories.map((c) => c.id)).size).toBe(categories.length);
    expect(new Set(categories.map((c) => c.slug)).size).toBe(categories.length);
  });
  it('parentId is null or references another category', () => {
    categories.forEach((c) => expect(c.parentId === null || (categoryIds.has(c.parentId) && c.parentId !== c.id)).toBe(true));
  });
  it('has both root categories and subcategories', () => {
    expect(categories.some((c) => c.parentId === null)).toBe(true);
    expect(categories.some((c) => c.parentId !== null)).toBe(true);
  });
  it('has no cycles', () => {
    const byId = new Map(categories.map((c) => [c.id, c]));
    categories.forEach((c) => {
      const seen = new Set();
      for (let cur = c; cur && cur.parentId; cur = byId.get(cur.parentId)) {
        expect(seen.has(cur.id)).toBe(false);
        seen.add(cur.id);
      }
    });
  });
  it('every category has a name and description', () => {
    categories.forEach((c) => {
      expect(typeof c.name).toBe('string');
      expect(c.name.length).toBeGreaterThan(0);
      expect(typeof c.description).toBe('string');
    });
  });
});

describe('data/brands', () => {
  it('has around 60 brands', () => {
    expect(brands.length).toBeGreaterThanOrEqual(40);
    expect(brands.length).toBeLessThanOrEqual(100);
  });
  it('ids, slugs and names are unique', () => {
    expect(new Set(brands.map((b) => b.id)).size).toBe(brands.length);
    expect(new Set(brands.map((b) => b.slug)).size).toBe(brands.length);
    expect(new Set(brands.map((b) => b.name)).size).toBe(brands.length);
  });
  it('founded is a plausible year', () => {
    brands.forEach((b) => {
      expect(isInt(b.founded)).toBe(true);
      expect(b.founded).toBeGreaterThan(1800);
      expect(b.founded).toBeLessThanOrEqual(new Date().getFullYear());
    });
  });
});

describe('data/reviews', () => {
  const sample = products.slice(0, 30);
  const reviews = generateReviews(sample);

  it('generates reviews for the given products only', () => {
    expect(reviews.length).toBeGreaterThan(0);
    const ids = new Set(sample.map((p) => p.id));
    reviews.forEach((r) => expect(ids.has(r.productId)).toBe(true));
  });
  it('is deterministic', () => {
    expect(generateReviews(sample)).toEqual(reviews);
  });
  it('ratings are integers 1-5', () => {
    reviews.forEach((r) => {
      expect(isInt(r.rating)).toBe(true);
      expect(r.rating).toBeGreaterThanOrEqual(1);
      expect(r.rating).toBeLessThanOrEqual(5);
    });
  });
  it('has unique ids and the documented fields', () => {
    expect(new Set(reviews.map((r) => r.id)).size).toBe(reviews.length);
    reviews.forEach((r) => {
      ['id', 'productId', 'author', 'rating', 'title', 'body', 'createdAt', 'helpful'].forEach((k) => expect(r).toHaveProperty(k));
      expect(isInt(r.helpful) && r.helpful >= 0).toBe(true);
    });
  });
});
