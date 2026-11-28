/**
 * Toast notifications host. Mount once (e.g. in the app shell); it listens for
 * `toast` events on the bus emitted by services/notifications.js.
 * @module components/ToastHost
 */
import { h, icon } from '../core/dom.js';
import { listen } from './lifecycle.js';

const ICONS = { info: 'info', success: 'check', warning: 'warning', error: 'warning' };
const MAX_TOASTS = 4;

/**
 * Normalize a toast payload.
 * @param {string|{message:string,type?:string,ms?:number,action?:{label:string,onClick:Function}}} payload
 */
function normalize(payload) {
  if (typeof payload === 'string') return { message: payload, type: 'info', ms: 3000 };
  const p = payload || {};
  const type = ['info', 'success', 'warning', 'error'].includes(p.type) ? p.type : 'info';
  return { message: String(p.message ?? ''), type, ms: Number.isFinite(p.ms) ? p.ms : 3000, action: p.action || null };
}

/**
 * Create the toast region.
 * @returns {HTMLDivElement}
 */
export function ToastHost() {
  const politeRegion = h('div', { class: 'c-toast-host__stack', role: 'status', 'aria-live': 'polite', 'aria-relevant': 'additions' });
  const host = h('div', { class: 'c-toast-host' }, politeRegion);

  /**
   * Show a toast.
   * @param {ReturnType<typeof normalize>} t
   */
  function show(t) {
    let timer = null;
    let remaining = t.ms;
    let startedAt = 0;

    const dismiss = () => {
      clearTimeout(timer);
      if (!el.isConnected || el.classList.contains('is-leaving')) return;
      el.classList.add('is-leaving');
      const remove = () => el.remove();
      el.addEventListener('animationend', remove, { once: true });
      setTimeout(remove, 300);
    };

    const start = () => {
      if (remaining <= 0) return;
      startedAt = Date.now();
      timer = setTimeout(dismiss, remaining);
    };
    const pause = () => {
      clearTimeout(timer);
      remaining -= Date.now() - startedAt;
    };

    const ic = icon(ICONS[t.type], 20);
    ic.setAttribute('aria-hidden', 'true');

    const el = h('div', {
      class: `c-toast c-toast--${t.type}`,
      role: t.type === 'error' ? 'alert' : null,
      onMouseenter: pause,
      onMouseleave: start,
      onFocusin: pause,
      onFocusout: start,
    },
    h('span', { class: 'c-toast__icon' }, ic),
    h('div', { class: 'c-toast__message' }, t.message),
    t.action
      ? h('button', {
        class: 'c-toast__action',
        type: 'button',
        onClick: () => { t.action.onClick?.(); dismiss(); },
      }, t.action.label)
      : null,
    h('button', { class: 'c-toast__close', type: 'button', 'aria-label': 'Dismiss notification', onClick: dismiss }, icon('close', 16)));

    if (t.ms > 0) {
      el.style.setProperty('--toast-duration', `${t.ms}ms`);
      el.classList.add('has-timer');
    }

    politeRegion.appendChild(el);
    // Cap the number of visible toasts; drop the oldest.
    const items = politeRegion.querySelectorAll('.c-toast:not(.is-leaving)');
    if (items.length > MAX_TOASTS) items[0].remove();
    start();
  }

  listen(host, 'toast', (payload) => show(normalize(payload)));
  /** Imperative API for code that holds a reference to the host. */
  host.show = (payload) => show(normalize(payload));
  return host;
}
