/**
 * /category/:slug — category landing: description, sub-category pills and a
 * listing fixed to that category (sub-categories included by the service).
 */
import { h } from '../core/dom.js';
import { listCategories, getCategoryPath } from '../services/catalog.js';
import { createListing } from './listing.js';
import { setTitle } from './shared.js';
import notFound from './notFound.js';

/**
 * @param {{params: {slug: string}, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function categoryPage(ctx) {
  const slug = decodeURIComponent(ctx.params.slug || '');
  const all = (await listCategories()) || [];
  const category = all.find((c) => c.slug === slug || c.id === slug);
  if (!category) {
    return notFound({ ...ctx, reason: `We couldn't find the category “${slug}”.` });
  }
  setTitle(category.name);

  // Breadcrumb trail from the category path (root → leaf).
  let path = [];
  try { path = getCategoryPath(category.id) || [category]; } catch { path = [category]; }
  const crumbs = [{ label: 'Catalog', href: '#/catalog' }, ...path.map((c) => (
    c.id === category.id ? { label: c.name } : { label: c.name, href: `#/category/${encodeURIComponent(c.slug)}` }
  ))];

  // Show children as pills; on a leaf category show siblings instead.
  const children = all.filter((c) => c.parentId === category.id);
  const siblings = category.parentId ? all.filter((c) => c.parentId === category.parentId && c.id !== category.id) : [];
  const pills = children.length ? children : siblings;
  const intro = pills.length
    ? h('nav', { class: 'p-category__subs', 'aria-label': children.length ? 'Sub-categories' : 'Related categories' },
      h('span', { class: 'p-category__subs-label u-muted u-small' }, children.length ? 'Shop by type:' : 'Related:'),
      pills.map((c) => h('a', { class: 'p-pill', href: `#/category/${encodeURIComponent(c.slug)}` }, c.name)))
    : null;

  return createListing({
    ctx,
    basePath: `/category/${encodeURIComponent(category.slug)}`,
    title: category.name,
    subtitle: category.description || `Explore our ${category.name.toLowerCase()} range.`,
    crumbs,
    fixed: { categoryId: category.id },
    pageClass: 'p-category',
    intro,
  });
}
