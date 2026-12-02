// Chapter 12 — Evidence board.
//
// One consolidated dashboard of the Cycle 24 record. Every number is read from
// assets/data/evidence/evidence.json, extracted from the Creation-CCycleI-24-PRIME
// result files (proposal-fusion, dlcosmos, cycle24-verification, benchmark,
// topology-matrix, migration, the source inventories, website/data/checkpoints):
//   D  counters with micro-glyphs: 18,152 source lines (by language and cycle),
//      61 browser checkpoints, 36/36 inquiry and 18/18 DLCOSMOS comparisons
//   A  held-out NRMSE ranges per study (SVG) against the 0.15 target line, with a
//      draggable probe threshold τ, paired controls and keyboard inspection
//   B  solver race (canvas): Picard, Anderson and safeguarded Newton timed in
//      steps, map calls or CPU time; the residual path between the recorded
//      endpoints is illustrative
//   C  parameter audit (canvas): one dot per gradient-trained scalar (32,380) and
//      per closed-form coefficient (1,806), grouped by fit and tensor; the
//      threshold acts on the real per-tensor smallest moves and coefficient values

import { createStage } from '../core/stage.js';
import { seen } from './_offscreen.js';
import { C, clamp, lerp, rng, signal, bindSeg, bindRange, tip, el, $, $$, isTouch } from '../core/utils.js';

const DATA_URL = new URL('../../data/evidence/evidence.json', import.meta.url);
const NS = 'http://www.w3.org/2000/svg';
const TARGET = 0.15;
const DMAX = 0.3;
const SHORT = {
  both: ['D1 & D2 → D5 · both sources', '5 nodes · 20 links · 4 routes'],
  withheld: ['D1 & D2 → D5 · withheld', '5 nodes · source drop 0.24'],
  ext: ['Extended · all sources', '8 or 14 nodes · 16 or 40 links'],
  extmiss: ['Extended · missing sources', '8 or 14 nodes · withheld'],
  stress: ['Sensor stress', 'noise ×2.75 · source drop 0.42'],
  cosmos: ['DLCOSMOS', '6–12 nodes · 16–64 links'],
  primary: ['Primary suite · Cycle 2', 'six families · 3–32 nodes'],
  topology: ['Topology matrix · Cycle 22', 'star vs acyclic · 7–21 nodes'],
  migration: ['Edited graphs · Cycle 23', 'aligned · 4–12 nodes'],
};
const CTRL = { best_single: 'best single route', equal: 'equal averaging', inverse_mse: 'inverse-MSE weighting', local: 'node-local MLP', ridge: 'global ridge', dense: 'dense MLP' };
const METH = [
  { k: 'picard', name: 'Picard', c: C.cyan, note: 'x ← F(x)' },
  { k: 'anderson', name: 'Anderson', c: C.violet, note: 'Anderson mixing' },
  { k: 'newton', name: 'Newton', c: C.magenta, note: '(I−J)Δ = F(x)−x' },
];
const UNIT = { steps: 'steps', calls: 'map calls', ms: 'ms CPU' };
const RANK = ['1st', '2nd', '3rd'];
const LMIN = -12; // race axis: certified error from 1 down to 1e-12

const int = (v) => Math.round(v).toLocaleString('en-US');
const f4 = (v) => (+v).toFixed(4);
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
function sciParts(v, d) {
  const a = Math.abs(v);
  let e = Math.floor(Math.log10(a)), m = (a / 10 ** e).toFixed(d);
  if (+m >= 10) { e += 1; m = (a / 10 ** e).toFixed(d); }
  return [(v < 0 ? '−' : '') + m, e];
}
/** 1.13 × 10<sup>−5</sup> (HTML) */
const sci = (v, d = 2) => { const [m, e] = sciParts(v, d); return `${m} × 10<sup>${e < 0 ? '−' : ''}${Math.abs(e)}</sup>`; };
/** 1.13e−5 (canvas text) */
const sciT = (v, d = 2) => { const [m, e] = sciParts(v, d); return `${m}e${e < 0 ? '−' : ''}${Math.abs(e)}`; };
function svg(tag, attrs, parent) {
  const n = document.createElementNS(NS, tag);
  if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.append(n);
  return n;
}
const setA = (n, o) => { for (const k in o) n.setAttribute(k, o[k]); };
const rgbOf = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbaA = (rgb, a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;

export default async function init(section, site = {}) {
  const reduced = !!site.reduced;
  const gsap = site.gsap || window.gsap;
  const ST = site.ScrollTrigger || window.ScrollTrigger;
  const touch = isTouch();
  const q = (s) => $(s, section);
  const offs = [], ios = [], tweens = [];
  const on = (t, ev, fn, opt) => { if (!t) return; t.addEventListener(ev, fn, opt); offs.push(() => t.removeEventListener(ev, fn, opt)); };
  const tw = (t) => { if (t) tweens.push(t); return t; };
  /** run fn once when node is well in view (immediately with reduced motion); not while a jump flies past it */
  const once = (node, fn, threshold = 0.3) => {
    if (!node) return;
    if (reduced) { fn(); return; }
    ios.push(seen(node, () => fn(), { threshold }));
  };

  let D;
  try {
    const res = await fetch(DATA_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    D = await res.json();
  } catch {
    section.classList.add('ev-nodata');
    return {};
  }

  // tooltips: a touch tooltip is dismissed by the next scroll
  let tipTouch = false;
  // keep the centred tooltip (max 280 px wide) inside the viewport
  const tipX = (x) => clamp(x, Math.min(148, innerWidth / 2), Math.max(innerWidth - 148, innerWidth / 2));
  const showTip = (x, y, html, e) => { tipTouch = e?.pointerType === 'touch'; tip.show(tipX(x), y, html, 'top'); };
  on(window, 'scroll', () => { if (tipTouch) { tipTouch = false; tip.hide(); } }, { passive: true });
  function bindTips(root) {
    on(root, 'pointerover', (e) => {
      const t = e.target.closest?.('[data-tip]');
      if (!t || !root.contains(t)) return;
      const r = t.getBoundingClientRect();
      t.classList.add('is-hot');
      showTip(r.left + r.width / 2, r.top, t.dataset.tip, e);
    });
    on(root, 'pointerout', (e) => {
      const t = e.target.closest?.('[data-tip]');
      if (t) t.classList.remove('is-hot');
      if (e.pointerType !== 'touch') tip.hide();
    });
  }
  const live = { tau: TARGET, pt: 17, n: 24 };
  const liveEl = q('[data-ev-live]');
  // τ stays lower case inside the uppercase micro labels (an upper-case tau reads as T, the target)
  const TAU = '<span class="nocase">τ</span>';
  const renderLive = () => { if (liveEl) liveEl.innerHTML = `Live · ${TAU} ${live.tau.toFixed(3)} · ${live.pt}/${live.n} below`; };

  // ======================================================================== D · counters
  const kpiRoot = q('.ev-kpis');
  const kpis = [];
  (function buildKpis() {
    const K = D.kpi;
    const lv = q('[data-kviz="lines"]');
    if (lv) { // source lines: language stack + growth by cycle
      const LANG = [['Python', C.cyan], ['JavaScript', C.violet], ['CSS', C.magenta], ['TeX', C.lime], ['HTML', C.amber], ['Shell', C.ink3]];
      const total = K.lines[3];
      const stack = el('div', { class: 'ev-lines__stack' });
      const segs = LANG.map(([name, c]) => {
        const n = K.languages[name] || 0;
        const s = el('i', { class: 'ev-lines__seg', style: `flex:${n} 0 0;--c:${c}` });
        s.dataset.tip = `<b>${name}</b> · ${int(n)} lines<br><span class="t-dim">${((n / total) * 100).toFixed(1)}% of tracked source, Cycle 24</span>`;
        stack.append(s);
        return s;
      });
      const growth = el('div', { class: 'ev-lines__growth' });
      const CYC = [['2', 'Cycle 2 (Cycle PRIME report) · Python only'], ['22', 'Cycle 22 · six languages'], ['23', 'Cycle 23 · six languages'], ['24', 'Cycle 24 · six languages, 121 files']];
      const max = Math.max(...K.lines);
      const bars = K.lines.map((n, i) => {
        const b = el('div', { class: 'ev-lines__bar', style: `--h:${((n / max) * 100).toFixed(1)}%` }, [el('i'), el('span', {}, CYC[i][0])]);
        b.dataset.tip = `<b>${int(n)}</b> tracked source lines<br><span class="t-dim">${CYC[i][1]}</span>`;
        growth.append(b);
        return b;
      });
      lv.append(stack, growth);
      kpis.push({ key: 'lines', to: total, render(p) {
        segs.forEach((s, i) => s.style.setProperty('--s', clamp(p * 1.3 - i * 0.05).toFixed(3)));
        bars.forEach((b, i) => b.style.setProperty('--s', clamp(p * 1.7 - i * 0.2).toFixed(3)));
      } });
    }
    const cv = q('[data-kviz="ckpt"]');
    if (cv) { // 61 checkpoints by origin
      const GROUPS = [
        ['Cycle 2', C.cyan, 'Cycle 2 primary fit', (n) => !/--|^(star|dag)\d|^tetra/.test(n)],
        ['Cycle 22', C.violet, 'Cycle 22 topology matrix', (n) => /^(star|dag)\d/.test(n)],
        ['Tetra', C.lime, 'Cycle 2 four-role tetrahedron', (n) => /^tetra/.test(n)],
        ['Cycle 23', C.magenta, 'Cycle 23 migration', (n) => /--/.test(n)],
      ];
      const METHOD = { aligned: 'aligned', cold: 'from scratch', strict: 'unchanged modules' };
      const box = el('div', { class: 'ev-cells__grid' });
      const cells = [];
      for (const [, c, label, test] of GROUPS) {
        K.checkpoints.filter(test).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).forEach((name) => {
          const m = name.match(/--(\w+)$/);
          const cell = el('i', { class: 'ev-cell', style: `--c:${c}` });
          cell.dataset.tip = `<b>${name.replace(/--\w+$/, '')}</b><br><span class="t-dim">${label}${m ? ` · ${METHOD[m[1]] || m[1]}` : ''}</span>`;
          box.append(cell); cells.push(cell);
        });
      }
      cv.append(box, el('p', { class: 'ev-cells__legend' }, GROUPS.map(([k, c, , test]) => el('span', { html: `<i style="--c:${c}"></i>${k} · ${K.checkpoints.filter(test).length}` }))));
      kpis.push({ key: 'ckpt', to: cells.length, render(p) { const k = Math.round(p * cells.length); cells.forEach((c, i) => c.classList.toggle('is-on', i < k)); } });
    }
    // comparison grids: columns = fits, rows = comparisons of that fit
    const grid = (sel, list, fmt, rows, legend) => {
      const g = q(sel);
      if (!g) return null;
      const px = innerWidth < 760 ? 9 : 11;
      const box = el('div', { class: 'ev-cells__grid', style: `grid-template-rows:repeat(${rows},${px}px);grid-auto-flow:column;grid-auto-columns:${px}px` });
      const cells = list.map((c) => { const cell = el('i', { class: 'ev-cell', style: `--c:${C.cyan}` }); cell.dataset.tip = fmt(c); box.append(cell); return cell; });
      g.append(box, el('p', { class: 'ev-cells__legend' }, legend));
      return cells;
    };
    const inq = grid('[data-kviz="inq"]', K.cmp_inq, ([cs, cond, ag, d, lo, hi, p]) =>
      `<b>${cs}</b> · ${cond === 'all_sources' ? 'both sources' : 'sources withheld'}<br>readout vs ${CTRL[ag]}<br>mean MSE reduction ${sci(d)}<br><span class="t-dim">95% [${sci(lo)}, ${sci(hi)}] · Holm p ${p.toFixed(4)}</span>`,
    6, 'columns: 6 fits · rows: 2 visibilities × 3 controls');
    const dl = grid('[data-kviz="dl"]', K.cmp_dl, ([cs, ag, d, lo, hi, p]) =>
      `<b>${cs}</b> vs ${CTRL[ag]}<br>mean MSE reduction ${sci(d)}<br><span class="t-dim">95% [${sci(lo)}, ${sci(hi)}] · Holm p ${p.toFixed(4)}</span>`,
    3, 'columns: 6 fits · rows: local, ridge, dense');
    const light = (cells) => (p) => { const k = Math.round(p * cells.length); cells.forEach((c, i) => c.classList.toggle('is-on', i < k)); };
    if (inq) kpis.push({ key: 'inq', to: inq.length, render: light(inq) });
    if (dl) kpis.push({ key: 'dl', to: dl.length, render: light(dl) });
    if (kpiRoot) bindTips(kpiRoot);
  })();
  const kpiShow = (k, p) => { const n = q(`[data-kpi="${k.key}"] [data-kv]`); if (n) n.textContent = int(k.to * p); k.render(p); };
  function runKpis() {
    kpis.forEach((k, i) => {
      if (reduced || !gsap) { kpiShow(k, 1); return; }
      const o = { p: 0 };
      tw(gsap.to(o, { p: 1, duration: 2, delay: 0.14 * i, ease: 'power3.out', onUpdate: () => kpiShow(k, o.p) }));
    });
  }
  if (!reduced) kpis.forEach((k) => kpiShow(k, 0));
  once(kpiRoot, runKpis, 0.35);

  // ======================================================================== A · NRMSE ranges
  const chartEl = q('[data-ev-chart]');
  const tauIn = q('#ev-tau'), tauOut = q('[data-ev-tau]');
  const hudPt = q('[data-hud="pt"]'), hudUp = q('[data-hud="up"]'), hudRows = q('[data-hud="rows"]');
  const hint = q('[data-ev-hint]');
  if (hint && touch) hint.innerHTML = `Drag sideways on the chart to move ${TAU} · tap a row or a fit`;
  const A = { scope: 'c24', ctl: false, tau: TARGET, judged: true, intro: reduced ? 1 : 0, introDone: reduced, hot: -1, hotFit: -1, drag: null, ptr: 'mouse', w: 0, h: 0, x0: 0, x1: 0, small: false, top: 40, rowH: 60 };
  const S = svg('svg', { class: 'ev-chart__svg', role: 'group', 'aria-label': 'Held-out NRMSE by study against the 0.15 target' }, chartEl);
  const defs = svg('defs', null, S);
  const grad = svg('linearGradient', { id: 'ev-grad-pass', gradientUnits: 'userSpaceOnUse', x1: 0, x2: 100, y1: 0, y2: 0 }, defs);
  const gStops = [[0, C.cyan], [0.5, C.violet], [0.5, C.red], [1, C.red]].map(([o, c]) => svg('stop', { offset: o, 'stop-color': c }, grad));
  const gAx = svg('g', { class: 'ev-ax', 'aria-hidden': 'true' }, S);
  const zone = svg('rect', { class: 'ev-zone' }, gAx);
  const zoneText = svg('text', { class: 'ev-zone__t' }, gAx);
  zoneText.textContent = 'BELOW THE LINE';
  const gGroup = svg('g', { class: 'ev-group', 'aria-hidden': 'true' }, S);
  const gRows = svg('g', { class: 'ev-rows' }, S);
  const gTarget = svg('g', { class: 'ev-target', 'aria-hidden': 'true' }, S);
  const gProbe = svg('g', { class: 'ev-probeg', 'aria-hidden': 'true' }, S);
  const groupLine = svg('line', null, gGroup), groupText = svg('text', null, gGroup);
  groupText.textContent = 'INHERITED · CYCLES 2, 22, 23';
  const ticks = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3].map((v) => {
    const l = svg('line', null, gAx), t = svg('text', { 'text-anchor': 'middle' }, gAx);
    t.textContent = v === 0 ? '0' : v.toFixed(2);
    return { v, l, t };
  });
  const axBase = svg('line', { class: 'ev-ax__base' }, gAx);
  const axTitle = svg('text', { 'text-anchor': 'end' }, gAx);
  axTitle.textContent = 'HELD-OUT NRMSE →';
  const tLine = svg('line', null, gTarget), tText = svg('text', { 'text-anchor': 'end' }, gTarget);
  tText.textContent = 'TARGET 0.15';
  const pHalo = svg('line', { class: 'ev-probeg__halo' }, gProbe), pLine = svg('line', null, gProbe);
  const pBox = svg('rect', { rx: 5, height: 18, width: 70 }, gProbe), pText = svg('text', null, gProbe), pKnob = svg('circle', { r: 4.5 }, gProbe);

  const rows = D.studies.map((st, i) => {
    const [short, sub] = SHORT[st.k] || [st.label, st.sub];
    const g = svg('g', { class: 'ev-row', tabindex: '0', role: 'group', 'data-row': i }, gRows);
    const bg = svg('rect', { class: 'ev-row__bg', rx: 10 }, g);
    const label = svg('text', { class: 'ev-row__label' }, g);
    const subT = svg('text', { class: 'ev-row__sub' }, g);
    subT.textContent = sub.toUpperCase();
    const track = svg('line', { class: 'ev-row__track' }, g);
    const cap = svg('rect', { class: 'ev-row__cap', rx: 5, height: 10, fill: 'url(#ev-grad-pass)' }, g);
    const ctlG = svg('g', { class: 'ev-ctls', opacity: 0 }, g);
    const fitG = svg('g', null, g);
    const fits = st.fits.map((f, j) => ({
      f, ci: svg('line', { class: 'ev-ci' }, fitG), dot: svg('circle', { class: 'ev-fit', r: 4.6, 'data-fit': j }, fitG),
      ctl: f.c.map((v) => ({ v, link: svg('line', { class: 'ev-ctl-link' }, ctlG), mark: svg('path', { class: 'ev-ctl' }, ctlG) })),
    }));
    const val = svg('text', { class: 'ev-row__val', 'text-anchor': 'end' }, g);
    const stat = svg('text', { class: 'ev-row__stat', 'text-anchor': 'end' }, g);
    const vs = st.fits.map((f) => f.v);
    const row = { i, st, short, g, bg, label, subT, track, cap, ctlG, fits, val, stat, min: Math.min(...vs), max: Math.max(...vs), y: 0, cy: 0, sp: 0, spT: -1, show: st.g === 24 };
    val.textContent = `${f4(row.min)}–${f4(row.max)}`;
    g.setAttribute('aria-label', `${st.label}: held-out NRMSE ${f4(row.min)} to ${f4(row.max)} over ${st.fits.length} fits. Source ${st.src}.`);
    if (!row.show) g.style.display = 'none';
    return row;
  });
  const xOf = (v) => A.x0 + (clamp(v, 0, DMAX) / DMAX) * (A.x1 - A.x0);
  const vOf = (x) => ((x - A.x0) / (A.x1 - A.x0)) * DMAX;
  const visRows = () => rows.filter((r) => r.show);
  const rowP = (r) => (A.introDone ? 1 : easeOut(clamp(A.intro * 2 - visRows().indexOf(r) * 0.1)));
  const spreadOf = (r) => {
    const k = r.fits.length;
    if (r.g.classList.contains('is-hot')) return Math.min(A.rowH * (A.small ? 0.4 : 0.62), (A.small ? 5 : 7) * k);
    return A.ctl ? Math.min(A.rowH * (A.small ? 0.34 : 0.5), 4 * k) : Math.min(10, 2 * k);
  };
  const diamond = (x, y, s) => `M${x} ${y - s}L${x + s} ${y}L${x} ${y + s}L${x - s} ${y}Z`;

  function layoutChart() {
    const w = Math.round(chartEl.clientWidth);
    if (!w) return;
    A.w = w; A.small = w < 680;
    A.rowH = A.small ? 74 : 60;
    A.top = 42;
    if (A.small) { A.x0 = 10; A.x1 = w - 14; } else { A.x0 = clamp(w * 0.24, 230, 300) + 20; A.x1 = w - 150; }
    let y = A.top, groupY = -1;
    for (const r of rows) {
      if (!r.show) continue;
      if (r.st.g !== 24 && groupY < 0) { groupY = y + 8; y += 26; }
      r.y = y; y += A.rowH;
    }
    A.h = y + 34;
    setA(S, { viewBox: `0 0 ${w} ${A.h}`, width: w, height: A.h });
    setA(grad, { x1: xOf(0), x2: xOf(DMAX) });
    const axY = A.h - 28;
    for (const t of ticks) {
      const x = xOf(t.v);
      setA(t.l, { x1: x, x2: x, y1: A.top - 4, y2: axY });
      setA(t.t, { x, y: axY + 16 });
      t.t.style.display = A.small && (t.v === 0.05 || t.v === 0.25) ? 'none' : '';
    }
    setA(axBase, { x1: A.x0, x2: A.x1, y1: axY, y2: axY });
    setA(zone, { x: A.x0, y: A.top - 4, width: Math.max(0, xOf(TARGET) - A.x0), height: Math.max(0, axY - A.top + 4) });
    setA(zoneText, { x: A.x0 + 6, y: A.top - 10 });
    setA(axTitle, { x: A.x0 - 16, y: axY + 16 });
    axTitle.style.display = A.small ? 'none' : '';
    groupLine.style.display = groupText.style.display = groupY < 0 ? 'none' : '';
    if (groupY >= 0) { setA(groupLine, { x1: 0, x2: w, y1: groupY + 6, y2: groupY + 6 }); setA(groupText, { x: A.small ? 0 : 12, y: groupY + 1 }); }
    const tx = xOf(TARGET);
    setA(tLine, { x1: tx, x2: tx, y1: A.top - 30, y2: axY });
    setA(tText, { x: tx - 8, y: A.top - 22 });
    for (const r of rows) if (r.show) { r.sp = spreadOf(r); r.spT = r.sp; layoutRow(r); }
    paintChart();
  }

  function layoutRow(r) {
    const { w, small, rowH } = A;
    const p = rowP(r);
    const cy = small ? r.y + 54 : r.y + rowH / 2;
    r.cy = cy;
    if (!A.introDone) r.g.style.opacity = p.toFixed(3);
    setA(r.bg, { x: small ? -6 : 0, y: r.y + 3, width: small ? w + 12 : w, height: rowH - 6 });
    r.label.textContent = small ? r.short : r.st.label;
    setA(r.label, { x: small ? 0 : 12, y: small ? r.y + 20 : cy - 3 });
    r.label.style.fontSize = small ? '13.5px' : '';
    setA(r.subT, { x: small ? 0 : 12, y: small ? r.y + 35 : cy + 13 });
    setA(r.track, { x1: A.x0, x2: A.x1, y1: cy, y2: cy });
    const xa = xOf(r.min), xb = xOf(r.max);
    setA(r.cap, { x: lerp(A.x0, xa - 4, p), y: cy - 5, width: Math.max(8, xb - xa + 8) * p });
    const k = r.fits.length;
    r.fits.forEach((ft, j) => {
      const dy = k > 1 ? (j / (k - 1) - 0.5) * r.sp : 0;
      const x = lerp(A.x0, xOf(ft.f.v), p), y = cy + dy;
      setA(ft.dot, { cx: x, cy: y });
      setA(ft.ci, { x1: xOf(ft.f.ci[0]), x2: xOf(ft.f.ci[1]), y1: y, y2: y });
      for (const c of ft.ctl) {
        const cx = xOf(c.v);
        setA(c.link, { x1: x, x2: cx, y1: y, y2: y });
        c.mark.setAttribute('d', c.v > DMAX ? `M${cx - 4} ${y - 4}L${cx + 2} ${y}L${cx - 4} ${y + 4}` : diamond(cx, y, 3.4));
      }
    });
    setA(r.val, { x: small ? w : w - 12, y: small ? r.y + 20 : cy - 1 });
    r.val.style.fontSize = small ? '11.5px' : '';
    setA(r.stat, { x: small ? w : w - 12, y: small ? r.y + 35 : cy + 14 });
  }
  const layoutAll = () => rows.forEach((r) => r.show && layoutRow(r));

  const UNJUDGED = 'rgba(125,134,163,.72)';
  function paintChart() {
    const tau = A.tau, judged = A.judged, over = judged ? C.red : UNJUDGED;
    const f = clamp(tau / DMAX);
    gStops[1].setAttribute('offset', f); gStops[2].setAttribute('offset', f);
    gStops[1].setAttribute('stop-color', signal(clamp(tau / TARGET) * 0.5 + 0.02));
    gStops[2].setAttribute('stop-color', over); gStops[3].setAttribute('stop-color', over);
    const x = xOf(tau), axY = A.h - 28, flip = x > A.w - 90, bx = flip ? x - 80 : x + 9;
    setA(pHalo, { x1: x, x2: x, y1: A.top - 30, y2: axY });
    setA(pLine, { x1: x, x2: x, y1: A.top - 30, y2: axY });
    setA(pKnob, { cx: x, cy: A.top - 30 });
    pText.textContent = `τ ${tau.toFixed(3)}`;
    setA(pBox, { x: bx, y: A.top - 39 });
    setA(pText, { x: bx + 7, y: A.top - 26 });
    // the probe's value box slides over the "TARGET 0.15" label: let the label step back while they overlap
    const tx = xOf(TARGET);
    tText.style.opacity = bx < tx - 8 && bx + 70 > tx - 96 ? '0.12' : '';
    let pt = 0, up = 0, n = 0, clean = 0, nr = 0;
    for (const r of rows) {
      if (!r.show) continue;
      nr++;
      let pass = 0;
      for (const ft of r.fits) {
        const ok = ft.f.v <= tau;
        pass += ok; pt += ok; up += ft.f.ci[1] <= tau; n++;
        ft.dot.setAttribute('fill', ok ? C.ink : over);
        for (const c of ft.ctl) {
          const better = c.v >= ft.f.v; // the model beats this control
          c.link.setAttribute('stroke', better ? 'rgba(195,255,74,.3)' : 'rgba(255,93,108,.95)');
          c.mark.setAttribute('stroke', better ? C.ink3 : C.red);
        }
      }
      const k = r.fits.length;
      clean += pass === k;
      r.stat.replaceChildren(`${pass}/${k} ≤ `, r.tau || (r.tau = svg('tspan', { class: 'nocase' })));
      r.tau.textContent = 'τ';
      r.stat.setAttribute('class', `ev-row__stat${pass === k ? ' is-pass' : !judged ? '' : pass ? ' is-part' : ' is-fail'}`);
    }
    if (hudPt) hudPt.textContent = `${pt} / ${n}`;
    if (hudUp) hudUp.textContent = `${up} / ${n}`;
    if (hudRows) hudRows.textContent = `${clean} / ${nr}`;
    live.tau = tau; live.pt = pt; live.n = n;
    renderLive();
  }

  let scanTl = null;
  let applyTau = null;
  function setTau(v, user = true) {
    A.tau = clamp(Math.round(v * 1000) / 1000, 0.005, DMAX);
    if (user) { scanTl?.kill(); scanTl = null; A.judged = true; gProbe.style.opacity = ''; chartEl.classList.add('is-used'); }
    if (tauIn && Math.abs(+tauIn.value - A.tau) > 1e-9) { tauIn.value = A.tau; applyTau?.(); }
    if (tauOut) tauOut.textContent = A.tau.toFixed(3);
    paintChart();
  }
  if (tauIn) applyTau = bindRange(tauIn, null, (v) => { if (Math.abs(v - A.tau) > 1e-9) setTau(v); });

  function rowTip(r) {
    const k = r.fits.length, pass = r.fits.filter((ft) => ft.f.v <= A.tau).length;
    const ups = Math.max(...r.fits.map((ft) => ft.f.ci[1]));
    return `<b>${r.st.label}</b><br><span class="t-dim">${r.st.sub}</span><br>NRMSE ${f4(r.min)}–${f4(r.max)} · ${k} fits · ${pass}/${k} ≤ τ<br>largest 95% upper endpoint ${f4(ups)}<br><span class="t-dim">${r.st.src}</span>`;
  }
  function fitTip(r, ft) {
    const f = ft.f;
    const verdict = f.v > TARGET ? 'above 0.15' : f.ci[1] <= TARGET ? 'meets 0.15, upper endpoint included' : 'point ≤ 0.15, upper endpoint above';
    return `<b>${f.id}</b> · ${f.n} nodes · ${f.l} links<br>NRMSE <b>${f4(f.v)}</b> · 95% [${f4(f.ci[0])}, ${f4(f.ci[1])}]<br>${f.rows} held-out scenes · ${verdict}<br><span class="t-dim">${r.st.ctrl.map((nm, i) => `${nm} ${f4(f.c[i])}`).join(' · ')}</span><br><span class="t-dim">${r.st.src} · ${r.st.path}</span>`;
  }
  function setHot(i, j = -1) {
    rows.forEach((r) => r.g.classList.toggle('is-hot', r.i === i));
    A.hot = i; A.hotFit = j;
    rows.forEach((r) => r.fits.forEach((ft, k) => {
      const h = r.i === i && k === j;
      ft.dot.classList.toggle('is-hot', h);
      ft.dot.setAttribute('r', h ? 6.5 : 4.6);
    }));
    respread();
  }
  function respread() {
    for (const r of rows) {
      if (!r.show) continue;
      const t = spreadOf(r);
      if (Math.abs(t - r.spT) < 0.01) continue;
      r.spT = t;
      if (gsap && !reduced) { gsap.killTweensOf(r, 'sp'); gsap.to(r, { sp: t, duration: 0.45, ease: 'power3.out', onUpdate: () => layoutRow(r) }); } else { r.sp = t; layoutRow(r); }
    }
  }
  const tipAt = (node, html) => { const b = node.getBoundingClientRect(); tip.show(tipX(b.left + b.width / 2), b.top, html, 'top'); };
  function hoverAt(e) {
    const rg = e.target.closest?.('.ev-row');
    if (!rg) { if (A.hot >= 0) setHot(-1); tip.hide(); return; }
    const r = rows[+rg.dataset.row];
    const dot = e.target.closest('.ev-fit');
    const j = dot ? +dot.dataset.fit : -1;
    if (r.i !== A.hot || j !== A.hotFit) setHot(r.i, j);
    showTip(e.clientX, e.clientY - 8, j >= 0 ? fitTip(r, r.fits[j]) : rowTip(r), e);
  }
  on(S, 'pointermove', (e) => { if (!A.drag && e.pointerType !== 'touch') hoverAt(e); });
  on(S, 'pointerleave', (e) => { if (!A.drag && e.pointerType !== 'touch') { setHot(-1); tip.hide(); } });
  on(S, 'click', (e) => { if (A.ptr === 'touch') hoverAt({ target: e.target, clientX: e.clientX, clientY: e.clientY, pointerType: 'touch' }); });
  const localX = (e) => { const b = S.getBoundingClientRect(); return ((e.clientX - b.left) / (b.width || 1)) * A.w; };
  on(chartEl, 'pointerdown', (e) => {
    A.ptr = e.pointerType;
    if (e.button > 0) return;
    const x = localX(e);
    if (x < A.x0 - 12 || x > A.x1 + 12) return;
    A.drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, live: e.pointerType !== 'touch' };
    if (A.drag.live) { setTau(vOf(x)); chartEl.setPointerCapture?.(e.pointerId); }
  });
  on(chartEl, 'pointermove', (e) => {
    const d = A.drag;
    if (!d || d.id !== e.pointerId) return;
    if (!d.live) {
      const dx = Math.abs(e.clientX - d.sx), dy = Math.abs(e.clientY - d.sy);
      if (dx > 8 && dx > dy * 1.2) { d.live = true; chartEl.setPointerCapture?.(e.pointerId); } else { if (dy > 10) A.drag = null; return; }
    }
    tip.hide();
    setTau(vOf(localX(e)));
  });
  const endDrag = (e) => { if (A.drag && A.drag.id === e.pointerId) A.drag = null; };
  on(chartEl, 'pointerup', endDrag); on(chartEl, 'pointercancel', endDrag);

  // keyboard: ↑ ↓ between rows, ← → between fits, Esc closes
  on(S, 'focusin', (e) => {
    const rg = e.target.closest?.('.ev-row');
    if (!rg) return;
    const r = rows[+rg.dataset.row];
    setHot(r.i, -1);
    tipAt(r.label, rowTip(r));
  });
  on(S, 'focusout', () => { setHot(-1); tip.hide(); });
  on(S, 'keydown', (e) => {
    const rg = e.target.closest?.('.ev-row');
    if (!rg) return;
    const vis = visRows(), r = rows[+rg.dataset.row], at = vis.indexOf(r);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const nx = vis[clamp(at + (e.key === 'ArrowDown' ? 1 : -1), 0, vis.length - 1)];
      if (nx && nx !== r) { e.preventDefault(); nx.g.focus(); }
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const k = r.fits.length, fwd = e.key === 'ArrowRight';
      const j = A.hotFit < 0 ? (fwd ? 0 : k - 1) : (A.hotFit + (fwd ? 1 : k - 1)) % k;
      setHot(r.i, j);
      tipAt(r.fits[j].dot, fitTip(r, r.fits[j]));
    } else if (e.key === 'Escape') { tip.hide(); setHot(r.i, -1); }
  });

  // scope + controls + reset
  const scopeSeg = q('[data-ev-scope]');
  let refreshT = 0;
  const refreshLater = () => { clearTimeout(refreshT); refreshT = setTimeout(() => ST?.refresh(), 520); };
  if (scopeSeg) bindSeg(scopeSeg, (v) => {
    A.scope = v;
    rows.forEach((r) => {
      const show = v === 'all' || r.st.g === 24;
      if (show === r.show) return;
      r.show = show;
      r.g.style.display = show ? '' : 'none';
      if (show && gsap && !reduced && A.introDone) tw(gsap.fromTo(r.g, { opacity: 0 }, { opacity: 1, duration: 0.6, delay: 0.07 * (r.i - 5) }));
    });
    layoutChart();
    refreshLater();
  });
  const ctlBtn = q('[data-ev-controls]');
  on(ctlBtn, 'click', () => {
    A.ctl = !A.ctl;
    ctlBtn.setAttribute('aria-pressed', String(A.ctl));
    rows.forEach((r) => {
      if (gsap && !reduced) tw(gsap.to(r.ctlG, { attr: { opacity: A.ctl ? 1 : 0 }, duration: 0.5, delay: A.ctl ? 0.04 * r.i : 0 }));
      else r.ctlG.setAttribute('opacity', A.ctl ? 1 : 0);
    });
    chartEl.classList.toggle('is-ci', A.ctl);
    respread();
  });
  on(q('[data-ev-reset]'), 'click', () => {
    scanTl?.kill(); scanTl = null; A.judged = true; gProbe.style.opacity = '';
    if (gsap && !reduced) { const o = { v: A.tau }; tw(gsap.to(o, { v: TARGET, duration: 0.8, ease: 'power3.inOut', onUpdate: () => setTau(o.v, false) })); } else setTau(TARGET, false);
  });

  const roChart = new ResizeObserver(() => layoutChart());
  roChart.observe(chartEl);
  layoutChart();
  setTau(TARGET, false);                       // the board's resting truth until the chart plays its intro
  if (!reduced && gsap) gProbe.style.opacity = '0';
  // intro: the fits fly in unjudged while the probe scans from 0 up to the 0.15 line, judging each fit as it
  // passes (the counters count along); on 0.15 the fits left above the line turn red and ring
  function introChart() {
    if (reduced || !gsap) { A.intro = 1; A.introDone = true; layoutChart(); setTau(TARGET, false); return; }
    A.judged = false;
    setTau(0.005, false);
    tw(gsap.to(A, {
      intro: 1, duration: 1.7, ease: 'none', onUpdate: layoutAll,
      onComplete: () => { A.introDone = true; rows.forEach((r) => { r.g.style.opacity = ''; }); layoutAll(); },
    }));
    tw(gsap.to(gProbe, { opacity: 1, duration: 0.5, delay: 0.7, clearProps: 'opacity' }));
    const o = { v: 0.005 };
    scanTl = tw(gsap.timeline({ delay: 0.9 })
      .to(o, { v: TARGET, duration: 1.9, ease: 'power2.inOut', onUpdate: () => setTau(o.v, false) })
      .call(() => { A.judged = true; setTau(TARGET, false); pingFails(); }));
  }
  // as the probe lands on 0.15, every fit above the line rings once, in reading order:
  // the condition that fails is the first thing the settled board points at
  function pingFails() {
    if (reduced || !gsap) return;
    let k = 0;
    for (const r of rows) {
      if (!r.show) continue;
      for (const ft of r.fits) {
        if (ft.f.v <= TARGET) continue;
        const ring = svg('circle', { cx: ft.dot.getAttribute('cx'), cy: ft.dot.getAttribute('cy'), r: 5, fill: 'none', stroke: C.red, 'stroke-width': 1.6, opacity: 0.95, 'pointer-events': 'none' }, ft.dot.parentNode);
        tw(gsap.to(ring, { attr: { r: 22, opacity: 0, 'stroke-width': 0.4 }, duration: 1.15, delay: 0.07 * k, ease: 'power2.out', onComplete: () => ring.remove() }));
        tw(gsap.fromTo(ft.dot, { attr: { r: 8.5 } }, { attr: { r: ft.dot.classList.contains('is-hot') ? 6.5 : 4.6 }, duration: 1.1, delay: 0.07 * k, ease: 'elastic.out(1, .45)' }));
        k++;
      }
    }
    if (liveEl) tw(gsap.fromTo(liveEl, { color: C.red }, { color: '', duration: 1.4, delay: 0.1, ease: 'power2.out', clearProps: 'color' }));
  }
  once(chartEl, introChart, 0.25);

  // coda: jump to the failures
  on(q('[data-ev-show-fail]'), 'click', () => {
    const panel = q('.ev-panel--chart');
    if (!panel) return;
    if (A.scope !== 'c24') scopeSeg?.querySelector('[data-value="c24"]')?.click();
    scanTl?.kill(); scanTl = null; A.judged = true; gsap?.killTweensOf(gProbe); gProbe.style.opacity = '';
    if (!A.introDone) { gsap?.killTweensOf(A); A.intro = 1; A.introDone = true; rows.forEach((r) => { r.g.style.opacity = ''; }); layoutAll(); }
    if (site.lenis) site.lenis.scrollTo(panel, { offset: -90, duration: 1.2 });
    else panel.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    setTau(TARGET, false);
    setTimeout(() => {
      const fails = rows.filter((r) => r.show && r.fits.some((ft) => ft.f.ci[1] > TARGET));
      fails.forEach((r) => r.g.classList.add('is-hot'));
      chartEl.classList.add('is-ci');
      fails.forEach((r) => { r.sp = spreadOf(r); r.spT = r.sp; layoutRow(r); });
      if (gsap && !reduced) fails.forEach((r) => r.fits.forEach((ft) => { if (ft.f.ci[1] > TARGET) tw(gsap.fromTo(ft.dot, { attr: { r: 12 } }, { attr: { r: 4.6 }, duration: 1.2, ease: 'elastic.out(1, .4)' })); }));
      setTimeout(() => { if (A.hot < 0) setHot(-1); if (!A.ctl) chartEl.classList.remove('is-ci'); }, 3800);
    }, reduced ? 50 : 1000);
  });

  // ======================================================================== B · solver race
  const raceEl = q('.ev-race');
  const scoreEl = q('[data-ev-score]');
  const R = { unit: 'steps', size: 0, seed: 113, cond: 'free', clock: 0, umax: 1, dur: 3.6, running: false, hover: -1, bursts: [], done: [false, false, false] };
  const ratios = [];
  for (const z of D.solvers.sizes) for (const b of z.b) ratios.push(b.m.newton[2] / b.m.picard[2]);
  const rMin = Math.min(...ratios), rMax = Math.max(...ratios);
  const batch = () => { const z = D.solvers.sizes[R.size]; return z.b.find((b) => b.seed === R.seed && b.cond === R.cond) || z.b[0]; };
  let racers = [], scoreRows = [];
  function setupRace() {
    const b = batch();
    racers = METH.map((m) => {
      const r = b.m[m.k];
      const K = r[0], LK = Math.log10(r[3]);
      // illustrative residual path between the recorded endpoints: geometric for
      // Picard and Anderson, digit-doubling (quadratic) for Newton
      const path = Array.from({ length: K + 1 }, (_, k) => (m.k === 'newton' ? LK * ((2 ** k - 1) / (2 ** K - 1)) : (LK * k) / K));
      return { m, steps: K, calls: r[1], ms: r[2], cert: r[3], dist: r[4], jac: r[5], times: r[6], path, rgb: rgbOf(m.c) };
    });
    for (const rc of racers) rc.u = R.unit === 'steps' ? rc.steps : R.unit === 'calls' ? rc.calls : rc.ms;
    R.umax = Math.max(...racers.map((rc) => rc.u));
    const sorted = racers.map((rc) => rc.u).sort((a, b) => a - b);
    for (const rc of racers) rc.rank = sorted.indexOf(rc.u);
  }
  function startRace() {
    setupRace();
    R.clock = reduced ? R.umax : 0;
    R.running = !reduced; R.bursts.length = 0;
    R.done = racers.map(() => reduced);
    renderScore();
    raceStage?.play();           // the stage loop runs only while the race (or a finish burst) is moving
    raceStage?.invalidate();
  }
  function renderScore() {
    if (!scoreEl) return;
    const b = batch(), z = D.solvers.sizes[R.size];
    const head = el('div', { class: 'ev-score__row is-head', 'aria-hidden': 'true' }, [
      el('span', {}, `${z.nodes} nodes · ${z.links} links · seed ${b.seed} · ${b.cond}`),
      ...['steps', 'calls', 'ms'].map((u) => el('span', { class: u === R.unit ? 'is-sel' : '' }, u === 'ms' ? 'CPU ms' : u === 'calls' ? 'map calls' : 'steps')),
      el('span', {}, 'rank'),
    ]);
    scoreRows = racers.map((rc, i) => {
      const rank = el('span', { class: 'ev-score__rank' }, '—');
      const row = el('div', {
        class: 'ev-score__row', role: 'listitem', tabindex: '0', 'data-lane': i,
        'aria-label': `${rc.m.name}: ${rc.steps} steps, ${rc.calls} map calls, median ${rc.ms.toFixed(1)} ms CPU, certificate ${sciT(rc.cert)}; rank ${rc.rank + 1} by ${UNIT[R.unit]}`,
      }, [
        el('span', { class: 'ev-score__name', style: `--c:${rc.m.c}` }, [el('i'), rc.m.name]),
        el('span', { class: `ev-score__v${R.unit === 'steps' ? ' is-sel' : ''}` }, String(rc.steps)),
        el('span', { class: `ev-score__v${R.unit === 'calls' ? ' is-sel' : ''}` }, String(rc.calls)),
        el('span', { class: `ev-score__v${R.unit === 'ms' ? ' is-sel' : ''}` }, rc.ms.toFixed(1)),
        rank,
      ]);
      row.__rank = rank;
      return row;
    });
    const nw = racers[2], pc = racers[0];
    const ratio = el('p', { class: 'ev-score__ratio', html: `Newton ÷ Picard CPU <b>×${(nw.ms / pc.ms).toFixed(2)}</b> in this batch · ${rMin.toFixed(2)}–${rMax.toFixed(2)}× over all ${ratios.length} batches · map calls −${Math.round((1 - nw.calls / pc.calls) * 100)}% · ${nw.jac} state Jacobians` });
    scoreEl.replaceChildren(head, ...scoreRows, ratio);
    updateRanks();
  }
  function updateRanks() {
    racers.forEach((rc, i) => {
      const r = scoreRows[i]?.__rank;
      if (!r) return;
      r.textContent = R.done[i] ? RANK[rc.rank] : '—';
      r.className = `ev-score__rank${R.done[i] ? ` is-${rc.rank + 1}` : ''}`;
    });
  }
  const laneHot = (i) => { R.hover = i; scoreRows.forEach((n, k) => n.classList.toggle('is-hot', k === i)); raceStage?.invalidate(); };
  on(scoreEl, 'pointerover', (e) => { const r = e.target.closest?.('[data-lane]'); if (r) laneHot(+r.dataset.lane); });
  on(scoreEl, 'pointerout', (e) => { if (e.target.closest?.('[data-lane]')) laneHot(-1); });
  on(scoreEl, 'focusin', (e) => { const r = e.target.closest?.('[data-lane]'); if (r) laneHot(+r.dataset.lane); });
  on(scoreEl, 'focusout', () => laneHot(-1));

  const RX = { x0: 0, x1: 0, top: 0, laneH: 0, small: false, h: 1 };
  const rxOf = (L) => RX.x0 + (clamp(-L, 0, -LMIN) / -LMIN) * (RX.x1 - RX.x0);
  const laneY = (i) => RX.top + RX.laneH * (i + 0.5) + (RX.small ? 8 : 0);
  function raceLayout(s) {
    RX.small = s.w < 560; RX.h = s.h;
    RX.x0 = RX.small ? 14 : 160; RX.x1 = s.w - (RX.small ? 18 : 28);
    RX.top = 76; RX.laneH = (s.h - RX.top - 22) / 3;
  }
  function racerPos(rc) {
    const s = clamp((R.clock / rc.u) * rc.steps, 0, rc.steps);
    const j = Math.min(rc.steps - 1, Math.floor(s)), f = s - j;
    return { s, L: s >= rc.steps ? rc.path[rc.steps] : lerp(rc.path[j], rc.path[j + 1], easeInOut(f)) };
  }
  const MONO = (px, w = 500) => `${w} ${px}px "JetBrains Mono", ui-monospace, monospace`;
  // one pre-rendered radial glow per solver colour (drawn under each racer head)
  const glows = new Map();
  const glowOf = (rc) => {
    let c = glows.get(rc.m.k);
    if (!c) {
      c = document.createElement('canvas'); c.width = c.height = 64;
      const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, rgbaA(rc.rgb, 0.75)); gr.addColorStop(0.35, rgbaA(rc.rgb, 0.3)); gr.addColorStop(1, rgbaA(rc.rgb, 0));
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      glows.set(rc.m.k, c);
    }
    return c;
  };
  function drawRace(g, t, dt, s) {
    if (!s.visible) return; // off screen (a redraw requested far from the viewport): nothing to show
    if (R.running) {
      R.clock = Math.min(R.umax, R.clock + (dt / R.dur) * R.umax);
      let changed = false;
      racers.forEach((rc, i) => { if (!R.done[i] && R.clock >= rc.u - 1e-9) { R.done[i] = true; R.bursts.push({ i, t: 0 }); changed = true; } });
      if (changed) updateRanks();
      if (R.clock >= R.umax) R.running = false;
    }
    const { x0, x1, small } = RX;
    g.clearRect(0, 0, s.w, s.h);
    g.textBaseline = 'alphabetic';
    // clock
    g.font = MONO(11); g.textAlign = 'left'; g.fillStyle = C.ink3;
    const clockTxt = R.unit === 'ms' ? `${R.clock.toFixed(1)} / ${R.umax.toFixed(1)}` : `${Math.floor(R.clock + 1e-9)} / ${R.umax}`;
    g.fillText(`RACE CLOCK  ${clockTxt} ${UNIT[R.unit].toUpperCase()}`, 14, 22);
    g.fillStyle = C.ink4; g.fillText(small ? 'ILLUSTRATIVE PATH' : 'ILLUSTRATIVE PATH · RECORDED STEPS, CALLS AND TIMES', 14, 39);
    // decade grid
    const axY = 62;
    g.lineWidth = 1; g.textAlign = 'center';
    for (let L = 0; L >= LMIN; L -= 2) {
      const x = rxOf(L);
      g.strokeStyle = 'rgba(160,180,255,.08)';
      g.beginPath(); g.moveTo(x, axY + 6); g.lineTo(x, s.h - 18); g.stroke();
      if (L !== -10 && (!small || L % 4 === 0)) { g.fillStyle = C.ink4; g.fillText(L === 0 ? '1' : `1e−${-L}`, x, axY); }
    }
    if (!small) { g.textAlign = 'left'; g.fillStyle = C.ink4; g.fillText('CERTIFIED ERROR →', 14, axY); }
    // certificate target
    const fx = rxOf(-10);
    // (a soft wide stroke under the dashes instead of shadowBlur, which is costly to redraw every frame)
    g.strokeStyle = 'rgba(255,181,71,.13)'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(fx, axY + 6); g.lineTo(fx, s.h - 18); g.stroke();
    g.save();
    g.setLineDash([5, 5]); g.lineDashOffset = -(R.clock / (R.umax || 1)) * 30; // marches with the race clock, rests when it ends
    g.strokeStyle = C.amber; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(fx, axY + 6); g.lineTo(fx, s.h - 18); g.stroke();
    g.restore();
    g.lineWidth = 1;
    g.fillStyle = C.amber; g.textAlign = 'center'; g.font = MONO(11, 600);
    g.fillText('1e−10', fx, axY);
    g.font = MONO(11); g.textAlign = 'right';
    g.fillText('CERTIFICATE TARGET', fx - 6, s.h - 6);
    // lanes
    racers.forEach((rc, i) => {
      const y = laneY(i);
      const dim = R.hover >= 0 && R.hover !== i ? 0.32 : 1;
      const col = (a) => rgbaA(rc.rgb, a * dim);
      if (R.hover === i) { g.fillStyle = rgbaA(rc.rgb, 0.06); g.fillRect(0, y - RX.laneH / 2 + 4, s.w, RX.laneH - 8); }
      g.textAlign = 'left';
      if (small) {
        g.font = '600 12px "Space Grotesk", sans-serif'; g.fillStyle = col(1);
        g.fillText(rc.m.name, x0, y - 12);
      } else {
        g.font = '600 15px "Space Grotesk", sans-serif'; g.fillStyle = `rgba(238,241,250,${dim})`;
        g.fillText(rc.m.name, 14, y - 2);
        g.font = MONO(11); g.fillStyle = `rgba(125,134,163,${dim})`;
        g.fillText(rc.m.note, 14, y + 13);
      }
      g.strokeStyle = `rgba(160,180,255,${0.14 * dim})`; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      const pos = racerPos(rc), hx = rxOf(pos.L);
      const tg = g.createLinearGradient(x0, 0, Math.max(x0 + 1, hx), 0);
      tg.addColorStop(0, col(0)); tg.addColorStop(1, col(0.85));
      g.strokeStyle = tg; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x0, y); g.lineTo(hx, y); g.stroke();
      // one footprint per completed iteration
      const done = Math.floor(pos.s + 1e-9), big = rc.steps <= 6;
      g.fillStyle = col(0.95); g.font = MONO(11); g.textAlign = 'center';
      for (let k = 1; k <= done; k++) {
        const fxk = rxOf(rc.path[k]);
        g.beginPath(); g.arc(fxk, y, big ? 3.2 : 2.1, 0, Math.PI * 2); g.fill();
        if (big && fxk < x1 - 10) g.fillText(`Δ${k}`, fxk, y + 17);
      }
      g.globalAlpha = dim; g.drawImage(glowOf(rc), hx - 22, y - 22, 44, 44); g.globalAlpha = 1;
      g.fillStyle = col(1);
      g.beginPath(); g.arc(hx, y, 5 + (R.running && !R.done[i] && !reduced ? 0.9 * Math.sin(t * 14) : 0), 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(hx, y, 2, 0, Math.PI * 2); g.fill();
      if (R.done[i] && rc.path[rc.steps] < LMIN) { g.fillStyle = col(0.9); g.textAlign = 'right'; g.fillText(`↘ ${sciT(rc.cert)}`, s.w - 8, y + 17); }
      // live counter / result
      let txt;
      if (R.done[i]) txt = `${RANK[rc.rank].toUpperCase()} · ${R.unit === 'steps' ? `${rc.steps} STEPS` : R.unit === 'calls' ? `${rc.calls} CALLS` : `${rc.ms.toFixed(1)} MS`}`;
      else if (R.unit === 'steps') txt = `STEP ${Math.min(rc.steps, done)} / ${rc.steps}`;
      else if (R.unit === 'calls') txt = `CALLS ${Math.min(rc.calls, Math.floor((R.clock / rc.u) * rc.calls + 1e-9))} / ${rc.calls}`;
      else txt = `${Math.min(rc.ms, R.clock).toFixed(1)} / ${rc.ms.toFixed(1)} MS`;
      g.font = MONO(11); g.textAlign = 'right';
      g.fillStyle = R.done[i] ? (rc.rank === 0 ? C.lime : `rgba(238,241,250,${dim})`) : `rgba(125,134,163,${dim})`;
      g.fillText(txt, x1, y - 11);
    });
    for (let k = R.bursts.length - 1; k >= 0; k--) {
      const b = R.bursts[k];
      b.t += dt;
      const p = b.t / 0.9;
      if (p >= 1) { R.bursts.splice(k, 1); continue; }
      const rc = racers[b.i];
      g.strokeStyle = rgbaA(rc.rgb, (1 - p) * 0.9); g.lineWidth = 1.5;
      g.beginPath(); g.arc(rxOf(racerPos(rc).L), laneY(b.i), 6 + easeOut(p) * 26, 0, Math.PI * 2); g.stroke();
    }
    // a finished race is a still picture: stop the loop (hover and controls redraw it on demand)
    if (s.running && !R.running && !R.bursts.length) s.pause();
  }
  function raceTip(i) {
    const rc = racers[i];
    if (!rc) return '';
    return `<b>${rc.m.name}</b> · ${rc.steps} steps · ${rc.calls} map calls<br>median ${rc.ms.toFixed(1)} ms <span class="t-dim">(runs ${rc.times.map((x) => x.toFixed(1)).join(', ')})</span><br>certificate ${sci(rc.cert)} · from reference ${sci(rc.dist)}${rc.jac ? `<br>${rc.jac} state Jacobians; a step is kept only if its residual is no worse than the damped Picard step’s` : ''}<br><span class="t-dim">${D.solvers.src}</span>`;
  }
  const raceStage = raceEl ? createStage(raceEl, {
    canvas: $('canvas', raceEl), draw: drawRace, onResize: raceLayout,
    onPointer(type, p, e) {
      if (type === 'leave') { if (e?.pointerType !== 'touch') { laneHot(-1); tip.hide(); } return; }
      let i = -1;
      for (let k = 0; k < 3; k++) if (Math.abs(p.y - laneY(k)) < RX.laneH / 2) i = k;
      if (i !== R.hover) laneHot(i);
      if (i >= 0 && type !== 'up') showTip(e.clientX, e.clientY - 10, raceTip(i), e); else if (i < 0) tip.hide();
    },
  }) : null;
  for (const [sel, fn] of [['[data-ev-unit]', (v) => { R.unit = v; }], ['[data-ev-size]', (v) => { R.size = +v; }], ['[data-ev-seed]', (v) => { R.seed = +v; }], ['[data-ev-cond]', (v) => { R.cond = v; }]]) {
    const n = q(sel);
    if (n) bindSeg(n, (v) => { fn(v); startRace(); });
  }
  on(q('[data-ev-replay]'), 'click', startRace);
  setupRace();
  R.done = racers.map(() => reduced);
  if (reduced) R.clock = R.umax;
  renderScore();
  once(raceEl, startRace, 0.45);

  // ======================================================================== C · parameter audit
  const auditEl = q('.ev-audit');
  const thrIn = q('#ev-thr'), thrOut = q('[data-ev-thr]');
  const hudMoved = q('[data-hud="moved"]'), hudTens = q('[data-hud="tensors"]'), hudCoef = q('[data-hud="coefs"]');
  const tensors = [], coefs = [], blocks = [];
  let nDots = 0;
  for (const f of D.audit.fits) {
    const b = { id: f.id, kind: f.kind, start: nDots, n: 0 };
    for (const [name, n, min, mean] of f.t) { tensors.push({ fit: f.id, kind: f.kind, name, n, min, mean, start: nDots }); nDots += n; b.n += n; }
    blocks.push(b);
  }
  const nTrained = nDots;
  for (const c of D.audit.calib) {
    const b = { id: c.id, kind: 'calib', start: nDots, n: 0 };
    for (const [src, vals] of c.r) vals.forEach((v, k) => { coefs.push({ fit: c.id, src, v, k, of: vals.length, idx: nDots }); nDots++; b.n++; });
    blocks.push(b);
  }
  const owner = new Int32Array(nDots); // tensor index, or -(coef index) - 1
  const thr = new Float64Array(nDots); // per-dot threshold value: tensor smallest move or |coefficient|
  const NB = 24, NC = 8;
  const lists = Array.from({ length: (NB + NC) * 2 }, () => []);
  const jit = rng(1806);
  tensors.forEach((tn, ti) => {
    const bk = Math.round(clamp((Math.log10(tn.min) + 5) / 4.7) * (NB - 1));
    for (let k = 0; k < tn.n; k++) { const i = tn.start + k; owner[i] = ti; thr[i] = tn.min; lists[bk * 2 + (jit() < 0.5 ? 0 : 1)].push(i); }
  });
  coefs.forEach((c, ci) => {
    owner[c.idx] = -ci - 1; thr[c.idx] = Math.abs(c.v);
    const bk = NB + Math.round(clamp((Math.log10(Math.abs(c.v)) + 4) / 4.3) * (NC - 1));
    lists[bk * 2 + (jit() < 0.5 ? 0 : 1)].push(c.idx);
  });
  const LISTS = lists.map((l) => Int32Array.from(l));
  const FILL = LISTS.map((_, k) => {
    const bk = k >> 1, alt = k & 1;
    return bk < NB ? signal(bk / (NB - 1), alt ? 0.62 : 0.95) : `rgba(255,181,71,${(0.42 + (bk - NB) * 0.08) * (alt ? 0.72 : 1)})`;
  });
  const GROUPS = [['route', C.cyan, 'Route translators', 'gradient-trained'], ['cosmos', C.magenta, 'DLCOSMOS', 'gradient-trained'], ['calib', C.amber, 'Calibration', 'closed form']];
  const legendEl = q('[data-ev-legend]');
  if (legendEl) {
    legendEl.replaceChildren(
      ...GROUPS.map(([k, c, label, how]) => el('span', { html: `<i style="--c:${c}"></i>${label} <b>${int(blocks.filter((b) => b.kind === k).reduce((a, b) => a + b.n, 0))}</b> · ${how}` })),
      el('span', { class: 'ev-audit__scale', html: 'colour = smallest move in the tensor <em>10<sup>−5</sup></em><i class="ev-audit__ramp"></i><em>0.5</em>' }),
    );
  }
  const minT = tensors.reduce((a, b) => (b.min < a.min ? b : a));
  const minC = coefs.reduce((a, b) => (Math.abs(b.v) < Math.abs(a.v) ? b : a));
  const P = { cs: 3, d: 2, H: 1, pad: 12, top: 22, cols: 1, w: 0, dpr: 1, tau: 1e-8, sweep: reduced ? 1 : 0, swept: reduced, sweeping: false, hover: -1, find: null, findT: 0, layerOk: false };
  let colOf = null, rowOf = null, gridIdx = null, colCum = null, tenCol = null, coefCol = null;
  const base = document.createElement('canvas'), lit = document.createElement('canvas');
  const bctx = base.getContext('2d'), lctx = lit.getContext('2d');

  function layoutAudit() {
    const w = Math.round(auditEl.clientWidth), dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!w || (w === P.w && dpr === P.dpr)) return;
    P.w = w; P.dpr = dpr;
    const pad = w >= 520 ? 12 : 4, inner = w - pad * 2, targetH = 290;
    const gap = (i) => (i === 0 ? 0 : blocks[i].kind !== blocks[i - 1].kind ? 4 : 1);
    const need = (H, cs) => blocks.reduce((s, b, i) => s + gap(i) + Math.ceil(b.n / H), 0) * cs;
    let dev = Math.max(2, Math.round(Math.sqrt((inner * targetH) / (nDots * 1.07)) * dpr)), cs, H;
    for (;;) {
      cs = dev / dpr; H = 16;
      while (need(H, cs) > inner && H < 4000) H += 1;
      if (H * cs <= targetH * 1.6 || dev <= 2) break;
      dev -= 1;
    }
    Object.assign(P, { cs, pad, H, d: Math.max(1, Math.round(dev * 0.72)) / dpr });
    colOf = new Int32Array(nDots); rowOf = new Int32Array(nDots);
    let col = 0;
    blocks.forEach((b, i) => {
      col += gap(i);
      b.col0 = col; b.cols = Math.ceil(b.n / H);
      for (let j = 0; j < b.n; j++) { colOf[b.start + j] = col + Math.floor(j / H); rowOf[b.start + j] = j % H; }
      col += b.cols;
    });
    P.cols = col;
    gridIdx = new Int32Array(col * H).fill(-1);
    for (let i = 0; i < nDots; i++) gridIdx[colOf[i] * H + rowOf[i]] = i;
    colCum = new Uint32Array(col + 1);
    for (let i = 0; i < nTrained; i++) colCum[colOf[i] + 1]++;
    for (let c = 1; c <= col; c++) colCum[c] += colCum[c - 1];
    tenCol = Int32Array.from(tensors, (tn) => colOf[tn.start]);
    coefCol = Int32Array.from(coefs, (c) => colOf[c.idx]);
    auditEl.style.height = `${P.top + H * cs + 22}px`;
    P.layerOk = false;
  }
  const dotX = (i) => P.pad + colOf[i] * P.cs;
  const dotY = (i) => P.top + rowOf[i] * P.cs;

  function renderLayers(s) {
    const W = Math.round(s.w * s.dpr), Hh = Math.round(s.h * s.dpr);
    for (const [cv, cx] of [[base, bctx], [lit, lctx]]) {
      if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; }
      cx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0); cx.clearRect(0, 0, s.w, s.h);
    }
    const d = P.d;
    bctx.fillStyle = 'rgba(76,84,112,.45)';
    for (let i = 0; i < nDots; i++) bctx.fillRect(dotX(i), dotY(i), d, d);
    // group brackets under the field (labels live in the HTML legend), fit labels above wide blocks
    bctx.font = MONO(11); bctx.textBaseline = 'alphabetic';
    const yb = P.top + P.H * P.cs + 9;
    for (const [k, color] of GROUPS) {
      const bs = blocks.filter((b) => b.kind === k);
      if (!bs.length) continue;
      const last = bs[bs.length - 1];
      const xa = P.pad + bs[0].col0 * P.cs, xb = P.pad + (last.col0 + last.cols) * P.cs - 1;
      bctx.strokeStyle = color; bctx.lineWidth = 1.5;
      bctx.beginPath(); bctx.moveTo(xa, yb - 5); bctx.lineTo(xa, yb); bctx.lineTo(xb, yb); bctx.lineTo(xb, yb - 5); bctx.stroke();
    }
    // fit labels above the route blocks: "5 nodes · seed 131" where every block has room, else "n5 · 131"
    bctx.fillStyle = C.ink4;
    const routes = blocks.filter((b) => b.kind === 'route').map((b) => {
      const [, n, sd] = b.id.match(/-(\d+)-(\d+)$/) || [];
      return { b, w: b.cols * P.cs, labs: n ? [`${n} nodes · seed ${sd}`, `n${n} · seed ${sd}`, `n${n} · ${sd}`] : [b.id] };
    });
    const form = [0, 1, 2].find((k) => routes.every((r) => r.w >= bctx.measureText(r.labs[Math.min(k, r.labs.length - 1)]).width + 6)) ?? 2;
    for (const r of routes) {
      const lab = r.labs[Math.min(form, r.labs.length - 1)];
      if (r.w >= bctx.measureText(lab).width + 6) bctx.fillText(lab, P.pad + r.b.col0 * P.cs, P.top - 8);
    }
    paintLit(s);
    P.layerOk = true;
  }
  function paintLit(s) {
    if (!lit.width || !colOf) return;
    lctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    lctx.clearRect(0, 0, s.w, s.h);
    const d = P.d, tau = P.tau;
    lctx.fillStyle = 'rgba(255,93,108,.3)';
    for (let i = 0; i < nDots; i++) if (thr[i] <= tau) lctx.fillRect(dotX(i), dotY(i), d, d);
    LISTS.forEach((list, k) => {
      lctx.fillStyle = FILL[k];
      for (let n = 0; n < list.length; n++) { const i = list[n]; if (thr[i] > tau) lctx.fillRect(dotX(i), dotY(i), d, d); }
    });
  }
  function auditCounts() {
    let sc = 0, tc = 0, cc = 0;
    for (const tn of tensors) if (tn.min > P.tau) { sc += tn.n; tc++; }
    for (const c of coefs) if (Math.abs(c.v) > P.tau) cc++;
    return { sc, tc, cc };
  }
  function renderAuditHud() {
    let c;
    if (!P.swept && colCum) {
      const col = clamp(Math.floor(P.sweep * (P.cols + 2)), 0, P.cols);
      let tc = 0, cc = 0;
      for (let k = 0; k < tenCol.length; k++) tc += tenCol[k] < col;
      for (let k = 0; k < coefCol.length; k++) cc += coefCol[k] < col;
      c = { sc: colCum[col], tc, cc };
    } else c = auditCounts();
    if (hudMoved) hudMoved.textContent = int(c.sc);
    if (hudTens) hudTens.textContent = int(c.tc);
    if (hudCoef) hudCoef.textContent = int(c.cc);
  }
  const cellsOf = (i) => { const o = owner[i]; return o >= 0 ? [tensors[o].start, tensors[o].n] : [coefs[-o - 1].idx, 1]; };
  function auditTip(i) {
    const o = owner[i];
    if (o >= 0) {
      const tn = tensors[o];
      return `<b>${tn.fit}</b> · ${tn.kind === 'route' ? 'route translator' : 'DLCOSMOS'}<br>${tn.name}<br>${tn.n} scalars, every one moved<br>smallest move ${sci(tn.min)} · mean ${sci(tn.mean)}<br><span class="t-dim">${tn.min > P.tau ? 'clear of τ' : 'smallest move ≤ τ'} · ${tn.kind === 'route' ? 'results/proposal-fusion/summary.json' : `results/dlcosmos/runs/${tn.fit}.json`}</span>`;
    }
    const c = coefs[-o - 1];
    return `<b>${c.fit}</b> · readout for {${c.src.replace(/\+/g, ', ')}}<br>closed-form value ${c.k + 1} of ${c.of}: <b>${sci(c.v, 3)}</b><br><span class="t-dim">${Math.abs(c.v) > P.tau ? '|b| > τ' : '|b| ≤ τ'} · proposal-fusion/fits/${c.fit}/readouts.json</span>`;
  }
  function drawAudit(g, t, dt, s) {
    if (!colOf || !s.visible) return; // off screen: the layers are rendered when the field comes near
    if (!P.layerOk) renderLayers(s);
    g.clearRect(0, 0, s.w, s.h);
    g.drawImage(base, 0, 0, s.w, s.h);
    const fieldH = P.H * P.cs;
    if (P.sweep < 1) {
      const sx = P.pad + P.sweep * (P.cols + 2) * P.cs;
      g.save(); g.beginPath(); g.rect(0, 0, sx, s.h); g.clip();
      g.drawImage(lit, 0, 0, s.w, s.h);
      g.restore();
      if (P.sweep > 0) {
        const gr = g.createLinearGradient(sx - 40, 0, sx, 0);
        gr.addColorStop(0, 'rgba(195,255,74,0)'); gr.addColorStop(1, 'rgba(195,255,74,.35)');
        g.fillStyle = gr; g.fillRect(sx - 40, P.top - 4, 40, fieldH + 8);
        g.fillStyle = C.lime; g.fillRect(sx, P.top - 6, 1.5, fieldH + 12);
      }
    } else g.drawImage(lit, 0, 0, s.w, s.h);
    const d = P.d;
    const mark = (i, color, pulse) => {
      const [a, n] = cellsOf(i);
      g.fillStyle = color;
      for (let k = a; k < a + n; k++) g.fillRect(dotX(k) - 0.75, dotY(k) - 0.75, d + 1.5, d + 1.5);
      if (pulse == null) return;
      const cx = dotX(a) + d / 2, cy = dotY(a) + d / 2;
      g.strokeStyle = color; g.lineWidth = 1.5;
      for (let k = 0; k < 2; k++) {
        const ph = (pulse + k * 0.5) % 1;
        g.globalAlpha = 1 - ph;
        g.beginPath(); g.arc(cx, cy, 5 + ph * 30, 0, Math.PI * 2); g.stroke();
      }
      g.globalAlpha = 1;
    };
    if (P.find) {
      P.findT += dt;
      mark(P.find.i, P.find.c, reduced ? 0.35 : (P.findT * 0.8) % 1);
      if (P.findT > 6 && !reduced) P.find = null;
    }
    if (P.hover >= 0) mark(P.hover, '#fff', null);
    // once swept, the field is a still picture: stop the loop until the next sweep frame, find pulse, hover or τ change
    if (s.running && !P.sweeping && !(P.find && !reduced)) s.pause();
  }
  const auditStage = auditEl ? createStage(auditEl, {
    canvas: $('canvas', auditEl), draw: drawAudit,
    onResize() { P.layerOk = false; },
    onPointer(type, p, e) {
      if (type === 'leave') { if (e?.pointerType !== 'touch') { P.hover = -1; tip.hide(); } return; }
      if (!gridIdx) return;
      const col = Math.floor((p.x - P.pad) / P.cs), row = Math.floor((p.y - P.top) / P.cs);
      const i = col >= 0 && col < P.cols && row >= 0 && row < P.H ? gridIdx[col * P.H + row] : -1;
      P.hover = i;
      if (i >= 0) showTip(e.clientX, e.clientY - 10, auditTip(i), e); else tip.hide();
    },
  }) : null;
  // the two layer bitmaps (every one of the 34,186 dots, twice) are rendered as the field comes within a
  // viewport of the screen, not when the chapter is initialised far away
  let auditNear = false;
  const preRender = () => { if (auditNear && auditStage && colOf && !P.layerOk && auditStage.w > 1) renderLayers(auditStage); };
  const roAudit = auditEl ? new ResizeObserver(() => { layoutAudit(); preRender(); auditStage?.invalidate(); }) : null;
  const ioAudit = auditEl ? new IntersectionObserver((entries) => { auditNear = entries[entries.length - 1].isIntersecting; preRender(); }, { rootMargin: '100% 0px' }) : null;
  if (auditEl) { layoutAudit(); roAudit.observe(auditEl); ioAudit.observe(auditEl); }
  document.fonts?.ready?.then(() => { P.layerOk = false; preRender(); auditStage?.invalidate(); raceStage?.invalidate(); });

  // threshold slider (log10 τ) with ticks at the real landmarks
  const ticksEl = q('[data-ev-ticks]');
  if (ticksEl && thrIn) {
    const lo = +thrIn.min, hi = +thrIn.max;
    for (const [v, label, cls] of [[-8, 'audit 10<sup>−8</sup>', 'is-audit'], [Math.log10(minT.min), 'smallest move', 'is-move'], [Math.log10(Math.abs(minC.v)), 'smallest |b|', 'is-coef']]) {
      const pc = ((v - lo) / (hi - lo)) * 100;
      ticksEl.append(el('span', { class: cls + (pc > 80 ? ' is-end' : ''), style: `left:calc(${pc.toFixed(2)}% + ${(8 - pc * 0.16).toFixed(1)}px)`, html: label }));
    }
  }
  let sweepTw = null, litRaf = 0, thrReady = false;
  const finishSweep = () => { if (P.swept) return; sweepTw?.kill(); P.sweep = 1; P.swept = true; P.sweeping = false; renderAuditHud(); };
  if (thrIn) bindRange(thrIn, null, (v) => {
    P.tau = 10 ** v;
    if (thrOut) thrOut.innerHTML = sci(P.tau, 1);
    // a screen reader hears the threshold, not the slider's logarithm
    let e = Math.floor(v + 1e-9), m = (10 ** (v - e)).toFixed(1);
    if (m === '10.0') { m = '1.0'; e += 1; }
    thrIn.setAttribute('aria-valuetext', `${m} times 10 to the ${e < 0 ? 'minus ' : ''}${Math.abs(e)}`);
    if (!thrReady) return;
    finishSweep();
    if (!litRaf) litRaf = requestAnimationFrame(() => { litRaf = 0; if (P.layerOk && auditStage) paintLit(auditStage); renderAuditHud(); auditStage?.invalidate(); });
  });
  thrReady = true;

  function find(kind) {
    finishSweep();
    const i = kind === 'move' ? minT.start : minC.idx;
    P.find = { i, c: kind === 'move' ? C.cyan : C.amber };
    P.findT = 0;
    const b = auditEl.getBoundingClientRect(), k = b.width / (P.w || 1);
    tip.show(tipX(b.left + (dotX(i) + P.d / 2) * k), b.top + dotY(i) * k - 14, `${auditTip(i)}<br><b>${kind === 'move' ? 'The smallest move of all 32,380 scalars' : 'The smallest of all 1,806 coefficients'}</b>`, 'top');
    tipTouch = true;
    auditStage?.play();
    auditStage?.invalidate();
  }
  $$('[data-ev-find]', section).forEach((b) => on(b, 'click', () => find(b.dataset.evFind)));
  function startSweep() {
    if (reduced || !gsap) { finishSweep(); auditStage?.invalidate(); return; }
    P.sweeping = true;
    auditStage?.play();
    sweepTw = tw(gsap.to(P, { sweep: 1, duration: 3.2, ease: 'power1.inOut', onUpdate: renderAuditHud, onComplete: () => { P.swept = true; P.sweeping = false; renderAuditHud(); auditStage?.invalidate(); } }));
  }
  renderAuditHud();
  once(auditEl, startSweep, 0.35);

  // ======================================================================== board boot
  const board = q('.ev-board');
  if (board && !reduced && gsap) {
    board.style.setProperty('--ev-boot', '0');
    once(board, () => tw(gsap.to(board, { '--ev-boot': 1, duration: 1.4, ease: 'power3.inOut' })), 0.05);
  }
  renderLive();

  // read-only probe for automated checks
  Object.defineProperty(section, '__evidence', {
    configurable: true,
    value: {
      chart: () => ({ tau: A.tau, scope: A.scope, rows: visRows().length, pt: live.pt, n: live.n }),
      race: () => ({ unit: R.unit, clock: R.clock, umax: R.umax, done: R.done.slice() }),
      audit: () => ({ dots: nDots, tensors: tensors.length, tau: P.tau, swept: P.swept, ...auditCounts() }),
    },
  });

  return {
    destroy() {
      offs.forEach((f) => f()); ios.forEach((o) => o.disconnect());
      tweens.forEach((t) => t.kill?.());
      if (gsap) { gsap.killTweensOf(rows); gsap.killTweensOf(A); gsap.killTweensOf(P); }
      roChart.disconnect(); roAudit?.disconnect(); ioAudit?.disconnect();
      raceStage?.destroy(); auditStage?.destroy();
      cancelAnimationFrame(litRaf); clearTimeout(refreshT);
      tip.hide();
    },
  };
}
