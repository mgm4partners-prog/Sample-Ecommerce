/**
 * Test entry point. Imports every test file (each registers its suites at
 * import time), then runs them.
 *
 * Files are imported dynamically and independently: if one fails to load
 * (syntax error, missing module under test) it is reported as a failing
 * "Load <file>" suite and the rest of the suite still runs.
 *
 * Browser: tests.html loads this module, which auto-runs. `?grep=cart`
 * filters tests by full name.
 * Node: tests/node-run.mjs installs the shim, then calls runAll().
 */
import { run, reportLoadError, env } from './framework.js';

/** All test files, in run order (pure core first, services last). */
export const TEST_FILES = [
  './core.utils.test.js',
  './core.format.test.js',
  './core.validate.test.js',
  './core.events.test.js',
  './core.store.test.js',
  './core.db.test.js',
  './core.router.test.js',
  './data.products.test.js',
  './services.pricing.test.js',
  './services.search.test.js',
  './services.catalog.test.js',
  './services.cart.test.js',
  './services.orders.test.js',
  './services.wishlist-compare.test.js',
  './admin.csv.test.js'
];

/**
 * Import all test files and run them.
 * @param {{ grep?: string, files?: string[] }} [options]
 * @returns {Promise<object>} run summary
 */
export async function runAll(options = {}) {
  const files = options.files || TEST_FILES;
  for (const file of files) {
    try {
      await import(file);
    } catch (err) {
      reportLoadError(file.replace('./', ''), err);
    }
  }
  return run({ grep: options.grep });
}

// Auto-run in the browser.
if (env.hasDom) {
  const params = new URLSearchParams(location.search);
  const grep = params.get('grep') || undefined;
  const fileParam = params.get('file');
  const files = fileParam ? TEST_FILES.filter((f) => f.includes(fileParam)) : undefined;
  runAll({ grep, files }).then((summary) => {
    window.__TEST_RESULTS__ = summary;
  });
}
