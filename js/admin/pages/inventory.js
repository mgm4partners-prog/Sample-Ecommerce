/**
 * Admin inventory: stock overview, low-stock filter with adjustable
 * threshold, inline stock adjustment with a reason (logged through the
 * inventory service), per-product history drawer and a recent-activity feed.
 *
 * Inline adjust syntax: "+10" / "10" adds, "-3" removes, "=25" sets an
 * exact count.
 *
 * @module admin/pages/inventory
 */
import { h, icon } from '../../core/dom.js';
import { money, number, dateTime, relativeTime } from '../../core/format.js';
import { adjustStock, stockHistory } from '../../services/inventory.js';
import { getSettings } from '../../services/settings.js';
import { DataTable } from '../table.js';
import { toCsv, downloadCsv } from '../csv.js';
import { allProducts, allRows, allCategories, indexBy } from '../adminData.js';
import {
  pageHeader, panel, stockPill, asyncSection, href, notify, segmented, Button, kpiCard, emptyBlock,
} from '../ui.js';

/** Preset reasons for stock adjustments. */
const REASONS = ['Restock', 'Stock count', 'Damaged', 'Customer return', 'Correction', 'Promotion sample'];

/**
 * Parse the inline adjustment input.
 * @param {string} raw
 * @param {number} current current stock
 * @returns {{delta:number}|{error:string}}
 */
export function parseAdjustment(raw, current) {
  const s = String(raw || '').trim().replace(/\s+/g, '');
  if (!s) return { error: 'Enter an amount' };
  const exact = /^=(\d+)$/.exec(s);
  if (exact) return { delta: Number(exact[1]) - current };
  if (!/^[+-]?\d+$/.test(s)) return { error: 'Use +n, -n or =n' };
  const delta = Number(s);
  if (delta === 0) return { error: 'Amount is zero' };
  if (current + delta < 0) return { error: `Only ${current} in stock` };
  return { delta };
}

/**
 * Inventory page.
 * @param {{ query?: Record<string,string> }} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function inventoryPage(ctx = {}) {
  const query = ctx.query || {};
  let filter = ['low', 'out', 'ok'].includes(query.filter) ? query.filter : 'all';
  let threshold = getSettings().lowStockThreshold ?? 5;
  const drawer = h('aside', { class: 'a-drawer', hidden: true, 'aria-label': 'Stock history' });

  /**
   * Open the history drawer for a product.
   * @param {object} p
   */
  async function showHistory(p) {
    const rows = (await stockHistory(p.id)) || [];
    drawer.hidden = false;
    drawer.replaceChildren(
      h('header', { class: 'a-drawer__head' },
        h('div', {}, h('h2', { class: 'a-panel__title' }, p.name), h('p', { class: 'u-small u-muted' }, `${p.sku || p.id} · ${number(p.stock)} on hand`)),
        h('button', { type: 'button', class: 'a-icon-btn', 'aria-label': 'Close history', onClick: () => { drawer.hidden = true; } }, icon('close', 18))),
      rows.length
        ? h('ol', { class: 'a-timeline' }, rows.map((r) => h('li', { class: 'a-timeline__item' },
          h('span', { class: ['a-delta', r.delta >= 0 ? 'is-up' : 'is-down'] }, `${r.delta > 0 ? '+' : ''}${r.delta}`),
          h('div', { class: 'a-timeline__content' },
            h('p', { class: 'a-timeline__title' }, r.reason || 'Adjustment', r.orderId ? h('a', { class: 'u-small', href: href(`/orders/${r.orderId}`) }, ' · order') : null),
            h('p', { class: 'u-small u-muted' }, `${r.before ?? '?'} → ${r.after ?? '?'}`),
            h('time', { class: 'a-timeline__time', datetime: r.at, title: dateTime(r.at) }, relativeTime(r.at))))))
        : emptyBlock({ iconName: 'list', title: 'No history yet', text: 'Adjustments and order deductions appear here.' }),
      h('footer', { class: 'a-drawer__foot' }, Button({ text: 'Edit product', variant: 'secondary', size: 'sm', href: href(`/products/${p.id}`) })));
    drawer.querySelector('button')?.focus();
  }

  const content = asyncSection(async (reload) => {
    const [products, categories, history] = await Promise.all([allProducts(), allCategories(), allRows('stockHistory')]);
    const live = products.filter((p) => p.status !== 'archived');
    const catsById = indexBy(categories);
    const productsById = indexBy(products);
    const stockOf = (p) => Math.max(0, Number(p.stock) || 0);
    const tests = {
      all: () => true,
      low: (p) => stockOf(p) > 0 && stockOf(p) <= threshold,
      out: (p) => stockOf(p) === 0,
      ok: (p) => stockOf(p) > threshold,
    };
    const rows = () => live.filter(tests[filter]);

    const units = live.reduce((a, p) => a + stockOf(p), 0);
    const value = live.reduce((a, p) => a + stockOf(p) * (p.price || 0), 0);

    /** Inline adjust control for one product row. */
    const adjustCell = (p) => {
      const amount = h('input', { class: 'a-input a-input--sm a-adjust__amount', placeholder: '+10', 'aria-label': `Adjust stock for ${p.name}`, inputmode: 'numeric' });
      const reason = h('select', { class: 'a-input a-input--select a-input--sm a-adjust__reason', 'aria-label': 'Reason' }, REASONS.map((r) => h('option', { value: r }, r)));
      const err = h('span', { class: 'a-adjust__error', 'aria-live': 'polite' });
      const apply = async () => {
        const parsed = parseAdjustment(amount.value, stockOf(p));
        if (parsed.error) { err.textContent = parsed.error; amount.focus(); return; }
        if (parsed.delta === 0) { err.textContent = 'No change'; return; }
        err.textContent = '';
        btn.disabled = true;
        try {
          const r = await adjustStock(p.id, parsed.delta, reason.value);
          p.stock = r?.after ?? stockOf(p) + parsed.delta;
          notify(`${p.name}: ${parsed.delta > 0 ? '+' : ''}${parsed.delta} (${reason.value}) → ${p.stock}`, 'success');
          table.dataTable.refresh();
          if (!drawer.hidden) showHistory(p);
        } catch (e) {
          err.textContent = e?.message || 'Failed';
        } finally {
          btn.disabled = false;
        }
      };
      const btn = h('button', { type: 'button', class: 'a-btn-sm', onClick: apply }, 'Apply');
      amount.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } });
      return h('div', { class: 'a-adjust', 'data-no-row-click': '' }, amount, reason, btn, err);
    };

    const thresholdInput = h('input', {
      type: 'number', min: 0, max: 1000, value: threshold, class: 'a-input a-input--sm a-input--narrow', 'aria-label': 'Low stock threshold',
      onChange: (e) => { threshold = Math.max(0, Number(e.target.value) || 0); reload(); },
    });

    const tabs = segmented({
      label: 'Stock filter',
      value: filter,
      options: [
        { value: 'all', label: 'All', count: live.length },
        { value: 'low', label: 'Low', count: live.filter(tests.low).length },
        { value: 'out', label: 'Out of stock', count: live.filter(tests.out).length },
        { value: 'ok', label: 'Healthy', count: live.filter(tests.ok).length },
      ],
      onChange: (v) => { filter = v; table.dataTable.setRows(rows()); },
    });

    const table = DataTable({
      caption: 'Inventory',
      rows: rows(),
      pageSize: 20,
      initialQuery: query.q || '',
      searchPlaceholder: 'Search product or SKU…',
      initialSort: { key: 'stock', dir: 'asc' },
      onRowClick: (p) => showHistory(p),
      rowClass: (p) => (stockOf(p) === 0 ? 'is-danger' : stockOf(p) <= threshold ? 'is-warning' : null),
      columns: [
        {
          key: 'name', label: 'Product', sortable: true,
          searchValue: (p) => `${p.name} ${p.sku}`,
          render: (p) => h('div', { class: 'a-cell-stack' },
            h('a', { class: 'a-strong-link', href: href(`/products/${p.id}`) }, p.name),
            h('span', { class: 'u-muted u-small' }, p.sku || p.id)),
        },
        { key: 'categoryId', label: 'Category', sortable: true, sortValue: (p) => catsById.get(p.categoryId)?.name, searchValue: (p) => catsById.get(p.categoryId)?.name || '', render: (p) => catsById.get(p.categoryId)?.name || '—' },
        { key: 'stock', label: 'Stock', sortable: true, searchable: false, sortValue: stockOf, render: (p) => stockPill(p.stock, threshold) },
        { key: 'value', label: 'Stock value', align: 'right', sortable: true, searchable: false, sortValue: (p) => stockOf(p) * (p.price || 0), render: (p) => money(stockOf(p) * (p.price || 0)) },
        { key: 'adjust', label: 'Adjust (+n, −n, =n)', searchable: false, render: adjustCell },
      ],
    });

    const recent = history.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 12);
    const activity = panel({
      title: 'Recent activity',
      body: recent.length
        ? h('ul', { class: 'a-timeline a-timeline--compact' }, recent.map((r) => h('li', { class: 'a-timeline__item' },
          h('span', { class: ['a-delta', r.delta >= 0 ? 'is-up' : 'is-down'] }, `${r.delta > 0 ? '+' : ''}${r.delta}`),
          h('div', { class: 'a-timeline__content' },
            h('p', { class: 'u-small u-truncate' }, productsById.get(r.productId)?.name || r.productId),
            h('p', { class: 'u-small u-muted' }, `${r.reason || 'Adjustment'} · ${relativeTime(r.at)}`)))))
        : h('p', { class: 'u-muted u-small' }, 'No stock movements yet.'),
    });

    return h('div', { class: 'a-stack' },
      h('div', { class: 'a-kpi-grid' },
        kpiCard({ label: 'Units on hand', value: number(units), iconName: 'box' }),
        kpiCard({ label: 'Inventory value', value: money(value), iconName: 'chart', hint: 'At retail price' }),
        kpiCard({ label: 'Low stock', value: number(live.filter(tests.low).length), iconName: 'warning', hint: `≤ ${threshold} units` }),
        kpiCard({ label: 'Out of stock', value: number(live.filter(tests.out).length), iconName: 'close' })),
      h('div', { class: 'a-filterbar' },
        tabs,
        h('label', { class: 'a-inline-field' }, 'Low-stock threshold', thresholdInput),
        Button({
          text: 'Export', variant: 'secondary', size: 'sm', icon: 'list',
          onClick: () => downloadCsv('inventory', toCsv(table.dataTable.getVisibleRows(), [
            'sku', 'name', 'stock',
            { key: 'price', label: 'price', value: (p) => (p.price / 100).toFixed(2) },
            { key: 'value', label: 'stockValue', value: (p) => ((stockOf(p) * p.price) / 100).toFixed(2) },
          ])),
        })),
      h('div', { class: 'a-grid a-grid--3-1' },
        panel({ flush: true, body: table }),
        h('div', { class: 'a-stack' }, drawer, activity)));
  });

  return h('div', { class: 'a-page' },
    pageHeader({ title: 'Inventory', subtitle: 'Stock levels, adjustments and history. Click a row to see its history.' }),
    content);
}
