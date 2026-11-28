/**
 * @file store.js — small reactive state container with dot-path access,
 * path-scoped subscriptions and optional localStorage persistence.
 */

import { storage } from './storage.js';
import { deepClone, deepEqual } from './utils.js';

/**
 * Split a dot path into segments ('' / undefined -> []).
 * @param {string} [path]
 * @returns {string[]}
 */
function toSegments(path) {
  if (path === undefined || path === null || path === '' || path === '*') return [];
  return String(path).split('.').filter(Boolean);
}

/**
 * Read a nested value.
 * @param {Object} obj
 * @param {string[]} segs
 * @returns {*}
 */
function getIn(obj, segs) {
  let cur = obj;
  for (const s of segs) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[s];
  }
  return cur;
}

/**
 * Immutably set a nested value, cloning along the path.
 * @param {Object} obj
 * @param {string[]} segs
 * @param {*} value
 * @returns {Object}
 */
function setIn(obj, segs, value) {
  if (segs.length === 0) return value;
  const [head, ...rest] = segs;
  const base = obj !== null && typeof obj === 'object' ? obj : /^\d+$/.test(head) ? [] : {};
  const copy = Array.isArray(base) ? [...base] : { ...base };
  copy[head] = setIn(base[head], rest, value);
  return copy;
}

/**
 * Reactive store. State is treated immutably: `set` creates new objects along
 * the changed path so subscribers can compare references.
 */
export class Store {
  /**
   * @param {Object} initial Initial state.
   * @param {{persistKey?: string}} [options] When `persistKey` is set the state is
   *   loaded from and saved to `storage` under that key.
   */
  constructor(initial = {}, { persistKey } = {}) {
    this._initial = deepClone(initial);
    this._persistKey = persistKey || null;
    /** @type {Array<{segs: string[], fn: Function, all: boolean}>} */
    this._subs = [];
    let state = deepClone(initial);
    if (this._persistKey) {
      const saved = storage.get(this._persistKey, null);
      if (saved !== null && typeof saved === 'object' && !Array.isArray(saved) && typeof state === 'object') {
        state = { ...state, ...saved };
      } else if (saved !== null) {
        state = saved;
      }
    }
    this._state = state;
  }

  /**
   * Read state at a dot path (whole state when omitted).
   * @param {string} [path]
   * @returns {*}
   */
  get(path) {
    return getIn(this._state, toSegments(path));
  }

  /**
   * Write a value at a dot path and notify affected subscribers.
   * @param {string} path Dot path ('' or '*' replaces the whole state).
   * @param {*} value
   */
  set(path, value) {
    const segs = toSegments(path);
    const prev = this._state;
    if (deepEqual(getIn(prev, segs), value)) return;
    this._state = setIn(prev, segs, value);
    this._persist();
    this._notify(segs, prev);
  }

  /**
   * Update via a function of the current value.
   * @param {string} path
   * @param {(current: *) => *} fn
   */
  update(path, fn) {
    this.set(path, fn(deepClone(this.get(path))));
  }

  /**
   * Subscribe to changes at `path` (or every change with `'*'`). The listener
   * receives `(newValue, oldValue, fullState)`. A listener fires when the
   * changed path is an ancestor or descendant of its own path.
   * @param {string} path
   * @param {(value: *, prev: *, state: Object) => void} fn
   * @returns {() => void} unsubscribe
   */
  subscribe(path, fn) {
    const sub = { segs: toSegments(path), fn, all: path === '*' || !path };
    this._subs.push(sub);
    return () => {
      this._subs = this._subs.filter((s) => s !== sub);
    };
  }

  /** Restore the initial state (and persist it). */
  reset() {
    const prev = this._state;
    this._state = deepClone(this._initial);
    this._persist();
    this._notify([], prev);
  }

  /** @private */
  _persist() {
    if (this._persistKey) storage.set(this._persistKey, this._state);
  }

  /** @private */
  _notify(changedSegs, prevState) {
    for (const sub of [...this._subs]) {
      let related = sub.all;
      if (!related) {
        const n = Math.min(sub.segs.length, changedSegs.length);
        related = true;
        for (let i = 0; i < n; i++) {
          if (sub.segs[i] !== changedSegs[i]) {
            related = false;
            break;
          }
        }
      }
      if (!related) continue;
      const next = getIn(this._state, sub.segs);
      const prev = getIn(prevState, sub.segs);
      if (!sub.all && next === prev) continue;
      try {
        sub.fn(next, prev, this._state);
      } catch (err) {
        console.error('[Store] subscriber threw:', err);
      }
    }
  }
}

/**
 * Factory for `Store`.
 * @param {Object} initial
 * @param {{persistKey?: string}} [options]
 * @returns {Store}
 */
export function createStore(initial, options) {
  return new Store(initial, options);
}
