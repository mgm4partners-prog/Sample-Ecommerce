/**
 * @file Internal helpers shared by the ShopLite services layer.
 *
 * NOT part of the public contract (see docs/ARCHITECTURE.md). Pages and
 * components should import from the individual service modules or from
 * `js/services/index.js`, never from this file.
 *
 * Responsibilities:
 *  - typed service errors
 *  - lazy, memoised `db.ensureSeeded()` + simulated latency
 *  - session (current user id) bookkeeping, shared by auth/cart/wishlist/...
 *    without creating import cycles between those services
 *  - small deterministic PRNG / hashing helpers (kept local so that analytics
 *    output is stable regardless of how js/core/utils.js implements them)
 *  - input normalisation helpers (ints, arrays, emails)
 */

import { db, delay } from '../core/db.js';
import { bus } from '../core/events.js';
import { storage } from '../core/storage.js';
// Importing seed.js registers all table seeders before anything touches the DB.
import './seed.js';

/* ------------------------------------------------------------------------ */
/* Errors                                                                   */
/* ------------------------------------------------------------------------ */

/**
 * Error thrown by services for expected, user-facing failures
 * (validation, authorization, out-of-stock...). `message` is safe to show.
 */
export class ServiceError extends Error {
  /**
   * @param {string} message Human readable message.
   * @param {string} [code='error'] Machine readable code, e.g. 'not_found'.
   * @param {object} [details] Optional extra data (field errors, ids...).
   */
  constructor(message, code = 'error', details = undefined) {
    super(message);
    this.name = 'ServiceError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

/* ------------------------------------------------------------------------ */
/* DB access                                                                */
/* ------------------------------------------------------------------------ */

/** Table names used by the services layer. */
export const TABLES = Object.freeze({
  products: 'products',
  categories: 'categories',
  brands: 'brands',
  reviews: 'reviews',
  coupons: 'coupons',
  users: 'users',
  orders: 'orders',
  settings: 'settings',
  addresses: 'addresses',
  stockHistory: 'stock_history',
  subscribers: 'subscribers'
});

/**
 * Shorthand for `db.table(name)`.
 * @param {string} name
 * @returns {object} Table
 */
export function T(name) {
  return db.table(name);
}

let seedPromise = null;

/**
 * Make sure every registered seeder has run. Safe to call repeatedly; the
 * first call is memoised. Works whether `db.ensureSeeded()` is sync or async.
 * @returns {Promise<void>}
 */
export function ensureReady() {
  if (!seedPromise) {
    try {
      seedPromise = Promise.resolve(db.ensureSeeded()).catch((err) => {
        seedPromise = null; // allow a retry on the next call
        throw err;
      });
    } catch (err) {
      seedPromise = null;
      return Promise.reject(err);
    }
  }
  return seedPromise;
}

/**
 * Synchronous best-effort seeding for the sync parts of the API
 * (getCart, getStock, ...). If `db.ensureSeeded()` is synchronous the tables
 * are populated when this returns; if it is async we still kick it off.
 */
export function ensureReadySync() {
  if (!seedPromise) {
    ensureReady().catch(() => { /* surfaced by the async callers */ });
  }
}

/**
 * Await seeding and then simulated network latency.
 * @param {number} [ms] Latency in ms; `undefined` uses db's default, 0 skips.
 * @returns {Promise<void>}
 */
export async function ready(ms) {
  await ensureReady();
  if (ms === 0) return;
  await (ms === undefined ? delay() : delay(ms));
}

/* ------------------------------------------------------------------------ */
/* Events                                                                   */
/* ------------------------------------------------------------------------ */

/**
 * Emit on the app bus, never letting a faulty listener break a service call.
 * @param {string} evt
 * @param {*} payload
 */
export function emit(evt, payload) {
  try {
    bus.emit(evt, payload);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[services] listener for "${evt}" threw`, err);
  }
}

/* ------------------------------------------------------------------------ */
/* Session                                                                  */
/* ------------------------------------------------------------------------ */

const SESSION_KEY = 'session';

/**
 * Id of the signed-in user or null. Does not validate that the user still
 * exists (auth.currentUser() does that).
 * @returns {string|null}
 */
export function sessionUserId() {
  const s = storage.get(SESSION_KEY, null);
  return s && typeof s.userId === 'string' ? s.userId : null;
}

/**
 * Persist (or clear, with null) the signed-in user id.
 * @param {string|null} userId
 */
export function setSessionUserId(userId) {
  if (userId) storage.set(SESSION_KEY, { userId, at: nowIso() });
  else storage.remove(SESSION_KEY);
}

/**
 * Build a per-user storage key: `cart:u_123` or `cart:guest`.
 * @param {string} prefix
 * @param {string|null} [userId] Defaults to the session user.
 * @returns {string}
 */
export function userKey(prefix, userId = sessionUserId()) {
  return `${prefix}:${userId || 'guest'}`;
}

/**
 * Raw user record for the session (including password hash) or null.
 * @returns {object|null}
 */
export function sessionUserRecord() {
  const id = sessionUserId();
  if (!id) return null;
  ensureReadySync();
  return T(TABLES.users).find(id) || null;
}

/**
 * Strip secrets from a user record before handing it to the UI.
 * @param {object|null} u
 * @returns {object|null}
 */
export function sanitizeUser(u) {
  if (!u) return null;
  // eslint-disable-next-line no-unused-vars
  const { passwordHash, salt, ...rest } = u;
  return rest;
}

/** @returns {boolean} true when the session user has role 'admin'. */
export function sessionIsAdmin() {
  const u = sessionUserRecord();
  return !!u && u.role === 'admin';
}

/* ------------------------------------------------------------------------ */
/* Deterministic randomness                                                  */
/* ------------------------------------------------------------------------ */

/**
 * 32-bit FNV-1a string hash (stable across platforms).
 * @param {string} str
 * @returns {number} unsigned 32-bit int
 */
export function hash32(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Mulberry32 PRNG. Returns a function producing floats in [0, 1).
 * @param {number|string} seed
 * @returns {() => number}
 */
export function rng(seed) {
  let a = (typeof seed === 'number' ? seed : hash32(seed)) >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------------ */
/* Normalisation                                                            */
/* ------------------------------------------------------------------------ */

/** @returns {string} current time as ISO string. */
export function nowIso() {
  return new Date().toISOString();
}

/**
 * Parse an integer, returning `fallback` for null/''/NaN.
 * @param {*} v
 * @param {number|null} [fallback=null]
 * @returns {number|null}
 */
export function toInt(v, fallback = null) {
  if (v === null || v === undefined || v === '') return fallback;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

/**
 * Parse a finite number, returning `fallback` otherwise.
 * @param {*} v
 * @param {number|null} [fallback=null]
 * @returns {number|null}
 */
export function toNum(v, fallback = null) {
  if (v === null || v === undefined || v === '') return fallback;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Clamp a number into [min, max].
 * @param {number} n
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clampNum(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

/**
 * Normalise "multi value" inputs: arrays, comma separated strings, single
 * values, null. Returns a de-duplicated array of non-empty strings.
 * @param {*} v
 * @returns {string[]}
 */
export function toList(v) {
  if (v === null || v === undefined || v === '') return [];
  const raw = Array.isArray(v) ? v : String(v).split(',');
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (item === null || item === undefined) continue;
    const s = String(item).trim();
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

/**
 * Lower-case and trim an email address.
 * @param {string} email
 * @returns {string}
 */
export function normEmail(email) {
  return String(email || '').trim().toLowerCase();
}

/** Pragmatic email check (not RFC complete, intentionally). */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Date used for reporting: `placedAt` (explicit, used by synthetic orders)
 * falling back to db's `createdAt`.
 * @param {object} order
 * @returns {string} ISO date
 */
export function orderDate(order) {
  return order.placedAt || order.createdAt;
}

/**
 * Local calendar day key `YYYY-MM-DD` for a Date.
 * @param {Date} d
 * @returns {string}
 */
export function dayKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Read a JSON value from storage, guaranteeing it is an array.
 * @param {string} key
 * @returns {Array}
 */
export function readList(key) {
  const v = storage.get(key, []);
  return Array.isArray(v) ? v : [];
}

export { storage, db, bus };
