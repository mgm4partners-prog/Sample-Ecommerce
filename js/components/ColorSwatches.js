/**
 * Color swatch picker (radio group) and color-name helpers.
 * @module components/ColorSwatches
 */
import { h, icon } from '../core/dom.js';
import { hashString } from '../core/utils.js';
import { rovingIndex } from './a11y.js';

/** Common color names used by the generated catalog, mapped to CSS colors. */
const NAMED = {
  black: '#111827', white: '#f9fafb', gray: '#9ca3af', grey: '#9ca3af', silver: '#c0c4cc', charcoal: '#36454f',
  graphite: '#41424c', slate: '#64748b', red: '#dc2626', crimson: '#b91c1c', burgundy: '#7f1d1d', maroon: '#7f1d1d',
  pink: '#ec4899', rose: '#f43f5e', blush: '#f9c6c9', coral: '#fb7185', orange: '#f97316', peach: '#fdba74',
  yellow: '#facc15', mustard: '#d4a017', gold: '#d4af37', beige: '#e7d8c0', cream: '#f5f0e1', ivory: '#fffff0',
  sand: '#d6c6a5', tan: '#d2b48c', khaki: '#c3b091', brown: '#8b5a2b', chocolate: '#5c3317', camel: '#c19a6b',
  green: '#16a34a', olive: '#6b8e23', sage: '#9caf88', mint: '#a7f3d0', forest: '#14532d', emerald: '#059669',
  teal: '#0d9488', turquoise: '#40e0d0', cyan: '#06b6d4', blue: '#2563eb', navy: '#1e3a8a', sky: '#7dd3fc',
  cobalt: '#0047ab', indigo: '#4f46e5', purple: '#9333ea', violet: '#8b5cf6', lavender: '#c4b5fd', lilac: '#c8a2c8',
  plum: '#8e4585', magenta: '#d946ef', copper: '#b87333', bronze: '#cd7f32', rust: '#b7410e', natural: '#e8dcc8',
};

/**
 * Resolve a product color name (e.g. "Navy", "Forest Green") to a CSS color.
 * Unknown names get a deterministic hue so swatches stay stable.
 * @param {string} name
 * @returns {string}
 */
export function colorToCss(name) {
  const key = String(name || '').toLowerCase().trim();
  if (NAMED[key]) return NAMED[key];
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(key)) return key;
  // Try each word, last word first ("Forest Green" -> green; "Sky Blue" -> blue).
  const words = key.split(/[\s-]+/).reverse();
  for (const w of words) if (NAMED[w]) return NAMED[w];
  return `hsl(${hashString(key) % 360} 55% 55%)`;
}

/**
 * Whether a CSS color is light (to choose a contrasting check mark).
 * Only handles hex values; HSL fallbacks are treated as mid-tone.
 * @param {string} css
 */
export function isLight(css) {
  const m = /^#([0-9a-f]{6})$/i.exec(css);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255; const g = (n >> 8) & 255; const b = n & 255;
  return (r * 299 + g * 587 + b * 114) / 1000 > 170;
}

/**
 * Normalize an option given as a string or `{name, value?, count?}`.
 * @param {string|{name?:string,value?:string,label?:string,id?:string,count?:number,hex?:string}} c
 */
export function colorOption(c) {
  if (typeof c === 'string') return { value: c, label: c, count: null, css: colorToCss(c) };
  const value = c?.value ?? c?.name ?? c?.id ?? c?.label ?? '';
  return {
    value: String(value),
    label: String(c?.label ?? c?.name ?? value),
    count: c?.count ?? null,
    css: c?.hex ? String(c.hex) : colorToCss(String(value)),
  };
}

let seq = 0;

/**
 * Single-select color picker rendered as round swatches (ARIA radio group).
 * Arrow keys move the selection; the selected color name is shown as text.
 *
 * @param {Object} props
 * @param {Array<string|{name:string}>} props.colors
 * @param {string} [props.value]
 * @param {(value: string) => void} [props.onChange]
 * @param {string} [props.label='Color']
 * @param {'sm'|'md'|'lg'} [props.size='md']
 * @param {string[]} [props.unavailable=[]]   Colors to show as disabled.
 * @returns {HTMLDivElement}
 */
export function ColorSwatches({ colors = [], value, onChange = () => {}, label = 'Color', size = 'md', unavailable = [] } = {}) {
  seq += 1;
  const labelId = `c-swatches-label-${seq}`;
  const opts = colors.map(colorOption);
  let current = value ?? null;

  const selectedText = h('span', { class: 'c-swatches__value' });
  const buttons = opts.map((o) => {
    const css = o.css;
    const disabled = unavailable.includes(o.value);
    const b = h('button', {
      class: `c-swatches__swatch${isLight(css) ? ' is-light' : ''}`,
      type: 'button',
      role: 'radio',
      'aria-label': o.label + (disabled ? ' (unavailable)' : ''),
      'aria-disabled': disabled ? 'true' : null,
      title: o.label,
      dataset: { value: o.value },
    }, h('span', { class: 'c-swatches__check', 'aria-hidden': 'true' }, icon('check', 14)));
    b.style.setProperty('--swatch', css);
    b.addEventListener('click', () => { if (!disabled) select(o.value, true); });
    return b;
  });

  const group = h('div', { class: 'c-swatches__list', role: 'radiogroup', 'aria-labelledby': labelId }, buttons);
  group.addEventListener('keydown', (e) => {
    const idx = Math.max(0, opts.findIndex((o) => o.value === current));
    const next = rovingIndex(e, idx, opts.length, 'both');
    if (next < 0) return;
    e.preventDefault();
    if (!unavailable.includes(opts[next].value)) select(opts[next].value, true);
    buttons[next].focus();
  });

  /**
   * @param {string|null} v
   * @param {boolean} emit
   */
  function select(v, emit) {
    current = v;
    let anyChecked = false;
    buttons.forEach((b, i) => {
      const on = opts[i].value === v;
      anyChecked = anyChecked || on;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.classList.toggle('is-selected', on);
      b.tabIndex = on ? 0 : -1;
    });
    if (!anyChecked && buttons[0]) buttons[0].tabIndex = 0;
    const sel = opts.find((o) => o.value === v);
    selectedText.textContent = sel ? sel.label : '';
    if (emit) onChange(v);
  }
  select(current, false);

  const root = h('div', { class: `c-swatches c-swatches--${size}` },
    h('div', { class: 'c-swatches__header' },
      h('span', { class: 'c-swatches__label', id: labelId }, label), selectedText),
    group);
  root.setValue = (v) => select(v, false);
  return root;
}
