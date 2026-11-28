/**
 * @file Toast notifications. The UI (components/ToastHost) listens to the
 * `toast` bus event; services and pages call `toast()`.
 */

import { emit } from './_internal.js';

const TYPES = new Set(['info', 'success', 'error', 'warning']);
let counter = 0;

/** Recent identical messages are coalesced to avoid toast storms. */
const recent = new Map();
const DEDUPE_MS = 800;

/**
 * Show a toast.
 * @param {string} message
 * @param {'info'|'success'|'error'|'warning'} [type='info']
 * @param {number} [ms=3000] auto-dismiss delay; 0 keeps it until dismissed
 * @returns {string|null} toast id, or null if suppressed (empty / duplicate)
 */
export function toast(message, type = 'info', ms = 3000) {
  const text = message === null || message === undefined ? '' : String(message).trim();
  if (!text) return null;
  const kind = TYPES.has(type) ? type : 'info';
  const duration = Number.isFinite(ms) && ms >= 0 ? Math.min(ms, 60000) : 3000;

  const key = `${kind}|${text}`;
  const t = Date.now();
  const last = recent.get(key);
  if (last && t - last < DEDUPE_MS) return null;
  recent.set(key, t);
  if (recent.size > 50) {
    for (const [k, at] of recent) if (t - at > DEDUPE_MS) recent.delete(k);
  }

  counter += 1;
  const id = `toast_${t.toString(36)}_${counter}`;
  emit('toast', { id, message: text, type: kind, ms: duration });
  return id;
}

/** @param {string} message @param {number} [ms] @returns {string|null} */
export const success = (message, ms) => toast(message, 'success', ms);
/** @param {string} message @param {number} [ms] @returns {string|null} */
export const error = (message, ms = 5000) => toast(message, 'error', ms);
/** @param {string} message @param {number} [ms] @returns {string|null} */
export const warning = (message, ms) => toast(message, 'warning', ms);
/** @param {string} message @param {number} [ms] @returns {string|null} */
export const info = (message, ms) => toast(message, 'info', ms);

/**
 * Show an error toast for any thrown value (ServiceError messages are user
 * safe; anything else gets a generic message and is logged).
 * @param {unknown} err
 * @param {string} [fallback]
 * @returns {string|null}
 */
export function toastError(err, fallback = 'Something went wrong. Please try again.') {
  if (err && err.name === 'ServiceError' && err.message) return error(err.message);
  // eslint-disable-next-line no-console
  if (err) console.error(err);
  return error(fallback);
}
