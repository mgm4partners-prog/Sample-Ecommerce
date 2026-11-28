#!/usr/bin/env node
/**
 * Run the ShopLite test suite under Node:
 *
 *   node tests/node-run.mjs              # everything
 *   node tests/node-run.mjs cart         # only tests whose full name matches "cart"
 *   node tests/node-run.mjs --file=csv   # only test files whose name contains "csv"
 *
 * Requires Node >= 22 (ES-module syntax detection for the plain .js files;
 * the repo intentionally has no package.json). DOM-dependent tests are
 * skipped automatically. Exits with code 1 if any test fails.
 */
import './node-shim.js';

const args = process.argv.slice(2);
const fileArg = args.find((a) => a.startsWith('--file='));
const grep = args.find((a) => !a.startsWith('--'));

const { runAll, TEST_FILES } = await import('./run.js');
const files = fileArg ? TEST_FILES.filter((f) => f.includes(fileArg.slice('--file='.length))) : undefined;

const summary = await runAll({ grep, files });
process.exitCode = summary.failed > 0 ? 1 : 0;
