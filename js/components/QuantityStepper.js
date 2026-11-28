/**
 * Numeric quantity stepper (− [n] +).
 * @module components/QuantityStepper
 */
import { h, icon } from '../core/dom.js';

/**
 * Quantity input with increment/decrement buttons. Supports typing, arrow
 * keys (Up/Down), PageUp/PageDown (±10), Home/End (min/max).
 *
 * The returned element exposes `getValue()` and `setValue(n, silent?)`.
 *
 * @param {Object} props
 * @param {number} [props.value=1]
 * @param {number} [props.min=1]
 * @param {number} [props.max=99]
 * @param {number} [props.step=1]
 * @param {(value: number) => void} [props.onChange]
 * @param {string} [props.label='Quantity']  Accessible label.
 * @param {'sm'|'md'} [props.size='md']
 * @param {boolean} [props.disabled=false]
 * @returns {HTMLDivElement}
 */
export function QuantityStepper({ value = 1, min = 1, max = 99, step = 1, onChange = () => {}, label = 'Quantity', size = 'md', disabled = false } = {}) {
  const hi = Math.max(min, Number.isFinite(max) ? max : 99);
  const clampV = (n) => Math.min(hi, Math.max(min, Math.round(Number(n) || min)));
  let current = clampV(value);

  const input = h('input', {
    class: 'c-qty__input',
    type: 'number',
    inputmode: 'numeric',
    min: String(min),
    max: String(hi),
    step: String(step),
    value: String(current),
    'aria-label': label,
    disabled,
  });
  const dec = h('button', { class: 'c-qty__btn', type: 'button', 'aria-label': `Decrease ${label.toLowerCase()}`, disabled }, icon('minus', 16));
  const inc = h('button', { class: 'c-qty__btn', type: 'button', 'aria-label': `Increase ${label.toLowerCase()}`, disabled }, icon('plus', 16));

  const sync = () => {
    input.value = String(current);
    dec.disabled = disabled || current <= min;
    inc.disabled = disabled || current >= hi;
  };

  /**
   * @param {number} n
   * @param {boolean} [silent]  Do not fire onChange.
   */
  const set = (n, silent = false) => {
    const next = clampV(n);
    const changed = next !== current;
    current = next;
    sync();
    if (changed && !silent) onChange(current);
  };

  dec.addEventListener('click', () => set(current - step));
  inc.addEventListener('click', () => set(current + step));
  input.addEventListener('change', () => set(input.value));
  input.addEventListener('blur', () => sync());
  input.addEventListener('keydown', (e) => {
    const map = { ArrowUp: step, ArrowDown: -step, PageUp: 10, PageDown: -10 };
    if (e.key in map) {
      e.preventDefault();
      set(current + map[e.key]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      set(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      set(hi);
    } else if (e.key === 'Enter') {
      set(input.value);
    }
  });
  // Prevent accidental value changes while scrolling the page.
  input.addEventListener('wheel', (e) => { if (document.activeElement === input) e.preventDefault(); }, { passive: false });

  sync();
  const el = h('div', { class: `c-qty c-qty--${size}${disabled ? ' is-disabled' : ''}`, role: 'group', 'aria-label': label }, dec, input, inc);
  el.getValue = () => current;
  el.setValue = set;
  return el;
}
