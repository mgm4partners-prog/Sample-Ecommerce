/**
 * /account/orders/:id — order detail.
 * - progress tracker (pending → paid → processing → shipped → delivered)
 * - full status history timeline (from order.history, newest first)
 * - cancel action (confirm modal) while the order hasn't shipped
 * - buy-again for all lines, items, totals, address, payment
 */
import { h, icon } from '../core/dom.js';
import { dateTime, date, titleCase } from '../core/format.js';
import { currentUser } from '../services/auth.js';
import { getOrder, cancelOrder } from '../services/orders.js';
import { addToCart } from '../services/cart.js';
import { toast } from '../services/notifications.js';
import { confirmModal } from '../components/Modal.js';
import { Badge } from '../components/Badge.js';
import {
  setTitle, requireAuth, statusTone, addressBlock, loadingBlock, errorBlock, listenWhileMounted,
} from './shared.js';
import { accountLayout } from './accountLayout.js';
import { orderLines, orderTotals, deliveryWindow } from './confirmation.js';
import notFound from './notFound.js';

/** Happy-path stages shown in the progress tracker. */
const FLOW = ['pending', 'paid', 'processing', 'shipped', 'delivered'];
const CANCELLABLE = ['pending', 'paid', 'processing'];
const STATUS_TEXT = {
  pending: 'Order received', paid: 'Payment confirmed', processing: 'Being prepared',
  shipped: 'On its way', delivered: 'Delivered', cancelled: 'Cancelled', refunded: 'Refunded',
};

/** Horizontal tracker. Terminal statuses (cancelled/refunded) show a banner instead. */
function tracker(order) {
  if (!FLOW.includes(order.status)) {
    return h('div', { class: `p-tracker-off p-tracker-off--${order.status}` }, icon('info', 20),
      h('span', null, `This order was ${order.status}.`));
  }
  const idx = FLOW.indexOf(order.status);
  return h('ol', { class: 'p-tracker', 'aria-label': 'Order progress' }, FLOW.map((s, i) => h('li', {
    class: `p-tracker__step ${i < idx ? 'is-done' : ''} ${i === idx ? 'is-current' : ''}`,
    'aria-current': i === idx ? 'step' : null,
  },
    h('span', { class: 'p-tracker__dot' }, i <= idx ? icon('check', 14) : String(i + 1)),
    h('span', { class: 'p-tracker__label' }, STATUS_TEXT[s]))));
}

/** Vertical history timeline. */
function timeline(order) {
  const hist = (order.history && order.history.length ? order.history : [{ status: order.status, at: order.createdAt }])
    .slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return h('ol', { class: 'p-timeline' }, hist.map((e, i) => h('li', { class: `p-timeline__item ${i === 0 ? 'is-latest' : ''}`, dataset: { status: e.status } },
    h('span', { class: 'p-timeline__dot', 'aria-hidden': 'true' }),
    h('div', { class: 'p-timeline__body' },
      h('strong', null, STATUS_TEXT[e.status] || titleCase(e.status)),
      h('time', { class: 'u-small u-muted', datetime: e.at }, dateTime(e.at)),
      e.note ? h('p', { class: 'u-small' }, e.note) : null))));
}

/**
 * @param {{params: {id: string}, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function accountOrderDetailPage(ctx) {
  const redirect = requireAuth(ctx);
  if (redirect) return redirect;
  const id = decodeURIComponent(ctx.params.id || '');
  const user = currentUser();

  let order = null;
  try { order = await getOrder(id); } catch { order = null; }
  if (!order || (order.userId && order.userId !== user.id && user.role !== 'admin')) {
    return notFound({ ...ctx, reason: 'This order does not exist or belongs to another account.' });
  }
  setTitle(`Order ${order.number}`);

  const body = h('div', { class: 'p-order' });
  const actions = h('div', { class: 'p-order__actions' });

  function render() {
    const eta = deliveryWindow(order);
    const pay = order.payment || {};
    actions.replaceChildren(
      h('button', {
        type: 'button', class: 'p-btn-secondary',
        onClick: async () => {
          let added = 0;
          for (const l of order.lines || []) {
            try { await addToCart(l.productId, l.qty, { color: l.color || undefined, size: l.size || undefined }); added++; } catch { /* product may be gone */ }
          }
          if (added) toast(`Added ${added} item${added > 1 ? 's' : ''} to your cart`, 'success');
          else toast('These products are no longer available', 'warning');
        },
      }, icon('refresh', 16), 'Buy again'),
      h('button', { type: 'button', class: 'p-btn-secondary', onClick: () => window.print() }, 'Print'),
      CANCELLABLE.includes(order.status) ? h('button', {
        type: 'button', class: 'p-btn-danger',
        onClick: async (e) => {
          const ok = await confirmModal({
            title: `Cancel order ${order.number}?`,
            message: 'Items will be returned to stock and any payment refunded. This cannot be undone.',
            confirmText: 'Cancel order', cancelText: 'Keep order', variant: 'danger',
          });
          if (!ok) return;
          const btn = e.target.closest('button');
          if (btn) btn.disabled = true;
          try {
            order = (await cancelOrder(order.id)) || (await getOrder(order.id));
            toast(`Order ${order.number} cancelled`, 'info');
            render();
          } catch (err) {
            toast(err.message || 'This order can no longer be cancelled', 'error');
            if (btn) btn.disabled = false;
          }
        },
      }, icon('close', 16), 'Cancel order') : null);

    body.replaceChildren(
      h('div', { class: 'p-order__summary' },
        h('div', null,
          h('span', { class: 'u-small u-muted' }, `Placed ${date(order.createdAt)}`),
          h('div', { class: 'p-order__status' }, Badge({ text: titleCase(order.status), tone: statusTone(order.status) }),
            eta && FLOW.indexOf(order.status) < 4 && FLOW.includes(order.status)
              ? h('span', { class: 'u-small' }, icon('truck', 14), ` Est. delivery ${eta.text}`) : null)),
        actions),
      tracker(order),
      h('div', { class: 'p-order__grid' },
        h('div', { class: 'p-card' }, h('h2', null, 'Items'), orderLines(order.lines), orderTotals(order.totals)),
        h('div', { class: 'p-order__side' },
          h('div', { class: 'p-card' }, h('h2', null, 'Status history'), timeline(order)),
          h('div', { class: 'p-card' }, h('h2', null, 'Shipping address'), addressBlock(order.address)),
          h('div', { class: 'p-card' }, h('h2', null, 'Payment'),
            h('p', null, `${(pay.brand || 'card').toUpperCase()} •••• ${pay.last4 || '????'}`)))));
  }

  const root = accountLayout({
    active: 'orders',
    title: `Order ${order.number}`,
    crumbs: [{ label: 'Orders', href: '#/account/orders' }, { label: order.number }],
  },
  h('a', { class: 'p-link', href: '#/account/orders' }, icon('chevronLeft', 16), 'All orders'),
  body);

  // Admin status changes in another tab/route update this view.
  listenWhileMounted(root, 'orders:changed', async () => {
    try { order = (await getOrder(order.id)) || order; render(); } catch { /* keep current view */ }
  });
  body.replaceChildren(loadingBlock());
  try { render(); } catch (err) { body.replaceChildren(errorBlock(err)); }
  return root;
}
