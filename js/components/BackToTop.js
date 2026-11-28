/**
 * Floating "back to top" button.
 * @module components/BackToTop
 */
import { h, icon } from '../core/dom.js';
import { throttle } from '../core/utils.js';
import { listenGlobal } from './lifecycle.js';
import { prefersReducedMotion } from './a11y.js';

/**
 * Button that appears after scrolling down and smoothly returns to the top,
 * then moves focus to the skip-link target / main region for keyboard users.
 * Shows a ring indicating scroll progress.
 *
 * @param {Object} [props]
 * @param {number} [props.threshold=600]  Pixels scrolled before it appears.
 * @returns {HTMLButtonElement}
 */
export function BackToTop({ threshold = 600 } = {}) {
  const R = 20;
  const C = 2 * Math.PI * R;
  const SVG = 'http://www.w3.org/2000/svg';
  const ring = document.createElementNS(SVG, 'svg');
  ring.setAttribute('class', 'c-back-to-top__ring');
  ring.setAttribute('viewBox', '0 0 48 48');
  ring.setAttribute('aria-hidden', 'true');
  const track = document.createElementNS(SVG, 'circle');
  const progress = document.createElementNS(SVG, 'circle');
  [track, progress].forEach((c) => {
    c.setAttribute('cx', '24');
    c.setAttribute('cy', '24');
    c.setAttribute('r', String(R));
  });
  track.setAttribute('class', 'c-back-to-top__track');
  progress.setAttribute('class', 'c-back-to-top__progress');
  progress.setAttribute('stroke-dasharray', String(C));
  ring.append(track, progress);

  const btn = h('button', {
    type: 'button',
    class: 'c-back-to-top',
    'aria-label': 'Back to top',
    title: 'Back to top',
    tabindex: '-1',
  }, ring, h('span', { class: 'c-back-to-top__icon' }, icon('chevronDown', 20)));

  const update = () => {
    const y = window.scrollY || document.documentElement.scrollTop;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const visible = y > threshold;
    btn.classList.toggle('is-visible', visible);
    btn.tabIndex = visible ? 0 : -1;
    btn.setAttribute('aria-hidden', visible ? 'false' : 'true');
    const ratio = max > 0 ? Math.min(1, y / max) : 0;
    progress.setAttribute('stroke-dashoffset', String(C * (1 - ratio)));
  };

  btn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    const main = document.querySelector('main, #app');
    if (main instanceof HTMLElement) {
      if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
      main.focus({ preventScroll: true });
    }
  });

  const onScroll = throttle(update, 100);
  listenGlobal(btn, window, 'scroll', onScroll, { passive: true });
  listenGlobal(btn, window, 'resize', onScroll, { passive: true });
  requestAnimationFrame(update);
  return btn;
}
