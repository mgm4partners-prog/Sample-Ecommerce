/**
 * Admin dashboard: KPI tiles with sparklines, revenue trend, revenue by
 * category, top products, order status mix, recent orders and low stock.
 *
 * Data comes from the analytics service (which seeds historical orders when
 * the store is new) plus the orders/inventory services.
 *
 * @module admin/pages/dashboard
 */
import { h } from '../../core/dom.js';
import { money, number, percent, relativeTime, date as fmtDate } from '../../core/format.js';
import { salesByDay, topProducts, revenueByCategory, kpis } from '../../services/analytics.js';
import { lowStock } from '../../services/inventory.js';
import { getSettings } from '../../services/settings.js';
import { areaChart, barChart, donutChart, sparkline, compactNumber } from '../charts.js';
import { allOrders, allUsers, indexBy, orderCustomerName, orderTotal } from '../adminData.js';
import {
  pageHeader, panel, kpiCard, statusPill, asyncSection, href, go, emptyBlock, segmented, ORDER_STATUSES, Button,
} from '../ui.js';

/** Revenue values from analytics are cents; charts show dollars. */
const dollars = (cents) => (Number(cents) || 0) / 100;
const moneyShort = (v) => `$${compactNumber(v)}`;

/**
 * Normalise analytics.topProducts output (shape varies by implementation).
 * @param {*} rows
 * @returns {{id:string, name:string, revenue:number, units:number}[]}
 */
function normaliseTop(rows) {
  return (Array.isArray(rows) ? rows : []).map((r) => ({
    id: r.productId ?? r.id ?? r.product?.id,
    name: r.name ?? r.product?.name ?? r.productName ?? 'Unknown product',
    revenue: Number(r.revenue ?? r.total ?? r.sales ?? 0) || 0,
    units: Number(r.units ?? r.qty ?? r.quantity ?? r.sold ?? r.count ?? 0) || 0,
  }));
}

/**
 * Normalise analytics.revenueByCategory output (array or map).
 * @param {*} data
 * @returns {{label:string, value:number}[]}
 */
function normaliseCategories(data) {
  if (Array.isArray(data)) {
    return data.map((d) => ({
      label: d.name ?? d.categoryName ?? d.label ?? d.category?.name ?? d.categoryId ?? 'Other',
      value: dollars(d.revenue ?? d.value ?? d.total ?? 0),
    }));
  }
  if (data && typeof data === 'object') {
    return Object.entries(data).map(([k, v]) => ({ label: k, value: dollars(typeof v === 'object' ? v.revenue : v) }));
  }
  return [];
}

/**
 * Ratio change between two numbers (null when not computable).
 * @returns {number|null}
 */
function change(cur, prev) {
  if (!prev) return cur ? null : 0;
  return (cur - prev) / prev;
}

/**
 * Dashboard page.
 * @returns {Promise<HTMLElement>}
 */
export default async function dashboard() {
  let range = 30;
  const body = h('div', { class: 'a-dashboard' });

  const build = async () => {
    // Fetch twice the range so we can compare with the previous period.
    const [days, k, top, cats, orders, users] = await Promise.all([
      salesByDay(range * 2),
      kpis(range),
      topProducts(8, { days: range }),
      revenueByCategory(),
      allOrders(),
      allUsers(),
    ]);
    const series = Array.isArray(days) ? days : [];
    const current = series.slice(-range);
    const previous = series.slice(-range * 2, -range);
    const sumBy = (arr, key) => arr.reduce((a, d) => a + (Number(d[key]) || 0), 0);
    const revCur = sumBy(current, 'revenue');
    const revPrev = sumBy(previous, 'revenue');
    const ordCur = sumBy(current, 'orders');
    const ordPrev = sumBy(previous, 'orders');
    const aovCur = ordCur ? revCur / ordCur : 0;
    const aovPrev = ordPrev ? revPrev / ordPrev : 0;
    const settings = getSettings();
    const threshold = settings.lowStockThreshold ?? 5;
    const usersById = indexBy(users);

    // Rolling 7-day average for the trend chart.
    const avg7 = current.map((_, i) => {
      const win = current.slice(Math.max(0, i - 6), i + 1);
      return dollars(sumBy(win, 'revenue') / win.length);
    });

    const kpiGrid = h('div', { class: 'a-kpi-grid' },
      kpiCard({
        label: `Revenue · ${range}d`, value: money(k?.revenue ?? revCur), delta: k?.change?.revenue ?? change(revCur, revPrev), iconName: 'chart',
        hint: 'vs previous period',
        spark: sparkline(current.map((d) => dollars(d.revenue)), { format: moneyShort, title: 'Daily revenue' }),
      }),
      kpiCard({
        label: `Orders · ${range}d`, value: number(k?.orders ?? ordCur), delta: k?.change?.orders ?? change(ordCur, ordPrev), iconName: 'cart',
        hint: `${number(orders.length)} all time`,
        spark: sparkline(current.map((d) => d.orders), { color: 'var(--color-accent)', title: 'Daily orders' }),
      }),
      kpiCard({
        label: 'Avg. order value', value: money(Math.round(k?.aov ?? aovCur)), delta: k?.change?.aov ?? change(aovCur, aovPrev), iconName: 'tag',
        spark: sparkline(current.map((d) => (d.orders ? dollars(d.revenue / d.orders) : 0)), { color: 'var(--color-info)', format: moneyShort, title: 'Daily AOV' }),
      }),
      kpiCard({
        label: `Customers · ${range}d`, value: number(k?.customers ?? users.length), delta: k?.change?.customers ?? null, iconName: 'users',
        hint: Number.isFinite(k?.conversion) ? `Conversion ${percent(k.conversion, 1)}` : 'Buyers in period',
      }));

    const trend = panel({
      title: 'Revenue trend',
      subtitle: `Daily revenue over the last ${range} days with a 7-day average`,
      className: 'a-dashboard__trend',
      body: h('div', { class: 'a-chart-box' }, areaChart({
        labels: current.map((d) => fmtDate(d.date)),
        series: [
          { name: 'Revenue', values: current.map((d) => dollars(d.revenue)) },
          { name: '7-day avg', values: avg7, color: 'var(--color-accent)' },
        ],
      }, { height: 300, yFormat: moneyShort, tooltipFormat: (v) => money(Math.round(v * 100)), title: 'Revenue trend' })),
    });

    const catData = normaliseCategories(cats);
    const catPanel = panel({
      title: 'Revenue by category',
      body: h('div', { class: 'a-chart-box' }, donutChart(catData, {
        valueFormat: moneyShort, centerLabel: 'Revenue', title: 'Revenue by category',
      })),
    });

    const topRows = normaliseTop(top);
    const topPanel = panel({
      title: 'Top products',
      subtitle: 'By revenue',
      actions: [Button({ text: 'Reports', variant: 'ghost', size: 'sm', href: href('/reports') })],
      body: topRows.length
        ? h('div', { class: 'a-chart-box' }, barChart(topRows.map((r) => ({ label: r.name, value: dollars(r.revenue) })), {
          horizontal: true, yFormat: moneyShort, tooltipFormat: (v) => money(Math.round(v * 100)), valueLabels: true, title: 'Top products',
        }))
        : emptyBlock({ iconName: 'chart', title: 'No sales yet' }),
    });

    const statusCounts = ORDER_STATUSES.map((s) => ({
      label: s[0].toUpperCase() + s.slice(1),
      value: orders.filter((o) => o.status === s).length,
    }));
    const statusPanel = panel({
      title: 'Order status',
      subtitle: `${number(orders.length)} orders total`,
      body: h('div', { class: 'a-chart-box' }, barChart(statusCounts, { height: 240, yFormat: compactNumber, title: 'Orders by status', valueLabels: true })),
    });

    const recent = orders.slice(0, 8);
    const recentPanel = panel({
      title: 'Recent orders',
      flush: true,
      actions: [Button({ text: 'View all', variant: 'ghost', size: 'sm', href: href('/orders') })],
      body: recent.length
        ? h('ul', { class: 'a-list' }, recent.map((o) => h('li', {
          class: 'a-list__item is-clickable', tabindex: '0',
          onClick: () => go(`/orders/${o.id}`),
          onKeydown: (e) => { if (e.key === 'Enter') go(`/orders/${o.id}`); },
        },
        h('div', { class: 'a-list__main' },
          h('strong', {}, o.number || o.id),
          h('span', { class: 'u-muted u-small' }, `${orderCustomerName(o, usersById)} · ${relativeTime(o.createdAt)}`)),
        statusPill(o.status),
        h('span', { class: 'a-list__amount' }, money(orderTotal(o))))))
        : emptyBlock({ iconName: 'cart', title: 'No orders yet' }),
    });

    const low = (await lowStock(threshold)).slice(0, 8);
    const lowPanel = panel({
      title: 'Low stock',
      subtitle: `At or below ${threshold} units`,
      flush: true,
      actions: [Button({ text: 'Inventory', variant: 'ghost', size: 'sm', href: href('/inventory?filter=low') })],
      body: low.length
        ? h('ul', { class: 'a-list' }, low.map((p) => h('li', {
          class: 'a-list__item is-clickable', tabindex: '0',
          onClick: () => go(`/products/${p.id}`),
          onKeydown: (e) => { if (e.key === 'Enter') go(`/products/${p.id}`); },
        },
        h('div', { class: 'a-list__main' }, h('strong', { class: 'u-truncate' }, p.name), h('span', { class: 'u-muted u-small' }, p.sku)),
        h('span', { class: ['a-stock-num', (Number(p.stock) || 0) === 0 ? 'is-out' : 'is-low'] }, String(p.stock ?? 0)))))
        : emptyBlock({ iconName: 'check', title: 'Stock levels look healthy' }),
    });

    return h('div', { class: 'a-dashboard__grid' },
      kpiGrid,
      h('div', { class: 'a-grid a-grid--2-1' }, trend, catPanel),
      h('div', { class: 'a-grid a-grid--2' }, topPanel, statusPanel),
      h('div', { class: 'a-grid a-grid--2' }, recentPanel, lowPanel));
  };

  const rangeControl = segmented({
    label: 'Date range',
    value: '30',
    options: [{ value: '7', label: '7d' }, { value: '30', label: '30d' }, { value: '90', label: '90d' }],
    onChange: (v) => { range = Number(v); body.replaceChildren(asyncSection(build)); },
  });

  body.replaceChildren(asyncSection(build));
  return h('div', { class: 'a-page' },
    pageHeader({
      title: 'Dashboard',
      subtitle: 'How the store is doing at a glance.',
      actions: [rangeControl],
    }),
    body);
}
