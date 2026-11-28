/**
 * Shared account-area wrapper (NOT a route): greeting, sidebar navigation
 * with the active item highlighted, sign-out, and the page content.
 * On small screens the sidebar becomes a horizontally scrollable tab strip.
 */
import { h, icon } from '../core/dom.js';
import { currentUser, logout, isAdmin } from '../services/auth.js';
import { toast } from '../services/notifications.js';
import { Breadcrumbs } from '../components/Breadcrumbs.js';
import { go } from './shared.js';

/** Sidebar items: [key, label, path, icon]. */
export const ACCOUNT_NAV = [
  ['profile', 'Profile', '/account', 'user'],
  ['orders', 'Orders', '/account/orders', 'box'],
  ['addresses', 'Addresses', '/account/addresses', 'home'],
  ['wishlist', 'Wishlist', '/wishlist', 'heart'],
  ['settings', 'Settings', '/account/settings', 'settings'],
];

/** Initials avatar coloured from the user's avatarHue (or a name hash). */
export function avatar(user, size = 48) {
  const name = (user && user.name) || '?';
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  let hue = user && Number.isFinite(user.avatarHue) ? user.avatarHue : 0;
  if (!(user && Number.isFinite(user.avatarHue))) for (const ch of name) hue = (hue * 31 + ch.charCodeAt(0)) % 360;
  return h('span', {
    class: 'p-avatar', 'aria-hidden': 'true',
    style: { '--avatar-hue': String(hue), width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.38)}px` },
  }, initials);
}

/**
 * Wrap account page content with the sidebar layout.
 * @param {{active: string, title: string, subtitle?: string, actions?: Node[], crumbs?: Array}} opts
 * @param {...Node} content
 * @returns {HTMLElement}
 */
export function accountLayout({ active, title, subtitle, actions, crumbs }, ...content) {
  const user = currentUser() || {};
  const nav = h('nav', { class: 'p-account__nav', 'aria-label': 'Account' },
    h('ul', null, ACCOUNT_NAV.map(([key, label, path, ic]) => h('li', null,
      h('a', {
        href: '#' + path,
        class: `p-account__link ${key === active ? 'is-active' : ''}`,
        'aria-current': key === active ? 'page' : null,
      }, icon(ic, 18), h('span', null, label))))),
    isAdmin() ? h('a', { class: 'p-account__link', href: 'admin.html' }, icon('chart', 18), h('span', null, 'Admin panel')) : null,
    h('button', {
      type: 'button', class: 'p-account__link p-account__logout',
      onClick: () => {
        logout();
        toast('You have been signed out', 'info');
        go('/', { replace: true });
      },
    }, icon('logout', 18), h('span', null, 'Sign out')));

  return h('section', { class: 'p-account u-container' },
    Breadcrumbs({ items: [{ label: 'Home', href: '#/' }, { label: 'Account', href: '#/account' }, ...(crumbs || [{ label: title }])] }),
    h('div', { class: 'p-account__layout' },
      h('aside', { class: 'p-account__side' },
        h('div', { class: 'p-account__user' },
          avatar(user, 48),
          h('div', { class: 'p-account__user-text' },
            h('strong', { class: 'u-truncate' }, user.name || 'Your account'),
            h('span', { class: 'u-small u-muted u-truncate' }, user.email || ''))),
        nav),
      h('div', { class: 'p-account__main' },
        h('header', { class: 'p-account__head' },
          h('div', null,
            h('h1', { class: 'p-account__title' }, title),
            subtitle ? h('p', { class: 'u-muted' }, subtitle) : null),
          actions && actions.length ? h('div', { class: 'p-account__actions' }, ...actions) : null),
        ...content)));
}

export default accountLayout;
