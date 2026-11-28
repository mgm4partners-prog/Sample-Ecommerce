/**
 * Labeled form field with hint and inline error message.
 * @module components/FormField
 */
import { h, icon } from '../core/dom.js';

let seq = 0;

/**
 * @typedef {Object} FieldOption
 * @property {string} value
 * @property {string} label
 * @property {boolean} [disabled]
 */

/**
 * @typedef {Object} FormFieldProps
 * @property {string} [label]
 * @property {string} name
 * @property {'text'|'email'|'password'|'number'|'tel'|'url'|'search'|'date'|'textarea'|'select'|'checkbox'|'radio'} [type='text']
 * @property {any} [value]
 * @property {string} [error]          Initial error message.
 * @property {Array<FieldOption|string>} [options]  For select / radio.
 * @property {string} [placeholder]
 * @property {string} [hint]           Help text under the control.
 * @property {boolean} [required]      Adds the required marker (validation is schema-driven).
 * @property {boolean} [disabled]
 * @property {string} [autocomplete]
 * @property {string} [inputmode]
 * @property {number} [rows=4]         Textarea rows.
 * @property {number} [maxlength]      Also shows a live character counter for textareas.
 * @property {number|string} [min]
 * @property {number|string} [max]
 * @property {number|string} [step]
 * @property {'full'|'half'|'third'|'two-thirds'} [width='full']  Layout hint inside Form grids.
 * @property {(value:any, e:Event) => void} [onInput]
 * @property {(value:any, e:Event) => void} [onChange]
 * @property {(e:Event) => void} [onBlur]
 * @property {(value:string) => string} [format]  Live input formatter (e.g. card number spacing).
 */

/**
 * Normalize option entries.
 * @param {FieldOption|string} o
 * @returns {FieldOption}
 */
function opt(o) {
  return typeof o === 'string' ? { value: o, label: o } : { value: String(o.value), label: o.label ?? String(o.value), disabled: !!o.disabled };
}

/**
 * Create a form field. The wrapper element exposes:
 * - `getValue()` / `setValue(v)`
 * - `setError(msg|null)` — shows/hides the inline error, sets aria-invalid
 * - `focusControl()`
 * - `name`
 *
 * @param {FormFieldProps} props
 * @returns {HTMLDivElement}
 */
export function FormField(props = {}) {
  const {
    label = '',
    name,
    type = 'text',
    value,
    error = '',
    options = [],
    placeholder,
    hint,
    required = false,
    disabled = false,
    autocomplete,
    inputmode,
    rows = 4,
    maxlength,
    min,
    max,
    step,
    width = 'full',
    onInput,
    onChange,
    onBlur,
    format,
  } = props;

  seq += 1;
  const id = `f-${name || 'field'}-${seq}`;
  const hintId = `${id}-hint`;
  const errId = `${id}-error`;
  const describedBy = [hint ? hintId : null, errId].filter(Boolean).join(' ');

  const errEl = h('p', { class: 'c-field__error', id: errId, 'aria-live': 'polite' });
  const hintEl = hint ? h('p', { class: 'c-field__hint', id: hintId }, hint) : null;
  const reqMark = required ? h('span', { class: 'c-field__req', 'aria-hidden': 'true' }, '*') : null;

  /** @type {HTMLElement} */
  let control;
  /** @type {HTMLInputElement[]} */
  let radios = [];
  let counter = null;
  let extra = null;

  const common = {
    id,
    name,
    disabled,
    required,
    'aria-describedby': describedBy,
    autocomplete: autocomplete || null,
  };

  if (type === 'textarea') {
    control = h('textarea', { ...common, class: 'c-field__control c-field__textarea', rows: String(rows), placeholder: placeholder || null, maxlength: maxlength ? String(maxlength) : null });
    control.value = value ?? '';
    if (maxlength) {
      counter = h('span', { class: 'c-field__counter', 'aria-hidden': 'true' });
      const upd = () => {
        counter.textContent = `${control.value.length}/${maxlength}`;
        counter.classList.toggle('is-near', control.value.length > maxlength * 0.9);
      };
      control.addEventListener('input', upd);
      upd();
    }
  } else if (type === 'select') {
    control = h('select', { ...common, class: 'c-field__control c-field__select' },
      placeholder ? h('option', { value: '', disabled: required }, placeholder) : null,
      options.map(opt).map((o) => h('option', { value: o.value, disabled: o.disabled }, o.label)));
    control.value = value ?? '';
    extra = h('span', { class: 'c-field__select-icon', 'aria-hidden': 'true' }, icon('chevronDown', 16));
  } else if (type === 'checkbox') {
    control = h('input', { ...common, type: 'checkbox', class: 'c-field__checkbox', value: 'true' });
    control.checked = !!value;
  } else if (type === 'radio') {
    radios = options.map(opt).map((o, i) => h('input', {
      type: 'radio',
      id: `${id}-${i}`,
      name,
      value: o.value,
      class: 'c-field__radio',
      disabled: disabled || o.disabled,
      checked: String(value) === o.value,
    }));
    control = h('div', { class: 'c-field__radios', role: 'radiogroup', 'aria-labelledby': `${id}-legend`, 'aria-describedby': describedBy },
      radios.map((r, i) => h('label', { class: 'c-field__radio-label', for: r.id }, r, h('span', {}, opt(options[i]).label))));
  } else {
    control = h('input', {
      ...common,
      type,
      class: 'c-field__control',
      placeholder: placeholder || null,
      inputmode: inputmode || null,
      maxlength: maxlength ? String(maxlength) : null,
      min: min != null ? String(min) : null,
      max: max != null ? String(max) : null,
      step: step != null ? String(step) : null,
    });
    control.value = value ?? '';
    if (type === 'password') {
      const toggle = h('button', {
        type: 'button',
        class: 'c-field__reveal',
        'aria-label': 'Show password',
        'aria-pressed': 'false',
        'aria-controls': id,
      }, icon('eye', 18));
      toggle.addEventListener('click', () => {
        const show = control.getAttribute('type') === 'password';
        control.setAttribute('type', show ? 'text' : 'password');
        toggle.setAttribute('aria-pressed', show ? 'true' : 'false');
        toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        control.focus();
      });
      extra = toggle;
    }
  }

  /** Current value (boolean for checkbox, string otherwise). */
  const getValue = () => {
    if (type === 'checkbox') return control.checked;
    if (type === 'radio') return radios.find((r) => r.checked)?.value ?? '';
    return control.value;
  };

  /** @param {any} v */
  const setValue = (v) => {
    if (type === 'checkbox') control.checked = !!v;
    else if (type === 'radio') radios.forEach((r) => { r.checked = r.value === String(v); });
    else control.value = v ?? '';
  };

  if (format && control instanceof HTMLInputElement) {
    control.addEventListener('input', () => {
      const before = control.value;
      const formatted = format(before);
      if (formatted !== before) {
        const atEnd = control.selectionStart === before.length;
        control.value = formatted;
        if (atEnd) control.setSelectionRange(formatted.length, formatted.length);
      }
    });
  }

  // Input/change events bubble, so the radio group container works too.
  const target = control;
  if (onInput) target.addEventListener('input', (e) => onInput(getValue(), e));
  if (onChange) target.addEventListener('change', (e) => onChange(getValue(), e));
  if (onBlur) target.addEventListener('focusout', (e) => onBlur(e));

  let wrapper;
  if (type === 'checkbox') {
    wrapper = h('div', { class: `c-field c-field--checkbox c-field--${width}` },
      h('label', { class: 'c-field__check-label', for: id }, control, h('span', { class: 'c-field__check-text' }, label, reqMark)),
      hintEl, errEl);
  } else if (type === 'radio') {
    wrapper = h('div', { class: `c-field c-field--radio c-field--${width}` },
      h('span', { class: 'c-field__label', id: `${id}-legend` }, label, reqMark),
      control, hintEl, errEl);
  } else {
    wrapper = h('div', { class: `c-field c-field--${type} c-field--${width}` },
      label ? h('label', { class: 'c-field__label', for: id }, label, reqMark) : null,
      h('div', { class: `c-field__wrap${extra ? ' has-extra' : ''}` }, control, extra),
      h('div', { class: 'c-field__meta' }, hintEl, counter),
      errEl);
  }

  /**
   * Show or clear the inline error.
   * @param {string|null} msg
   */
  const setError = (msg) => {
    errEl.textContent = msg || '';
    wrapper.classList.toggle('has-error', !!msg);
    const targets = type === 'radio' ? radios : [control];
    targets.forEach((t) => {
      if (msg) t.setAttribute('aria-invalid', 'true');
      else t.removeAttribute('aria-invalid');
    });
  };

  if (!label && type !== 'radio' && type !== 'checkbox' && placeholder) control.setAttribute('aria-label', placeholder);
  setError(error);

  wrapper.name = name;
  wrapper.getValue = getValue;
  wrapper.setValue = setValue;
  wrapper.setError = setError;
  wrapper.focusControl = () => (type === 'radio' ? (radios.find((r) => r.checked) || radios[0]) : control)?.focus();
  wrapper.control = control;
  return wrapper;
}
