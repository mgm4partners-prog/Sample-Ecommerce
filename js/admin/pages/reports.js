/**
 * Admin reports.
 *
 * Tabs (deep-linkable via `?tab=`):
 *  - sales      revenue/orders per day (or week for long ranges) for a date range
 *  - products   units, revenue and orders per product
 *  - categories revenue share per top-level category
 *  - import     CSV import of products with preview + per-row validation
 *
 * Every report can be exported as CSV. Reports are computed from orders in
 * the selected range, excluding cancelled/refunded orders.
 *
 * @module admin/pages/reports
 */
import { h } from '../../core/dom.js';
import { money, number, date as fmtDate } from '../../core/format.js';
import { DataTable } from '../table.js';
import { toCsv, downloadCsv, parseCsvObjects } from '../csv.js';
import { areaChart, barChart, donutChart, compactNumber } from '../charts.js';
import {
  allOrders, allProducts, allCategories, allBrands, indexBy, isRevenueOrder, orderTotal, orderUnits,
  createProduct, updateProduct,
} from '../adminData.js';
import {
  pageHeader, panel, segmented, kpiCard, asyncSection, toDateInput, notify, href, Button, emptyBlock, statusPill,
} from '../ui.js';

const DAY = 86400000;
const moneyShort = (v) => `$${compactNumber(v)}`;
const moneyTip = (v) => money(Math.round(v * 100));

/* ------------------------------------------------------------------------ */
/* Range helpers                                                             */
/* ------------------------------------------------------------------------ */

/**
 * Build a date range from a preset name.
 * @param {string} preset 7d | 30d | 90d | ytd | 12m
 * @returns {{from:Date, to:Date}}
 */
export function presetRange(preset, now = new Date()) {
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let from;
  switch (preset) {
    case '7d': from = new Date(to.getTime() - 6 * DAY); break;
    case '90d': from = new Date(to.getTime() - 89 * DAY); break;
    case 'ytd': from = new Date(to.getFullYear(), 0, 1); break;
    case '12m': from = new Date(to.getFullYear() - 1, to.getMonth(), to.getDate() + 1); break;
    default: from = new Date(to.getTime() - 29 * DAY);
  }
  return { from, to };
}

/** yyyy-mm-dd key in local time. */
const dayKey = (d) => toDateInput(d);

/**
 * Aggregate orders into day or week buckets across the range.
 * @param {object[]} orders revenue orders within range
 * @param {Date} from
 * @param {Date} to
 * @returns {{ bucket:'day'|'week', rows:{date:string,label:string,revenue:number,orders:number,units:number}[] }}
 */
export function bucketSales(orders, from, to) {
  const days = Math.round((to - from) / DAY) + 1;
  const bucket = days > 92 ? 'week' : 'day';
  const rows = [];
  const map = new Map();
  const step = bucket === 'week' ? 7 : 1;
  for (let t = from.getTime(); t <= to.getTime(); t += step * DAY) {
    const d = new Date(t);
    const row = { date: dayKey(d), label: fmtDate(d.toISOString()), revenue: 0, orders: 0, units: 0 };
    rows.push(row);
  }
  rows.forEach((r, i) => map.set(i, r));
  for (const o of orders) {
    const t = new Date(o.createdAt);
    const idx = Math.floor((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - from) / (step * DAY));
    const r = map.get(idx);
    if (!r) continue;
    r.revenue += orderTotal(o);
    r.orders += 1;
    r.units += orderUnits(o);
  }
  return { bucket, rows };
}

/* ------------------------------------------------------------------------ */
/* CSV import                                                                */
/* ------------------------------------------------------------------------ */

/** Columns understood by the importer (case-insensitive headers). */
export const IMPORT_COLUMNS = ['sku', 'name', 'price', 'compareAtPrice', 'stock', 'categoryId', 'brandId', 'description', 'tags', 'featured'];

/**
 * Validate parsed CSV records against the catalog.
 * @param {Record<string,string>[]} records
 * @param {{ products:object[], categories:object[], brands:object[] }} ctx
 * @returns {Array<{ line:number, action:'create'|'update'|'error', errors:string[], data:object, existing:object|null, raw:object }>}
 */
export function validateImport(records, { products, categories, brands }) {
  const bySku = new Map(products.filter((p) => p.sku).map((p) => [String(p.sku).toUpperCase(), p]));
  const findIn = (list, v) => {
    const s = String(v || '').trim().toLowerCase();
    if (!s) return null;
    return list.find((x) => String(x.id).toLowerCase() === s || String(x.slug || '').toLowerCase() === s || String(x.name || '').toLowerCase() === s) || null;
  };
  const seen = new Set();
  return records.map((raw, i) => {
    // Normalise header casing.
    const rec = {};
    for (const [k, v] of Object.entries(raw)) {
      const key = IMPORT_COLUMNS.find((c) => c.toLowerCase() === k.trim().toLowerCase()) || k.trim();
      rec[key] = v;
    }
    const errors = [];
    const sku = String(rec.sku || '').trim();
    const existing = sku ? bySku.get(sku.toUpperCase()) || null : null;
    const data = {};
    if (sku) {
      if (!/^[A-Za-z0-9._-]+$/.test(sku)) errors.push('SKU has invalid characters');
      if (seen.has(sku.toUpperCase())) errors.push('Duplicate SKU in file');
      seen.add(sku.toUpperCase());
      data.sku = sku;
    }
    const name = String(rec.name || '').trim();
    if (name) data.name = name;
    else if (!existing) errors.push('Name is required');
    if (rec.price !== undefined && rec.price !== '') {
      const n = Number(String(rec.price).replace(/[$,]/g, ''));
      if (!Number.isFinite(n) || n < 0) errors.push('Price must be a number ≥ 0');
      else data.price = Math.round(n * 100);
    } else if (!existing) errors.push('Price is required');
    if (rec.compareAtPrice) {
      const n = Number(String(rec.compareAtPrice).replace(/[$,]/g, ''));
      if (!Number.isFinite(n) || n < 0) errors.push('Compare-at price must be a number');
      else data.compareAtPrice = Math.round(n * 100);
    }
    if (rec.stock !== undefined && rec.stock !== '') {
      const n = Number(rec.stock);
      if (!Number.isInteger(n) || n < 0) errors.push('Stock must be a whole number ≥ 0');
      else data.stock = n;
    }
    if (rec.categoryId) {
      const c = findIn(categories, rec.categoryId);
      if (!c) errors.push(`Unknown category "${rec.categoryId}"`); else data.categoryId = c.id;
    } else if (!existing) errors.push('Category is required');
    if (rec.brandId) {
      const b = findIn(brands, rec.brandId);
      if (!b) errors.push(`Unknown brand "${rec.brandId}"`); else data.brandId = b.id;
    } else if (!existing) errors.push('Brand is required');
    if (rec.description) data.description = String(rec.description);
    if (rec.tags) data.tags = String(rec.tags).split(/[|;,]/).map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (rec.featured) data.featured = /^(1|yes|true|y)$/i.test(String(rec.featured).trim());
    if (data.compareAtPrice && (data.price ?? existing?.price) >= data.compareAtPrice) delete data.compareAtPrice;
    return {
      line: i + 2, // +1 header, +1 one-based
      action: errors.length ? 'error' : existing ? 'update' : 'create',
      errors, data, existing, raw: rec,
    };
  });
}

/**
 * The import tab UI.
 * @returns {HTMLElement}
 */
function importTab() {
  const status = h('div', { class: 'a-import__result' });
  const preview = h('div', { class: 'a-import__preview' });
  const textarea = h('textarea', {
    class: 'a-input a-input--textarea a-input--mono', rows: 6, 'aria-label': 'CSV text',
    placeholder: 'sku,name,price,stock,categoryId,brandId\nSKU-DEMO-001,Demo Lamp,39.99,12,<category id or name>,<brand id or name>',
  });
  const fileInput = h('input', { type: 'file', accept: '.csv,text/csv', class: 'a-file__input', id: 'a-import-file' });

  let checked = [];

  async function runPreview(text) {
    status.replaceChildren();
    const { headers, records } = parseCsvObjects(text);
    if (!records.length) {
      preview.replaceChildren(emptyBlock({ iconName: 'list', title: 'Nothing to import', text: 'The file needs a header row and at least one data row.' }));
      return;
    }
    const unknown = headers.filter((hd) => !IMPORT_COLUMNS.some((c) => c.toLowerCase() === hd.toLowerCase()) && !['id', 'rating', 'reviewcount'].includes(hd.toLowerCase()));
    const [products, categories, brands] = await Promise.all([allProducts(), allCategories(), allBrands()]);
    checked = validateImport(records, { products, categories, brands });
    const counts = { create: 0, update: 0, error: 0 };
    checked.forEach((r) => { counts[r.action] += 1; });

    const importBtn = Button({
      text: `Import ${counts.create + counts.update} valid row${counts.create + counts.update === 1 ? '' : 's'}`,
      variant: 'primary', icon: 'check', disabled: !(counts.create + counts.update),
      onClick: () => runImport(importBtn),
    });

    preview.replaceChildren(
      h('div', { class: 'a-stat-strip' },
        h('div', { class: 'a-stat' }, h('span', { class: 'a-stat__label' }, 'Rows'), h('strong', { class: 'a-stat__value' }, String(checked.length))),
        h('div', { class: 'a-stat is-good' }, h('span', { class: 'a-stat__label' }, 'New'), h('strong', { class: 'a-stat__value' }, String(counts.create))),
        h('div', { class: 'a-stat is-info' }, h('span', { class: 'a-stat__label' }, 'Updates'), h('strong', { class: 'a-stat__value' }, String(counts.update))),
        h('div', { class: 'a-stat is-bad' }, h('span', { class: 'a-stat__label' }, 'Errors'), h('strong', { class: 'a-stat__value' }, String(counts.error)))),
      unknown.length ? h('p', { class: 'a-notice' }, `Ignored unknown columns: ${unknown.join(', ')}`) : null,
      DataTable({
        caption: 'Import preview',
        rows: checked,
        rowKey: 'line',
        pageSize: 10,
        searchable: false,
        rowClass: (r) => (r.action === 'error' ? 'is-danger' : null),
        columns: [
          { key: 'line', label: 'Line', align: 'right', width: '60px' },
          { key: 'action', label: 'Action', render: (r) => statusPill(r.action === 'error' ? 'invalid' : r.action, r.action === 'error' ? 'Error' : r.action === 'create' ? 'Create' : 'Update') },
          { key: 'sku', label: 'SKU', render: (r) => r.data.sku || r.raw.sku || '—' },
          { key: 'name', label: 'Name', render: (r) => r.data.name || r.existing?.name || r.raw.name || '—' },
          { key: 'price', label: 'Price', align: 'right', render: (r) => (r.data.price !== undefined ? money(r.data.price) : '—') },
          { key: 'stock', label: 'Stock', align: 'right', render: (r) => (r.data.stock ?? '—') },
          { key: 'errors', label: 'Problems', render: (r) => (r.errors.length ? h('ul', { class: 'a-errors' }, r.errors.map((e) => h('li', {}, e))) : h('span', { class: 'u-muted' }, 'OK')) },
        ],
      }),
      h('div', { class: 'a-import__actions' }, importBtn,
        counts.error ? h('span', { class: 'u-small u-muted' }, 'Rows with errors are skipped.') : null));
  }

  async function runImport(btn) {
    btn.setLoading?.(true);
    let created = 0;
    let updated = 0;
    const failures = [];
    for (const row of checked) {
      if (row.action === 'error') continue;
      try {
        if (row.action === 'create') {
          await createProduct({ stock: 0, ...row.data });
          created += 1;
        } else {
          // Stock changes during import go straight to the product (bulk count).
          await updateProduct(row.existing.id, row.data);
          updated += 1;
        }
      } catch (err) {
        failures.push(`Line ${row.line}: ${err?.message || err}`);
      }
    }
    btn.setLoading?.(false);
    notify(`Imported: ${created} created, ${updated} updated${failures.length ? `, ${failures.length} failed` : ''}`, failures.length ? 'warning' : 'success');
    status.replaceChildren(h('div', { class: ['a-notice', failures.length ? 'is-warning' : 'is-success'] },
      h('strong', {}, `${created} created · ${updated} updated`),
      failures.length ? h('ul', { class: 'a-errors' }, failures.map((f) => h('li', {}, f))) : null,
      h('a', { href: href('/products'), class: 'a-link-btn' }, 'Go to products')));
    preview.replaceChildren();
    checked = [];
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { notify('File is larger than 2 MB', 'error'); return; }
    const text = await file.text();
    textarea.value = text;
    runPreview(text);
  });

  const template = () => downloadCsv('product-import-template', toCsv([
    { sku: 'SKU-DEMO-001', name: 'Demo Desk Lamp', price: '39.99', compareAtPrice: '49.99', stock: 12, categoryId: '', brandId: '', description: 'A fictional lamp.', tags: 'lighting|desk', featured: 'no' },
  ], IMPORT_COLUMNS));

  return h('div', { class: 'a-stack' },
    panel({
      title: 'Import products from CSV',
      subtitle: 'Rows whose SKU matches an existing product update it; other rows create new products.',
      body: h('div', { class: 'a-stack' },
        h('div', { class: 'a-import__drop' },
          h('label', { class: 'a-file', for: 'a-import-file' }, fileInput, h('span', { class: 'a-file__label' }, 'Choose a CSV file…')),
          h('span', { class: 'u-muted u-small' }, 'or paste CSV below'),
          Button({ text: 'Download template', variant: 'ghost', size: 'sm', onClick: template })),
        textarea,
        h('p', { class: 'u-small u-muted' },
          'Columns: ', IMPORT_COLUMNS.map((c, i) => [i ? ', ' : '', h('code', {}, c)]),
          '. Category and brand accept an id, slug or name. Tags are separated by |.'),
        h('div', {}, Button({ text: 'Preview import', variant: 'secondary', onClick: () => runPreview(textarea.value) }))),
    }),
    status,
    preview);
}

/* ------------------------------------------------------------------------ */
/* Page                                                                      */
/* ------------------------------------------------------------------------ */

/**
 * Reports page.
 * @param {{ query?: Record<string,string> }} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function reportsPage(ctx = {}) {
  const query = ctx.query || {};
  let tab = ['sales', 'products', 'categories', 'import'].includes(query.tab) ? query.tab : 'sales';
  let preset = '30d';
  let { from, to } = presetRange(preset);

  const body = h('div', { class: 'a-report-body' });
  const fromInput = h('input', { type: 'date', class: 'a-input a-input--sm', value: toDateInput(from), 'aria-label': 'From date' });
  const toInput = h('input', { type: 'date', class: 'a-input a-input--sm', value: toDateInput(to), 'aria-label': 'To date' });
  const rangeError = h('span', { class: 'a-field__error' });

  const presetControl = segmented({
    label: 'Date range preset',
    value: preset,
    options: [{ value: '7d', label: '7d' }, { value: '30d', label: '30d' }, { value: '90d', label: '90d' }, { value: 'ytd', label: 'YTD' }, { value: '12m', label: '12m' }],
    onChange: (v) => {
      preset = v;
      ({ from, to } = presetRange(v));
      fromInput.value = toDateInput(from);
      toInput.value = toDateInput(to);
      rangeError.textContent = '';
      draw();
    },
  });
  const applyCustom = () => {
    const f = new Date(`${fromInput.value}T00:00:00`);
    const t = new Date(`${toInput.value}T00:00:00`);
    if (Number.isNaN(f.getTime()) || Number.isNaN(t.getTime())) { rangeError.textContent = 'Pick both dates.'; return; }
    if (f > t) { rangeError.textContent = '“From” must be before “to”.'; return; }
    if ((t - f) / DAY > 731) { rangeError.textContent = 'Maximum range is two years.'; return; }
    rangeError.textContent = '';
    from = f; to = t;
    draw();
  };
  fromInput.addEventListener('change', applyCustom);
  toInput.addEventListener('change', applyCustom);

  const rangeBar = h('div', { class: 'a-range-bar' },
    presetControl,
    h('div', { class: 'a-range-bar__dates' }, fromInput, h('span', { 'aria-hidden': 'true' }, '→'), toInput),
    rangeError);

  /** Orders that count for the current range. */
  async function rangeOrders() {
    const end = to.getTime() + DAY;
    return (await allOrders()).filter((o) => {
      const t = Date.parse(o.createdAt);
      return isRevenueOrder(o) && t >= from.getTime() && t < end;
    });
  }
  const rangeLabel = () => `${fmtDate(from.toISOString())} – ${fmtDate(to.toISOString())}`;
  const fileSuffix = () => `${toDateInput(from)}_${toDateInput(to)}`;

  /* Sales -------------------------------------------------------------- */
  async function salesReport() {
    const orders = await rangeOrders();
    const { bucket, rows } = bucketSales(orders, from, to);
    const revenue = orders.reduce((a, o) => a + orderTotal(o), 0);
    const units = orders.reduce((a, o) => a + orderUnits(o), 0);
    const discount = orders.reduce((a, o) => a + (o.totals?.discount || 0), 0);
    const columns = [
      { key: 'date', label: bucket === 'week' ? 'Week of' : 'Date' },
      { key: 'orders', label: 'Orders' },
      { key: 'units', label: 'Units' },
      { key: 'revenue', label: 'Revenue', value: (r) => (r.revenue / 100).toFixed(2) },
      { key: 'aov', label: 'AOV', value: (r) => (r.orders ? r.revenue / r.orders / 100 : 0).toFixed(2) },
    ];
    return h('div', { class: 'a-stack' },
      h('div', { class: 'a-kpi-grid' },
        kpiCard({ label: 'Revenue', value: money(revenue), iconName: 'chart' }),
        kpiCard({ label: 'Orders', value: number(orders.length), iconName: 'cart' }),
        kpiCard({ label: 'Avg. order value', value: money(orders.length ? Math.round(revenue / orders.length) : 0), iconName: 'tag' }),
        kpiCard({ label: 'Units sold', value: number(units), hint: discount ? `${money(discount)} discounted` : '', iconName: 'box' })),
      panel({
        title: `Revenue by ${bucket}`,
        subtitle: rangeLabel(),
        actions: [Button({ text: 'Export CSV', variant: 'secondary', size: 'sm', icon: 'list', onClick: () => downloadCsv(`sales_${fileSuffix()}`, toCsv(rows, columns)) })],
        body: h('div', { class: 'a-chart-box' }, areaChart({ labels: rows.map((r) => r.label), series: [{ name: 'Revenue', values: rows.map((r) => r.revenue / 100) }] }, { height: 280, yFormat: moneyShort, tooltipFormat: moneyTip, title: 'Revenue' })),
      }),
      panel({
        title: `Orders by ${bucket}`,
        body: h('div', { class: 'a-chart-box' }, barChart({ labels: rows.map((r) => r.label), series: [{ name: 'Orders', values: rows.map((r) => r.orders) }, { name: 'Units', values: rows.map((r) => r.units) }] }, { height: 240, title: 'Orders and units' })),
      }),
      panel({
        title: 'Breakdown',
        flush: true,
        body: DataTable({
          caption: 'Sales breakdown',
          rows: rows.slice().reverse(),
          rowKey: 'date',
          searchable: false,
          pageSize: 15,
          columns: [
            { key: 'label', label: bucket === 'week' ? 'Week of' : 'Date', sortable: true, sortValue: (r) => r.date },
            { key: 'orders', label: 'Orders', align: 'right', sortable: true, render: (r) => number(r.orders) },
            { key: 'units', label: 'Units', align: 'right', sortable: true, render: (r) => number(r.units) },
            { key: 'revenue', label: 'Revenue', align: 'right', sortable: true, render: (r) => money(r.revenue) },
            { key: 'aov', label: 'AOV', align: 'right', sortable: true, sortValue: (r) => (r.orders ? r.revenue / r.orders : 0), render: (r) => (r.orders ? money(Math.round(r.revenue / r.orders)) : '—') },
          ],
        }),
      }));
  }

  /* Products ----------------------------------------------------------- */
  async function productsReport() {
    const [orders, products, categories] = await Promise.all([rangeOrders(), allProducts(), allCategories()]);
    const productsById = indexBy(products);
    const catsById = indexBy(categories);
    const map = new Map();
    for (const o of orders) {
      for (const l of o.lines || []) {
        const r = map.get(l.productId) || { id: l.productId, name: l.name, sku: l.sku, units: 0, revenue: 0, orders: 0 };
        r.units += l.qty || 0;
        r.revenue += (l.price || 0) * (l.qty || 0);
        r.orders += 1;
        map.set(l.productId, r);
      }
    }
    const rows = [...map.values()].map((r) => {
      const p = productsById.get(r.id);
      return { ...r, category: catsById.get(p?.categoryId)?.name || '—', stock: p?.stock ?? null, avgPrice: r.units ? Math.round(r.revenue / r.units) : 0 };
    }).sort((a, b) => b.revenue - a.revenue);
    if (!rows.length) return emptyBlock({ iconName: 'chart', title: 'No product sales in this range' });
    const columns = ['sku', 'name', 'category', 'units', 'orders',
      { key: 'revenue', label: 'revenue', value: (r) => (r.revenue / 100).toFixed(2) },
      { key: 'avgPrice', label: 'avgPrice', value: (r) => (r.avgPrice / 100).toFixed(2) }, 'stock'];
    return h('div', { class: 'a-stack' },
      panel({
        title: 'Top 10 products by revenue',
        subtitle: rangeLabel(),
        actions: [Button({ text: 'Export CSV', variant: 'secondary', size: 'sm', icon: 'list', onClick: () => downloadCsv(`products_${fileSuffix()}`, toCsv(rows, columns)) })],
        body: h('div', { class: 'a-chart-box' }, barChart(rows.slice(0, 10).map((r) => ({ label: r.name, value: r.revenue / 100 })), { horizontal: true, valueLabels: true, yFormat: moneyShort, tooltipFormat: moneyTip, title: 'Top products' })),
      }),
      panel({
        title: `${number(rows.length)} products sold`,
        flush: true,
        body: DataTable({
          caption: 'Product sales',
          rows,
          pageSize: 20,
          initialSort: { key: 'revenue', dir: 'desc' },
          columns: [
            { key: 'name', label: 'Product', sortable: true, render: (r) => h('a', { href: href(`/products/${r.id}`) }, r.name) },
            { key: 'sku', label: 'SKU', sortable: true },
            { key: 'category', label: 'Category', sortable: true },
            { key: 'units', label: 'Units', align: 'right', sortable: true, defaultDir: 'desc', searchable: false, render: (r) => number(r.units) },
            { key: 'orders', label: 'Orders', align: 'right', sortable: true, defaultDir: 'desc', searchable: false, render: (r) => number(r.orders) },
            { key: 'avgPrice', label: 'Avg. price', align: 'right', sortable: true, searchable: false, render: (r) => money(r.avgPrice) },
            { key: 'revenue', label: 'Revenue', align: 'right', sortable: true, defaultDir: 'desc', searchable: false, render: (r) => h('strong', {}, money(r.revenue)) },
            { key: 'stock', label: 'Stock left', align: 'right', sortable: true, searchable: false },
          ],
        }),
      }));
  }

  /* Categories --------------------------------------------------------- */
  async function categoriesReport() {
    const [orders, products, categories] = await Promise.all([rangeOrders(), allProducts(), allCategories()]);
    const productsById = indexBy(products);
    const catsById = indexBy(categories);
    const rootOf = (id) => {
      let c = catsById.get(id);
      const seen = new Set();
      while (c?.parentId && catsById.has(c.parentId) && !seen.has(c.id)) { seen.add(c.id); c = catsById.get(c.parentId); }
      return c;
    };
    const map = new Map();
    for (const o of orders) {
      for (const l of o.lines || []) {
        const c = rootOf(productsById.get(l.productId)?.categoryId);
        const key = c?.id || 'other';
        const r = map.get(key) || { id: key, name: c?.name || 'Other', units: 0, revenue: 0, products: new Set() };
        r.units += l.qty || 0;
        r.revenue += (l.price || 0) * (l.qty || 0);
        r.products.add(l.productId);
        map.set(key, r);
      }
    }
    const total = [...map.values()].reduce((a, r) => a + r.revenue, 0);
    const rows = [...map.values()].map((r) => ({ ...r, products: r.products.size, share: total ? r.revenue / total : 0 })).sort((a, b) => b.revenue - a.revenue);
    if (!rows.length) return emptyBlock({ iconName: 'chart', title: 'No category sales in this range' });
    const columns = ['name', 'units', 'products',
      { key: 'revenue', label: 'revenue', value: (r) => (r.revenue / 100).toFixed(2) },
      { key: 'share', label: 'share', value: (r) => (r.share * 100).toFixed(1) }];
    return h('div', { class: 'a-grid a-grid--1-2' },
      panel({
        title: 'Revenue share',
        subtitle: rangeLabel(),
        body: h('div', { class: 'a-chart-box' }, donutChart(rows.map((r) => ({ label: r.name, value: r.revenue / 100 })), { valueFormat: moneyShort, centerLabel: 'Revenue', maxSlices: 8 })),
      }),
      panel({
        title: 'By category',
        flush: true,
        actions: [Button({ text: 'Export CSV', variant: 'secondary', size: 'sm', icon: 'list', onClick: () => downloadCsv(`categories_${fileSuffix()}`, toCsv(rows, columns)) })],
        body: DataTable({
          caption: 'Category sales',
          rows,
          searchable: false,
          pageSize: 20,
          initialSort: { key: 'revenue', dir: 'desc' },
          columns: [
            { key: 'name', label: 'Category', sortable: true },
            { key: 'products', label: 'Products', align: 'right', sortable: true },
            { key: 'units', label: 'Units', align: 'right', sortable: true, render: (r) => number(r.units) },
            { key: 'revenue', label: 'Revenue', align: 'right', sortable: true, render: (r) => money(r.revenue) },
            {
              key: 'share', label: 'Share', sortable: true,
              render: (r) => h('div', { class: 'a-share' },
                h('span', { class: 'a-share__bar', style: { width: `${Math.max(2, r.share * 100)}%` } }),
                h('span', { class: 'a-share__text' }, `${(r.share * 100).toFixed(1)}%`)),
            },
          ],
        }),
      }));
  }

  /** Render the active tab. */
  function draw() {
    rangeBar.hidden = tab === 'import';
    if (tab === 'import') { body.replaceChildren(importTab()); return; }
    const builder = { sales: salesReport, products: productsReport, categories: categoriesReport }[tab];
    body.replaceChildren(asyncSection(builder));
  }

  const tabs = segmented({
    label: 'Report',
    value: tab,
    options: [
      { value: 'sales', label: 'Sales' },
      { value: 'products', label: 'Products' },
      { value: 'categories', label: 'Categories' },
      { value: 'import', label: 'Import' },
    ],
    onChange: (v) => {
      tab = v;
      // Keep the URL deep-linkable without triggering a re-route.
      history.replaceState(history.state, '', `${location.pathname}${location.search}#/reports?tab=${v}`);
      draw();
    },
  });

  draw();
  return h('div', { class: 'a-page' },
    pageHeader({ title: 'Reports', subtitle: 'Analyse sales over any period and move data in and out as CSV.', actions: [tabs] }),
    rangeBar,
    body);
}
