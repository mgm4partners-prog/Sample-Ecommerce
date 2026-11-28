/**
 * Sort order select for product listings.
 * @module components/SortSelect
 */
import { h, icon } from '../core/dom.js';

/** Sort options matching catalog.listProducts `sort` values. */
export const SORT_OPTIONS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'popular', label: 'Most popular' },
  { value: 'newest', label: 'Newest' },
  { value: 'price-asc', label: 'Price: low to high' },
  { value: 'price-desc', label: 'Price: high to low' },
  { value: 'rating', label: 'Top rated' },
  { value: 'name', label: 'Name A–Z' },
];

let seq = 0;

/**
 * Labeled native `<select>` (keeps full keyboard and mobile support).
 * @param {Object} props
 * @param {string} [props.value='relevance']
 * @param {(value: string) => void} props.onChange
 * @param {Array<{value:string,label:string}>} [props.options=SORT_OPTIONS]
 * @param {string} [props.label='Sort by']
 * @returns {HTMLDivElement}
 */
export function SortSelect({ value = 'relevance', onChange = () => {}, options = SORT_OPTIONS, label = 'Sort by' } = {}) {
  seq += 1;
  const id = `c-sort-${seq}`;
  const select = h('select', {
    id,
    class: 'c-sort__select',
    onChange: (e) => onChange(e.target.value),
  }, options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label)));
  select.value = value;
  return h('div', { class: 'c-sort' },
    h('label', { class: 'c-sort__label', for: id }, label),
    h('div', { class: 'c-sort__control' }, select, h('span', { class: 'c-sort__chevron', 'aria-hidden': 'true' }, icon('chevronDown', 16))));
}
