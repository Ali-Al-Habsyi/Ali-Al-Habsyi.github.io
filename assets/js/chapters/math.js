// Chapter 10 — Finite linear systems · the proposal's "First (and quick) technicality check".
//
// Phase-portrait lab (centrepiece): x′ = Ax for four 2×2 systems — y″ = y (case Two),
// the Jordan block λI + N (case Three, with a λ slider), the Fibonacci matrix (case Four)
// and, for contrast, y″ = −y. Particles are carried by the exact propagator e^{hA} every
// frame (their tails are the orbit they just travelled); real eigenvector directions glow
// as axes whose dashes run with the flow; the orbit e^{tA}x₀ is traced for t ∈ [−2, 2]
// with the 81 check times as beads; the columns of e^{tA} bend the unit square; and the
// live matrix is typeset with KaTeX at runtime. Switching systems morphs A entry by entry,
// so the portrait passes continuously from one flow to the next.
// Secondary: the d×d Jordan propagator (a series that stops after d terms) and the pinned
// Fibonacci powers (golden spiral, F(n+1)/F(n) → ϕ).
// All matrices are exact closed forms in float64; a scaling-and-squaring Taylor series
// recomputes each one in the browser as an independent check.

import { createStage } from '../core/stage.js';
import { seen } from './_offscreen.js';
import { clamp, lerp, damp, TAU, rng, bindRange, bindSeg, paintRange, el, $, $$, isSmall } from '../core/utils.js';

const PHI = (1 + Math.sqrt(5)) / 2;
const PSI = (1 - Math.sqrt(5)) / 2;
const EPS = 2 ** -52;
const T_MAX = 2; // the Cycle 24 grid: 81 times on [−2, 2]
const AMBER = '#ffb547', LIME = '#c3ff4a';
const CYAN = [77, 243, 255], VIOLET = [140, 107, 255], MAGENTA = [255, 79, 216];
const MONO = '"JetBrains Mono", "Noto Sans Math", ui-monospace, monospace';

// Creation-CCycleI-24-PRIME · results/proposal-linear-flow.json:
// max |closed form − torch.linalg.matrix_exp| over 81 times on [−2, 2], float64.
const JCHECK = {
  '2|-0.7': 3.9968028886505635e-15, '2|0': 2.220446049250313e-16, '2|0.7': 3.9968028886505635e-15,
  '5|-0.7': 3.9968028886505635e-15, '5|0': 4.440892098500626e-16, '5|0.7': 3.9968028886505635e-15,
  '12|-0.7': 3.9968028886505635e-15, '12|0': 4.440892098500626e-16, '12|0.7': 3.9968028886505635e-15,
};

// ---------------------------------------------------------------- helpers
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;
const mixRGB = (a, b, t) => [0, 1, 2].map((i) => Math.round(lerp(a[i], b[i], t)));
const rgbA = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
/** cyan → violet → magenta for t in [0, 1] */
const sig = (t) => (t < 0.5 ? mixRGB(CYAN, VIOLET, t * 2) : mixRGB(VIOLET, MAGENTA, t * 2 - 1));
/** eigen-direction colour: contracting cyan, neutral violet, stretching magenta */
const lamRGB = (l) => mixRGB(VIOLET, l >= 0 ? MAGENTA : CYAN, clamp(Math.abs(l) / 0.6));
const minus = (s) => s.replace(/-/g, '−');
/** fixed decimals without "-0.00" (TeX keeps the ASCII minus) */
const tn = (v, d = 3) => (Math.abs(v) < 0.5 * 10 ** -d ? (0).toFixed(d) : v.toFixed(d));
const dn = (v, d = 2) => minus(tn(v, d));
function sciHTML(v) {
  if (!Number.isFinite(v)) return '–';
  if (v === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(v)));
  const m = v / 10 ** e;
  return `${minus(m.toFixed(1))}×10<sup>${e < 0 ? '−' : ''}${Math.abs(e)}</sup>`;
}
const epsHTML = (v) => { const k = v / EPS; return `${sciHTML(v)} · ${k > 0 && k < 0.995 ? k.toFixed(2) : Math.round(k)} <i class="mx-var">ε</i>`; };

// ---------------------------------------------------------------- linear algebra
/** e^{tA} for a 2×2 matrix A = [a b; c d] (row-major), closed form by Cayley–Hamilton:
 *  e^{tA} = e^{τt}(C·I + S·(A − τI)), τ = tr A / 2, δ² = ((a−d)/2)² + bc,
 *  C = cosh δt, S = sinh(δt)/δ (cos/sin for δ² < 0, series near δ² = 0). */
function expm2(A, t, out) {
  const a = A[0], b = A[1], c = A[2], d = A[3];
  const tau = (a + d) / 2;
  const z = (((a - d) / 2) ** 2 + b * c) * t * t;
  let C, S;
  if (Math.abs(z) < 1e-8) { C = 1 + z / 2 + (z * z) / 24; S = t * (1 + z / 6 + (z * z) / 120); }
  else if (z > 0) { const r = Math.sqrt(z); C = Math.cosh(r); S = (t * Math.sinh(r)) / r; }
  else { const r = Math.sqrt(-z); C = Math.cos(r); S = (t * Math.sin(r)) / r; }
  const e = Math.exp(tau * t);
  out[0] = e * (C + S * (a - tau)); out[1] = e * S * b;
  out[2] = e * S * c; out[3] = e * (C + S * (d - tau));
  return out;
}
function matmul(X, Y, n, out = new Float64Array(n * n)) {
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let k = 0; k < n; k++) s += X[i * n + k] * Y[k * n + j];
      out[i * n + j] = s;
    }
  }
  return out;
}
/** e^{tM} for an n×n matrix by scaling and squaring a Taylor series — the browser's own
 *  reference, independent of every closed form on this page. */
function expmSeries(M, n, t) {
  let norm = 0;
  for (let j = 0; j < n; j++) { let col = 0; for (let i = 0; i < n; i++) col += Math.abs(M[i * n + j] * t); norm = Math.max(norm, col); }
  const sq = norm > 0.5 ? Math.ceil(Math.log2(norm / 0.5)) : 0;
  const scale = t / 2 ** sq;
  const B = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) B[i] = M[i] * scale;
  let R = new Float64Array(n * n), T = new Float64Array(n * n);
  for (let i = 0; i < n; i++) { R[i * n + i] = 1; T[i * n + i] = 1; }
  for (let k = 1; k <= 30; k++) {
    T = matmul(T, B, n);
    let big = 0;
    for (let i = 0; i < n * n; i++) { T[i] /= k; R[i] += T[i]; big = Math.max(big, Math.abs(T[i])); }
    if (big < 1e-20) break;
  }
  for (let i = 0; i < sq; i++) R = matmul(R, R, n);
  return R;
}
/** Real eigen-structure of a 2×2 matrix (unit eigenvectors); complex flag otherwise. */
function eigen(A, out) {
  const a = A[0], b = A[1], c = A[2], d = A[3];
  const tau = (a + d) / 2, q = ((a - d) / 2) ** 2 + b * c;
  out.q = q; out.tau = tau;
  if (q < -1e-12) { out.complex = true; out.im = Math.sqrt(-q); return out; }
  out.complex = false;
  const r = Math.sqrt(Math.max(0, q));
  out.l1 = tau + r; out.l2 = tau - r; out.repeated = r < 1e-6;
  const vec = (l, v) => {
    let x = b, y = l - a;
    if (Math.abs(x) + Math.abs(y) < 1e-9) { x = l - d; y = c; }
    if (Math.abs(x) + Math.abs(y) < 1e-9) { x = 1; y = 0; }
    const h = Math.hypot(x, y); v[0] = x / h; v[1] = y / h;
  };
  vec(out.l1, out.v1); vec(out.l2, out.v2);
  return out;
}

// spectral projectors of the Fibonacci transition, as in src/creation_prime/linear_flow.py
const PH = [(1 - PSI) / (PHI - PSI), 1 / (PHI - PSI), 1 / (PHI - PSI), -PSI / (PHI - PSI)];
const PL = [1 - PH[0], -PH[1], -PH[2], 1 - PH[3]];

const SYSTEMS = {
  hyp: {
    sub: 'Two · <i class="mx-var">y″ = y</i> · <span title="FINAL_PROPOSAL__PRIME_FILE_.pdf">FP · p.&nbsp;10</span>', label: 'y″ = y, the saddle of case Two', axes: [['y', ''], ['y′', '']],
    A: () => [0, 1, 1, 0],
    closed(t, o) { const c = Math.cosh(t), s = Math.sinh(t); o[0] = c; o[1] = s; o[2] = s; o[3] = c; return o; },
    texA: () => 'A=\\begin{pmatrix}0&1\\\\1&0\\end{pmatrix}',
    texS: 'e^{tA}=\\begin{pmatrix}\\cosh t&\\sinh t\\\\ \\sinh t&\\cosh t\\end{pmatrix}',
    plainS: 'e^{tA} = [cosh t, sinh t; sinh t, cosh t]',
  },
  jordan: {
    sub: 'Three · <i class="mx-var">λI + N</i> · <span title="FINAL_PROPOSAL__PRIME_FILE_.pdf">FP · pp.&nbsp;10–12</span>', label: 'the Jordan block λI + N, a shear', axes: [['x', '1'], ['x', '2']],
    A: (l) => [l, 1, 0, l],
    closed(t, o, l) { const e = Math.exp(l * t); o[0] = e; o[1] = e * t; o[2] = 0; o[3] = e; return o; },
    texA: (l) => `A=\\lambda I+N=\\begin{pmatrix}${tn(l, 2)}&1\\\\0&${tn(l, 2)}\\end{pmatrix}`,
    texS: 'e^{tA}=e^{\\lambda t}\\begin{pmatrix}1&t\\\\0&1\\end{pmatrix}',
    plainS: 'e^{tA} = e^{λt} [1, t; 0, 1]',
  },
  fib: {
    sub: 'Four · Fibonacci matrix · <span title="FINAL_PROPOSAL__PRIME_FILE_.pdf">FP · p.&nbsp;10</span>', label: 'the Fibonacci matrix, a golden saddle', axes: [['x', '1'], ['x', '2']],
    A: () => [1, 1, 1, 0],
    closed(t, o) { const a = Math.exp(PHI * t), b = Math.exp(PSI * t); for (let i = 0; i < 4; i++) o[i] = a * PH[i] + b * PL[i]; return o; },
    texA: () => 'A=\\begin{pmatrix}1&1\\\\1&0\\end{pmatrix}',
    texS: 'e^{tA}=e^{\\phi t}P_+ + e^{\\psi t}P_-',
    plainS: 'e^{tA} = e^{ϕt} P+ + e^{ψt} P−',
  },
  rot: {
    sub: 'Contrast · <i class="mx-var">y″ = −y</i> · not in the file', label: 'y″ = −y, a rotation added for contrast', axes: [['y', ''], ['y′', '']],
    A: () => [0, 1, -1, 0],
    closed(t, o) { const c = Math.cos(t), s = Math.sin(t); o[0] = c; o[1] = s; o[2] = -s; o[3] = c; return o; },
    texA: () => 'A=\\begin{pmatrix}0&1\\\\-1&0\\end{pmatrix}',
    texS: 'e^{tA}=\\begin{pmatrix}\\cos t&\\sin t\\\\ -\\sin t&\\cos t\\end{pmatrix}',
    plainS: 'e^{tA} = [cos t, sin t; −sin t, cos t]',
  },
};

// ---------------------------------------------------------------- KaTeX at runtime (loaded once)
let katexPromise = null;
function loadKatex() {
  if (window.katex) return Promise.resolve(window.katex);
  if (katexPromise) return katexPromise;
  katexPromise = new Promise((resolve, reject) => {
    let s = Array.from(document.scripts).find((x) => /katex(\.min)?\.js(\?|$)/.test(x.src));
    if (!s) {
      s = document.createElement('script');
      s.src = new URL('../../vendor/katex/katex.min.js', import.meta.url).href;
      s.async = true;
      document.head.append(s);
    }
    s.addEventListener('load', () => (window.katex ? resolve(window.katex) : reject(new Error('katex'))), { once: true });
    s.addEventListener('error', () => reject(new Error('katex')), { once: true });
  });
  return katexPromise;
}

// ================================================================ module
export default function init(section, site = {}) {
  const reduced = !!site.reduced;
  const gsap = site.gsap || window.gsap;
  const ST = site.ScrollTrigger || window.ScrollTrigger;
  const cleanups = [];
  initLab(section, reduced, cleanups);
  initJordan(section, reduced, cleanups);
  initFib(section, { reduced, gsap, ST, lenis: site.lenis, cleanups });
  initErrata(section, reduced, cleanups);
  return { destroy() { cleanups.forEach((f) => f()); } };
}

// ================================================================ phase-portrait lab
function initLab(section, reduced, cleanups) {
  const root = $('.mx-lab', section);
  const stageEl = root && $('.mx-lab__stage', root);
  const canvas = stageEl && $('canvas', stageEl);
  if (!canvas) return;
  const q = (s) => $(s, root);
  const out = (k) => q(`[data-o="${k}"]`);
  const hud = { t: q('[data-h="t"]'), x: q('[data-h="x"]'), det: q('[data-h="det"]'), err: q('[data-h="err"]') };
  const handle = q('.mx-handle'), hint = q('.mx-hint'), eigEl = out('eig'), subEl = out('sub');
  const sysBtns = $$('.mx-sys__btn', root);
  const lamWrap = out('lamwrap'), lamIn = q('#mx-lambda'), lamInner = q('.mx-lam__in');
  const tIn = q('#mx-t'), tOut = out('tout'), playBtn = q('.mx-play'), ticksEl = out('ticks');
  const live = q('.mx-live'), kA = q('[data-k="A"]'), kS = q('[data-k="S"]'), kE = q('[data-k="E"]'), kX = q('[data-k="X"]');

  const small = isSmall();
  const S = {
    sys: 'hyp', lam: -0.7,
    A: new Float64Array([0, 1, 1, 0]), A0: new Float64Array(4), A1: new Float64Array([0, 1, 1, 0]), morph: 1,
    t: +tIn.value || 0.75, playing: false, phase: 0,
    x0: [1, 0], x0t: [1, 0],
    layers: { flow: true, modes: true, cell: true },
    introOn: reduced, introT: reduced ? 99 : 0, intro: { grid: 0, axes: 0, flow: 0, orbit: 0 },
    hover: null, down: null, drag: false,
    orbitDirty: true, texDirty: true, symDirty: true, texAt: -1, hudAt: -1,
    eig: { v1: [1, 0], v2: [0, 1] }, used: false, inited: false,
  };
  const M = new Float64Array(4), Mt = new Float64Array(4), Mc = new Float64Array(4);
  const V = { cx: 0, cy: 0, u: 80, rx: 4, ry: 3 };
  const px = (x) => V.cx + x * V.u, py = (y) => V.cy - y * V.u;

  // ---------------------------------------------------------------- particles
  const PN = small ? 520 : 1050, TK = 4, NB = 5, TAIL = 0.2, FLOW = 0.42;
  const PX = new Float64Array(PN), PY = new Float64Array(PN), AGE = new Float32Array(PN), LIFE = new Float32Array(PN);
  const BK = new Uint8Array(PN), ORDER = new Int32Array(PN), BCOUNT = new Int32Array(NB), BSTART = new Int32Array(NB), BCUR = new Int32Array(NB);
  const TX = new Float32Array(PN * (TK + 1)), TY = new Float32Array(PN * (TK + 1));
  const Mstep = new Float64Array(4), Mback = Array.from({ length: TK }, () => new Float64Array(4));
  const rand = rng(1010);
  const BUCKET = Array.from({ length: NB }, (_, b) => mixRGB([58, 118, 214], [158, 250, 255], b / (NB - 1)));
  let spawned = false;
  function spawn(i, initial) {
    PX[i] = (rand() * 2 - 1) * V.rx * 1.04; PY[i] = (rand() * 2 - 1) * V.ry * 1.04;
    LIFE[i] = 2.2 + rand() * 3.6; AGE[i] = initial ? rand() * LIFE[i] : 0;
  }

  // ---------------------------------------------------------------- background (grid, axes, labels)
  const bg = document.createElement('canvas');
  function buildBackground(s) {
    bg.width = Math.round(s.w * s.dpr); bg.height = Math.round(s.h * s.dpr);
    const g = bg.getContext('2d');
    g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    g.fillStyle = '#05070f'; g.fillRect(0, 0, s.w, s.h);
    const rg = g.createRadialGradient(V.cx, V.cy, 0, V.cx, V.cy, Math.max(s.w, s.h) * 0.62);
    rg.addColorStop(0, 'rgba(77,243,255,0.055)'); rg.addColorStop(0.55, 'rgba(140,107,255,0.03)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, s.w, s.h);
    const nx = Math.ceil(V.rx) + 1, ny = Math.ceil(V.ry) + 1;
    g.lineWidth = 1;
    for (let pass = 0; pass < 2; pass++) {
      g.strokeStyle = pass ? 'rgba(160,180,255,0.085)' : 'rgba(160,180,255,0.035)';
      g.beginPath();
      for (let k = -nx * 2; k <= nx * 2; k++) {
        if ((k % 2 === 0) !== !!pass) continue;
        const x = Math.round(px(k / 2)) + 0.5; g.moveTo(x, 0); g.lineTo(x, s.h);
      }
      for (let k = -ny * 2; k <= ny * 2; k++) {
        if ((k % 2 === 0) !== !!pass) continue;
        const y = Math.round(py(k / 2)) + 0.5; g.moveTo(0, y); g.lineTo(s.w, y);
      }
      g.stroke();
    }
    g.strokeStyle = 'rgba(185,200,255,0.26)';
    g.beginPath();
    g.moveTo(0, Math.round(V.cy) + 0.5); g.lineTo(s.w, Math.round(V.cy) + 0.5);
    g.moveTo(Math.round(V.cx) + 0.5, 0); g.lineTo(Math.round(V.cx) + 0.5, s.h);
    g.stroke();
    g.font = `500 11px ${MONO}`; g.fillStyle = 'rgba(125,134,163,0.75)';
    g.textAlign = 'center'; g.textBaseline = 'top';
    for (let k = -nx; k <= nx; k++) if (k) g.fillText(minus(String(k)), px(k), V.cy + 6);
    g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let k = -ny; k <= ny; k++) if (k) g.fillText(minus(String(k)), V.cx - 7, py(k));
    const [ax, ay] = SYSTEMS[S.sys].axes;
    g.fillStyle = 'rgba(238,241,250,0.7)'; g.font = `500 12px ${MONO}`;
    subText(g, ax, s.w - 18, V.cy - 14, 'right');
    // on narrow stages the figure label and the hint occupy the top band: drop the y-axis name below them
    subText(g, ay, V.cx + 10, s.w < 560 ? 124 : 18, 'left');
  }
  function subText(g, [base, sub], x, y, align) {
    g.textBaseline = 'middle';
    const w0 = g.measureText(base).width;
    const f = g.font;
    g.font = f.replace(/\d+px/, (m) => `${Math.round(parseInt(m, 10) * 0.72)}px`);
    const w1 = sub ? g.measureText(sub).width : 0;
    g.font = f;
    const x0 = align === 'right' ? x - w0 - w1 : x;
    g.textAlign = 'left';
    g.fillText(base, x0, y);
    if (sub) { g.font = f.replace(/\d+px/, (m) => `${Math.round(parseInt(m, 10) * 0.72)}px`); g.fillText(sub, x0 + w0 + 0.5, y + 4); g.font = f; }
  }

  // ---------------------------------------------------------------- orbit
  const ORB = 160; // 0.025 apart: every second sample is one of the 81 check times
  const OX = new Float64Array(ORB + 1), OY = new Float64Array(ORB + 1);
  function computeOrbit() {
    const [x0, y0] = S.x0;
    for (let k = 0; k <= ORB; k++) {
      expm2(S.A, -T_MAX + (2 * T_MAX * k) / ORB, M);
      OX[k] = M[0] * x0 + M[1] * y0; OY[k] = M[2] * x0 + M[3] * y0;
    }
    S.orbitDirty = false;
  }

  // ---------------------------------------------------------------- per-frame state
  function step(dt, now) {
    if (S.introOn) S.introT += dt;
    const it = S.introOn ? S.introT : 0;
    S.intro.grid = easeOut(clamp(it / 0.8));
    S.intro.axes = easeOut(clamp((it - 0.35) / 0.9));
    S.intro.flow = clamp((it - 0.6) / 1.4);
    S.intro.orbit = easeInOut(clamp((it - 1.0) / 1.2));
    if (it > 1.3 && !handle.classList.contains('is-in')) handle.classList.add('is-in');
    if (S.morph < 1) {
      S.morph = Math.min(1, S.morph + dt / 0.95);
      const e = easeInOut(S.morph);
      for (let i = 0; i < 4; i++) S.A[i] = lerp(S.A0[i], S.A1[i], e);
      if (S.morph >= 1) { S.A.set(S.A1); renderChips(); }
      S.orbitDirty = true; S.texDirty = true;
    }
    if (S.x0[0] !== S.x0t[0] || S.x0[1] !== S.x0t[1]) {
      S.x0[0] = damp(S.x0[0], S.x0t[0], 9, dt); S.x0[1] = damp(S.x0[1], S.x0t[1], 9, dt);
      if (Math.abs(S.x0[0] - S.x0t[0]) + Math.abs(S.x0[1] - S.x0t[1]) < 1e-4) { S.x0[0] = S.x0t[0]; S.x0[1] = S.x0t[1]; }
      S.orbitDirty = true; S.texDirty = true;
    }
    if (S.playing && !S.drag && S.introOn && S.introT > 1.6) {
      S.phase += dt * 0.36;
      S.t = T_MAX * Math.sin(S.phase);
      S.texDirty = true;
    }
    eigen(S.A, S.eig);
    if (S.orbitDirty) computeOrbit();
    expm2(S.A, S.t, Mt);
  }

  // ---------------------------------------------------------------- drawing
  function drawParticles(g, dt) {
    const a = S.A;
    if (!spawned) { for (let i = 0; i < PN; i++) spawn(i, true); spawned = true; }
    expm2(a, (reduced ? 0 : dt) * FLOW, Mstep);
    for (let k = 0; k < TK; k++) expm2(a, (-TAIL * (k + 1)) / TK, Mback[k]);
    const vmax = Math.hypot(a[0], a[1], a[2], a[3]) * Math.hypot(V.rx, V.ry) * 0.62 + 1e-6;
    const lx = V.rx * 1.08, ly = V.ry * 1.08;
    BCOUNT.fill(0);
    for (let i = 0; i < PN; i++) {
      const x = PX[i], y = PY[i];
      let nx = Mstep[0] * x + Mstep[1] * y, ny = Mstep[2] * x + Mstep[3] * y;
      AGE[i] += reduced ? 0 : dt;
      if (!(Math.abs(nx) < lx && Math.abs(ny) < ly) || AGE[i] > LIFE[i] || nx * nx + ny * ny < 1e-5) { spawn(i, false); nx = PX[i]; ny = PY[i]; }
      PX[i] = nx; PY[i] = ny;
      const v = Math.hypot(a[0] * nx + a[1] * ny, a[2] * nx + a[3] * ny) / vmax;
      const b = Math.min(NB - 1, (v * NB) | 0);
      BK[i] = b; BCOUNT[b]++;
      const o = i * (TK + 1);
      TX[o] = px(nx); TY[o] = py(ny);
      for (let k = 0; k < TK; k++) {
        const m = Mback[k];
        TX[o + k + 1] = px(m[0] * nx + m[1] * ny); TY[o + k + 1] = py(m[2] * nx + m[3] * ny);
      }
    }
    let acc = 0;
    for (let b = 0; b < NB; b++) { BSTART[b] = acc; BCUR[b] = acc; acc += BCOUNT[b]; }
    for (let i = 0; i < PN; i++) ORDER[BCUR[BK[i]]++] = i;
    g.globalCompositeOperation = 'lighter';
    g.lineWidth = small ? 1 : 1.15; g.lineCap = 'round';
    const fade = S.intro.flow;
    for (let b = 0; b < NB; b++) {
      if (!BCOUNT[b]) continue;
      const head = (0.26 + 0.56 * (b / (NB - 1))) * fade;
      for (let k = 0; k < TK; k++) {
        g.strokeStyle = rgbA(BUCKET[b], head * (1 - k / TK) ** 1.3);
        g.beginPath();
        const minAge = k * 0.05;
        for (let n = BSTART[b], e = BSTART[b] + BCOUNT[b]; n < e; n++) {
          const i = ORDER[n];
          if (AGE[i] < minAge) continue;
          const o = i * (TK + 1) + k;
          g.moveTo(TX[o], TY[o]); g.lineTo(TX[o + 1], TY[o + 1]);
        }
        g.stroke();
      }
    }
    g.globalCompositeOperation = 'source-over';
  }

  function arrowHead(g, x1, y1, x2, y2, size) {
    const ang = Math.atan2(y2 - y1, x2 - x1);
    g.beginPath();
    g.moveTo(x2, y2); g.lineTo(x2 - size * Math.cos(ang - 0.42), y2 - size * Math.sin(ang - 0.42));
    g.lineTo(x2 - size * Math.cos(ang + 0.42), y2 - size * Math.sin(ang + 0.42));
    g.closePath(); g.fill();
  }

  function drawAxes(g, now, s) {
    const e = S.eig;
    const vis = (e.complex ? clamp(1 + e.q / 0.06) : 1) * S.intro.axes;
    if (vis <= 0.01) return;
    const L = Math.hypot(V.rx, V.ry) * 1.05 * S.intro.axes;
    const list = e.complex ? [[e.v1, e.tau], [e.v2, e.tau]] : e.repeated ? [[e.v1, e.l1]] : [[e.v1, e.l1], [e.v2, e.l2]];
    g.lineCap = 'round';
    list.forEach(([v, l], idx) => {
      const c = lamRGB(l);
      for (const sgn of [1, -1]) {
        const x2 = px(sgn * v[0] * L), y2 = py(sgn * v[1] * L);
        g.strokeStyle = rgbA(c, 0.09 * vis); g.lineWidth = 9; g.setLineDash([]);
        g.beginPath(); g.moveTo(V.cx, V.cy); g.lineTo(x2, y2); g.stroke();
        g.strokeStyle = rgbA(c, 0.55 * vis); g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(V.cx, V.cy); g.lineTo(x2, y2); g.stroke();
        if (Math.abs(l) > 0.02) {
          g.strokeStyle = rgbA(c, 0.95 * vis); g.lineWidth = 2.2;
          g.setLineDash([2, 13]);
          g.lineDashOffset = reduced ? 0 : -now * 30 * Math.sign(l) * Math.min(1.4, 0.35 + Math.abs(l));
          g.beginPath(); g.moveTo(V.cx, V.cy); g.lineTo(x2, y2); g.stroke();
          g.setLineDash([]);
        }
      }
      if (S.intro.axes > 0.9) {
        // label at the visible end of the half-axis that points up (or right)
        let sx = v[0], sy = v[1];
        if (sy < -1e-6 || (Math.abs(sy) < 1e-6 && sx < 0)) { sx = -sx; sy = -sy; }
        const tEdge = Math.min(Math.abs(sx) > 1e-6 ? V.rx / Math.abs(sx) : 1e9, Math.abs(sy) > 1e-6 ? V.ry / Math.abs(sy) : 1e9) * 0.56;
        const lx = px(sx * tEdge), ly = py(sy * tEdge);
        const ox = -sy * 16, oy = -sx * 16; // perpendicular offset (screen y points down)
        const text = `${list.length > 1 ? (idx ? 'λ2' : 'λ1') : 'λ'} = ${dn(l, 3)}`;
        g.font = `500 11px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const tw = g.measureText(text).width + 14;
        const X = clamp(lx + ox, tw / 2 + 12, s.w - tw / 2 - 12), Y = clamp(ly + oy, 84, s.h - 92);
        g.fillStyle = `rgba(4,5,10,${0.72 * vis})`;
        g.beginPath(); g.roundRect ? g.roundRect(X - tw / 2, Y - 10, tw, 20, 10) : g.rect(X - tw / 2, Y - 10, tw, 20); g.fill();
        g.fillStyle = rgbA(c, 0.95 * vis);
        g.fillText(text, X, Y + 0.5);
      }
    });
  }

  function drawCell(g, s) {
    const a = S.intro.orbit;
    if (a <= 0.01) return;
    const c1x = px(Mt[0]), c1y = py(Mt[2]), c2x = px(Mt[1]), c2y = py(Mt[3]);
    const dx = px(Mt[0] + Mt[1]), dy = py(Mt[2] + Mt[3]);
    // the unit square it came from
    g.setLineDash([3, 5]); g.lineWidth = 1; g.strokeStyle = `rgba(238,241,250,${0.16 * a})`;
    g.strokeRect(V.cx, py(1), V.u, V.u);
    g.setLineDash([]);
    g.fillStyle = `rgba(255,181,71,${0.06 * a})`;
    g.beginPath(); g.moveTo(V.cx, V.cy); g.lineTo(c1x, c1y); g.lineTo(dx, dy); g.lineTo(c2x, c2y); g.closePath(); g.fill();
    g.strokeStyle = `rgba(238,241,250,${0.14 * a})`; g.setLineDash([2, 4]);
    g.beginPath(); g.moveTo(c1x, c1y); g.lineTo(dx, dy); g.lineTo(c2x, c2y); g.stroke(); g.setLineDash([]);
    g.lineWidth = 1.6;
    g.globalAlpha = 0.85 * a;
    g.strokeStyle = AMBER; g.fillStyle = AMBER;
    g.beginPath(); g.moveTo(V.cx, V.cy); g.lineTo(c1x, c1y); g.stroke(); arrowHead(g, V.cx, V.cy, c1x, c1y, 7);
    g.strokeStyle = LIME; g.fillStyle = LIME;
    g.beginPath(); g.moveTo(V.cx, V.cy); g.lineTo(c2x, c2y); g.stroke(); arrowHead(g, V.cx, V.cy, c2x, c2y, 7);
    g.font = `500 11px ${MONO}`; g.textBaseline = 'middle'; g.textAlign = 'center';
    const lab = (x, y, dx, dy) => [clamp(x + dx, 40, s.w - 40), clamp(y + dy, 84, s.h - 84)];
    let [lx, ly] = lab(c1x, c1y, (c1x >= V.cx ? 1 : -1) * 24, c1y <= V.cy ? 12 : -12);
    g.fillStyle = AMBER; g.fillText('COL 1', lx, ly);
    [lx, ly] = lab(c2x, c2y, (c2x >= V.cx ? 1 : -1) * 24, c2y <= V.cy ? -12 : 12);
    g.fillStyle = LIME; g.fillText('COL 2', lx, ly);
    g.globalAlpha = 1;
  }

  function drawOrbit(g) {
    const p = S.intro.orbit;
    if (p <= 0.001) return;
    const mid = ORB / 2, lo = Math.floor(mid - mid * p), hi = Math.ceil(mid + mid * p);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const GROUP = 8;
    for (let s0 = lo; s0 < hi; s0 += GROUP) {
      const s1 = Math.min(hi, s0 + GROUP);
      const c = sig((s0 + s1) / 2 / ORB);
      g.strokeStyle = rgbA(c, 0.42); g.lineWidth = 1.3;
      g.beginPath(); g.moveTo(px(OX[s0]), py(OY[s0]));
      for (let k = s0 + 1; k <= s1; k++) g.lineTo(px(OX[k]), py(OY[k]));
      g.stroke();
    }
    // the 81 check times as beads
    g.fillStyle = 'rgba(238,241,250,0.5)';
    g.beginPath();
    for (let k = lo + (lo % 2); k <= hi; k += 2) { const x = px(OX[k]), y = py(OY[k]); g.moveTo(x + 1.5, y); g.arc(x, y, 1.5, 0, TAU); }
    g.fill();
    if (p < 1) return;
    // travelled stretch from x0 (t = 0) to x(t)
    const xt = Mt[0] * S.x0[0] + Mt[1] * S.x0[1], yt = Mt[2] * S.x0[0] + Mt[3] * S.x0[1];
    const kt = ((S.t + T_MAX) / (2 * T_MAX)) * ORB;
    const dir = kt >= mid ? 1 : -1;
    const c = sig((S.t + T_MAX) / (2 * T_MAX));
    for (const [w, al] of [[7, 0.14], [2.6, 0.95]]) {
      g.strokeStyle = rgbA(c, al); g.lineWidth = w;
      g.beginPath(); g.moveTo(px(OX[mid]), py(OY[mid]));
      for (let k = mid + dir; dir > 0 ? k <= kt : k >= kt; k += dir) g.lineTo(px(OX[k]), py(OY[k]));
      g.lineTo(px(xt), py(yt));
      g.stroke();
    }
  }

  function modeLegs(xt, yt) {
    // x(t) = leg1 + leg2: eigen-modes when A has two real eigenvalues (case One),
    // otherwise e^{τt}C·x0 + e^{τt}S·(A − τI)x0 (Cayley–Hamilton; the Jordan case is e^{λt}x0 + t e^{λt}N x0)
    const e = S.eig, [x0, y0] = S.x0;
    if (!e.complex && !e.repeated) {
      const det = e.v1[0] * e.v2[1] - e.v2[0] * e.v1[1];
      if (Math.abs(det) > 0.08) {
        const c1 = (x0 * e.v2[1] - y0 * e.v2[0]) / det;
        const g1 = c1 * Math.exp(e.l1 * S.t);
        return { ax: g1 * e.v1[0], ay: g1 * e.v1[1], c1: lamRGB(e.l1), c2: lamRGB(e.l2) };
      }
    }
    const tau = (S.A[0] + S.A[3]) / 2, z = (((S.A[0] - S.A[3]) / 2) ** 2 + S.A[1] * S.A[2]) * S.t * S.t;
    const C = Math.abs(z) < 1e-8 ? 1 + z / 2 : z > 0 ? Math.cosh(Math.sqrt(z)) : Math.cos(Math.sqrt(-z));
    const f = Math.exp(tau * S.t) * C;
    return { ax: f * x0, ay: f * y0, c1: VIOLET, c2: lamRGB(e.complex ? 0 : e.l1) };
  }

  function drawModes(g) {
    if (S.intro.orbit < 1) return;
    const xt = Mt[0] * S.x0[0] + Mt[1] * S.x0[1], yt = Mt[2] * S.x0[0] + Mt[3] * S.x0[1];
    const L = modeLegs(xt, yt);
    g.setLineDash([4, 5]); g.lineWidth = 1.3;
    g.strokeStyle = rgbA(L.c1, 0.75);
    g.beginPath(); g.moveTo(V.cx, V.cy); g.lineTo(px(L.ax), py(L.ay)); g.stroke();
    g.strokeStyle = rgbA(L.c2, 0.75);
    g.beginPath(); g.moveTo(px(L.ax), py(L.ay)); g.lineTo(px(xt), py(yt)); g.stroke();
    g.setLineDash([]);
    g.fillStyle = rgbA(L.c1, 0.9);
    g.beginPath(); g.arc(px(L.ax), py(L.ay), 2.6, 0, TAU); g.fill();
  }

  function drawPoint(g, now, s) {
    const a = S.intro.orbit;
    if (a <= 0.01) return;
    const xt = Mt[0] * S.x0[0] + Mt[1] * S.x0[1], yt = Mt[2] * S.x0[0] + Mt[3] * S.x0[1];
    const X = px(xt), Y = py(yt);
    const c = sig((S.t + T_MAX) / (2 * T_MAX));
    // velocity A·x(t)
    const vx = S.A[0] * xt + S.A[1] * yt, vy = S.A[2] * xt + S.A[3] * yt;
    const k = 0.32, X2 = px(xt + vx * k), Y2 = py(yt + vy * k);
    if (Math.hypot(X2 - X, Y2 - Y) > 6) {
      g.strokeStyle = 'rgba(238,241,250,0.85)'; g.fillStyle = 'rgba(238,241,250,0.85)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(X, Y); g.lineTo(X2, Y2); g.stroke(); arrowHead(g, X, Y, X2, Y2, 6);
    }
    const pulse = reduced ? 0 : 0.5 + 0.5 * Math.sin(now * 4);
    g.strokeStyle = rgbA(c, (0.35 + 0.3 * pulse) * a); g.lineWidth = 1.2;
    g.beginPath(); g.arc(X, Y, 10 + pulse * 3, 0, TAU); g.stroke();
    g.save(); g.shadowColor = rgbA(c, 1); g.shadowBlur = 16; g.fillStyle = rgbA(c, a);
    g.beginPath(); g.arc(X, Y, 5, 0, TAU); g.fill(); g.restore();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(X, Y, 2, 0, TAU); g.fill();
    g.font = `500 11px ${MONO}`; g.textBaseline = 'middle'; g.fillStyle = 'rgba(238,241,250,0.9)';
    const right = X > s.w * 0.62, below = Y < s.h * 0.3;
    g.textAlign = right ? 'right' : 'left';
    g.fillText(`x(${dn(S.t, 2)})`, clamp(X + (right ? -16 : 16), 60, s.w - 60), clamp(Y + (below ? 18 : -14), 84, s.h - 84));
  }

  function drawProbe(g) {
    const p = S.hover;
    const x = (p.x - V.cx) / V.u, y = (V.cy - p.y) / V.u;
    g.setLineDash([2, 6]); g.lineWidth = 1.1; g.strokeStyle = 'rgba(238,241,250,0.42)';
    g.beginPath();
    for (let k = 0; k <= 80; k++) {
      expm2(S.A, -T_MAX + (4 * k) / 80, M);
      const X = px(M[0] * x + M[1] * y), Y = py(M[2] * x + M[3] * y);
      if (k) g.lineTo(X, Y); else g.moveTo(X, Y);
    }
    g.stroke(); g.setLineDash([]);
    const vx = S.A[0] * x + S.A[1] * y, vy = S.A[2] * x + S.A[3] * y;
    const X2 = px(x + vx * 0.32), Y2 = py(y + vy * 0.32);
    g.strokeStyle = 'rgba(77,243,255,0.9)'; g.fillStyle = 'rgba(77,243,255,0.9)'; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(X2, Y2); g.stroke();
    if (Math.hypot(X2 - p.x, Y2 - p.y) > 5) arrowHead(g, p.x, p.y, X2, Y2, 5);
    g.beginPath(); g.arc(p.x, p.y, 3, 0, TAU); g.fill();
    g.font = `500 11px ${MONO}`; g.fillStyle = 'rgba(185,192,214,0.9)'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(`(${dn(x, 2)}, ${dn(y, 2)})`, p.x + 10, p.y + 14);
  }

  function draw(g, now, rawDt, s) {
    // the first frame after play() can report a slightly negative dt
    const dt = reduced ? 0 : Math.max(0, rawDt);
    step(dt, now);
    g.globalAlpha = S.intro.grid;
    g.drawImage(bg, 0, 0, s.w, s.h);
    g.globalAlpha = 1;
    if (S.layers.flow && S.intro.flow > 0) drawParticles(g, dt);
    drawAxes(g, now, s);
    if (S.layers.cell) drawCell(g, s);
    drawOrbit(g);
    if (S.layers.modes) drawModes(g);
    drawPoint(g, now, s);
    if (S.hover && !S.drag && S.intro.orbit >= 1) drawProbe(g);
    syncDom(now);
  }

  let lastHandle = '', lastHud = '', lastTick = -1;
  const tickEls = [];
  const stage = createStage(stageEl, {
    canvas, draw, maxDpr: 1.5,
    onResize(s) {
      V.cx = s.w / 2; V.cy = s.h / 2 - (s.h > 520 ? 12 : 6);
      V.u = Math.min(s.w, s.h) / (small ? 6.4 : 6.8);
      V.rx = s.w / 2 / V.u; V.ry = s.h / 2 / V.u;
      buildBackground(s);
      for (let i = 0; i < PN && spawned; i++) if (Math.abs(PX[i]) > V.rx || Math.abs(PY[i]) > V.ry) spawn(i, true);
      lastHandle = '';
    },
    onPointer(type, p, e) {
      if (type === 'down') { S.down = { x: p.x, y: p.y }; return; }
      if (type === 'up') {
        if (S.down && Math.hypot(p.x - S.down.x, p.y - S.down.y) < 8 && p.x > 0 && p.y > 0 && p.x < stage.w && p.y < stage.h) {
          setX0((p.x - V.cx) / V.u, (V.cy - p.y) / V.u, { restart: true });
        }
        S.down = null; return;
      }
      if (type === 'leave') { S.hover = null; return; }
      if (type === 'move') S.hover = e && e.pointerType === 'mouse' && p.inside ? { x: p.x, y: p.y } : null;
    },
  });
  cleanups.push(() => stage.destroy());
  // the HUD wraps to two lines on narrower stages: keep the hint above it whatever its height
  const hudEl = q('.mx-hud');
  if (hudEl && window.ResizeObserver) {
    const ro = new ResizeObserver(() => stageEl.style.setProperty('--mx-hud-h', `${Math.round(hudEl.offsetHeight)}px`));
    ro.observe(hudEl);
    cleanups.push(() => ro.disconnect());
  }

  // ---------------------------------------------------------------- DOM sync
  canvas.addEventListener('pointercancel', () => { S.down = null; });
  if (ticksEl) {
    for (let k = 0; k <= 80; k++) {
      const sp = el('span', { class: k % 20 === 0 ? 'is-major' : '' });
      sp.style.left = `${(k / 80) * 100}%`;
      ticksEl.append(sp); tickEls.push(sp);
    }
  }
  function syncDom(now) {
    const hx = px(S.x0[0]), hy = py(S.x0[1]);
    const key = `${hx.toFixed(1)},${hy.toFixed(1)}`;
    if (key !== lastHandle) { handle.style.transform = `translate3d(${hx.toFixed(1)}px, ${hy.toFixed(1)}px, 0)`; lastHandle = key; }
    if (now - S.hudAt < 0.05 && !reduced && S.hudAt >= 0) { if (S.texDirty && now - S.texAt > 0.07) renderTex(now); return; }
    S.hudAt = now;
    const xt = Mt[0] * S.x0[0] + Mt[1] * S.x0[1], yt = Mt[2] * S.x0[0] + Mt[3] * S.x0[1];
    const tr = S.A[0] + S.A[3];
    const txt = `${dn(S.t, 2)}|(${dn(xt, 3)}, ${dn(yt, 3)})|${dn(Math.exp(S.t * tr), 3)}`;
    if (txt !== lastHud) {
      const [a, b, c] = txt.split('|');
      hud.t.textContent = a; hud.x.textContent = b; hud.det.textContent = c;
      if (S.playing) { tIn.value = String(S.t.toFixed(2)); paintRange(tIn); tOut.textContent = a; }
      lastHud = txt;
    }
    const tick = Math.round(((S.t + T_MAX) / (2 * T_MAX)) * 80);
    const on = Math.abs(-T_MAX + tick * 0.05 - S.t) < 0.0126 ? tick : -1;
    if (on !== lastTick) { tickEls[lastTick]?.classList.remove('is-on'); tickEls[on]?.classList.add('is-on'); lastTick = on; }
    if (S.texDirty && (reduced || !S.playing || now - S.texAt > 0.07)) renderTex(now);
  }

  // ---------------------------------------------------------------- KaTeX
  let K = null;
  function put(node, tex, plain) {
    if (!node || node.__tex === tex) return;
    node.__tex = tex;
    if (K) {
      try { K.render(tex, node, { displayMode: true, throwOnError: false, strict: 'ignore' }); return; } catch { /* fall through */ }
    }
    node.textContent = '';
    node.append(el('span', { class: 'mx-live__plain' }, [plain]));
  }
  function renderTex(now) {
    S.texAt = now; S.texDirty = false;
    const sys = SYSTEMS[S.sys];
    if (S.symDirty) {
      if (K) { put(kA, sys.texA(S.lam), ''); put(kS, sys.texS, sys.plainS); }
      S.symDirty = false;
    }
    const ts = tn(S.t, 2), m = Array.from(Mt, (v) => tn(v, Math.abs(v) >= 100 ? 1 : 3));
    const [x0, y0] = S.x0;
    const xt = Mt[0] * x0 + Mt[1] * y0, yt = Mt[2] * x0 + Mt[3] * y0;
    put(kE, `e^{${ts}A}=\\begin{pmatrix}\\textcolor{${AMBER}}{${m[0]}}&\\textcolor{${LIME}}{${m[1]}}\\\\\\textcolor{${AMBER}}{${m[2]}}&\\textcolor{${LIME}}{${m[3]}}\\end{pmatrix}`,
      minus(`e^(${ts}A) = [${m[0]}, ${m[1]}; ${m[2]}, ${m[3]}]`));
    put(kX, `x(${ts})=e^{${ts}A}\\begin{pmatrix}${tn(x0, 2)}\\\\${tn(y0, 2)}\\end{pmatrix}=\\begin{pmatrix}${tn(xt, 3)}\\\\${tn(yt, 3)}\\end{pmatrix}`,
      minus(`x(${ts}) = (${tn(xt, 3)}, ${tn(yt, 3)})`));
    // closed form of this system against the browser's own series
    if (S.morph >= 1) {
      const err = maxDiff(sys.closed(S.t, Mc, S.lam), expmSeries(S.A, 2, S.t));
      hud.err.innerHTML = epsHTML(err);
    } else hud.err.textContent = 'morphing';
  }
  const maxDiff = (X, Y) => { let m = 0; for (let i = 0; i < X.length; i++) m = Math.max(m, Math.abs(X[i] - Y[i])); return m; };
  loadKatex().then((k) => { K = k; S.symDirty = true; S.texDirty = true; [kA, kS, kE, kX].forEach((n) => { if (n) n.__tex = ''; }); stage.invalidate(); }).catch(() => { S.texDirty = true; stage.invalidate(); });

  // ---------------------------------------------------------------- eigen chips
  let chipSys = '';
  function renderChips() {
    if (!eigEl) return;
    const lam = S.lam;
    const chip = (c, html, note) => ({ c, html, note });
    const rows = {
      hyp: [chip(MAGENTA, 'λ<sub>1</sub> = 1', 'stretch'), chip(CYAN, 'λ<sub>2</sub> = −1', 'contract')],
      jordan: [chip(lamRGB(lam), `λ = ${dn(lam, 2)} · twice`, lam > 0.001 ? 'stretch' : lam < -0.001 ? 'contract' : 'pure shear'), chip(VIOLET, 'one eigenvector (1, 0)', 'shear')],
      fib: [chip(MAGENTA, 'λ<sub>1</sub> = ϕ ≈ 1.618', 'stretch'), chip(CYAN, 'λ<sub>2</sub> = ψ ≈ −0.618', 'contract')],
      rot: [chip(VIOLET, 'λ = ±i', 'rotate'), chip(VIOLET, 'no real eigenvector', 'circles')],
    }[S.sys];
    const fresh = chipSys !== S.sys || eigEl.children.length !== rows.length;
    if (fresh) eigEl.textContent = '';
    rows.forEach((r, k) => {
      let li = eigEl.children[k];
      if (fresh) {
        li = el('li', {}, [el('i', { 'aria-hidden': 'true' }), el('b'), el('span')]);
        li.style.setProperty('--k', String(k));
        eigEl.append(li);
      }
      li.style.setProperty('--c', rgbA(r.c, 1));
      li.children[1].innerHTML = r.html;
      li.children[2].textContent = r.note;
    });
    chipSys = S.sys;
  }

  // ---------------------------------------------------------------- controls
  function useHint() { if (!S.used) { S.used = true; hint?.classList.add('is-used'); } }
  function setX0(x, y, { immediate = false, restart = false } = {}) {
    x = clamp(x, -V.rx * 0.94, V.rx * 0.94); y = clamp(y, -V.ry * 0.9, V.ry * 0.9);
    S.x0t = [x, y];
    if (immediate || reduced) { S.x0 = [x, y]; S.orbitDirty = true; }
    if (restart && S.playing) { S.phase = 0; S.t = 0; }
    S.texDirty = true; useHint();
    handle.setAttribute('aria-label', `Initial state x0 = (${dn(x, 2)}, ${dn(y, 2)}). Drag it, or move it with the arrow keys.`);
    stage.invalidate();
  }
  function setSystem(id) {
    if (!SYSTEMS[id]) return;
    S.sys = id;
    sysBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sys === id)));
    const target = SYSTEMS[id].A(S.lam);
    S.A0.set(S.A); S.A1.set(target);
    S.morph = reduced ? 1 : 0;
    if (S.morph >= 1) S.A.set(target);
    const isJ = id === 'jordan';
    lamWrap?.classList.toggle('is-open', isJ);
    if (lamInner) lamInner.inert = !isJ;
    const tnum = out('tnum'), lnum = out('lnum');
    if (tnum) tnum.textContent = isJ ? '03' : '02';
    if (lnum) lnum.textContent = isJ ? '04' : '03';
    if (subEl) subEl.innerHTML = SYSTEMS[id].sub;
    canvas.setAttribute('aria-label', `Phase portrait of ${SYSTEMS[id].label}: particles follow x′ = Ax, real eigenvector directions glow as axes and the orbit e^(tA) x0 is traced for t from −2 to 2.`);
    buildBackground(stage);
    S.symDirty = true; S.texDirty = true; S.orbitDirty = true;
    if (!K) put(kS, `${id}`, SYSTEMS[id].plainS);
    renderChips();
    if (live) { live.classList.remove('is-swap'); void live.offsetWidth; live.classList.add('is-swap'); }
    stage.invalidate();
  }
  sysBtns.forEach((b) => b.addEventListener('click', () => setSystem(b.dataset.sys)));

  if (lamIn) {
    bindRange(lamIn, out('lamout'), (v) => {
      S.lam = v;
      if (S.sys !== 'jordan') return;
      const tA = SYSTEMS.jordan.A(v);
      S.A1.set(tA);
      if (S.morph >= 1) S.A.set(tA);
      S.symDirty = true; S.texDirty = true; S.orbitDirty = true;
      renderChips(); stage.invalidate();
    }, (v) => dn(v, 2));
  }
  bindRange(tIn, tOut, (v) => {
    S.t = v; S.texDirty = true;
    if (S.inited && S.playing) setPlaying(false);
    stage.invalidate();
  }, (v) => dn(v, 2));
  function setPlaying(on) {
    S.playing = on && !reduced;
    if (S.playing) S.phase = Math.asin(clamp(S.t / T_MAX, -1, 1));
    playBtn?.setAttribute('aria-pressed', String(S.playing));
    playBtn?.setAttribute('aria-label', S.playing ? 'Pause the time sweep' : 'Play the time sweep');
    stage.invalidate();
  }
  playBtn?.addEventListener('click', () => setPlaying(!S.playing));
  $$('.mx-chip', root).forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.layer;
    S.layers[k] = !S.layers[k];
    b.setAttribute('aria-pressed', String(S.layers[k]));
    stage.invalidate();
  }));

  // drag the initial state
  function dragTo(e) {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * (canvas.clientWidth / (r.width || 1)), y = (e.clientY - r.top) * (canvas.clientHeight / (r.height || 1));
    setX0((x - V.cx) / V.u, (V.cy - y) / V.u, { immediate: true });
  }
  const onDown = (e) => { e.preventDefault(); S.drag = true; handle.classList.add('is-drag'); try { handle.setPointerCapture(e.pointerId); } catch { /* ignore */ } };
  const onMove = (e) => { if (S.drag) dragTo(e); };
  const onUp = (e) => { if (!S.drag) return; S.drag = false; handle.classList.remove('is-drag'); try { handle.releasePointerCapture(e.pointerId); } catch { /* ignore */ } };
  handle.addEventListener('pointerdown', onDown);
  handle.addEventListener('pointermove', onMove);
  handle.addEventListener('pointerup', onUp);
  handle.addEventListener('pointercancel', onUp);
  // the handle comes in with the intro (1.3 s after the stage shows); a keyboard visitor who reaches it sooner, or
  // while motion is paused (the intro waits), gets it at once: it never holds the focus unseen
  handle.addEventListener('focus', () => handle.classList.add('is-in'));
  handle.addEventListener('keydown', (e) => {
    const k = e.shiftKey ? 0.5 : 0.1;
    const d = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, k], ArrowDown: [0, -k] }[e.key];
    if (d) { e.preventDefault(); setX0(S.x0t[0] + d[0], S.x0t[1] + d[1], { immediate: true }); }
    else if (e.key === 'Home') { e.preventDefault(); setX0(1, 0); }
  });

  // ---------------------------------------------------------------- mini portraits on the system buttons
  sysBtns.forEach((b) => {
    const c = $('canvas', b), sys = SYSTEMS[b.dataset.sys];
    if (!c || !sys) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = 44;
    c.width = W * dpr; c.height = W * dpr;
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const A = sys.A(-0.7), u = W / 3.4, m = new Float64Array(4), ev = eigen(A, { v1: [0, 0], v2: [0, 0] });
    g.lineWidth = 0.9; g.lineCap = 'round';
    if (!ev.complex) {
      for (const [v, l] of ev.repeated ? [[ev.v1, ev.l1]] : [[ev.v1, ev.l1], [ev.v2, ev.l2]]) {
        g.strokeStyle = rgbA(lamRGB(l), 0.8);
        g.beginPath(); g.moveTo(W / 2 - v[0] * W, W / 2 + v[1] * W); g.lineTo(W / 2 + v[0] * W, W / 2 - v[1] * W); g.stroke();
      }
    }
    for (let j = 0; j < 10; j++) {
      const ang = (j / 10) * TAU + 0.3, r = 0.55 + (j % 2) * 0.35, x0 = Math.cos(ang) * r, y0 = Math.sin(ang) * r;
      g.strokeStyle = `rgba(185,200,255,${0.32 + (j % 3) * 0.12})`;
      g.beginPath();
      for (let k = 0; k <= 26; k++) {
        expm2(A, -1.2 + (2.4 * k) / 26, m);
        const X = W / 2 + (m[0] * x0 + m[1] * y0) * u, Y = W / 2 - (m[2] * x0 + m[3] * y0) * u;
        if (k) g.lineTo(X, Y); else g.moveTo(X, Y);
      }
      g.stroke();
    }
  });

  // ---------------------------------------------------------------- intro + initial state
  if (!reduced) {
    const io = seen(stageEl, () => { S.introOn = true; S.introT = 0; setPlaying(true); }, { threshold: 0.25 });
    cleanups.push(() => io.disconnect());
  } else {
    handle.classList.add('is-in');
  }
  if (lamInner) lamInner.inert = true; // the λ slider only belongs to the Jordan block
  renderChips();
  setPlaying(false);
  S.inited = true;
  stage.invalidate();
  // read-only probe for automated checks
  Object.defineProperty(section, '__mathLab', {
    configurable: true,
    value: () => ({ sys: S.sys, t: S.t, x0: S.x0.slice(), introT: S.introT, playing: S.playing, running: stage.running, visible: stage.visible, frame: stage.frame, w: stage.w, h: stage.h }),
  });
}

// ================================================================ Jordan propagator grid
function initJordan(section, reduced, cleanups) {
  const root = $('.mx-jd', section);
  const grid = root && $('[data-o="grid"]', root);
  if (!grid) return;
  const o = (k) => $(`[data-o="${k}"]`, root);
  const stamp = o('stamp'), term = o('term'), tIn = $('#mx-jd-t', root);
  const J = { d: 5, lam: -0.7, t: 1, cells: [], built: false, timers: [], hover: null };
  const fact = (k) => { let f = 1; for (let i = 2; i <= k; i++) f *= i; return f; };
  const val = (k) => (k < 0 ? 0 : (Math.exp(J.lam * J.t) * J.t ** k) / fact(k));
  const fmtCell = (v) => {
    const a = Math.abs(v);
    if (a === 0) return '0';
    const s = a >= 100 ? a.toFixed(0) : a >= 10 ? a.toFixed(1) : a >= 0.01 ? a.toFixed(J.d === 2 ? 4 : 3) : a.toExponential(J.d === 2 ? 2 : 0);
    return (v < 0 ? '−' : '') + s.replace('e-', 'e−');
  };
  const sup = (k) => (k === 0 ? '' : k === 1 ? ' t' : ` t<sup>${k}</sup>/${k}!`);
  const coarse = matchMedia('(hover: none), (pointer: coarse)').matches;
  const restTerm = () => `<b>N<sup>${J.d}</sup> = 0</b> · the series stops after ${J.d} term${J.d > 1 ? 's' : ''} · ${coarse ? 'tap' : 'hover'} a cell`;
  // numbers only where a cell is wide enough to hold them at 11 px; the heat colours always show
  const fitText = () => { const w = grid.clientWidth / J.d; grid.classList.toggle('is-tiny', w > 0 && w < 46); };
  const ro = new ResizeObserver(fitText);
  ro.observe(grid);
  cleanups.push(() => ro.disconnect());

  function clearTimers() { J.timers.forEach(clearTimeout); J.timers = []; }
  /** (Re)create the d×d cells; with `hold` they wait invisible for run(). */
  function build(hold) {
    clearTimers();
    J.built = false; J.hover = null;
    grid.textContent = '';
    grid.style.setProperty('--d', String(J.d));
    grid.classList.toggle('is-d2', J.d === 2);
    fitText();
    J.cells = [];
    for (let i = 0; i < J.d; i++) {
      for (let j = 0; j < J.d; j++) {
        const c = el('span', { class: `mx-jd__cell${hold ? ' is-pre' : ''}`, 'data-k': String(j - i) });
        grid.append(c); J.cells.push(c);
      }
    }
    stamp.innerHTML = `N<sup>${J.d}</sup> = 0`;
    stamp.classList.toggle('is-on', !hold);
    update();
    if (!hold) { J.built = true; term.innerHTML = restTerm(); }
  }
  /** Light the superdiagonals one by one: I, then t N, t²/2! N², … until N^d = 0. */
  function run() {
    clearTimers();
    const per = J.d === 12 ? 90 : J.d === 5 ? 210 : 320;
    for (let k = 0; k < J.d; k++) {
      J.timers.push(setTimeout(() => {
        J.cells.forEach((c) => { if (+c.dataset.k === k) c.classList.remove('is-pre'); });
        term.innerHTML = `<b>+ ${k === 0 ? 'I' : `t<sup>${k}</sup>/${k}! · N<sup>${k}</sup>`}</b> · superdiagonal ${k} lights up`;
      }, 120 + k * per));
    }
    J.timers.push(setTimeout(() => {
      J.cells.forEach((c) => c.classList.remove('is-pre'));
      stamp.classList.add('is-on');
      J.built = true;
      term.innerHTML = restTerm();
    }, 240 + J.d * per));
  }

  function update() {
    const d = J.d;
    let vmax = 1e-12;
    for (let k = 0; k < d; k++) vmax = Math.max(vmax, Math.abs(val(k)));
    const lmax = Math.log10(vmax);
    J.cells.forEach((c) => {
      const k = +c.dataset.k, v = val(k);
      const zero = k < 0 || v === 0;
      c.classList.toggle('is-zero', zero);
      if (zero) {
        c.style.setProperty('--a', '0');
        c.textContent = d <= 5 ? '0' : '';
        c.classList.remove('is-dark');
        return;
      }
      const a = 0.1 + 0.8 * clamp((Math.log10(Math.abs(v)) + 5) / (lmax + 5));
      c.style.setProperty('--rgb', v > 0 ? '77, 243, 255' : '255, 79, 216');
      c.style.setProperty('--a', a.toFixed(3));
      c.classList.toggle('is-dark', a > 0.58);
      c.textContent = d <= 5 ? fmtCell(v) : '';
    });
    const set = (k, html) => { const n = o(k); if (n) n.innerHTML = html; };
    set('terms', String(d));
    const corner = val(d - 1);
    set('corner', Math.abs(corner) >= 0.01 || corner === 0 ? dn(corner, 3) : sciHTML(corner));
    // the finite sum against the browser's own scaling-and-squaring series
    const Mm = new Float64Array(d * d);
    for (let i = 0; i < d; i++) { Mm[i * d + i] = J.lam; if (i + 1 < d) Mm[i * d + i + 1] = 1; }
    const R = expmSeries(Mm, d, J.t);
    let err = 0;
    for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) err = Math.max(err, Math.abs(R[i * d + j] - val(j - i)));
    set('jderr', epsHTML(err));
    set('jdref', epsHTML(JCHECK[`${d}|${J.lam}`] ?? NaN));
    if (J.built) showBand(J.hover);
  }

  function showBand(k) {
    J.hover = k;
    J.cells.forEach((c) => c.classList.toggle('is-band', k != null && k >= 0 && +c.dataset.k === k));
    if (!J.built) return;
    if (k == null) { term.innerHTML = restTerm(); return; }
    term.innerHTML = k < 0
      ? 'Below the diagonal every power of N vanishes: <b>0</b>'
      : `Superdiagonal ${k}: <b>e<sup>λt</sup>${sup(k)}</b> = ${fmtCell(val(k))}${k === J.d - 1 ? ' · the corner, last term' : ''}`;
  }
  grid.addEventListener('pointerover', (e) => { const c = e.target.closest('.mx-jd__cell'); if (c) showBand(+c.dataset.k); });
  grid.addEventListener('click', (e) => { const c = e.target.closest('.mx-jd__cell'); if (c) showBand(+c.dataset.k); });
  // a tap fires pointerleave straight away: keep the tapped band on touch screens
  grid.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') showBand(null); });

  const segD = o('segd'), segL = o('segl');
  if (segD) bindSeg(segD, (v) => { J.d = +v; build(!reduced); if (!reduced) run(); });
  if (segL) bindSeg(segL, (v) => { J.lam = +v; update(); flash(); });
  if (tIn) bindRange(tIn, o('jdt'), (v) => { J.t = v; update(); }, (v) => dn(v, 2));
  function flash() {
    if (reduced) return;
    J.cells.forEach((c) => { if (+c.dataset.k >= 0) { c.classList.remove('is-flash'); void c.offsetWidth; c.classList.add('is-flash'); } });
  }

  build(!reduced);
  if (!reduced) {
    const io = seen(grid, () => run(), { threshold: 0.35 });
    cleanups.push(() => io.disconnect());
  }
  cleanups.push(clearTimers);
}

// ================================================================ Fibonacci powers (pinned)
function initFib(section, { reduced, gsap, ST, lenis, cleanups }) {
  const root = $('.mx-fib', section);
  const frame = root && $('.mx-fib__frame', root);
  const canvas = frame && $('.mx-fib__canvas', frame);
  if (!canvas) return;
  const f = (k) => $(`[data-f="${k}"]`, root);
  const panel = $('.mx-fib__panel', root), plot = $('.mx-ratio__plot', root), range = f('range');
  const N = 30;
  const F = [0, 1];
  for (let i = 2; i <= N + 2; i++) F.push(F[i - 1] + F[i - 2]);

  // squares k = 1 … N+1 with side F_k, attached right, up, left, down around the growing box;
  // each carries a quarter arc of the spiral (centre corner and start angle per direction)
  const SQ = [null], BOX = [null];
  let b0 = 0, c0 = 0, b1 = 1, c1 = 1; // box x0, y0, x1, y1 (y up)
  SQ.push({ x: 0, y: 0, s: 1, cx: 1, cy: 1, a0: Math.PI });
  BOX.push([b0, c0, b1, c1]);
  for (let k = 2; k <= N + 1; k++) {
    const s = F[k], dir = (k - 2) % 4;
    let sq;
    if (dir === 0) { sq = { x: b1, y: c0, s }; sq.cx = sq.x; sq.cy = sq.y + s; sq.a0 = -Math.PI / 2; b1 += s; }
    else if (dir === 1) { sq = { x: b0, y: c1, s }; sq.cx = sq.x; sq.cy = sq.y; sq.a0 = 0; c1 += s; }
    else if (dir === 2) { sq = { x: b0 - s, y: c0, s }; sq.cx = sq.x + s; sq.cy = sq.y; sq.a0 = Math.PI / 2; b0 -= s; }
    else { sq = { x: b0, y: c0 - s, s }; sq.cx = sq.x + s; sq.cy = sq.y + s; sq.a0 = Math.PI; c0 -= s; }
    SQ.push(sq); BOX.push([b0, c0, b1, c1]);
  }

  const S = { nf: reduced ? 8 : 1, nTarget: reduced ? 8 : 1, n: 0, mode: 'manual', st: null, tween: null, cam: null, panelW: 0, played: false };
  const cam = { x: 0, y: 0, s: 1 };
  let W = 1, H = 1;

  function camTarget(nf) {
    // frame every square drawn so far, including the one that is still growing in
    const kf = Math.floor(nf) + 1, grow = nf - Math.floor(nf) > 0.001 ? 1 : 0;
    const box = BOX[Math.min(kf + grow, N + 1)];
    const side = S.panelW > 0;
    const aw = (side ? W - S.panelW - 40 : W) * 0.84, ah = H * (side ? 0.8 : 0.66);
    const s = Math.min(aw / (box[2] - box[0]), ah / (box[3] - box[1]));
    return { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, s, ox: side ? (W - S.panelW - 24) / 2 : W / 2, oy: H / 2 + H * (side ? 0.04 : 0.1) };
  }

  function draw(g, now, rawDt, s) {
    const dt = Math.max(0, rawDt);
    if (S.mode === 'manual' && !S.tween) S.nf = reduced ? S.nTarget : damp(S.nf, S.nTarget, 6, dt);
    const nf = clamp(S.nf, 1, N);
    const T = camTarget(nf);
    if (!S.cam || reduced) { S.cam = T; Object.assign(cam, { x: T.x, y: T.y, s: T.s }); }
    else {
      cam.x = damp(cam.x, T.x, 7, dt); cam.y = damp(cam.y, T.y, 7, dt);
      cam.s = Math.exp(damp(Math.log(cam.s), Math.log(T.s), 7, dt));
    }
    const X = (x) => T.ox + (x - cam.x) * cam.s, Y = (y) => T.oy - (y - cam.y) * cam.s;
    g.clearRect(0, 0, s.w, s.h);
    const kf = Math.floor(nf) + 1, p = nf - Math.floor(nf);
    const last = Math.min(N + 1, kf + (p > 0.001 ? 1 : 0));
    // squares
    for (let k = 1; k <= last; k++) {
      const q = SQ[k], side = q.s * cam.s;
      if (side < 0.8) continue;
      const grow = k <= kf ? 1 : easeOut(clamp(p * 1.25));
      const x = X(q.x), y = Y(q.y + q.s);
      const newest = k === Math.min(kf, N + 1);
      g.fillStyle = newest ? 'rgba(77,243,255,0.06)' : 'rgba(140,107,255,0.025)';
      g.globalAlpha = grow;
      g.fillRect(x, y, side, side);
      g.strokeStyle = newest ? 'rgba(77,243,255,0.6)' : 'rgba(160,180,255,0.2)';
      g.lineWidth = newest ? 1.4 : 1;
      g.strokeRect(x + 0.5, y + 0.5, side - 1, side - 1);
      if (side > 30) {
        const fs = clamp(side * 0.2, 10, 76);
        g.font = `600 ${fs.toFixed(0)}px Unbounded, "Space Grotesk", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = newest ? 'rgba(238,241,250,0.95)' : `rgba(185,192,214,${clamp(0.18 + side / 900, 0.2, 0.5)})`;
        g.fillText(F[k].toLocaleString('en-US'), x + side / 2, y + side / 2);
      }
      g.globalAlpha = 1;
    }
    // spiral arcs (quarter circles), glowing; the growing square draws its arc as it appears
    g.lineCap = 'round';
    let tipX = 0, tipY = 0;
    for (let k = 1; k <= last; k++) {
      const q = SQ[k], r = q.s * cam.s;
      const frac = k <= kf ? 1 : easeOut(p);
      if (r < 0.4 && k < last) continue;
      const a1 = q.a0 + (Math.PI / 2) * frac, c = sig(clamp(k / (N + 1)));
      const segs = Math.max(4, Math.min(40, Math.ceil(r / 6)));
      for (const [w, al] of [[7, 0.12], [2, 0.95]]) {
        g.strokeStyle = rgbA(c, al); g.lineWidth = w;
        g.beginPath();
        for (let j = 0; j <= segs; j++) {
          const a = q.a0 + ((a1 - q.a0) * j) / segs;
          const xx = X(q.cx + q.s * Math.cos(a)), yy = Y(q.cy + q.s * Math.sin(a));
          if (j) g.lineTo(xx, yy); else g.moveTo(xx, yy);
        }
        g.stroke();
      }
      tipX = X(q.cx + q.s * Math.cos(a1)); tipY = Y(q.cy + q.s * Math.sin(a1));
    }
    const pulse = reduced ? 1 : 0.6 + 0.4 * Math.sin(now * 3.2);
    g.save(); g.shadowColor = '#4df3ff'; g.shadowBlur = 18 * pulse; g.fillStyle = '#eef1fa';
    g.beginPath(); g.arc(tipX, tipY, 3.6, 0, TAU); g.fill(); g.restore();
    setN(Math.round(nf));
  }

  let PW = 0, PHh = 0;
  const stage = createStage(frame, {
    canvas, draw, continuous: !reduced,
    onResize(s) {
      W = s.w; H = s.h;
      const pr = panel && getComputedStyle(panel).position === 'absolute';
      S.panelW = pr ? panel.offsetWidth : 0;
      S.cam = null;
      drawPlot(true);
    },
  });
  cleanups.push(() => stage.destroy());

  // ---------------------------------------------------------------- panel
  const cells = ['a', 'b', 'c', 'd'].map(f);
  const shown = [0, 0, 0, 0];
  function setN(n) {
    n = clamp(n, 1, N);
    if (n === S.n) return;
    const prev = S.n;
    S.n = n;
    const vals = [F[n + 1], F[n], F[n], F[n - 1]];
    if (S.tweenVals) S.tweenVals.kill();
    if (gsap && !reduced && prev) {
      const obj = { a: shown[0], b: shown[1], c: shown[2], d: shown[3] };
      S.tweenVals = gsap.to(obj, {
        a: vals[0], b: vals[1], c: vals[2], d: vals[3], duration: 0.42, ease: 'power2.out',
        onUpdate: () => { ['a', 'b', 'c', 'd'].forEach((k, i) => { shown[i] = obj[k]; cells[i].textContent = Math.round(obj[k]).toLocaleString('en-US'); }); },
      });
    } else vals.forEach((v, i) => { shown[i] = v; if (cells[i]) cells[i].textContent = v.toLocaleString('en-US'); });
    // a changed value ticks (restarting the CSS animation forces a layout per cell: not for the first value,
    // set when the chapter is initialised, usually far from the viewport)
    if (prev) cells.forEach((c) => { if (!c || reduced) return; c.classList.remove('is-tick'); void c.offsetWidth; c.classList.add('is-tick'); });
    const set = (k, html) => { const node = f(k); if (node) node.innerHTML = html; };
    set('n', String(n)); set('n2', String(n)); set('nn', String(n));
    set('sr', `A to the power ${n} equals ${vals.map((v) => v.toLocaleString('en-US')).join(', ')}`);
    const r = F[n + 1] / F[n];
    const rs = r.toFixed(10), ps = PHI.toFixed(10);
    let lock = 0;
    while (lock < rs.length && rs[lock] === ps[lock]) lock++;
    set('ratio', `<span class="is-lock">${rs.slice(0, lock)}</span>${rs.slice(lock)}`);
    const err = PSI ** n / F[n];
    const sideEl = f('side');
    if (sideEl) { sideEl.innerHTML = `${err > 0 ? 'above' : 'below'} <i class="mx-var">ϕ</i>`; sideEl.classList.toggle('is-below', err < 0); }
    set('err', sciHTML(err));
    const big = (v) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : Math.abs(v) >= 1 ? minus(v.toFixed(3)) : Math.abs(v) >= 1e-3 ? minus(v.toFixed(4)) : sciHTML(v));
    set('phin', big(PHI ** n)); set('psin', big(PSI ** n));
    const binet = (PHI ** n - PSI ** n) / Math.sqrt(5);
    set('binet', binet >= 1000 ? Math.round(binet).toLocaleString('en-US') : binet.toFixed(3));
    set('sq', F[n + 1].toLocaleString('en-US'));
    set('sqr', (F[n + 1] / F[n]).toFixed(3));
    set('note', n === 8 ? 'the last power printed on FP · p.&nbsp;10' : n === 4 ? 'FP · p.&nbsp;10 prints A<sup>4</sup> as [5 2]<sup>⊤</sup>[3 2]<sup>⊤</sup>' : n === 1 ? 'A itself: F<sub>2</sub>, F<sub>1</sub>, F<sub>1</sub>, F<sub>0</sub>' : '');
    if (range && +range.value !== n) { range.value = String(n); paintRange(range); }
    drawPlot();
  }

  // convergence plot: log10 |F(n+1)/F(n) − ϕ| = log10 |ψ|^n / F(n), alternating sides
  function drawPlot(measure = false) {
    if (!plot) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = (measure && plot.clientWidth) || PW, h = (measure && plot.clientHeight) || PHh;
    if (!w || !h) return;
    if (w !== PW || h !== PHh) { PW = w; PHh = h; plot.width = Math.round(w * dpr); plot.height = Math.round(h * dpr); }
    const g = plot.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const L = 42, R = 6, T = 8, B = 16;
    const xs = (n) => L + ((n - 1) / (N - 1)) * (w - L - R);
    const ys = (lv) => T + (-lv / 14) * (h - T - B);
    g.strokeStyle = 'rgba(160,180,255,0.12)'; g.lineWidth = 1;
    g.font = `500 11px ${MONO}`; g.fillStyle = 'rgba(125,134,163,0.9)'; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (const lv of [0, -6, -12]) {
      const y = Math.round(ys(lv)) + 0.5;
      g.beginPath(); g.moveTo(L, y); g.lineTo(w - R, y); g.stroke();
      g.fillText(lv ? `1e${minus(String(lv))}` : '1', L - 5, y);
    }
    g.textBaseline = 'top';
    // the end labels align inwards so they are never cut by the canvas edge
    for (const n of [1, 10, 20, 30]) { g.textAlign = n === 1 ? 'left' : n === N ? 'right' : 'center'; g.fillText(`n ${n}`, n === N ? w - R : xs(n), h - B + 4); }
    g.strokeStyle = 'rgba(238,241,250,0.25)';
    g.beginPath();
    for (let n = 1; n <= N; n++) { const lv = Math.log10(Math.abs(PSI ** n / F[n])); if (n === 1) g.moveTo(xs(n), ys(lv)); else g.lineTo(xs(n), ys(lv)); }
    g.stroke();
    for (let n = 1; n <= N; n++) {
      const e = PSI ** n / F[n], lv = Math.log10(Math.abs(e));
      const on = n <= S.n;
      g.fillStyle = rgbA(e > 0 ? MAGENTA : CYAN, on ? 0.95 : 0.22);
      g.beginPath(); g.arc(xs(n), ys(lv), n === S.n ? 3.6 : 2.1, 0, TAU); g.fill();
      if (n === S.n) { g.strokeStyle = 'rgba(238,241,250,0.9)'; g.lineWidth = 1; g.beginPath(); g.arc(xs(n), ys(lv), 6.5, 0, TAU); g.stroke(); }
    }
  }

  // ---------------------------------------------------------------- controls
  // the matrix follows the scroll silently; a change the visitor asks for (buttons, slider) is announced once
  const sayEl = f('say');
  let sayT = 0;
  cleanups.push(() => clearTimeout(sayT));
  const say = (n) => {
    if (!sayEl) return;
    clearTimeout(sayT);
    sayT = setTimeout(() => { sayEl.textContent = `A to the power ${n} equals ${[F[n + 1], F[n], F[n], F[n - 1]].map((v) => v.toLocaleString('en-US')).join(', ')}`; }, 350);
  };
  function gotoN(n) {
    n = clamp(Math.round(n), 1, N);
    say(n);
    if (S.mode === 'pin' && S.st) {
      const y = S.st.start + ((n - 1) / (N - 1)) * (S.st.end - S.st.start) + 1;
      if (lenis) lenis.scrollTo(y, { duration: 0.7 }); else window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
      return;
    }
    S.tween?.kill(); S.tween = null;
    S.nTarget = n;
    if (reduced) { S.nf = n; setN(n); }
    stage.invalidate();
  }
  $$('.mx-fib__step', root).forEach((b) => b.addEventListener('click', () => gotoN(S.n + (+b.dataset.step || 0))));
  range?.addEventListener('input', () => gotoN(+range.value));

  // ---------------------------------------------------------------- scroll: pin on large screens
  let mm = null;
  if (!reduced && gsap && ST && gsap.matchMedia) {
    mm = gsap.matchMedia();
    mm.add('(min-width: 761px) and (min-height: 561px)', () => {
      S.mode = 'pin';
      S.st = ST.create({
        trigger: root, start: 'top top', end: '+=230%', pin: true, anticipatePin: 1,
        onUpdate: (self) => { S.nf = 1 + self.progress * (N - 1); },
      });
      return () => { S.st?.kill(); S.st = null; S.mode = 'manual'; S.nTarget = S.n || 1; };
    });
    cleanups.push(() => mm.revert());
  }
  if (S.mode !== 'pin') {
    root.classList.add('is-static');
    if (!reduced && gsap) {
      // small screens: count up to the last printed power once, then hand over to the controls
      const io = seen(canvas, () => {
        if (S.played || S.mode === 'pin') return;
        S.played = true; io.disconnect();
        S.tween = gsap.fromTo(S, { nf: 1 }, { nf: 8, duration: 3.4, ease: 'power1.inOut', onComplete: () => { S.nTarget = 8; S.tween = null; } });
      }, { threshold: 0.4, once: false });
      cleanups.push(() => io.disconnect());
    }
  }
  cleanups.push(() => { S.tween?.kill(); S.tweenVals?.kill(); });
  setN(reduced ? 8 : 1);
  stage.invalidate();
}

// ================================================================ printed vs standard: guide the eye
/** As each card comes into view, the printed (amber) term lights up, then the standard (cyan) one answers. */
function initErrata(section, reduced, cleanups) {
  const cards = $$('.mx-err__card', section);
  if (!cards.length || reduced || !('IntersectionObserver' in window)) return;
  const light = (c) => {
    c.classList.toggle('is-lit', false);
    void c.offsetWidth; // restart the CSS animation
    c.classList.toggle('is-lit', true);
  };
  const io = seen(cards, light, { threshold: 0.6 });
  cards.forEach((c) => {
    let last = 0;
    c.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || performance.now() - last < 1800) return;
      last = performance.now();
      light(c);
    });
  });
  cleanups.push(() => io.disconnect());
}
