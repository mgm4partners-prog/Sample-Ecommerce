/**
 * Shared helpers for ShopLite tests.
 *
 * Kept deliberately small: anything here must work in both the browser and
 * under the Node shim.
 */
import { storage } from '../js/core/storage.js';
import { db } from '../js/core/db.js';

/**
 * Reset all persisted state: wipe every `shoplite:` key and re-run registered
 * seeders so services see a fresh, deterministic dataset.
 */
export async function resetData() {
  clearStorage();
  if (typeof db.ensureSeeded === 'function') await db.ensureSeeded();
}

/**
 * storage.clearAll() plus dropping any per-table in-memory caches the db may
 * hold, so the next read really comes from (now empty) storage.
 */
export function clearStorage() {
  storage.clearAll();
  const names = typeof db.tableNames === 'function' ? db.tableNames() : [];
  for (const name of names) {
    const t = db.table(name);
    if (t && typeof t.invalidate === 'function') t.invalidate();
  }
}

/**
 * Poll `predicate` until it returns truthy or the timeout elapses.
 * @param {() => any} predicate
 * @param {number} [timeout=2000]
 * @param {number} [interval=10]
 */
export async function waitFor(predicate, timeout = 2000, interval = 10) {
  const start = Date.now();
  for (;;) {
    const value = await predicate();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error(`waitFor timed out after ${timeout}ms`);
    await new Promise((r) => setTimeout(r, interval));
  }
}

/** Resolve after `ms` milliseconds. */
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** True if `arr` is sorted by `keyFn` in the given direction (ties allowed). */
export function isSorted(arr, keyFn, dir = 'asc') {
  for (let i = 1; i < arr.length; i++) {
    const a = keyFn(arr[i - 1]);
    const b = keyFn(arr[i]);
    if (dir === 'asc' ? a > b : a < b) return false;
  }
  return true;
}

/** ISO date string matcher (full timestamp, as produced by toISOString). */
export const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** Return true if `s` parses as a valid date. */
export const isValidDate = (s) => typeof s === 'string' && !Number.isNaN(Date.parse(s));
