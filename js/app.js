/**
 * @file app.js — storefront entry point (loaded by index.html).
 *
 * Boot sequence:
 *  1. apply the theme
 *  2. register seeders (side-effect import of services/seed.js) and seed the DB
 *  3. mount the shell components (header, footer, overlays)
 *  4. start the hash router with every storefront route
 *
 * Pages are loaded lazily with dynamic `import()` so a slow or broken page
 * module never prevents the rest of the store from booting, and the initial
 * download stays small.
 */

import './services/seed.js';
import { initTheme } from './core/theme.js';
import { db } from './core/db.js';
import { bus } from './core/events.js';
import { createRouter } from './core/router.js';
import { h, mount } from './core/dom.js';
import { qs } from './core/utils.js';
import { currentUser } from './services/auth.js';

import { Header } from './components/Header.js';
import { Footer } from './components/Footer.js';
import { ToastHost } from './components/ToastHost.js';
import { CookieBanner } from './components/CookieBanner.js';
import { BackToTop } from './components/BackToTop.js';
import { CompareBar } from './components/CompareBar.js';
import { MiniCart } from './components/MiniCart.js';

/* ------------------------------------------------------------------ */
/* Page loading                                                        */
/* ------------------------------------------------------------------ */

/** Cache of loaded page modules. */
const pageCache = new Map();

/**
 * Create a route view that lazily imports `js/pages/<name>.js` and calls its
 * default export with the route context.
 * @param {string} name page module name (without extension)
 * @returns {(ctx: Object) => Promise<HTMLElement>}
 */
function page(name) {
  return async (ctx) => {
    let mod = pageCache.get(name);
    if (!mod) {
      mod = await import(`./pages/${name}.js`);
      pageCache.set(name, mod);
    }
    if (typeof mod.default !== 'function') throw new Error(`Page "${name}" has no default export`);
    return mod.default(ctx);
  };
}

/** Prefetch a few likely next pages once the browser is idle. */
function prefetchPages(names) {
  const run = () => {
    for (const name of names) {
      if (!pageCache.has(name)) {
        import(`./pages/${name}.js`).then((m) => pageCache.set(name, m)).catch(() => {});
      }
    }
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 2000);
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

/** Turn a slug into a readable title ('home-kitchen' -> 'Home Kitchen'). */
const prettySlug = (s) => String(s || '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Storefront routes (see docs/ARCHITECTURE.md). Pages may override the title
 * themselves while rendering, e.g. with a product name.
 */
const routes = [
  { path: '/', view: page('home'), title: 'Everyday goods, delivered' },
  { path: '/catalog', view: page('catalog'), title: (ctx) => (ctx.query.q ? `Results for “${ctx.query.q}”` : 'Shop all products') },
  { path: '/category/:slug', view: page('category'), title: (ctx) => prettySlug(ctx.params.slug) },
  { path: '/brand/:slug', view: page('brand'), title: (ctx) => prettySlug(ctx.params.slug) },
  { path: '/product/:slug', view: page('product'), title: (ctx) => prettySlug(ctx.params.slug) },
  { path: '/search', view: page('search'), title: (ctx) => (ctx.query.q ? `Search: ${ctx.query.q}` : 'Search') },
  { path: '/cart', view: page('cart'), title: 'Your cart' },
  { path: '/checkout', view: page('checkout'), title: 'Checkout' },
  { path: '/order/:id/confirmation', view: page('confirmation'), title: 'Order confirmed' },
  { path: '/login', view: page('login'), title: 'Sign in' },
  { path: '/register', view: page('register'), title: 'Create account' },
  { path: '/account', view: page('account'), title: 'My account' },
  { path: '/account/orders', view: page('accountOrders'), title: 'My orders' },
  { path: '/account/orders/:id', view: page('accountOrderDetail'), title: 'Order details' },
  { path: '/account/addresses', view: page('accountAddresses'), title: 'My addresses' },
  { path: '/account/settings', view: page('accountSettings'), title: 'Account settings' },
  { path: '/wishlist', view: page('wishlist'), title: 'Wishlist' },
  { path: '/compare', view: page('compare'), title: 'Compare products' },
  { path: '/deals', view: page('deals'), title: 'Deals' },
  { path: '/brands', view: page('brands'), title: 'All brands' },
  { path: '/about', view: page('about'), title: 'About us' },
  { path: '/faq', view: page('faq'), title: 'Help & FAQ' },
  { path: '/contact', view: page('contact'), title: 'Contact us' },
  { path: '/policies/:slug', view: page('policy'), title: (ctx) => `${prettySlug(ctx.params.slug)} policy` },
];

/** Paths that require a signed-in user. */
const PROTECTED = [/^\/account(\/|$)/, /^\/checkout(\/|$)/];
/** Paths a signed-in user does not need to see. */
const GUEST_ONLY = ['/login', '/register'];

/**
 * Route guard: redirect anonymous users away from protected pages to
 * `/login?next=<original>`, and signed-in users away from login/register.
 * @param {{path: string, query: Object}} ctx
 * @returns {string|undefined} redirect path
 */
function guard(ctx) {
  let user = null;
  try {
    user = currentUser();
  } catch (err) {
    console.warn('[app] auth unavailable:', err);
  }
  if (!user && PROTECTED.some((re) => re.test(ctx.path))) {
    const search = qs(ctx.query);
    const next = ctx.path + (search ? `?${search}` : '');
    return `/login?${qs({ next })}`;
  }
  if (user && GUEST_ONLY.includes(ctx.path)) {
    const next = typeof ctx.query.next === 'string' && ctx.query.next.startsWith('/') ? ctx.query.next : '/account';
    return next;
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */

/**
 * Safely build a shell component; a failing component is logged and skipped
 * so the rest of the app still works.
 * @param {string} name
 * @param {Function} factory
 * @param {Object} [props]
 * @returns {HTMLElement|null}
 */
function safeComponent(name, factory, props) {
  try {
    return factory(props);
  } catch (err) {
    console.error(`[app] ${name} failed to render:`, err);
    return null;
  }
}

/** Mount header, footer and floating overlays into their slots. */
function mountShell() {
  const headerSlot = document.getElementById('site-header');
  const footerSlot = document.getElementById('site-footer');
  const overlays = document.getElementById('overlays') || document.body;

  if (headerSlot) mount(headerSlot, safeComponent('Header', Header));
  if (footerSlot) mount(footerSlot, safeComponent('Footer', Footer));

  const layers = [
    safeComponent('MiniCart', MiniCart),
    safeComponent('CompareBar', CompareBar),
    safeComponent('BackToTop', BackToTop),
    safeComponent('CookieBanner', CookieBanner),
    safeComponent('ToastHost', ToastHost),
  ].filter(Boolean);
  for (const el of layers) overlays.appendChild(el);
}

/**
 * Make the skip link focus the outlet instead of changing the hash (which the
 * router would otherwise interpret as a route).
 * @param {HTMLElement} outlet
 */
function wireSkipLink(outlet) {
  const skip = document.querySelector('.skip-link');
  if (!skip) return;
  skip.addEventListener('click', (e) => {
    e.preventDefault();
    outlet.focus();
    outlet.scrollIntoView({ block: 'start' });
  });
}

/** Fatal boot error message. */
function bootError(outlet, err) {
  console.error('[app] boot failed:', err);
  mount(outlet, h('div', { class: 'u-container c-route-error', role: 'alert' },
    h('h1', null, 'ShopLite could not start'),
    h('p', { class: 'u-muted' }, 'Something went wrong while loading the store. Try reloading the page; if the problem persists, clear this site\'s data.'),
    h('button', { class: 'c-btn c-btn--primary', type: 'button', onClick: () => location.reload() }, 'Reload')));
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

/** Start the storefront. */
function boot() {
  const outlet = document.getElementById('outlet');
  try {
    initTheme();
    db.ensureSeeded();
  } catch (err) {
    bootError(outlet, err);
    return;
  }

  mountShell();
  wireSkipLink(outlet);

  const router = createRouter({
    routes,
    outlet,
    notFound: page('notFound'),
    beforeEach: guard,
  });

  // Re-evaluate guards when the user signs out on a protected page.
  bus.on('auth:changed', () => {
    const cur = router.current();
    if (cur && !currentUser() && PROTECTED.some((re) => re.test(cur.path))) router.navigate('/');
  });

  // Expose for debugging in the console (demo only).
  window.shoplite = { router, db, bus };

  router.start();
  prefetchPages(['catalog', 'product', 'cart', 'category']);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
