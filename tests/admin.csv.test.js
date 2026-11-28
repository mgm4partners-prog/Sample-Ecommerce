/**
 * Tests for js/admin/csv.js — toCsv / parseCsv round trips.
 *
 * parseCsv may return either an array of string arrays (header first) or an
 * array of objects keyed by header; `matrix()` normalises both.
 */
import { describe, it, expect, env } from './framework.js';
import { toCsv, parseCsv, downloadCsv } from '../js/admin/csv.js';

const columns = [
  { key: 'id', label: 'ID' },
  { key: 'name', label: 'Name' },
  { key: 'note', label: 'Note' }
];

function matrix(parsed, headers) {
  if (!parsed.length) return [];
  if (Array.isArray(parsed[0])) return parsed;
  return [headers, ...parsed.map((o) => headers.map((h) => o[h]))];
}

/** Round-trip rows through CSV and back to a string matrix. */
function roundTrip(rows, cols = columns) {
  const csv = toCsv(rows, cols);
  const headers = cols.map((c) => (typeof c === 'string' ? c : c.label));
  return { csv, m: matrix(parseCsv(csv), headers) };
}

const expectRoundTrip = (rows) => {
  const { m } = roundTrip(rows);
  expect(m[0]).toEqual(['ID', 'Name', 'Note']);
  expect(m.slice(1)).toEqual(rows.map((r) => [String(r.id), r.name, r.note]));
};

describe('admin/csv', () => {
  describe('toCsv()', () => {
    it('writes a header row from column labels', () => {
      const csv = toCsv([], columns);
      expect(csv.split(/\r?\n/)[0]).toBe('ID,Name,Note');
    });

    it('writes simple values unquoted', () => {
      const csv = toCsv([{ id: 1, name: 'Mug', note: 'ok' }], columns);
      expect(csv.split(/\r?\n/)[1]).toBe('1,Mug,ok');
    });

    it('quotes values containing commas', () => {
      const csv = toCsv([{ id: 1, name: 'Cups, set of 4', note: '' }], columns);
      expect(csv).toContain('"Cups, set of 4"');
    });

    it('doubles embedded quotes', () => {
      const csv = toCsv([{ id: 1, name: 'The "Best" Mug', note: '' }], columns);
      expect(csv).toContain('"The ""Best"" Mug"');
    });

    it('quotes values containing newlines', () => {
      const csv = toCsv([{ id: 1, name: 'Line1\nLine2', note: '' }], columns);
      expect(csv).toContain('"Line1\nLine2"');
    });

    it('writes null and undefined as empty fields', () => {
      const csv = toCsv([{ id: 1, name: null, note: undefined }], columns);
      expect(csv.split(/\r?\n/)[1]).toBe('1,,');
    });

    it('respects column order, not object key order', () => {
      const csv = toCsv([{ note: 'n', name: 'x', id: 7 }], columns);
      expect(csv.split(/\r?\n/)[1]).toBe('7,x,n');
    });

    it('ignores extra keys not listed in columns', () => {
      const csv = toCsv([{ id: 1, name: 'a', note: 'b', secret: 'hidden' }], columns);
      expect(csv).not.toContain('hidden');
    });

    it('accepts plain string keys as columns', () => {
      const csv = toCsv([{ a: 1, b: 2 }], ['a', 'b']);
      const lines = csv.split(/\r?\n/);
      expect(lines[1]).toBe('1,2');
    });
  });

  describe('parseCsv()', () => {
    it('parses a simple document', () => {
      const m = matrix(parseCsv('a,b\n1,2\n3,4'), ['a', 'b']);
      expect(m).toEqual([['a', 'b'], ['1', '2'], ['3', '4']]);
    });

    it('handles CRLF line endings', () => {
      const m = matrix(parseCsv('a,b\r\n1,2\r\n'), ['a', 'b']);
      expect(m).toEqual([['a', 'b'], ['1', '2']]);
    });

    it('ignores a trailing newline', () => {
      expect(matrix(parseCsv('a\n1\n'), ['a'])).toHaveLength(2);
    });

    it('parses quoted fields with commas, quotes and newlines', () => {
      const text = 'a,b\n"x, y","say ""hi"""\n"multi\nline",z';
      const m = matrix(parseCsv(text), ['a', 'b']);
      expect(m[1]).toEqual(['x, y', 'say "hi"']);
      expect(m[2]).toEqual(['multi\nline', 'z']);
    });

    it('keeps empty fields', () => {
      const m = matrix(parseCsv('a,b,c\n,,\n1,,3'), ['a', 'b', 'c']);
      expect(m[1]).toEqual(['', '', '']);
      expect(m[2]).toEqual(['1', '', '3']);
    });

    it('returns [] for empty input', () => {
      expect(parseCsv('')).toEqual([]);
    });

    it('handles a UTF-8 BOM', () => {
      const m = matrix(parseCsv('﻿a,b\n1,2'), ['a', 'b']);
      expect(m[0][0]).toBe('a');
    });
  });

  describe('round trip', () => {
    it('plain values', () => {
      expectRoundTrip([{ id: 1, name: 'Mug', note: 'blue' }, { id: 2, name: 'Plate', note: 'white' }]);
    });

    it('commas', () => {
      expectRoundTrip([{ id: 1, name: 'Salt, pepper', note: 'a,b,c' }]);
    });

    it('double quotes', () => {
      expectRoundTrip([{ id: 1, name: '"Quoted"', note: 'He said "yes", then "no"' }]);
    });

    it('newlines (LF and CRLF)', () => {
      expectRoundTrip([{ id: 1, name: 'two\nlines', note: 'win\r\nstyle' }]);
    });

    it('everything at once', () => {
      expectRoundTrip([{ id: 9, name: 'A, "B"\nC', note: '""' }]);
    });

    it('empty strings', () => {
      expectRoundTrip([{ id: 1, name: '', note: '' }]);
    });

    it('unicode', () => {
      expectRoundTrip([{ id: 1, name: 'Café crème ☕', note: '日本語 — ünïcödé' }]);
    });

    it('leading and trailing spaces survive', () => {
      expectRoundTrip([{ id: 1, name: '  padded  ', note: ' x' }]);
    });

    it('many rows', () => {
      const rows = Array.from({ length: 250 }, (_, i) => ({ id: i, name: `Item ${i}, "v${i}"`, note: i % 3 ? '' : `n\n${i}` }));
      expectRoundTrip(rows);
    });
  });

  describe.skipIf(!env.hasDom, 'needs Blob/URL/document')('downloadCsv()', () => {
    it('triggers a download without throwing', () => {
      const origCreate = URL.createObjectURL;
      const origRevoke = URL.revokeObjectURL;
      let created = 0;
      URL.createObjectURL = () => { created++; return 'blob:test'; };
      URL.revokeObjectURL = () => {};
      const origClick = HTMLAnchorElement.prototype.click;
      let clicked = 0;
      HTMLAnchorElement.prototype.click = function () { clicked++; };
      try {
        expect(() => downloadCsv('test.csv', 'a,b\n1,2')).not.toThrow();
        expect(created).toBe(1);
        expect(clicked).toBe(1);
      } finally {
        URL.createObjectURL = origCreate;
        URL.revokeObjectURL = origRevoke;
        HTMLAnchorElement.prototype.click = origClick;
      }
    });
  });
});
