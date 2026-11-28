/**
 * / — storefront home.
 *
 * Sections (each loads independently so one slow/failed rail never blocks
 * the others):
 *  1. hero Carousel built from content.js slides
 *  2. value props (shipping / returns / secure checkout)
 *  3. category tiles (top-level categories)
 *  4. featured, new arrivals, best sellers rails
 *  5. deal of the week with Countdown + on-sale rail
 *  6. brand strip
 *  7. recently viewed (only when the visitor has history)
 *  8. newsletter signup
 */
import { h, icon } from '../core/dom.js';
import { money, percent } from '../core/format.js';
import * as content from '../data/content.js';
import {
  getFeatured, getNewArrivals, getBestSellers, getOnSale, getCategoryTree, listBrands,
} from '../services/catalog.js';
import { getRecentlyViewed } from '../services/recently.js';
import { addToCart } from '../services/cart.js';
import { toast } from '../services/notifications.js';
import { Carousel } from '../components/Carousel.js';
import { Countdown } from '../components/Countdown.js';
import { NewsletterForm } from '../components/NewsletterForm.js';
import { ProductImage } from '../components/ProductImage.js';
import { Rating } from '../components/Rating.js';
import {
  setTitle, productRail, railSkeleton, asyncSlot, productHref, resolveProducts, discountRatio, moneyPair,
} from './shared.js';
import { endOfWeek } from './deals.js';
import { monogram } from './brand.js';

/** Fallback hero slides if content.js does not provide any. */
const DEFAULT_SLIDES = [
  { title: 'New season, new essentials', text: 'Fresh arrivals across home, tech and outdoors.', cta: 'Shop new arrivals', href: '#/catalog?sort=newest', hue: 210 },
  { title: 'Deals that end Sunday', text: 'Up to 40% off hundreds of products this week.', cta: 'See the deals', href: '#/deals', hue: 12 },
  { title: 'Free shipping over $50', text: 'Fast, tracked delivery on qualifying orders.', cta: 'Start shopping', href: '#/catalog', hue: 150 },
];

/** Read the hero slides from content.js, tolerating different export names. */
function heroSlides() {
  const list = content.heroSlides || content.slides || content.banners || content.hero || [];
  return Array.isArray(list) && list.length ? list : DEFAULT_SLIDES;
}

/**
 * Turn slide data into a hero slide element.
 * @param {object} s slide data (title, subtitle|text, cta|ctaText, href|link, hue|color)
 * @param {number} i index — used to vary the generated background
 */
function slideEl(s, i) {
  const hue = Number.isFinite(s.hue) ? s.hue : (i * 67 + 200) % 360;
  const linkHref = s.href || s.link || s.url || '#/catalog';
  return h('div', {
    class: 'p-home__slide',
    style: { '--slide-hue': String(hue), background: s.color || null },
  },
    h('div', { class: 'p-home__slide-inner' },
      s.eyebrow || s.kicker ? h('span', { class: 'p-home__slide-eyebrow' }, s.eyebrow || s.kicker) : null,
      h('h2', { class: 'p-home__slide-title' }, s.title || s.heading || ''),
      s.subtitle || s.text || s.body ? h('p', { class: 'p-home__slide-text' }, s.subtitle || s.text || s.body) : null,
      h('a', { class: 'p-home__slide-cta', href: linkHref.startsWith('#') ? linkHref : '#' + linkHref },
        s.cta || s.ctaText || s.button || 'Shop now', icon('chevronRight', 18))),
    h('div', { class: 'p-home__slide-art', 'aria-hidden': 'true' },
      h('span', { class: 'p-home__blob p-home__blob--a' }),
      h('span', { class: 'p-home__blob p-home__blob--b' }),
      h('span', { class: 'p-home__blob p-home__blob--c' })));
}

/** Store promises strip (content.valueProps, with a built-in fallback). */
function valueProps() {
  const fallback = [
    { icon: 'truck', title: 'Free shipping', text: 'On orders over $50' },
    { icon: 'refresh', title: '30-day returns', text: 'No questions asked' },
    { icon: 'shield', title: 'Secure checkout', text: 'Your data stays private' },
    { icon: 'tag', title: 'Weekly deals', text: 'New markdowns every Monday' },
  ];
  const items = Array.isArray(content.valueProps) && content.valueProps.length ? content.valueProps : fallback;
  return h('ul', { class: 'p-home__props', 'aria-label': 'Why shop with us' },
    items.map((v) => h('li', { class: 'p-home__prop' },
      h('span', { class: 'p-home__prop-icon' }, icon(v.icon || 'check', 22)),
      h('span', null, h('strong', null, v.title), h('span', { class: 'u-small u-muted' }, v.text)))));
}

/** Top-level category tiles. */
function categoryTiles() {
  let roots = [];
  try { roots = (getCategoryTree() || []).filter((c) => !c.parentId).slice(0, 8); } catch { roots = []; }
  if (!roots.length) return null;
  return h('section', { class: 'p-home__section' },
    h('div', { class: 'p-rail__head' },
      h('h2', { class: 'p-rail__title' }, 'Shop by category'),
      h('a', { class: 'p-rail__more', href: '#/catalog' }, 'All products', icon('chevronRight', 16))),
    h('ul', { class: 'p-home__cats' }, roots.map((c, i) => {
      const subs = (c.children || []).slice(0, 3).map((s) => s.name).join(' · ');
      return h('li', null, h('a', {
        class: 'p-home__cat', href: `#/category/${encodeURIComponent(c.slug)}`,
        style: { '--tile-hue': String((i * 45 + 190) % 360) },
      },
        h('span', { class: 'p-home__cat-icon', 'aria-hidden': 'true' }, c.icon && c.icon.length <= 4 ? c.icon : icon(c.icon || 'box', 26)),
        h('span', { class: 'p-home__cat-name' }, c.name),
        subs ? h('span', { class: 'p-home__cat-subs' }, subs) : null));
    })));
}

/**
 * Deal of the week: the biggest discount among on-sale items, with countdown
 * and quick add-to-cart, plus an on-sale rail.
 */
async function dealSection() {
  const sale = (await getOnSale(12)) || [];
  if (!sale.length) return h('span');
  const hero = sale.slice().sort((a, b) => discountRatio(b) - discountRatio(a))[0];
  const rest = sale.filter((p) => p.id !== hero.id);
  const addBtn = h('button', {
    type: 'button', class: 'p-home__deal-add', disabled: !(hero.stock > 0),
    onClick: async () => {
      await addToCart(hero.id, 1);
      toast(`${hero.name} added to your cart`, 'success');
      addBtn.textContent = 'Added ✓';
      setTimeout(() => { addBtn.replaceChildren(icon('cart', 18), 'Add to cart'); }, 1600);
    },
  }, icon('cart', 18), hero.stock > 0 ? 'Add to cart' : 'Sold out');

  return h('div', { class: 'p-home__deals' },
    h('article', { class: 'p-home__deal' },
      h('a', { class: 'p-home__deal-media', href: productHref(hero) }, ProductImage({ product: hero, index: 0, size: 'lg' })),
      h('div', { class: 'p-home__deal-body' },
        h('span', { class: 'p-home__deal-eyebrow' }, icon('tag', 16), 'Deal of the week'),
        h('h3', { class: 'p-home__deal-title' }, h('a', { href: productHref(hero) }, hero.name)),
        Rating({ value: hero.rating, count: hero.reviewCount, size: 16 }),
        h('div', { class: 'p-home__deal-price' },
          moneyPair(hero.price, hero.compareAtPrice),
          h('span', { class: 'p-home__deal-save' }, `Save ${money(hero.compareAtPrice - hero.price)} (${percent(discountRatio(hero))})`)),
        h('div', { class: 'p-home__deal-timer' }, Countdown({ to: endOfWeek().toISOString(), label: 'Offer ends in' })),
        h('div', { class: 'p-home__deal-actions' },
          addBtn,
          h('a', { class: 'p-link', href: '#/deals' }, 'All deals', icon('chevronRight', 16))))),
    productRail({ title: 'On sale now', products: rest, viewAll: '#/deals' }));
}

/** Strip of brand monograms linking to brand pages. */
async function brandStrip() {
  const brands = ((await listBrands()) || []).slice(0, 14);
  if (!brands.length) return h('span');
  return h('section', { class: 'p-home__section' },
    h('div', { class: 'p-rail__head' },
      h('h2', { class: 'p-rail__title' }, 'Brands we love'),
      h('a', { class: 'p-rail__more', href: '#/brands' }, 'All brands', icon('chevronRight', 16))),
    h('ul', { class: 'p-home__brands' }, brands.map((b) => h('li', null,
      h('a', { class: 'p-home__brand', href: `#/brand/${encodeURIComponent(b.slug)}`, title: b.name },
        h('span', { class: 'p-home__brand-mark', 'aria-hidden': 'true' }, monogram(b.name)),
        h('span', { class: 'p-home__brand-name' }, b.name))))));
}

/** Recently viewed — renders nothing for first-time visitors. */
async function recentlyViewed() {
  const list = await resolveProducts((await getRecentlyViewed(8)) || []);
  if (!list.length) return h('span');
  return productRail({ title: 'Recently viewed', products: list });
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function homePage(ctx) { // eslint-disable-line no-unused-vars
  setTitle('');
  const slides = heroSlides().map(slideEl);

  return h('div', { class: 'p-home' },
    h('section', { class: 'p-home__hero u-container', 'aria-label': 'Featured promotions' },
      Carousel({ slides, interval: 6000 })),
    h('div', { class: 'u-container' },
      valueProps(),
      categoryTiles(),
      asyncSlot(railSkeleton('Featured products'), async () => productRail({
        title: 'Featured products', products: await getFeatured(10), viewAll: '#/catalog?sort=popular',
      })),
      asyncSlot(railSkeleton('New arrivals'), async () => productRail({
        title: 'New arrivals', products: await getNewArrivals(10), viewAll: '#/catalog?sort=newest',
      })),
      h('section', { class: 'p-home__section', id: 'deals' },
        asyncSlot(railSkeleton('Deal of the week', 2), dealSection)),
      asyncSlot(railSkeleton('Best sellers'), async () => productRail({
        title: 'Best sellers', products: await getBestSellers(10), viewAll: '#/catalog?sort=popular',
      })),
      asyncSlot(h('div', { class: 'p-home__brands-skel' }), brandStrip),
      asyncSlot(h('span'), recentlyViewed),
      h('section', { class: 'p-home__newsletter' },
        h('span', { class: 'p-home__newsletter-icon', 'aria-hidden': 'true' }, icon('bell', 28)),
        NewsletterForm({
          title: 'Get the weekly deals email',
          text: 'One email a week with new arrivals and our best offers. Unsubscribe any time.',
          variant: 'card',
          source: 'home',
        }))));
}
