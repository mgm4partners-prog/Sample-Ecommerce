/**
 * Tests for js/core/router.js — hash router.
 *
 * Two layers of tests:
 *  1. Pure helpers. The contract only guarantees `link()`; if the module also
 *     exports common pure helpers (matchPath / parseQuery / ...) they are
 *     exercised too, otherwise those tests are skipped.
 *  2. Behaviour through `createRouter` with a detached outlet element. These
 *     manipulate `location.hash`, so they only run in the browser.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, env } from './framework.js';
import * as routerModule from '../js/core/router.js';
import { bus } from '../js/core/events.js';
import { waitFor } from './helpers.js';

const { createRouter } = routerModule;
const link = routerModule.link;
const matchPath = routerModule.matchPath || routerModule.matchRoute;
const parseQuery = routerModule.parseQuery || routerModule.parseQs;
const parseHash = routerModule.parseHash || routerModule.parseLocation;

/** Normalise various matchPath return shapes to a params object or null. */
function params(result) {
  if (!result) return null;
  if (result.params && typeof result.params === 'object') return result.params;
  return result;
}

/** parseQuery may or may not accept a leading '?'. */
function pq(str) {
  return parseQuery(str.startsWith('?') ? str.slice(1) : str);
}

describe('core/router', () => {
  it('exports createRouter', () => {
    expect(typeof createRouter).toBe('function');
  });

  describe('link()', () => {
    it.skipIf(typeof link !== 'function', 'link() not exported')('prefixes a path with #', () => {
      expect(link('/cart')).toBe('#/cart');
      expect(link('/product/abc')).toBe('#/product/abc');
      expect(link('/catalog?cat=x&page=2')).toBe('#/catalog?cat=x&page=2');
    });
  });

  describe.skipIf(typeof matchPath !== 'function', 'no pure matchPath helper exported')('matchPath()', () => {
    it('matches static paths', () => {
      expect(params(matchPath('/cart', '/cart'))).toEqual({});
    });
    it('extracts a named param', () => {
      expect(params(matchPath('/product/:id', '/product/abc-123'))).toEqual({ id: 'abc-123' });
    });
    it('extracts multiple params', () => {
      expect(params(matchPath('/account/orders/:id/:tab', '/account/orders/o1/items')))
        .toEqual({ id: 'o1', tab: 'items' });
    });
    it('decodes URI components in params', () => {
      expect(params(matchPath('/brand/:slug', '/brand/acme%20co')).slug).toBe('acme co');
    });
    it('returns null for non-matching paths', () => {
      expect(params(matchPath('/product/:id', '/category/x'))).toBe(null);
      expect(params(matchPath('/product/:id', '/product'))).toBe(null);
      expect(params(matchPath('/product/:id', '/product/a/b'))).toBe(null);
    });
    it('does not let a param match an empty segment', () => {
      expect(params(matchPath('/product/:id', '/product/'))).toBe(null);
    });
    it('root only matches root', () => {
      expect(params(matchPath('/', '/'))).toEqual({});
      expect(params(matchPath('/', '/cart'))).toBe(null);
    });
  });

  describe.skipIf(typeof parseQuery !== 'function', 'no pure parseQuery helper exported')('parseQuery()', () => {
    it('parses key/value pairs', () => {
      expect(pq('cat=x&page=2')).toEqual({ cat: 'x', page: '2' });
    });
    it('decodes values', () => {
      expect(pq('q=red%20shoes').q).toBe('red shoes');
    });
    it('returns {} for empty input', () => {
      expect(pq('')).toEqual({});
    });
  });

  describe.skipIf(typeof parseHash !== 'function', 'no pure parseHash helper exported')('parseHash()', () => {
    it('splits path and query', () => {
      const r = parseHash('#/catalog?cat=x&page=2');
      expect(r.path).toBe('/catalog');
      expect(r.query).toEqual({ cat: 'x', page: '2' });
    });
    it('defaults to /', () => {
      expect(parseHash('').path).toBe('/');
      expect(parseHash('#').path).toBe('/');
    });
  });

  // -------------------------------------------------------------------------
  // Integration through createRouter (browser only)
  // -------------------------------------------------------------------------
  describe.skipIf(!env.hasDom, 'requires a real DOM and location.hash')('createRouter()', () => {
    let router;
    let outlet;
    let calls;
    let savedHash;
    const events = [];
    let offRoute;

    const view = (name) => (ctx) => {
      calls.push({ name, ctx });
      const el = document.createElement('div');
      el.textContent = `${name}:${JSON.stringify(ctx.params)}`;
      return el;
    };

    const go = async (path) => {
      router.navigate(path);
      await waitFor(() => calls.length && calls[calls.length - 1].ctx.path === path.split('?')[0]);
      return calls[calls.length - 1];
    };

    beforeAll(async () => {
      savedHash = location.hash;
      outlet = document.createElement('main');
      offRoute = bus.on('route:changed', (p) => events.push(p));
      calls = [];
      location.hash = '#/__t/home';
      router = createRouter({
        outlet,
        routes: [
          { path: '/__t/home', view: view('home'), title: 'Test Home' },
          { path: '/__t/product/new', view: view('product-new') },
          { path: '/__t/product/:id', view: view('product'), title: (ctx) => `Product ${ctx.params.id}` },
          { path: '/__t/order/:id/item/:line', view: view('order-line') },
          {
            path: '/__t/async',
            view: async () => {
              await new Promise((r) => setTimeout(r, 20));
              calls.push({ name: 'async', ctx: { path: '/__t/async', params: {} } });
              const el = document.createElement('div');
              el.textContent = 'async-view';
              return el;
            }
          },
          { path: '/__t/search', view: view('search') }
        ],
        notFound: (ctx) => {
          calls.push({ name: 'notFound', ctx: ctx || {} });
          const el = document.createElement('div');
          el.textContent = 'not-found';
          return el;
        }
      });
      router.start();
      await waitFor(() => outlet.textContent.startsWith('home'));
    });

    afterAll(() => {
      if (offRoute) offRoute();
      history.replaceState(null, '', location.pathname + location.search + (savedHash || ''));
    });

    beforeEach(() => { events.length = 0; });

    it('renders the current route on start()', () => {
      expect(outlet.textContent).toBe('home:{}');
    });

    it('navigate() updates location.hash', async () => {
      await go('/__t/product/p_0001');
      expect(location.hash).toBe('#/__t/product/p_0001');
    });

    it('passes params to the view and renders into the outlet', async () => {
      const call = await go('/__t/product/abc');
      expect(call.name).toBe('product');
      expect(call.ctx.params).toEqual({ id: 'abc' });
      await waitFor(() => outlet.textContent === 'product:{"id":"abc"}');
    });

    it('prefers the first matching route (static before param)', async () => {
      const call = await go('/__t/product/new');
      expect(call.name).toBe('product-new');
    });

    it('extracts multiple params', async () => {
      const call = await go('/__t/order/o9/item/3');
      expect(call.ctx.params).toEqual({ id: 'o9', line: '3' });
    });

    it('parses the query string into ctx.query', async () => {
      const call = await go('/__t/search?q=red%20shoes&page=2');
      expect(call.ctx.query.q).toBe('red shoes');
      expect(call.ctx.query.page).toBe('2');
      expect(call.ctx.path).toBe('/__t/search');
    });

    it('provides an empty query object when there is none', async () => {
      const call = await go('/__t/home');
      expect(call.ctx.query).toEqual({});
    });

    it('awaits async views', async () => {
      router.navigate('/__t/async');
      await waitFor(() => outlet.textContent === 'async-view');
      expect(outlet.textContent).toBe('async-view');
    });

    it('renders notFound for unknown paths', async () => {
      router.navigate('/__t/definitely/not/here');
      await waitFor(() => outlet.textContent === 'not-found');
      expect(calls[calls.length - 1].name).toBe('notFound');
    });

    it('emits route:changed with path, params and query', async () => {
      await go('/__t/product/zz?ref=test');
      await waitFor(() => events.some((e) => e && e.path === '/__t/product/zz'));
      const evt = events.find((e) => e.path === '/__t/product/zz');
      expect(evt.params).toEqual({ id: 'zz' });
      expect(evt.query).toEqual({ ref: 'test' });
    });

    it('sets document.title from a string or function title', async () => {
      await go('/__t/home');
      await waitFor(() => document.title.includes('Test Home'));
      await go('/__t/product/xyz');
      await waitFor(() => document.title.includes('Product xyz'));
      expect(document.title).toContain('Product xyz');
    });

    it('current() reflects the active route', async () => {
      await go('/__t/product/cur');
      const cur = router.current();
      expect(JSON.stringify(cur)).toContain('/__t/product/cur');
    });

    it('back() returns to the previous route', async () => {
      await go('/__t/product/first');
      await go('/__t/product/second');
      router.back();
      await waitFor(() => outlet.textContent === 'product:{"id":"first"}');
      expect(location.hash).toBe('#/__t/product/first');
    });

    it('replaces outlet content instead of appending', async () => {
      await go('/__t/product/one');
      await go('/__t/product/two');
      await waitFor(() => outlet.textContent === 'product:{"id":"two"}');
      expect(outlet.children.length).toBe(1);
    });
  });
});
