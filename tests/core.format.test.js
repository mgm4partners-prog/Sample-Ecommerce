/**
 * Tests for js/core/format.js — display formatting helpers.
 */
import { describe, it, expect } from './framework.js';
import {
  money, number, percent, date, dateTime, relativeTime, pluralize, truncate, slugify, titleCase
} from '../js/core/format.js';

describe('core/format', () => {
  describe('money()', () => {
    it('formats integer cents as dollars', () => {
      expect(money(1234)).toBe('$12.34');
    });
    it('formats zero', () => {
      expect(money(0)).toBe('$0.00');
    });
    it('pads single-digit cents', () => {
      expect(money(5)).toBe('$0.05');
      expect(money(100)).toBe('$1.00');
      expect(money(1001)).toBe('$10.01');
    });
    it('adds thousands separators', () => {
      expect(money(123456789)).toBe('$1,234,567.89');
    });
    it('formats negative amounts with a minus sign', () => {
      const s = money(-500);
      expect(s).toContain('5.00');
      expect(s).toMatch(/[-−(]/);
    });
    it('supports other currencies', () => {
      const s = money(1000, 'EUR');
      expect(s).toContain('10.00');
      expect(s).not.toContain('$');
    });
    it('never produces floating point artefacts', () => {
      // 0.1 + 0.2 style issues must not leak through.
      expect(money(30)).toBe('$0.30');
      expect(money(1999)).toBe('$19.99');
    });
  });

  describe('number()', () => {
    it('groups thousands', () => {
      expect(number(1234567)).toBe('1,234,567');
    });
    it('leaves small numbers unchanged', () => {
      expect(number(0)).toBe('0');
      expect(number(999)).toBe('999');
    });
  });

  describe('percent()', () => {
    it('formats a ratio with 0 digits by default', () => {
      expect(percent(0.256)).toBe('26%');
      expect(percent(1)).toBe('100%');
      expect(percent(0)).toBe('0%');
    });
    it('respects digits', () => {
      expect(percent(0.256, 1)).toBe('25.6%');
      expect(percent(0.5, 2)).toBe('50.00%');
    });
  });

  describe('date() / dateTime()', () => {
    const iso = '2024-03-15T14:30:00.000Z';
    it('returns a non-empty string containing the year', () => {
      const s = date(iso);
      expect(typeof s).toBe('string');
      expect(s).toContain('2024');
    });
    it('dateTime contains more information than date', () => {
      expect(dateTime(iso).length).toBeGreaterThan(date(iso).length);
      expect(dateTime(iso)).toContain('2024');
    });
    it('does not throw on invalid input', () => {
      expect(() => date('not a date')).not.toThrow();
      expect(() => dateTime('')).not.toThrow();
    });
  });

  describe('relativeTime()', () => {
    const ago = (ms) => new Date(Date.now() - ms).toISOString();
    it('describes minutes ago', () => {
      expect(relativeTime(ago(5 * 60 * 1000))).toMatch(/5\s*min/i);
    });
    it('describes hours ago', () => {
      expect(relativeTime(ago(3 * 3600 * 1000))).toMatch(/3\s*h/i);
    });
    it('describes days ago', () => {
      expect(relativeTime(ago(2 * 86400 * 1000))).toMatch(/2\s*d|2 days|two days/i);
    });
    it('handles "just now"', () => {
      const s = relativeTime(new Date().toISOString());
      expect(typeof s).toBe('string');
      expect(s.length).toBeGreaterThan(0);
    });
  });

  describe('pluralize()', () => {
    it('uses the singular for 1', () => {
      const s = pluralize(1, 'item');
      expect(s).toMatch(/item$/);
      expect(s).not.toMatch(/items$/);
    });
    it('appends s for other counts, including 0', () => {
      expect(pluralize(2, 'item')).toMatch(/items$/);
      expect(pluralize(0, 'item')).toMatch(/items$/);
    });
    it('uses a custom plural', () => {
      expect(pluralize(3, 'box', 'boxes')).toMatch(/boxes$/);
      expect(pluralize(1, 'box', 'boxes')).toMatch(/box$/);
    });
  });

  describe('truncate()', () => {
    it('leaves short strings untouched', () => {
      expect(truncate('hello', 10)).toBe('hello');
      expect(truncate('hello', 5)).toBe('hello');
    });
    it('shortens long strings and adds an ellipsis', () => {
      const s = truncate('The quick brown fox jumps over the lazy dog', 10);
      expect(s.length).toBeLessThanOrEqual(13);
      expect(s).toMatch(/(…|\.\.\.)$/);
      expect(s.startsWith('The quick')).toBe(true);
    });
    it('handles empty / nullish input', () => {
      expect(truncate('', 5)).toBe('');
      expect(() => truncate(null, 5)).not.toThrow();
    });
  });

  describe('slugify()', () => {
    it('lowercases and hyphenates', () => {
      expect(slugify('Hello World')).toBe('hello-world');
    });
    it('strips punctuation', () => {
      expect(slugify('Hello, World!')).toBe('hello-world');
      expect(slugify("Men's T-Shirts & Tops")).toMatch(/^men-?s-t-shirts-(and-)?tops$/);
    });
    it('collapses whitespace and separators', () => {
      expect(slugify('  multiple   spaces -- here  ')).toBe('multiple-spaces-here');
    });
    it('trims leading/trailing hyphens', () => {
      expect(slugify('---abc---')).toBe('abc');
    });
    it('keeps digits', () => {
      expect(slugify('Model 3000 XL')).toBe('model-3000-xl');
    });
    it('produces only url-safe characters', () => {
      expect(slugify('Ça va? Ñandú / 50% off!')).toMatch(/^[a-z0-9-]*$/);
    });
    it('returns empty string for empty input', () => {
      expect(slugify('')).toBe('');
    });
  });

  describe('titleCase()', () => {
    it('capitalises each word', () => {
      expect(titleCase('hello world')).toBe('Hello World');
    });
    it('handles single words and empty strings', () => {
      expect(titleCase('shoes')).toBe('Shoes');
      expect(titleCase('')).toBe('');
    });
    it('normalises uppercase input', () => {
      expect(titleCase('HELLO WORLD').toLowerCase()).toBe('hello world');
      expect(titleCase('HELLO WORLD')[0]).toBe('H');
    });
  });
});
