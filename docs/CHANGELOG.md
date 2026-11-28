# Changelog

All notable changes to ShopLite are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-11-28

### Added
- Core framework (`js/core`): `h()` DOM builder, `EventBus`, dot-path `Store`, namespaced `storage`, a `db` mock backend with seeders and simulated latency, a hash router, and format, validate and utils helpers, plus a light/dark theme.
- Deterministic fictional catalog: 600 products, ~40 categories, ~60 brands, reviews, coupons, shipping methods and tax regions.
- Services: catalog with facets and pagination, typo-tolerant search, cart, pure pricing engine, orders with inventory changes and status history, auth (salted SHA-256, demo only), addresses, wishlist, compare, reviews, inventory, recently viewed, recommendations, analytics, newsletter, notifications and settings.
- Storefront: home, catalog, category, brand, product, search, cart, multi-step checkout, order confirmation, account area, wishlist, compare, deals, brands, about, FAQ, contact, policies and 404 pages.
- Admin panel: dashboard with hand-written SVG charts, plus products, orders, customers, inventory, coupons, review moderation, CSV reports and settings.
- Test suite: a dependency-free framework (`tests/framework.js`), more than 500 tests for core, data, services and admin CSV, a browser runner (`tests.html`) and a Node runner (`node tests/node-run.mjs`).
- Documentation: README, ARCHITECTURE, CONTRIBUTING and this changelog. MIT license.
