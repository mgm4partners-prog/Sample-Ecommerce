/**
 * Accessible tabs (WAI-ARIA Tabs pattern, automatic activation).
 * @module components/Tabs
 */
import { h } from '../core/dom.js';
import { rovingIndex } from './a11y.js';
import { onDisconnect } from './lifecycle.js';

let seq = 0;

/**
 * @typedef {Object} TabDef
 * @property {string} id
 * @property {string|Node} label
 * @property {string|Node|(() => Node|Promise<Node>)} content  A function is
 *   rendered lazily the first time its tab is selected.
 * @property {string|number} [badge]  Optional counter shown next to the label.
 */

/**
 * Tabs with arrow-key (Left/Right/Home/End) navigation and lazy panels.
 *
 * The returned element exposes `select(id)`.
 *
 * @param {Object} props
 * @param {TabDef[]} props.tabs
 * @param {string} [props.active]                 Initially selected tab id.
 * @param {(id: string) => void} [props.onChange]
 * @param {string} [props.label='Tabs']           Accessible name of the tablist.
 * @returns {HTMLDivElement}
 */
export function Tabs({ tabs = [], active, onChange, label = 'Tabs' } = {}) {
  seq += 1;
  const base = `c-tabs-${seq}`;
  let currentIndex = Math.max(0, tabs.findIndex((t) => t.id === active));
  const rendered = new Set();

  const buttons = tabs.map((t, i) => h('button', {
    class: 'c-tabs__tab',
    type: 'button',
    role: 'tab',
    id: `${base}-tab-${i}`,
    'aria-controls': `${base}-panel-${i}`,
    'aria-selected': 'false',
    tabindex: '-1',
    dataset: { id: t.id },
    onClick: () => select(i, true),
  }, t.label, t.badge != null && t.badge !== '' ? h('span', { class: 'c-tabs__badge' }, String(t.badge)) : null));

  const panels = tabs.map((t, i) => h('div', {
    class: 'c-tabs__panel',
    role: 'tabpanel',
    id: `${base}-panel-${i}`,
    'aria-labelledby': `${base}-tab-${i}`,
    tabindex: '0',
    hidden: true,
  }));

  const indicator = h('span', { class: 'c-tabs__indicator', 'aria-hidden': 'true' });
  const list = h('div', { class: 'c-tabs__list', role: 'tablist', 'aria-label': label }, buttons, indicator);

  list.addEventListener('keydown', (e) => {
    const next = rovingIndex(e, currentIndex, tabs.length, 'horizontal');
    if (next < 0) return;
    e.preventDefault();
    select(next, true);
    buttons[next].focus();
  });

  /**
   * Render a panel's content (once).
   * @param {number} i
   */
  async function renderPanel(i) {
    if (rendered.has(i)) return;
    rendered.add(i);
    const c = tabs[i].content;
    const panel = panels[i];
    if (typeof c === 'function') {
      panel.setAttribute('aria-busy', 'true');
      try {
        const node = await c();
        if (node != null) panel.append(node instanceof Node ? node : String(node));
      } catch (err) {
        console.error('[Tabs] panel render failed', err);
        panel.append(h('p', { class: 'c-tabs__error' }, 'Could not load this section.'));
      } finally {
        panel.removeAttribute('aria-busy');
      }
    } else if (c instanceof Node) {
      panel.append(c);
    } else if (c != null) {
      panel.append(h('p', {}, String(c)));
    }
  }

  /** Move the underline indicator under the active tab. */
  function placeIndicator() {
    const b = buttons[currentIndex];
    if (!b || !b.isConnected) return;
    indicator.style.width = `${b.offsetWidth}px`;
    indicator.style.transform = `translateX(${b.offsetLeft}px)`;
  }

  /**
   * Select a tab by index.
   * @param {number} i
   * @param {boolean} [emit]
   */
  function select(i, emit = false) {
    if (i < 0 || i >= tabs.length) return;
    const changed = i !== currentIndex;
    currentIndex = i;
    buttons.forEach((b, j) => {
      const on = j === i;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle('is-active', on);
      panels[j].hidden = !on;
    });
    renderPanel(i);
    placeIndicator();
    if (emit && changed && onChange) onChange(tabs[i].id);
  }

  const root = h('div', { class: 'c-tabs' }, list, panels);
  select(currentIndex);
  // Position indicator after layout; keep it in sync on resize.
  requestAnimationFrame(placeIndicator);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(placeIndicator);
    ro.observe(list);
    onDisconnect(root, () => ro.disconnect());
  }

  root.select = (id) => select(tabs.findIndex((t) => t.id === id), true);
  return root;
}
