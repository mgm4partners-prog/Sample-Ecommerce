/**
 * @file db.js — tiny mock "backend": named tables persisted to storage.
 *
 * Each table is stored as a single JSON array under `db:<name>`. An in-memory
 * cache avoids re-parsing on every read; writes go straight through.
 */

import { storage } from './storage.js';
import { uid, deepClone } from './utils.js';

const TABLE_PREFIX = 'db:';
const META_KEY = 'db:__meta';

/** @type {Map<string, Function>} tableName -> seeder returning rows */
const seeders = new Map();
/** @type {Map<string, Table>} */
const tables = new Map();

/**
 * A collection of records with string `id`s.
 */
export class Table {
  /** @param {string} name */
  constructor(name) {
    this.name = name;
    this._key = TABLE_PREFIX + name;
    /** @type {Object[]|null} */
    this._cache = null;
  }

  /** @private */
  _rows() {
    // Re-read if storage was wiped (storage.clearAll) since we cached.
    if (!this._cache || this._gen !== storage.generation) {
      const rows = storage.get(this._key, []);
      this._cache = Array.isArray(rows) ? rows : [];
      this._gen = storage.generation;
    }
    return this._cache;
  }

  /** @private */
  _save(rows) {
    this._cache = rows;
    this._gen = storage.generation;
    storage.set(this._key, rows);
  }

  /**
   * All rows (deep copies, so callers can't mutate the store accidentally).
   * @returns {Object[]}
   */
  all() {
    return deepClone(this._rows());
  }

  /**
   * Find a row by id.
   * @param {string} id
   * @returns {Object|null}
   */
  find(id) {
    const row = this._rows().find((r) => r.id === id);
    return row ? deepClone(row) : null;
  }

  /**
   * Rows matching a predicate.
   * @param {(row: Object) => boolean} predicateFn
   * @returns {Object[]}
   */
  where(predicateFn) {
    return deepClone(this._rows().filter(predicateFn));
  }

  /**
   * Insert a row. Adds `id` (if missing), `createdAt` (if missing) and `updatedAt`.
   * @param {Object} obj
   * @returns {Object} the stored row
   */
  insert(obj) {
    const now = new Date().toISOString();
    const row = {
      ...deepClone(obj),
      id: obj && obj.id ? String(obj.id) : uid(this.name.slice(0, 2) + '_'),
      createdAt: (obj && obj.createdAt) || now,
      updatedAt: now,
    };
    const rows = [...this._rows(), row];
    this._save(rows);
    return deepClone(row);
  }

  /**
   * Merge a patch into a row.
   * @param {string} id
   * @param {Object} patch
   * @returns {Object|null} updated row or null when not found
   */
  update(id, patch) {
    const rows = this._rows();
    const idx = rows.findIndex((r) => r.id === id);
    if (idx < 0) return null;
    const updated = { ...rows[idx], ...deepClone(patch), id, updatedAt: new Date().toISOString() };
    const next = [...rows];
    next[idx] = updated;
    this._save(next);
    return deepClone(updated);
  }

  /**
   * Delete a row.
   * @param {string} id
   * @returns {boolean} whether a row was removed
   */
  remove(id) {
    const rows = this._rows();
    const next = rows.filter((r) => r.id !== id);
    if (next.length === rows.length) return false;
    this._save(next);
    return true;
  }

  /** @returns {number} */
  count() {
    return this._rows().length;
  }

  /** Delete every row. */
  clear() {
    this._save([]);
  }

  /**
   * Insert rows only if the table is empty.
   * @param {Object[]} rows
   * @returns {boolean} whether seeding happened
   */
  seed(rows) {
    if (this.count() > 0) return false;
    this.replaceAll(rows);
    return true;
  }

  /**
   * Replace the table contents. Rows lacking `id` get one.
   * @param {Object[]} rows
   */
  replaceAll(rows) {
    const now = new Date().toISOString();
    const prepared = (rows || []).map((r) => ({
      ...r,
      id: r.id ? String(r.id) : uid(this.name.slice(0, 2) + '_'),
      createdAt: r.createdAt || now,
      updatedAt: r.updatedAt || r.createdAt || now,
    }));
    this._save(deepClone(prepared));
  }

  /** Drop the in-memory cache (forces a re-read from storage). */
  invalidate() {
    this._cache = null;
  }
}

/** Track known table names so reset() can wipe tables without seeders too. */
function rememberTable(name) {
  const meta = storage.get(META_KEY, { tables: [] });
  if (!meta.tables.includes(name)) {
    meta.tables.push(name);
    storage.set(META_KEY, meta);
  }
}

export const db = {
  /**
   * Get (or lazily create) a table handle.
   * @param {string} name
   * @returns {Table}
   */
  table(name) {
    if (!tables.has(name)) {
      tables.set(name, new Table(name));
      rememberTable(name);
    }
    return tables.get(name);
  },

  /**
   * Register a function that returns seed rows for a table. Seeders run in
   * registration order.
   * @param {string} tableName
   * @param {() => Object[]} fn
   */
  registerSeeder(tableName, fn) {
    seeders.set(tableName, fn);
  },

  /**
   * Seed any registered table that is currently empty.
   * @returns {string[]} names of tables that were seeded
   */
  ensureSeeded() {
    const seeded = [];
    for (const [name, fn] of seeders) {
      const t = this.table(name);
      if (t.count() === 0) {
        try {
          const rows = fn();
          if (Array.isArray(rows) && rows.length) {
            t.replaceAll(rows);
            seeded.push(name);
          }
        } catch (err) {
          console.error(`[db] seeder for "${name}" failed:`, err);
        }
      }
    }
    return seeded;
  },

  /** Wipe all tables and re-seed via registered seeders. */
  reset() {
    const meta = storage.get(META_KEY, { tables: [] });
    const names = new Set([...meta.tables, ...tables.keys(), ...seeders.keys()]);
    for (const name of names) this.table(name).clear();
    this.ensureSeeded();
  },

  /** @returns {string[]} known table names */
  tableNames() {
    const meta = storage.get(META_KEY, { tables: [] });
    return [...new Set([...meta.tables, ...tables.keys()])];
  },
};

/**
 * Simulated network latency.
 * @param {number} [ms=120]
 * @returns {Promise<void>}
 */
export function delay(ms = 120) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default db;
