/**
 * Rating distribution summary (average + 5→1 star bars).
 * @module components/RatingBreakdown
 */
import { h } from '../core/dom.js';
import * as reviews from '../services/reviews.js';
import { Rating } from './Rating.js';

/**
 * @typedef {Object} Breakdown
 * @property {number} 1
 * @property {number} 2
 * @property {number} 3
 * @property {number} 4
 * @property {number} 5
 * @property {number} average
 * @property {number} total
 */

/**
 * Render the rating summary for a product.
 *
 * @param {Object} props
 * @param {string} [props.productId]     Loaded via reviews.ratingBreakdown() when `breakdown` is absent.
 * @param {Breakdown} [props.breakdown]
 * @param {(stars: number) => void} [props.onSelect]  Makes each bar a button (e.g. to filter reviews).
 * @returns {HTMLElement}
 */
export function RatingBreakdown({ productId, breakdown, onSelect } = {}) {
  let b = breakdown;
  if (!b && productId) {
    try {
      b = reviews.ratingBreakdown(productId);
    } catch (err) {
      console.error('[RatingBreakdown]', err);
    }
  }
  b = b || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, average: 0, total: 0 };
  const total = b.total || [1, 2, 3, 4, 5].reduce((s, k) => s + (b[k] || 0), 0);
  const average = Number(b.average) || 0;

  const rows = [5, 4, 3, 2, 1].map((stars) => {
    const count = b[stars] || 0;
    const pct = total ? Math.round((count / total) * 100) : 0;
    const bar = h('span', { class: 'c-breakdown__bar', 'aria-hidden': 'true' }, h('span', { class: 'c-breakdown__fill' }));
    bar.firstChild.style.width = `${pct}%`;
    const content = [
      h('span', { class: 'c-breakdown__stars' }, `${stars} star`),
      bar,
      h('span', { class: 'c-breakdown__pct' }, `${pct}%`),
    ];
    const label = `${stars} star${stars > 1 ? 's' : ''}: ${count} review${count === 1 ? '' : 's'} (${pct}%)`;
    return h('li', { class: 'c-breakdown__row' },
      onSelect && count
        ? h('button', { type: 'button', class: 'c-breakdown__btn', 'aria-label': `Show ${label}`, onClick: () => onSelect(stars) }, content)
        : h('div', { class: 'c-breakdown__btn is-static', role: 'img', 'aria-label': label }, content));
  });

  return h('section', { class: 'c-breakdown', 'aria-label': 'Rating summary' },
    h('div', { class: 'c-breakdown__summary' },
      h('p', { class: 'c-breakdown__avg' }, average.toFixed(1)),
      Rating({ value: average, size: 'lg' }),
      h('p', { class: 'c-breakdown__total' }, `Based on ${total} review${total === 1 ? '' : 's'}`)),
    h('ul', { class: 'c-breakdown__rows' }, rows));
}
