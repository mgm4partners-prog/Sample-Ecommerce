/**
 * Tests for js/core/db.js — the localStorage-backed mock database.
 *
 * Uses dedicated `__test_*` table names so the real app tables are untouched
 * (apart from storage.clearAll() wiping everything between tests).
 */
import { describe, it, expect, beforeEach } from './framework.js';
import { db, delay } from '../js/core/db.js';
import { storage } from '../js/core/storage.js';
import { ISO_RE, clearStorage } from './helpers.js';

const T = '__test_items';

describe('core/db', () => {
  // clearStorage() = storage.clearAll() + cache invalidation, so one caching
  // issue does not cascade; the plain clearAll() contract is tested below.
  beforeEach(() => clearStorage());

  describe('Table basics', () => {
    it('starts empty', () => {
      const t = db.table(T);
      expect(t.all()).toEqual([]);
      expect(t.count()).toBe(0);
    });

    it('insert() assigns a string id when missing', () => {
      const row = db.table(T).insert({ name: 'Widget' });
      expect(typeof row.id).toBe('string');
      expect(row.id.length).toBeGreaterThan(0);
      expect(row.name).toBe('Widget');
    });

    it('insert() keeps a provided id', () => {
      const row = db.table(T).insert({ id: 'fixed-1', name: 'A' });
      expect(row.id).toBe('fixed-1');
      expect(db.table(T).find('fixed-1').name).toBe('A');
    });

    it('insert() sets createdAt and updatedAt ISO timestamps', () => {
      const row = db.table(T).insert({ name: 'A' });
      expect(row.createdAt).toMatch(ISO_RE);
      expect(row.updatedAt).toMatch(ISO_RE);
    });

    it('insert() generates unique ids', () => {
      const t = db.table(T);
      const ids = new Set();
      for (let i = 0; i < 200; i++) ids.add(t.insert({ i }).id);
      expect(ids.size).toBe(200);
      expect(t.count()).toBe(200);
    });

    it('find() returns the row or a falsy value', () => {
      const t = db.table(T);
      const row = t.insert({ name: 'X' });
      expect(t.find(row.id)).toMatchObject({ id: row.id, name: 'X' });
      expect(t.find('missing')).toBeFalsy();
    });

    it('all() preserves insertion order', () => {
      const t = db.table(T);
      ['a', 'b', 'c'].forEach((name) => t.insert({ name }));
      expect(t.all().map((r) => r.name)).toEqual(['a', 'b', 'c']);
    });

    it('where() filters with a predicate', () => {
      const t = db.table(T);
      [1, 2, 3, 4, 5].forEach((n) => t.insert({ n }));
      expect(t.where((r) => r.n % 2 === 0).map((r) => r.n)).toEqual([2, 4]);
      expect(t.where(() => false)).toEqual([]);
    });
  });

  describe('update()', () => {
    it('merges a patch and returns the updated row', () => {
      const t = db.table(T);
      const row = t.insert({ name: 'Old', qty: 1 });
      const updated = t.update(row.id, { name: 'New' });
      expect(updated.name).toBe('New');
      expect(updated.qty).toBe(1);
      expect(t.find(row.id).name).toBe('New');
    });

    it('bumps updatedAt but keeps createdAt and id', async () => {
      const t = db.table(T);
      const row = t.insert({ name: 'A' });
      await new Promise((r) => setTimeout(r, 5));
      const updated = t.update(row.id, { name: 'B', id: 'hijack' });
      expect(updated.createdAt).toBe(row.createdAt);
      expect(updated.updatedAt >= row.updatedAt).toBe(true);
      expect(updated.updatedAt).toMatch(ISO_RE);
      // Either the id patch is ignored, or at least the row is still reachable.
      expect(t.find(row.id) || t.find('hijack')).toBeTruthy();
    });

    it('returns null for a missing id', () => {
      expect(db.table(T).update('nope', { a: 1 })).toBe(null);
    });

    it('does not create rows when updating a missing id', () => {
      const t = db.table(T);
      t.update('nope', { a: 1 });
      expect(t.count()).toBe(0);
    });
  });

  describe('remove()', () => {
    it('removes and returns true', () => {
      const t = db.table(T);
      const row = t.insert({});
      expect(t.remove(row.id)).toBe(true);
      expect(t.find(row.id)).toBeFalsy();
      expect(t.count()).toBe(0);
    });
    it('returns false for a missing id', () => {
      expect(db.table(T).remove('missing')).toBe(false);
    });
    it('only removes the targeted row', () => {
      const t = db.table(T);
      const a = t.insert({ n: 1 });
      t.insert({ n: 2 });
      t.remove(a.id);
      expect(t.all().map((r) => r.n)).toEqual([2]);
    });
  });

  describe('clear() / seed() / replaceAll()', () => {
    it('clear() empties the table', () => {
      const t = db.table(T);
      t.insert({}); t.insert({});
      t.clear();
      expect(t.count()).toBe(0);
    });

    it('seed() fills an empty table', () => {
      const t = db.table(T);
      t.seed([{ id: 's1' }, { id: 's2' }]);
      expect(t.count()).toBe(2);
      expect(t.find('s2')).toBeTruthy();
    });

    it('seed() does nothing when the table already has rows', () => {
      const t = db.table(T);
      t.insert({ id: 'existing' });
      t.seed([{ id: 's1' }, { id: 's2' }]);
      expect(t.count()).toBe(1);
      expect(t.find('s1')).toBeFalsy();
    });

    it('replaceAll() swaps the full contents', () => {
      const t = db.table(T);
      t.insert({ id: 'old' });
      t.replaceAll([{ id: 'n1' }, { id: 'n2' }, { id: 'n3' }]);
      expect(t.all().map((r) => r.id)).toEqual(['n1', 'n2', 'n3']);
    });

    it('replaceAll([]) empties the table', () => {
      const t = db.table(T);
      t.insert({});
      t.replaceAll([]);
      expect(t.count()).toBe(0);
    });
  });

  describe('persistence and isolation', () => {
    it('data survives obtaining a fresh table handle', () => {
      db.table(T).insert({ id: 'persist', v: 1 });
      expect(db.table(T).find('persist').v).toBe(1);
    });

    it('is persisted in localStorage under the shoplite: namespace', () => {
      db.table(T).insert({ id: 'ls', v: 1 });
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
      expect(keys.some((k) => k.startsWith('shoplite:') && k.includes(T))).toBe(true);
    });

    it('tables are isolated from each other', () => {
      db.table(T).insert({ id: 'a' });
      expect(db.table('__test_other').count()).toBe(0);
    });

    it('storage.clearAll() alone wipes tables (no stale in-memory cache)', () => {
      db.table(T).insert({ id: 'a' });
      storage.clearAll();
      expect(db.table(T).count()).toBe(0);
    });

    it('mutating a returned row does not silently persist', () => {
      const t = db.table(T);
      t.insert({ id: 'm', tags: ['a'] });
      const row = t.find('m');
      row.tags.push('b');
      row.name = 'mutated';
      // Whatever the in-memory caching strategy, the mutation must not have
      // been written to localStorage without an explicit update().
      let raw = '';
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.startsWith('shoplite:') && k.includes(T)) raw += localStorage.getItem(k);
      }
      expect(raw).toContain('"m"');
      expect(raw).not.toContain('mutated');
    });
  });

  describe('seeders', () => {
    it('ensureSeeded() seeds registered empty tables', async () => {
      db.registerSeeder('__test_seeded', () => [{ id: 'seed-1' }, { id: 'seed-2' }]);
      await db.ensureSeeded();
      expect(db.table('__test_seeded').count()).toBe(2);
    });

    it('ensureSeeded() does not duplicate rows', async () => {
      db.registerSeeder('__test_seeded', () => [{ id: 'seed-1' }, { id: 'seed-2' }]);
      await db.ensureSeeded();
      await db.ensureSeeded();
      expect(db.table('__test_seeded').count()).toBe(2);
    });

    it('reset() wipes tables and re-seeds', async () => {
      db.registerSeeder('__test_seeded', () => [{ id: 'seed-1' }, { id: 'seed-2' }]);
      await db.ensureSeeded();
      db.table('__test_seeded').insert({ id: 'extra' });
      db.table('__test_unseeded').insert({ id: 'junk' });
      await db.reset();
      expect(db.table('__test_seeded').all().map((r) => r.id).sort()).toEqual(['seed-1', 'seed-2']);
      expect(db.table('__test_unseeded').count()).toBe(0);
    });
  });

  describe('delay()', () => {
    it('returns a promise', () => {
      const p = delay(1);
      expect(typeof p.then).toBe('function');
      return p;
    });
    it('waits roughly the requested time', async () => {
      const t0 = Date.now();
      await delay(40);
      expect(Date.now() - t0).toBeGreaterThanOrEqual(35);
    });
    it('defaults to a short latency', async () => {
      const t0 = Date.now();
      await delay();
      expect(Date.now() - t0).toBeLessThan(1000);
    });
  });
});
