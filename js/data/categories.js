/**
 * @file categories.js — fictional store taxonomy: 8 departments with
 * subcategories (42 total). Products are assigned to subcategories (leaves).
 *
 * `icon` is a name from the core icon set (js/core/dom.js `icon()`).
 */

/**
 * @typedef {Object} Category
 * @property {string} id
 * @property {string} slug
 * @property {string} name
 * @property {string|null} parentId
 * @property {string} description
 * @property {string} icon
 * @property {number} hue Accent hue used for placeholder art / tiles.
 */

/** Compact definitions: [slug, name, description] per child under each root. */
const TREE = [
  {
    slug: 'electronics', name: 'Electronics', icon: 'chart', hue: 215,
    description: 'Headphones, laptops, smart-home gear and everything that plugs in or charges up.',
    children: [
      ['audio', 'Audio', 'Headphones, earbuds, speakers and turntables tuned for every kind of listener.'],
      ['computers', 'Computers & Accessories', 'Laptops, keyboards, mice, monitors and the cables that tie them together.'],
      ['phones-tablets', 'Phones & Tablets', 'Cases, chargers, stands and power banks for the devices you carry daily.'],
      ['smart-home', 'Smart Home', 'Connected plugs, bulbs, sensors and hubs that make home a little smarter.'],
      ['cameras', 'Cameras & Drones', 'Action cams, compact cameras, tripods and aerial drones for capturing it all.'],
    ],
  },
  {
    slug: 'home-kitchen', name: 'Home & Kitchen', icon: 'home', hue: 28,
    description: 'Cookware, furniture, decor and bedding for comfortable everyday living.',
    children: [
      ['cookware', 'Cookware', 'Pans, pots, knives and bakeware built for real kitchens.'],
      ['small-appliances', 'Small Appliances', 'Kettles, blenders, coffee makers and countertop helpers.'],
      ['furniture', 'Furniture', 'Chairs, desks, shelves and side tables with clean, lasting design.'],
      ['decor', 'Home Decor', 'Lamps, vases, rugs and wall art that give a room its character.'],
      ['bedding', 'Bedding & Bath', 'Sheets, duvets, pillows and towels for better rest and softer mornings.'],
    ],
  },
  {
    slug: 'fashion', name: 'Fashion', icon: 'tag', hue: 330,
    description: 'Clothing, shoes, bags and accessories for every season.',
    children: [
      ['mens-clothing', "Men's Clothing", 'Shirts, jackets, knitwear and trousers in easy, versatile cuts.'],
      ['womens-clothing', "Women's Clothing", 'Dresses, tops, outerwear and layers designed to mix and match.'],
      ['shoes', 'Shoes', 'Sneakers, boots, loafers and sandals for city streets and weekend trails.'],
      ['bags', 'Bags & Luggage', 'Backpacks, totes, duffels and carry-ons that travel well.'],
      ['accessories', 'Watches & Accessories', 'Watches, sunglasses, belts, wallets and finishing touches.'],
    ],
  },
  {
    slug: 'sports-outdoors', name: 'Sports & Outdoors', icon: 'truck', hue: 140,
    description: 'Fitness equipment, camping gear and bikes for getting out and moving.',
    children: [
      ['fitness', 'Fitness', 'Dumbbells, mats, bands and trackers for training at home or in the gym.'],
      ['camping', 'Camping & Hiking', 'Tents, sleeping bags, stoves and packs for nights under the stars.'],
      ['cycling', 'Cycling', 'Helmets, lights, locks and accessories for commuters and road riders.'],
      ['team-sports', 'Team Sports', 'Balls, nets, protective gear and training aids for the whole squad.'],
    ],
  },
  {
    slug: 'beauty-health', name: 'Beauty & Health', icon: 'heart', hue: 350,
    description: 'Skincare, haircare, fragrance and wellness essentials.',
    children: [
      ['skincare', 'Skincare', 'Cleansers, serums, moisturizers and sun care for every skin type.'],
      ['haircare', 'Haircare', 'Shampoos, conditioners, styling tools and treatments.'],
      ['fragrance', 'Fragrance', 'Eau de parfum, colognes, candles and diffusers with layered notes.'],
      ['wellness', 'Wellness', 'Massagers, sleep aids, scales and everyday self-care tools.'],
    ],
  },
  {
    slug: 'toys-games', name: 'Toys & Games', icon: 'star', hue: 48,
    description: 'Board games, building sets and play for all ages.',
    children: [
      ['board-games', 'Board Games', 'Strategy, party and family games for game night.'],
      ['building-sets', 'Building Sets', 'Construction kits, magnetic tiles and STEM builders.'],
      ['outdoor-play', 'Outdoor Play', 'Kites, scooters, water toys and backyard games.'],
      ['puzzles', 'Puzzles', 'Jigsaws, brain teasers and 3D puzzles from easy to fiendish.'],
    ],
  },
  {
    slug: 'books-stationery', name: 'Books & Stationery', icon: 'edit', hue: 260,
    description: 'Notebooks, pens, art supplies and desk organisation.',
    children: [
      ['notebooks', 'Notebooks & Journals', 'Dotted, lined and blank notebooks, planners and journals.'],
      ['pens', 'Pens & Writing', 'Fountain pens, gel pens, pencils and refills.'],
      ['art-supplies', 'Art Supplies', 'Paints, brushes, sketchbooks and markers for makers.'],
      ['desk-organization', 'Desk Organization', 'Trays, organisers, desk mats and storage.'],
    ],
  },
  {
    slug: 'garden-tools', name: 'Garden & Tools', icon: 'settings', hue: 95,
    description: 'Garden essentials and tools for every fix-it project.',
    children: [
      ['garden', 'Garden', 'Planters, hoses, pruners and outdoor lighting.'],
      ['power-tools', 'Power Tools', 'Drills, drivers, sanders and saws with dependable batteries.'],
      ['hand-tools', 'Hand Tools', 'Screwdriver sets, wrenches, tape measures and toolboxes.'],
    ],
  },
];

/** Icon per subcategory (falls back to the parent icon). */
const CHILD_ICONS = {
  audio: 'bell', computers: 'chart', 'phones-tablets': 'box', 'smart-home': 'home', cameras: 'eye',
  cookware: 'box', 'small-appliances': 'settings', furniture: 'home', decor: 'sun', bedding: 'moon',
  'mens-clothing': 'user', 'womens-clothing': 'user', shoes: 'tag', bags: 'box', accessories: 'star',
  fitness: 'heart', camping: 'sun', cycling: 'refresh', 'team-sports': 'users',
  skincare: 'shield', haircare: 'refresh', fragrance: 'sun', wellness: 'heart',
  'board-games': 'grid', 'building-sets': 'box', 'outdoor-play': 'sun', puzzles: 'grid',
  notebooks: 'list', pens: 'edit', 'art-supplies': 'edit', 'desk-organization': 'grid',
  garden: 'sun', 'power-tools': 'settings', 'hand-tools': 'settings',
};

/** @type {Category[]} */
export const categories = TREE.flatMap((root, rootIndex) => {
  const rootId = `c_${root.slug}`;
  const parent = {
    id: rootId,
    slug: root.slug,
    name: root.name,
    parentId: null,
    description: root.description,
    icon: root.icon,
    hue: root.hue,
    position: rootIndex,
  };
  const kids = root.children.map(([slug, name, description], i) => ({
    id: `c_${slug}`,
    slug,
    name,
    parentId: rootId,
    description,
    icon: CHILD_ICONS[slug] || root.icon,
    hue: (root.hue + (i - 2) * 9 + 360) % 360,
    position: i,
  }));
  return [parent, ...kids];
});

/** Top-level departments only. */
export const rootCategories = categories.filter((c) => c.parentId === null);

/** Leaf categories (those that hold products). */
export const leafCategories = categories.filter((c) => c.parentId !== null);

export default categories;
