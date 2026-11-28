/**
 * Badge / pill component.
 * @module components/Badge
 */
import { h } from '../core/dom.js';

/** Allowed tones; anything else falls back to 'neutral'. */
const TONES = ['neutral', 'primary', 'accent', 'success', 'warning', 'danger', 'info'];

/**
 * Small inline status label.
 * @param {Object} props
 * @param {string|number} props.text
 * @param {'neutral'|'primary'|'accent'|'success'|'warning'|'danger'|'info'} [props.tone='neutral']
 * @param {boolean} [props.solid=false]   Filled variant (stronger emphasis).
 * @param {string} [props.title]          Tooltip / accessible description.
 * @returns {HTMLSpanElement}
 */
export function Badge({ text, tone = 'neutral', solid = false, title } = {}) {
  const t = TONES.includes(tone) ? tone : 'neutral';
  return h('span', {
    class: `c-badge c-badge--${t}${solid ? ' c-badge--solid' : ''}`,
    title: title || null,
  }, String(text ?? ''));
}
