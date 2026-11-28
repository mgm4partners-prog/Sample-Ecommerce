/**
 * @file content.js — static editorial content: hero slides, promo banners,
 * FAQ, about page and store policies. All copy is fictional; ShopLite is a
 * demo store and no real orders, payments or deliveries take place.
 *
 * Links are provided both as `href` (ready for anchors, e.g. '#/deals') and
 * `path` (router path, e.g. '/deals').
 */

export const STORE_NAME = 'ShopLite';
export const SUPPORT_EMAIL = 'support@example.com';
export const SUPPORT_PHONE = '555-0100';

/**
 * Hero carousel slides for the home page.
 * @type {Array<{id: string, eyebrow: string, title: string, subtitle: string, cta: string, href: string, path: string, hue: number, align: 'left'|'center'}>}
 */
export const heroSlides = [
  { id: 'hero-new', eyebrow: 'Just landed', title: 'New season, new essentials',
    subtitle: 'Hundreds of fresh arrivals across home, tech and outdoors — picked for everyday use.',
    cta: 'Shop new arrivals', href: '#/catalog?sort=newest', path: '/catalog?sort=newest', hue: 215, align: 'left' },
  { id: 'hero-deals', eyebrow: 'This week only', title: 'Deals worth unwrapping early',
    subtitle: 'Up to 40% off top-rated picks. New markdowns every Monday.',
    cta: 'See the deals', href: '#/deals', path: '/deals', hue: 12, align: 'left' },
  { id: 'hero-outdoors', eyebrow: 'Sports & Outdoors', title: 'Gear up for the weekend',
    subtitle: 'Ultralight tents, trail shoes and everything for a night under the stars.',
    cta: 'Explore outdoors', href: '#/category/sports-outdoors', path: '/category/sports-outdoors', hue: 140, align: 'left' },
  { id: 'hero-home', eyebrow: 'Home & Kitchen', title: 'Make home your favourite place',
    subtitle: 'Cast-iron classics, linen bedding and lighting that softens the evening.',
    cta: 'Shop home', href: '#/category/home-kitchen', path: '/category/home-kitchen', hue: 28, align: 'left' },
  { id: 'hero-ship', eyebrow: 'Free shipping', title: 'Free delivery over $50',
    subtitle: 'Tracked standard shipping on qualifying orders, plus 30-day easy returns.',
    cta: 'Start shopping', href: '#/catalog', path: '/catalog', hue: 265, align: 'center' },
];

/** Alias for consumers expecting `slides`. */
export const slides = heroSlides;

/**
 * Smaller promotional tiles (home page, category pages).
 * @type {Array<{id: string, title: string, text: string, cta: string, href: string, path: string, hue: number, code?: string}>}
 */
export const banners = [
  { id: 'promo-welcome', title: '10% off your first order', text: 'Use code WELCOME10 at checkout.',
    cta: 'Shop now', href: '#/catalog', path: '/catalog', hue: 200, code: 'WELCOME10' },
  { id: 'promo-freeship', title: 'Free shipping, always over $50', text: 'Or use FREESHIP on orders over $25.',
    cta: 'Learn more', href: '#/policies/shipping', path: '/policies/shipping', hue: 160, code: 'FREESHIP' },
  { id: 'promo-games', title: 'Game night, upgraded', text: 'Strategy, party and co-op games for every table.',
    cta: 'Browse games', href: '#/category/board-games', path: '/category/board-games', hue: 48 },
  { id: 'promo-brands', title: 'Discover our makers', text: '60+ independent brands, one tidy cart.',
    cta: 'All brands', href: '#/brands', path: '/brands', hue: 300 },
];

/** Short announcement strings for the header ticker. */
export const announcements = [
  'Free standard shipping on orders over $50',
  '30-day hassle-free returns',
  'New here? Take 10% off with WELCOME10',
];

/** Store value propositions. */
export const valueProps = [
  { icon: 'truck', title: 'Free shipping', text: 'On orders over $50' },
  { icon: 'refresh', title: '30-day returns', text: 'Change your mind? No problem' },
  { icon: 'shield', title: 'Secure checkout', text: 'Demo only — no real payments' },
  { icon: 'tag', title: 'Weekly deals', text: 'Fresh markdowns every Monday' },
];

/**
 * Frequently asked questions grouped by `category`.
 * @type {Array<{id: string, category: string, question: string, answer: string}>}
 */
export const faq = [
  // Orders
  { id: 'faq-place-order', category: 'Orders', question: 'How do I place an order?',
    answer: 'Add items to your cart, open the cart and select Checkout. You will be asked for a shipping address, a delivery method and payment details, then you can review everything before placing the order.' },
  { id: 'faq-guest', category: 'Orders', question: 'Do I need an account to order?',
    answer: 'Yes. A free account lets you track orders, save addresses and manage your wishlist. You can try the store with the demo account demo@example.com / demo1234.' },
  { id: 'faq-modify', category: 'Orders', question: 'Can I change or cancel my order?',
    answer: 'Orders can be cancelled from Account › Orders while they are still pending, paid or processing. Once an order has shipped it can no longer be cancelled, but you can return it after delivery.' },
  { id: 'faq-confirmation', category: 'Orders', question: 'I did not receive an order confirmation. What now?',
    answer: 'Your confirmation is always available in Account › Orders. Because ShopLite is a demo store, no e-mails are actually sent.' },
  { id: 'faq-order-number', category: 'Orders', question: 'Where can I find my order number?',
    answer: 'Order numbers start with "SL-" and appear on the confirmation page and in your order history.' },
  { id: 'faq-stock', category: 'Orders', question: 'What happens if an item goes out of stock?',
    answer: 'Stock is reserved when you place your order. If an item sells out before you check out, it will be flagged in your cart so you can adjust the quantity.' },
  // Shipping
  { id: 'faq-ship-cost', category: 'Shipping', question: 'How much does shipping cost?',
    answer: 'Standard shipping is $5.99 and free on orders over $50. Express is $14.99 (free over $200), Overnight is $29.99, and Store pickup is always free.' },
  { id: 'faq-ship-time', category: 'Shipping', question: 'How long will delivery take?',
    answer: 'Standard delivery takes 4–7 business days, Express 2–3 business days and Overnight arrives the next business day when ordered before 2 pm.' },
  { id: 'faq-ship-track', category: 'Shipping', question: 'How do I track my package?',
    answer: 'Open Account › Orders and select an order to see its status timeline, from payment through delivery.' },
  { id: 'faq-ship-intl', category: 'Shipping', question: 'Do you ship internationally?',
    answer: 'Not at the moment. The demo store ships to domestic addresses only.' },
  { id: 'faq-ship-split', category: 'Shipping', question: 'Will my items arrive together?',
    answer: 'We try to ship everything in one parcel. Larger items such as furniture may arrive separately.' },
  { id: 'faq-ship-address', category: 'Shipping', question: 'Can I change my delivery address after ordering?',
    answer: 'Contact us before the order ships and we will do our best. Once shipped, the address cannot be changed.' },
  // Returns
  { id: 'faq-return-policy', category: 'Returns', question: 'What is your return policy?',
    answer: 'Most items can be returned within 30 days of delivery in original condition. See our Returns policy for exclusions.' },
  { id: 'faq-return-how', category: 'Returns', question: 'How do I start a return?',
    answer: 'Contact support with your order number and the items you want to return. We will reply with a prepaid return label.' },
  { id: 'faq-refund-time', category: 'Returns', question: 'When will I get my refund?',
    answer: 'Refunds are issued to the original payment method within 5–10 business days after we receive your return.' },
  { id: 'faq-exchange', category: 'Returns', question: 'Can I exchange an item for a different size or colour?',
    answer: 'Yes. Return the original item and place a new order for the size or colour you want — that is the fastest way to secure stock.' },
  { id: 'faq-damaged', category: 'Returns', question: 'My item arrived damaged. What should I do?',
    answer: 'We are sorry! Contact us within 7 days with a photo and we will send a replacement or a full refund, including shipping.' },
  // Payments
  { id: 'faq-pay-methods', category: 'Payments', question: 'Which payment methods do you accept?',
    answer: 'The checkout accepts major card types. This is a demo: no payment is processed and card numbers are never stored — only the brand and last four digits.' },
  { id: 'faq-test-card', category: 'Payments', question: 'Is there a test card I can use?',
    answer: 'Yes — use 4242 4242 4242 4242 with any future expiry date and any three-digit CVC.' },
  { id: 'faq-coupons', category: 'Payments', question: 'How do I use a promo code?',
    answer: 'Enter the code in the "Promo code" box in your cart and select Apply. Only one code can be used per order.' },
  { id: 'faq-tax', category: 'Payments', question: 'How is sales tax calculated?',
    answer: 'Tax is calculated from your shipping region and applied to the order subtotal after discounts.' },
  { id: 'faq-currency', category: 'Payments', question: 'Which currency are prices in?',
    answer: 'All prices are shown in US dollars.' },
  // Account
  { id: 'faq-reset-pw', category: 'Account', question: 'How do I change my password?',
    answer: 'Go to Account › Settings and enter your current and new password.' },
  { id: 'faq-addresses', category: 'Account', question: 'Can I save more than one address?',
    answer: 'Yes. Manage as many addresses as you like under Account › Addresses and choose a default for faster checkout.' },
  { id: 'faq-wishlist', category: 'Account', question: 'How does the wishlist work?',
    answer: 'Tap the heart icon on any product to save it. Your wishlist is stored on this device.' },
  { id: 'faq-data', category: 'Account', question: 'Where is my data stored?',
    answer: 'Everything — account, cart, orders — lives in your browser\'s local storage. Clearing site data resets the store.' },
  // Products
  { id: 'faq-compare', category: 'Products', question: 'Can I compare products?',
    answer: 'Yes. Select "Compare" on up to four products, then open the compare bar to see their specs side by side.' },
  { id: 'faq-reviews', category: 'Products', question: 'Who can write a review?',
    answer: 'Any signed-in customer can review a product. Reviews are moderated before they appear for everyone.' },
  { id: 'faq-warranty', category: 'Products', question: 'Do products come with a warranty?',
    answer: 'Warranty terms vary by brand and are listed in each product\'s specifications.' },
  { id: 'faq-restock', category: 'Products', question: 'Will sold-out items come back?',
    answer: 'Most items are restocked within a few weeks. Add them to your wishlist and check back.' },
  { id: 'faq-real', category: 'Products', question: 'Are these real products?',
    answer: 'No. ShopLite is a demonstration store: every product, brand and review is fictional and generated for the demo.' },
];

/** Alias for consumers expecting `faqs`. */
export const faqs = faq;

/** Distinct FAQ categories in display order. */
export const faqCategories = [...new Set(faq.map((f) => f.category))];

/**
 * About page content.
 */
export const about = {
  title: 'About ShopLite',
  tagline: 'A small store with a big catalog of things we would actually use.',
  intro: 'ShopLite is a fictional shop built to demonstrate a complete storefront with nothing but HTML, CSS and plain JavaScript modules. No frameworks, no build step, no servers — just a browser.',
  sections: [
    { heading: 'Our story', body: 'ShopLite started as a question: how much of a modern online store can run entirely in the browser? The answer turned out to be "almost all of it". Catalog search, carts, checkout, accounts and even an admin dashboard live here, persisted in local storage.' },
    { heading: 'What we sell', body: 'Our catalog spans eight departments and more than 60 independent (and entirely imaginary) brands — from cast-iron cookware and linen bedding to trail shoes, board games and cordless drills.' },
    { heading: 'How we choose', body: 'Every product page lists honest specs, real-looking reviews and transparent pricing. If something is on sale, you will see the original price alongside the discount.' },
    { heading: 'Built for everyone', body: 'The store supports keyboard navigation, screen readers, reduced motion and a dark theme. Accessibility is a feature, not an afterthought.' },
  ],
  values: [
    { icon: 'shield', title: 'Privacy first', text: 'Your data never leaves your browser.' },
    { icon: 'refresh', title: 'Fair returns', text: '30 days to change your mind.' },
    { icon: 'heart', title: 'Made with care', text: 'Small details, done properly.' },
    { icon: 'users', title: 'Community', text: 'Reviews from shoppers like you.' },
  ],
  stats: [
    { label: 'Products', value: '600' },
    { label: 'Brands', value: '64' },
    { label: 'Departments', value: '8' },
    { label: 'Dependencies', value: '0' },
  ],
};

/** Contact page details (all placeholders). */
export const contact = {
  email: SUPPORT_EMAIL,
  phone: SUPPORT_PHONE,
  hours: 'Monday–Friday, 9 am – 5 pm',
  address: ['ShopLite Demo HQ', '123 Example St', 'Sampleville, North 12345'],
  topics: ['Order status', 'Returns & refunds', 'Product question', 'Feedback', 'Other'],
};

/**
 * Store policies, each a list of sections.
 * @type {Array<{slug: string, title: string, updated: string, summary: string, sections: Array<{heading: string, body: string, items?: string[]}>}>}
 */
export const policies = [
  {
    slug: 'shipping',
    title: 'Shipping Policy',
    updated: '2026-09-01',
    summary: 'How and when your order is delivered, and what it costs.',
    sections: [
      { heading: 'Processing time', body: 'Orders placed before 2 pm on a business day are processed the same day. Orders placed later, or on weekends and holidays, are processed the next business day.' },
      { heading: 'Delivery options', body: 'Choose a delivery method at checkout:',
        items: ['Standard — $5.99, 4–7 business days, free over $50', 'Express — $14.99, 2–3 business days, free over $200', 'Overnight — $29.99, next business day', 'Store pickup — free, ready in 1–2 business days'] },
      { heading: 'Tracking', body: 'You can follow every step of your order in Account › Orders. Status updates include paid, processing, shipped and delivered.' },
      { heading: 'Delivery areas', body: 'We currently deliver to domestic addresses only. We do not ship to P.O. boxes for oversized items.' },
      { heading: 'Lost or delayed parcels', body: 'If your parcel has not arrived 5 business days after its estimated delivery date, contact us and we will investigate and, if necessary, send a replacement.' },
    ],
  },
  {
    slug: 'returns',
    title: 'Returns & Refunds',
    updated: '2026-09-01',
    summary: '30-day returns on most items, with refunds to your original payment method.',
    sections: [
      { heading: 'Return window', body: 'You may return most items within 30 days of delivery. Items must be unused, in their original packaging and with all accessories.' },
      { heading: 'Exclusions', body: 'For hygiene and safety reasons some items cannot be returned:',
        items: ['Opened skincare, haircare and fragrance', 'Personalised or made-to-order items', 'Gift cards', 'Items marked "final sale"'] },
      { heading: 'How to return', body: 'Contact support with your order number. We will e-mail a prepaid label; drop the parcel at any carrier location.' },
      { heading: 'Refunds', body: 'Once we receive and inspect your return, refunds are issued to the original payment method within 5–10 business days. Original shipping charges are refunded only for damaged or incorrect items.' },
      { heading: 'Damaged or incorrect items', body: 'Tell us within 7 days of delivery and include a photo. We will cover return shipping and send a replacement or full refund.' },
    ],
  },
  {
    slug: 'privacy',
    title: 'Privacy Policy',
    updated: '2026-09-01',
    summary: 'What data this demo stores, where, and how to remove it.',
    sections: [
      { heading: 'Summary', body: 'ShopLite is a demonstration. All information you enter stays in your own browser\'s local storage and is never sent to a server.' },
      { heading: 'What we store', body: 'The following is stored locally on your device:',
        items: ['Account details (name, e-mail and a salted password hash)', 'Saved addresses', 'Cart, wishlist, compare list and recently viewed items', 'Orders and reviews you create', 'Preferences such as theme and cookie choice'] },
      { heading: 'Payment information', body: 'Full card numbers are never stored. Only the card brand and last four digits are saved with an order for display.' },
      { heading: 'Cookies', body: 'We do not set tracking cookies. The cookie banner records your choice in local storage only.' },
      { heading: 'Your choices', body: 'You can delete all stored data at any time by clearing this site\'s data in your browser settings.' },
    ],
  },
  {
    slug: 'terms',
    title: 'Terms of Service',
    updated: '2026-09-01',
    summary: 'The rules for using this demo store.',
    sections: [
      { heading: 'Demo service', body: 'ShopLite is provided for demonstration and educational purposes. No goods are sold, no payments are taken and no deliveries are made.' },
      { heading: 'Accounts', body: 'You are responsible for the accuracy of the information you enter. Please do not enter real personal or payment information.' },
      { heading: 'Pricing and availability', body: 'Prices, stock levels and promotions are fictional and may change at any time. In the unlikely event of a pricing error we may cancel the affected order.' },
      { heading: 'Content', body: 'Product names, brands, descriptions and reviews are generated and fictional. Any resemblance to real products or companies is coincidental.' },
      { heading: 'Limitation of liability', body: 'The demo is provided "as is" without warranties of any kind.' },
      { heading: 'Changes', body: 'We may update these terms from time to time. The date at the top shows when they were last revised.' },
    ],
  },
];

/**
 * Look up a policy by slug.
 * @param {string} slug
 * @returns {Object|null}
 */
export function getPolicy(slug) {
  return policies.find((p) => p.slug === slug) || null;
}
