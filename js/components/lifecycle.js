/**
 * Component lifecycle helpers.
 *
 * Components in ShopLite are plain functions returning HTMLElements, so there
 * is no framework "unmount" hook. This module provides one: a single shared
 * MutationObserver watches the document and fires cleanup callbacks for
 * registered elements once they have been attached to the document and are
 * later detached (e.g. when the router swaps the page outlet).
 *
 * An element that is moved (removed and re-inserted in the same task) is NOT
 * considered disconnected, because `isConnected` is checked when the observer
 * callback runs (a microtask after the DOM changes).
 *
 * @module components/lifecycle
 */

import { bus } from '../core/events.js';

/**
 * @typedef {Object} Entry
 * @property {Function[]} disconnect  Cleanup callbacks.
 * @property {Function[]} connect     Callbacks to run on first connection.
 * @property {boolean} seen           Whether the element has ever been connected.
 */

/** @type {Map<Element, Entry>} */
const registry = new Map();

/** @type {MutationObserver|null} */
let observer = null;

/** Lazily start the shared observer (only in a browser with a document). */
function ensureObserver() {
  if (observer || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
  observer = new MutationObserver(sweep);
  observer.observe(document.documentElement || document, { childList: true, subtree: true });
}

/** Stop observing when nothing is registered, to keep mutation overhead at zero. */
function maybeStopObserver() {
  if (observer && registry.size === 0) {
    observer.disconnect();
    observer = null;
  }
}

/**
 * Walk the registry and fire connect/disconnect callbacks as appropriate.
 * Exported for tests and for code that wants to force a sweep synchronously.
 */
export function sweep() {
  for (const [el, entry] of registry) {
    if (el.isConnected) {
      if (!entry.seen) {
        entry.seen = true;
        const fns = entry.connect.splice(0);
        fns.forEach((fn) => safeCall(fn, el));
      }
    } else if (entry.seen) {
      registry.delete(el);
      entry.disconnect.forEach((fn) => safeCall(fn, el));
    }
  }
  maybeStopObserver();
}

/**
 * Invoke a callback, logging (not throwing) on error so one faulty cleanup
 * cannot prevent others from running.
 * @param {Function} fn
 * @param {Element} el
 */
function safeCall(fn, el) {
  try {
    fn(el);
  } catch (err) {
    console.error('[lifecycle] callback failed', err);
  }
}

/**
 * Get or create the registry entry for an element.
 * @param {Element} el
 * @returns {Entry}
 */
function entryFor(el) {
  let entry = registry.get(el);
  if (!entry) {
    entry = { disconnect: [], connect: [], seen: el.isConnected };
    registry.set(el, entry);
  }
  ensureObserver();
  return entry;
}

/**
 * Register a cleanup callback that runs once `el` has been removed from the
 * document (after having been attached at least once).
 * @param {Element} el
 * @param {(el: Element) => void} fn
 * @returns {() => void} Function that unregisters the callback.
 */
export function onDisconnect(el, fn) {
  const entry = entryFor(el);
  entry.disconnect.push(fn);
  return () => {
    const i = entry.disconnect.indexOf(fn);
    if (i >= 0) entry.disconnect.splice(i, 1);
  };
}

/**
 * Run a callback the first time `el` is attached to the document. If it is
 * already connected, the callback runs on the next microtask.
 * @param {Element} el
 * @param {(el: Element) => void} fn
 */
export function onConnect(el, fn) {
  if (el.isConnected) {
    queueMicrotask(() => safeCall(fn, el));
    entryFor(el).seen = true;
    return;
  }
  entryFor(el).connect.push(fn);
}

/**
 * Subscribe to an app bus event for as long as `el` lives in the document.
 * @param {Element} el
 * @param {string} evt   Bus event name, e.g. 'cart:changed'.
 * @param {(payload: any) => void} fn
 * @returns {() => void} Manual unsubscribe.
 */
export function listen(el, evt, fn) {
  const off = bus.on(evt, fn);
  const unreg = onDisconnect(el, () => typeof off === 'function' ? off() : bus.off(evt, fn));
  return () => {
    unreg();
    if (typeof off === 'function') off(); else bus.off(evt, fn);
  };
}

/**
 * Add a DOM event listener on a global target (window/document) bound to the
 * lifetime of `el`.
 * @param {Element} el
 * @param {EventTarget} target
 * @param {string} type
 * @param {EventListener} handler
 * @param {AddEventListenerOptions|boolean} [options]
 * @returns {() => void}
 */
export function listenGlobal(el, target, type, handler, options) {
  target.addEventListener(type, handler, options);
  const remove = () => target.removeEventListener(type, handler, options);
  const unreg = onDisconnect(el, remove);
  return () => {
    unreg();
    remove();
  };
}

/**
 * setInterval bound to the lifetime of `el`.
 * @param {Element} el
 * @param {Function} fn
 * @param {number} ms
 * @returns {() => void} Stops the interval.
 */
export function every(el, fn, ms) {
  const id = setInterval(fn, ms);
  const stop = () => clearInterval(id);
  onDisconnect(el, stop);
  return stop;
}

/** Number of elements currently tracked (useful for debugging leaks). */
export function trackedCount() {
  return registry.size;
}
