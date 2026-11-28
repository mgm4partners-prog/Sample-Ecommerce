/**
 * @file Address book for the current user.
 *
 * Signed-in users: rows in the `addresses` table (`userId` scoped).
 * Guests: kept in storage under `addresses:guest` so guest checkout can still
 * remember the address within this browser.
 *
 * Exactly one address per owner is `isDefault` whenever the book is non-empty:
 * the first address becomes default, and removing the default promotes the
 * most recently added remaining address.
 */

import {
  T, TABLES, ServiceError, ensureReadySync, storage, sessionUserId, userKey, emit
} from './_internal.js';

const MAX_ADDRESSES = 20;
const FIELDS = ['label', 'name', 'line1', 'line2', 'city', 'region', 'postalCode', 'country', 'phone'];

/**
 * Validate and normalise an address.
 * @param {object} a
 * @param {boolean} [partial=false]
 * @returns {object}
 * @throws {ServiceError} 'invalid' with details.errors = {field: message}
 */
export function validateAddress(a, partial = false) {
  const input = a || {};
  const out = {};
  const errors = {};
  for (const f of FIELDS) {
    if (partial && !(f in input)) continue;
    out[f] = String(input[f] ?? '').trim().replace(/\s+/g, ' ');
  }
  const req = (f, label) => {
    if ((!partial || f in input) && !out[f]) errors[f] = `${label} is required.`;
  };
  req('name', 'Full name');
  req('line1', 'Address');
  req('city', 'City');
  req('postalCode', 'Postal code');
  if ('postalCode' in out && out.postalCode && !/^[A-Za-z0-9][A-Za-z0-9 -]{2,9}$/.test(out.postalCode)) {
    errors.postalCode = 'Postal code looks invalid.';
  }
  if ('phone' in out && out.phone && !/^[0-9+()\-.\s]{7,20}$/.test(out.phone)) {
    errors.phone = 'Phone number looks invalid.';
  }
  if ('country' in out && !out.country && !partial) out.country = 'US';
  if ('country' in out) out.country = out.country.toUpperCase().slice(0, 2) || 'US';
  for (const f of FIELDS) {
    if (out[f] && out[f].length > 120) errors[f] = 'Too long.';
  }
  if (Object.keys(errors).length) {
    throw new ServiceError(Object.values(errors)[0], 'invalid', { errors });
  }
  return out;
}

/* ------------------------------------------------------------------------ */
/* Backends                                                                 */
/* ------------------------------------------------------------------------ */

function guestKey() {
  return userKey('addresses', null);
}

function readOwn() {
  const uid = sessionUserId();
  if (uid) {
    ensureReadySync();
    return T(TABLES.addresses).where((r) => r.userId === uid);
  }
  const list = storage.get(guestKey(), []);
  return Array.isArray(list) ? list : [];
}

function writeGuest(list) {
  storage.set(guestKey(), list);
}

function sortBook(list) {
  return list.slice().sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0)
    || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

function changed() {
  emit('addresses:changed', { userId: sessionUserId() });
}

/* ------------------------------------------------------------------------ */
/* Public API                                                               */
/* ------------------------------------------------------------------------ */

/**
 * Addresses of the current user (guest book when signed out), default first.
 * @returns {object[]}
 */
export function listAddresses() {
  return sortBook(readOwn()).map((a) => ({ ...a }));
}

/**
 * Default address or null.
 * @returns {object|null}
 */
export function getDefaultAddress() {
  const list = listAddresses();
  return list.find((a) => a.isDefault) || list[0] || null;
}

/**
 * One address by id (only if owned).
 * @param {string} id
 * @returns {object|null}
 */
export function getAddress(id) {
  return listAddresses().find((a) => a.id === id) || null;
}

/**
 * Add an address. First address (or `a.isDefault`) becomes the default.
 * Exact duplicates are not added twice; the existing one is returned.
 * @param {object} a
 * @returns {object} stored address
 */
export function addAddress(a) {
  const clean = validateAddress(a);
  const list = readOwn();
  if (list.length >= MAX_ADDRESSES) throw new ServiceError(`You can save up to ${MAX_ADDRESSES} addresses.`, 'limit');
  const dup = list.find((x) => FIELDS.every((f) => (x[f] || '') === (clean[f] || '')));
  if (dup) {
    if (a && a.isDefault && !dup.isDefault) return setDefault(dup.id);
    return { ...dup };
  }
  const makeDefault = !list.length || !!(a && a.isDefault);
  const uid = sessionUserId();
  let row;
  if (uid) {
    const t = T(TABLES.addresses);
    if (makeDefault) for (const x of list) if (x.isDefault) t.update(x.id, { isDefault: false });
    row = t.insert({ ...clean, userId: uid, isDefault: makeDefault });
  } else {
    const now = new Date().toISOString();
    row = {
      ...clean,
      id: `addr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      userId: null,
      isDefault: makeDefault,
      createdAt: now,
      updatedAt: now
    };
    writeGuest(list.map((x) => (makeDefault ? { ...x, isDefault: false } : x)).concat(row));
  }
  changed();
  return { ...row };
}

/**
 * Update an address (partial).
 * @param {string} id
 * @param {object} patch
 * @returns {object} updated address
 */
export function updateAddress(id, patch) {
  const list = readOwn();
  const existing = list.find((x) => x.id === id);
  if (!existing) throw new ServiceError('Address not found.', 'not_found');
  const clean = validateAddress(patch, true);
  let updated;
  if (sessionUserId()) {
    updated = T(TABLES.addresses).update(id, clean);
  } else {
    updated = { ...existing, ...clean, updatedAt: new Date().toISOString() };
    writeGuest(list.map((x) => (x.id === id ? updated : x)));
  }
  if (patch && patch.isDefault && !existing.isDefault) return setDefault(id);
  changed();
  return { ...updated };
}

/**
 * Remove an address; promotes another to default if needed.
 * @param {string} id
 * @returns {boolean} whether something was removed
 */
export function removeAddress(id) {
  const list = readOwn();
  const target = list.find((x) => x.id === id);
  if (!target) return false;
  const rest = list.filter((x) => x.id !== id);
  const promote = target.isDefault && rest.length ? sortBook(rest)[0] : null;
  if (sessionUserId()) {
    const t = T(TABLES.addresses);
    t.remove(id);
    if (promote) t.update(promote.id, { isDefault: true });
  } else {
    writeGuest(rest.map((x) => (promote && x.id === promote.id ? { ...x, isDefault: true } : x)));
  }
  changed();
  return true;
}

/**
 * Make an address the default.
 * @param {string} id
 * @returns {object} the new default
 */
export function setDefault(id) {
  const list = readOwn();
  if (!list.some((x) => x.id === id)) throw new ServiceError('Address not found.', 'not_found');
  let result = null;
  if (sessionUserId()) {
    const t = T(TABLES.addresses);
    for (const x of list) {
      const want = x.id === id;
      if (!!x.isDefault !== want) {
        const u = t.update(x.id, { isDefault: want });
        if (want) result = u;
      } else if (want) result = x;
    }
  } else {
    const next = list.map((x) => ({ ...x, isDefault: x.id === id }));
    writeGuest(next);
    result = next.find((x) => x.id === id);
  }
  changed();
  return { ...result };
}

/**
 * One-line formatted address for summaries.
 * @param {object} a
 * @returns {string}
 */
export function formatAddress(a) {
  if (!a) return '';
  return [a.line1, a.line2, [a.city, a.region].filter(Boolean).join(', '), a.postalCode, a.country]
    .filter(Boolean).join(', ');
}
