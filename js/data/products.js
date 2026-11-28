/**
 * @file products.js — deterministic fictional catalog generator.
 *
 * `generateProducts(count)` always returns the same catalog for the same
 * count: every random choice flows from `seededRandom(SEED)`. Each leaf
 * category has a profile (product nouns, adjectives, materials, colors, sizes,
 * price/weight ranges, feature phrases and a spec template) so names,
 * descriptions and specs read believably per department.
 */

import { seededRandom } from '../core/utils.js';
import { categories, leafCategories } from './categories.js';
import { brands } from './brands.js';

const SEED = 20261128;
/** Fixed reference date so createdAt values are deterministic. */
const REFERENCE_DATE = Date.UTC(2026, 10, 1, 12, 0, 0);
const DAY = 24 * 3600 * 1000;

/* ------------------------------------------------------------------ */
/* Shared vocab                                                        */
/* ------------------------------------------------------------------ */

const APPAREL_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const SHOE_SIZES = ['6', '7', '8', '9', '10', '11', '12'];
const NEUTRALS = ['Black', 'White', 'Gray', 'Charcoal', 'Silver', 'Graphite'];
const EARTH = ['Sand', 'Olive', 'Rust', 'Natural', 'Brown', 'Sage', 'Cream'];
const BRIGHT = ['Red', 'Coral', 'Mustard', 'Teal', 'Cobalt', 'Lavender', 'Mint', 'Orange'];
const DEEP = ['Navy', 'Forest', 'Burgundy', 'Plum', 'Indigo', 'Emerald'];
const METALS = ['Silver', 'Gold', 'Copper', 'Bronze', 'Graphite', 'Black'];

const GENERIC_TAGS = ['gift idea', 'bestseller', 'new', 'eco', 'limited', 'staff pick', 'online exclusive'];
const IMAGE_LABELS = ['Front view', 'Side view', 'Detail', 'In use', 'Packaging', 'Back view'];
const MODEL_SUFFIXES = ['', '', '', ' II', ' Pro', ' Lite', ' Plus', ' Max', ' Mini', ' 2', ' S', ' X'];
/** Leaf categories where model suffixes ("Pro", "X") read naturally. */
const SUFFIX_CATEGORIES = new Set(['audio', 'computers', 'phones-tablets', 'smart-home', 'cameras', 'small-appliances',
  'fitness', 'cycling', 'power-tools', 'wellness', 'haircare', 'garden']);

/* Tiny random helpers bound per call. */
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const int = (r, a, b) => a + Math.floor(r() * (b - a + 1));
const chance = (r, p) => r() < p;
/** Pick `n` distinct items. */
function sample(r, arr, n) {
  const copy = [...arr];
  const out = [];
  while (copy.length && out.length < n) out.push(copy.splice(Math.floor(r() * copy.length), 1)[0]);
  return out;
}

/* ------------------------------------------------------------------ */
/* Category profiles                                                   */
/* ------------------------------------------------------------------ */

/**
 * @typedef {Object} Profile
 * @property {string[]} nouns
 * @property {string[]} adjs
 * @property {string[]} materials
 * @property {string[]} colors
 * @property {string[]|null} sizes
 * @property {[number, number]} price in dollars
 * @property {[number, number]} weight in grams
 * @property {string[]} tags
 * @property {string[]} features feature phrases ("…with X")
 * @property {(r: () => number, noun: string) => Object} specs
 */

/** @type {Record<string, Profile>} keyed by leaf slug */
const PROFILES = {
  audio: {
    nouns: ['Wireless Headphones', 'Earbuds', 'Bluetooth Speaker', 'Soundbar', 'Turntable', 'Studio Monitors', 'Desktop Speakers', 'DAC Amplifier'],
    adjs: ['Pulse', 'Echo', 'Resonant', 'Studio', 'Aero', 'Nova', 'Vivid', 'Deep Bass'],
    materials: ['Aluminum', 'Matte', 'Walnut', 'Fabric-Wrapped'],
    colors: [...NEUTRALS, 'Navy', 'Sand', 'Sage'],
    sizes: null, price: [25, 450], weight: [40, 4200],
    tags: ['wireless', 'bluetooth', 'noise cancelling', 'hi-fi'],
    features: ['adaptive noise cancellation', 'a balanced, low-distortion driver', 'multipoint Bluetooth pairing', 'fast USB-C charging', 'a companion EQ app', 'a sweat-resistant finish'],
    specs: (r) => ({
      'Driver size': `${pick(r, [6, 10, 12, 40, 50, 65])} mm`,
      'Frequency response': `${pick(r, [10, 20])} Hz – ${pick(r, [20, 22, 40])} kHz`,
      'Battery life': `${int(r, 6, 60)} hours`,
      Connectivity: pick(r, ['Bluetooth 5.3', 'Bluetooth 5.2, 3.5 mm', 'Wi-Fi + Bluetooth', 'Bluetooth 5.3, USB-C audio']),
      'Water resistance': pick(r, ['IPX4', 'IPX5', 'IP67', 'None']),
    }),
  },
  computers: {
    nouns: ['Mechanical Keyboard', 'Wireless Mouse', 'USB-C Hub', 'Laptop Stand', '27" Monitor', 'Webcam', 'Portable SSD', 'Ultrabook Laptop', 'Docking Station'],
    adjs: ['Slim', 'Ergo', 'Precision', 'Compact', 'Pro', 'Silent', 'Tactile', 'Swift'],
    materials: ['Aluminum', 'Low-Profile', 'Backlit', 'Recycled-Plastic'],
    colors: ['Black', 'Silver', 'Graphite', 'White', 'Slate'],
    sizes: null, price: [19, 1600], weight: [60, 2400],
    tags: ['work from home', 'usb-c', 'ergonomic', 'productivity'],
    features: ['plug-and-play setup on all major operating systems', 'hot-swappable switches', 'a tool-free height adjustment', '100 W pass-through charging', 'a low-latency 2.4 GHz receiver', 'a fold-flat travel design'],
    specs: (r) => ({
      Interface: pick(r, ['USB-C', 'USB-C / USB-A', 'Bluetooth + 2.4 GHz', 'Thunderbolt 4']),
      Compatibility: pick(r, ['Windows, macOS, Linux', 'Windows, macOS', 'All USB-C devices']),
      Ports: `${int(r, 1, 9)}`,
      Warranty: `${pick(r, [1, 2, 3])} years`,
      Dimensions: `${int(r, 10, 60)} × ${int(r, 5, 30)} × ${int(r, 1, 8)} cm`,
    }),
  },
  'phones-tablets': {
    nouns: ['Phone Case', 'Wireless Charger', 'Power Bank', 'Tablet Stand', 'Screen Protector', 'Car Mount', 'Charging Cable', 'Stylus Pen'],
    adjs: ['Armor', 'Slim', 'Rapid', 'Magnetic', 'Clear', 'Rugged', 'Travel', 'Dual'],
    materials: ['Silicone', 'Tempered Glass', 'Braided', 'Vegan Leather', 'Aluminum'],
    colors: [...NEUTRALS, 'Navy', 'Rose', 'Mint', 'Coral'],
    sizes: null, price: [9, 129], weight: [15, 420],
    tags: ['magnetic', 'fast charging', 'travel', 'protective'],
    features: ['a raised bezel that protects the screen', '20 W fast charging', 'military-grade drop protection', 'a magnetic snap-on alignment ring', 'pass-through charging', 'an anti-fingerprint coating'],
    specs: (r) => ({
      Output: `${pick(r, [10, 15, 20, 30, 45, 65])} W`,
      Capacity: pick(r, ['—', '5,000 mAh', '10,000 mAh', '20,000 mAh']),
      'Drop rating': `${pick(r, [1.2, 2, 3, 4])} m`,
      'Cable length': `${pick(r, [0.5, 1, 1.5, 2])} m`,
      Compatibility: pick(r, ['Most USB-C phones', 'Qi-enabled devices', 'Tablets 7–13"', 'Universal']),
    }),
  },
  'smart-home': {
    nouns: ['Smart Plug', 'Smart Bulb', 'Video Doorbell', 'Motion Sensor', 'Smart Thermostat', 'Home Hub', 'Indoor Camera', 'Smart Light Strip'],
    adjs: ['Connected', 'Aware', 'Halo', 'Beacon', 'Mesh', 'Ambient', 'Guardian'],
    materials: ['Matte', 'Frosted', 'Compact', 'Matter-Ready'],
    colors: ['White', 'Black', 'Gray', 'Sand'],
    sizes: null, price: [12, 260], weight: [30, 900],
    tags: ['smart home', 'wifi', 'energy saving', 'voice control'],
    features: ['local processing with no subscription required', 'Matter and Thread support', 'scheduling and scenes from the app', 'energy-usage monitoring', 'two-way audio', 'automatic firmware updates'],
    specs: (r) => ({
      Protocol: pick(r, ['Wi-Fi 2.4 GHz', 'Matter over Thread', 'Zigbee', 'Wi-Fi + Bluetooth LE']),
      Power: pick(r, ['Mains', 'Battery (CR2032)', 'USB-C', 'Rechargeable, 6 months']),
      'Max load': `${pick(r, [10, 13, 15])} A`,
      Resolution: pick(r, ['—', '1080p', '2K', '4K']),
      'Voice assistants': pick(r, ['Most major assistants', 'App only', 'Open API']),
    }),
  },
  cameras: {
    nouns: ['Action Camera', 'Compact Camera', 'Mini Drone', 'Travel Tripod', 'Gimbal Stabilizer', 'Camera Sling', 'Ring Light', 'Instant Camera'],
    adjs: ['Horizon', 'Swift', 'Clarity', 'Field', 'Vista', 'Focus', 'Glide'],
    materials: ['Carbon Fiber', 'Weather-Sealed', 'Aluminum', 'Pocket'],
    colors: ['Black', 'Graphite', 'Silver', 'Olive', 'Sand'],
    sizes: null, price: [29, 1200], weight: [90, 1800],
    tags: ['photography', 'travel', 'creator', '4k'],
    features: ['4K/60 video with electronic stabilisation', 'a flip-up selfie screen', 'a quick-release plate', 'obstacle sensing', 'waterproofing to 10 m without a case', 'one-tap social export'],
    specs: (r) => ({
      Sensor: pick(r, ['1/2.3" CMOS', '1" CMOS', 'APS-C', '—']),
      Video: pick(r, ['4K/30', '4K/60', '5.3K/30', '1080p/120', '—']),
      'Max load': `${int(r, 1, 6)} kg`,
      'Battery life': `${int(r, 30, 180)} min`,
      'Flight time': pick(r, ['—', '—', '28 min', '34 min']),
    }),
  },
  cookware: {
    nouns: ['Frying Pan', 'Dutch Oven', 'Saucepan', "Chef's Knife", 'Baking Sheet', 'Stockpot', 'Cutting Board', 'Wok', 'Knife Block Set'],
    adjs: ['Classic', 'Bistro', 'Everyday', 'Heritage', 'Pro', 'Essential', 'Chef'],
    materials: ['Cast Iron', 'Tri-Ply Stainless', 'Carbon Steel', 'Enameled', 'Ceramic Nonstick', 'Acacia', 'Damascus'],
    colors: ['Black', 'Silver', 'Red', 'Navy', 'Cream', 'Sage', 'Copper'],
    sizes: ['20 cm', '24 cm', '28 cm', '32 cm'], price: [18, 380], weight: [300, 6200],
    tags: ['induction ready', 'oven safe', 'dishwasher safe', 'kitchen'],
    features: ['even heat distribution across the base', 'stay-cool riveted handles', 'compatibility with induction hobs', 'oven safety up to 260 °C', 'a PFAS-free cooking surface', 'a full-tang, hand-sharpened blade'],
    specs: (r) => ({
      Capacity: pick(r, ['—', '2 L', '3.5 L', '5 L', '7 L']),
      'Oven safe': `${pick(r, [200, 230, 260, 300])} °C`,
      Hob: pick(r, ['All hobs incl. induction', 'Gas, electric', 'All hobs']),
      'Dishwasher safe': pick(r, ['Yes', 'Hand wash recommended']),
      Warranty: pick(r, ['5 years', '10 years', 'Lifetime']),
    }),
  },
  'small-appliances': {
    nouns: ['Electric Kettle', 'Blender', 'Coffee Maker', 'Toaster', 'Air Fryer', 'Espresso Machine', 'Hand Mixer', 'Rice Cooker', 'Milk Frother'],
    adjs: ['Brew', 'Morning', 'Swift', 'Compact', 'Barista', 'Smart', 'Retro'],
    materials: ['Stainless', 'Glass', 'Matte', 'Brushed'],
    colors: ['Black', 'White', 'Silver', 'Cream', 'Sage', 'Red', 'Sky Blue'],
    sizes: null, price: [24, 640], weight: [600, 7800],
    tags: ['kitchen', 'appliance', 'coffee', 'energy saving'],
    features: ['precise temperature presets', 'a keep-warm function', 'a BPA-free removable jug', 'auto shut-off', 'a 15-bar pump', 'one-touch programs'],
    specs: (r) => ({
      Power: `${pick(r, [600, 900, 1200, 1500, 1800, 2200])} W`,
      Capacity: `${pick(r, [0.5, 1, 1.5, 1.7, 2, 4.5])} L`,
      Voltage: '120 V',
      Programs: `${int(r, 1, 12)}`,
      'Cord length': `${pick(r, [0.8, 1, 1.2])} m`,
    }),
  },
  furniture: {
    nouns: ['Lounge Chair', 'Standing Desk', 'Bookshelf', 'Side Table', 'Coffee Table', 'Bar Stool', 'Storage Bench', 'Floor Mirror', 'Desk Chair'],
    adjs: ['Mid-Century', 'Nordic', 'Loft', 'Modular', 'Curved', 'Minimal', 'Studio'],
    materials: ['Oak', 'Walnut', 'Ash', 'Rattan', 'Powder-Coated Steel', 'Bouclé'],
    colors: ['Natural', 'Walnut', 'Black', 'White', 'Sand', 'Olive', 'Charcoal'],
    sizes: null, price: [69, 1400], weight: [3000, 42000],
    tags: ['furniture', 'solid wood', 'small spaces', 'assembly required'],
    features: ['kiln-dried solid wood construction', 'tool-free assembly in under 20 minutes', 'adjustable levelling feet', 'a water-resistant lacquer', 'a 120 kg load rating', 'sustainably sourced timber'],
    specs: (r) => ({
      Dimensions: `${int(r, 40, 180)} × ${int(r, 35, 80)} × ${int(r, 45, 200)} cm`,
      'Max load': `${int(r, 20, 150)} kg`,
      Assembly: pick(r, ['Required, ~15 min', 'Required, ~45 min', 'Arrives assembled']),
      Finish: pick(r, ['Matte lacquer', 'Natural oil', 'Powder coat', 'Water-based stain']),
      Origin: pick(r, ['Designed in-house', 'Small-batch workshop']),
    }),
  },
  decor: {
    nouns: ['Table Lamp', 'Ceramic Vase', 'Area Rug', 'Wall Art Print', 'Throw Pillow', 'Wall Clock', 'Pendant Light', 'Candle Holder', 'Woven Basket'],
    adjs: ['Dune', 'Arc', 'Terra', 'Haven', 'Calm', 'Ripple', 'Halo', 'Coastal'],
    materials: ['Stoneware', 'Linen', 'Jute', 'Brass', 'Glass', 'Wool', 'Rattan'],
    colors: [...EARTH, 'Black', 'White', 'Terracotta'],
    sizes: null, price: [14, 420], weight: [150, 9000],
    tags: ['decor', 'handmade', 'living room', 'cozy'],
    features: ['a hand-applied reactive glaze', 'a dimmable warm-white glow', 'hand-loomed texture', 'a non-slip backing', 'museum-grade archival inks', 'a removable, washable cover'],
    specs: (r) => ({
      Dimensions: `${int(r, 10, 240)} × ${int(r, 10, 170)} cm`,
      Bulb: pick(r, ['—', 'E26 LED, 8 W (included)', 'Integrated LED']),
      Care: pick(r, ['Wipe clean', 'Spot clean', 'Machine wash cold', 'Professional clean']),
      Origin: pick(r, ['Handmade', 'Artisan made', 'Made in small batches']),
    }),
  },
  bedding: {
    nouns: ['Sheet Set', 'Duvet Cover', 'Down-Alternative Pillow', 'Bath Towel Set', 'Weighted Blanket', 'Quilt', 'Bath Robe', 'Mattress Topper'],
    adjs: ['Cloud', 'Hotel', 'Sateen', 'Breeze', 'Cozy', 'Washed', 'Featherlight'],
    materials: ['Percale Cotton', 'Linen', 'Bamboo Lyocell', 'Turkish Cotton', 'Waffle-Knit', 'Organic Cotton'],
    colors: ['White', 'Cream', 'Sage', 'Gray', 'Navy', 'Blush', 'Sand', 'Charcoal'],
    sizes: ['Twin', 'Full', 'Queen', 'King'], price: [29, 360], weight: [400, 7000],
    tags: ['bedroom', 'organic', 'breathable', 'hotel quality'],
    features: ['a breathable weave that sleeps cool', 'deep pockets that fit mattresses up to 40 cm', 'OEKO-TEX certified fibres', 'pre-washed softness', 'corner ties to keep inserts in place', 'quick-drying loops'],
    specs: (r) => ({
      'Thread count': pick(r, ['—', '300', '400', '600']),
      Weave: pick(r, ['Percale', 'Sateen', 'Waffle', 'Linen plain weave', 'Terry']),
      'Fabric weight': `${int(r, 120, 700)} GSM`,
      Care: 'Machine wash warm, tumble dry low',
      Certification: pick(r, ['OEKO-TEX Standard 100', 'GOTS Organic', '—']),
    }),
  },
  'mens-clothing': {
    nouns: ['Oxford Shirt', 'Crewneck Sweater', 'Chino Pants', 'Rain Jacket', 'Henley', 'Quilted Vest', 'Flannel Shirt', 'Denim Jacket', 'Polo Shirt'],
    adjs: ['Everyday', 'Heritage', 'Relaxed', 'Tailored', 'Weekend', 'Garment-Dyed', 'Classic'],
    materials: ['Merino', 'Organic Cotton', 'Linen', 'Selvedge Denim', 'Recycled Nylon', 'Corduroy'],
    colors: [...DEEP, 'Black', 'White', 'Gray', 'Khaki', 'Olive', 'Sky Blue'],
    sizes: APPAREL_SIZES, price: [24, 260], weight: [180, 1100],
    tags: ['menswear', 'layering', 'organic', 'wardrobe staple'],
    features: ['a modern regular fit', 'reinforced seams', 'corozo buttons', 'a soft brushed interior', 'packable construction', 'pre-shrunk fabric'],
    specs: (r) => ({
      Fit: pick(r, ['Slim', 'Regular', 'Relaxed']),
      Fabric: `${pick(r, [100, 98, 95, 80])}% ${pick(r, ['cotton', 'merino wool', 'linen', 'recycled polyester'])}`,
      Care: pick(r, ['Machine wash cold', 'Hand wash', 'Dry clean only']),
      Origin: pick(r, ['Responsibly made', 'Fair-trade certified factory']),
    }),
  },
  'womens-clothing': {
    nouns: ['Wrap Dress', 'Cardigan', 'Wide-Leg Trousers', 'Trench Coat', 'Silk Blouse', 'Midi Skirt', 'Ribbed Tank', 'Puffer Jacket', 'Jumpsuit'],
    adjs: ['Fluid', 'Effortless', 'Cropped', 'Oversized', 'Pleated', 'Belted', 'Draped'],
    materials: ['Silk', 'Linen', 'Cashmere-Blend', 'Organic Cotton', 'Tencel', 'Recycled Wool'],
    colors: [...EARTH, 'Black', 'Ivory', 'Rose', 'Navy', 'Lilac', 'Emerald'],
    sizes: APPAREL_SIZES, price: [28, 320], weight: [150, 1200],
    tags: ['womenswear', 'layering', 'occasion', 'wardrobe staple'],
    features: ['a flattering adjustable waist', 'hidden side pockets', 'a fully lined body', 'breathable natural fibres', 'a relaxed drape', 'wrinkle-resistant fabric for travel'],
    specs: (r) => ({
      Fit: pick(r, ['True to size', 'Relaxed', 'Oversized', 'Tailored']),
      Length: pick(r, ['Cropped', 'Hip', 'Knee', 'Midi', 'Ankle']),
      Fabric: `${pick(r, [100, 95, 70, 55])}% ${pick(r, ['silk', 'linen', 'organic cotton', 'lyocell', 'wool'])}`,
      Care: pick(r, ['Machine wash cold', 'Hand wash', 'Dry clean only']),
    }),
  },
  shoes: {
    nouns: ['Running Shoes', 'Leather Sneakers', 'Chelsea Boots', 'Loafers', 'Trail Shoes', 'Slides', 'Hiking Boots', 'Canvas High-Tops'],
    adjs: ['Stride', 'Cloud', 'Urban', 'Trail', 'Court', 'Featherweight', 'All-Day'],
    materials: ['Suede', 'Full-Grain Leather', 'Knit', 'Canvas', 'Recycled Mesh'],
    colors: ['Black', 'White', 'Gray', 'Navy', 'Tan', 'Olive', 'Brown', 'Coral'],
    sizes: SHOE_SIZES, price: [39, 280], weight: [400, 1500],
    tags: ['footwear', 'comfort', 'running', 'waterproof'],
    features: ['a responsive foam midsole', 'a grippy rubber outsole', 'a removable cushioned insole', 'a waterproof membrane', 'a Goodyear-welted sole', 'a heel pull tab for easy on and off'],
    specs: (r) => ({
      Drop: `${pick(r, [0, 4, 6, 8, 10])} mm`,
      Upper: pick(r, ['Leather', 'Engineered knit', 'Suede', 'Canvas']),
      Outsole: pick(r, ['Rubber', 'Carbon rubber', 'Vibram-style lug', 'Crepe']),
      Fit: pick(r, ['True to size', 'Runs small, size up', 'Wide fit available']),
    }),
  },
  bags: {
    nouns: ['Backpack', 'Tote Bag', 'Weekender Duffel', 'Carry-On Suitcase', 'Crossbody Bag', 'Laptop Sleeve', 'Belt Bag', 'Packing Cubes'],
    adjs: ['Commuter', 'Voyager', 'Everyday', 'Roll-Top', 'Transit', 'Nomad', 'Expandable'],
    materials: ['Waxed Canvas', 'Ballistic Nylon', 'Leather', 'Recycled Polyester', 'Polycarbonate'],
    colors: ['Black', 'Navy', 'Olive', 'Tan', 'Gray', 'Burgundy', 'Sand'],
    sizes: null, price: [22, 420], weight: [180, 3800],
    tags: ['travel', 'water resistant', 'laptop', 'carry-on'],
    features: ['a padded sleeve for 16" laptops', 'water-resistant fabric', 'lockable YKK zips', 'a luggage pass-through strap', 'smooth 360° spinner wheels', 'hidden anti-theft pockets'],
    specs: (r) => ({
      Volume: `${pick(r, [6, 12, 20, 24, 30, 40, 55])} L`,
      'Laptop fit': pick(r, ['—', 'Up to 14"', 'Up to 16"']),
      Dimensions: `${int(r, 25, 55)} × ${int(r, 15, 40)} × ${int(r, 8, 25)} cm`,
      Closure: pick(r, ['Zip', 'Roll-top', 'Magnetic snap', 'Drawstring']),
    }),
  },
  accessories: {
    nouns: ['Automatic Watch', 'Sunglasses', 'Leather Belt', 'Bifold Wallet', 'Wool Scarf', 'Beanie', 'Cardholder', 'Chronograph Watch'],
    adjs: ['Field', 'Classic', 'Aviator', 'Minimal', 'Heritage', 'Polarized', 'Slim'],
    materials: ['Stainless Steel', 'Full-Grain Leather', 'Acetate', 'Merino', 'Titanium'],
    colors: [...METALS, 'Brown', 'Tan', 'Navy', 'Tortoise'],
    sizes: ['One Size'], price: [18, 690], weight: [20, 220],
    tags: ['accessories', 'gift idea', 'everyday carry'],
    features: ['scratch-resistant sapphire crystal', 'UV400 polarised lenses', 'RFID-blocking lining', 'a hand-stitched edge', '100 m water resistance', 'an interchangeable quick-release strap'],
    specs: (r) => ({
      'Case size': pick(r, ['—', '36 mm', '38 mm', '40 mm', '42 mm']),
      Movement: pick(r, ['—', 'Automatic', 'Quartz', 'Solar quartz']),
      'Water resistance': pick(r, ['—', '50 m', '100 m', '200 m']),
      'Lens category': pick(r, ['—', 'Cat. 2', 'Cat. 3']),
    }),
  },
  fitness: {
    nouns: ['Adjustable Dumbbells', 'Yoga Mat', 'Resistance Bands', 'Kettlebell', 'Foam Roller', 'Jump Rope', 'Pull-Up Bar', 'Fitness Tracker', 'Ab Wheel'],
    adjs: ['Core', 'Flex', 'Power', 'Balance', 'Studio', 'Endurance', 'Grip'],
    materials: ['Cast Iron', 'Natural Rubber', 'Cork', 'TPE', 'Steel'],
    colors: ['Black', 'Gray', 'Teal', 'Coral', 'Lavender', 'Olive', 'Navy'],
    sizes: null, price: [12, 480], weight: [100, 24000],
    tags: ['home gym', 'workout', 'yoga', 'strength'],
    features: ['a non-slip textured grip', 'a quick-dial weight selector', 'colour-coded resistance levels', 'a carry strap', 'heart-rate and sleep tracking', 'an included exercise guide'],
    specs: (r) => ({
      'Weight range': pick(r, ['—', '2–24 kg', '4–32 kg', '8 kg', '12 kg', '16 kg']),
      Thickness: pick(r, ['—', '4 mm', '6 mm', '8 mm']),
      Resistance: pick(r, ['—', '5–50 kg', 'Light to X-heavy']),
      'Max user weight': `${pick(r, [100, 120, 150])} kg`,
    }),
  },
  camping: {
    nouns: ['Backpacking Tent', 'Sleeping Bag', 'Camp Stove', 'Trekking Poles', 'Headlamp', 'Hiking Backpack', 'Camp Chair', 'Water Filter', 'Insulated Bottle'],
    adjs: ['Alpine', 'Basecamp', 'Ultralight', 'Summit', 'Trail', 'Backcountry', 'Ridge'],
    materials: ['Ripstop Nylon', 'Titanium', 'Aluminum', 'Down-Filled', 'Stainless'],
    colors: ['Olive', 'Orange', 'Forest', 'Gray', 'Sand', 'Navy', 'Rust'],
    sizes: null, price: [15, 620], weight: [80, 3200],
    tags: ['camping', 'hiking', 'ultralight', 'outdoor'],
    features: ['a two-minute pitch with colour-coded poles', 'a fully taped waterproof fly', 'a comfort rating down to -5 °C', 'a piezo ignition', 'an adjustable torso length', 'double-wall vacuum insulation'],
    specs: (r) => ({
      'Packed weight': `${pick(r, [0.2, 0.8, 1.1, 1.6, 2.3])} kg`,
      Capacity: pick(r, ['1 person', '2 person', '3 person', '28 L', '45 L', '65 L', '750 ml']),
      'Temperature rating': pick(r, ['—', '-5 °C', '0 °C', '5 °C']),
      'Waterproof rating': pick(r, ['—', '1,500 mm', '3,000 mm', 'IPX4']),
    }),
  },
  cycling: {
    nouns: ['Bike Helmet', 'Bike Light Set', 'U-Lock', 'Saddle Bag', 'Mini Pump', 'Cycling Gloves', 'Bike Computer', 'Bottle Cage', 'Multi-Tool'],
    adjs: ['Velo', 'Aero', 'Commuter', 'Gravel', 'Night Ride', 'Sprint'],
    materials: ['Carbon', 'Alloy', 'Hardened Steel', 'Reflective'],
    colors: ['Black', 'White', 'Red', 'Yellow', 'Navy', 'Gray'],
    sizes: ['S', 'M', 'L'], price: [12, 320], weight: [40, 1600],
    tags: ['cycling', 'commuting', 'safety', 'road'],
    features: ['a MIPS-style rotational impact liner', 'USB-C rechargeable LEDs visible from 500 m', 'a sold-secure lock rating', 'GPS turn-by-turn navigation', 'tool-free mounting', 'reflective accents for night riding'],
    specs: (r) => ({
      Brightness: pick(r, ['—', '400 lm', '800 lm', '1,200 lm']),
      'Security level': pick(r, ['—', 'Silver', 'Gold', 'Diamond']),
      'Max pressure': pick(r, ['—', '100 psi', '120 psi', '160 psi']),
      Certification: pick(r, ['CPSC', 'EN 1078', '—']),
    }),
  },
  'team-sports': {
    nouns: ['Soccer Ball', 'Basketball', 'Volleyball', 'Shin Guards', 'Training Cones', 'Goalkeeper Gloves', 'Agility Ladder', 'Portable Goal'],
    adjs: ['Match', 'Pro Training', 'Street', 'Academy', 'Club', 'Tournament'],
    materials: ['Composite Leather', 'Rubber', 'Thermo-Bonded', 'Latex'],
    colors: ['White', 'Orange', 'Black', 'Yellow', 'Blue', 'Red'],
    sizes: ['Size 3', 'Size 4', 'Size 5'], price: [9, 240], weight: [80, 7000],
    tags: ['team sports', 'training', 'outdoor', 'kids'],
    features: ['thermo-bonded panels for true flight', 'a deep-channel grip', 'all-weather durability', 'a carry bag', 'adjustable straps', 'quick-assembly frames'],
    specs: (r) => ({
      'Official size': pick(r, ['Yes', 'Training']),
      Surface: pick(r, ['Grass', 'Indoor', 'Indoor/Outdoor', 'Turf']),
      Bladder: pick(r, ['Butyl', 'Latex', '—']),
      'Age range': pick(r, ['6+', '8+', '12+', 'Adult']),
    }),
  },
  skincare: {
    nouns: ['Hydrating Serum', 'Gel Cleanser', 'Night Cream', 'Mineral Sunscreen SPF 50', 'Exfoliating Toner', 'Eye Cream', 'Clay Mask', 'Lip Balm', 'Face Oil'],
    adjs: ['Calming', 'Brightening', 'Barrier', 'Daily', 'Renewing', 'Gentle', 'Dewy'],
    materials: ['Niacinamide', 'Hyaluronic', 'Vitamin C', 'Ceramide', 'Green Tea', 'Oat'],
    colors: [], sizes: ['30 ml', '50 ml', '100 ml'], price: [8, 96], weight: [40, 320],
    tags: ['skincare', 'vegan', 'fragrance free', 'cruelty free'],
    features: ['a fragrance-free formula for sensitive skin', 'dermatologist testing', 'a lightweight, fast-absorbing texture', 'airless pump packaging', 'non-comedogenic ingredients', 'a refillable glass bottle'],
    specs: (r) => ({
      'Skin type': pick(r, ['All', 'Dry', 'Oily', 'Combination', 'Sensitive']),
      'Key ingredient': pick(r, ['Niacinamide 10%', 'Hyaluronic acid', 'Vitamin C 15%', 'Ceramides', 'Zinc oxide']),
      'Fragrance free': pick(r, ['Yes', 'Yes', 'No']),
      'Shelf life': `${pick(r, [6, 12, 24])} months after opening`,
    }),
  },
  haircare: {
    nouns: ['Shampoo', 'Conditioner', 'Hair Dryer', 'Styling Cream', 'Hair Mask', 'Straightener', 'Curling Wand', 'Detangling Brush', 'Scalp Serum'],
    adjs: ['Repair', 'Volume', 'Smooth', 'Curl', 'Salon', 'Ionic', 'Nourishing'],
    materials: ['Argan', 'Sea Salt', 'Rice Protein', 'Ceramic', 'Boar Bristle'],
    colors: ['Black', 'White', 'Rose', 'Sage'], sizes: null, price: [9, 290], weight: [60, 900],
    tags: ['haircare', 'sulfate free', 'styling', 'salon'],
    features: ['a sulfate-free cleansing base', 'ionic technology that cuts frizz', 'three heat and two speed settings', 'colour-safe ingredients', 'a ceramic-coated plate', 'heat protection up to 230 °C'],
    specs: (r) => ({
      'Hair type': pick(r, ['All', 'Curly', 'Fine', 'Thick', 'Colour-treated']),
      Volume: pick(r, ['—', '250 ml', '300 ml', '500 ml']),
      Power: pick(r, ['—', '1,600 W', '1,875 W']),
      'Max temperature': pick(r, ['—', '200 °C', '230 °C']),
    }),
  },
  fragrance: {
    nouns: ['Eau de Parfum', 'Cologne', 'Scented Candle', 'Reed Diffuser', 'Body Mist', 'Solid Perfume', 'Room Spray'],
    adjs: ['Cedar', 'Amber', 'Fig', 'Neroli', 'Smoked', 'Velvet', 'Midnight', 'Salt'],
    materials: ['Vetiver', 'Sandalwood', 'Bergamot', 'Oud', 'Jasmine', 'Black Tea'],
    colors: [], sizes: ['10 ml', '50 ml', '100 ml'], price: [14, 210], weight: [80, 900],
    tags: ['fragrance', 'gift idea', 'home fragrance', 'unisex'],
    features: ['a slow-burning soy and coconut wax blend', 'layered top, heart and base notes', 'a refillable glass vessel', 'a long-lasting dry-down', 'phthalate-free fragrance oils', 'a hand-poured cotton wick'],
    specs: (r) => ({
      'Scent family': pick(r, ['Woody', 'Citrus', 'Floral', 'Amber', 'Fresh', 'Gourmand']),
      'Top notes': pick(r, ['Bergamot, pink pepper', 'Grapefruit, mint', 'Fig leaf, cardamom', 'Lemon, sea salt']),
      'Base notes': pick(r, ['Cedar, musk', 'Vanilla, amber', 'Vetiver, oud', 'Sandalwood, tonka']),
      'Burn time': pick(r, ['—', '40 hours', '55 hours', '70 hours']),
    }),
  },
  wellness: {
    nouns: ['Massage Gun', 'Smart Scale', 'Sleep Mask', 'Aroma Diffuser', 'Heating Pad', 'Acupressure Mat', 'Sunrise Alarm Clock', 'Posture Corrector'],
    adjs: ['Restore', 'Calm', 'Recovery', 'Deep Rest', 'Balance', 'Revive'],
    materials: ['Silk', 'Memory Foam', 'Ceramic', 'Glass'],
    colors: ['White', 'Gray', 'Sage', 'Lavender', 'Black', 'Blush'],
    sizes: null, price: [14, 260], weight: [60, 1800],
    tags: ['wellness', 'sleep', 'recovery', 'self care'],
    features: ['five interchangeable heads', 'a whisper-quiet motor', 'app-connected body composition tracking', 'auto shut-off after 30 minutes', 'gradual sunrise simulation', 'a breathable, contoured fit'],
    specs: (r) => ({
      'Battery life': pick(r, ['—', '4 hours', '6 hours', '12 hours']),
      'Speed levels': pick(r, ['—', '3', '5', '20']),
      Metrics: pick(r, ['—', '13 body metrics', 'Weight, BMI']),
      'Auto-off': pick(r, ['Yes', '—']),
    }),
  },
  'board-games': {
    nouns: ['Strategy Board Game', 'Party Game', 'Cooperative Adventure Game', 'Card Game', 'Deck-Building Game', 'Word Game', 'Trivia Game', 'Dice Game'],
    adjs: ['Lantern', 'Harbor', 'Kingdoms of', 'Midnight', 'Starfall', 'Orchard', 'Clockwork', 'Mosaic'],
    materials: ['Deluxe', 'Pocket', 'Family Edition', 'Expansion'],
    colors: [], sizes: null, price: [12, 140], weight: [200, 3200],
    tags: ['game night', 'family', 'strategy', 'party'],
    features: ['a 15-minute teach and endless replayability', 'custom wooden components', 'a solo mode', 'a box insert that keeps setup fast', 'scalable play for two to six', 'gorgeous hand-painted artwork'],
    specs: (r) => {
      const min = int(r, 1, 3);
      return {
        Players: `${min}–${min + int(r, 1, 5)}`,
        'Play time': `${pick(r, [15, 20, 30, 45, 60, 90, 120])} min`,
        Ages: `${pick(r, [6, 8, 10, 12, 14])}+`,
        Complexity: pick(r, ['Light', 'Medium-light', 'Medium', 'Heavy']),
      };
    },
  },
  'building-sets': {
    nouns: ['Building Set', 'Magnetic Tiles', 'Robotics Kit', 'Marble Run', 'Architecture Model Kit', 'Circuit Kit', 'Wooden Blocks'],
    adjs: ['Starship', 'Castle', 'City', 'Engineer', 'Inventor', 'Galaxy', 'Workshop'],
    materials: ['Beechwood', 'Magnetic', 'Modular', 'Snap-Fit'],
    colors: ['Rainbow', 'Natural', 'Pastel', 'Primary'], sizes: null, price: [14, 260], weight: [200, 4200],
    tags: ['stem', 'building', 'creative play', 'kids'],
    features: ['compatibility with other major brick systems', 'step-by-step illustrated instructions', 'a sorting tray', 'coding through a free tablet app', 'non-toxic, BPA-free parts', 'a display-worthy finished model'],
    specs: (r) => ({
      Pieces: `${pick(r, [40, 64, 100, 250, 500, 1200, 2400])}`,
      Ages: `${pick(r, [3, 5, 6, 8, 10, 14])}+`,
      'Build time': `${pick(r, [1, 2, 4, 8, 12])} hours`,
      Batteries: pick(r, ['Not required', '3× AA (not included)', 'Rechargeable']),
    }),
  },
  'outdoor-play': {
    nouns: ['Kite', 'Kick Scooter', 'Water Blaster', 'Ring Toss Game', 'Bubble Machine', 'Slackline', 'Frisbee Set', 'Sand Toy Set', 'Balance Bike'],
    adjs: ['Sky', 'Splash', 'Breeze', 'Backyard', 'Zoom', 'Summer'],
    materials: ['Ripstop', 'Aluminum', 'Recycled-Plastic', 'Wooden'],
    colors: ['Red', 'Blue', 'Yellow', 'Green', 'Orange', 'Teal'],
    sizes: null, price: [9, 190], weight: [90, 6000],
    tags: ['outdoor', 'kids', 'summer', 'active play'],
    features: ['lightweight, easy-fold storage', 'light-up wheels', 'a high-capacity tank', 'an easy-launch design for beginners', 'adjustable handlebar height', 'UV-resistant materials'],
    specs: (r) => ({
      Ages: `${pick(r, [3, 4, 5, 6, 8])}+`,
      'Max rider weight': pick(r, ['—', '50 kg', '80 kg', '100 kg']),
      Range: pick(r, ['—', '8 m', '10 m', '12 m']),
      'Assembly': pick(r, ['None', 'Minimal', 'Required']),
    }),
  },
  puzzles: {
    nouns: ['Jigsaw Puzzle', '3D Wooden Puzzle', 'Brain Teaser Set', 'Puzzle Box', 'Panorama Puzzle', 'Mini Puzzle'],
    adjs: ['Botanical', 'Coastal Village', 'Night Market', 'Retro Map', 'Alpine Lake', 'Library', 'Garden Party'],
    materials: ['Recycled Board', 'Birch', 'Linen-Finish', 'Metal'],
    colors: [], sizes: null, price: [9, 79], weight: [150, 1400],
    tags: ['puzzle', 'family', 'gift idea', 'mindful'],
    features: ['precision-cut, snug-fitting pieces', 'a reference poster', 'a glare-free linen finish', 'a soy-based ink print', 'a challenge rating from one to five', 'a reusable storage bag'],
    specs: (r) => ({
      Pieces: `${pick(r, [100, 300, 500, 1000, 1500, 2000])}`,
      'Finished size': `${pick(r, [40, 50, 68, 98])} × ${pick(r, [30, 38, 48, 68])} cm`,
      Difficulty: pick(r, ['Easy', 'Medium', 'Hard', 'Expert']),
      Ages: `${pick(r, [8, 10, 12, 14])}+`,
    }),
  },
  notebooks: {
    nouns: ['Dotted Notebook', 'Weekly Planner', 'Hardcover Journal', 'Sketchbook', 'Pocket Notebook Set', 'Undated Planner', 'Travel Journal', 'Notepad'],
    adjs: ['Daily', 'Field', 'Lay-Flat', 'Classic', 'Studio', 'Mindful', 'Linen-Bound'],
    materials: ['Recycled-Paper', 'Vegan Leather', 'Cloth', 'Kraft'],
    colors: ['Black', 'Navy', 'Sage', 'Rust', 'Cream', 'Lavender', 'Forest'],
    sizes: ['A6', 'A5', 'B5'], price: [6, 48], weight: [80, 600],
    tags: ['stationery', 'journaling', 'planning', 'fountain pen friendly'],
    features: ['100 gsm fountain-pen-friendly paper', 'a lay-flat stitched binding', 'numbered pages and an index', 'two ribbon markers', 'an expandable back pocket', 'acid-free, bleed-resistant pages'],
    specs: (r) => ({
      Pages: `${pick(r, [96, 160, 192, 240])}`,
      'Paper weight': `${pick(r, [80, 100, 120, 160])} gsm`,
      Ruling: pick(r, ['Dotted', 'Lined', 'Blank', 'Grid']),
      Binding: pick(r, ['Thread-sewn', 'Spiral', 'Lay-flat']),
    }),
  },
  pens: {
    nouns: ['Fountain Pen', 'Gel Pen Set', 'Mechanical Pencil', 'Rollerball Pen', 'Fineliner Set', 'Ink Bottle', 'Highlighter Set', 'Ballpoint Pen'],
    adjs: ['Signature', 'Precision', 'Everyday', 'Classic', 'Studio', 'Pocket'],
    materials: ['Brass', 'Aluminum', 'Resin', 'Wood', 'Recycled-Plastic'],
    colors: ['Black', 'Navy', 'Burgundy', 'Forest', 'Silver', 'Gold', 'Teal'],
    sizes: null, price: [4, 220], weight: [10, 120],
    tags: ['writing', 'stationery', 'gift idea', 'refillable'],
    features: ['a hand-tuned steel nib', 'quick-drying archival ink', 'a balanced, weighted barrel', 'a converter and two cartridges', 'smear-proof, waterproof pigments', 'a retractable, clip-mounted design'],
    specs: (r) => ({
      'Tip size': pick(r, ['EF', 'F', 'M', '0.38 mm', '0.5 mm', '0.7 mm']),
      'Ink colour': pick(r, ['Black', 'Blue-black', 'Assorted']),
      Refillable: pick(r, ['Yes', 'Yes', 'No']),
      Length: `${int(r, 120, 150)} mm`,
    }),
  },
  'art-supplies': {
    nouns: ['Watercolor Set', 'Acrylic Paint Set', 'Brush Set', 'Alcohol Markers', 'Colored Pencils', 'Canvas Panels', 'Gouache Set', 'Pastel Set'],
    adjs: ['Artist', 'Studio', 'Field', 'Professional', 'Student', 'Travel'],
    materials: ['Pigment-Rich', 'Synthetic Sable', 'Cotton', 'Lightfast'],
    colors: [], sizes: ['12 pcs', '24 pcs', '48 pcs'], price: [8, 160], weight: [120, 2400],
    tags: ['art', 'painting', 'creative', 'lightfast'],
    features: ['highly lightfast single pigments', 'a mixing palette lid', 'vegan synthetic bristles', 'dual-tip markers', 'a portable tin', 'blendable, buttery colour laydown'],
    specs: (r) => ({
      Count: `${pick(r, [12, 18, 24, 36, 48, 72])}`,
      Lightfastness: pick(r, ['ASTM I', 'ASTM II', 'Excellent']),
      Medium: pick(r, ['Watercolor', 'Acrylic', 'Gouache', 'Alcohol ink', 'Wax-based']),
      'Non-toxic': 'Yes',
    }),
  },
  'desk-organization': {
    nouns: ['Desk Organizer', 'Monitor Riser', 'Desk Mat', 'Cable Tray', 'Drawer Organizer', 'Letter Tray', 'Pen Cup', 'Headphone Stand'],
    adjs: ['Tidy', 'Modular', 'Studio', 'Minimal', 'Stackable', 'Workspace'],
    materials: ['Felt', 'Cork', 'Bamboo', 'Powder-Coated Steel', 'Walnut', 'Vegan Leather'],
    colors: ['Gray', 'Black', 'Natural', 'White', 'Sage', 'Sand'],
    sizes: null, price: [9, 129], weight: [100, 3200],
    tags: ['desk', 'organization', 'work from home', 'minimal'],
    features: ['a non-slip base', 'hidden cable routing', 'stackable modules', 'a water-repellent surface', 'pre-drilled clamp mounting', 'a soft-touch finish'],
    specs: (r) => ({
      Dimensions: `${int(r, 10, 90)} × ${int(r, 8, 40)} × ${int(r, 1, 15)} cm`,
      Compartments: `${int(r, 1, 8)}`,
      'Max load': pick(r, ['—', '10 kg', '20 kg', '30 kg']),
    }),
  },
  garden: {
    nouns: ['Self-Watering Planter', 'Expandable Hose', 'Bypass Pruners', 'Solar Path Lights', 'Raised Garden Bed', 'Garden Kneeler', 'Watering Can', 'Herb Grow Kit', 'Compost Bin'],
    adjs: ['Balcony', 'Cottage', 'Grow', 'Heritage', 'Patio', 'Urban'],
    materials: ['Galvanized Steel', 'Terracotta', 'Cedar', 'Recycled-Plastic', 'Forged Steel'],
    colors: ['Green', 'Terracotta', 'Black', 'Sand', 'Charcoal', 'Sage'],
    sizes: null, price: [9, 320], weight: [150, 22000],
    tags: ['garden', 'outdoor', 'solar', 'plants'],
    features: ['a built-in water reservoir', 'frost-resistant construction', 'auto dusk-to-dawn sensing', 'ergonomic cushioned handles', 'drainage holes with removable plugs', 'an untreated, food-safe finish'],
    specs: (r) => ({
      Dimensions: `${int(r, 15, 180)} × ${int(r, 15, 90)} cm`,
      Capacity: pick(r, ['—', '5 L', '10 L', '30 m', '120 L']),
      'Weather resistance': pick(r, ['UV stabilised', 'IP65', 'Frost proof', 'Rust resistant']),
      Power: pick(r, ['—', 'Solar', 'None']),
    }),
  },
  'power-tools': {
    nouns: ['Cordless Drill', 'Impact Driver', 'Orbital Sander', 'Circular Saw', 'Jigsaw', 'Rotary Tool', 'Heat Gun', 'Cordless Leaf Blower'],
    adjs: ['Brushless', 'Compact', 'Heavy-Duty', 'Pro', 'Max', 'Torque'],
    materials: ['18V', '20V', '12V', 'Corded'],
    colors: ['Yellow', 'Orange', 'Teal', 'Red', 'Black'],
    sizes: null, price: [39, 420], weight: [800, 4200],
    tags: ['diy', 'cordless', 'workshop', 'battery platform'],
    features: ['a brushless motor for longer runtime', 'a two-speed gearbox', 'an LED work light', 'a keyless chuck', 'variable-speed trigger control', 'compatibility with every battery in the range'],
    specs: (r) => ({
      Voltage: `${pick(r, [12, 18, 20])} V`,
      'Max torque': pick(r, ['—', '45 Nm', '60 Nm', '130 Nm', '180 Nm']),
      'No-load speed': `${pick(r, [1500, 2000, 3200, 5000, 12000])} rpm`,
      'Battery included': pick(r, ['Yes, 2.0 Ah', 'Yes, 4.0 Ah', 'Tool only']),
    }),
  },
  'hand-tools': {
    nouns: ['Screwdriver Set', 'Socket Set', 'Tape Measure', 'Claw Hammer', 'Adjustable Wrench', 'Toolbox', 'Utility Knife', 'Spirit Level', 'Plier Set'],
    adjs: ['Precision', 'Workshop', 'Pro', 'Compact', 'Ratcheting', 'Magnetic'],
    materials: ['Chrome-Vanadium', 'Forged Steel', 'Fiberglass', 'Hickory'],
    colors: ['Red', 'Black', 'Yellow', 'Orange', 'Silver'],
    sizes: null, price: [7, 190], weight: [100, 6800],
    tags: ['diy', 'workshop', 'tools', 'home repair'],
    features: ['heat-treated chrome-vanadium steel', 'a magnetic tip', 'a lifetime replacement guarantee', 'a fitted carry case', 'an anti-vibration grip', 'laser-etched size markings'],
    specs: (r) => ({
      Pieces: pick(r, ['1', '12', '24', '40', '94']),
      Material: pick(r, ['Cr-V steel', 'Forged carbon steel', 'Fiberglass/steel']),
      Length: pick(r, ['—', '5 m', '8 m', '200 mm', '300 mm']),
      Warranty: pick(r, ['Lifetime', '5 years', '10 years']),
    }),
  },
};

/* ------------------------------------------------------------------ */
/* Copy templates                                                      */
/* ------------------------------------------------------------------ */

const OPENERS = [
  (n, b) => `Meet the ${n} from ${b} — designed for the moments you reach for it most.`,
  (n, b) => `${b} rethought the ${n.toLowerCase()} from the ground up.`,
  (n) => `This ${n.toLowerCase()} earns its place through quiet, everyday reliability.`,
  (n, b) => `A modern take on a classic, the ${n} is ${b}'s answer to a crowded shelf.`,
  (n) => `Thoughtfully built and refreshingly simple, the ${n} does exactly what you need.`,
  (n, b) => `Our customers asked, ${b} listened: the ${n} keeps what works and fixes what didn't.`,
];
const MATERIAL_LINES = [
  (m) => `It's made with ${m.toLowerCase()} details that feel substantial in hand.`,
  (m) => `A ${m.toLowerCase()} build keeps it durable without adding bulk.`,
  (m) => `${m} construction gives it a finish that ages gracefully.`,
];
const FEATURE_LINES = [
  (a, b) => `Highlights include ${a} and ${b}.`,
  (a, b) => `You also get ${a}, plus ${b}.`,
  (a, b) => `Expect ${a} — and ${b} as a welcome bonus.`,
];
const CLOSERS = [
  'Backed by our 30-day return policy.',
  'Ships in recyclable, plastic-free packaging.',
  'A dependable pick you will use for years.',
  'Makes a thoughtful gift, too.',
  'Pairs well with the rest of the collection.',
  '',
];

/* ------------------------------------------------------------------ */
/* Generator                                                           */
/* ------------------------------------------------------------------ */

/** Local slugify (data layer stays independent of UI helpers). */
function slugify(s) {
  return s.toLowerCase().replace(/&/g, 'and').replace(/["']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Round a dollar price to a believable cents ending, return cents. */
function priceCents(r, dollars) {
  const whole = Math.max(1, Math.floor(dollars));
  const endings = whole >= 100 ? [0, 0, 99, 95] : [99, 99, 95, 49, 0];
  const end = pick(r, endings);
  // e.g. whole=50, end=99 -> $49.99; end=0 -> $50.00
  return end === 0 || whole === 1 ? whole * 100 : (whole - 1) * 100 + end;
}

/** Log-uniform sample in [a, b] so cheap items are more common. */
function logUniform(r, a, b) {
  return Math.exp(Math.log(a) + r() * (Math.log(b) - Math.log(a)));
}

/** Two-letter code from a slug ('home-kitchen' -> 'HK'). */
function code(slug, len = 3) {
  const parts = slug.split('-');
  const c = parts.length > 1 ? parts.map((p) => p[0]).join('') : slug.slice(0, len);
  return c.toUpperCase().padEnd(len, 'X').slice(0, len);
}

/**
 * Build a product name from profile vocab using one of several patterns.
 * @returns {{ name: string, noun: string, material: string|null }}
 */
function buildName(r, profile, leafSlug) {
  const noun = pick(r, profile.nouns);
  const adj = pick(r, profile.adjs);
  const material = profile.materials.length ? pick(r, profile.materials) : null;
  const suffixRoll = pick(r, MODEL_SUFFIXES);
  const suffix = SUFFIX_CATEGORIES.has(leafSlug) ? suffixRoll : '';
  const pattern = int(r, 0, 3);
  let name;
  if (pattern === 0 || !material) name = `${adj} ${noun}${suffix}`;
  else if (pattern === 1) name = `${material} ${noun}`;
  else if (pattern === 2) name = `${adj} ${material} ${noun}`;
  else name = `${adj} ${noun}${suffix || ' ' + pick(r, ['Series', 'Edition', 'Collection'])}`;
  return { name: name.replace(/\s+/g, ' ').trim(), noun, material };
}

/**
 * Generate the fictional catalog.
 * @param {number} [count=600]
 * @returns {Array<Object>} Product records (see docs/ARCHITECTURE.md).
 */
export function generateProducts(count = 600) {
  const r = seededRandom(SEED);
  const catById = new Map(categories.map((c) => [c.id, c]));
  const brandsByDept = new Map();
  for (const b of brands) {
    for (const d of b.departments) {
      if (!brandsByDept.has(d)) brandsByDept.set(d, []);
      brandsByDept.get(d).push(b);
    }
  }
  const usedSlugs = new Set();
  const out = [];

  for (let i = 0; i < count; i++) {
    // Cycle leaves so every category is populated, shuffled by a random offset.
    const leaf = leafCategories[(i + Math.floor(r() * 3)) % leafCategories.length];
    const profile = PROFILES[leaf.slug];
    const root = catById.get(leaf.parentId);
    const pool = brandsByDept.get(root.id) || brands;
    const brand = pick(r, pool);

    const { name, noun, material } = buildName(r, profile, leaf.slug);
    let slug = slugify(name);
    if (usedSlugs.has(slug)) slug = `${slug}-${slugify(brand.name)}`;
    if (usedSlugs.has(slug)) slug = `${slug}-${i + 1}`;
    usedSlugs.add(slug);

    const num = String(i + 1).padStart(4, '0');
    const price = priceCents(r, logUniform(r, profile.price[0], profile.price[1]));
    const onSale = chance(r, 0.24);
    const compareAtPrice = onSale ? Math.round((price * (1.1 + r() * 0.45)) / 100) * 100 - 1 : null;

    // Ratings skew positive; a few products are unrated.
    const reviewCount = chance(r, 0.06) ? 0 : Math.floor(Math.pow(r(), 2.2) * 900) + 1;
    const rating = reviewCount === 0 ? 0 : Math.round(Math.min(5, 2.8 + Math.pow(r(), 0.6) * 2.25) * 10) / 10;

    const stockRoll = r();
    const stock = stockRoll < 0.06 ? 0 : stockRoll < 0.16 ? int(r, 1, 5) : int(r, 6, 250);

    const colors = profile.colors.length ? sample(r, profile.colors, int(r, 1, Math.min(4, profile.colors.length))) : [];
    const sizes = profile.sizes ? (profile.sizes.length > 3 && chance(r, 0.3) ? profile.sizes.slice(1, -1) : [...profile.sizes]) : [];

    const tags = [...new Set([
      ...sample(r, profile.tags, int(r, 1, 3)),
      ...(chance(r, 0.35) ? [pick(r, GENERIC_TAGS)] : []),
      ...(onSale ? ['sale'] : []),
    ])];

    const [f1, f2] = sample(r, profile.features, 2);
    const description = [
      pick(r, OPENERS)(name, brand.name),
      material ? pick(r, MATERIAL_LINES)(material) : '',
      pick(r, FEATURE_LINES)(f1, f2),
      pick(r, CLOSERS),
    ].filter(Boolean).join(' ');

    const weightGrams = Math.round(logUniform(r, profile.weight[0], profile.weight[1]) / 5) * 5;
    const specs = {
      Brand: brand.name,
      Model: `${code(brand.slug)}-${int(r, 100, 999)}${pick(r, ['', 'A', 'S', 'X'])}`,
      ...profile.specs(r, noun),
      ...(material ? { Material: material } : {}),
      Weight: weightGrams >= 1000 ? `${(weightGrams / 1000).toFixed(1)} kg` : `${weightGrams} g`,
    };
    for (const k of Object.keys(specs)) if (specs[k] === '—') delete specs[k];

    const baseHue = (leaf.hue + int(r, -25, 25) + 360) % 360;
    const imageCount = int(r, 1, 4);
    const images = Array.from({ length: imageCount }, (_, k) => ({
      hue: (baseHue + k * int(r, 18, 40)) % 360,
      label: k === 0 ? `${name}` : IMAGE_LABELS[k] || `View ${k + 1}`,
    }));

    const ageDays = Math.floor(Math.pow(r(), 1.4) * 540);
    const createdAt = new Date(REFERENCE_DATE - ageDays * DAY - int(r, 0, 86399) * 1000).toISOString();

    out.push({
      id: `p_${num}`,
      sku: `SKU-${code(leaf.slug)}-${code(brand.slug, 2)}${num}`,
      name,
      slug,
      brandId: brand.id,
      categoryId: leaf.id,
      price,
      compareAtPrice: compareAtPrice && compareAtPrice > price ? compareAtPrice : null,
      currency: 'USD',
      rating,
      reviewCount,
      stock,
      tags,
      colors,
      sizes,
      description,
      specs,
      images,
      featured: chance(r, 0.07),
      createdAt,
      weightGrams,
      type: noun,
    });
  }
  return out;
}

/** The default 600-product catalog. */
export const products = generateProducts();

export default products;
