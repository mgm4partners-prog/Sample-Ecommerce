/**
 * /deals — every discounted product: the shared listing fixed to
 * `onSale: true`, with a weekly countdown banner and headline stats.
 */
import { h, icon } from '../core/dom.js';
import { percent } from '../core/format.js';
import { getOnSale } from '../services/catalog.js';
import { Countdown } from '../components/Countdown.js';
import { createListing } from './listing.js';
import { setTitle, discountRatio } from './shared.js';

/**
 * Next Sunday 23:59:59 local time — the end of this week's deals.
 * @param {Date} [now]
 * @returns {Date}
 */
export function endOfWeek(now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  d.setHours(23, 59, 59, 0);
  if (d <= now) d.setDate(d.getDate() + 7);
  return d;
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function dealsPage(ctx) {
  setTitle('Deals');
  const stats = h('p', { class: 'p-deals__stat' }, 'Counting this week’s offers…');

  const intro = h('div', { class: 'p-deals__banner' },
    h('div', { class: 'p-deals__banner-text' },
      h('span', { class: 'p-deals__eyebrow' }, icon('tag', 16), 'Weekly deals'),
      h('h2', { class: 'p-deals__headline' }, 'Fresh markdowns, every week'),
      stats),
    h('div', { class: 'p-deals__timer' },
      Countdown({ to: endOfWeek().toISOString(), label: 'Deals end in' })));

  // Headline stats are best-effort and load independently of the listing.
  getOnSale(1000).then((items) => {
    const list = items || [];
    const best = list.reduce((m, p) => Math.max(m, discountRatio(p)), 0);
    stats.textContent = list.length
      ? `${list.length} products on sale — save up to ${percent(best)}.`
      : 'No deals right now — check back soon.';
  }).catch(() => { stats.textContent = 'Limited-time prices, updated weekly.'; });

  return createListing({
    ctx,
    basePath: '/deals',
    title: 'Deals & offers',
    subtitle: 'Limited-time prices on products across the store.',
    crumbs: [{ label: 'Deals' }],
    fixed: { onSale: true },
    pageClass: 'p-deals',
    intro,
  });
}
