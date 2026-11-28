/**
 * Admin orders list: status tabs with counts, search, sort, pagination,
 * bulk status transitions (only valid ones are applied) and CSV export.
 *
 * @module admin/pages/orders
 */
import { h } from '../../core/dom.js';
import { money, dateTime, number } from '../../core/format.js';
import { updateOrderStatus } from '../../services/orders.js';
import { DataTable } from '../table.js';
import { toCsv, downloadCsv } from '../csv.js';
import {
  allOrders, allUsers, indexBy, orderCustomerName, orderCustomerEmail, orderTotal, orderUnits,
} from '../adminData.js';
import {
  pageHeader, panel, statusPill, asyncSection, go, href, notify, segmented, confirmDialog,
  ORDER_STATUSES, nextStatuses, Button, emptyBlock,
} from '../ui.js';

/**
 * CSV columns for order export.
 * @param {Map<string, object>} usersById
 */
export function orderCsvColumns(usersById) {
  return [
    { key: 'number', label: 'Order', value: (o) => o.number || o.id },
    { key: 'createdAt', label: 'Date' },
    { key: 'status', label: 'Status' },
    { key: 'customer', label: 'Customer', value: (o) => orderCustomerName(o, usersById) },
    { key: 'email', label: 'Email', value: (o) => orderCustomerEmail(o, usersById) },
    { key: 'items', label: 'Items', value: (o) => orderUnits(o) },
    { key: 'subtotal', label: 'Subtotal', value: (o) => ((o.totals?.subtotal || 0) / 100).toFixed(2) },
    { key: 'discount', label: 'Discount', value: (o) => ((o.totals?.discount || 0) / 100).toFixed(2) },
    { key: 'shipping', label: 'Shipping', value: (o) => ((o.totals?.shipping || 0) / 100).toFixed(2) },
    { key: 'tax', label: 'Tax', value: (o) => ((o.totals?.tax || 0) / 100).toFixed(2) },
    { key: 'total', label: 'Total', value: (o) => (orderTotal(o) / 100).toFixed(2) },
    { key: 'payment', label: 'Payment', value: (o) => (o.payment ? `${o.payment.brand || ''} ${o.payment.last4 ? `•••• ${o.payment.last4}` : ''}`.trim() : '') },
  ];
}

/**
 * Apply a status to many orders, skipping invalid transitions.
 * @param {object[]} orders
 * @param {string} status
 * @returns {Promise<{ok:number, skipped:number}>}
 */
async function bulkStatus(orders, status) {
  let ok = 0;
  let skipped = 0;
  for (const o of orders) {
    if (!nextStatuses(o.status).includes(status)) { skipped += 1; continue; }
    try {
      await updateOrderStatus(o.id, status);
      ok += 1;
    } catch (err) {
      console.warn('[admin] status update failed', o.id, err);
      skipped += 1;
    }
  }
  return { ok, skipped };
}

/**
 * Orders page.
 * @param {{ query?: Record<string,string> }} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function ordersPage(ctx = {}) {
  const query = ctx.query || {};
  let statusFilter = ORDER_STATUSES.includes(query.status) ? query.status : (query.status === 'open' ? 'open' : 'all');

  const content = asyncSection(async (reload) => {
    const [orders, users] = await Promise.all([allOrders(), allUsers()]);
    const usersById = indexBy(users);
    if (!orders.length) {
      return emptyBlock({ iconName: 'cart', title: 'No orders yet', text: 'Orders placed in the storefront will appear here.' });
    }
    const isOpen = (o) => ['pending', 'paid', 'processing'].includes(o.status);
    const filtered = () => orders.filter((o) => (statusFilter === 'all' ? true : statusFilter === 'open' ? isOpen(o) : o.status === statusFilter));

    const tabs = segmented({
      label: 'Order status',
      value: statusFilter,
      options: [
        { value: 'all', label: 'All', count: orders.length },
        { value: 'open', label: 'To fulfil', count: orders.filter(isOpen).length },
        ...ORDER_STATUSES.map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1), count: orders.filter((o) => o.status === s).length })),
      ],
      onChange: (v) => { statusFilter = v; table.dataTable.setRows(filtered()); },
    });

    const revenue = orders.filter((o) => !['cancelled', 'refunded'].includes(o.status)).reduce((a, o) => a + orderTotal(o), 0);

    const statusAction = (status, label) => ({
      label,
      onClick: async (rows) => {
        const { ok, skipped } = await bulkStatus(rows, status);
        notify(`${ok} order${ok === 1 ? '' : 's'} updated${skipped ? ` · ${skipped} skipped (invalid transition)` : ''}`, ok ? 'success' : 'warning');
        reload();
      },
    });

    const table = DataTable({
      caption: 'Orders',
      rows: filtered(),
      pageSize: 20,
      selectable: true,
      initialQuery: query.q || '',
      searchPlaceholder: 'Search order #, customer, email…',
      initialSort: { key: 'createdAt', dir: 'desc' },
      onRowClick: (o) => go(`/orders/${o.id}`),
      columns: [
        {
          key: 'number', label: 'Order', sortable: true,
          searchValue: (o) => `${o.number || ''} ${o.id}`,
          render: (o) => h('a', { class: 'a-strong-link', href: href(`/orders/${o.id}`) }, o.number || o.id),
        },
        { key: 'createdAt', label: 'Date', sortable: true, searchable: false, render: (o) => dateTime(o.createdAt) },
        {
          key: 'customer', label: 'Customer', sortable: true,
          sortValue: (o) => orderCustomerName(o, usersById),
          searchValue: (o) => `${orderCustomerName(o, usersById)} ${orderCustomerEmail(o, usersById)}`,
          render: (o) => h('div', { class: 'a-cell-stack' },
            h('span', {}, orderCustomerName(o, usersById)),
            h('span', { class: 'u-muted u-small' }, orderCustomerEmail(o, usersById) || (o.userId ? '' : 'Guest checkout'))),
        },
        { key: 'items', label: 'Items', sortable: true, align: 'right', searchable: false, sortValue: orderUnits, render: (o) => number(orderUnits(o)) },
        { key: 'total', label: 'Total', sortable: true, align: 'right', searchable: false, sortValue: orderTotal, render: (o) => h('strong', {}, money(orderTotal(o))) },
        {
          key: 'payment', label: 'Payment', searchable: false,
          render: (o) => (o.payment ? `${o.payment.brand || 'Card'} •••• ${o.payment.last4 || '••••'}` : '—'),
        },
        { key: 'status', label: 'Status', sortable: true, render: (o) => statusPill(o.status) },
      ],
      bulkActions: [
        statusAction('paid', 'Mark paid'),
        statusAction('processing', 'Processing'),
        statusAction('shipped', 'Shipped'),
        statusAction('delivered', 'Delivered'),
        {
          label: 'Cancel', danger: true,
          onClick: async (rows) => {
            const ok = await confirmDialog({ title: `Cancel ${rows.length} order(s)?`, message: 'Only orders that have not shipped can be cancelled; others are skipped.', confirmText: 'Cancel orders', danger: true });
            if (!ok) return false;
            const r = await bulkStatus(rows, 'cancelled');
            notify(`${r.ok} cancelled${r.skipped ? ` · ${r.skipped} skipped` : ''}`, r.ok ? 'success' : 'warning');
            reload();
            return true;
          },
        },
        {
          label: 'Export CSV', icon: 'list',
          onClick: (rows) => { downloadCsv(`orders-selected-${rows.length}`, toCsv(rows, orderCsvColumns(usersById))); return false; },
        },
      ],
    });

    return h('div', { class: 'a-stack' },
      h('div', { class: 'a-stat-strip' },
        h('div', { class: 'a-stat' }, h('span', { class: 'a-stat__label' }, 'Orders'), h('strong', { class: 'a-stat__value' }, number(orders.length))),
        h('div', { class: 'a-stat' }, h('span', { class: 'a-stat__label' }, 'To fulfil'), h('strong', { class: 'a-stat__value' }, number(orders.filter(isOpen).length))),
        h('div', { class: 'a-stat' }, h('span', { class: 'a-stat__label' }, 'Net revenue'), h('strong', { class: 'a-stat__value' }, money(revenue)))),
      h('div', { class: 'a-filterbar a-filterbar--scroll' }, tabs),
      panel({ flush: true, body: table }),
      h('div', { class: 'u-flex u-gap-2' },
        Button({
          text: 'Export current view', variant: 'secondary', size: 'sm', icon: 'list',
          onClick: () => downloadCsv('orders', toCsv(table.dataTable.getVisibleRows(), orderCsvColumns(usersById))),
        })));
  });

  return h('div', { class: 'a-page' },
    pageHeader({ title: 'Orders', subtitle: 'Track, fulfil and refund customer orders.' }),
    content);
}
