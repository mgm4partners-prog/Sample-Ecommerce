/**
 * Size picker (ARIA radio group of buttons).
 * @module components/SizePicker
 */
import { h } from '../core/dom.js';
import { rovingIndex } from './a11y.js';
import { openModal } from './Modal.js';

let seq = 0;

/** Simple generic size guide shown from the "Size guide" link. */
function sizeGuide() {
  const rows = [
    ['XS', '32–34', '24–26'], ['S', '35–37', '27–29'], ['M', '38–40', '30–32'],
    ['L', '41–43', '33–35'], ['XL', '44–46', '36–38'], ['XXL', '47–49', '39–41'],
  ];
  return h('table', { class: 'c-size-guide' },
    h('caption', { class: 'u-sr-only' }, 'Size guide in inches'),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Size'), h('th', { scope: 'col' }, 'Chest (in)'), h('th', { scope: 'col' }, 'Waist (in)'))),
    h('tbody', {}, rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, r[0]), h('td', {}, r[1]), h('td', {}, r[2])))));
}

/**
 * Size selector.
 *
 * @param {Object} props
 * @param {string[]} props.sizes
 * @param {string} [props.value]
 * @param {(size: string) => void} [props.onChange]
 * @param {string[]} [props.unavailable=[]]  Sizes rendered crossed-out and not selectable.
 * @param {string} [props.label='Size']
 * @param {boolean} [props.showGuide=true]   Show a "Size guide" link opening a modal.
 * @param {string} [props.error]             Inline error (e.g. "Please select a size").
 * @returns {HTMLDivElement}
 */
export function SizePicker({ sizes = [], value, onChange = () => {}, unavailable = [], label = 'Size', showGuide = true, error } = {}) {
  seq += 1;
  const labelId = `c-sizes-label-${seq}`;
  const errId = `c-sizes-err-${seq}`;
  let current = value ?? null;

  const buttons = sizes.map((s) => {
    const disabled = unavailable.includes(s);
    return h('button', {
      class: 'c-sizes__option',
      type: 'button',
      role: 'radio',
      'aria-disabled': disabled ? 'true' : null,
      'aria-label': disabled ? `${s} (unavailable)` : null,
      dataset: { value: s },
      onClick: () => { if (!disabled) select(s, true); },
    }, s);
  });

  const errEl = h('p', { class: 'c-sizes__error', id: errId, role: 'alert', hidden: !error }, error || '');
  const group = h('div', {
    class: 'c-sizes__list',
    role: 'radiogroup',
    'aria-labelledby': labelId,
    'aria-describedby': errId,
  }, buttons);

  group.addEventListener('keydown', (e) => {
    const idx = Math.max(0, sizes.indexOf(current));
    const next = rovingIndex(e, idx, sizes.length, 'both');
    if (next < 0) return;
    e.preventDefault();
    if (!unavailable.includes(sizes[next])) select(sizes[next], true);
    buttons[next].focus();
  });

  /**
   * @param {string|null} v
   * @param {boolean} emit
   */
  function select(v, emit) {
    current = v;
    let any = false;
    buttons.forEach((b, i) => {
      const on = sizes[i] === v;
      any = any || on;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.classList.toggle('is-selected', on);
      b.tabIndex = on ? 0 : -1;
    });
    if (!any && buttons[0]) buttons[0].tabIndex = 0;
    if (v) setError('');
    if (emit) onChange(v);
  }

  /** @param {string} msg */
  function setError(msg) {
    errEl.textContent = msg || '';
    errEl.hidden = !msg;
    root.classList.toggle('has-error', !!msg);
  }

  const root = h('div', { class: 'c-sizes' },
    h('div', { class: 'c-sizes__header' },
      h('span', { class: 'c-sizes__label', id: labelId }, label),
      showGuide
        ? h('button', {
          class: 'c-sizes__guide',
          type: 'button',
          onClick: () => openModal({ title: 'Size guide', content: sizeGuide(), size: 'sm' }),
        }, 'Size guide')
        : null),
    group, errEl);

  select(current, false);
  if (error) setError(error);
  root.setError = setError;
  root.getValue = () => current;
  return root;
}
