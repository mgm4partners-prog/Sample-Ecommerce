/**
 * /faq — searchable FAQ grouped by category (Accordion per category).
 * - search box filters questions + answers live (debounced) and highlights
 *   matches; category chips narrow further; state kept in URL (?q=&cat=)
 * - "still need help?" CTA to the contact page
 * FAQ entries come from content.js (`faq`/`faqs`): [{ category, question, answer }]
 * (also tolerates q/a and title/body field names).
 */
import { h, icon } from '../core/dom.js';
import { debounce } from '../core/utils.js';
import * as content from '../data/content.js';
import { Accordion } from '../components/Accordion.js';
import { setTitle, pageHeader, pushPath, withQuery, empty } from './shared.js';

const FALLBACK = [
  { category: 'Orders', question: 'How do I track my order?', answer: 'Go to Account → Orders and open the order to see its status timeline.' },
  { category: 'Orders', question: 'Can I cancel an order?', answer: 'Yes — orders can be cancelled until they ship, from the order detail page.' },
  { category: 'Shipping', question: 'How much does shipping cost?', answer: 'Standard shipping is free over $50. Express options are shown at checkout.' },
  { category: 'Returns', question: 'What is your return policy?', answer: 'You can return most items within 30 days of delivery for a full refund.' },
  { category: 'Account', question: 'Is my data stored on a server?', answer: 'No. This demo keeps everything in your browser’s local storage.' },
];

/** Normalise FAQ entries from content.js. */
function faqEntries() {
  const raw = content.faq || content.faqs || content.FAQ || [];
  let list = [];
  if (Array.isArray(raw)) list = raw;
  else if (raw && typeof raw === 'object') {
    // { Category: [ {q, a} ] } shape
    list = Object.entries(raw).flatMap(([category, items]) => (items || []).map((i) => ({ category, ...i })));
  }
  const norm = list.map((e) => ({
    category: e.category || e.section || e.group || 'General',
    question: e.question || e.q || e.title || '',
    answer: e.answer || e.a || e.body || e.text || '',
  })).filter((e) => e.question);
  return norm.length ? norm : FALLBACK;
}

/**
 * Wrap occurrences of `q` in <mark> (text nodes only — safe, no innerHTML).
 * @param {string} text
 * @param {string} q
 */
export function markText(text, q) {
  if (!q) return [text];
  const out = [];
  const lower = text.toLowerCase();
  let i = 0;
  let idx;
  while ((idx = lower.indexOf(q, i)) !== -1) {
    if (idx > i) out.push(text.slice(i, idx));
    out.push(h('mark', null, text.slice(idx, idx + q.length)));
    i = idx + q.length;
  }
  out.push(text.slice(i));
  return out;
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function faqPage(ctx) {
  setTitle('Help & FAQ');
  const entries = faqEntries();
  const categories = [...new Set(entries.map((e) => e.category))];
  let q = (ctx.query.q || '').trim().toLowerCase();
  let cat = categories.includes(ctx.query.cat) ? ctx.query.cat : '';

  const chipsEl = h('div', { class: 'p-faq__cats', role: 'group', 'aria-label': 'Categories' });
  const resultsEl = h('div', { class: 'p-faq__results' });
  const countEl = h('p', { class: 'u-small u-muted', 'aria-live': 'polite' });

  const sync = () => pushPath(withQuery('/faq', { q, cat }), { replace: true });

  function renderChips() {
    const counts = {};
    for (const e of entries) counts[e.category] = (counts[e.category] || 0) + 1;
    chipsEl.replaceChildren(
      h('button', { type: 'button', class: `p-pill ${!cat ? 'is-active' : ''}`, 'aria-pressed': String(!cat), onClick: () => { cat = ''; sync(); renderChips(); render(); } }, 'All'),
      ...categories.map((c) => h('button', {
        type: 'button', class: `p-pill ${cat === c ? 'is-active' : ''}`, 'aria-pressed': String(cat === c),
        onClick: () => { cat = c; sync(); renderChips(); render(); },
      }, c, h('span', { class: 'p-pill__count' }, String(counts[c])))));
  }

  function render() {
    const matches = entries.filter((e) => (!cat || e.category === cat)
      && (!q || e.question.toLowerCase().includes(q) || e.answer.toLowerCase().includes(q)));
    countEl.textContent = q || cat ? `${matches.length} matching ${matches.length === 1 ? 'question' : 'questions'}` : '';
    if (!matches.length) {
      resultsEl.replaceChildren(empty({
        icon: 'search', title: 'No answers found', text: 'Try different words, or ask us directly.',
        actionText: 'Contact support', actionHref: '#/contact',
      }));
      return;
    }
    const groups = new Map();
    for (const e of matches) {
      if (!groups.has(e.category)) groups.set(e.category, []);
      groups.get(e.category).push(e);
    }
    resultsEl.replaceChildren(...[...groups.entries()].map(([c, list]) => h('section', { class: 'p-faq__group' },
      h('h2', { class: 'p-faq__group-title' }, c),
      Accordion({
        items: list.map((e) => ({
          title: h('span', null, ...markText(e.question, q)),
          content: h('div', { class: 'p-faq__answer' }, String(e.answer).split(/\n{2,}/).map((p) => h('p', null, ...markText(p, q)))),
          // Auto-open answers when searching so matches are visible.
          open: !!q,
        })),
      }))));
  }

  const search = h('input', {
    type: 'search', class: 'p-faq__input', placeholder: 'Search help articles…', 'aria-label': 'Search FAQ',
    onInput: debounce((e) => { q = e.target.value.trim().toLowerCase(); sync(); render(); }, 150),
  });
  search.value = q;

  renderChips();
  render();
  return h('section', { class: 'p-faq u-container' },
    pageHeader({ title: 'Help & FAQ', subtitle: 'Answers to the most common questions.', crumbs: [{ label: 'FAQ' }] }),
    h('div', { class: 'p-faq__search' }, icon('search', 20), search),
    chipsEl,
    countEl,
    resultsEl,
    h('aside', { class: 'p-faq__help' },
      icon('info', 24),
      h('div', null, h('strong', null, 'Still need help?'), h('p', { class: 'u-small u-muted' }, 'Our support team usually replies within one business day.')),
      h('a', { class: 'p-btn-link', href: '#/contact' }, 'Contact us')));
}
