/**
 * @file storage.js — namespaced, JSON-encoded, exception-safe localStorage wrapper.
 *
 * Falls back to an in-memory map when localStorage is unavailable (private
 * mode, sandboxed iframes, Node tests).
 */

const PREFIX = 'shoplite:';

/** In-memory fallback used when localStorage throws or is missing. */
const memory = new Map();

/**
 * Resolve a usable Storage-like backend.
 * @returns {{getItem:Function,setItem:Function,removeItem:Function,key:Function,length:number}|null}
 */
function backend() {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      const probe = `${PREFIX}__probe__`;
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      return localStorage;
    }
  } catch {
    /* fall through to memory */
  }
  return null;
}

let cachedBackend;
function ls() {
  if (cachedBackend === undefined) cachedBackend = backend();
  return cachedBackend;
}

export const storage = {
  /** The key prefix applied to every entry. */
  prefix: PREFIX,

  /**
   * Read and JSON-parse a value.
   * @param {string} key
   * @param {*} [fallback=null] returned when missing or unparsable
   * @returns {*}
   */
  get(key, fallback = null) {
    const full = PREFIX + key;
    try {
      const store = ls();
      const raw = store ? store.getItem(full) : memory.has(full) ? memory.get(full) : null;
      if (raw === null || raw === undefined) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  },

  /**
   * JSON-encode and write a value.
   * @param {string} key
   * @param {*} value
   * @returns {boolean} true on success (false e.g. when quota exceeded)
   */
  set(key, value) {
    const full = PREFIX + key;
    try {
      const raw = JSON.stringify(value);
      const store = ls();
      if (store) store.setItem(full, raw);
      else memory.set(full, raw);
      return true;
    } catch (err) {
      console.warn('[storage] failed to write', key, err);
      return false;
    }
  },

  /**
   * Delete a key.
   * @param {string} key
   */
  remove(key) {
    const full = PREFIX + key;
    try {
      const store = ls();
      if (store) store.removeItem(full);
      else memory.delete(full);
    } catch {
      /* ignore */
    }
  },

  /**
   * List un-prefixed keys owned by this app.
   * @returns {string[]}
   */
  keys() {
    const out = [];
    try {
      const store = ls();
      if (store) {
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          if (k && k.startsWith(PREFIX)) out.push(k.slice(PREFIX.length));
        }
      } else {
        for (const k of memory.keys()) if (k.startsWith(PREFIX)) out.push(k.slice(PREFIX.length));
      }
    } catch {
      /* ignore */
    }
    return out;
  },

  /** Remove every `shoplite:` key (other apps' keys are untouched). */
  clearAll() {
    for (const k of this.keys()) this.remove(k);
    // Bumped so caches built on top of storage (e.g. db tables) know to re-read.
    this.generation += 1;
  },

  /** Incremented on every clearAll(); lets dependent caches detect a wipe. */
  generation: 0,
};

export default storage;
