/**
 * Faceted filter sidebar for product listings.
 * @module components/FilterPanel
 */
import { h, icon } from '../core/dom.js';
import { money } from '../core/format.js';
import { colorOption, isLight } from './ColorSwatches.js';
import { Rating } from './Rating.js';

let seq = 0;
const BRANDS_VISIBLE = 8;

/**
 * @typedef {Object} FilterValue
 * @property {string|null} [categoryId]
 * @property {string[]} [brandIds]
 * @property {number|null} [minPrice]   Cents.
 * @property {number|null} [maxPrice]   Cents.
 * @property {number|null} [minRating]
 * @property {boolean} [inStock]
 * @property {boolean} [onSale]
 * @property {string[]} [colors]       Lower-case color keys.
 * @property {string[]} [sizes]
 */

/**
 * @typedef {Object} Facets  As returned by catalog.listProducts().facets.
 * @property {Array<{id:string,name:string,count:number}>} [brands]
 * @property {Array<{id:string,name:string,count:number,parentId:string|null}>} [categories]
 * @property {Array<{id:string,name:string,count:number,hex?:string}|string>} [colors]
 * @property {Array<{id:string,name:string,count:number}>} [sizes]
 * @property {{min:number,max:number}} [priceRange]
 * @property {Array<{value:number,count:number}>} [ratings]
 * @property {{inStock:number,outOfStock:number}} [availability]
 */

/**
 * Normalize an incoming value object (fills defaults, copies arrays).
 * @param {FilterValue} v
 * @returns {Required<FilterValue>}
 */
function normalizeValue(v = {}) {
  return {
    categoryId: v.categoryId ?? null,
    brandIds: [...(v.brandIds || [])],
    minPrice: v.minPrice ?? null,
    maxPrice: v.maxPrice ?? null,
    minRating: v.minRating ?? null,
    inStock: !!v.inStock,
    onSale: !!v.onSale,
    colors: [...(v.colors || [])].map((c) => String(c).toLowerCase()),
    sizes: [...(v.sizes || [])].map((s) => String(s).toLowerCase()),
  };
}

/**
 * Collapsible filter section using native <details> (keyboard accessible
 * out of the box) with a fieldset inside for grouping semantics.
 * @param {string} title
 * @param {Node|Node[]} content
 * @param {boolean} [open=true]
 * @param {number} [activeCount=0]
 */
function section(title, content, open = true, activeCount = 0) {
  return h('details', { class: 'c-filters__section', open },
    h('summary', { class: 'c-filters__summary' },
      h('span', {}, title),
      activeCount ? h('span', { class: 'c-filters__count-pill', 'aria-label': `${activeCount} selected` }, String(activeCount)) : null,
      h('span', { class: 'c-filters__chevron', 'aria-hidden': 'true' }, icon('chevronDown', 16))),
    h('fieldset', { class: 'c-filters__fieldset' }, h('legend', { class: 'u-sr-only' }, title), content));
}

/**
 * Filter panel with category, brand, price, rating, availability, color and
 * size facets, plus removable "active filter" chips.
 *
 * Every interaction calls `onChange(nextValue)` with a complete new value;
 * the panel itself is stateless between renders (pages re-render it with the
 * new facets after fetching).
 *
 * @param {Object} props
 * @param {Facets} props.facets
 * @param {FilterValue} [props.value]
 * @param {(value: Required<FilterValue>) => void} props.onChange
 * @param {boolean} [props.showCategories=true]
 * @param {number} [props.total]   Result count to show in the header.
 * @returns {HTMLElement}
 */
export function FilterPanel({ facets = {}, value = {}, onChange = () => {}, showCategories = true, total } = {}) {
  seq += 1;
  const base = `c-filters-${seq}`;
  const val = normalizeValue(value);

  /** Emit a patched value. @param {Partial<FilterValue>} patch */
  const emit = (patch) => onChange({ ...normalizeValue(val), ...patch });

  /**
   * Toggle membership of `item` in array field `key`.
   * @param {'brandIds'|'colors'|'sizes'} key
   * @param {string} item
   */
  const toggleIn = (key, item) => {
    const set = new Set(val[key]);
    if (set.has(item)) set.delete(item); else set.add(item);
    emit({ [key]: [...set] });
  };

  const sections = [];
  const brandsById = new Map((facets.brands || []).map((b) => [b.id, b]));
  const catsById = new Map((facets.categories || []).map((c) => [c.id, c]));

  // --- Categories -----------------------------------------------------------
  const cats = facets.categories || [];
  if (showCategories && cats.length) {
    const roots = cats.filter((c) => !c.parentId || !catsById.has(c.parentId));
    const childrenOf = (id) => cats.filter((c) => c.parentId === id);
    const catButton = (c, depth) => {
      const active = val.categoryId === c.id;
      return h('li', { class: `c-filters__cat c-filters__cat--d${depth}` },
        h('button', {
          type: 'button',
          class: `c-filters__cat-btn${active ? ' is-active' : ''}`,
          'aria-pressed': active ? 'true' : 'false',
          onClick: () => emit({ categoryId: active ? null : c.id }),
        }, h('span', { class: 'c-filters__name' }, c.name), h('span', { class: 'c-filters__count' }, String(c.count ?? ''))),
        depth < 2 && childrenOf(c.id).length
          ? h('ul', { class: 'c-filters__cat-children' }, childrenOf(c.id).map((ch) => catButton(ch, depth + 1)))
          : null);
    };
    sections.push(section('Category', h('ul', { class: 'c-filters__cats' }, roots.map((c) => catButton(c, 0))), true, val.categoryId ? 1 : 0));
  }

  // --- Brands ---------------------------------------------------------------
  const brands = facets.brands || [];
  if (brands.length) {
    const list = h('ul', { class: 'c-filters__options' });
    let expanded = false;
    let query = '';
    const renderBrands = () => {
      const filtered = brands.filter((b) => !query || b.name.toLowerCase().includes(query));
      // Keep selected brands visible even when collapsed.
      const visible = expanded || query ? filtered : filtered.filter((b, i) => i < BRANDS_VISIBLE || val.brandIds.includes(b.id));
      list.replaceChildren(...visible.map((b) => {
        const id = `${base}-brand-${b.id}`;
        return h('li', { class: 'c-filters__option' },
          h('input', {
            type: 'checkbox',
            id,
            class: 'c-filters__check',
            checked: val.brandIds.includes(b.id),
            onChange: () => toggleIn('brandIds', b.id),
          }),
          h('label', { for: id, class: 'c-filters__label' },
            h('span', { class: 'c-filters__name' }, b.name),
            h('span', { class: 'c-filters__count' }, String(b.count ?? ''))));
      }));
      if (!visible.length) list.append(h('li', { class: 'c-filters__none' }, 'No brands match'));
      moreBtn.hidden = !!query || filtered.length <= BRANDS_VISIBLE;
      moreBtn.textContent = expanded ? 'Show fewer' : `Show all ${filtered.length}`;
      moreBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    };
    const moreBtn = h('button', { type: 'button', class: 'c-filters__more', onClick: () => { expanded = !expanded; renderBrands(); } });
    const search = brands.length > 10
      ? h('input', {
        type: 'search',
        class: 'c-filters__search',
        placeholder: 'Find a brand',
        'aria-label': 'Filter brands',
        onInput: (e) => { query = e.target.value.trim().toLowerCase(); renderBrands(); },
      })
      : null;
    renderBrands();
    sections.push(section('Brand', [search, list, moreBtn], true, val.brandIds.length));
  }

  // --- Price ----------------------------------------------------------------
  const pr = facets.priceRange;
  if (pr && pr.max > 0) {
    const toDollars = (c) => (c == null ? '' : String(Math.round(c / 100)));
    const minInput = h('input', {
      type: 'number', inputmode: 'numeric', min: '0', class: 'c-filters__price-input', id: `${base}-min`,
      placeholder: toDollars(pr.min), value: toDollars(val.minPrice),
    });
    const maxInput = h('input', {
      type: 'number', inputmode: 'numeric', min: '0', class: 'c-filters__price-input', id: `${base}-max`,
      placeholder: toDollars(Math.ceil(pr.max / 100) * 100), value: toDollars(val.maxPrice),
    });
    const err = h('p', { class: 'c-filters__error', role: 'alert', hidden: true });
    const apply = () => {
      const min = minInput.value === '' ? null : Math.max(0, Math.round(Number(minInput.value) * 100));
      const max = maxInput.value === '' ? null : Math.max(0, Math.round(Number(maxInput.value) * 100));
      if (min != null && max != null && min > max) {
        err.textContent = 'Minimum must be less than maximum.';
        err.hidden = false;
        return;
      }
      err.hidden = true;
      if (min !== val.minPrice || max !== val.maxPrice) emit({ minPrice: min, maxPrice: max });
    };
    const onKey = (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } };
    minInput.addEventListener('keydown', onKey);
    maxInput.addEventListener('keydown', onKey);

    // Quick price buckets derived from the range.
    const step = Math.max(1000, Math.ceil(pr.max / 4 / 1000) * 1000);
    const buckets = [[null, step], [step, step * 2], [step * 2, step * 4], [step * 4, null]]
      .filter(([a]) => a == null || a < pr.max);
    const quick = h('div', { class: 'c-filters__chips' }, buckets.map(([a, b]) => {
      const active = val.minPrice === a && val.maxPrice === b;
      const label = a == null ? `Under ${money(b)}` : b == null ? `${money(a)}+` : `${money(a)} – ${money(b)}`;
      return h('button', {
        type: 'button',
        class: `c-filters__chip${active ? ' is-active' : ''}`,
        'aria-pressed': active ? 'true' : 'false',
        onClick: () => emit(active ? { minPrice: null, maxPrice: null } : { minPrice: a, maxPrice: b }),
      }, label);
    }));

    sections.push(section('Price', [
      quick,
      h('div', { class: 'c-filters__price' },
        h('label', { class: 'c-filters__price-field', for: `${base}-min` }, h('span', { class: 'c-filters__price-label' }, 'Min $'), minInput),
        h('span', { class: 'c-filters__dash', 'aria-hidden': 'true' }, '–'),
        h('label', { class: 'c-filters__price-field', for: `${base}-max` }, h('span', { class: 'c-filters__price-label' }, 'Max $'), maxInput),
        h('button', { type: 'button', class: 'c-filters__apply', onClick: apply, 'aria-label': 'Apply price filter' }, 'Go')),
      err,
    ], true, val.minPrice != null || val.maxPrice != null ? 1 : 0));
  }

  // --- Rating ---------------------------------------------------------------
  const ratings = facets.ratings?.length ? facets.ratings : [4, 3, 2, 1].map((r) => ({ value: r, count: null }));
  sections.push(section('Customer rating', h('ul', { class: 'c-filters__options' }, ratings.map((r) => {
    const v = Number(r.value ?? r.id);
    const id = `${base}-rating-${v}`;
    return h('li', { class: 'c-filters__option' },
      h('input', {
        type: 'radio', name: `${base}-rating`, id, class: 'c-filters__radio',
        checked: Number(val.minRating) === v,
        disabled: r.count === 0 && Number(val.minRating) !== v,
        onChange: () => emit({ minRating: v }),
        // Clicking the already-selected radio clears it.
        onClick: (e) => { if (Number(val.minRating) === v) { e.preventDefault(); emit({ minRating: null }); } },
      }),
      h('label', { for: id, class: 'c-filters__label' },
        Rating({ value: v, size: 'sm' }),
        h('span', { class: 'c-filters__name' }, '& up'),
        r.count != null ? h('span', { class: 'c-filters__count' }, String(r.count)) : null));
  })), true, val.minRating ? 1 : 0));

  // --- Availability ---------------------------------------------------------
  const av = facets.availability;
  sections.push(section('Availability', h('ul', { class: 'c-filters__options' },
    h('li', { class: 'c-filters__option' },
      h('input', { type: 'checkbox', id: `${base}-stock`, class: 'c-filters__check', checked: val.inStock, onChange: () => emit({ inStock: !val.inStock }) }),
      h('label', { for: `${base}-stock`, class: 'c-filters__label' },
        h('span', { class: 'c-filters__name' }, 'In stock only'),
        av ? h('span', { class: 'c-filters__count' }, String(av.inStock)) : null)),
    h('li', { class: 'c-filters__option' },
      h('input', { type: 'checkbox', id: `${base}-sale`, class: 'c-filters__check', checked: val.onSale, onChange: () => emit({ onSale: !val.onSale }) }),
      h('label', { for: `${base}-sale`, class: 'c-filters__label' }, h('span', { class: 'c-filters__name' }, 'On sale')))),
  true, (val.inStock ? 1 : 0) + (val.onSale ? 1 : 0)));

  // --- Colors ---------------------------------------------------------------
  const colors = (facets.colors || []).map(colorOption);
  if (colors.length) {
    sections.push(section('Color', h('ul', { class: 'c-filters__colors' }, colors.map((c) => {
      const key = c.value.toLowerCase();
      const on = val.colors.includes(key);
      const btn = h('button', {
        type: 'button',
        class: `c-filters__color${on ? ' is-active' : ''}${isLight(c.css) ? ' is-light' : ''}`,
        'aria-pressed': on ? 'true' : 'false',
        title: `${c.label}${c.count != null ? ` (${c.count})` : ''}`,
        onClick: () => toggleIn('colors', key),
      },
      h('span', { class: 'c-filters__color-dot', 'aria-hidden': 'true' }, on ? icon('check', 12) : null),
      h('span', { class: 'c-filters__color-name' }, c.label));
      btn.style.setProperty('--swatch', c.css);
      return h('li', {}, btn);
    })), colors.length <= 16, val.colors.length));
  }

  // --- Sizes ----------------------------------------------------------------
  const sizes = facets.sizes || [];
  if (sizes.length) {
    sections.push(section('Size', h('div', { class: 'c-filters__chips' }, sizes.map((s) => {
      const key = String(s.id ?? s.name ?? s).toLowerCase();
      const on = val.sizes.includes(key);
      return h('button', {
        type: 'button',
        class: `c-filters__chip${on ? ' is-active' : ''}`,
        'aria-pressed': on ? 'true' : 'false',
        onClick: () => toggleIn('sizes', key),
      }, String(s.name ?? s));
    })), false, val.sizes.length));
  }

  // --- Active filter chips --------------------------------------------------
  const chips = [];
  const chip = (label, patch) => chips.push(h('button', {
    type: 'button',
    class: 'c-filters__active-chip',
    'aria-label': `Remove filter: ${label}`,
    onClick: () => emit(patch),
  }, h('span', {}, label), icon('close', 12)));

  if (showCategories && val.categoryId) chip(catsById.get(val.categoryId)?.name || 'Category', { categoryId: null });
  val.brandIds.forEach((id) => chip(brandsById.get(id)?.name || id, { brandIds: val.brandIds.filter((x) => x !== id) }));
  if (val.minPrice != null || val.maxPrice != null) {
    const label = val.minPrice != null && val.maxPrice != null
      ? `${money(val.minPrice)} – ${money(val.maxPrice)}`
      : val.minPrice != null ? `From ${money(val.minPrice)}` : `Up to ${money(val.maxPrice)}`;
    chip(label, { minPrice: null, maxPrice: null });
  }
  if (val.minRating) chip(`${val.minRating}★ & up`, { minRating: null });
  if (val.inStock) chip('In stock', { inStock: false });
  if (val.onSale) chip('On sale', { onSale: false });
  val.colors.forEach((c) => chip(colors.find((o) => o.value.toLowerCase() === c)?.label || c, { colors: val.colors.filter((x) => x !== c) }));
  val.sizes.forEach((s) => chip(`Size ${s.toUpperCase()}`, { sizes: val.sizes.filter((x) => x !== s) }));

  const clearAll = () => onChange({
    ...normalizeValue({}),
    categoryId: showCategories ? null : val.categoryId,
  });

  return h('aside', { class: 'c-filters', 'aria-label': 'Product filters' },
    h('div', { class: 'c-filters__header' },
      h('h2', { class: 'c-filters__title' }, icon('filter', 18), ' Filters'),
      total != null ? h('span', { class: 'c-filters__total', role: 'status' }, `${total} result${total === 1 ? '' : 's'}`) : null,
      chips.length ? h('button', { type: 'button', class: 'c-filters__clear', onClick: clearAll }, 'Clear all') : null),
    chips.length ? h('div', { class: 'c-filters__active', 'aria-label': 'Active filters', role: 'group' }, chips) : null,
    sections);
}
