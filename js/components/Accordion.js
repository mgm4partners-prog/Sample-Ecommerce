/**
 * Accessible accordion (WAI-ARIA Accordion pattern).
 * @module components/Accordion
 */
import { h, icon } from '../core/dom.js';
import { rovingIndex } from './a11y.js';

let seq = 0;

/**
 * @typedef {Object} AccordionItem
 * @property {string|Node} title
 * @property {string|Node|(() => Node)} content   Functions render lazily on first open.
 * @property {boolean} [open]                       Initially expanded.
 */

/**
 * Expandable sections. Headers are buttons with `aria-expanded`; Up/Down,
 * Home/End move focus between headers; Enter/Space toggle.
 *
 * @param {Object} props
 * @param {AccordionItem[]} props.items
 * @param {boolean} [props.multiple=true]   Allow several sections open at once.
 * @param {'h2'|'h3'|'h4'} [props.headingLevel='h3']
 * @param {(index: number, open: boolean) => void} [props.onToggle]
 * @returns {HTMLDivElement}
 */
export function Accordion({ items = [], multiple = true, headingLevel = 'h3', onToggle } = {}) {
  seq += 1;
  const base = `c-accordion-${seq}`;
  const rendered = new Set();

  const sections = items.map((item, i) => {
    const btnId = `${base}-btn-${i}`;
    const panelId = `${base}-panel-${i}`;
    const button = h('button', {
      class: 'c-accordion__trigger',
      type: 'button',
      id: btnId,
      'aria-expanded': 'false',
      'aria-controls': panelId,
    },
    h('span', { class: 'c-accordion__title' }, item.title),
    h('span', { class: 'c-accordion__chevron', 'aria-hidden': 'true' }, icon('chevronDown', 18)));
    const inner = h('div', { class: 'c-accordion__inner' });
    const panel = h('div', {
      class: 'c-accordion__panel',
      id: panelId,
      role: 'region',
      'aria-labelledby': btnId,
      hidden: true,
    }, inner);
    const section = h('div', { class: 'c-accordion__item' }, h(headingLevel, { class: 'c-accordion__heading' }, button), panel);
    return { item, button, panel, inner, section };
  });

  /**
   * Render content lazily.
   * @param {number} i
   */
  function ensureContent(i) {
    if (rendered.has(i)) return;
    rendered.add(i);
    const { item, inner } = sections[i];
    const c = typeof item.content === 'function' ? item.content() : item.content;
    if (c instanceof Node) inner.append(c);
    else if (c != null) inner.append(h('p', {}, String(c)));
  }

  /**
   * Open or close a section.
   * @param {number} i
   * @param {boolean} open
   */
  function setOpen(i, open) {
    const s = sections[i];
    if (!s) return;
    const isOpen = s.button.getAttribute('aria-expanded') === 'true';
    if (isOpen === open) return;
    if (open) {
      ensureContent(i);
      if (!multiple) sections.forEach((_, j) => { if (j !== i) setOpen(j, false); });
    }
    s.button.setAttribute('aria-expanded', open ? 'true' : 'false');
    s.section.classList.toggle('is-open', open);
    s.panel.hidden = !open;
    onToggle?.(i, open);
  }

  sections.forEach((s, i) => {
    s.button.addEventListener('click', () => setOpen(i, s.button.getAttribute('aria-expanded') !== 'true'));
    if (s.item.open) setOpen(i, true);
  });

  const root = h('div', { class: 'c-accordion' }, sections.map((s) => s.section));
  root.addEventListener('keydown', (e) => {
    const idx = sections.findIndex((s) => s.button === document.activeElement);
    if (idx < 0) return;
    const next = rovingIndex(e, idx, sections.length, 'vertical');
    if (next < 0) return;
    e.preventDefault();
    sections[next].button.focus();
  });

  root.open = (i) => setOpen(i, true);
  root.close = (i) => setOpen(i, false);
  return root;
}
