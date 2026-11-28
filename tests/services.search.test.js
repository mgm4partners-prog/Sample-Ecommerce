/**
 * Tests for js/services/search.js — tokenizer, inverted index, fuzzy search.
 *
 * Uses a small hand-written product list so expectations are exact; a final
 * group runs against the generated 600-product catalog for performance and
 * sanity.
 */
import { describe, it, expect, env } from './framework.js';
import * as search from '../js/services/search.js';
import { products as catalog } from '../js/data/products.js';

const { tokenize, buildIndex, searchIndex, highlight } = search;

const P = (id, name, extra = {}) => ({
  id, name, slug: id, description: '', tags: [], brandId: null, categoryId: null,
  price: 1000, rating: 4, stock: 5, sku: `SKU-${id}`, ...extra
});

const fixture = [
  P('a', 'Wireless Headphones', { description: 'Over-ear noise cancelling headphones', tags: ['audio'] }),
  P('b', 'Wired Earbuds', { description: 'Compact in-ear earbuds', tags: ['audio'] }),
  P('c', 'Running Shoes', { description: 'Lightweight trail running shoe', tags: ['sport'] }),
  P('d', 'Leather Wallet', { description: 'Slim bifold wallet in brown leather', tags: ['accessories'] }),
  P('e', 'Bluetooth Speaker', { description: 'Portable waterproof speaker with wireless pairing', tags: ['audio'] }),
  P('f', 'Coffee Grinder', { description: 'Burr grinder for espresso', tags: ['kitchen'] }),
  P('g', 'Ceramic Mug', { description: 'Large mug for coffee and tea', tags: ['kitchen'] })
];

const ids = (results) => results.map((r) => r.id);

describe('services/search', () => {
  describe('tokenize()', () => {
    it('returns an array of lowercase alphanumeric tokens', () => {
      const t = tokenize('Hello, WORLD! 42 items...');
      expect(Array.isArray(t)).toBe(true);
      expect(t.length).toBeGreaterThan(0);
      t.forEach((tok) => expect(tok).toMatch(/^[\p{Ll}\p{N}]+$/u));
    });

    it('is case and punctuation insensitive', () => {
      expect(tokenize('RED!!')).toEqual(tokenize('red'));
      expect(tokenize('blue-green')).toEqual(tokenize('blue green'));
    });

    it('produces no empty tokens', () => {
      expect(tokenize('  lots   of   space  ').every((t) => t.length > 0)).toBe(true);
    });

    it('returns [] for empty, whitespace or nullish input', () => {
      expect(tokenize('')).toEqual([]);
      expect(tokenize('   ')).toEqual([]);
      expect(tokenize('!!!')).toEqual([]);
      expect(tokenize(null)).toEqual([]);
      expect(tokenize(undefined)).toEqual([]);
    });

    it('keeps numbers', () => {
      expect(tokenize('model 3000').join(' ')).toContain('3000');
    });

    it('is deterministic', () => {
      const s = 'The Quick Brown Fox Jumps';
      expect(tokenize(s)).toEqual(tokenize(s));
    });
  });

  describe('searchIndex()', () => {
    const index = buildIndex(fixture);

    it('finds an exact word in the name', () => {
      expect(ids(searchIndex(index, 'wallet'))[0]).toBe('d');
    });

    it('is case-insensitive', () => {
      expect(ids(searchIndex(index, 'WALLET'))).toEqual(ids(searchIndex(index, 'wallet')));
    });

    it('returns [{id, score}] with positive numeric scores', () => {
      const res = searchIndex(index, 'audio');
      expect(res.length).toBeGreaterThan(0);
      res.forEach((r) => {
        expect(typeof r.id).toBe('string');
        expect(typeof r.score).toBe('number');
        expect(r.score).toBeGreaterThan(0);
      });
    });

    it('sorts by score descending', () => {
      const res = searchIndex(index, 'wireless');
      for (let i = 1; i < res.length; i++) expect(res[i - 1].score >= res[i].score).toBe(true);
    });

    it('ranks a name match above a description-only match', () => {
      // "wireless" is in a's name and only in e's description.
      const res = ids(searchIndex(index, 'wireless'));
      expect(res).toContain('a');
      expect(res).toContain('e');
      expect(res.indexOf('a')).toBeLessThan(res.indexOf('e'));
    });

    it('matches prefixes', () => {
      expect(ids(searchIndex(index, 'wirel'))).toContain('a');
      expect(ids(searchIndex(index, 'grin'))).toContain('f');
      expect(ids(searchIndex(index, 'cera'))).toContain('g');
    });

    it('matches one typo for words of 4+ characters (substitution)', () => {
      expect(ids(searchIndex(index, 'wallat'))).toContain('d');
    });

    it('matches one typo (deletion / insertion)', () => {
      expect(ids(searchIndex(index, 'speker'))).toContain('e');
      expect(ids(searchIndex(index, 'coffeee'))).toContain('f');
    });

    it('does not fuzzy-match very short words', () => {
      // "mog" is 3 chars: must not fuzzy-match "mug".
      expect(ids(searchIndex(index, 'mog'))).not.toContain('g');
    });

    it('does not match words two edits away', () => {
      expect(ids(searchIndex(index, 'wollat'))).not.toContain('d');
    });

    it('prefers products matching all query words', () => {
      const res = ids(searchIndex(index, 'coffee mug'));
      expect(res[0]).toBe('g');
    });

    it('searches tags', () => {
      const res = ids(searchIndex(index, 'kitchen'));
      expect(res.sort()).toEqual(['f', 'g']);
    });

    it('returns [] for empty / whitespace / unmatched queries', () => {
      expect(searchIndex(index, '')).toEqual([]);
      expect(searchIndex(index, '   ')).toEqual([]);
      expect(searchIndex(index, 'zzzxqv')).toEqual([]);
    });

    it('does not return duplicate ids', () => {
      const res = ids(searchIndex(index, 'audio wireless headphones headphones'));
      expect(new Set(res).size).toBe(res.length);
    });

    it('ignores punctuation in the query', () => {
      expect(ids(searchIndex(index, 'wallet!!!'))).toContain('d');
    });

    it('works on an empty index', () => {
      expect(searchIndex(buildIndex([]), 'anything')).toEqual([]);
    });

    it('is stable across repeated calls', () => {
      expect(searchIndex(index, 'audio')).toEqual(searchIndex(index, 'audio'));
    });
  });

  describe('generated catalog', () => {
    it('indexes 600 products quickly', () => {
      const t0 = Date.now();
      const index = buildIndex(catalog);
      expect(Date.now() - t0).toBeLessThan(3000);
      expect(index).toBeTruthy();
    });

    it('finds every product by its exact name (top 10)', () => {
      const index = buildIndex(catalog);
      const sample = catalog.filter((_, i) => i % 50 === 0);
      sample.forEach((p) => {
        const res = ids(searchIndex(index, p.name)).slice(0, 10);
        expect(res).toContain(p.id);
      });
    });

    it('answers queries in under 50ms on average', () => {
      const index = buildIndex(catalog);
      const queries = ['shirt', 'blue', 'wirless', 'lamp', 'pro', 'organic cotton', 'steel'];
      const t0 = Date.now();
      for (let i = 0; i < 5; i++) queries.forEach((q) => searchIndex(index, q));
      expect((Date.now() - t0) / (queries.length * 5)).toBeLessThan(50);
    });
  });

  describe.skipIf(!env.hasDom, 'highlight() returns a DOM element')('highlight()', () => {
    it('returns an HTMLElement containing the full text', () => {
      const el = highlight('Wireless Headphones', 'wireless');
      expect(el instanceof HTMLElement).toBe(true);
      expect(el.textContent).toBe('Wireless Headphones');
    });

    it('wraps matches in <mark>', () => {
      const el = highlight('Wireless Headphones', 'head');
      const marks = el.querySelectorAll('mark');
      expect(marks.length).toBeGreaterThan(0);
      expect(marks[0].textContent.toLowerCase()).toContain('head');
    });

    it('does not interpret HTML in the text', () => {
      const el = highlight('<img src=x onerror=alert(1)> wallet', 'wallet');
      expect(el.querySelector('img')).toBe(null);
      expect(el.textContent).toContain('<img');
    });

    it('has no marks for an empty query', () => {
      const el = highlight('Some text', '');
      expect(el.querySelectorAll('mark').length).toBe(0);
      expect(el.textContent).toBe('Some text');
    });
  });
});
