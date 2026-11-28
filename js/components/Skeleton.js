/**
 * Skeleton loading placeholders.
 * @module components/Skeleton
 */
import { h } from '../core/dom.js';

/**
 * Shimmering placeholder used while content loads.
 * @param {Object} [props]
 * @param {number} [props.lines=3]                  Number of text lines.
 * @param {'text'|'card'|'media'|'grid'} [props.variant='text']
 * @param {number} [props.count=8]                  Cards to render for `grid`.
 * @returns {HTMLDivElement}
 */
export function Skeleton({ lines = 3, variant = 'text', count = 8 } = {}) {
  const textLines = (n) => Array.from({ length: n }, (_, i) =>
    h('span', {
      class: 'c-skeleton__line',
      // Vary widths so the placeholder resembles real text; last line shorter.
      style: `width:${i === n - 1 && n > 1 ? 60 : 100 - ((i * 13) % 25)}%`,
    }));

  const card = () => h('div', { class: 'c-skeleton__card' },
    h('span', { class: 'c-skeleton__media' }),
    h('div', { class: 'c-skeleton__body' }, textLines(3)));

  let content;
  if (variant === 'card') content = card();
  else if (variant === 'media') content = h('span', { class: 'c-skeleton__media' });
  else if (variant === 'grid') content = h('div', { class: 'c-skeleton__grid' }, Array.from({ length: count }, card));
  else content = textLines(Math.max(1, lines));

  return h('div', {
    class: `c-skeleton c-skeleton--${variant}`,
    'aria-busy': 'true',
    'aria-label': 'Loading content',
    role: 'status',
  }, content);
}
