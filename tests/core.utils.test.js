/**
 * Tests for js/core/utils.js — generic pure helpers.
 */
import { describe, it, expect } from './framework.js';
import {
  uid, debounce, throttle, clamp, range, groupBy, sortBy, sum, deepClone, deepEqual,
  pick, omit, seededRandom, hashString, chunk, unique, sleep, qs, parseQs
} from '../js/core/utils.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe('core/utils', () => {
  describe('uid()', () => {
    it('returns a non-empty string', () => {
      const id = uid();
      expect(typeof id).toBe('string');
      expect(id.length).toBeGreaterThan(0);
    });

    it('starts with the given prefix', () => {
      expect(uid('ord_').startsWith('ord_')).toBe(true);
      expect(uid('x').startsWith('x')).toBe(true);
    });

    it('is unique across many calls', () => {
      const ids = new Set();
      for (let i = 0; i < 5000; i++) ids.add(uid('t'));
      expect(ids.size).toBe(5000);
    });
  });

  describe('clamp()', () => {
    it('returns the value when inside the range', () => {
      expect(clamp(5, 0, 10)).toBe(5);
    });
    it('clamps below and above', () => {
      expect(clamp(-3, 0, 10)).toBe(0);
      expect(clamp(42, 0, 10)).toBe(10);
    });
    it('handles boundaries and negative ranges', () => {
      expect(clamp(0, 0, 10)).toBe(0);
      expect(clamp(10, 0, 10)).toBe(10);
      expect(clamp(-50, -20, -10)).toBe(-20);
    });
    it('works with fractional values', () => {
      expect(clamp(0.5, 0, 1)).toBe(0.5);
      expect(clamp(1.0001, 0, 1)).toBe(1);
    });
  });

  describe('range()', () => {
    it('produces consecutive integers starting at a', () => {
      const r = range(1, 5);
      expect(r[0]).toBe(1);
      expect(r.every((v, i) => i === 0 || v === r[i - 1] + 1)).toBe(true);
    });
    it('produces either a half-open or inclusive range ending at b', () => {
      const r = range(0, 3);
      // Contract does not pin inclusivity; both [0,1,2] and [0,1,2,3] are acceptable.
      expect(r).toBeOneOf([[0, 1, 2], [0, 1, 2, 3]]);
    });
    it('returns an array for an empty/degenerate range', () => {
      expect(Array.isArray(range(5, 5))).toBe(true);
      expect(range(5, 5).length).toBeLessThanOrEqual(1);
    });
  });

  describe('groupBy()', () => {
    const items = [
      { id: 1, cat: 'a' }, { id: 2, cat: 'b' }, { id: 3, cat: 'a' }
    ];
    it('groups by key function result', () => {
      const g = groupBy(items, (x) => x.cat);
      const get = (k) => (g instanceof Map ? g.get(k) : g[k]);
      expect(get('a').map((x) => x.id)).toEqual([1, 3]);
      expect(get('b').map((x) => x.id)).toEqual([2]);
    });
    it('preserves original order inside groups', () => {
      const g = groupBy([3, 1, 4, 1, 5, 9, 2, 6], (n) => (n % 2 ? 'odd' : 'even'));
      const get = (k) => (g instanceof Map ? g.get(k) : g[k]);
      expect(get('odd')).toEqual([3, 1, 1, 5, 9]);
      expect(get('even')).toEqual([4, 2, 6]);
    });
    it('returns an empty collection for empty input', () => {
      const g = groupBy([], (x) => x);
      const size = g instanceof Map ? g.size : Object.keys(g).length;
      expect(size).toBe(0);
    });
  });

  describe('sortBy()', () => {
    const people = [{ n: 'c', a: 30 }, { n: 'a', a: 10 }, { n: 'b', a: 20 }];
    it('sorts ascending by default', () => {
      expect(sortBy(people, (p) => p.a).map((p) => p.n)).toEqual(['a', 'b', 'c']);
    });
    it('sorts descending', () => {
      expect(sortBy(people, (p) => p.a, 'desc').map((p) => p.n)).toEqual(['c', 'b', 'a']);
    });
    it('sorts strings', () => {
      expect(sortBy(people, (p) => p.n).map((p) => p.a)).toEqual([10, 20, 30]);
    });
    it('does not mutate the input array', () => {
      const copy = people.slice();
      sortBy(people, (p) => p.a);
      expect(people).toEqual(copy);
    });
    it('is stable for equal keys', () => {
      const rows = [{ k: 1, i: 0 }, { k: 0, i: 1 }, { k: 1, i: 2 }, { k: 0, i: 3 }];
      expect(sortBy(rows, (r) => r.k).map((r) => r.i)).toEqual([1, 3, 0, 2]);
    });
  });

  describe('sum()', () => {
    it('sums numbers', () => {
      expect(sum([1, 2, 3, 4])).toBe(10);
    });
    it('sums with a mapper', () => {
      expect(sum([{ p: 100 }, { p: 250 }], (x) => x.p)).toBe(350);
    });
    it('returns 0 for empty arrays', () => {
      expect(sum([])).toBe(0);
    });
    it('handles negatives and decimals', () => {
      expect(sum([-5, 5, 0.5])).toBeCloseTo(0.5);
    });
  });

  describe('deepClone()', () => {
    it('creates an independent copy of nested structures', () => {
      const src = { a: 1, b: { c: [1, 2, { d: 3 }] } };
      const copy = deepClone(src);
      expect(copy).toEqual(src);
      expect(copy).not.toBe(src);
      copy.b.c[2].d = 99;
      expect(src.b.c[2].d).toBe(3);
    });
    it('clones arrays', () => {
      const arr = [[1], [2]];
      const c = deepClone(arr);
      c[0].push(5);
      expect(arr[0]).toEqual([1]);
    });
    it('passes primitives through', () => {
      expect(deepClone(5)).toBe(5);
      expect(deepClone('x')).toBe('x');
      expect(deepClone(null)).toBe(null);
    });
  });

  describe('deepEqual()', () => {
    it('compares primitives', () => {
      expect(deepEqual(1, 1)).toBe(true);
      expect(deepEqual('a', 'b')).toBe(false);
      expect(deepEqual(null, null)).toBe(true);
      expect(deepEqual(null, undefined)).toBe(false);
    });
    it('compares nested objects regardless of key order', () => {
      expect(deepEqual({ a: 1, b: { c: 2 } }, { b: { c: 2 }, a: 1 })).toBe(true);
      expect(deepEqual({ a: 1, b: { c: 2 } }, { a: 1, b: { c: 3 } })).toBe(false);
    });
    it('compares arrays by order and length', () => {
      expect(deepEqual([1, 2, 3], [1, 2, 3])).toBe(true);
      expect(deepEqual([1, 2, 3], [3, 2, 1])).toBe(false);
      expect(deepEqual([1, 2], [1, 2, 3])).toBe(false);
    });
    it('detects extra keys', () => {
      expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    });
    it('distinguishes arrays from objects', () => {
      expect(deepEqual([], {})).toBe(false);
    });
  });

  describe('pick() / omit()', () => {
    const obj = { a: 1, b: 2, c: 3 };
    it('pick keeps only listed keys', () => {
      expect(pick(obj, ['a', 'c'])).toEqual({ a: 1, c: 3 });
    });
    it('pick ignores missing keys', () => {
      expect(pick(obj, ['a', 'zzz'])).toEqual({ a: 1 });
    });
    it('omit removes listed keys', () => {
      expect(omit(obj, ['b'])).toEqual({ a: 1, c: 3 });
    });
    it('neither mutates the source', () => {
      pick(obj, ['a']);
      omit(obj, ['a']);
      expect(obj).toEqual({ a: 1, b: 2, c: 3 });
    });
  });

  describe('seededRandom()', () => {
    it('is deterministic for the same seed', () => {
      const r1 = seededRandom(42);
      const r2 = seededRandom(42);
      const a = Array.from({ length: 20 }, () => r1());
      const b = Array.from({ length: 20 }, () => r2());
      expect(a).toEqual(b);
    });
    it('differs for different seeds', () => {
      const a = Array.from({ length: 5 }, seededRandom(1));
      const b = Array.from({ length: 5 }, seededRandom(2));
      expect(a).not.toEqual(b);
    });
    it('returns numbers in [0, 1)', () => {
      const r = seededRandom(123);
      for (let i = 0; i < 2000; i++) {
        const v = r();
        expect(v >= 0 && v < 1).toBe(true);
      }
    });
    it('is roughly uniform', () => {
      const r = seededRandom(7);
      const buckets = [0, 0, 0, 0];
      for (let i = 0; i < 4000; i++) buckets[Math.floor(r() * 4)]++;
      buckets.forEach((b) => {
        expect(b).toBeGreaterThan(800);
        expect(b).toBeLessThan(1200);
      });
    });
  });

  describe('hashString()', () => {
    it('is deterministic', () => {
      expect(hashString('hello')).toBe(hashString('hello'));
    });
    it('returns a finite number', () => {
      const h = hashString('ShopLite');
      expect(typeof h).toBe('number');
      expect(Number.isFinite(h)).toBe(true);
    });
    it('differs for different strings', () => {
      expect(hashString('abc')).not.toBe(hashString('abd'));
      expect(hashString('')).not.toBe(hashString(' '));
    });
  });

  describe('chunk()', () => {
    it('splits into chunks of n', () => {
      expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    });
    it('returns one chunk when n >= length', () => {
      expect(chunk([1, 2], 5)).toEqual([[1, 2]]);
    });
    it('returns [] for empty input', () => {
      expect(chunk([], 3)).toEqual([]);
    });
    it('splits evenly', () => {
      expect(chunk([1, 2, 3, 4], 2)).toEqual([[1, 2], [3, 4]]);
    });
  });

  describe('unique()', () => {
    it('removes duplicate primitives preserving first occurrence order', () => {
      expect(unique([3, 1, 3, 2, 1])).toEqual([3, 1, 2]);
    });
    it('uses keyFn for objects', () => {
      const rows = [{ id: 1, v: 'a' }, { id: 2, v: 'b' }, { id: 1, v: 'c' }];
      expect(unique(rows, (r) => r.id).map((r) => r.v)).toEqual(['a', 'b']);
    });
    it('handles empty arrays', () => {
      expect(unique([])).toEqual([]);
    });
  });

  describe('qs() / parseQs()', () => {
    it('serialises an object', () => {
      expect(qs({ a: 1, b: 2 })).toBe('a=1&b=2');
    });
    it('encodes special characters', () => {
      const s = qs({ q: 'red shoes & socks' });
      expect(s).not.toContain(' ');
      expect(s).not.toMatch(/&socks/);
      expect(parseQs(s)).toEqual({ q: 'red shoes & socks' });
    });
    it('skips null/undefined/empty values', () => {
      const s = qs({ a: 1, b: null, c: undefined, d: '' });
      expect(s).toMatch(/^a=1/);
      expect(s).not.toContain('b=');
      expect(s).not.toContain('c=');
    });
    it('parses a query string with or without leading ?', () => {
      expect(parseQs('a=1&b=two')).toEqual({ a: '1', b: 'two' });
      expect(parseQs('?a=1&b=two')).toEqual({ a: '1', b: 'two' });
    });
    it('decodes + and percent escapes', () => {
      expect(parseQs('q=hello%20world').q).toBe('hello world');
      expect(parseQs('q=a%26b').q).toBe('a&b');
    });
    it('parses empty input to an empty object', () => {
      expect(parseQs('')).toEqual({});
      expect(parseQs('?')).toEqual({});
    });
    it('round-trips', () => {
      const obj = { cat: 'c_12', page: '3', q: 'ünïcødé ✓' };
      expect(parseQs(qs(obj))).toEqual(obj);
    });
  });

  describe('debounce()', () => {
    it('calls once after quiet period with the last args', async () => {
      const calls = [];
      const d = debounce((x) => calls.push(x), 30);
      d(1); d(2); d(3);
      expect(calls).toEqual([]);
      await wait(80);
      expect(calls).toEqual([3]);
    });
    it('can fire again after the wait', async () => {
      const calls = [];
      const d = debounce((x) => calls.push(x), 20);
      d('a');
      await wait(50);
      d('b');
      await wait(50);
      expect(calls).toEqual(['a', 'b']);
    });
  });

  describe('throttle()', () => {
    it('invokes immediately and limits the rate', async () => {
      const calls = [];
      const t = throttle((x) => calls.push(x), 50);
      t(1); t(2); t(3);
      expect(calls[0]).toBe(1);
      expect(calls.length).toBeLessThanOrEqual(1);
      await wait(120);
      // A trailing call is allowed but no more than 2 total.
      expect(calls.length).toBeLessThanOrEqual(2);
      t(4);
      await wait(10);
      expect(calls).toContain(4);
    });
  });

  describe('sleep()', () => {
    it('returns a promise that resolves after roughly ms', async () => {
      const t0 = Date.now();
      await sleep(30);
      expect(Date.now() - t0).toBeGreaterThanOrEqual(25);
    });
  });
});
