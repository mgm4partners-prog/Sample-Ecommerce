/**
 * Shared helpers for storefront pages (js/pages/*).
 *
 * This module is NOT a route. It holds small building blocks that several
 * pages need (titles, URL/query helpers, auth guards, form fields, product
 * rails, loading/error blocks) so that each page file can focus on its own
 * feature set. Everything here builds DOM via `h()` — never innerHTML.
 */
import { h, icon } from '../core/dom.js';
import { bus } from '../core/events.js';
import { money } from '../core/format.js';
import { currentUser } from '../services/auth.js';
import { getProduct } from '../services/catalog.js';
import { ProductCard } from '../components/ProductCard.js';
import { Skeleton } from '../components/Skeleton.js';
import { EmptyState } from '../components/EmptyState.js';
import { Button } from '../components/Button.js';
import { Breadcrumbs } from '../components/Breadcrumbs.js';

/** Store name used in document titles. */
export const APP_NAME = 'ShopLite';

/**
 * Set the document title as "<title> — ShopLite".
 * @param {string} [title]
 */
export function setTitle(title) {
  document.title = title ? `${title} — ${APP_NAME}` : `${APP_NAME} — Everyday goods, delivered`;
}

/**
 * Build a hash href for a router path.
 * @param {string} path e.g. '/product/foo'
 * @returns {string} e.g. '#/product/foo'
 */
export function href(path) {
  return '#' + path;
}

/**
 * Navigate to a router path.
 * @param {string} path
 * @param {{replace?: boolean}} [opts] replace = do not create a history entry
 */
export function go(path, { replace = false } = {}) {
  const target = '#' + path;
  if (replace) location.replace(target);
  else location.hash = target;
}

/**
 * Serialise a query object, omitting empty values (null, undefined, '', [] and false).
 * Arrays are joined by commas.
 * @param {object} query
 * @returns {string} 'a=1&b=x' (no leading '?')
 */
export function toQueryString(query) {
  const parts = [];
  for (const [key, raw] of Object.entries(query || {})) {
    if (raw === null || raw === undefined || raw === '' || raw === false) continue;
    const value = Array.isArray(raw) ? raw.join(',') : String(raw);
    if (!value) continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  }
  return parts.join('&');
}

/**
 * Build a router path with a query string.
 * @param {string} path
 * @param {object} query
 */
export function withQuery(path, query) {
  const q = toQueryString(query);
  return q ? `${path}?${q}` : path;
}

/**
 * Push a new URL into history WITHOUT triggering the router (no hashchange).
 * Used by listing pages that re-render in place; the back button then fires
 * hashchange and the router re-renders the page from the URL query.
 * @param {string} path router path incl. query
 * @param {{replace?: boolean}} [opts]
 */
export function pushPath(path, { replace = false } = {}) {
  const url = '#' + path;
  if (location.hash === url) return;
  try {
    if (replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
  } catch {
    // Fallback for exotic environments: a regular hash change.
    location.hash = url;
  }
}

/** Split a comma list query param into a clean array. */
export function listParam(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (!value) return [];
  return String(value).split(',').map((s) => s.trim()).filter(Boolean);
}

/** Parse a positive int query param with a fallback. */
export function intParam(value, fallback) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Subscribe to a bus event for as long as `root` stays in the document.
 * The subscription is dropped lazily on the first event after the page was
 * replaced, plus eagerly on the next route change.
 * @param {HTMLElement} root
 * @param {string} evt
 * @param {Function} fn
 */
export function listenWhileMounted(root, evt, fn) {
  let off = null;
  let mountedOnce = false;
  const handler = (payload) => {
    if (root.isConnected) mountedOnce = true;
    else if (mountedOnce) { cleanup(); return; }
    fn(payload);
  };
  const cleanup = () => { if (off) { off(); off = null; } offRoute && offRoute(); };
  off = bus.on(evt, handler);
  // A route change after we were mounted means this page is going away.
  const offRoute = bus.on('route:changed', () => {
    // Defer: the router may emit before swapping the outlet.
    setTimeout(() => {
      if (root.isConnected) mountedOnce = true;
      else if (mountedOnce) cleanup();
    }, 0);
  });
  return cleanup;
}

/**
 * Guard for pages that need a signed-in user. Returns null when OK, otherwise
 * redirects to the login page (keeping a `next` param) and returns a small
 * placeholder element for the router to mount meanwhile.
 * @param {{path: string, query?: object}} ctx
 * @returns {HTMLElement|null}
 */
export function requireAuth(ctx) {
  if (currentUser()) return null;
  const next = withQuery(ctx.path || '/', ctx.query || {});
  go(withQuery('/login', { next }), { replace: true });
  return h('section', { class: 'p-redirect u-container' },
    h('p', { class: 'u-muted' }, 'Redirecting to sign in…'));
}

/**
 * Standard page header: breadcrumbs, title, optional subtitle and actions.
 * @param {{title: string, subtitle?: string|Node, crumbs?: Array<{label:string, href?:string}>, actions?: Node[]}} opts
 */
export function pageHeader({ title, subtitle, crumbs, actions }) {
  return h('header', { class: 'p-head' },
    crumbs && crumbs.length ? Breadcrumbs({ items: [{ label: 'Home', href: '#/' }, ...crumbs] }) : null,
    h('div', { class: 'p-head__row' },
      h('div', { class: 'p-head__text' },
        h('h1', { class: 'p-head__title' }, title),
        subtitle ? h('p', { class: 'p-head__subtitle' }, subtitle) : null),
      actions && actions.length ? h('div', { class: 'p-head__actions' }, ...actions) : null));
}

/** Product detail href. */
export function productHref(p) {
  return href('/product/' + encodeURIComponent(p.slug || p.id));
}

/**
 * Horizontal product rail with a heading and optional "view all" link.
 * @param {{title: string, products: object[], viewAll?: string, id?: string, emptyText?: string}} opts
 */
export function productRail({ title, products, viewAll, id, emptyText }) {
  const list = products || [];
  return h('section', { class: 'p-rail', id: id || null },
    h('div', { class: 'p-rail__head' },
      h('h2', { class: 'p-rail__title' }, title),
      viewAll ? h('a', { class: 'p-rail__more', href: viewAll }, 'View all', icon('chevronRight', 16)) : null),
    list.length
      ? h('div', { class: 'p-rail__track', role: 'list' },
        list.map((product) => h('div', { class: 'p-rail__item', role: 'listitem' },
          ProductCard({ product, variant: 'grid' }))))
      : h('p', { class: 'u-muted p-rail__empty' }, emptyText || 'Nothing to show yet.'));
}

/** A skeleton placeholder rail used while a rail's data is loading. */
export function railSkeleton(title, n = 4) {
  return h('section', { class: 'p-rail p-rail--loading', 'aria-busy': 'true' },
    h('div', { class: 'p-rail__head' }, h('h2', { class: 'p-rail__title' }, title)),
    h('div', { class: 'p-rail__track' },
      Array.from({ length: n }, () => h('div', { class: 'p-rail__item' }, cardSkeleton()))));
}

/** Product-card shaped skeleton. */
export function cardSkeleton() {
  return h('div', { class: 'p-skel-card', 'aria-hidden': 'true' },
    h('div', { class: 'p-skel-card__img' }),
    Skeleton({ lines: 3 }));
}

/** Grid of card skeletons. */
export function skeletonGrid(n = 8, variant = 'grid') {
  return h('div', { class: `p-skel-grid p-skel-grid--${variant}`, 'aria-busy': 'true', 'aria-label': 'Loading products' },
    Array.from({ length: n }, () => cardSkeleton()));
}

/**
 * Lazily fill a slot: render `placeholder` now, then replace it with the
 * resolved result of `loader()`; on failure show an error block with retry.
 * @param {Node} placeholder
 * @param {() => Promise<Node>} loader
 * @returns {HTMLElement}
 */
export function asyncSlot(placeholder, loader) {
  const slot = h('div', { class: 'p-slot' }, placeholder);
  const run = async () => {
    try {
      const node = await loader();
      slot.replaceChildren(...(node ? [node] : []));
    } catch (err) {
      console.error(err);
      slot.replaceChildren(errorBlock(err, () => { slot.replaceChildren(placeholder); run(); }));
    }
  };
  run();
  return slot;
}

/**
 * Inline error box with optional retry.
 * @param {Error|string} err
 * @param {Function} [retry]
 */
export function errorBlock(err, retry) {
  const msg = typeof err === 'string' ? err : (err && err.message) || 'Something went wrong.';
  return h('div', { class: 'p-error', role: 'alert' },
    icon('warning', 22),
    h('div', { class: 'p-error__body' },
      h('strong', null, 'We could not load this section.'),
      h('p', { class: 'u-small u-muted' }, msg)),
    retry ? Button({ text: 'Try again', variant: 'secondary', icon: 'refresh', onClick: retry }) : null);
}

/** Small centred loading indicator (text + animated bar). */
export function loadingBlock(text = 'Loading…') {
  return h('div', { class: 'p-loading', role: 'status' },
    h('span', { class: 'p-loading__bar' }), h('span', { class: 'u-muted' }, text));
}

/**
 * Empty state with optional link-style action.
 * @param {{icon?: string, title: string, text?: string, actionText?: string, actionHref?: string, onAction?: Function}} o
 */
export function empty({ icon: iconName = 'box', title, text, actionText, actionHref, onAction }) {
  let action = null;
  if (actionText) {
    action = Button({
      text: actionText,
      variant: 'primary',
      onClick: onAction || (() => { if (actionHref) location.hash = actionHref.replace(/^#/, ''); }),
    });
  }
  return h('div', { class: 'p-empty' }, EmptyState({ icon: iconName, title, text, action }));
}

/**
 * Text-ish form field with its own label, hint and error slot.
 * Returns the wrapper plus handles for reading/setting value and errors.
 * @param {{label: string, name: string, type?: string, value?: string, placeholder?: string,
 *          autocomplete?: string, hint?: string, required?: boolean, options?: Array<{value:string,label:string}>,
 *          rows?: number, inputmode?: string, maxlength?: number}} o
 */
export function field(o) {
  const id = `f-${o.name}-${Math.random().toString(36).slice(2, 7)}`;
  const errId = id + '-err';
  let input;
  if (o.type === 'select') {
    input = h('select', { id, name: o.name, class: 'p-field__control', 'aria-describedby': errId },
      (o.options || []).map((opt) => h('option', { value: opt.value, selected: String(opt.value) === String(o.value ?? '') }, opt.label)));
  } else if (o.type === 'textarea') {
    input = h('textarea', {
      id, name: o.name, class: 'p-field__control', rows: o.rows || 5,
      placeholder: o.placeholder || null, maxlength: o.maxlength || null, 'aria-describedby': errId,
    });
    input.value = o.value || '';
  } else if (o.type === 'checkbox') {
    input = h('input', { id, name: o.name, type: 'checkbox', class: 'p-field__check', checked: !!o.value });
  } else {
    input = h('input', {
      id, name: o.name, type: o.type || 'text', class: 'p-field__control',
      placeholder: o.placeholder || null, autocomplete: o.autocomplete || null,
      inputmode: o.inputmode || null, maxlength: o.maxlength || null, 'aria-describedby': errId,
    });
    input.value = o.value ?? '';
  }
  const error = h('p', { class: 'p-field__error', id: errId, 'aria-live': 'polite' });
  const wrap = o.type === 'checkbox'
    ? h('div', { class: 'p-field p-field--check' },
      h('label', { for: id, class: 'p-field__checklabel' }, input, h('span', null, o.label)), error)
    : h('div', { class: 'p-field' },
      h('label', { for: id, class: 'p-field__label' }, o.label, o.required ? h('span', { class: 'p-field__req', 'aria-hidden': 'true' }, ' *') : null),
      input,
      o.hint ? h('p', { class: 'p-field__hint' }, o.hint) : null,
      error);
  return {
    el: wrap,
    input,
    name: o.name,
    get value() { return o.type === 'checkbox' ? input.checked : input.value.trim(); },
    set value(v) { if (o.type === 'checkbox') input.checked = !!v; else input.value = v ?? ''; },
    setError(msg) {
      error.textContent = msg || '';
      wrap.classList.toggle('is-invalid', !!msg);
      if (msg) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    },
  };
}

/**
 * Read values from a set of field() handles.
 * @param {Array<ReturnType<typeof field>>} fields
 */
export function readFields(fields) {
  const out = {};
  for (const f of fields) out[f.name] = f.value;
  return out;
}

/**
 * Apply a validate() result to field handles; focuses the first invalid field.
 * @returns {boolean} valid
 */
export function showErrors(fields, errors) {
  let first = null;
  for (const f of fields) {
    const msg = errors[f.name] || '';
    f.setError(msg);
    if (msg && !first) first = f;
  }
  if (first) first.input.focus();
  return !first;
}

/** Form-level alert box (hidden when empty). */
export function formAlert() {
  const el = h('div', { class: 'p-alert', role: 'alert', hidden: true });
  return {
    el,
    show(msg, tone = 'danger') {
      el.className = `p-alert p-alert--${tone}`;
      el.textContent = msg;
      el.hidden = !msg;
    },
    hide() { el.hidden = true; el.textContent = ''; },
  };
}

/**
 * Toggle a busy state on a submit button.
 * @param {HTMLButtonElement} btn
 * @param {boolean} busy
 * @param {string} [busyText]
 */
export function setBusy(btn, busy, busyText = 'Please wait…') {
  if (!btn) return;
  if (busy) {
    btn.dataset.label = btn.textContent;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = busyText;
  } else {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
    if (btn.dataset.label) btn.textContent = btn.dataset.label;
  }
}

/** Human label for a product colour which may be a string or {name, hex}. */
export function colorName(c) {
  return typeof c === 'string' ? c : (c && (c.name || c.label)) || '';
}

/** Address object → array of display lines (tolerant of field naming). */
export function addressLines(a) {
  if (!a) return [];
  const cityLine = [a.city, a.region || a.state, a.postalCode || a.zip].filter(Boolean).join(', ');
  return [
    a.name || a.fullName,
    a.line1 || a.street || a.address1,
    a.line2 || a.address2,
    cityLine,
    a.country,
    a.phone,
  ].filter(Boolean);
}

/** Render an address as an <address> element. */
export function addressBlock(a) {
  return h('address', { class: 'p-address' }, addressLines(a).map((line) => h('span', null, line)));
}

/**
 * Resolve a list of product ids (or products) into product objects,
 * silently skipping ids that no longer exist.
 * @param {Array<string|object>} list
 */
export async function resolveProducts(list) {
  const out = await Promise.all((list || []).map(async (x) => {
    if (x && typeof x === 'object') {
      if (x.name && x.price !== undefined) return x;
      const id = x.productId || x.id;
      return id ? getProduct(id).catch(() => null) : null;
    }
    return getProduct(x).catch(() => null);
  }));
  return out.filter(Boolean);
}

/** Inline money with optional strike-through compare price. */
export function moneyPair(price, compareAt) {
  return h('span', { class: 'p-money' },
    h('span', { class: 'p-money__now' }, money(price)),
    compareAt && compareAt > price ? h('s', { class: 'p-money__was' }, money(compareAt)) : null);
}

/** Order status → Badge tone. */
export function statusTone(status) {
  return ({
    pending: 'warning', paid: 'info', processing: 'info', shipped: 'primary',
    delivered: 'success', cancelled: 'danger', refunded: 'muted',
  })[status] || 'muted';
}

/** Normalise a service list result that may be an array or {items}. */
export function itemsOf(res) {
  if (Array.isArray(res)) return res;
  if (res && Array.isArray(res.items)) return res.items;
  return [];
}

/** Return the product's discount ratio (0..1) or 0. */
export function discountRatio(p) {
  if (!p || !p.compareAtPrice || p.compareAtPrice <= p.price) return 0;
  return (p.compareAtPrice - p.price) / p.compareAtPrice;
}
