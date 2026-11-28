/**
 * 404 page. Also reused by other pages (category, brand, product, policy,
 * order detail) when an entity cannot be found — they pass `ctx.reason`.
 */
import { h, icon } from '../core/dom.js';
import { setTitle, withQuery, go } from './shared.js';

/** Helpful destinations to offer from a dead end. */
const LINKS = [
  { href: '#/', label: 'Home page', icon: 'home' },
  { href: '#/catalog', label: 'Shop all products', icon: 'grid' },
  { href: '#/deals', label: "This week's deals", icon: 'tag' },
  { href: '#/faq', label: 'Help & FAQ', icon: 'info' },
];

/**
 * @param {{params?: object, query?: object, path?: string, reason?: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function notFoundPage(ctx = {}) {
  setTitle('Page not found');
  const input = h('input', {
    type: 'search', class: 'p-notfound__input', name: 'q',
    placeholder: 'Search for products…', 'aria-label': 'Search products',
  });
  // Seed the search with words from the bad URL — often what the user wanted.
  const guess = String(ctx.path || '').split(/[/?=&_-]+/).filter((w) => w && w.length > 2 && !/^\d+$/.test(w)).slice(-2).join(' ');
  input.value = decodeURIComponent(guess);

  return h('section', { class: 'p-notfound u-container' },
    h('div', { class: 'p-notfound__code', 'aria-hidden': 'true' }, '404'),
    h('h1', { class: 'p-notfound__title' }, 'We couldn’t find that page'),
    h('p', { class: 'p-notfound__text u-muted' },
      ctx.reason || 'The link may be broken, or the page may have moved. Try a search or pick a destination below.'),
    ctx.path ? h('p', { class: 'p-notfound__path u-small u-muted' }, 'Requested: ', h('code', null, ctx.path)) : null,
    h('form', {
      class: 'p-notfound__search', role: 'search',
      onSubmit: (e) => {
        e.preventDefault();
        const q = input.value.trim();
        if (q) go(withQuery('/search', { q }));
      },
    }, icon('search', 18), input, h('button', { type: 'submit', class: 'p-notfound__btn' }, 'Search')),
    h('ul', { class: 'p-notfound__links' },
      LINKS.map((l) => h('li', null, h('a', { href: l.href }, icon(l.icon, 18), h('span', null, l.label))))),
    h('button', { type: 'button', class: 'p-link', onClick: () => history.back() }, icon('chevronLeft', 16), 'Go back'));
}
