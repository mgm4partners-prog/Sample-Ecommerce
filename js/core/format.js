/**
 * @file format.js — display formatting helpers (money, numbers, dates, text).
 */

const LOCALE = 'en-US';
const moneyFormatters = new Map();

/**
 * Format integer cents as currency.
 * @param {number} cents
 * @param {string} [currency='USD']
 * @returns {string} e.g. '$12.34'
 */
export function money(cents, currency = 'USD') {
  const value = (Number(cents) || 0) / 100;
  let fmt = moneyFormatters.get(currency);
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat(LOCALE, { style: 'currency', currency, minimumFractionDigits: 2 });
    } catch {
      fmt = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
    }
    moneyFormatters.set(currency, fmt);
  }
  return fmt.format(value);
}

/**
 * Format a number with grouping separators.
 * @param {number} n
 * @param {number} [digits] fixed fraction digits (optional)
 * @returns {string}
 */
export function number(n, digits) {
  const opts = digits === undefined ? { maximumFractionDigits: 2 } : { minimumFractionDigits: digits, maximumFractionDigits: digits };
  return new Intl.NumberFormat(LOCALE, opts).format(Number(n) || 0);
}

/**
 * Format a ratio (0.25) as a percentage ('25%').
 * @param {number} ratio
 * @param {number} [digits=0]
 * @returns {string}
 */
export function percent(ratio, digits = 0) {
  return new Intl.NumberFormat(LOCALE, {
    style: 'percent',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(ratio) || 0);
}

/**
 * Parse a date-ish value; returns null when invalid.
 * @param {string|number|Date} v
 * @returns {Date|null}
 */
function toDate(v) {
  if (v === null || v === undefined || v === '') return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Format a date ('Mar 4, 2026').
 * @param {string|number|Date} iso
 * @returns {string}
 */
export function date(iso) {
  const d = toDate(iso);
  return d ? d.toLocaleDateString(LOCALE, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
}

/**
 * Format a date and time ('Mar 4, 2026, 3:05 PM').
 * @param {string|number|Date} iso
 * @returns {string}
 */
export function dateTime(iso) {
  const d = toDate(iso);
  return d
    ? d.toLocaleString(LOCALE, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : '';
}

const RELATIVE_UNITS = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
  ['second', 1],
];

/**
 * Human relative time ('3 days ago', 'in 2 hours', 'just now').
 * @param {string|number|Date} iso
 * @param {Date} [now=new Date()]
 * @returns {string}
 */
export function relativeTime(iso, now = new Date()) {
  const d = toDate(iso);
  if (!d) return '';
  const diffSec = Math.round((d.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 45) return 'just now';
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });
  for (const [unit, secs] of RELATIVE_UNITS) {
    if (abs >= secs || unit === 'second') {
      return rtf.format(Math.round(diffSec / secs), unit);
    }
  }
  return '';
}

/**
 * Pluralise a word with its count ('1 item', '3 items').
 * @param {number} n
 * @param {string} word singular form
 * @param {string} [plural] plural form (defaults to simple English rules)
 * @returns {string}
 */
export function pluralize(n, word, plural) {
  const count = Number(n) || 0;
  if (count === 1) return `${number(count)} ${word}`;
  let p = plural;
  if (!p) {
    if (/[^aeiou]y$/i.test(word)) p = word.slice(0, -1) + 'ies';
    else if (/(s|x|z|ch|sh)$/i.test(word)) p = word + 'es';
    else p = word + 's';
  }
  return `${number(count)} ${p}`;
}

/**
 * Truncate a string to n characters, adding an ellipsis.
 * @param {string} str
 * @param {number} n
 * @returns {string}
 */
export function truncate(str, n) {
  const s = String(str ?? '');
  if (s.length <= n) return s;
  const cut = s.slice(0, Math.max(0, n - 1));
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > n * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:-]+$/, '') + '…';
}

/**
 * URL-safe slug ('Aurora Desk Lamp!' -> 'aurora-desk-lamp').
 * @param {string} str
 * @returns {string}
 */
export function slugify(str) {
  return String(str ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);

/**
 * Title Case a string (minor words lower-cased except first/last).
 * @param {string} str
 * @returns {string}
 */
export function titleCase(str) {
  const words = String(str ?? '').replace(/[_-]+/g, ' ').trim().split(/\s+/);
  return words
    .map((w, i) => {
      const lower = w.toLowerCase();
      if (i > 0 && i < words.length - 1 && SMALL_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Format grams as '850 g' / '1.2 kg'.
 * @param {number} grams
 * @returns {string}
 */
export function weight(grams) {
  const g = Number(grams) || 0;
  return g >= 1000 ? `${number(g / 1000, 1)} kg` : `${Math.round(g)} g`;
}
