/**
 * /policies/:slug — renders a store policy from content.js by slug, with a
 * sidebar of all policies and an in-page table of contents when the policy
 * has sections. Accepts policies as an array [{slug,title,body|sections}]
 * or an object keyed by slug. Bodies may be strings (paragraphs split on
 * blank lines; lines starting with "- " become list items), arrays of
 * strings, or arrays of { heading, body, items? } sections.
 */
import { h, icon } from '../core/dom.js';
import { date, slugify, titleCase } from '../core/format.js';
import * as content from '../data/content.js';
import { setTitle, pageHeader } from './shared.js';
import notFound from './notFound.js';

/** Normalise policies into [{ slug, title, updatedAt?, sections:[{heading?, body}] }]. */
export function policies() {
  const raw = content.policies || content.storePolicies || content.policy || [];
  const list = Array.isArray(raw)
    ? raw
    : Object.entries(raw || {}).map(([slug, v]) => (typeof v === 'string' ? { slug, body: v } : { slug, ...v }));
  return list.map((p) => {
    const slug = p.slug || slugify(p.title || p.name || '');
    let sections;
    if (Array.isArray(p.sections)) sections = p.sections;
    else if (Array.isArray(p.body)) sections = p.body.map((b) => (typeof b === 'string' ? { body: b } : b));
    else sections = [{ body: p.body || p.content || p.text || '' }];
    // Sections may be plain strings.
    sections = sections.map((s) => (typeof s === 'string' ? { body: s } : s));
    return {
      slug,
      title: p.title || p.name || titleCase(slug.replace(/-/g, ' ')),
      summary: p.summary || p.intro || '',
      updatedAt: p.updatedAt || p.updated || null,
      sections: sections.map((s) => ({
        heading: s.heading || s.title || '',
        body: s.body || s.text || s.content || '',
        items: Array.isArray(s.items) ? s.items : [],
      })),
    };
  }).filter((p) => p.slug);
}

/** Render a body string into paragraphs and bullet lists. */
function renderBody(body) {
  const blocks = Array.isArray(body) ? body : String(body || '').split(/\n{2,}/);
  return blocks.map((block) => {
    const lines = String(block).split('\n');
    if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
      return h('ul', null, lines.map((l) => h('li', null, l.replace(/^\s*[-*•]\s+/, ''))));
    }
    return h('p', null, block);
  });
}

/**
 * @param {{params: {slug: string}, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function policyPage(ctx) {
  const slug = decodeURIComponent(ctx.params.slug || '');
  const all = policies();
  const policy = all.find((p) => p.slug === slug);
  if (!policy) return notFound({ ...ctx, reason: `We couldn't find the policy “${slug}”.` });
  setTitle(policy.title);

  const withHeadings = policy.sections.filter((s) => s.heading);
  const sectionId = (s, i) => `policy-${slugify(s.heading || String(i))}`;

  return h('section', { class: 'p-policy u-container' },
    pageHeader({
      title: policy.title,
      subtitle: policy.updatedAt ? `Last updated ${date(policy.updatedAt)}` : policy.summary || null,
      crumbs: [{ label: 'Policies' }, { label: policy.title }],
    }),
    h('div', { class: 'p-policy__layout' },
      h('aside', { class: 'p-policy__side' },
        h('nav', { 'aria-label': 'Store policies' },
          h('h2', { class: 'p-policy__side-title u-small u-muted' }, 'Policies'),
          h('ul', null, all.map((p) => h('li', null, h('a', {
            href: `#/policies/${encodeURIComponent(p.slug)}`,
            class: `p-policy__link ${p.slug === slug ? 'is-active' : ''}`,
            'aria-current': p.slug === slug ? 'page' : null,
          }, p.title))))),
        withHeadings.length > 1 ? h('nav', { class: 'p-policy__toc', 'aria-label': 'On this page' },
          h('h2', { class: 'p-policy__side-title u-small u-muted' }, 'On this page'),
          h('ol', null, policy.sections.map((s, i) => (s.heading ? h('li', null, h('a', {
            href: `#${sectionId(s, i)}`,
            onClick: (e) => { e.preventDefault(); document.getElementById(sectionId(s, i))?.scrollIntoView({ behavior: 'smooth' }); },
          }, s.heading)) : null)))) : null),
      h('article', { class: 'p-policy__body p-prose' },
        policy.summary && policy.updatedAt ? h('p', { class: 'p-policy__summary' }, policy.summary) : null,
        policy.sections.map((s, i) => h('section', { id: sectionId(s, i) },
          s.heading ? h('h2', null, s.heading) : null,
          renderBody(s.body),
          s.items.length ? h('ul', null, s.items.map((it) => h('li', null, String(it)))) : null)),
        h('p', { class: 'p-policy__foot u-small u-muted' }, icon('info', 14),
          'Questions about this policy? ', h('a', { href: '#/contact' }, 'Contact us'), '.'))));
}
