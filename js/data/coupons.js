/**
 * @file coupons.js — seed promo codes.
 *
 * `value` semantics by type:
 *  - percent:  whole-number percentage off the subtotal (e.g. 10 = 10%)
 *  - fixed:    cents off the subtotal
 *  - shipping: free shipping (value ignored, 0)
 * `minSubtotal` is in cents. `expiresAt` is ISO or null (never expires).
 */

/**
 * @typedef {Object} Coupon
 * @property {string} code
 * @property {'percent'|'fixed'|'shipping'} type
 * @property {number} value
 * @property {number} minSubtotal
 * @property {string|null} expiresAt
 * @property {string} description
 * @property {boolean} active
 */

/** @type {Coupon[]} */
export const coupons = [
  { code: 'WELCOME10', type: 'percent', value: 10, minSubtotal: 0, expiresAt: null,
    description: '10% off your first order.', active: true },
  { code: 'SAVE20', type: 'percent', value: 20, minSubtotal: 15000, expiresAt: '2027-12-31T23:59:59.000Z',
    description: '20% off orders of $150 or more.', active: true },
  { code: 'TAKE15', type: 'fixed', value: 1500, minSubtotal: 7500, expiresAt: '2027-06-30T23:59:59.000Z',
    description: '$15 off orders of $75 or more.', active: true },
  { code: 'BIG50', type: 'fixed', value: 5000, minSubtotal: 40000, expiresAt: '2027-12-31T23:59:59.000Z',
    description: '$50 off orders of $400 or more.', active: true },
  { code: 'FREESHIP', type: 'shipping', value: 0, minSubtotal: 2500, expiresAt: null,
    description: 'Free standard shipping on orders over $25.', active: true },
  { code: 'WEEKEND5', type: 'percent', value: 5, minSubtotal: 0, expiresAt: '2027-03-31T23:59:59.000Z',
    description: 'An extra 5% off — weekend flash code.', active: true },
  { code: 'STUDENT12', type: 'percent', value: 12, minSubtotal: 2000, expiresAt: '2027-09-30T23:59:59.000Z',
    description: '12% off for students on orders over $20.', active: true },
  { code: 'SUMMER25', type: 'percent', value: 25, minSubtotal: 10000, expiresAt: '2025-09-01T00:00:00.000Z',
    description: 'Last summer\'s sale (expired).', active: true },
  { code: 'OLDCODE', type: 'fixed', value: 1000, minSubtotal: 0, expiresAt: null,
    description: 'Retired loyalty code (inactive).', active: false },
];

export default coupons;
