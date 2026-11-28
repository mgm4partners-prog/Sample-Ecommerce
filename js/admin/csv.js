/**
 * ShopLite admin — CSV utilities.
 *
 * RFC 4180-compatible serialisation and parsing with no dependencies:
 *  - `toCsv(rows, columns)` turns an array of objects into CSV text,
 *    quoting any field that contains a delimiter, quote, or line break.
 *  - `downloadCsv(filename, csv)` triggers a browser download (with a UTF-8
 *    BOM so spreadsheet apps detect the encoding correctly).
 *  - `parseCsv(text)` parses CSV text into an array of string arrays and
 *    correctly handles quoted fields, escaped quotes ("") and embedded
 *    newlines (CRLF, LF or CR).
 *
 * @module admin/csv
 */

/** Characters that force a field to be quoted. */
const NEEDS_QUOTES = /[",\r\n]|^\s|\s$/;

/**
 * Leading characters that spreadsheet applications interpret as formulas.
 * Prefixing them with a single quote neutralises CSV/formula injection.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * Convert any value into a CSV-safe string field.
 * @param {*} value
 * @param {{ guardFormulas?: boolean }} [opts]
 * @returns {string}
 */
export function csvField(value, opts = {}) {
  if (value === null || value === undefined) return '';
  let str;
  if (value instanceof Date) str = value.toISOString();
  else if (Array.isArray(value)) str = value.join('; ');
  else if (typeof value === 'object') str = JSON.stringify(value);
  else str = String(value);
  // Numbers are never formula-guarded (a negative number must stay numeric).
  if (opts.guardFormulas && typeof value === 'string' && FORMULA_START.test(str)) {
    str = `'${str}`;
  }
  if (NEEDS_QUOTES.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Normalise the `columns` argument of {@link toCsv}.
 * Accepts strings (`'name'`) or descriptors (`{ key, label, value }`).
 * @param {Array<string|{key:string,label?:string,value?:Function}>|undefined} columns
 * @param {object[]} rows
 * @returns {{key:string,label:string,value:(row:object)=>*}[]}
 */
function normaliseColumns(columns, rows) {
  if (!columns || !columns.length) {
    // Derive from the union of keys in all rows, preserving first-seen order.
    const keys = [];
    const seen = new Set();
    for (const row of rows) {
      for (const k of Object.keys(row || {})) {
        if (!seen.has(k)) { seen.add(k); keys.push(k); }
      }
    }
    columns = keys;
  }
  return columns.map((c) => {
    if (typeof c === 'string') return { key: c, label: c, value: (r) => r?.[c] };
    const key = c.key;
    return {
      key,
      label: c.label ?? key,
      value: typeof c.value === 'function' ? c.value : (r) => r?.[key],
    };
  });
}

/**
 * Serialise rows to CSV text.
 *
 * @example
 *   toCsv([{ a: 1, b: 'x,y' }], ['a', 'b'])          // 'a,b\r\n1,"x,y"'
 *   toCsv(rows, [{ key: 'price', label: 'Price', value: r => r.price / 100 }])
 *
 * @param {object[]} rows                  Data rows.
 * @param {Array<string|{key:string,label?:string,value?:(row:object)=>*}>} [columns]
 *        Column keys or descriptors. Defaults to the union of row keys.
 * @param {{ delimiter?: string, header?: boolean, guardFormulas?: boolean }} [options]
 * @returns {string} CSV text using CRLF line endings.
 */
export function toCsv(rows, columns, options = {}) {
  const { header = true, guardFormulas = true } = options;
  const list = Array.isArray(rows) ? rows : [];
  const cols = normaliseColumns(columns, list);
  const lines = [];
  if (header) lines.push(cols.map((c) => csvField(c.label)).join(','));
  for (const row of list) {
    lines.push(cols.map((c) => csvField(c.value(row), { guardFormulas })).join(','));
  }
  return lines.join('\r\n');
}

/**
 * Trigger a download of CSV text in the browser.
 * @param {string} filename  Suggested file name (".csv" appended if missing).
 * @param {string} csv       CSV text.
 */
export function downloadCsv(filename, csv) {
  const name = /\.csv$/i.test(filename) ? filename : `${filename}.csv`;
  // BOM makes Excel open UTF-8 files correctly.
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke on the next tick so the download has a chance to start.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Parse CSV text into rows of string fields.
 *
 * Handles:
 *  - quoted fields with embedded delimiters, quotes ("") and newlines
 *  - CRLF, LF and lone CR line endings
 *  - a leading UTF-8 BOM
 *  - a trailing newline (no empty final row is produced)
 *
 * @param {string} text
 * @param {{ delimiter?: string, skipEmptyLines?: boolean }} [options]
 * @returns {string[][]}
 */
export function parseCsv(text, options = {}) {
  const { delimiter = ',', skipEmptyLines = true } = options;
  const src = String(text ?? '').replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const n = src.length;

  const endField = () => { row.push(field); field = ''; };
  const endRow = () => {
    endField();
    const isEmpty = row.length === 1 && row[0] === '';
    if (!(skipEmptyLines && isEmpty)) rows.push(row);
    row = [];
  };

  while (i < n) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i += 1; continue;
      }
      field += ch; i += 1; continue;
    }
    if (ch === '"' && field === '') { inQuotes = true; i += 1; continue; }
    if (ch === delimiter) { endField(); i += 1; continue; }
    if (ch === '\r') {
      endRow();
      i += src[i + 1] === '\n' ? 2 : 1;
      continue;
    }
    if (ch === '\n') { endRow(); i += 1; continue; }
    field += ch; i += 1;
  }
  // Flush the final field/row unless the input ended exactly on a newline.
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

/**
 * Parse CSV whose first row is a header into an array of objects.
 * Header names are trimmed; missing trailing cells become ''.
 * @param {string} text
 * @param {{ delimiter?: string }} [options]
 * @returns {{ headers: string[], records: Record<string,string>[] }}
 */
export function parseCsvObjects(text, options = {}) {
  const rows = parseCsv(text, options);
  if (!rows.length) return { headers: [], records: [] };
  const headers = rows[0].map((h) => h.trim());
  const records = rows.slice(1).map((cells) => {
    const rec = {};
    headers.forEach((hName, idx) => { rec[hName] = (cells[idx] ?? '').trim(); });
    return rec;
  });
  return { headers, records };
}
