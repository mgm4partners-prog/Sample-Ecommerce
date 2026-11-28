/**
 * Tests for js/core/store.js and js/core/storage.js.
 */
import { describe, it, expect, beforeEach, createSpy } from './framework.js';
import { Store, createStore } from '../js/core/store.js';
import { storage } from '../js/core/storage.js';

describe('core/storage', () => {
  beforeEach(() => storage.clearAll());

  it('round-trips JSON values', () => {
    storage.set('obj', { a: 1, b: [1, 2, { c: 'x' }] });
    expect(storage.get('obj')).toEqual({ a: 1, b: [1, 2, { c: 'x' }] });
  });

  it('stores primitives', () => {
    storage.set('n', 42);
    storage.set('s', 'text');
    storage.set('b', false);
    expect(storage.get('n')).toBe(42);
    expect(storage.get('s')).toBe('text');
    expect(storage.get('b')).toBe(false);
  });

  it('returns the fallback for missing keys', () => {
    expect(storage.get('missing', 'fb')).toBe('fb');
    expect(storage.get('missing', null)).toBe(null);
  });

  it('does not return the fallback for stored falsy values', () => {
    storage.set('zero', 0);
    expect(storage.get('zero', 99)).toBe(0);
  });

  it('namespaces keys with the shoplite: prefix', () => {
    storage.set('ns-test', 1);
    expect(localStorage.getItem('shoplite:ns-test')).toBe('1');
    expect(localStorage.getItem('ns-test')).toBe(null);
  });

  it('remove() deletes a key', () => {
    storage.set('k', 1);
    storage.remove('k');
    expect(storage.get('k', 'gone')).toBe('gone');
  });

  it('clearAll() removes only namespaced keys', () => {
    localStorage.setItem('foreign-key', 'keep');
    storage.set('a', 1);
    storage.set('b', 2);
    storage.clearAll();
    expect(storage.get('a', null)).toBe(null);
    expect(storage.get('b', null)).toBe(null);
    expect(localStorage.getItem('foreign-key')).toBe('keep');
    localStorage.removeItem('foreign-key');
  });

  it('returns the fallback for corrupt JSON instead of throwing', () => {
    localStorage.setItem('shoplite:corrupt', '{not json');
    expect(() => storage.get('corrupt', 'fb')).not.toThrow();
    expect(storage.get('corrupt', 'fb')).toBe('fb');
  });
});

describe('core/store', () => {
  beforeEach(() => storage.clearAll());

  const initial = () => ({ user: { name: 'Demo', prefs: { theme: 'light' } }, count: 0, items: [] });

  it('createStore returns a Store instance', () => {
    expect(createStore({ a: 1 })).toBeInstanceOf(Store);
  });

  describe('get()', () => {
    it('returns the whole state without a path', () => {
      const s = new Store(initial());
      expect(s.get()).toEqual(initial());
    });
    it('reads dot paths', () => {
      const s = new Store(initial());
      expect(s.get('user.name')).toBe('Demo');
      expect(s.get('user.prefs.theme')).toBe('light');
    });
    it('returns undefined for missing paths', () => {
      const s = new Store(initial());
      expect(s.get('user.nope')).toBeUndefined();
      expect(s.get('a.b.c.d')).toBeUndefined();
    });
  });

  describe('set()', () => {
    it('writes top-level values', () => {
      const s = new Store(initial());
      s.set('count', 5);
      expect(s.get('count')).toBe(5);
    });
    it('writes nested values', () => {
      const s = new Store(initial());
      s.set('user.prefs.theme', 'dark');
      expect(s.get('user.prefs.theme')).toBe('dark');
      expect(s.get('user.name')).toBe('Demo');
    });
    it('creates intermediate objects', () => {
      const s = new Store({});
      s.set('a.b.c', 1);
      expect(s.get('a')).toEqual({ b: { c: 1 } });
    });
    it('does not mutate the initial object passed to the constructor', () => {
      const init = initial();
      const s = new Store(init);
      s.set('user.name', 'Changed');
      expect(init.user.name).toBe('Demo');
    });
  });

  describe('update()', () => {
    it('applies a function to the current value', () => {
      const s = new Store(initial());
      s.update('count', (n) => n + 1);
      s.update('count', (n) => n + 1);
      expect(s.get('count')).toBe(2);
    });
    it('works with arrays', () => {
      const s = new Store(initial());
      s.update('items', (arr) => [...arr, 'x']);
      expect(s.get('items')).toEqual(['x']);
    });
  });

  describe('subscribe()', () => {
    it('notifies subscribers of the exact path', () => {
      const s = new Store(initial());
      const spy = createSpy();
      s.subscribe('count', spy);
      s.set('count', 3);
      expect(spy.callCount).toBeGreaterThanOrEqual(1);
    });
    it('passes the new value as the first argument for path subscribers', () => {
      const s = new Store(initial());
      const spy = createSpy();
      s.subscribe('count', spy);
      s.set('count', 7);
      expect(spy.lastCall[0]).toBe(7);
    });
    it("'*' receives every change", () => {
      const s = new Store(initial());
      const spy = createSpy();
      s.subscribe('*', spy);
      s.set('count', 1);
      s.set('user.name', 'X');
      expect(spy.callCount).toBe(2);
    });
    it('does not notify unrelated paths', () => {
      const s = new Store(initial());
      const spy = createSpy();
      s.subscribe('count', spy);
      s.set('user.name', 'Other');
      expect(spy.callCount).toBe(0);
    });
    it('notifies parent-path subscribers on nested changes', () => {
      const s = new Store(initial());
      const spy = createSpy();
      s.subscribe('user', spy);
      s.set('user.prefs.theme', 'dark');
      expect(spy.callCount).toBeGreaterThanOrEqual(1);
    });
    it('returns an unsubscribe function', () => {
      const s = new Store(initial());
      const spy = createSpy();
      const off = s.subscribe('count', spy);
      expect(typeof off).toBe('function');
      off();
      s.set('count', 9);
      expect(spy.callCount).toBe(0);
    });
    it('update() notifies too', () => {
      const s = new Store(initial());
      const spy = createSpy();
      s.subscribe('count', spy);
      s.update('count', (n) => n + 10);
      expect(spy.callCount).toBeGreaterThanOrEqual(1);
    });
  });

  describe('reset()', () => {
    it('restores the initial state after nested changes', () => {
      const s = new Store(initial());
      s.set('user.prefs.theme', 'dark');
      s.update('items', (a) => [...a, 1, 2]);
      s.reset();
      expect(s.get()).toEqual(initial());
    });
    it('can be reset repeatedly', () => {
      const s = new Store({ n: 1 });
      s.set('n', 2); s.reset();
      s.set('n', 3); s.reset();
      expect(s.get('n')).toBe(1);
    });
    it('notifies wildcard subscribers', () => {
      const s = new Store({ n: 1 });
      const spy = createSpy();
      s.subscribe('*', spy);
      s.set('n', 2);
      s.reset();
      expect(spy.callCount).toBeGreaterThanOrEqual(2);
    });
  });

  describe('persistence (persistKey)', () => {
    it('persists state and restores it in a new instance', () => {
      const a = createStore({ count: 0 }, { persistKey: 'test-store' });
      a.set('count', 41);
      const b = createStore({ count: 0 }, { persistKey: 'test-store' });
      expect(b.get('count')).toBe(41);
    });
    it('writes through the namespaced storage module', () => {
      const a = createStore({ v: 'x' }, { persistKey: 'persist-ns' });
      a.set('v', 'y');
      expect(localStorage.getItem('shoplite:persist-ns')).toBeTruthy();
    });
    it('does not persist without a persistKey', () => {
      const before = localStorage.length;
      const a = createStore({ v: 1 });
      a.set('v', 2);
      expect(localStorage.length).toBe(before);
    });
    it('separate keys stay independent', () => {
      const a = createStore({ n: 0 }, { persistKey: 'iso-a' });
      const b = createStore({ n: 0 }, { persistKey: 'iso-b' });
      a.set('n', 1);
      b.set('n', 2);
      expect(createStore({ n: 0 }, { persistKey: 'iso-a' }).get('n')).toBe(1);
      expect(createStore({ n: 0 }, { persistKey: 'iso-b' }).get('n')).toBe(2);
    });
  });
});
