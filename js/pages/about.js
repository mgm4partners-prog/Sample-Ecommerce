/**
 * /about — company story, values, numbers and a CTA.
 * Text comes from content.js (`about`), which may be a string, an array of
 * paragraphs, or an object { title, intro, body|paragraphs, values, stats }.
 */
import { h, icon } from '../core/dom.js';
import { number } from '../core/format.js';
import * as content from '../data/content.js';
import { setTitle, pageHeader } from './shared.js';

const FALLBACK = {
  title: 'About ShopLite',
  intro: 'ShopLite is a small, independent demo store built to show what plain HTML, CSS and JavaScript can do.',
  paragraphs: [
    'We started with a simple idea: shopping online should be fast, honest and pleasant. No dark patterns, no endless pop-ups — just good products at fair prices.',
    'Every product, brand and review on this site is fictional and generated for demonstration purposes.',
  ],
  values: [
    { icon: 'shield', title: 'Privacy first', text: 'Your data stays in your browser. We never sell it.' },
    { icon: 'truck', title: 'Fast delivery', text: 'Most orders ship within one business day.' },
    { icon: 'refresh', title: 'Easy returns', text: '30 days to change your mind, no questions asked.' },
    { icon: 'users', title: 'Real support', text: 'Friendly humans (well, fictional ones) ready to help.' },
  ],
  stats: [['Products', 600], ['Brands', 60], ['Happy customers', 12000], ['Countries shipped', 24]],
};

/**
 * Normalise content.about into { title, intro, sections:[{heading, body}], values, stats }.
 * Accepts a string, an array of paragraphs, or an object with
 * sections | paragraphs | body.
 */
function aboutData() {
  const a = content.about || content.aboutText || content.aboutPage;
  const toSections = (paras) => paras.filter(Boolean).map((body) => ({ heading: '', body: String(body) }));
  if (!a) return { ...FALLBACK, sections: toSections(FALLBACK.paragraphs) };
  if (typeof a === 'string') return { ...FALLBACK, intro: '', sections: toSections(a.split(/\n{2,}/)) };
  if (Array.isArray(a)) return { ...FALLBACK, intro: '', sections: toSections(a) };
  let sections;
  if (Array.isArray(a.sections) && a.sections.length) {
    sections = a.sections.map((s) => (typeof s === 'string' ? { heading: '', body: s } : { heading: s.heading || s.title || '', body: s.body || s.text || '' }));
  } else {
    const body = a.paragraphs || a.body || a.text || a.content;
    sections = toSections(Array.isArray(body) ? body : typeof body === 'string' ? body.split(/\n{2,}/) : FALLBACK.paragraphs);
  }
  return {
    title: a.title || a.heading || FALLBACK.title,
    tagline: a.tagline || '',
    intro: a.intro || a.subtitle || a.lead || '',
    sections,
    values: Array.isArray(a.values) && a.values.length ? a.values : FALLBACK.values,
    stats: Array.isArray(a.stats) && a.stats.length ? a.stats : FALLBACK.stats,
  };
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function aboutPage(ctx) { // eslint-disable-line no-unused-vars
  setTitle('About us');
  const d = aboutData();
  return h('section', { class: 'p-about u-container' },
    pageHeader({ title: d.title, subtitle: d.tagline || null, crumbs: [{ label: 'About' }] }),
    h('div', { class: 'p-about__story' },
      h('div', { class: 'p-about__text' },
        d.intro ? h('p', { class: 'p-about__lead' }, d.intro) : null,
        d.sections.map((s) => h('div', { class: 'p-about__section' },
          s.heading ? h('h2', null, s.heading) : null,
          h('p', null, s.body)))),
      h('div', { class: 'p-about__art', 'aria-hidden': 'true' },
        h('span', { class: 'p-home__blob p-home__blob--a' }), h('span', { class: 'p-home__blob p-home__blob--b' }))),
    h('ul', { class: 'p-about__stats' }, d.stats.map((s) => {
      const [label, value] = Array.isArray(s) ? s : [s.label, s.value];
      const shown = typeof value === 'number' ? `${number(value)}+` : String(value);
      return h('li', null, h('strong', null, shown), h('span', { class: 'u-small u-muted' }, label));
    })),
    h('h2', { class: 'p-about__h2' }, 'What we believe'),
    h('ul', { class: 'p-about__values' }, d.values.map((v) => h('li', { class: 'p-about__value' },
      h('span', { class: 'p-about__value-icon' }, icon(v.icon || 'check', 22)),
      h('h3', null, v.title || v.name || ''),
      h('p', { class: 'u-muted' }, v.text || v.description || '')))),
    h('div', { class: 'p-about__cta' },
      h('h2', null, 'Ready to look around?'),
      h('p', { class: 'u-muted' }, 'Thousands of (imaginary) products are waiting.'),
      h('div', { class: 'p-about__cta-actions' },
        h('a', { class: 'p-btn-link', href: '#/catalog' }, 'Shop the catalog'),
        h('a', { class: 'p-btn-link p-btn-link--ghost', href: '#/contact' }, 'Contact us'))));
}
