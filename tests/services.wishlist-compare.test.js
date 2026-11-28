/**
 * Tests for js/services/wishlist.js and js/services/compare.js.
 */
import { describe, it, expect, beforeEach, beforeAll, createSpy } from './framework.js';
import { getWishlist, toggleWishlist, isWishlisted, clearWishlist } from '../js/services/wishlist.js';
import { getCompare, toggleCompare, clearCompare } from '../js/services/compare.js';
import { listProducts } from '../js/services/catalog.js';
import { bus } from '../js/core/events.js';
import { resetData } from './helpers.js';

/** compare entries may be ids or product objects; normalise to ids. */
const compareIds = async () => (await getCompare()).map((x) => (typeof x === 'string' ? x : x.id));

describe('services/wishlist', () => {
  let ids;
  beforeAll(async () => {
    await resetData();
    ids = (await listProducts({ pageSize: 10, sort: 'name' })).items.map((p) => p.id);
  });
  beforeEach(async () => {
    await resetData();
    await clearWishlist();
  });

  it('starts empty', async () => {
    expect(await getWishlist()).toEqual([]);
  });

  it('toggle adds and returns true', async () => {
    expect(await toggleWishlist(ids[0])).toBe(true);
    expect(await getWishlist()).toEqual([ids[0]]);
    expect(await isWishlisted(ids[0])).toBe(true);
  });

  it('toggle again removes and returns false', async () => {
    await toggleWishlist(ids[0]);
    expect(await toggleWishlist(ids[0])).toBe(false);
    expect(await getWishlist()).toEqual([]);
    expect(await isWishlisted(ids[0])).toBe(false);
  });

  it('holds several products without duplicates', async () => {
    await toggleWishlist(ids[0]);
    await toggleWishlist(ids[1]);
    await toggleWishlist(ids[2]);
    const list = await getWishlist();
    expect(list.slice().sort()).toEqual([ids[0], ids[1], ids[2]].sort());
    expect(new Set(list).size).toBe(list.length);
  });

  it('isWishlisted is false for unknown ids', async () => {
    expect(await isWishlisted('__nope__')).toBe(false);
  });

  it('clearWishlist empties the list', async () => {
    await toggleWishlist(ids[0]);
    await toggleWishlist(ids[1]);
    await clearWishlist();
    expect(await getWishlist()).toEqual([]);
  });

  it('returns a copy: mutating it does not affect state', async () => {
    await toggleWishlist(ids[0]);
    const list = await getWishlist();
    list.push('evil');
    expect(await getWishlist()).toEqual([ids[0]]);
  });

  it('persists across reads', async () => {
    await toggleWishlist(ids[3]);
    expect(await isWishlisted(ids[3])).toBe(true);
    expect(await getWishlist()).toContain(ids[3]);
  });

  it('emits wishlist:changed on toggle and clear', async () => {
    const spy = createSpy();
    const off = bus.on('wishlist:changed', spy);
    try {
      await toggleWishlist(ids[0]);
      await toggleWishlist(ids[0]);
      expect(spy.callCount).toBeGreaterThanOrEqual(2);
      const n = spy.callCount;
      await toggleWishlist(ids[1]);
      await clearWishlist();
      expect(spy.callCount).toBeGreaterThanOrEqual(n + 2);
    } finally { off(); }
  });
});

describe('services/compare', () => {
  let ids;
  beforeAll(async () => {
    await resetData();
    ids = (await listProducts({ pageSize: 10, sort: 'name' })).items.map((p) => p.id);
  });
  beforeEach(async () => {
    await resetData();
    await clearCompare();
  });

  it('starts empty', async () => {
    expect(await compareIds()).toEqual([]);
  });

  it('toggle adds then removes', async () => {
    await toggleCompare(ids[0]);
    expect(await compareIds()).toEqual([ids[0]]);
    await toggleCompare(ids[0]);
    expect(await compareIds()).toEqual([]);
  });

  it('keeps insertion order', async () => {
    await toggleCompare(ids[2]);
    await toggleCompare(ids[0]);
    await toggleCompare(ids[1]);
    expect(await compareIds()).toEqual([ids[2], ids[0], ids[1]]);
  });

  it('holds at most 4 products', async () => {
    for (let i = 0; i < 6; i++) {
      try { await toggleCompare(ids[i]); } catch { /* refusing is acceptable */ }
    }
    const list = await compareIds();
    expect(list.length).toBe(4);
    expect(new Set(list).size).toBe(4);
  });

  it('the first four stay when a fifth is refused, or the oldest is dropped', async () => {
    for (let i = 0; i < 5; i++) {
      try { await toggleCompare(ids[i]); } catch { /* refusing is acceptable */ }
    }
    const list = await compareIds();
    const refused = list.join() === ids.slice(0, 4).join();
    const rolled = list.join() === ids.slice(1, 5).join();
    expect(refused || rolled).toBe(true);
  });

  it('removing frees a slot', async () => {
    for (let i = 0; i < 4; i++) await toggleCompare(ids[i]);
    await toggleCompare(ids[0]);
    await toggleCompare(ids[5]);
    const list = await compareIds();
    expect(list).toHaveLength(4);
    expect(list).toContain(ids[5]);
    expect(list).not.toContain(ids[0]);
  });

  it('clearCompare empties the list', async () => {
    await toggleCompare(ids[0]);
    await toggleCompare(ids[1]);
    await clearCompare();
    expect(await compareIds()).toEqual([]);
  });

  it('emits compare:changed', async () => {
    const spy = createSpy();
    const off = bus.on('compare:changed', spy);
    try {
      await toggleCompare(ids[0]);
      await clearCompare();
      expect(spy.callCount).toBeGreaterThanOrEqual(2);
    } finally { off(); }
  });

  it('is independent from the wishlist', async () => {
    await clearWishlist();
    await toggleCompare(ids[0]);
    expect(await getWishlist()).toEqual([]);
  });
});
