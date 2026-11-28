/**
 * Progress stepper (e.g. checkout steps).
 * @module components/Stepper
 */
import { h, icon } from '../core/dom.js';

/**
 * Ordered list of steps with completed / current / upcoming states.
 *
 * @param {Object} props
 * @param {Array<string|{id:string,label:string}>} props.steps
 * @param {number|string} [props.current=0]   Index or id of the current step.
 * @param {(index: number, step: {id:string,label:string}) => void} [props.onStepClick]
 *   When given, completed steps become buttons that navigate back.
 * @returns {HTMLElement}
 */
export function Stepper({ steps = [], current = 0, onStepClick } = {}) {
  const list = steps.map((s, i) => (typeof s === 'string' ? { id: String(i), label: s } : s));
  const idx = typeof current === 'number' ? current : Math.max(0, list.findIndex((s) => s.id === current));
  const ratio = list.length > 1 ? Math.min(1, Math.max(0, idx / (list.length - 1))) : 0;

  const root = h('nav', { class: 'c-stepper', 'aria-label': 'Progress' },
    h('ol', { class: 'c-stepper__list' }, list.map((s, i) => {
      const state = i < idx ? 'complete' : i === idx ? 'current' : 'upcoming';
      const marker = h('span', { class: 'c-stepper__marker', 'aria-hidden': 'true' }, state === 'complete' ? icon('check', 14) : String(i + 1));
      const text = h('span', { class: 'c-stepper__label' }, s.label);
      const sr = h('span', { class: 'u-sr-only' }, state === 'complete' ? ' (completed)' : state === 'current' ? ' (current step)' : '');
      const content = state === 'complete' && onStepClick
        ? h('button', { type: 'button', class: 'c-stepper__btn', onClick: () => onStepClick(i, s) }, marker, text, sr)
        : h('span', { class: 'c-stepper__btn', 'aria-current': state === 'current' ? 'step' : null }, marker, text, sr);
      return h('li', { class: `c-stepper__step is-${state}` }, content);
    })));
  // Drives the filled portion of the connector line in CSS.
  root.style.setProperty('--stepper-progress-ratio', String(ratio));
  return root;
}
