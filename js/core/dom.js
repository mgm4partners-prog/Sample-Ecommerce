/**
 * @file dom.js — tiny DOM construction helpers and the icon set.
 *
 * `h()` is a hyperscript-style element factory used across the app instead of
 * `innerHTML`, so user-provided text is always inserted as text nodes.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Property keys that receive special handling in `h()`. */
const SPECIAL_PROPS = new Set(['class', 'className', 'style', 'dataset', 'attrs', 'children', 'ref', 'html']);

/** Properties that must be assigned as DOM properties, not attributes. */
const DOM_PROPS = new Set(['value', 'checked', 'selected', 'indeterminate', 'muted', 'textContent']);

/**
 * Normalise a class value (string | array | object map) to a class string.
 * @param {string|Array|Object|null|undefined} value
 * @returns {string}
 */
function classNames(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(classNames).filter(Boolean).join(' ');
  if (typeof value === 'object') {
    return Object.keys(value).filter((k) => value[k]).join(' ');
  }
  return String(value);
}

/**
 * Append children (recursively flattening arrays) to a parent node.
 * Strings and numbers become text nodes; null/undefined/false/true are skipped.
 * @param {Node} parent
 * @param {Array} children
 */
function appendChildren(parent, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false || child === true) continue;
    if (Array.isArray(child)) {
      appendChildren(parent, child);
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

/**
 * Apply a props object to an element.
 * @param {Element} el
 * @param {Object} props
 * @param {boolean} isSvg
 */
function applyProps(el, props, isSvg) {
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined) continue;
    if (key === 'class' || key === 'className') {
      const cls = classNames(value);
      if (cls) {
        if (isSvg) el.setAttribute('class', cls);
        else el.className = el.className ? `${el.className} ${cls}` : cls;
      }
    } else if (key === 'style') {
      if (typeof value === 'string') {
        el.setAttribute('style', value);
      } else if (value && typeof value === 'object') {
        for (const [prop, v] of Object.entries(value)) {
          if (v === null || v === undefined || v === false) continue;
          if (prop.startsWith('--') || prop.includes('-')) el.style.setProperty(prop, String(v));
          else el.style[prop] = v;
        }
      }
    } else if (key === 'dataset') {
      if (value && typeof value === 'object') {
        for (const [dk, dv] of Object.entries(value)) {
          if (dv !== null && dv !== undefined && dv !== false) el.dataset[dk] = String(dv);
        }
      }
    } else if (key === 'attrs') {
      if (value && typeof value === 'object') applyProps(el, value, isSvg);
    } else if (key === 'ref') {
      if (typeof value === 'function') value(el);
    } else if (key === 'html') {
      // Explicit escape hatch for trusted, static markup only.
      el.innerHTML = value;
    } else if (key === 'children') {
      appendChildren(el, Array.isArray(value) ? value : [value]);
    } else if (/^on[A-Z]/.test(key) && typeof value === 'function') {
      const evt = key.slice(2).toLowerCase();
      el.addEventListener(evt, value);
    } else if (!isSvg && DOM_PROPS.has(key)) {
      el[key] = value;
    } else if (value === true) {
      el.setAttribute(key, '');
    } else if (value === false || value === null) {
      // omitted
    } else {
      el.setAttribute(key, String(value));
    }
  }
}

/**
 * Create an element. Hyperscript-style.
 *
 * @example
 *   h('button', { class: 'btn', onClick: save, disabled: busy }, 'Save')
 *
 * @param {string} tag Tag name (`svg` and its children are created in the SVG namespace when tag is prefixed `svg:` or is `svg`).
 * @param {Object|Node|string|Array|null} [props] Props object; if a child-like value is passed it is treated as the first child.
 * @param {...*} children Child nodes, strings, numbers or (nested) arrays.
 * @returns {HTMLElement}
 */
export function h(tag, props, ...children) {
  let isSvg = false;
  let name = tag;
  if (tag.startsWith('svg:')) {
    isSvg = true;
    name = tag.slice(4);
  } else if (tag === 'svg') {
    isSvg = true;
  }
  const el = isSvg ? document.createElementNS(SVG_NS, name) : document.createElement(name);
  const isPropsObject = props && typeof props === 'object' && !Array.isArray(props) && !(props instanceof Node);
  if (isPropsObject) {
    applyProps(el, props, isSvg);
  } else if (props !== undefined) {
    children.unshift(props);
  }
  appendChildren(el, children);
  return el;
}

/**
 * Create a DocumentFragment from children.
 * @param {...*} children
 * @returns {DocumentFragment}
 */
export function frag(...children) {
  const f = document.createDocumentFragment();
  appendChildren(f, children);
  return f;
}

/**
 * querySelector shortcut.
 * @param {string} selector
 * @param {ParentNode} [root=document]
 * @returns {Element|null}
 */
export function $(selector, root = document) {
  return root.querySelector(selector);
}

/**
 * querySelectorAll shortcut returning a real array.
 * @param {string} selector
 * @param {ParentNode} [root=document]
 * @returns {Element[]}
 */
export function $$(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

/**
 * Remove all child nodes of an element.
 * @param {Node} el
 * @returns {Node} the same element
 */
export function clear(el) {
  if (!el) return el;
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/**
 * Clear `target` then append `node` (node may be an array / fragment / string).
 * @param {Element} target
 * @param {*} node
 * @returns {Element}
 */
export function mount(target, node) {
  clear(target);
  appendChildren(target, [node]);
  return target;
}

/**
 * Escape a value for safe inclusion in HTML markup.
 * @param {*} str
 * @returns {string}
 */
export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Delegated event listener. Handler is called with `(event, matchedElement)`.
 * @param {Element|Document} root
 * @param {string} eventName
 * @param {string} selector
 * @param {(e: Event, target: Element) => void} handler
 * @returns {() => void} unsubscribe
 */
export function delegate(root, eventName, selector, handler) {
  const listener = (e) => {
    const start = e.target instanceof Element ? e.target : e.target && e.target.parentElement;
    if (!start) return;
    const match = start.closest(selector);
    if (match && root.contains(match)) handler(e, match);
  };
  root.addEventListener(eventName, listener);
  return () => root.removeEventListener(eventName, listener);
}

/* ------------------------------------------------------------------------ */
/* Icons — 24x24 stroke icons (Feather-like style, hand-authored paths).     */
/* Each entry is a list of [tag, attrs] shapes. `fill: true` icons are solid. */
/* ------------------------------------------------------------------------ */

const STAR = 'M12 2.5l2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.5l-5.87 3.08 1.12-6.54L2.5 9.41l6.56-.95L12 2.5z';
const HEART = 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z';

/** @type {Record<string, {fill?: boolean, shapes: Array<[string, Object]>}>} */
const ICONS = {
  cart: { shapes: [
    ['circle', { cx: 9, cy: 21, r: 1 }],
    ['circle', { cx: 20, cy: 21, r: 1 }],
    ['path', { d: 'M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6' }],
  ] },
  heart: { shapes: [['path', { d: HEART }]] },
  heartFilled: { fill: true, shapes: [['path', { d: HEART }]] },
  user: { shapes: [
    ['path', { d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' }],
    ['circle', { cx: 12, cy: 7, r: 4 }],
  ] },
  search: { shapes: [
    ['circle', { cx: 11, cy: 11, r: 8 }],
    ['line', { x1: 21, y1: 21, x2: 16.65, y2: 16.65 }],
  ] },
  menu: { shapes: [
    ['line', { x1: 3, y1: 12, x2: 21, y2: 12 }],
    ['line', { x1: 3, y1: 6, x2: 21, y2: 6 }],
    ['line', { x1: 3, y1: 18, x2: 21, y2: 18 }],
  ] },
  close: { shapes: [
    ['line', { x1: 18, y1: 6, x2: 6, y2: 18 }],
    ['line', { x1: 6, y1: 6, x2: 18, y2: 18 }],
  ] },
  star: { fill: true, shapes: [['path', { d: STAR }]] },
  starHalf: { shapes: [
    ['path', { d: STAR }],
    ['path', { d: 'M12 2.5v15L6.13 20.58l1.12-6.54L2.5 9.41l6.56-.95L12 2.5z', fill: 'currentColor', stroke: 'none' }],
  ] },
  starEmpty: { shapes: [['path', { d: STAR }]] },
  chevronLeft: { shapes: [['polyline', { points: '15 18 9 12 15 6' }]] },
  chevronRight: { shapes: [['polyline', { points: '9 18 15 12 9 6' }]] },
  chevronDown: { shapes: [['polyline', { points: '6 9 12 15 18 9' }]] },
  plus: { shapes: [
    ['line', { x1: 12, y1: 5, x2: 12, y2: 19 }],
    ['line', { x1: 5, y1: 12, x2: 19, y2: 12 }],
  ] },
  minus: { shapes: [['line', { x1: 5, y1: 12, x2: 19, y2: 12 }]] },
  trash: { shapes: [
    ['polyline', { points: '3 6 5 6 21 6' }],
    ['path', { d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' }],
    ['path', { d: 'M10 11v6M14 11v6' }],
    ['path', { d: 'M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2' }],
  ] },
  edit: { shapes: [
    ['path', { d: 'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7' }],
    ['path', { d: 'M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z' }],
  ] },
  check: { shapes: [['polyline', { points: '20 6 9 17 4 12' }]] },
  filter: { shapes: [['polygon', { points: '22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3' }]] },
  grid: { shapes: [
    ['rect', { x: 3, y: 3, width: 7, height: 7, rx: 1 }],
    ['rect', { x: 14, y: 3, width: 7, height: 7, rx: 1 }],
    ['rect', { x: 14, y: 14, width: 7, height: 7, rx: 1 }],
    ['rect', { x: 3, y: 14, width: 7, height: 7, rx: 1 }],
  ] },
  list: { shapes: [
    ['line', { x1: 8, y1: 6, x2: 21, y2: 6 }],
    ['line', { x1: 8, y1: 12, x2: 21, y2: 12 }],
    ['line', { x1: 8, y1: 18, x2: 21, y2: 18 }],
    ['line', { x1: 3, y1: 6, x2: 3.01, y2: 6 }],
    ['line', { x1: 3, y1: 12, x2: 3.01, y2: 12 }],
    ['line', { x1: 3, y1: 18, x2: 3.01, y2: 18 }],
  ] },
  truck: { shapes: [
    ['rect', { x: 1, y: 3, width: 15, height: 13 }],
    ['polygon', { points: '16 8 20 8 23 11 23 16 16 16 16 8' }],
    ['circle', { cx: 5.5, cy: 18.5, r: 2.5 }],
    ['circle', { cx: 18.5, cy: 18.5, r: 2.5 }],
  ] },
  shield: { shapes: [['path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }]] },
  refresh: { shapes: [
    ['polyline', { points: '23 4 23 10 17 10' }],
    ['polyline', { points: '1 20 1 14 7 14' }],
    ['path', { d: 'M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15' }],
  ] },
  tag: { shapes: [
    ['path', { d: 'M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z' }],
    ['line', { x1: 7, y1: 7, x2: 7.01, y2: 7 }],
  ] },
  eye: { shapes: [
    ['path', { d: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' }],
    ['circle', { cx: 12, cy: 12, r: 3 }],
  ] },
  logout: { shapes: [
    ['path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' }],
    ['polyline', { points: '16 17 21 12 16 7' }],
    ['line', { x1: 21, y1: 12, x2: 9, y2: 12 }],
  ] },
  home: { shapes: [
    ['path', { d: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }],
    ['polyline', { points: '9 22 9 12 15 12 15 22' }],
  ] },
  box: { shapes: [
    ['path', { d: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z' }],
    ['polyline', { points: '3.27 6.96 12 12.01 20.73 6.96' }],
    ['line', { x1: 12, y1: 22.08, x2: 12, y2: 12 }],
  ] },
  chart: { shapes: [
    ['line', { x1: 18, y1: 20, x2: 18, y2: 10 }],
    ['line', { x1: 12, y1: 20, x2: 12, y2: 4 }],
    ['line', { x1: 6, y1: 20, x2: 6, y2: 14 }],
  ] },
  settings: { shapes: [
    ['circle', { cx: 12, cy: 12, r: 3 }],
    ['path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }],
  ] },
  users: { shapes: [
    ['path', { d: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2' }],
    ['circle', { cx: 9, cy: 7, r: 4 }],
    ['path', { d: 'M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' }],
  ] },
  bell: { shapes: [
    ['path', { d: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9' }],
    ['path', { d: 'M13.73 21a2 2 0 0 1-3.46 0' }],
  ] },
  sun: { shapes: [
    ['circle', { cx: 12, cy: 12, r: 5 }],
    ['path', { d: 'M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42' }],
  ] },
  moon: { shapes: [['path', { d: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z' }]] },
  info: { shapes: [
    ['circle', { cx: 12, cy: 12, r: 10 }],
    ['line', { x1: 12, y1: 16, x2: 12, y2: 12 }],
    ['line', { x1: 12, y1: 8, x2: 12.01, y2: 8 }],
  ] },
  warning: { shapes: [
    ['path', { d: 'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' }],
    ['line', { x1: 12, y1: 9, x2: 12, y2: 13 }],
    ['line', { x1: 12, y1: 17, x2: 12.01, y2: 17 }],
  ] },
};

/** List of available icon names (useful for tests and docs). */
export const iconNames = Object.keys(ICONS);

/**
 * Build an inline SVG icon. Unknown names render an empty square outline so
 * layouts do not collapse.
 * @param {string} name Icon name (see `iconNames`).
 * @param {number} [size=20] Pixel width/height.
 * @returns {SVGElement}
 */
export function icon(name, size = 20) {
  const def = ICONS[name] || { shapes: [['rect', { x: 4, y: 4, width: 16, height: 16, rx: 2 }]] };
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('xmlns', SVG_NS);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', def.fill ? 'currentColor' : 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', `icon icon-${name}`);
  for (const [tag, attrs] of def.shapes) {
    const shape = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) shape.setAttribute(k, String(v));
    svg.appendChild(shape);
  }
  return svg;
}
