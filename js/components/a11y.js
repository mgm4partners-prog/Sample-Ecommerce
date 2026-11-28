/**
 * Shared accessibility helpers for components: focus management, focus
 * trapping, scroll locking and roving keyboard navigation.
 * @module components/a11y
 */

/** Selector matching elements that can receive keyboard focus. */
export const FOCUSABLE = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * List keyboard-focusable descendants that are actually visible.
 * @param {Element} root
 * @returns {HTMLElement[]}
 */
export function getFocusable(root) {
  return Array.from(root.querySelectorAll(FOCUSABLE)).filter((el) =>
    !el.hasAttribute('inert') && !el.closest('[inert]') && !el.closest('[hidden]') &&
    (el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0));
}

/**
 * Trap Tab/Shift+Tab focus inside `root`. Returns a release function.
 * @param {HTMLElement} root
 * @returns {() => void}
 */
export function trapFocus(root) {
  const onKey = (e) => {
    if (e.key !== 'Tab') return;
    const items = getFocusable(root);
    if (!items.length) {
      e.preventDefault();
      root.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !root.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !root.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };
  root.addEventListener('keydown', onKey);
  return () => root.removeEventListener('keydown', onKey);
}

let scrollLocks = 0;
let savedOverflow = '';
let savedPadding = '';

/**
 * Lock page scroll (reference counted so nested overlays work). Compensates
 * for the scrollbar width to avoid layout shift.
 * @returns {() => void} Unlock function (idempotent).
 */
export function lockScroll() {
  if (scrollLocks === 0) {
    const body = document.body;
    const sbw = window.innerWidth - document.documentElement.clientWidth;
    savedOverflow = body.style.overflow;
    savedPadding = body.style.paddingRight;
    body.style.overflow = 'hidden';
    if (sbw > 0) body.style.paddingRight = `${sbw}px`;
  }
  scrollLocks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    scrollLocks = Math.max(0, scrollLocks - 1);
    if (scrollLocks === 0) {
      document.body.style.overflow = savedOverflow;
      document.body.style.paddingRight = savedPadding;
    }
  };
}

/**
 * Handle roving arrow-key navigation within a list of items.
 * Returns the index that should receive focus, or -1 if the key is not handled.
 *
 * @param {KeyboardEvent} e
 * @param {number} current      Current index.
 * @param {number} count        Number of items.
 * @param {'horizontal'|'vertical'|'both'} [orientation='horizontal']
 * @param {boolean} [wrap=true]
 * @returns {number}
 */
export function rovingIndex(e, current, count, orientation = 'horizontal', wrap = true) {
  if (!count) return -1;
  const prevKeys = orientation === 'vertical' ? ['ArrowUp'] : orientation === 'both' ? ['ArrowUp', 'ArrowLeft'] : ['ArrowLeft'];
  const nextKeys = orientation === 'vertical' ? ['ArrowDown'] : orientation === 'both' ? ['ArrowDown', 'ArrowRight'] : ['ArrowRight'];
  let next = -1;
  if (prevKeys.includes(e.key)) next = current - 1;
  else if (nextKeys.includes(e.key)) next = current + 1;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = count - 1;
  else return -1;
  if (wrap) next = (next + count) % count;
  else next = Math.max(0, Math.min(count - 1, next));
  return next;
}

/**
 * Announce a message to screen readers via a shared polite live region.
 * @param {string} message
 */
export function announce(message) {
  let region = document.getElementById('c-live-announcer');
  if (!region) {
    region = document.createElement('div');
    region.id = 'c-live-announcer';
    region.className = 'u-sr-only';
    region.setAttribute('aria-live', 'polite');
    region.setAttribute('aria-atomic', 'true');
    document.body.appendChild(region);
  }
  region.textContent = '';
  // Delay so assistive tech notices the change even for repeated messages.
  setTimeout(() => { region.textContent = message; }, 30);
}

/** @returns {boolean} Whether the user prefers reduced motion. */
export function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
