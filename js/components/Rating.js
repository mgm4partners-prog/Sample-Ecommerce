/**
 * Star rating display (read-only).
 * @module components/Rating
 */
import { h, icon } from '../core/dom.js';
import { number } from '../core/format.js';

/**
 * Compute the star icon names for a value, rounding to the nearest half star.
 * @param {number} value 0..5
 * @returns {string[]} Five icon names.
 */
export function starIcons(value) {
  const v = Math.round(Math.max(0, Math.min(5, Number(value) || 0)) * 2) / 2;
  return Array.from({ length: 5 }, (_, i) => {
    if (v >= i + 1) return 'star';
    if (v >= i + 0.5) return 'starHalf';
    return 'starEmpty';
  });
}

/**
 * Render a 5-star rating with optional review count.
 * @param {Object} props
 * @param {number} props.value          Average rating 0..5.
 * @param {number} [props.count]        Number of reviews (shown in parens).
 * @param {'sm'|'md'|'lg'|number} [props.size='md'] Star size.
 * @param {boolean} [props.showValue=false]  Show the numeric value next to stars.
 * @param {string} [props.href]         Make the count a link (e.g. to reviews).
 * @returns {HTMLDivElement}
 */
export function Rating({ value = 0, count, size = 'md', showValue = false, href } = {}) {
  const px = typeof size === 'number' ? size : ({ sm: 14, md: 16, lg: 22 }[size] || 16);
  const rounded = Math.round((Number(value) || 0) * 10) / 10;
  const label = `Rated ${rounded} out of 5${count != null ? `, ${count} review${count === 1 ? '' : 's'}` : ''}`;

  const stars = h('span', { class: 'c-rating__stars', role: 'img', 'aria-label': label },
    starIcons(value).map((name) => {
      const s = icon(name, px);
      s.setAttribute('aria-hidden', 'true');
      s.classList.add('c-rating__star', name === 'starEmpty' ? 'is-empty' : 'is-filled');
      return s;
    }));

  const countText = count != null ? `(${number(count)})` : null;
  let countEl = null;
  if (countText) {
    countEl = href
      ? h('a', { class: 'c-rating__count', href, 'aria-hidden': 'true', tabindex: '-1' }, countText)
      : h('span', { class: 'c-rating__count', 'aria-hidden': 'true' }, countText);
  }

  return h('div', { class: `c-rating c-rating--${typeof size === 'number' ? 'custom' : size}` },
    stars,
    showValue ? h('span', { class: 'c-rating__value', 'aria-hidden': 'true' }, rounded.toFixed(1)) : null,
    countEl);
}
