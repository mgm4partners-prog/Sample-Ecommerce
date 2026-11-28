/**
 * Sticky bottom bar summarizing products selected for comparison.
 * @module components/CompareBar
 */
import { h, icon } from '../core/dom.js';
import * as compare from '../services/compare.js';
import * as catalog from '../services/catalog.js';
import { ProductImage } from './ProductImage.js';
import { listen, onDisconnect } from './lifecycle.js';
import { announce } from './a11y.js';

const MAX = 4;

/**
 * Resolve the products currently in the compare list.
 * @returns {Promise<Object[]>}
 */
async function loadProducts() {
  const ids = (compare.getCompare() || []).map((x) => x?.id ?? x);
  if (typeof compare.getCompareProducts === 'function') {
    const list = compare.getCompareProducts();
    if (Array.isArray(list)) return list;
  }
  const out = await Promise.all(ids.map((id) => catalog.getProduct(id).catch(() => null)));
  return out.filter(Boolean);
}

/**
 * Compare bar. Hidden while the compare list is empty; shows up to four
 * thumbnails with remove buttons, empty slots, "Compare" and "Clear" actions.
 * Can be collapsed by the shopper. Updates on `compare:changed`.
 * @returns {HTMLElement}
 */
export function CompareBar() {
  let collapsed = false;
  let seqNo = 0;
  const slots = h('ul', { class: 'c-compare-bar__slots' });
  const label = h('p', { class: 'c-compare-bar__label' });
  const compareLink = h('a', { href: '#/compare', class: 'c-button c-button--primary c-button--sm' }, 'Compare');
  const clearBtn = h('button', {
    type: 'button',
    class: 'c-button c-button--ghost c-button--sm',
    onClick: () => {
      compare.clearCompare();
      announce('Comparison cleared');
    },
  }, 'Clear');
  const toggle = h('button', {
    type: 'button',
    class: 'c-compare-bar__toggle',
    'aria-expanded': 'true',
    onClick: () => {
      collapsed = !collapsed;
      root.classList.toggle('is-collapsed', collapsed);
      toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      toggle.setAttribute('aria-label', collapsed ? 'Expand compare bar' : 'Collapse compare bar');
    },
    'aria-label': 'Collapse compare bar',
  }, icon('chevronDown', 18));

  const root = h('section', { class: 'c-compare-bar', 'aria-label': 'Product comparison', hidden: true },
    h('div', { class: 'c-compare-bar__inner' },
      h('div', { class: 'c-compare-bar__head' }, icon('refresh', 18), label, toggle),
      slots,
      h('div', { class: 'c-compare-bar__actions' }, compareLink, clearBtn)));

  async function render() {
    const id = ++seqNo;
    const products = await loadProducts();
    if (id !== seqNo) return;
    root.hidden = products.length === 0;
    document.body.classList.toggle('has-compare-bar', products.length > 0);
    label.textContent = `Compare (${products.length}/${MAX})`;
    const canCompare = products.length >= 2;
    compareLink.classList.toggle('is-disabled', !canCompare);
    compareLink.setAttribute('aria-disabled', canCompare ? 'false' : 'true');
    compareLink.title = canCompare ? '' : 'Add at least 2 products to compare';
    slots.replaceChildren(
      ...products.map((p) => h('li', { class: 'c-compare-bar__slot' },
        h('a', { href: `#/product/${encodeURIComponent(p.slug || p.id)}`, class: 'c-compare-bar__item', title: p.name },
          ProductImage({ product: p, size: 'xs', showLabel: false, decorative: true }),
          h('span', { class: 'c-compare-bar__name' }, p.name)),
        h('button', {
          type: 'button',
          class: 'c-compare-bar__remove',
          'aria-label': `Remove ${p.name} from comparison`,
          onClick: () => compare.toggleCompare(p.id),
        }, icon('close', 12)))),
      ...Array.from({ length: Math.max(0, MAX - products.length) }, () =>
        h('li', { class: 'c-compare-bar__slot is-empty', 'aria-hidden': 'true' }, icon('plus', 16))),
    );
  }

  compareLink.addEventListener('click', (e) => {
    if (compareLink.getAttribute('aria-disabled') === 'true') {
      e.preventDefault();
      announce('Add at least two products to compare');
    }
  });

  listen(root, 'compare:changed', render);
  // Hide on the compare page itself.
  listen(root, 'route:changed', (r) => root.classList.toggle('is-on-compare', r?.path === '/compare'));
  onDisconnect(root, () => document.body.classList.remove('has-compare-bar'));
  render();
  return root;
}
