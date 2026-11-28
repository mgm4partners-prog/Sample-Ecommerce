# Contributing to ShopLite

Thanks for helping. ShopLite is deliberately simple: no dependencies, no build. Please keep it that way.

## Ground rules

1. **No external libraries, CDNs or network calls.** Only the app's own static files may be fetched.
2. **ES modules only.** Use `import`/`export` with relative paths that include the `.js` extension:
   ```js
   import { money } from '../core/format.js';
   ```
3. **Respect the layers.** `core` → `data` → `services` → `components` → `pages` / `admin`. A lower layer never imports from a higher one. Public exports are defined in [ARCHITECTURE.md](ARCHITECTURE.md). If you change a contract, update that document in the same change.
4. **Fictional data only.** Demo names, emails and addresses must be obviously fake, for example "Demo User", `demo@example.com` or "123 Example St".

## Code style

- 2-space indentation, single quotes, semicolons.
- `const` by default, `let` when reassigning, never `var`.
- Every exported function gets a JSDoc block with `@param` and `@returns`.
- Prices are **integer cents** everywhere. Format them only at the edge, with `money()`.
- Keep functions small and pure where possible. Side effects (storage, bus events) belong in services.
- Services emit the standard bus events (`cart:changed`, `wishlist:changed`, `auth:changed`, `orders:changed`, …) after every mutation.

### Security

- **Never put unescaped user data into `innerHTML`.** Build DOM with `h()` from `js/core/dom.js`, or pass strings through `escapeHtml()`.
- Treat everything read from `localStorage` as untrusted input.
- Store only the brand and last 4 digits of payment cards.

### CSS

- Use the design tokens (`--color-*`, `--space-*`, `--radius-*`, `--text-*`, …) from `css/base.css`. Never hard-code colors, so dark mode keeps working.
- Use BEM-like prefixes: `.c-<component>`, `.p-<page>`, `.a-<admin>`, `.u-<utility>`.
- Each layer owns its stylesheet: components → `css/components.css`, pages → `css/pages.css`, admin → `css/admin.css`.

### Accessibility

- Use semantic elements: `button` for actions, `a` for navigation.
- Every form control has a label. Icon-only buttons have an `aria-label`.
- Interactive components work from the keyboard and show a visible focus style.

## Tests

- Tests live in `tests/*.test.js` and use the built-in framework (`tests/framework.js`):
  ```js
  import { describe, it, expect, beforeEach } from './framework.js';
  ```
- Add each new test file to `TEST_FILES` in `tests/run.js`.
- Tests that touch persisted state reset it in `beforeEach` with `resetData()` from `tests/helpers.js`. It wraps `storage.clearAll()` and re-seeds.
- Mark DOM-only tests with `it.skipIf(!env.hasDom, 'reason')` so the Node run stays green.
- Run the suite before submitting:
  ```bash
  node tests/node-run.mjs
  ```
  Also open `/tests.html` in a browser for the DOM tests.

## Workflow

1. Create a branch from `main`.
2. Keep each change focused. Update `docs/CHANGELOG.md` under **Unreleased**.
3. Make sure the tests pass and the app runs from a plain static server (`python -m http.server 8080`).
4. Open a pull request that describes what changed and how you tested it.
