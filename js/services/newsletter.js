/**
 * @file Newsletter subscriptions (table `subscribers`).
 */

import { T, TABLES, ensureReadySync, normEmail, EMAIL_RE, nowIso } from './_internal.js';

/**
 * Subscribe an email. Idempotent: re-subscribing an unsubscribed address
 * re-activates it.
 * @param {string} email
 * @param {{source?: string}} [opts]
 * @returns {{ok: boolean, message: string, alreadySubscribed?: boolean}}
 */
export function subscribe(email, opts = {}) {
  const e = normEmail(email);
  if (!EMAIL_RE.test(e) || e.length > 254) return { ok: false, message: 'Please enter a valid email address.' };
  ensureReadySync();
  const t = T(TABLES.subscribers);
  const existing = t.where((s) => s.email === e)[0];
  if (existing) {
    if (existing.status === 'unsubscribed') {
      t.update(existing.id, { status: 'active', resubscribedAt: nowIso() });
      return { ok: true, message: 'Welcome back! You are subscribed again.' };
    }
    return { ok: true, alreadySubscribed: true, message: 'You are already subscribed.' };
  }
  t.insert({ email: e, status: 'active', source: String(opts.source || 'footer').slice(0, 40) });
  return { ok: true, message: 'Thanks for subscribing!' };
}

/**
 * Unsubscribe an email (kept for audit with status 'unsubscribed').
 * @param {string} email
 * @returns {boolean} whether an active subscription was found
 */
export function unsubscribe(email) {
  const e = normEmail(email);
  ensureReadySync();
  const t = T(TABLES.subscribers);
  const s = t.where((x) => x.email === e && x.status !== 'unsubscribed')[0];
  if (!s) return false;
  t.update(s.id, { status: 'unsubscribed', unsubscribedAt: nowIso() });
  return true;
}

/**
 * Admin: subscribers, newest first. (Not access-guarded here; the admin
 * shell itself requires isAdmin().)
 * @param {{includeUnsubscribed?: boolean}} [opts]
 * @returns {object[]}
 */
export function listSubscribers(opts = {}) {
  ensureReadySync();
  return T(TABLES.subscribers).all()
    .filter((s) => opts.includeUnsubscribed || s.status !== 'unsubscribed')
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
