/**
 * /product/:slug — product detail page.
 *
 * - ImageGallery, brand, title, rating, SKU, price + savings, stock indicator
 * - ColorSwatches / SizePicker / QuantityStepper with validation
 * - add to cart / wishlist / compare (state kept in sync via the bus)
 * - Tabs: description, specification table, reviews (RatingBreakdown,
 *   sortable ReviewList with "load more", ReviewForm for signed-in users)
 * - frequently bought together with a combined price and bulk add
 * - related products and recently viewed rails (view is tracked)
 * - sticky mobile purchase bar
 */
import { h, icon } from '../core/dom.js';
import { money, number, percent, pluralize, titleCase } from '../core/format.js';
import { getProduct, getRelated, getCategoryPath, getBrand } from '../services/catalog.js';
import { addToCart } from '../services/cart.js';
import { toggleWishlist, isWishlisted } from '../services/wishlist.js';
import { getCompare, toggleCompare } from '../services/compare.js';
import { listReviews, addReview, markHelpful, ratingBreakdown } from '../services/reviews.js';
import { trackView, getRecentlyViewed } from '../services/recently.js';
import { frequentlyBoughtTogether } from '../services/recommendations.js';
import { currentUser } from '../services/auth.js';
import { toast } from '../services/notifications.js';
import { shippingMethods } from '../data/shipping.js';
import { Breadcrumbs } from '../components/Breadcrumbs.js';
import { ImageGallery } from '../components/ImageGallery.js';
import { Rating } from '../components/Rating.js';
import { Price } from '../components/Price.js';
import { Badge } from '../components/Badge.js';
import { ColorSwatches } from '../components/ColorSwatches.js';
import { SizePicker } from '../components/SizePicker.js';
import { QuantityStepper } from '../components/QuantityStepper.js';
import { Tabs } from '../components/Tabs.js';
import { RatingBreakdown } from '../components/RatingBreakdown.js';
import { ReviewList } from '../components/ReviewList.js';
import { ReviewForm } from '../components/ReviewForm.js';
import { ProductImage } from '../components/ProductImage.js';
import {
  setTitle, productRail, railSkeleton, asyncSlot, productHref, resolveProducts, listenWhileMounted,
  colorName, discountRatio, withQuery, itemsOf, loadingBlock, errorBlock,
} from './shared.js';
import notFound from './notFound.js';

const MAX_QTY = 10;
const REVIEW_PAGE_SIZE = 5;
const LOW_STOCK = 5;

/**
 * Stock indicator text + tone.
 * @param {number} stock
 */
function stockInfo(stock) {
  if (!(stock > 0)) return { tone: 'danger', text: 'Out of stock', icon: 'close' };
  if (stock <= LOW_STOCK) return { tone: 'warning', text: `Only ${stock} left — order soon`, icon: 'warning' };
  return { tone: 'success', text: 'In stock, ready to ship', icon: 'check' };
}

/** Estimated delivery window using the cheapest shipping method. */
function deliveryEstimate() {
  const m = (shippingMethods || []).slice().sort((a, b) => a.priceCents - b.priceCents)[0];
  if (!m || !m.etaDays) return null;
  const fmt = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  };
  return { method: m, text: `${fmt(m.etaDays[0])} – ${fmt(m.etaDays[1])}` };
}

/* ------------------------------------------------------------------------ */
/* Purchase panel                                                           */
/* ------------------------------------------------------------------------ */

/**
 * Right-hand purchase panel. Returns { el, sticky } — sticky is the mobile bar.
 * @param {object} product
 */
function purchasePanel(product) {
  const colors = product.colors || [];
  const sizes = product.sizes || [];
  const selection = {
    color: colors.length === 1 ? colorName(colors[0]) : null,
    size: sizes.length === 1 ? sizes[0] : null,
    qty: 1,
  };
  const stock = product.stock || 0;
  const stockState = stockInfo(stock);
  const optionError = h('p', { class: 'p-product__opt-error', role: 'alert' });

  const colorLabel = h('span', { class: 'p-product__opt-value' }, selection.color || 'Choose a color');
  const sizeLabel = h('span', { class: 'p-product__opt-value' }, selection.size || 'Choose a size');

  const colorBlock = colors.length ? h('div', { class: 'p-product__opt' },
    h('div', { class: 'p-product__opt-label' }, 'Color: ', colorLabel),
    ColorSwatches({
      colors,
      value: selection.color,
      onChange: (c) => {
        selection.color = colorName(c);
        colorLabel.textContent = selection.color;
        optionError.textContent = '';
      },
    })) : null;

  const sizeBlock = sizes.length ? h('div', { class: 'p-product__opt' },
    h('div', { class: 'p-product__opt-label' }, 'Size: ', sizeLabel,
      h('button', { type: 'button', class: 'p-link p-product__sizeguide', onClick: () => sizeGuide() }, 'Size guide')),
    SizePicker({
      sizes,
      value: selection.size,
      onChange: (s) => {
        selection.size = s;
        sizeLabel.textContent = s;
        optionError.textContent = '';
      },
    })) : null;

  const maxQty = Math.max(1, Math.min(stock, MAX_QTY));
  const qtyBlock = h('div', { class: 'p-product__opt p-product__opt--qty' },
    h('div', { class: 'p-product__opt-label' }, 'Quantity'),
    QuantityStepper({ value: 1, min: 1, max: maxQty, onChange: (q) => { selection.qty = q; } }));

  /** Validate options; returns true when the product can be added. */
  function validateOptions() {
    const missing = [];
    if (colors.length && !selection.color) missing.push('a color');
    if (sizes.length && !selection.size) missing.push('a size');
    if (missing.length) {
      optionError.textContent = `Please choose ${missing.join(' and ')}.`;
      return false;
    }
    return true;
  }

  async function handleAdd(btn) {
    if (!(stock > 0)) return;
    if (!validateOptions()) {
      (colorBlock || sizeBlock)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    btn.disabled = true;
    try {
      await addToCart(product.id, selection.qty, { color: selection.color || undefined, size: selection.size || undefined });
      const opts = [selection.color, selection.size].filter(Boolean).join(', ');
      toast(`Added ${selection.qty} × ${product.name}${opts ? ` (${opts})` : ''} to your cart`, 'success');
      btn.classList.add('is-done');
      setTimeout(() => btn.classList.remove('is-done'), 1400);
    } catch (err) {
      toast(err.message || 'Could not add to cart', 'error');
    } finally {
      btn.disabled = false;
    }
  }

  const addBtn = h('button', {
    type: 'button', class: 'p-product__add', disabled: !(stock > 0),
    onClick: (e) => handleAdd(e.currentTarget),
  }, icon('cart', 20), stock > 0 ? 'Add to cart' : 'Sold out');

  const buyNow = h('button', {
    type: 'button', class: 'p-product__buy', disabled: !(stock > 0),
    onClick: async (e) => {
      if (!validateOptions()) return;
      await handleAdd(e.currentTarget);
      location.hash = '#/checkout';
    },
  }, 'Buy now');

  // Wishlist & compare toggles reflect live state.
  const wishBtn = h('button', { type: 'button', class: 'p-product__icon-btn' });
  const renderWish = () => {
    const on = isWishlisted(product.id);
    wishBtn.setAttribute('aria-pressed', String(on));
    wishBtn.replaceChildren(icon(on ? 'heartFilled' : 'heart', 18), on ? 'Saved' : 'Save');
  };
  wishBtn.addEventListener('click', () => {
    const on = toggleWishlist(product.id);
    toast(on ? 'Saved to your wishlist' : 'Removed from your wishlist', on ? 'success' : 'info');
    renderWish();
  });

  const compareBtn = h('button', { type: 'button', class: 'p-product__icon-btn' });
  const inCompare = () => (getCompare() || []).includes(product.id);
  const renderCompare = () => {
    const on = inCompare();
    compareBtn.setAttribute('aria-pressed', String(on));
    compareBtn.replaceChildren(icon('chart', 18), on ? 'Comparing' : 'Compare');
  };
  compareBtn.addEventListener('click', () => {
    const before = inCompare();
    const res = toggleCompare(product.id);
    const after = inCompare();
    if (!before && !after) toast((res && res.message) || 'You can compare up to 4 products.', 'warning');
    else toast(after ? 'Added to comparison' : 'Removed from comparison', 'info');
    renderCompare();
  });

  const shareBtn = h('button', {
    type: 'button', class: 'p-product__icon-btn',
    onClick: async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        toast('Link copied to clipboard', 'success');
      } catch {
        toast('Copy failed — use your browser’s address bar.', 'warning');
      }
    },
  }, icon('refresh', 18), 'Share');

  renderWish();
  renderCompare();

  const eta = deliveryEstimate();
  const saving = discountRatio(product);
  const brand = getBrand(product.brandId);

  const el = h('div', { class: 'p-product__info' },
    brand ? h('a', { class: 'p-product__brand', href: `#/brand/${encodeURIComponent(brand.slug)}` }, brand.name) : null,
    h('h1', { class: 'p-product__title' }, product.name),
    h('div', { class: 'p-product__meta' },
      h('a', { href: '#reviews', class: 'p-product__rating', onClick: (e) => { e.preventDefault(); openReviewsTab(); } },
        Rating({ value: product.rating, count: product.reviewCount, size: 16 })),
      h('span', { class: 'u-small u-muted' }, `SKU ${product.sku}`)),
    h('div', { class: 'p-product__price' },
      Price({ price: product.price, compareAtPrice: product.compareAtPrice }),
      saving > 0 ? Badge({ text: `Save ${percent(saving)}`, tone: 'danger' }) : null),
    saving > 0 ? h('p', { class: 'p-product__saving u-small' }, `You save ${money(product.compareAtPrice - product.price)}`) : null,
    h('p', { class: `p-product__stock p-product__stock--${stockState.tone}` }, icon(stockState.icon, 16), stockState.text),
    colorBlock,
    sizeBlock,
    stock > 0 ? qtyBlock : null,
    optionError,
    h('div', { class: 'p-product__actions' }, addBtn, buyNow),
    h('div', { class: 'p-product__secondary' }, wishBtn, compareBtn, shareBtn),
    h('ul', { class: 'p-product__perks' },
      eta ? h('li', null, icon('truck', 18), h('span', null, 'Arrives ', h('strong', null, eta.text), ` with ${eta.method.name}`)) : null,
      h('li', null, icon('refresh', 18), h('span', null, 'Free 30-day returns')),
      h('li', null, icon('shield', 18), h('span', null, '2-year limited warranty'))));

  const sticky = h('div', { class: 'p-product__sticky', 'aria-hidden': 'true' },
    h('div', { class: 'p-product__sticky-info' },
      h('span', { class: 'u-truncate u-bold' }, product.name),
      h('span', null, money(product.price))),
    h('button', {
      type: 'button', class: 'p-product__add p-product__add--sm', disabled: !(stock > 0), tabindex: '-1',
      onClick: (e) => handleAdd(e.currentTarget),
    }, icon('cart', 18), stock > 0 ? 'Add' : 'Sold out'));

  return { el, sticky, renderWish, renderCompare };
}

/** Generic size guide modal content (lazy-loaded Modal). */
async function sizeGuide() {
  const { openModal } = await import('../components/Modal.js');
  const rows = [['XS', '32–34', '26–28'], ['S', '35–37', '29–31'], ['M', '38–40', '32–34'], ['L', '41–43', '35–37'], ['XL', '44–46', '38–40']];
  openModal({
    title: 'Size guide',
    content: h('div', null,
      h('p', { class: 'u-muted u-small' }, 'Measurements in inches. If you are between sizes, size up.'),
      h('table', { class: 'p-table' },
        h('thead', null, h('tr', null, h('th', null, 'Size'), h('th', null, 'Chest'), h('th', null, 'Waist'))),
        h('tbody', null, rows.map((r) => h('tr', null, r.map((c) => h('td', null, c))))))),
  });
}

/** Set by the page so the rating link can switch tabs. */
let openReviewsTab = () => {};

/* ------------------------------------------------------------------------ */
/* Tabs                                                                     */
/* ------------------------------------------------------------------------ */

function descriptionTab(product) {
  const paras = String(product.description || 'No description available.').split(/\n{2,}/);
  return h('div', { class: 'p-product__desc' },
    paras.map((p) => h('p', null, p)),
    (product.tags || []).length ? h('div', { class: 'p-product__tags' },
      h('span', { class: 'u-small u-muted' }, 'Tags:'),
      product.tags.map((t) => h('a', { class: 'p-pill p-pill--sm', href: '#' + withQuery('/search', { q: t }) }, t))) : null);
}

function specsTab(product) {
  const brand = getBrand(product.brandId);
  const rows = [
    ['Brand', brand ? brand.name : '—'],
    ['SKU', product.sku],
    ...Object.entries(product.specs || {}).map(([k, v]) => [titleCase(String(k).replace(/[_-]/g, ' ')), String(v)]),
    product.weightGrams ? ['Weight', product.weightGrams >= 1000 ? `${(product.weightGrams / 1000).toFixed(2)} kg` : `${product.weightGrams} g`] : null,
    (product.colors || []).length ? ['Colors', product.colors.map(colorName).join(', ')] : null,
    (product.sizes || []).length ? ['Sizes', product.sizes.join(', ')] : null,
  ].filter(Boolean);
  return h('table', { class: 'p-table p-table--specs' },
    h('caption', { class: 'u-sr-only' }, 'Specifications'),
    h('tbody', null, rows.map(([k, v]) => h('tr', null, h('th', { scope: 'row' }, k), h('td', null, v)))));
}

/**
 * Reviews tab: breakdown, sort, paginated list and form.
 * @param {object} product
 */
function reviewsTab(product) {
  let sort = 'newest';
  let page = 1;
  let loaded = [];
  const breakdownHost = h('div', { class: 'p-reviews__breakdown' });
  const listHost = h('div', { class: 'p-reviews__list' }, loadingBlock('Loading reviews…'));
  const moreBtn = h('button', { type: 'button', class: 'p-reviews__more', hidden: true, onClick: () => load(page + 1) }, 'Show more reviews');
  const formHost = h('div', { class: 'p-reviews__form' });

  const sortSel = h('select', {
    class: 'p-select', 'aria-label': 'Sort reviews',
    onChange: (e) => { sort = e.target.value; load(1); },
  },
    [['newest', 'Newest'], ['helpful', 'Most helpful'], ['highest', 'Highest rated'], ['lowest', 'Lowest rated']]
      .map(([v, l]) => h('option', { value: v }, l)));

  function renderBreakdown() {
    let data = null;
    try { data = ratingBreakdown(product.id); } catch { data = null; }
    breakdownHost.replaceChildren(data && data.total
      ? RatingBreakdown({ breakdown: data, productId: product.id, ...data })
      : h('p', { class: 'u-muted' }, 'No ratings yet.'));
  }

  async function onHelpful(reviewId) {
    try {
      await markHelpful(reviewId);
      toast('Thanks for your feedback!', 'success');
    } catch (err) {
      toast(err.message || 'Could not record your vote', 'error');
    }
  }

  async function load(p) {
    moreBtn.disabled = true;
    if (p === 1) listHost.replaceChildren(loadingBlock('Loading reviews…'));
    try {
      const res = await listReviews(product.id, { sort, page: p, pageSize: REVIEW_PAGE_SIZE });
      const items = itemsOf(res);
      loaded = p === 1 ? items : loaded.concat(items);
      page = p;
      const total = (res && res.total) ?? loaded.length;
      const pages = (res && res.pages) ?? (items.length < REVIEW_PAGE_SIZE ? p : p + 1);
      listHost.replaceChildren(loaded.length
        ? ReviewList({ reviews: loaded, productId: product.id, onHelpful })
        : h('div', { class: 'p-reviews__none' },
          icon('star', 28),
          h('p', null, 'No reviews yet. Be the first to share your thoughts!')));
      moreBtn.hidden = page >= pages;
      moreBtn.textContent = `Show more reviews (${number(Math.max(0, total - loaded.length))} more)`;
      if (!(total > loaded.length)) moreBtn.textContent = 'Show more reviews';
    } catch (err) {
      listHost.replaceChildren(errorBlock(err, () => load(p)));
    } finally {
      moreBtn.disabled = false;
    }
  }

  function renderForm() {
    if (!currentUser()) {
      const next = location.hash.replace(/^#/, '');
      formHost.replaceChildren(h('div', { class: 'p-reviews__signin' },
        h('p', null, 'Have you used this product?'),
        h('a', { class: 'p-btn-link', href: '#' + withQuery('/login', { next }) }, 'Sign in to write a review')));
      return;
    }
    formHost.replaceChildren(
      h('h3', { class: 'p-reviews__form-title' }, 'Write a review'),
      ReviewForm({
        productId: product.id,
        onSubmit: async (values) => {
          try {
            await addReview(product.id, values);
            toast('Thanks! Your review has been posted.', 'success');
            renderBreakdown();
            sortSel.value = 'newest';
            sort = 'newest';
            await load(1);
            formHost.replaceChildren(h('p', { class: 'p-alert p-alert--success' }, 'Your review was posted. Thank you!'));
          } catch (err) {
            toast(err.message || 'Could not post your review', 'error');
            throw err;
          }
        },
      }));
  }

  renderBreakdown();
  renderForm();
  load(1);

  return h('div', { class: 'p-reviews', id: 'reviews' },
    h('div', { class: 'p-reviews__side' },
      h('div', { class: 'p-reviews__score' },
        h('span', { class: 'p-reviews__avg' }, (product.rating || 0).toFixed(1)),
        Rating({ value: product.rating, size: 18 }),
        h('span', { class: 'u-small u-muted' }, `${number(product.reviewCount || 0)} ${pluralize(product.reviewCount || 0, 'review')}`)),
      breakdownHost,
      formHost),
    h('div', { class: 'p-reviews__main' },
      h('div', { class: 'p-reviews__toolbar' }, h('h3', null, 'Customer reviews'), sortSel),
      listHost,
      moreBtn));
}

/* ------------------------------------------------------------------------ */
/* Frequently bought together                                               */
/* ------------------------------------------------------------------------ */

/**
 * Bundle builder: the current product + suggestions with checkboxes,
 * a live combined price and a single "add selected" action.
 */
async function boughtTogether(product) {
  const others = (await resolveProducts((await frequentlyBoughtTogether(product.id, 3)) || []))
    .filter((p) => p.id !== product.id && p.stock > 0)
    .slice(0, 3);
  if (!others.length) return h('span');
  const all = [product, ...others];
  const selected = new Set(all.map((p) => p.id));
  const totalEl = h('strong', { class: 'p-fbt__total' });
  const countEl = h('span', { class: 'u-small u-muted' });
  const addBtn = h('button', { type: 'button', class: 'p-fbt__add' });

  // Items with required options can't be bulk-added from here except the
  // current product which we add without options only if it has none.
  const needsOptions = (p) => (p.colors || []).length > 1 || (p.sizes || []).length > 1;

  function refresh() {
    const chosen = all.filter((p) => selected.has(p.id));
    const total = chosen.reduce((s, p) => s + p.price, 0);
    const was = chosen.reduce((s, p) => s + (p.compareAtPrice || p.price), 0);
    totalEl.replaceChildren(money(total), was > total ? h('s', { class: 'p-fbt__was' }, money(was)) : '');
    countEl.textContent = `${chosen.length} ${pluralize(chosen.length, 'item')} selected`;
    addBtn.textContent = chosen.length > 1 ? `Add all ${chosen.length} to cart` : 'Add to cart';
    addBtn.disabled = chosen.length === 0;
  }

  addBtn.addEventListener('click', async () => {
    const chosen = all.filter((p) => selected.has(p.id));
    const skipped = chosen.filter(needsOptions);
    for (const p of chosen.filter((x) => !needsOptions(x))) {
      const opts = {};
      if ((p.colors || []).length === 1) opts.color = colorName(p.colors[0]);
      if ((p.sizes || []).length === 1) opts.size = p.sizes[0];
      await addToCart(p.id, 1, opts);
    }
    const added = chosen.length - skipped.length;
    if (added) toast(`Added ${added} ${pluralize(added, 'item')} to your cart`, 'success');
    if (skipped.length) toast(`Choose options for ${skipped.map((p) => p.name).join(', ')} on ${skipped.length > 1 ? 'their pages' : 'its page'}.`, 'warning', 5000);
  });

  const items = all.map((p, i) => {
    const cb = h('input', {
      type: 'checkbox', checked: true, 'aria-label': `Include ${p.name}`,
      onChange: (e) => { if (e.target.checked) selected.add(p.id); else selected.delete(p.id); refresh(); },
    });
    return h('li', { class: 'p-fbt__item' },
      i > 0 ? h('span', { class: 'p-fbt__plus', 'aria-hidden': 'true' }, icon('plus', 18)) : null,
      h('label', { class: 'p-fbt__card' },
        cb,
        h('span', { class: 'p-fbt__img' }, ProductImage({ product: p, index: 0, size: 'sm' })),
        h('span', { class: 'p-fbt__name' }, i === 0 ? h('span', { class: 'u-small u-muted' }, 'This item: ') : null,
          i === 0 ? p.name : h('a', { href: productHref(p) }, p.name)),
        h('span', { class: 'p-fbt__price' }, money(p.price))));
  });

  refresh();
  return h('section', { class: 'p-fbt' },
    h('h2', { class: 'p-rail__title' }, 'Frequently bought together'),
    h('div', { class: 'p-fbt__body' },
      h('ul', { class: 'p-fbt__list' }, items),
      h('div', { class: 'p-fbt__summary' },
        h('span', { class: 'u-small u-muted' }, 'Total price'),
        totalEl, countEl, addBtn)));
}

/* ------------------------------------------------------------------------ */
/* Page                                                                     */
/* ------------------------------------------------------------------------ */

/**
 * @param {{params: {slug: string}, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function productPage(ctx) {
  const slug = decodeURIComponent(ctx.params.slug || ctx.params.id || '');
  let product = null;
  try { product = await getProduct(slug); } catch { product = null; }
  if (!product) return notFound({ ...ctx, reason: 'This product is no longer available, or the link is incorrect.' });

  setTitle(product.name);
  // Read "recently viewed" BEFORE tracking so the current product isn't shown.
  const recentIds = ((await getRecentlyViewed(9)) || []).filter((x) => (x && x.id ? x.id : x) !== product.id).slice(0, 8);
  trackView(product.id);

  let path = [];
  try { path = getCategoryPath(product.categoryId) || []; } catch { path = []; }
  const crumbs = [
    { label: 'Home', href: '#/' },
    { label: 'Catalog', href: '#/catalog' },
    ...path.map((c) => ({ label: c.name, href: `#/category/${encodeURIComponent(c.slug)}` })),
    { label: product.name },
  ];

  const panel = purchasePanel(product);
  const tabs = Tabs({
    tabs: [
      { id: 'description', label: 'Description', content: descriptionTab(product) },
      { id: 'specs', label: 'Specifications', content: specsTab(product) },
      { id: 'reviews', label: `Reviews (${number(product.reviewCount || 0)})`, content: reviewsTab(product) },
    ],
  });
  const tabsSection = h('section', { class: 'p-product__tabs', id: 'details' }, tabs);
  openReviewsTab = () => {
    const btn = tabsSection.querySelector('[role="tab"][id*="reviews"], [data-tab="reviews"], [aria-controls*="reviews"]')
      || [...tabsSection.querySelectorAll('[role="tab"], button')].find((b) => /reviews/i.test(b.textContent));
    if (btn) btn.click();
    tabsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const root = h('article', { class: 'p-product u-container', dataset: { productId: product.id } },
    Breadcrumbs({ items: crumbs }),
    h('div', { class: 'p-product__top' },
      h('div', { class: 'p-product__gallery' }, ImageGallery({ product })),
      panel.el),
    tabsSection,
    asyncSlot(railSkeleton('Frequently bought together', 3), () => boughtTogether(product)),
    asyncSlot(railSkeleton('You may also like'), async () => productRail({
      title: 'You may also like', products: await getRelated(product.id, 8),
    })),
    recentIds.length
      ? asyncSlot(railSkeleton('Recently viewed'), async () => productRail({
        title: 'Recently viewed', products: await resolveProducts(recentIds),
      }))
      : null,
    panel.sticky);

  // Keep toggles in sync if changed elsewhere (header, compare bar, other tabs).
  listenWhileMounted(root, 'wishlist:changed', panel.renderWish);
  listenWhileMounted(root, 'compare:changed', panel.renderCompare);

  // Show the sticky bar once the main add button scrolls out of view.
  const mainAdd = panel.el.querySelector('.p-product__add');
  if (mainAdd && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(([entry]) => {
      const show = !entry.isIntersecting && entry.boundingClientRect.top < 0;
      panel.sticky.classList.toggle('is-visible', show);
      panel.sticky.setAttribute('aria-hidden', String(!show));
    });
    io.observe(mainAdd);
  }

  // Deep link: #/product/x?tab=reviews opens the reviews tab.
  if (ctx.query && ctx.query.tab === 'reviews') setTimeout(() => openReviewsTab(), 50);
  return root;
}
