/**
 * /search?q= — search results. Adds an in-page search box, query
 * suggestions when nothing matches, and popular-search shortcuts when the
 * query is empty.
 */
import { h, icon } from '../core/dom.js';
import { suggest } from '../services/catalog.js';
import { createListing } from './listing.js';
import { setTitle, withQuery, go } from './shared.js';

const POPULAR = ['headphones', 'jacket', 'lamp', 'backpack', 'coffee', 'sneakers', 'watch', 'blender'];

/**
 * Inline search form. Submitting navigates (new history entry).
 * @param {string} initial
 */
function searchForm(initial) {
  const input = h('input', {
    type: 'search', name: 'q', class: 'p-search__input', placeholder: 'Search products, brands and more…',
    'aria-label': 'Search products', autocomplete: 'off',
  });
  input.value = initial;
  return h('form', {
    class: 'p-search__form', role: 'search',
    onSubmit: (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (!q) { input.focus(); return; }
      go(withQuery('/search', { q }));
    },
  }, icon('search', 20), input, h('button', { type: 'submit', class: 'p-search__submit' }, 'Search'));
}

/** Popular search pills. */
function popular() {
  return h('div', { class: 'p-search__popular' },
    h('span', { class: 'u-small u-muted' }, 'Popular:'),
    POPULAR.map((term) => h('a', { class: 'p-pill', href: '#' + withQuery('/search', { q: term }) }, term)));
}

/**
 * "Did you mean" block for empty results, filled asynchronously from suggest().
 * Tries progressively shorter prefixes so typos still find something.
 * @param {string} q
 */
function didYouMean(q) {
  const box = h('div', { class: 'p-search__dym' });
  (async () => {
    const tries = [...new Set([q, q.slice(0, Math.max(3, q.length - 2)), q.split(/\s+/)[0]])];
    for (const t of tries) {
      try {
        const res = (await suggest(t, 6)) || [];
        if (!res.length) continue;
        box.replaceChildren(
          h('h3', { class: 'p-search__dym-title' }, 'Maybe you were looking for'),
          h('ul', { class: 'p-search__dym-list' }, res.map((s) => {
            const label = typeof s === 'string' ? s : s.name || s.label || s.text || '';
            const link = typeof s === 'object' && s.slug
              ? `#/product/${encodeURIComponent(s.slug)}`
              : '#' + withQuery('/search', { q: label });
            return h('li', null, h('a', { href: link }, label));
          })));
        return;
      } catch { /* suggestions are best-effort */ }
    }
  })();
  return box;
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function searchPage(ctx) {
  const q = (ctx.query.q || '').trim();
  setTitle(q ? `Search: ${q}` : 'Search');

  if (!q) {
    // No query: show the search box and an inviting prompt instead of all products.
    return h('section', { class: 'p-search p-search--blank u-container' },
      h('h1', { class: 'p-head__title' }, 'Search the store'),
      h('div', { class: 'p-search__intro' }, searchForm(''), popular()),
      h('div', { class: 'p-search__hint' }, icon('search', 40),
        h('p', { class: 'u-muted' }, 'Type a product name, brand or keyword. Tip: search tolerates small typos.')));
  }

  return createListing({
    ctx,
    basePath: '/search',
    title: `Results for “${q}”`,
    crumbs: [{ label: 'Search' }],
    fixed: { q },
    pageClass: 'p-search',
    intro: h('div', { class: 'p-search__intro' }, searchForm(q)),
    emptyHint: () => h('div', { class: 'p-search__empty-extra' }, didYouMean(q), popular()),
  });
}
