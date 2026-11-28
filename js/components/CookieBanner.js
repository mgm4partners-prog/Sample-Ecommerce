/**
 * Cookie / local storage consent banner (demo).
 * @module components/CookieBanner
 */
import { h, icon } from '../core/dom.js';
import { storage } from '../core/storage.js';

const KEY = 'cookieConsent';

/** @returns {{choice:'all'|'essential', at:string}|null} Stored consent. */
export function getConsent() {
  const v = storage.get(KEY, null);
  return v && typeof v === 'object' ? v : null;
}

/**
 * Consent banner shown until the visitor makes a choice. Returns a hidden,
 * empty element when consent was already given, so callers can always mount
 * the result.
 * @param {Object} [props]
 * @param {string} [props.policyHref='#/policies/privacy']
 * @returns {HTMLElement}
 */
export function CookieBanner({ policyHref = '#/policies/privacy' } = {}) {
  if (getConsent()) return h('div', { class: 'c-cookie', hidden: true });

  /** @param {'all'|'essential'} choice */
  const decide = (choice) => {
    storage.set(KEY, { choice, at: new Date().toISOString() });
    root.classList.add('is-leaving');
    setTimeout(() => root.remove(), 260);
    // Return focus to the main content so keyboard users aren't stranded.
    const main = document.querySelector('main, #app');
    if (main instanceof HTMLElement) {
      if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
      main.focus({ preventScroll: true });
    }
  };

  const root = h('section', { class: 'c-cookie', role: 'region', 'aria-label': 'Cookie consent' },
    h('div', { class: 'c-cookie__inner' },
      h('span', { class: 'c-cookie__icon', 'aria-hidden': 'true' }, icon('info', 22)),
      h('p', { class: 'c-cookie__text' },
        'ShopLite is a demo store. We use your browser’s local storage to remember your cart, wishlist and preferences. No tracking cookies. ',
        h('a', { href: policyHref }, 'Learn more')),
      h('div', { class: 'c-cookie__actions' },
        h('button', { type: 'button', class: 'c-button c-button--ghost c-button--sm', onClick: () => decide('essential') }, 'Essential only'),
        h('button', { type: 'button', class: 'c-button c-button--primary c-button--sm', onClick: () => decide('all') }, 'Accept'))));
  requestAnimationFrame(() => root.classList.add('is-visible'));
  return root;
}
