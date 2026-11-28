/**
 * Admin order detail: status transitions (state machine enforced), a
 * timeline built from the order history plus internal notes, line items,
 * totals, customer/shipping/payment cards and a printable invoice view.
 *
 * @module admin/pages/orderDetail
 */
import { h, icon } from '../../core/dom.js';
import { money, dateTime, date as fmtDate, relativeTime, number } from '../../core/format.js';
import { getOrder, updateOrderStatus } from '../../services/orders.js';
import { getSettings } from '../../services/settings.js';
import { ProductImage } from '../../components/ProductImage.js';
import {
  table, allProducts, allUsers, indexBy, orderCustomerName, orderCustomerEmail, orderTotal, orderUnits, customerKeyFor,
} from '../adminData.js';
import {
  pageHeader, panel, statusPill, keyValues, href, notify, confirmDialog, nextStatuses, STATUS_ACTION_LABELS,
  ORDER_STATUSES, Button, emptyBlock, field,
} from '../ui.js';

/** Transitions that need confirmation because they are destructive. */
const DESTRUCTIVE = new Set(['cancelled', 'refunded']);

/**
 * Address block lines (defensive over address shapes).
 * @param {object} a
 * @returns {string[]}
 */
function addressLines(a) {
  if (!a) return [];
  return [
    a.name || a.fullName,
    a.line1 || a.street || a.address1,
    a.line2 || a.address2,
    [a.city, a.region || a.state, a.postalCode || a.zip].filter(Boolean).join(', '),
    a.country,
    a.phone,
  ].filter(Boolean);
}

/**
 * Progress tracker for the happy path pending → delivered.
 * @param {string} status
 * @returns {HTMLElement}
 */
function progress(status) {
  const steps = ['pending', 'paid', 'processing', 'shipped', 'delivered'];
  const idx = steps.indexOf(status);
  const terminal = status === 'cancelled' || status === 'refunded';
  return h('ol', { class: ['a-progress', terminal && 'is-terminal'], 'aria-label': 'Order progress' },
    steps.map((s, i) => h('li', {
      class: ['a-progress__step', i < idx && 'is-done', i === idx && 'is-current'],
      'aria-current': i === idx ? 'step' : null,
    }, h('span', { class: 'a-progress__dot', 'aria-hidden': 'true' }, i < idx ? icon('check', 12) : String(i + 1)),
    h('span', { class: 'a-progress__label' }, s[0].toUpperCase() + s.slice(1)))),
    terminal ? h('li', { class: 'a-progress__terminal' }, statusPill(status)) : null);
}

/**
 * Printable invoice.
 * @param {object} order
 * @param {object} settings
 * @param {{name:string,email:string}} customer
 * @returns {HTMLElement}
 */
function invoice(order, settings, customer) {
  const t = order.totals || {};
  return h('article', { class: 'a-invoice', 'aria-label': 'Invoice' },
    h('header', { class: 'a-invoice__head' },
      h('div', {},
        h('p', { class: 'a-invoice__store' }, settings.storeName || 'ShopLite'),
        h('p', { class: 'u-small u-muted' }, settings.supportEmail || 'support@example.com'),
        h('p', { class: 'u-small u-muted' }, '123 Example St, Sampleville')),
      h('div', { class: 'a-invoice__meta' },
        h('h2', { class: 'a-invoice__title' }, 'Invoice'),
        keyValues([
          ['Invoice #', `INV-${String(order.number || order.id).replace(/^SL-/, '')}`],
          ['Order', order.number || order.id],
          ['Date', fmtDate(order.createdAt)],
          ['Status', order.status],
        ]))),
    h('section', { class: 'a-invoice__parties' },
      h('div', {}, h('h3', {}, 'Bill to'), h('p', {}, customer.name), customer.email ? h('p', {}, customer.email) : null),
      h('div', {}, h('h3', {}, 'Ship to'), addressLines(order.address).map((l) => h('p', {}, l)))),
    h('table', { class: 'a-invoice__table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Item'), h('th', {}, 'SKU'), h('th', { class: 'is-right' }, 'Qty'), h('th', { class: 'is-right' }, 'Unit'), h('th', { class: 'is-right' }, 'Amount'))),
      h('tbody', {}, (order.lines || []).map((l) => h('tr', {},
        h('td', {}, l.name, [l.color, l.size].filter(Boolean).length ? h('small', { class: 'u-muted' }, ` (${[l.color, l.size].filter(Boolean).join(' / ')})`) : null),
        h('td', {}, l.sku || ''),
        h('td', { class: 'is-right' }, String(l.qty)),
        h('td', { class: 'is-right' }, money(l.price)),
        h('td', { class: 'is-right' }, money((l.price || 0) * (l.qty || 0)))))),
      h('tfoot', {},
        [['Subtotal', t.subtotal], ['Discount', t.discount ? -t.discount : 0], ['Shipping', t.shipping], ['Tax', t.tax]]
          .map(([k, v]) => h('tr', {}, h('td', { colspan: 4, class: 'is-right' }, k), h('td', { class: 'is-right' }, money(v || 0)))),
        h('tr', { class: 'a-invoice__total' }, h('td', { colspan: 4, class: 'is-right' }, 'Total'), h('td', { class: 'is-right' }, money(orderTotal(order)))))),
    h('footer', { class: 'a-invoice__foot' },
      h('p', {}, `Paid with ${order.payment?.brand || 'card'} ending ${order.payment?.last4 || '••••'}.`),
      h('p', { class: 'u-muted u-small' }, 'Thank you for shopping with us. This is a demo invoice — no real transaction took place.')));
}

/**
 * Order detail page.
 * @param {{ params: { id: string } }} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function orderDetail(ctx = {}) {
  const id = ctx.params?.id;
  const root = h('div', { class: 'a-page a-order-detail' });
  const settings = getSettings();
  const [products, users] = await Promise.all([allProducts(), allUsers()]);
  const productsById = indexBy(products);
  const usersById = indexBy(users);
  let invoiceMode = false;

  async function load() {
    let order = null;
    try { order = await getOrder(id); } catch { order = null; }
    if (!order) order = await table('orders').find(id);
    if (!order) {
      root.replaceChildren(
        pageHeader({ title: 'Order not found', back: { href: href('/orders'), label: 'Orders' } }),
        emptyBlock({ iconName: 'cart', title: 'We could not find that order.' }));
      return;
    }
    render(order);
  }

  /**
   * Move the order to a new status (with confirmation for destructive ones).
   * @param {object} order
   * @param {string} status
   */
  async function transition(order, status) {
    if (DESTRUCTIVE.has(status)) {
      const ok = await confirmDialog({
        title: `${STATUS_ACTION_LABELS[status]}?`,
        message: status === 'refunded'
          ? `Refund ${money(orderTotal(order))} to the customer. This cannot be undone.`
          : 'The customer will be notified and reserved stock released. This cannot be undone.',
        confirmText: STATUS_ACTION_LABELS[status],
        danger: true,
      });
      if (!ok) return;
    }
    try {
      await updateOrderStatus(order.id, status);
      notify(`Order ${order.number || order.id} → ${status}`, 'success');
      await load();
    } catch (err) {
      notify(err?.message || 'Could not update the order.', 'error');
    }
  }

  /**
   * Save an internal note on the order (admin-only, stored on the order row).
   * @param {object} order
   * @param {string} text
   */
  async function addNote(order, text) {
    const notes = Array.isArray(order.adminNotes) ? order.adminNotes.slice() : [];
    notes.push({ text, at: new Date().toISOString(), by: 'admin' });
    await table('orders').update(order.id, { adminNotes: notes });
    notify('Note added', 'success');
    await load();
  }

  function render(order) {
    const customer = {
      name: orderCustomerName(order, usersById),
      email: orderCustomerEmail(order, usersById),
      key: customerKeyFor(order),
    };
    const t = order.totals || {};
    const next = nextStatuses(order.status);

    /* Actions */
    const actions = [
      Button({
        text: invoiceMode ? 'Back to order' : 'Invoice', variant: 'secondary', icon: invoiceMode ? 'chevronLeft' : 'list',
        onClick: () => { invoiceMode = !invoiceMode; render(order); },
      }),
      Button({
        text: 'Print', variant: 'secondary', icon: 'list',
        onClick: () => {
          if (!invoiceMode) { invoiceMode = true; render(order); }
          document.body.classList.add('a-printing');
          setTimeout(() => {
            window.print();
            document.body.classList.remove('a-printing');
          }, 50);
        },
      }),
    ];

    if (invoiceMode) {
      root.replaceChildren(
        h('div', { class: 'a-no-print' }, pageHeader({
          title: `Invoice · ${order.number || order.id}`,
          back: { href: href('/orders'), label: 'Orders' },
          actions,
        })),
        invoice(order, settings, customer));
      return;
    }

    /* Timeline: status history + internal notes, newest first */
    const events = [
      ...(order.history || []).map((e) => ({ kind: 'status', status: e.status, at: e.at, note: e.note })),
      ...(order.adminNotes || []).map((n) => ({ kind: 'note', at: n.at, note: n.text })),
    ];
    if (!events.some((e) => e.kind === 'status')) events.push({ kind: 'status', status: 'pending', at: order.createdAt, note: 'Order placed' });
    events.sort((a, b) => String(b.at).localeCompare(String(a.at)));

    const noteField = field({ label: 'Add internal note', name: 'note', type: 'textarea', rows: 2, placeholder: 'Visible to admins only', attrs: { maxlength: 500 } });
    const timeline = panel({
      title: 'Timeline',
      body: h('div', { class: 'a-stack' },
        h('form', {
          class: 'a-note-form',
          onSubmit: (e) => {
            e.preventDefault();
            const text = String(noteField.getValue()).trim();
            if (!text) { noteField.setError('Write something first.'); return; }
            addNote(order, text);
          },
        }, noteField.el, Button({ text: 'Add note', type: 'submit', variant: 'secondary', size: 'sm' })),
        h('ol', { class: 'a-timeline' }, events.map((e) => h('li', { class: ['a-timeline__item', `is-${e.kind}`] },
          h('span', { class: ['a-timeline__marker', e.kind === 'status' && `a-status--${e.status}`], 'aria-hidden': 'true' }),
          h('div', { class: 'a-timeline__content' },
            h('p', { class: 'a-timeline__title' }, e.kind === 'status' ? statusPill(e.status) : h('strong', {}, 'Internal note')),
            e.note ? h('p', { class: 'a-timeline__note' }, e.note) : null,
            h('time', { class: 'a-timeline__time', datetime: e.at || '', title: e.at ? dateTime(e.at) : '' }, e.at ? `${dateTime(e.at)} · ${relativeTime(e.at)}` : '')))))),
    });

    /* Line items */
    const items = panel({
      title: `Items (${number(orderUnits(order))})`,
      flush: true,
      body: h('table', { class: 'a-table a-table--lines' },
        h('thead', { class: 'a-table__head' }, h('tr', {},
          h('th', { class: 'a-table__th' }, 'Product'), h('th', { class: 'a-table__th is-right' }, 'Price'),
          h('th', { class: 'a-table__th is-right' }, 'Qty'), h('th', { class: 'a-table__th is-right' }, 'Total'))),
        h('tbody', {}, (order.lines || []).map((l) => {
          const p = productsById.get(l.productId);
          return h('tr', { class: 'a-table__row' },
            h('td', { class: 'a-table__td' }, h('div', { class: 'a-cell-product' },
              h('span', { class: 'a-thumb' }, ProductImage({ product: p || { id: l.productId, name: l.name }, size: 'xs', showLabel: false, decorative: true })),
              h('span', { class: 'a-cell-product__text' },
                p ? h('a', { class: 'a-cell-product__name', href: href(`/products/${p.id}`) }, l.name) : h('span', { class: 'a-cell-product__name' }, l.name),
                h('span', { class: 'a-cell-product__sku' }, [l.sku, l.color, l.size].filter(Boolean).join(' · '))))),
            h('td', { class: 'a-table__td is-right' }, money(l.price)),
            h('td', { class: 'a-table__td is-right' }, `× ${l.qty}`),
            h('td', { class: 'a-table__td is-right' }, money((l.price || 0) * (l.qty || 0))));
        }))),
      footer: h('dl', { class: 'a-totals' },
        h('dt', {}, 'Subtotal'), h('dd', {}, money(t.subtotal || 0)),
        t.discount ? [h('dt', {}, `Discount${order.couponCode || t.couponCode ? ` (${order.couponCode || t.couponCode})` : ''}`), h('dd', { class: 'is-discount' }, `−${money(t.discount)}`)] : null,
        h('dt', {}, 'Shipping'), h('dd', {}, t.shipping ? money(t.shipping) : 'Free'),
        h('dt', {}, 'Tax'), h('dd', {}, money(t.tax || 0)),
        h('dt', { class: 'a-totals__grand' }, 'Total'), h('dd', { class: 'a-totals__grand' }, money(orderTotal(order)))),
    });

    /* Status actions */
    const statusPanel = panel({
      title: 'Status',
      body: h('div', { class: 'a-stack' },
        h('div', { class: 'u-flex u-between u-center' }, statusPill(order.status), h('span', { class: 'u-small u-muted' }, `Updated ${relativeTime(order.updatedAt || order.createdAt)}`)),
        next.length
          ? h('div', { class: 'a-status-actions' }, next.map((s) => Button({
            text: STATUS_ACTION_LABELS[s] || s,
            variant: DESTRUCTIVE.has(s) ? 'danger' : (s === next[0] ? 'primary' : 'secondary'),
            size: 'sm', block: true,
            onClick: () => transition(order, s),
          })))
          : h('p', { class: 'u-small u-muted' }, 'This order is closed; no further status changes are possible.'),
        h('details', { class: 'a-details' },
          h('summary', {}, 'Status reference'),
          h('ul', { class: 'a-legend-list' }, ORDER_STATUSES.map((s) => h('li', {}, statusPill(s), h('span', { class: 'u-small u-muted' }, ` → ${nextStatuses(s).join(', ') || 'final'}`)))))),
    });

    const customerPanel = panel({
      title: 'Customer',
      actions: [Button({ text: 'Profile', variant: 'ghost', size: 'sm', href: href(`/customers/${encodeURIComponent(customer.key)}`) })],
      body: h('div', { class: 'a-stack' },
        h('div', { class: 'a-person' },
          h('span', { class: 'a-user__avatar', 'aria-hidden': 'true' }, customer.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()),
          h('div', {}, h('strong', {}, customer.name), h('p', { class: 'u-small u-muted' }, customer.email || (order.userId ? '' : 'Guest checkout')))),
        h('div', {}, h('h3', { class: 'a-subheading' }, 'Shipping address'),
          h('address', { class: 'a-address' }, addressLines(order.address).map((l) => h('span', {}, l)))),
        keyValues([
          ['Shipping', order.shippingMethodId || '—'],
          order.trackingNumber ? ['Tracking', h('code', {}, order.trackingNumber)] : null,
          ['Payment', order.payment ? `${order.payment.brand || 'Card'} •••• ${order.payment.last4 || '••••'}` : '—'],
          ['Placed', dateTime(order.createdAt)],
        ])),
    });

    root.replaceChildren(
      pageHeader({
        title: `Order ${order.number || order.id}`,
        subtitle: `${dateTime(order.createdAt)} · ${customer.name}`,
        back: { href: href('/orders'), label: 'Orders' },
        meta: h('div', { class: 'a-page-header__meta' }, statusPill(order.status), h('span', { class: 'a-page-header__total' }, money(orderTotal(order)))),
        actions,
      }),
      progress(order.status),
      h('div', { class: 'a-grid a-grid--2-1' },
        h('div', { class: 'a-stack' }, items, timeline),
        h('div', { class: 'a-stack' }, statusPanel, customerPanel)));
  }

  await load();
  return root;
}
