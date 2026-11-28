/**
 * Site header: promo strip, logo, category mega-menu, search, account /
 * wishlist / compare / cart icons with live counts, theme toggle and a
 * mobile navigation drawer.
 * @module components/Header
 */
import { h, icon } from '../core/dom.js';
import { money } from '../core/format.js';
import { throttle } from '../core/utils.js';
import { toggleTheme, getTheme } from '../core/theme.js';
import * as catalog from '../services/catalog.js';
import * as cart from '../services/cart.js';
import * as wishlist from '../services/wishlist.js';
import * as compare from '../services/compare.js';
import * as auth from '../services/auth.js';
import * as settings from '../services/settings.js';
import { toast } from '../services/notifications.js';
import { SearchBox } from './SearchBox.js';
import { openMiniCart } from './MiniCart.js';
import { listen, listenGlobal } from './lifecycle.js';
import { trapFocus, lockScroll, getFocusable, rovingIndex } from './a11y.js';

/**
 * Call fn, returning fallback on error (services may be unavailable in tests).
 * @template T
 * @param {() => T} fn
 * @param {T} fallback
 * @returns {T}
 */
function safe(fn, fallback) {
  try {
    const v = fn();
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

/** @returns {Object} Store settings with defaults. */
const storeSettings = () => safe(() => settings.getSettings(), {}) || {};

/**
 * Wire a button to show/hide a popup panel (menu or mega-menu).
 * Handles Escape, outside click, ArrowDown to open/focus first item and
 * Up/Down roving focus between menu items.
 *
 * @param {HTMLElement} root     Container (button + panel); used for outside-click checks.
 * @param {HTMLButtonElement} button
 * @param {HTMLElement} panel
 * @param {Object} [opts]
 * @param {boolean} [opts.hover=false]  Also open on hover (desktop mega-menu).
 * @returns {{open: Function, close: Function, isOpen: () => boolean}}
 */
function disclosure(root, button, panel, { hover = false } = {}) {
  let open = false;
  let hoverTimer = null;
  const items = () => getFocusable(panel);

  const set = (v, focusFirst = false) => {
    open = v;
    button.setAttribute('aria-expanded', v ? 'true' : 'false');
    panel.hidden = !v;
    root.classList.toggle('is-open', v);
    if (v && focusFirst) items()[0]?.focus();
  };

  button.addEventListener('click', () => set(!open, false));
  button.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      set(true, true);
    }
  });
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      set(false);
      button.focus();
      return;
    }
    const list = items();
    const idx = list.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    const n = rovingIndex(e, idx, list.length, 'vertical');
    if (n >= 0) {
      e.preventDefault();
      list[n].focus();
    }
  });
  root.addEventListener('focusout', (e) => {
    if (open && !root.contains(/** @type {Node} */ (e.relatedTarget)) && e.relatedTarget) set(false);
  });
  panel.addEventListener('click', (e) => {
    if (/** @type {HTMLElement} */ (e.target).closest('a')) set(false);
  });
  listenGlobal(root, document, 'pointerdown', (e) => {
    if (open && !root.contains(/** @type {Node} */ (e.target))) set(false);
  });
  if (hover) {
    const canHover = typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches;
    if (canHover) {
      root.addEventListener('mouseenter', () => { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => set(true), 120); });
      root.addEventListener('mouseleave', () => { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => set(false), 200); });
    }
  }
  set(false);
  return { open: () => set(true), close: () => set(false), isOpen: () => open };
}

/**
 * Icon link/button with a count badge.
 * @param {Object} o
 * @param {string} o.icon
 * @param {string} o.label
 * @param {string} [o.href]
 * @param {Function} [o.onClick]
 * @param {string} [o.className]
 * @returns {{el: HTMLElement, setCount: (n:number) => void}}
 */
function iconAction({ icon: name, label, href, onClick, className = '' }) {
  const badge = h('span', { class: 'c-header__badge', 'aria-hidden': 'true', hidden: true });
  const text = h('span', { class: 'c-header__action-text' }, label);
  const el = href
    ? h('a', { href, class: `c-header__action ${className}` }, icon(name, 22), badge, text)
    : h('button', { type: 'button', class: `c-header__action ${className}`, onClick }, icon(name, 22), badge, text);
  let last = -1;
  const setCount = (n) => {
    const v = Number(n) || 0;
    badge.textContent = v > 99 ? '99+' : String(v);
    badge.hidden = v === 0;
    el.setAttribute('aria-label', v ? `${label}, ${v} item${v === 1 ? '' : 's'}` : label);
    if (last >= 0 && v > last) {
      badge.classList.remove('is-bump');
      void badge.offsetWidth; // restart animation
      badge.classList.add('is-bump');
    }
    last = v;
  };
  return { el, setCount };
}

/**
 * Category mega-menu content.
 * @param {Object[]} tree  catalog.getCategoryTree()
 */
function megaMenu(tree) {
  return h('div', { class: 'c-mega__grid' },
    tree.map((cat) => h('div', { class: 'c-mega__col' },
      h('a', { href: `#/category/${encodeURIComponent(cat.slug)}`, class: 'c-mega__heading' }, cat.name),
      cat.children?.length
        ? h('ul', { class: 'c-mega__list' }, cat.children.slice(0, 8).map((ch) => h('li', {},
          h('a', { href: `#/category/${encodeURIComponent(ch.slug)}`, class: 'c-mega__link' }, ch.name,
            ch.productCount ? h('span', { class: 'c-mega__count' }, String(ch.productCount)) : null))))
        : null)),
    h('div', { class: 'c-mega__col c-mega__col--promo' },
      h('p', { class: 'c-mega__promo-eyebrow' }, 'Limited time'),
      h('p', { class: 'c-mega__promo-title' }, 'Deals of the week'),
      h('a', { href: '#/deals', class: 'c-button c-button--primary c-button--sm' }, 'Shop deals')));
}

/**
 * Account menu items for the current user.
 * @param {Object|null} user
 */
function accountItems(user) {
  if (!user) {
    return [
      h('a', { href: '#/login', class: 'c-menu__item' }, icon('user', 16), ' Sign in'),
      h('a', { href: '#/register', class: 'c-menu__item' }, icon('plus', 16), ' Create account'),
    ];
  }
  const admin = safe(() => auth.isAdmin(), false);
  return [
    h('p', { class: 'c-menu__header' }, 'Signed in as', h('strong', {}, user.name || user.email)),
    h('a', { href: '#/account', class: 'c-menu__item' }, icon('user', 16), ' My account'),
    h('a', { href: '#/account/orders', class: 'c-menu__item' }, icon('box', 16), ' Orders'),
    h('a', { href: '#/account/addresses', class: 'c-menu__item' }, icon('home', 16), ' Addresses'),
    h('a', { href: '#/wishlist', class: 'c-menu__item' }, icon('heart', 16), ' Wishlist'),
    admin ? h('a', { href: 'admin.html', class: 'c-menu__item' }, icon('chart', 16), ' Admin panel') : null,
    h('hr', { class: 'c-menu__sep' }),
    h('button', {
      type: 'button',
      class: 'c-menu__item c-menu__item--danger',
      onClick: () => {
        auth.logout();
        toast('You have been signed out.', 'info');
        location.hash = '/';
      },
    }, icon('logout', 16), ' Sign out'),
  ];
}

/**
 * Site header.
 * @param {Object} [props]
 * @param {Array<{label:string, href:string}>} [props.links]  Extra primary nav links.
 * @returns {HTMLElement}
 */
export function Header({ links } = {}) {
  const s = storeSettings();
  const storeName = s.storeName || 'ShopLite';
  const navLinks = links || [
    { label: 'New', href: '#/catalog?sort=newest' },
    { label: 'Deals', href: '#/deals' },
    { label: 'Brands', href: '#/brands' },
  ];

  // --- Promo strip ----------------------------------------------------------
  const promo = s.freeShippingThreshold
    ? h('div', { class: 'c-header__promo' },
      h('p', { class: 'u-container' }, icon('truck', 14), ` Free shipping on orders over ${money(s.freeShippingThreshold)} · 30-day returns`))
    : null;

  // --- Logo -----------------------------------------------------------------
  const logo = h('a', { href: '#/', class: 'c-header__logo', 'aria-label': `${storeName} home` },
    h('span', { class: 'c-header__logo-mark', 'aria-hidden': 'true' }, storeName.charAt(0)),
    h('span', { class: 'c-header__logo-text' }, storeName));

  // --- Category mega-menu ---------------------------------------------------
  const tree = safe(() => catalog.getCategoryTree(), []);
  const shopBtn = h('button', {
    type: 'button',
    class: 'c-header__nav-link c-header__shop-btn',
    'aria-haspopup': 'true',
    'aria-controls': 'c-mega-menu',
  }, 'Shop', h('span', { class: 'c-header__caret', 'aria-hidden': 'true' }, icon('chevronDown', 16)));
  const megaPanel = h('div', { class: 'c-mega', id: 'c-mega-menu' },
    h('div', { class: 'u-container' }, tree.length ? megaMenu(tree) : h('p', {}, h('a', { href: '#/catalog' }, 'Browse all products'))));
  const shopWrap = h('div', { class: 'c-header__shop' }, shopBtn, megaPanel);
  disclosure(shopWrap, shopBtn, megaPanel, { hover: true });

  const nav = h('nav', { class: 'c-header__nav', 'aria-label': 'Primary' },
    shopWrap,
    navLinks.map((l) => h('a', { href: l.href, class: 'c-header__nav-link' }, l.label)));

  // --- Actions --------------------------------------------------------------
  const themeBtn = h('button', { type: 'button', class: 'c-header__action c-header__theme' });
  const renderTheme = () => {
    const dark = safe(() => getTheme(), 'light') === 'dark';
    themeBtn.replaceChildren(icon(dark ? 'sun' : 'moon', 20));
    themeBtn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
    themeBtn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    themeBtn.title = dark ? 'Light mode' : 'Dark mode';
  };
  themeBtn.addEventListener('click', () => {
    toggleTheme();
    renderTheme();
  });

  const wish = iconAction({ icon: 'heart', label: 'Wishlist', href: '#/wishlist', className: 'c-header__wish' });
  const cmp = iconAction({ icon: 'refresh', label: 'Compare', href: '#/compare', className: 'c-header__compare' });
  const cartAct = iconAction({ icon: 'cart', label: 'Cart', onClick: () => openMiniCart(), className: 'c-header__cart' });

  // Account dropdown
  const accountBtn = h('button', {
    type: 'button',
    class: 'c-header__action c-header__account-btn',
    'aria-haspopup': 'true',
    'aria-controls': 'c-account-menu',
  });
  const accountMenu = h('div', { class: 'c-menu c-header__account-menu', id: 'c-account-menu' });
  const accountWrap = h('div', { class: 'c-header__account' }, accountBtn, accountMenu);
  disclosure(accountWrap, accountBtn, accountMenu);
  const renderAccount = () => {
    const user = safe(() => auth.currentUser(), null);
    const first = user?.name ? user.name.split(' ')[0] : null;
    accountBtn.replaceChildren(
      user ? h('span', { class: 'c-header__avatar', 'aria-hidden': 'true' }, (user.name || user.email || '?').charAt(0).toUpperCase()) : icon('user', 22),
      h('span', { class: 'c-header__action-text' }, first ? `Hi, ${first}` : 'Account'));
    accountBtn.setAttribute('aria-label', user ? `Account menu for ${user.name || user.email}` : 'Account menu');
    accountMenu.replaceChildren(...accountItems(user).filter(Boolean));
    mobileAccount.replaceChildren(...accountItems(user).filter(Boolean));
  };

  const menuBtn = h('button', {
    type: 'button',
    class: 'c-header__action c-header__menu-btn',
    'aria-label': 'Open menu',
    'aria-expanded': 'false',
    'aria-controls': 'c-mobile-nav',
  }, icon('menu', 22));

  const actions = h('div', { class: 'c-header__actions' },
    themeBtn, accountWrap, cmp.el, wish.el, cartAct.el);

  // --- Mobile drawer --------------------------------------------------------
  const mobileAccount = h('div', { class: 'c-mobile-nav__account' });
  const mobileCats = h('ul', { class: 'c-mobile-nav__cats' }, tree.map((cat, i) => {
    const subId = `c-mobile-sub-${i}`;
    const hasKids = cat.children?.length > 0;
    const toggle = hasKids
      ? h('button', {
        type: 'button',
        class: 'c-mobile-nav__toggle',
        'aria-expanded': 'false',
        'aria-controls': subId,
        'aria-label': `Show ${cat.name} subcategories`,
      }, icon('chevronDown', 18))
      : null;
    const sub = hasKids
      ? h('ul', { class: 'c-mobile-nav__sub', id: subId, hidden: true },
        cat.children.map((ch) => h('li', {}, h('a', { href: `#/category/${encodeURIComponent(ch.slug)}` }, ch.name))))
      : null;
    toggle?.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      sub.hidden = !open;
    });
    return h('li', { class: 'c-mobile-nav__cat' },
      h('div', { class: 'c-mobile-nav__row' }, h('a', { href: `#/category/${encodeURIComponent(cat.slug)}` }, cat.name), toggle), sub);
  }));

  const drawerClose = h('button', { type: 'button', class: 'c-mobile-nav__close', 'aria-label': 'Close menu' }, icon('close', 22));
  const drawer = h('div', {
    class: 'c-mobile-nav',
    id: 'c-mobile-nav',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Menu',
    hidden: true,
  },
  h('div', { class: 'c-mobile-nav__overlay', onClick: () => closeDrawer() }),
  h('div', { class: 'c-mobile-nav__panel', tabindex: '-1' },
    h('div', { class: 'c-mobile-nav__head' }, h('span', { class: 'c-mobile-nav__title' }, storeName), drawerClose),
    SearchBox({ compact: true }),
    h('nav', { 'aria-label': 'Mobile' },
      h('p', { class: 'c-mobile-nav__label' }, 'Shop by category'),
      mobileCats,
      h('p', { class: 'c-mobile-nav__label' }, 'Explore'),
      h('ul', { class: 'c-mobile-nav__links' },
        h('li', {}, h('a', { href: '#/catalog' }, 'All products')),
        navLinks.map((l) => h('li', {}, h('a', { href: l.href }, l.label))),
        h('li', {}, h('a', { href: '#/compare' }, 'Compare')),
        h('li', {}, h('a', { href: '#/faq' }, 'Help & FAQ')))),
    h('p', { class: 'c-mobile-nav__label' }, 'Account'),
    mobileAccount));

  let releaseTrap = () => {};
  let unlock = () => {};
  function openDrawer() {
    drawer.hidden = false;
    menuBtn.setAttribute('aria-expanded', 'true');
    unlock = lockScroll();
    const panel = /** @type {HTMLElement} */ (drawer.querySelector('.c-mobile-nav__panel'));
    releaseTrap = trapFocus(panel);
    requestAnimationFrame(() => {
      drawer.classList.add('is-open');
      drawerClose.focus();
    });
  }
  function closeDrawer() {
    if (drawer.hidden) return;
    drawer.classList.remove('is-open');
    menuBtn.setAttribute('aria-expanded', 'false');
    releaseTrap();
    unlock();
    setTimeout(() => { if (!drawer.classList.contains('is-open')) drawer.hidden = true; }, 260);
    menuBtn.focus();
  }
  menuBtn.addEventListener('click', openDrawer);
  drawerClose.addEventListener('click', closeDrawer);
  drawer.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
  drawer.addEventListener('click', (e) => { if (/** @type {HTMLElement} */ (e.target).closest('a')) closeDrawer(); });

  // --- Assemble -------------------------------------------------------------
  const bar = h('div', { class: 'c-header__bar u-container' },
    menuBtn, logo, nav,
    h('div', { class: 'c-header__search' }, SearchBox()),
    actions);

  const header = h('header', { class: 'c-header', role: 'banner' },
    h('a', { href: '#main', class: 'c-header__skip', onClick: (e) => {
      e.preventDefault();
      const main = document.getElementById('main') || document.querySelector('main');
      if (main) {
        if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
        main.focus();
      }
    } }, 'Skip to content'),
    promo, bar, drawer);

  // --- Live data ------------------------------------------------------------
  const renderCounts = () => {
    cartAct.setCount(safe(() => cart.cartCount(), 0));
    wish.setCount(safe(() => wishlist.getWishlist(), []).length);
    cmp.setCount(safe(() => compare.getCompare(), []).length);
  };
  renderCounts();
  renderTheme();
  renderAccount();

  listen(header, 'cart:changed', () => cartAct.setCount(safe(() => cart.cartCount(), 0)));
  listen(header, 'wishlist:changed', () => wish.setCount(safe(() => wishlist.getWishlist(), []).length));
  listen(header, 'compare:changed', () => cmp.setCount(safe(() => compare.getCompare(), []).length));
  listen(header, 'auth:changed', () => { renderAccount(); renderCounts(); });
  listen(header, 'theme:changed', renderTheme);
  listen(header, 'route:changed', (r) => {
    closeDrawer();
    // Highlight the active primary link.
    const path = r?.path || '';
    nav.querySelectorAll('a.c-header__nav-link').forEach((a) => {
      const target = a.getAttribute('href').slice(1).split('?')[0];
      const on = target !== '/' && path === target;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  });

  // Elevated style once the page scrolls.
  listenGlobal(header, window, 'scroll', throttle(() => {
    header.classList.toggle('is-scrolled', (window.scrollY || 0) > 4);
  }, 100), { passive: true });
  // Close the mobile drawer when growing to desktop width.
  listenGlobal(header, window, 'resize', throttle(() => {
    if (window.innerWidth > 960) closeDrawer();
  }, 200));

  return header;
}
