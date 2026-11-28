/**
 * Breadcrumb trail.
 * @module components/Breadcrumbs
 */
import { h, icon } from '../core/dom.js';

/**
 * Render a breadcrumb navigation. The last item is treated as the current
 * page (no link, `aria-current="page"`).
 *
 * @param {Object} props
 * @param {Array<{label: string, href?: string}>} props.items
 * @param {boolean} [props.home=true]   Prepend a "Home" crumb if the first item isn't home.
 * @returns {HTMLElement}
 */
export function Breadcrumbs({ items = [], home = true } = {}) {
  const crumbs = [...items];
  if (home && (!crumbs.length || (crumbs[0].href !== '#/' && crumbs[0].label !== 'Home'))) {
    crumbs.unshift({ label: 'Home', href: '#/' });
  }
  const last = crumbs.length - 1;
  return h('nav', { class: 'c-breadcrumbs', 'aria-label': 'Breadcrumb' },
    h('ol', { class: 'c-breadcrumbs__list' },
      crumbs.map((c, i) => {
        const sep = i < last ? h('span', { class: 'c-breadcrumbs__sep', 'aria-hidden': 'true' }, icon('chevronRight', 14)) : null;
        const isHome = i === 0 && c.label === 'Home';
        const content = isHome ? [icon('home', 16), h('span', { class: 'u-sr-only' }, 'Home')] : c.label;
        if (i === last || !c.href) {
          return h('li', { class: 'c-breadcrumbs__item' },
            h('span', { class: 'c-breadcrumbs__current', 'aria-current': i === last ? 'page' : null }, content), sep);
        }
        return h('li', { class: 'c-breadcrumbs__item' },
          h('a', { class: 'c-breadcrumbs__link', href: c.href }, content), sep);
      })));
}
