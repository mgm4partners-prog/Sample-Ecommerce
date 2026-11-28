/**
 * Empty state block (no results, empty cart, etc.).
 * @module components/EmptyState
 */
import { h, icon as makeIcon } from '../core/dom.js';
import { Button } from './Button.js';

/**
 * @typedef {Object} EmptyAction
 * @property {string} label
 * @property {string} [href]
 * @property {Function} [onClick]
 * @property {string} [variant]
 */

/**
 * Friendly placeholder for empty collections.
 * @param {Object} props
 * @param {string} [props.icon='box']     Icon name.
 * @param {string} props.title
 * @param {string|Node} [props.text]
 * @param {EmptyAction|Node|Array<EmptyAction|Node>} [props.action]
 * @param {boolean} [props.compact=false]
 * @returns {HTMLDivElement}
 */
export function EmptyState({ icon = 'box', title, text, action, compact = false } = {}) {
  const actions = (Array.isArray(action) ? action : [action]).filter(Boolean).map((a) =>
    a instanceof Node
      ? a
      : Button({ text: a.label || a.text, href: a.href, onClick: a.onClick, variant: a.variant || 'primary' }));

  const ic = makeIcon(icon, compact ? 32 : 48);
  ic.setAttribute('aria-hidden', 'true');

  return h('div', { class: `c-empty${compact ? ' c-empty--compact' : ''}` },
    h('div', { class: 'c-empty__icon' }, ic),
    title ? h('h3', { class: 'c-empty__title' }, title) : null,
    text ? h('p', { class: 'c-empty__text' }, text) : null,
    actions.length ? h('div', { class: 'c-empty__actions' }, actions) : null);
}
