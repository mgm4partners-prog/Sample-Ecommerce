/**
 * @file Client-side full-text search for the product catalog.
 *
 * Pipeline:
 *   normalize (lower-case, strip diacritics/punctuation)
 *     -> tokenize (split, drop stop-words)
 *     -> stem-lite (strip s / es / ing / ed, collapse doubled consonants)
 *
 * The index maps each stemmed term to the documents containing it together
 * with a field weight (name > brand > tags > category > description). Query
 * terms are matched three ways, each with a decreasing multiplier:
 *   exact term (1.0) > prefix of an indexed term (0.65) > Levenshtein <= 1
 *   for query terms of at least 4 characters (0.45).
 * Documents must match every query token (AND); if that yields nothing the
 * search falls back to OR semantics with a coverage penalty so that a typo in
 * one of several words still returns something useful.
 *
 * `buildIndex()` is pure; catalog.js caches the result (see getIndex there),
 * and this module additionally memoises the last index per products array.
 */

import { h } from '../core/dom.js';

/* ------------------------------------------------------------------------ */
/* Text processing                                                          */
/* ------------------------------------------------------------------------ */

/** Words that carry no meaning for product search. */
export const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into',
  'is', 'it', 'its', 'of', 'on', 'or', 'the', 'this', 'that', 'to', 'with',
  'your', 'you', 'our', 'we'
]);

/** Field weights used when indexing. Exported for tests / tuning. */
export const FIELD_WEIGHTS = Object.freeze({
  name: 10,
  brand: 6,
  tags: 4,
  category: 3,
  sku: 3,
  colors: 2,
  description: 1
});

const MATCH_EXACT = 1;
const MATCH_PREFIX = 0.65;
const MATCH_FUZZY = 0.45;

/**
 * Lower-case, remove diacritics and replace anything that is not a letter or
 * digit with a space.
 * @param {string} str
 * @returns {string}
 */
export function normalize(str) {
  if (str === null || str === undefined) return '';
  let s = String(str).toLowerCase();
  if (typeof s.normalize === 'function') {
    s = s.normalize('NFKD').replace(/[̀-ͯ]/g, '');
  }
  // Keep "t-shirt" -> "t shirt", "4k" intact, apostrophes dropped ("men's" -> "mens").
  return s.replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);
const NO_COLLAPSE = new Set(['l', 's', 'z']);

/**
 * Very small English stemmer ("stemming-lite"): strips -ing, -ed, -es, -s.
 * Never reduces a word below 3 characters, leaves numbers alone, and collapses
 * a doubled final consonant created by the strip ("running" -> "run").
 * @param {string} word normalised single word
 * @returns {string}
 */
export function stem(word) {
  let w = String(word || '');
  if (w.length <= 3 || /^\d+$/.test(w)) return w;

  let stripped = false;
  if (w.endsWith('ing') && w.length - 3 >= 3 && hasVowel(w.slice(0, -3))) {
    w = w.slice(0, -3);
    stripped = true;
  } else if (w.endsWith('ed') && w.length - 2 >= 3 && hasVowel(w.slice(0, -2))) {
    w = w.slice(0, -2);
    stripped = true;
  } else if (w.endsWith('ies') && w.length - 3 >= 2) {
    w = `${w.slice(0, -3)}y`; // batteries -> battery
  } else if (/(ss|x|z|ch|sh)es$/.test(w) && w.length - 2 >= 3) {
    w = w.slice(0, -2); // glasses -> glass, boxes -> box
  } else if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')
    && w.length - 1 >= 3) {
    w = w.slice(0, -1); // shoes -> shoe, cables -> cable
  }

  if (stripped && w.length >= 4) {
    const last = w[w.length - 1];
    if (last === w[w.length - 2] && !VOWELS.has(last) && !NO_COLLAPSE.has(last)) {
      w = w.slice(0, -1);
    }
  }
  return w;
}

function hasVowel(s) {
  for (const ch of s) if (VOWELS.has(ch) || ch === 'y') return true;
  return false;
}

/**
 * Tokenize free text into stemmed, stop-word free tokens (order preserved,
 * duplicates kept so callers can count frequency).
 * @param {string} str
 * @returns {string[]}
 */
export function tokenize(str) {
  const norm = normalize(str);
  if (!norm) return [];
  const out = [];
  for (const raw of norm.split(' ')) {
    if (!raw || STOP_WORDS.has(raw)) continue;
    out.push(stem(raw));
  }
  return out;
}

/**
 * Levenshtein distance with an upper bound: returns `max + 1` as soon as the
 * distance is known to exceed `max` (cheap for the max=1 case we use).
 * @param {string} a
 * @param {string} b
 * @param {number} [max=Infinity]
 * @returns {number}
 */
export function levenshtein(a, b, max = Infinity) {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prev = new Array(lb + 1);
  let cur = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let rowMin = cur[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    [prev, cur] = [cur, prev];
  }
  return prev[lb];
}

/* ------------------------------------------------------------------------ */
/* Index                                                                    */
/* ------------------------------------------------------------------------ */

/**
 * @typedef {object} SearchIndex
 * @property {Map<string, Map<string, number>>} postings term -> (docId -> weight)
 * @property {string[]} vocab sorted list of all terms (for prefix lookups)
 * @property {Map<number, string[]>} byLength terms bucketed by length (fuzzy)
 * @property {Map<string, string>} names docId -> normalised name (phrase bonus)
 * @property {number} size number of indexed documents
 * @property {Map<string, Array>} cache recent query results
 */

/**
 * Build a search index for products.
 *
 * Brand/category names are not stored on products, so callers may pass lookup
 * maps; a `brandName` / `categoryName` property on the product is also used.
 *
 * @param {object[]} products
 * @param {{ brands?: Map<string,string>|object, categories?: Map<string,string>|object }} [lookups]
 *   id -> display name.
 * @returns {SearchIndex}
 */
export function buildIndex(products, lookups = {}) {
  const list = Array.isArray(products) ? products : [];
  if (!lookups || (!lookups.brands && !lookups.categories)) {
    const memo = indexMemo.get(list);
    if (memo && memo.len === list.length) return memo.index;
  }

  const brandName = lookupFn(lookups.brands);
  const catName = lookupFn(lookups.categories);
  /** @type {Map<string, Map<string, number>>} */
  const postings = new Map();
  const names = new Map();

  const add = (term, id, weight) => {
    if (!term) return;
    let docs = postings.get(term);
    if (!docs) {
      docs = new Map();
      postings.set(term, docs);
    }
    // Keep the best field weight for a term, plus a small bonus for repeats
    // (capped so long descriptions cannot dominate the name).
    const prev = docs.get(id);
    if (prev === undefined) docs.set(id, weight);
    else docs.set(id, Math.max(prev, weight) + Math.min(prev, weight) * 0.1);
  };

  const indexField = (text, id, weight, seen) => {
    for (const tok of tokenize(text)) {
      const key = `${tok}\u0000${weight}`;
      if (seen.has(key)) continue; // count a term once per field
      seen.add(key);
      add(tok, id, weight);
    }
  };

  for (const p of list) {
    if (!p || p.id === undefined || p.id === null) continue;
    const id = String(p.id);
    const seen = new Set();
    names.set(id, normalize(p.name));
    indexField(p.name, id, FIELD_WEIGHTS.name, seen);
    indexField(p.brandName || brandName(p.brandId), id, FIELD_WEIGHTS.brand, seen);
    indexField((p.tags || []).join(' '), id, FIELD_WEIGHTS.tags, seen);
    indexField(p.categoryName || catName(p.categoryId), id, FIELD_WEIGHTS.category, seen);
    indexField(p.sku, id, FIELD_WEIGHTS.sku, seen);
    indexField((p.colors || []).join(' '), id, FIELD_WEIGHTS.colors, seen);
    indexField(p.description, id, FIELD_WEIGHTS.description, seen);
  }

  const vocab = [...postings.keys()].sort();
  const byLength = new Map();
  for (const term of vocab) {
    const bucket = byLength.get(term.length);
    if (bucket) bucket.push(term);
    else byLength.set(term.length, [term]);
  }

  const index = { postings, vocab, byLength, names, size: names.size, cache: new Map() };
  if (!lookups || (!lookups.brands && !lookups.categories)) {
    indexMemo.set(list, { len: list.length, index });
  }
  return index;
}

/** Memo for buildIndex calls without lookups (keyed by the array). */
const indexMemo = new WeakMap();

function lookupFn(src) {
  if (!src) return () => '';
  if (src instanceof Map) return (id) => src.get(id) || '';
  if (typeof src === 'function') return (id) => src(id) || '';
  return (id) => (id !== undefined && id !== null ? src[id] || '' : '');
}

/**
 * Find the index range of vocab terms starting with `prefix` (binary search).
 * @param {string[]} vocab sorted
 * @param {string} prefix
 * @returns {string[]}
 */
function termsWithPrefix(vocab, prefix) {
  let lo = 0;
  let hi = vocab.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (vocab[mid] < prefix) lo = mid + 1;
    else hi = mid;
  }
  const out = [];
  for (let i = lo; i < vocab.length && vocab[i].startsWith(prefix); i++) {
    out.push(vocab[i]);
    if (out.length >= 200) break; // keep 1-2 letter prefixes bounded
  }
  return out;
}

/**
 * Expand a single query token to matching index terms with multipliers.
 * @param {SearchIndex} index
 * @param {string} token stemmed query token
 * @param {string} raw un-stemmed form (prefix matching uses it as well)
 * @returns {Map<string, number>} term -> multiplier (best per term)
 */
function expandToken(index, token, raw) {
  const out = new Map();
  const put = (term, m) => {
    if ((out.get(term) || 0) < m) out.set(term, m);
  };
  if (index.postings.has(token)) put(token, MATCH_EXACT);
  if (raw !== token && index.postings.has(raw)) put(raw, MATCH_EXACT);

  // Prefix: single characters only expand numeric tokens ("4" -> "4k").
  const prefixes = new Set([token, raw]);
  for (const pre of prefixes) {
    if (pre.length >= 2 || /^\d$/.test(pre)) {
      for (const term of termsWithPrefix(index.vocab, pre)) {
        if (term !== pre) {
          // Shorter completions are closer to what was typed.
          const closeness = pre.length / term.length;
          put(term, MATCH_PREFIX * (0.7 + 0.3 * closeness));
        }
      }
    }
  }

  // Fuzzy: Levenshtein <= 1 for tokens of at least 4 chars.
  if (token.length >= 4) {
    for (let len = token.length - 1; len <= token.length + 1; len++) {
      const bucket = index.byLength.get(len);
      if (!bucket) continue;
      for (const term of bucket) {
        if (out.has(term)) continue;
        if (levenshtein(token, term, 1) <= 1) put(term, MATCH_FUZZY);
      }
    }
  }
  return out;
}

/**
 * Search the index.
 * @param {SearchIndex} index from buildIndex()
 * @param {string} q raw query
 * @returns {{id: string, score: number}[]} sorted by score desc, then id.
 */
export function searchIndex(index, q) {
  if (!index || !index.postings) return [];
  const norm = normalize(q);
  if (!norm) return [];
  const cached = index.cache && index.cache.get(norm);
  if (cached) return cached.map((r) => ({ ...r }));

  const rawWords = norm.split(' ').filter((w) => w && !STOP_WORDS.has(w));
  // Query made only of stop words ("the") -> search for them literally.
  const words = rawWords.length ? rawWords : norm.split(' ').filter(Boolean);
  const tokens = words.map((w) => ({ raw: w, stem: stem(w) }));

  /** docId -> { score, matched:Set<tokenIndex> } */
  const acc = new Map();
  tokens.forEach((tok, ti) => {
    const expansions = expandToken(index, tok.stem, tok.raw);
    // Best contribution per document for this token.
    const best = new Map();
    for (const [term, mult] of expansions) {
      const docs = index.postings.get(term);
      if (!docs) continue;
      for (const [docId, weight] of docs) {
        const s = weight * mult;
        if ((best.get(docId) || 0) < s) best.set(docId, s);
      }
    }
    for (const [docId, s] of best) {
      let entry = acc.get(docId);
      if (!entry) {
        entry = { score: 0, matched: new Set() };
        acc.set(docId, entry);
      }
      entry.score += s;
      entry.matched.add(ti);
    }
  });

  const need = tokens.length;
  let results = [];
  for (const [id, e] of acc) {
    if (e.matched.size === need) results.push({ id, score: e.score });
  }
  if (!results.length && need > 1) {
    // OR fallback with coverage penalty.
    for (const [id, e] of acc) {
      const coverage = e.matched.size / need;
      results.push({ id, score: e.score * coverage * 0.5 });
    }
  }

  // Phrase / prefix bonuses on the product name.
  for (const r of results) {
    const name = index.names.get(r.id) || '';
    if (name === norm) r.score += 25;
    else if (name.startsWith(norm)) r.score += 12;
    else if (need > 1 && name.includes(norm)) r.score += 8;
    r.score = Math.round(r.score * 1000) / 1000;
  }

  results.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (index.cache) {
    if (index.cache.size >= 100) index.cache.delete(index.cache.keys().next().value);
    index.cache.set(norm, results.map((r) => ({ ...r })));
  }
  return results;
}

/* ------------------------------------------------------------------------ */
/* Highlighting                                                             */
/* ------------------------------------------------------------------------ */

/**
 * Does a single word of displayed text match any query token?
 * @param {string} word original word
 * @param {{raw:string, stem:string}[]} tokens
 * @returns {boolean}
 */
function wordMatches(word, tokens) {
  const n = normalize(word).replace(/ /g, '');
  if (!n) return false;
  const s = stem(n);
  for (const t of tokens) {
    if (n.startsWith(t.raw) || n.startsWith(t.stem) || s === t.stem) return true;
    if (t.stem.length >= 4 && Math.abs(s.length - t.stem.length) <= 1
      && levenshtein(s, t.stem, 1) <= 1) return true;
  }
  return false;
}

/**
 * Split `text` into segments marking the words that match `q`. Pure helper
 * behind highlight(), exported for tests and non-DOM callers.
 * @param {string} text
 * @param {string} q
 * @returns {{text: string, match: boolean}[]}
 */
export function highlightSegments(text, q) {
  const str = text === null || text === undefined ? '' : String(text);
  const tokens = normalize(q).split(' ').filter((w) => w && !STOP_WORDS.has(w))
    .map((w) => ({ raw: w, stem: stem(w) }));
  if (!str || !tokens.length) return str ? [{ text: str, match: false }] : [];

  const segments = [];
  const re = /[\p{L}\p{N}'’]+|[^\p{L}\p{N}'’]+/gu;
  let m;
  while ((m = re.exec(str)) !== null) {
    const part = m[0];
    const isWord = /[\p{L}\p{N}]/u.test(part);
    const match = isWord && wordMatches(part, tokens);
    const last = segments[segments.length - 1];
    if (last && last.match === match && !match) last.text += part;
    else segments.push({ text: part, match });
  }
  return segments;
}

/**
 * Render `text` with words matching `q` wrapped in `<mark>`. Text is inserted
 * as text nodes (never innerHTML), so it is safe for user data.
 * @param {string} text
 * @param {string} q
 * @returns {HTMLElement} `<span class="c-highlight">`
 */
export function highlight(text, q) {
  const children = highlightSegments(text, q).map((seg) => (seg.match
    ? h('mark', { class: 'c-highlight__mark' }, seg.text)
    : seg.text));
  return h('span', { class: 'c-highlight' }, ...children);
}
