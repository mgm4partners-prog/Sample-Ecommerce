/**
 * Paginated list of product reviews with sorting and "helpful" votes.
 * @module components/ReviewList
 */
import { h, icon } from '../core/dom.js';
import { date, relativeTime } from '../core/format.js';
import { storage } from '../core/storage.js';
import * as reviews from '../services/reviews.js';
import { toast } from '../services/notifications.js';
import { Rating } from './Rating.js';
import { Spinner } from './Spinner.js';
import { EmptyState } from './EmptyState.js';
import { SortSelect } from './SortSelect.js';
import { announce } from './a11y.js';

const VOTES_KEY = 'helpfulVotes';
const REVIEW_SORTS = [
  { value: 'newest', label: 'Newest' },
  { value: 'helpful', label: 'Most helpful' },
  { value: 'highest', label: 'Highest rating' },
  { value: 'lowest', label: 'Lowest rating' },
];

/** @returns {string[]} Review ids this browser has already voted on. */
const votedIds = () => {
  const v = storage.get(VOTES_KEY, []);
  return Array.isArray(v) ? v : [];
};

/**
 * Normalize the result of listReviews() which may be an array or a page object.
 * @param {any} res
 * @returns {{items:Object[], total:number, pages:number}}
 */
function normalizePage(res) {
  if (Array.isArray(res)) return { items: res, total: res.length, pages: 1 };
  const items = res?.items || res?.reviews || [];
  return { items, total: res?.total ?? items.length, pages: res?.pages ?? 1 };
}

/**
 * Initials avatar for a reviewer handle.
 * @param {string} name
 */
function avatar(name) {
  const initials = String(name || '?').replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  let hash = 0;
  for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const el = h('span', { class: 'c-reviews__avatar', 'aria-hidden': 'true' }, initials);
  el.style.setProperty('--avatar-hue', String(hash % 360));
  return el;
}

/**
 * Render a single review.
 * @param {Object} r Review
 */
function reviewItem(r) {
  let helpful = r.helpful || 0;
  const voted = votedIds().includes(r.id);
  const countEl = h('span', { class: 'c-reviews__helpful-count' }, `(${helpful})`);
  const btn = h('button', {
    type: 'button',
    class: `c-reviews__helpful${voted ? ' is-voted' : ''}`,
    disabled: voted,
    'aria-pressed': voted ? 'true' : 'false',
  }, icon('check', 14), ' Helpful ', countEl);
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      const res = await reviews.markHelpful(r.id);
      helpful = typeof res?.helpful === 'number' ? res.helpful : helpful + 1;
      countEl.textContent = `(${helpful})`;
      btn.classList.add('is-voted');
      btn.setAttribute('aria-pressed', 'true');
      storage.set(VOTES_KEY, [...votedIds(), r.id].slice(-500));
      announce('Thanks for your feedback');
    } catch (err) {
      btn.disabled = false;
      toast(err?.message || 'Could not record your vote', 'error');
    }
  });

  return h('li', { class: 'c-reviews__item' },
    h('article', { class: 'c-reviews__article' },
      h('header', { class: 'c-reviews__head' },
        avatar(r.author),
        h('div', { class: 'c-reviews__who' },
          h('p', { class: 'c-reviews__author' }, r.author || 'Anonymous',
            r.verified ? h('span', { class: 'c-reviews__verified' }, icon('shield', 12), ' Verified buyer') : null),
          h('time', { class: 'c-reviews__date', datetime: r.createdAt, title: date(r.createdAt) }, relativeTime(r.createdAt)))),
      Rating({ value: r.rating, size: 'sm' }),
      r.title ? h('h3', { class: 'c-reviews__title' }, r.title) : null,
      h('p', { class: 'c-reviews__body' }, r.body || ''),
      h('footer', { class: 'c-reviews__foot' }, h('span', { class: 'u-small u-muted' }, 'Was this helpful?'), btn)));
}

/**
 * Review list.
 *
 * Fetches pages from `reviews.listReviews(productId, {sort, page, pageSize})`
 * and appends with a "Load more" button. Alternatively pass a static
 * `reviews` array. The element exposes `refresh()` (call it after a new review
 * was submitted) and `filterRating(n|null)` (wire it to RatingBreakdown's
 * `onSelect`).
 *
 * @param {Object} props
 * @param {string} [props.productId]
 * @param {Object[]} [props.reviews]    Static reviews (no fetching).
 * @param {number} [props.pageSize=5]
 * @param {string} [props.sort='newest']
 * @returns {HTMLElement}
 */
export function ReviewList({ productId, reviews: staticReviews, pageSize = 5, sort: initialSort = 'newest' } = {}) {
  let sort = initialSort;
  /** @type {number|null} Star filter (1-5) or null for all. */
  let rating = null;
  let page = 0;
  let pages = 1;
  let loading = false;

  const list = h('ul', { class: 'c-reviews__list' });
  const status = h('p', { class: 'c-reviews__status u-small u-muted', role: 'status' });
  const more = h('button', { type: 'button', class: 'c-button c-button--secondary c-button--md c-reviews__more', hidden: true }, 'Load more reviews');
  const footer = h('div', { class: 'c-reviews__footer' }, more);

  const sortEl = SortSelect({
    value: sort,
    options: REVIEW_SORTS,
    label: 'Sort reviews',
    onChange: (v) => { sort = v; refresh(); },
  });

  const filterChip = h('button', {
    type: 'button',
    class: 'c-filters__active-chip c-reviews__filter',
    hidden: true,
    onClick: () => filterRating(null),
  });

  const root = h('section', { class: 'c-reviews', 'aria-label': 'Customer reviews' },
    h('div', { class: 'c-reviews__toolbar' }, status, filterChip, staticReviews ? null : sortEl),
    list, footer);

  /** Load the next page. */
  async function loadMore() {
    if (loading || !productId) return;
    loading = true;
    more.hidden = true;
    const spinner = Spinner({ size: 'sm', label: 'Loading reviews' });
    footer.prepend(spinner);
    try {
      const res = normalizePage(await reviews.listReviews(productId, { sort, page: page + 1, pageSize, rating: rating ?? undefined }));
      page += 1;
      pages = res.pages;
      if (page === 1 && !res.items.length) {
        list.replaceChildren();
        root.querySelector('.c-empty')?.remove();
        list.after(EmptyState({ icon: 'star', title: 'No reviews yet', text: 'Be the first to share your thoughts.', compact: true }));
        status.textContent = '';
      } else {
        res.items.forEach((r) => list.append(reviewItem(r)));
        status.textContent = `Showing ${list.children.length} of ${res.total} review${res.total === 1 ? '' : 's'}`;
      }
      more.hidden = page >= pages;
    } catch (err) {
      console.error('[ReviewList]', err);
      status.textContent = 'Could not load reviews.';
      more.hidden = false;
    } finally {
      spinner.remove();
      loading = false;
    }
  }

  /** Reload from page 1. */
  function refresh() {
    if (staticReviews) return;
    page = 0;
    list.replaceChildren();
    root.querySelector('.c-empty')?.remove();
    loadMore();
  }

  /**
   * Show only reviews with the given star rating (null clears the filter).
   * @param {number|null} n
   */
  function filterRating(n) {
    rating = n;
    filterChip.hidden = !n;
    filterChip.replaceChildren(h('span', {}, `${n}-star reviews`), icon('close', 12));
    filterChip.setAttribute('aria-label', `Remove ${n}-star filter`);
    refresh();
  }

  more.addEventListener('click', loadMore);

  if (staticReviews) {
    if (!staticReviews.length) list.after(EmptyState({ icon: 'star', title: 'No reviews yet', compact: true }));
    staticReviews.forEach((r) => list.append(reviewItem(r)));
  } else {
    loadMore();
  }

  root.refresh = refresh;
  root.filterRating = filterRating;
  return root;
}
