/**
 * Shared product-listing engine used by the catalog, category, brand, search
 * and deals routes. NOT a route itself.
 *
 * Features:
 *  - FilterPanel + SortSelect + grid/list toggle + Pagination
 *  - all state mirrored in the URL query (history.pushState) so the back
 *    button restores previous filter states (the router re-renders on
 *    hashchange and we re-read ctx.query)
 *  - active filter chips with per-chip removal and "clear all"
 *  - result counts, skeletons while loading, empty and error states
 *  - mobile filter drawer
 *  - route-fixed constraints (category, brand, search query, on-sale) that
 *    are hidden from the URL and from the removable chips
 *
 * URL query keys: q, cat, brand (comma ids), min, max (whole dollars),
 * rating, stock ('1'), sale ('1'), color (comma), size (comma), sort, page,
 * view ('grid'|'list').
 */
import { h, icon } from '../core/dom.js';
import { money, number, pluralize } from '../core/format.js';
import { listProducts, getCategory, getBrand } from '../services/catalog.js';
import { FilterPanel } from '../components/FilterPanel.js';
import { SortSelect } from '../components/SortSelect.js';
import { Pagination } from '../components/Pagination.js';
import { ProductGrid } from '../components/ProductGrid.js';
import {
  pageHeader, withQuery, pushPath, listParam, intParam, skeletonGrid, errorBlock, empty,
} from './shared.js';

const PAGE_SIZE = 24;
const SORTS = ['relevance', 'price-asc', 'price-desc', 'rating', 'newest', 'popular', 'name'];

/**
 * Convert router query → listing state.
 * @param {object} query
 * @param {string} defaultSort
 */
export function stateFromQuery(query = {}, defaultSort = 'relevance') {
  const min = parseFloat(query.min);
  const max = parseFloat(query.max);
  const rating = parseFloat(query.rating);
  return {
    q: (query.q || '').trim(),
    categoryId: query.cat || null,
    brandIds: listParam(query.brand),
    colors: listParam(query.color).map((c) => c.toLowerCase()),
    sizes: listParam(query.size),
    onSale: query.sale === '1' || query.sale === 'true',
    minPrice: Number.isFinite(min) ? Math.round(min * 100) : null,
    maxPrice: Number.isFinite(max) ? Math.round(max * 100) : null,
    minRating: Number.isFinite(rating) ? rating : null,
    inStock: query.stock === '1' || query.stock === 'true',
    sort: SORTS.includes(query.sort) ? query.sort : defaultSort,
    page: intParam(query.page, 1),
    view: query.view === 'list' ? 'list' : 'grid',
  };
}

/**
 * Convert listing state → URL query (only non-default values).
 * @param {object} s
 * @param {string} defaultSort
 * @param {string[]} fixedKeys state keys that come from the route and must not appear in the URL
 */
export function queryFromState(s, defaultSort = 'relevance', fixedKeys = []) {
  const skip = new Set(fixedKeys);
  return {
    // q always stays in the URL (the /search route is keyed on it).
    q: s.q,
    cat: skip.has('categoryId') ? null : s.categoryId,
    brand: skip.has('brandIds') ? null : s.brandIds,
    color: s.colors,
    size: s.sizes,
    sale: !skip.has('onSale') && s.onSale ? '1' : null,
    min: s.minPrice != null ? String(s.minPrice / 100) : null,
    max: s.maxPrice != null ? String(s.maxPrice / 100) : null,
    rating: s.minRating || null,
    stock: s.inStock ? '1' : null,
    sort: s.sort !== defaultSort ? s.sort : null,
    page: s.page > 1 ? s.page : null,
    view: s.view === 'list' ? 'list' : null,
  };
}

/* ---------------------------------------------------------------------------
 * Listing view
 * ------------------------------------------------------------------------- */

/**
 * Build a listing page.
 * @param {object} opts
 * @param {object} opts.ctx router ctx
 * @param {string} opts.basePath route path without query, e.g. '/catalog'
 * @param {string} opts.title page heading
 * @param {string|Node} [opts.subtitle]
 * @param {Array} [opts.crumbs] breadcrumb items (Home is prepended)
 * @param {object} [opts.fixed] state fixed by the route, e.g. {categoryId}
 * @param {string} [opts.defaultSort]
 * @param {Node} [opts.intro] extra content above the toolbar
 * @param {string} [opts.pageClass] extra class for the root
 * @param {(state:object) => Node|null} [opts.emptyHint] custom empty-state content
 * @param {(result:object, state:object) => void} [opts.onResult] called after each fetch
 * @returns {HTMLElement}
 */
export function createListing(opts) {
  const {
    ctx, basePath, title, subtitle, crumbs, fixed = {}, defaultSort = 'relevance',
    intro, pageClass, emptyHint, onResult,
  } = opts;
  const fixedKeys = Object.keys(fixed);
  let state = { ...stateFromQuery(ctx.query, defaultSort), ...fixed };
  let lastResult = null;
  let requestId = 0;

  // ----- static scaffolding -----
  const countEl = h('p', { class: 'p-listing__count', 'aria-live': 'polite' }, 'Loading products…');
  const chipsEl = h('div', { class: 'p-listing__chips', 'aria-label': 'Active filters' });
  const resultsEl = h('div', { class: 'p-listing__results' }, skeletonGrid(8, state.view));
  const pagerEl = h('nav', { class: 'p-listing__pager', 'aria-label': 'Pagination' });
  const filterHost = h('div', { class: 'p-listing__filters-body' });

  const sortHost = h('div', { class: 'p-listing__sort' });
  const renderSort = () => sortHost.replaceChildren(SortSelect({
    value: state.sort,
    onChange: (value) => update({ sort: value, page: 1 }),
  }));

  const viewBtn = (mode, label) => h('button', {
    type: 'button',
    class: 'p-listing__viewbtn',
    'aria-label': label,
    'aria-pressed': String(state.view === mode),
    dataset: { mode },
    onClick: () => update({ view: mode }, { keepPage: true, noFetch: true }),
  }, icon(mode === 'grid' ? 'grid' : 'list', 18));
  const viewToggle = h('div', { class: 'p-listing__view', role: 'group', 'aria-label': 'Layout' },
    viewBtn('grid', 'Grid view'), viewBtn('list', 'List view'));

  const filtersAside = h('aside', { class: 'p-listing__filters', id: 'listing-filters', 'aria-label': 'Filters' },
    h('div', { class: 'p-listing__filters-head' },
      h('h2', { class: 'p-listing__filters-title' }, icon('filter', 18), 'Filters'),
      h('button', {
        type: 'button', class: 'p-listing__filters-close', 'aria-label': 'Close filters',
        onClick: () => toggleDrawer(false),
      }, icon('close', 20))),
    filterHost,
    h('div', { class: 'p-listing__filters-foot' },
      h('button', { type: 'button', class: 'p-listing__apply', onClick: () => toggleDrawer(false) }, 'Show results')));
  const scrim = h('div', { class: 'p-listing__scrim', onClick: () => toggleDrawer(false) });
  const filterToggle = h('button', {
    type: 'button', class: 'p-listing__filter-toggle', 'aria-controls': 'listing-filters', 'aria-expanded': 'false',
    onClick: () => toggleDrawer(true),
  }, icon('filter', 18), 'Filters', h('span', { class: 'p-listing__filter-count' }));

  const root = h('section', { class: `p-listing ${pageClass || ''} u-container` },
    pageHeader({ title, subtitle, crumbs }),
    intro || null,
    h('div', { class: 'p-listing__layout' },
      filtersAside,
      scrim,
      h('div', { class: 'p-listing__main' },
        h('div', { class: 'p-listing__toolbar' },
          filterToggle,
          countEl,
          h('div', { class: 'p-listing__tools' }, sortHost, viewToggle)),
        chipsEl,
        resultsEl,
        pagerEl)));

  function toggleDrawer(open) {
    root.classList.toggle('is-filters-open', open);
    filterToggle.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('u-noscroll', open);
    if (open) filtersAside.querySelector('button, input, select')?.focus();
  }
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && root.classList.contains('is-filters-open')) toggleDrawer(false);
  });

  // ----- state transitions -----

  /**
   * Merge a patch into state, sync URL, and re-render.
   * @param {object} patch
   * @param {{keepPage?: boolean, noFetch?: boolean, replace?: boolean}} [o]
   */
  function update(patch, o = {}) {
    const next = { ...state, ...patch, ...fixed };
    if (!o.keepPage && !('page' in patch)) next.page = 1;
    state = next;
    pushPath(withQuery(basePath, queryFromState(state, defaultSort, fixedKeys)), { replace: !!o.replace });
    if (o.noFetch && lastResult) {
      renderViewToggle();
      renderResults(lastResult);
    } else {
      load();
    }
  }

  function renderViewToggle() {
    viewToggle.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === state.view)));
  }

  /** Build the params object for the data source. */
  function params() {
    return {
      q: state.q || undefined,
      categoryId: state.categoryId || undefined,
      brandIds: state.brandIds.length ? state.brandIds : undefined,
      minPrice: state.minPrice ?? undefined,
      maxPrice: state.maxPrice ?? undefined,
      minRating: state.minRating || undefined,
      inStock: state.inStock || undefined,
      colors: state.colors.length ? state.colors : undefined,
      sizes: state.sizes.length ? state.sizes : undefined,
      onSale: state.onSale || undefined,
      sort: state.sort,
      page: state.page,
      pageSize: PAGE_SIZE,
    };
  }

  /** Fetch one page of results for the current state. */
  function fetchResults() {
    return listProducts(params());
  }

  async function load() {
    const id = ++requestId;
    resultsEl.setAttribute('aria-busy', 'true');
    resultsEl.replaceChildren(skeletonGrid(state.view === 'list' ? 4 : 8, state.view));
    countEl.textContent = 'Loading products…';
    renderChips();
    try {
      const result = await fetchResults();
      if (id !== requestId) return; // a newer request superseded this one
      // Clamp out-of-range pages (e.g. stale bookmark) and fix the URL.
      if (result.total > 0 && state.page > result.pages) {
        update({ page: result.pages }, { replace: true });
        return;
      }
      lastResult = result;
      renderFilters(result.facets);
      renderResults(result);
      if (onResult) onResult(result, state);
    } catch (err) {
      if (id !== requestId) return;
      console.error(err);
      countEl.textContent = '';
      resultsEl.replaceChildren(errorBlock(err, load));
      pagerEl.replaceChildren();
    } finally {
      if (id === requestId) resultsEl.removeAttribute('aria-busy');
    }
  }

  function renderFilters(facets) {
    const value = {
      categoryId: state.categoryId,
      brandIds: state.brandIds,
      minPrice: state.minPrice,
      maxPrice: state.maxPrice,
      minRating: state.minRating,
      inStock: state.inStock,
      colors: state.colors,
      sizes: state.sizes,
      onSale: state.onSale,
    };
    // Facets that are fixed by the route are hidden from the panel.
    const shown = { ...(facets || {}) };
    if (fixed.categoryId) shown.categories = (shown.categories || []).filter((c) => c.id !== fixed.categoryId);
    if (fixed.brandIds) shown.brands = [];
    filterHost.replaceChildren(FilterPanel({
      facets: shown,
      value,
      total: lastResult ? lastResult.total : undefined,
      onChange: (v) => {
        const patch = {};
        if (v) {
          if ('categoryId' in v && !fixed.categoryId) patch.categoryId = v.categoryId || null;
          if ('brandIds' in v && !fixed.brandIds) patch.brandIds = v.brandIds || [];
          if ('minPrice' in v) patch.minPrice = v.minPrice ?? null;
          if ('maxPrice' in v) patch.maxPrice = v.maxPrice ?? null;
          if ('minRating' in v) patch.minRating = v.minRating || null;
          if ('inStock' in v) patch.inStock = !!v.inStock;
          if ('colors' in v) patch.colors = v.colors || [];
          if ('sizes' in v) patch.sizes = v.sizes || [];
          if ('onSale' in v && !fixed.onSale) patch.onSale = !!v.onSale;
        }
        update(patch);
      },
    }));
    const n = activeFilters().length;
    filterToggle.querySelector('.p-listing__filter-count').textContent = n ? `(${n})` : '';
  }

  function renderResults(result) {
    const { items, total, page } = result;
    const from = total ? (page - 1) * (result.pageSize || PAGE_SIZE) + 1 : 0;
    const to = Math.min(total, from + items.length - 1);
    countEl.textContent = total
      ? `Showing ${number(from)}–${number(to)} of ${number(total)} ${pluralize(total, 'result')}${state.q ? ` for “${state.q}”` : ''}`
      : `0 results${state.q ? ` for “${state.q}”` : ''}`;
    renderViewToggle();

    if (!items.length) {
      const hasFilters = activeFilters().length > 0;
      resultsEl.replaceChildren(
        empty({
          icon: 'search',
          title: hasFilters ? 'No products match these filters' : 'No products here yet',
          text: hasFilters ? 'Try removing a filter or widening the price range.' : 'Check back soon — new arrivals land every week.',
          actionText: hasFilters ? 'Clear all filters' : 'Browse the catalog',
          onAction: hasFilters ? clearAll : () => { location.hash = '#/catalog'; },
        }),
        emptyHint ? emptyHint(state) : null,
      );
      pagerEl.replaceChildren();
      return;
    }
    resultsEl.replaceChildren(ProductGrid({ products: items, variant: state.view }));
    pagerEl.replaceChildren(result.pages > 1 ? Pagination({
      page: result.page,
      pages: result.pages,
      onChange: (p) => {
        update({ page: p });
        root.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    }) : h('span'));
  }

  /** List of active, user-removable filters as {key, label, remove()}. */
  function activeFilters() {
    const out = [];
    const facets = (lastResult && lastResult.facets) || {};
    if (state.q && !fixed.q && basePath !== '/search') {
      out.push({ label: `“${state.q}”`, remove: () => update({ q: '' }) });
    }
    if (state.categoryId && !fixed.categoryId) {
      const cat = getCategory(state.categoryId);
      out.push({ label: `Category: ${cat ? cat.name : state.categoryId}`, remove: () => update({ categoryId: null }) });
    }
    if (!fixed.brandIds) {
      for (const id of state.brandIds) {
        const name = ((facets.brands || []).find((b) => b.id === id) || getBrand(id) || {}).name || id;
        out.push({ label: `Brand: ${name}`, remove: () => update({ brandIds: state.brandIds.filter((b) => b !== id) }) });
      }
    }
    for (const c of state.colors) {
      out.push({ label: `Color: ${c}`, remove: () => update({ colors: state.colors.filter((x) => x !== c) }) });
    }
    for (const s of state.sizes) {
      out.push({ label: `Size: ${s}`, remove: () => update({ sizes: state.sizes.filter((x) => x !== s) }) });
    }
    if (state.onSale && !fixed.onSale) out.push({ label: 'On sale', remove: () => update({ onSale: false }) });
    if (state.minPrice != null || state.maxPrice != null) {
      const lo = state.minPrice != null ? money(state.minPrice) : 'Any';
      const hi = state.maxPrice != null ? money(state.maxPrice) : 'Any';
      out.push({ label: `Price: ${lo} – ${hi}`, remove: () => update({ minPrice: null, maxPrice: null }) });
    }
    if (state.minRating) out.push({ label: `${state.minRating}★ & up`, remove: () => update({ minRating: null }) });
    if (state.inStock) out.push({ label: 'In stock only', remove: () => update({ inStock: false }) });
    return out;
  }

  function clearAll() {
    update({
      q: fixed.q ?? (basePath === '/search' ? state.q : ''),
      categoryId: null, brandIds: [], colors: [], sizes: [], onSale: false, minPrice: null, maxPrice: null, minRating: null, inStock: false,
    });
  }

  function renderChips() {
    const list = activeFilters();
    if (!list.length) { chipsEl.replaceChildren(); chipsEl.hidden = true; return; }
    chipsEl.hidden = false;
    chipsEl.replaceChildren(
      ...list.map((f) => h('button', {
        type: 'button', class: 'p-chip', 'aria-label': `Remove filter ${f.label}`, onClick: f.remove,
      }, h('span', null, f.label), icon('close', 14))),
      list.length > 1 ? h('button', { type: 'button', class: 'p-chip p-chip--clear', onClick: clearAll }, 'Clear all') : null,
    );
  }

  /** Public handle so pages (e.g. search) can push a new query. */
  root.listing = {
    setQuery: (q) => update({ q }),
    getState: () => ({ ...state }),
  };

  renderSort();
  renderViewToggle();
  load();
  return root;
}
