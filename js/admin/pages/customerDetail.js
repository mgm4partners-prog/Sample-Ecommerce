/**
 * Admin customer detail: profile, lifetime stats, monthly spend chart,
 * favourite categories, order history and saved addresses.
 *
 * Route `/customers/:id` where id is a user id or a synthesised
 * `guest:<name>` key (see adminData.customerKeyFor).
 *
 * @module admin/pages/customerDetail
 */
import { h } from '../../core/dom.js';
import { money, number, date as fmtDate, dateTime, relativeTime, titleCase } from '../../core/format.js';
import { DataTable } from '../table.js';
import { barChart, donutChart, compactNumber } from '../charts.js';
import {
  allOrders, allUsers, allProducts, allCategories, allRows, buildCustomers, indexBy, orderTotal, orderUnits, isRevenueOrder,
} from '../adminData.js';
import {
  pageHeader, panel, statusPill, keyValues, go, href, emptyBlock, kpiCard,
} from '../ui.js';

/**
 * Last 12 months of spend for a customer.
 * @param {object[]} orders
 * @returns {{label:string, value:number}[]}
 */
function monthlySpend(orders) {
  const now = new Date();
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleString(undefined, { month: 'short' }), value: 0 });
  }
  const byKey = new Map(months.map((m) => [m.key, m]));
  for (const o of orders) {
    if (!isRevenueOrder(o)) continue;
    const d = new Date(o.createdAt);
    const m = byKey.get(`${d.getFullYear()}-${d.getMonth()}`);
    if (m) m.value += orderTotal(o) / 100;
  }
  return months;
}

/**
 * Customer detail page.
 * @param {{ params: { id: string } }} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function customerDetail(ctx = {}) {
  const id = ctx.params?.id;
  const [users, orders, products, categories, addresses] = await Promise.all([
    allUsers(), allOrders(), allProducts(), allCategories(), allRows('addresses'),
  ]);
  const customer = buildCustomers(users, orders).find((c) => c.id === id);
  if (!customer) {
    return h('div', { class: 'a-page' },
      pageHeader({ title: 'Customer not found', back: { href: href('/customers'), label: 'Customers' } }),
      emptyBlock({ iconName: 'users', title: 'No customer with that id.' }));
  }

  const productsById = indexBy(products);
  const catsById = indexBy(categories);
  const list = customer.orderList;

  // Spend by category.
  const catTotals = new Map();
  let units = 0;
  for (const o of list) {
    if (!isRevenueOrder(o)) continue;
    units += orderUnits(o);
    for (const l of o.lines || []) {
      const cat = catsById.get(productsById.get(l.productId)?.categoryId);
      const top = cat?.parentId ? catsById.get(cat.parentId) || cat : cat;
      const name = top?.name || 'Other';
      catTotals.set(name, (catTotals.get(name) || 0) + ((l.price || 0) * (l.qty || 0)) / 100);
    }
  }
  const catData = [...catTotals].map(([label, value]) => ({ label, value }));
  const userAddresses = customer.isGuest ? [] : addresses.filter((a) => a.userId === customer.id);

  const initials = customer.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const profile = panel({
    title: 'Profile',
    body: h('div', { class: 'a-stack' },
      h('div', { class: 'a-person a-person--lg' },
        h('span', { class: 'a-user__avatar a-user__avatar--lg', 'aria-hidden': 'true' }, initials),
        h('div', {}, h('strong', {}, customer.name), h('p', { class: 'u-small u-muted' }, customer.email || 'No email on file'))),
      keyValues([
        ['Type', statusPill(customer.isGuest ? 'guest' : customer.role, customer.isGuest ? 'Guest' : titleCase(customer.role))],
        ['Customer id', h('code', {}, customer.id)],
        ['Phone', customer.phone || '—'],
        ['Region', customer.region || '—'],
        ['Customer since', customer.createdAt ? fmtDate(customer.createdAt) : '—'],
        ['Last order', customer.lastOrderAt ? `${dateTime(customer.lastOrderAt)} (${relativeTime(customer.lastOrderAt)})` : 'Never'],
      ])),
  });

  const addrPanel = panel({
    title: 'Saved addresses',
    body: userAddresses.length
      ? h('div', { class: 'a-address-grid' }, userAddresses.map((a) => h('address', { class: 'a-address a-address--card' },
        h('strong', {}, a.label || 'Address', a.isDefault ? h('span', { class: 'u-small u-muted' }, ' · default') : null),
        [a.name, a.line1, a.line2, [a.city, a.region, a.postalCode].filter(Boolean).join(', '), a.country].filter(Boolean).map((l) => h('span', {}, l)))))
      : h('p', { class: 'u-muted u-small' }, customer.isGuest ? 'Guest customers have no saved addresses.' : 'No saved addresses.'),
  });

  const ordersTable = list.length
    ? DataTable({
      caption: 'Customer orders',
      rows: list,
      pageSize: 10,
      searchable: false,
      initialSort: { key: 'createdAt', dir: 'desc' },
      onRowClick: (o) => go(`/orders/${o.id}`),
      columns: [
        { key: 'number', label: 'Order', sortable: true, render: (o) => h('a', { class: 'a-strong-link', href: href(`/orders/${o.id}`) }, o.number || o.id) },
        { key: 'createdAt', label: 'Date', sortable: true, render: (o) => fmtDate(o.createdAt) },
        { key: 'items', label: 'Items', align: 'right', sortable: true, sortValue: orderUnits, render: (o) => number(orderUnits(o)) },
        { key: 'total', label: 'Total', align: 'right', sortable: true, sortValue: orderTotal, render: (o) => money(orderTotal(o)) },
        { key: 'status', label: 'Status', sortable: true, render: (o) => statusPill(o.status) },
      ],
    })
    : emptyBlock({ iconName: 'cart', title: 'No orders yet' });

  return h('div', { class: 'a-page' },
    pageHeader({
      title: customer.name,
      subtitle: customer.email || (customer.isGuest ? 'Guest customer' : ''),
      back: { href: href('/customers'), label: 'Customers' },
    }),
    h('div', { class: 'a-kpi-grid' },
      kpiCard({ label: 'Lifetime spend', value: money(customer.spent), iconName: 'chart' }),
      kpiCard({ label: 'Orders', value: number(customer.orders), iconName: 'cart' }),
      kpiCard({ label: 'Avg. order value', value: customer.aov ? money(customer.aov) : '—', iconName: 'tag' }),
      kpiCard({ label: 'Units bought', value: number(units), iconName: 'box' })),
    h('div', { class: 'a-grid a-grid--2-1' },
      h('div', { class: 'a-stack' },
        panel({
          title: 'Spend over the last 12 months',
          body: h('div', { class: 'a-chart-box' }, barChart(monthlySpend(list), { height: 220, yFormat: (v) => `$${compactNumber(v)}`, tooltipFormat: (v) => money(Math.round(v * 100)), title: 'Monthly spend' })),
        }),
        panel({ title: 'Order history', flush: true, body: ordersTable })),
      h('div', { class: 'a-stack' },
        profile,
        panel({
          title: 'Favourite categories',
          body: catData.length
            ? h('div', { class: 'a-chart-box' }, donutChart(catData, { width: 360, height: 200, valueFormat: (v) => `$${compactNumber(v)}`, centerLabel: 'Spent' }))
            : h('p', { class: 'u-muted u-small' }, 'No purchases yet.'),
        }),
        addrPanel)));
}
