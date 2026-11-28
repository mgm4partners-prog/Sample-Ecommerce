/**
 * Admin customers list. Combines registered accounts with buyers who only
 * exist on orders (guest checkout / generated history), rolled up with
 * order count, lifetime spend, AOV and last order date.
 *
 * @module admin/pages/customers
 */
import { h } from '../../core/dom.js';
import { money, number, date as fmtDate, relativeTime, titleCase } from '../../core/format.js';
import { customerStats } from '../../services/analytics.js';
import { DataTable } from '../table.js';
import { toCsv, downloadCsv } from '../csv.js';
import { allOrders, allUsers, buildCustomers } from '../adminData.js';
import {
  pageHeader, panel, statusPill, asyncSection, go, href, segmented, Button, kpiCard,
} from '../ui.js';

/** CSV columns for the customer export. */
const CUSTOMER_CSV = [
  { key: 'name', label: 'Name' },
  { key: 'email', label: 'Email' },
  { key: 'role', label: 'Type' },
  { key: 'orders', label: 'Orders' },
  { key: 'spent', label: 'Lifetime spend', value: (c) => (c.spent / 100).toFixed(2) },
  { key: 'aov', label: 'AOV', value: (c) => (c.aov / 100).toFixed(2) },
  { key: 'lastOrderAt', label: 'Last order' },
  { key: 'createdAt', label: 'Customer since' },
];

/**
 * Render whatever numeric stats analytics.customerStats() returns as
 * KPI tiles (its exact shape is implementation-defined).
 * @param {*} stats
 * @returns {HTMLElement|null}
 */
function statsTiles(stats) {
  if (!stats || typeof stats !== 'object') return null;
  const entries = Object.entries(stats).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)).slice(0, 4);
  if (!entries.length) return null;
  const isMoney = (k) => /revenue|spend|spent|value|ltv|aov/i.test(k);
  const isRatio = (k, v) => /rate|ratio|share|pct|percent/i.test(k) && v <= 1;
  return h('div', { class: 'a-kpi-grid' }, entries.map(([k, v]) => kpiCard({
    label: titleCase(k.replace(/([a-z])([A-Z])/g, '$1 $2')),
    value: isMoney(k) ? money(Math.round(v)) : isRatio(k, v) ? `${(v * 100).toFixed(1)}%` : number(v),
  })));
}

/**
 * Customers page.
 * @param {{ query?: Record<string,string> }} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function customersPage(ctx = {}) {
  const query = ctx.query || {};
  let filter = 'all';

  const content = asyncSection(async () => {
    const [users, orders, stats] = await Promise.all([allUsers(), allOrders(), Promise.resolve().then(() => customerStats()).catch(() => null)]);
    const customers = buildCustomers(users, orders);
    const tests = {
      all: () => true,
      registered: (c) => !c.isGuest,
      guests: (c) => c.isGuest,
      repeat: (c) => c.orders > 1,
      none: (c) => c.orders === 0,
      admins: (c) => c.role === 'admin',
    };
    const rows = () => customers.filter(tests[filter]);

    const tabs = segmented({
      label: 'Customer type',
      value: filter,
      options: [
        { value: 'all', label: 'All', count: customers.length },
        { value: 'registered', label: 'Registered', count: customers.filter(tests.registered).length },
        { value: 'guests', label: 'Guests', count: customers.filter(tests.guests).length },
        { value: 'repeat', label: 'Repeat buyers', count: customers.filter(tests.repeat).length },
        { value: 'none', label: 'No orders', count: customers.filter(tests.none).length },
      ],
      onChange: (v) => { filter = v; table.dataTable.setRows(rows()); },
    });

    const table = DataTable({
      caption: 'Customers',
      rows: rows(),
      pageSize: 20,
      initialQuery: query.q || '',
      searchPlaceholder: 'Search name or email…',
      initialSort: { key: 'spent', dir: 'desc' },
      onRowClick: (c) => go(`/customers/${encodeURIComponent(c.id)}`),
      columns: [
        {
          key: 'name', label: 'Customer', sortable: true,
          searchValue: (c) => `${c.name} ${c.email}`,
          render: (c) => h('div', { class: 'a-person' },
            h('span', { class: 'a-user__avatar a-user__avatar--sm', 'aria-hidden': 'true' }, c.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()),
            h('div', { class: 'a-cell-stack' },
              h('a', { class: 'a-strong-link', href: href(`/customers/${encodeURIComponent(c.id)}`) }, c.name),
              h('span', { class: 'u-muted u-small' }, c.email || '—'))),
        },
        { key: 'role', label: 'Type', sortable: true, render: (c) => statusPill(c.isGuest ? 'guest' : c.role, c.isGuest ? 'Guest' : titleCase(c.role)) },
        { key: 'region', label: 'Region', sortable: true },
        { key: 'orders', label: 'Orders', sortable: true, align: 'right', searchable: false, defaultDir: 'desc', render: (c) => number(c.orders) },
        { key: 'spent', label: 'Spent', sortable: true, align: 'right', searchable: false, defaultDir: 'desc', render: (c) => h('strong', {}, money(c.spent)) },
        { key: 'aov', label: 'AOV', sortable: true, align: 'right', searchable: false, defaultDir: 'desc', render: (c) => (c.aov ? money(c.aov) : '—') },
        { key: 'lastOrderAt', label: 'Last order', sortable: true, searchable: false, defaultDir: 'desc', render: (c) => (c.lastOrderAt ? relativeTime(c.lastOrderAt) : 'Never') },
        { key: 'createdAt', label: 'Since', sortable: true, searchable: false, render: (c) => (c.createdAt ? fmtDate(c.createdAt) : '—') },
      ],
    });

    const totalSpent = customers.reduce((a, c) => a + c.spent, 0);
    const repeat = customers.filter((c) => c.orders > 1).length;
    const buyers = customers.filter((c) => c.orders > 0).length;

    return h('div', { class: 'a-stack' },
      statsTiles(stats) || h('div', { class: 'a-kpi-grid' },
        kpiCard({ label: 'Customers', value: number(customers.length), iconName: 'users' }),
        kpiCard({ label: 'Buyers', value: number(buyers) }),
        kpiCard({ label: 'Repeat rate', value: buyers ? `${((repeat / buyers) * 100).toFixed(1)}%` : '—' }),
        kpiCard({ label: 'Avg. lifetime value', value: money(buyers ? Math.round(totalSpent / buyers) : 0) })),
      h('div', { class: 'a-filterbar' }, tabs,
        Button({ text: 'Export CSV', variant: 'secondary', size: 'sm', icon: 'list', onClick: () => downloadCsv('customers', toCsv(table.dataTable.getVisibleRows(), CUSTOMER_CSV)) })),
      panel({ flush: true, body: table }));
  });

  return h('div', { class: 'a-page' },
    pageHeader({ title: 'Customers', subtitle: 'Everyone who has an account or has placed an order.' }),
    content);
}
