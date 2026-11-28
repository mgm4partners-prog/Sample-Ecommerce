/**
 * @file router.js — hash-based router with params, query parsing, guards and
 * async views.
 *
 * URLs look like `#/product/aurora-desk-lamp?color=red`. Paths are matched in
 * the order routes are declared; `:name` segments become `ctx.params.name`
 * and a trailing `*` segment matches the rest of the path (`ctx.params.rest`).
 */

import { bus } from './events.js';
import { parseQs } from './utils.js';
import { mount, h } from './dom.js';

const APP_NAME = 'ShopLite';

/**
 * Build an href for a path.
 * @param {string} path e.g. '/catalog?cat=x'
 * @returns {string} '#/catalog?cat=x'
 */
export function link(path) {
  const p = String(path || '/');
  return '#' + (p.startsWith('/') ? p : '/' + p);
}

/**
 * Compile a route pattern into a regex and key list.
 * @param {string} pattern
 * @returns {{ regex: RegExp, keys: string[] }}
 */
function compile(pattern) {
  const keys = [];
  if (pattern === '*') return { regex: /^.*$/, keys };
  const parts = pattern.split('/').filter(Boolean).map((seg) => {
    if (seg === '*') {
      keys.push('rest');
      return '(.*)';
    }
    if (seg.startsWith(':')) {
      const optional = seg.endsWith('?');
      keys.push(seg.slice(1, optional ? -1 : undefined));
      return optional ? '?([^/]*)' : '([^/]+)';
    }
    return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  const src = '^/' + parts.join('/') + '/?$';
  return { regex: new RegExp(src, 'i'), keys };
}

/**
 * Split the current location hash into path and query string.
 * @param {string} hash
 * @returns {{ path: string, search: string }}
 */
function parseHash(hash) {
  let raw = (hash || '').replace(/^#!?/, '');
  if (!raw.startsWith('/')) raw = '/' + raw;
  const qi = raw.indexOf('?');
  const path = qi >= 0 ? raw.slice(0, qi) : raw;
  const search = qi >= 0 ? raw.slice(qi + 1) : '';
  let decoded = path;
  try {
    decoded = decodeURI(path);
  } catch {
    /* keep raw */
  }
  return { path: decoded.replace(/\/+$/, '') || '/', search };
}

/**
 * Create a hash router.
 *
 * @param {Object} config
 * @param {Array<{path: string, view: (ctx: Object) => (HTMLElement|Promise<HTMLElement>), title?: string|((ctx: Object) => string)}>} config.routes
 * @param {HTMLElement} config.outlet Element whose content is replaced by each view.
 * @param {(ctx: Object) => (HTMLElement|Promise<HTMLElement>)} [config.notFound] View for unmatched paths.
 * @param {(ctx: Object, route: Object) => (boolean|string|void|Promise<boolean|string|void>)} [config.beforeEach]
 *   Guard: return `false` to cancel, a path string to redirect, anything else to continue.
 * @returns {{ start: () => void, navigate: (path: string, opts?: {replace?: boolean}) => void, current: () => Object|null, back: () => void, link: typeof link, refresh: () => Promise<void>, stop: () => void }}
 */
export function createRouter({ routes, outlet, notFound, beforeEach }) {
  const compiled = (routes || []).map((r) => ({ ...r, ...compile(r.path) }));
  let currentCtx = null;
  let token = 0;
  let started = false;
  let redirects = 0;

  /**
   * Find the route matching a path.
   * @param {string} path
   * @returns {{ route: Object, params: Object }|null}
   */
  function match(path) {
    for (const route of compiled) {
      const m = route.regex.exec(path);
      if (m) {
        const params = {};
        route.keys.forEach((k, i) => {
          const v = m[i + 1];
          try {
            params[k] = v === undefined ? undefined : decodeURIComponent(v);
          } catch {
            params[k] = v;
          }
        });
        return { route, params };
      }
    }
    return null;
  }

  /** Render an error view if a page throws. */
  function errorView(err) {
    console.error('[router] view failed:', err);
    return h('section', { class: 'u-container c-route-error', role: 'alert' },
      h('h1', null, 'Something went wrong'),
      h('p', { class: 'u-muted' }, 'This page failed to load. Please try again.'),
      h('p', null, h('a', { href: link('/'), class: 'c-btn c-btn--primary' }, 'Back to home')));
  }

  /** Resolve the current hash and render the view. */
  async function resolve() {
    const myToken = ++token;
    const { path, search } = parseHash(location.hash);
    const query = parseQs(search);
    const found = match(path);
    const ctx = { params: found ? found.params : {}, query, path, router: api };
    const route = found ? found.route : null;

    if (beforeEach) {
      let result;
      try {
        result = await beforeEach(ctx, route);
      } catch (err) {
        console.error('[router] beforeEach threw:', err);
      }
      if (myToken !== token) return;
      if (result === false) return;
      if (typeof result === 'string' && result !== path + (search ? '?' + search : '')) {
        if (++redirects > 10) {
          console.error('[router] redirect loop detected');
          redirects = 0;
          return;
        }
        navigate(result, { replace: true });
        return;
      }
    }
    redirects = 0;

    outlet.setAttribute('aria-busy', 'true');
    const titleBefore = document.title;
    let node;
    try {
      const view = route ? route.view : notFound;
      node = view ? await view(ctx) : h('p', null, 'Not found');
    } catch (err) {
      node = errorView(err);
    }
    if (myToken !== token) return; // a newer navigation superseded this one

    mount(outlet, node);
    outlet.removeAttribute('aria-busy');

    let title = route && route.title;
    if (typeof title === 'function') {
      try {
        title = title(ctx);
      } catch {
        title = '';
      }
    }
    if (!route && !title) title = 'Page not found';
    // Pages may set document.title themselves while rendering (e.g. with the
    // product name); only apply the route title if the view did not.
    if (document.title === titleBefore || !document.title) {
      document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
    }

    currentCtx = { path, params: ctx.params, query, route: route ? route.path : null };
    window.scrollTo(0, 0);
    // Move focus for screen-reader users without scrolling.
    if (!outlet.hasAttribute('tabindex')) outlet.setAttribute('tabindex', '-1');
    try {
      outlet.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
    bus.emit('route:changed', { path, params: ctx.params, query });
  }

  /**
   * Navigate to a path.
   * @param {string} path
   * @param {{replace?: boolean}} [opts]
   */
  function navigate(path, opts = {}) {
    const href = link(path);
    if (location.hash === href) {
      resolve();
      return;
    }
    if (opts.replace) {
      // Hash-only relative URL: resolves against the current document, so a
      // path like "//index.html" is never re-parsed as a protocol-relative URL.
      history.replaceState(history.state, '', href);
      resolve();
    } else {
      location.hash = href;
    }
  }

  const onHashChange = () => resolve();

  const api = {
    /** Begin listening and render the current location. */
    start() {
      if (started) return;
      started = true;
      window.addEventListener('hashchange', onHashChange);
      if (!location.hash || location.hash === '#') {
        history.replaceState(history.state, '', '#/');
      }
      resolve();
    },
    /** Stop listening for hash changes. */
    stop() {
      started = false;
      window.removeEventListener('hashchange', onHashChange);
    },
    navigate,
    /** @returns {{path: string, params: Object, query: Object, route: string|null}|null} */
    current() {
      return currentCtx;
    },
    /** Go back in history, or home if there is no history. */
    back() {
      if (history.length > 1) history.back();
      else navigate('/');
    },
    /** Re-render the current route. */
    refresh() {
      return resolve();
    },
    link,
  };
  return api;
}
