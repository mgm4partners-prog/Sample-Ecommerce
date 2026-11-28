/**
 * /cart — shopping cart.
 *
 * - editable lines (QuantityStepper, remove, save-for-later → wishlist)
 * - coupon form with inline feedback + remove applied coupon
 * - shipping method choice (radio cards) with free-shipping progress meter
 * - totals summary and checkout CTA
 * - "saved for later" (wishlist) list with move-to-cart
 * - empty state with recently viewed suggestions
 * Re-renders whenever `cart:changed` / `wishlist:changed` fire.
 */
import { h, icon } from '../core/dom.js';
import { money, pluralize } from '../core/format.js';
import {
  getCartDetails, updateQty, removeFromCart, clearCart, applyCoupon, removeCoupon, setShippingMethod, addToCart,
} from '../services/cart.js';
import { getWishlist, toggleWishlist } from '../services/wishlist.js';
import { getRecentlyViewed } from '../services/recently.js';
import { toast } from '../services/notifications.js';
import { shippingMethods } from '../data/shipping.js';
import { QuantityStepper } from '../components/QuantityStepper.js';
import { ProductImage } from '../components/ProductImage.js';
import { openModal } from '../components/Modal.js';
import {
  setTitle, pageHeader, productHref, resolveProducts, listenWhileMounted, empty, errorBlock,
  productRail, colorName, asyncSlot, railSkeleton, loadingBlock,
} from './shared.js';

const MAX_QTY = 10;

/** Delivery window text, e.g. "3–5 business days". */
export function etaText(m) {
  if (!m || !m.etaDays) return '';
  const [a, b] = m.etaDays;
  return a === b ? `${a} business ${pluralize(a, 'day')}` : `${a}–${b} business days`;
}

/** Effective price of a shipping method for a subtotal (respecting freeOver). */
export function shippingPrice(m, subtotal) {
  if (!m) return 0;
  return m.freeOver != null && subtotal >= m.freeOver ? 0 : m.priceCents;
}

/** Summary rows shared with checkout. */
export function totalsTable(d) {
  const couponLabel = d.coupon ? (typeof d.coupon === 'string' ? d.coupon : d.coupon.code) : null;
  return h('dl', { class: 'p-totals' },
    h('div', { class: 'p-totals__row' }, h('dt', null, `Subtotal (${d.itemCount} ${pluralize(d.itemCount, 'item')})`), h('dd', null, money(d.subtotal))),
    d.discount ? h('div', { class: 'p-totals__row p-totals__row--discount' },
      h('dt', null, 'Discount', couponLabel ? h('span', { class: 'p-totals__code' }, couponLabel) : null),
      h('dd', null, '−' + money(d.discount))) : null,
    h('div', { class: 'p-totals__row' }, h('dt', null, 'Shipping'), h('dd', null, d.shipping ? money(d.shipping) : 'Free')),
    h('div', { class: 'p-totals__row' }, h('dt', null, 'Estimated tax'), h('dd', null, money(d.tax))),
    h('div', { class: 'p-totals__row p-totals__row--total' }, h('dt', null, 'Total'), h('dd', null, money(d.total))));
}

/** Free-shipping progress meter for the selected method. */
function freeShippingMeter(details) {
  const m = (shippingMethods || []).find((x) => x.id === details.shippingMethodId)
    || (shippingMethods || []).find((x) => x.freeOver != null);
  if (!m || m.freeOver == null) return null;
  const remaining = m.freeOver - details.subtotal;
  const ratio = Math.min(1, details.subtotal / m.freeOver);
  return h('div', { class: 'p-cart__meter' },
    h('p', { class: 'u-small' }, icon('truck', 16), remaining > 0
      ? h('span', null, 'Add ', h('strong', null, money(remaining)), ` more for free ${m.name.toLowerCase()}.`)
      : h('span', null, h('strong', null, 'You’ve unlocked free shipping!'))),
    h('div', { class: 'p-meter', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(ratio * 100)) },
      h('span', { class: 'p-meter__fill', style: { width: `${ratio * 100}%` } })));
}

/**
 * One cart line row.
 * @param {object} line {key, product, qty, color, size, lineTotal}
 */
function lineRow(line) {
  const p = line.product || {};
  const max = Math.max(1, Math.min(MAX_QTY, p.stock || MAX_QTY));
  const opts = [line.color ? `Color: ${colorName(line.color)}` : null, line.size ? `Size: ${line.size}` : null].filter(Boolean);
  const lowStock = p.stock > 0 && p.stock < line.qty;
  return h('li', { class: 'p-cart__line', dataset: { key: line.key } },
    h('a', { class: 'p-cart__thumb', href: productHref(p), tabindex: '-1', 'aria-hidden': 'true' }, ProductImage({ product: p, index: 0, size: 'sm' })),
    h('div', { class: 'p-cart__line-info' },
      h('a', { class: 'p-cart__line-name', href: productHref(p) }, p.name),
      opts.length ? h('p', { class: 'p-cart__line-opts u-small u-muted' }, opts.join(' · ')) : null,
      h('p', { class: 'p-cart__line-unit u-small' }, `${money(p.price)} each`),
      !(p.stock > 0) ? h('p', { class: 'p-cart__warn u-small' }, icon('warning', 14), 'Out of stock — remove to continue') : null,
      lowStock ? h('p', { class: 'p-cart__warn u-small' }, icon('warning', 14), `Only ${p.stock} available`) : null,
      h('div', { class: 'p-cart__line-links' },
        h('button', {
          type: 'button', class: 'p-link',
          onClick: () => {
            const saved = toggleWishlist(p.id);
            if (!saved) toggleWishlist(p.id); // already in wishlist → keep it there
            removeFromCart(line.key);
            toast(`${p.name} saved for later`, 'info');
          },
        }, icon('heart', 14), 'Save for later'),
        h('button', {
          type: 'button', class: 'p-link p-link--danger',
          onClick: () => {
            removeFromCart(line.key);
            toast(`${p.name} removed`, 'info');
          },
        }, icon('trash', 14), 'Remove'))),
    h('div', { class: 'p-cart__line-qty' },
      QuantityStepper({ value: line.qty, min: 1, max, onChange: (q) => updateQty(line.key, q) })),
    h('div', { class: 'p-cart__line-total' }, money(line.lineTotal)));
}

/** Coupon form + applied coupon pill. */
function couponBox(details) {
  const applied = details.coupon ? (typeof details.coupon === 'string' ? details.coupon : details.coupon.code) : null;
  if (applied) {
    const desc = typeof details.coupon === 'object' ? details.coupon.description : '';
    return h('div', { class: 'p-coupon p-coupon--applied' },
      icon('tag', 18),
      h('div', null, h('strong', null, applied), desc ? h('p', { class: 'u-small u-muted' }, desc) : null),
      h('button', {
        type: 'button', class: 'p-link p-link--danger',
        onClick: () => { removeCoupon(); toast('Coupon removed', 'info'); },
      }, 'Remove'));
  }
  const input = h('input', { class: 'p-coupon__input', name: 'coupon', placeholder: 'Coupon code', 'aria-label': 'Coupon code', autocomplete: 'off' });
  const msg = h('p', { class: 'p-coupon__msg u-small', 'aria-live': 'polite' });
  const btn = h('button', { type: 'submit', class: 'p-coupon__btn' }, 'Apply');
  return h('form', {
    class: 'p-coupon',
    onSubmit: async (e) => {
      e.preventDefault();
      const code = input.value.trim().toUpperCase();
      if (!code) { msg.textContent = 'Enter a code first.'; msg.className = 'p-coupon__msg u-small is-error'; return; }
      btn.disabled = true;
      try {
        const res = await applyCoupon(code);
        if (res && res.ok) toast(res.message || `Coupon ${code} applied`, 'success');
        else { msg.textContent = (res && res.message) || 'That code is not valid.'; msg.className = 'p-coupon__msg u-small is-error'; }
      } catch (err) {
        msg.textContent = err.message || 'Could not apply coupon.';
        msg.className = 'p-coupon__msg u-small is-error';
      } finally {
        btn.disabled = false;
      }
    },
  },
    h('label', { class: 'p-coupon__label u-small u-bold' }, 'Have a coupon?'),
    h('div', { class: 'p-coupon__row' }, input, btn),
    msg);
}

/** Shipping method radio cards. */
function shippingChooser(details) {
  return h('fieldset', { class: 'p-shipopts' },
    h('legend', { class: 'p-shipopts__legend u-bold u-small' }, 'Shipping method'),
    (shippingMethods || []).map((m) => {
      const price = shippingPrice(m, details.subtotal);
      return h('label', { class: `p-shipopt ${details.shippingMethodId === m.id ? 'is-selected' : ''}` },
        h('input', {
          type: 'radio', name: 'shipping', value: m.id, checked: details.shippingMethodId === m.id,
          onChange: () => setShippingMethod(m.id),
        }),
        h('span', { class: 'p-shipopt__body' },
          h('span', { class: 'p-shipopt__name' }, m.name),
          h('span', { class: 'p-shipopt__eta u-small u-muted' }, etaText(m))),
        h('span', { class: 'p-shipopt__price' }, price ? money(price) : 'Free'));
    }));
}

/** "Saved for later" list sourced from the wishlist. */
async function savedForLater() {
  const items = await resolveProducts(getWishlist() || []);
  if (!items.length) return h('span');
  return h('section', { class: 'p-cart__saved' },
    h('h2', { class: 'p-rail__title' }, `Saved for later (${items.length})`),
    h('ul', { class: 'p-cart__saved-list' }, items.map((p) => h('li', { class: 'p-cart__saved-item' },
      h('a', { class: 'p-cart__thumb', href: productHref(p) }, ProductImage({ product: p, index: 0, size: 'sm' })),
      h('div', { class: 'p-cart__saved-info' },
        h('a', { href: productHref(p), class: 'p-cart__line-name' }, p.name),
        h('span', { class: 'u-small' }, money(p.price)),
        !(p.stock > 0) ? h('span', { class: 'u-small p-cart__warn' }, 'Out of stock') : null),
      h('div', { class: 'p-cart__saved-actions' },
        h('button', {
          type: 'button', class: 'p-btn-sm', disabled: !(p.stock > 0),
          onClick: async () => {
            // Products with several options need a choice on the product page.
            if ((p.colors || []).length > 1 || (p.sizes || []).length > 1) {
              location.hash = productHref(p);
              return;
            }
            await addToCart(p.id, 1, {
              color: (p.colors || []).length === 1 ? colorName(p.colors[0]) : undefined,
              size: (p.sizes || []).length === 1 ? p.sizes[0] : undefined,
            });
            toggleWishlist(p.id);
            toast(`${p.name} moved to cart`, 'success');
          },
        }, 'Move to cart'),
        h('button', { type: 'button', class: 'p-link p-link--danger', onClick: () => toggleWishlist(p.id) }, 'Remove'))))));
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function cartPage(ctx) { // eslint-disable-line no-unused-vars
  setTitle('Your cart');
  const body = h('div', { class: 'p-cart__body' }, loadingBlock('Loading your cart…'));
  const savedHost = h('div');
  const root = h('section', { class: 'p-cart u-container' },
    pageHeader({ title: 'Your cart', crumbs: [{ label: 'Cart' }] }),
    body,
    savedHost);

  let renderToken = 0;
  async function render() {
    const token = ++renderToken;
    let details;
    try {
      details = await getCartDetails();
    } catch (err) {
      body.replaceChildren(errorBlock(err, render));
      return;
    }
    if (token !== renderToken) return;

    savedHost.replaceChildren(await savedForLater());
    if (token !== renderToken) return;

    if (!details.lines.length) {
      const recent = (await getRecentlyViewed(8)) || [];
      body.replaceChildren(
        empty({
          icon: 'cart', title: 'Your cart is empty',
          text: 'Looks like you haven’t added anything yet. Let’s fix that.',
          actionText: 'Start shopping', actionHref: '#/catalog',
        }),
        recent.length ? asyncSlot(railSkeleton('Recently viewed'), async () => productRail({
          title: 'Pick up where you left off', products: await resolveProducts(recent),
        })) : null);
      return;
    }

    const blocked = details.lines.some((l) => !(l.product && l.product.stock > 0));
    const checkoutBtn = h('button', {
      type: 'button', class: 'p-cart__checkout', disabled: blocked,
      onClick: () => { location.hash = '#/checkout'; },
    }, icon('shield', 18), 'Proceed to checkout');

    body.replaceChildren(h('div', { class: 'p-cart__layout' },
      h('div', { class: 'p-cart__main' },
        freeShippingMeter(details),
        h('div', { class: 'p-cart__list-head' },
          h('h2', { class: 'p-cart__count' }, `${details.itemCount} ${pluralize(details.itemCount, 'item')}`),
          h('button', {
            type: 'button', class: 'p-link p-link--danger',
            onClick: () => {
              const modal = openModal({
                title: 'Empty your cart?',
                content: h('p', null, 'All items will be removed. Items saved for later are kept.'),
                actions: [
                  { text: 'Cancel', variant: 'secondary', onClick: () => modal.close() },
                  { text: 'Empty cart', variant: 'danger', onClick: () => { clearCart(); modal.close(); toast('Cart emptied', 'info'); } },
                ],
              });
            },
          }, icon('trash', 14), 'Empty cart')),
        h('ul', { class: 'p-cart__lines' }, details.lines.map(lineRow)),
        h('a', { class: 'p-link', href: '#/catalog' }, icon('chevronLeft', 16), 'Continue shopping')),
      h('aside', { class: 'p-cart__summary', 'aria-label': 'Order summary' },
        h('h2', { class: 'p-cart__summary-title' }, 'Order summary'),
        couponBox(details),
        shippingChooser(details),
        totalsTable(details),
        blocked ? h('p', { class: 'p-cart__warn u-small' }, 'Remove out-of-stock items to check out.') : null,
        checkoutBtn,
        h('p', { class: 'p-cart__secure u-small u-muted' }, icon('shield', 14), 'Secure checkout · 30-day returns'))));
  }

  listenWhileMounted(root, 'cart:changed', render);
  listenWhileMounted(root, 'wishlist:changed', render);
  render();
  return root;
}
