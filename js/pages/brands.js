/**
 * /brands — brand directory: A–Z jump index, text filter, country filter,
 * grouped alphabetical grid of brand cards linking to /brand/:slug.
 */
import { h, icon } from '../core/dom.js';
import { listBrands } from '../services/catalog.js';
import { setTitle, pageHeader, empty } from './shared.js';
import { monogram } from './brand.js';

/** First letter group key ('#' for non-letters). */
const letterOf = (name) => {
  const c = String(name || '').trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : '#';
};

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function brandsPage(ctx) { // eslint-disable-line no-unused-vars
  setTitle('Brands');
  const brands = ((await listBrands()) || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const countries = [...new Set(brands.map((b) => b.country).filter(Boolean))].sort();
  let q = '';
  let country = '';

  const indexEl = h('nav', { class: 'p-brands__index', 'aria-label': 'Jump to letter' });
  const listEl = h('div', { class: 'p-brands__groups' });
  const countEl = h('p', { class: 'u-small u-muted', 'aria-live': 'polite' });

  function render() {
    const filtered = brands.filter((b) => (!q || b.name.toLowerCase().includes(q) || (b.description || '').toLowerCase().includes(q))
      && (!country || b.country === country));
    countEl.textContent = `${filtered.length} of ${brands.length} brands`;
    const groups = new Map();
    for (const b of filtered) {
      const k = letterOf(b.name);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(b);
    }
    const letters = '#ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    indexEl.replaceChildren(...letters.map((L) => (groups.has(L)
      ? h('a', { href: `#brands-${L}`, class: 'p-brands__letter', onClick: (e) => { e.preventDefault(); document.getElementById(`brands-${L}`)?.scrollIntoView({ behavior: 'smooth' }); } }, L)
      : h('span', { class: 'p-brands__letter is-disabled', 'aria-hidden': 'true' }, L))));

    if (!filtered.length) {
      listEl.replaceChildren(empty({
        icon: 'search', title: 'No brands found', text: 'Try a different name or clear the filters.',
        actionText: 'Clear filters', onAction: () => { q = ''; country = ''; search.value = ''; countrySel.value = ''; render(); },
      }));
      return;
    }
    listEl.replaceChildren(...[...groups.entries()].map(([L, list]) => h('section', { class: 'p-brands__group', id: `brands-${L}` },
      h('h2', { class: 'p-brands__group-title' }, L),
      h('ul', { class: 'p-brands__grid' }, list.map((b) => h('li', null,
        h('a', { class: 'p-brands__card', href: `#/brand/${encodeURIComponent(b.slug)}` },
          h('span', { class: 'p-brands__mark', 'aria-hidden': 'true' }, monogram(b.name)),
          h('span', { class: 'p-brands__info' },
            h('strong', null, b.name),
            h('span', { class: 'u-small u-muted' }, [b.country, b.founded ? `est. ${b.founded}` : null].filter(Boolean).join(' · '))),
          icon('chevronRight', 16))))))));
  }

  const search = h('input', {
    type: 'search', class: 'p-input', placeholder: 'Find a brand…', 'aria-label': 'Filter brands',
    onInput: (e) => { q = e.target.value.trim().toLowerCase(); render(); },
  });
  const countrySel = h('select', {
    class: 'p-select', 'aria-label': 'Filter by country',
    onChange: (e) => { country = e.target.value; render(); },
  }, h('option', { value: '' }, 'All countries'), countries.map((c) => h('option', { value: c }, c)));

  render();
  return h('section', { class: 'p-brands u-container' },
    pageHeader({ title: 'Brands', subtitle: 'Explore all the makers we stock.', crumbs: [{ label: 'Brands' }] }),
    h('div', { class: 'p-brands__tools' }, search, countries.length ? countrySel : null, countEl),
    indexEl,
    brands.length ? listEl : empty({ icon: 'tag', title: 'No brands yet', text: 'Brands will appear here once the catalog loads.' }));
}
