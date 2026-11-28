/**
 * Search input with debounced autocomplete (WAI-ARIA combobox pattern).
 * @module components/SearchBox
 */
import { h, icon } from '../core/dom.js';
import { money } from '../core/format.js';
import { debounce } from '../core/utils.js';
import { storage } from '../core/storage.js';
import * as catalog from '../services/catalog.js';
import { ProductImage } from './ProductImage.js';
import { listen, listenGlobal } from './lifecycle.js';

let seq = 0;
const RECENT_KEY = 'recentSearches';
const MAX_RECENT = 5;

/** @returns {string[]} Recently submitted search terms (most recent first). */
function getRecent() {
  const v = storage.get(RECENT_KEY, []);
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, MAX_RECENT) : [];
}

/** @param {string} term */
function pushRecent(term) {
  const list = [term, ...getRecent().filter((t) => t.toLowerCase() !== term.toLowerCase())].slice(0, MAX_RECENT);
  storage.set(RECENT_KEY, list);
}

/**
 * Wrap occurrences of the query's words in <mark>, safely (text nodes only).
 * @param {string} text
 * @param {string} q
 * @returns {Array<string|HTMLElement>}
 */
function highlightText(text, q) {
  const words = q.trim().split(/\s+/).filter((w) => w.length > 0).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return [text];
  // With a capturing group, split() puts matched text at odd indexes.
  const re = new RegExp(`(${words.join('|')})`, 'i');
  return text.split(re)
    .map((part, i) => (i % 2 === 1 ? h('mark', { class: 'c-search__mark' }, part) : part))
    .filter((p) => p !== '');
}

/**
 * Normalize a suggestion returned by catalog.suggest into a display model.
 * Accepts product objects, `{label, href}` objects, or strings.
 * @param {any} s
 * @returns {{label:string, href:string, product:Object|null, meta:string, kind:string}}
 */
function toItem(s) {
  if (typeof s === 'string') {
    return { label: s, href: `#/search?q=${encodeURIComponent(s)}`, product: null, meta: '', kind: 'term' };
  }
  const product = s && (s.price != null || s.images) ? s : (s?.product || null);
  const label = s?.name || s?.label || s?.title || s?.text || product?.name || '';
  let href = s?.href;
  if (!href && product) href = `#/product/${encodeURIComponent(product.slug || product.id)}`;
  if (!href && s?.type === 'category' && s.slug) href = `#/category/${encodeURIComponent(s.slug)}`;
  if (!href && s?.type === 'brand' && s.slug) href = `#/brand/${encodeURIComponent(s.slug)}`;
  if (!href) href = `#/search?q=${encodeURIComponent(label)}`;
  const meta = product?.price != null ? money(product.price) : (s?.type ? String(s.type) : '');
  return { label, href, product, meta, kind: s?.type || (product ? 'product' : 'term') };
}

/**
 * Product search box with autocomplete suggestions.
 *
 * - Debounced (200ms) calls to `catalog.suggest(q)`.
 * - Arrow Up/Down move through suggestions, Enter opens the active one or
 *   submits a full search, Escape closes the list (or clears the input).
 * - Shows recent searches when focused with an empty input.
 * - Press "/" anywhere on the page to focus the box.
 *
 * @param {Object} [props]
 * @param {string} [props.placeholder='Search products…']
 * @param {string} [props.value='']
 * @param {number} [props.limit=8]
 * @param {boolean} [props.compact=false]   Smaller variant for mobile drawers.
 * @param {(q: string) => void} [props.onSubmit]  Defaults to navigating to `#/search?q=`.
 * @returns {HTMLFormElement}
 */
export function SearchBox({ placeholder = 'Search products…', value = '', limit = 8, compact = false, onSubmit } = {}) {
  seq += 1;
  const listId = `c-search-list-${seq}`;
  const inputId = `c-search-input-${seq}`;
  /** @type {ReturnType<typeof toItem>[]} */
  let items = [];
  let active = -1;
  let requestId = 0;
  let lastQuery = '';

  const input = h('input', {
    id: inputId,
    class: 'c-search__input',
    type: 'search',
    name: 'q',
    value,
    placeholder,
    autocomplete: 'off',
    spellcheck: 'false',
    role: 'combobox',
    'aria-autocomplete': 'list',
    'aria-expanded': 'false',
    'aria-controls': listId,
    'aria-label': 'Search products',
    enterkeyhint: 'search',
  });
  const clearBtn = h('button', { class: 'c-search__clear', type: 'button', 'aria-label': 'Clear search', hidden: !value }, icon('close', 16));
  const submitBtn = h('button', { class: 'c-search__submit', type: 'submit', 'aria-label': 'Search' }, icon('search', 18));
  const list = h('ul', { class: 'c-search__list', id: listId, role: 'listbox', 'aria-label': 'Search suggestions', hidden: true });
  const status = h('div', { class: 'u-sr-only', role: 'status', 'aria-live': 'polite' });

  const form = h('form', {
    class: `c-search${compact ? ' c-search--compact' : ''}`,
    role: 'search',
    action: '#/search',
  },
  h('label', { class: 'u-sr-only', for: inputId }, 'Search products'),
  h('span', { class: 'c-search__icon', 'aria-hidden': 'true' }, icon('search', 18)),
  input, clearBtn, submitBtn, list, status);

  /** Open/close the suggestion list. */
  function setOpen(open) {
    const show = open && list.children.length > 0;
    list.hidden = !show;
    input.setAttribute('aria-expanded', show ? 'true' : 'false');
    form.classList.toggle('is-open', show);
    if (!show) setActive(-1);
  }

  /** @param {number} i */
  function setActive(i) {
    const options = list.querySelectorAll('[role="option"]');
    active = i;
    options.forEach((o, j) => {
      const on = j === i;
      o.classList.toggle('is-active', on);
      o.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) o.scrollIntoView({ block: 'nearest' });
    });
    if (i >= 0 && options[i]) input.setAttribute('aria-activedescendant', options[i].id);
    else input.removeAttribute('aria-activedescendant');
  }

  /**
   * Render a set of options under an optional group heading.
   * @param {ReturnType<typeof toItem>[]} list_
   * @param {string} q
   * @param {string} [heading]
   */
  function renderItems(list_, q, heading) {
    items = list_;
    list.replaceChildren();
    if (heading && list_.length) {
      list.append(h('li', { class: 'c-search__group', role: 'presentation' }, heading));
    }
    list_.forEach((it, i) => {
      list.append(h('li', {
        class: `c-search__option c-search__option--${it.kind}`,
        id: `${listId}-opt-${i}`,
        role: 'option',
        'aria-selected': 'false',
        onMousedown: (e) => e.preventDefault(), // keep focus in input
        onClick: () => choose(i),
        onMousemove: () => { if (active !== i) setActive(i); },
      },
      it.product
        ? h('span', { class: 'c-search__thumb' }, ProductImage({ product: it.product, size: 'xs', showLabel: false, decorative: true }))
        : h('span', { class: 'c-search__thumb c-search__thumb--icon', 'aria-hidden': 'true' }, icon(it.kind === 'recent' ? 'refresh' : 'search', 16)),
      h('span', { class: 'c-search__label' }, q ? highlightText(it.label, q) : it.label),
      it.meta ? h('span', { class: 'c-search__meta' }, it.meta) : null));
    });
    if (q && list_.length) {
      // Final "search for" row.
      const i = list_.length;
      items = [...list_, { label: q, href: `#/search?q=${encodeURIComponent(q)}`, product: null, meta: '', kind: 'all' }];
      list.append(h('li', {
        class: 'c-search__option c-search__option--all',
        id: `${listId}-opt-${i}`,
        role: 'option',
        'aria-selected': 'false',
        onMousedown: (e) => e.preventDefault(),
        onClick: () => choose(i),
        onMousemove: () => { if (active !== i) setActive(i); },
      }, h('span', { class: 'c-search__thumb c-search__thumb--icon', 'aria-hidden': 'true' }, icon('search', 16)),
      h('span', { class: 'c-search__label' }, 'See all results for ', h('strong', {}, `“${q}”`))));
    }
    active = -1;
  }

  /** Show recent searches when the input is empty. */
  function showRecent() {
    const recent = getRecent();
    if (!recent.length) {
      list.replaceChildren();
      setOpen(false);
      return;
    }
    renderItems(recent.map((t) => ({ label: t, href: `#/search?q=${encodeURIComponent(t)}`, product: null, meta: '', kind: 'recent' })), '', 'Recent searches');
    setOpen(true);
  }

  const fetchSuggestions = debounce(async (q) => {
    const id = ++requestId;
    form.classList.add('is-loading');
    try {
      const res = await catalog.suggest(q, limit);
      if (id !== requestId || input.value.trim() !== q) return; // stale
      const arr = Array.isArray(res) ? res : (res?.items || []);
      renderItems(arr.map(toItem).filter((x) => x.label), q);
      if (!arr.length) {
        list.replaceChildren(h('li', { class: 'c-search__empty', role: 'presentation' }, `No matches for “${q}”`));
        items = [];
      }
      setOpen(document.activeElement === input);
      status.textContent = arr.length ? `${arr.length} suggestion${arr.length === 1 ? '' : 's'} available` : 'No suggestions';
    } catch (err) {
      console.error('[SearchBox] suggest failed', err);
    } finally {
      if (id === requestId) form.classList.remove('is-loading');
    }
  }, 200);

  function onInput() {
    const q = input.value.trim();
    clearBtn.hidden = !input.value;
    if (q === lastQuery) return;
    lastQuery = q;
    if (q.length < 2) {
      requestId++;
      if (!q) showRecent();
      else setOpen(false);
      return;
    }
    fetchSuggestions(q);
  }

  /**
   * Activate an option.
   * @param {number} i
   */
  function choose(i) {
    const it = items[i];
    if (!it) return;
    if (it.kind === 'all' || it.kind === 'recent' || it.kind === 'term') {
      submit(it.label);
      return;
    }
    pushRecent(input.value.trim() || it.label);
    setOpen(false);
    location.hash = it.href.replace(/^#/, '');
  }

  /**
   * Run a full search.
   * @param {string} q
   */
  function submit(q) {
    const term = q.trim();
    if (!term) {
      input.focus();
      return;
    }
    input.value = term;
    lastQuery = term;
    pushRecent(term);
    setOpen(false);
    if (onSubmit) onSubmit(term);
    else location.hash = `/search?q=${encodeURIComponent(term)}`;
  }

  input.addEventListener('input', onInput);
  input.addEventListener('focus', () => {
    if (!input.value.trim()) showRecent();
    else if (list.children.length) setOpen(true);
  });
  input.addEventListener('blur', () => setTimeout(() => {
    if (!form.contains(document.activeElement)) setOpen(false);
  }, 100));
  input.addEventListener('keydown', (e) => {
    const count = list.querySelectorAll('[role="option"]').length;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (list.hidden) { onInput(); setOpen(true); }
        if (count) setActive(active + 1 >= count ? 0 : active + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (count) setActive(active <= 0 ? count - 1 : active - 1);
        break;
      case 'Enter':
        if (!list.hidden && active >= 0) {
          e.preventDefault();
          choose(active);
        }
        break;
      case 'Escape':
        if (!list.hidden) {
          e.preventDefault();
          setOpen(false);
        } else if (input.value) {
          e.preventDefault();
          input.value = '';
          onInput();
        }
        break;
      case 'Tab':
        setOpen(false);
        break;
      default:
    }
  });

  clearBtn.addEventListener('click', () => {
    input.value = '';
    onInput();
    input.focus();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submit(input.value);
  });

  // Close when clicking outside.
  listenGlobal(form, document, 'pointerdown', (e) => {
    if (!form.contains(/** @type {Node} */ (e.target))) setOpen(false);
  });

  // "/" shortcut focuses the first visible search box.
  listenGlobal(form, document, 'keydown', (e) => {
    if (e.key !== '/' || e.defaultPrevented) return;
    const t = /** @type {HTMLElement} */ (e.target);
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (!form.offsetParent) return; // hidden instance (e.g. mobile drawer)
    const first = Array.from(document.querySelectorAll('.c-search')).find((f) => f.offsetParent);
    if (first !== form) return;
    e.preventDefault();
    input.focus();
  });

  // Keep the input in sync with the route (e.g. on the search page).
  listen(form, 'route:changed', (r) => {
    setOpen(false);
    const q = r?.query?.q;
    if (r?.path?.startsWith('/search') && typeof q === 'string') {
      input.value = q;
      lastQuery = q.trim();
      clearBtn.hidden = !q;
    }
  });

  form.focusInput = () => input.focus();
  return form;
}
