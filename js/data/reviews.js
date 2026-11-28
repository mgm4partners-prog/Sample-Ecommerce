/**
 * @file reviews.js — deterministic fictional product reviews.
 *
 * Authors are invented handles; no real people. Each product receives up to
 * eight seeded reviews whose ratings cluster around the product's rating.
 */

import { seededRandom, hashString } from '../core/utils.js';

const REFERENCE_DATE = Date.UTC(2026, 10, 20, 12, 0, 0);
const DAY = 24 * 3600 * 1000;

const HANDLE_A = ['quiet', 'happy', 'urban', 'sunny', 'curious', 'busy', 'cozy', 'rapid', 'mellow', 'clever', 'lucky', 'brave',
  'tidy', 'wandering', 'frosty', 'golden', 'little', 'midnight', 'silver', 'patient', 'rustic', 'salty', 'spry', 'witty'];
const HANDLE_B = ['fox', 'otter', 'heron', 'maple', 'pixel', 'comet', 'badger', 'fern', 'pebble', 'lark', 'sparrow', 'cedar',
  'river', 'koala', 'panda', 'tiger', 'moth', 'orca', 'falcon', 'lynx', 'tortoise', 'wren', 'yak', 'beetle'];

/** Titles by star rating. */
const TITLES = {
  5: ['Absolutely love it', 'Exceeded my expectations', 'Worth every penny', 'Best purchase this year', 'Five stars, no notes',
    'Exactly what I needed', 'Fantastic quality', 'Buying a second one'],
  4: ['Really good, minor quibbles', 'Great value', 'Very happy overall', 'Solid choice', 'Would recommend', 'Does the job well'],
  3: ['It\'s okay', 'Decent but not perfect', 'Middle of the road', 'Fine for the price', 'Mixed feelings'],
  2: ['Not quite there', 'Disappointed', 'Expected more', 'Has some issues'],
  1: ['Did not work for me', 'Returned it', 'Would not buy again', 'Poor experience'],
};

/** Body sentence fragments by rating; `{t}` is replaced by the product type. */
const OPENERS = {
  5: ['I\'ve been using this {t} daily for a few weeks and it has been flawless.', 'This {t} is beautifully made — you can feel the quality right out of the box.',
    'Bought this {t} as a gift and ended up getting one for myself.', 'Honestly the best {t} I have owned.'],
  4: ['Very solid {t} overall.', 'This {t} does almost everything I wanted.', 'Good {t} for the money.', 'Happy with this {t} after a month of use.'],
  3: ['The {t} is fine, nothing special.', 'Mixed feelings about this {t}.', 'It works, but this {t} has a few rough edges.', 'Average {t}; does what it says.'],
  2: ['I wanted to like this {t} more.', 'The {t} looked great online but felt cheaper in person.', 'This {t} started showing problems after a couple of weeks.'],
  1: ['Unfortunately this {t} did not live up to the description.', 'My {t} arrived with a defect.', 'This {t} just was not for me.'],
};
const DETAILS = {
  pos: ['Setup took about two minutes.', 'The finish is even nicer than the photos.', 'Shipping was quick and the packaging was minimal.',
    'It feels sturdy and well balanced.', 'Customer service answered my question the same day.', 'Colour is true to the pictures.',
    'Lightweight but does not feel flimsy.', 'Instructions were clear and short.'],
  neg: ['Sizing runs a little small.', 'The colour was slightly different from the photos.', 'It is heavier than I expected.',
    'The instructions could be clearer.', 'It took a while to arrive.', 'A bit pricey for what it is.', 'The packaging was excessive.'],
};
const CLOSERS = {
  5: ['Highly recommend.', 'Would buy again in a heartbeat.', 'Ten out of ten.', 'Don\'t hesitate.'],
  4: ['Would recommend with that small caveat.', 'Still a great buy.', 'Four stars from me.'],
  3: ['Might work better for someone else.', 'Wait for a sale.', 'Okay for the price.'],
  2: ['Probably returning it.', 'Hoping a newer version fixes this.', 'Look elsewhere if this matters to you.'],
  1: ['Returned for a refund.', 'Cannot recommend.', 'Glad the return was easy, at least.'],
};

const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

/**
 * Sample a 1–5 rating centred on a product's average.
 * @param {() => number} r
 * @param {number} avg
 * @returns {number}
 */
function sampleRating(r, avg) {
  const target = avg || 4;
  const noise = (r() + r() + r() - 1.5) * 1.6; // approx. normal
  return Math.max(1, Math.min(5, Math.round(target + noise)));
}

/**
 * Generate seeded reviews for a list of products.
 * @param {Array<{id: string, rating: number, reviewCount: number, createdAt: string, type?: string, name: string}>} products
 * @returns {Array<{id: string, productId: string, author: string, rating: number, title: string, body: string, createdAt: string, helpful: number, verified: boolean}>}
 */
export function generateReviews(products) {
  const out = [];
  for (const p of products || []) {
    if (!p || !p.reviewCount) continue;
    const r = seededRandom(hashString(`reviews:${p.id}`));
    const n = Math.min(p.reviewCount, 1 + Math.floor(r() * 8));
    const type = (p.type || String(p.name).split(' ').slice(-1)[0] || 'item').toLowerCase();
    const created = new Date(p.createdAt).getTime() || REFERENCE_DATE - 365 * DAY;
    const span = Math.max(DAY, REFERENCE_DATE - created);
    for (let i = 0; i < n; i++) {
      const rating = sampleRating(r, p.rating);
      const sentences = [pick(r, OPENERS[rating]).replace('{t}', type)];
      sentences.push(pick(r, rating >= 4 ? DETAILS.pos : DETAILS.neg));
      if (r() < 0.5) sentences.push(pick(r, rating >= 3 ? DETAILS.pos : DETAILS.neg));
      if (rating === 4 && r() < 0.6) sentences.push(pick(r, DETAILS.neg));
      sentences.push(pick(r, CLOSERS[rating]));
      out.push({
        id: `r_${p.id.slice(2)}_${i + 1}`,
        productId: p.id,
        author: `${pick(r, HANDLE_A)}_${pick(r, HANDLE_B)}${Math.floor(r() * 99) + 1}`,
        rating,
        title: pick(r, TITLES[rating]),
        body: [...new Set(sentences)].join(' '),
        createdAt: new Date(created + Math.floor(r() * span)).toISOString(),
        helpful: Math.floor(Math.pow(r(), 3) * 60),
        verified: r() < 0.8,
      });
    }
  }
  return out;
}

export default generateReviews;
