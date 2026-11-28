/**
 * ShopLite admin — shared UI building blocks.
 *
 * Small, composable helpers that every admin page uses so the panel looks
 * and behaves consistently: page headers, panels (cards), KPI tiles, status
 * pills, form fields, confirmation dialogs, loading/error states and the
 * order-status state machine.
 *
 * @module admin/ui
 */
import { h, icon } from '../core/dom.js';
import { Button } from '../components/Button.js';
import { openModal } from '../components/Modal.js';
import { toast } from '../services/notifications.js';

/* ------------------------------------------------------------------------ */
/* Navigation                                                                */
/* ------------------------------------------------------------------------ */

/**
 * Admin route href.
 * @param {string} path e.g. '/orders/123'
 * @returns {string} '#/orders/123'
 */
export function href(path) {
  return `#${path}`;
}

/**
 * Navigate within the admin router.
 * @param {string} path
 */
export function go(path) {
  location.hash = `#${path}`;
}

/* ------------------------------------------------------------------------ */
/* Order statuses                                                            */
/* ------------------------------------------------------------------------ */

/** All order statuses in lifecycle order. */
export const ORDER_STATUSES = ['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];

/**
 * Allowed status transitions. Terminal states (cancelled, refunded) have none.
 * @type {Record<string, string[]>}
 */
export const STATUS_TRANSITIONS = {
  pending: ['paid', 'cancelled'],
  paid: ['processing', 'cancelled', 'refunded'],
  processing: ['shipped', 'cancelled', 'refunded'],
  shipped: ['delivered', 'refunded'],
  delivered: ['refunded'],
  cancelled: [],
  refunded: [],
};

/** Human copy for each status transition button. */
export const STATUS_ACTION_LABELS = {
  paid: 'Mark as paid',
  processing: 'Start processing',
  shipped: 'Mark as shipped',
  delivered: 'Mark as delivered',
  cancelled: 'Cancel order',
  refunded: 'Refund order',
};

/**
 * Statuses an order may move to next.
 * @param {string} status
 * @returns {string[]}
 */
export function nextStatuses(status) {
  return STATUS_TRANSITIONS[status] || [];
}

/**
 * Coloured status pill (orders, reviews, coupons, stock...).
 * @param {string} status
 * @param {string} [label] override label text
 * @returns {HTMLSpanElement}
 */
export function statusPill(status, label) {
  const key = String(status || 'unknown').toLowerCase().replace(/[^a-z0-9-]/g, '-');
  return h('span', { class: `a-status a-status--${key}` },
    h('span', { class: 'a-status__dot', 'aria-hidden': 'true' }),
    label || key.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase()));
}

/**
 * Stock level pill: out (0), low (<= threshold), ok.
 * @param {number} stock
 * @param {number} [threshold=5]
 * @returns {HTMLSpanElement}
 */
export function stockPill(stock, threshold = 5) {
  const n = Number(stock) || 0;
  if (n <= 0) return statusPill('out', 'Out of stock');
  if (n <= threshold) return statusPill('low', `Low · ${n}`);
  return statusPill('ok', `In stock · ${n}`);
}

/* ------------------------------------------------------------------------ */
/* Layout pieces                                                             */
/* ------------------------------------------------------------------------ */

/**
 * Page header with title, optional subtitle, back link and action buttons.
 * @param {{ title:string, subtitle?:string|Node, back?:{href:string,label:string},
 *           actions?:Node[], meta?:Node }} props
 * @returns {HTMLElement}
 */
export function pageHeader({ title, subtitle, back, actions = [], meta } = {}) {
  return h('header', { class: 'a-page-header' },
    h('div', { class: 'a-page-header__main' },
      back ? h('a', { class: 'a-page-header__back', href: back.href }, icon('chevronLeft', 16), back.label) : null,
      h('h1', { class: 'a-page-header__title' }, title),
      subtitle ? h('p', { class: 'a-page-header__subtitle' }, subtitle) : null,
      meta || null),
    actions.length ? h('div', { class: 'a-page-header__actions' }, actions) : null);
}

/**
 * Card-like panel with optional header and actions.
 * @param {{ title?:string, subtitle?:string, actions?:Node[], body?:Node|Node[],
 *           className?:string, flush?:boolean, footer?:Node }} props
 * @returns {HTMLElement}
 */
export function panel({ title, subtitle, actions = [], body, className = '', flush = false, footer } = {}) {
  return h('section', { class: ['a-panel', flush && 'a-panel--flush', className] },
    title || actions.length
      ? h('header', { class: 'a-panel__header' },
        h('div', {},
          title ? h('h2', { class: 'a-panel__title' }, title) : null,
          subtitle ? h('p', { class: 'a-panel__subtitle' }, subtitle) : null),
        actions.length ? h('div', { class: 'a-panel__actions' }, actions) : null)
      : null,
    h('div', { class: 'a-panel__body' }, body),
    footer ? h('footer', { class: 'a-panel__footer' }, footer) : null);
}

/**
 * KPI tile for the dashboard.
 * @param {{ label:string, value:string, delta?:number|null, hint?:string,
 *           iconName?:string, spark?:SVGElement, invert?:boolean }} props
 *   `delta` is a ratio (0.12 = +12%); `invert` treats decreases as good.
 * @returns {HTMLElement}
 */
export function kpiCard({ label, value, delta = null, hint, iconName, spark, invert = false }) {
  let deltaEl = null;
  if (delta !== null && Number.isFinite(delta)) {
    const up = delta >= 0;
    const good = invert ? !up : up;
    deltaEl = h('span', {
      class: ['a-kpi__delta', good ? 'is-good' : 'is-bad'],
      title: 'Compared with the previous period',
    }, `${up ? '▲' : '▼'} ${Math.abs(delta * 100).toFixed(1)}%`);
  }
  return h('article', { class: 'a-kpi' },
    h('div', { class: 'a-kpi__top' },
      h('span', { class: 'a-kpi__label' }, label),
      iconName ? h('span', { class: 'a-kpi__icon', 'aria-hidden': 'true' }, icon(iconName, 18)) : null),
    h('div', { class: 'a-kpi__value' }, value),
    h('div', { class: 'a-kpi__foot' }, deltaEl, hint ? h('span', { class: 'a-kpi__hint' }, hint) : null),
    spark ? h('div', { class: 'a-kpi__spark' }, spark) : null);
}

/**
 * Definition list of label/value pairs.
 * @param {Array<[string, *]>} pairs
 * @returns {HTMLDListElement}
 */
export function keyValues(pairs) {
  return h('dl', { class: 'a-kv' }, pairs.filter(Boolean).map(([k, v]) => [
    h('dt', { class: 'a-kv__key' }, k),
    h('dd', { class: 'a-kv__value' }, v === null || v === undefined || v === '' ? '—' : v),
  ]));
}

/**
 * Loading placeholder for async page sections.
 * @param {string} [text]
 * @returns {HTMLElement}
 */
export function loadingBlock(text = 'Loading…') {
  return h('div', { class: 'a-loading', role: 'status', 'aria-live': 'polite' },
    h('span', { class: 'a-loading__spinner', 'aria-hidden': 'true' }), text);
}

/**
 * Error state with optional retry.
 * @param {unknown} err
 * @param {() => void} [retry]
 * @returns {HTMLElement}
 */
export function errorBlock(err, retry) {
  console.error('[admin]', err);
  return h('div', { class: 'a-error', role: 'alert' },
    icon('warning', 22),
    h('div', {},
      h('strong', {}, 'Something went wrong'),
      h('p', { class: 'u-muted u-small' }, err && err.message ? err.message : String(err || 'Unknown error'))),
    retry ? Button({ text: 'Retry', variant: 'secondary', size: 'sm', icon: 'refresh', onClick: retry }) : null);
}

/**
 * Compact empty state.
 * @param {{ iconName?:string, title:string, text?:string, action?:Node }} props
 * @returns {HTMLElement}
 */
export function emptyBlock({ iconName = 'box', title, text, action } = {}) {
  return h('div', { class: 'a-empty' },
    h('span', { class: 'a-empty__icon', 'aria-hidden': 'true' }, icon(iconName, 28)),
    h('p', { class: 'a-empty__title' }, title),
    text ? h('p', { class: 'a-empty__text' }, text) : null,
    action || null);
}

/**
 * Segmented control (radio-button group styled as tabs).
 * @param {{ options:Array<{value:string,label:string,count?:number}>, value:string,
 *           onChange:(v:string)=>void, label?:string }} props
 * @returns {HTMLElement}
 */
export function segmented({ options, value, onChange, label = 'Filter' }) {
  const root = h('div', { class: 'a-segmented', role: 'radiogroup', 'aria-label': label });
  const render = (current) => {
    root.replaceChildren(...options.map((o) => h('button', {
      type: 'button',
      role: 'radio',
      class: ['a-segmented__item', o.value === current && 'is-active'],
      'aria-checked': o.value === current ? 'true' : 'false',
      onClick: () => { render(o.value); onChange(o.value); },
    }, o.label, o.count !== undefined ? h('span', { class: 'a-segmented__count' }, String(o.count)) : null)));
  };
  render(value);
  return root;
}

/* ------------------------------------------------------------------------ */
/* Forms                                                                     */
/* ------------------------------------------------------------------------ */

let fieldSeq = 0;

/**
 * @typedef {Object} FieldHandle
 * @property {HTMLElement} el       wrapper element to insert in the form
 * @property {HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement} input
 * @property {(msg:string|null)=>void} setError
 * @property {() => *} getValue      typed value (number for number inputs, boolean for checkboxes)
 * @property {(v:*) => void} setValue
 */

/**
 * Labelled form control with hint + error slot.
 *
 * @param {{ label:string, name:string, type?:string, value?:*, hint?:string,
 *           options?:Array<{value:string,label:string}|string>, placeholder?:string,
 *           required?:boolean, rows?:number, attrs?:object, prefix?:string, suffix?:string,
 *           onInput?:(e:Event)=>void, className?:string }} props
 * @returns {FieldHandle}
 */
export function field(props) {
  const {
    label, name, type = 'text', value = '', hint, options, placeholder, required = false,
    rows = 4, attrs = {}, prefix, suffix, onInput, className = '',
  } = props;
  const id = `a-f-${name}-${++fieldSeq}`;
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  const describedBy = [hint ? hintId : null, errId].filter(Boolean).join(' ');
  let input;
  const common = {
    id, name, required, placeholder, 'aria-describedby': describedBy, ...attrs,
    onInput: (e) => { setError(null); if (onInput) onInput(e); },
  };

  if (type === 'select') {
    input = h('select', { class: 'a-input a-input--select', ...common, onChange: common.onInput },
      (options || []).map((o) => {
        const opt = typeof o === 'string' ? { value: o, label: o } : o;
        return h('option', { value: opt.value, selected: String(opt.value) === String(value ?? '') }, opt.label);
      }));
  } else if (type === 'textarea') {
    input = h('textarea', { class: 'a-input a-input--textarea', rows, ...common });
    input.value = value ?? '';
  } else if (type === 'checkbox' || type === 'switch') {
    input = h('input', { type: 'checkbox', class: type === 'switch' ? 'a-switch__input' : 'a-checkbox', ...common, onChange: common.onInput });
    input.checked = !!value;
  } else {
    input = h('input', { type, class: 'a-input', ...common });
    input.value = value ?? '';
  }

  const error = h('p', { class: 'a-field__error', id: errId, 'aria-live': 'polite' });

  let control = input;
  if (prefix || suffix) {
    control = h('div', { class: 'a-input-group' },
      prefix ? h('span', { class: 'a-input-group__addon' }, prefix) : null,
      input,
      suffix ? h('span', { class: 'a-input-group__addon' }, suffix) : null);
  }

  let el;
  if (type === 'checkbox' || type === 'switch') {
    el = h('div', { class: ['a-field a-field--check', className] },
      h('label', { class: type === 'switch' ? 'a-switch' : 'a-check', for: id },
        input,
        type === 'switch' ? h('span', { class: 'a-switch__track', 'aria-hidden': 'true' }) : null,
        h('span', { class: 'a-check__label' }, label)),
      hint ? h('p', { class: 'a-field__hint', id: hintId }, hint) : null,
      error);
  } else {
    el = h('div', { class: ['a-field', className] },
      h('label', { class: 'a-field__label', for: id }, label, required ? h('span', { class: 'a-field__req', 'aria-hidden': 'true' }, ' *') : null),
      control,
      hint ? h('p', { class: 'a-field__hint', id: hintId }, hint) : null,
      error);
  }

  /** @param {string|null} msg */
  function setError(msg) {
    error.textContent = msg || '';
    el.classList.toggle('has-error', !!msg);
    if (msg) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  return {
    el,
    input,
    setError,
    getValue() {
      if (type === 'checkbox' || type === 'switch') return input.checked;
      if (type === 'number') return input.value === '' ? null : Number(input.value);
      return input.value;
    },
    setValue(v) {
      if (type === 'checkbox' || type === 'switch') input.checked = !!v;
      else input.value = v ?? '';
    },
  };
}

/**
 * Parse a currency input ("12.34", "$1,299") to integer cents.
 * @param {string|number} v
 * @returns {number|null} null when empty/invalid
 */
export function parseMoneyInput(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[^0-9.-]/g, '');
  if (!s || s === '-' || s === '.') return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/**
 * Format cents for a money input ("12.34").
 * @param {number|null|undefined} cents
 * @returns {string}
 */
export function centsToInput(cents) {
  return cents === null || cents === undefined || cents === '' ? '' : (Number(cents) / 100).toFixed(2);
}

/**
 * yyyy-mm-dd for <input type="date"> in local time.
 * @param {Date|string} d
 * @returns {string}
 */
export function toDateInput(d) {
  const date = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/* ------------------------------------------------------------------------ */
/* Dialogs & feedback                                                        */
/* ------------------------------------------------------------------------ */

/**
 * Promise-based confirmation dialog.
 * @param {{ title?:string, message?:string|Node, confirmText?:string, danger?:boolean }} opts
 * @returns {Promise<boolean>}
 */
export function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    let ok = false;
    openModal({
      title,
      size: 'sm',
      content: typeof message === 'string' ? h('p', { class: 'a-dialog-text' }, message) : message,
      onClose: () => resolve(ok),
      actions: [
        { text: 'Cancel', variant: 'ghost' },
        { text: confirmText, variant: danger ? 'danger' : 'primary', autofocus: true, onClick: () => { ok = true; } },
      ],
    });
  });
}

/**
 * Show a toast through the notifications service.
 * @param {string} message
 * @param {'info'|'success'|'error'|'warning'} [type='info']
 */
export function notify(message, type = 'info') {
  try {
    toast(message, type);
  } catch (err) {
    console.warn('[admin] toast failed', err, message);
  }
}

/**
 * Re-export of the Button component for convenience in admin pages.
 * @see ../components/Button.js
 */
export { Button };

/**
 * Small icon-only action button used inside table rows.
 * @param {{ iconName:string, label:string, onClick:(e:MouseEvent)=>void, danger?:boolean }} props
 * @returns {HTMLButtonElement}
 */
export function iconButton({ iconName, label, onClick, danger = false }) {
  return h('button', {
    type: 'button',
    class: ['a-icon-btn', danger && 'a-icon-btn--danger'],
    title: label,
    'aria-label': label,
    onClick: (e) => { e.stopPropagation(); onClick(e); },
  }, icon(iconName, 16));
}

/**
 * Wrap an async page body so it shows a loader and error state.
 * The `build` callback receives a `reload()` function.
 * @param {(reload:()=>Promise<void>) => Promise<Node>} build
 * @returns {HTMLElement} container that fills in when ready
 */
export function asyncSection(build) {
  const box = h('div', { class: 'a-async' }, loadingBlock());
  const reload = async () => {
    box.setAttribute('aria-busy', 'true');
    try {
      const node = await build(reload);
      box.replaceChildren(node);
    } catch (err) {
      box.replaceChildren(errorBlock(err, reload));
    } finally {
      box.removeAttribute('aria-busy');
    }
  };
  reload();
  return box;
}
