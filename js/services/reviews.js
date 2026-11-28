/**
 * @file Product reviews: listing, submission, helpful votes, breakdowns and
 * admin moderation.
 *
 * Moderation: reviews carry `status` ('approved' | 'pending' | 'rejected').
 * Seeded reviews are approved; new reviews are approved immediately (demo)
 * unless they trip the simple content filter, in which case they are
 * 'pending'. Only approved reviews are public and count toward ratings.
 *
 * Product `rating` / `reviewCount` are kept in sync incrementally so the
 * seeded aggregate (which may represent more reviews than were generated) is
 * preserved: newAvg = (avg * n + rating) / (n + 1).
 */

import {
  T, TABLES, ServiceError, ready, ensureReadySync, emit, storage,
  sessionUserRecord, sessionIsAdmin, toInt, clampNum, readList
} from './_internal.js';
import { getSettings } from './settings.js';

const HELPFUL_KEY = 'reviews:helpful';
const BLOCKLIST = /\b(viagra|casino|crypto\s*giveaway|http[s]?:\/\/)\b/i;

function isPublic(r) {
  return !r.status || r.status === 'approved';
}

function sorter(sort) {
  const newest = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  switch (sort) {
    case 'highest': return (a, b) => b.rating - a.rating || newest(a, b);
    case 'lowest': return (a, b) => a.rating - b.rating || newest(a, b);
    case 'helpful': return (a, b) => (b.helpful || 0) - (a.helpful || 0) || newest(a, b);
    case 'newest':
    default: return newest;
  }
}

/**
 * Public reviews for a product, sorted and paginated.
 * @param {string} productId
 * @param {{sort?: 'newest'|'highest'|'lowest'|'helpful', page?: number, pageSize?: number, rating?: number}} [opts]
 *   `rating` filters to a single star value.
 * @returns {Promise<{items: object[], total: number, page: number, pageSize: number, pages: number}>}
 */
export async function listReviews(productId, { sort = 'newest', page = 1, pageSize = 5, rating } = {}) {
  await ready();
  let rows = T(TABLES.reviews).where((r) => r.productId === productId && isPublic(r));
  const star = toInt(rating);
  if (star !== null && star >= 1 && star <= 5) rows = rows.filter((r) => r.rating === star);
  rows.sort(sorter(sort));
  const size = clampNum(toInt(pageSize, 5) || 5, 1, 50);
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const p = clampNum(toInt(page, 1) || 1, 1, pages);
  const voted = new Set(readList(HELPFUL_KEY));
  const items = rows.slice((p - 1) * size, p * size).map((r) => ({ ...r, votedHelpful: voted.has(r.id) }));
  return { items, total, page: p, pageSize: size, pages };
}

/**
 * Submit a review. Signed-in users may review a product once (a second
 * submission updates their existing review). Guests may review when the
 * `allowGuestReviews` setting is on.
 * @param {string} productId
 * @param {{rating: number, title: string, body: string, author?: string}} input
 * @returns {Promise<object>} the stored review
 * @throws {ServiceError} invalid | not_found | forbidden
 */
export async function addReview(productId, { rating, title, body, author } = {}) {
  await ready();
  const product = T(TABLES.products).find(productId);
  if (!product) throw new ServiceError('Product not found.', 'not_found');
  const user = sessionUserRecord();
  if (!user && !getSettings().allowGuestReviews) throw new ServiceError('Please sign in to write a review.', 'forbidden');

  const r = toInt(rating);
  const errors = {};
  if (r === null || r < 1 || r > 5) errors.rating = 'Please choose a rating from 1 to 5 stars.';
  const t = String(title ?? '').trim().replace(/\s+/g, ' ');
  const b = String(body ?? '').trim();
  if (t.length < 3) errors.title = 'Title must be at least 3 characters.';
  else if (t.length > 100) errors.title = 'Title must be at most 100 characters.';
  if (b.length < 10) errors.body = 'Review must be at least 10 characters.';
  else if (b.length > 2000) errors.body = 'Review must be at most 2000 characters.';
  if (Object.keys(errors).length) throw new ServiceError(Object.values(errors)[0], 'invalid', { errors });

  const status = BLOCKLIST.test(`${t} ${b}`) ? 'pending' : 'approved';
  const verified = !!user && T(TABLES.orders).where((o) => o.userId === user.id
    && o.status !== 'cancelled' && (o.lines || []).some((l) => l.productId === productId)).length > 0;
  const authorName = user ? user.name : (String(author || '').trim().slice(0, 40) || 'Guest');

  const table = T(TABLES.reviews);
  const mine = user ? table.where((x) => x.productId === productId && x.userId === user.id)[0] : null;
  let review;
  if (mine) {
    const wasPublic = isPublic(mine);
    review = table.update(mine.id, { rating: r, title: t, body: b, status, verified, editedAt: new Date().toISOString() });
    if (wasPublic) applyAggregate(product.id, -mine.rating, -1);
  } else {
    review = table.insert({
      productId, userId: user ? user.id : null, author: authorName,
      rating: r, title: t, body: b, helpful: 0, status, verified
    });
  }
  if (status === 'approved') applyAggregate(product.id, r, 1);
  emit('reviews:changed', { productId, review });
  return review;
}

/**
 * Incrementally update product.rating / reviewCount.
 * @param {string} productId
 * @param {number} ratingDelta star sum delta
 * @param {number} countDelta +1 / -1
 */
function applyAggregate(productId, ratingDelta, countDelta) {
  const products = T(TABLES.products);
  const p = products.find(productId);
  if (!p) return;
  const n = Math.max(0, p.reviewCount || 0);
  const sum = (p.rating || 0) * n + ratingDelta;
  const nextN = Math.max(0, n + countDelta);
  const avg = nextN ? clampNum(sum / nextN, 0, 5) : 0;
  products.update(productId, { rating: Math.round(avg * 10) / 10, reviewCount: nextN });
  emit('catalog:changed', { type: 'rating', productId });
}

/**
 * Mark a review helpful (once per browser).
 * @param {string} reviewId
 * @returns {Promise<{ok: boolean, helpful: number}>}
 */
export async function markHelpful(reviewId) {
  await ready(60);
  const table = T(TABLES.reviews);
  const r = table.find(reviewId);
  if (!r) throw new ServiceError('Review not found.', 'not_found');
  const voted = readList(HELPFUL_KEY);
  if (voted.includes(reviewId)) return { ok: false, helpful: r.helpful || 0 };
  const updated = table.update(reviewId, { helpful: (r.helpful || 0) + 1 });
  storage.set(HELPFUL_KEY, voted.concat(reviewId).slice(-500));
  return { ok: true, helpful: updated.helpful };
}

/**
 * Star distribution of public reviews for a product.
 * `average`/`total` come from the stored reviews; when none exist the
 * product's seeded aggregate is used so the UI is never empty.
 * @param {string} productId
 * @returns {{1:number, 2:number, 3:number, 4:number, 5:number, average:number, total:number}}
 */
export function ratingBreakdown(productId) {
  ensureReadySync();
  const out = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, average: 0, total: 0 };
  let sum = 0;
  for (const r of T(TABLES.reviews).where((x) => x.productId === productId && isPublic(x))) {
    const s = clampNum(Math.round(r.rating), 1, 5);
    out[s] += 1;
    sum += s;
    out.total += 1;
  }
  if (out.total) out.average = Math.round((sum / out.total) * 10) / 10;
  else {
    const p = T(TABLES.products).find(productId);
    if (p) out.average = p.rating || 0;
  }
  return out;
}

/* ------------------------------------------------------------------------ */
/* Admin moderation                                                          */
/* ------------------------------------------------------------------------ */

function requireAdmin() {
  if (!sessionIsAdmin()) throw new ServiceError('Administrator access required.', 'forbidden');
}

/**
 * Admin: all reviews (any status), newest first, optionally filtered.
 * @param {{status?: string, productId?: string, q?: string}} [opts]
 * @returns {Promise<object[]>}
 */
export async function listAllReviews({ status, productId, q } = {}) {
  await ready();
  const needle = String(q || '').trim().toLowerCase();
  return T(TABLES.reviews).where((r) => (!status || (r.status || 'approved') === status)
    && (!productId || r.productId === productId)
    && (!needle || `${r.title} ${r.body} ${r.author}`.toLowerCase().includes(needle)))
    .sort(sorter('newest'));
}

/**
 * Admin: approve / reject / set pending. Keeps product aggregates in sync.
 * @param {string} reviewId
 * @param {'approved'|'pending'|'rejected'} status
 * @returns {Promise<object>}
 */
export async function setReviewStatus(reviewId, status) {
  await ready();
  requireAdmin();
  if (!['approved', 'pending', 'rejected'].includes(status)) throw new ServiceError('Invalid status.', 'invalid');
  const table = T(TABLES.reviews);
  const r = table.find(reviewId);
  if (!r) throw new ServiceError('Review not found.', 'not_found');
  const was = isPublic(r);
  const will = status === 'approved';
  const updated = table.update(reviewId, { status });
  if (was && !will) applyAggregate(r.productId, -r.rating, -1);
  if (!was && will) applyAggregate(r.productId, r.rating, 1);
  emit('reviews:changed', { productId: r.productId, review: updated });
  return updated;
}

/**
 * Admin: delete a review.
 * @param {string} reviewId
 * @returns {Promise<boolean>}
 */
export async function deleteReview(reviewId) {
  await ready();
  requireAdmin();
  const table = T(TABLES.reviews);
  const r = table.find(reviewId);
  if (!r) return false;
  table.remove(reviewId);
  if (isPublic(r)) applyAggregate(r.productId, -r.rating, -1);
  emit('reviews:changed', { productId: r.productId, removed: reviewId });
  return true;
}
