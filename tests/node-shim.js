/**
 * Minimal browser-environment shim so the ShopLite test suite can run under
 * Node (>= 20). Import this BEFORE any application module.
 *
 * Installs only what the core/services/data layers touch:
 *   - localStorage / sessionStorage (in-memory, Storage-like API)
 *   - crypto (Node already ships WebCrypto as globalThis.crypto; polyfilled
 *     from node:crypto only if missing)
 *   - window (aliased to globalThis, with no-op event methods), location,
 *     history, matchMedia, scrollTo, requestAnimationFrame
 *   - a stub `document` sufficient for modules that read documentElement or
 *     attach listeners at import time. It cannot build elements; tests that
 *     need a real DOM check `env.hasDom` (false under Node) and skip.
 */

globalThis.__SHOPLITE_NODE__ = true;

/** In-memory implementation of the Web Storage API. */
class MemoryStorage {
  #data = new Map();
  get length() { return this.#data.size; }
  key(i) { return [...this.#data.keys()][i] ?? null; }
  getItem(k) { return this.#data.has(String(k)) ? this.#data.get(String(k)) : null; }
  setItem(k, v) { this.#data.set(String(k), String(v)); }
  removeItem(k) { this.#data.delete(String(k)); }
  clear() { this.#data.clear(); }
}

function define(name, value) {
  // Node 22+ defines a getter-only `localStorage` that warns/throws without
  // --localstorage-file, and `navigator` is read-only; always override safely.
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true, enumerable: true });
}

define('localStorage', new MemoryStorage());
define('sessionStorage', new MemoryStorage());

if (!globalThis.crypto || !globalThis.crypto.subtle) {
  const { webcrypto } = await import('node:crypto');
  define('crypto', webcrypto);
}

const noop = () => {};
const listeners = new EventTarget();

if (typeof globalThis.window === 'undefined') {
  define('window', globalThis);
}
for (const m of ['addEventListener', 'removeEventListener', 'dispatchEvent']) {
  if (typeof globalThis[m] !== 'function') define(m, listeners[m].bind(listeners));
}

const loc = {
  hash: '',
  href: 'http://localhost/',
  origin: 'http://localhost',
  protocol: 'http:',
  host: 'localhost',
  hostname: 'localhost',
  pathname: '/',
  search: '',
  assign: noop,
  replace: noop,
  reload: noop
};
if (typeof globalThis.location === 'undefined') define('location', loc);
if (typeof globalThis.history === 'undefined') {
  define('history', { length: 1, state: null, back: noop, forward: noop, go: noop, pushState: noop, replaceState: noop });
}
if (typeof globalThis.matchMedia !== 'function') {
  define('matchMedia', (query) => ({
    matches: false, media: query, onchange: null,
    addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop
  }));
}
if (typeof globalThis.scrollTo !== 'function') define('scrollTo', noop);
if (typeof globalThis.requestAnimationFrame !== 'function') {
  define('requestAnimationFrame', (cb) => setTimeout(() => cb(Date.now()), 0));
  define('cancelAnimationFrame', (id) => clearTimeout(id));
}

/** Stub element: attribute bag only; enough for theme-style code paths. */
function stubElement(tag = 'html') {
  const attrs = new Map();
  return {
    nodeName: tag.toUpperCase(),
    dataset: {},
    style: {},
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    removeAttribute: (k) => attrs.delete(k),
    hasAttribute: (k) => attrs.has(k),
    addEventListener: noop,
    removeEventListener: noop
  };
}

if (typeof globalThis.document === 'undefined') {
  define('document', {
    __stub: true,
    title: '',
    readyState: 'complete',
    documentElement: stubElement('html'),
    body: null,
    head: null,
    addEventListener: noop,
    removeEventListener: noop,
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null
  });
}

export {};
