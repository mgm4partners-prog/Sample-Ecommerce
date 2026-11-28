/**
 * @file Authentication against the mock `users` table.
 *
 * Passwords are stored as hex(SHA-256(`${salt}:${password}`)) with a random
 * per-user salt. This is a DEMO scheme (a real backend would use a slow KDF
 * like Argon2/bcrypt server-side). `crypto.subtle` is used when available; in
 * insecure contexts (e.g. plain http on a LAN IP, where `crypto.subtle` is
 * undefined) a small pure-JS SHA-256 fallback produces identical digests.
 *
 * Session = `{ userId }` in storage. Brute-force throttling: after 5 failed
 * attempts for an email, further logins are refused for 30 seconds.
 *
 * Emits `auth:changed` with `{ user, type }` where type is
 * 'login' | 'logout' | 'register' | 'update'. cart.js and wishlist.js listen to
 * merge guest data into the account on login/register.
 */

import {
  T, TABLES, ServiceError, ready, ensureReadySync, emit, storage,
  sessionUserId, setSessionUserId, sessionUserRecord, sanitizeUser,
  normEmail, EMAIL_RE, nowIso
} from './_internal.js';

const MIN_PASSWORD = 8;
const MAX_ATTEMPTS = 5;
const LOCK_MS = 30 * 1000;
const ATTEMPTS_KEY = 'auth:attempts';

/* ------------------------------------------------------------------------ */
/* Hashing                                                                  */
/* ------------------------------------------------------------------------ */

/**
 * Hex SHA-256 of a UTF-8 string.
 * @param {string} text
 * @returns {Promise<string>}
 */
export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (subtle && typeof subtle.digest === 'function') {
    try {
      const buf = await subtle.digest('SHA-256', bytes);
      return toHex(new Uint8Array(buf));
    } catch {
      /* fall through to JS implementation */
    }
  }
  return toHex(sha256Fallback(bytes));
}

function toHex(bytes) {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

/**
 * Pure JS SHA-256 (FIPS 180-4) used only when WebCrypto is unavailable.
 * @param {Uint8Array} msg
 * @returns {Uint8Array} 32-byte digest
 */
function sha256Fallback(msg) {
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]);
  const bitLen = msg.length * 8;
  const padded = new Uint8Array(((msg.length + 9 + 63) >> 6) << 6);
  padded.set(msg);
  padded[msg.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000));
  view.setUint32(padded.length - 4, bitLen >>> 0);

  const W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d;
    H[4] += e; H[5] += f; H[6] += g; H[7] += hh;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) ov.setUint32(i * 4, H[i]);
  return out;
}

/**
 * Random hex salt (16 bytes).
 * @returns {string}
 */
export function makeSalt() {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return toHex(bytes);
}

/**
 * Hash a password with a salt using the app's scheme.
 * @param {string} password
 * @param {string} salt
 * @returns {Promise<string>} hex digest
 */
export function hashPassword(password, salt) {
  return sha256Hex(`${salt}:${password}`);
}

/** Constant-time-ish string compare (avoid early exit). */
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ------------------------------------------------------------------------ */
/* Throttling                                                               */
/* ------------------------------------------------------------------------ */

function attemptsFor(email) {
  const all = storage.get(ATTEMPTS_KEY, {}) || {};
  return all[email] || { count: 0, lockedUntil: 0 };
}

function recordAttempt(email, ok) {
  const all = storage.get(ATTEMPTS_KEY, {}) || {};
  if (ok) {
    delete all[email];
  } else {
    const cur = all[email] || { count: 0, lockedUntil: 0 };
    cur.count += 1;
    if (cur.count >= MAX_ATTEMPTS) {
      cur.lockedUntil = Date.now() + LOCK_MS;
      cur.count = 0;
    }
    all[email] = cur;
  }
  storage.set(ATTEMPTS_KEY, all);
}

/* ------------------------------------------------------------------------ */
/* Lookups                                                                  */
/* ------------------------------------------------------------------------ */

function findByEmail(email) {
  const e = normEmail(email);
  return T(TABLES.users).where((u) => normEmail(u.email) === e)[0] || null;
}

function validatePassword(password) {
  const p = String(password ?? '');
  if (p.length < MIN_PASSWORD) {
    throw new ServiceError(`Password must be at least ${MIN_PASSWORD} characters.`, 'invalid', { field: 'password' });
  }
  if (p.length > 128) throw new ServiceError('Password is too long.', 'invalid', { field: 'password' });
  if (!/[a-zA-Z]/.test(p) || !/\d/.test(p)) {
    throw new ServiceError('Password must contain letters and numbers.', 'invalid', { field: 'password' });
  }
  return p;
}

/* ------------------------------------------------------------------------ */
/* Public API                                                               */
/* ------------------------------------------------------------------------ */

/**
 * Create an account and sign it in.
 * @param {{name:string, email:string, password:string}} input
 * @returns {Promise<object>} sanitized user
 * @throws {ServiceError} 'invalid' (with details.field) or 'conflict'
 */
export async function register({ name, email, password } = {}) {
  await ready();
  const cleanName = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (cleanName.length < 2) throw new ServiceError('Please enter your name.', 'invalid', { field: 'name' });
  if (cleanName.length > 80) throw new ServiceError('Name is too long.', 'invalid', { field: 'name' });
  const e = normEmail(email);
  if (!EMAIL_RE.test(e)) throw new ServiceError('Please enter a valid email address.', 'invalid', { field: 'email' });
  validatePassword(password);
  if (findByEmail(e)) throw new ServiceError('An account with this email already exists.', 'conflict', { field: 'email' });

  const salt = makeSalt();
  const passwordHash = await hashPassword(password, salt);
  // Re-check after the await: another tab could have registered meanwhile.
  if (findByEmail(e)) throw new ServiceError('An account with this email already exists.', 'conflict', { field: 'email' });

  const user = T(TABLES.users).insert({
    name: cleanName,
    email: e,
    role: 'customer',
    salt,
    passwordHash,
    lastLoginAt: nowIso()
  });
  setSessionUserId(user.id);
  const safe = sanitizeUser(user);
  emit('auth:changed', { user: safe, type: 'register' });
  return safe;
}

/**
 * Sign in.
 * @param {string} email
 * @param {string} password
 * @returns {Promise<object>} sanitized user
 * @throws {ServiceError} 'invalid_credentials' | 'locked' | 'disabled'
 */
export async function login(email, password) {
  await ready();
  const e = normEmail(email);
  if (!e || !password) throw new ServiceError('Email and password are required.', 'invalid');

  const att = attemptsFor(e);
  if (att.lockedUntil && att.lockedUntil > Date.now()) {
    const secs = Math.ceil((att.lockedUntil - Date.now()) / 1000);
    throw new ServiceError(`Too many attempts. Try again in ${secs}s.`, 'locked');
  }

  const user = findByEmail(e);
  // Hash even when the user does not exist so timing does not reveal accounts.
  const hash = await hashPassword(String(password), user ? user.salt : 'no-such-user');
  if (!user || !user.passwordHash || !safeEqual(hash, user.passwordHash)) {
    recordAttempt(e, false);
    throw new ServiceError('Invalid email or password.', 'invalid_credentials');
  }
  if (user.disabled) throw new ServiceError('This account has been disabled.', 'disabled');

  recordAttempt(e, true);
  const updated = T(TABLES.users).update(user.id, { lastLoginAt: nowIso() }) || user;
  setSessionUserId(user.id);
  const safe = sanitizeUser(updated);
  emit('auth:changed', { user: safe, type: 'login' });
  return safe;
}

/**
 * Sign out (no-op when already signed out). Emits `auth:changed`.
 */
export function logout() {
  const had = sessionUserId();
  setSessionUserId(null);
  if (had) emit('auth:changed', { user: null, type: 'logout' });
}

/**
 * The signed-in user without secrets, or null. Clears stale sessions whose
 * user no longer exists (e.g. after db.reset()).
 * @returns {object|null}
 */
export function currentUser() {
  const id = sessionUserId();
  if (!id) return null;
  ensureReadySync();
  const u = sessionUserRecord();
  if (!u || u.disabled) {
    setSessionUserId(null);
    return null;
  }
  return sanitizeUser(u);
}

/** @returns {boolean} */
export function isLoggedIn() {
  return currentUser() !== null;
}

/** @returns {boolean} true if the signed-in user is an admin. */
export function isAdmin() {
  const u = currentUser();
  return !!u && u.role === 'admin';
}

/**
 * Throw unless signed in.
 * @returns {object} sanitized user
 */
export function requireUser() {
  const u = currentUser();
  if (!u) throw new ServiceError('Please sign in to continue.', 'unauthenticated');
  return u;
}

/**
 * Throw unless signed in as admin.
 * @returns {object} sanitized user
 */
export function requireAdmin() {
  const u = requireUser();
  if (u.role !== 'admin') throw new ServiceError('Administrator access required.', 'forbidden');
  return u;
}

/**
 * Update profile fields of the current user. Allowed: name, email, phone,
 * marketingOptIn, avatarHue. Email must stay unique.
 * @param {object} patch
 * @returns {Promise<object>} sanitized user
 */
export async function updateProfile(patch = {}) {
  await ready();
  const me = requireUser();
  const clean = {};
  if ('name' in patch) {
    const n = String(patch.name ?? '').trim().replace(/\s+/g, ' ');
    if (n.length < 2 || n.length > 80) throw new ServiceError('Please enter a valid name.', 'invalid', { field: 'name' });
    clean.name = n;
  }
  if ('email' in patch) {
    const e = normEmail(patch.email);
    if (!EMAIL_RE.test(e)) throw new ServiceError('Please enter a valid email address.', 'invalid', { field: 'email' });
    const other = findByEmail(e);
    if (other && other.id !== me.id) throw new ServiceError('That email is already in use.', 'conflict', { field: 'email' });
    clean.email = e;
  }
  if ('phone' in patch) {
    const p = String(patch.phone ?? '').trim();
    if (p && !/^[0-9+()\-.\s]{7,20}$/.test(p)) throw new ServiceError('Please enter a valid phone number.', 'invalid', { field: 'phone' });
    clean.phone = p;
  }
  if ('marketingOptIn' in patch) clean.marketingOptIn = !!patch.marketingOptIn;
  if ('avatarHue' in patch) {
    const hue = Number(patch.avatarHue);
    if (Number.isFinite(hue)) clean.avatarHue = ((Math.round(hue) % 360) + 360) % 360;
  }
  const updated = Object.keys(clean).length ? T(TABLES.users).update(me.id, clean) : sessionUserRecord();
  const safe = sanitizeUser(updated);
  emit('auth:changed', { user: safe, type: 'update' });
  return safe;
}

/**
 * Change password after verifying the old one. Rotates the salt.
 * @param {string} oldPassword
 * @param {string} newPassword
 * @returns {Promise<{ok: true}>}
 */
export async function changePassword(oldPassword, newPassword) {
  await ready();
  const me = requireUser();
  const rec = T(TABLES.users).find(me.id);
  const oldHash = await hashPassword(String(oldPassword ?? ''), rec.salt);
  if (!safeEqual(oldHash, rec.passwordHash)) {
    throw new ServiceError('Current password is incorrect.', 'invalid_credentials', { field: 'oldPassword' });
  }
  validatePassword(newPassword);
  if (oldPassword === newPassword) {
    throw new ServiceError('New password must be different from the current one.', 'invalid', { field: 'newPassword' });
  }
  const salt = makeSalt();
  const passwordHash = await hashPassword(newPassword, salt);
  T(TABLES.users).update(me.id, { salt, passwordHash, passwordChangedAt: nowIso() });
  return { ok: true };
}

/**
 * Admin: list users (sanitized), newest first.
 * @returns {object[]}
 */
export function listUsers() {
  ensureReadySync();
  return T(TABLES.users).all()
    .map(sanitizeUser)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

/**
 * Admin: get one user (sanitized).
 * @param {string} id
 * @returns {object|null}
 */
export function getUser(id) {
  ensureReadySync();
  return sanitizeUser(T(TABLES.users).find(id) || null);
}

/**
 * Admin: change role / disabled flag. An admin cannot demote or disable
 * themselves (prevents locking everyone out).
 * @param {string} id
 * @param {{role?: 'customer'|'admin', disabled?: boolean}} patch
 * @returns {object} sanitized user
 */
export function adminUpdateUser(id, patch = {}) {
  const me = requireAdmin();
  const clean = {};
  if ('role' in patch) {
    if (!['customer', 'admin'].includes(patch.role)) throw new ServiceError('Invalid role.', 'invalid');
    if (id === me.id && patch.role !== 'admin') throw new ServiceError('You cannot remove your own admin role.', 'forbidden');
    clean.role = patch.role;
  }
  if ('disabled' in patch) {
    if (id === me.id && patch.disabled) throw new ServiceError('You cannot disable your own account.', 'forbidden');
    clean.disabled = !!patch.disabled;
  }
  const updated = T(TABLES.users).update(id, clean);
  if (!updated) throw new ServiceError('User not found.', 'not_found');
  return sanitizeUser(updated);
}
