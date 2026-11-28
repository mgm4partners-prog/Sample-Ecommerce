/**
 * Responsive grid (or list) of product cards.
 * @module components/ProductGrid
 */
import { h } from '../core/dom.js';
import { ProductCard } from './ProductCard.js';
import { EmptyState } from './EmptyState.js';

/**
 * Render products as a grid or list.
 *
 * @param {Object} props
 * @param {Object[]} props.products
 * @param {'grid'|'list'|'compact'} [props.variant='grid']
 * @param {number} [props.columns]   Force a max column count (grid only).
 * @param {Object} [props.empty]     EmptyState props when there are no products.
 * @param {boolean} [props.scroll=false]  Horizontal scroll row (for "related" rails).
 * @param {string} [props.label]     Accessible label for the list.
 * @returns {HTMLElement}
 */
export function ProductGrid({ products = [], variant = 'grid', columns, empty, scroll = false, label } = {}) {
  if (!products.length) {
    return EmptyState({
      icon: 'search',
      title: 'No products found',
      text: 'Try adjusting your filters or search terms.',
      ...(empty || {}),
    });
  }
  const cardVariant = variant === 'list' ? 'list' : variant === 'compact' ? 'compact' : 'grid';
  const list = h('ul', {
    class: `c-product-grid c-product-grid--${variant}${scroll ? ' c-product-grid--scroll' : ''}`,
    role: 'list',
    'aria-label': label || null,
  }, products.map((p) => h('li', { class: 'c-product-grid__item' }, ProductCard({ product: p, variant: cardVariant }))));
  if (columns) list.style.setProperty('--grid-cols', String(columns));
  return list;
}
