/**
 * @file utils.js — general-purpose pure helpers (no DOM access).
 */

let uidCounter = 0;

/**
 * Generate a reasonably unique id: prefix + time base36 + counter + random.
 * @param {string} [prefix='']
 * @returns {string}
 */
export function uid(prefix = '') {
  uidCounter = (uidCounter + 1) % 1679616; // 36^4
  const time = Date.now().toString(36);
  const count = uidCounter.toString(36).padStart(4, '0');
  const rand = Math.floor(Math.random() * 1679616).toString(36).padStart(4, '0');
  return `${prefix}${time}${count}${rand}`;
}

/**
 * Debounce: call `fn` after `ms` of silence. The returned function has
 * `.cancel()` and `.flush()`.
 * @template {Function} F
 * @param {F} fn
 * @param {number} ms
 * @returns {F & {cancel: () => void, flush: () => void}}
 */
export function debounce(fn, ms) {
  let timer = null;
  let lastArgs = null;
  let lastThis = null;
  function debounced(...args) {
    lastArgs = args;
    lastThis = this;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn.apply(lastThis, lastArgs);
    }, ms);
  }
  debounced.cancel = () => {
    clearTimeout(timer);
    timer = null;
  };
  debounced.flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
      fn.apply(lastThis, lastArgs);
    }
  };
  return debounced;
}

/**
 * Throttle: call `fn` at most once every `ms` (leading + trailing call).
 * @template {Function} F
 * @param {F} fn
 * @param {number} ms
 * @returns {F & {cancel: () => void}}
 */
export function throttle(fn, ms) {
  let last = 0;
  let timer = null;
  let pendingArgs = null;
  function throttled(...args) {
    const now = Date.now();
    const remaining = ms - (now - last);
    if (remaining <= 0) {
      clearTimeout(timer);
      timer = null;
      last = now;
      fn.apply(this, args);
    } else {
      pendingArgs = args;
      if (!timer) {
        timer = setTimeout(() => {
          last = Date.now();
          timer = null;
          fn.apply(this, pendingArgs);
        }, remaining);
      }
    }
  }
  throttled.cancel = () => {
    clearTimeout(timer);
    timer = null;
  };
  return throttled;
}

/**
 * Constrain a number into [min, max].
 * @param {number} n
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

/**
 * Integer range. `range(5)` -> [0..4]; `range(2, 5)` -> [2,3,4]. End exclusive.
 * @param {number} a
 * @param {number} [b]
 * @returns {number[]}
 */
export function range(a, b) {
  let start = a;
  let end = b;
  if (end === undefined) {
    start = 0;
    end = a;
  }
  const out = [];
  for (let i = start; i < end; i++) out.push(i);
  return out;
}

/**
 * Resolve a key function (function or property name).
 * @param {Function|string} keyFn
 * @returns {Function}
 */
function toKeyFn(keyFn) {
  if (typeof keyFn === 'function') return keyFn;
  if (typeof keyFn === 'string') return (o) => (o == null ? undefined : o[keyFn]);
  return (o) => o;
}

/**
 * Group items into an object keyed by `keyFn(item)`.
 * @template T
 * @param {T[]} arr
 * @param {((item: T) => string)|string} keyFn
 * @returns {Record<string, T[]>}
 */
export function groupBy(arr, keyFn) {
  const fn = toKeyFn(keyFn);
  const out = {};
  for (const item of arr || []) {
    const k = fn(item);
    (out[k] || (out[k] = [])).push(item);
  }
  return out;
}

/**
 * Return a sorted copy. Strings compare with localeCompare (numeric aware).
 * @template T
 * @param {T[]} arr
 * @param {((item: T) => *)|string} keyFn
 * @param {'asc'|'desc'} [dir='asc']
 * @returns {T[]}
 */
export function sortBy(arr, keyFn, dir = 'asc') {
  const fn = toKeyFn(keyFn);
  const mul = dir === 'desc' ? -1 : 1;
  return [...(arr || [])]
    .map((item, i) => ({ item, key: fn(item), i }))
    .sort((a, b) => {
      let cmp;
      if (a.key == null && b.key == null) cmp = 0;
      else if (a.key == null) cmp = 1;
      else if (b.key == null) cmp = -1;
      else if (typeof a.key === 'string' && typeof b.key === 'string') {
        cmp = a.key.localeCompare(b.key, undefined, { numeric: true, sensitivity: 'base' });
      } else cmp = a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
      return cmp * mul || a.i - b.i; // stable
    })
    .map((x) => x.item);
}

/**
 * Sum an array, optionally through a mapping function.
 * @template T
 * @param {T[]} arr
 * @param {(item: T) => number} [fn]
 * @returns {number}
 */
export function sum(arr, fn) {
  let total = 0;
  for (const item of arr || []) total += Number(fn ? fn(item) : item) || 0;
  return total;
}

/**
 * Deep clone plain data (objects, arrays, Dates, Maps, Sets).
 * @template T
 * @param {T} o
 * @returns {T}
 */
export function deepClone(o) {
  if (o === null || typeof o !== 'object') return o;
  if (o instanceof Date) return new Date(o.getTime());
  if (o instanceof Map) return new Map([...o].map(([k, v]) => [k, deepClone(v)]));
  if (o instanceof Set) return new Set([...o].map(deepClone));
  if (Array.isArray(o)) return o.map(deepClone);
  const out = {};
  for (const k of Object.keys(o)) out[k] = deepClone(o[k]);
  return out;
}

/**
 * Structural equality for plain data.
 * @param {*} a
 * @param {*} b
 * @returns {boolean}
 */
export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k) || !deepEqual(a[k], b[k])) return false;
  }
  return true;
}

/**
 * New object with only the given keys (missing keys skipped).
 * @param {Object} o
 * @param {string[]} keys
 * @returns {Object}
 */
export function pick(o, keys) {
  const out = {};
  if (!o) return out;
  for (const k of keys) if (Object.prototype.hasOwnProperty.call(o, k)) out[k] = o[k];
  return out;
}

/**
 * New object without the given keys.
 * @param {Object} o
 * @param {string[]} keys
 * @returns {Object}
 */
export function omit(o, keys) {
  const out = { ...(o || {}) };
  for (const k of keys) delete out[k];
  return out;
}

/**
 * 32-bit FNV-1a hash of a string (unsigned).
 * @param {string} str
 * @returns {number}
 */
export function hashString(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Deterministic PRNG (mulberry32). Accepts a number or string seed.
 * @param {number|string} seed
 * @returns {() => number} function returning floats in [0, 1)
 */
export function seededRandom(seed) {
  let a = (typeof seed === 'string' ? hashString(seed) : Math.floor(Number(seed) || 0)) >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Split an array into chunks of size n.
 * @template T
 * @param {T[]} arr
 * @param {number} n
 * @returns {T[][]}
 */
export function chunk(arr, n) {
  const size = Math.max(1, Math.floor(n) || 1);
  const out = [];
  for (let i = 0; i < (arr || []).length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * Remove duplicates (first occurrence wins), optionally by key.
 * @template T
 * @param {T[]} arr
 * @param {((item: T) => *)|string} [keyFn]
 * @returns {T[]}
 */
export function unique(arr, keyFn) {
  const fn = keyFn ? toKeyFn(keyFn) : (x) => x;
  const seen = new Set();
  const out = [];
  for (const item of arr || []) {
    const k = fn(item);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(item);
    }
  }
  return out;
}

/**
 * Promise that resolves after ms milliseconds.
 * @param {number} ms
 * @returns {Promise<void>}
 */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Serialise an object as a query string. Arrays become comma lists;
 * null/undefined/'' values are skipped. Keys are sorted for stable URLs.
 * @param {Object} obj
 * @returns {string} e.g. 'a=1&b=2' (no leading '?')
 */
export function qs(obj) {
  if (!obj) return '';
  return Object.keys(obj)
    .filter((k) => {
      const v = obj[k];
      return v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);
    })
    .sort()
    .map((k) => {
      const v = Array.isArray(obj[k]) ? obj[k].join(',') : obj[k];
      return `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`;
    })
    .join('&');
}

/**
 * Parse a query string ('?a=1&b=2', 'a=1&b=2' or a full hash) into an object of strings.
 * Repeated keys become arrays.
 * @param {string} str
 * @returns {Record<string, string|string[]>}
 */
export function parseQs(str) {
  const out = {};
  if (!str) return out;
  let s = String(str);
  const qi = s.indexOf('?');
  if (qi >= 0) s = s.slice(qi + 1);
  for (const part of s.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const rawK = eq >= 0 ? part.slice(0, eq) : part;
    const rawV = eq >= 0 ? part.slice(eq + 1) : '';
    let k;
    let v;
    try {
      k = decodeURIComponent(rawK.replace(/\+/g, ' '));
      v = decodeURIComponent(rawV.replace(/\+/g, ' '));
    } catch {
      k = rawK;
      v = rawV;
    }
    if (Object.prototype.hasOwnProperty.call(out, k)) {
      out[k] = Array.isArray(out[k]) ? [...out[k], v] : [out[k], v];
    } else {
      out[k] = v;
    }
  }
  return out;
}
