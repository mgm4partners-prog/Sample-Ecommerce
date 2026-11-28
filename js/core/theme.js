/**
 * @file theme.js — light/dark theme handling. The theme is applied as
 * `data-theme` on <html> and persisted; without a saved choice the OS
 * preference is followed (and tracked live).
 */

import { storage } from './storage.js';
import { bus } from './events.js';

const KEY = 'theme';
let mediaQuery = null;

/** @returns {'light'|'dark'} system preference */
function systemTheme() {
  try {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/**
 * Apply a theme to the document.
 * @param {'light'|'dark'} theme
 */
function apply(theme) {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0f1115' : '#ffffff');
}

/**
 * Current theme.
 * @returns {'light'|'dark'}
 */
export function getTheme() {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'light' || attr === 'dark') return attr;
  const saved = storage.get(KEY, null);
  return saved === 'dark' || saved === 'light' ? saved : systemTheme();
}

/**
 * Explicitly set the theme (persisted).
 * @param {'light'|'dark'} theme
 */
export function setTheme(theme) {
  const t = theme === 'dark' ? 'dark' : 'light';
  storage.set(KEY, t);
  apply(t);
  bus.emit('theme:changed', t);
}

/**
 * Apply saved or system theme; call once at startup.
 * @returns {'light'|'dark'}
 */
export function initTheme() {
  const saved = storage.get(KEY, null);
  const theme = saved === 'dark' || saved === 'light' ? saved : systemTheme();
  apply(theme);
  if (!mediaQuery && window.matchMedia) {
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => {
      if (storage.get(KEY, null)) return; // user choice wins
      const t = e.matches ? 'dark' : 'light';
      apply(t);
      bus.emit('theme:changed', t);
    };
    if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', onChange);
    else if (mediaQuery.addListener) mediaQuery.addListener(onChange);
  }
  return theme;
}

/**
 * Switch between light and dark.
 * @returns {'light'|'dark'} the new theme
 */
export function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  setTheme(next);
  return next;
}
