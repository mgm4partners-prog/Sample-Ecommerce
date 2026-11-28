/**
 * @file Registers the mock-backend seeders for every table owned by the
 * services layer. Importing this module (directly, via any service, or via
 * js/services/index.js) is enough; `db.ensureSeeded()` / `db.reset()` then
 * populate the tables.
 *
 * Seeder compatibility: the contract only says `db.registerSeeder(name, fn)`.
 * To work with either plausible db implementation every seeder here:
 *   1. is synchronous (no reliance on db awaiting async seeders), and
 *   2. returns the rows AND, if called with a Table argument, also calls
 *      `table.seed(rows)` itself. `seed()` only writes when the table is empty,
 *      so a db that *also* seeds the returned rows does not duplicate them.
 *
 * Demo passwords: hashing with `crypto.subtle` is asynchronous, which would
 * force async seeders. Instead the two demo accounts ship with a fixed salt and
 * a SHA-256 hash precomputed with exactly the same scheme auth.js uses at
 * runtime: hex(SHA-256(`${salt}:${password}`)). Login therefore verifies them
 * through the normal crypto.subtle path, no special casing. Passwords:
 *   demo@example.com  / demo1234   (customer)
 *   admin@example.com / admin1234  (admin)
 */

import { db } from '../core/db.js';
import { products } from '../data/products.js';
import { categories } from '../data/categories.js';
import { brands } from '../data/brands.js';
import { generateReviews } from '../data/reviews.js';
import { coupons } from '../data/coupons.js';

/** Default store settings (also used by settings.js as a fallback). */
export const DEFAULT_SETTINGS = Object.freeze({
  id: 'store',
  storeName: 'ShopLite',
  currency: 'USD',
  taxRate: 0.08,
  freeShippingThreshold: 7500,
  defaultRegion: 'default',
  lowStockThreshold: 5,
  allowGuestCheckout: true,
  allowGuestReviews: true,
  supportEmail: 'support@example.com',
  maxQtyPerLine: 10
});

/** Demo accounts with precomputed salted SHA-256 hashes (see file header). */
export const DEMO_USERS = Object.freeze([
  {
    id: 'u_demo',
    name: 'Demo User',
    email: 'demo@example.com',
    role: 'customer',
    salt: 'shoplite-demo-6f1c2a9e4b7d',
    passwordHash: '432189104d5d0ef2614a57d7392c6989dfb54bf3a89492c31ffbb47a202b31ab',
    phone: '555-0100',
    createdAt: '2025-01-15T10:00:00.000Z'
  },
  {
    id: 'u_admin',
    name: 'Admin User',
    email: 'admin@example.com',
    role: 'admin',
    salt: 'shoplite-admin-b47d03e5a91f',
    passwordHash: 'b5488852c28b367d7eb88d54d3c58a0b8a6dcf25e09c3a4e64ca4c98e6a0d6b3',
    phone: '555-0199',
    createdAt: '2024-11-01T09:00:00.000Z'
  }
]);

/** Fake default address for the demo customer (obviously fictional). */
const DEMO_ADDRESSES = [
  {
    id: 'a_demo_home',
    userId: 'u_demo',
    label: 'Home',
    name: 'Demo User',
    line1: '123 Example St',
    line2: 'Apt 4',
    city: 'Sampleville',
    region: 'North',
    postalCode: '12345',
    country: 'US',
    phone: '555-0100',
    isDefault: true
  }
];

/**
 * Wrap a row factory into a seeder compatible with both db styles.
 * @param {() => object[]} build
 * @returns {(table?: object) => object[]}
 */
function seeder(build) {
  return function runSeeder(table) {
    const rows = build();
    if (table && typeof table === 'object' && typeof table.seed === 'function') {
      table.seed(rows);
    }
    return rows;
  };
}

/** Clone plain data so the in-memory module constants are never mutated. */
function cloneRows(rows) {
  return JSON.parse(JSON.stringify(rows || []));
}

db.registerSeeder('products', seeder(() => cloneRows(products)));
db.registerSeeder('categories', seeder(() => cloneRows(categories)));
db.registerSeeder('brands', seeder(() => cloneRows(brands)));
db.registerSeeder('reviews', seeder(() => cloneRows(generateReviews(products))
  .map((r) => ({ status: 'approved', ...r }))));
db.registerSeeder('coupons', seeder(() => cloneRows(coupons).map((c) => ({
  id: c.id || `c_${String(c.code).toLowerCase()}`,
  timesUsed: 0,
  ...c
}))));
db.registerSeeder('users', seeder(() => cloneRows(DEMO_USERS)));
db.registerSeeder('addresses', seeder(() => cloneRows(DEMO_ADDRESSES)));
db.registerSeeder('orders', seeder(() => []));
db.registerSeeder('settings', seeder(() => [{ ...DEFAULT_SETTINGS }]));
