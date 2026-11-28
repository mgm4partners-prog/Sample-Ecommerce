/**
 * Accessible auto-advancing carousel (WAI-ARIA Carousel pattern).
 * @module components/Carousel
 */
import { h, icon } from '../core/dom.js';
import { onDisconnect } from './lifecycle.js';
import { prefersReducedMotion } from './a11y.js';

let seq = 0;

/**
 * @typedef {Object} SlideData
 * @property {string} [title]
 * @property {string} [subtitle]      Small eyebrow text above the title.
 * @property {string} [text]
 * @property {{label:string, href:string}} [cta]
 * @property {string} [ctaText]       Alternative to `cta.label`.
 * @property {string} [href]          Alternative to `cta.href`.
 * @property {number} [hue]           Background gradient hue (0-360).
 * @property {'left'|'center'} [align='left']
 */

/**
 * Render a slide from data when a Node isn't provided.
 * @param {SlideData} d
 * @param {number} i
 * @returns {HTMLElement}
 */
function renderSlide(d, i) {
  const hue = Number.isFinite(Number(d.hue)) ? Number(d.hue) : (i * 67 + 210) % 360;
  const ctaLabel = d.cta?.label || d.ctaText || d.ctaLabel;
  const ctaHref = d.cta?.href || d.href || d.ctaHref || '#/catalog';
  const el = h('div', { class: `c-carousel__hero c-carousel__hero--${d.align || 'left'}` },
    h('div', { class: 'c-carousel__hero-content' },
      d.subtitle || d.eyebrow ? h('p', { class: 'c-carousel__eyebrow' }, d.subtitle || d.eyebrow) : null,
      d.title ? h('h2', { class: 'c-carousel__title' }, d.title) : null,
      d.text || d.body ? h('p', { class: 'c-carousel__text' }, d.text || d.body) : null,
      ctaLabel ? h('a', { class: 'c-button c-button--primary c-button--lg', href: ctaHref }, ctaLabel) : null));
  el.style.setProperty('--slide-hue', String(hue));
  return el;
}

/**
 * Carousel with prev/next buttons, dot pickers, autoplay that pauses on
 * hover/focus, a play/pause toggle, keyboard (Left/Right) and swipe support.
 * Autoplay is disabled for users who prefer reduced motion.
 *
 * @param {Object} props
 * @param {Array<Node|SlideData>} props.slides
 * @param {number} [props.interval=6000]  ms between slides; 0 disables autoplay.
 * @param {string} [props.label='Featured']  Accessible name of the carousel.
 * @param {boolean} [props.showDots=true]
 * @returns {HTMLElement}
 */
export function Carousel({ slides = [], interval = 6000, label = 'Featured', showDots = true } = {}) {
  seq += 1;
  const base = `c-carousel-${seq}`;
  const count = slides.length;
  let index = 0;
  let timer = null;
  let hoverPaused = false;
  let userPaused = interval <= 0 || prefersReducedMotion();

  const slideEls = slides.map((s, i) => h('div', {
    class: 'c-carousel__slide',
    id: `${base}-slide-${i}`,
    role: 'group',
    'aria-roledescription': 'slide',
    'aria-label': `${i + 1} of ${count}`,
  }, s instanceof Node ? s : renderSlide(s, i)));

  const track = h('div', { class: 'c-carousel__track', 'aria-live': userPaused ? 'polite' : 'off' }, slideEls);
  const viewport = h('div', { class: 'c-carousel__viewport' }, track);

  const prev = h('button', { class: 'c-carousel__arrow c-carousel__arrow--prev', type: 'button', 'aria-label': 'Previous slide', 'aria-controls': `${base}-track` }, icon('chevronLeft', 22));
  const next = h('button', { class: 'c-carousel__arrow c-carousel__arrow--next', type: 'button', 'aria-label': 'Next slide', 'aria-controls': `${base}-track` }, icon('chevronRight', 22));
  track.id = `${base}-track`;

  const playBtn = h('button', { class: 'c-carousel__play', type: 'button' });
  const dots = slides.map((_, i) => h('button', {
    class: 'c-carousel__dot',
    type: 'button',
    'aria-label': `Go to slide ${i + 1}`,
    'aria-controls': `${base}-slide-${i}`,
    onClick: () => goTo(i, true),
  }));

  const controls = h('div', { class: 'c-carousel__controls' },
    interval > 0 ? playBtn : null,
    showDots && count > 1 ? h('div', { class: 'c-carousel__dots' }, dots) : null);

  const root = h('section', {
    class: 'c-carousel',
    'aria-roledescription': 'carousel',
    'aria-label': label,
  }, viewport, count > 1 ? [prev, next, controls] : null);

  /** Update DOM to reflect current index and play state. */
  function render() {
    track.style.transform = `translateX(-${index * 100}%)`;
    slideEls.forEach((el, i) => {
      const active = i === index;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-hidden', active ? 'false' : 'true');
      // Prevent tabbing into off-screen slides.
      el.querySelectorAll('a, button, input, select, textarea, [tabindex]').forEach((f) => {
        if (active) {
          if (f.dataset.carouselTabindex !== undefined) {
            if (f.dataset.carouselTabindex === '') f.removeAttribute('tabindex');
            else f.setAttribute('tabindex', f.dataset.carouselTabindex);
            delete f.dataset.carouselTabindex;
          }
        } else if (f.dataset.carouselTabindex === undefined) {
          f.dataset.carouselTabindex = f.getAttribute('tabindex') ?? '';
          f.setAttribute('tabindex', '-1');
        }
      });
    });
    dots.forEach((d, i) => {
      d.classList.toggle('is-active', i === index);
      d.setAttribute('aria-current', i === index ? 'true' : 'false');
    });
    const playing = !userPaused;
    playBtn.replaceChildren(
      playing ? h('span', { class: 'c-carousel__pause-icon', 'aria-hidden': 'true' }) : h('span', { class: 'c-carousel__play-icon', 'aria-hidden': 'true' }),
    );
    playBtn.setAttribute('aria-label', playing ? 'Pause automatic slide show' : 'Start automatic slide show');
    root.classList.toggle('is-playing', playing && !hoverPaused);
  }

  /**
   * Go to a slide.
   * @param {number} i
   * @param {boolean} [user] Whether triggered by the user (restarts the timer).
   */
  function goTo(i, user = false) {
    if (!count) return;
    index = (i + count) % count;
    render();
    if (user) restart();
  }

  function stop() {
    clearInterval(timer);
    timer = null;
  }

  function restart() {
    stop();
    if (!userPaused && !hoverPaused && interval > 0 && count > 1) {
      timer = setInterval(() => goTo(index + 1), interval);
    }
    root.classList.toggle('is-playing', !userPaused && !hoverPaused);
  }

  prev.addEventListener('click', () => goTo(index - 1, true));
  next.addEventListener('click', () => goTo(index + 1, true));
  playBtn.addEventListener('click', () => {
    userPaused = !userPaused;
    track.setAttribute('aria-live', userPaused ? 'polite' : 'off');
    render();
    restart();
  });

  // Pause on hover and while keyboard focus is inside.
  root.addEventListener('mouseenter', () => { hoverPaused = true; restart(); });
  root.addEventListener('mouseleave', () => { hoverPaused = root.contains(document.activeElement); restart(); });
  root.addEventListener('focusin', () => { hoverPaused = true; restart(); });
  root.addEventListener('focusout', (e) => {
    if (!root.contains(/** @type {Node} */ (e.relatedTarget))) {
      hoverPaused = root.matches(':hover');
      restart();
    }
  });

  root.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(index - 1, true); }
    if (e.key === 'ArrowRight') { e.preventDefault(); goTo(index + 1, true); }
  });

  // Basic swipe support for touch devices.
  let startX = null;
  viewport.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') startX = e.clientX; });
  viewport.addEventListener('pointerup', (e) => {
    if (startX == null) return;
    const dx = e.clientX - startX;
    startX = null;
    if (Math.abs(dx) > 40) goTo(index + (dx < 0 ? 1 : -1), true);
  });
  viewport.addEventListener('pointercancel', () => { startX = null; });

  // Pause when the tab is hidden to save work.
  const onVis = () => (document.hidden ? stop() : restart());
  document.addEventListener('visibilitychange', onVis);
  onDisconnect(root, () => {
    stop();
    document.removeEventListener('visibilitychange', onVis);
  });

  render();
  restart();
  root.goTo = (i) => goTo(i, true);
  return root;
}
