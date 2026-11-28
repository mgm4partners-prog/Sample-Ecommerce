/**
 * ShopLite admin — DataTable.
 *
 * A client-side data grid built from plain DOM:
 *  - column sorting (click headers; numeric/date/string aware, aria-sort)
 *  - debounced full-text search across searchable columns
 *  - pagination with page-size selector and "x–y of n" summary
 *  - row selection (page / all matching) with a bulk-actions bar
 *  - per-column `render` functions returning text or Nodes
 *  - empty state and "no results" state
 *  - sticky header inside a horizontally scrollable wrapper
 *
 * The returned element exposes an imperative API on `el.dataTable`:
 *   setRows(rows, { keepPage }) · getSelected() · clearSelection()
 *   refresh() · setQuery(q) · getVisibleRows()
 *
 * @module admin/table
 */
import { h, icon } from '../core/dom.js';

/**
 * @typedef {Object} Column
 * @property {string} key                    Property name (also the default sort/search value).
 * @property {string} label                  Header text.
 * @property {boolean} [sortable]            Enable header sorting.
 * @property {(row:object, value:*) => (Node|string|number|null)} [render]  Custom cell renderer.
 * @property {(row:object) => *} [sortValue] Value used for sorting (defaults to row[key]).
 * @property {(row:object) => string} [searchValue] Text used for search (defaults to row[key]).
 * @property {boolean} [searchable=true]     Include in search.
 * @property {'left'|'right'|'center'} [align]
 * @property {string} [width]                CSS width, e.g. '120px'.
 * @property {string} [className]            Extra cell class.
 */

/**
 * @typedef {Object} BulkAction
 * @property {string} label
 * @property {string} [icon]
 * @property {boolean} [danger]
 * @property {(rows:object[], api:{clear:()=>void}) => (void|boolean|Promise<void|boolean>)} onClick
 *   Return false to keep the selection after running.
 */

/**
 * @typedef {Object} DataTableProps
 * @property {Column[]} columns
 * @property {object[]} rows
 * @property {number} [pageSize=20]
 * @property {boolean} [searchable=true]
 * @property {boolean} [selectable=false]
 * @property {(row:object, e:Event) => void} [onRowClick]
 * @property {BulkAction[]} [bulkActions]
 * @property {string|((row:object)=>string)} [rowKey='id']
 * @property {{key:string, dir:'asc'|'desc'}} [initialSort]
 * @property {string} [searchPlaceholder]
 * @property {string} [emptyText]           Shown when there are no rows at all.
 * @property {Node} [emptyState]            Custom node for the no-rows state.
 * @property {Node[]} [toolbar]             Extra controls rendered next to the search box.
 * @property {number[]} [pageSizes]
 * @property {string} [caption]             Accessible caption (visually hidden).
 * @property {(row:object) => string|string[]|null} [rowClass]
 * @property {boolean} [dense]
 * @property {string} [initialQuery]
 */

/**
 * Normalise a value for comparison.
 * @param {*} v
 * @returns {number|string|null}
 */
function comparable(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Date) return v.getTime();
  return String(v).toLowerCase();
}

const collator = typeof Intl !== 'undefined' ? new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }) : null;

/**
 * Compare two values; nulls always sort last regardless of direction.
 * @returns {number}
 */
function compareValues(a, b, dir) {
  const x = comparable(a);
  const y = comparable(b);
  if (x === null && y === null) return 0;
  if (x === null) return 1;
  if (y === null) return -1;
  let r;
  if (typeof x === 'number' && typeof y === 'number') r = x - y;
  else r = collator ? collator.compare(String(x), String(y)) : String(x).localeCompare(String(y));
  return dir === 'desc' ? -r : r;
}

/**
 * Render a cell value: Nodes pass through, primitives become text.
 * @param {*} v
 * @returns {Node|string}
 */
function cellContent(v) {
  if (v === null || v === undefined || v === '') return h('span', { class: 'a-table__nil' }, '—');
  if (v instanceof Node) return v;
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}

/** Elements inside a row that should not trigger row click. */
const INTERACTIVE = 'a, button, input, select, textarea, label, [role="button"], [data-no-row-click]';

/**
 * Build a DataTable.
 * @param {DataTableProps} props
 * @returns {HTMLElement & { dataTable: object }}
 */
export function DataTable(props) {
  const {
    columns,
    pageSize: initialPageSize = 20,
    searchable = true,
    selectable = false,
    onRowClick,
    bulkActions = [],
    rowKey = 'id',
    initialSort,
    searchPlaceholder = 'Search…',
    emptyText = 'Nothing here yet.',
    emptyState,
    toolbar = [],
    pageSizes = [10, 20, 50, 100],
    caption,
    rowClass,
    dense = false,
    initialQuery = '',
  } = props;

  const keyOf = typeof rowKey === 'function' ? rowKey : (r) => String(r?.[rowKey]);

  /** Mutable table state. */
  const state = {
    rows: Array.isArray(props.rows) ? props.rows.slice() : [],
    query: initialQuery,
    sortKey: initialSort?.key || null,
    sortDir: initialSort?.dir || 'asc',
    page: 1,
    pageSize: initialPageSize,
    selected: new Set(),
  };

  /** Cached search text per row (rebuilt on setRows). */
  let searchCache = new WeakMap();

  const searchCols = columns.filter((c) => c.searchable !== false);

  /** @returns {string} lower-cased haystack for a row */
  function haystack(row) {
    let s = searchCache.get(row);
    if (s === undefined) {
      s = searchCols.map((c) => {
        const v = c.searchValue ? c.searchValue(row) : row?.[c.key];
        return v === null || v === undefined || typeof v === 'object' ? (Array.isArray(v) ? v.join(' ') : '') : String(v);
      }).join(' \u0001 ').toLowerCase();
      searchCache.set(row, s);
    }
    return s;
  }

  /** @returns {object[]} rows after search + sort */
  function processed() {
    let out = state.rows;
    const q = state.query.trim().toLowerCase();
    if (q) {
      const terms = q.split(/\s+/).filter(Boolean);
      out = out.filter((r) => {
        const hs = haystack(r);
        return terms.every((t) => hs.includes(t));
      });
    }
    if (state.sortKey) {
      const col = columns.find((c) => c.key === state.sortKey);
      if (col) {
        const get = col.sortValue || ((r) => r?.[col.key]);
        // Decorate-sort-undecorate keeps it stable and avoids recomputing keys.
        out = out.map((r, i) => ({ r, i, v: get(r) }))
          .sort((a, b) => compareValues(a.v, b.v, state.sortDir) || a.i - b.i)
          .map((d) => d.r);
      }
    }
    return out;
  }

  /* ---------------------------------------------------------------------- */
  /* Static skeleton                                                         */
  /* ---------------------------------------------------------------------- */

  const searchInput = searchable
    ? h('input', {
      type: 'search',
      class: 'a-input a-table__search-input',
      placeholder: searchPlaceholder,
      'aria-label': searchPlaceholder.replace(/…$/, ''),
      value: state.query,
    })
    : null;

  const summary = h('span', { class: 'a-table__summary', 'aria-live': 'polite' });

  const toolbarEl = h('div', { class: 'a-table__toolbar' },
    searchable
      ? h('label', { class: 'a-table__search' }, h('span', { class: 'a-table__search-icon', 'aria-hidden': 'true' }, icon('search', 16)), searchInput)
      : null,
    toolbar.length ? h('div', { class: 'a-table__tools' }, toolbar) : null,
    summary);

  const bulkCount = h('span', { class: 'a-table__bulk-count' });
  const selectAllMatching = h('button', { type: 'button', class: 'a-link-btn' });
  const bulkBar = h('div', { class: 'a-table__bulk', hidden: true, role: 'region', 'aria-label': 'Bulk actions' },
    bulkCount,
    selectAllMatching,
    h('div', { class: 'a-table__bulk-actions' },
      bulkActions.map((a) => h('button', {
        type: 'button',
        class: ['a-btn-sm', a.danger && 'a-btn-sm--danger'],
        onClick: async () => {
          const rowsSel = state.rows.filter((r) => state.selected.has(keyOf(r)));
          const keep = await a.onClick(rowsSel, { clear: () => { state.selected.clear(); render(); } });
          if (keep !== false) { state.selected.clear(); render(); }
        },
      }, a.icon ? icon(a.icon, 14) : null, a.label))),
    h('button', {
      type: 'button',
      class: 'a-link-btn a-table__bulk-clear',
      onClick: () => { state.selected.clear(); render(); },
    }, 'Clear selection'));

  const headCheckbox = selectable ? h('input', { type: 'checkbox', class: 'a-checkbox', 'aria-label': 'Select all rows on this page' }) : null;
  const theadRow = h('tr', {});
  const thead = h('thead', { class: 'a-table__head' }, theadRow);
  const tbody = h('tbody', { class: 'a-table__body' });
  const table = h('table', { class: ['a-table', dense && 'a-table--dense'] },
    caption ? h('caption', { class: 'u-sr-only' }, caption) : null, thead, tbody);
  const scroller = h('div', { class: 'a-table__scroll', tabindex: '0', role: 'region', 'aria-label': caption || 'Data table' }, table);
  const pager = h('nav', { class: 'a-table__pager', 'aria-label': 'Pagination' });

  const root = h('div', { class: 'a-datatable' }, toolbarEl, bulkBar, scroller, pager);

  /* ---------------------------------------------------------------------- */
  /* Header                                                                  */
  /* ---------------------------------------------------------------------- */

  function renderHead() {
    const cells = [];
    if (selectable) cells.push(h('th', { class: 'a-table__th a-table__th--check', scope: 'col' }, headCheckbox));
    for (const col of columns) {
      const active = state.sortKey === col.key;
      const ariaSort = active ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : (col.sortable ? 'none' : null);
      const content = col.sortable
        ? h('button', {
          type: 'button',
          class: ['a-table__sort', active && 'is-active'],
          onClick: () => {
            if (state.sortKey === col.key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
            else { state.sortKey = col.key; state.sortDir = col.defaultDir || 'asc'; }
            state.page = 1;
            render();
          },
        }, col.label,
        h('span', { class: 'a-table__sort-icon', 'aria-hidden': 'true' }, active ? (state.sortDir === 'asc' ? '▲' : '▼') : '↕'))
        : col.label;
      cells.push(h('th', {
        class: ['a-table__th', col.align && `is-${col.align}`, col.className],
        scope: 'col',
        style: col.width ? { width: col.width } : null,
        'aria-sort': ariaSort,
      }, content));
    }
    theadRow.replaceChildren(...cells);
  }

  /* ---------------------------------------------------------------------- */
  /* Body + footer                                                           */
  /* ---------------------------------------------------------------------- */

  /** Visible rows after the last render (for API consumers). */
  let lastPageRows = [];
  let lastProcessed = [];

  function render() {
    renderHead();
    const all = processed();
    lastProcessed = all;
    const total = all.length;
    const pages = Math.max(1, Math.ceil(total / state.pageSize));
    state.page = Math.min(Math.max(1, state.page), pages);
    const start = (state.page - 1) * state.pageSize;
    const pageRows = all.slice(start, start + state.pageSize);
    lastPageRows = pageRows;

    // Body
    const colCount = columns.length + (selectable ? 1 : 0);
    if (!state.rows.length) {
      tbody.replaceChildren(h('tr', { class: 'a-table__empty-row' },
        h('td', { colspan: colCount }, emptyState || h('div', { class: 'a-table__empty' }, icon('box', 28), h('p', {}, emptyText)))));
    } else if (!pageRows.length) {
      tbody.replaceChildren(h('tr', { class: 'a-table__empty-row' },
        h('td', { colspan: colCount },
          h('div', { class: 'a-table__empty' },
            icon('search', 28),
            h('p', {}, `No results for “${state.query}”.`),
            h('button', { type: 'button', class: 'a-link-btn', onClick: () => setQuery('') }, 'Clear search')))));
    } else {
      tbody.replaceChildren(...pageRows.map((row) => renderRow(row)));
    }

    // Selection UI
    if (selectable) {
      const pageKeys = pageRows.map(keyOf);
      const selOnPage = pageKeys.filter((k) => state.selected.has(k)).length;
      headCheckbox.checked = pageKeys.length > 0 && selOnPage === pageKeys.length;
      headCheckbox.indeterminate = selOnPage > 0 && selOnPage < pageKeys.length;
      const n = state.selected.size;
      bulkBar.hidden = n === 0;
      root.classList.toggle('has-selection', n > 0);
      bulkCount.textContent = `${n} selected`;
      const matchingKeys = all.map(keyOf);
      const allMatchingSelected = matchingKeys.length > 0 && matchingKeys.every((k) => state.selected.has(k));
      selectAllMatching.hidden = allMatchingSelected || total <= pageRows.length;
      selectAllMatching.textContent = `Select all ${total} matching`;
      selectAllMatching.onclick = () => { matchingKeys.forEach((k) => state.selected.add(k)); render(); };
    }

    // Summary + pager
    summary.textContent = total
      ? `${start + 1}–${Math.min(start + state.pageSize, total)} of ${total}${state.query ? ' matching' : ''}`
      : (state.rows.length ? '0 results' : '');
    renderPager(pages, total);
  }

  /**
   * Render one table row.
   * @param {object} row
   * @returns {HTMLTableRowElement}
   */
  function renderRow(row) {
    const key = keyOf(row);
    const selected = state.selected.has(key);
    const extra = rowClass ? rowClass(row) : null;
    const tr = h('tr', {
      class: ['a-table__row', onRowClick && 'is-clickable', selected && 'is-selected', extra],
      dataset: { key },
      tabindex: onRowClick ? '0' : null,
    });
    if (selectable) {
      const cb = h('input', {
        type: 'checkbox',
        class: 'a-checkbox',
        'aria-label': 'Select row',
        checked: selected,
        onChange: () => {
          if (cb.checked) state.selected.add(key); else state.selected.delete(key);
          render();
        },
      });
      tr.appendChild(h('td', { class: 'a-table__td a-table__td--check' }, cb));
    }
    for (const col of columns) {
      const value = row?.[col.key];
      let content;
      try {
        content = col.render ? col.render(row, value) : value;
      } catch (err) {
        console.error('[DataTable] render failed for column', col.key, err);
        content = '!';
      }
      tr.appendChild(h('td', {
        class: ['a-table__td', col.align && `is-${col.align}`, col.className],
        'data-label': col.label,
      }, cellContent(content)));
    }
    if (onRowClick) {
      tr.addEventListener('click', (e) => {
        if (e.target instanceof Element && e.target.closest(INTERACTIVE)) return;
        onRowClick(row, e);
      });
      tr.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target === tr) onRowClick(row, e);
      });
    }
    return tr;
  }

  /**
   * Compact page list: 1 … 4 5 [6] 7 8 … 20
   * @returns {(number|'…')[]}
   */
  function pageList(pages, cur) {
    const set = new Set([1, pages, cur, cur - 1, cur + 1, cur - 2, cur + 2]);
    const list = [...set].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
    const out = [];
    list.forEach((p, i) => {
      if (i && p - list[i - 1] > 1) out.push('…');
      out.push(p);
    });
    return out;
  }

  function renderPager(pages, total) {
    const goTo = (p) => {
      state.page = p;
      render();
      // Keep the table in view after paging.
      if (root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    const sizeSelect = h('select', {
      class: 'a-input a-input--select a-input--sm',
      'aria-label': 'Rows per page',
      onChange: (e) => { state.pageSize = Number(e.target.value); state.page = 1; render(); },
    }, pageSizes.map((n) => h('option', { value: n, selected: n === state.pageSize }, `${n} / page`)));

    const nav = h('div', { class: 'a-pager' },
      h('button', {
        type: 'button', class: 'a-pager__btn', disabled: state.page <= 1, 'aria-label': 'Previous page',
        onClick: () => goTo(state.page - 1),
      }, icon('chevronLeft', 16)),
      pageList(pages, state.page).map((p) => (p === '…'
        ? h('span', { class: 'a-pager__gap', 'aria-hidden': 'true' }, '…')
        : h('button', {
          type: 'button',
          class: ['a-pager__btn', p === state.page && 'is-active'],
          'aria-current': p === state.page ? 'page' : null,
          'aria-label': `Page ${p}`,
          onClick: () => goTo(p),
        }, String(p)))),
      h('button', {
        type: 'button', class: 'a-pager__btn', disabled: state.page >= pages, 'aria-label': 'Next page',
        onClick: () => goTo(state.page + 1),
      }, icon('chevronRight', 16)));

    pager.replaceChildren(
      h('span', { class: 'a-pager__info' }, total ? `Page ${state.page} of ${pages}` : ''),
      pages > 1 ? nav : h('span'),
      total > Math.min(...pageSizes) ? sizeSelect : h('span'));
  }

  /* ---------------------------------------------------------------------- */
  /* Events                                                                  */
  /* ---------------------------------------------------------------------- */

  if (searchInput) {
    let timer = null;
    searchInput.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.query = searchInput.value;
        state.page = 1;
        render();
      }, 150);
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && searchInput.value) { e.stopPropagation(); setQuery(''); }
    });
  }

  if (headCheckbox) {
    headCheckbox.addEventListener('change', () => {
      const keys = lastPageRows.map(keyOf);
      if (headCheckbox.checked) keys.forEach((k) => state.selected.add(k));
      else keys.forEach((k) => state.selected.delete(k));
      render();
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Public API                                                              */
  /* ---------------------------------------------------------------------- */

  /** @param {string} q */
  function setQuery(q) {
    state.query = q;
    if (searchInput) searchInput.value = q;
    state.page = 1;
    render();
  }

  const api = {
    /**
     * Replace the data set.
     * @param {object[]} rows
     * @param {{ keepPage?: boolean }} [opts]
     */
    setRows(rows, opts = {}) {
      state.rows = Array.isArray(rows) ? rows.slice() : [];
      searchCache = new WeakMap();
      const valid = new Set(state.rows.map(keyOf));
      for (const k of [...state.selected]) if (!valid.has(k)) state.selected.delete(k);
      if (!opts.keepPage) state.page = 1;
      render();
    },
    /** @returns {object[]} currently selected rows */
    getSelected() { return state.rows.filter((r) => state.selected.has(keyOf(r))); },
    clearSelection() { state.selected.clear(); render(); },
    refresh() { searchCache = new WeakMap(); render(); },
    setQuery,
    /** @returns {object[]} all rows matching the current search, in sort order */
    getVisibleRows() { return lastProcessed.slice(); },
    /** @returns {{query:string, sortKey:string|null, sortDir:string, page:number, pageSize:number}} */
    getState() { return { query: state.query, sortKey: state.sortKey, sortDir: state.sortDir, page: state.page, pageSize: state.pageSize }; },
  };
  root.dataTable = api;

  render();
  return root;
}
