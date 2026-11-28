/**
 * Product image gallery: main image, thumbnail strip, zoom modal.
 * @module components/ImageGallery
 */
import { h, icon } from '../core/dom.js';
import { ProductImage } from './ProductImage.js';
import { openModal } from './Modal.js';
import { rovingIndex } from './a11y.js';

let seq = 0;

/**
 * Gallery for a product's generated images.
 *
 * - Thumbnails form an ARIA tablist (Left/Right/Home/End to move).
 * - Prev/next buttons overlay the main image; swipe on touch devices.
 * - Clicking the main image opens a larger view in a modal with its own
 *   arrow-key navigation.
 * - Hovering the main image pans a subtle zoom (pointer devices only).
 *
 * The element exposes `show(index)`.
 *
 * @param {Object} props
 * @param {Object} props.product
 * @param {number} [props.index=0]
 * @param {(index:number) => void} [props.onChange]
 * @returns {HTMLElement}
 */
export function ImageGallery({ product, index = 0, onChange } = {}) {
  seq += 1;
  const base = `c-gallery-${seq}`;
  const images = product?.images?.length ? product.images : [{ hue: 210, label: product?.name || '' }];
  const count = images.length;
  let current = Math.min(Math.max(0, index), count - 1);

  const stage = h('div', { class: 'c-gallery__stage', id: `${base}-stage`, role: 'tabpanel', 'aria-roledescription': 'image' });
  const zoomBtn = h('button', {
    type: 'button',
    class: 'c-gallery__zoom',
    'aria-label': 'Open larger image',
    onClick: () => openZoom(),
  }, icon('search', 18));
  const counter = h('span', { class: 'c-gallery__counter', 'aria-hidden': 'true' });
  const prev = h('button', { type: 'button', class: 'c-gallery__arrow c-gallery__arrow--prev', 'aria-label': 'Previous image', onClick: () => show(current - 1) }, icon('chevronLeft', 20));
  const next = h('button', { type: 'button', class: 'c-gallery__arrow c-gallery__arrow--next', 'aria-label': 'Next image', onClick: () => show(current + 1) }, icon('chevronRight', 20));

  const thumbs = images.map((img, i) => h('button', {
    type: 'button',
    class: 'c-gallery__thumb',
    role: 'tab',
    id: `${base}-thumb-${i}`,
    'aria-controls': `${base}-stage`,
    'aria-label': `Image ${i + 1} of ${count}${img.label ? `: ${img.label}` : ''}`,
    onClick: () => show(i),
  }, ProductImage({ product, index: i, size: 'sm', showLabel: false, decorative: true })));

  const strip = h('div', { class: 'c-gallery__thumbs', role: 'tablist', 'aria-label': 'Product images' }, thumbs);
  strip.addEventListener('keydown', (e) => {
    const n = rovingIndex(e, current, count, 'horizontal');
    if (n < 0) return;
    e.preventDefault();
    show(n);
    thumbs[n].focus();
  });

  const main = h('div', { class: 'c-gallery__main' }, stage, count > 1 ? [prev, next] : null, zoomBtn, count > 1 ? counter : null);

  // Click the stage to zoom.
  stage.addEventListener('click', () => openZoom());

  // Hover pan-zoom (mouse only).
  main.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = main.getBoundingClientRect();
    stage.style.setProperty('--zoom-x', `${((e.clientX - r.left) / r.width) * 100}%`);
    stage.style.setProperty('--zoom-y', `${((e.clientY - r.top) / r.height) * 100}%`);
    stage.classList.add('is-zooming');
  });
  main.addEventListener('pointerleave', () => stage.classList.remove('is-zooming'));

  // Swipe.
  let startX = null;
  main.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') startX = e.clientX; });
  main.addEventListener('pointerup', (e) => {
    if (startX == null) return;
    const dx = e.clientX - startX;
    startX = null;
    if (Math.abs(dx) > 40) show(current + (dx < 0 ? 1 : -1));
  });

  /**
   * Show image i (wraps around).
   * @param {number} i
   */
  function show(i) {
    current = (i + count) % count;
    stage.replaceChildren(ProductImage({ product, index: current, size: 'lg' }));
    stage.setAttribute('aria-labelledby', `${base}-thumb-${current}`);
    counter.textContent = `${current + 1} / ${count}`;
    thumbs.forEach((t, j) => {
      const on = j === current;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      t.classList.toggle('is-active', on);
    });
    onChange?.(current);
  }

  /** Larger view in a modal. */
  function openZoom() {
    let zi = current;
    const view = h('div', { class: 'c-gallery__zoom-view' });
    const caption = h('p', { class: 'c-gallery__caption', 'aria-live': 'polite' });
    const renderZoom = () => {
      view.replaceChildren(ProductImage({ product, index: zi, size: 'xl' }));
      caption.textContent = `${zi + 1} of ${count}${images[zi].label ? ` — ${images[zi].label}` : ''}`;
    };
    const go = (d) => { zi = (zi + d + count) % count; renderZoom(); show(zi); };
    const content = h('div', {
      class: 'c-gallery__zoom-wrap',
      onKeydown: (e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      },
    },
    view,
    count > 1
      ? h('div', { class: 'c-gallery__zoom-nav' },
        h('button', { type: 'button', class: 'c-gallery__arrow', 'aria-label': 'Previous image', onClick: () => go(-1) }, icon('chevronLeft', 20)),
        caption,
        h('button', { type: 'button', class: 'c-gallery__arrow', 'aria-label': 'Next image', onClick: () => go(1) }, icon('chevronRight', 20)))
      : caption);
    renderZoom();
    openModal({ title: product?.name || 'Image', content, size: 'xl', className: 'c-gallery__modal' });
  }

  const root = h('div', { class: 'c-gallery' }, main, count > 1 ? strip : null);
  show(current);
  root.show = show;
  return root;
}
