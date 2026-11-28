/**
 * /account/orders — order history with status filter tabs (counts), order
 * number search, newest/oldest sort; the filter is kept in the URL query
 * (?status=shipped) so back/forward and bookmarks work.
 */
import { h, icon } from '../core/dom.js';
import { money, date, pluralize, titleCase } from '../core/format.js';
import { currentUser } from '../services/auth.js';
import { listOrders } from '../services/orders.js';
import { Badge } from '../components/Badge.js';
import { ProductImage } from '../components/ProductImage.js';
import * as catalog from '../services/catalog.js';
import {
  setTitle, requireAuth, statusTone, loadingBlock, errorBlock, empty, pushPath, withQuery, listenWhileMounted,
} from './shared.js';
import { accountLayout } from './accountLayout.js';

export const STATUSES = ['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];

/** Small product thumbnails for the first few lines of an order. */
function thumbs(order) {
  const lines = order.lines || [];
  const shown = lines.slice(0, 4).map((l) => {
    let p = null;
    try { p = typeof catalog.getProductSync === 'function' ? catalog.getProductSync(l.productId) : null; } catch { p = null; }
    return h('span', { class: 'p-order-card__thumb', title: l.name },
      p ? ProductImage({ product: p, index: 0, size: 'xs' }) : icon('box', 18));
  });
  if (lines.length > 4) shown.push(h('span', { class: 'p-order-card__thumb p-order-card__more' }, `+${lines.length - 4}`));
  return h('div', { class: 'p-order-card__thumbs' }, shown);
}

/** One order summary card. */
function orderCard(o) {
  const count = (o.lines || []).reduce((s, l) => s + l.qty, 0);
  return h('li', null, h('a', { class: 'p-order-card', href: `#/account/orders/${encodeURIComponent(o.id)}` },
    h('div', { class: 'p-order-card__head' },
      h('div', null,
        h('strong', { class: 'p-order-card__num' }, o.number),
        h('span', { class: 'u-small u-muted' }, `Placed ${date(o.createdAt)}`)),
      Badge({ text: titleCase(o.status), tone: statusTone(o.status) })),
    h('div', { class: 'p-order-card__body' },
      thumbs(o),
      h('div', { class: 'p-order-card__meta' },
        h('span', { class: 'u-small u-muted' }, `${count} ${pluralize(count, 'item')}`),
        h('strong', null, money((o.totals && o.totals.total) || 0))),
      h('span', { class: 'p-order-card__go' }, 'Details', icon('chevronRight', 16)))));
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function accountOrdersPage(ctx) {
  const redirect = requireAuth(ctx);
  if (redirect) return redirect;
  setTitle('My orders');
  const user = currentUser();

  let status = STATUSES.includes(ctx.query.status) ? ctx.query.status : 'all';
  let sort = ctx.query.sort === 'oldest' ? 'oldest' : 'newest';
  let q = '';
  let orders = [];

  const tabsEl = h('div', { class: 'p-status-tabs', role: 'tablist', 'aria-label': 'Filter by status' });
  const listEl = h('div', { class: 'p-orders__list' }, loadingBlock('Loading orders…'));
  const search = h('input', {
    type: 'search', class: 'p-input', placeholder: 'Search order #', 'aria-label': 'Search by order number',
    onInput: (e) => { q = e.target.value.trim().toLowerCase(); renderList(); },
  });
  const sortSel = h('select', {
    class: 'p-select', 'aria-label': 'Sort orders',
    onChange: (e) => { sort = e.target.value; syncUrl(); renderList(); },
  }, h('option', { value: 'newest', selected: sort === 'newest' }, 'Newest first'), h('option', { value: 'oldest', selected: sort === 'oldest' }, 'Oldest first'));

  const syncUrl = () => pushPath(withQuery('/account/orders', { status: status === 'all' ? null : status, sort: sort === 'newest' ? null : sort }), { replace: true });

  function renderTabs() {
    const counts = { all: orders.length };
    for (const o of orders) counts[o.status] = (counts[o.status] || 0) + 1;
    const keys = ['all', ...STATUSES.filter((s) => counts[s])];
    if (status !== 'all' && !keys.includes(status)) keys.push(status);
    tabsEl.replaceChildren(...keys.map((k) => h('button', {
      type: 'button', role: 'tab', class: `p-status-tab ${status === k ? 'is-active' : ''}`,
      'aria-selected': String(status === k),
      onClick: () => { status = k; syncUrl(); renderTabs(); renderList(); },
    }, k === 'all' ? 'All' : titleCase(k), h('span', { class: 'p-status-tab__count' }, String(counts[k] || 0)))));
  }

  function renderList() {
    let list = orders.filter((o) => (status === 'all' || o.status === status) && (!q || String(o.number).toLowerCase().includes(q)));
    list = list.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) * (sort === 'oldest' ? 1 : -1));
    if (!orders.length) {
      listEl.replaceChildren(empty({ icon: 'box', title: 'No orders yet', text: 'When you place an order, it will show up here.', actionText: 'Start shopping', actionHref: '#/catalog' }));
      return;
    }
    if (!list.length) {
      listEl.replaceChildren(h('div', { class: 'p-orders__none' },
        h('p', { class: 'u-muted' }, q ? `No orders match “${q}”.` : `No ${status} orders.`),
        h('button', { type: 'button', class: 'p-link', onClick: () => { status = 'all'; q = ''; search.value = ''; syncUrl(); renderTabs(); renderList(); } }, 'Show all orders')));
      return;
    }
    listEl.replaceChildren(h('ul', { class: 'p-orders__ul' }, list.map(orderCard)));
  }

  async function load() {
    listEl.replaceChildren(loadingBlock('Loading orders…'));
    try {
      orders = (await listOrders(user.id)) || [];
      renderTabs();
      renderList();
    } catch (err) {
      listEl.replaceChildren(errorBlock(err, load));
    }
  }

  const root = accountLayout({ active: 'orders', title: 'Orders', subtitle: 'Track, review and manage your orders.' },
    h('div', { class: 'p-orders__toolbar' }, tabsEl, h('div', { class: 'p-orders__tools' }, search, sortSel)),
    listEl);
  listenWhileMounted(root, 'orders:changed', load);
  load();
  return root;
}
