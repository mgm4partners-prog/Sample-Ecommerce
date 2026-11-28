/**
 * @file Barrel for the services layer. Importing this module registers the
 * DB seeders (via seed.js) and the cross-service listeners (guest cart /
 * wishlist merge on login).
 *
 * Usage: `import { catalog, cart } from './services/index.js';`
 */

import './seed.js';

export * as catalog from './catalog.js';
export * as search from './search.js';
export * as cart from './cart.js';
export * as pricing from './pricing.js';
export * as auth from './auth.js';
export * as addresses from './addresses.js';
export * as orders from './orders.js';
export * as wishlist from './wishlist.js';
export * as compare from './compare.js';
export * as reviews from './reviews.js';
export * as inventory from './inventory.js';
export * as recently from './recently.js';
export * as recommendations from './recommendations.js';
export * as analytics from './analytics.js';
export * as newsletter from './newsletter.js';
export * as notifications from './notifications.js';
export * as settings from './settings.js';
export { ServiceError } from './_internal.js';
