// Chapter 03 — Combinatoric integration · the integration lattice and the four routes.
//
// Integration lattice (canvas): one of five data nodes is the target D_T; the other four
// are sources, and every non-empty subset S of them is an avenue of inference D_T ← S.
// The fifteen avenues are drawn as the Hasse diagram of the subset lattice (rank k = |S|,
// an edge wherever one source is added). The active avenue lights its sources; a stream
// climbs a chain of the lattice from each source, fuses at S and flows into a port of D_T.
// "Automate" walks all fifteen in itertools.combinations order — the loop of
// MaskedFusion.fit in Cycle 24 — and "Play the p. 4 list" replays the thirteen printed
// entries (D_T := D1, one repeat) before adding the three that were never written.
// Cutting a source leaves the usable sub-lattice; its top is the readout that answers.
//
// The four routes (canvas): the Cycle 24 inquiry D1, D2 → D5 on the five-node complete
// graph. Packets travel the two direct and the two composed routes, coloured by their
// original source, into a bank of three readouts B̂_S at D5. Bars and the 36-test wall
// use results/proposal-fusion/summary.json; scenes and packets are illustrative.

import { createStage } from '../core/stage.js';
import { landing } from './_offscreen.js';
import { clamp, lerp, damp, TAU, rng, bindSeg, tip, el, $, $$, isTouch, countTo } from '../core/utils.js';

const COL = ['#4df3ff', '#8c6bff', '#ff4fd8', '#c3ff4a', '#ffb547']; // D1 … D5
const RGB = COL.map((h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; });
const MAG = '#ff4fd8', AMB = '#ffb547', INK = '#eef1fa', INK3 = '#7d86a3', INK4 = '#4c5470';
const LANES = [[8, 0.07], [1.6, 0.6]];

// CREATION_CONSTRUCTION_CYCLE_2_PRIME p. 4, in printed order (node numbers, D_T := D1)
const P4 = [[5], [4], [2], [2, 3], [2, 4], [2, 5], [3, 4], [3, 5], [2, 3, 4], [2, 4, 5], [3, 4, 5], [3, 4, 5], [2, 3, 4, 5]];

// results/proposal-fusion/summary.json · runs complete-5-131 / complete-5-179
// [stacked, best_single, equal, inverse_mse, ci95 lo, ci95 hi]; routes: D1→D5, D2→D5, D1→D2→D5, D2→D1→D5;
// one = single-source scenes of 480 in missing_sources (test-errors.csv)
const FUSION = {
  131: { all: [0.0668658, 0.0991162, 0.0886087, 0.0881707, 0.0633716, 0.0707025], missing: [0.0821135, 0.101359, 0.0961197, 0.0957947, 0.0762032, 0.0886951], routes: [0.00515267, 0.00616938, 0.0110162, 0.0109677], one: 204 },
  179: { all: [0.0639413, 0.0996264, 0.0836729, 0.0836888, 0.0604238, 0.0676658], missing: [0.0794432, 0.100932, 0.0919328, 0.0919452, 0.0743857, 0.0844444], routes: [0.0055006, 0.00530859, 0.00803189, 0.0109663], one: 219 },
};
const MSE_MAX = 0.0110162;
// summary.json · comparisons: mean MSE reduction and 95% interval (× 10⁻³) per fit, per [all × 3 controls, missing × 3 controls]
const FITS = [
  { n: 5, seed: 131, k: 2, q: 'D1, D2 → D5', nr: '0.0669 / 0.0821' }, { n: 5, seed: 179, k: 2, q: 'D1, D2 → D5', nr: '0.0639 / 0.0794' },
  { n: 8, seed: 131, k: 3, q: 'D1, D2, D4 → D5', nr: '0.1000 / 0.1189' }, { n: 8, seed: 179, k: 3, q: 'D1, D2, D4 → D5', nr: '0.0953 / 0.1093' },
  { n: 14, seed: 131, k: 4, q: 'D1, D2, D4, D6 → D9', nr: '0.1390 / 0.1508' }, { n: 14, seed: 179, k: 4, q: 'D1, D2, D4, D6 → D9', nr: '0.1267 / 0.1364' },
];
const WALL = [
  [[2.808, 2.243, 3.467], [1.773, 1.232, 2.436], [1.732, 1.194, 2.391], [1.852, 1.468, 2.303], [1.309, 0.945, 1.765], [1.277, 0.917, 1.726]],
  [[3.235, 2.709, 3.84], [1.614, 1.21, 2.095], [1.616, 1.211, 2.097], [2.148, 1.708, 2.686], [1.186, 0.837, 1.597], [1.187, 0.838, 1.599]],
  [[3.105, 2.77, 3.435], [5.628, 4.175, 7.331], [3.964, 2.931, 5.209], [3.642, 3.005, 4.399], [4.718, 3.497, 6.121], [3.748, 2.751, 4.895]],
  [[2.759, 2.424, 3.108], [4.683, 3.677, 5.821], [3.204, 2.472, 4.013], [2.736, 2.259, 3.284], [3.972, 2.997, 5.023], [2.984, 2.218, 3.798]],
  [[7.195, 6.145, 8.376], [10.869, 9.175, 12.791], [9.725, 8.166, 11.522], [7.387, 6.327, 8.615], [9.738, 8.162, 11.589], [8.869, 7.407, 10.597]],
  [[5.768, 5.07, 6.491], [9.335, 8.232, 10.55], [8.212, 7.22, 9.315], [5.53, 4.841, 6.233], [8.371, 7.402, 9.463], [7.4, 6.52, 8.382]],
];
const CTRL = ['best single route', 'equal averaging', 'inverse-MSE weighting'];

// ---------------------------------------------------------------- lattice helpers
const popc = (m) => { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; };
const bits = (m) => [0, 1, 2, 3].filter((b) => (m >> b) & 1);
const ORDER = []; // itertools.combinations(range(4), k) for k = 1 … 4
(function combos(k) {
  if (k > 4) return;
  const rec = (start, left, acc) => { if (!left) { ORDER.push(acc); return; } for (let b = start; b < 4; b++) rec(b + 1, left - 1, acc | (1 << b)); };
  rec(0, k, 0); combos(k + 1);
})(1);
const CNT = [0, 4, 6, 4, 1];
const P4M = P4.map((e) => e.reduce((m, n) => m | (1 << (n - 2)), 0)); // masks for D_T := D1 (sources D2 … D5)
const P4C = new Uint8Array(16), P4I = new Int8Array(16).fill(-1);
P4M.forEach((m, i) => { P4C[m]++; if (P4I[m] < 0) P4I[m] = i; });
const MISSING = ORDER.filter((m) => !P4C[m]); // D1 ← D3, (D4, D5), (D2, D3, D5)

function sprite(rgb, core) {
  const S = 64, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d'), c = rgb.join(',');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  if (core) { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.14, `rgba(${c},.95)`); gr.addColorStop(0.42, `rgba(${c},.25)`); }
  else { gr.addColorStop(0, `rgba(${c},.55)`); gr.addColorStop(0.35, `rgba(${c},.18)`); }
  gr.addColorStop(1, `rgba(${c},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return cv;
}
const ease = (t) => 1 - Math.pow(1 - clamp(t), 3);

export default function init(section, site = {}) {
  const reduced = !!site.reduced;
  const ST = site.ScrollTrigger || window.ScrollTrigger;
  const lenis = site.lenis;
  const touch = isTouch();
  const q = (sel) => $(sel, section);
  const DOT = RGB.map((c) => sprite(c, true)).concat([sprite([238, 241, 250], true)]);
  const HALO = RGB.map((c) => sprite(c, false)).concat([sprite([238, 241, 250], false)]);
  const parts = [setupLattice(), setupRoutes(), setupWall()];
  return { destroy() { parts.forEach((p) => p?.destroy()); tip.hide(); } };

  // ================================================================ integration lattice
  function setupLattice() {
    const stageEl = q('.ig-stage'), canvas = q('.ig-stage canvas'), insp = q('.ig-insp');
    if (!stageEl || !canvas || !insp) return null;
    const out = (k) => $(`[data-ig-o="${k}"]`, insp);
    const liveEl = q('[data-ig-live]'), sigEl = q('[data-ig-sig]'), nowEl = q('[data-ig-now]'), nowSt = q('[data-ig-now-st]');
    const hudVisited = q('[data-hud="visited"]'), hudUsable = q('[data-hud="usable"]');
    const targetBtns = $$('[data-ig-targets] .ig-chip', section);
    const accessWrap = q('[data-ig-access]');
    const autoBtn = q('[data-act="auto"]');
    const playBtns = $$('[data-act="play-p4"]', section);
    const stripEl = q('[data-ig-strip]'), stripK = q('[data-ig-strip-k]');
    const lis = $$('.ig-li', section);
    const excerpt = q('[data-ig-excerpt]');
    const lab = q('#ig-lab');
    const codeLines = $$('.ig-code__l[data-l]', insp), codePre = $('.ig-code', insp);
    const timers = [], listeners = [];
    const on = (node, ev, fn, opt) => { if (!node) return; node.addEventListener(ev, fn, opt); listeners.push(() => node.removeEventListener(ev, fn, opt)); };

    const L = {
      T: 0, src: [1, 2, 3, 4], cut: 0, sel: 15, hoverAv: 0, ext: 0, hsrc: -1, act: 0, actT: 0,
      auto: !reduced, autoT: 0, autoI: -1, holdN: 0, visited: 0, mode: 'idle', p4on: false, p4seen: 0, p4add: 0, p4step: -1,
      time: 0, started: reduced, intro: reduced ? 1 : 0, spread: reduced ? 1 : 0.9, spreadT: 1, sweep: -1, sweepY: 0,
      lastK: 4, w: 1, h: 1, cx: 0, yc: 0, R: 13, RS: 15, RT: 24, small: false, rowY: [0, 0, 0, 0, 0, 0], sp6: 100, sp4: 120, speed: 170, down: null,
    };
    const AV = Array.from({ length: 16 }, (_, m) => ({
      m, k: popc(m), j: 0, members: bits(m), x: 0, y: 0, bx: 0, by: 0, pa: Math.PI / 2,
      glow: 0, use: 1, vis: 0, p4: 0, flipT: 1, label: '', labelS: '',
    }));
    ORDER.forEach((m) => { AV[m].j = ORDER.filter((o) => popc(o) === AV[m].k).indexOf(m); });
    const ND = Array.from({ length: 5 }, (_, i) => ({ i, x: 0, y: 0, vx: 0, vy: 0, bx: 0, by: 0, pulse: 0, hov: 0, cutA: 0, shake: 0 }));
    const paths = [];
    const POOL = Array.from({ length: 220 }, () => ({ on: false, path: null, d: 0, v: 0, c: 0, s: 1, seg: 0 }));
    const SHOCK = Array.from({ length: 24 }, () => ({ on: false, x: 0, y: 0, t: 0, c: 0, r: 10 }));
    const rnd = rng(3031);
    let stage = null;
    const nm = (i) => `D${i + 1}`;
    const usable = (m) => (m & L.cut) === 0;
    const readoutMask = () => 15 & ~L.cut;

    // ------------------------------------------------------------ layout
    function relabel() {
      for (const m of ORDER) {
        const a = AV[m];
        a.label = a.members.map((b) => nm(L.src[b])).join('·');
        a.labelS = a.members.map((b) => L.src[b] + 1).join('·');
      }
    }
    function layout(s) {
      L.w = s.w; L.h = s.h; L.small = s.w < 560;
      stageEl.classList.toggle('is-small', L.small);
      L.RT = L.small ? 19 : 25; L.R = L.small ? 10.5 : 13.5; L.RS = L.small ? 12.5 : 15.5;
      L.speed = L.small ? 135 : 175;
      const hud = L.small ? 74 : 54;
      const yT = L.small ? 116 : 84;
      const y4 = yT + L.RT + (L.small ? 52 : 66);
      const yS = s.h - hud - L.RS - (L.small ? 24 : 30);
      const st = (yS - y4) / 4;
      L.rowY = [yT, y4, y4 + st, y4 + 2 * st, y4 + 3 * st, yS];
      const left = L.small ? 30 : 104, right = L.small ? 10 : 44;
      const avail = s.w - left - right;
      L.cx = left + avail / 2; L.yc = (y4 + yS) / 2;
      L.sp6 = Math.min(150, avail / 6.1);
      L.sp4 = Math.min(196, L.sp6 * 1.32);
      for (const m of ORDER) {
        const a = AV[m], n = CNT[a.k], sp = n === 6 ? L.sp6 : L.sp4;
        a.bx = L.cx + (a.j - (n - 1) / 2) * sp;
        a.by = L.rowY[5 - a.k];
        a.pa = Math.PI / 2 + clamp((L.cx - a.bx) / (2.7 * L.sp6), -1, 1) * 1.18 + (a.k - 2.5) * 0.06;
      }
      slots(true);
    }
    function slots(snap) {
      ND[L.T].bx = L.cx; ND[L.T].by = L.rowY[0];
      L.src.forEach((i, b) => { ND[i].bx = L.cx + (b - 1.5) * L.sp4; ND[i].by = L.rowY[5]; });
      if (snap || reduced) ND.forEach((n) => { n.x = spX(n.bx); n.y = spY(n.by); n.vx = n.vy = 0; });
    }
    const spX = (x) => L.cx + (x - L.cx) * L.spread;
    const spY = (y) => L.yc + (y - L.yc) * L.spread;

    // ------------------------------------------------------------ paths and particles
    function makePath(kind, refs, color, cut) {
      const n = kind === 'chain' ? refs.length : 18;
      return { kind, refs, n, color, cut, xs: new Float32Array(n), ys: new Float32Array(n), cum: new Float32Array(n), len: 1, born: L.time, delay: 0, acc: 0, alpha: 1, dying: false };
    }
    function updatePath(p) {
      if (p.kind === 'chain') {
        for (let i = 0; i < p.n; i++) { p.xs[i] = p.refs[i].x; p.ys[i] = p.refs[i].y; }
      } else {
        const a = p.refs[0], T = p.refs[1], ang = a.pa;
        const x0 = a.x, y0 = a.y - L.R * 0.4, rr = L.RT + 8;
        const x2 = T.x + Math.cos(ang) * rr, y2 = T.y + Math.sin(ang) * rr;
        const reach = Math.max(30, (y0 - y2) * 0.5);
        const cx = x2 + Math.cos(ang) * reach, cy = y2 + Math.sin(ang) * reach;
        for (let i = 0; i < p.n; i++) {
          const t = i / (p.n - 1), u = 1 - t;
          p.xs[i] = u * u * x0 + 2 * u * t * cx + t * t * x2; p.ys[i] = u * u * y0 + 2 * u * t * cy + t * t * y2;
        }
      }
      p.cum[0] = 0;
      for (let i = 1; i < p.n; i++) p.cum[i] = p.cum[i - 1] + Math.hypot(p.xs[i] - p.xs[i - 1], p.ys[i] - p.ys[i - 1]);
      p.len = Math.max(1, p.cum[p.n - 1]);
    }
    function setActive(m) {
      L.act = m; L.actT = 0;
      for (const p of paths) p.dying = true;
      if (!m) return;
      const a = AV[m], cutAny = (m & L.cut) !== 0;
      let maxLen = 0;
      for (const b of a.members) {
        const refs = [ND[L.src[b]], AV[1 << b]];
        let acc = 1 << b;
        for (let s = 1; s < 4; s++) { const o = (b + s) % 4; if ((m >> o) & 1) { acc |= 1 << o; refs.push(AV[acc]); } }
        const p = makePath('chain', refs, L.src[b], ((L.cut >> b) & 1) === 1);
        updatePath(p); maxLen = Math.max(maxLen, p.len);
        paths.push(p);
        shock(ND[L.src[b]].x, ND[L.src[b]].y, L.src[b], L.RS + 2);
      }
      const f = makePath('fused', [a, ND[L.T]], -1, cutAny);
      f.delay = reduced ? 0 : maxLen / L.speed * 0.85;
      updatePath(f);
      paths.push(f);
    }
    function emit(p, d0) {
      const slot = POOL.find((x) => !x.on);
      if (!slot) return null;
      slot.on = true; slot.path = p; slot.d = d0; slot.seg = 0;
      slot.v = L.speed * (0.86 + rnd() * 0.28);
      if (p.kind === 'chain') { slot.c = p.color; slot.s = (L.small ? 11 : 13) * (0.85 + rnd() * 0.3); }
      else { const mem = AV[L.act].members; slot.c = L.src[mem[Math.floor(rnd() * mem.length)]] ?? 5; slot.s = (L.small ? 13 : 16) * (0.85 + rnd() * 0.3); }
      return slot;
    }
    function shock(x, y, c, r) {
      const s = SHOCK.find((o) => !o.on);
      if (s) Object.assign(s, { on: true, x, y, t: 0, c, r });
    }

    // ------------------------------------------------------------ state changes
    function refreshActive(force) {
      const want = L.ext || L.hoverAv || L.sel;
      if (want !== L.act || force) { setActive(want); renderInspector(); if (reduced) stage.invalidate(); }
    }
    function setSel(m, quiet) {
      L.sel = m;
      refreshActive(true);
      if (!quiet) announce(notaText(m));
    }
    function setTarget(i) {
      if (i === L.T || i < 0 || i > 4) return;
      L.T = i; L.src = [0, 1, 2, 3, 4].filter((x) => x !== i); L.cut = 0;
      relabel(); slots(false);
      for (const m of ORDER) AV[m].flipT = reduced ? 1 : -(AV[m].k * 0.07 + AV[m].j * 0.03);
      ND[i].pulse = 1;
      refreshActive(true);
      renderTargetDOM(); renderAccessDOM(); renderStrip(); renderHud();
      announce(`Target ${nm(i)}; sources ${L.src.map(nm).join(', ')}`);
    }
    function toggleCut(b) {
      const next = L.cut ^ (1 << b);
      if (next === 15) { ND[L.src[b]].shake = 1; accessBtns[b].classList.add('is-shake'); timers.push(setTimeout(() => accessBtns[b].classList.remove('is-shake'), 500)); announce('At least one source must keep access'); stage.invalidate(); return; }
      L.cut = next;
      stopP4(); stopAuto();
      L.sel = readoutMask(); // the readout for whatever remains answers
      ND[L.src[b]].pulse = 0.8;
      refreshActive(true); renderAccessDOM(); renderHud();
      announce(((next >> b) & 1) ? `${nm(L.src[b])} cut; the readout for ${notaText(readoutMask())} answers` : `${nm(L.src[b])} restored`);
    }
    function stopAuto() { if (L.auto) { L.auto = false; renderAutoDOM(); } }
    function autoNext(manual) {
      const list = ORDER.filter(usable);
      if (list.every((m) => (L.visited >> m) & 1)) {
        if (!manual && ++L.holdN < 2) return;
        L.holdN = 0; L.visited = 0; L.autoI = -1;
      }
      let idx = -1;
      for (let s = 1; s <= ORDER.length; s++) { const k = (L.autoI + s) % ORDER.length; if (usable(ORDER[k]) && !((L.visited >> ORDER[k]) & 1)) { idx = k; break; } }
      if (idx < 0) return;
      const prevK = L.autoI >= 0 ? AV[ORDER[L.autoI]].k : 0;
      L.autoI = idx;
      const m = ORDER[idx];
      L.visited |= 1 << m;
      if (AV[m].k !== prevK) { L.sweep = 0; L.sweepY = L.rowY[5 - AV[m].k]; }
      setSel(m, !manual);
      renderHud();
    }
    function playP4() {
      if (L.mode === 'p4') { stopP4(); return; }
      stopAuto();
      let delay = 0;
      if (L.T !== 0) { setTarget(0); delay = reduced ? 0 : 650; }
      if (L.cut) { L.cut = 0; renderAccessDOM(); }
      L.mode = 'p4'; L.p4on = true; L.p4seen = 0; L.p4add = 0; L.p4step = -1;
      for (const m of ORDER) AV[m].p4 = 0;
      playBtns.forEach((b) => b.classList.add('is-playing'));
      lis.forEach((li) => li.classList.remove('is-done', 'is-on'));
      const seq = P4M.map((m, i) => ({ m, i, add: false })).concat(MISSING.map((m, k) => ({ m, i: 13 + k, add: true })));
      const STEP = reduced ? 900 : 1050;
      seq.forEach((e, n) => timers.push(setTimeout(() => p4Step(e), delay + n * STEP)));
      timers.push(setTimeout(endP4, delay + seq.length * STEP + 300));
      announce('Playing the p. 4 list: thirteen printed entries, then the three the automation adds');
    }
    function p4Step(e) {
      if (L.mode !== 'p4') return;
      L.p4step = e.i;
      if (e.add) L.p4add |= 1 << e.m; else L.p4seen |= 1 << e.m;
      L.sel = e.m; refreshActive(true);
      lis.forEach((li, k) => { li.classList.toggle('is-on', k === e.i); li.classList.toggle('is-done', k < e.i || (e.add && k < 13)); });
      renderStrip();
      announce(e.add ? `Added by automation: ${notaText(e.m)}` : `Entry ${e.i + 1} of 13: ${notaText(e.m)}${e.i === 11 ? ' — printed a second time' : ''}`);
    }
    function endP4() {
      if (L.mode !== 'p4') return;
      L.mode = 'idle'; L.p4step = 16;
      playBtns.forEach((b) => b.classList.remove('is-playing'));
      lis.forEach((li) => { li.classList.remove('is-on'); li.classList.add('is-done'); });
      setSel(15, true); renderStrip();
      announce('Fifteen avenues: thirteen printed entries, one of them twice, plus three added');
    }
    function stopP4() {
      if (L.mode !== 'p4') return;
      while (timers.length) clearTimeout(timers.pop());
      L.mode = 'idle'; L.p4step = -1;
      playBtns.forEach((b) => b.classList.remove('is-playing'));
      lis.forEach((li) => li.classList.remove('is-on'));
      renderStrip();
    }
    function announce(msg) { if (liveEl) liveEl.textContent = msg; }

    // ------------------------------------------------------------ pointer + keys
    function hit(x, y) {
      const pad = touch ? 12 : 7;
      for (let b = 0; b < 4; b++) { const n = ND[L.src[b]]; if (Math.hypot(x - n.x, y - n.y) < L.RS + pad) return { t: 'src', b }; }
      for (const m of ORDER) { const a = AV[m]; if (Math.hypot(x - a.x, y - a.y) < L.R + pad) return { t: 'av', m }; }
      return null;
    }
    function onPointer(type, p) {
      if (type === 'move' || type === 'leave') {
        const h = type === 'move' ? hit(p.x, p.y) : null;
        const hv = h?.t === 'av' && !touch ? h.m : 0, hs = h?.t === 'src' && !touch ? h.b : -1;
        if (!document.documentElement.classList.contains('has-cursor')) canvas.style.cursor = h ? 'pointer' : '';
        if (hv !== L.hoverAv || hs !== L.hsrc) { L.hoverAv = hv; L.hsrc = hs; refreshActive(); stage.invalidate(); }
      } else if (type === 'down') {
        L.down = { x: p.x, y: p.y, t: performance.now(), h: hit(p.x, p.y) };
      } else if (type === 'up' && L.down) {
        const d = L.down; L.down = null;
        if (!d.h || Math.hypot(p.x - d.x, p.y - d.y) > 10 || performance.now() - d.t > 700) return;
        if (d.h.t === 'src') toggleCut(d.h.b);
        else { stopP4(); stopAuto(); setSel(d.h.m); }
      }
    }
    on(stageEl, 'keydown', (e) => {
      const i = ORDER.indexOf(L.sel);
      let m = 0;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { for (let s = 1; s <= 15 && !m; s++) { const c = ORDER[(i + s) % 15]; if (usable(c)) m = c; } }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { for (let s = 1; s <= 15 && !m; s++) { const c = ORDER[(i - s + 30) % 15]; if (usable(c)) m = c; } }
      else if (e.key === 'Home') m = ORDER.find(usable);
      else if (e.key === 'End') m = readoutMask();
      else if (/^[1-5]$/.test(e.key)) { stopP4(); setTarget(+e.key - 1); e.preventDefault(); return; }
      if (!m) return;
      e.preventDefault(); stopP4(); stopAuto(); setSel(m);
    });
    targetBtns.forEach((b) => on(b, 'click', () => { stopP4(); setTarget(+b.dataset.target); }));
    on(autoBtn, 'click', () => {
      stopP4();
      if (reduced) { autoNext(true); return; } // reduced motion: no autoplay loop, the button steps it once
      L.auto = !L.auto; L.autoT = 1.2; renderAutoDOM();
    });
    playBtns.forEach((b) => on(b, 'click', () => {
      if (b.closest('.ig-doc') && lab) {
        if (lenis) lenis.scrollTo(lab, { offset: -90, duration: 1.4 }); else lab.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      }
      playP4();
    }));
    lis.forEach((li, k) => {
      li.style.setProperty('--i', k);
      const show = () => { if (L.mode !== 'p4' && L.T === 0) { L.ext = P4M[k]; refreshActive(); stage.invalidate(); } };
      const hide = () => { if (L.ext) { L.ext = 0; refreshActive(); stage.invalidate(); } };
      on(li, 'pointerenter', show); on(li, 'pointerleave', hide); on(li, 'focus', show); on(li, 'blur', hide);
      const pick = () => { stopP4(); stopAuto(); if (L.T !== 0) setTarget(0); L.ext = 0; setSel(P4M[k]); };
      on(li, 'click', pick);
      on(li, 'keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    });

    // ------------------------------------------------------------ simulation step
    function step(dt) {
      L.time += dt; L.actT += dt;
      if (L.started && L.intro < 1) L.intro = Math.min(1, L.intro + dt / 1.7);
      L.spread = damp(L.spread, L.spreadT, 5, dt);
      for (const m of ORDER) {
        const a = AV[m];
        a.x = spX(a.bx); a.y = spY(a.by);
        a.glow = Math.max(0, a.glow - dt * 1.8);
        a.use = damp(a.use, usable(m) ? 1 : 0, 9, dt);
        a.vis = damp(a.vis, (L.visited >> m) & 1, 7, dt);
        a.p4 = damp(a.p4, L.p4on && L.T === 0 && (((L.p4seen | L.p4add) >> m) & 1 || L.mode !== 'p4') ? 1 : 0, 8, dt);
        if (a.flipT < 1) a.flipT += dt / 0.5;
      }
      for (const n of ND) {
        const tx = spX(n.bx), ty = spY(n.by);
        n.vx += (tx - n.x) * 90 * dt; n.vy += (ty - n.y) * 90 * dt;
        n.vx *= Math.exp(-11 * dt); n.vy *= Math.exp(-11 * dt);
        n.x += n.vx * dt; n.y += n.vy * dt;
        n.pulse = Math.max(0, n.pulse - dt * 1.6); n.shake = Math.max(0, n.shake - dt * 2.2);
        const b = L.src.indexOf(n.i);
        n.hov = damp(n.hov, b >= 0 && b === L.hsrc ? 1 : 0, 12, dt);
        n.cutA = damp(n.cutA, b >= 0 && ((L.cut >> b) & 1) ? 1 : 0, 9, dt);
      }
      if (L.sweep >= 0) { L.sweep += dt / 0.8; if (L.sweep > 1) L.sweep = -1; }
      if (L.auto && L.mode === 'idle' && L.intro >= 1 && !stage.pointer.inside && !L.ext) {
        L.autoT += dt;
        if (L.autoT >= 1.6) { L.autoT = 0; autoNext(); }
      }
      // paths: update geometry, fade the old ones, emit on the live ones
      for (let i = paths.length - 1; i >= 0; i--) {
        const p = paths[i];
        updatePath(p);
        if (p.dying) { p.alpha -= dt / 0.35; if (p.alpha <= 0) { paths.splice(i, 1); for (const o of POOL) if (o.path === p) o.on = false; } continue; }
        if (p.cut || L.intro < 1) continue;
        if (L.time - p.born < p.delay) continue;
        p.acc += dt * (p.kind === 'chain' ? 5.2 : 7.5);
        while (p.acc >= 1) { p.acc -= 1; emit(p, 0); }
      }
      for (const o of POOL) {
        if (!o.on) continue;
        const p = o.path;
        o.d += o.v * dt;
        while (o.seg < p.n - 2 && p.cum[o.seg + 1] <= o.d) {
          o.seg++;
          if (p.kind === 'chain' && !p.dying) { const r = p.refs[o.seg]; if (r && r.m) r.glow = Math.min(1, r.glow + 0.32); }
        }
        if (o.d >= p.len) {
          o.on = false;
          if (p.dying) continue;
          if (p.kind === 'chain') { const r = p.refs[p.n - 1]; r.glow = Math.min(1.2, r.glow + 0.4); }
          else { const T = ND[L.T]; T.pulse = Math.min(1, T.pulse + 0.35); if (rnd() < 0.25) shock(p.xs[p.n - 1], p.ys[p.n - 1], 5, 3); }
        }
      }
      for (const s of SHOCK) if (s.on) { s.t += dt / 0.75; if (s.t >= 1) s.on = false; }
    }

    // ------------------------------------------------------------ drawing
    function draw(g, t, dt, s) {
      if (!s.visible) return; // off screen: drawn by its first frame on screen
      if (reduced) { stepStatic(); } else step(dt);
      g.clearRect(0, 0, s.w, s.h);
      const I = L.intro;
      const rankA = (k) => (reduced ? 1 : ease((I - (4 - k) * 0.12) / 0.5)); // ranks assemble from the target down
      drawGuides(g, rankA);
      drawEdges(g, rankA);
      drawPaths(g);
      drawParticles(g);
      for (const m of ORDER) drawAvenue(g, AV[m], rankA(AV[m].k), t);
      drawSources(g, rankA(0), t);
      drawTarget(g, t);
      drawShocks(g);
    }
    function stepStatic() {
      // reduced motion: settle every animated value at once and place a few particles on the live paths
      for (const m of ORDER) { const a = AV[m]; a.x = spX(a.bx); a.y = spY(a.by); a.use = usable(m) ? 1 : 0; a.vis = (L.visited >> m) & 1; a.glow = 0; a.flipT = 1; a.p4 = L.p4on && L.T === 0 ? 1 : 0; }
      ND.forEach((n) => { const b = L.src.indexOf(n.i); n.x = spX(n.bx); n.y = spY(n.by); n.cutA = b >= 0 && ((L.cut >> b) & 1) ? 1 : 0; n.hov = b >= 0 && b === L.hsrc ? 1 : 0; n.pulse = 0; n.shake = 0; });
      for (let i = paths.length - 1; i >= 0; i--) if (paths[i].dying) paths.splice(i, 1);
      POOL.forEach((o) => { o.on = false; });
      for (const p of paths) {
        updatePath(p);
        if (p.cut) continue;
        for (let k = 1; k <= 3; k++) { const o = emit(p, (p.len * k) / 4); if (o) while (o.seg < p.n - 2 && p.cum[o.seg + 1] <= o.d) o.seg++; }
      }
    }
    function drawGuides(g, rankA) {
      g.save();
      g.setLineDash([2, 6]); g.lineWidth = 1;
      g.font = `500 11px "JetBrains Mono", monospace`; g.textBaseline = 'middle';
      const names = ['sources', 'singles', 'pairs', 'triples', 'full set'];
      for (let k = 0; k <= 4; k++) {
        const y = spY(L.rowY[5 - k]), a = rankA(k);
        g.globalAlpha = 0.5 * a; g.strokeStyle = 'rgba(160,180,255,0.16)';
        g.beginPath(); g.moveTo(L.small ? 24 : 92, y); g.lineTo(L.w - 12, y); g.stroke();
        g.globalAlpha = a; g.fillStyle = k ? INK3 : INK4;
        if (L.small) g.fillText(k ? `k${k}` : 'src', 4, y);
        else { g.fillText(k ? `k = ${k}` : 'sources', 20, y - 7); g.fillStyle = INK4; g.fillText(k ? `${names[k]} · ${CNT[k]}` : 'data nodes', 20, y + 8); }
      }
      g.setLineDash([]);
      if (L.sweep >= 0) {
        const y = spY(L.sweepY), x = lerp(-80, L.w + 80, ease(L.sweep));
        const gr = g.createLinearGradient(x - 160, 0, x + 20, 0);
        gr.addColorStop(0, 'rgba(255,79,216,0)'); gr.addColorStop(0.85, 'rgba(255,79,216,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0.9)');
        g.globalAlpha = 1 - L.sweep * 0.6; g.strokeStyle = gr; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(x - 160, y); g.lineTo(x + 20, y); g.stroke();
      }
      g.restore();
    }
    function edgeAlpha(lo, hi) {
      // lo ⊂ hi (masks), lo may be 0 for a source edge with hi a single
      let a = 0.2;
      const A = L.act;
      if (A && (hi & A) === hi) a = 0.42;
      if (L.hsrc >= 0 && ((hi >> L.hsrc) & 1) && (lo === 0 || ((lo >> L.hsrc) & 1))) a = Math.max(a, 0.5);
      if (!usable(hi)) a *= 0.25;
      return a;
    }
    function drawEdges(g, rankA) {
      g.save(); g.lineWidth = 1;
      for (const m of ORDER) {
        const a = AV[m];
        if (a.k === 4) continue;
        for (let b = 0; b < 4; b++) {
          if ((m >> b) & 1) continue;
          const up = AV[m | (1 << b)];
          const al = edgeAlpha(m, up.m) * Math.min(rankA(a.k), rankA(up.k));
          if (al < 0.01) continue;
          g.globalAlpha = al; g.strokeStyle = al > 0.3 ? '#f7a6ea' : 'rgba(176,190,255,1)';
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(up.x, up.y); g.stroke();
        }
      }
      g.setLineDash([2, 4]);
      for (let b = 0; b < 4; b++) {
        const n = ND[L.src[b]], a = AV[1 << b];
        g.globalAlpha = edgeAlpha(0, 1 << b) * rankA(1) * (1 - 0.6 * n.cutA);
        g.strokeStyle = COL[L.src[b]];
        g.beginPath(); g.moveTo(n.x, n.y - L.RS); g.lineTo(a.x, a.y + L.R); g.stroke();
      }
      g.restore();
    }
    function strokePartial(g, p, upto) {
      g.beginPath(); g.moveTo(p.xs[0], p.ys[0]);
      for (let i = 1; i < p.n; i++) {
        if (p.cum[i] <= upto) { g.lineTo(p.xs[i], p.ys[i]); continue; }
        const f = (upto - p.cum[i - 1]) / Math.max(1e-3, p.cum[i] - p.cum[i - 1]);
        g.lineTo(lerp(p.xs[i - 1], p.xs[i], f), lerp(p.ys[i - 1], p.ys[i], f));
        break;
      }
      g.stroke();
    }
    function drawPaths(g) {
      g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
      for (const p of paths) {
        const age = L.time - p.born - p.delay;
        const grow = reduced ? 1 : ease(age / (p.kind === 'chain' ? 0.6 : 0.7));
        if (grow <= 0) continue;
        const upto = p.len * grow, col = p.kind === 'chain' ? COL[p.color] : MAG;
        const a = p.alpha * L.intro;
        if (p.cut) { g.setLineDash([3, 5]); g.globalAlpha = 0.45 * a; g.strokeStyle = INK4; g.lineWidth = 1.4; strokePartial(g, p, upto); g.setLineDash([]); continue; }
        g.strokeStyle = col;
        g.globalAlpha = 0.09 * a; g.lineWidth = p.kind === 'chain' ? 9 : 12; strokePartial(g, p, upto);
        g.globalAlpha = 0.55 * a; g.lineWidth = p.kind === 'chain' ? 1.6 : 2.2; strokePartial(g, p, upto);
      }
      g.restore();
    }
    function drawParticles(g) {
      g.save(); g.globalCompositeOperation = 'lighter';
      for (const o of POOL) {
        if (!o.on) continue;
        const p = o.path, i = o.seg;
        const seg = Math.max(1e-3, p.cum[i + 1] - p.cum[i]);
        const f = clamp((o.d - p.cum[i]) / seg);
        const dx = (p.xs[i + 1] - p.xs[i]) / seg, dy = (p.ys[i + 1] - p.ys[i]) / seg;
        const x = p.xs[i] + (p.xs[i + 1] - p.xs[i]) * f, y = p.ys[i] + (p.ys[i + 1] - p.ys[i]) * f;
        const fade = clamp(o.d / 14) * clamp((p.len - o.d) / 10 + 0.3) * p.alpha;
        const spr = DOT[o.c] || DOT[5], sz = o.s;
        for (let k = 2; k >= 0; k--) {
          const s2 = sz * (1 - k * 0.24);
          g.globalAlpha = fade * (k ? 0.32 / k : 1);
          g.drawImage(spr, x - dx * k * 6 - s2 / 2, y - dy * k * 6 - s2 / 2, s2, s2);
        }
      }
      g.restore();
    }
    function drawAvenue(g, a, ra, t) {
      if (ra <= 0.01) return;
      const m = a.m, A = L.act, isAct = m === A, inDown = A && (m & A) === m && !isAct;
      const inUp = L.hsrc >= 0 && ((m >> L.hsrc) & 1);
      const hov = m === L.hoverAv && !isAct;
      const f = clamp(a.flipT), flip = 1 - Math.sin(f * Math.PI) * 0.6;
      const sc = ra * flip * (1 + 0.16 * Math.min(1, a.glow) + (isAct ? 0.14 : 0));
      const r = L.R * sc;
      let al = 0.62;
      if (inDown || inUp || hov) al = 0.92;
      if (isAct) al = 1;
      al *= lerp(0.25, 1, a.use) * ra;
      const x = a.x, y = a.y;
      if (isAct || a.glow > 0.05) {
        const hs = r * (isAct ? 7 : 4.5) * (1 + 0.1 * Math.sin(t * 3));
        g.globalAlpha = (isAct ? 0.55 : 0.4 * Math.min(1, a.glow)) * a.use;
        g.drawImage(HALO[isAct ? 2 : L.src[a.members[0]]], x - hs / 2, y - hs / 2, hs, hs);
      }
      g.globalAlpha = Math.max(al, 0.2 * ra);
      g.fillStyle = '#070912'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      if (a.vis > 0.02) { g.globalAlpha = a.vis * 0.85 * al; g.fillStyle = MAG; g.beginPath(); g.arc(x, y, r * 0.3, 0, TAU); g.fill(); }
      const k = a.k, gap = k > 1 ? 0.34 : 0, segA = TAU / k;
      g.lineWidth = isAct ? 3 : hov || inDown ? 2.2 : 1.7; g.lineCap = 'round';
      if (a.use < 0.5) g.setLineDash([2, 3]);
      for (let qq = 0; qq < k; qq++) {
        const node = L.src[a.members[qq]];
        g.globalAlpha = al; g.strokeStyle = a.use < 0.5 ? INK4 : COL[node];
        g.beginPath(); g.arc(x, y, r, -Math.PI / 2 + qq * segA + gap / 2, -Math.PI / 2 + (qq + 1) * segA - gap / 2); g.stroke();
      }
      g.setLineDash([]);
      if (isAct) {
        g.globalAlpha = 0.75; g.strokeStyle = MAG; g.lineWidth = 1; g.setLineDash([2, 5]); g.lineDashOffset = -t * 14;
        g.beginPath(); g.arc(x, y, r + 7, 0, TAU); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0;
      }
      // p. 4 marks: printed once / twice, or added by the automation
      if (a.p4 > 0.02 && L.T === 0) {
        const c = P4C[m];
        g.globalAlpha = a.p4 * ra;
        if (c) { g.fillStyle = MAG; for (let d = 0; d < c; d++) { g.beginPath(); g.arc(x + r + 4 + d * 6, y - r - 2, 2.2, 0, TAU); g.fill(); } }
        else if ((L.p4add >> m) & 1 || L.mode !== 'p4') { g.strokeStyle = AMB; g.lineWidth = 1.2; g.setLineDash([3, 3]); g.beginPath(); g.arc(x, y, r + 5 + (isAct ? 4 : 0), 0, TAU); g.stroke(); g.setLineDash([]); g.fillStyle = AMB; g.font = '600 11px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('+', x + r + 6, y - r - 3); }
      }
      // readout tag when sources are cut
      if (L.cut && m === readoutMask()) {
        g.globalAlpha = ra; g.font = '600 11px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
        const txt = 'READOUT IN USE', w = g.measureText(txt).width + 14, ty = y - r - 16;
        g.fillStyle = 'rgba(255,79,216,0.16)'; g.strokeStyle = MAG; g.lineWidth = 1;
        g.beginPath(); g.roundRect?.(x - w / 2, ty - 9, w, 18, 9); g.fill(); g.stroke();
        g.fillStyle = '#ffd6f6'; g.fillText(txt, x, ty + 0.5);
      }
      const lab = L.sp6 > 92 ? a.label : a.labelS;
      g.globalAlpha = al * (0.4 + 0.6 * Math.abs(1 - 2 * f)) * (isAct || hov ? 1 : 0.8);
      g.fillStyle = isAct ? INK : '#b9c0d6';
      g.font = `${isAct ? 600 : 500} ${L.small ? 11 : 11.5}px "JetBrains Mono", monospace`; g.textAlign = 'center'; g.textBaseline = 'top';
      g.fillText(lab, x, y + r + (L.small ? 5 : 7));
      g.globalAlpha = 1;
    }
    function drawSources(g, ra, t) {
      g.textAlign = 'center';
      L.src.forEach((i, b) => {
        const n = ND[i], A = L.act, inAct = A && ((A >> b) & 1), cut = n.cutA;
        const x = n.x + Math.sin(t * 50) * 4 * n.shake, y = n.y, r = L.RS * (1 + 0.12 * n.hov + 0.18 * n.pulse) * ra;
        if (inAct && cut < 0.5) { const hs = r * 6; g.globalAlpha = 0.5 * ra; g.drawImage(HALO[i], x - hs / 2, y - hs / 2, hs, hs); }
        g.globalAlpha = ra; g.fillStyle = '#060811'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        g.lineWidth = inAct ? 2.6 : 1.8; g.strokeStyle = cut > 0.5 ? INK4 : COL[i]; g.globalAlpha = ra * lerp(1, 0.75, cut);
        if (cut > 0.5) g.setLineDash([3, 3]);
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); g.setLineDash([]);
        if (cut > 0.5) {
          g.strokeStyle = '#ff5d6c'; g.lineWidth = 1.6; const c = r * 0.42;
          g.beginPath(); g.moveTo(x - c, y - c); g.lineTo(x + c, y + c); g.moveTo(x + c, y - c); g.lineTo(x - c, y + c); g.stroke();
        } else {
          const beat = reduced ? 0.6 : 0.5 + 0.5 * Math.sin(t * 4 + i * 1.3);
          g.globalAlpha = ra * (0.55 + 0.45 * beat); g.fillStyle = COL[i];
          g.beginPath(); g.arc(x, y, 2.6 + 1.4 * beat, 0, TAU); g.fill();
        }
        g.globalAlpha = ra * lerp(1, 0.45, cut); g.fillStyle = inAct ? INK : '#b9c0d6';
        g.font = `600 ${L.small ? 11 : 12}px "JetBrains Mono", monospace`; g.textBaseline = 'top';
        g.fillText(nm(i), x, y + r + 6);
      });
      g.globalAlpha = 1;
    }
    function drawTarget(g, t) {
      const n = ND[L.T], x = n.x, y = n.y, ra = reduced ? 1 : ease(L.intro / 0.45);
      if (ra <= 0) return;
      const r = L.RT * (1 + 0.1 * n.pulse) * ra;
      const hs = r * (6 + 1.2 * n.pulse) * (1 + 0.04 * Math.sin(t * 2));
      g.globalAlpha = (0.55 + 0.35 * n.pulse) * ra; g.drawImage(HALO[L.T], x - hs / 2, y - hs / 2, hs, hs);
      // ports: one per avenue
      for (const m of ORDER) {
        const a = AV[m], px = x + Math.cos(a.pa) * (L.RT + 8), py = y + Math.sin(a.pa) * (L.RT + 8);
        const lit = m === L.act ? 1 : a.vis * 0.7;
        g.globalAlpha = ra * (0.35 + 0.65 * lit) * lerp(0.3, 1, a.use);
        g.fillStyle = m === L.act ? '#ffffff' : lit > 0.1 ? MAG : INK4;
        g.beginPath(); g.arc(px, py, m === L.act ? 2.6 : 1.7, 0, TAU); g.fill();
      }
      g.globalAlpha = ra; g.fillStyle = '#070912'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      g.lineWidth = 2.6; g.strokeStyle = COL[L.T]; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
      g.globalAlpha = 0.5 * ra; g.lineWidth = 1; g.strokeStyle = MAG; g.setLineDash([3, 6]); g.lineDashOffset = reduced ? 0 : t * 10;
      g.beginPath(); g.arc(x, y, r + 16, 0, TAU); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0;
      g.globalAlpha = ra; g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `600 ${L.small ? 13 : 15}px Unbounded, "Space Grotesk", sans-serif`; g.fillText(nm(L.T), x, y + 1);
      const big = '500 11px "JetBrains Mono", monospace', sml = '500 8.5px "JetBrains Mono", monospace';
      g.textAlign = 'left'; g.fillStyle = INK3; g.font = big;
      const cw = g.measureText('TARGET · D').width; g.font = sml;
      // small canvases keep the top-left for the avenue readout: the label sits beside the target there
      const x0 = L.small ? x + r + 24 : x - (cw + g.measureText('T').width) / 2, yy = L.small ? y - 4 : y - r - 27;
      g.fillText('T', x0 + cw, yy + 4); g.font = big; g.fillText('TARGET · D', x0, yy);
      g.globalAlpha = 1;
    }
    function drawShocks(g) {
      g.save(); g.lineWidth = 1.3;
      for (const s of SHOCK) {
        if (!s.on) continue;
        g.globalAlpha = (1 - s.t) * 0.7; g.strokeStyle = COL[s.c] || INK;
        g.beginPath(); g.arc(s.x, s.y, s.r + ease(s.t) * 26, 0, TAU); g.stroke();
      }
      g.restore();
    }

    // ------------------------------------------------------------ DOM
    const tokHTML = (i, k) => `<span class="ig-nota__tok" style="--c:${COL[i]};--i:${k}">D<sub>${i + 1}</sub></span>`;
    function notaHTML(m) {
      const mem = AV[m].members.map((b) => L.src[b]);
      let k = 0;
      let h = `${tokHTML(L.T, k++)}<span class="ig-nota__arrow" style="--i:${k++}">←</span>`;
      if (mem.length === 1) return h + tokHTML(mem[0], k);
      h += `<span class="ig-nota__p" style="--i:${k++}">(</span>`;
      mem.forEach((i, q2) => { h += tokHTML(i, k++) + (q2 < mem.length - 1 ? `<span class="ig-nota__p" style="--i:${k}">, </span>` : ''); });
      return `${h}<span class="ig-nota__p" style="--i:${k}">)</span>`;
    }
    function notaText(m) {
      const mem = AV[m].members.map((b) => nm(L.src[b]));
      return `${nm(L.T)} ← ${mem.length === 1 ? mem[0] : `(${mem.join(', ')})`}`;
    }
    function renderInspector() {
      const m = L.act || L.sel, a = AV[m];
      if (!a || !a.k) return;
      const set = (k, v) => { const n = out(k); if (n) n.textContent = v; };
      set('idx', `${ORDER.indexOf(m) + 1} / 15`);
      const nota = out('nota');
      if (nota) nota.innerHTML = notaHTML(m);
      set('size', a.k); set('rank', `${a.j + 1} of ${CNT[a.k]}`); set('contains', (1 << a.k) - 1);
      set('w', a.k);
      set('sub', `(${a.members.map((b) => `'${nm(L.src[b])}'`).join(', ')}${a.k === 1 ? ',' : ''})`);
      if (codePre) {
        codeLines[0]?.classList.toggle('is-w', a.k !== L.lastK);
        codePre.dataset.tick = codePre.dataset.tick === 'a' ? 'b' : 'a';
        L.lastK = a.k;
      }
      const st = out('state');
      let cls = 'is-p4', txt, short;
      if (m & L.cut) { const need = a.members.filter((b) => (L.cut >> b) & 1).map((b) => nm(L.src[b])).join(', '); cls = 'is-cut'; txt = `Needs ${need} — cut`; short = `needs ${need} · cut`; }
      else if (L.cut && m === readoutMask()) { cls = 'is-readout'; txt = 'Readout in use for the remaining sources'; short = 'readout in use'; }
      else if (L.T !== 0) { cls = 'is-na'; txt = 'The p. 4 list is written for D1 as target'; short = 'p. 4 lists D1 only'; }
      else if (P4C[m] === 2) { cls = 'is-dup'; txt = 'Printed twice on p. 4 · entries 11 and 12'; short = 'p. 4 · printed twice'; }
      else if (P4C[m] === 1) { txt = `Printed on p. 4 · entry ${P4I[m] + 1} of 13`; short = `p. 4 · entry ${P4I[m] + 1} of 13`; }
      else { cls = 'is-add'; txt = 'Not written on p. 4 · the automation adds it'; short = 'not on p. 4 · added'; }
      if (st) { st.className = `ig-state t-micro ${cls}`; st.lastElementChild.textContent = txt; }
      if (nowEl) nowEl.innerHTML = notaHTML(m);
      if (nowSt) { nowSt.className = `ig-now__st t-micro ${cls}`; nowSt.textContent = short; }
      lis.forEach((li, k) => li.classList.toggle('is-hit', L.T === 0 && P4M[k] === m));
      renderStrip();
    }
    function renderHud() {
      const nUse = (1 << (4 - popc(L.cut))) - 1;
      if (hudVisited) hudVisited.textContent = `${popc(L.visited)} / ${nUse}`;
      if (hudUsable) hudUsable.textContent = String(nUse);
      if (sigEl) sigEl.textContent = L.cut ? `${4 - popc(L.cut)} of 4 sources · ${nUse} usable avenues` : '4 sources · 15 avenues';
      const acc = out('access');
      if (acc) acc.textContent = `${4 - popc(L.cut)} / 4`;
    }
    function renderTargetDOM() { targetBtns.forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.target === L.T))); }
    const accessBtns = [0, 1, 2, 3].map((b) => {
      const btn = el('button', { type: 'button', class: 'ig-chip' });
      on(btn, 'click', () => toggleCut(b));
      accessWrap?.append(btn);
      return btn;
    });
    function renderAccessDOM() {
      L.src.forEach((i, b) => {
        const btn = accessBtns[b], has = !((L.cut >> b) & 1);
        if (btn.dataset.node !== String(i)) { btn.dataset.node = String(i); btn.style.setProperty('--c', COL[i]); btn.innerHTML = `<i aria-hidden="true"></i>D<sub>${i + 1}</sub>`; }
        btn.setAttribute('aria-pressed', String(has));
        btn.setAttribute('aria-label', `${nm(i)} ${has ? 'has access; cut it' : 'is cut; restore it'}`);
      });
      renderHud();
    }
    function renderAutoDOM() {
      if (!autoBtn) return;
      autoBtn.setAttribute('aria-pressed', String(L.auto));
      if (reduced) autoBtn.lastChild.textContent = 'Step the loop';
    }
    function renderStrip() {
      if (!stripEl) return;
      if (!stripEl.children.length) for (let k = 0; k < 16; k++) stripEl.append(el('li', { class: k >= 13 ? 'is-add' : k === 11 ? 'is-dup' : '' }));
      const kids = stripEl.children, A = L.act || L.sel;
      for (let k = 0; k < 16; k++) {
        const m = k < 13 ? P4M[k] : MISSING[k - 13];
        kids[k].classList.toggle('is-on', L.mode === 'p4' && k === L.p4step);
        kids[k].classList.toggle('is-done', L.p4step >= 0 && k < L.p4step);
        kids[k].classList.toggle('is-hit', L.T === 0 && m === A && L.mode !== 'p4');
      }
      if (stripK) stripK.classList.toggle('is-lit', L.p4step >= 16);
    }

    // ------------------------------------------------------------ scroll choreography + boot
    stage = createStage(stageEl, { canvas, draw, onResize: layout, onPointer });
    const triggers = [];
    if (!reduced && ST) {
      triggers.push(ST.create({ trigger: stageEl, start: 'top bottom', end: 'center center', onUpdate: (self) => { L.spreadT = 0.84 + 0.16 * self.progress; } }));
      L.spreadT = 0.84;
    }
    const ios = [];
    // HUD intro: the avenue count 2^(n−1) − 1 runs from the five-node star up to the 32 data-nodes of p. 4
    const bigN = q('[data-ig-n]'), bigV = q('[data-ig-big]');
    let bigRaf = 0;
    const tickBig = () => {
      if (!bigN || !bigV) return;
      const t0 = performance.now(), DUR = 2600;
      const frame = (now) => {
        const u = clamp((now - t0) / DUR), n = Math.round(5 + 27 * u * u * u);
        bigN.textContent = String(n); bigV.textContent = (2 ** (n - 1) - 1).toLocaleString('en-US');
        bigRaf = u < 1 ? requestAnimationFrame(frame) : 0;
      };
      bigRaf = requestAnimationFrame(frame);
    };
    listeners.push(() => cancelAnimationFrame(bigRaf));
    const ioStage = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting) && landing(stageEl)) { L.started = true; ioStage.disconnect(); tickBig(); } }, { threshold: 0.3 });
    if (!reduced) ioStage.observe(stageEl);
    ios.push(ioStage);
    if (excerpt && !reduced) {
      const ioEx = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { excerpt.classList.add('is-scan'); ioEx.disconnect(); } }, { threshold: 0.5 });
      ioEx.observe(excerpt); ios.push(ioEx);
    }

    relabel(); renderTargetDOM(); renderAccessDOM(); renderAutoDOM(); renderStrip();
    setSel(15, true);
    renderHud();
    Object.defineProperty(section, '__integration', {
      configurable: true,
      value: { state: () => ({ T: L.T, sel: L.sel, act: L.act, cut: L.cut, mode: L.mode, auto: L.auto, visited: popc(L.visited) }), avenues: () => ORDER.map((m) => ({ m, x: AV[m].x, y: AV[m].y })), sources: () => L.src.map((i) => ({ i, x: ND[i].x, y: ND[i].y })) },
    });
    return {
      destroy() {
        stage.destroy(); triggers.forEach((tr) => tr.kill()); ios.forEach((o) => o.disconnect());
        while (timers.length) clearTimeout(timers.pop());
        listeners.forEach((f) => f());
      },
    };
  }

  // ================================================================ the four routes
  function setupRoutes() {
    const stageEl = q('.ig-rstage'), canvas = q('.ig-rstage canvas');
    if (!stageEl || !canvas) return null;
    const rows = $$('.ig-route', section), fuseRows = $$('.ig-fuse__row', section);
    const hud = (k) => q(`[data-r="${k}"]`);
    const fuseN = q('[data-ig-fuse-n]'), ciEl = q('[data-ig-ci]'), sideEl = q('.ig-routes__side'), rhudEl = q('.ig-rhud');
    const R = { mode: 'all', seed: 131, hl: 0, scene: 0, sceneT: 2.2, avail: 3, w: 1, h: 1, small: false, flash: 0, bank: 0, r: 16 };
    const ROUTES = [[0, 4], [1, 4], [0, 1, 4], [1, 0, 4]];
    const RSRC = [0, 1, 0, 1];
    const NP = Array.from({ length: 5 }, () => ({ x: 0, y: 0 }));
    const RP = ROUTES.map(() => ({ xs: new Float32Array(40), ys: new Float32Array(40), cum: new Float32Array(40), n: 0, len: 1 }));
    const EDGES = [];
    for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) if (a !== b) EDGES.push({ a, b, cx: 0, cy: 0 });
    const BANK = [{ m: 3, x: 0, y: 0 }, { m: 1, x: 0, y: 0 }, { m: 2, x: 0, y: 0 }];
    const PK = Array.from({ length: 60 }, () => ({ on: false, r: 0, d: 0, v: 0 }));
    const rnd = rng(179);
    const vals = new Map();
    let stage = null;

    function ctrl(a, b) {
      const A = NP[a], B = NP[b], mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, dx = B.x - A.x, dy = B.y - A.y, bend = 0.13;
      return [mx - dy * bend, my + dx * bend];
    }
    function layout(s) {
      R.w = s.w; R.h = s.h; R.small = s.w < 560;
      R.r = R.small ? 14 : 18;
      const bankW = R.small ? 80 : 176;
      // the NO ACCESS labels under D3 and D4 clear the HUD, which wraps to three lines on phones
      const top = R.small ? 68 : 54, bot = Math.max(R.small ? 78 : 62, (rhudEl ? rhudEl.offsetHeight : 0) + R.r + 26);
      const rad = Math.max(60, Math.min((s.w - bankW - 40) / 1.95, (s.h - top - bot) / 1.86));
      const cx = bankW + (s.w - bankW) / 2, cy = top + rad + ((s.h - top - bot) - 1.809 * rad) / 2;
      const ang = [-90, -18, 54, 126, 198];
      ang.forEach((d, i) => { NP[i].x = cx + rad * Math.cos((d * Math.PI) / 180); NP[i].y = cy + rad * Math.sin((d * Math.PI) / 180); });
      for (const e of EDGES) [e.cx, e.cy] = ctrl(e.a, e.b);
      const d5 = NP[4], bx = d5.x - (R.small ? 54 : 118), by = d5.y + (R.small ? 74 : 8), sp = R.small ? 19 : 30;
      BANK[0].x = bx; BANK[0].y = by - sp; BANK[1].x = bx - sp; BANK[1].y = by + sp * 0.75; BANK[2].x = bx + sp; BANK[2].y = by + sp * 0.75;
      ROUTES.forEach((rt, r) => {
        const P = RP[r], off = r >= 2 ? 2.6 : -2.6;
        let n = 0;
        for (let h = 0; h < rt.length - 1; h++) {
          const A = NP[rt[h]], B = NP[rt[h + 1]], [qx, qy] = ctrl(rt[h], rt[h + 1]);
          for (let k = h ? 1 : 0; k <= 16; k++) {
            const t = k / 16, u = 1 - t;
            const x = u * u * A.x + 2 * u * t * qx + t * t * B.x, y = u * u * A.y + 2 * u * t * qy + t * t * B.y;
            const tx = 2 * u * (qx - A.x) + 2 * t * (B.x - qx), ty = 2 * u * (qy - A.y) + 2 * t * (B.y - qy), tl = Math.hypot(tx, ty) || 1;
            P.xs[n] = x - (ty / tl) * off; P.ys[n] = y + (tx / tl) * off; n++;
          }
        }
        P.n = n; P.cum[0] = 0;
        for (let k = 1; k < n; k++) P.cum[k] = P.cum[k - 1] + Math.hypot(P.xs[k] - P.xs[k - 1], P.ys[k] - P.ys[k - 1]);
        P.len = P.cum[n - 1];
      });
      if (reduced) staticScene();
    }
    const XY = [0, 0];
    function at(r, d) {
      const P = RP[r];
      let i = 0;
      while (i < P.n - 2 && P.cum[i + 1] < d) i++;
      const f = clamp((d - P.cum[i]) / Math.max(1e-3, P.cum[i + 1] - P.cum[i]));
      XY[0] = P.xs[i] + (P.xs[i + 1] - P.xs[i]) * f; XY[1] = P.ys[i] + (P.ys[i + 1] - P.ys[i]) * f;
      return XY;
    }
    function launch(r, d0, v) { const o = PK.find((x) => !x.on); if (o) Object.assign(o, { on: true, r, d: d0, v }); }
    function newScene() {
      R.scene++;
      let avail = 3;
      if (R.mode === 'missing' && rnd() < FUSION[R.seed].one / 480) avail = rnd() < 0.5 ? 1 : 2;
      R.avail = avail;
      const v = R.small ? 120 : 160;
      for (let r = 0; r < 4; r++) if ((avail >> RSRC[r]) & 1) for (let k = 0; k < 3; k++) launch(r, -k * 13, v);
      renderHud();
    }
    function staticScene() {
      PK.forEach((o) => { o.on = false; });
      R.avail = R.mode === 'missing' ? 1 : 3;
      for (let r = 0; r < 4; r++) if ((R.avail >> RSRC[r]) & 1) for (let k = 1; k <= 3; k++) launch(r, (RP[r].len * k) / 4, 0);
      renderHud();
    }
    const subsetName = (m) => (m === 3 ? '{1,2}' : m === 1 ? '{1}' : '{2}');
    function renderHud() {
      const set = (k, v) => { const n = hud(k); if (n) n.textContent = v; };
      set('scene', reduced ? '—' : String(R.scene));
      set('seen', R.avail === 3 ? 'D1, D2' : R.avail === 1 ? 'D1 only' : 'D2 only');
      set('readout', `B̂${subsetName(R.avail)}`);
      set('one', R.mode === 'all' ? '0 / 480' : `${FUSION[R.seed].one} / 480`);
    }
    function tweenText(node, to, dec) {
      if (!node) return;
      const from = vals.has(node) ? vals.get(node) : to;
      vals.set(node, to);
      if (reduced || from === to) { node.textContent = to.toFixed(dec); return; }
      const t0 = performance.now(), dur = 650;
      const tick = (now) => { const f = ease((now - t0) / dur); node.textContent = lerp(from, to, f).toFixed(dec); if (f < 1) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }
    function renderBars() {
      const F = FUSION[R.seed], v = R.mode === 'all' ? F.all : F.missing;
      fuseRows.forEach((row, k) => { row.style.setProperty('--v', (v[k] / 0.15).toFixed(4)); tweenText($('[data-v]', row), v[k], 4); });
      const main = fuseRows[0];
      if (main) { main.style.setProperty('--lo', (v[4] / 0.15).toFixed(4)); main.style.setProperty('--hi', (v[5] / 0.15).toFixed(4)); }
      if (ciEl) ciEl.textContent = `${v[4].toFixed(4)}–${v[5].toFixed(4)}`;
      if (fuseN) fuseN.textContent = `480 scenes · ${R.mode === 'all' ? 'both seen' : 'withheld at random'}`;
      rows.forEach((row, r) => { row.style.setProperty('--v', (F.routes[r] / MSE_MAX).toFixed(4)); tweenText($('[data-v]', row), F.routes[r], 6); });
      stageEl.classList.toggle('is-missing', R.mode === 'missing');
    }
    const visSeg = q('[data-ig-vis]'), seedSeg = q('[data-ig-seed]');
    if (visSeg) bindSeg(visSeg, (v) => { R.mode = v === 'missing' ? 'missing' : 'all'; R.sceneT = 99; renderBars(); if (reduced) staticScene(); renderHud(); stage.invalidate(); });
    if (seedSeg) bindSeg(seedSeg, (v) => { R.seed = v === '179' ? 179 : 131; renderBars(); renderHud(); stage.invalidate(); });
    const hlOf = (k) => (k === 0 ? 15 : k === 1 ? 1 : 3);
    const listen = [];
    const bindHl = (node, mask) => {
      // touch fires pointerleave right after a tap: keep the trace until the row loses focus
      const onIn = () => { R.hl = mask; stage.invalidate(); }, onOut = (e) => { if (e?.pointerType === 'touch') return; if (R.hl === mask) R.hl = 0; stage.invalidate(); };
      ['pointerenter', 'focus'].forEach((ev) => node.addEventListener(ev, onIn));
      ['pointerleave', 'blur'].forEach((ev) => node.addEventListener(ev, onOut));
      listen.push(() => { ['pointerenter', 'focus'].forEach((ev) => node.removeEventListener(ev, onIn)); ['pointerleave', 'blur'].forEach((ev) => node.removeEventListener(ev, onOut)); });
    };
    rows.forEach((row) => bindHl(row, 1 << +row.dataset.route));
    fuseRows.forEach((row) => bindHl(row, hlOf(+row.dataset.k)));
    let ioSide = null;
    if (sideEl) {
      if (reduced) sideEl.classList.add('is-in');
      else { ioSide = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { sideEl.classList.add('is-in'); ioSide.disconnect(); } }, { threshold: 0, rootMargin: '0px 0px -12% 0px' }); ioSide.observe(sideEl); }
    }

    function step(dt) {
      R.sceneT += dt;
      if (R.sceneT >= 2.7) { R.sceneT = 0; newScene(); }
      R.flash = Math.max(0, R.flash - dt * 2.2); R.bank = Math.max(0, R.bank - dt * 1.6);
      for (const o of PK) {
        if (!o.on) continue;
        o.d += o.v * dt;
        if (o.d >= RP[o.r].len) { o.on = false; R.flash = 1; R.bank = 1; }
      }
    }
    function draw(g, t, dt, s) {
      if (!s.visible) return; // off screen: drawn by its first frame on screen
      if (!reduced) step(dt);
      g.clearRect(0, 0, s.w, s.h);
      const routeOn = (r) => ((R.avail >> RSRC[r]) & 1) === 1;
      const dimR = (r) => (R.hl && !((R.hl >> r) & 1) ? 0.18 : 1);
      // the twenty interlinks of the complete graph
      g.save(); g.lineWidth = 1;
      for (const e of EDGES) {
        const used = (e.a === 0 && e.b === 4) || (e.a === 1 && e.b === 4) || (e.a === 0 && e.b === 1) || (e.a === 1 && e.b === 0);
        g.globalAlpha = used ? 0.3 : 0.17; g.strokeStyle = used ? '#c7cdf0' : '#8f9bd0';
        const A = NP[e.a], B = NP[e.b];
        g.beginPath(); g.moveTo(A.x, A.y); g.quadraticCurveTo(e.cx, e.cy, B.x, B.y); g.stroke();
      }
      g.restore();
      // route lanes
      g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
      for (let r = 0; r < 4; r++) {
        const P = RP[r], live = routeOn(r), a = dimR(r) * (live ? 1 : 0.3);
        g.strokeStyle = COL[RSRC[r]];
        if (!live) g.setLineDash([3, 5]);
        for (const [w, al] of LANES) {
          g.globalAlpha = al * a; g.lineWidth = w;
          g.beginPath(); g.moveTo(P.xs[0], P.ys[0]);
          for (let k = 1; k < P.n; k++) g.lineTo(P.xs[k], P.ys[k]);
          g.stroke();
        }
        g.setLineDash([]);
        // arrow head at the target end
        const n = P.n, x = P.xs[n - 1], y = P.ys[n - 1], ang = Math.atan2(y - P.ys[n - 5], x - P.xs[n - 5]);
        const hx = x - Math.cos(ang) * (R.r + 3), hy = y - Math.sin(ang) * (R.r + 3);
        g.globalAlpha = 0.8 * a; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(hx - 7 * Math.cos(ang - 0.45), hy - 7 * Math.sin(ang - 0.45)); g.lineTo(hx, hy); g.lineTo(hx - 7 * Math.cos(ang + 0.45), hy - 7 * Math.sin(ang + 0.45)); g.stroke();
      }
      g.restore();
      // packets
      g.save(); g.globalCompositeOperation = 'lighter';
      for (const o of PK) {
        if (!o.on || o.d < 0) continue;
        const xy = at(o.r, o.d), x = xy[0], y = xy[1], sz = R.small ? 12 : 15;
        g.globalAlpha = dimR(o.r) * clamp(o.d / 12);
        g.drawImage(DOT[RSRC[o.r]], x - sz / 2, y - sz / 2, sz, sz);
      }
      g.restore();
      // readout bank: the subset lattice of two sources, one readout per non-empty subset
      const d5 = NP[4], act = BANK.find((b) => b.m === R.avail);
      g.save();
      g.lineWidth = 1; g.strokeStyle = '#8f9bd0'; g.globalAlpha = 0.35;
      g.beginPath(); g.moveTo(BANK[1].x, BANK[1].y); g.lineTo(BANK[0].x, BANK[0].y); g.lineTo(BANK[2].x, BANK[2].y); g.stroke();
      if (act) {
        g.globalAlpha = 0.35 + 0.5 * R.bank; g.strokeStyle = MAG; g.lineWidth = 1.2; g.setLineDash([3, 4]); g.lineDashOffset = reduced ? 0 : -t * 20;
        g.beginPath(); g.moveTo(act.x, act.y); g.lineTo(d5.x - R.r, d5.y); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0;
      }
      const br = R.small ? 9 : 12.5;
      for (const b of BANK) {
        const on = b === act, k = b.m === 3 ? 2 : 1;
        if (on) { const hs = br * (7 + 3 * R.bank); g.globalAlpha = 0.6; g.drawImage(HALO[2], b.x - hs / 2, b.y - hs / 2, hs, hs); }
        g.globalAlpha = 1; g.fillStyle = '#070912'; g.beginPath(); g.arc(b.x, b.y, br, 0, TAU); g.fill();
        g.lineWidth = on ? 2.6 : 1.5;
        const mem = b.m === 3 ? [0, 1] : [b.m - 1];
        for (let qq = 0; qq < k; qq++) {
          g.globalAlpha = on ? 1 : 0.45; g.strokeStyle = COL[mem[qq]];
          const gap = k > 1 ? 0.4 : 0, sa = TAU / k;
          g.beginPath(); g.arc(b.x, b.y, br, -Math.PI / 2 + qq * sa + gap / 2, -Math.PI / 2 + (qq + 1) * sa - gap / 2); g.stroke();
        }
        g.globalAlpha = on ? 1 : 0.55; g.fillStyle = on ? INK : INK3; g.textAlign = 'center'; g.textBaseline = 'top';
        g.font = '600 11px "JetBrains Mono", monospace';
        g.fillText(subsetName(b.m), b.x, b.y + br + 4);
      }
      g.globalAlpha = 0.9; g.fillStyle = INK3; g.textBaseline = 'bottom';
      g.font = '500 11px "JetBrains Mono", monospace';
      g.fillText('READOUTS B̂S', BANK[0].x, BANK[0].y - br - 7);
      g.restore();
      // data nodes
      g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < 5; i++) {
        const P = NP[i], src = i < 2, tgt = i === 4, withheld = src && !((R.avail >> i) & 1);
        const r = R.r * (tgt ? 1.12 + 0.12 * R.flash : 1);
        if (tgt || (src && !withheld)) { const hs = r * (tgt ? 6 + 2 * R.flash : 4.6); g.globalAlpha = tgt ? 0.5 + 0.3 * R.flash : 0.45; g.drawImage(HALO[i], P.x - hs / 2, P.y - hs / 2, hs, hs); }
        g.globalAlpha = 1; g.fillStyle = '#070912'; g.beginPath(); g.arc(P.x, P.y, r, 0, TAU); g.fill();
        g.lineWidth = src || tgt ? 2.2 : 1.2; g.strokeStyle = withheld ? INK4 : src || tgt ? COL[i] : '#39405a';
        if (withheld) g.setLineDash([3, 3]);
        g.beginPath(); g.arc(P.x, P.y, r, 0, TAU); g.stroke(); g.setLineDash([]);
        g.fillStyle = src || tgt ? (withheld ? INK3 : INK) : INK4;
        g.font = `600 ${R.small ? 11 : 12}px "JetBrains Mono", monospace`;
        g.fillText(`D${i + 1}`, P.x, P.y + 0.5);
        g.font = '500 11px "JetBrains Mono", monospace';
        if (tgt) { g.fillStyle = AMB; g.fillText('TARGET', P.x, P.y - r - 12); }
        if (withheld) { g.fillStyle = INK3; g.fillText('WITHHELD', P.x, P.y - r - 12); g.fillStyle = INK4; g.fillText(i === 1 ? 'D1 → D2 → D5 still runs' : 'D2 → D1 → D5 still runs', P.x, P.y + r + 13); }
        if (!src && !tgt) { g.fillStyle = INK4; g.globalAlpha = 0.9; g.fillText('NO ACCESS', P.x, P.y + r + 13); g.globalAlpha = 1; }
      }
      g.restore();
    }

    stage = createStage(stageEl, { canvas, draw, onResize: layout });
    renderBars(); renderHud();
    if (reduced) staticScene();
    return {
      destroy() { stage.destroy(); ioSide?.disconnect(); listen.forEach((f) => f()); },
    };
  }

  // ================================================================ 36 paired tests
  function setupWall() {
    const table = q('[data-ig-wall]'), tb = table && $('tbody', table), count = q('[data-ig-wins]');
    if (!table || !tb) return null;
    const max = Math.max(...WALL.flat().map((c) => c[0]));
    let idx = 0;
    FITS.forEach((f, r) => {
      const tr = el('tr');
      tr.append(el('th', { scope: 'row', html: `<b>${f.n}</b><span><span class="ig-tbl__nodes">nodes · </span>seed ${f.seed}</span><em>${(1 << f.k) - 1} readouts · ${f.q}</em>` }));
      WALL[r].forEach(([d, lo, hi], c) => {
        const cond = c < 3 ? 'both sources seen' : 'sources withheld';
        const label = `${f.n} nodes, seed ${f.seed}, ${cond}, against ${CTRL[c % 3]}: mean MSE reduction ${(d / 1000).toFixed(6)}, 95% interval ${(lo / 1000).toFixed(6)} to ${(hi / 1000).toFixed(6)}; Holm p = 0.0030; won`;
        const btn = el('button', { type: 'button', class: 'ig-cell', 'data-cursor': 'none', 'aria-label': label, style: `--v:${(d / max).toFixed(3)};--d:${(idx++ * 0.028).toFixed(3)}s` }, [el('i', { 'aria-hidden': 'true' })]);
        const show = () => {
          const rc = btn.getBoundingClientRect();
          tip.show(rc.left + rc.width / 2, rc.top, `<b>${f.n} nodes · seed ${f.seed}</b><br>${cond}<br>vs ${CTRL[c % 3]}<br><i>d̂</i> = ${d.toFixed(3)} × 10<sup>−3</sup><br>95% ${lo.toFixed(3)}–${hi.toFixed(3)} × 10<sup>−3</sup><br>Holm <i>p</i> = 0.0030 · 480 scenes`, 'top');
        };
        btn.addEventListener('pointerenter', show); btn.addEventListener('focus', show);
        btn.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') tip.hide(); }); btn.addEventListener('blur', () => tip.hide());
        tr.append(el('td', {}, [btn]));
      });
      tb.append(tr);
    });
    let io = null;
    const reveal = () => { table.classList.add('is-on'); if (count) countTo(count, 36, { duration: 1.4 }); };
    if (reduced) table.classList.add('is-on');
    else { io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting) && landing(table)) { reveal(); io.disconnect(); } }, { threshold: 0, rootMargin: '0px 0px -18% 0px' }); io.observe(table); }
    return { destroy() { io?.disconnect(); } };
  }
}
