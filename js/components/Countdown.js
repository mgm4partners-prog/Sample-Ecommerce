/**
 * Countdown timer (e.g. for deals).
 * @module components/Countdown
 */
import { h } from '../core/dom.js';
import { every } from './lifecycle.js';

/**
 * Split a millisecond duration into units.
 * @param {number} ms
 * @returns {{days:number,hours:number,minutes:number,seconds:number}}
 */
export function splitDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(s / 86400),
    hours: Math.floor((s % 86400) / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
  };
}

const pad = (n) => String(n).padStart(2, '0');

/**
 * Live countdown to a target time. Ticks every second, stops and calls
 * `onEnd` when reaching zero, and stops ticking when removed from the DOM.
 * Screen readers get a coarse (per-minute) label instead of per-second noise.
 *
 * @param {Object} props
 * @param {string|number|Date} props.to   Target date/time.
 * @param {string} [props.label='Ends in']
 * @param {string} [props.endedText='Deal ended']
 * @param {() => void} [props.onEnd]
 * @param {boolean} [props.compact=false] Inline "1d 02:03:04" style.
 * @returns {HTMLElement}
 */
export function Countdown({ to, label = 'Ends in', endedText = 'Deal ended', onEnd, compact = false } = {}) {
  const target = new Date(to).getTime();
  const units = ['days', 'hours', 'minutes', 'seconds'];
  const valueEls = Object.fromEntries(units.map((u) => [u, h('span', { class: 'c-countdown__value' })]));
  const sr = h('span', { class: 'u-sr-only' });
  const display = h('span', { class: 'c-countdown__units', 'aria-hidden': 'true' },
    units.map((u) => h('span', { class: `c-countdown__unit c-countdown__unit--${u}` },
      valueEls[u],
      h('span', { class: 'c-countdown__suffix' }, compact ? u[0] : u))));

  const root = h('div', { class: `c-countdown${compact ? ' c-countdown--compact' : ''}`, role: 'timer' },
    label ? h('span', { class: 'c-countdown__label' }, label) : null, display, sr);

  let ended = false;
  let lastMinute = -1;
  let stop = () => {};

  const tick = () => {
    const remaining = Number.isFinite(target) ? target - Date.now() : 0;
    if (remaining <= 0) {
      if (!ended) {
        ended = true;
        stop();
        root.classList.add('is-ended');
        root.replaceChildren(h('span', { class: 'c-countdown__ended' }, endedText));
        onEnd?.();
      }
      return;
    }
    const d = splitDuration(remaining);
    valueEls.days.textContent = String(d.days);
    valueEls.hours.textContent = pad(d.hours);
    valueEls.minutes.textContent = pad(d.minutes);
    valueEls.seconds.textContent = pad(d.seconds);
    valueEls.days.parentElement.hidden = d.days === 0;
    root.classList.toggle('is-urgent', remaining < 3600 * 1000);
    const minuteKey = Math.floor(remaining / 60000);
    if (minuteKey !== lastMinute) {
      lastMinute = minuteKey;
      sr.textContent = `${label} ${d.days ? `${d.days} days ` : ''}${d.hours} hours ${d.minutes} minutes`;
    }
  };

  tick();
  if (!ended) stop = every(root, tick, 1000);
  return root;
}
