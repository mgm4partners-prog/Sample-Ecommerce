/**
 * @file events.js — minimal synchronous publish/subscribe event bus.
 */

/**
 * A simple event emitter. Listener errors are caught and logged so that one
 * faulty subscriber cannot break others.
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this._listeners = new Map();
  }

  /**
   * Subscribe to an event. Use `'*'` to receive every event as `(payload, evt)`.
   * @param {string} evt
   * @param {(payload: *, evt: string) => void} fn
   * @returns {() => void} unsubscribe function
   */
  on(evt, fn) {
    if (typeof fn !== 'function') throw new TypeError('EventBus.on: listener must be a function');
    if (!this._listeners.has(evt)) this._listeners.set(evt, new Set());
    this._listeners.get(evt).add(fn);
    return () => this.off(evt, fn);
  }

  /**
   * Subscribe for a single emission.
   * @param {string} evt
   * @param {(payload: *) => void} fn
   * @returns {() => void} unsubscribe function
   */
  once(evt, fn) {
    const wrapper = (payload, name) => {
      this.off(evt, wrapper);
      fn(payload, name);
    };
    wrapper._original = fn;
    return this.on(evt, wrapper);
  }

  /**
   * Unsubscribe a listener (also matches listeners registered via `once`).
   * @param {string} evt
   * @param {Function} fn
   */
  off(evt, fn) {
    const set = this._listeners.get(evt);
    if (!set) return;
    for (const listener of set) {
      if (listener === fn || listener._original === fn) set.delete(listener);
    }
    if (set.size === 0) this._listeners.delete(evt);
  }

  /**
   * Emit an event synchronously.
   * @param {string} evt
   * @param {*} [payload]
   */
  emit(evt, payload) {
    const call = (set) => {
      if (!set) return;
      // Copy so listeners can unsubscribe during dispatch.
      for (const fn of [...set]) {
        try {
          fn(payload, evt);
        } catch (err) {
          console.error(`[EventBus] listener for "${evt}" threw:`, err);
        }
      }
    };
    call(this._listeners.get(evt));
    if (evt !== '*') call(this._listeners.get('*'));
  }

  /**
   * Number of listeners for an event (all events if omitted).
   * @param {string} [evt]
   * @returns {number}
   */
  listenerCount(evt) {
    if (evt) return this._listeners.get(evt)?.size || 0;
    let n = 0;
    for (const set of this._listeners.values()) n += set.size;
    return n;
  }

  /** Remove every listener. */
  clear() {
    this._listeners.clear();
  }
}

/** App-wide singleton bus. */
export const bus = new EventBus();

/** Canonical event names (for discoverability; plain strings work too). */
export const EVENTS = Object.freeze({
  CART_CHANGED: 'cart:changed',
  WISHLIST_CHANGED: 'wishlist:changed',
  AUTH_CHANGED: 'auth:changed',
  ROUTE_CHANGED: 'route:changed',
  TOAST: 'toast',
  COMPARE_CHANGED: 'compare:changed',
  THEME_CHANGED: 'theme:changed',
  ORDERS_CHANGED: 'orders:changed',
  CATALOG_CHANGED: 'catalog:changed',
});
