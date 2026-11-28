/**
 * Admin review moderation: filter by status and star rating, read the full
 * text, approve / hide / delete individually or in bulk. A distribution
 * chart summarises ratings across the store.
 *
 * Uses the reviews service admin helpers (listAllReviews, setReviewStatus,
 * deleteReview) so product rating aggregates stay in sync.
 * "Hide" maps to the service status `rejected`.
 *
 * @module admin/pages/reviews
 */
import { h } from '../../core/dom.js';
import { date as fmtDate, number, truncate } from '../../core/format.js';
import { listAllReviews, setReviewStatus, deleteReview } from '../../services/reviews.js';
import { DataTable } from '../table.js';
import { barChart } from '../charts.js';
import { allProducts, indexBy } from '../adminData.js';
import {
  pageHeader, panel, statusPill, asyncSection, href, notify, confirmDialog, segmented, iconButton,
} from '../ui.js';

/** Display labels for review statuses. */
const STATUS_LABEL = { approved: 'Approved', pending: 'Pending', rejected: 'Hidden' };

/**
 * Star string, e.g. ★★★☆☆.
 * @param {number} n
 * @returns {HTMLElement}
 */
function stars(n) {
  const v = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
  return h('span', { class: 'a-stars', 'aria-label': `${v} out of 5 stars`, title: `${v}/5` },
    h('span', { class: 'a-stars__on', 'aria-hidden': 'true' }, '★'.repeat(v)),
    h('span', { class: 'a-stars__off', 'aria-hidden': 'true' }, '★'.repeat(5 - v)));
}

/**
 * Reviews page.
 * @param {{ query?: Record<string,string> }} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function reviewsPage(ctx = {}) {
  const query = ctx.query || {};
  let status = ['approved', 'pending', 'rejected'].includes(query.status) ? query.status : 'all';
  let rating = query.rating ? Number(query.rating) : 0;

  const content = asyncSection(async (reload) => {
    const [reviews, products] = await Promise.all([listAllReviews(), allProducts()]);
    const productsById = indexBy(products);
    const stateOf = (r) => r.status || 'approved';
    const rows = () => reviews.filter((r) => (status === 'all' || stateOf(r) === status) && (!rating || Math.round(r.rating) === rating));

    /** Run a moderation action across reviews and report. */
    const moderate = async (list, newStatus) => {
      let ok = 0;
      for (const r of list) {
        if (stateOf(r) === newStatus) continue;
        try { await setReviewStatus(r.id, newStatus); ok += 1; } catch (err) { console.warn(err); }
      }
      notify(`${ok} review${ok === 1 ? '' : 's'} ${newStatus === 'approved' ? 'approved' : newStatus === 'rejected' ? 'hidden' : 'set to pending'}`, 'success');
      reload();
    };
    const remove = async (list) => {
      const yes = await confirmDialog({
        title: `Delete ${list.length} review${list.length === 1 ? '' : 's'}?`,
        message: 'Deleted reviews are gone for good. Hiding keeps them for your records.',
        confirmText: 'Delete', danger: true,
      });
      if (!yes) return false;
      for (const r of list) await deleteReview(r.id);
      notify(`${list.length} deleted`, 'success');
      reload();
      return true;
    };

    // Distribution of ratings (all statuses).
    const dist = [5, 4, 3, 2, 1].map((n) => ({ label: `${n}★`, value: reviews.filter((r) => Math.round(r.rating) === n).length }));
    const avg = reviews.length ? reviews.reduce((a, r) => a + (Number(r.rating) || 0), 0) / reviews.length : 0;

    const statusTabs = segmented({
      label: 'Review status',
      value: status,
      options: [
        { value: 'all', label: 'All', count: reviews.length },
        { value: 'pending', label: 'Pending', count: reviews.filter((r) => stateOf(r) === 'pending').length },
        { value: 'approved', label: 'Approved', count: reviews.filter((r) => stateOf(r) === 'approved').length },
        { value: 'rejected', label: 'Hidden', count: reviews.filter((r) => stateOf(r) === 'rejected').length },
      ],
      onChange: (v) => { status = v; dt.dataTable.setRows(rows()); },
    });
    const ratingSelect = h('select', {
      class: 'a-input a-input--select a-input--sm', 'aria-label': 'Filter by rating',
      onChange: (e) => { rating = Number(e.target.value); dt.dataTable.setRows(rows()); },
    }, h('option', { value: 0 }, 'All ratings'), [5, 4, 3, 2, 1].map((n) => h('option', { value: n, selected: n === rating }, `${n} star${n > 1 ? 's' : ''}`)));

    const dt = DataTable({
      caption: 'Reviews',
      rows: rows(),
      pageSize: 15,
      selectable: true,
      searchPlaceholder: 'Search title, text, author, product…',
      initialSort: { key: 'createdAt', dir: 'desc' },
      toolbar: [ratingSelect],
      rowClass: (r) => (stateOf(r) === 'rejected' ? 'is-muted' : stateOf(r) === 'pending' ? 'is-warning' : null),
      columns: [
        { key: 'rating', label: 'Rating', sortable: true, searchable: false, width: '110px', render: (r) => stars(r.rating) },
        {
          key: 'title', label: 'Review',
          searchValue: (r) => `${r.title} ${r.body} ${r.author} ${productsById.get(r.productId)?.name || ''}`,
          render: (r) => {
            const long = String(r.body || '').length > 140;
            const body = h('p', { class: 'a-review__body' }, long ? truncate(r.body, 140) : r.body);
            return h('div', { class: 'a-review' },
              h('strong', { class: 'a-review__title' }, r.title || '(no title)'),
              body,
              long ? h('button', {
                type: 'button', class: 'a-link-btn u-small',
                onClick: (e) => {
                  const open = body.dataset.open === '1';
                  body.textContent = open ? truncate(r.body, 140) : r.body;
                  body.dataset.open = open ? '0' : '1';
                  e.currentTarget.textContent = open ? 'Read more' : 'Show less';
                },
              }, 'Read more') : null);
          },
        },
        {
          key: 'productId', label: 'Product', sortable: true,
          sortValue: (r) => productsById.get(r.productId)?.name,
          render: (r) => {
            const p = productsById.get(r.productId);
            return p ? h('a', { href: href(`/products/${p.id}`), class: 'u-small' }, truncate(p.name, 40)) : h('span', { class: 'u-muted u-small' }, r.productId);
          },
        },
        { key: 'author', label: 'Author', sortable: true },
        { key: 'helpful', label: 'Helpful', sortable: true, align: 'right', searchable: false, render: (r) => number(r.helpful || 0) },
        { key: 'createdAt', label: 'Date', sortable: true, searchable: false, render: (r) => fmtDate(r.createdAt) },
        { key: 'status', label: 'Status', sortable: true, searchable: false, sortValue: stateOf, render: (r) => statusPill(stateOf(r) === 'rejected' ? 'hidden' : stateOf(r), STATUS_LABEL[stateOf(r)]) },
        {
          key: 'actions', label: 'Actions', align: 'right', searchable: false,
          render: (r) => h('div', { class: 'a-row-actions' },
            stateOf(r) !== 'approved' ? iconButton({ iconName: 'check', label: 'Approve', onClick: () => moderate([r], 'approved') }) : null,
            stateOf(r) !== 'rejected' ? iconButton({ iconName: 'eye', label: 'Hide', onClick: () => moderate([r], 'rejected') }) : null,
            iconButton({ iconName: 'trash', label: 'Delete', danger: true, onClick: () => remove([r]) })),
        },
      ],
      bulkActions: [
        { label: 'Approve', icon: 'check', onClick: (sel) => moderate(sel, 'approved') },
        { label: 'Hide', icon: 'eye', onClick: (sel) => moderate(sel, 'rejected') },
        { label: 'Mark pending', onClick: (sel) => moderate(sel, 'pending') },
        { label: 'Delete', icon: 'trash', danger: true, onClick: (sel) => remove(sel) },
      ],
    });

    return h('div', { class: 'a-stack' },
      h('div', { class: 'a-grid a-grid--1-2' },
        panel({
          title: 'Ratings',
          subtitle: `${number(reviews.length)} reviews · average ${avg.toFixed(2)}★`,
          body: h('div', { class: 'a-chart-box' }, barChart(dist, { horizontal: true, height: 190, valueLabels: true, title: 'Rating distribution', colors: ['var(--color-warning)'] })),
        }),
        panel({
          title: 'Moderation guidelines',
          body: h('ul', { class: 'a-guidelines' },
            h('li', {}, 'Approve genuine experiences, positive or negative.'),
            h('li', {}, 'Hide reviews with personal data, spam, or off-topic content.'),
            h('li', {}, 'Delete only clear abuse — hidden reviews keep an audit trail.'),
            h('li', {}, 'Only approved reviews count toward product ratings.')),
        })),
      h('div', { class: 'a-filterbar' }, statusTabs),
      panel({ flush: true, body: dt }));
  });

  return h('div', { class: 'a-page' },
    pageHeader({ title: 'Reviews', subtitle: 'Moderate what customers say about your products.' }),
    content);
}
