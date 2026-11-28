/**
 * Generated product image: an inline SVG with a gradient background derived
 * from `product.images[i].hue`, a decorative shape and a text label.
 * No image files are used anywhere in ShopLite.
 * @module components/ProductImage
 */
import { h } from '../core/dom.js';
import { hashString } from '../core/utils.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
let gradientSeq = 0;

/**
 * Create an SVG element with attributes.
 * @param {string} tag
 * @param {Object<string, string|number>} [attrs]
 * @param {...Node} children
 * @returns {SVGElement}
 */
function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v != null) el.setAttribute(k, String(v));
  }
  children.flat().forEach((c) => c && el.appendChild(c));
  return el;
}

/**
 * Deterministic shape generators. Each draws inside a 400x400 viewBox.
 * `fill` is a translucent white/black so the gradient shows through.
 */
const SHAPES = [
  // Circle with orbit ring
  (fill, stroke) => [
    s('circle', { cx: 200, cy: 190, r: 92, fill }),
    s('circle', { cx: 200, cy: 190, r: 128, fill: 'none', stroke, 'stroke-width': 6, 'stroke-dasharray': '4 14', 'stroke-linecap': 'round' }),
  ],
  // Rounded box with lid line ("package")
  (fill, stroke) => [
    s('rect', { x: 110, y: 110, width: 180, height: 160, rx: 22, fill }),
    s('path', { d: 'M110 160 H290 M200 110 V160', stroke, 'stroke-width': 8, fill: 'none', 'stroke-linecap': 'round' }),
  ],
  // Triangle / mountain
  (fill, stroke) => [
    s('path', { d: 'M80 280 L170 140 L230 220 L262 178 L330 280 Z', fill }),
    s('circle', { cx: 290, cy: 120, r: 24, fill: stroke }),
  ],
  // Hexagon
  (fill, stroke) => [
    s('path', { d: 'M200 90 L295 145 L295 255 L200 310 L105 255 L105 145 Z', fill }),
    s('path', { d: 'M200 150 L245 175 L245 225 L200 250 L155 225 L155 175 Z', fill: 'none', stroke, 'stroke-width': 6 }),
  ],
  // Bottle / tall capsule
  (fill, stroke) => [
    s('rect', { x: 160, y: 120, width: 80, height: 180, rx: 34, fill }),
    s('rect', { x: 180, y: 86, width: 40, height: 40, rx: 8, fill: stroke }),
  ],
  // Stacked waves
  (fill, stroke) => [
    s('path', { d: 'M60 210 C120 160 170 260 230 210 S330 160 340 200 L340 300 L60 300 Z', fill }),
    s('path', { d: 'M60 170 C120 120 170 220 230 170 S330 120 340 160', fill: 'none', stroke, 'stroke-width': 7, 'stroke-linecap': 'round' }),
  ],
  // Diamond with inner square
  (fill, stroke) => [
    s('path', { d: 'M200 80 L320 200 L200 320 L80 200 Z', fill }),
    s('rect', { x: 165, y: 165, width: 70, height: 70, fill: 'none', stroke, 'stroke-width': 6, transform: 'rotate(45 200 200)' }),
  ],
  // Concentric rings
  (fill, stroke) => [
    s('circle', { cx: 200, cy: 200, r: 110, fill }),
    s('circle', { cx: 200, cy: 200, r: 70, fill: 'none', stroke, 'stroke-width': 8 }),
    s('circle', { cx: 200, cy: 200, r: 26, fill: stroke }),
  ],
];

/** Pixel dimensions for named sizes (square). */
const SIZES = { xs: 48, sm: 96, md: 280, lg: 560, xl: 800 };

/**
 * Render a generated product image.
 *
 * @param {Object} props
 * @param {Object} props.product           Product (uses id, name, images[]).
 * @param {number} [props.index=0]         Which entry in `product.images` to draw.
 * @param {'xs'|'sm'|'md'|'lg'|'xl'|number} [props.size='md'] Intrinsic size hint.
 * @param {boolean} [props.showLabel=true] Draw the label text.
 * @param {boolean} [props.decorative=false] Hide from assistive tech (when the
 *   product name is already announced nearby, e.g. inside a card link).
 * @returns {HTMLDivElement} Wrapper `.c-product-image` containing the SVG.
 */
export function ProductImage({ product, index = 0, size = 'md', showLabel = true, decorative = false } = {}) {
  const images = (product && Array.isArray(product.images) && product.images.length) ? product.images : [{ hue: 210, label: '' }];
  const img = images[Math.max(0, Math.min(images.length - 1, index))] || images[0];
  const seed = hashString(`${product?.id ?? 'x'}:${index}`);
  const hue = Number.isFinite(Number(img.hue)) ? Number(img.hue) : seed % 360;
  const hue2 = (hue + 35 + (seed % 30)) % 360;
  const px = typeof size === 'number' ? size : (SIZES[size] || SIZES.md);
  const label = img.label || product?.name || 'Product';

  gradientSeq += 1;
  const gid = `pi-grad-${gradientSeq}`;
  const angle = seed % 2 ? { x1: 0, y1: 0, x2: 1, y2: 1 } : { x1: 1, y1: 0, x2: 0, y2: 1 };
  const shape = SHAPES[seed % SHAPES.length];

  const svg = s('svg', {
    viewBox: '0 0 400 400',
    width: px,
    height: px,
    preserveAspectRatio: 'xMidYMid slice',
    class: 'c-product-image__svg',
    focusable: 'false',
  },
  s('defs', {},
    s('linearGradient', { id: gid, ...angle },
      s('stop', { offset: '0%', 'stop-color': `hsl(${hue} 72% 64%)` }),
      s('stop', { offset: '100%', 'stop-color': `hsl(${hue2} 68% 42%)` }))),
  s('rect', { width: 400, height: 400, fill: `url(#${gid})` }),
  // soft highlight blob for depth
  s('circle', { cx: 80 + (seed % 60), cy: 70, r: 120, fill: 'rgba(255,255,255,0.12)' }),
  shape('rgba(255,255,255,0.28)', 'rgba(255,255,255,0.55)'),
  showLabel && px >= 96
    ? s('text', {
      x: 200,
      y: 362,
      'text-anchor': 'middle',
      'font-family': 'system-ui, sans-serif',
      'font-size': 22,
      'font-weight': 600,
      fill: 'rgba(255,255,255,0.92)',
      'letter-spacing': '0.5',
    })
    : null);

  const textEl = svg.querySelector('text');
  if (textEl) textEl.textContent = label.length > 28 ? `${label.slice(0, 27)}…` : label;

  if (decorative) {
    svg.setAttribute('aria-hidden', 'true');
  } else {
    svg.setAttribute('role', 'img');
    const title = s('title');
    title.textContent = `${product?.name || 'Product'}${img.label ? ` – ${img.label}` : ''}`;
    svg.insertBefore(title, svg.firstChild);
  }

  const wrap = h('div', { class: `c-product-image c-product-image--${typeof size === 'number' ? 'custom' : size}` }, svg);
  wrap.style.setProperty('--pi-hue', String(hue));
  return wrap;
}
