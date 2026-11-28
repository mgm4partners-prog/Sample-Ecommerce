/**
 * ShopLite admin — hand-written SVG charts (no libraries).
 *
 * Every chart factory has the signature `(data, options) -> SVGElement`.
 * Charts are responsive: they render into a fixed `viewBox` and scale to
 * their container's width (`width: 100%; height: auto`). All colours come
 * from CSS custom properties (design tokens) applied through inline
 * `style`, so charts follow the light/dark theme automatically.
 *
 * Exports:
 *  - lineChart(data, options)   multi-series line chart with optional dots
 *  - areaChart(data, options)   line chart with gradient fill (optionally stacked)
 *  - barChart(data, options)    grouped / stacked, vertical / horizontal bars
 *  - donutChart(data, options)  donut with legend and interactive centre label
 *  - sparkline(values, options) tiny inline trend line
 *  - niceTicks(min, max, count) "nice" axis tick computation (exported for tests)
 *  - compactNumber(n)           1.2k / 3.4M formatter
 *
 * Data formats accepted by line/area/bar charts:
 *  1. `[{ label, value }]`                         single series
 *  2. `[{ date, revenue, orders }]` + `options.keys: ['revenue', ...]`
 *     (or `[{ key, name, color? }]`) with `options.xKey` (default label|date|x)
 *  3. `{ labels: string[], series: [{ name, values: number[], color? }] }`
 *  4. `number[]`
 *
 * @module admin/charts
 */

const NS = 'http://www.w3.org/2000/svg';

/** Series colour palette, expressed purely with design tokens. */
export const PALETTE = [
  'var(--color-primary)',
  'var(--color-accent)',
  'var(--color-success)',
  'var(--color-warning)',
  'var(--color-info)',
  'var(--color-danger)',
  'var(--color-muted)',
];

/** Monotonic counter used to create unique ids for gradients/clip paths. */
let chartSeq = 0;

/**
 * Pick a palette colour for series index `i`.
 * @param {number} i
 * @returns {string} CSS colour expression
 */
export function seriesColor(i) {
  return PALETTE[((i % PALETTE.length) + PALETTE.length) % PALETTE.length];
}

/* ------------------------------------------------------------------------ */
/* SVG helpers                                                               */
/* ------------------------------------------------------------------------ */

/**
 * Create an SVG element.
 * @param {string} tag
 * @param {Record<string, *>} [attrs]  attribute map; `style` may be a string or object.
 * @param {Array<Node|string|null|false>} [children]
 * @returns {SVGElement}
 */
function s(tag, attrs = {}, children = []) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sv !== null && sv !== undefined) el.style.setProperty(sk, String(sv));
      }
    } else if (k === 'text') {
      el.textContent = String(v);
    } else {
      el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const c of [].concat(children)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

/** Round to 2 decimals to keep SVG path strings short. */
const r2 = (n) => Math.round(n * 100) / 100;

/** Rough text width estimate (px) for an 11px system font. */
const textWidth = (str, size = 11) => String(str).length * size * 0.6;

/**
 * Format a number compactly: 950 -> "950", 1234 -> "1.2k", 2500000 -> "2.5M".
 * @param {number} n
 * @returns {string}
 */
export function compactNumber(n) {
  if (!Number.isFinite(n)) return '–';
  const abs = Math.abs(n);
  const units = [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']];
  for (const [base, suffix] of units) {
    if (abs >= base) {
      const v = n / base;
      return `${v.toFixed(Math.abs(v) >= 10 ? 0 : 1).replace(/\.0$/, '')}${suffix}`;
    }
  }
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(abs < 1 ? 2 : 1).replace(/\.?0+$/, '');
}

/* ------------------------------------------------------------------------ */
/* Scales & ticks                                                            */
/* ------------------------------------------------------------------------ */

/**
 * Heckbert's "nice number" — rounds `range` to 1, 2, 5 or 10 × 10^k.
 * @param {number} range
 * @param {boolean} round  round to nearest (true) or take ceiling (false)
 * @returns {number}
 */
function niceNum(range, round) {
  if (range <= 0 || !Number.isFinite(range)) return 1;
  const exp = Math.floor(Math.log10(range));
  const f = range / 10 ** exp;
  let nf;
  if (round) nf = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10;
  else nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return nf * 10 ** exp;
}

/**
 * Compute "nice" axis ticks covering [min, max].
 * @param {number} min
 * @param {number} max
 * @param {number} [count=5] desired number of ticks (approximate)
 * @returns {{ min:number, max:number, step:number, ticks:number[] }}
 */
export function niceTicks(min, max, count = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) { min = 0; max = 1; }
  if (min === max) {
    if (min === 0) { max = 1; } else if (min > 0) { min = 0; } else { max = 0; }
  }
  if (min > max) [min, max] = [max, min];
  const range = niceNum(max - min, false);
  const step = niceNum(range / Math.max(1, count - 1), true);
  const nMin = Math.floor(min / step) * step;
  const nMax = Math.ceil(max / step) * step;
  const ticks = [];
  // Use integer stepping to avoid floating point drift.
  const steps = Math.round((nMax - nMin) / step);
  for (let i = 0; i <= steps; i++) ticks.push(r2Precise(nMin + i * step, step));
  return { min: nMin, max: nMax, step, ticks };
}

/** Round `v` to the precision implied by `step` (avoids 0.30000000000000004). */
function r2Precise(v, step) {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  return Number(v.toFixed(Math.min(10, decimals)));
}

/**
 * Linear scale factory.
 * @param {[number, number]} domain
 * @param {[number, number]} range
 * @returns {(v:number)=>number}
 */
function linear([d0, d1], [r0, r1]) {
  const span = d1 - d0 || 1;
  return (v) => r0 + ((v - d0) / span) * (r1 - r0);
}

/* ------------------------------------------------------------------------ */
/* Data normalisation                                                        */
/* ------------------------------------------------------------------------ */

/**
 * Normalise any accepted data shape into `{ labels, series }`.
 * @param {*} data
 * @param {object} opts
 * @returns {{ labels: string[], series: {name:string, values:number[], color:string}[] }}
 */
function normaliseSeries(data, opts = {}) {
  let labels = [];
  let series = [];
  const xFormat = opts.xFormat || ((v) => String(v));

  if (data && !Array.isArray(data) && Array.isArray(data.series)) {
    labels = (data.labels || []).map((l) => xFormat(l));
    series = data.series.map((sr, i) => ({
      name: sr.name ?? `Series ${i + 1}`,
      values: (sr.values || []).map(Number),
      color: sr.color || seriesColor(i),
    }));
    // If labels are missing, use indices.
    const len = Math.max(0, ...series.map((sr) => sr.values.length));
    if (labels.length < len) labels = Array.from({ length: len }, (_, i) => labels[i] ?? String(i + 1));
  } else if (Array.isArray(data)) {
    if (data.every((d) => typeof d === 'number')) {
      labels = data.map((_, i) => String(i + 1));
      series = [{ name: opts.name || 'Value', values: data.slice(), color: opts.color || seriesColor(0) }];
    } else {
      const xKey = opts.xKey || ['label', 'date', 'x', 'name'].find((k) => data.some((d) => d && d[k] !== undefined)) || 'label';
      labels = data.map((d) => xFormat(d?.[xKey]));
      const keys = opts.keys && opts.keys.length
        ? opts.keys.map((k) => (typeof k === 'string' ? { key: k, name: k } : k))
        : [{ key: opts.yKey || (data.some((d) => d && d.value !== undefined) ? 'value' : 'y'), name: opts.name || 'Value' }];
      series = keys.map((k, i) => ({
        name: k.name ?? k.key,
        values: data.map((d) => Number(d?.[k.key]) || 0),
        color: k.color || (keys.length === 1 && opts.color) || seriesColor(i),
      }));
    }
  }
  // Allow overriding colours by index.
  if (Array.isArray(opts.colors)) {
    series.forEach((sr, i) => { if (opts.colors[i]) sr.color = opts.colors[i]; });
  }
  return { labels, series };
}

/* ------------------------------------------------------------------------ */
/* Shared chart scaffolding                                                  */
/* ------------------------------------------------------------------------ */

/**
 * Create the root <svg> with accessibility metadata.
 * @param {number} W
 * @param {number} H
 * @param {string} kind     css modifier, e.g. 'line'
 * @param {object} opts
 */
function rootSvg(W, H, kind, opts) {
  const svg = s('svg', {
    class: `a-chart a-chart--${kind}${opts.className ? ` ${opts.className}` : ''}`,
    viewBox: `0 0 ${W} ${H}`,
    preserveAspectRatio: 'xMidYMid meet',
    role: 'img',
    'aria-label': opts.ariaLabel || opts.title || `${kind} chart`,
    focusable: 'false',
  });
  if (opts.title) svg.appendChild(s('title', { text: opts.title }));
  return svg;
}

/** Render a "No data" placeholder chart. */
function emptyChart(W, H, kind, opts) {
  const svg = rootSvg(W, H, kind, opts);
  svg.classList.add('a-chart--empty');
  svg.appendChild(s('rect', {
    x: 0.5, y: 0.5, width: W - 1, height: H - 1, rx: 8,
    class: 'a-chart__empty-bg',
  }));
  svg.appendChild(s('text', {
    x: W / 2, y: H / 2, 'text-anchor': 'middle', 'dominant-baseline': 'middle',
    class: 'a-chart__empty-text', text: opts.emptyText || 'No data for this period',
  }));
  return svg;
}

/**
 * Draw a horizontal legend in a row starting at (x, y). Wraps onto new lines.
 * @returns {{ g: SVGGElement, height: number }}
 */
function drawLegend(items, x, y, maxWidth) {
  const g = s('g', { class: 'a-chart__legend' });
  let cx = x;
  let cy = y;
  const rowH = 18;
  for (const it of items) {
    const w = 14 + textWidth(it.name, 11) + 18;
    if (cx + w > x + maxWidth && cx > x) { cx = x; cy += rowH; }
    g.appendChild(s('rect', {
      x: cx, y: cy - 8, width: 10, height: 10, rx: 2,
      style: { fill: it.color },
    }));
    g.appendChild(s('text', { x: cx + 14, y: cy + 1, class: 'a-chart__legend-text', text: it.name }));
    cx += w;
  }
  return { g, height: cy - y + rowH };
}

/**
 * Tooltip implemented entirely in SVG: a rounded panel with a title and one
 * row per series. Returns an API to show/hide it at plot coordinates.
 * @param {SVGSVGElement} svg
 * @param {{W:number,H:number}} bounds
 */
function createTooltip(svg, { W, H }) {
  const g = s('g', { class: 'a-chart__tooltip', 'pointer-events': 'none', visibility: 'hidden' });
  const bg = s('rect', { class: 'a-chart__tooltip-bg', rx: 6 });
  const content = s('g');
  g.appendChild(bg);
  g.appendChild(content);
  svg.appendChild(g);

  return {
    /**
     * @param {number} x anchor x (svg units)
     * @param {number} y anchor y
     * @param {string} title
     * @param {{name:string, value:string, color?:string}[]} rows
     */
    show(x, y, title, rows) {
      while (content.firstChild) content.firstChild.remove();
      const pad = 8;
      const lineH = 16;
      let width = textWidth(title, 11) + pad * 2;
      content.appendChild(s('text', { x: pad, y: pad + 10, class: 'a-chart__tooltip-title', text: title }));
      rows.forEach((row, i) => {
        const ry = pad + 10 + (i + 1) * lineH;
        let tx = pad;
        if (row.color) {
          content.appendChild(s('circle', { cx: pad + 4, cy: ry - 4, r: 4, style: { fill: row.color } }));
          tx += 12;
        }
        const label = `${row.name}: `;
        content.appendChild(s('text', { x: tx, y: ry, class: 'a-chart__tooltip-text' }, [
          label,
          s('tspan', { class: 'a-chart__tooltip-value', text: row.value }),
        ]));
        width = Math.max(width, tx + textWidth(label + row.value, 11) + pad);
      });
      const height = pad * 2 + 12 + rows.length * lineH;
      bg.setAttribute('width', r2(width));
      bg.setAttribute('height', r2(height));
      // Flip to the left of the anchor when there's no room on the right.
      let tx = x + 12;
      if (tx + width > W - 4) tx = x - 12 - width;
      tx = Math.max(4, tx);
      let ty = y - height / 2;
      ty = Math.max(4, Math.min(H - height - 4, ty));
      g.setAttribute('transform', `translate(${r2(tx)},${r2(ty)})`);
      g.setAttribute('visibility', 'visible');
    },
    hide() { g.setAttribute('visibility', 'hidden'); },
    raise() { svg.appendChild(g); },
  };
}

/**
 * Convert a pointer event to SVG user-space coordinates.
 * @param {SVGSVGElement} svg
 * @param {PointerEvent|MouseEvent} evt
 * @returns {{x:number,y:number}}
 */
function pointerToSvg(svg, evt) {
  const ctm = svg.getScreenCTM && svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const pt = svg.createSVGPoint();
  pt.x = evt.clientX;
  pt.y = evt.clientY;
  const p = pt.matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

/**
 * Build a path through points. `smooth` uses monotone cubic interpolation
 * (Fritsch–Carlson), which never overshoots — important for money charts.
 * @param {{x:number,y:number}[]} pts
 * @param {boolean} smooth
 * @returns {string}
 */
function linePath(pts, smooth) {
  if (!pts.length) return '';
  if (pts.length === 1) return `M${r2(pts[0].x)},${r2(pts[0].y)}`;
  if (!smooth || pts.length < 3) {
    return pts.map((p, i) => `${i ? 'L' : 'M'}${r2(p.x)},${r2(p.y)}`).join('');
  }
  const n = pts.length;
  const dx = [];
  const slope = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x;
    slope[i] = dx[i] === 0 ? 0 : (pts[i + 1].y - pts[i].y) / dx[i];
  }
  const m = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    m[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  }
  m[n - 1] = slope[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / slope[i];
    const b = m[i + 1] / slope[i];
    const h2 = a * a + b * b;
    if (h2 > 9) {
      const t = 3 / Math.sqrt(h2);
      m[i] = t * a * slope[i];
      m[i + 1] = t * b * slope[i];
    }
  }
  let d = `M${r2(pts[0].x)},${r2(pts[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const h3 = dx[i] / 3;
    d += `C${r2(pts[i].x + h3)},${r2(pts[i].y + m[i] * h3)} ${r2(pts[i + 1].x - h3)},${r2(pts[i + 1].y - m[i + 1] * h3)} ${r2(pts[i + 1].x)},${r2(pts[i + 1].y)}`;
  }
  return d;
}

/**
 * Choose which category labels to print so they don't collide.
 * @param {number} count number of labels
 * @param {number} space available pixels
 * @param {number} labelW approximate label width
 * @returns {number} print every Nth label
 */
function labelStride(count, space, labelW) {
  const fit = Math.max(1, Math.floor(space / Math.max(24, labelW + 8)));
  return Math.max(1, Math.ceil(count / fit));
}

/**
 * Draw y-axis gridlines + tick labels and the x baseline.
 * @returns {SVGGElement}
 */
function drawYAxis({ ticks, y, left, right, yFormat, showGrid = true }) {
  const g = s('g', { class: 'a-chart__axis a-chart__axis--y' });
  for (const t of ticks) {
    const ty = r2(y(t));
    if (showGrid) {
      g.appendChild(s('line', {
        x1: left, x2: right, y1: ty, y2: ty,
        class: t === 0 ? 'a-chart__grid a-chart__grid--zero' : 'a-chart__grid',
      }));
    }
    g.appendChild(s('text', {
      x: left - 8, y: ty, 'text-anchor': 'end', 'dominant-baseline': 'middle',
      class: 'a-chart__tick', text: yFormat(t),
    }));
  }
  return g;
}

/* ------------------------------------------------------------------------ */
/* Line & area charts                                                        */
/* ------------------------------------------------------------------------ */

/**
 * Shared implementation for line and area charts.
 * @param {*} data
 * @param {object} options
 * @param {'line'|'area'} kind
 * @returns {SVGSVGElement}
 */
function cartesianLine(data, options, kind) {
  const opts = {
    width: 640, height: 280, smooth: true, dots: kind === 'line', legend: undefined,
    yFormat: compactNumber, tooltipFormat: null, yTicks: 5, stacked: false, ...options,
  };
  const W = opts.width;
  const H = opts.height;
  const { labels, series } = normaliseSeries(data, opts);
  const n = labels.length;
  if (!n || !series.length) return emptyChart(W, H, kind, opts);

  const svg = rootSvg(W, H, kind, opts);
  const uid = `ac${++chartSeq}`;
  const showLegend = opts.legend ?? series.length > 1;
  const tipFormat = opts.tooltipFormat || opts.yFormat;

  // Stacking: transform values into cumulative tops for area charts.
  const stacked = kind === 'area' && opts.stacked && series.length > 1;
  const tops = series.map((sr) => sr.values.slice());
  if (stacked) {
    for (let si = 1; si < tops.length; si++) {
      for (let i = 0; i < n; i++) tops[si][i] = (tops[si][i] || 0) + (tops[si - 1][i] || 0);
    }
  }

  // Vertical extent.
  const all = tops.flat().filter(Number.isFinite);
  const dataMin = Math.min(0, ...all);
  const dataMax = Math.max(...all, 0);
  const scaleY = niceTicks(opts.yMin ?? dataMin, opts.yMax ?? dataMax, opts.yTicks);

  // Layout: legend on top, y labels on left.
  const maxTickW = Math.max(...scaleY.ticks.map((t) => textWidth(opts.yFormat(t))));
  const left = Math.ceil(maxTickW + 14);
  const right = W - 16;
  let top = 14;
  if (showLegend) {
    const legend = drawLegend(series, left, 16, right - left);
    svg.appendChild(legend.g);
    top += legend.height + 4;
  }
  const bottom = H - 28;
  const x = n === 1
    ? () => (left + right) / 2
    : linear([0, n - 1], [left, right]);
  const y = linear([scaleY.min, scaleY.max], [bottom, top]);

  // Defs: gradients for area fills, clip-path for reveal animation.
  const defs = s('defs');
  svg.appendChild(defs);
  if (kind === 'area') {
    series.forEach((sr, si) => {
      defs.appendChild(s('linearGradient', { id: `${uid}-g${si}`, x1: 0, x2: 0, y1: 0, y2: 1 }, [
        s('stop', { offset: '0%', style: { 'stop-color': sr.color, 'stop-opacity': stacked ? 0.55 : 0.32 } }),
        s('stop', { offset: '100%', style: { 'stop-color': sr.color, 'stop-opacity': stacked ? 0.25 : 0.02 } }),
      ]));
    });
  }

  svg.appendChild(drawYAxis({ ticks: scaleY.ticks, y, left, right, yFormat: opts.yFormat }));

  // X labels (thinned to avoid overlap).
  const xg = s('g', { class: 'a-chart__axis a-chart__axis--x' });
  const longest = Math.max(...labels.map((l) => textWidth(l)));
  const stride = labelStride(n, right - left, longest);
  labels.forEach((lab, i) => {
    if (i % stride !== 0 && i !== n - 1) return;
    // Avoid the last label colliding with the previous printed one.
    if (i === n - 1 && i % stride !== 0 && (n - 1) % stride < stride / 2) return;
    xg.appendChild(s('text', {
      x: r2(x(i)), y: bottom + 18, 'text-anchor': n === 1 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle',
      class: 'a-chart__tick', text: lab,
    }));
  });
  xg.appendChild(s('line', { x1: left, x2: right, y1: bottom, y2: bottom, class: 'a-chart__baseline' }));
  svg.appendChild(xg);

  // Series paths. Draw stacked areas from the top series down so lower ones are visible.
  const plot = s('g', { class: 'a-chart__plot' });
  svg.appendChild(plot);
  const pointsBySeries = tops.map((vals) => vals.map((v, i) => ({ x: x(i), y: y(v) })));
  const order = stacked ? series.map((_, i) => i).reverse() : series.map((_, i) => i);
  for (const si of order) {
    const sr = series[si];
    const pts = pointsBySeries[si];
    const d = linePath(pts, opts.smooth);
    if (kind === 'area') {
      let floor;
      if (stacked && si > 0) {
        // Close the shape against the series beneath (reverse order).
        const below = pointsBySeries[si - 1].slice().reverse();
        floor = linePath(below, opts.smooth).replace(/^M/, 'L');
      } else {
        floor = `L${r2(pts[pts.length - 1].x)},${r2(y(Math.max(0, scaleY.min)))}L${r2(pts[0].x)},${r2(y(Math.max(0, scaleY.min)))}`;
      }
      plot.appendChild(s('path', {
        d: `${d}${floor}Z`, class: 'a-chart__area', style: { fill: `url(#${uid}-g${si})` },
      }));
    }
    plot.appendChild(s('path', {
      d, class: 'a-chart__line', style: { stroke: sr.color }, 'data-series': si,
    }));
    if (opts.dots && n <= 60) {
      for (const p of pts) {
        plot.appendChild(s('circle', { cx: r2(p.x), cy: r2(p.y), r: 2.75, class: 'a-chart__dot', style: { stroke: sr.color } }));
      }
    }
  }

  // Hover interaction: guide line + focus dots + tooltip.
  const guide = s('line', { y1: top, y2: bottom, class: 'a-chart__guide', visibility: 'hidden' });
  svg.appendChild(guide);
  const focus = series.map((sr) => {
    const c = s('circle', { r: 4.5, class: 'a-chart__focus', style: { fill: sr.color }, visibility: 'hidden' });
    svg.appendChild(c);
    return c;
  });
  const tip = createTooltip(svg, { W, H });
  const overlay = s('rect', {
    x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top),
    class: 'a-chart__overlay', fill: 'transparent',
  });
  svg.appendChild(overlay);
  tip.raise();

  const showAt = (i) => {
    const gx = r2(x(i));
    guide.setAttribute('x1', gx);
    guide.setAttribute('x2', gx);
    guide.setAttribute('visibility', 'visible');
    focus.forEach((c, si) => {
      c.setAttribute('cx', gx);
      c.setAttribute('cy', r2(pointsBySeries[si][i].y));
      c.setAttribute('visibility', 'visible');
    });
    const rows = series.map((sr) => ({ name: sr.name, value: tipFormat(sr.values[i]), color: sr.color }));
    if (stacked) rows.push({ name: 'Total', value: tipFormat(tops[tops.length - 1][i]) });
    const anchorY = Math.min(...pointsBySeries.map((p) => p[i].y));
    tip.show(x(i), anchorY, opts.tooltipTitle ? opts.tooltipTitle(labels[i], i) : labels[i], rows);
  };
  const hideAll = () => {
    guide.setAttribute('visibility', 'hidden');
    focus.forEach((c) => c.setAttribute('visibility', 'hidden'));
    tip.hide();
  };
  overlay.addEventListener('pointermove', (evt) => {
    const p = pointerToSvg(svg, evt);
    const i = n === 1 ? 0 : Math.round(((p.x - left) / (right - left)) * (n - 1));
    showAt(Math.max(0, Math.min(n - 1, i)));
  });
  overlay.addEventListener('pointerleave', hideAll);

  // Keyboard access: arrow keys move through points.
  svg.setAttribute('tabindex', '0');
  let kIndex = -1;
  svg.addEventListener('keydown', (evt) => {
    if (evt.key === 'ArrowRight' || evt.key === 'ArrowLeft') {
      evt.preventDefault();
      kIndex = Math.max(0, Math.min(n - 1, kIndex + (evt.key === 'ArrowRight' ? 1 : -1)));
      showAt(kIndex);
    } else if (evt.key === 'Escape') { hideAll(); kIndex = -1; }
  });
  svg.addEventListener('blur', hideAll);

  return svg;
}

/**
 * Multi-series line chart with axes, nice ticks, gridlines, legend and tooltips.
 *
 * @param {*} data  see module docs for accepted shapes
 * @param {{
 *   width?: number, height?: number, smooth?: boolean, dots?: boolean,
 *   legend?: boolean, keys?: Array<string|{key:string,name?:string,color?:string}>,
 *   xKey?: string, xFormat?: (v:*)=>string, yFormat?: (n:number)=>string,
 *   tooltipFormat?: (n:number)=>string, colors?: string[], title?: string,
 *   yMin?: number, yMax?: number, yTicks?: number
 * }} [options]
 * @returns {SVGSVGElement}
 */
export function lineChart(data, options = {}) {
  return cartesianLine(data, options, 'line');
}

/**
 * Area chart (gradient-filled line chart). Set `options.stacked` to stack series.
 * Accepts the same options as {@link lineChart}.
 * @param {*} data
 * @param {object} [options]
 * @returns {SVGSVGElement}
 */
export function areaChart(data, options = {}) {
  return cartesianLine(data, options, 'area');
}

/* ------------------------------------------------------------------------ */
/* Bar chart                                                                 */
/* ------------------------------------------------------------------------ */

/**
 * Bar chart: vertical or horizontal, grouped or stacked, single or multi-series.
 *
 * @param {*} data  see module docs for accepted shapes
 * @param {{
 *   width?: number, height?: number, horizontal?: boolean, stacked?: boolean,
 *   legend?: boolean, keys?: Array<string|object>, xKey?: string,
 *   yFormat?: (n:number)=>string, tooltipFormat?: (n:number)=>string,
 *   colors?: string[], title?: string, valueLabels?: boolean, maxLabelChars?: number
 * }} [options]
 * @returns {SVGSVGElement}
 */
export function barChart(data, options = {}) {
  const opts = {
    width: 640, height: 280, horizontal: false, stacked: false, legend: undefined,
    yFormat: compactNumber, tooltipFormat: null, yTicks: 5, valueLabels: false, maxLabelChars: 22,
    ...options,
  };
  const W = opts.width;
  const { labels, series } = normaliseSeries(data, opts);
  const n = labels.length;
  // Horizontal charts grow with the number of categories by default.
  const H = options.height ?? (opts.horizontal ? Math.max(160, n * (series.length > 1 && !opts.stacked ? 34 : 28) + 60) : 280);
  if (!n || !series.length) return emptyChart(W, H, 'bar', opts);

  const svg = rootSvg(W, H, 'bar', opts);
  const showLegend = opts.legend ?? series.length > 1;
  const tipFormat = opts.tooltipFormat || opts.yFormat;
  const stacked = opts.stacked && series.length > 1;

  // Value extent.
  let maxV = 0;
  let minV = 0;
  for (let i = 0; i < n; i++) {
    if (stacked) {
      let pos = 0; let neg = 0;
      for (const sr of series) { const v = sr.values[i] || 0; if (v >= 0) pos += v; else neg += v; }
      maxV = Math.max(maxV, pos); minV = Math.min(minV, neg);
    } else {
      for (const sr of series) { maxV = Math.max(maxV, sr.values[i] || 0); minV = Math.min(minV, sr.values[i] || 0); }
    }
  }
  const scale = niceTicks(minV, maxV, opts.yTicks);
  const clip = (str) => (str.length > opts.maxLabelChars ? `${str.slice(0, opts.maxLabelChars - 1)}…` : str);

  let top = 14;
  if (showLegend) {
    const legend = drawLegend(series, 16, 16, W - 32);
    svg.appendChild(legend.g);
    top += legend.height + 4;
  }

  const plot = s('g', { class: 'a-chart__plot' });
  const bands = [];

  if (!opts.horizontal) {
    const maxTickW = Math.max(...scale.ticks.map((t) => textWidth(opts.yFormat(t))));
    const left = Math.ceil(maxTickW + 14);
    const right = W - 12;
    const bottom = H - 30;
    const y = linear([scale.min, scale.max], [bottom, top]);
    svg.appendChild(drawYAxis({ ticks: scale.ticks, y, left, right, yFormat: opts.yFormat }));
    const band = (right - left) / n;
    const groupW = band * 0.72;
    const barW = stacked ? groupW : groupW / series.length;
    const xg = s('g', { class: 'a-chart__axis a-chart__axis--x' });
    const longest = Math.max(...labels.map((l) => textWidth(clip(l))));
    const stride = labelStride(n, right - left, longest);
    labels.forEach((lab, i) => {
      const bx = left + i * band;
      bands.push({ i, x: bx, y: top, w: band, h: bottom - top, cx: bx + band / 2 });
      if (i % stride === 0) {
        xg.appendChild(s('text', {
          x: r2(bx + band / 2), y: bottom + 18, 'text-anchor': 'middle', class: 'a-chart__tick', text: clip(lab),
        }));
      }
      let posAcc = 0; let negAcc = 0;
      series.forEach((sr, si) => {
        const v = sr.values[i] || 0;
        let y0; let y1; let x0;
        if (stacked) {
          const base = v >= 0 ? posAcc : negAcc;
          y0 = y(base); y1 = y(base + v);
          if (v >= 0) posAcc += v; else negAcc += v;
          x0 = bx + (band - groupW) / 2;
        } else {
          y0 = y(0); y1 = y(v);
          x0 = bx + (band - groupW) / 2 + si * barW;
        }
        const rh = Math.abs(y0 - y1);
        const rect = s('rect', {
          x: r2(x0 + (stacked ? 0 : 1)), y: r2(Math.min(y0, y1)),
          width: r2(Math.max(1, barW - (stacked ? 0 : 2))), height: r2(Math.max(v === 0 ? 0 : 1, rh)),
          rx: Math.min(4, barW / 4), class: 'a-chart__bar', style: { fill: sr.color }, 'data-index': i,
        });
        plot.appendChild(rect);
        if (opts.valueLabels && !stacked && v !== 0) {
          plot.appendChild(s('text', {
            x: r2(x0 + barW / 2), y: r2(Math.min(y0, y1) - 4), 'text-anchor': 'middle',
            class: 'a-chart__value', text: opts.yFormat(v),
          }));
        }
      });
    });
    xg.appendChild(s('line', { x1: left, x2: right, y1: r2(y(0)), y2: r2(y(0)), class: 'a-chart__baseline' }));
    svg.appendChild(xg);
  } else {
    // Horizontal: categories on the y axis, values along x.
    const longest = Math.max(...labels.map((l) => textWidth(clip(l))));
    const left = Math.min(W * 0.42, Math.ceil(longest + 16));
    const right = W - (opts.valueLabels ? 56 : 20);
    const bottom = H - 26;
    const x = linear([scale.min, scale.max], [left, right]);
    const axis = s('g', { class: 'a-chart__axis a-chart__axis--x' });
    for (const t of scale.ticks) {
      const tx = r2(x(t));
      axis.appendChild(s('line', { x1: tx, x2: tx, y1: top, y2: bottom, class: t === 0 ? 'a-chart__grid a-chart__grid--zero' : 'a-chart__grid' }));
      axis.appendChild(s('text', { x: tx, y: bottom + 16, 'text-anchor': 'middle', class: 'a-chart__tick', text: opts.yFormat(t) }));
    }
    svg.appendChild(axis);
    const band = (bottom - top) / n;
    const groupH = band * 0.7;
    const barH = stacked ? groupH : groupH / series.length;
    const yg = s('g', { class: 'a-chart__axis a-chart__axis--y' });
    labels.forEach((lab, i) => {
      const by = top + i * band;
      bands.push({ i, x: left, y: by, w: right - left, h: band, cy: by + band / 2 });
      yg.appendChild(s('text', {
        x: left - 8, y: r2(by + band / 2), 'text-anchor': 'end', 'dominant-baseline': 'middle',
        class: 'a-chart__tick a-chart__tick--cat', text: clip(lab),
      }));
      let posAcc = 0; let negAcc = 0;
      series.forEach((sr, si) => {
        const v = sr.values[i] || 0;
        let x0; let x1; let y0;
        if (stacked) {
          const base = v >= 0 ? posAcc : negAcc;
          x0 = x(base); x1 = x(base + v);
          if (v >= 0) posAcc += v; else negAcc += v;
          y0 = by + (band - groupH) / 2;
        } else {
          x0 = x(0); x1 = x(v);
          y0 = by + (band - groupH) / 2 + si * barH;
        }
        plot.appendChild(s('rect', {
          x: r2(Math.min(x0, x1)), y: r2(y0 + (stacked ? 0 : 1)),
          width: r2(Math.max(v === 0 ? 0 : 1, Math.abs(x1 - x0))), height: r2(Math.max(1, barH - (stacked ? 0 : 2))),
          rx: Math.min(4, barH / 4), class: 'a-chart__bar', style: { fill: sr.color }, 'data-index': i,
        }));
        if (opts.valueLabels && !stacked) {
          plot.appendChild(s('text', {
            x: r2(Math.max(x0, x1) + 6), y: r2(y0 + barH / 2), 'dominant-baseline': 'middle',
            class: 'a-chart__value', text: opts.yFormat(v),
          }));
        }
      });
    });
    yg.appendChild(s('line', { x1: r2(x(0)), x2: r2(x(0)), y1: top, y2: bottom, class: 'a-chart__baseline' }));
    svg.appendChild(yg);
  }
  svg.appendChild(plot);

  // Hover bands: highlight category + tooltip with every series value.
  const tip = createTooltip(svg, { W, H });
  const hl = s('rect', { class: 'a-chart__band', visibility: 'hidden' });
  svg.insertBefore(hl, plot);
  const hoverLayer = s('g', { class: 'a-chart__hover' });
  for (const b of bands) {
    const r = s('rect', { x: r2(b.x), y: r2(b.y), width: r2(b.w), height: r2(b.h), fill: 'transparent' });
    r.addEventListener('pointerenter', () => {
      hl.setAttribute('x', r2(b.x)); hl.setAttribute('y', r2(b.y));
      hl.setAttribute('width', r2(b.w)); hl.setAttribute('height', r2(b.h));
      hl.setAttribute('visibility', 'visible');
      plot.querySelectorAll('.a-chart__bar').forEach((bar) => {
        bar.classList.toggle('is-dim', Number(bar.getAttribute('data-index')) !== b.i);
      });
      const rows = series.map((sr) => ({ name: sr.name, value: tipFormat(sr.values[b.i] || 0), color: sr.color }));
      if (stacked) rows.push({ name: 'Total', value: tipFormat(series.reduce((a, sr) => a + (sr.values[b.i] || 0), 0)) });
      const ax = opts.horizontal ? b.x + b.w * 0.5 : b.cx;
      const ay = opts.horizontal ? b.cy : b.y + b.h / 3;
      tip.show(ax, ay, labels[b.i], rows);
    });
    hoverLayer.appendChild(r);
  }
  hoverLayer.addEventListener('pointerleave', () => {
    hl.setAttribute('visibility', 'hidden');
    plot.querySelectorAll('.a-chart__bar').forEach((bar) => bar.classList.remove('is-dim'));
    tip.hide();
  });
  svg.appendChild(hoverLayer);
  tip.raise();
  return svg;
}

/* ------------------------------------------------------------------------ */
/* Donut chart                                                               */
/* ------------------------------------------------------------------------ */

/**
 * Point on a circle; angle 0 = 12 o'clock, clockwise.
 * @returns {[number, number]}
 */
function polar(cx, cy, r, angle) {
  return [cx + r * Math.sin(angle), cy - r * Math.cos(angle)];
}

/**
 * SVG path for an annular sector.
 * @returns {string}
 */
function arcPath(cx, cy, rOuter, rInner, a0, a1) {
  // A full circle can't be drawn with one arc; nudge slightly.
  const sweep = Math.min(a1 - a0, Math.PI * 2 - 1e-4);
  const end = a0 + sweep;
  const large = sweep > Math.PI ? 1 : 0;
  const [x0, y0] = polar(cx, cy, rOuter, a0);
  const [x1, y1] = polar(cx, cy, rOuter, end);
  const [x2, y2] = polar(cx, cy, rInner, end);
  const [x3, y3] = polar(cx, cy, rInner, a0);
  return `M${r2(x0)},${r2(y0)}A${rOuter},${rOuter} 0 ${large} 1 ${r2(x1)},${r2(y1)}`
    + `L${r2(x2)},${r2(y2)}A${rInner},${rInner} 0 ${large} 0 ${r2(x3)},${r2(y3)}Z`;
}

/**
 * Donut chart with legend (right side) and an interactive centre label.
 * Small slices beyond `maxSlices` are grouped into "Other".
 *
 * @param {Array<{label:string, value:number, color?:string}>} data
 * @param {{
 *   width?: number, height?: number, thickness?: number, legend?: boolean,
 *   valueFormat?: (n:number)=>string, centerLabel?: string, maxSlices?: number, title?: string
 * }} [options]
 * @returns {SVGSVGElement}
 */
export function donutChart(data, options = {}) {
  const opts = {
    width: 460, height: 240, thickness: 0.36, legend: true, valueFormat: compactNumber,
    centerLabel: 'Total', maxSlices: 7, ...options,
  };
  const W = opts.width;
  const H = opts.height;
  let items = (Array.isArray(data) ? data : [])
    .map((d, i) => ({
      label: String(d.label ?? d.name ?? `Item ${i + 1}`),
      value: Math.max(0, Number(d.value) || 0),
      color: d.color,
    }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);
  if (items.length > opts.maxSlices) {
    const head = items.slice(0, opts.maxSlices - 1);
    const rest = items.slice(opts.maxSlices - 1);
    head.push({ label: `Other (${rest.length})`, value: rest.reduce((a, d) => a + d.value, 0), color: 'var(--color-muted)' });
    items = head;
  }
  items.forEach((d, i) => { d.color = d.color || seriesColor(i); });
  const total = items.reduce((a, d) => a + d.value, 0);
  if (!total) return emptyChart(W, H, 'donut', opts);

  const svg = rootSvg(W, H, 'donut', opts);
  const legendW = opts.legend ? Math.min(W * 0.5, 210) : 0;
  const cx = (W - legendW) / 2;
  const cy = H / 2;
  const rOuter = Math.min(cx, cy) - 10;
  const rInner = rOuter * (1 - opts.thickness);

  const centerValue = s('text', { x: r2(cx), y: r2(cy - 2), 'text-anchor': 'middle', class: 'a-chart__donut-value', text: opts.valueFormat(total) });
  const centerLabel = s('text', { x: r2(cx), y: r2(cy + 18), 'text-anchor': 'middle', class: 'a-chart__donut-label', text: opts.centerLabel });
  const setCenter = (value, label) => { centerValue.textContent = value; centerLabel.textContent = label; };

  const slices = s('g', { class: 'a-chart__slices' });
  const legend = s('g', { class: 'a-chart__legend' });
  let angle = 0;
  const gap = items.length > 1 ? 0.012 : 0;
  const segs = [];
  items.forEach((d, i) => {
    const sweep = (d.value / total) * Math.PI * 2;
    const a0 = angle + gap / 2;
    const a1 = angle + Math.max(gap, sweep) - gap / 2;
    const mid = angle + sweep / 2;
    angle += sweep;
    const path = s('path', {
      d: arcPath(cx, cy, rOuter, rInner, a0, a1), class: 'a-chart__slice', style: { fill: d.color },
      tabindex: '0', role: 'listitem',
      'aria-label': `${d.label}: ${opts.valueFormat(d.value)} (${Math.round((d.value / total) * 100)}%)`,
    });
    const [ox, oy] = polar(0, 0, 6, mid);
    segs.push({ path, ox, oy, d });
    slices.appendChild(path);

    if (opts.legend) {
      const lx = W - legendW + 8;
      const rowH = Math.min(24, (H - 24) / items.length);
      const ly = (H - rowH * items.length) / 2 + i * rowH + rowH / 2;
      const pct = `${((d.value / total) * 100).toFixed(d.value / total < 0.1 ? 1 : 0)}%`;
      const row = s('g', { class: 'a-chart__legend-row', 'data-index': i }, [
        s('rect', { x: lx, y: r2(ly - 5), width: 10, height: 10, rx: 2, style: { fill: d.color } }),
        s('text', {
          x: lx + 16, y: r2(ly), 'dominant-baseline': 'middle', class: 'a-chart__legend-text',
          text: d.label.length > 18 ? `${d.label.slice(0, 17)}…` : d.label,
        }),
        s('text', { x: W - 6, y: r2(ly), 'dominant-baseline': 'middle', 'text-anchor': 'end', class: 'a-chart__legend-value', text: pct }),
      ]);
      legend.appendChild(row);
      row.addEventListener('pointerenter', () => activate(i));
      row.addEventListener('pointerleave', reset);
    }
  });

  /** Highlight slice `i` and show its details in the centre. */
  function activate(i) {
    segs.forEach((sg, j) => {
      const on = j === i;
      sg.path.classList.toggle('is-active', on);
      sg.path.classList.toggle('is-dim', !on);
      sg.path.setAttribute('transform', on ? `translate(${r2(sg.ox)},${r2(sg.oy)})` : '');
    });
    legend.querySelectorAll('.a-chart__legend-row').forEach((row) => {
      row.classList.toggle('is-dim', Number(row.getAttribute('data-index')) !== i);
    });
    const d = segs[i].d;
    setCenter(opts.valueFormat(d.value), `${d.label.length > 16 ? `${d.label.slice(0, 15)}…` : d.label} · ${Math.round((d.value / total) * 100)}%`);
  }
  /** Clear highlight. */
  function reset() {
    segs.forEach((sg) => { sg.path.classList.remove('is-active', 'is-dim'); sg.path.removeAttribute('transform'); });
    legend.querySelectorAll('.a-chart__legend-row').forEach((row) => row.classList.remove('is-dim'));
    setCenter(opts.valueFormat(total), opts.centerLabel);
  }
  segs.forEach((sg, i) => {
    sg.path.addEventListener('pointerenter', () => activate(i));
    sg.path.addEventListener('focus', () => activate(i));
    sg.path.addEventListener('pointerleave', reset);
    sg.path.addEventListener('blur', reset);
  });

  slices.setAttribute('role', 'list');
  svg.appendChild(slices);
  svg.appendChild(centerValue);
  svg.appendChild(centerLabel);
  if (opts.legend) svg.appendChild(legend);
  return svg;
}

/* ------------------------------------------------------------------------ */
/* Sparkline                                                                 */
/* ------------------------------------------------------------------------ */

/**
 * Tiny trend line for KPI cards. No axes; marks the last point and shades
 * the area under the curve. Hovering shows the value at that point.
 *
 * @param {number[]|{value:number}[]} values
 * @param {{ width?: number, height?: number, color?: string, fill?: boolean,
 *           format?: (n:number)=>string, title?: string }} [options]
 * @returns {SVGSVGElement}
 */
export function sparkline(values, options = {}) {
  const opts = { width: 120, height: 36, color: 'var(--color-primary)', fill: true, format: compactNumber, ...options };
  const W = opts.width;
  const H = opts.height;
  const vals = (Array.isArray(values) ? values : []).map((v) => Number(typeof v === 'object' && v ? v.value : v) || 0);
  const svg = rootSvg(W, H, 'spark', { ariaLabel: opts.title || 'Trend', ...opts });
  svg.setAttribute('preserveAspectRatio', 'none');
  if (vals.length < 2) {
    svg.appendChild(s('line', { x1: 2, x2: W - 2, y1: H / 2, y2: H / 2, class: 'a-chart__line', style: { stroke: opts.color, opacity: 0.4 } }));
    return svg;
  }
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const pad = 3;
  const x = linear([0, vals.length - 1], [pad, W - pad]);
  const y = linear([min, max === min ? min + 1 : max], [H - pad, pad]);
  const pts = vals.map((v, i) => ({ x: x(i), y: y(v) }));
  const d = linePath(pts, true);
  const uid = `sp${++chartSeq}`;
  if (opts.fill) {
    svg.appendChild(s('defs', {}, [
      s('linearGradient', { id: uid, x1: 0, x2: 0, y1: 0, y2: 1 }, [
        s('stop', { offset: '0%', style: { 'stop-color': opts.color, 'stop-opacity': 0.28 } }),
        s('stop', { offset: '100%', style: { 'stop-color': opts.color, 'stop-opacity': 0 } }),
      ]),
    ]));
    svg.appendChild(s('path', { d: `${d}L${r2(W - pad)},${H}L${pad},${H}Z`, style: { fill: `url(#${uid})` }, class: 'a-chart__area' }));
  }
  svg.appendChild(s('path', { d, class: 'a-chart__line a-chart__line--spark', style: { stroke: opts.color }, 'vector-effect': 'non-scaling-stroke' }));
  const last = pts[pts.length - 1];
  const dot = s('circle', { cx: r2(last.x), cy: r2(last.y), r: 2.5, style: { fill: opts.color }, class: 'a-chart__spark-dot' });
  svg.appendChild(dot);

  // Native tooltip via <title>, updated on hover to the nearest value.
  const title = svg.querySelector('title') || svg.insertBefore(s('title'), svg.firstChild);
  const summary = `Min ${opts.format(min)} · Max ${opts.format(max)} · Last ${opts.format(vals[vals.length - 1])}`;
  title.textContent = summary;
  svg.addEventListener('pointermove', (evt) => {
    const p = pointerToSvg(svg, evt);
    const i = Math.max(0, Math.min(vals.length - 1, Math.round(((p.x - pad) / (W - pad * 2)) * (vals.length - 1))));
    dot.setAttribute('cx', r2(pts[i].x));
    dot.setAttribute('cy', r2(pts[i].y));
    title.textContent = `${opts.format(vals[i])} — ${summary}`;
  });
  svg.addEventListener('pointerleave', () => {
    dot.setAttribute('cx', r2(last.x));
    dot.setAttribute('cy', r2(last.y));
    title.textContent = summary;
  });
  return svg;
}
