/**
 * Product card used in grids, lists and carousels.
 * @module components/ProductCard
 */
import { h, icon } from '../core/dom.js';
import { truncate } from '../core/format.js';
import * as catalog from '../services/catalog.js';
import * as cart from '../services/cart.js';
import * as wishlist from '../services/wishlist.js';
import * as compare from '../services/compare.js';
import { toast } from '../services/notifications.js';
import { ProductImage } from './ProductImage.js';
import { Rating } from './Rating.js';
import { Price } from './Price.js';
import { Badge } from './Badge.js';
import { Button } from './Button.js';
import { openModal } from './Modal.js';
import { listen } from './lifecycle.js';

const NEW_DAYS = 30;
const LOW_STOCK = 5;

/**
 * URL of a product detail page.
 * @param {Object} product
 * @returns {string}
 */
export function productHref(product) {
  return `#/product/${encodeURIComponent(product.slug || product.id)}`;
}

/**
 * Whether a product needs the shopper to pick options before adding to cart.
 * @param {Object} product
 */
function needsOptions(product) {
  return (product.sizes?.length || 0) > 1;
}

/**
 * Color entries may be strings or `{name, hex}` objects.
 * @param {string|{name?:string}|undefined} c
 * @returns {string|undefined}
 */
function colorName(c) {
  if (c == null) return undefined;
  return typeof c === 'object' ? (c.name ?? c.id ?? undefined) : String(c);
}

/**
 * Add a product to the cart with default options and show a toast.
 * @param {Object} product
 * @param {number} [qty=1]
 * @param {{color?:string,size?:string}} [options]
 */
export function quickAdd(product, qty = 1, options = {}) {
  try {
    const res = cart.addToCart(product.id, qty, {
      color: options.color ?? colorName(product.colors?.[0]),
      size: options.size ?? product.sizes?.[0] ?? undefined,
    });
    // cart.addToCart returns { ok, message }; ok can be true with a "limited stock" message.
    if (res && res.ok === false) {
      toast(res.message || 'Could not add to cart', 'error');
      return false;
    }
    const limited = typeof res?.message === 'string' && res.message.startsWith('Only');
    toast(limited ? res.message : `Added “${truncate(product.name, 40)}” to your cart`, limited ? 'warning' : 'success');
    return true;
  } catch (err) {
    toast(err?.message || 'Could not add to cart', 'error');
    return false;
  }
}

/**
 * Compute status badges for a product.
 * @param {Object} product
 * @returns {HTMLElement[]}
 */
function productBadges(product) {
  const out = [];
  if (product.stock <= 0) out.push(Badge({ text: 'Sold out', tone: 'neutral', solid: true }));
  else if (product.compareAtPrice && product.compareAtPrice > product.price) {
    const pct = Math.round((1 - product.price / product.compareAtPrice) * 100);
    out.push(Badge({ text: `Sale −${pct}%`, tone: 'danger', solid: true }));
  }
  const created = Date.parse(product.createdAt);
  if (Number.isFinite(created) && Date.now() - created < NEW_DAYS * 864e5) out.push(Badge({ text: 'New', tone: 'info', solid: true }));
  if (product.featured) out.push(Badge({ text: 'Featured', tone: 'accent' }));
  return out;
}

/**
 * Open a quick-view modal for a product.
 * @param {Object} product
 */
export function openQuickView(product) {
  const brand = safe(() => catalog.getBrand(product.brandId));
  const content = h('div', { class: 'c-quickview' },
    h('div', { class: 'c-quickview__media' }, ProductImage({ product, size: 'lg' })),
    h('div', { class: 'c-quickview__info' },
      brand ? h('p', { class: 'c-quickview__brand' }, brand.name) : null,
      Rating({ value: product.rating, count: product.reviewCount, showValue: true }),
      Price({ price: product.price, compareAtPrice: product.compareAtPrice, size: 'lg' }),
      h('p', { class: 'c-quickview__desc' }, truncate(product.description || '', 260)),
      stockLine(product)));
  const { close } = openModal({
    title: product.name,
    size: 'lg',
    content,
    actions: [
      { text: 'View details', variant: 'ghost', onClick: () => { location.hash = productHref(product).slice(1); } },
      product.stock > 0
        ? { text: 'Add to cart', variant: 'primary', icon: 'cart', autofocus: true, onClick: () => { quickAdd(product); } }
        : null,
    ].filter(Boolean),
  });
  return close;
}

/**
 * Stock status line.
 * @param {Object} product
 */
function stockLine(product) {
  if (product.stock <= 0) return h('p', { class: 'c-stock c-stock--out' }, 'Out of stock');
  if (product.stock <= LOW_STOCK) return h('p', { class: 'c-stock c-stock--low' }, `Only ${product.stock} left`);
  return h('p', { class: 'c-stock c-stock--in' }, icon('check', 14), ' In stock');
}

/**
 * Call a function and swallow errors (services may not be ready in tests).
 * @template T
 * @param {() => T} fn
 * @returns {T|null}
 */
function safe(fn) {
  try {
    return fn();
  } catch {
    return null;
  }
}

/**
 * Product card.
 *
 * Live behavior: the wishlist heart and compare toggle reflect
 * `wishlist:changed` / `compare:changed` events and unsubscribe automatically
 * when the card leaves the document.
 *
 * @param {Object} props
 * @param {Object} props.product
 * @param {'grid'|'list'|'compact'} [props.variant='grid']
 * @param {boolean} [props.showActions=true]   Wishlist/compare/quick-view buttons.
 * @param {boolean} [props.showAddToCart=true]
 * @returns {HTMLElement}
 */
export function ProductCard({ product, variant = 'grid', showActions = true, showAddToCart = true } = {}) {
  if (!product) return h('article', { class: 'c-product-card is-missing' });
  const href = productHref(product);
  const brand = safe(() => catalog.getBrand(product.brandId));
  const titleId = `c-pc-${product.id}-${Math.random().toString(36).slice(2, 7)}`;
  const soldOut = product.stock <= 0;

  // --- Wishlist heart -------------------------------------------------------
  const heart = h('button', {
    class: 'c-product-card__icon-btn c-product-card__wish',
    type: 'button',
    'aria-describedby': titleId,
  });
  const renderHeart = () => {
    const on = !!safe(() => wishlist.isWishlisted(product.id));
    heart.replaceChildren(icon(on ? 'heartFilled' : 'heart', 18));
    heart.classList.toggle('is-active', on);
    heart.setAttribute('aria-pressed', on ? 'true' : 'false');
    heart.setAttribute('aria-label', on ? 'Remove from wishlist' : 'Add to wishlist');
  };
  heart.addEventListener('click', (e) => {
    e.preventDefault();
    const on = wishlist.toggleWishlist(product.id);
    renderHeart();
    heart.classList.remove('is-pop');
    void heart.offsetWidth; // restart animation
    heart.classList.add('is-pop');
    toast(on ? 'Saved to wishlist' : 'Removed from wishlist', on ? 'success' : 'info', 2000);
  });

  // --- Compare toggle -------------------------------------------------------
  const compareBtn = h('button', {
    class: 'c-product-card__icon-btn c-product-card__compare',
    type: 'button',
    'aria-describedby': titleId,
  }, icon('refresh', 16));
  const isCompared = () => (safe(() => compare.getCompare()) || []).some((x) => (x?.id ?? x) === product.id);
  const renderCompare = () => {
    const on = isCompared();
    compareBtn.classList.toggle('is-active', on);
    compareBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    compareBtn.setAttribute('aria-label', on ? 'Remove from comparison' : 'Add to comparison');
    compareBtn.title = on ? 'Remove from compare' : 'Compare';
  };
  compareBtn.addEventListener('click', (e) => {
    e.preventDefault();
    // The service shows its own toast when the 4-item limit is reached.
    compare.toggleCompare(product.id);
    renderCompare();
  });

  const quickBtn = h('button', {
    class: 'c-product-card__quick',
    type: 'button',
    'aria-describedby': titleId,
    onClick: (e) => { e.preventDefault(); openQuickView(product); },
  }, icon('eye', 16), h('span', {}, 'Quick view'));

  // --- Add to cart ----------------------------------------------------------
  let addBtn = null;
  if (showAddToCart) {
    if (soldOut) {
      addBtn = Button({ text: 'Sold out', variant: 'secondary', size: 'sm', disabled: true, block: variant !== 'list' });
    } else if (needsOptions(product)) {
      addBtn = Button({ text: 'Choose options', variant: 'outline', size: 'sm', href, block: variant !== 'list' });
    } else {
      addBtn = Button({
        text: 'Add to cart',
        icon: 'cart',
        variant: 'primary',
        size: 'sm',
        block: variant !== 'list',
        onClick: () => {
          if (quickAdd(product)) {
            addBtn.classList.add('is-added');
            setTimeout(() => addBtn.classList.remove('is-added'), 1200);
          }
        },
      });
    }
    addBtn.setAttribute('aria-describedby', titleId);
  }

  const media = h('div', { class: 'c-product-card__media' },
    h('a', { href, class: 'c-product-card__media-link', tabindex: '-1', 'aria-hidden': 'true' },
      ProductImage({ product, size: variant === 'compact' ? 'sm' : 'md', decorative: true })),
    h('div', { class: 'c-product-card__badges' }, productBadges(product)),
    showActions ? h('div', { class: 'c-product-card__actions' }, heart, compareBtn) : null,
    showActions && variant !== 'compact' ? quickBtn : null);

  const body = h('div', { class: 'c-product-card__body' },
    brand ? h('p', { class: 'c-product-card__brand' }, brand.name) : null,
    h('h3', { class: 'c-product-card__title', id: titleId },
      h('a', { href, class: 'c-product-card__link' }, product.name)),
    Rating({ value: product.rating, count: product.reviewCount, size: 'sm' }),
    variant === 'list' ? h('p', { class: 'c-product-card__desc' }, truncate(product.description || '', 180)) : null,
    variant === 'list' && product.colors?.length
      ? h('p', { class: 'c-product-card__variants u-small u-muted' }, `${product.colors.length} color${product.colors.length > 1 ? 's' : ''}${product.sizes?.length ? ` · ${product.sizes.length} sizes` : ''}`)
      : null,
    h('div', { class: 'c-product-card__footer' },
      Price({ price: product.price, compareAtPrice: product.compareAtPrice, showSavings: false }),
      !soldOut && product.stock <= LOW_STOCK ? h('span', { class: 'c-product-card__low' }, `Only ${product.stock} left`) : null),
    addBtn);

  const card = h('article', {
    class: `c-product-card c-product-card--${variant}${soldOut ? ' is-sold-out' : ''}`,
    'aria-labelledby': titleId,
    dataset: { productId: product.id },
  }, media, body);

  if (showActions) {
    renderHeart();
    renderCompare();
    listen(card, 'wishlist:changed', renderHeart);
    listen(card, 'compare:changed', renderCompare);
  }
  return card;
}
