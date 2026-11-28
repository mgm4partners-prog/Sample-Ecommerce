/**
 * Admin store settings: general info, checkout/tax/shipping, inventory and
 * review policies, plus a danger zone to reset the demo data.
 *
 * Validation runs client-side first; the settings service validates again
 * and its errors (`err.details.field`) are mapped back onto the form.
 *
 * @module admin/pages/settings
 */
import { h } from '../../core/dom.js';
import { db } from '../../core/db.js';
import { number } from '../../core/format.js';
import { getSettings, updateSettings } from '../../services/settings.js';
import { regions } from '../../data/shipping.js';
import { TABLES, allRows } from '../adminData.js';
import {
  pageHeader, panel, field, notify, confirmDialog, Button, parseMoneyInput, centsToInput, keyValues,
} from '../ui.js';

/** Currencies offered in the selector (display only; prices stay in cents). */
const CURRENCIES = [
  { value: 'USD', label: 'USD — US dollar' },
  { value: 'EUR', label: 'EUR — Euro' },
  { value: 'GBP', label: 'GBP — British pound' },
  { value: 'CAD', label: 'CAD — Canadian dollar' },
  { value: 'AUD', label: 'AUD — Australian dollar' },
];

/**
 * Settings page.
 * @returns {Promise<HTMLElement>}
 */
export default async function settingsPage() {
  const s = getSettings();

  const f = {
    storeName: field({ label: 'Store name', name: 'storeName', value: s.storeName, required: true, attrs: { maxlength: 60 } }),
    supportEmail: field({ label: 'Support email', name: 'supportEmail', type: 'email', value: s.supportEmail || '', hint: 'Shown on invoices and the contact page.' }),
    currency: field({ label: 'Currency', name: 'currency', type: 'select', value: s.currency, options: CURRENCIES }),
    taxRate: field({ label: 'Default tax rate', name: 'taxRate', type: 'number', value: Math.round((Number(s.taxRate) || 0) * 10000) / 100, suffix: '%', attrs: { min: 0, max: 100, step: 0.01 } }),
    defaultRegion: field({
      label: 'Default tax region', name: 'defaultRegion', type: 'select', value: s.defaultRegion || 'default',
      options: [{ value: 'default', label: 'Default (store rate)' }, ...regions.map((r) => ({ value: r, label: r }))],
    }),
    freeShippingThreshold: field({ label: 'Free shipping over', name: 'freeShippingThreshold', prefix: '$', value: centsToInput(s.freeShippingThreshold), hint: 'Leave blank to disable store-wide free shipping.', attrs: { inputmode: 'decimal' } }),
    maxQtyPerLine: field({ label: 'Max quantity per cart line', name: 'maxQtyPerLine', type: 'number', value: s.maxQtyPerLine ?? 10, attrs: { min: 1, max: 999, step: 1 } }),
    lowStockThreshold: field({ label: 'Low-stock threshold', name: 'lowStockThreshold', type: 'number', value: s.lowStockThreshold ?? 5, suffix: 'units', attrs: { min: 0, max: 1000, step: 1 }, hint: 'Products at or below this level are flagged.' }),
    allowGuestCheckout: field({ label: 'Allow guest checkout', name: 'allowGuestCheckout', type: 'switch', value: s.allowGuestCheckout !== false }),
    allowGuestReviews: field({ label: 'Allow reviews from guests', name: 'allowGuestReviews', type: 'switch', value: s.allowGuestReviews !== false }),
  };

  const formError = h('div', { class: 'a-form-error', role: 'alert', hidden: true });
  const saveBtn = Button({ text: 'Save settings', type: 'submit', variant: 'primary', icon: 'check' });

  /** @returns {object|null} validated patch or null */
  function collect() {
    Object.values(f).forEach((x) => x.setError(null));
    const errs = {};
    const name = String(f.storeName.getValue()).trim();
    if (!name) errs.storeName = 'Store name is required.';
    const email = String(f.supportEmail.getValue()).trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errs.supportEmail = 'Enter a valid email address.';
    const tax = f.taxRate.getValue();
    if (tax === null || !Number.isFinite(tax) || tax < 0 || tax > 100) errs.taxRate = 'Between 0 and 100.';
    const fst = String(f.freeShippingThreshold.getValue()).trim();
    const fstCents = fst ? parseMoneyInput(fst) : null;
    if (fst && (fstCents === null || fstCents < 0)) errs.freeShippingThreshold = 'Enter an amount, e.g. 75.00.';
    const maxQty = f.maxQtyPerLine.getValue();
    if (!Number.isInteger(maxQty) || maxQty < 1 || maxQty > 999) errs.maxQtyPerLine = 'Whole number 1–999.';
    const low = f.lowStockThreshold.getValue();
    if (!Number.isInteger(low) || low < 0 || low > 1000) errs.lowStockThreshold = 'Whole number 0–1000.';
    for (const [k, m] of Object.entries(errs)) f[k].setError(m);
    if (Object.keys(errs).length) {
      formError.hidden = false;
      formError.textContent = 'Please correct the highlighted fields.';
      f[Object.keys(errs)[0]].input.focus();
      return null;
    }
    formError.hidden = true;
    return {
      storeName: name,
      supportEmail: email,
      currency: f.currency.getValue(),
      taxRate: tax / 100,
      defaultRegion: f.defaultRegion.getValue(),
      freeShippingThreshold: fstCents,
      maxQtyPerLine: maxQty,
      lowStockThreshold: low,
      allowGuestCheckout: f.allowGuestCheckout.getValue(),
      allowGuestReviews: f.allowGuestReviews.getValue(),
    };
  }

  async function save(e) {
    e.preventDefault();
    const patch = collect();
    if (!patch) return;
    saveBtn.setLoading?.(true);
    try {
      await updateSettings(patch);
      notify('Settings saved', 'success');
    } catch (err) {
      const k = err?.details?.field;
      if (k && f[k]) f[k].setError(err.message);
      formError.hidden = false;
      formError.textContent = err?.message || 'Could not save settings.';
    } finally {
      saveBtn.setLoading?.(false);
    }
  }

  /* Data overview ------------------------------------------------------- */
  const counts = {};
  await Promise.all(['products', 'orders', 'users', 'reviews', 'coupons', 'stockHistory'].map(async (t) => {
    counts[t] = (await allRows(t)).length;
  }));
  const usage = (() => {
    try {
      let bytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('shoplite:')) bytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
      }
      return bytes;
    } catch { return 0; }
  })();

  const resetDemo = async () => {
    const ok = await confirmDialog({
      title: 'Reset all demo data?',
      message: 'This wipes products, orders, customers, reviews, coupons and settings, then re-seeds the original demo catalog. You will be signed out. This cannot be undone.',
      confirmText: 'Reset demo data',
      danger: true,
    });
    if (!ok) return;
    try {
      await db.reset();
      notify('Demo data reset', 'success');
    } catch (err) {
      notify(err?.message || 'Reset failed', 'error');
      return;
    }
    // A full reload guarantees every in-memory cache is rebuilt.
    setTimeout(() => location.reload(), 400);
  };

  const form = h('form', { class: 'a-form a-settings', novalidate: true, onSubmit: save },
    h('div', { class: 'a-form__main' },
      formError,
      panel({ title: 'General', body: h('div', { class: 'a-form-grid a-form-grid--2' }, f.storeName.el, f.supportEmail.el, f.currency.el) }),
      panel({ title: 'Checkout, tax & shipping', body: h('div', { class: 'a-form-grid a-form-grid--2' }, f.taxRate.el, f.defaultRegion.el, f.freeShippingThreshold.el, f.maxQtyPerLine.el, h('div', { class: 'a-span-2' }, f.allowGuestCheckout.el)) }),
      panel({ title: 'Inventory & reviews', body: h('div', { class: 'a-form-grid a-form-grid--2' }, f.lowStockThreshold.el, h('div', {}, f.allowGuestReviews.el)) })),
    h('aside', { class: 'a-form__side' },
      panel({
        title: 'Data',
        subtitle: 'Stored in this browser only.',
        body: keyValues([
          ['Products', number(counts.products)],
          ['Orders', number(counts.orders)],
          ['Accounts', number(counts.users)],
          ['Reviews', number(counts.reviews)],
          ['Coupons', number(counts.coupons)],
          ['Stock movements', number(counts.stockHistory)],
          ['Storage used', `${(usage / 1024).toFixed(0)} KB`],
          ['History table', h('code', {}, TABLES.stockHistory)],
        ]),
      }),
      panel({
        title: 'Danger zone',
        className: 'a-panel--danger',
        body: h('div', { class: 'a-stack' },
          h('p', { class: 'u-small' }, 'Restore the store to its original demo state. Everything you changed in this browser will be lost.'),
          Button({ text: 'Reset demo data', variant: 'danger', icon: 'refresh', onClick: resetDemo })),
      })),
    h('div', { class: 'a-form__bar' }, h('span'), h('div', { class: 'a-form__bar-actions' }, saveBtn)));

  return h('div', { class: 'a-page' },
    pageHeader({ title: 'Settings', subtitle: 'Store-wide configuration for checkout, tax and inventory.' }),
    form);
}
