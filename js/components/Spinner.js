/**
 * Loading spinner.
 * @module components/Spinner
 */
import { h } from '../core/dom.js';

/**
 * Accessible loading indicator.
 * @param {Object} [props]
 * @param {'sm'|'md'|'lg'} [props.size='md']
 * @param {string} [props.label='Loading…']  Announced to screen readers.
 * @param {boolean} [props.center=false]     Center within a padded block.
 * @returns {HTMLDivElement}
 */
export function Spinner({ size = 'md', label = 'Loading…', center = false } = {}) {
  return h('div', {
    class: `c-spinner c-spinner--${size}${center ? ' c-spinner--center' : ''}`,
    role: 'status',
    'aria-live': 'polite',
  },
  h('span', { class: 'c-spinner__ring', 'aria-hidden': 'true' }),
  h('span', { class: 'u-sr-only' }, label));
}
