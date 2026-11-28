/**
 * /catalog — the full product catalog with filters, sort, view toggle and
 * pagination, all mirrored in the URL query.
 * Query: q, cat, brand, min, max, rating, stock, color, sort, page, view.
 */
import { h } from '../core/dom.js';
import { getCategory, getCategoryTree } from '../services/catalog.js';
import { createListing } from './listing.js';
import { setTitle } from './shared.js';

/**
 * Quick-jump links to top-level categories, shown above the toolbar.
 * Tolerant of tree shapes (nested {children} or a flat list with parentId).
 * @param {string|undefined} activeId
 */
function categoryStrip(activeId) {
  let tree = [];
  try { tree = getCategoryTree() || []; } catch { tree = []; }
  const roots = tree.filter((c) => !c.parentId).slice(0, 12);
  if (!roots.length) return null;
  return h('nav', { class: 'p-catalog__cats', 'aria-label': 'Shop by category' },
    h('a', { class: `p-pill ${!activeId ? 'is-active' : ''}`, href: '#/catalog' }, 'All'),
    roots.map((c) => h('a', {
      class: `p-pill ${activeId === c.id ? 'is-active' : ''}`,
      href: `#/category/${encodeURIComponent(c.slug)}`,
    }, c.name)));
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function catalogPage(ctx) {
  const q = (ctx.query.q || '').trim();
  const cat = ctx.query.cat ? getCategory(ctx.query.cat) : null;
  const title = q ? `Results for “${q}”` : cat ? cat.name : 'All products';
  setTitle(q ? `Search: ${q}` : cat ? cat.name : 'Shop all products');
  return createListing({
    ctx,
    basePath: '/catalog',
    title,
    subtitle: 'Browse everything in the store. Narrow it down with the filters.',
    crumbs: [{ label: 'Catalog' }],
    pageClass: 'p-catalog',
    intro: categoryStrip(ctx.query.cat),
  });
}
