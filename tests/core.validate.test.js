/**
 * Tests for js/core/validate.js — form validation rules.
 *
 * Every rule is `(value, values) => string | null`: null means valid,
 * a string is the error message.
 */
import { describe, it, expect } from './framework.js';
import { rules, validate } from '../js/core/validate.js';

const ok = (rule, value, values = {}) => rule(value, values) === null || rule(value, values) === undefined;
const bad = (rule, value, values = {}) => typeof rule(value, values) === 'string' && rule(value, values).length > 0;

/** Format a MM/YY string for a date offset by `months` from now. */
function expiry(months) {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear() % 100).padStart(2, '0');
  return `${mm}/${yy}`;
}

describe('core/validate', () => {
  describe('rules.required', () => {
    it('rejects empty values', () => {
      expect(bad(rules.required, '')).toBe(true);
      expect(bad(rules.required, null)).toBe(true);
      expect(bad(rules.required, undefined)).toBe(true);
    });
    it('rejects whitespace-only strings', () => {
      expect(bad(rules.required, '   ')).toBe(true);
      expect(bad(rules.required, '\t\n')).toBe(true);
    });
    it('accepts non-empty values', () => {
      expect(ok(rules.required, 'x')).toBe(true);
      expect(ok(rules.required, '  padded  ')).toBe(true);
    });
  });

  describe('rules.email', () => {
    const valid = [
      'a@b.co', 'demo@example.com', 'first.last@sub.example.org', 'user+tag@example.io',
      'UPPER@EXAMPLE.COM', 'x_y-z@ex-ample.com', '123@numbers.net'
    ];
    const invalid = [
      'plainaddress', 'a@', '@b.com', 'a b@c.com', 'a@b', 'a@@b.com', 'a@b..com', 'a@.com',
      'a@b.c om', 'name@example,com'
    ];
    valid.forEach((v) => it(`accepts ${v}`, () => expect(ok(rules.email, v)).toBe(true)));
    invalid.forEach((v) => it(`rejects ${JSON.stringify(v)}`, () => expect(bad(rules.email, v)).toBe(true)));
  });

  describe('rules.minLength / maxLength', () => {
    it('minLength(3)', () => {
      expect(bad(rules.minLength(3), 'ab')).toBe(true);
      expect(ok(rules.minLength(3), 'abc')).toBe(true);
      expect(ok(rules.minLength(3), 'abcd')).toBe(true);
    });
    it('maxLength(5)', () => {
      expect(ok(rules.maxLength(5), 'abcde')).toBe(true);
      expect(bad(rules.maxLength(5), 'abcdef')).toBe(true);
    });
    it('messages mention the limit', () => {
      expect(rules.minLength(8)('a')).toContain('8');
      expect(rules.maxLength(4)('abcdefg')).toContain('4');
    });
  });

  describe('rules.pattern', () => {
    it('returns the custom message on mismatch', () => {
      const r = rules.pattern(/^[A-Z]{3}$/, 'Three capitals');
      expect(r('abc')).toBe('Three capitals');
      expect(ok(r, 'ABC')).toBe(true);
    });
  });

  describe('rules.numeric', () => {
    it('accepts digit strings and numbers', () => {
      expect(ok(rules.numeric, '123')).toBe(true);
      expect(ok(rules.numeric, 42)).toBe(true);
    });
    it('rejects non-numeric input', () => {
      expect(bad(rules.numeric, '12a')).toBe(true);
      expect(bad(rules.numeric, 'abc')).toBe(true);
    });
  });

  describe('rules.min / max', () => {
    it('min(5)', () => {
      expect(bad(rules.min(5), 4)).toBe(true);
      expect(ok(rules.min(5), 5)).toBe(true);
      expect(ok(rules.min(5), '6')).toBe(true);
    });
    it('max(10)', () => {
      expect(ok(rules.max(10), 10)).toBe(true);
      expect(bad(rules.max(10), 11)).toBe(true);
      expect(bad(rules.max(10), '10.5')).toBe(true);
    });
  });

  describe('rules.match', () => {
    it('compares against another field in values', () => {
      const r = rules.match('password', 'Passwords must match');
      expect(r('secret1', { password: 'secret1' })).toBeFalsy();
      expect(r('secret2', { password: 'secret1' })).toBe('Passwords must match');
    });
  });

  describe('rules.postalCode', () => {
    it('accepts common formats', () => {
      expect(ok(rules.postalCode, '12345')).toBe(true);
      expect(ok(rules.postalCode, '12345-6789')).toBe(true);
    });
    it('rejects garbage', () => {
      expect(bad(rules.postalCode, '!!')).toBe(true);
      expect(bad(rules.postalCode, '1')).toBe(true);
    });
  });

  describe('rules.phone', () => {
    it('accepts common formats', () => {
      expect(ok(rules.phone, '555-123-4567')).toBe(true);
      expect(ok(rules.phone, '+1 (555) 123-4567')).toBe(true);
      expect(ok(rules.phone, '5551234567')).toBe(true);
    });
    it('rejects letters and too-short numbers', () => {
      expect(bad(rules.phone, 'call me')).toBe(true);
      expect(bad(rules.phone, '12')).toBe(true);
    });
  });

  describe('rules.cardNumber (Luhn)', () => {
    const validCards = {
      'Visa test card': '4242424242424242',
      'Visa 4111': '4111111111111111',
      'Mastercard': '5555555555554444',
      'Amex (15 digits)': '378282246310005',
      'Discover': '6011111111111117',
      'with spaces': '4242 4242 4242 4242',
      'with dashes': '4242-4242-4242-4242'
    };
    for (const [label, num] of Object.entries(validCards)) {
      it(`accepts ${label}`, () => expect(ok(rules.cardNumber, num)).toBe(true));
    }
    it('rejects a number whose check digit is wrong', () => {
      expect(bad(rules.cardNumber, '4242424242424241')).toBe(true);
      expect(bad(rules.cardNumber, '4111111111111112')).toBe(true);
    });
    it('rejects transposed digits', () => {
      expect(bad(rules.cardNumber, '4242424242424224')).toBe(true);
    });
    it('rejects too-short numbers even if Luhn-valid', () => {
      // "18" passes Luhn but is not a card number.
      expect(bad(rules.cardNumber, '18')).toBe(true);
      expect(bad(rules.cardNumber, '1234')).toBe(true);
    });
    it('rejects overly long numbers', () => {
      expect(bad(rules.cardNumber, '42424242424242424242424')).toBe(true);
    });
    it('rejects letters', () => {
      expect(bad(rules.cardNumber, '4242abcd42424242')).toBe(true);
      expect(bad(rules.cardNumber, 'not a card')).toBe(true);
    });
    it('leaves empty input to rules.required (optional-field convention)', () => {
      expect(ok(rules.cardNumber, '')).toBe(true);
    });
  });

  describe('rules.cardExpiry (MM/YY in the future)', () => {
    it('accepts a date next year', () => {
      expect(ok(rules.cardExpiry, expiry(12))).toBe(true);
    });
    it('accepts next month', () => {
      expect(ok(rules.cardExpiry, expiry(1))).toBe(true);
    });
    it('accepts the current month (cards are valid through month end)', () => {
      expect(ok(rules.cardExpiry, expiry(0))).toBe(true);
    });
    it('rejects last month', () => {
      expect(bad(rules.cardExpiry, expiry(-1))).toBe(true);
    });
    it('rejects last year', () => {
      expect(bad(rules.cardExpiry, expiry(-12))).toBe(true);
    });
    it('rejects month 00 and 13', () => {
      const yy = String((new Date().getFullYear() + 2) % 100).padStart(2, '0');
      expect(bad(rules.cardExpiry, `00/${yy}`)).toBe(true);
      expect(bad(rules.cardExpiry, `13/${yy}`)).toBe(true);
    });
    it('rejects malformed strings', () => {
      expect(bad(rules.cardExpiry, 'abc')).toBe(true);
      expect(bad(rules.cardExpiry, '12/')).toBe(true);
      expect(bad(rules.cardExpiry, '1230')).toBe(true);
      expect(bad(rules.cardExpiry, '12/2')).toBe(true);
    });
  });

  describe('rules.cvc', () => {
    it('accepts 3 and 4 digits', () => {
      expect(ok(rules.cvc, '123')).toBe(true);
      expect(ok(rules.cvc, '1234')).toBe(true);
    });
    it('rejects other lengths and letters', () => {
      expect(bad(rules.cvc, '12')).toBe(true);
      expect(bad(rules.cvc, '12345')).toBe(true);
      expect(bad(rules.cvc, '12a')).toBe(true);
    });
  });

  describe('empty values', () => {
    // Convention: every rule except `required` accepts empty values, so optional
    // fields can be validated with e.g. [rules.phone] alone.
    const optionalRules = {
      email: rules.email, minLength: rules.minLength(3), numeric: rules.numeric, min: rules.min(1),
      postalCode: rules.postalCode, phone: rules.phone, cardNumber: rules.cardNumber,
      cardExpiry: rules.cardExpiry, cvc: rules.cvc
    };
    for (const [name, rule] of Object.entries(optionalRules)) {
      it(`${name} accepts an empty value`, () => {
        expect(ok(rule, '')).toBe(true);
        expect(ok(rule, undefined)).toBe(true);
      });
    }
  });

  describe('validate()', () => {
    const schema = {
      name: [rules.required],
      email: [rules.required, rules.email],
      password: [rules.required, rules.minLength(8)],
      confirm: [rules.required, rules.match('password', 'Passwords must match')]
    };

    it('returns valid with no errors for good input', () => {
      const res = validate(
        { name: 'Demo User', email: 'demo@example.com', password: 'longenough', confirm: 'longenough' },
        schema
      );
      expect(res.valid).toBe(true);
      expect(res.errors).toEqual({});
    });

    it('reports one message per failing field', () => {
      const res = validate({ name: '', email: 'nope', password: 'short', confirm: 'other' }, schema);
      expect(res.valid).toBe(false);
      expect(Object.keys(res.errors).sort()).toEqual(['confirm', 'email', 'name', 'password']);
      Object.values(res.errors).forEach((m) => expect(typeof m).toBe('string'));
    });

    it('reports the first failing rule for a field', () => {
      const res = validate({ email: '' }, { email: [rules.required, rules.email] });
      expect(res.errors.email).toBe(rules.required(''));
    });

    it('passes all values to cross-field rules', () => {
      const res = validate({ password: 'abcdefgh', confirm: 'abcdefgh' }, {
        confirm: [rules.match('password', 'Mismatch')]
      });
      expect(res.valid).toBe(true);
    });

    it('treats missing fields as empty', () => {
      const res = validate({}, { name: [rules.required] });
      expect(res.valid).toBe(false);
      expect(res.errors.name).toBeTruthy();
    });

    it('supports custom inline rules', () => {
      const noAdmin = (v) => (String(v).toLowerCase() === 'admin' ? 'Reserved' : null);
      expect(validate({ user: 'admin' }, { user: [noAdmin] }).errors.user).toBe('Reserved');
      expect(validate({ user: 'bob' }, { user: [noAdmin] }).valid).toBe(true);
    });

    it('handles an empty schema', () => {
      expect(validate({ a: 1 }, {})).toEqual({ valid: true, errors: {} });
    });
  });
});
