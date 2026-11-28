/**
 * Button component.
 * @module components/Button
 */
import { h, icon as makeIcon } from '../core/dom.js';

/**
 * @typedef {Object} ButtonProps
 * @property {string} [text]          Visible label.
 * @property {'primary'|'secondary'|'ghost'|'danger'|'link'|'outline'} [variant='primary']
 * @property {'sm'|'md'|'lg'} [size='md']
 * @property {(e: MouseEvent) => void} [onClick]
 * @property {string} [icon]          Icon name from core/dom `icon()`.
 * @property {'left'|'right'} [iconPosition='left']
 * @property {'button'|'submit'|'reset'} [type='button']
 * @property {string} [href]          Render as an anchor styled like a button.
 * @property {boolean} [disabled]
 * @property {boolean} [loading]      Shows a spinner and disables the button.
 * @property {boolean} [block]        Full width.
 * @property {string} [ariaLabel]     Required for icon-only buttons.
 * @property {string} [className]
 * @property {Object} [attrs]         Extra attributes.
 */

/**
 * Create a button (or button-styled link).
 *
 * The returned element exposes `setLoading(bool)` so async handlers can toggle
 * the busy state without re-rendering.
 *
 * @param {ButtonProps} [props]
 * @returns {HTMLButtonElement|HTMLAnchorElement}
 */
export function Button(props = {}) {
  const {
    text = '',
    variant = 'primary',
    size = 'md',
    onClick,
    icon,
    iconPosition = 'left',
    type = 'button',
    href,
    disabled = false,
    loading = false,
    block = false,
    ariaLabel,
    className = '',
    attrs = {},
  } = props;

  const classes = [
    'c-button',
    `c-button--${variant}`,
    `c-button--${size}`,
    block ? 'c-button--block' : '',
    !text && icon ? 'c-button--icon-only' : '',
    className,
  ].filter(Boolean).join(' ');

  const iconEl = icon ? makeIcon(icon, size === 'sm' ? 16 : size === 'lg' ? 22 : 18) : null;
  if (iconEl) iconEl.setAttribute('aria-hidden', 'true');
  const label = text ? h('span', { class: 'c-button__label' }, text) : null;
  const spinner = h('span', { class: 'c-button__spinner', 'aria-hidden': 'true' });

  const children = iconPosition === 'right' ? [spinner, label, iconEl] : [spinner, iconEl, label];

  /** @type {HTMLButtonElement|HTMLAnchorElement} */
  let el;
  if (href) {
    el = h('a', { class: classes, href }, children);
    if (disabled) {
      el.setAttribute('aria-disabled', 'true');
      el.setAttribute('tabindex', '-1');
    }
  } else {
    el = h('button', { class: classes, type }, children);
    el.disabled = !!disabled;
  }
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v !== false && v != null) el.setAttribute(k, v === true ? '' : String(v));
  });
  if (ariaLabel) el.setAttribute('aria-label', ariaLabel);
  else if (!text && icon) el.setAttribute('aria-label', icon);

  if (onClick) {
    el.addEventListener('click', (e) => {
      if (el.getAttribute('aria-disabled') === 'true' || el.classList.contains('is-loading')) {
        e.preventDefault();
        return;
      }
      onClick(e);
    });
  }

  /**
   * Toggle the loading/busy state.
   * @param {boolean} on
   */
  el.setLoading = (on) => {
    el.classList.toggle('is-loading', !!on);
    el.setAttribute('aria-busy', on ? 'true' : 'false');
    if (el.tagName === 'BUTTON') el.disabled = !!on || !!disabled;
  };
  if (loading) el.setLoading(true);
  return el;
}
