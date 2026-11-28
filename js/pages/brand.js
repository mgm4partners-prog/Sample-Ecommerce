/**
 * /brand/:slug — brand profile header plus a listing fixed to the brand.
 */
import { h } from '../core/dom.js';
import { listBrands } from '../services/catalog.js';
import { createListing } from './listing.js';
import { setTitle } from './shared.js';
import notFound from './notFound.js';

/**
 * Two-letter monogram for the brand "logo" tile.
 * @param {string} name
 */
export function monogram(name) {
  return String(name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

/**
 * @param {{params: {slug: string}, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function brandPage(ctx) {
  const slug = decodeURIComponent(ctx.params.slug || '');
  const brands = (await listBrands()) || [];
  const brand = brands.find((b) => b.slug === slug || b.id === slug);
  if (!brand) return notFound({ ...ctx, reason: `We couldn't find the brand “${slug}”.` });
  setTitle(brand.name);

  const facts = [
    brand.country ? ['Country', brand.country] : null,
    brand.founded ? ['Founded', String(brand.founded)] : null,
  ].filter(Boolean);

  const intro = h('div', { class: 'p-brand__hero' },
    h('div', { class: 'p-brand__logo', 'aria-hidden': 'true' }, monogram(brand.name)),
    h('div', { class: 'p-brand__info' },
      h('p', { class: 'p-brand__desc' }, brand.description || `Discover the full ${brand.name} collection.`),
      facts.length ? h('dl', { class: 'p-brand__facts' },
        facts.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))) : null));

  return createListing({
    ctx,
    basePath: `/brand/${encodeURIComponent(brand.slug)}`,
    title: brand.name,
    crumbs: [{ label: 'Brands', href: '#/brands' }, { label: brand.name }],
    fixed: { brandIds: [brand.id] },
    pageClass: 'p-brand',
    intro,
  });
}
