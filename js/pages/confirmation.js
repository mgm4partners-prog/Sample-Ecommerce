/**
 * /order/:id/confirmation — thank-you page after checkout.
 * Shows order number, estimated delivery window, items, totals, address and
 * payment summary, plus next-step links. Prints cleanly (window.print()).
 */
import { h, icon } from '../core/dom.js';
import { money, dateTime } from '../core/format.js';
import { getOrder } from '../services/orders.js';
import { currentUser } from '../services/auth.js';
import { shippingMethods } from '../data/shipping.js';
import { Badge } from '../components/Badge.js';
import {
  setTitle, addressBlock, statusTone, colorName, productRail, asyncSlot, railSkeleton,
} from './shared.js';
import { getBestSellers } from '../services/catalog.js';
import notFound from './notFound.js';

/** "Mon, Dec 2 – Thu, Dec 5" delivery window from order date + method ETA. */
export function deliveryWindow(order) {
  const m = shippingMethods.find((x) => x.id === order.shippingMethodId);
  if (!m || !m.etaDays) return null;
  const base = new Date(order.createdAt);
  const fmt = (days) => {
    const d = new Date(base);
    d.setDate(d.getDate() + days);
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  };
  return { method: m, text: `${fmt(m.etaDays[0])} – ${fmt(m.etaDays[1])}` };
}

/** Order totals as a definition list. */
export function orderTotals(t = {}) {
  const row = (label, value, cls = '') => h('div', { class: `p-totals__row ${cls}` }, h('dt', null, label), h('dd', null, value));
  return h('dl', { class: 'p-totals' },
    row('Subtotal', money(t.subtotal || 0)),
    t.discount ? row('Discount', '−' + money(t.discount), 'p-totals__row--discount') : null,
    row('Shipping', t.shipping ? money(t.shipping) : 'Free'),
    row('Tax', money(t.tax || 0)),
    row('Total', money(t.total || 0), 'p-totals__row--total'));
}

/** Order line items list. */
export function orderLines(lines = []) {
  return h('ul', { class: 'p-order-lines' }, lines.map((l) => h('li', { class: 'p-order-lines__item' },
    h('div', { class: 'p-order-lines__info' },
      h('a', { href: `#/product/${encodeURIComponent(l.slug || l.productId)}`, class: 'p-order-lines__name' }, l.name),
      h('span', { class: 'u-small u-muted' }, [`SKU ${l.sku}`, l.color && colorName(l.color), l.size].filter(Boolean).join(' · '))),
    h('span', { class: 'p-order-lines__qty u-small' }, `${l.qty} × ${money(l.price)}`),
    h('span', { class: 'p-order-lines__total' }, money(l.price * l.qty)))));
}

/**
 * @param {{params: {id: string}, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function confirmationPage(ctx) {
  const id = decodeURIComponent(ctx.params.id || '');
  let order = null;
  try { order = await getOrder(id); } catch { order = null; }
  const user = currentUser();
  if (!order || (user && order.userId && order.userId !== user.id && user.role !== 'admin')) {
    return notFound({ ...ctx, reason: 'We couldn’t find that order. If you just placed it, check your order history.' });
  }
  setTitle(`Order ${order.number} confirmed`);
  const eta = deliveryWindow(order);
  const payment = order.payment || {};

  return h('section', { class: 'p-confirm u-container' },
    h('div', { class: 'p-confirm__hero' },
      h('span', { class: 'p-confirm__check', 'aria-hidden': 'true' }, icon('check', 36)),
      h('h1', { class: 'p-confirm__title' }, 'Thank you for your order!'),
      h('p', { class: 'p-confirm__lead' },
        'Your order ', h('strong', null, order.number), ' has been received',
        user && user.email ? [' and a confirmation was sent to ', h('strong', null, user.email)] : null, '.'),
      h('p', { class: 'u-small u-muted' }, `Placed ${dateTime(order.createdAt)} · `, Badge({ text: order.status, tone: statusTone(order.status) })),
      h('div', { class: 'p-confirm__actions' },
        h('a', { class: 'p-btn-link', href: `#/account/orders/${encodeURIComponent(order.id)}` }, icon('box', 18), 'Track order'),
        h('a', { class: 'p-btn-link p-btn-link--ghost', href: '#/catalog' }, 'Continue shopping'),
        h('button', { type: 'button', class: 'p-link', onClick: () => window.print() }, 'Print receipt'))),
    eta ? h('div', { class: 'p-confirm__eta' }, icon('truck', 24),
      h('div', null, h('span', { class: 'u-small u-muted' }, 'Estimated delivery'), h('strong', null, eta.text),
        h('span', { class: 'u-small u-muted' }, eta.method.name))) : null,
    h('div', { class: 'p-confirm__grid' },
      h('div', { class: 'p-confirm__card' },
        h('h2', null, 'Items'),
        orderLines(order.lines),
        orderTotals(order.totals)),
      h('div', { class: 'p-confirm__side' },
        h('div', { class: 'p-confirm__card' }, h('h2', null, 'Shipping to'), addressBlock(order.address)),
        h('div', { class: 'p-confirm__card' }, h('h2', null, 'Payment'),
          h('p', null, `${(payment.brand || 'card').toUpperCase()} ending in ${payment.last4 || '••••'}`)),
        h('div', { class: 'p-confirm__card p-confirm__next' }, h('h2', null, 'What happens next?'),
          h('ol', null,
            h('li', null, 'We prepare and pack your items.'),
            h('li', null, 'You’ll see tracking updates in your account.'),
            h('li', null, 'Not right? Returns are free for 30 days.'))))),
    asyncSlot(railSkeleton('Customers also love'), async () => productRail({
      title: 'Customers also love', products: await getBestSellers(8),
    })));
}
