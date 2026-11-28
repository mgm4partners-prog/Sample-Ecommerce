/**
 * /compare — side-by-side comparison of up to 4 products.
 * - rows: image/name, price, rating, brand, stock, colors, sizes, weight and
 *   the union of all spec keys
 * - rows whose values differ are highlighted; "only show differences" toggle
 * - best price / best rating cells are marked
 * - remove a product, clear all, add to cart from the header row
 */
import { h, icon } from '../core/dom.js';
import { money, titleCase } from '../core/format.js';
import { getCompare, toggleCompare, clearCompare } from '../services/compare.js';
import { getBrand } from '../services/catalog.js';
import { addToCart } from '../services/cart.js';
import { toast } from '../services/notifications.js';
import { ProductImage } from '../components/ProductImage.js';
import { Rating } from '../components/Rating.js';
import {
  setTitle, pageHeader, resolveProducts, productHref, empty, listenWhileMounted, loadingBlock, colorName, errorBlock,
} from './shared.js';

const MAX = 4;

/**
 * Build comparison rows. Each row: { label, values: string[], cells?: Node[], differs, best? }.
 * @param {object[]} products
 */
export function buildRows(products) {
  const rows = [];
  const add = (label, values, extra = {}) => {
    const norm = values.map((v) => (v == null || v === '' ? '—' : String(v)));
    rows.push({ label, values: norm, differs: new Set(norm).size > 1, ...extra });
  };
  const minPrice = Math.min(...products.map((p) => p.price));
  const maxRating = Math.max(...products.map((p) => p.rating || 0));
  add('Price', products.map((p) => money(p.price)), {
    cells: products.map((p) => h('span', null, money(p.price),
      p.compareAtPrice > p.price ? h('s', { class: 'u-small u-muted' }, ' ', money(p.compareAtPrice)) : null)),
    best: products.map((p) => products.length > 1 && p.price === minPrice),
  });
  add('Rating', products.map((p) => (p.rating || 0).toFixed(1)), {
    cells: products.map((p) => Rating({ value: p.rating, count: p.reviewCount, size: 14 })),
    best: products.map((p) => products.length > 1 && (p.rating || 0) === maxRating),
  });
  add('Brand', products.map((p) => (getBrand(p.brandId) || {}).name));
  add('Availability', products.map((p) => (p.stock > 0 ? (p.stock <= 5 ? `Only ${p.stock} left` : 'In stock') : 'Out of stock')));
  add('Colors', products.map((p) => (p.colors || []).map(colorName).join(', ')));
  add('Sizes', products.map((p) => (p.sizes || []).join(', ')));
  add('Weight', products.map((p) => (p.weightGrams ? (p.weightGrams >= 1000 ? `${(p.weightGrams / 1000).toFixed(2)} kg` : `${p.weightGrams} g`) : '')));
  const specKeys = [...new Set(products.flatMap((p) => Object.keys(p.specs || {})))];
  for (const key of specKeys) {
    add(titleCase(key.replace(/[_-]/g, ' ')), products.map((p) => (p.specs || {})[key]));
  }
  return rows;
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function comparePage(ctx) { // eslint-disable-line no-unused-vars
  setTitle('Compare products');
  let onlyDiff = false;
  const body = h('div', { class: 'p-compare__body' }, loadingBlock('Loading comparison…'));
  const root = h('section', { class: 'p-compare u-container' },
    pageHeader({ title: 'Compare products', subtitle: `Compare up to ${MAX} products side by side.`, crumbs: [{ label: 'Compare' }] }),
    body);

  async function render() {
    let products;
    try {
      products = await resolveProducts(getCompare() || []);
    } catch (err) {
      body.replaceChildren(errorBlock(err, render));
      return;
    }
    if (!products.length) {
      body.replaceChildren(empty({
        icon: 'chart', title: 'Nothing to compare yet',
        text: 'Use the “Compare” button on product pages to add up to 4 products.',
        actionText: 'Browse products', actionHref: '#/catalog',
      }));
      return;
    }
    const rows = buildRows(products);
    const diffCount = rows.filter((r) => r.differs).length;
    const visible = onlyDiff ? rows.filter((r) => r.differs) : rows;

    const head = h('tr', null,
      h('th', { scope: 'col', class: 'p-compare__corner' },
        h('label', { class: 'p-compare__toggle u-small' },
          h('input', { type: 'checkbox', checked: onlyDiff, onChange: (e) => { onlyDiff = e.target.checked; render(); } }),
          ` Only differences (${diffCount})`)),
      products.map((p) => h('th', { scope: 'col', class: 'p-compare__product' },
        h('button', {
          type: 'button', class: 'p-compare__remove', 'aria-label': `Remove ${p.name} from comparison`,
          onClick: () => toggleCompare(p.id),
        }, icon('close', 16)),
        h('a', { href: productHref(p), class: 'p-compare__img' }, ProductImage({ product: p, index: 0, size: 'sm' })),
        h('a', { href: productHref(p), class: 'p-compare__name' }, p.name),
        h('button', {
          type: 'button', class: 'p-btn-primary p-compare__add', disabled: !(p.stock > 0),
          onClick: async () => {
            if ((p.colors || []).length > 1 || (p.sizes || []).length > 1) { location.hash = productHref(p); return; }
            await addToCart(p.id, 1, {
              color: (p.colors || []).length === 1 ? colorName(p.colors[0]) : undefined,
              size: (p.sizes || []).length === 1 ? p.sizes[0] : undefined,
            });
            toast(`${p.name} added to your cart`, 'success');
          },
        }, (p.colors || []).length > 1 || (p.sizes || []).length > 1 ? 'Choose options' : 'Add to cart'))),
      products.length < MAX ? h('th', { scope: 'col', class: 'p-compare__slot' },
        h('a', { href: '#/catalog', class: 'p-compare__addmore' }, icon('plus', 24), h('span', null, 'Add a product'))) : null);

    const bodyRows = visible.map((r) => h('tr', { class: r.differs ? 'is-diff' : '' },
      h('th', { scope: 'row' }, r.label, r.differs ? h('span', { class: 'u-sr-only' }, ' (differs)') : null),
      r.values.map((v, i) => h('td', { class: r.best && r.best[i] ? 'is-best' : '' },
        r.cells ? r.cells[i] : v,
        r.best && r.best[i] ? h('span', { class: 'p-compare__best' }, 'Best') : null)),
      products.length < MAX ? h('td', { class: 'p-compare__slot' }) : null));

    body.replaceChildren(
      h('div', { class: 'p-compare__bar' },
        h('p', { class: 'u-small u-muted' }, h('span', { class: 'p-compare__legend' }), ' Highlighted rows differ between products.'),
        h('button', { type: 'button', class: 'p-link p-link--danger', onClick: () => { clearCompare(); toast('Comparison cleared', 'info'); } }, icon('trash', 14), 'Clear all')),
      h('div', { class: 'p-compare__scroll', tabindex: '0', role: 'region', 'aria-label': 'Comparison table' },
        h('table', { class: 'p-compare__table', style: { '--cols': String(Math.min(MAX, products.length + 1)) } },
          h('thead', null, head),
          h('tbody', null, visible.length ? bodyRows : h('tr', null, h('td', { colspan: String(products.length + 2) }, 'These products are identical on every attribute.'))))));
  }

  listenWhileMounted(root, 'compare:changed', render);
  render();
  return root;
}
