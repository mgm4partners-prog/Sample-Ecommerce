/**
 * @file Store-wide settings (single row `settings/store`).
 *
 * Settings: store name, currency, default tax rate, free-shipping threshold
 * (cents), plus a few operational flags. Values are validated on update so the
 * pricing engine can trust them.
 */

import { T, TABLES, ServiceError, ensureReadySync, emit, toNum, toInt } from './_internal.js';
import { DEFAULT_SETTINGS } from './seed.js';

const ROW_ID = 'store';

/** Fields an admin may change, with validators returning a normalised value. */
const VALIDATORS = {
  storeName(v) {
    const s = String(v ?? '').trim();
    if (!s) throw new ServiceError('Store name is required.', 'invalid', { field: 'storeName' });
    if (s.length > 60) throw new ServiceError('Store name is too long (max 60).', 'invalid', { field: 'storeName' });
    return s;
  },
  currency(v) {
    const s = String(v ?? '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(s)) throw new ServiceError('Currency must be a 3-letter ISO code.', 'invalid', { field: 'currency' });
    return s;
  },
  taxRate(v) {
    let n = toNum(v);
    if (n === null) throw new ServiceError('Tax rate must be a number.', 'invalid', { field: 'taxRate' });
    if (n > 1 && n <= 100) n /= 100; // accept "8" meaning 8%
    if (n < 0 || n > 1) throw new ServiceError('Tax rate must be between 0 and 100%.', 'invalid', { field: 'taxRate' });
    return Math.round(n * 10000) / 10000;
  },
  freeShippingThreshold(v) {
    if (v === null || v === '') return null; // disables the store-wide threshold
    const n = toInt(v);
    if (n === null || n < 0) throw new ServiceError('Free shipping threshold must be a non-negative amount in cents.', 'invalid', { field: 'freeShippingThreshold' });
    return n;
  },
  defaultRegion(v) {
    return String(v ?? 'default').trim() || 'default';
  },
  lowStockThreshold(v) {
    const n = toInt(v);
    if (n === null || n < 0 || n > 1000) throw new ServiceError('Low stock threshold must be 0-1000.', 'invalid', { field: 'lowStockThreshold' });
    return n;
  },
  maxQtyPerLine(v) {
    const n = toInt(v);
    if (n === null || n < 1 || n > 999) throw new ServiceError('Max quantity per line must be 1-999.', 'invalid', { field: 'maxQtyPerLine' });
    return n;
  },
  allowGuestCheckout: (v) => !!v,
  allowGuestReviews: (v) => !!v,
  supportEmail(v) {
    const s = String(v ?? '').trim();
    if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) throw new ServiceError('Support email is invalid.', 'invalid', { field: 'supportEmail' });
    return s;
  }
};

/**
 * Current settings merged over defaults (never null).
 * @returns {{storeName:string, currency:string, taxRate:number,
 *   freeShippingThreshold:number|null, defaultRegion:string,
 *   lowStockThreshold:number, maxQtyPerLine:number,
 *   allowGuestCheckout:boolean, allowGuestReviews:boolean, supportEmail:string}}
 */
export function getSettings() {
  ensureReadySync();
  let row = null;
  try {
    row = T(TABLES.settings).find(ROW_ID);
  } catch {
    row = null;
  }
  // eslint-disable-next-line no-unused-vars
  const { id, createdAt, updatedAt, ...rest } = { ...DEFAULT_SETTINGS, ...(row || {}) };
  return rest;
}

/**
 * Validate and persist a partial settings update. Unknown keys are ignored.
 * Emits `settings:changed` and `cart:changed` (totals may depend on settings).
 * @param {object} patch
 * @returns {object} the updated settings
 * @throws {ServiceError} on invalid values (err.details.field names the field)
 */
export function updateSettings(patch) {
  if (!patch || typeof patch !== 'object') throw new ServiceError('Invalid settings.', 'invalid');
  ensureReadySync();
  const clean = {};
  for (const [key, value] of Object.entries(patch)) {
    if (Object.prototype.hasOwnProperty.call(VALIDATORS, key)) clean[key] = VALIDATORS[key](value);
  }
  const table = T(TABLES.settings);
  if (table.find(ROW_ID)) table.update(ROW_ID, clean);
  else table.insert({ ...DEFAULT_SETTINGS, ...clean, id: ROW_ID });
  const settings = getSettings();
  emit('settings:changed', settings);
  emit('cart:changed', { reason: 'settings' });
  return settings;
}

/**
 * Restore all settings to their defaults.
 * @returns {object}
 */
export function resetSettings() {
  // eslint-disable-next-line no-unused-vars
  const { id, ...defaults } = DEFAULT_SETTINGS;
  return updateSettings(defaults);
}
