/**
 * Price display with optional compare-at (sale) price.
 * @module components/Price
 */
import { h } from '../core/dom.js';
import { money } from '../core/format.js';

/**
 * Render a price. When `compareAtPrice` is greater than `price`, the original
 * price is struck through and a "-NN%" chip is shown.
 *
 * @param {Object} props
 * @param {number} props.price              Price in integer cents.
 * @param {number|null} [props.compareAtPrice] Original price in cents.
 * @param {string} [props.currency='USD']
 * @param {'sm'|'md'|'lg'} [props.size='md']
 * @param {boolean} [props.showSavings=true] Show the percent-off chip.
 * @returns {HTMLDivElement}
 */
export function Price({ price, compareAtPrice = null, currency = 'USD', size = 'md', showSavings = true } = {}) {
  const onSale = compareAtPrice != null && compareAtPrice > price;
  const pct = onSale ? Math.round((1 - price / compareAtPrice) * 100) : 0;

  return h('div', { class: `c-price c-price--${size}${onSale ? ' is-sale' : ''}` },
    h('span', { class: 'c-price__current' },
      onSale ? h('span', { class: 'u-sr-only' }, 'Sale price: ') : null,
      money(price, currency)),
    onSale
      ? h('s', { class: 'c-price__compare' },
        h('span', { class: 'u-sr-only' }, 'Original price: '),
        money(compareAtPrice, currency))
      : null,
    onSale && showSavings && pct > 0
      ? h('span', { class: 'c-price__savings' }, `-${pct}%`)
      : null);
}
