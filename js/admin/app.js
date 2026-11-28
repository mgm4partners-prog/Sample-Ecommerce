/**
 * ShopLite admin — application entry point.
 *
 * Loaded by admin.html as a module into `<div id="admin-app">`.
 * Responsibilities:
 *  - register seeders (`services/seed.js`), apply the theme, seed the DB
 *  - gate everything behind `isAdmin()` with a dedicated admin login screen
 *  - build the shell: collapsible sidebar nav, topbar (quick jump, theme
 *    toggle, user, link back to the store) and the routed content outlet
 *  - run the admin hash router; pages are lazy-loaded from ./pages/
 *
 * @module admin/app
 */
import '../services/seed.js';
import { h, icon } from '../core/dom.js';
import { bus } from '../core/events.js';
import { db } from '../core/db.js';
import { storage } from '../core/storage.js';
import { createRouter } from '../core/router.js';
import { initTheme, toggleTheme, getTheme } from '../core/theme.js';
import { login, logout, currentUser, isAdmin } from '../services/auth.js';
import { ToastHost } from '../components/ToastHost.js';
import { allOrders, allReviews } from './adminData.js';
import { href, go, notify } from './ui.js';

/** Storage key for the collapsed-sidebar preference. */
const COLLAPSE_KEY = 'admin:sidebarCollapsed';
/** Below this width the sidebar becomes an off-canvas drawer. */
const MOBILE_QUERY = '(max-width: 900px)';

/**
 * Sidebar navigation, grouped. `match` decides which item is active for a path.
 * `badge` keys are filled by {@link refreshBadges}.
 */
const NAV = [
  { group: 'Overview', items: [
    { path: '/', label: 'Dashboard', icon: 'home', match: (p) => p === '/' },
    { path: '/reports', label: 'Reports', icon: 'chart' },
  ] },
  { group: 'Catalog', items: [
    { path: '/products', label: 'Products', icon: 'box' },
    { path: '/inventory', label: 'Inventory', icon: 'grid', badge: 'lowStock' },
    { path: '/reviews', label: 'Reviews', icon: 'star', badge: 'reviews' },
  ] },
  { group: 'Sales', items: [
    { path: '/orders', label: 'Orders', icon: 'cart', badge: 'orders' },
    { path: '/customers', label: 'Customers', icon: 'users' },
    { path: '/coupons', label: 'Coupons', icon: 'tag' },
  ] },
  { group: 'System', items: [
    { path: '/settings', label: 'Settings', icon: 'settings' },
  ] },
];

/**
 * Lazy page loader: dynamic-imports a page module and calls its default export.
 * @param {string} name file name in ./pages without extension
 * @returns {(ctx:object) => Promise<HTMLElement>}
 */
const page = (name) => async (ctx) => {
  const mod = await import(`./pages/${name}.js`);
  return mod.default(ctx);
};

/** Admin route table. */
const ROUTES = [
  { path: '/', view: page('dashboard'), title: 'Dashboard' },
  { path: '/products', view: page('products'), title: 'Products' },
  { path: '/products/new', view: page('productEdit'), title: 'New product' },
  { path: '/products/:id', view: page('productEdit'), title: 'Edit product' },
  { path: '/orders', view: page('orders'), title: 'Orders' },
  { path: '/orders/:id', view: page('orderDetail'), title: 'Order' },
  { path: '/customers', view: page('customers'), title: 'Customers' },
  { path: '/customers/:id', view: page('customerDetail'), title: 'Customer' },
  { path: '/inventory', view: page('inventory'), title: 'Inventory' },
  { path: '/coupons', view: page('coupons'), title: 'Coupons' },
  { path: '/reviews', view: page('reviews'), title: 'Reviews' },
  { path: '/reports', view: page('reports'), title: 'Reports' },
  { path: '/settings', view: page('settings'), title: 'Settings' },
].map((r) => ({ ...r, title: `Admin · ${r.title}` }));

/** Shell element references (created once). */
const shell = {
  root: null,
  outlet: null,
  sidebar: null,
  navLinks: [],
  badges: {},
  userName: null,
  themeBtn: null,
  crumb: null,
};

let router = null;
let appRoot = null;

/* ------------------------------------------------------------------------ */
/* Login screen                                                              */
/* ------------------------------------------------------------------------ */

/**
 * Admin sign-in screen. Non-admin accounts are rejected and signed out.
 * @returns {HTMLElement}
 */
function LoginScreen() {
  const user = currentUser();
  const email = h('input', { class: 'a-input', type: 'email', name: 'email', id: 'a-login-email', autocomplete: 'username', required: true, value: '' });
  const password = h('input', { class: 'a-input', type: 'password', name: 'password', id: 'a-login-password', autocomplete: 'current-password', required: true });
  const error = h('p', { class: 'a-login__error', role: 'alert', 'aria-live': 'assertive' });
  const submit = h('button', { type: 'submit', class: 'c-button c-button--primary c-button--md c-button--block' }, 'Sign in');

  const form = h('form', {
    class: 'a-login__form',
    novalidate: true,
    onSubmit: async (e) => {
      e.preventDefault();
      error.textContent = '';
      if (!email.value.trim() || !password.value) {
        error.textContent = 'Enter your email and password.';
        return;
      }
      submit.disabled = true;
      submit.textContent = 'Signing in…';
      try {
        await login(email.value.trim(), password.value);
        if (!isAdmin()) {
          logout();
          error.textContent = 'This account does not have admin access.';
          return;
        }
        notify(`Welcome back, ${currentUser()?.name || 'admin'}`, 'success');
        render();
      } catch (err) {
        error.textContent = err?.message || 'Sign in failed.';
      } finally {
        submit.disabled = false;
        submit.textContent = 'Sign in';
      }
    },
  },
  h('div', { class: 'a-field' }, h('label', { class: 'a-field__label', for: 'a-login-email' }, 'Email'), email),
  h('div', { class: 'a-field' }, h('label', { class: 'a-field__label', for: 'a-login-password' }, 'Password'), password),
  error,
  submit,
  h('button', {
    type: 'button',
    class: 'a-link-btn a-login__fill',
    onClick: () => { email.value = 'admin@example.com'; password.value = 'admin1234'; password.focus(); },
  }, 'Use demo admin credentials'));

  const card = h('div', { class: 'a-login__card' },
    h('div', { class: 'a-login__brand' }, h('span', { class: 'a-brand-mark', 'aria-hidden': 'true' }, 'S'), h('span', {}, 'ShopLite Admin')),
    h('h1', { class: 'a-login__title' }, 'Sign in to the dashboard'),
    user
      ? h('p', { class: 'a-login__notice' }, icon('info', 16), `You are signed in as ${user.email}, which is not an admin account.`)
      : null,
    form,
    h('p', { class: 'a-login__hint' },
      'Demo credentials: ', h('code', {}, 'admin@example.com'), ' / ', h('code', {}, 'admin1234')),
    h('a', { class: 'a-login__back', href: 'index.html' }, icon('chevronLeft', 16), 'Back to the store'));

  setTimeout(() => email.focus(), 0);
  return h('main', { class: 'a-login' }, card);
}

/* ------------------------------------------------------------------------ */
/* Shell                                                                     */
/* ------------------------------------------------------------------------ */

/** @returns {boolean} whether the viewport is in mobile (drawer) mode */
const isMobile = () => window.matchMedia(MOBILE_QUERY).matches;

/** Open/close the mobile drawer. */
function setDrawer(open) {
  shell.root.classList.toggle('is-nav-open', open);
  shell.menuBtn.setAttribute('aria-expanded', String(open));
}

/** Toggle sidebar: collapse on desktop, drawer on mobile. */
function toggleSidebar() {
  if (isMobile()) {
    setDrawer(!shell.root.classList.contains('is-nav-open'));
  } else {
    const collapsed = !shell.root.classList.contains('is-collapsed');
    shell.root.classList.toggle('is-collapsed', collapsed);
    storage.set(COLLAPSE_KEY, collapsed);
    shell.menuBtn.setAttribute('aria-expanded', String(!collapsed));
  }
}

/** Sync the theme toggle icon/label with the current theme. */
function syncThemeButton() {
  if (!shell.themeBtn) return;
  const dark = getTheme() === 'dark';
  shell.themeBtn.replaceChildren(icon(dark ? 'sun' : 'moon', 18));
  shell.themeBtn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  shell.themeBtn.title = dark ? 'Light theme' : 'Dark theme';
}

/**
 * Quick-jump box: order numbers go to the orders list, anything else
 * searches products.
 * @returns {HTMLFormElement}
 */
function QuickJump() {
  const input = h('input', {
    type: 'search',
    class: 'a-input a-topbar__search-input',
    placeholder: 'Jump to order # or product…',
    'aria-label': 'Quick search orders and products',
  });
  return h('form', {
    class: 'a-topbar__search',
    role: 'search',
    onSubmit: (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (!q) return;
      input.value = '';
      if (/^(sl-?)?\d{4,}$/i.test(q)) go(`/orders?q=${encodeURIComponent(q.toUpperCase())}`);
      else if (/@/.test(q)) go(`/customers?q=${encodeURIComponent(q)}`);
      else go(`/products?q=${encodeURIComponent(q)}`);
    },
  }, h('span', { class: 'a-topbar__search-icon', 'aria-hidden': 'true' }, icon('search', 16)), input);
}

/**
 * Build the persistent admin shell (once).
 * @returns {HTMLElement}
 */
function buildShell() {
  const navGroups = NAV.map((group) => h('div', { class: 'a-nav__group' },
    h('p', { class: 'a-nav__heading' }, group.group),
    h('ul', { class: 'a-nav__list' }, group.items.map((item) => {
      const badge = item.badge ? h('span', { class: 'a-nav__badge', hidden: true }) : null;
      if (badge) shell.badges[item.badge] = badge;
      const a = h('a', {
        class: 'a-nav__link',
        href: href(item.path),
        title: item.label,
        onClick: () => { if (isMobile()) setDrawer(false); },
      },
      h('span', { class: 'a-nav__icon', 'aria-hidden': 'true' }, icon(item.icon, 18)),
      h('span', { class: 'a-nav__label' }, item.label),
      badge);
      shell.navLinks.push({ el: a, item });
      return h('li', {}, a);
    }))));

  shell.sidebar = h('aside', { class: 'a-sidebar', id: 'a-sidebar', 'aria-label': 'Admin navigation' },
    h('a', { class: 'a-sidebar__brand', href: href('/') },
      h('span', { class: 'a-brand-mark', 'aria-hidden': 'true' }, 'S'),
      h('span', { class: 'a-sidebar__brand-text' }, 'ShopLite', h('small', {}, 'Admin'))),
    h('nav', { class: 'a-nav' }, navGroups),
    h('div', { class: 'a-sidebar__footer' },
      h('a', { class: 'a-nav__link', href: 'index.html', title: 'View store' },
        h('span', { class: 'a-nav__icon', 'aria-hidden': 'true' }, icon('home', 18)),
        h('span', { class: 'a-nav__label' }, 'View store')),
      h('button', {
        type: 'button', class: 'a-nav__link a-nav__collapse', title: 'Collapse sidebar',
        onClick: toggleSidebar,
      },
      h('span', { class: 'a-nav__icon', 'aria-hidden': 'true' }, icon('chevronLeft', 18)),
      h('span', { class: 'a-nav__label' }, 'Collapse'))));

  shell.menuBtn = h('button', {
    type: 'button', class: 'a-icon-btn a-topbar__menu', 'aria-label': 'Toggle navigation',
    'aria-controls': 'a-sidebar', 'aria-expanded': 'true', onClick: toggleSidebar,
  }, icon('menu', 20));

  shell.themeBtn = h('button', {
    type: 'button', class: 'a-icon-btn',
    onClick: () => { toggleTheme(); syncThemeButton(); },
  });
  syncThemeButton();

  shell.crumb = h('span', { class: 'a-topbar__crumb' }, 'Dashboard');
  const user = currentUser();
  shell.userName = h('span', { class: 'a-user__name' }, user?.name || 'Admin');
  const initials = (user?.name || 'A').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  const topbar = h('header', { class: 'a-topbar' },
    shell.menuBtn,
    shell.crumb,
    QuickJump(),
    h('div', { class: 'a-topbar__actions' },
      h('a', { class: 'a-topbar__store', href: 'index.html', title: 'Open the storefront' }, icon('home', 16), h('span', {}, 'Store')),
      shell.themeBtn,
      h('div', { class: 'a-user' },
        h('span', { class: 'a-user__avatar', 'aria-hidden': 'true' }, initials),
        h('span', { class: 'a-user__meta' }, shell.userName, h('small', { class: 'a-user__role' }, 'Administrator')),
        h('button', {
          type: 'button', class: 'a-icon-btn', 'aria-label': 'Sign out', title: 'Sign out',
          onClick: () => { logout(); notify('Signed out', 'info'); },
        }, icon('logout', 18)))));

  shell.outlet = h('main', { class: 'a-main', id: 'a-main', tabindex: '-1' });
  const backdrop = h('div', { class: 'a-backdrop', 'aria-hidden': 'true', onClick: () => setDrawer(false) });

  shell.root = h('div', { class: 'a-shell' },
    h('a', { class: 'a-skip', href: '#a-main', onClick: (e) => { e.preventDefault(); shell.outlet.focus(); } }, 'Skip to content'),
    shell.sidebar, backdrop,
    h('div', { class: 'a-content' }, topbar, shell.outlet));

  if (storage.get(COLLAPSE_KEY, false) && !isMobile()) {
    shell.root.classList.add('is-collapsed');
    shell.menuBtn.setAttribute('aria-expanded', 'false');
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && shell.root.classList.contains('is-nav-open')) setDrawer(false);
  });
  window.matchMedia(MOBILE_QUERY).addEventListener?.('change', () => setDrawer(false));
  return shell.root;
}

/**
 * Highlight the active nav link and update the topbar crumb.
 * @param {string} path
 */
function syncActiveNav(path) {
  let best = null;
  for (const entry of shell.navLinks) {
    const { item } = entry;
    const hit = item.match ? item.match(path) : (path === item.path || path.startsWith(`${item.path}/`));
    if (hit && (!best || item.path.length > best.item.path.length)) best = entry;
  }
  for (const entry of shell.navLinks) {
    const on = entry === best;
    entry.el.classList.toggle('is-active', on);
    if (on) entry.el.setAttribute('aria-current', 'page'); else entry.el.removeAttribute('aria-current');
  }
  if (shell.crumb) shell.crumb.textContent = best ? best.item.label : 'Admin';
}

/**
 * Update the numeric badges in the sidebar (orders to fulfil, reviews
 * awaiting moderation, low-stock products).
 */
async function refreshBadges() {
  if (!shell.root) return;
  try {
    const [orders, reviews, products] = await Promise.all([
      allOrders(),
      allReviews(),
      Promise.resolve(db.table('products').all()),
    ]);
    const counts = {
      orders: orders.filter((o) => o.status === 'pending' || o.status === 'paid').length,
      reviews: reviews.filter((r) => r.status === 'pending').length,
      lowStock: products.filter((p) => p.status !== 'archived' && p.active !== false && (Number(p.stock) || 0) <= 5).length,
    };
    for (const [key, el] of Object.entries(shell.badges)) {
      const n = counts[key] || 0;
      el.hidden = n === 0;
      el.textContent = n > 99 ? '99+' : String(n);
      el.title = `${n} need attention`;
    }
  } catch (err) {
    console.warn('[admin] badge refresh failed', err);
  }
}

/* ------------------------------------------------------------------------ */
/* Boot                                                                      */
/* ------------------------------------------------------------------------ */

/** Render either the login screen or the admin shell. */
function render() {
  if (!isAdmin()) {
    document.body.classList.remove('a-body--shell');
    appRoot.replaceChildren(LoginScreen());
    document.title = 'Admin sign in · ShopLite';
    return;
  }
  document.body.classList.add('a-body--shell');
  const first = !shell.root;
  if (first) buildShell();
  const user = currentUser();
  if (shell.userName) shell.userName.textContent = user?.name || 'Admin';
  appRoot.replaceChildren(shell.root);
  if (first) {
    router = createRouter({
      routes: ROUTES,
      outlet: shell.outlet,
      notFound: async () => h('section', { class: 'a-notfound' },
        h('h1', { class: 'a-page-header__title' }, 'Page not found'),
        h('p', { class: 'u-muted' }, 'That admin page does not exist.'),
        h('a', { class: 'c-button c-button--primary c-button--md', href: href('/') }, 'Back to dashboard')),
      beforeEach: () => (isAdmin() ? true : false),
    });
    router.start();
  } else if (router && typeof router.refresh === 'function') {
    router.refresh();
  } else {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
  refreshBadges();
}

/** Entry point. */
async function boot() {
  initTheme();
  appRoot = document.getElementById('admin-app');
  if (!appRoot) {
    appRoot = h('div', { id: 'admin-app' });
    document.body.appendChild(appRoot);
  }
  document.body.classList.add('a-body');
  document.body.appendChild(ToastHost());
  appRoot.replaceChildren(h('div', { class: 'a-boot' }, h('span', { class: 'a-loading__spinner' }), 'Loading admin…'));

  try {
    await db.ensureSeeded();
  } catch (err) {
    console.error('[admin] seeding failed', err);
  }

  bus.on('route:changed', ({ path }) => syncActiveNav(path || '/'));
  bus.on('auth:changed', () => {
    // Sign-out (or session loss) returns to the login screen.
    const showingShell = shell.root && shell.root.isConnected;
    if (!isAdmin() && showingShell) render();
  });
  bus.on('theme:changed', syncThemeButton);
  bus.on('orders:changed', refreshBadges);
  bus.on('catalog:changed', refreshBadges);
  bus.on('reviews:changed', refreshBadges);

  render();
}

boot();
