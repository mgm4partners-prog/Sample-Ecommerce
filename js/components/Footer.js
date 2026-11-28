/**
 * Site footer: newsletter, link columns, trust badges and legal line.
 * @module components/Footer
 */
import { h, icon } from '../core/dom.js';
import { money } from '../core/format.js';
import * as catalog from '../services/catalog.js';
import * as settings from '../services/settings.js';
import { NewsletterForm } from './NewsletterForm.js';

/**
 * @param {() => any} fn
 * @param {any} fallback
 */
function safe(fn, fallback) {
  try {
    return fn() ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Footer link column. On narrow screens columns collapse into <details>
 * disclosures (CSS handles the layout; <details> is open by default and the
 * summary is only styled as a toggle on mobile).
 * @param {string} title
 * @param {Array<{label:string, href:string}>} links
 */
function column(title, links) {
  return h('details', { class: 'c-footer__col', open: true },
    h('summary', { class: 'c-footer__heading' }, title, h('span', { class: 'c-footer__chevron', 'aria-hidden': 'true' }, icon('chevronDown', 16))),
    h('ul', { class: 'c-footer__links' }, links.map((l) => h('li', {}, h('a', { href: l.href }, l.label)))));
}

/**
 * Site footer.
 * @returns {HTMLElement}
 */
export function Footer() {
  const s = safe(() => settings.getSettings(), {});
  const storeName = s.storeName || 'ShopLite';
  const topCats = safe(() => catalog.getCategoryTree(), []).slice(0, 6);
  const year = new Date().getFullYear();

  const trust = [
    { icon: 'truck', title: 'Fast delivery', text: s.freeShippingThreshold ? `Free over ${money(s.freeShippingThreshold)}` : 'Tracked shipping' },
    { icon: 'refresh', title: '30-day returns', text: 'Hassle-free' },
    { icon: 'shield', title: 'Secure checkout', text: 'Demo payments only' },
    { icon: 'info', title: 'Support', text: s.supportEmail || 'support@example.com' },
  ];

  const footer = h('footer', { class: 'c-footer', role: 'contentinfo' },
    h('div', { class: 'c-footer__trust' },
      h('ul', { class: 'u-container c-footer__trust-list' }, trust.map((t) => h('li', { class: 'c-footer__trust-item' },
        h('span', { class: 'c-footer__trust-icon', 'aria-hidden': 'true' }, icon(t.icon, 22)),
        h('span', {}, h('strong', {}, t.title), h('span', { class: 'c-footer__trust-text' }, t.text)))))),
    h('div', { class: 'u-container c-footer__main' },
      h('div', { class: 'c-footer__brand' },
        h('a', { href: '#/', class: 'c-footer__logo' },
          h('span', { class: 'c-header__logo-mark', 'aria-hidden': 'true' }, storeName.charAt(0)), storeName),
        h('p', { class: 'c-footer__about' }, `${storeName} is a dependency-free demo storefront. Every product, brand and review here is fictional.`),
        NewsletterForm({ variant: 'inline' })),
      h('div', { class: 'c-footer__cols' },
        column('Shop', [
          { label: 'All products', href: '#/catalog' },
          ...topCats.map((c) => ({ label: c.name, href: `#/category/${encodeURIComponent(c.slug)}` })),
          { label: 'Deals', href: '#/deals' },
        ]),
        column('Customer care', [
          { label: 'Help & FAQ', href: '#/faq' },
          { label: 'Contact us', href: '#/contact' },
          { label: 'Shipping policy', href: '#/policies/shipping' },
          { label: 'Returns', href: '#/policies/returns' },
          { label: 'Track an order', href: '#/account/orders' },
        ]),
        column('Company', [
          { label: 'About', href: '#/about' },
          { label: 'Brands', href: '#/brands' },
          { label: 'Privacy', href: '#/policies/privacy' },
          { label: 'Terms', href: '#/policies/terms' },
        ]),
        column('Account', [
          { label: 'Sign in', href: '#/login' },
          { label: 'Orders', href: '#/account/orders' },
          { label: 'Wishlist', href: '#/wishlist' },
          { label: 'Compare', href: '#/compare' },
        ]))),
    h('div', { class: 'c-footer__bottom' },
      h('div', { class: 'u-container c-footer__bottom-inner' },
        h('p', {}, `© ${year} ${storeName}. Demo project — no real orders are placed.`),
        h('ul', { class: 'c-footer__payments', 'aria-label': 'Accepted payment methods (demo)' },
          ['Visa', 'Mastercard', 'Amex', 'PayDemo'].map((p) => h('li', { class: 'c-footer__payment' }, p))))));

  // Columns are collapsible only on narrow screens: collapse them initially
  // there, and ignore summary clicks on wider screens so links stay visible.
  const narrow = typeof matchMedia === 'function' ? matchMedia('(max-width: 640px)') : null;
  if (narrow?.matches) {
    footer.querySelectorAll('.c-footer__col').forEach((d) => { d.open = false; });
  }
  footer.querySelectorAll('.c-footer__heading').forEach((summary) => {
    summary.addEventListener('click', (e) => { if (!narrow?.matches) e.preventDefault(); });
  });
  return footer;
}
