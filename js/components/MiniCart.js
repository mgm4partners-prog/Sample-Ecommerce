/**
 * Slide-in cart drawer.
 *
 * Mount once in the app shell. It opens when the bus emits `minicart:open`
 * (the Header cart button does this) and toggles on `minicart:toggle`. While
 * mounted, it re-renders on `cart:changed`.
 *
 * @module components/MiniCart
 */
import { h, icon } from '../core/dom.js';
import { bus } from '../core/events.js';
import { money } from '../core/format.js';
import * as cart from '../services/cart.js';
import * as settings from '../services/settings.js';
import { ProductImage } from './ProductImage.js';
import { QuantityStepper } from './QuantityStepper.js';
import { EmptyState } from './EmptyState.js';
import { Spinner } from './Spinner.js';
import { listen } from './lifecycle.js';
import { trapFocus, lockScroll, announce } from './a11y.js';

/** Bus events understood by the drawer (non-standard, UI-only). */
export const MINICART_OPEN = 'minicart:open';
export const MINICART_CLOSE = 'minicart:close';
export const MINICART_TOGGLE = 'minicart:toggle';

/**
 * Open the mini cart if one is mounted; otherwise navigate to the cart page.
 */
export function openMiniCart() {
  if (document.querySelector('.c-minicart')) bus.emit(MINICART_OPEN);
  else location.hash = '/cart';
}

/**
 * Free-shipping progress bar.
 * @param {number} subtotal  Cents.
 */
function freeShippingBar(subtotal) {
  let threshold = null;
  try {
    threshold = settings.getSettings()?.freeShippingThreshold ?? null;
  } catch { /* settings unavailable */ }
  if (!threshold) return null;
  const remaining = Math.max(0, threshold - subtotal);
  const pct = Math.min(100, Math.round((subtotal / threshold) * 100));
  const bar = h('div', {
    class: 'c-minicart__progress-bar',
    role: 'progressbar',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': String(pct),
    'aria-label': 'Progress to free shipping',
  }, h('span', { class: 'c-minicart__progress-fill' }));
  bar.firstChild.style.width = `${pct}%`;
  return h('div', { class: `c-minicart__progress${remaining === 0 ? ' is-complete' : ''}` },
    h('p', { class: 'c-minicart__progress-text' },
      icon('truck', 16),
      remaining === 0
        ? h('span', {}, 'You’ve unlocked ', h('strong', {}, 'free shipping'), '!')
        : h('span', {}, 'Add ', h('strong', {}, money(remaining)), ' more for free shipping')),
    bar);
}

/**
 * Render one cart line.
 * @param {Object} line  From cart.getCartDetails().lines
 */
function lineItem(line) {
  const p = line.product;
  const href = `#/product/${encodeURIComponent(p.slug || p.id)}`;
  const opts = [line.color && `Color: ${line.color}`, line.size && `Size: ${line.size}`].filter(Boolean).join(' · ');
  const issue = line.issue === 'out_of_stock' ? 'Out of stock'
    : line.issue === 'insufficient_stock' ? `Only ${line.available} available`
      : line.issue === 'unavailable' ? 'No longer available' : null;

  return h('li', { class: `c-minicart__line${issue ? ' has-issue' : ''}`, dataset: { key: line.key } },
    h('a', { href, class: 'c-minicart__thumb', tabindex: '-1', 'aria-hidden': 'true' },
      ProductImage({ product: p, size: 'sm', showLabel: false, decorative: true })),
    h('div', { class: 'c-minicart__info' },
      h('a', { href, class: 'c-minicart__name' }, p.name),
      opts ? h('p', { class: 'c-minicart__opts' }, opts) : null,
      issue ? h('p', { class: 'c-minicart__issue' }, icon('warning', 14), ` ${issue}`) : null,
      h('div', { class: 'c-minicart__row' },
        QuantityStepper({
          value: line.qty,
          min: 1,
          max: Math.max(1, Math.min(99, line.available || 99)),
          size: 'sm',
          label: `Quantity for ${p.name}`,
          onChange: (q) => cart.updateQty(line.key, q),
        }),
        h('span', { class: 'c-minicart__total' }, money(line.lineTotal)))),
    h('button', {
      type: 'button',
      class: 'c-minicart__remove',
      'aria-label': `Remove ${p.name} from cart`,
      onClick: () => {
        cart.removeFromCart(line.key);
        announce(`${p.name} removed from cart`);
      },
    }, icon('trash', 16)));
}

/**
 * Cart drawer component.
 * @param {Object} [props]
 * @param {boolean} [props.autoOpen=false]  Open automatically when an item is added.
 * @returns {HTMLElement} `.c-minicart` root (overlay + panel), hidden until opened.
 */
export function MiniCart({ autoOpen = false } = {}) {
  let isOpen = false;
  let releaseTrap = () => {};
  let unlock = () => {};
  let returnFocus = null;
  let renderSeq = 0;

  const titleId = 'c-minicart-title';
  const count = h('span', { class: 'c-minicart__count' });
  const body = h('div', { class: 'c-minicart__body' });
  const footer = h('footer', { class: 'c-minicart__footer' });
  const closeBtn = h('button', { type: 'button', class: 'c-minicart__close', 'aria-label': 'Close cart', onClick: () => close() }, icon('close', 20));

  const panel = h('aside', {
    class: 'c-minicart__panel',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': titleId,
    tabindex: '-1',
  },
  h('header', { class: 'c-minicart__header' },
    h('h2', { class: 'c-minicart__title', id: titleId }, icon('cart', 20), ' Your cart ', count),
    closeBtn),
  body, footer);

  const overlay = h('div', { class: 'c-minicart__overlay', onClick: () => close() });
  const root = h('div', { class: 'c-minicart', hidden: true }, overlay, panel);

  /** Fetch details and render. */
  async function render() {
    const id = ++renderSeq;
    if (!body.children.length) body.replaceChildren(Spinner({ center: true, label: 'Loading cart' }));
    let d;
    try {
      d = await cart.getCartDetails();
    } catch (err) {
      console.error('[MiniCart]', err);
      body.replaceChildren(h('p', { class: 'c-minicart__error' }, 'Could not load your cart.'));
      return;
    }
    if (id !== renderSeq) return; // a newer render started

    count.textContent = d.itemCount ? `(${d.itemCount})` : '';
    if (!d.lines.length) {
      body.replaceChildren(EmptyState({
        icon: 'cart',
        title: 'Your cart is empty',
        text: 'Discover something you’ll love.',
        compact: true,
        action: { label: 'Start shopping', href: '#/catalog', onClick: () => close() },
      }));
      footer.replaceChildren();
      footer.hidden = true;
      return;
    }

    // Preserve focus on the stepper input being edited across re-renders.
    const active = document.activeElement;
    const activeLine = active?.closest?.('.c-minicart__line');
    const activeKey = activeLine?.dataset.key;
    const activeIdx = activeLine ? [...activeLine.querySelectorAll('a, button, input')].indexOf(active) : -1;

    body.replaceChildren(freeShippingBar(d.subtotal) || '', h('ul', { class: 'c-minicart__lines' }, d.lines.map(lineItem)));

    if (activeKey) {
      const line = body.querySelector(`[data-key="${CSS.escape(activeKey)}"]`);
      const controls = line ? [...line.querySelectorAll('a, button, input')] : [];
      const again = controls[activeIdx];
      (again && !again.disabled ? again : panel).focus();
    }

    footer.hidden = false;
    footer.replaceChildren(
      h('dl', { class: 'c-minicart__summary' },
        h('div', {}, h('dt', {}, 'Subtotal'), h('dd', {}, money(d.subtotal))),
        d.discount ? h('div', { class: 'is-discount' }, h('dt', {}, `Discount${d.coupon?.code ? ` (${d.coupon.code})` : ''}`), h('dd', {}, `−${money(d.discount)}`)) : null),
      h('p', { class: 'c-minicart__note' }, 'Shipping and taxes calculated at checkout.'),
      h('div', { class: 'c-minicart__actions' },
        h('a', { href: '#/cart', class: 'c-button c-button--secondary c-button--md c-button--block', onClick: () => close() }, 'View cart'),
        h('a', { href: '#/checkout', class: 'c-button c-button--primary c-button--md c-button--block', onClick: () => close() }, 'Checkout')));
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  }

  /** Open the drawer. */
  function open() {
    if (isOpen) return;
    isOpen = true;
    returnFocus = document.activeElement;
    root.hidden = false;
    render();
    unlock = lockScroll();
    releaseTrap = trapFocus(panel);
    root.addEventListener('keydown', onKey);
    requestAnimationFrame(() => {
      root.classList.add('is-open');
      closeBtn.focus();
    });
  }

  /** Close the drawer and restore focus. */
  function close() {
    if (!isOpen) return;
    isOpen = false;
    root.classList.remove('is-open');
    releaseTrap();
    unlock();
    root.removeEventListener('keydown', onKey);
    setTimeout(() => { if (!isOpen) root.hidden = true; }, 260);
    if (returnFocus && returnFocus.isConnected) returnFocus.focus();
  }

  listen(root, MINICART_OPEN, open);
  listen(root, MINICART_CLOSE, close);
  listen(root, MINICART_TOGGLE, () => (isOpen ? close() : open()));
  listen(root, 'cart:changed', (payload) => {
    if (isOpen) render();
    else if (autoOpen && payload?.reason === 'add') open();
  });
  // Close on navigation (links inside the drawer, browser back, etc.).
  listen(root, 'route:changed', () => close());

  root.open = open;
  root.close = close;
  return root;
}
