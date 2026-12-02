// Chapter 16 — What the experiments found.
//
// The verdict board of Claude-CCycleI-2-Result1: sixteen findings, each a small
// multiple in one shared SVG language (lime = what the experiment confirms,
// amber = the document's statement or prescription, red = the failure, cyan =
// the reference: floor, exact value, identity). Every panel replays its own
// evidence from assets/data/findings/findings.json (copied, only rounded, from
// the repository's results/*.json by .tmp/act5-findings/extract.py) as it
// scrolls past (a scrubbed tween per card), then stamps its verdict and ticks
// the scoreboard. Hover / tap / arrow keys reveal exact values and the
// experiment id; each card links to #experiments with data-exp.
// "Two implementations" compares Claude-CCycleI-2-Result1 with
// Creation-CCycleI-24-PRIME on the claims both test (two shared-axis charts).

import { C, clamp, lerp, tip, el, $, $$, bindSeg } from '../core/utils.js';

const DATA_URL = new URL('../../data/findings/findings.json', import.meta.url);
const NS = 'http://www.w3.org/2000/svg';
const VW = 480, VH = 300;
// A chart narrower than SM px (phones, tablets, laptop columns) gets its own layout: a viewBox as wide as the
// chart in CSS px, so that its labels render at 11 px (the 480-wide desktop layout would shrink them to 6–7 px).
// Parts that sit side by side on a desktop are stacked, and the chart grows taller instead.
const SM = 400;
const CHS = 7, CHW = 6.9; // estimated advance of one mono label character (phone · desktop layout)
const LIME = C.lime, AMBER = C.amber, RED = '#ff5d6c', CYAN = C.cyan, VIOLET = '#a995ff', INK3 = C.ink3, INK4 = C.ink4;
const PHI = (1 + Math.sqrt(5)) / 2;

// ------------------------------------------------------------------ helpers
const ease = (t) => 1 - (1 - t) ** 3;
const seg = (p, a, b) => clamp((p - a) / (b - a));
const f2 = (v) => (+v).toFixed(2);
const f3 = (v) => (+v).toFixed(3);
const f4 = (v) => (+v).toFixed(4);
/** a matrix cell label in four characters, three significant figures: .940 below 1, 1.06 from 1 on
 *  (a fifth character would not fit a cell at phone width; the tooltip keeps three decimals) */
const cell3 = (v) => { const s = f3(v); return s.startsWith('0.') ? s.slice(1) : (+v).toPrecision(3); };
const NF = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const int = (v) => NF.format(Math.round(v));
/** 6.43e-11, the notation of REPORT.md */
function sci(v, d = 2) {
  if (!v) return '0';
  let e = Math.floor(Math.log10(Math.abs(v)));
  let m = (v / 10 ** e).toFixed(d);
  if (Math.abs(+m) >= 10) { e += 1; m = (v / 10 ** e).toFixed(d); }
  return `${m}e${e < 0 ? '-' : '+'}${Math.abs(e)}`;
}
const num = (v) => (v === 0 ? '0.0000' : Math.abs(v) < 1e-3 ? sci(v) : f4(v));
const nc = (s) => `<span class="nocase">${s}</span>`;
const SRC = (exp, file) => `<span class="t-dim">${exp} · results/${file}</span>`;
// interlink families: the results key, and the name the documents and the other chapters use
const FAM = { cnnrnn: 'CNN-RNN' };
const fam = (k) => FAM[k] || k;

function S(tag, attrs, parent) {
  const n = document.createElementNS(NS, tag);
  if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.append(n);
  return n;
}
function T(parent, x, y, text, cls = 'fd-lab', anchor = 'start', extra) {
  const t = S('text', { x, y, class: cls, 'text-anchor': anchor, ...(extra || {}) }, parent);
  t.textContent = text;
  return t;
}
const setA = (n, o) => { for (const k in o) n.setAttribute(k, o[k]); };
const lin = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
const lg = (d0, d1, r0, r1) => { const a = Math.log10(d0), b = Math.log10(d1); return (v) => r0 + ((Math.log10(v) - a) / (b - a)) * (r1 - r0); };
const pathD = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
/** polyline up to fractional index u */
function partial(pts, u) {
  if (u <= 0 || !pts.length) return pts.slice(0, 1);
  const n = Math.min(pts.length - 1, Math.floor(u)), f = u - n;
  const out = pts.slice(0, n + 1);
  if (n < pts.length - 1 && f > 0) out.push([lerp(pts[n][0], pts[n + 1][0], f), lerp(pts[n][1], pts[n + 1][1], f)]);
  return out;
}
let uid = 0;
function mkSvg(host, w = VW, h = VH, sm = false) {
  const s = S('svg', { viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'xMidYMid meet' });
  if (sm) {
    s.classList.add('fd-sm');
    host.style.aspectRatio = `${w} / ${h}`;
    if (host.clientWidth) host.style.setProperty('--fd-k', (w / host.clientWidth).toFixed(4));
  } else host.style.aspectRatio = '';
  host.append(s);
  return s;
}
/** layout of a chart host: { sm, W }. sm: the phone layout, W = the host's width in CSS px (280 at least) */
function sizeOf(host, max = SM) {
  const w = host ? host.clientWidth : 0;
  return w && w < max ? { sm: true, W: Math.round(Math.max(280, w)) } : { sm: false, W: VW };
}
/** legend items in a row that wraps before xMax (widths from the character count: the labels are monospaced) */
function legend(g, items, x, y, xMax, ch, lh = 14) {
  let at = x, yy = y;
  return items.map(([text, cls]) => {
    const w = text.length * ch;
    if (at > x && at + w > xMax) { at = x; yy += lh; }
    const t = T(g, at, yy, text, cls);
    at += w + 16;
    return t;
  });
}
/** set a text's lines (tspans one line height apart) */
function setLines(t, lines, lh = 14) {
  const x = t.getAttribute('x');
  t.replaceChildren(...lines.map((s, i) => { const sp = S('tspan', { x, dy: i ? lh : 0 }); sp.textContent = s; return sp; }));
  return t;
}
const TL = (parent, x, y, lines, cls = 'fd-lab', anchor = 'start', lh = 14) => setLines(T(parent, x, y, '', cls, anchor), lines, lh);
/** grid + axes; box = {l, r, t, b} in viewBox units */
function axes(g, { x, y, box, xt = [], yt = [], xf = String, yf = String, xl, yl, grid = true }) {
  const gl = S('g', {}, g), ax = S('g', { class: 'fd-ax' }, g);
  for (const v of yt) { const yy = y(v); if (grid) S('line', { class: 'fd-gl', x1: box.l, x2: box.r, y1: yy, y2: yy }, gl); T(ax, box.l - 6, yy + 3, yf(v), '', 'end'); }
  for (const v of xt) { const xx = x(v); if (grid) S('line', { class: 'fd-gl', x1: xx, x2: xx, y1: box.t, y2: box.b }, gl); T(ax, xx, box.b + 13, xf(v), '', 'middle'); }
  S('path', { d: `M${box.l} ${box.t}V${box.b}H${box.r}` }, ax);
  if (xl) T(g, box.r, box.b + 27, xl, 'fd-lab', 'end');
  if (yl) T(g, box.l - 4, box.t - 9, yl, 'fd-lab', 'start');
}
/** a line with a cheap glow: a wide translucent copy underneath. SVG filters (drop-shadow) would be
 *  re-rasterised on every scrubbed frame, which costs frames on software-rendered pages. */
function glowPath(g, cls, attrs) {
  const under = S('path', { class: `fd-glow ${cls}`, ...(attrs || {}) }, g);
  const main = S('path', { class: `fd-line ${cls}`, ...(attrs || {}) }, g);
  return { main, set(d) { under.setAttribute('d', d); main.setAttribute('d', d); } };
}
const mk = (parent, cx, cy, r, fill, tipHtml, extra) => {
  const c = S('circle', { cx, cy, r, fill, class: 'fd-mk', ...(extra || {}) }, parent);
  if (tipHtml) c.dataset.tip = tipHtml;
  return c;
};
/** show / hide a mark for pointer and keyboard (hidden marks are skipped) */
const vis = (n, on) => { if (n.__on === on) return; n.__on = on; n.classList.toggle('fd-off', !on); n.style.pointerEvents = on ? '' : 'none'; };

/** Logarithmic error ruler used by the corrected panels: hi (left) → lo (right), plus an "exact" bin. */
function ruler(g, { x0, x1, y, checks, hi = 1e-8, lo = 1e-17, title, exp = 'E18', sm = false }) {
  const X = lg(hi, lo, x0, x1 - 40), ex = x1 - 12;
  S('rect', { class: 'fd-mp', x: X(1e-14), y: y - 22, width: X(lo) - X(1e-14), height: 34, rx: 4 }, g);
  // phone layout: the band's label ends with the band, and the title takes the line above
  if (sm) T(g, X(lo), y - 26, 'machine precision', 'fd-lab fd-lab--ok', 'end');
  else T(g, X(1e-14) + 4, y - 26, 'machine precision', 'fd-lab fd-lab--ok');
  if (title) T(g, x0, y - (sm ? 42 : 26), title, 'fd-lab');
  const ax = S('g', { class: 'fd-ax' }, g);
  S('line', { x1: x0, x2: X(lo), y1: y + 12, y2: y + 12 }, ax);
  for (let e = Math.log10(hi); e >= Math.log10(lo); e -= 2) {
    const xx = X(10 ** e);
    S('line', { x1: xx, x2: xx, y1: y + 12, y2: y + 16 }, ax);
    T(ax, xx, y + 26, `1e${e}`, '', 'middle');
  }
  S('line', { x1: ex - 12, x2: ex + 12, y1: y + 12, y2: y + 12 }, ax);
  T(ax, ex, y + 26, 'exact', '', 'middle');
  const slots = new Map();
  const dots = checks.map(([name, err], i) => {
    const xx = err === 0 ? ex : X(err);
    const key = Math.round(xx / 5);
    const k = slots.get(key) || 0; slots.set(key, k + 1);
    const yy = y - k * 8;
    const c = mk(g, xx, yy, 3.6, LIME, `<b>${name}</b><br>max error ${err === 0 ? '0 (exact)' : sci(err)}<br>${SRC(exp, 'e18_math.json')}`, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 });
    return { c, yy, i };
  });
  return {
    place(t) { // dots drop in one after another
      const n = dots.length;
      let shown = 0, maxErr = 0;
      dots.forEach((d, i) => {
        const k = ease(seg(t, i / (n + 1), (i + 1.6) / (n + 1)));
        d.c.setAttribute('cy', (d.yy - (1 - k) * 18).toFixed(1));
        d.c.style.opacity = k.toFixed(3);
        vis(d.c, k > 0.05);
        if (k > 0.5) { shown++; maxErr = Math.max(maxErr, checks[i][1]); }
      });
      return { shown, maxErr, n };
    },
  };
}

// ------------------------------------------------------------------ panels
// Each builder gets (cx) = { host(name), D, read(list), card, reduced } and returns { render(p), setMode?(v) }.
const PANELS = {
  // ---------------------------------------------------------------- 01 · E04
  integrate(cx) {
    const E = cx.D.e04;
    const { sm, W } = cx.size('a');
    const H = sm ? Math.round(W * 0.92) : VH;
    const svg = mkSvg(cx.host('a'), W, H, sm);
    const box = sm ? { l: 44, r: W - 12, t: 30, b: H - 40 } : { l: 50, r: 466, t: 26, b: 258 };
    const x = lg(8e-4, 1.6, box.l, box.r), y = lg(8e-4, 1.6, box.b, box.t);
    const id = `fd-h${++uid}`;
    const defs = S('defs', {}, svg);
    const pat = S('pattern', { id, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
    S('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: 'rgba(77,243,255,.16)', 'stroke-width': 2 }, pat);
    const g = S('g', {}, svg);
    S('polygon', { points: `${box.l},${box.b} ${box.r},${box.t} ${box.r},${box.b}`, fill: `url(#${id})` }, g);
    const tk = [0.001, 0.01, 0.1, 1];
    axes(g, { x, y, box, xt: tk, yt: tk, xf: String, yf: String, xl: 'Bayes floor · log', yl: 'test NMSE · log' });
    S('line', { class: 'fd-refl', x1: box.l, y1: box.b, x2: box.r, y2: box.t }, g);
    const ang = (Math.atan2(box.t - box.b, box.r - box.l) * 180) / Math.PI;
    T(g, x(0.2), y(0.2) - 6, 'error = floor', 'fd-lab fd-lab--ref', 'middle', { transform: `rotate(${ang.toFixed(1)} ${x(0.2).toFixed(1)} ${(y(0.2) - 6).toFixed(1)})` });
    T(g, box.r - 8, box.b - 9, 'below the floor: no estimator', 'fd-lab fd-lab--ref', 'end');
    S('line', { x1: box.l, x2: box.r, y1: y(1), y2: y(1), stroke: 'rgba(238,241,250,.25)', 'stroke-dasharray': '2 4' }, g);
    T(g, box.l + 6, y(1) - 5, '1 = predicting the mean', 'fd-lab');
    const R = [0, 2.4, 3, 3.6, 4.8], A = [0, 0.34, 0.55, 0.8, 1];
    const order = E.pts.slice().sort((a, b) => a[2] - b[2]);
    const marks = order.map(([t, s, n, v, f]) => {
      const full = n === 4 ? E.full[t] : null;
      const html = `<b>${t} ← ${s.replace(/\+/g, ' + ')}</b><br>test NMSE ${num(v)} · Bayes floor ${num(f)}${full ? `<br>95% CI [${num(full[1])}, ${num(full[2])}] · before tuning ${num(full[4])}` : ''}<br>${SRC('E04', 'e04_combinatorics.json')}`;
      const halo = n === 4 ? S('circle', { cx: x(f), cy: y(1), r: R[n] + 4.5, class: 'fd-halo' }, g) : null;
      const c = mk(g, x(f), y(1), R[n], `rgba(195,255,74,${A[n]})`, html, n === 4 ? { stroke: 'rgba(255,255,255,.75)', 'stroke-width': 1.2 } : null);
      return { c, halo, n, y0: y(1), y1: y(v) };
    });
    const OFF = { D1: [-9, 3, 'end'], D2: [-9, 3, 'end'], D3: [-9, 3, 'end'], D4: [9, 9, 'start'], D5: [-9, -3, 'end'] };
    const labs = Object.entries(E.full).map(([t, v]) => T(g, x(v[3]) + OFF[t][0], y(v[0]) + OFF[t][1], t, 'fd-lab fd-lab--ok', OFF[t][2]));

    // b · per target: best single source → full integration, against the floor
    const zb = cx.size('b');
    const Hb = zb.sm ? 300 : VH;
    const sb = mkSvg(cx.host('b'), zb.W, Hb, zb.sm);
    const bb = zb.sm ? { l: 40, r: zb.W - 14, t: 52, b: Hb - 34 } : { l: 62, r: 466, t: 40, b: 262 };
    const xb = lg(8e-4, 1.6, bb.l, bb.r);
    const gb = S('g', {}, sb);
    axes(gb, { x: xb, y: () => 0, box: bb, xt: tk, yt: [], xf: String, xl: 'test NMSE · log', grid: true });
    legend(gb, [['○ best single source', 'fd-lab'], ['● all four others', 'fd-lab fd-lab--ok'], ['| Bayes floor', 'fd-lab fd-lab--ref']], zb.sm ? 14 : bb.l, zb.sm ? 18 : 22, bb.r, zb.sm ? CHS : CHW);
    const rs = zb.sm ? (bb.b - bb.t - 30) / 4 : 44;
    const rows = Object.keys(E.full).map((t, i) => {
      const [v, lo, hi, f] = E.full[t];
      const [src, sv] = E.single[t];
      const yy = bb.t + 20 + i * rs;
      T(gb, bb.l - 12, yy + 3.5, t, 'fd-lab fd-lab--ink', 'end');
      S('line', { x1: bb.l, x2: bb.r, y1: yy, y2: yy, stroke: 'rgba(160,180,255,.08)' }, gb);
      S('line', { x1: xb(f), x2: xb(f), y1: yy - 10, y2: yy + 10, stroke: CYAN, 'stroke-width': 1.6 }, gb).dataset.tip = `<b>${t} · Bayes floor</b> ${num(f)}<br>no estimator can beat it<br>${SRC('E04', 'e04_combinatorics.json')}`;
      const ring = mk(gb, xb(sv), yy, 4.4, 'rgba(5,7,15,.9)', `<b>${t} ← ${src}</b> · best single source<br>test NMSE ${num(sv)}<br>${SRC('E04', 'e04_combinatorics.json')}`, { stroke: INK3, 'stroke-width': 1.3 });
      T(gb, xb(sv), yy - 9, src, 'fd-lab', 'middle');
      const trail = S('line', { x1: xb(sv), x2: xb(sv), y1: yy, y2: yy, stroke: 'rgba(195,255,74,.35)', 'stroke-width': 1.5, 'stroke-dasharray': '2 3' }, gb);
      const ci = S('line', { x1: xb(lo), x2: xb(hi), y1: yy, y2: yy, stroke: LIME, 'stroke-width': 3, 'stroke-linecap': 'round' }, gb);
      const halo = S('circle', { cx: xb(sv), cy: yy, r: 9.5, class: 'fd-halo' }, gb);
      const dot = mk(gb, xb(sv), yy, 5, LIME, `<b>${t} ← ${E.full[t][5].replace(/\+/g, ' + ')}</b><br>test NMSE ${num(v)} · 95% CI [${num(lo)}, ${num(hi)}]<br>Bayes floor ${num(f)}<br>${SRC('E04', 'e04_combinatorics.json')}`, { stroke: 'rgba(255,255,255,.8)', 'stroke-width': 1.2 });
      return { i, sv, v, dot, halo, trail, ci, ring };
    });
    const SZ = ['1 source', '2 sources', '3 sources', '4 sources'];
    return {
      render(p) {
        let stage = 0;
        for (const m of marks) {
          const a = (m.n - 1) * 0.2;
          const k = ease(seg(p, a, a + 0.32));
          if (k > 0.5) stage = Math.max(stage, m.n);
          const cy = lerp(m.y0, m.y1, k).toFixed(1), o = Math.min(1, k * 3);
          m.c.setAttribute('cy', cy);
          m.c.style.opacity = o.toFixed(3);
          if (m.halo) { m.halo.setAttribute('cy', cy); m.halo.style.opacity = (o * 0.24).toFixed(3); }
          vis(m.c, k > 0.05);
        }
        const kl = seg(p, 0.78, 0.95);
        labs.forEach((l) => { l.style.opacity = kl.toFixed(3); });
        for (const r of rows) {
          const k = ease(seg(p, 0.12 + r.i * 0.07, 0.62 + r.i * 0.07));
          const lx = 10 ** lerp(Math.log10(r.sv), Math.log10(r.v), k);
          const px = xb(lx);
          r.dot.setAttribute('cx', px.toFixed(1));
          r.halo.setAttribute('cx', px.toFixed(1));
          r.trail.setAttribute('x2', px.toFixed(1));
          r.ci.style.opacity = seg(k, 0.85, 1).toFixed(3);
          r.dot.style.opacity = Math.min(1, k * 4).toFixed(3);
          r.halo.style.opacity = (Math.min(1, k * 4) * 0.24).toFixed(3);
          vis(r.dot, k > 0.05);
        }
        const s = E.bySize[Math.max(0, stage - 1)];
        cx.read([
          { k: 'subset size', v: stage ? SZ[stage - 1] : '–' },
          { k: 'models', v: stage ? String(s[1]) : '–' },
          { k: 'mean NMSE', v: stage ? f4(s[2]) : '–' },
          { k: 'mean floor', v: stage ? f4(s[4]) : '–' },
          { k: `Spearman ${nc('ρ')}`, v: f3(E.rho), big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 02 · E03
  directed(cx) {
    const E = cx.D.e03;
    const { sm, W } = cx.size('a');
    // phone layout: the scatter plot goes under the matrix
    const cs = sm ? Math.min(40, Math.floor((W - 56) / 5)) : 33, y0 = 62;
    const x0 = sm ? Math.max(40, Math.round((W - 5 * cs) / 2) + 8) : 46;
    const box = sm ? { l: 46, r: W - 14, t: y0 + 5 * cs + 48, b: y0 + 5 * cs + 48 + Math.min(210, W - 60) } : { l: 268, r: 462, t: 40, b: 236 };
    const svg = mkSvg(cx.host('a'), W, sm ? box.b + 36 : VH, sm);
    const g = S('g', {}, svg);
    T(g, sm ? 14 : x0 - 30, 22, 'data NMSE · row → column', 'fd-lab');
    T(g, sm ? 14 : x0 - 30, 36, `best family: ${fam(E.best)}`, 'fd-lab fd-lab--ok');
    const cells = [];
    for (let i = 0; i < 5; i++) {
      T(g, x0 - 8, y0 + i * cs + cs / 2 + 3.5, E.names[i], 'fd-lab fd-lab--ink', 'end');
      T(g, x0 + i * cs + cs / 2, y0 - 7, E.names[i], 'fd-lab fd-lab--ink', 'middle');
      for (let j = 0; j < 5; j++) {
        const v = E.nmse[i][j];
        const r = S('rect', { x: x0 + j * cs + 1, y: y0 + i * cs + 1, width: cs - 2, height: cs - 2, rx: 4 }, g);
        if (v == null) { r.setAttribute('fill', 'rgba(160,180,255,.04)'); continue; }
        const a = 0.12 + 0.8 * clamp((1.1 - v) / 0.75);
        r.setAttribute('fill', `rgba(195,255,74,${a.toFixed(3)})`);
        r.dataset.tip = `<b>${E.names[i]} → ${E.names[j]}</b> · data NMSE ${f3(v)}<br>Bayes floor ${f3(E.floor[i][j])} · ${fam(E.best)}<br>${SRC('E03', 'e03_interlinks.json')}`;
        const t = T(g, x0 + j * cs + cs / 2, y0 + i * cs + cs / 2 + 3, cell3(v), 'fd-ax', 'middle');
        t.style.fill = a > 0.6 ? '#05070f' : 'rgba(238,241,250,.75)';
        t.style.pointerEvents = 'none';
        cells.push({ r, t, k: i * 5 + j });
      }
    }
    const xs = lin(-0.42, 0.42, box.l, box.r), ys = lin(-0.42, 0.42, box.b, box.t);
    const tk = [-0.4, -0.2, 0, 0.2, 0.4];
    axes(g, { x: xs, y: ys, box, xt: tk, yt: tk, xf: (v) => (v ? v.toFixed(1) : '0'), yf: (v) => (v ? v.toFixed(1) : '0'), xl: 'floor asymmetry', yl: 'learned asymmetry' });
    S('line', { class: 'fd-refl', x1: xs(-0.42), y1: ys(-0.42), x2: xs(0.42), y2: ys(0.42) }, g);
    S('line', { x1: xs(0), x2: xs(0), y1: box.t, y2: box.b, stroke: 'rgba(160,180,255,.18)' }, g);
    S('line', { x1: box.l, x2: box.r, y1: ys(0), y2: ys(0), stroke: 'rgba(160,180,255,.18)' }, g);
    const pts = [];
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
      const la = E.nmse[i][j] - E.nmse[j][i], fa = E.floor[i][j] - E.floor[j][i];
      const html = `<b>${E.names[i]} ↔ ${E.names[j]}</b><br>${E.names[i]} → ${E.names[j]} ${f3(E.nmse[i][j])} · ${E.names[j]} → ${E.names[i]} ${f3(E.nmse[j][i])}<br>floors ${f3(E.floor[i][j])} · ${f3(E.floor[j][i])}<br>${SRC('E03', 'e03_interlinks.json')}`;
      pts.push({ c: mk(g, xs(0), ys(0), 4.2, LIME, html, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 }), tx: xs(fa), ty: ys(la), k: pts.length });
    }
    return {
      render(p) {
        let shown = 0;
        for (const c of cells) {
          const k = seg(p, c.k * 0.018, c.k * 0.018 + 0.1);
          c.r.style.opacity = k.toFixed(3); c.t.style.opacity = k.toFixed(3);
          vis(c.r, k > 0.05);
          if (k > 0.5) shown++;
        }
        let pairs = 0;
        for (const q of pts) {
          const k = ease(seg(p, 0.45 + q.k * 0.035, 0.75 + q.k * 0.035));
          q.c.setAttribute('cx', lerp(xs(0), q.tx, k).toFixed(1));
          q.c.setAttribute('cy', lerp(ys(0), q.ty, k).toFixed(1));
          q.c.style.opacity = Math.min(1, k * 4).toFixed(3);
          vis(q.c, k > 0.05);
          if (k > 0.9) pairs++;
        }
        cx.read([
          { k: 'directed links', v: `${shown}/20` },
          { k: 'node pairs', v: `${pairs}/10` },
          { k: `asymmetry ${nc('ρ')}`, v: f3(E.rho), big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 03 · E07 worms
  worm(cx) {
    const E = cx.D.e07;
    const { sm, W } = cx.size('a');
    const H = sm ? Math.round(W * 0.86) : VH;
    const svg = mkSvg(cx.host('a'), W, H, sm);
    const g = S('g', {}, svg);
    const box = sm ? { l: 44, r: W - 12, t: 34, b: H - 40 } : { l: 52, r: 462, t: 28, b: 254 };
    const x = lin(1, 8, box.l, box.r), y = lin(0.9, 1.004, box.b, box.t);
    axes(g, { x: (v) => x(Math.log2(v)), y, box, xt: [2, 4, 8, 16, 32, 64, 128, 256], yt: [0.9, 0.92, 0.94, 0.96, 0.98, 1], xf: String, yf: f2, xl: 'worm length · log scale', yl: 'cosine to the implicit gradient' });
    S('line', { class: 'fd-refl', x1: box.l, x2: box.r, y1: y(1), y2: y(1) }, g);
    T(g, box.r - 6, y(1) + 14, 'exact implicit gradient (adjoint)', 'fd-lab fd-lab--ref', 'end');
    const L = E.worm.filter((w) => w[0]), N = E.worm.filter((w) => !w[0]);
    const P = (arr) => arr.map((w) => [x(Math.log2(w[1])), y(w[2])]);
    const pL = P(L), pN = P(N);
    const lineN = S('path', { class: 'fd-line fd-line--fail fd-line--dash' }, g);
    const lineL = glowPath(g, 'fd-line--ok');
    const tipW = (w) => `<b>${w[0] ? 'looped' : 'loopless'} worm · length ${w[1]}</b><br>cosine ${w[2].toFixed(5)} · relative error ${f4(w[3])}<br>${SRC('E07', 'e07_cosmos.json')}`;
    const dN = N.map((w, i) => mk(g, pN[i][0], pN[i][1], 3.4, RED, tipW(w), { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 }));
    const dL = L.map((w, i) => mk(g, pL[i][0], pL[i][1], 3.6, LIME, tipW(w), { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 }));
    // (phone layout: on two lines, clear of the looped curve's rise)
    const stall = sm ? TL(g, box.r - 4, y(N[N.length - 1][2]) + 16, ['loopless stalls', `at ${f4(N[N.length - 1][2])}`], 'fd-lab fd-lab--fail', 'end')
      : T(g, box.r - 4, y(N[N.length - 1][2]) + 16, `loopless stalls at ${f4(N[N.length - 1][2])}`, 'fd-lab fd-lab--fail', 'end');
    const head = S('line', { class: 'fd-head', y1: box.t, y2: box.b }, g);
    const headT = T(g, 0, box.b - 8, '', 'fd-lab fd-lab--ink', 'start');
    const worm = Array.from({ length: 7 }, (_, k) => S('circle', { r: 4.2 - k * 0.45, fill: LIME, opacity: 0.9 - k * 0.11 }, g));
    worm.forEach((w) => { w.style.pointerEvents = 'none'; });
    return {
      render(p) {
        const u = p * (pL.length - 1);
        lineL.set(pathD(partial(pL, u)));
        lineN.setAttribute('d', pathD(partial(pN, u)));
        const n = Math.floor(u + 1e-6);
        dL.forEach((d, i) => { const on = i <= u + 1e-6; d.style.opacity = on ? 1 : 0; vis(d, on); });
        dN.forEach((d, i) => { const on = i <= u + 1e-6; d.style.opacity = on ? 1 : 0; vis(d, on); });
        const hx = lerp(pL[0][0], pL[pL.length - 1][0], u / (pL.length - 1));
        setA(head, { x1: hx.toFixed(1), x2: hx.toFixed(1) });
        headT.textContent = `L = ${L[n][1]}`;
        headT.setAttribute('x', (hx + (hx > box.r - 60 ? -6 : 6)).toFixed(1));
        headT.setAttribute('text-anchor', hx > box.r - 60 ? 'end' : 'start');
        worm.forEach((w, k) => {
          const uk = Math.max(0, u - k * 0.1);
          const pt = partial(pL, uk).pop();
          setA(w, { cx: pt[0].toFixed(1), cy: pt[1].toFixed(1) });
          w.style.opacity = p > 0.002 && p < 0.998 ? String(0.9 - k * 0.11) : '0';
        });
        stall.style.opacity = seg(p, 0.75, 0.95).toFixed(3);
        cx.read([
          { k: 'worm length', v: String(L[n][1]) },
          { k: 'looped', v: L[n][2].toFixed(5) },
          { k: 'loopless', v: N[n][2].toFixed(5) },
          { k: 'cosine, looped', v: f4(L[n][2]), big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 04 · E11 DAG
  dag(cx) {
    const E = cx.D.e11.bias;
    const { sm, W } = cx.size('a');
    const H = sm ? Math.round(W * 0.95) : VH;
    const svg = mkSvg(cx.host('a'), W, H, sm);
    const g = S('g', {}, svg);
    // desktop: the line-end labels sit right of box.r and must end before 480; phone: a legend above the plot
    const box = sm ? { l: 44, r: W - 14, t: 64, b: H - 40 } : { l: 52, r: 382, t: 28, b: 254 };
    const x = lg(140, 28000, box.l, box.r), y = lin(0, 0.09, box.b, box.t);
    axes(g, { x, y, box, xt: [200, 1000, 5000, 20000], yt: [0, 0.02, 0.04, 0.06, 0.08], xf: (v) => (v >= 1000 ? `${v / 1000}k` : String(v)), yf: f2, xl: 'samples · log', yl: 'mean |Â − A| on the support' });
    const cyc = E.filter((b) => b[0].startsWith('cyclic')), dag = E.filter((b) => b[0].startsWith('DAG'));
    const id = `fd-c${++uid}`;
    const clip = S('clipPath', { id }, S('defs', {}, svg));
    const cr = S('rect', { x: box.l, y: 0, width: 0, height: H }, clip);
    const gc = S('g', { 'clip-path': `url(#${id})` }, g);
    const band = (rows, col) => {
      const top = rows.map((b) => [x(b[1]), y(b[4])]), bot = rows.map((b) => [x(b[1]), y(b[3])]).reverse();
      S('path', { d: `${pathD(top)}L${bot.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L')}Z`, fill: col, class: 'fd-band' }, gc);
    };
    band(cyc, RED); band(dag, LIME);
    glowPath(gc, 'fd-line--fail').set(pathD(cyc.map((b) => [x(b[1]), y(b[2])])));
    glowPath(gc, 'fd-line--ok').set(pathD(dag.map((b) => [x(b[1]), y(b[2])])));
    const fiml = cyc.filter((b) => b[5] != null);
    S('path', { class: 'fd-line fd-line--ref fd-line--dash', d: pathD(fiml.map((b) => [x(b[1]), y(b[5])])) }, gc);
    const tipB = (b, kind, v, lo, hi) => `<b>${b[0]} · ${kind}</b> · ${int(b[1])} samples<br>mean |Â − A| ${f4(v)} · 95% [${f4(lo)}, ${f4(hi)}]<br>${SRC('E11', 'e11_functional.json')}`;
    const marks = [];
    cyc.forEach((b, i) => marks.push({ i, c: mk(g, x(b[1]), y(b[2]), 3.6, RED, tipB(b, 'OLS', b[2], b[3], b[4]), { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 }) }));
    dag.forEach((b, i) => marks.push({ i, c: mk(g, x(b[1]), y(b[2]), 3.6, LIME, tipB(b, 'OLS', b[2], b[3], b[4]), { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 }) }));
    cyc.forEach((b, i) => {
      if (b[5] == null) return;
      const d = S('rect', { x: x(b[1]) - 3.6, y: y(b[5]) - 3.6, width: 7.2, height: 7.2, fill: CYAN, transform: `rotate(45 ${x(b[1]).toFixed(1)} ${y(b[5]).toFixed(1)})`, class: 'fd-mk' }, g);
      d.dataset.tip = tipB(b, 'FIML', b[5], b[6], b[7]);
      marks.push({ i, c: d });
    });
    const last = (rows, k) => rows[rows.length - 1][k];
    const labs = sm
      ? legend(g, [['● cyclic · OLS', 'fd-lab fd-lab--fail'], ['● DAG · OLS', 'fd-lab fd-lab--ok'], ['◆ cyclic · FIML', 'fd-lab fd-lab--ref']], 14, 18, W - 14, CHS)
      : [
        T(g, box.r + 6, y(last(cyc, 2)) + 3, 'cyclic · OLS', 'fd-lab fd-lab--fail'),
        T(g, box.r + 6, y(last(dag, 2)) + 11, 'DAG · OLS', 'fd-lab fd-lab--ok'),
        T(g, box.r + 6, y(last(cyc, 5)) - 5, 'cyclic · FIML', 'fd-lab fd-lab--ref'),
      ];
    const xs = cyc.map((b) => x(b[1]));
    return {
      render(p) {
        const u = p * (xs.length - 1);
        const n = Math.min(xs.length - 1, Math.floor(u + 1e-6));
        const hx = lerp(xs[Math.floor(Math.min(u, xs.length - 1.0001))], xs[Math.min(xs.length - 1, Math.floor(u) + 1)], u - Math.floor(u));
        cr.setAttribute('width', Math.max(0, (p >= 1 ? box.r : hx) - box.l + 4).toFixed(1));
        for (const m of marks) { const on = m.i <= u + 1e-6; m.c.style.opacity = on ? 1 : 0; vis(m.c, on); }
        if (!sm) labs.forEach((l) => { l.style.opacity = seg(p, 0.9, 1).toFixed(3); });
        const c = cyc[n], d = dag[n];
        cx.read([
          { k: 'samples', v: int(c[1]) },
          { k: 'cyclic OLS', v: f4(c[2]) },
          { k: 'FIML', v: c[5] == null ? '–' : f4(c[5]) },
          { k: `DAG ${nc('(j > i)')}`, v: f4(d[2]), big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 05 · E10 cluster system
  cluster(cx) {
    const E = cx.D.e10;
    const { sm, W } = cx.size('a');
    const n = E.names.length, x0 = sm ? 14 : 30, y0 = sm ? 44 : 40, size = sm ? W - 28 : 216, cs = size / n;
    // phone layout: the Rand-index bars go under the matrix
    const bx0 = sm ? 14 : 282, bx1 = sm ? W - 14 : 462, by0 = sm ? y0 + size + 50 : 58;
    const svg = mkSvg(cx.host('a'), W, sm ? by0 + 144 : VH, sm);
    const g = S('g', {}, svg);
    T(g, x0, 18, 'learned dataspace distance', 'fd-lab');
    T(g, x0, 30, 'nodes ordered by hidden cluster', 'fd-lab', 'start').style.opacity = 0.7;
    const cv = document.createElement('canvas'); cv.width = n; cv.height = n;
    const c2 = cv.getContext('2d'), img = c2.createImageData(n, n);
    let dmax = 0;
    E.dist.forEach((row) => row.forEach((v) => { dmax = Math.max(dmax, v); }));
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const t = 1 - clamp(E.dist[i][j] / dmax);
      const k = (i * n + j) * 4;
      img.data[k] = Math.round(lerp(10, 195, t ** 1.6)); img.data[k + 1] = Math.round(lerp(14, 255, t ** 1.25)); img.data[k + 2] = Math.round(lerp(34, 74, t)); img.data[k + 3] = 255;
    }
    c2.putImageData(img, 0, 0);
    const id = `fd-c${++uid}`;
    const clip = S('clipPath', { id }, S('defs', {}, svg));
    const band = S('polygon', { points: '' }, clip);
    const hm = S('g', { 'clip-path': `url(#${id})` }, g);
    const im = S('image', { x: x0, y: y0, width: size, height: size, preserveAspectRatio: 'none' }, hm);
    im.setAttribute('href', cv.toDataURL());
    im.style.imageRendering = 'pixelated';
    for (let i = 4; i < n; i += 4) {
      const a = i % 16 === 0 ? 0.85 : i % 8 === 0 ? 0.5 : 0.22;
      const p = x0 + i * cs;
      S('line', { x1: p, x2: p, y1: y0, y2: y0 + size, stroke: `rgba(5,7,15,${a})`, 'stroke-width': i % 16 === 0 ? 1.6 : 1 }, hm);
      S('line', { y1: p, y2: p, x1: x0, x2: x0 + size, stroke: `rgba(5,7,15,${a})`, 'stroke-width': i % 16 === 0 ? 1.6 : 1 }, hm);
    }
    for (let c = 0; c < 8; c++) T(g, x0 + (c * 4 + 2) * cs, y0 + size + 12, `C${c}`, 'fd-ax', 'middle');
    S('rect', { x: x0, y: y0, width: size, height: size, fill: 'none', stroke: 'rgba(160,180,255,.18)' }, g);
    const probe = S('rect', { width: cs, height: cs, fill: 'none', stroke: '#fff', 'stroke-width': 1.2, opacity: 0 }, g);
    const hit = S('rect', { x: x0, y: y0, width: size, height: size, fill: 'transparent', 'data-fd-hit': '' }, g);
    hit.style.cursor = 'crosshair';
    cx.cellHover(hit, (fx, fy) => {
      const j = clamp(Math.floor(fx * n), 0, n - 1), i = clamp(Math.floor(fy * n), 0, n - 1);
      setA(probe, { x: x0 + j * cs, y: y0 + i * cs, opacity: 1 });
      return { node: probe, html: `<b>${E.names[i]} ↔ ${E.names[j]}</b><br>learned distance ${f3(E.dist[i][j])}<br>${SRC('E10', 'e10_cluster.json')}` };
    }, () => probe.setAttribute('opacity', 0));
    // ARI bars
    const AR = [['clusters (8)', 'clusters (8)'], ['pairs (4)', 'pairs of clusters (4)'], ['quads (2)', 'quads of clusters (2)']];
    T(g, bx0, by0, 'adjusted Rand index', 'fd-lab');
    const bars = AR.map(([key, label], i) => {
      const yy = sm ? by0 + 30 + i * 40 : 92 + i * 56, v = E.ari[key];
      T(g, bx0, yy - 8, label, 'fd-lab fd-lab--ink');
      S('rect', { x: bx0, y: yy, width: bx1 - bx0, height: 12, rx: 3, fill: 'rgba(160,180,255,.07)' }, g);
      const r = S('rect', { x: bx0, y: yy, width: 0, height: 12, rx: 3, fill: LIME, class: 'fd-mk' }, g);
      r.dataset.tip = `<b>ARI · ${label}</b> ${f3(v)}<br>hidden hierarchy against the learned merge tree<br>${SRC('E10', 'e10_cluster.json')}`;
      const t = T(g, bx1, sm ? yy - 5 : yy + 28, f2(v), 'fd-lab fd-lab--ok fd-lab--big', 'end');
      return { r, t, v, i };
    });
    T(g, bx0, sm ? by0 + 140 : 262, '1.00 = recovered exactly', 'fd-lab').style.opacity = 0.75;
    return {
      render(p) {
        const w = ease(seg(p, 0, 0.7)) * n * 1.02;
        const W = w * cs;
        band.setAttribute('points', [[x0, y0], [x0 + W, y0], [x0 + size, y0 + size - W], [x0 + size, y0 + size], [x0 + size - W, y0 + size], [x0, y0 + W]].map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' '));
        for (const b of bars) {
          const k = ease(seg(p, 0.5 + b.i * 0.1, 0.85 + b.i * 0.05));
          b.r.setAttribute('width', ((bx1 - bx0) * b.v * k).toFixed(1));
          b.t.style.opacity = seg(k, 0.6, 1).toFixed(3);
          vis(b.r, k > 0.05);
        }
        cx.read([
          { k: 'nodes', v: String(n) },
          { k: 'R² cluster-mates', v: f3(E.loo.cluster_mates) },
          { k: 'R² distant', v: f3(E.loo.random_far) },
          { k: 'ARI pairs · quads', v: `${f2(E.ari['pairs (4)'])} · ${f2(E.ari['quads (2)'])}`, big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 06 · E12 sampled brains
  brains(cx) {
    const E = cx.D.e12;
    const { sm, W } = cx.size('a');
    const y0 = 48, cs = 20, n = E.brains.length, x0 = sm ? Math.round((W - n * cs) / 2) + 6 : 34;
    // phone layout: the test errors go under the matrix
    const lx = sm ? 14 : 250, ax0 = sm ? 104 : 330, ax1 = sm ? W - 16 : 462, ly0 = sm ? y0 + n * cs + 58 : y0;
    const svg = mkSvg(cx.host('a'), W, sm ? ly0 + n * cs + 28 : VH, sm);
    const g = S('g', {}, svg);
    T(g, x0 - 18, 22, 'CKA between brains', 'fd-lab');
    const cells = [];
    for (let i = 0; i < n; i++) {
      T(g, x0 - 6, y0 + i * cs + cs / 2 + 3, String(i + 1), 'fd-ax', 'end');
      T(g, x0 + i * cs + cs / 2, y0 - 6, String(i + 1), 'fd-ax', 'middle');
      for (let j = 0; j < n; j++) {
        const v = E.cka[i][j];
        const a = i === j ? 0.95 : 0.1 + 0.88 * clamp((v - 0.965) / 0.035);
        const r = S('rect', { x: x0 + j * cs + 0.75, y: y0 + i * cs + 0.75, width: cs - 1.5, height: cs - 1.5, rx: 2.5, fill: `rgba(195,255,74,${a.toFixed(3)})` }, g);
        const bi = E.brains[i], bj = E.brains[j];
        r.dataset.tip = i === j ? `<b>brain ${i + 1}</b> · ${bi[0]} · lr ${bi[1]} · seed ${bi[2]}` : `<b>${i + 1} ${bi[0]} ↔ ${j + 1} ${bj[0]}</b><br>CKA ${f4(v)}<br>lr ${bi[1]} / ${bj[1]} · seeds ${bi[2]} / ${bj[2]}<br>${SRC('E12', 'e12_starsystemization.json')}`;
        cells.push({ r, k: Math.max(i, j) });
      }
    }
    T(g, x0, y0 + n * cs + 16, 'scale 0.965 → 1', 'fd-ax');
    // test NMSE per brain
    const x = lg(5e-4, 0.05, ax0, ax1);
    T(g, lx, sm ? ly0 - 16 : 22, 'test NMSE of each brain · log', 'fd-lab');
    const gl = S('g', { class: 'fd-ax' }, g);
    for (const v of [0.001, 0.01]) { S('line', { class: 'fd-gl', x1: x(v), x2: x(v), y1: ly0 - 4, y2: ly0 + n * cs }, g); T(gl, x(v), ly0 + n * cs + 13, String(v), '', 'middle'); }
    const dots = E.brains.map((b, i) => {
      const yy = ly0 + i * cs + cs / 2;
      const t = T(g, lx, yy + 3, `${i + 1} ${b[0]}`, 'fd-lab fd-lab--ink');
      t.style.textTransform = 'none';
      S('line', { x1: ax0, x2: ax1, y1: yy, y2: yy, stroke: 'rgba(160,180,255,.07)' }, g);
      const worst = b[3] > 0.02;
      const c = mk(g, x(b[3]), yy, 4, worst ? AMBER : LIME, `<b>brain ${i + 1} · ${b[0]}</b> · lr ${b[1]} · seed ${b[2]}<br>test NMSE ${f4(b[3])}<br>${SRC('E12', 'e12_starsystemization.json')}`, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 });
      return { c, t, i };
    });
    return {
      render(p) {
        const k = p * (n + 0.5);
        for (const c of cells) { const a = clamp(k - c.k); c.r.style.opacity = a.toFixed(3); vis(c.r, a > 0.05); }
        let shown = 0;
        for (const d of dots) { const a = clamp(k - d.i); d.c.style.opacity = a.toFixed(3); d.t.style.opacity = (0.35 + 0.65 * a).toFixed(3); vis(d.c, a > 0.05); if (a > 0.5) shown++; }
        cx.read([
          { k: 'brains', v: `${shown}/${n}` },
          { k: 'min CKA', v: f3(E.ckaMin) },
          { k: 'holonomy', v: f4(E.comp) },
          { k: 'mean CKA', v: f3(E.ckaMean), big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 07 · E13 navigation
  navigate(cx) {
    const E = cx.D.e13;
    const NAMES = ['greedy', 'PPO', 'REINFORCE', 'SARSA(λ)', 'Q-learning', 'MC exploring starts'];
    const SHORT = ['greedy', 'PPO', 'REINFORCE', 'SARSA(λ)', 'Q', 'MC-ES'];
    const { sm, W } = cx.size('a');
    // phone layout: shorter agent names and narrower columns
    const y0 = 56, rh = sm ? 28 : 30, cx0 = sm ? 94 : 128, bx1 = sm ? W - 12 : 462, bx0 = sm ? bx1 - 44 : 384, cx1 = sm ? bx0 - 12 : 352;
    const svg = mkSvg(cx.host('a'), W, sm ? y0 + 6 * rh + 12 : VH, sm);
    const g = S('g', {}, svg);
    (sm ? ['greedy', 'PPO', 'REINFORCE', 'SARSA(λ)', 'Q-learning', 'MC-ES'] : NAMES).forEach((nm, a) => {
      const t = T(g, 14, y0 + a * rh + rh / 2 + 3, nm, 'fd-lab fd-lab--ink');
      t.style.textTransform = 'none'; t.style.letterSpacing = '.02em';
    });
    const cap = T(g, sm ? 14 : cx0, 22, '', 'fd-lab');
    const sub = T(g, sm ? 14 : cx0, 36, '', 'fd-lab');
    sub.style.opacity = 0.7;
    const fracT = T(g, bx1, 36, '', 'fd-lab', 'end');
    let mode = 'hard', cells = [], heads = [], bars = [];
    const cellG = S('g', {}, g), barG = S('g', {}, g);
    function build() {
      cellG.replaceChildren(); barG.replaceChildren();
      const rows = mode === 'hard' ? E.rows.filter((r) => r[4]) : E.rows;
      const nc0 = rows.length, gap = mode === 'hard' ? 8 : 1.5;
      const w = (cx1 - cx0 - gap * (nc0 - 1)) / nc0;
      cap.textContent = mode === 'hard' ? 'the 4 synergy tasks · target D1' : 'all 25 tasks · 5 targets × 5 weights';
      sub.textContent = mode === 'hard' ? 'cost weight w →' : 'grouped by target';
      fracT.textContent = 'solved';
      heads = rows.map((r, j) => {
        if (mode === 'hard') return T(cellG, cx0 + j * (w + gap) + w / 2, y0 - 7, sm ? String(r[1]).replace(/^0\./, '.') : `w ${r[1]}`, 'fd-ax', 'middle');
        if (j % 5 === 0) return T(cellG, cx0 + j * (w + gap) + (5 * (w + gap)) / 2 - gap, y0 - 7, r[0], 'fd-ax', 'middle');
        return null;
      });
      cells = [];
      rows.forEach((r, j) => {
        r[5].forEach((res, a) => {
          const [ret, reg, opt, set] = res;
          const rect = S('rect', { x: cx0 + j * (w + gap), y: y0 + a * rh + 4, width: w, height: rh - 8, rx: mode === 'hard' ? 4 : 1.5, class: 'fd-mk' }, cellG);
          rect.setAttribute('fill', opt ? 'rgba(195,255,74,.85)' : 'rgba(255,93,108,.16)');
          rect.setAttribute('stroke', opt ? 'rgba(195,255,74,.9)' : 'rgba(255,93,108,.75)');
          rect.setAttribute('stroke-width', 1);
          rect.dataset.tip = `<b>${NAMES[a]} · ${r[0]} · w ${r[1]}</b>${r[4] ? ' · synergy task' : ''}<br>return ${f4(ret)} against optimum ${f4(r[2])} · regret ${num(reg)}<br>picked ${set.replace(/\+/g, ' + ')} · optimal ${r[3].replace(/\+/g, ' + ')}<br>${SRC('E13', 'e13_walker.json')}`;
          let mark = null;
          if (!opt && mode === 'hard') mark = T(cellG, cx0 + j * (w + gap) + w / 2, y0 + a * rh + rh / 2 + 3.5, '✕', 'fd-lab fd-lab--fail', 'middle');
          if (mark) mark.style.pointerEvents = 'none';
          cells.push({ rect, mark, j, a, opt });
        });
      });
      bars = E.agents.map((ag, a) => {
        const v = mode === 'hard' ? E.hard[ag] : E.frac[ag];
        const yy = y0 + a * rh + rh / 2 - 4;
        S('rect', { x: bx0, y: yy, width: bx1 - bx0, height: 8, rx: 2, fill: 'rgba(160,180,255,.07)' }, barG);
        const r = S('rect', { x: bx0, y: yy, width: 0, height: 8, rx: 2, fill: v >= 0.999 ? LIME : v > 0 ? 'rgba(195,255,74,.55)' : RED, class: 'fd-mk' }, barG);
        r.dataset.tip = `<b>${NAMES[a]}</b><br>optimal on ${mode === 'hard' ? 'the 4 synergy tasks' : 'all 25 tasks'}: ${f2(v)}<br>mean regret ${num(E.regret[ag])}<br>${SRC('E13', 'e13_walker.json')}`;
        const t = T(barG, bx1, yy - 3, f2(v), 'fd-ax', 'end');
        return { r, t, v };
      });
      return rows.length;
    }
    let cols = build();
    let last = 0;
    const api = {
      render(p) {
        last = p;
        const k = seg(p, 0, 0.75) * cols;
        const solved = Array(6).fill(0); let shownCols = 0;
        for (const c of cells) {
          const a = clamp(k - c.j);
          c.rect.style.opacity = a.toFixed(3);
          if (c.mark) c.mark.style.opacity = a.toFixed(3);
          vis(c.rect, a > 0.05);
          if (a > 0.5 && c.opt) solved[c.a]++;
        }
        shownCols = Math.min(cols, Math.round(k));
        const kb = ease(seg(p, 0.7, 1));
        bars.forEach((b) => { b.r.setAttribute('width', ((bx1 - bx0) * b.v * kb).toFixed(1)); b.t.style.opacity = kb.toFixed(3); vis(b.r, kb > 0.05); });
        const items = SHORT.map((s, a) => ({ k: nc(s), v: `${solved[a]}/${shownCols}` }));
        cx.read(items);
      },
      setMode(v) { if (v === mode) return; mode = v; cols = build(); api.render(last); },
    };
    return api;
  },

  // ---------------------------------------------------------------- 08 · E19 symmetry
  symmetry(cx) {
    const E = cx.D.e19;
    const { sm, W } = cx.size('a');
    const svg = mkSvg(cx.host('a'), W, sm ? 316 : VH, sm);
    const g = S('g', {}, svg);
    // all 120 permutations of D1..D5, grouped by the image of D1
    const perms = [];
    const rec = (a, rest) => { if (!rest.length) { perms.push(a); return; } rest.forEach((r, i) => rec([...a, r], rest.filter((_, j) => j !== i))); };
    rec([], [1, 2, 3, 4, 5]);
    const cyc = (p) => {
      const seen = new Set(), out = [];
      for (let i = 1; i <= 5; i++) {
        if (seen.has(i) || p[i - 1] === i) { seen.add(i); continue; }
        const c = []; let j = i;
        while (!seen.has(j)) { seen.add(j); c.push(j); j = p[j - 1]; }
        out.push(`(${c.join(' ')})`);
      }
      return out.length ? out.join('') : 'identity';
    };
    const STATE = {
      sym_cons: { inv: () => true, group: `${nc('S')}<sub>5</sub> · all`, short: 'identical node data · consistency over all nodes' },
      sym_target: { inv: (p) => p[0] === 1, group: `${nc('S')}<sub>4</sub> · fixes D1`, short: 'identical node data · infer D1 from the others' },
      real_cons: { inv: (p) => p.every((v, i) => v === i + 1), group: 'trivial', short: 'star data (codes of D1…D5) · consistency over all nodes' },
      real_target: { inv: (p) => p.every((v, i) => v === i + 1), group: 'trivial', short: 'star data · infer D1 from the others' },
    };
    const groups = [[], [], [], [], []];
    perms.forEach((p) => groups[p[0] - 1].push(p));
    // phone layout: each group of 24 in three columns
    // (the phone layout names D1 ↦ once, at the head of the row)
    const ncol = sm ? 3 : 4, gx0 = sm ? 50 : 26, gw = sm ? (W - 8 - gx0) / 5 : 92, sp = sm ? Math.min(14, (gw - 8) / 3) : 19;
    const dots = [];
    if (sm) T(g, 14, 34, 'D1 ↦', 'fd-lab');
    groups.forEach((list, gi) => {
      const gx = sm ? gx0 + gi * gw + (gw - (ncol - 1) * sp) / 2 - 4 : 26 + gi * gw;
      T(g, gx + ((ncol - 1) / 2) * sp + 4, 34, sm ? `D${gi + 1}` : `D1 ↦ D${gi + 1}`, gi === 0 ? 'fd-lab fd-lab--ok' : 'fd-lab', 'middle');
      list.forEach((p, k) => {
        const c = mk(g, gx + (k % ncol) * sp + 4, 52 + Math.floor(k / ncol) * sp, sm ? 4.4 : 5, LIME, '', { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 });
        c.style.transition = 'fill .45s, stroke .45s, r .45s';
        const id = p.every((v, i) => v === i + 1);
        if (id) { const ring = S('circle', { cx: c.getAttribute('cx'), cy: c.getAttribute('cy'), r: 8.5, fill: 'none', stroke: CYAN, 'stroke-width': 1, opacity: 0.8 }, g); ring.style.pointerEvents = 'none'; }
        dots.push({ c, p, idx: dots.length, name: cyc(p) });
      });
    });
    const tx = sm ? 14 : 26, ty = sm ? 182 : 198;
    const capT = T(g, tx, ty, '', 'fd-lab fd-lab--ink');
    capT.style.textTransform = 'none';
    const bigT = T(g, tx, sm ? ty + 46 : 238, '', 'fd-lab fd-lab--big fd-lab--ok');
    const subT = T(g, tx, sm ? ty + 68 : 258, '', 'fd-lab');
    const eqTxt = ['gradient equivariance error', `${sci(E.eq)} over ${E.checks} checks`];
    if (sm) TL(g, tx, ty + 108, eqTxt, 'fd-lab fd-lab--ref');
    else T(g, 26, 282, eqTxt.join(' '), 'fd-lab fd-lab--ref');
    let state = 'sym_cons', manual = false, last = 0;
    const segApi = { select: null };
    function paint() {
      const st = STATE[state];
      const s = E.sum[state];
      let count = 0;
      for (const d of dots) {
        const inv = st.inv(d.p);
        if (inv) count++;
        d.c.style.fill = inv ? LIME : 'rgba(255,93,108,.12)';
        d.c.style.stroke = inv ? 'rgba(5,7,15,.9)' : 'rgba(255,93,108,.6)';
        d.c.style.r = inv ? '5.2px' : '3.8px';
        d.c.dataset.tip = `<b>π = ${d.name}</b> · D1 ↦ D${d.p[0]}<br>${inv ? 'leaves the loss invariant' : 'changes the loss'} under: ${st.short}<br>${SRC('E19', 'e19_symmetry.json')}`;
      }
      const sub = count < E.n ? ['mean relative loss change', `of the others ${f4(s.mean_rel_change_others)}`] : ['every relabelling leaves', 'the loss unchanged'];
      if (sm) { setLines(capT, st.short.split(' · ')); setLines(subT, sub); } else { capT.textContent = st.short; subT.textContent = sub.join(' '); }
      bigT.textContent = `${count} / ${E.n} invariant`;
      return count;
    }
    let count = paint();
    const api = {
      render(p) {
        last = p;
        for (const d of dots) { const a = clamp(p * 7 - d.idx * 0.035); d.c.style.opacity = a.toFixed(3); vis(d.c, a > 0.05); }
        if (!manual) {
          const want = p < 0.42 ? 'sym_cons' : p < 0.72 ? 'sym_target' : 'real_cons';
          if (want !== state) { state = want; count = paint(); segApi.select?.(want); }
        }
        const st = STATE[state], s = E.sum[state];
        cx.read([
          { k: 'invariant', v: `${count} / ${E.n}` },
          { k: 'symmetry group', v: st.group },
          { k: 'loss change', v: count < E.n ? f4(s.mean_rel_change_others) : '–' },
          { k: 'relabellings', v: String(count), big: true },
        ]);
      },
      setMode(v) { manual = true; if (v !== state) { state = v; count = paint(); } api.render(last); },
      bindSeg(sel) { segApi.select = sel; },
    };
    return api;
  },

  // ---------------------------------------------------------------- 09 · E18 Fibonacci
  fib(cx) {
    const E = cx.D.e18;
    const { sm, W } = cx.size('a');
    // phone layout: the eigenvector plane goes under the number line, the ruler under both
    const svg = mkSvg(cx.host('a'), W, sm ? 330 : VH, sm);
    const g = S('g', {}, svg);
    // number line of eigenvalues
    const nx = lin(-1, 2, 50, sm ? W - 44 : 230), ny = 92; // the label centred on −1/φ needs 64 units on its left
    T(g, sm ? 14 : 26, 24, 'eigenvalues of [[1, 1], [1, 0]]', 'fd-lab');
    const ax = S('g', { class: 'fd-ax' }, g);
    S('line', { x1: nx(-1), x2: nx(2), y1: ny, y2: ny }, ax);
    for (const v of [-1, 0, 1, 2]) { S('line', { x1: nx(v), x2: nx(v), y1: ny - 4, y2: ny + 4 }, ax); T(ax, nx(v), ny + 17, String(v), '', 'middle'); }
    mk(g, nx(PHI), ny, 5, LIME, `<b>λ1 = φ ≈ 1.618</b><br>printed and verified<br>${SRC('E18', 'e18_math.json')}`, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 });
    T(g, nx(PHI), ny - 30, 'λ1 = φ', 'fd-lab fd-lab--ok', 'middle').style.textTransform = 'none';
    const ghost = S('circle', { cx: nx(PHI), cy: ny, r: 8.5, fill: 'none', stroke: AMBER, 'stroke-width': 1.3, 'stroke-dasharray': '2 2' }, g);
    const docT = T(g, nx(PHI) + 4, ny - 46, 'printed: λ2 = φ', 'fd-lab fd-lab--fix', 'middle');
    docT.style.textTransform = 'none';
    const strike = S('line', { x1: nx(PHI) - 42, x2: nx(PHI) - 42, y1: ny - 49, y2: ny - 49, stroke: AMBER, 'stroke-width': 1.4 }, g);
    const mover = mk(g, nx(PHI), ny, 5, AMBER, `<b>λ2 = −1/φ ≈ −0.618</b><br>printed: λ2 = φ (FP p. 10)<br>${SRC('E18', 'e18_math.json')}`, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 });
    const okT = T(g, nx(-1 / PHI), ny - 30, 'λ2 = −1/φ ≈ −0.618', 'fd-lab fd-lab--ok', 'middle');
    okT.style.textTransform = 'none';
    // eigenvector plane
    const ox = sm ? Math.round(W / 2) + 28 : 354, oy = sm ? 208 : 124, u = 31;
    const P = (vx, vy) => [ox + vx * u, oy - vy * u];
    T(g, sm ? 14 : 262, sm ? 140 : 24, 'eigenvectors', 'fd-lab');
    S('line', { x1: ox - 80, x2: ox + 80, y1: oy, y2: oy, stroke: 'rgba(160,180,255,.22)' }, g);
    S('line', { x1: ox, x2: ox, y1: oy + 22, y2: oy - 52, stroke: 'rgba(160,180,255,.22)' }, g);
    const arrow = (col, dash) => {
      const gg = S('g', {}, g);
      const l = S('line', { x1: ox, y1: oy, stroke: col, 'stroke-width': 2, 'stroke-dasharray': dash || 'none', 'stroke-linecap': 'round' }, gg);
      const h = S('path', { fill: col }, gg);
      return { gg, set(vx, vy) { const [x2, y2] = P(vx, vy); setA(l, { x2: x2.toFixed(1), y2: y2.toFixed(1) }); const a = Math.atan2(y2 - oy, x2 - ox); const L = 7; h.setAttribute('d', `M${x2.toFixed(1)} ${y2.toFixed(1)}L${(x2 - L * Math.cos(a - 0.4)).toFixed(1)} ${(y2 - L * Math.sin(a - 0.4)).toFixed(1)}L${(x2 - L * Math.cos(a + 0.4)).toFixed(1)} ${(y2 - L * Math.sin(a + 0.4)).toFixed(1)}Z`); } };
    };
    const v1 = arrow(LIME); v1.set(PHI, 1);
    // phone layout: v1's label above its tip, the printed vector's label left of its tip
    if (sm) T(g, P(PHI, 1)[0], P(PHI, 1)[1] - 8, 'v1 = [φ,1]', 'fd-lab fd-lab--ok', 'middle').style.textTransform = 'none';
    else T(g, P(PHI, 1)[0] + 5, P(PHI, 1)[1] + 4, 'v1 = [φ,1]', 'fd-lab fd-lab--ok', 'start').style.textTransform = 'none';
    const vd = arrow(AMBER, '3 3'); vd.set(-PHI, 1);
    const vdT = sm ? T(g, P(-PHI, 1)[0] - 8, P(-PHI, 1)[1] + 4, 'printed [−φ, 1]', 'fd-lab fd-lab--fix', 'end')
      : T(g, P(-PHI, 1)[0] - 6, P(-PHI, 1)[1] + 16, 'printed [−φ, 1]', 'fd-lab fd-lab--fix', 'middle');
    vdT.style.textTransform = 'none';
    const v2 = arrow(LIME);
    const v2T = sm ? T(g, P(-1 / PHI, 1)[0] + 4, P(-1 / PHI, 1)[1] - 9, '[−1/φ, 1]', 'fd-lab fd-lab--ok', 'end')
      : T(g, P(-1 / PHI, 1)[0] - 2, P(-1 / PHI, 1)[1] - 9, '[−1/φ, 1]', 'fd-lab fd-lab--ok', 'middle');
    v2T.style.textTransform = 'none';
    const n1 = Math.hypot(PHI, 1), n2 = Math.hypot(1 / PHI, 1);
    const a1 = [PHI / n1, 1 / n1], a2 = [-1 / PHI / n2, 1 / n2], q = 9 / u;
    const corner = S('path', { d: `M${P(a1[0] * q, a1[1] * q).join(' ')}L${P((a1[0] + a2[0]) * q, (a1[1] + a2[1]) * q).join(' ')}L${P(a2[0] * q, a2[1] * q).join(' ')}`, fill: 'none', stroke: LIME, 'stroke-width': 1 }, g);
    // checks
    const checks = E.checks.filter((c) => /φ|\[\[1,1\],\[1,0\]\]|Binet/.test(c[0]));
    const rl = ruler(g, sm ? { x0: 22, x1: W - 8, y: 290, checks, hi: 1e-8, title: 'E18 checks · max error', sm } : { x0: 26, x1: 470, y: 240, checks, hi: 1e-8, title: 'E18 checks · max error' });
    return {
      render(p) {
        const k = easeIO(seg(p, 0.05, 0.5));
        const lam = lerp(PHI, -1 / PHI, k);
        const lift = Math.sin(k * Math.PI) * 26;
        setA(mover, { cx: nx(lam).toFixed(1), cy: (ny - lift).toFixed(1) });
        mover.style.fill = k > 0.98 ? LIME : AMBER;
        strike.setAttribute('x2', (nx(PHI) - 42 + 84 * seg(p, 0.02, 0.18)).toFixed(1));
        ghost.style.opacity = (1 - 0.6 * k).toFixed(3);
        okT.style.opacity = seg(p, 0.42, 0.52).toFixed(3);
        const kv = easeIO(seg(p, 0.15, 0.55));
        v2.set(lerp(-PHI, -1 / PHI, kv), 1);
        v2.gg.style.opacity = kv > 0 ? '1' : '0';
        vd.gg.style.opacity = (0.35 + 0.65 * (1 - kv)).toFixed(3);
        vdT.style.opacity = (0.4 + 0.6 * (1 - kv)).toFixed(3);
        v2T.style.opacity = seg(kv, 0.8, 1).toFixed(3);
        corner.style.opacity = seg(p, 0.5, 0.58).toFixed(3);
        const r = rl.place(seg(p, 0.5, 1));
        cx.read([
          { k: nc('λ2'), v: k > 0.98 ? '−0.618' : `${nc('φ')} printed` },
          { k: 'checks passed', v: `${r.shown}/${r.n}` },
          { k: 'largest error', v: r.shown ? sci(r.maxErr) : '–' },
          { k: nc('λ2'), v: k > 0.98 ? nc('−1/φ') : nc('φ ?'), big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 10 · E18 Jordan
  jordan(cx) {
    const E = cx.D.e18;
    const { sm, W } = cx.size('a');
    const svg = mkSvg(cx.host('a'), W, sm ? 320 : VH, sm);
    const g = S('g', {}, svg);
    // phone layout: the title on two lines, the key on a third
    const box = sm ? { l: 34, r: W - 12, t: 70, b: 190 } : { l: 52, r: 462, t: 40, b: 150 };
    const bw = (box.r - box.l) / 9, hw = sm ? Math.min(11, (bw - 5) / 2) : 11;
    const y = lin(0, 9, box.b, box.t);
    if (sm) {
      TL(g, 14, 16, ['superdiagonal of A^k,', 'in units of λ^(k−1) · exact formulas']).style.textTransform = 'none';
      legend(g, [['verified k', 'fd-lab fd-lab--ok'], ['printed k − 1', 'fd-lab fd-lab--fix']], 14, 50, W - 14, CHS).forEach((t) => { t.style.textTransform = 'none'; });
    } else {
      T(g, box.l - 26, 18, 'superdiagonal of A^k, in units of λ^(k−1) · exact formulas', 'fd-lab').style.textTransform = 'none';
      T(g, box.r, 32, 'printed k − 1', 'fd-lab fd-lab--fix', 'end').style.textTransform = 'none';
      T(g, box.r - 96, 32, 'verified k', 'fd-lab fd-lab--ok', 'end').style.textTransform = 'none';
    }
    const ax = S('g', { class: 'fd-ax' }, g);
    for (const v of [0, 3, 6, 9]) { S('line', { class: 'fd-gl', x1: box.l, x2: box.r, y1: y(v), y2: y(v) }, g); T(ax, box.l - 6, y(v) + 3, String(v), '', 'end'); }
    S('line', { x1: box.l, x2: box.r, y1: box.b, y2: box.b }, ax);
    const bars = [];
    for (let k = 1; k <= 9; k++) {
      const cxk = box.l + (k - 0.5) * bw;
      T(ax, cxk, box.b + 12, `k=${k}`, '', 'middle');
      const okb = S('rect', { x: cxk - hw - 2, width: hw, y: box.b, height: 0, rx: 2, fill: LIME, class: 'fd-mk' }, g);
      okb.dataset.tip = `<b>A^${k}</b> · verified superdiagonal ${k}λ^${k - 1}<br>printed (${k} − 1)λ^${k - 1} = ${k - 1}λ^${k - 1}<br>${SRC('E18', 'e18_math.json')}`;
      const doc = S('rect', { x: cxk + 2, width: hw, y: box.b, height: 0, rx: 2, fill: 'rgba(255,181,71,.12)', stroke: AMBER, 'stroke-width': 1, class: 'fd-mk' }, g);
      doc.dataset.tip = okb.dataset.tip;
      bars.push({ k, okb, doc });
    }
    const checks = E.checks.filter((c) => /λ/.test(c[0]) && !/φ/.test(c[0]));
    const rl = ruler(g, sm ? { x0: 22, x1: W - 8, y: 280, checks, hi: 1e-8, title: 'E18 Jordan checks · max error', sm } : { x0: 26, x1: 470, y: 240, checks, hi: 1e-8, title: 'E18 Jordan checks · max error' });
    return {
      render(p) {
        const kk = 1 + seg(p, 0, 0.55) * 8.999;
        let cur = 1;
        for (const b of bars) {
          const a = ease(clamp(kk - b.k + 1));
          if (a > 0.5) cur = b.k;
          const h1 = (y(0) - y(b.k)) * a, h2 = (y(0) - y(b.k - 1)) * a;
          setA(b.okb, { y: (box.b - h1).toFixed(1), height: Math.max(0, h1).toFixed(1) });
          setA(b.doc, { y: (box.b - h2).toFixed(1), height: Math.max(0, h2).toFixed(1) });
          vis(b.okb, a > 0.05); vis(b.doc, a > 0.05);
        }
        const r = rl.place(seg(p, 0.52, 1));
        cx.read([
          { k: 'k', v: String(cur) },
          { k: 'verified', v: nc(`${cur}λ<sup>${cur - 1}</sup>`) },
          { k: 'printed', v: nc(`${cur - 1}λ<sup>${cur - 1}</sup>`) },
          { k: 'checks passed', v: `${r.shown}/${r.n}` },
          { k: 'largest error', v: r.shown ? sci(r.maxErr) : '–', big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 11 · E18 line graphs
  dual(cx) {
    const E = cx.D.e18;
    const { sm, W } = cx.size('a');
    const H = sm ? Math.round(W * 1.02) + 14 : VH;
    const svg = mkSvg(cx.host('a'), W, H, sm);
    const g = S('g', {}, svg);
    // desktop: the series labels sit right of box.r and must end before 480; phone: a legend (up to four lines) above the plot
    const box = sm ? { l: 44, r: W - 14, t: 92, b: H - 40 } : { l: 52, r: 354, t: 24, b: 252 };
    const x = lin(0, 5, box.l, box.r), y = lg(0.7, 2e6, box.b, box.t);
    axes(g, { x, y, box, xt: [0, 1, 2, 3, 4, 5], yt: [1, 10, 100, 1e3, 1e4, 1e5, 1e6], xf: String, yf: (v) => (v >= 1e6 ? '1M' : v >= 1e3 ? `${v / 1e3}k` : String(v)), xl: 'order k of the vertex–edge swap', yl: 'vertices of the k-th swap · log' });
    const series = Object.keys(E.lg).map((nk) => {
      const n = +nk, seq = E.lg[nk];
      const col = n === 3 ? LIME : n === 2 ? INK3 : AMBER;
      const pts = seq.map((v, k) => [x(k), v > 0 ? y(v) : box.b + 8]);
      const gp = n === 3 ? glowPath(g, 'fd-line--ok') : null;
      const path = gp ? gp.main : S('path', { class: `fd-line ${n === 2 ? '' : 'fd-line--fix'}`, stroke: col, 'stroke-dasharray': n === 2 ? '3 3' : 'none' }, g);
      const setD = gp ? (d) => gp.set(d) : (d) => path.setAttribute('d', d);
      path.style.opacity = n > 3 ? String(0.45 + (n - 4) * 0.18) : '1';
      const dots = seq.map((v, k) => {
        const html = `<b>L<sup>${k}</sup>(K<sub>${n}</sub>)</b> · ${int(v)} vertices<br>${v ? `${E.lgDeg[nk][k]}-regular · ${E.lgComplete[nk][k] ? 'complete' : 'not complete'}` : 'interlinking has died out'}<br>${SRC('E18', 'e18_math.json')}`;
        return mk(g, pts[k][0], pts[k][1], n === 3 ? 4 : 3.2, col, html, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 });
      });
      const lv = seq[seq.length - 1];
      const text = n === 2 ? 'K2 · dies out' : n === 3 ? 'K3 = 3 · complete' : `K${n} · ${int(lv)}`, cls = `fd-lab ${n === 3 ? 'fd-lab--ok' : n === 2 ? '' : 'fd-lab--fix'}`;
      const lab = sm ? null : T(g, box.r + 8, (lv > 0 ? y(lv) : box.b + 8) + 3, text, cls);
      if (lab) lab.style.textTransform = 'none';
      return { n, seq, pts, setD, dots, lab, text, cls };
    });
    if (sm) legend(g, series.map((s) => [`${s.n === 2 ? '○' : '●'} ${s.text}`, s.cls]), 14, 18, W - 14, CHS).forEach((t, i) => { t.style.textTransform = 'none'; series[i].lab = t; });
    T(g, box.l + 6, box.b + 8 + 3, '0', 'fd-ax');
    return {
      render(p) {
        const u = p * 5;
        for (const s of series) {
          s.setD(pathD(partial(s.pts, Math.min(u, s.pts.length - 1))));
          s.dots.forEach((d, k) => { const on = k <= u + 1e-6; d.style.opacity = on ? 1 : 0; vis(d, on); });
          s.lab.style.opacity = seg(p, 0.92, 1).toFixed(3);
        }
        const k = Math.min(5, Math.floor(u + 1e-6));
        const at = (n) => { const s = E.lg[n]; return k < s.length ? int(s[k]) : '0'; };
        cx.read([
          { k: 'order k', v: String(k) },
          { k: 'K2', v: at('2') },
          { k: 'K3', v: at('3') },
          { k: 'K4', v: at('4') },
          { k: 'K7 vertices', v: at('7'), big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 12 · E11 ▽-algebra
  nabla(cx) {
    const E = cx.D.e11;
    const { sm, W } = cx.size('a');
    // phone layout: the coupling plot goes under the blocks and their properties
    const fx = 40, fy = sm ? 46 : 38, fs = 140, unit = fs / 7;
    const box = sm ? { l: 44, r: W - 16, t: 330, b: 490 } : { l: 290, r: 462, t: 44, b: 250 };
    const svg = mkSvg(cx.host('a'), W, sm ? box.b + 36 : VH, sm);
    const g = S('g', {}, svg);
    if (sm) TL(g, 14, 18, ['A1 ▽ A2 ▽ A3 · block diagonal', '(illustrative sizes)']);
    else T(g, 26, 22, 'A1 ▽ A2 ▽ A3 · block diagonal (illustrative sizes)', 'fd-lab');
    S('rect', { x: fx, y: fy, width: fs, height: fs, fill: 'rgba(160,180,255,.025)', stroke: 'rgba(160,180,255,.16)' }, g);
    const BL = [[0, 2, 'A1'], [2, 3, 'A2'], [5, 2, 'A3']];
    const blocks = BL.map(([o, s, nm], i) => {
      const gg = S('g', {}, g);
      const r = S('rect', { x: fx + o * unit + 1, y: fy + o * unit + 1, width: s * unit - 2, height: s * unit - 2, rx: 3, fill: 'rgba(195,255,74,.22)', stroke: LIME, 'stroke-width': 1.2, class: 'fd-mk' }, gg);
      r.dataset.tip = `<b>${nm}</b> · a ${s}×${s} linear system x = Ax + e<br>joined by ▽ as a diagonal block: dimensions add<br>${SRC('E11', 'e11_functional.json')}`;
      T(gg, fx + (o + s / 2) * unit, fy + (o + s / 2) * unit + 3.5, nm, 'fd-lab fd-lab--ink', 'middle');
      return { gg, r, s, i };
    });
    const dimT = T(g, fx, fy + fs + 18, '', 'fd-lab fd-lab--ink');
    dimT.style.textTransform = 'none';
    const inv = S('g', {}, g);
    S('rect', { x: fx + fs + 6, y: fy + fs - 30, width: 30, height: 30, rx: 3, fill: 'rgba(255,93,108,.08)', stroke: RED, 'stroke-dasharray': '3 3' }, inv);
    T(inv, fx + fs + 21, fy + fs - 11, 'B', 'fd-lab fd-lab--fail', 'middle');
    const invT = T(inv, fx + fs + 6, fy + fs - 38, '▽ B = ∅ ?', 'fd-lab fd-lab--fail');
    invT.style.textTransform = 'none';
    const PR = [['✓', 'associative', LIME], ['✓', 'commutative, up to permutation', LIME], ['✓', 'identity: the empty 0×0 system', LIME], ['✕', 'inverses: dim only grows', RED]];
    const props = PR.map(([m, t, c], i) => {
      const gg = S('g', {}, g);
      const py = sm ? fy + fs + 48 + i * 17 : 222 + i * 17;
      T(gg, sm ? 14 : 26, py, m, `fd-lab ${c === RED ? 'fd-lab--fail' : 'fd-lab--ok'}`);
      const tt = T(gg, sm ? 30 : 42, py, t, 'fd-lab fd-lab--ink');
      tt.style.textTransform = 'none';
      return gg;
    });
    // coupling: deviation from the ▽ solution
    const x = lin(0, 0.42, box.l, box.r), y = lin(0, 1.65, box.b, box.t);
    axes(g, { x, y, box, xt: [0, 0.1, 0.2, 0.3, 0.4], yt: [0, 0.5, 1, 1.5], xf: (v) => (v ? String(v).replace('0.', '.') : '0'), yf: (v) => String(v), xl: 'coupling', yl: 'deviation from ▽' });
    const pts = E.coupling.map(([c, d]) => [x(c), y(d)]);
    const line = S('path', { class: 'fd-line fd-line--fix' }, g);
    const dots = E.coupling.map(([c, d], i) => mk(g, pts[i][0], pts[i][1], i ? 3.6 : 4.4, i ? AMBER : CYAN, `<b>coupling ${c}</b><br>deviation from the ▽ solution ${f4(d)}<br>${i ? 'the systems interact: ▽ no longer describes them' : 'uncoupled: ▽ is exact'}<br>${SRC('E11', 'e11_functional.json')}`, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 }));
    return {
      render(p) {
        let dim = 0, parts = [];
        for (const b of blocks) {
          const a = ease(seg(p, b.i * 0.12, b.i * 0.12 + 0.16));
          b.gg.style.opacity = a.toFixed(3);
          vis(b.r, a > 0.05);
          if (a > 0.5) { dim += b.s; parts.push(b.s); }
        }
        dimT.textContent = parts.length ? `dim ${parts.join(' + ')} = ${dim}` : 'dim 0 · the empty system';
        inv.style.opacity = seg(p, 0.42, 0.55).toFixed(3);
        props.forEach((pp, i) => { pp.style.opacity = seg(p, 0.45 + i * 0.06, 0.55 + i * 0.06).toFixed(3); });
        const u = seg(p, 0.5, 1) * (pts.length - 1);
        line.setAttribute('d', pathD(partial(pts, u)));
        dots.forEach((d, i) => { const on = i <= u + 1e-6; d.style.opacity = on ? 1 : 0; vis(d, on); });
        cx.read([
          { k: 'dim', v: String(dim) },
          { k: 'inverses', v: p > 0.5 ? 'none' : '–' },
          { k: 'homomorphism error', v: sci(E.hom) },
          { k: 'structure', v: p > 0.62 ? 'monoid' : '–', big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 13 · the 36 matrices
  matrices(cx) {
    const D7 = cx.D.e07.doc;
    const { sm, W } = cx.size('a');
    // phone layout: the key goes under the matrix
    const cs = sm ? Math.min(28, Math.floor((W - 44) / 9)) : 28, x0 = sm ? Math.round((W - 9 * cs) / 2) + 12 : 64, y0 = 50;
    const ly = sm ? y0 + 9 * cs + 30 : 0;
    const svg = mkSvg(cx.host('a'), W, sm ? ly + 3 * 18 + 6 : 330, sm);
    const g = S('g', {}, svg);
    const NODES = 'ABCDEFGHI'.split('');
    const ROLE = { A: 'data', C: 'data', E: 'data', B: 'latent', D: 'latent', F: 'latent', G: 'view', H: 'view', I: 'view' };
    const RC = { data: LIME, latent: VIOLET, view: CYAN };
    const LIST = ['AB', 'AC', 'AD', 'AE', 'AF', 'AG', 'BA', 'BC', 'BD', 'BE', 'BF', 'CA', 'CB', 'CD', 'CE', 'CF', 'CH', 'DA', 'DB', 'DC', 'DE', 'DF', 'EA', 'EB', 'EC', 'ED', 'EF', 'EI', 'GA', 'HC', 'IE'];
    const MISS = ['FA', 'FB', 'FC', 'FD', 'FE'];
    T(g, 18, 24, 'from ↓ · to →', 'fd-lab');
    NODES.forEach((nm, i) => {
      const t1 = T(g, x0 - 9, y0 + i * cs + cs / 2 + 3.5, nm, 'fd-lab', 'end'); t1.style.fill = RC[ROLE[nm]];
      const t2 = T(g, x0 + i * cs + cs / 2, y0 - 8, nm, 'fd-lab', 'middle'); t2.style.fill = RC[ROLE[nm]];
    });
    const cell = {};
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
      const key = NODES[i] + NODES[j];
      if (i === j) { S('rect', { x: x0 + j * cs + 9, y: y0 + i * cs + 9, width: cs - 18, height: cs - 18, rx: 2, fill: 'rgba(160,180,255,.05)' }, g); continue; }
      const listed = LIST.indexOf(key), miss = MISS.indexOf(key);
      if (listed < 0 && miss < 0) { S('circle', { cx: x0 + j * cs + cs / 2, cy: y0 + i * cs + cs / 2, r: 1.2, fill: 'rgba(160,180,255,.22)' }, g); continue; }
      const r = S('rect', { x: x0 + j * cs + 2, y: y0 + i * cs + 2, width: cs - 4, height: cs - 4, rx: 4, class: 'fd-mk' }, g);
      r.setAttribute('fill', listed >= 0 ? 'rgba(195,255,74,.78)' : 'rgba(255,93,108,.3)');
      r.setAttribute('stroke', listed >= 0 ? LIME : RED);
      r.setAttribute('stroke-width', 1);
      r.dataset.tip = listed >= 0
        ? `<b>M<sub>${key}</sub></b> · link ${key[0]} → ${key[1]}<br>listed, ${listed + 1} of 31 in the printed M (CD p. 2)<br>${SRC('E07', 'e07_cosmos.json')}`
        : `<b>M<sub>${key}</sub></b> · link ${key[0]} → ${key[1]}<br>used in the equation of x<sub>${key[1]}</sub>, missing from the printed list<br><span class="t-dim">E18 errata · REPORT.md</span>`;
      const t = listed < 0 ? T(g, x0 + j * cs + cs / 2, y0 + i * cs + cs / 2 + 3.5, '?', 'fd-lab fd-lab--fail', 'middle') : null;
      if (t) t.style.pointerEvents = 'none';
      cell[key] = { r, t, listed, miss };
    }
    // legend
    // key: beside the matrix on a desktop; under it on a phone, the roles left and the two marks right
    const lx = sm ? 14 : 340, ly0 = sm ? ly - 8 : 64, mx = sm ? Math.round(W / 2) + 6 : 340, my = sm ? ly - 10 : 140;
    const LEG = [[LIME, 'A C E · data'], [VIOLET, 'B D F · latent'], [CYAN, 'G H I · views']];
    LEG.forEach(([c, t], i) => { S('rect', { x: lx, y: ly0 + i * 18, width: 8, height: 8, rx: 2, fill: c }, g); const tt = T(g, lx + 14, ly0 + 8 + i * 18, t, 'fd-lab'); tt.style.textTransform = 'none'; });
    S('rect', { x: mx, y: my, width: 12, height: 12, rx: 3, fill: 'rgba(195,255,74,.78)' }, g);
    T(g, mx + 18, my + 10, 'listed in M', 'fd-lab fd-lab--ok');
    S('rect', { x: mx, y: my + 20, width: 12, height: 12, rx: 3, fill: 'rgba(255,93,108,.3)', stroke: RED }, g);
    T(g, mx + 18, my + 30, 'used, not listed', 'fd-lab fd-lab--fail');
    // side counters (HTML)
    const side = cx.host('b');
    const sb = side ? {
      listed: $('[data-mx="listed"]', side), used: $('[data-mx="used"]', side), miss: $$('[data-mx-miss]', side),
    } : null;
    return {
      render(p) {
        const kl = seg(p, 0, 0.66) * 31, km = seg(p, 0.68, 0.94) * 5;
        let listed = 0, missing = 0;
        for (const key in cell) {
          const c = cell[key];
          const a = c.listed >= 0 ? clamp(kl - c.listed) : clamp(km - c.miss);
          c.r.style.opacity = a.toFixed(3);
          if (c.t) c.t.style.opacity = a.toFixed(3);
          vis(c.r, a > 0.05);
          if (a > 0.5) { if (c.listed >= 0) listed++; else missing++; }
        }
        if (sb) {
          if (sb.listed) sb.listed.textContent = String(listed);
          if (sb.used) sb.used.textContent = String(listed + missing);
          sb.miss.forEach((m, i) => m.classList.toggle('is-on', i < missing));
        }
        cx.read([
          { k: 'listed', v: `${listed}/31` },
          { k: 'missing', v: `${missing}/5` },
          { k: 'equations', v: int(D7.sensitivity_equations) },
          { k: 'matrices used', v: String(listed + missing), big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 14 · E07 consistency
  consistency(cx) {
    const E = cx.D.e07;
    const { sm, W } = cx.size('a');
    // phone layout: the two axis titles on two lines
    const box = sm ? { l: 44, r: W - 26, t: 46, b: 196 } : { l: 52, r: 420, t: 30, b: 206 };
    const fy = sm ? box.b + 50 : 250; // the converged-fraction bars span fy … fy + 24
    const svg = mkSvg(cx.host('a'), W, sm ? fy + 46 : VH, sm);
    const g = S('g', {}, svg);
    const x = lin(0, 6, box.l, box.r), yc = lin(0.5, 0.65, box.b, box.t), yl = lin(1, 4.3, box.b, box.t);
    const ax = S('g', { class: 'fd-ax' }, g);
    for (let i = 0; i <= 6; i++) { S('line', { class: 'fd-gl', x1: x(i), x2: x(i), y1: box.t, y2: box.b }, g); T(ax, x(i), box.b + 13, String(i), '', 'middle'); }
    for (const v of [0.5, 0.55, 0.6, 0.65]) { const t = T(g, box.l - 6, yc(v) + 3, v.toFixed(2), 'fd-ax', 'end'); t.style.fill = AMBER; }
    for (const v of [1, 2, 3, 4]) { S('line', { class: 'fd-gl', x1: box.l, x2: box.r, y1: yl(v), y2: yl(v) }, g); const t = T(g, box.r + 6, yl(v) + 3, String(v), 'fd-ax', 'start'); t.style.fill = RED; }
    S('path', { d: `M${box.l} ${box.t}V${box.b}H${box.r}V${box.t}` }, ax);
    T(g, box.l - 4, box.t - (sm ? 24 : 10), 'consistency loss', 'fd-lab fd-lab--fix');
    T(g, box.r + 4, box.t - 10, 'leave-one-out code NMSE', 'fd-lab fd-lab--fail', 'end');
    T(g, box.r, box.b + 27, 'Gauss–Newton iteration', 'fd-lab', 'end');
    const GN = E.gn;
    const pc = GN.consistency_curve.map((v, i) => [x(i + 1), yc(v)]);
    const pl = GN.val_loo_curve.map((v, i) => [x(i), yl(v)]);
    const lc = S('path', { class: 'fd-line fd-line--fix' }, g);
    const ll = glowPath(g, 'fd-line--fail');
    const dc = GN.consistency_curve.map((v, i) => mk(g, pc[i][0], pc[i][1], 3.6, AMBER, `<b>iteration ${i + 1}</b> · consistency loss ${f4(v)}<br>fixed point converged ${f2(GN.converged_fraction_curve[i])}<br>${SRC('E07', 'e07_cosmos.json')}`, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 }));
    const dl = GN.val_loo_curve.map((v, i) => mk(g, pl[i][0], pl[i][1], 3.8, RED, `<b>iteration ${i}</b> · leave-one-out code NMSE ${f4(v)}<br>${i ? `consistency loss ${f4(GN.consistency_curve[i - 1])}` : 'before Newton–Raphson'}<br>${SRC('E07', 'e07_cosmos.json')}`, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 }));
    // converged fraction bars
    T(g, box.l - 4, fy - 6, 'fixed point converged', 'fd-lab');
    const cb = GN.converged_fraction_curve.map((v, i) => {
      S('rect', { x: x(i + 1) - 10, y: fy, width: 20, height: 24, rx: 3, fill: 'rgba(160,180,255,.06)' }, g);
      const r = S('rect', { x: x(i + 1) - 10, y: fy + 24, width: 20, height: 0, rx: 3, fill: v > 0.5 ? LIME : v > 0 ? AMBER : RED, class: 'fd-mk' }, g);
      r.dataset.tip = `<b>iteration ${i + 1}</b> · converged fraction ${f2(v)}<br>${SRC('E07', 'e07_cosmos.json')}`;
      const t = T(g, x(i + 1), fy + 38, f2(v), 'fd-ax', 'middle');
      return { r, t, v, i };
    });
    const head = S('line', { class: 'fd-head', y1: box.t, y2: box.b }, g);
    // b · training methods
    const zb = cx.size('b');
    // phone layout: each method's name above its bar
    const bb = zb.sm ? { l: 14, r: zb.W - 56, t: 62, b: 62 + 9 * 34 } : { l: 160, r: 440, t: 40, b: 272 };
    const sb = mkSvg(cx.host('b'), zb.W, zb.sm ? bb.b + 26 : VH, zb.sm);
    const gb = S('g', {}, sb);
    const xb = lin(0, 1.6, bb.l, bb.r);
    if (zb.sm) TL(gb, 14, 18, ['mean leave-one-out code NMSE', '1,500 steps each']);
    else T(gb, 14, 20, 'mean leave-one-out code NMSE · 1,500 steps each', 'fd-lab');
    const axb = S('g', { class: 'fd-ax' }, gb);
    for (const v of [0, 0.5, 1, 1.5]) { S('line', { class: 'fd-gl', x1: xb(v), x2: xb(v), y1: bb.t - 6, y2: bb.b }, gb); T(axb, xb(v), bb.b + 13, String(v), '', 'middle'); }
    S('line', { class: 'fd-refl', x1: xb(1), x2: xb(1), y1: bb.t - 10, y2: bb.b }, gb);
    T(gb, xb(1) + (zb.sm ? -4 : 4), bb.t - 12, 'predicting the mean', 'fd-lab fd-lab--ref', zb.sm ? 'end' : 'start');
    const M = E.methods.slice().sort((a, b) => a[1] - b[1]);
    const rh = (bb.b - bb.t) / M.length;
    const mb = M.map(([name, v, conv, par], i) => {
      const cons = /consistency|starprop/.test(name);
      const yy = bb.t + i * rh + (zb.sm ? rh - 10 : rh / 2);
      const t = zb.sm ? T(gb, bb.l, yy - 10, name.replace('/', ' · '), `fd-lab ${cons ? 'fd-lab--fail' : 'fd-lab--ink'}`)
        : T(gb, bb.l - 8, yy + 3, name.replace('/', ' · '), `fd-lab ${cons ? 'fd-lab--fail' : 'fd-lab--ink'}`, 'end');
      t.style.textTransform = 'none';
      const r = S('rect', { x: bb.l, y: yy - 6, width: 0, height: 12, rx: 3, fill: cons ? 'rgba(255,93,108,.8)' : name.includes('loopless') ? 'rgba(195,255,74,.5)' : LIME, class: 'fd-mk' }, gb);
      r.dataset.tip = `<b>${name}</b> · mean LOO code NMSE ${f4(v)}<br>${cons ? 'fits the consistency (pseudo-likelihood) objective' : 'differentiates through the fixed point'}<br>converged ${f2(conv)} · ${int(par)} parameters<br>${SRC('E07', 'e07_cosmos.json')}`;
      const vt = T(gb, bb.l, yy + 3.5, f4(v), 'fd-ax', 'start');
      return { r, vt, v, i };
    });
    return {
      render(p) {
        const u = seg(p, 0, 0.8) * 6;
        ll.set(pathD(partial(pl, u)));
        lc.setAttribute('d', pathD(partial(pc, Math.max(0, u - 1))));
        lc.style.opacity = u >= 1 ? '1' : '0';
        dl.forEach((d, i) => { const on = i <= u + 1e-6; d.style.opacity = on ? 1 : 0; vis(d, on); });
        dc.forEach((d, i) => { const on = i + 1 <= u + 1e-6; d.style.opacity = on ? 1 : 0; vis(d, on); });
        for (const b of cb) {
          const a = clamp(u - b.i);
          const h = 24 * b.v * ease(a);
          setA(b.r, { y: (fy + 24 - h).toFixed(1), height: h.toFixed(1) });
          b.t.style.opacity = a.toFixed(3);
          vis(b.r, a > 0.3);
        }
        const hx = x(u);
        setA(head, { x1: hx.toFixed(1), x2: hx.toFixed(1) });
        head.style.opacity = p > 0.001 && p < 0.999 ? '1' : '0';
        for (const b of mb) {
          const a = ease(seg(p, 0.25 + b.i * 0.05, 0.6 + b.i * 0.05));
          const w = (xb(b.v) - bb.l) * a;
          b.r.setAttribute('width', w.toFixed(1));
          b.vt.setAttribute('x', (bb.l + w + 5).toFixed(1));
          b.vt.style.opacity = a.toFixed(3);
          vis(b.r, a > 0.05);
        }
        const n = Math.floor(u + 1e-6);
        cx.read([
          { k: 'iteration', v: String(n) },
          { k: 'consistency', v: n ? f4(GN.consistency_curve[n - 1]) : '–' },
          { k: 'converged', v: n ? f2(GN.converged_fraction_curve[n - 1]) : '–' },
          { k: 'latent gradient', v: sci(E.relax[0][2]) },
          { k: 'LOO inference', v: f4(GN.val_loo_curve[n]), big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 15 · E09 ring
  ring(cx) {
    const E = cx.D.e09;
    const { sm, W } = cx.size('a');
    // phone layout: the links go under the ring
    const ox = sm ? Math.round(W / 2) : 104, oy = sm ? 118 : 150, R = 70;
    const dy0 = sm ? 302 : 44; // first link row
    const svg = mkSvg(cx.host('a'), W, sm ? dy0 + 10 * 20.5 + 24 : VH, sm);
    const g = S('g', {}, svg);
    T(g, 18, 22, 'Cross-DL ring', 'fd-lab');
    S('circle', { cx: ox, cy: oy, r: R, fill: 'none', stroke: 'rgba(160,180,255,.22)', 'stroke-width': 1.2 }, g);
    const trail = S('circle', { cx: ox, cy: oy, r: R, fill: 'none', stroke: RED, 'stroke-width': 2.4, 'stroke-linecap': 'round', opacity: 0.85 }, g);
    const C2 = 2 * Math.PI * R;
    trail.setAttribute('stroke-dasharray', `0 ${C2.toFixed(1)}`);
    trail.setAttribute('transform', `rotate(-90 ${ox} ${oy})`);
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      const nx = ox + R * Math.cos(a), ny = oy + R * Math.sin(a);
      S('circle', { cx: nx, cy: ny, r: 13, fill: '#0b0e1c', stroke: 'rgba(195,255,74,.6)', 'stroke-width': 1.2 }, g);
      T(g, nx, ny + 3.5, `D${i + 1}`, 'fd-lab fd-lab--ink', 'middle');
      const am = a + Math.PI / 5;
      const mx = ox + R * Math.cos(am), my = oy + R * Math.sin(am), d = am + Math.PI / 2;
      S('path', { d: `M${(mx - 5 * Math.cos(d - 0.6)).toFixed(1)} ${(my - 5 * Math.sin(d - 0.6)).toFixed(1)}L${mx.toFixed(1)} ${my.toFixed(1)}L${(mx - 5 * Math.cos(d + 0.6)).toFixed(1)} ${(my - 5 * Math.sin(d + 0.6)).toFixed(1)}`, fill: 'none', stroke: 'rgba(160,180,255,.5)', 'stroke-width': 1.2 }, g);
    }
    const halo = S('circle', { r: 10, class: 'fd-halo fd-halo--fail' }, g);
    const pulse = S('circle', { r: 5, class: 'fd-pulse' }, g);
    const capT = T(g, ox, oy + R + 34, 'circular: each link trained', 'fd-lab', 'middle');
    T(g, ox, oy + R + 47, 'through the whole loop', 'fd-lab', 'middle');
    capT.style.opacity = 1;
    // dumbbells
    const links = Object.keys(E.ring.joint.links);
    const x = sm ? lin(0.28, 1.0, 84, W - 16) : lin(0.28, 1.0, 296, 462);
    const y0 = dy0, rh = 20.5;
    if (sm) {
      legend(g, [['● joint', 'fd-lab fd-lab--ok'], ['● circular', 'fd-lab fd-lab--fail']], 14, y0 - 34, W - 14, CHS);
      T(g, W - 14, y0 - 20, 'link code NMSE · test', 'fd-lab', 'end');
    } else {
      T(g, 250, 22, '● joint', 'fd-lab fd-lab--ok');
      T(g, 312, 22, '● circular', 'fd-lab fd-lab--fail');
      T(g, 462, 36, 'link code NMSE · test', 'fd-lab', 'end');
    }
    const ax = S('g', { class: 'fd-ax' }, g);
    for (const v of [0.4, 0.6, 0.8, 1]) { S('line', { class: 'fd-gl', x1: x(v), x2: x(v), y1: y0 - 8, y2: y0 + links.length * rh }, g); T(ax, x(v), y0 + links.length * rh + 12, v.toFixed(1), '', 'middle'); }
    const rows = links.map((lk, i) => {
      const yy = y0 + i * rh + 4;
      const j = E.ring.joint.links[lk], c = E.ring.circular.links[lk];
      const t = T(g, sm ? 70 : 288, yy + 3, lk.replace('->', ' → '), 'fd-lab fd-lab--ink', 'end');
      t.style.textTransform = 'none';
      const line = S('line', { x1: x(j), x2: x(j), y1: yy, y2: yy, stroke: 'rgba(255,93,108,.55)', 'stroke-width': 2 }, g);
      const html = `<b>${lk.replace('->', ' → ')}</b><br>joint ${f4(j)} · clock ${f4(E.ring.clock.links[lk])} · StarShock ${f4(E.ring.starshock.links[lk])}<br>circular ${f4(c)}<br>${SRC('E09', 'e09_crossdl.json')}`;
      mk(g, x(j), yy, 3.8, LIME, html, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 });
      const dc = mk(g, x(j), yy, 3.8, RED, html, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 });
      return { line, dc, j, c, i };
    });
    // the training signal travels the whole loop once while the evidence plays (scroll-driven: at rest nothing moves)
    const place = (frac) => {
      const a = -Math.PI / 2 + frac * 2 * Math.PI;
      const at = { cx: (ox + R * Math.cos(a)).toFixed(1), cy: (oy + R * Math.sin(a)).toFixed(1) };
      setA(pulse, at); setA(halo, at);
      trail.setAttribute('stroke-dasharray', `${(C2 * frac).toFixed(1)} ${C2.toFixed(1)}`);
    };
    place(0);
    return {
      render(p) {
        place(easeIO(seg(p, 0, 0.92)));
        let worse = 0;
        for (const r of rows) {
          const k = ease(seg(p, 0.08 + r.i * 0.05, 0.45 + r.i * 0.05));
          const px = x(lerp(r.j, r.c, k));
          r.dc.setAttribute('cx', px.toFixed(1));
          r.line.setAttribute('x2', px.toFixed(1));
          r.dc.style.opacity = Math.min(1, k * 4).toFixed(3);
          vis(r.dc, k > 0.05);
          if (k > 0.9 && r.c > r.j) worse++;
        }
        cx.read([
          { k: 'joint', v: f4(E.ring.joint.mean) },
          { k: 'clock', v: f4(E.ring.clock.mean) },
          { k: 'StarShock', v: f4(E.ring.starshock.mean) },
          { k: 'links worse', v: `${worse}/10` },
          { k: 'circular', v: f4(E.ring.circular.mean), big: true },
        ]);
      },
    };
  },

  // ---------------------------------------------------------------- 16 · E15 OOE
  ooe(cx) {
    const E = cx.D.e15;
    const { sm, W } = cx.size('a');
    // phone layout: four tiles a row, the key on its own line
    const cols = sm ? 4 : 8, gap = 5, x0 = sm ? 14 : 16, y0 = sm ? 44 : 30, th = sm ? 54 : 56;
    const tw = sm ? (W - 2 * x0 - (cols - 1) * gap) / cols : 52;
    const svg = mkSvg(cx.host('a'), W, sm ? y0 + 8 * (th + gap) : VH, sm);
    const g = S('g', {}, svg);
    const cap = T(g, x0, 18, '', 'fd-lab');
    T(g, sm ? x0 : 464, sm ? 32 : 18, '● covered latent groups', 'fd-lab fd-lab--ok', sm ? 'start' : 'end');
    let k = 'k3';
    const tiles = E.pop.map((row, i) => {
      const tx = x0 + (i % cols) * (tw + gap), ty = y0 + Math.floor(i / cols) * (th + gap);
      const gg = S('g', {}, g);
      const r = S('rect', { x: tx, y: ty, width: tw, height: th, rx: 6, class: 'fd-mk' }, gg);
      const t = T(gg, tx + 6, ty + 13, row[0], 'fd-lab fd-lab--ink');
      t.style.pointerEvents = 'none';
      const dots = [0, 1, 2].map((d) => S('circle', { cx: tx + tw - 8 - d * 7, cy: ty + 10, r: 2.4 }, gg));
      S('rect', { x: tx + 6, y: ty + th - 9, width: tw - 12, height: 3, rx: 1.5, fill: 'rgba(160,180,255,.08)' }, gg);
      const bar = S('rect', { x: tx + 6, y: ty + th - 9, width: 0, height: 3, rx: 1.5, fill: RED }, gg);
      const verd = T(gg, tx + 6, ty + (sm ? 28 : 29), '', 'fd-lab', 'start');
      const val = T(gg, tx + 6, ty + (sm ? 41 : 42), '', 'fd-ax', 'start');
      verd.style.pointerEvents = 'none'; val.style.pointerEvents = 'none';
      if (!sm) val.style.fontSize = '10.5px';
      val.style.fontWeight = '600';
      dots.forEach((d) => { d.style.pointerEvents = 'none'; });
      return { gg, r, dots, bar, verd, val, row, i, tx, ty };
    });
    const capS = { k2: 'naive OOE · budget 2 · 32 targets', k3: 'naive OOE · budget 3 · 32 targets' };
    function paint() {
      cap.textContent = capS[k];
      const o = k === 'k2' ? 1 : 4; // row layout: [target, k2 naive, k2 greedy, k2 oracle, k3 naive, k3 greedy, k3 oracle]
      for (const t of tiles) {
        const [nv, gr, orc] = [t.row[o], t.row[o + 1], t.row[o + 2]];
        const ok = nv[2];
        t.ok = ok; t.gok = gr[2];
        t.r.setAttribute('fill', ok ? 'rgba(195,255,74,.12)' : 'rgba(255,93,108,.1)');
        t.r.setAttribute('stroke', ok ? 'rgba(195,255,74,.65)' : 'rgba(255,93,108,.7)');
        t.r.setAttribute('stroke-width', 1);
        const cov = Math.round(nv[3] * 3);
        t.dots.forEach((d, j) => { d.setAttribute('fill', j < cov ? LIME : 'rgba(160,180,255,.18)'); });
        t.bar.setAttribute('width', ((tw - 12) * clamp(nv[1] / 0.65)).toFixed(1));
        t.verd.textContent = ok ? 'optimal' : 'regret';
        t.verd.setAttribute('class', `fd-lab ${ok ? 'fd-lab--ok' : 'fd-lab--fail'}`);
        t.verd.style.textTransform = 'none';
        if (sm) t.verd.style.letterSpacing = '0'; else t.verd.style.fontSize = '8.5px';
        t.val.textContent = ok ? '' : f2(nv[1]);
        t.val.style.fill = '#ffc2c8';
        t.r.dataset.tip = `<b>${t.row[0]}</b> · budget ${k.slice(1)}<br>naive OOE: ${nv[0].replace(/\+/g, ' + ')} · regret ${f4(nv[1])} · covers ${f2(nv[3])} of the target’s groups<br>greedy expansion: ${gr[0].replace(/\+/g, ' + ')} · regret ${num(gr[1])} · covers ${f2(gr[3])}<br>oracle: ${orc[0].replace(/\+/g, ' + ')} · test NMSE ${f4(orc[4])}<br>${SRC('E15', 'e15_ooe.json')}`;
      }
    }
    paint();
    let last = 0;
    const api = {
      render(p) {
        last = p;
        const n = seg(p, 0, 0.85) * tiles.length;
        let shown = 0, okc = 0, gok = 0;
        for (const t of tiles) {
          const a = clamp(n - t.i);
          t.gg.style.opacity = (0.08 + 0.92 * a).toFixed(3);
          vis(t.r, a > 0.3);
          if (a > 0.5) { shown++; if (t.ok) okc++; if (t.gok) gok++; }
        }
        const S0 = E.sum[k];
        const done = shown === tiles.length;
        cx.read([
          { k: 'budget k', v: k.slice(1) },
          { k: 'targets', v: `${shown}/32` },
          { k: 'greedy optimal', v: `${gok}/${shown}` },
          { k: 'mean regret', v: done ? f4(S0.naive.mean_regret) : '–' },
          { k: 'naive optimal', v: done ? `${Math.round(S0.naive.optimal_fraction * 100)}%` : `${okc}/${shown}`, big: true },
        ]);
      },
      setMode(v) { if (v === k) return; k = v; paint(); api.render(last); },
    };
    return api;
  },
};
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// ------------------------------------------------------------------ two implementations: shared-axis charts
// z = sizeOf(host, 760): the phone layout (z.sm) is z.W wide, the desktop one 960
function twinPrecision(host, D, z) {
  const small = z.sm;
  const W = small ? z.W : 960, H = small ? 310 : 270;
  const svg = mkSvg(host, W, H, small);
  const g = S('g', {}, svg);
  const l = small ? 26 : 250, r = W - (small ? 26 : 30);
  const X = lg(1e-9, 1e-17, l, r);
  const top = small ? 92 : 52, bot = H - (small ? 52 : 40);
  S('rect', { class: 'fd-mp', x: X(1e-14), y: top - 14, width: X(1e-17) - X(1e-14), height: bot - top + 10, rx: 6 }, g);
  if (small) T(g, r, top - 20, 'machine precision', 'fd-lab fd-lab--ok', 'end');
  else T(g, X(1e-14) + 6, top - 20, 'machine precision', 'fd-lab fd-lab--ok');
  const ax = S('g', { class: 'fd-ax' }, g);
  S('line', { x1: l, x2: r, y1: bot, y2: bot }, ax);
  for (let e = -9; e >= -17; e -= 2) { S('line', { class: 'fd-gl', x1: X(10 ** e), x2: X(10 ** e), y1: top - 10, y2: bot }, g); T(ax, X(10 ** e), bot + 15, `1e${e}`, '', 'middle'); }
  if (small) TL(g, r, bot + 30, ['max absolute discrepancy · log', 'smaller to the right'], 'fd-lab', 'end');
  else T(g, r, bot + 30, 'max absolute discrepancy · log · smaller to the right', 'fd-lab', 'end');
  T(g, small ? 14 : l, small ? 18 : 22, '● Claude-CCycleI-2-Result1', 'fd-lab fd-lab--ok');
  const lg2 = T(g, small ? 14 : l + 230, small ? 32 : 22, '● Creation-CCycleI-24-PRIME', 'fd-lab');
  lg2.style.fill = VIOLET;
  const c24 = D.c24.walk;
  const R1g = [['adjoint vs finite differences', D.e07.fd, 'E07'], ['InnerConvergence vs adjoint', D.e07.jvp, 'E07']];
  const C24g = Object.entries(c24).map(([k, v]) => [`central differences · ${k}`, v.cd, 'C24 p. 17']);
  const R1m = D.e18.checks.filter((c) => c[1] > 0 && !/Binet/.test(c[0])).map((c) => [c[0], c[1], 'E18']);
  const C24m = [['finite propagators vs float64 expm · 11 matrices', 1.07e-14, 'C24 p. 8']];
  const lanes = [
    { title: 'implicit gradient vs finite differences', rows: [[R1g, LIME], [C24g, VIOLET]] },
    { title: 'matrix functions vs references', rows: [[R1m, LIME], [C24m, VIOLET]] },
  ];
  const span = (bot - top) / 2;
  const marks = [];
  lanes.forEach((ln, li) => {
    const yl = top + li * span + (small ? 42 : 28);
    const t = T(g, small ? 14 : 20, small ? yl - 40 : yl + 3, ln.title, 'fd-lab fd-lab--ink');
    t.style.textTransform = 'none';
    if (small) t.style.letterSpacing = '0';
    ln.rows.forEach(([list, col], ri) => {
      const yy = yl + (small ? (ri ? 18 : -12) : (ri ? 14 : -10));
      S('line', { x1: l, x2: r, y1: yy, y2: yy, stroke: 'rgba(160,180,255,.06)' }, g);
      const slots = new Map();
      list.forEach(([name, v, src]) => {
        const xx = X(v);
        const key = Math.round(xx / 6); const k = slots.get(key) || 0; slots.set(key, k + 1);
        // marks in one bin stack upward (phone layout: alternately down and up, so a stack never reaches the title)
        const dy = small ? (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 5 : -k * 5;
        const c = mk(g, xx, yy + dy, 4, col, `<b>${name}</b><br>max abs discrepancy ${sci(v)}<br><span class="t-dim">${col === LIME ? 'Claude-CCycleI-2-Result1' : 'Creation-CCycleI-24-PRIME'} · ${src}</span>`, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 });
        marks.push({ c, x: xx, y: yy + dy });
      });
    });
  });
  return {
    render(p) {
      marks.forEach((m, i) => {
        const a = ease(seg(p, (i / marks.length) * 0.7, (i / marks.length) * 0.7 + 0.3));
        m.c.setAttribute('cx', lerp(l, m.x, a).toFixed(1));
        m.c.style.opacity = Math.min(1, a * 3).toFixed(3);
        vis(m.c, a > 0.05);
      });
    },
  };
}
function twinWalks(host, D, z) {
  const small = z.sm;
  const W = small ? z.W : 960, H = small ? Math.round(Math.min(z.W * 0.82, 300)) + 106 : 270;
  const svg = mkSvg(host, W, H, small);
  const g = S('g', {}, svg);
  // phone layout: a legend above the plot instead of the line-end labels, fewer ticks
  const box = { l: small ? 44 : 70, r: W - (small ? 14 : 190), t: small ? 102 : 40, b: H - (small ? 48 : 42) };
  const X = lin(-1, 8, box.l, box.r), pos = (v) => X(Math.log2(Math.max(v, 0.5)));
  const Y = lg(1e-16, 30, box.b, box.t);
  axes(g, { x: pos, y: Y, box, xt: small ? [0, 1, 4, 16, 64, 256] : [0, 1, 2, 4, 8, 16, 32, 64, 128, 256], yt: [1e-15, 1e-10, 1e-5, 1], xf: String, yf: (v) => (v === 1 ? '1' : `1e${Math.round(Math.log10(v))}`), xl: small ? '' : 'walk length (R1 worm length · C24 depth)', yl: 'error · log' });
  if (small) {
    TL(g, box.r, box.b + 27, ['walk length', '(R1 worm length · C24 depth)'], 'fd-lab', 'end');
    T(g, 14, 16, '● R1 looped worm · relative error', 'fd-lab fd-lab--ok');
    T(g, 14, 30, '● R1 loopless worm', 'fd-lab fd-lab--fail');
    [T(g, 14, 44, '● C24 walk expansion', 'fd-lab'), T(g, 27, 58, 'ℓ1 error of the adjoint', 'fd-lab')].forEach((t) => { t.style.fill = VIOLET; t.style.textTransform = 'none'; });
  } else {
    T(g, box.l, 18, '● R1 looped worm · relative error', 'fd-lab fd-lab--ok');
    const t2 = T(g, box.l + 300, 18, '● C24 walk expansion · ℓ1 error of the adjoint', 'fd-lab');
    t2.style.fill = VIOLET; t2.style.textTransform = 'none';
  }
  const series = [];
  const add = (pts, col, dash, name, src, labelText) => {
    const pp = pts.map(([v, e]) => [pos(v), Y(Math.max(e, 1e-16))]);
    const path = S('path', { class: 'fd-line', stroke: col, 'stroke-dasharray': dash || 'none' }, g);
    const dots = pts.map(([v, e], i) => mk(g, pp[i][0], pp[i][1], 3.2, col, `<b>${name}</b> · ${src.includes('C24') ? 'depth' : 'length'} ${v}<br>error ${e < 1e-3 ? sci(e) : f4(e)}<br><span class="t-dim">${src}</span>`, { stroke: 'rgba(5,7,15,.9)', 'stroke-width': 1 }));
    // desktop: each label at the end of its own line (the C24 walks end at depth 32, inside the plot)
    const end = pp[pp.length - 1];
    const lt = small ? null : T(g, (end[0] >= box.r - 1 ? box.r : end[0]) + 8, end[1] + 3, labelText, 'fd-lab');
    if (lt) { lt.style.fill = col; lt.style.textTransform = 'none'; }
    series.push({ pp, path, dots, lt });
  };
  const W7 = D.e07.worm;
  add(W7.filter((w) => w[0]).map((w) => [w[1], w[3]]), LIME, '', 'R1 looped worm', 'Claude-CCycleI-2-Result1 · E07', 'R1 looped');
  add(W7.filter((w) => !w[0]).map((w) => [w[1], w[3]]), RED, '4 4', 'R1 loopless worm', 'Claude-CCycleI-2-Result1 · E07', 'R1 loopless');
  const SH = ['#c9bcff', '#a995ff', '#8c6bff', '#6f55d9'];
  Object.entries(D.c24.walk).forEach(([k, v], i) => add(v.depth.map((d, j) => [d, v.err[j]]), SH[i], '', `C24 · ${k}`, `Creation-CCycleI-24-PRIME · diagnostics/${k}.json`, `C24 ${k.replace(/-\d+$/, '')}`));
  if (small) {
    // phone: no line-end labels, so the four C24 walks are named on a legend line of their own, each in its shade
    const names = T(g, 27, 72, '', 'fd-lab');
    names.style.textTransform = 'none';
    Object.keys(D.c24.walk).forEach((k, i) => {
      const ts = S('tspan', { dx: i ? 7 : 0 }, names);
      ts.textContent = `● ${k.replace(/-\d+$/, '')}`;
      ts.style.fill = SH[i];
    });
  }
  // labels that share an end point spread upward, 13 units apart, none lower than box.b − 4 (the tick row)
  const at = new Map();
  for (const s of series) { if (!s.lt) continue; const k = s.lt.getAttribute('x'); if (!at.has(k)) at.set(k, []); at.get(k).push(s.lt); }
  for (const ls of at.values()) {
    ls.sort((a, b) => +b.getAttribute('y') - +a.getAttribute('y'));
    let lim = box.b - 4;
    for (const t of ls) { const yy = Math.min(+t.getAttribute('y'), lim); t.setAttribute('y', yy.toFixed(1)); lim = yy - 13; }
  }
  return {
    render(p) {
      for (const s of series) {
        const u = p * (s.pp.length - 1);
        s.path.setAttribute('d', pathD(partial(s.pp, u)));
        s.dots.forEach((d, i) => { const on = i <= u + 1e-6; d.style.opacity = on ? 1 : 0; vis(d, on); });
        if (s.lt) s.lt.style.opacity = seg(p, 0.85, 1).toFixed(3);
      }
    },
  };
}

// ------------------------------------------------------------------ init
export default async function init(section, site = {}) {
  const reduced = !!site.reduced;
  const gsap = site.gsap || window.gsap;
  const ST = site.ScrollTrigger || window.ScrollTrigger;
  const q = (s) => $(s, section);
  const offs = [], tweens = [], ios = [];
  const on = (t, ev, fn, opt) => { if (!t) return; t.addEventListener(ev, fn, opt); offs.push(() => t.removeEventListener(ev, fn, opt)); };

  let D;
  try {
    const res = await fetch(DATA_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    D = await res.json();
  } catch {
    section.classList.add('fd-nodata');
    return {};
  }

  // ---------------------------------------------------------------- tooltips (hover, tap, keyboard)
  let tipTouch = false, hot = null;
  const live = q('[data-fd-live]');
  const plain = (html) => html.replace(/<br\s*\/?>/g, '. ').replace(/<[^>]+>/g, '');
  const showTip = (node, html, e) => {
    if (hot && hot !== node) hot.classList.remove('is-hot');
    hot = node; node.classList.add('is-hot');
    tipTouch = e?.pointerType === 'touch';
    const r = node.getBoundingClientRect();
    tip.show(r.left + r.width / 2, r.top, html || node.dataset.tip, 'top');
  };
  const hideTip = () => { if (hot) hot.classList.remove('is-hot'); hot = null; tip.hide(); };
  // pointer probe: the nearest visible mark within reach (16 px for a mouse, 28 px for a finger);
  // when marks overlap, the smallest wins. One probe per frame.
  const nearest = (root, x, y, reach) => {
    let best = null, bd = reach, ba = Infinity;
    for (const n of root.querySelectorAll('[data-tip]')) {
      if (n.classList.contains('fd-off')) continue;
      const r = n.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
      const a = r.width * r.height;
      if (d < bd - 0.5 || (Math.abs(d - bd) <= 0.5 && a < ba)) { best = n; bd = d; ba = a; }
    }
    return best;
  };
  function attachPointer(viz) {
    let pending = null, raf = 0;
    const run = () => {
      raf = 0;
      const e = pending; pending = null;
      if (!e) return;
      const n = nearest(viz, e.clientX, e.clientY, e.pointerType === 'touch' ? 28 : 16);
      if (n) showTip(n, null, e);
      else if (hot && viz.contains(hot)) hideTip();
    };
    on(viz, 'pointermove', (e) => {
      if (e.pointerType === 'touch' || e.target.closest?.('[data-fd-hit]')) return;
      pending = e; if (!raf) raf = requestAnimationFrame(run);
    });
    on(viz, 'pointerdown', (e) => { if (e.pointerType === 'touch' && !e.target.closest?.('[data-fd-hit]')) { pending = e; run(); } });
    on(viz, 'pointerleave', (e) => { if (e.pointerType !== 'touch' && hot && viz.contains(hot)) hideTip(); });
    offs.push(() => cancelAnimationFrame(raf));
  }
  on(section, 'pointerdown', (e) => { if (e.pointerType === 'touch' && !e.target.closest?.('.fd-viz, .fd-rung__viz')) hideTip(); });
  on(window, 'scroll', () => { if (tipTouch) { tipTouch = false; hideTip(); } }, { passive: true });
  // keyboard probe: arrows step through the marks of a focused chart
  function bindProbe(viz) {
    let idx = -1;
    on(viz, 'keydown', (e) => {
      const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (e.key === 'Escape') { idx = -1; hideTip(); return; }
      if (!dir) return;
      const items = $$('[data-tip]', viz).filter((n) => !n.classList.contains('fd-off'));
      if (!items.length) return;
      e.preventDefault();
      idx = (idx + dir + items.length) % items.length;
      showTip(items[idx], null, null);
      if (live) live.textContent = plain(items[idx].dataset.tip);
    });
    on(viz, 'blur', () => { idx = -1; if (hot && viz.contains(hot)) hideTip(); });
  }

  // ---------------------------------------------------------------- scoreboard + group lists
  const counts = { ok: 0, fix: 0, fail: 0 };
  const cards = $$('.fd-card', section);
  const cells = {};
  for (const v of ['ok', 'fix', 'fail']) {
    const box = q(`[data-fd-cells="${v}"]`);
    const nV = cards.filter((c) => c.dataset.verdict === v).length;
    cells[v] = box ? Array.from({ length: nV }, () => { const i = el('i'); box.append(i); return i; }) : [];
  }
  const goTo = (target) => {
    const lenis = site.lenis;
    // the targets carry scroll-margin-top (below the nav), which Lenis and scrollIntoView both honour
    if (lenis) lenis.scrollTo(target, { duration: 1.4, force: true });
    else target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };
  const listBtn = new Map();
  for (const card of cards) {
    const list = q(`[data-fd-list="${card.dataset.verdict}"]`);
    if (!list) continue;
    const n = $('.fd-card__n', card)?.textContent || '';
    const h = card.dataset.short || $('.fd-card__h', card)?.textContent || '';
    const b = el('button', { type: 'button', 'data-cursor': 'jump', 'aria-label': `Go to verdict ${n}: ${h}` }, [el('span', {}, n), el('b', {}, h), el('i', { 'aria-hidden': 'true' })]);
    b.querySelector('b').style.fontWeight = '500';
    on(b, 'click', () => goTo(card));
    list.append(el('li', {}, [b]));
    listBtn.set(card, b);
  }
  $$('[data-jump]', section).forEach((b) => on(b, 'click', () => { const t = document.getElementById(b.dataset.jump); if (t) goTo(t); }));
  // the closing record links back to each panel (one movement, landing below the nav)
  $$('.fd-record__strip a[href^="#fd-"]', section).forEach((a) => on(a, 'click', (e) => {
    const t = document.getElementById(a.getAttribute('href').slice(1));
    if (!t) return;
    e.preventDefault(); e.stopPropagation();
    goTo(t);
    try { history.replaceState(null, '', a.getAttribute('href')); } catch { /* sandboxed */ }
  }));
  const stampedEl = q('[data-fd-stamped]');
  const tallyEl = q('.fd-tally');
  let tallyT = 0;
  offs.push(() => clearTimeout(tallyT));
  // is a card above the screen? Read from positions cached at each ScrollTrigger refresh, so stamping never
  // forces a layout in the middle of a scrubbed frame (a fresh measure only before the first refresh)
  const bottoms = new Map();
  const isAbove = (card) => (bottoms.has(card) ? window.scrollY > bottoms.get(card) : card.getBoundingClientRect().bottom <= 0);
  // a finite pop on a counter that changed (Web Animations: no reflow, nothing left running)
  const bump = (n) => { try { n.animate([{ transform: 'scale(1.4)', filter: 'brightness(1.6)' }, { transform: 'none', filter: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.9,.25,1)' }); } catch { /* old engines */ } };
  /** stamp a verdict; `instant` (off screen, reduced motion, arrival by a jump): no landing, flash or announcement */
  function stamp(card, instant = false) {
    if (card.__stamped) return;
    card.__stamped = true;
    const v = card.dataset.verdict;
    const quiet = instant || reduced;
    counts[v]++;
    if (quiet) card.classList.add('fd-instant');
    card.classList.add('is-stamped');
    if (!quiet) { card.classList.add('is-flash'); setTimeout(() => card.classList.remove('is-flash'), 1200); }
    if (!quiet && tallyEl) { tallyEl.classList.add('is-on'); clearTimeout(tallyT); tallyT = setTimeout(() => tallyEl.classList.remove('is-on'), 2600); }
    $$(`[data-fd-count="${v}"]`, section).forEach((nEl) => { nEl.textContent = String(counts[v]); if (!quiet) bump(nEl); });
    if (stampedEl) stampedEl.textContent = String(counts.ok + counts.fix + counts.fail);
    cells[v][counts[v] - 1]?.classList.add('is-on');
    listBtn.get(card)?.classList.add('is-stamped');
    // (no announcement: stamping follows the scroll, and a live region speaks only for the visitor's own actions)
  }
  // the card in view is marked in its group list
  const curIO = new IntersectionObserver((es) => {
    for (const e of es) {
      const b = listBtn.get(e.target);
      if (!b) continue;
      if (e.isIntersecting) { $$('button', b.closest('ol')).forEach((x) => x.classList.toggle('is-current', x === b)); }
    }
  }, { rootMargin: '-40% 0px -45% 0px' });
  cards.forEach((c) => curIO.observe(c));
  ios.push(curIO);

  // ---------------------------------------------------------------- panels
  // a phone layout keeps its labels at 11 px when its chart is later shown wider or narrower than it was built for
  const kRO = window.ResizeObserver ? new ResizeObserver((es) => {
    for (const e of es) {
      const s = e.target.querySelector(':scope > svg.fd-sm');
      if (s && e.contentRect.width) e.target.style.setProperty('--fd-k', (s.viewBox.baseVal.width / e.contentRect.width).toFixed(4));
    }
  }) : null;
  if (kRO) ios.push(kRO);
  const recs = [];
  for (const card of cards) {
    const kind = card.dataset.viz;
    const build = PANELS[kind];
    const readEl = $('[data-fd-read]', card);
    let readItems = [];
    const read = (list) => {
      if (!readEl) return;
      if (readItems.length !== list.length || readItems.some((it, i) => it.k !== list[i].k)) {
        readEl.replaceChildren();
        readItems = list.map((it) => {
          const s = el('span', { class: `fd-read__i${it.big ? ' fd-read__i--big' : ''}` });
          const i = el('i', { html: it.k }), b = el('b');
          s.append(i, b); readEl.append(s);
          return { k: it.k, b, v: null };
        });
      }
      list.forEach((it, i) => { if (readItems[i].v !== it.v) { readItems[i].v = it.v; readItems[i].b.innerHTML = it.v; } });
    };
    const hosts = { a: $('[data-v="a"]', card), b: $('[data-v="b"]', card) };
    const cx = {
      D, card, reduced, read, host: (n) => hosts[n], size: (n) => sizeOf(hosts[n]),
      cellHover(target, fn, leave) {
        on(target, 'pointermove', (e) => {
          const r = target.getBoundingClientRect();
          const res = fn(clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height));
          if (res) { tipTouch = e.pointerType === 'touch'; tip.show(e.clientX, e.clientY - 6, res.html, 'top'); }
        });
        on(target, 'pointerdown', (e) => { const r = target.getBoundingClientRect(); const res = fn(clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)); if (res) { tipTouch = e.pointerType === 'touch'; tip.show(e.clientX, e.clientY - 6, res.html, 'top'); } });
        on(target, 'pointerleave', (e) => { if (e.pointerType !== 'touch') { leave(); tip.hide(); } });
      },
    };
    let api;
    try { api = build ? build(cx) : null; } catch (err) { console.error('[findings] panel failed', kind, err); api = null; }
    if (!api) { stamp(card, true); continue; }
    $$('.fd-viz', card).forEach((h) => { attachPointer(h); if (kRO && h.querySelector(':scope > svg.fd-sm')) kRO.observe(h); });
    $$('.fd-viz[tabindex]', card).forEach(bindProbe);
    // controls
    const segEl = $('[data-fd-seg]', card);
    if (segEl && api.setMode) {
      let syncing = false;
      const sApi = bindSeg(segEl, (v) => { if (syncing) return; api.setMode(v); });
      if (api.bindSeg) api.bindSeg((v) => { syncing = true; sApi.select(v); syncing = false; });
    }
    // scroll scrub: the panel plays its evidence between 'top 92%' and 'center 55%', then stamps its verdict.
    // Nothing runs at rest: a panel only redraws when its scrubbed progress changes.
    const st = { p: reduced ? 1 : 0 };
    api.render(st.p);
    if (reduced || !gsap || !ST) { stamp(card, true); continue; }
    const rec = { card, api, st, lastP: st.p, tween: null };
    rec.tween = gsap.to(st, {
      p: 1, ease: 'none',
      scrollTrigger: { trigger: $('.fd-viz', card) || card, start: 'top 92%', end: 'center 55%', scrub: 0.6 },
      onUpdate: () => { rec.lastP = st.p; api.render(st.p); if (st.p > 0.992 && !card.__stamped) stamp(card, isAbove(card)); },
    });
    tweens.push(rec.tween);
    recs.push(rec);
  }

  // ScrollTrigger sets a scrubbed tween's progress silently when it refreshes, and a jump (deep link, menu,
  // palette, the tiles above) can pass a trigger before its scrub catches up. Catch those panels up and stamp
  // the verdicts the visitor jumped over, at once and without animation while they are above the screen,
  // so an arriving visitor always sees a coherent board.
  const measure = () => { const y = window.scrollY; for (const r of recs) bottoms.set(r.card, r.card.getBoundingClientRect().bottom + y); };
  const sync = () => {
    if (!bottoms.size) measure();
    for (const r of recs) {
      const trig = r.tween.scrollTrigger;
      if (!r.card.__stamped && trig && trig.progress >= 1 && r.st.p <= 0.992 && isAbove(r.card)) {
        const sc = trig.getTween?.();
        if (sc) sc.progress(1); else r.tween.progress(1);
      }
      if (r.st.p !== r.lastP) { r.lastP = r.st.p; r.api.render(r.st.p); }
      if (!r.card.__stamped && r.st.p > 0.992) stamp(r.card, isAbove(r.card));
    }
  };
  if (recs.length && ST?.addEventListener) {
    const onRefresh = () => { measure(); sync(); };
    ST.addEventListener('refresh', onRefresh);
    ST.addEventListener('scrollEnd', sync);
    offs.push(() => { ST.removeEventListener('refresh', onRefresh); ST.removeEventListener('scrollEnd', sync); });
    requestAnimationFrame(onRefresh);
  }

  // ---------------------------------------------------------------- two implementations
  const twinHosts = [[q('[data-fd-twin="precision"]'), twinPrecision], [q('[data-fd-twin="walks"]'), twinWalks]].filter(([h]) => h);
  const twinSize = (h) => sizeOf(h, 760);
  const twins = [];
  const buildTwins = () => {
    twins.length = 0;
    for (const [h, fn] of twinHosts) {
      h.replaceChildren();
      const z = twinSize(h);
      twins.push({ h, z, api: fn(h, D, z), p: 0 });
      if (kRO && z.sm) kRO.observe(h);
    }
  };
  buildTwins();
  twinHosts.forEach(([h]) => { attachPointer(h); bindProbe(h); });
  const playTwin = (t) => {
    if (reduced || !gsap) { t.p = 1; t.api.render(1); return; }
    t.api.render(0);
    const o = { p: 0 };
    tweens.push(gsap.to(o, { p: 1, duration: 1.8, ease: 'power2.inOut', onUpdate: () => { t.p = o.p; t.api.render(o.p); } }));
  };
  const twinIO = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      const t = twins.find((x) => x.h === e.target);
      if (t && !t.played) { t.played = true; playTwin(t); }
    }
  }, { threshold: 0.35 });
  twins.forEach((t) => { t.api.render(reduced ? 1 : 0); twinIO.observe(t.h); });
  ios.push(twinIO);
  // a new layout when a chart crosses the phone width or its width changes a lot (rotation, a resized window)
  let twinT = 0;
  const twinRO = window.ResizeObserver ? new ResizeObserver(() => {
    clearTimeout(twinT);
    twinT = setTimeout(() => {
      const stale = twins.some((t) => { if (!t.h.clientWidth) return false; const z = twinSize(t.h); return z.sm !== t.z.sm || (z.sm && Math.abs(z.W - t.z.W) > 40); });
      if (!stale) return;
      const played = twins.map((t) => t.played);
      buildTwins();
      twins.forEach((t, i) => { t.played = played[i]; t.api.render(played[i] || reduced ? 1 : 0); twinIO.observe(t.h); });
    }, 200);
  }) : null;
  if (twinRO) { twinHosts.forEach(([h]) => twinRO.observe(h)); ios.push(twinRO); offs.push(() => clearTimeout(twinT)); }
  // filter of the comparison ladder
  const twinSeg = q('[data-fd-seg="twin"]');
  const rungs = $$('.fd-rung', section);
  const nEl = q('[data-fd-twin-n]');
  if (twinSeg) {
    let refreshT = 0;
    bindSeg(twinSeg, (v) => {
      let n = 0;
      rungs.forEach((r) => { const show = v === 'all' || r.dataset.agree === v; r.hidden = !show; if (show) n++; });
      if (nEl) nEl.textContent = String(n);
      clearTimeout(refreshT);
      refreshT = setTimeout(() => { ST?.refresh(); }, 60);
    });
  }

  return {
    destroy() {
      offs.forEach((f) => f()); ios.forEach((io) => io.disconnect());
      tweens.forEach((t) => { t.scrollTrigger?.kill(); t.kill(); });
      hideTip();
    },
  };
}
