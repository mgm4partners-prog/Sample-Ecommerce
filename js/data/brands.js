/**
 * @file brands.js — 64 entirely fictional brands (8 per department).
 * Any resemblance to real companies is coincidental.
 *
 * `departments` lists root category ids the brand sells in; the product
 * generator uses it to pair brands with plausible products.
 */

/**
 * @typedef {Object} Brand
 * @property {string} id
 * @property {string} name
 * @property {string} slug
 * @property {string} country
 * @property {number} founded
 * @property {string} description
 * @property {string[]} departments
 * @property {number} hue
 */

// [name, country, founded, tagline, departments(root slugs)]
const RAW = [
  // Electronics
  ['Voltaro', 'Germany', 2009, 'Precision audio engineered around clarity and long listening sessions.', ['electronics']],
  ['Nimbrix', 'Japan', 2014, 'Compact computing accessories with a minimalist streak.', ['electronics']],
  ['Quellon', 'South Korea', 2011, 'Phone and tablet gear built to survive drops, dust and daily commutes.', ['electronics']],
  ['Hearthwire', 'Canada', 2017, 'Smart-home devices that set up in minutes and respect your privacy.', ['electronics', 'home-kitchen']],
  ['Pixelune', 'Taiwan', 2012, 'Cameras and drones for creators who want to travel light.', ['electronics']],
  ['Sonderbay', 'Denmark', 2005, 'Speakers and headphones with Scandinavian restraint and warm sound.', ['electronics']],
  ['Kestrel Labs', 'United States', 2016, 'Peripherals and power accessories for people who build things.', ['electronics']],
  ['Orvane', 'Netherlands', 2019, 'Energy-efficient smart lighting and sensors.', ['electronics', 'garden-tools']],
  // Home & Kitchen
  ['Copperleaf', 'France', 1998, 'Heavy-gauge cookware inspired by bistro kitchens.', ['home-kitchen']],
  ['Brindle & Oak', 'United Kingdom', 2003, 'Solid-wood furniture made to be handed down.', ['home-kitchen']],
  ['Mistral Home', 'Italy', 2010, 'Countertop appliances with sculptural Italian design.', ['home-kitchen']],
  ['Lumora', 'Sweden', 2013, 'Lighting and decor that soften a room after dark.', ['home-kitchen']],
  ['Softfold', 'Portugal', 2008, 'Long-staple cotton and linen bedding woven in small mills.', ['home-kitchen']],
  ['Kilnworth', 'United States', 2015, 'Stoneware, vases and tabletop pieces glazed by hand.', ['home-kitchen']],
  ['Pebblecrest', 'Australia', 2018, 'Practical kitchen tools with a coastal palette.', ['home-kitchen']],
  ['Arbor Lane', 'Canada', 2001, 'Rugs, throws and cushions for layered, lived-in rooms.', ['home-kitchen']],
  // Fashion
  ['Northwell', 'Scotland', 1994, 'Knitwear and outerwear built for wind and rain.', ['fashion']],
  ['Ravel & Co.', 'France', 2007, 'Everyday tailoring with relaxed, modern proportions.', ['fashion']],
  ['Strider', 'United States', 2012, 'Sneakers and boots that balance cushioning and support.', ['fashion', 'sports-outdoors']],
  ['Tessaline', 'Italy', 2004, 'Dresses and separates in fluid, breathable fabrics.', ['fashion']],
  ['Carryall Supply', 'Japan', 2016, 'Bags and luggage engineered around organisation.', ['fashion']],
  ['Halden Watch Co.', 'Switzerland', 1989, 'Mechanical and quartz watches with legible dials.', ['fashion']],
  ['Juniper Row', 'New Zealand', 2019, 'Organic basics, dyed with low-impact processes.', ['fashion']],
  ['Selvedge Street', 'United States', 2010, 'Denim, chinos and workwear made to fade beautifully.', ['fashion']],
  // Sports & Outdoors
  ['Ridgeline', 'Canada', 1997, 'Tents, packs and sleeping systems for alpine trips.', ['sports-outdoors']],
  ['Pulsefit', 'United States', 2015, 'Home fitness equipment that folds away when you are done.', ['sports-outdoors']],
  ['Velocita', 'Italy', 2006, 'Cycling accessories tested on mountain passes.', ['sports-outdoors']],
  ['Summitry', 'Norway', 2011, 'Lightweight outdoor apparel and trekking gear.', ['sports-outdoors', 'fashion']],
  ['Kickline', 'Brazil', 2009, 'Balls and training gear for football and futsal.', ['sports-outdoors']],
  ['Tidewater Gear', 'Australia', 2014, 'Hydration, coolers and camp-kitchen kit.', ['sports-outdoors']],
  ['Ironbloom', 'Germany', 2018, 'Strength equipment with clever, space-saving design.', ['sports-outdoors']],
  ['Trailmark', 'United States', 2003, 'Navigation, lighting and safety gear for hikers.', ['sports-outdoors']],
  // Beauty & Health
  ['Aveline', 'France', 2012, 'Gentle skincare formulated with botanical extracts.', ['beauty-health']],
  ['Dewmoss', 'South Korea', 2016, 'Lightweight layers of hydration for daily routines.', ['beauty-health']],
  ['Saltara', 'Spain', 2010, 'Mineral-rich hair and body care inspired by the sea.', ['beauty-health']],
  ['Noirelle', 'France', 1999, 'Fragrances built around woods, resins and spice.', ['beauty-health']],
  ['Calmwell', 'Canada', 2017, 'Sleep, recovery and relaxation tools.', ['beauty-health']],
  ['Verdance', 'United Kingdom', 2013, 'Vegan skincare in refillable packaging.', ['beauty-health']],
  ['Glossway', 'United States', 2015, 'Salon-grade styling tools for home use.', ['beauty-health']],
  ['Amberfield', 'Italy', 2008, 'Candles and home fragrance poured in small batches.', ['beauty-health', 'home-kitchen']],
  // Toys & Games
  ['Meeple Forge', 'Germany', 2011, 'Strategy and family board games with gorgeous components.', ['toys-games']],
  ['Brickloom', 'Denmark', 2014, 'Building sets that reward patience and imagination.', ['toys-games']],
  ['Puzzlewick', 'United Kingdom', 2006, 'Jigsaws and brain teasers with illustrated artwork.', ['toys-games']],
  ['Skyhop', 'Australia', 2016, 'Outdoor toys designed for fresh air and big energy.', ['toys-games']],
  ['Tinker Tide', 'Netherlands', 2018, 'STEM kits that turn curiosity into projects.', ['toys-games']],
  ['Gamut Games', 'Canada', 2012, 'Party games built for laughter and loud tables.', ['toys-games']],
  ['Owlet & Oak', 'Sweden', 2009, 'Wooden toys and puzzles finished with plant-based oils.', ['toys-games']],
  ['Quixel Play', 'Japan', 2019, 'Clever, compact games you can take anywhere.', ['toys-games']],
  // Books & Stationery
  ['Inkwell & Quire', 'United Kingdom', 1996, 'Notebooks with fountain-pen-friendly paper.', ['books-stationery']],
  ['Papermint', 'Japan', 2010, 'Planners and stationery with playful, practical layouts.', ['books-stationery']],
  ['Graphite Grove', 'United States', 2013, 'Pencils, pens and refills for daily writers.', ['books-stationery']],
  ['Chroma Atelier', 'France', 2004, 'Pigment-rich paints and artist-grade supplies.', ['books-stationery']],
  ['Deskhaven', 'Germany', 2017, 'Desk organisers in felt, cork and powder-coated steel.', ['books-stationery', 'home-kitchen']],
  ['Margin Notes', 'Canada', 2015, 'Journals and reading accessories for book lovers.', ['books-stationery']],
  ['Nibsmith', 'Italy', 2002, 'Fountain pens with hand-tuned steel and gold nibs.', ['books-stationery']],
  ['Foliofield', 'Netherlands', 2020, 'Recycled-paper notebooks and eco stationery.', ['books-stationery']],
  // Garden & Tools
  ['Greenrook', 'United Kingdom', 2000, 'Garden tools with ash handles and forged heads.', ['garden-tools']],
  ['Torqline', 'United States', 2008, 'Cordless power tools on a shared battery platform.', ['garden-tools']],
  ['Fernway', 'Canada', 2014, 'Planters, watering and propagation kits.', ['garden-tools']],
  ['Boltcraft', 'Germany', 1993, 'Hand tools machined to tight tolerances.', ['garden-tools']],
  ['Sprigwell', 'New Zealand', 2017, 'Compact gardening for balconies and small yards.', ['garden-tools']],
  ['Anvilstone', 'Sweden', 1991, 'Workshop tools and storage for serious DIYers.', ['garden-tools']],
  ['Dewpoint', 'Netherlands', 2012, 'Smart irrigation and outdoor lighting.', ['garden-tools', 'electronics']],
  ['Hollowpine', 'United States', 2019, 'Weather-ready outdoor furniture and garden decor.', ['garden-tools', 'home-kitchen']],
];

/**
 * Local slug helper (data files avoid importing UI helpers).
 * @param {string} s
 * @returns {string}
 */
function slug(s) {
  return s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** @type {Brand[]} */
export const brands = RAW.map(([name, country, founded, tagline, departments], i) => {
  const s = slug(name);
  return {
    id: `b_${s}`,
    name,
    slug: s,
    country,
    founded,
    description: `${tagline} Founded in ${founded}, ${name} is based in ${country}.`,
    tagline,
    departments: departments.map((d) => `c_${d}`),
    hue: (i * 47) % 360,
  };
});

export default brands;
