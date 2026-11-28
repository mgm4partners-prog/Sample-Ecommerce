/**
 * @file shipping.js — shipping methods, tax rates and (generic) regions.
 *
 * Regions are deliberately generic ('North', 'South', …) rather than real
 * jurisdictions; tax rates are illustrative only.
 */

/**
 * @typedef {Object} ShippingMethod
 * @property {string} id
 * @property {string} name
 * @property {number} priceCents
 * @property {number|null} freeOver subtotal (cents) at which this method becomes free
 * @property {[number, number]} etaDays min/max business days
 * @property {string} description
 */

/** @type {ShippingMethod[]} */
export const shippingMethods = [
  { id: 'standard', name: 'Standard', priceCents: 599, freeOver: 5000, etaDays: [4, 7],
    description: 'Tracked ground delivery. Free on orders over $50.' },
  { id: 'express', name: 'Express', priceCents: 1499, freeOver: 20000, etaDays: [2, 3],
    description: 'Priority handling and faster delivery. Free over $200.' },
  { id: 'overnight', name: 'Overnight', priceCents: 2999, freeOver: null, etaDays: [1, 1],
    description: 'Order by 2 pm for next-business-day delivery.' },
  { id: 'pickup', name: 'Store pickup', priceCents: 0, freeOver: null, etaDays: [1, 2],
    description: 'Collect from our demo pickup point — always free.' },
];

/** Default shipping method id. */
export const defaultShippingMethodId = 'standard';

/** Generic region codes used in addresses and for tax lookup. */
export const regions = ['North', 'South', 'East', 'West', 'Central', 'Coastal', 'Highlands', 'Islands'];

/** Human-readable descriptions for each region. */
export const regionNames = {
  North: 'North Region',
  South: 'South Region',
  East: 'East Region',
  West: 'West Region',
  Central: 'Central Region',
  Coastal: 'Coastal Region',
  Highlands: 'Highlands Region',
  Islands: 'Islands Region',
};

/** Tax rates as ratios. `default` applies when a region is missing/unknown. */
export const taxRates = {
  default: 0.08,
  byRegion: {
    North: 0.07,
    South: 0.0825,
    East: 0.06625,
    West: 0.0725,
    Central: 0.055,
    Coastal: 0.09,
    Highlands: 0.04,
    Islands: 0,
  },
};

/** Countries offered in address forms (demo store ships domestically). */
export const countries = [{ code: 'US', name: 'United States' }];

/**
 * Format an ETA range like '4–7 business days'.
 * @param {ShippingMethod} method
 * @returns {string}
 */
export function etaLabel(method) {
  if (!method) return '';
  const [a, b] = method.etaDays;
  if (a === b) return `${a} business day${a === 1 ? '' : 's'}`;
  return `${a}–${b} business days`;
}
