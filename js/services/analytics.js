/**
 * @file Admin analytics over the orders table.
 *
 * Synthetic history: dashboards need data, so when fewer than 50 orders
 * exist, `ensureHistory()` (called by every report) generates ~4 months of
 * fake orders from a fixed PRNG seed plus a set of fake customers
 * ("Customer 001", customer001@example.com, no password => cannot log in).
 * The *shape* (counts, products, amounts, statuses) is deterministic for a
 * given catalog; dates are laid out relative to "today" so charts always
 * show recent activity. Synthetic rows carry `synthetic: true`, never touch
 * inventory, and are wiped by db.reset() like everything else.
 *
 * Revenue counts orders that are not cancelled/refunded; amounts are cents.
 */

import {
  T, TABLES, ready, rng, dayKey, orderDate, nowIso
} from './_internal.js';
import { calcTotals } from './pricing.js';
import { listCategories } from './catalog.js';
import { shippingMethods } from '../data/shipping.js';

const MIN_ORDERS = 50;
const HISTORY_DAYS = 120;
const FAKE_CUSTOMERS = 80;
const SEED = 'shoplite-analytics-v1';
const DAY = 86400000;
const EXCLUDED = new Set(['cancelled', 'refunded']);

/* ------------------------------------------------------------------------ */
/* Synthetic history                                                        */
/* ------------------------------------------------------------------------ */

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Status + history for an order of a given age, deterministic via r(). */
function lifecycle(placed, ageDays, r) {
  const roll = r();
  let path;
  if (ageDays > 10) {
    if (roll < 0.04) path = ['pending', 'paid', 'cancelled'];
    else if (roll < 0.07) path = ['pending', 'paid', 'processing', 'shipped', 'delivered', 'refunded'];
    else path = ['pending', 'paid', 'processing', 'shipped', 'delivered'];
  } else if (ageDays > 4) {
    path = roll < 0.5
      ? ['pending', 'paid', 'processing', 'shipped', 'delivered']
      : ['pending', 'paid', 'processing', 'shipped'];
  } else if (ageDays >= 1) {
    path = roll < 0.5 ? ['pending', 'paid', 'processing'] : ['pending', 'paid', 'processing', 'shipped'];
  } else {
    path = ['pending', 'paid'];
  }
  const now = Date.now();
  // Space the steps out over the order's age but never into the future.
  const offsets = { pending: 0, paid: 0.002, processing: 0.6, shipped: 1.5, delivered: 4.5, cancelled: 0.3, refunded: 8 };
  const history = path.map((status) => ({
    status,
    at: new Date(Math.min(now, placed + offsets[status] * DAY)).toISOString(),
    note: status === 'pending' ? 'Order placed' : '',
    by: null
  }));
  return { status: path[path.length - 1], history };
}

/**
 * Generate synthetic customers and orders if the store has < 50 orders.
 * Idempotent: does nothing once enough orders exist.
 * @returns {Promise<{generated: number}>}
 */
export async function ensureHistory() {
  await ready(0);
  const ordersT = T(TABLES.orders);
  const existing = ordersT.all();
  if (existing.length >= MIN_ORDERS) return { generated: 0 };

  const products = T(TABLES.products).all().filter((p) => p.active !== false && p.price > 0);
  if (!products.length) return { generated: 0 };
  const r = rng(SEED);
  const today = startOfToday();

  // Customers: reuse existing synthetic ones (if a previous run was partial).
  const usersT = T(TABLES.users);
  let customers = usersT.where((u) => u.synthetic);
  if (!customers.length) {
    const fresh = [];
    for (let i = 1; i <= FAKE_CUSTOMERS; i++) {
      const n = String(i).padStart(3, '0');
      const joined = today - Math.floor(r() * (HISTORY_DAYS + 90)) * DAY - Math.floor(r() * DAY);
      fresh.push({
        id: `u_syn_${n}`,
        name: `Customer ${n}`,
        email: `customer${n}@example.com`,
        role: 'customer',
        synthetic: true,
        salt: null,
        passwordHash: null,
        createdAt: new Date(joined).toISOString()
      });
    }
    usersT.replaceAll(usersT.all().concat(fresh));
    customers = fresh;
  }
  // Pareto-ish customer weights: a few customers order often.
  const weights = customers.map((_, i) => 1 / (1 + i * 0.08));
  const wTotal = weights.reduce((a, b) => a + b, 0);
  const pickCustomer = () => {
    let x = r() * wTotal;
    for (let i = 0; i < customers.length; i++) {
      x -= weights[i];
      if (x <= 0) return customers[i];
    }
    return customers[customers.length - 1];
  };
  // Products weighted by rating & review volume.
  const pw = products.map((p) => 0.2 + (p.rating || 3) * Math.log2(2 + (p.reviewCount || 0)) + (p.featured ? 3 : 0));
  const pTotal = pw.reduce((a, b) => a + b, 0);
  const pickProduct = () => {
    let x = r() * pTotal;
    for (let i = 0; i < products.length; i++) {
      x -= pw[i];
      if (x <= 0) return products[i];
    }
    return products[products.length - 1];
  };

  let maxNum = 100229;
  for (const o of existing) {
    const num = Number(String(o.number || '').replace(/^SL-/, ''));
    if (Number.isFinite(num) && num > maxNum) maxNum = num;
  }
  const methods = Array.isArray(shippingMethods) && shippingMethods.length
    ? shippingMethods : [{ id: 'standard', priceCents: 599, freeOver: 5000 }];

  const rows = [];
  for (let d = HISTORY_DAYS; d >= 0; d--) {
    const date = new Date(today - d * DAY);
    const dow = date.getDay();
    const trend = 1 + (HISTORY_DAYS - d) / HISTORY_DAYS * 0.8; // growth
    const weekly = dow === 0 || dow === 6 ? 1.35 : dow === 1 ? 0.85 : 1;
    const expected = 2.2 * trend * weekly;
    const count = Math.max(0, Math.round(expected + (r() - 0.5) * 2.5));
    for (let k = 0; k < count; k++) {
      const customer = pickCustomer();
      const placed = date.getTime() + Math.floor((8 + r() * 14) * 3600000);
      if (placed > Date.now()) continue; // today: only orders "so far"
      const customerJoin = Date.parse(customer.createdAt);
      if (customerJoin > placed) continue; // keep chronology plausible
      const lineCount = 1 + Math.floor(r() * r() * 4);
      const lines = [];
      for (let j = 0; j < lineCount; j++) {
        const p = pickProduct();
        const existingLine = lines.find((l) => l.productId === p.id);
        if (existingLine) {
          existingLine.qty += 1;
          continue;
        }
        lines.push({
          productId: p.id, name: p.name, sku: p.sku, price: p.price,
          qty: r() < 0.85 ? 1 : 2,
          color: p.colors && p.colors.length ? String(p.colors[0].name ?? p.colors[0]) : null,
          size: p.sizes && p.sizes.length ? String(p.sizes[Math.floor(r() * p.sizes.length)]) : null,
          categoryId: p.categoryId, brandId: p.brandId
        });
      }
      const method = methods[r() < 0.8 ? 0 : Math.min(methods.length - 1, 1)];
      const coupon = r() < 0.12 ? { code: 'SYNTH10', type: 'percent', value: 10, active: true } : null;
      const t = calcTotals({ lines, coupon, shippingMethod: method, region: null, now: placed });
      const { status, history } = lifecycle(placed, (Date.now() - placed) / DAY, r);
      maxNum += 1;
      rows.push({
        id: `o_syn_${maxNum}`,
        number: `SL-${maxNum}`,
        userId: customer.id,
        email: customer.email,
        customerName: customer.name,
        lines,
        totals: { subtotal: t.subtotal, discount: t.discount, shipping: t.shipping, tax: t.tax, total: t.total },
        couponCode: coupon ? coupon.code : null,
        address: {
          name: customer.name, line1: `${100 + Math.floor(r() * 899)} Example St`, line2: '',
          city: 'Sampleville', region: '', postalCode: '12345', country: 'US', phone: ''
        },
        shippingMethodId: method.id,
        payment: { brand: r() < 0.6 ? 'Visa' : 'Mastercard', last4: String(1000 + Math.floor(r() * 8999)) },
        status,
        history,
        synthetic: true,
        placedAt: new Date(placed).toISOString(),
        createdAt: new Date(placed).toISOString(),
        updatedAt: history[history.length - 1].at
      });
    }
  }
  ordersT.replaceAll(existing.concat(rows));
  return { generated: rows.length };
}

/* ------------------------------------------------------------------------ */
/* Reports                                                                  */
/* ------------------------------------------------------------------------ */

async function loadOrders() {
  await ensureHistory();
  await ready();
  return T(TABLES.orders).all();
}

function counts(o) {
  return !EXCLUDED.has(o.status);
}

function revenueOf(o) {
  return o.totals && Number.isFinite(o.totals.total) ? o.totals.total : 0;
}

function inWindow(o, from, to) {
  const t = Date.parse(orderDate(o));
  return t >= from && t < to;
}

/**
 * Daily revenue and order counts for the last `days` days (today included),
 * with zero-filled gaps.
 * @param {number} [days=30]
 * @returns {Promise<{date: string, revenue: number, orders: number}[]>}
 */
export async function salesByDay(days = 30) {
  const n = Math.max(1, Math.min(366, Math.floor(Number(days) || 30)));
  const orders = await loadOrders();
  const today = startOfToday();
  const buckets = new Map();
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const key = dayKey(new Date(today - i * DAY + 12 * 3600000)); // noon avoids DST edges
    const row = { date: key, revenue: 0, orders: 0 };
    buckets.set(key, row);
    out.push(row);
  }
  for (const o of orders) {
    if (!counts(o)) continue;
    const b = buckets.get(dayKey(new Date(orderDate(o))));
    if (!b) continue;
    b.revenue += revenueOf(o);
    b.orders += 1;
  }
  return out;
}

/**
 * Best selling products by revenue.
 * @param {number} [n=10]
 * @param {{days?: number}} [opts] restrict to the last N days
 * @returns {Promise<{productId: string, name: string, qty: number, revenue: number, orders: number, product: object|null}[]>}
 */
export async function topProducts(n = 10, opts = {}) {
  const orders = await loadOrders();
  const from = opts.days ? startOfToday() - (opts.days - 1) * DAY : -Infinity;
  const map = new Map();
  for (const o of orders) {
    if (!counts(o) || Date.parse(orderDate(o)) < from) continue;
    for (const l of o.lines || []) {
      const cur = map.get(l.productId) || { productId: l.productId, name: l.name, qty: 0, revenue: 0, orders: 0 };
      cur.qty += l.qty;
      cur.revenue += l.price * l.qty;
      cur.orders += 1;
      map.set(l.productId, cur);
    }
  }
  const products = T(TABLES.products);
  return [...map.values()]
    .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
    .slice(0, n)
    .map((x) => ({ ...x, product: products.find(x.productId) || null }));
}

/**
 * Merchandise revenue grouped by top-level category (for donut charts).
 * @returns {Promise<{categoryId: string, name: string, revenue: number, qty: number, share: number}[]>}
 */
export async function revenueByCategory() {
  const orders = await loadOrders();
  const cats = new Map(listCategories().map((c) => [c.id, c]));
  const products = T(TABLES.products);
  const rootOf = (id) => {
    let cur = cats.get(id);
    const seen = new Set();
    while (cur && cur.parentId && cats.has(cur.parentId) && !seen.has(cur.id)) {
      seen.add(cur.id);
      cur = cats.get(cur.parentId);
    }
    return cur ? cur.id : id || 'uncategorized';
  };
  const map = new Map();
  let total = 0;
  for (const o of orders) {
    if (!counts(o)) continue;
    for (const l of o.lines || []) {
      const catId = l.categoryId || products.find(l.productId)?.categoryId;
      const root = rootOf(catId);
      const cur = map.get(root) || { categoryId: root, name: cats.get(root)?.name || 'Other', revenue: 0, qty: 0 };
      const amt = l.price * l.qty;
      cur.revenue += amt;
      cur.qty += l.qty;
      total += amt;
      map.set(root, cur);
    }
  }
  return [...map.values()]
    .map((x) => ({ ...x, share: total ? x.revenue / total : 0 }))
    .sort((a, b) => b.revenue - a.revenue);
}

/** Deterministic visitor estimate for a day (for the conversion KPI). */
function sessionsFor(day, ordersThatDay) {
  const r = rng(`${SEED}:${day}`);
  return Math.max(1, Math.round(ordersThatDay * (28 + r() * 16) + 40 + r() * 60));
}

function periodStats(orders, from, to) {
  let revenue = 0;
  let count = 0;
  const buyers = new Set();
  const perDay = new Map();
  for (const o of orders) {
    if (!inWindow(o, from, to)) continue;
    const key = dayKey(new Date(orderDate(o)));
    perDay.set(key, (perDay.get(key) || 0) + 1);
    if (!counts(o)) continue;
    revenue += revenueOf(o);
    count += 1;
    buyers.add(o.userId || o.email || o.id);
  }
  let sessions = 0;
  for (let t = from; t < to; t += DAY) {
    const key = dayKey(new Date(t + 12 * 3600000));
    sessions += sessionsFor(key, perDay.get(key) || 0);
  }
  return {
    revenue,
    orders: count,
    aov: count ? Math.round(revenue / count) : 0,
    customers: buyers.size,
    conversion: sessions ? Math.round((count / sessions) * 10000) / 10000 : 0,
    sessions
  };
}

function change(cur, prev) {
  if (!prev) return cur ? 1 : 0;
  return Math.round(((cur - prev) / prev) * 1000) / 1000;
}

/**
 * Headline KPIs for the last `days` days, with the previous period and
 * relative change (ratio, e.g. 0.12 = +12%).
 * @param {number} [days=30]
 * @returns {Promise<{revenue:number, orders:number, aov:number, customers:number, conversion:number,
 *   sessions:number, previous:object, change:object, days:number}>}
 */
export async function kpis(days = 30) {
  const n = Math.max(1, Math.min(366, Math.floor(Number(days) || 30)));
  const orders = await loadOrders();
  const end = startOfToday() + DAY;
  const cur = periodStats(orders, end - n * DAY, end);
  const prev = periodStats(orders, end - 2 * n * DAY, end - n * DAY);
  return {
    ...cur,
    days: n,
    previous: prev,
    change: {
      revenue: change(cur.revenue, prev.revenue),
      orders: change(cur.orders, prev.orders),
      aov: change(cur.aov, prev.aov),
      customers: change(cur.customers, prev.customers),
      conversion: change(cur.conversion, prev.conversion)
    }
  };
}

/**
 * Customer statistics.
 * @param {{days?: number, top?: number}} [opts]
 * @returns {Promise<{total:number, withOrders:number, newCustomers:number, returning:number,
 *   repeatRate:number, avgLifetimeValue:number, avgOrdersPerCustomer:number,
 *   topCustomers:{userId:string, name:string, email:string, orders:number, spent:number, lastOrderAt:string}[],
 *   signupsByDay:{date:string, count:number}[]}>}
 */
export async function customerStats({ days = 30, top = 10 } = {}) {
  const orders = await loadOrders();
  const users = T(TABLES.users).all().filter((u) => u.role !== 'admin');
  const byId = new Map(users.map((u) => [u.id, u]));
  const per = new Map();
  for (const o of orders) {
    if (!counts(o) || !o.userId) continue;
    const cur = per.get(o.userId) || { userId: o.userId, orders: 0, spent: 0, lastOrderAt: '' };
    cur.orders += 1;
    cur.spent += revenueOf(o);
    const d = orderDate(o);
    if (d > cur.lastOrderAt) cur.lastOrderAt = d;
    per.set(o.userId, cur);
  }
  const from = startOfToday() - (days - 1) * DAY;
  const newCustomers = users.filter((u) => Date.parse(u.createdAt) >= from).length;
  const buyers = [...per.values()];
  const returning = buyers.filter((b) => b.orders > 1).length;
  const spentTotal = buyers.reduce((s, b) => s + b.spent, 0);
  const ordersTotal = buyers.reduce((s, b) => s + b.orders, 0);

  const signups = new Map();
  const today = startOfToday();
  const signupsByDay = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = dayKey(new Date(today - i * DAY + 12 * 3600000));
    const row = { date: key, count: 0 };
    signups.set(key, row);
    signupsByDay.push(row);
  }
  for (const u of users) {
    const row = u.createdAt ? signups.get(dayKey(new Date(u.createdAt))) : null;
    if (row) row.count += 1;
  }

  return {
    total: users.length,
    withOrders: buyers.length,
    newCustomers,
    returning,
    repeatRate: buyers.length ? Math.round((returning / buyers.length) * 1000) / 1000 : 0,
    avgLifetimeValue: buyers.length ? Math.round(spentTotal / buyers.length) : 0,
    avgOrdersPerCustomer: buyers.length ? Math.round((ordersTotal / buyers.length) * 100) / 100 : 0,
    topCustomers: buyers.sort((a, b) => b.spent - a.spent).slice(0, top).map((b) => ({
      ...b,
      name: byId.get(b.userId)?.name || 'Unknown',
      email: byId.get(b.userId)?.email || ''
    })),
    signupsByDay
  };
}

/**
 * Order counts per status (for the admin orders overview).
 * @returns {Promise<Object<string, number>>}
 */
export async function ordersByStatus() {
  const orders = await loadOrders();
  const out = { pending: 0, paid: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0, refunded: 0 };
  for (const o of orders) out[o.status] = (out[o.status] || 0) + 1;
  return out;
}

/**
 * Per-customer summary for admin customer pages.
 * @param {string} userId
 * @returns {Promise<{orders:number, spent:number, aov:number, firstOrderAt:string|null, lastOrderAt:string|null, generatedAt:string}>}
 */
export async function customerSummary(userId) {
  const orders = (await loadOrders()).filter((o) => o.userId === userId && counts(o));
  const dates = orders.map(orderDate).sort();
  const spent = orders.reduce((s, o) => s + revenueOf(o), 0);
  return {
    orders: orders.length,
    spent,
    aov: orders.length ? Math.round(spent / orders.length) : 0,
    firstOrderAt: dates[0] || null,
    lastOrderAt: dates[dates.length - 1] || null,
    generatedAt: nowIso()
  };
}
