/**
 * @file validate.js — composable form validation rules.
 *
 * A rule is `(value, values) => string|null` — return an error message or null.
 * Rules other than `required` treat empty values as valid so optional fields
 * work naturally: combine with `rules.required` to make a field mandatory.
 */

/**
 * @param {*} v
 * @returns {boolean}
 */
function isEmpty(v) {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
}

/** Digits only. */
function digits(v) {
  return String(v ?? '').replace(/\D/g, '');
}

/**
 * Luhn checksum for card numbers.
 * @param {string} num digits
 * @returns {boolean}
 */
export function luhn(num) {
  let total = 0;
  let double = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = num.charCodeAt(i) - 48;
    if (d < 0 || d > 9) return false;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    total += d;
    double = !double;
  }
  return num.length > 0 && total % 10 === 0;
}

/**
 * Identify a card brand from its number prefix (demo heuristics).
 * @param {string} number
 * @returns {'visa'|'mastercard'|'amex'|'discover'|'card'}
 */
export function cardBrand(number) {
  const n = digits(number);
  if (/^4/.test(n)) return 'visa';
  if (/^(5[1-5]|2[2-7])/.test(n)) return 'mastercard';
  if (/^3[47]/.test(n)) return 'amex';
  if (/^6(011|5)/.test(n)) return 'discover';
  return 'card';
}

export const rules = {
  /** Value must be present (non-blank string, non-empty array, checked box). */
  required: (v) => (isEmpty(v) || v === false ? 'This field is required.' : null),

  /** Basic e-mail shape. */
  email: (v) =>
    isEmpty(v) || /^[^\s@]+@(?!-)[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(String(v).trim()) ? null : 'Enter a valid email address.',

  /** @param {number} n */
  minLength: (n) => (v) =>
    isEmpty(v) || String(v).length >= n ? null : `Must be at least ${n} characters.`,

  /** @param {number} n */
  maxLength: (n) => (v) =>
    isEmpty(v) || String(v).length <= n ? null : `Must be at most ${n} characters.`,

  /**
   * @param {RegExp} re
   * @param {string} [msg]
   */
  pattern: (re, msg = 'Invalid format.') => (v) => (isEmpty(v) || re.test(String(v)) ? null : msg),

  /** Numeric (integer or decimal, optional sign). */
  numeric: (v) => (isEmpty(v) || /^-?\d+(\.\d+)?$/.test(String(v).trim()) ? null : 'Must be a number.'),

  /** @param {number} n */
  min: (n) => (v) => (isEmpty(v) || Number(v) >= n ? null : `Must be at least ${n}.`),

  /** @param {number} n */
  max: (n) => (v) => (isEmpty(v) || Number(v) <= n ? null : `Must be at most ${n}.`),

  /**
   * Must equal another field's value.
   * @param {string} field
   * @param {string} [msg]
   */
  match: (field, msg = 'Values do not match.') => (v, values = {}) => (v === values[field] ? null : msg),

  /** US ZIP (12345 / 12345-6789) or a generic 3–10 char alphanumeric postal code. */
  postalCode: (v) =>
    isEmpty(v) || /^\d{5}(-\d{4})?$/.test(String(v).trim()) || /^[A-Za-z0-9][A-Za-z0-9 -]{2,9}$/.test(String(v).trim())
      ? null
      : 'Enter a valid postal code.',

  /** 7–15 digits, allowing spaces, dashes, dots, parentheses and leading +. */
  phone: (v) => {
    if (isEmpty(v)) return null;
    const s = String(v).trim();
    const d = digits(s);
    return /^\+?[\d\s().-]+$/.test(s) && d.length >= 7 && d.length <= 15 ? null : 'Enter a valid phone number.';
  },

  /** 12–19 digits passing the Luhn check. */
  cardNumber: (v) => {
    if (isEmpty(v)) return null;
    // Only digits plus spaces/dashes as separators; letters are invalid.
    if (!/^[\d\s-]+$/.test(String(v).trim())) return 'Enter a valid card number.';
    const d = digits(v);
    return d.length >= 12 && d.length <= 19 && luhn(d) ? null : 'Enter a valid card number.';
  },

  /** MM/YY (or MM/YYYY) not in the past. */
  cardExpiry: (v) => {
    if (isEmpty(v)) return null;
    const m = /^\s*(\d{1,2})\s*\/\s*(\d{2}|\d{4})\s*$/.exec(String(v));
    if (!m) return 'Use MM/YY format.';
    const month = Number(m[1]);
    let year = Number(m[2]);
    if (month < 1 || month > 12) return 'Invalid month.';
    if (year < 100) year += 2000;
    const now = new Date();
    const endOfMonth = new Date(year, month, 1); // first day of following month
    if (endOfMonth <= new Date(now.getFullYear(), now.getMonth(), 1)) return 'Card has expired.';
    if (year > now.getFullYear() + 20) return 'Invalid year.';
    return null;
  },

  /** 3 or 4 digits. */
  cvc: (v) => (isEmpty(v) || /^\d{3,4}$/.test(String(v).trim()) ? null : 'Enter a 3 or 4 digit code.'),
};

/**
 * Validate values against a schema.
 * @param {Object} values e.g. `{ email: 'a@b.co' }`
 * @param {Record<string, Array<(value: *, values: Object) => (string|null)>>} schema
 * @returns {{ valid: boolean, errors: Record<string, string> }} first error per field
 */
export function validate(values, schema) {
  const errors = {};
  const vals = values || {};
  for (const [field, fieldRules] of Object.entries(schema || {})) {
    const list = Array.isArray(fieldRules) ? fieldRules : [fieldRules];
    for (const rule of list) {
      if (typeof rule !== 'function') continue;
      const msg = rule(vals[field], vals);
      if (msg) {
        errors[field] = msg;
        break;
      }
    }
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
