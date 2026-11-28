# ShopLite — Architecture & Module Contracts

Dependency-free e-commerce web app. Plain HTML + CSS + native ES modules.
No npm, no bundler, no build step. Serve the folder with any static server
(e.g. `python -m http.server 8080`) and open `http://localhost:8080/`.
All data is fictional/generated. Persistence is `localStorage` (mock backend).

## Rules for every module
- ES modules only (`import`/`export`), relative imports with `.js` extension.
- No external libraries, no CDN, no network calls except to local files.
- No real personal data. Demo users/addresses are obviously fake (e.g. "Demo User", "123 Example St").
- 2-space indentation, single quotes, semicolons. JSDoc on exported functions.
- Never use `innerHTML` with unescaped user data — use `h()` or `escapeHtml()`.
- CSS: use the design tokens (CSS custom properties) from `css/base.css`. BEM-ish class names: `.c-<component>`, `.p-<page>`, `.a-<admin>`, `.u-<utility>`.

## Design tokens (defined in css/base.css, light + `[data-theme="dark"]`)
Colors: `--color-bg --color-surface --color-surface-2 --color-text --color-muted --color-border --color-primary --color-primary-hover --color-primary-contrast --color-accent --color-success --color-warning --color-danger --color-info`
Radius: `--radius-sm --radius-md --radius-lg --radius-full`. Spacing (4px scale): `--space-1` … `--space-10`.
Shadows: `--shadow-sm --shadow-md --shadow-lg`. Type: `--font-sans --font-mono --text-xs --text-sm --text-base --text-lg --text-xl --text-2xl --text-3xl`.
Misc: `--transition` (150ms ease), `--container` (1240px), `--header-h` (64px), `--z-header --z-drawer --z-modal --z-toast`.
Utilities (css/utilities.css): `.u-container .u-flex .u-grid .u-stack .u-row .u-between .u-center .u-gap-2/4/6 .u-wrap .u-sr-only .u-muted .u-small .u-bold .u-mt-4 .u-mb-4 .u-hidden .u-card .u-divider .u-text-center .u-truncate`.
Each layer owns its own stylesheet: components -> `css/components.css`, pages -> `css/pages.css`, admin -> `css/admin.css`. index.html links base, utilities, layout, components, pages; admin.html additionally links admin.css.

## Directory layout
```
index.html            storefront shell (loads js/app.js)
admin.html            admin shell (loads js/admin/app.js)
tests.html            browser test runner (loads tests/run.js)
css/                  base.css, layout.css, components.css, pages.css, admin.css, utilities.css
js/core/              framework primitives (written first, stable)
js/data/              seed data (fictional catalog)
js/services/          business logic over the mock DB
js/components/        reusable UI components (return HTMLElement)
js/pages/             storefront routes (return HTMLElement | Promise<HTMLElement>)
js/admin/             admin panel (pages, charts, tables)
tests/                tests for core + services
```

## Core (js/core) — exact exports

### dom.js
- `h(tag, props?, ...children) -> HTMLElement` — props: `class`, `className`, `style` (string|object), `dataset` (object), `on<Event>` handlers (e.g. `onClick`), `attrs`, any other key set as attribute (boolean true -> empty attr, false/null -> omitted). Children: strings, numbers, Nodes, arrays (flattened), null/false ignored.
- `frag(...children) -> DocumentFragment`
- `$(selector, root=document)`, `$$(selector, root=document) -> Element[]`
- `clear(el)`, `mount(target, node)` (clears then appends)
- `escapeHtml(str)`
- `delegate(root, eventName, selector, handler)` -> unsubscribe fn
- `icon(name, size=20) -> SVGElement` names: cart, heart, heartFilled, user, search, menu, close, star, starHalf, starEmpty, chevronLeft, chevronRight, chevronDown, plus, minus, trash, edit, check, filter, grid, list, truck, shield, refresh, tag, eye, logout, home, box, chart, settings, users, bell, sun, moon, info, warning

### events.js
- `class EventBus { on(evt, fn) -> off; once(evt, fn); off(evt, fn); emit(evt, payload) }`
- `bus` — app-wide singleton. Standard events: `cart:changed`, `wishlist:changed`, `auth:changed`, `route:changed`, `toast`, `compare:changed`, `theme:changed`, `orders:changed`, `catalog:changed`.

### store.js
- `class Store { constructor(initial, {persistKey?}) ; get(path?) ; set(path, value) ; update(path, fn) ; subscribe(path|'*', fn) -> unsubscribe ; reset() }` — `path` is dot-notation string.
- `createStore(initial, options) -> Store`

### storage.js
- `storage.get(key, fallback)`, `storage.set(key, value)`, `storage.remove(key)`, `storage.clearAll()` — JSON, namespaced with prefix `shoplite:`, safe in try/catch.

### db.js (mock backend over storage)
- `db.table(name) -> Table` where `Table` has: `all()`, `find(id)`, `where(predicateFn)`, `insert(obj) -> obj (auto id string if missing, createdAt/updatedAt ISO)`, `update(id, patch) -> obj|null`, `remove(id) -> boolean`, `count()`, `clear()`, `seed(rows)` (only if empty), `replaceAll(rows)`.
- `db.reset()` — wipes all tables and re-seeds via registered seeders.
- `db.registerSeeder(tableName, fn)`; `db.ensureSeeded()`.
- `delay(ms=120) -> Promise` simulated latency.

### router.js
- Hash router. `createRouter({ routes, outlet, notFound, beforeEach? })` -> `{ start(), navigate(path), current(), back() }`.
- `routes`: array of `{ path: '/product/:id', view: async (ctx) => HTMLElement, title?: string|fn(ctx) }`.
- `ctx = { params, query, path }`. `query` parsed from `#/catalog?cat=x&page=2`.
- `navigate(path)` sets `location.hash = '#' + path`. `link(path)` helper returns `'#' + path`.
- Emits `route:changed` with `{ path, params, query }`. Scrolls to top on navigation.

### format.js
- `money(cents, currency='USD') -> '$12.34'` (all prices stored as integer cents)
- `number(n)`, `percent(ratio, digits=0)`, `date(iso)`, `dateTime(iso)`, `relativeTime(iso)`, `pluralize(n, word, plural?)`, `truncate(str, n)`, `slugify(str)`, `titleCase(str)`

### validate.js
- `rules`: `required, email, minLength(n), maxLength(n), pattern(re, msg), numeric, min(n), max(n), match(field, msg), postalCode, phone, cardNumber (Luhn), cardExpiry (MM/YY future), cvc`
- `validate(values, schema) -> { valid: boolean, errors: {field: message} }` where `schema = { field: [rule, ...] }`; each rule is `(value, values) -> string|null`.

### utils.js
- `uid(prefix='')`, `debounce(fn, ms)`, `throttle(fn, ms)`, `clamp(n,min,max)`, `range(a,b)`, `groupBy(arr, keyFn)`, `sortBy(arr, keyFn, dir='asc')`, `sum(arr, fn?)`, `deepClone(o)`, `deepEqual(a,b)`, `pick(o, keys)`, `omit(o, keys)`, `seededRandom(seed) -> () => number`, `hashString(str) -> number`, `chunk(arr,n)`, `unique(arr, keyFn?)`, `sleep(ms)`, `qs(obj) -> 'a=1&b=2'`, `parseQs(str) -> obj`.

### theme.js
- `initTheme()`, `toggleTheme()`, `getTheme() -> 'light'|'dark'` — sets `data-theme` on `<html>`, persists.

## Data (js/data) — exports
- `categories.js`: `export const categories = [{ id, slug, name, parentId|null, description, icon }]` (~40, with subcategories)
- `brands.js`: `export const brands = [{ id, name, slug, country, founded, description }]` (~60 fictional brands)
- `products.js`: `export function generateProducts(count=600) -> Product[]` (deterministic via seededRandom) and `export const products = generateProducts()`.
  `Product = { id:'p_0001', sku:'SKU-...', name, slug, brandId, categoryId, price (cents), compareAtPrice|null, currency:'USD', rating (0-5, 1 decimal), reviewCount, stock, tags:[], colors:[], sizes:[], description, specs:{key:value}, images:[{ hue, label }], featured:boolean, createdAt ISO, weightGrams }`
  Images are rendered as generated SVG/gradient placeholders from `hue` — no image files.
- `reviews.js`: `generateReviews(products) -> Review[]` `Review = { id, productId, author (fake handle), rating 1-5, title, body, createdAt, helpful }`
- `coupons.js`: `coupons = [{ code, type:'percent'|'fixed'|'shipping', value, minSubtotal, expiresAt, description, active }]`
- `shipping.js`: `shippingMethods = [{ id, name, priceCents, freeOver|null, etaDays:[min,max] }]`, `taxRates = { default: 0.08, byRegion: {...} }`, `regions` list (fictional/generic: e.g. 'North', 'South', or US state codes only).
- `content.js`: FAQ entries, banners/hero slides, about text, store policies.

## Services (js/services) — exports (all async where noted, using db + delay)
- `catalog.js`: `async listProducts({ q, categoryId, brandIds[], minPrice, maxPrice, minRating, inStock, tags[], colors[], sort:'relevance'|'price-asc'|'price-desc'|'rating'|'newest'|'popular'|'name', page=1, pageSize=24 }) -> { items, total, page, pageSize, pages, facets:{ brands:[{id,name,count}], categories:[...], colors:[...], priceRange:{min,max} } }`; `async getProduct(idOrSlug)`; `async getRelated(productId, n=8)`; `async getFeatured(n)`; `async getNewArrivals(n)`; `async getBestSellers(n)`; `async getOnSale(n)`; `getCategory(id)`, `getCategoryTree()`, `getCategoryPath(id) -> Category[]`, `getBrand(id)`, `listBrands()`, `listCategories()`; `async suggest(q, n=8)`.
- `search.js`: `tokenize(str)`, `buildIndex(products)`, `searchIndex(index, q) -> [{id, score}]` (prefix + fuzzy, Levenshtein ≤1 for words ≥4 chars), `highlight(text, q) -> HTMLElement`.
- `cart.js`: `getCart() -> { items:[{productId, qty, color?, size?, key}], couponCode|null }`, `addToCart(productId, qty=1, options={color,size})`, `updateQty(key, qty)`, `removeFromCart(key)`, `clearCart()`, `applyCoupon(code) -> {ok, message}`, `removeCoupon()`, `async getCartDetails() -> { lines:[{key, product, qty, color, size, lineTotal}], subtotal, discount, shipping, tax, total, itemCount, coupon, shippingMethodId }`, `setShippingMethod(id)`, `cartCount()`. Emits `cart:changed`.
- `pricing.js`: `calcTotals({ lines, coupon, shippingMethod, region }) -> { subtotal, discount, shipping, tax, total }` (pure, cents).
- `auth.js`: `async register({ name, email, password })`, `async login(email, password)`, `logout()`, `currentUser() -> User|null`, `isAdmin()`, `async updateProfile(patch)`, `async changePassword(old, new)`. Passwords hashed with SHA-256 via `crypto.subtle` + salt (demo only). Seeded demo accounts: `demo@example.com / demo1234` (customer) and `admin@example.com / admin1234` (admin). Emits `auth:changed`.
- `addresses.js`: `listAddresses()`, `addAddress(a)`, `updateAddress(id,p)`, `removeAddress(id)`, `setDefault(id)` — per current user.
- `orders.js`: `async placeOrder({ address, shippingMethodId, payment:{ last4, brand } }) -> Order`, `async listOrders(userId?)`, `async getOrder(id)`, `async cancelOrder(id)`, `async updateOrderStatus(id, status)` (admin). Statuses: `pending, paid, processing, shipped, delivered, cancelled, refunded`. `Order = { id, number:'SL-100234', userId, lines:[{productId, name, sku, price, qty, color, size}], totals, address, shippingMethodId, payment:{brand,last4}, status, history:[{status, at, note}], createdAt }`. Decrements inventory. Emits `orders:changed`.
- `wishlist.js`: `getWishlist() -> productId[]`, `toggleWishlist(id) -> boolean`, `isWishlisted(id)`, `clearWishlist()`. Emits `wishlist:changed`.
- `compare.js`: `getCompare()`, `toggleCompare(id)` (max 4), `clearCompare()`. Emits `compare:changed`.
- `reviews.js`: `async listReviews(productId, { sort:'newest'|'highest'|'lowest'|'helpful', page, pageSize })`, `async addReview(productId, {rating,title,body})`, `async markHelpful(reviewId)`, `ratingBreakdown(productId) -> {1..5: count, average, total}`.
- `inventory.js`: `getStock(productId)`, `async adjustStock(productId, delta, reason)`, `lowStock(threshold=5)`, `stockHistory(productId)`.
- `recently.js`: `trackView(productId)`, `getRecentlyViewed(n=8)`.
- `recommendations.js`: `async forProduct(productId, n)`, `async forUser(n)`, `async frequentlyBoughtTogether(productId, n=3)`.
- `analytics.js` (admin): `async salesByDay(days=30) -> [{date, revenue, orders}]`, `async topProducts(n)`, `async revenueByCategory()`, `async kpis() -> { revenue, orders, aov, customers, conversion }`, `async customerStats()`. Seeds fake historical orders for charts if fewer than 50 orders exist.
- `newsletter.js`: `subscribe(email)`, `listSubscribers()`.
- `notifications.js`: `toast(message, type='info'|'success'|'error'|'warning', ms=3000)` (emits `toast` on bus).
- `settings.js`: `getSettings()`, `updateSettings(patch)` — store name, currency, tax rate, free shipping threshold.

## Components (js/components) — each `export function X(props) -> HTMLElement`
`Header`, `Footer`, `ProductCard({product, variant:'grid'|'list'})`, `ProductGrid({products, variant})`, `Rating({value, count?, size?})`, `Price({price, compareAtPrice})`, `ProductImage({product, index=0, size})` (SVG placeholder from hue), `Modal` (`openModal({title, content, actions}) -> {close}`), `ToastHost()` (listens `toast` on bus), `Pagination({page, pages, onChange})`, `Breadcrumbs({items:[{label, href?}]})`, `FilterPanel({facets, value, onChange})`, `SortSelect({value, onChange})`, `QuantityStepper({value, min, max, onChange})`, `Tabs({tabs:[{id,label,content}]})`, `Accordion({items:[{title, content}]})`, `Carousel({slides, interval})`, `SearchBox()` (autocomplete via catalog.suggest), `MiniCart()` (drawer), `EmptyState({icon,title,text,action})`, `Spinner()`, `Skeleton({lines})`, `Badge({text, tone})`, `Button({text, variant, onClick, icon, type})`, `FormField({label, name, type, value, error, options?})`, `Form({schema, fields, onSubmit, submitText})`, `AddressForm({value, onSubmit})`, `ReviewList`, `ReviewForm`, `RatingBreakdown`, `ColorSwatches`, `SizePicker`, `CompareBar()`, `NewsletterForm()`, `CookieBanner()`, `BackToTop()`, `Countdown({to})`, `ImageGallery({product})`, `Stepper({steps, current})`.

## Pages (js/pages) — `export default async function (ctx) -> HTMLElement`
Routes (storefront, in js/app.js):
`/` home, `/catalog` (query: q, cat, brand, min, max, rating, stock, sort, page, view), `/category/:slug`, `/brand/:slug`, `/product/:slug`, `/search` (q), `/cart`, `/checkout` (multi-step: address, shipping, payment, review), `/order/:id/confirmation`, `/login`, `/register`, `/account` (profile), `/account/orders`, `/account/orders/:id`, `/account/addresses`, `/account/settings`, `/wishlist`, `/compare`, `/deals`, `/brands`, `/about`, `/faq`, `/contact`, `/policies/:slug`, 404.

## Admin (js/admin) — `admin.html` + `js/admin/app.js` (own hash router, requires `isAdmin()`)
Routes: `/` dashboard (KPIs + charts), `/products` (table: search/sort/paginate, bulk actions), `/products/new`, `/products/:id` (edit form), `/orders`, `/orders/:id` (status updates, timeline), `/customers`, `/customers/:id`, `/inventory`, `/coupons` (CRUD), `/reviews` (moderation), `/reports` (exports CSV), `/settings`.
`charts.js`: hand-written SVG charts: `lineChart`, `barChart`, `donutChart`, `sparkline`, `areaChart` — `(data, options) -> SVGElement`.
`table.js`: `DataTable({ columns:[{key,label,sortable,render?}], rows, pageSize, searchable, selectable, onRowClick, bulkActions })`.
`csv.js`: `toCsv(rows, columns)`, `downloadCsv(filename, csv)`, `parseCsv(text)`.
