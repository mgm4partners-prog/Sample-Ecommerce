/**
 * ShopLite test framework.
 *
 * A tiny, dependency-free BDD-style test runner that works both in the browser
 * (tests.html) and under Node (tests/node-run.mjs).
 *
 * Public API:
 *   describe(name, fn) / describe.skip / describe.only / describe.skipIf(cond, reason)
 *   it(name, fn, { timeout }) / it.skip / it.only / it.skipIf(cond, reason)
 *   beforeAll / afterAll / beforeEach / afterEach
 *   expect(value) with matchers, `.not`, `.resolves`, `.rejects`
 *   createSpy(impl?) — records calls
 *   run({ grep, reporters }) — executes all registered tests, returns a summary
 *   env — { isNode, hasDom }
 *
 * Tests register themselves at import time (describe() runs its body
 * synchronously); run() then executes them sequentially, awaiting async tests.
 */

// ---------------------------------------------------------------------------
// Environment detection
// ---------------------------------------------------------------------------

/** True when running under Node via tests/node-shim.js. */
const isNode = Boolean(globalThis.__SHOPLITE_NODE__) ||
  (typeof process !== 'undefined' && Boolean(process.versions && process.versions.node) &&
    typeof globalThis.document === 'undefined');

/**
 * Runtime environment flags. `hasDom` is false under Node even though the shim
 * installs a stub `document`, so DOM-dependent tests can skip themselves.
 */
export const env = Object.freeze({
  isNode,
  hasDom: !isNode && typeof document !== 'undefined' && typeof document.createElement === 'function'
});

const DEFAULT_TIMEOUT = 10000;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

function makeSuite(name, parent, flags = {}) {
  return {
    name,
    parent,
    suites: [],
    tests: [],
    beforeAll: [],
    afterAll: [],
    beforeEach: [],
    afterEach: [],
    skip: Boolean(flags.skip),
    skipReason: flags.skipReason || '',
    only: Boolean(flags.only)
  };
}

let rootSuite = makeSuite('', null);
let currentSuite = rootSuite;

function registerSuite(name, fn, flags) {
  const suite = makeSuite(name, currentSuite, flags);
  currentSuite.suites.push(suite);
  const previous = currentSuite;
  currentSuite = suite;
  try {
    fn();
  } catch (err) {
    // A throwing describe body becomes a failing test so the error is visible.
    suite.tests.push({ name: '(describe body threw)', fn: () => { throw err; }, suite, skip: false, only: false });
  } finally {
    currentSuite = previous;
  }
  return suite;
}

function registerTest(name, fn, flags = {}) {
  currentSuite.tests.push({
    name,
    fn,
    suite: currentSuite,
    skip: Boolean(flags.skip) || typeof fn !== 'function',
    skipReason: flags.skipReason || (typeof fn !== 'function' ? 'todo' : ''),
    only: Boolean(flags.only),
    timeout: flags.timeout || DEFAULT_TIMEOUT
  });
}

/**
 * Group tests.
 * @param {string} name
 * @param {() => void} fn synchronous body that registers tests/hooks
 */
export function describe(name, fn) { return registerSuite(name, fn); }
describe.skip = (name, fn) => registerSuite(name, fn, { skip: true });
describe.only = (name, fn) => registerSuite(name, fn, { only: true });
/** describe.skipIf(cond, reason)(name, fn) — conditionally skip a whole group. */
describe.skipIf = (cond, reason = '') => (name, fn) =>
  registerSuite(name, fn, { skip: Boolean(cond), skipReason: reason });

/**
 * Define a test case. `fn` may return a promise.
 * @param {string} name
 * @param {Function} fn
 * @param {{timeout?: number}} [options]
 */
export function it(name, fn, options = {}) { registerTest(name, fn, options); }
it.skip = (name, fn) => registerTest(name, fn, { skip: true });
it.only = (name, fn, options = {}) => registerTest(name, fn, { ...options, only: true });
/** it.skipIf(cond, reason)(name, fn) — conditionally skip one test. */
it.skipIf = (cond, reason = '') => (name, fn, options = {}) =>
  registerTest(name, fn, { ...options, skip: Boolean(cond), skipReason: reason });
/** Alias used by some suites for readability. */
export const test = it;

/** Run once before all tests of the enclosing describe. */
export function beforeAll(fn) { currentSuite.beforeAll.push(fn); }
/** Run once after all tests of the enclosing describe. */
export function afterAll(fn) { currentSuite.afterAll.push(fn); }
/** Run before every test in the enclosing describe (and nested ones). */
export function beforeEach(fn) { currentSuite.beforeEach.push(fn); }
/** Run after every test in the enclosing describe (and nested ones). */
export function afterEach(fn) { currentSuite.afterEach.push(fn); }

/** Discard all registered tests (used by the framework self-check). */
export function resetRegistry() {
  rootSuite = makeSuite('', null);
  currentSuite = rootSuite;
}

// ---------------------------------------------------------------------------
// Formatting & deep equality
// ---------------------------------------------------------------------------

/**
 * Human-readable rendering of any value for assertion messages.
 * Handles cycles, DOM nodes, functions and long output.
 */
export function format(value, depth = 0, seen = new WeakSet()) {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') return Object.is(value, -0) ? '-0' : String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  if (typeof value === 'symbol') return value.toString();
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[Circular]';
  if (value instanceof Date) return `Date(${isNaN(value) ? 'Invalid' : value.toISOString()})`;
  if (value instanceof RegExp) return String(value);
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof Node !== 'undefined' && value instanceof Node) {
    return `<${(value.nodeName || 'node').toLowerCase()}>`;
  }
  if (depth > 3) return Array.isArray(value) ? '[Array]' : '[Object]';
  seen.add(value);
  let out;
  if (Array.isArray(value)) {
    const items = value.slice(0, 20).map((v) => format(v, depth + 1, seen));
    if (value.length > 20) items.push(`... ${value.length - 20} more`);
    out = `[${items.join(', ')}]`;
  } else if (value instanceof Map) {
    out = `Map(${[...value].map(([k, v]) => `${format(k, depth + 1, seen)} => ${format(v, depth + 1, seen)}`).join(', ')})`;
  } else if (value instanceof Set) {
    out = `Set(${[...value].map((v) => format(v, depth + 1, seen)).join(', ')})`;
  } else {
    const keys = Object.keys(value);
    const items = keys.slice(0, 20).map((k) => `${k}: ${format(value[k], depth + 1, seen)}`);
    if (keys.length > 20) items.push(`... ${keys.length - 20} more`);
    out = `{ ${items.join(', ')} }`;
  }
  seen.delete(value);
  return out.length > 400 ? out.slice(0, 400) + '…' : out;
}

/**
 * Structural equality used by toEqual. Object keys whose value is `undefined`
 * are ignored (like Jest's toEqual). NaN equals NaN.
 * @returns {boolean}
 */
export function equals(a, b, seen = []) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) {
    // Allow plain objects from different realms / null-prototype objects.
    const plain = (o) => { const p = Object.getPrototypeOf(o); return p === null || p === Object.prototype; };
    if (!(plain(a) && plain(b))) return false;
  }
  for (const [x, y] of seen) if (x === a && y === b) return true;
  seen = [...seen, [a, b]];
  if (a instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof RegExp) return String(a) === String(b);
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((v, i) => equals(v, b[i], seen));
  }
  if (a instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) if (!b.has(k) || !equals(v, b.get(k), seen)) return false;
    return true;
  }
  if (a instanceof Set) {
    if (a.size !== b.size) return false;
    for (const v of a) if (![...b].some((w) => equals(v, w, seen))) return false;
    return true;
  }
  const keysA = Object.keys(a).filter((k) => a[k] !== undefined);
  const keysB = Object.keys(b).filter((k) => b[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => Object.prototype.hasOwnProperty.call(b, k) && equals(a[k], b[k], seen));
}

// ---------------------------------------------------------------------------
// expect()
// ---------------------------------------------------------------------------

/** Error type thrown by failed assertions. */
export class AssertionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AssertionError';
  }
}

/** Unconditionally fail the current test. */
export function fail(message = 'Explicit failure') {
  throw new AssertionError(message);
}

/** Check whether an error matches a toThrow() expectation. */
function errorMatches(err, expected) {
  if (expected === undefined) return true;
  const message = err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err);
  if (typeof expected === 'string') return message.includes(expected);
  if (expected instanceof RegExp) return expected.test(message);
  if (typeof expected === 'function') return err instanceof expected;
  return false;
}

function describeExpected(expected) {
  if (expected === undefined) return 'an error';
  if (typeof expected === 'function') return `an instance of ${expected.name}`;
  return `an error matching ${format(expected)}`;
}

function getPath(obj, path) {
  const parts = Array.isArray(path) ? path : String(path).split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur == null || !(p in Object(cur))) return { found: false };
    cur = cur[p];
  }
  return { found: true, value: cur };
}

/**
 * Build the synchronous matcher set for a value.
 * @param {*} actual
 * @param {boolean} negate
 * @param {string} prefix label prefix for messages ('', 'resolved ', 'rejected ')
 */
function buildMatchers(actual, negate, prefix = '') {
  const label = `${prefix}${format(actual)}`;
  const not = negate ? 'not ' : '';
  const check = (pass, message) => {
    if (Boolean(pass) === negate) throw new AssertionError(`Expected ${label} ${not}${message}`);
  };
  const num = (name) => {
    if (typeof actual !== 'number' && typeof actual !== 'bigint') {
      throw new AssertionError(`${name}: expected a number but received ${label}`);
    }
  };

  const m = {
    toBe(expected) { check(Object.is(actual, expected), `to be ${format(expected)}`); },
    toEqual(expected) { check(equals(actual, expected), `to equal ${format(expected)}`); },
    toBeTruthy() { check(Boolean(actual), 'to be truthy'); },
    toBeFalsy() { check(!actual, 'to be falsy'); },
    toBeNull() { check(actual === null, 'to be null'); },
    toBeUndefined() { check(actual === undefined, 'to be undefined'); },
    toBeDefined() { check(actual !== undefined, 'to be defined'); },
    toBeNaN() { check(Number.isNaN(actual), 'to be NaN'); },
    toBeInstanceOf(cls) { check(actual instanceof cls, `to be an instance of ${cls && cls.name}`); },
    toBeTypeOf(type) { check(typeof actual === type, `to be of type ${type}`); },
    toContain(item) {
      const ok = typeof actual === 'string'
        ? actual.includes(item)
        : actual != null && typeof actual[Symbol.iterator] === 'function' && [...actual].some((v) => Object.is(v, item));
      check(ok, `to contain ${format(item)}`);
    },
    toContainEqual(item) {
      const ok = actual != null && typeof actual[Symbol.iterator] === 'function' && [...actual].some((v) => equals(v, item));
      check(ok, `to contain an item equal to ${format(item)}`);
    },
    toHaveLength(n) {
      const len = actual != null ? actual.length : undefined;
      check(len === n, `to have length ${n} (actual length: ${format(len)})`);
    },
    toHaveProperty(path, ...rest) {
      const res = getPath(actual, path);
      if (rest.length === 0) check(res.found, `to have property ${format(path)}`);
      else check(res.found && equals(res.value, rest[0]), `to have property ${format(path)} equal to ${format(rest[0])} (got ${format(res.value)})`);
    },
    toMatch(pattern) {
      if (typeof actual !== 'string') throw new AssertionError(`toMatch: expected a string but received ${label}`);
      const ok = pattern instanceof RegExp ? pattern.test(actual) : actual.includes(pattern);
      check(ok, `to match ${format(pattern)}`);
    },
    toMatchObject(subset) {
      const ok = actual != null && typeof actual === 'object' &&
        Object.keys(subset).every((k) => {
          const exp = subset[k];
          if (exp && typeof exp === 'object' && !Array.isArray(exp) && actual[k] && typeof actual[k] === 'object') {
            try { buildMatchers(actual[k], false).toMatchObject(exp); return true; } catch { return false; }
          }
          return equals(actual[k], exp);
        });
      check(ok, `to match object ${format(subset)}`);
    },
    toBeGreaterThan(n) { num('toBeGreaterThan'); check(actual > n, `to be greater than ${format(n)}`); },
    toBeGreaterThanOrEqual(n) { num('toBeGreaterThanOrEqual'); check(actual >= n, `to be >= ${format(n)}`); },
    toBeLessThan(n) { num('toBeLessThan'); check(actual < n, `to be less than ${format(n)}`); },
    toBeLessThanOrEqual(n) { num('toBeLessThanOrEqual'); check(actual <= n, `to be <= ${format(n)}`); },
    toBeCloseTo(n, digits = 2) {
      num('toBeCloseTo');
      const tolerance = Math.pow(10, -digits) / 2;
      check(Math.abs(actual - n) < tolerance, `to be close to ${format(n)} (±${tolerance})`);
    },
    toBeOneOf(options) { check(options.some((o) => equals(actual, o)), `to be one of ${format(options)}`); },
    toSatisfy(predicate, description = 'to satisfy predicate') { check(predicate(actual), description); },
    toThrow(expected) {
      if (typeof actual !== 'function') throw new AssertionError(`toThrow: expected a function but received ${label}`);
      let threw = false;
      let error;
      try { actual(); } catch (err) { threw = true; error = err; }
      if (negate) {
        if (threw && errorMatches(error, expected)) {
          throw new AssertionError(`Expected function not to throw ${describeExpected(expected)}, but it threw ${format(error)}`);
        }
        return;
      }
      if (!threw) throw new AssertionError(`Expected function to throw ${describeExpected(expected)}, but it did not throw`);
      if (!errorMatches(error, expected)) {
        throw new AssertionError(`Expected function to throw ${describeExpected(expected)}, but it threw ${format(error)}`);
      }
    },
    toHaveBeenCalled() {
      assertSpy(actual);
      check(actual.calls.length > 0, `to have been called (calls: ${actual.calls.length})`);
    },
    toHaveBeenCalledTimes(n) {
      assertSpy(actual);
      check(actual.calls.length === n, `to have been called ${n} times (calls: ${actual.calls.length})`);
    },
    toHaveBeenCalledWith(...args) {
      assertSpy(actual);
      check(actual.calls.some((c) => equals(c, args)), `to have been called with ${format(args)} (calls: ${format(actual.calls)})`);
    }
  };
  return m;
}

function assertSpy(value) {
  if (typeof value !== 'function' || !Array.isArray(value.calls)) {
    throw new AssertionError(`Expected a spy created with createSpy(), got ${format(value)}`);
  }
}

/**
 * Wrap a promise so that every matcher becomes async: `.resolves` awaits the
 * value, `.rejects` awaits the rejection reason. For `.rejects.toThrow(x)` the
 * rejection reason itself is matched against `x`.
 */
function buildAsyncMatchers(promise, mode, negate) {
  const settle = async () => {
    let value;
    let rejected = false;
    try { value = await promise; } catch (err) { rejected = true; value = err; }
    if (mode === 'resolves' && rejected) {
      throw new AssertionError(`Expected promise to resolve, but it rejected with ${format(value)}`);
    }
    if (mode === 'rejects' && !rejected) {
      throw new AssertionError(`Expected promise to reject, but it resolved with ${format(value)}`);
    }
    return value;
  };
  const names = Object.keys(buildMatchers(undefined, false));
  const out = {};
  for (const name of names) {
    out[name] = async (...args) => {
      const value = await settle();
      if (name === 'toThrow' && mode === 'rejects') {
        const ok = errorMatches(value, args[0]);
        if (ok === negate) {
          throw new AssertionError(`Expected rejection ${negate ? 'not ' : ''}to be ${describeExpected(args[0])}, got ${format(value)}`);
        }
        return;
      }
      buildMatchers(value, negate, mode === 'resolves' ? 'resolved ' : 'rejection ')[name](...args);
    };
  }
  Object.defineProperty(out, 'not', { get: () => buildAsyncMatchers(promise, mode, !negate) });
  return out;
}

/**
 * Create an assertion object for `actual`.
 * @example expect(sum([1, 2])).toBe(3)
 * @example await expect(fetchThing()).resolves.toEqual({ ok: true })
 */
export function expect(actual) {
  const matchers = buildMatchers(actual, false);
  Object.defineProperty(matchers, 'not', { get: () => buildMatchers(actual, true) });
  Object.defineProperty(matchers, 'resolves', { get: () => buildAsyncMatchers(actual, 'resolves', false) });
  Object.defineProperty(matchers, 'rejects', { get: () => buildAsyncMatchers(actual, 'rejects', false) });
  return matchers;
}

/**
 * Create a spy function that records its call arguments.
 * @param {Function} [impl] optional implementation to delegate to
 * @returns {Function & {calls: any[][], callCount: number, reset: Function}}
 */
export function createSpy(impl) {
  const spy = function (...args) {
    spy.calls.push(args);
    return impl ? impl.apply(this, args) : undefined;
  };
  spy.calls = [];
  Object.defineProperty(spy, 'callCount', { get: () => spy.calls.length });
  Object.defineProperty(spy, 'lastCall', { get: () => spy.calls[spy.calls.length - 1] });
  spy.reset = () => { spy.calls.length = 0; };
  return spy;
}

// ---------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------

function fullName(test) {
  const parts = [test.name];
  for (let s = test.suite; s && s.parent; s = s.parent) parts.unshift(s.name);
  return parts.join(' > ');
}

function suiteHasOnly(suite) {
  return suite.only || suite.tests.some((t) => t.only) || suite.suites.some(suiteHasOnly);
}

function withTimeout(promise, ms, name) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms: ${name}`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function runHooks(hooks, label) {
  for (const hook of hooks) {
    try {
      await hook();
    } catch (err) {
      if (err && typeof err === 'object') err.hook = label;
      throw err;
    }
  }
}

/** Collect beforeEach hooks outer → inner, afterEach inner → outer. */
function hookChain(suite, kind) {
  const chain = [];
  for (let s = suite; s; s = s.parent) chain.unshift(...s[kind]);
  return kind === 'afterEach' ? chain.reverse() : chain;
}

/**
 * Run every registered test.
 * @param {{ grep?: string|RegExp, reporters?: object[] }} [options]
 * @returns {Promise<{passed:number, failed:number, skipped:number, total:number, duration:number, failures:object[]}>}
 */
export async function run(options = {}) {
  const reporters = options.reporters || defaultReporters();
  const grep = options.grep
    ? (options.grep instanceof RegExp ? options.grep : new RegExp(escapeRegExp(String(options.grep)), 'i'))
    : null;
  const onlyMode = suiteHasOnly(rootSuite);
  const summary = { passed: 0, failed: 0, skipped: 0, total: 0, duration: 0, failures: [] };
  const started = now();
  const emit = (event, ...args) => {
    for (const r of reporters) {
      try { if (r[event]) r[event](...args); } catch (err) { console.error('Reporter error', err); }
    }
  };

  emit('onStart');

  async function runSuite(suite, depth, inheritedSkip, inheritedOnly) {
    const skipAll = inheritedSkip || suite.skip;
    const onlyHere = inheritedOnly || suite.only;
    if (suite !== rootSuite) emit('onSuiteStart', suite, depth);

    // Determine which tests will actually execute so beforeAll is not run needlessly.
    const willRun = (t) => !skipAll && !t.skip && (!onlyMode || onlyHere || t.only) && (!grep || grep.test(fullName(t)));
    const anyRunnable = (s, only) => s.tests.some((t) => !s.skip && !t.skip && (!onlyMode || only || s.only || t.only) && (!grep || grep.test(fullName(t)))) ||
      s.suites.some((c) => !c.skip && anyRunnable(c, only || s.only));
    const active = !skipAll && anyRunnable(suite, inheritedOnly);

    let beforeAllError = null;
    if (active) {
      try { await runHooks(suite.beforeAll, 'beforeAll'); } catch (err) { beforeAllError = err; }
    }

    for (const t of suite.tests) {
      const name = fullName(t);
      if (grep && !grep.test(name)) continue;
      if (onlyMode && !onlyHere && !t.only) continue;
      summary.total++;
      if (!willRun(t)) {
        summary.skipped++;
        emit('onTestEnd', t, { status: 'skip', duration: 0, reason: t.skipReason || suite.skipReason }, depth + 1);
        continue;
      }
      const t0 = now();
      let error = beforeAllError;
      if (!error) {
        try {
          await runHooks(hookChain(suite, 'beforeEach'), 'beforeEach');
          await withTimeout(Promise.resolve().then(() => t.fn()), t.timeout, name);
        } catch (err) {
          error = err;
        }
        try {
          await runHooks(hookChain(suite, 'afterEach'), 'afterEach');
        } catch (err) {
          error = error || err;
        }
      }
      const duration = now() - t0;
      if (error) {
        summary.failed++;
        summary.failures.push({ name, error });
        emit('onTestEnd', t, { status: 'fail', duration, error }, depth + 1);
      } else {
        summary.passed++;
        emit('onTestEnd', t, { status: 'pass', duration }, depth + 1);
      }
    }

    for (const child of suite.suites) await runSuite(child, depth + 1, skipAll, onlyHere);

    if (active) {
      try {
        await runHooks(suite.afterAll, 'afterAll');
      } catch (err) {
        summary.failed++;
        summary.total++;
        const name = `${suite.name} > (afterAll)`;
        summary.failures.push({ name, error: err });
        emit('onTestEnd', { name: '(afterAll hook)', suite }, { status: 'fail', duration: 0, error: err }, depth + 1);
      }
    }
  }

  await runSuite(rootSuite, -1, false, false);
  summary.duration = now() - started;
  emit('onEnd', summary);
  return summary;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Register a suite whose only test fails with `error`. Used by run.js when a
 * test file cannot be imported (e.g. the module under test does not exist yet).
 */
export function reportLoadError(file, error) {
  registerSuite(`Load ${file}`, () => {
    registerTest('module loads', () => { throw error; });
  });
}

// ---------------------------------------------------------------------------
// Reporters
// ---------------------------------------------------------------------------

function errorText(error) {
  if (!error) return '';
  if (error instanceof AssertionError) return error.message;
  const hook = error.hook ? ` [in ${error.hook}]` : '';
  return (error.stack || `${error.name || 'Error'}: ${error.message || error}`) + hook;
}

const ms = (n) => `${n < 10 ? n.toFixed(1) : Math.round(n)}ms`;

/** Console reporter: indented tree plus summary. ANSI colours under Node. */
export function consoleReporter({ verbose = true } = {}) {
  const color = isNode && typeof process !== 'undefined' && process.stdout && process.stdout.isTTY;
  const paint = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
  const green = (s) => paint(32, s);
  const red = (s) => paint(31, s);
  const yellow = (s) => paint(33, s);
  const dim = (s) => paint(2, s);
  const pad = (depth) => '  '.repeat(Math.max(0, depth));
  return {
    onSuiteStart(suite, depth) {
      if (verbose) console.log(`${pad(depth)}${suite.name}`);
    },
    onTestEnd(test, result, depth) {
      if (result.status === 'pass') {
        if (verbose) console.log(`${pad(depth)}${green('PASS')} ${test.name} ${dim(ms(result.duration))}`);
      } else if (result.status === 'skip') {
        if (verbose) console.log(`${pad(depth)}${yellow('SKIP')} ${test.name}${result.reason ? dim(` (${result.reason})`) : ''}`);
      } else {
        console.log(`${pad(depth)}${red('FAIL')} ${test.name} ${dim(ms(result.duration))}`);
        console.log(red(errorText(result.error).split('\n').map((l) => pad(depth + 2) + l).join('\n')));
      }
    },
    onEnd(summary) {
      console.log('');
      if (summary.failures.length) {
        console.log(red(`Failures (${summary.failures.length}):`));
        summary.failures.forEach((f, i) => {
          console.log(red(`  ${i + 1}) ${f.name}`));
          console.log(`     ${errorText(f.error).split('\n')[0]}`);
        });
        console.log('');
      }
      const line = `${summary.passed} passed, ${summary.failed} failed, ${summary.skipped} skipped ` +
        `(${summary.total} total) in ${ms(summary.duration)}`;
      console.log(summary.failed ? red(line) : green(line));
    }
  };
}

/**
 * DOM reporter: renders a live, collapsible results tree into `container`
 * (default: #test-results, created if missing). Uses createElement/textContent
 * only — no innerHTML.
 */
export function domReporter(container) {
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  let root;
  let summaryEl;
  let progressEl;
  const suiteNodes = new Map();
  let done = 0;

  return {
    onStart() {
      root = container || document.getElementById('test-results');
      if (!root) {
        root = el('div');
        root.id = 'test-results';
        document.body.appendChild(root);
      }
      root.textContent = '';
      summaryEl = el('div', 't-summary t-summary--running', 'Running…');
      progressEl = el('div', 't-progress');
      root.append(summaryEl, progressEl);
    },
    onSuiteStart(suite, depth) {
      const details = el('details', 't-suite');
      details.open = true;
      details.style.marginLeft = `${Math.max(0, depth) * 16}px`;
      const summary = el('summary', 't-suite__name', suite.name);
      details.appendChild(summary);
      const parentNode = suiteNodes.get(suite.parent) || root;
      parentNode.appendChild(details);
      suiteNodes.set(suite, details);
    },
    onTestEnd(test, result) {
      done++;
      progressEl.textContent = `${done} tests run…`;
      const host = suiteNodes.get(test.suite) || root;
      const row = el('div', `t-test t-test--${result.status}`);
      const badge = el('span', 't-badge', result.status.toUpperCase());
      const name = el('span', 't-test__name', test.name);
      const time = el('span', 't-test__time', result.status === 'skip' ? (result.reason || '') : ms(result.duration));
      row.append(badge, name, time);
      if (result.status === 'fail') {
        row.appendChild(el('pre', 't-test__error', errorText(result.error)));
        // Expand ancestors of failures, keep others open too.
        for (let s = test.suite; s; s = s.parent) {
          const d = suiteNodes.get(s);
          if (d) d.classList.add('t-suite--failed');
        }
      }
      host.appendChild(row);
    },
    onEnd(summary) {
      summaryEl.className = `t-summary ${summary.failed ? 't-summary--fail' : 't-summary--pass'}`;
      summaryEl.textContent = `${summary.passed} passed, ${summary.failed} failed, ${summary.skipped} skipped ` +
        `(${summary.total} total) in ${ms(summary.duration)}`;
      progressEl.textContent = '';
      // Collapse fully passing suites so failures stand out.
      for (const [, node] of suiteNodes) {
        if (!node.classList.contains('t-suite--failed')) node.open = false;
      }
      if (typeof document !== 'undefined') {
        document.title = `${summary.failed ? 'FAIL' : 'PASS'} ${summary.passed}/${summary.total} — ShopLite tests`;
      }
    }
  };
}

function defaultReporters() {
  const list = [consoleReporter({ verbose: isNode })];
  if (env.hasDom) list.push(domReporter());
  return list;
}
