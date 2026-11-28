/**
 * Pagination control.
 * @module components/Pagination
 */
import { h, icon } from '../core/dom.js';

/**
 * Compute the list of page tokens to display, collapsing long ranges with
 * ellipses. Always includes first, last, current and `siblings` around it.
 *
 * @example pageTokens(7, 20) // [1, '…', 6, 7, 8, '…', 20]
 * @param {number} page
 * @param {number} pages
 * @param {number} [siblings=1]
 * @returns {Array<number|'…'>}
 */
export function pageTokens(page, pages, siblings = 1) {
  const total = siblings * 2 + 5; // first, last, current, 2 ellipses
  if (pages <= total) return Array.from({ length: pages }, (_, i) => i + 1);
  const left = Math.max(page - siblings, 1);
  const right = Math.min(page + siblings, pages);
  const showLeftDots = left > 3;
  const showRightDots = right < pages - 2;
  const out = [];
  if (!showLeftDots) {
    const end = Math.max(right, 3 + siblings * 2);
    for (let i = 1; i <= end; i++) out.push(i);
    out.push('…', pages);
  } else if (!showRightDots) {
    out.push(1, '…');
    const start = Math.min(left, pages - (2 + siblings * 2));
    for (let i = start; i <= pages; i++) out.push(i);
  } else {
    out.push(1, '…');
    for (let i = left; i <= right; i++) out.push(i);
    out.push('…', pages);
  }
  return out;
}

/**
 * Page navigation with prev/next, numbered pages and ellipses.
 * Renders nothing visible (an empty nav) when there is only one page.
 *
 * @param {Object} props
 * @param {number} props.page            Current 1-based page.
 * @param {number} props.pages           Total pages.
 * @param {(page: number) => void} props.onChange
 * @param {(page: number) => string} [props.hrefFor]  Optional: render links instead of buttons.
 * @param {number} [props.siblings=1]
 * @returns {HTMLElement}
 */
export function Pagination({ page = 1, pages = 1, onChange = () => {}, hrefFor, siblings = 1 } = {}) {
  const nav = h('nav', { class: 'c-pagination', 'aria-label': 'Pagination' });
  if (pages <= 1) {
    nav.hidden = true;
    return nav;
  }
  const current = Math.min(Math.max(1, page), pages);

  /**
   * Make a page control.
   * @param {number} target
   * @param {Node|string} content
   * @param {Object} extra
   */
  const control = (target, content, extra = {}) => {
    const disabled = target < 1 || target > pages || extra.current;
    const cls = `c-pagination__item${extra.current ? ' is-current' : ''}${extra.nav ? ' c-pagination__nav' : ''}`;
    if (hrefFor && !disabled) {
      return h('a', { class: cls, href: hrefFor(target), 'aria-label': extra.label, onClick: (e) => { e.preventDefault(); onChange(target); } }, content);
    }
    return h('button', {
      class: cls,
      type: 'button',
      disabled: disabled && !extra.current,
      'aria-current': extra.current ? 'page' : null,
      'aria-label': extra.label,
      onClick: () => { if (!disabled) onChange(target); },
    }, content);
  };

  const list = h('ul', { class: 'c-pagination__list' },
    h('li', {}, control(current - 1, [icon('chevronLeft', 16), h('span', { class: 'c-pagination__nav-text' }, 'Prev')], { nav: true, label: 'Previous page' })),
    pageTokens(current, pages, siblings).map((t) => h('li', {},
      t === '…'
        ? h('span', { class: 'c-pagination__ellipsis', 'aria-hidden': 'true' }, '…')
        : control(t, String(t), { current: t === current, label: `Page ${t}${t === current ? ', current page' : ''}` }))),
    h('li', {}, control(current + 1, [h('span', { class: 'c-pagination__nav-text' }, 'Next'), icon('chevronRight', 16)], { nav: true, label: 'Next page' })));

  nav.appendChild(list);
  nav.appendChild(h('p', { class: 'c-pagination__summary' }, `Page ${current} of ${pages}`));
  return nav;
}
