/**
 * /wishlist — saved products. Works for guests too (wishlist is local).
 * - grid of saved items with price-drop badge, stock state, move to cart
 *   (or "choose options" for multi-option products), remove
 * - sort (date added / price / name), "add all available to cart", clear all
 * - live updates on wishlist:changed
 */
import { h, icon } from '../core/dom.js';
import { money, pluralize } from '../core/format.js';
import { getWishlist, toggleWishlist, clearWishlist } from '../services/wishlist.js';
import { addToCart } from '../services/cart.js';
import { currentUser } from '../services/auth.js';
import { toast } from '../services/notifications.js';
import { confirmModal } from '../components/Modal.js';
import { ProductImage } from '../components/ProductImage.js';
import { Rating } from '../components/Rating.js';
import {
  setTitle, pageHeader, resolveProducts, productHref, empty, listenWhileMounted, moneyPair,
  skeletonGrid, errorBlock, colorName, discountRatio,
} from './shared.js';
import { accountLayout } from './accountLayout.js';

/** True when the product needs a colour/size choice before adding. */
const needsOptions = (p) => (p.colors || []).length > 1 || (p.sizes || []).length > 1;

/** Add a product with its only option preselected. */
async function quickAdd(p) {
  await addToCart(p.id, 1, {
    color: (p.colors || []).length === 1 ? colorName(p.colors[0]) : undefined,
    size: (p.sizes || []).length === 1 ? p.sizes[0] : undefined,
  });
}

/** One wishlist card. */
function card(p) {
  const inStock = p.stock > 0;
  const off = discountRatio(p);
  return h('li', { class: 'p-wish__item' },
    h('a', { class: 'p-wish__img', href: productHref(p) }, ProductImage({ product: p, index: 0, size: 'md' }),
      off > 0 ? h('span', { class: 'p-wish__sale' }, `−${Math.round(off * 100)}%`) : null),
    h('button', {
      type: 'button', class: 'p-wish__remove', 'aria-label': `Remove ${p.name} from wishlist`,
      onClick: () => { toggleWishlist(p.id); toast(`${p.name} removed from wishlist`, 'info'); },
    }, icon('close', 16)),
    h('div', { class: 'p-wish__body' },
      h('a', { class: 'p-wish__name', href: productHref(p) }, p.name),
      Rating({ value: p.rating, count: p.reviewCount, size: 14 }),
      moneyPair(p.price, p.compareAtPrice),
      h('span', { class: `p-wish__stock u-small ${inStock ? 'is-in' : 'is-out'}` }, inStock ? (p.stock <= 5 ? `Only ${p.stock} left` : 'In stock') : 'Out of stock'),
      inStock && needsOptions(p)
        ? h('a', { class: 'p-btn-secondary p-wish__cta', href: productHref(p) }, 'Choose options')
        : h('button', {
          type: 'button', class: 'p-btn-primary p-wish__cta', disabled: !inStock,
          onClick: async () => {
            await quickAdd(p);
            toggleWishlist(p.id);
            toast(`${p.name} moved to your cart`, 'success');
          },
        }, icon('cart', 16), inStock ? 'Move to cart' : 'Unavailable')));
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function wishlistPage(ctx) { // eslint-disable-line no-unused-vars
  setTitle('Wishlist');
  let sort = 'added';
  const listEl = h('div', { class: 'p-wish__content' }, skeletonGrid(4));
  const countEl = h('p', { class: 'u-muted' });
  const toolbar = h('div', { class: 'p-wish__toolbar' });

  async function render() {
    let items;
    try {
      // Wishlist order is insertion order; newest saved first.
      items = (await resolveProducts((getWishlist() || []).slice().reverse()));
    } catch (err) {
      listEl.replaceChildren(errorBlock(err, render));
      return;
    }
    countEl.textContent = `${items.length} saved ${pluralize(items.length, 'item')}`;
    if (!items.length) {
      toolbar.replaceChildren();
      listEl.replaceChildren(empty({
        icon: 'heart', title: 'Your wishlist is empty',
        text: 'Tap the heart on any product to save it for later.',
        actionText: 'Discover products', actionHref: '#/catalog',
      }));
      return;
    }
    const sorted = items.slice();
    if (sort === 'price-asc') sorted.sort((a, b) => a.price - b.price);
    if (sort === 'price-desc') sorted.sort((a, b) => b.price - a.price);
    if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'sale') sorted.sort((a, b) => discountRatio(b) - discountRatio(a));

    const quick = items.filter((p) => p.stock > 0 && !needsOptions(p));
    const total = items.reduce((s, p) => s + p.price, 0);
    toolbar.replaceChildren(
      h('span', { class: 'u-small u-muted' }, `Total value ${money(total)}`),
      h('select', {
        class: 'p-select', 'aria-label': 'Sort wishlist',
        onChange: (e) => { sort = e.target.value; render(); },
      }, [['added', 'Recently added'], ['sale', 'Biggest discount'], ['price-asc', 'Price: low to high'], ['price-desc', 'Price: high to low'], ['name', 'Name']]
        .map(([v, l]) => h('option', { value: v, selected: sort === v }, l))),
      h('button', {
        type: 'button', class: 'p-btn-primary', disabled: !quick.length,
        onClick: async () => {
          for (const p of quick) { await quickAdd(p); toggleWishlist(p.id); }
          toast(`Moved ${quick.length} ${pluralize(quick.length, 'item')} to your cart`, 'success');
        },
      }, icon('cart', 16), `Add ${quick.length} to cart`),
      h('button', {
        type: 'button', class: 'p-link p-link--danger',
        onClick: async () => {
          if (await confirmModal({ title: 'Clear wishlist?', message: 'All saved items will be removed.', confirmText: 'Clear', variant: 'danger' })) {
            clearWishlist();
            toast('Wishlist cleared', 'info');
          }
        },
      }, icon('trash', 14), 'Clear all'));
    listEl.replaceChildren(h('ul', { class: 'p-wish__grid' }, sorted.map(card)));
  }

  const content = [h('div', { class: 'p-wish__bar' }, countEl, toolbar), listEl];
  // Signed-in users see the wishlist inside the account area.
  const root = currentUser()
    ? accountLayout({ active: 'wishlist', title: 'Wishlist', crumbs: [{ label: 'Wishlist' }] }, ...content)
    : h('section', { class: 'p-wish u-container' },
      pageHeader({ title: 'Wishlist', crumbs: [{ label: 'Wishlist' }] }),
      h('p', { class: 'p-alert p-alert--info' }, 'Your wishlist is saved on this device. ',
        h('a', { href: '#/login?next=%2Fwishlist' }, 'Sign in'), ' to keep it with your account.'),
      ...content);
  root.classList.add('p-wish');
  listenWhileMounted(root, 'wishlist:changed', render);
  render();
  return root;
}
