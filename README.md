# ShopLite

ShopLite is a complete e-commerce demo store built with **plain HTML, CSS and native ES modules**. It has no dependencies, no npm, no bundler and no build step: clone the repo, serve the folder, and open it in a browser.

It includes a storefront, a checkout flow, customer accounts, an admin panel with hand-drawn SVG charts, and a test suite that runs in the browser and under Node. A mock backend stores everything in `localStorage`.

> All products, brands, people, addresses and orders are **fictional and generated**. Nothing leaves your browser.

---

## Features

**Storefront**
- Catalog of 600 deterministic, generated products across ~40 categories and ~60 fictional brands
- Faceted filtering (category, brand, price, rating, stock, tags, colors), 7 sort orders, pagination, grid/list views
- Full-text search with prefix and typo-tolerant (Levenshtein ≤ 1) matching, plus autocomplete
- Product pages with image gallery placeholders, color and size pickers, specs, reviews, rating breakdown and related products
- Cart drawer and cart page, coupons (percent, fixed, free shipping), shipping methods and regional tax
- Multi-step checkout (address → shipping → payment → review) with Luhn card validation and expiry checks
- Accounts: register and log in, profile, address book, order history, order cancellation
- Wishlist, product comparison (up to 4), recently viewed, recommendations, deals page
- Light and dark themes, responsive layout, keyboard-accessible components

**Admin panel** (`/admin.html`)
- Dashboard with KPIs plus line, bar, donut, area and sparkline charts (hand-written SVG)
- Product CRUD with a sortable, searchable, paginated data table and bulk actions
- Order management with status transitions and a timeline
- Customers, inventory and low-stock alerts, coupon CRUD, review moderation
- CSV report exports and store settings

**Engineering**
- Clear module layers: `core → data → services → components → pages/admin`
- Every price is an integer number of cents, and the pricing engine is a pure function
- A dependency-free test framework with 500+ tests covering core and services

## Screenshots

_Placeholder: add screenshots here._

- Home page (light theme)
- Catalog with filters (dark theme)
- Product detail page
- Checkout: payment step
- Admin dashboard
- Admin orders table

## Getting started

You only need a static file server. ES modules do not load from `file://` URLs, so opening `index.html` directly will not work.

```bash
# Python 3
python -m http.server 8080

# or any other static file server
```

Then open:

| URL | What |
| --- | --- |
| http://localhost:8080/ | Storefront |
| http://localhost:8080/admin.html | Admin panel (sign in as admin) |
| http://localhost:8080/tests.html | Browser test runner (`?grep=cart` to filter) |

### Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Customer | `demo@example.com` | `demo1234` |
| Admin | `admin@example.com` | `admin1234` |

To reset all data, clear the site's `localStorage` (the keys are prefixed `shoplite:`), or use the reset option in the admin settings if it is available.

### Running the tests

In the browser, open `/tests.html`. Results appear on the page with timings and a summary.

Under Node (version 22 or later, no install needed):

```bash
node tests/node-run.mjs              # whole suite
node tests/node-run.mjs coupon       # tests whose name matches "coupon"
node tests/node-run.mjs --file=csv   # only matching test files
```

Under Node, a small shim (`tests/node-shim.js`) provides in-memory `localStorage`, WebCrypto and stub `window` and `document` objects. Tests that need a real DOM, such as the router integration and `highlight()`, are skipped there.

## Folder structure

```
index.html            storefront shell (loads js/app.js)
admin.html            admin shell (loads js/admin/app.js)
tests.html            browser test runner (loads tests/run.js)
css/                  base (design tokens), layout, components, pages, admin, utilities
js/core/              framework primitives: dom, events, store, storage, db, router, format, validate, utils, theme
js/data/              deterministic seed data: products, categories, brands, reviews, coupons, shipping, content
js/services/          business logic over the mock DB: catalog, search, cart, pricing, orders, auth, …
js/components/        reusable UI components (functions returning HTMLElement)
js/pages/             storefront routes
js/admin/             admin app: pages, charts, data table, CSV
tests/                test framework, test files, Node shim and runner
docs/                 ARCHITECTURE.md, CONTRIBUTING.md, CHANGELOG.md
```

## Architecture

The binding module contracts live in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**. In brief:

- **Core** (`js/core`) is a small framework. It provides `h()` for safe DOM creation, an `EventBus` with an app-wide `bus`, a dot-path `Store`, namespaced `storage`, a table-based mock `db` with seeders and simulated latency, a hash router, and formatting and validation helpers.
- **Data** (`js/data`) generates the fictional catalog from a seeded PRNG, so every visitor sees the same 600 products.
- **Services** (`js/services`) hold the business logic: catalog queries with facets, search indexing, cart, pure pricing, orders with inventory changes, auth with salted SHA-256 hashes via `crypto.subtle` (demo only), wishlist, compare and analytics. Services communicate state changes over the bus (`cart:changed`, `orders:changed`, …).
- **Components** (`js/components`) are plain functions that return `HTMLElement`s. **Pages** are async route views. The **admin** app has its own router and is gated by `isAdmin()`.
- Styling uses CSS custom-property design tokens with light and dark themes and BEM-like prefixes (`.c-`, `.p-`, `.a-`, `.u-`).

## Data and privacy

- All catalog data, brands, reviews, users and orders are **fictional**. They are generated deterministically or entered by you.
- Everything is stored **only in your browser's `localStorage`** under the `shoplite:` prefix. No network requests are made except for the app's own static files.
- Passwords are hashed with SHA-256 and a salt **for demonstration only**. This is not a secure authentication system, and you should not reuse real passwords.
- Payment forms only check the card number's format (the Luhn checksum). Only the card brand and last 4 digits are kept, and no card data is sent anywhere. **Do not enter real card numbers.**

## Browser support

ShopLite works in current versions of Chrome, Edge, Firefox and Safari (roughly 2022 and newer). It relies on:

- native ES modules and dynamic `import()`
- optional chaining and nullish coalescing
- CSS custom properties, grid and `:focus-visible`
- `crypto.subtle` (available on `localhost` and HTTPS)

Internet Explorer is not supported.

## Contributing

See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) for code style and workflow, and [docs/CHANGELOG.md](docs/CHANGELOG.md) for release notes.

## License

[MIT](LICENSE) © ShopLite contributors
