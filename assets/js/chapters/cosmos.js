// Chapter 05 — DLCosmos · the equilibrium engine.
//
// A nine-state DLCOSMOS in the layout of the p. 1 hand drawing of
// WORMPROPAGATION_PRIME: core A–F complete and bidirectional, terminal points
// G, H, I on A, C, E (CROSSDL_DERIVATIVES) — 36 directed links, c(c−1)+2s.
// Each node holds a 2-D state (as in Cycle 24's DLCOSMOS). The map is computed
// live (illustrative, not trained weights):
//     x_v ← σ(u_v + q/|N(v)| Σ W_uv x_u),  W_uv a signed permutation,
// so q is exactly the ∞-norm Lipschitz bound and the certificate r/(1 − q) is honest.
// Solvers as in Cycle 24: Picard x ← F(x) (map calls = steps + 1) and the
// safeguarded Newton step (I − J)Δ = F(x) − x with an 18 × 18 dense solve,
// α ∈ {1, ½, ¼}, accepted only if ‖F(z) − z‖ ≤ ‖F(p) − p‖ (else fall back to p).
// Clamps pin observed nodes to their observations (nonexpansive).
// Also: the Cycle 24 ledger (exact numbers, results/dlcosmos/summary.json), the
// drawing's ink-in reveal and the derivation rail.

import { createStage } from '../core/stage.js';
import { clamp, lerp, damp, TAU, rng, bindRange, bindSeg, tip, el, $, $$, isTouch } from '../core/utils.js';

// ---------------------------------------------------------------- graph
const NM = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
const KIND = [0, 1, 0, 1, 0, 1, 2, 2, 2];                 // 0 data node · 1 latent node · 2 terminal point
const KIND_NAME = ['data node', 'latent node', 'terminal point'];
const RGB = [[77, 243, 255], [140, 107, 255], [255, 79, 216]];
const LIME = [195, 255, 74], RED = [255, 93, 108], AMBER = [255, 181, 71], WHITE = [238, 241, 250];
const CLAMPABLE = KIND.map((k) => k !== 1);
// positions in the coordinates of the p. 1 drawing (1000 × 694 px, measured); terminals added outside
const POS = [[0.49, 0.048], [0.706, 0.386], [0.97, 0.814], [0.493, 0.81], [0.028, 0.814], [0.283, 0.39], [0.49, -0.215], [1.035, 1.075], [-0.035, 1.075]];
const ASPECT = 0.694;
const N = 9, D = 18;
const EDGES = [];
for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (i !== j) EDGES.push([i, j]);
for (const [p, c] of [[0, 6], [2, 7], [4, 8]]) EDGES.push([p, c], [c, p]);
const NE = EDGES.length;
const INC = Array.from({ length: N }, () => []);
EDGES.forEach(([, t], e) => INC[t].push(e));
const DEG = INC.map((a) => a.length);
const INTRO_ORDER = [0, 4, 2, 5, 1, 3, 6, 8, 7];
const ORDER_AT = INTRO_ORDER.reduce((o, n, k) => { o[n] = k; return o; }, []);
const TOL = 1e-10;
const MAXK = { picard: 400, newton: 40 };
const NT = { 1: '1', 0.5: '½', 0.25: '¼' };

// link matrices W_uv = Q_v R Q_u^T: a 90° turn seen through per-node signed permutations
const SP = [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0], [1, 0, 0, -1], [0, 1, 1, 0], [-1, 0, 0, 1], [0, -1, -1, 0]];
const GAUGE = [0, 4, 1, 6, 3, 5, 2, 7, 1];
const mul2 = (p, q) => [p[0] * q[0] + p[1] * q[2], p[0] * q[1] + p[1] * q[3], p[2] * q[0] + p[3] * q[2], p[2] * q[1] + p[3] * q[3]];
const tr2 = (p) => [p[0], p[2], p[1], p[3]];
const WT = new Float64Array(NE * 4);
EDGES.forEach(([s, t], e) => WT.set(mul2(mul2(SP[GAUGE[t]], [0, -1, 1, 0]), tr2(SP[GAUGE[s]])), e * 4));

// Cycle 24 DLCOSMOS ledger: ranges over seeds 113/227 × free/clamped batches (results/dlcosmos/summary.json)
const LEDGER = {
  6: { c: 4, s: 2, links: 16, params: 220, n: [['0.0159', '0.0171'], ['0.0135', '0.0145']], ratio: '3.79–4.84×', jac: '208–232',
    picard: ['15–17', '16–18', 18, '11.6–13.4'], anderson: ['14–15', '28–30', 30, '22.2–26.4'], newton: ['4', '9', 9, '50.6–59.2'] },
  9: { c: 6, s: 3, links: 36, params: 450, n: [['0.0317', '0.0333'], ['0.0238', '0.0249']], ratio: '4.41–5.11×', jac: '224–256',
    picard: ['15–16', '16–17', 17, '21.7–23.3'], anderson: ['13–15', '26–30', 30, '42.8–48.5'], newton: ['4', '9', 9, '100.2–114.7'] },
  12: { c: 8, s: 4, links: 64, params: 760, n: [['0.0357', '0.0370'], ['0.0257', '0.0272']], ratio: '2.40–4.39×', jac: '235–243',
    picard: ['17', '18', 18, '39.0–72.7'], anderson: ['13–14', '26–28', 28, '62.8–85.4'], newton: ['4', '9', 9, '167.2–174.3'] },
};

// ---------------------------------------------------------------- helpers
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const mixc = (a, b, t, out) => { for (let k = 0; k < 3; k++) out[k] = Math.round(lerp(a[k], b[k], t)); return out; };
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;
const backOut = (t) => { const c = 1.7; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
function sci(v, html = true) {
  if (v == null || Number.isNaN(v)) return '—';
  if (!Number.isFinite(v) || Math.abs(v) >= 1e6) return '→ ∞';
  if (v === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(v)));
  if (e >= -2 && e <= 2) return v.toFixed(Math.max(0, 3 - e));
  const m = (v / 10 ** e).toFixed(1);
  if (html) return `${m} × 10<sup>${e < 0 ? '−' : ''}${Math.abs(e)}</sup>`;
  return `${m}×10${String(e).replace(/./g, (ch) => SUP[ch] || ch)}`;
}
function makeSprite(c) {
  const S = 64, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.12, rgb(c, 0.95));
  grad.addColorStop(0.4, rgb(c, 0.26));
  grad.addColorStop(1, rgb(c, 0));
  g.fillStyle = grad; g.fillRect(0, 0, S, S);
  return cv;
}

export default function init(section, site = {}) {
  const reduced = !!site.reduced;
  const gsap = site.gsap || window.gsap;
  const ST = site.ScrollTrigger || window.ScrollTrigger;
  const touch = isTouch();
  const q$ = (sel) => $(sel, section);

  const stageEl = q$('.cos-stage');
  const canvas = q$('.cos-stage canvas');
  const insp = q$('.cos-insp');
  const keyEl = q$('.cos-stage__key');
  if (!stageEl || !canvas || !insp) return {};

  // ---------------------------------------------------------------- model state
  const M = { q: 0.8, sig: 1, seed: 7, ver: 1, u: new Float64Array(D), obs: new Float64Array(D), clamp: new Uint8Array(N) };
  const ZB = new Float64Array(D), FB = new Float64Array(D);
  function makeDrive(seed) {
    const r = rng(seed * 7919 + 13);
    for (let i = 0; i < N; i++) {
      const a = r() * TAU, m = 0.36 + r() * 0.26;
      M.u[2 * i] = m * Math.cos(a); M.u[2 * i + 1] = m * Math.sin(a);
      const b = r() * TAU, o = 0.7 + r() * 0.16;
      M.obs[2 * i] = o * Math.cos(b); M.obs[2 * i + 1] = o * Math.sin(b);
    }
  }
  makeDrive(M.seed);

  /** out = F(x); z (optional) receives the pre-activation. */
  function mapF(x, out, z) {
    for (let i = 0; i < N; i++) {
      const o = 2 * i;
      if (M.clamp[i]) { out[o] = M.obs[o]; out[o + 1] = M.obs[o + 1]; if (z) { z[o] = 0; z[o + 1] = 0; } continue; }
      let a = 0, b = 0;
      for (const e of INC[i]) {
        const s = 2 * EDGES[e][0], w = 4 * e;
        a += WT[w] * x[s] + WT[w + 1] * x[s + 1];
        b += WT[w + 2] * x[s] + WT[w + 3] * x[s + 1];
      }
      const g = M.q / DEG[i];
      a = M.u[o] + g * a; b = M.u[o + 1] + g * b;
      if (z) { z[o] = a; z[o + 1] = b; }
      out[o] = M.sig ? Math.tanh(a) : a; out[o + 1] = M.sig ? Math.tanh(b) : b;
    }
    return out;
  }
  /** J = ∂F/∂x (18 × 18, row-major); clamped rows are zero. */
  function jacobian(x, J) {
    J.fill(0);
    mapF(x, FB, ZB);
    for (let i = 0; i < N; i++) {
      if (M.clamp[i]) continue;
      const g = M.q / DEG[i];
      const d0 = M.sig ? 1 - FB[2 * i] ** 2 : 1, d1 = M.sig ? 1 - FB[2 * i + 1] ** 2 : 1;
      for (const e of INC[i]) {
        const s = 2 * EDGES[e][0], w = 4 * e, r0 = 2 * i * D, r1 = r0 + D;
        J[r0 + s] += d0 * g * WT[w]; J[r0 + s + 1] += d0 * g * WT[w + 1];
        J[r1 + s] += d1 * g * WT[w + 2]; J[r1 + s + 1] += d1 * g * WT[w + 3];
      }
    }
    return J;
  }
  const LA = new Float64Array(D * D), LB = new Float64Array(D);
  /** Solve (I − J) d = r by Gaussian elimination with partial pivoting. */
  function newtonSolve(J, r, d) {
    for (let k = 0; k < D * D; k++) LA[k] = -J[k];
    for (let k = 0; k < D; k++) LA[k * D + k] += 1;
    LB.set(r);
    for (let k = 0; k < D; k++) {
      let p = k, best = Math.abs(LA[k * D + k]);
      for (let i = k + 1; i < D; i++) { const v = Math.abs(LA[i * D + k]); if (v > best) { best = v; p = i; } }
      if (!(best > 1e-12)) return false;
      if (p !== k) {
        for (let j = 0; j < D; j++) { const t = LA[k * D + j]; LA[k * D + j] = LA[p * D + j]; LA[p * D + j] = t; }
        const t = LB[k]; LB[k] = LB[p]; LB[p] = t;
      }
      const piv = LA[k * D + k];
      for (let i = k + 1; i < D; i++) {
        const f = LA[i * D + k] / piv;
        if (f === 0) continue;
        for (let j = k; j < D; j++) LA[i * D + j] -= f * LA[k * D + j];
        LB[i] -= f * LB[k];
      }
    }
    for (let i = D - 1; i >= 0; i--) {
      let s = LB[i];
      for (let j = i + 1; j < D; j++) s -= LA[i * D + j] * d[j];
      d[i] = s / LA[i * D + i];
    }
    for (let i = 0; i < D; i++) if (!Number.isFinite(d[i])) return false;
    return true;
  }
  const resid = (x, fx) => { let m = 0; for (let k = 0; k < D; k++) m = Math.max(m, Math.abs(fx[k] - x[k])); return m; };
  const pin = (x) => { for (let i = 0; i < N; i++) if (M.clamp[i]) { x[2 * i] = M.obs[2 * i]; x[2 * i + 1] = M.obs[2 * i + 1]; } return x; };
  const cfgKey = () => `${M.q.toFixed(2)}|${M.sig}|${M.seed}|${Array.from(M.clamp).join('')}`;

  // a fixed point of the current map (pure Newton from zero) for the needle targets
  const XS = { ok: false, ver: 0, x: new Float64Array(D) };
  const FS = new Float64Array(D), JS = new Float64Array(D * D), DS = new Float64Array(D), RS = new Float64Array(D);
  function fixedPoint() {
    if (XS.ver === M.ver) return XS;
    XS.ver = M.ver; XS.ok = false;
    const x = XS.x; x.fill(0); pin(x);
    for (let it = 0; it < 60; it++) {
      mapF(x, FS);
      const r = resid(x, FS);
      if (!Number.isFinite(r)) return XS;
      if (r < 1e-13) { XS.ok = true; return XS; }
      jacobian(x, JS);
      for (let k = 0; k < D; k++) RS[k] = FS[k] - x[k];
      if (!newtonSolve(JS, RS, DS)) return XS;
      for (let k = 0; k < D; k++) x[k] += DS[k];
      pin(x);
    }
    return XS;
  }

  // ---------------------------------------------------------------- run state
  const R = {
    active: false, solver: 'picard', cold: true, key: '', playing: false, stepOnce: false, inflight: false,
    x: new Float64Array(D), fx: new Float64Array(D), nx: new Float64Array(D), nfx: new Float64Array(D),
    k: 0, calls: 0, jac: 0, shown: [0, 0, null], res: [], status: 'idle', t: 0, T: 0.5, alpha: null,
    J: new Float64Array(D * D), dl: new Float64Array(D), rv: new Float64Array(D), hasJ: false,
  };
  const P = new Float64Array(D), FP = new Float64Array(D), Z = new Float64Array(D), FZ = new Float64Array(D);
  const last = { picard: null, newton: null };
  const disp = new Float64Array(D);
  const S = {
    intro: reduced ? 1 : 0, introOn: reduced, sketchA: reduced ? 0.1 : 0, hover: -1, down: null, flow: 0, wave: -1,
    chartX: 12, time: 0, auto: !reduced, userTouched: false, domDirty: true, chartDirty: true, matDirty: true,
    tw: null, amb: 0, ambE: -1, ambT: 0, ready: false, hint: '', flash: 0, flashC: WHITE, agree: -1,
  };
  const trails = Array.from({ length: N }, () => ({ xs: new Float32Array(48), ys: new Float32Array(48), n: 0, head: 0 }));
  function clearTrails() { trails.forEach((tr) => { tr.n = 0; tr.head = 0; }); }
  function pushTrail(i, x, y) {
    const tr = trails[i];
    const prev = (tr.head + 47) % 48;
    if (tr.n && Math.hypot(tr.xs[prev] - x, tr.ys[prev] - y) < 0.004) return;
    tr.xs[tr.head] = x; tr.ys[tr.head] = y; tr.head = (tr.head + 1) % 48; tr.n = Math.min(48, tr.n + 1);
  }

  function startRun(solver = R.solver, cold = true, play = true) {
    S.tw = null;
    R.solver = solver; R.cold = cold; R.key = cfgKey();
    if (cold) { R.x.fill(0); clearTrails(); } else R.x.set(disp);
    pin(R.x);
    mapF(R.x, R.fx);
    R.calls = 1; R.k = 0; R.jac = 0; R.alpha = null; R.hasJ = false; R.shown = [1, 0, null];
    R.res = [resid(R.x, R.fx)];
    R.active = true; R.status = 'run'; R.inflight = false; R.t = 0; R.stepOnce = false;
    S.chartDirty = S.matDirty = S.domDirty = true;
    if (!checkStop()) {
      R.playing = play;
      if (reduced && play) finishInstantly();
    }
    stage.invalidate();
  }
  function prepareStep() {
    const r0 = R.res[0] || 1, rk = R.res[R.res.length - 1];
    if (R.solver === 'picard') {
      R.nx.set(R.fx);
      mapF(R.nx, R.nfx); R.calls++;
      const ratio = Math.max(1e-16, rk / r0);
      R.T = clamp(Math.min(0.62 * ratio ** 0.3, 0.62 * 0.94 ** R.k), 0.006, 0.62);
    } else {
      P.set(R.fx);                                   // damped Picard candidate, β = 1
      mapF(P, FP); R.calls++;
      const rp = resid(P, FP);
      jacobian(R.x, R.J); R.jac++; R.hasJ = true;
      for (let k = 0; k < D; k++) R.rv[k] = R.fx[k] - R.x[k];
      let accepted = null;
      if (newtonSolve(R.J, R.rv, R.dl)) {
        for (const a of [1, 0.5, 0.25]) {
          for (let k = 0; k < D; k++) Z[k] = R.x[k] + a * R.dl[k];
          pin(Z); mapF(Z, FZ); R.calls++;
          const rz = resid(Z, FZ);
          if (Number.isFinite(rz) && rz <= rp) { accepted = a; R.nx.set(Z); R.nfx.set(FZ); break; }
        }
      } else R.dl.fill(0);
      if (accepted == null) { R.nx.set(P); R.nfx.set(FP); }
      R.alpha = accepted;
      R.T = R.k > 8 ? 0.5 : 1.25;
    }
    R.inflight = true; R.t = 0;
    S.matDirty = true; S.domDirty = true;
  }
  function commitStep() {
    R.x.set(R.nx); R.fx.set(R.nfx); R.k++; R.inflight = false; R.shown = [R.calls, R.jac, R.alpha];
    R.res.push(resid(R.x, R.fx));
    S.flow = 1; S.chartDirty = S.domDirty = true;
    if (checkStop()) return;
    if (R.stepOnce) { R.playing = false; R.stepOnce = false; }
  }
  function checkStop() {
    const r = R.res[R.res.length - 1];
    let st = null;
    if (!Number.isFinite(r) || r > 1e4) st = 'diverged';
    else if (M.q < 1 && r / (1 - M.q) <= TOL) st = 'certified';
    else if (M.q >= 1 && r <= 1e-13) st = 'fixed';
    else if (R.k >= MAXK[R.solver]) st = M.q < 1 && r < (R.res[R.k - 20] ?? Infinity) ? 'slow' : 'stalled';
    if (!st) return false;
    R.status = st; R.playing = false; R.active = false; R.inflight = false;
    last[R.solver] = { res: R.res.slice(), key: R.key, k: R.k, calls: R.calls, cold: R.cold, status: st };
    onFinish();
    return true;
  }
  function finishInstantly() {
    let guard = 0;
    while (R.active && guard++ < 400) { prepareStep(); commitStep(); }
  }
  function stepClick() {
    S.userTouched = true; S.auto = false;
    if (!R.active) { startRun(R.solver, true, false); if (!R.active) return; }
    if (reduced) {
      if (!R.inflight) prepareStep();
      commitStep();
      S.domDirty = true; stage.invalidate();
      return;
    }
    if (R.inflight && R.stepOnce) {         // the previous step is still animating: land it now
      commitStep();
      if (!R.active) { S.domDirty = true; stage.invalidate(); return; }
    }
    R.stepOnce = true;                      // finish the current (or next) step, then pause
    if (!R.playing) R.playing = true;
    if (!R.inflight) prepareStep();
    S.domDirty = true; stage.invalidate();
  }
  function solveClick() {
    S.userTouched = true; S.auto = false;
    if (R.active && R.playing) { R.playing = false; S.domDirty = true; return; }
    if (R.active) { R.playing = true; R.stepOnce = false; if (reduced) finishInstantly(); S.domDirty = true; stage.invalidate(); return; }
    startRun(R.solver, true);
  }
  function resetClick() {
    S.userTouched = true; S.auto = false;
    R.active = false; R.playing = false; R.inflight = false; R.status = 'idle'; R.res = []; R.k = 0; R.calls = 0; R.jac = 0; R.alpha = null; R.hasJ = false; R.shown = [0, 0, null];
    const to = new Float64Array(D); pin(to);
    if (reduced) { R.x.set(to); clearTrails(); } else { S.tw = { from: Float64Array.from(disp), to, t: 0, T: 0.55 }; R.x.set(to); }
    mapF(R.x, R.fx);
    S.chartDirty = S.matDirty = S.domDirty = true;
    stage.invalidate();
  }
  function configChanged(cold = false) {
    M.ver++;
    S.matDirty = true;
    if (!S.ready) return;
    S.userTouched = true; S.auto = false;
    startRun(R.solver, cold);
  }

  // ---------------------------------------------------------------- stage + layout
  const SPR = { k: RGB.map(makeSprite), lime: makeSprite(LIME), red: makeSprite(RED), amber: makeSprite(AMBER), white: makeSprite(WHITE) };
  const sketch = new Image();
  let sketchOk = false;
  sketch.decoding = 'async';
  sketch.onload = () => { sketchOk = true; stage.invalidate(); };
  sketch.src = 'assets/img/cosmos/dlcosmos-hand-p1.webp';

  const nodes = POS.map((p, i) => ({ i, u: p[0], v: p[1], x: 0, y: 0, r: 20, pop: reduced ? 1 : 0, lit: 0, res: 1 }));
  const G = { ox: 0, oy: 0, rw: 1, cx: 0, cy: 0, small: false, rect: [0, 0, 1, 1] };
  const EG = new Float32Array(NE * 10);   // x0 y0 cx cy x1 y1 · arrow tip x y · angle · length
  const JIT = new Float32Array(NE).map((_, e) => ((e * 0.61803) % 1));

  const stage = createStage(stageEl, {
    canvas,
    draw,
    onResize: layout,
    onPointer,
  });

  function layout(s) {
    const overlay = getComputedStyle(insp).position === 'absolute';
    const small = !overlay;
    G.small = s.w < 700;
    const inspW = overlay ? (insp.offsetWidth || 318) + 26 : 0;
    const ax0 = small ? 10 : 18, ax1 = s.w - inspW - (small ? 10 : 18);
    // keep the top node clear of the label and hint when the graph area is narrow
    const ay0 = small ? 50 : ax1 - ax0 < 820 ? 60 : 22;
    let ay1 = s.h - (small ? 74 : 38);
    // single-column layouts put the key at the foot of the stage (two rows on phones): keep the terminals above it
    if (keyEl && keyEl.offsetParent === stageEl && keyEl.offsetHeight > 0 && keyEl.offsetTop > s.h * 0.5) ay1 = Math.min(ay1, keyEl.offsetTop - 6);
    const umin = -0.035, umax = 1.035, vmin = -0.215, vmax = 1.075;
    let pad = 34;
    let rw = Math.min((ax1 - ax0 - 2 * pad) / (umax - umin), (ay1 - ay0 - 2 * pad) / (ASPECT * (vmax - vmin)));
    // the dials carry the concept (needle = state, ○ = fixed point, arc = residual): large enough to read
    const r = clamp(rw * 0.044, 14, 32);
    pad = r + 10;
    rw = Math.max(60, Math.min((ax1 - ax0 - 2 * pad) / (umax - umin), (ay1 - ay0 - 2 * pad) / (ASPECT * (vmax - vmin))));
    G.rw = rw;
    // narrow stages are taller than the drawing: let it stand up to 30% taller
    const rh = rw * ASPECT * clamp((ay1 - ay0 - 2 * pad) / (rw * ASPECT * (vmax - vmin)), 1, 1.3);
    G.ox = (ax0 + ax1) / 2 - rw * (umin + umax) / 2;
    G.oy = (ay0 + ay1) / 2 - rh * (vmin + vmax) / 2;
    G.rect = [G.ox, G.oy, rw, rh];
    let sx = 0, sy = 0;
    for (const nd of nodes) {
      nd.x = G.ox + nd.u * rw; nd.y = G.oy + nd.v * rh;
      nd.r = KIND[nd.i] === 2 ? r * 0.82 : r;
      if (nd.i < 6) { sx += nd.x; sy += nd.y; }
    }
    G.cx = sx / 6; G.cy = sy / 6;
    // curve geometry, after the drawing: corner pairs bow outward (dome, sagging base), the rest split in two
    EDGES.forEach(([s0, t0], e) => {
      const a = nodes[Math.min(s0, t0)], b = nodes[Math.max(s0, t0)];
      const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
      let nx = -dy / L, ny = dx / L;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (nx * (mx - G.cx) + ny * (my - G.cy) < 0) { nx = -nx; ny = -ny; }
      const lo = Math.min(s0, t0), hi = Math.max(s0, t0);
      const corner = lo % 2 === 0 && hi % 2 === 0 && hi < 6;
      const sat = hi >= 6;
      let bend = 0, spread = 0.075;
      if (corner) { bend = lo === 2 || hi === 2 ? (lo === 0 ? 0.36 : 0.15) : 0.36; spread = 0.045; }
      if (lo === 2 && hi === 4) { bend = 0.15; spread = 0.04; }
      if (sat) { spread = 0.2; }
      const k = bend + (s0 < t0 ? spread : -spread);
      const cx = mx + nx * L * k, cy = my + ny * L * k;
      const S0 = nodes[s0], T0 = nodes[t0];
      const len = L * (1 + Math.abs(k) * 0.6);
      const ta = clamp((S0.r + 3) / len, 0, 0.4), tb = 1 - clamp((T0.r + 6) / len, 0, 0.4);
      // blossom of the quadratic: sub-curve [ta, tb]
      const bx = (u1, u2) => (1 - u1) * (1 - u2) * S0.x + ((1 - u1) * u2 + u1 * (1 - u2)) * cx + u1 * u2 * T0.x;
      const by = (u1, u2) => (1 - u1) * (1 - u2) * S0.y + ((1 - u1) * u2 + u1 * (1 - u2)) * cy + u1 * u2 * T0.y;
      const o = e * 10;
      EG[o] = bx(ta, ta); EG[o + 1] = by(ta, ta); EG[o + 2] = bx(ta, tb); EG[o + 3] = by(ta, tb); EG[o + 4] = bx(tb, tb); EG[o + 5] = by(tb, tb);
      const ax = bx(tb - 0.04, tb - 0.04), ay = by(tb - 0.04, tb - 0.04);
      EG[o + 6] = EG[o + 4]; EG[o + 7] = EG[o + 5]; EG[o + 8] = Math.atan2(EG[o + 5] - ay, EG[o + 4] - ax); EG[o + 9] = len;
    });
    S.chartDirty = true;
  }
  const qp = (o, t) => {
    const u = 1 - t;
    return [u * u * EG[o] + 2 * u * t * EG[o + 2] + t * t * EG[o + 4], u * u * EG[o + 1] + 2 * u * t * EG[o + 3] + t * t * EG[o + 5]];
  };

  // ---------------------------------------------------------------- frame
  const CC = [0, 0, 0];
  function update(dt) {
    S.time += dt;
    if (S.introOn && S.intro < 1) {
      S.intro = Math.min(1, S.intro + dt / 2.1);
      for (let k = 0; k < N; k++) {
        const nd = nodes[INTRO_ORDER[k]];
        nd.pop = backOut(clamp((S.intro - 0.18 - k * 0.055) / 0.22));
      }
      S.sketchA = S.intro < 0.3 ? S.intro / 0.3 * 0.85 : lerp(0.85, 0.1, clamp((S.intro - 0.55) / 0.45));
      if (S.intro >= 1) { S.domDirty = true; if (S.auto && !S.userTouched) { S.auto = false; startRun('picard', true); } }
    }
    if (S.tw) {
      S.tw.t += dt;
      if (S.tw.t >= S.tw.T) { S.tw = null; clearTrails(); }
    } else if (R.active && R.playing) {
      if (!R.inflight) prepareStep();
      R.t += dt;
      let guard = 0;
      while (R.active && R.playing && R.t >= R.T && guard++ < 24) {
        const spill = R.t - R.T;
        commitStep();
        if (R.active && R.playing) { prepareStep(); R.t = spill; }
      }
    }
    // displayed state
    if (S.tw) {
      const e = easeInOut(clamp(S.tw.t / S.tw.T));
      for (let k = 0; k < D; k++) disp[k] = lerp(S.tw.from[k], S.tw.to[k], e);
    } else if (R.inflight) {
      const u = clamp(R.t / R.T);
      const e = R.solver === 'newton' ? easeInOut(clamp((u - 0.6) / 0.4)) : easeInOut(u);
      for (let k = 0; k < D; k++) disp[k] = lerp(R.x[k], R.nx[k], e);
    } else disp.set(R.x);
    // per-node residual (for the rings), from the last completed iterate
    for (let i = 0; i < N; i++) {
      const o = 2 * i;
      const r = (R.active || R.res.length) && !S.tw ? Math.max(Math.abs(R.fx[o] - R.x[o]), Math.abs(R.fx[o + 1] - R.x[o + 1])) : 0;
      nodes[i].res = reduced ? r : lerp(nodes[i].res, r, 1 - Math.exp(-10 * dt));
      pushTrail(i, disp[o], disp[o + 1]);
    }
    S.flow = reduced ? 0 : Math.max(0, S.flow - dt * 2.4);
    S.flash = Math.max(0, S.flash - dt / 1.3);
    // agreement: time since the fixed point was certified (−1 while it is not)
    if (!R.active && R.status === 'certified' && !S.tw) S.agree = S.agree < 0 ? 0 : S.agree + dt; else S.agree = -1;
    const cxT = Math.max(10, (R.res.length + (R.inflight ? 1 : 0)) * 1.08, ghost() ? ghost().res.length * 1.08 : 0);
    S.chartX = reduced ? cxT : damp(S.chartX, cxT, 4, dt);
    for (const nd of nodes) nd.lit = reduced ? (nd.i === S.hover ? 1 : 0) : damp(nd.lit, nd.i === S.hover ? 1 : 0, 10, dt);
    // ambient pulses while idle
    if (!reduced && !R.active && S.intro >= 1) {
      S.ambT -= dt;
      if (S.ambT <= 0) { S.ambE = Math.floor(Math.random() * NE); S.amb = 0; S.ambT = 0.5 + Math.random() * 0.6; }
      S.amb += dt / 1.1;
    } else S.ambE = -1;
  }

  function draw(ctx, t, dt, s) {
    if (!reduced) update(dt); else update(0);
    const w = s.w, h = s.h;
    ctx.clearRect(0, 0, w, h);
    const over = clamp((M.q - 1) / 0.3);
    const u = R.inflight ? clamp(R.t / R.T) : 0;
    const newtonPh = R.inflight && R.solver === 'newton' ? u : -1;

    // the author's drawing, as a ghost blueprint under the live graph
    if (sketchOk && S.sketchA > 0.004) {
      ctx.save(); ctx.globalAlpha = S.sketchA;
      ctx.drawImage(sketch, G.rect[0], G.rect[1], G.rect[2], G.rect[3]);
      ctx.restore();
    }

    // Newton: the global solve as a ring wave from the centroid
    if (newtonPh >= 0.28 && newtonPh < 0.75) {
      const p = (newtonPh - 0.28) / 0.47;
      ctx.strokeStyle = rgb(RGB[2], 0.35 * (1 - p)); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(G.cx, G.cy, 20 + easeOut(p) * G.rw * 0.75, 0, TAU); ctx.stroke();
    }

    // links
    const jGlow = newtonPh >= 0 && newtonPh < 0.3 ? Math.sin(Math.PI * newtonPh / 0.3) : 0;
    ctx.lineCap = 'round';
    for (let e = 0; e < NE; e++) {
      const [s0, t0] = EDGES[e];
      const ns = nodes[s0], nt = nodes[t0];
      const pp = reduced ? 1 : clamp((S.intro - 0.4 - (e % 12) * 0.012) / 0.32);
      if (pp <= 0) continue;
      const hov = S.hover >= 0 ? (t0 === S.hover ? 1 : s0 === S.hover ? 0.45 : -0.6) : 0;
      const col = M.clamp[s0] ? LIME : mixc(RGB[KIND[s0]], RED, over * 0.7, CC);
      const a = clamp(0.13 + 0.07 * M.q + S.flow * 0.16 + jGlow * 0.4 + hov * 0.42, 0.025, 0.9) * Math.min(ns.pop, nt.pop, 1);
      const o = e * 10;
      ctx.strokeStyle = rgb(col, a); ctx.lineWidth = hov > 0.5 ? 1.6 : 1;
      ctx.beginPath(); ctx.moveTo(EG[o], EG[o + 1]);
      if (pp >= 1) ctx.quadraticCurveTo(EG[o + 2], EG[o + 3], EG[o + 4], EG[o + 5]);
      else {
        // de Casteljau: the first pp of the curve
        const c1x = lerp(EG[o], EG[o + 2], pp), c1y = lerp(EG[o + 1], EG[o + 3], pp);
        const [ex, ey] = qp(o, pp);
        ctx.quadraticCurveTo(c1x, c1y, ex, ey);
      }
      ctx.stroke();
      if (pp >= 1 && a > 0.05) {
        const ang = EG[o + 8], hx = EG[o + 6], hy = EG[o + 7], hl = G.small ? 4.5 : 6;
        ctx.strokeStyle = rgb(col, Math.min(1, a * 1.7));
        ctx.beginPath();
        ctx.moveTo(hx - hl * Math.cos(ang - 0.42), hy - hl * Math.sin(ang - 0.42)); ctx.lineTo(hx, hy);
        ctx.lineTo(hx - hl * Math.cos(ang + 0.42), hy - hl * Math.sin(ang + 0.42));
        ctx.stroke();
      }
    }

    // messages travelling along the links (Picard), or the ambient trickle
    if (R.inflight && R.solver === 'picard' && R.T > 0.07) {
      for (let e = 0; e < NE; e++) {
        const [s0, t0] = EDGES[e];
        if (M.clamp[t0]) continue;
        const tt = clamp(u * 1.14 - JIT[e] * 0.14);
        if (tt <= 0 || tt >= 1) continue;
        const o = 2 * s0;
        const m = clamp((M.q / DEG[t0]) * Math.max(Math.abs(R.x[o]), Math.abs(R.x[o + 1])) / 0.3);
        const [px, py] = qp(e * 10, tt);
        const spr = M.clamp[s0] ? SPR.lime : SPR.k[KIND[s0]];
        const sz = (G.small ? 6 : 8) + 12 * m;
        ctx.globalAlpha = (0.3 + 0.7 * m) * Math.sin(Math.PI * tt);
        ctx.drawImage(spr, px - sz / 2, py - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;
    } else if (S.ambE >= 0 && S.amb < 1) {
      const [s0] = EDGES[S.ambE];
      const [px, py] = qp(S.ambE * 10, easeInOut(S.amb));
      const sz = G.small ? 7 : 9;
      ctx.globalAlpha = 0.35 * Math.sin(Math.PI * S.amb);
      ctx.drawImage(SPR.k[KIND[s0]], px - sz / 2, py - sz / 2, sz, sz);
      ctx.globalAlpha = 1;
    }

    // nodes
    const fp = fixedPoint();
    for (let i = 0; i < N; i++) drawNode(ctx, i, t, fp, over);

    if (S.domDirty) { renderDOM(); S.domDirty = false; }
    if (S.chartDirty || R.inflight || Math.abs(S.chartX - (chart?._x || 0)) > 0.01) { chart?.invalidate(); S.chartDirty = false; }
    if (S.matDirty || newtonPh >= 0) { mat?.invalidate(); S.matDirty = false; }
    if (newtonPh >= 0) renderPhases(newtonPh); else if (S.phaseOn) renderPhases(-1);
  }

  function drawNode(ctx, i, t, fp, over) {
    const nd = nodes[i];
    if (nd.pop <= 0.002) return;
    const k = KIND[i], cl = !!M.clamp[i];
    const col = cl ? LIME : RGB[k];
    const r = Math.max(1, nd.r * nd.pop), x = nd.x, y = nd.y, r0 = Math.max(0.5, r - 4);
    const act = clamp((Math.log10(nd.res + 1e-18) + 10) / 10);
    // halo
    // once certified the halos fall into step: every node agrees
    const sync = S.agree < 0 ? 0 : clamp(S.agree / 1.6);
    const breathe = reduced ? 0 : (0.06 + 0.05 * sync) * Math.sin(t * 1.6 + i * (1 - sync));
    const hs = r * (3.1 + act * 1.5 + nd.lit * 0.8);
    ctx.globalAlpha = clamp(0.16 + 0.42 * act + 0.3 * nd.lit + breathe, 0, 0.95);
    ctx.drawImage(cl ? SPR.lime : SPR.k[k], x - hs / 2, y - hs / 2, hs, hs);
    ctx.globalAlpha = 1;
    // disc
    ctx.fillStyle = '#05070f';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgb(col, 0.5 + 0.4 * nd.lit); ctx.lineWidth = 1.2; ctx.stroke();
    // unit circle + crosshair
    ctx.strokeStyle = rgb(col, 0.14); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, r0, 0, TAU);
    ctx.moveTo(x - r0, y); ctx.lineTo(x + r0, y); ctx.moveTo(x, y - r0); ctx.lineTo(x, y + r0); ctx.stroke();
    // local residual |F_i(x) − x_i| as an arc: full at 1, gone at 10^-10
    if (act > 0.01 && !cl) {
      ctx.strokeStyle = rgb(col, 0.85); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, r + 4, -Math.PI / 2, -Math.PI / 2 + act * TAU); ctx.stroke();
    }
    // agreement ring: after the certificate each node closes a thin ring in turn
    if (S.agree >= 0) {
      const ap = reduced ? 1 : clamp((S.agree - 0.12 - ORDER_AT[i] * 0.075) / 0.55);
      if (ap > 0) {
        const e = easeOut(ap), ra = r + 8, a0 = -Math.PI / 2, a1 = a0 + e * TAU;
        ctx.strokeStyle = rgb(col, 0.36 + 0.4 * (1 - ap)); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, ra, a0, a1); ctx.stroke();
        if (ap < 1) {
          const hs2 = 10 + 6 * (1 - ap);
          ctx.globalAlpha = 0.9 * (1 - ap * ap);
          ctx.drawImage(SPR.white, x + Math.cos(a1) * ra - hs2 / 2, y + Math.sin(a1) * ra - hs2 / 2, hs2, hs2);
          ctx.globalAlpha = 1;
        }
      }
    }
    const sq = (vx, vy) => { const m = Math.hypot(vx, vy); return m > 1 ? Math.min(1.45, 1 + Math.log(m) * 0.3) / m : 1; };
    // trail of the needle tip
    const tr = trails[i];
    if (tr.n > 1 && !cl) {
      ctx.lineWidth = 1.4;
      for (let j = 1; j < tr.n; j++) {
        const a = (tr.head - tr.n + j - 1 + 96) % 48, b = (a + 1) % 48;
        const fa = sq(tr.xs[a], tr.ys[a]), fb = sq(tr.xs[b], tr.ys[b]);
        ctx.strokeStyle = rgb(col, 0.8 * (j / tr.n) ** 1.5);
        ctx.beginPath();
        ctx.moveTo(x + tr.xs[a] * fa * r0, y - tr.ys[a] * fa * r0);
        ctx.lineTo(x + tr.xs[b] * fb * r0, y - tr.ys[b] * fb * r0);
        ctx.stroke();
      }
    }
    const sx = disp[2 * i], sy = disp[2 * i + 1];
    // the fixed point (target of the needle)
    if (fp.ok && !cl) {
      const fx = fp.x[2 * i], fy = fp.x[2 * i + 1], f = sq(fx, fy);
      const near = Math.hypot(sx - fx, sy - fy) < 0.02;
      ctx.strokeStyle = M.q < 1 ? rgb(WHITE, near ? 0.85 : 0.35) : rgb(AMBER, near ? 0.9 : 0.5);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x + fx * f * r0, y - fy * f * r0, near ? 3.6 : 3, 0, TAU); ctx.stroke();
    }
    // needle
    const fsc = sq(sx, sy), big = Math.hypot(sx, sy) > 1.02;
    const tx = x + sx * fsc * r0, ty = y - sy * fsc * r0;
    const nc = big ? RED : col;
    ctx.strokeStyle = rgb(nc, 0.95); ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.stroke();
    const ts = r * 0.9;
    ctx.drawImage(big ? SPR.red : cl ? SPR.lime : SPR.k[k], tx - ts / 2, ty - ts / 2, ts, ts);
    ctx.fillStyle = rgb(nc, 1);
    ctx.beginPath(); ctx.arc(x, y, 1.6, 0, TAU); ctx.fill();
    // clamp brackets
    if (cl) {
      const b = r + 7, l = 6;
      ctx.strokeStyle = rgb(LIME, 0.9); ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.moveTo(x + dx * b, y + dy * (b - l)); ctx.lineTo(x + dx * b, y + dy * b); ctx.lineTo(x + dx * (b - l), y + dy * b);
      }
      ctx.stroke();
    }
    // end-of-run pulse: cyan when certified, amber when uncertified, red when it fails
    if (S.flash > 0) {
      const f = 1 - S.flash;
      ctx.strokeStyle = rgb(S.flashC, 0.7 * S.flash); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, r + 5 + easeOut(f) * r * 1.05, 0, TAU); ctx.stroke();
    }
    // label
    ctx.font = `600 ${G.small ? 11 : 12}px "JetBrains Mono", monospace`;
    ctx.fillStyle = rgb(cl ? LIME : WHITE, 0.55 + 0.45 * nd.lit);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const lx = x + r * 0.82 + 6, ly = y - r * 0.92;
    ctx.fillText(NM[i], lx, ly);
    if (nd.lit > 0.05 && !G.small) {
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillStyle = rgb(col, 0.85 * nd.lit);
      ctx.fillText(cl ? 'CLAMPED' : KIND_NAME[k].toUpperCase(), lx + 14, ly);
    }
  }

  // ---------------------------------------------------------------- pointer
  function hit(px, py) {
    let best = -1, bd = 1e9;
    for (const nd of nodes) {
      const d = Math.hypot(px - nd.x, py - nd.y);
      if (d < nd.r + (touch ? 14 : 9) && d < bd) { bd = d; best = nd.i; }
    }
    return best;
  }
  function nodeTip(i, ev) {
    const o = 2 * i, cl = !!M.clamp[i];
    const r = Math.max(Math.abs(R.fx[o] - R.x[o]), Math.abs(R.fx[o + 1] - R.x[o + 1]));
    const verb = touch ? 'tap' : 'click';
    const note = cl ? `clamped to its observation · ${verb} to release` : CLAMPABLE[i] ? `${verb} to clamp to its observation` : 'latent: inferred, never observed';
    const html = `<b>${NM[i]}</b> · ${KIND_NAME[KIND[i]]}<br>x = (${disp[o].toFixed(3)}, ${disp[o + 1].toFixed(3)})<br>|F(x) − x| = ${R.res.length ? sci(r) : '—'} · in-degree ${DEG[i]}<br><span style="color:var(--ink-3)">${note}</span>`;
    const rect = canvas.getBoundingClientRect();
    const sc = rect.width / (canvas.clientWidth || 1);
    const nd = nodes[i];
    tip.show(rect.left + nd.x * sc, rect.top + (nd.y - nd.r - 8) * sc, html, 'top');
    if (ev?.pointerType !== 'mouse') { clearTimeout(S.tipT); S.tipT = setTimeout(() => tip.hide(), 2600); }
  }
  function onPointer(type, p, ev) {
    if (type === 'move' || type === 'down') {
      const i = hit(p.x, p.y);
      if (i !== S.hover) { S.hover = i; if (i < 0) tip.hide(); }
      if (i >= 0 && (ev?.pointerType === 'mouse' || type === 'down')) nodeTip(i, ev);
      if (!document.documentElement.classList.contains('has-cursor')) canvas.style.cursor = i >= 0 ? 'pointer' : '';
    } else if (type === 'leave') {
      // touch screens fire pointerleave right after a tap: keep the tooltip (it times out by itself)
      S.hover = -1;
      if (ev?.pointerType !== 'touch') tip.hide();
    }
    if (type === 'down') S.down = { x: p.x, y: p.y, t: performance.now() };
    else if (type === 'up' && S.down) {
      const moved = Math.hypot(p.x - S.down.x, p.y - S.down.y);
      if (moved < 12 && performance.now() - S.down.t < 900) {
        const i = hit(p.x, p.y);
        if (i >= 0) { toggleClamp(i); if (ev?.pointerType !== 'mouse' || S.hover === i) nodeTip(i, ev); }
      }
      S.down = null;
    }
  }

  // ---------------------------------------------------------------- controls
  const liveEl = q$('[data-cos-live]');
  const hintEl = q$('[data-cos-hint]');
  const announce = (msg) => { if (liveEl) liveEl.textContent = msg; };
  const HINT = touch ? 'Tap a <b>data node</b> or <b>terminal</b> to clamp it' : 'Click a <b>data node</b> or <b>terminal</b> to clamp it';
  if (hintEl && touch) hintEl.innerHTML = HINT;
  const chips = $$('[data-clamp]', section);
  function toggleClamp(i) {
    if (!CLAMPABLE[i]) {
      if (hintEl) {
        hintEl.innerHTML = `<b>${NM[i]}</b> is a latent node: inferred, never observed`;
        hintEl.classList.add('is-flash');
        clearTimeout(S.hintT);
        S.hintT = setTimeout(() => { hintEl.classList.remove('is-flash'); hintEl.innerHTML = HINT; }, 2400);
      }
      return;
    }
    M.clamp[i] = M.clamp[i] ? 0 : 1;
    chips.forEach((c) => { if (+c.dataset.clamp === i) c.setAttribute('aria-pressed', String(!!M.clamp[i])); });
    announce(`${NM[i]} ${M.clamp[i] ? 'clamped to its observation' : 'released'}; the other states re-equilibrate.`);
    S.ready = true;
    configChanged(false);
  }
  chips.forEach((c) => c.addEventListener('click', () => toggleClamp(+c.dataset.clamp)));

  const solverSegEl = q$('[data-cos-solver]');
  const sigmaSegEl = q$('[data-cos-sigma]');
  const solverSeg = solverSegEl ? bindSeg(solverSegEl, (v) => {
    solverSegEl.classList.remove('is-nudge');
    R.solver = v === 'newton' ? 'newton' : 'picard';
    S.domDirty = true;
    if (S.ready) { S.userTouched = true; S.auto = false; startRun(R.solver, true); }
  }) : null;
  if (sigmaSegEl) bindSeg(sigmaSegEl, (v) => { M.sig = v === 'linear' ? 0 : 1; S.domDirty = true; configChanged(false); });

  const qInput = q$('#cos-q');
  const qOut = q$('[data-cos-q-out]');
  const gainEl = q$('.cos-gain');
  if (qInput) {
    bindRange(qInput, qOut, (v) => {
      M.q = v; M.ver++;
      if (R.active && S.ready) R.playing = false;
      gainEl?.classList.toggle('is-over', v >= 1);
      S.domDirty = true; S.matDirty = true;
      stage.invalidate();
    }, (v) => v.toFixed(2));
    qInput.addEventListener('change', () => configChanged(false));
  }
  const btn = (a) => q$(`[data-act="${a}"]`);
  btn('solve')?.addEventListener('click', solveClick);
  btn('step')?.addEventListener('click', stepClick);
  btn('reset')?.addEventListener('click', resetClick);
  btn('try-newton')?.addEventListener('click', () => { if (R.solver !== 'newton') solverSeg?.select('newton'); });
  btn('drive')?.addEventListener('click', () => {
    M.seed = (M.seed % 997) + 1 + Math.floor(Math.random() * 50);
    makeDrive(M.seed); M.ver++;
    S.userTouched = true; S.auto = false;
    announce('New drive: the equilibrium forms again from zero.');
    startRun(R.solver, true);
  });

  // ---------------------------------------------------------------- inspector DOM
  const C = (k) => $(`[data-c="${k}"]`, section);
  const hud = (k) => $(`[data-hud="${k}"]`, section);
  const statusBox = q$('.cos-insp__status');
  const newtonPanel = C('newton-panel');
  const phaseEls = $$('[data-ph]', section);
  // Cycle 24 on the same nine-node graph (results/dlcosmos/summary.json): steps and map calls per batch;
  // a Newton row forms one Jacobian per step, at most 4 (jacobian_rows / rows = 3.5–4)
  const C24REF = {
    picard: { steps: 'C24 ' + LEDGER[9].picard[0], calls: 'C24 ' + LEDGER[9].picard[1], jac: 'C24 0' },
    newton: { steps: 'C24 ' + LEDGER[9].newton[0], calls: 'C24 ' + LEDGER[9].newton[1], jac: 'C24 ≤ 4' },
  };
  const refEls = $$('[data-c24]', section);
  const set = (node, html) => { if (node && node.innerHTML !== html) node.innerHTML = html; };
  const STATUS = {
    idle: ['Ready', () => 'Press Solve: every needle starts at zero.'],
    intro: ['Assembling', () => 'The p. 1 drawing becomes the engine. A Picard solve starts from zero once every link is in place.'],
    run: ['Iterating', () => (R.solver === 'picard' ? 'x ← F(x): every node re-reads its neighbours’ messages.' : 'Build J(x), solve once, then test the step against Picard’s.') + (R.cold ? '' : ' · warm start')],
    paused: ['Paused', () => 'Step through it, or press Resume.'],
    certified: ['Certified', () => `‖x − x<sup>⋆</sup>‖<sub>∞</sub> ≤ ${sci(lastRes() / (1 - M.q))} after ${R.k} step${R.k === 1 ? '' : 's'}, ${R.calls} map calls.`],
    fixed: ['Uncertified', () => `A fixed point, residual ${sci(lastRes())} — but with q ≥ 1 there is no bound and no promise it is the only one.`],
    diverged: ['Diverging', () => `‖F(x) − x‖<sub>∞</sub> grows step after step: with q ≥ 1 nothing pulls the states back.`],
    stalled: ['No convergence', () => `${R.k} steps and the residual is still ${sci(lastRes())}: without a contraction Picard need not settle.`],
    slow: ['Still contracting', () => `Stopped at ${R.k} steps, residual ${sci(lastRes())}: this close to q = 1 each step removes only a sliver of the error.`],
  };
  const lastRes = () => R.res[R.res.length - 1];
  function renderDOM() {
    const st = R.active ? (R.playing || R.inflight ? 'run' : 'paused') : R.res.length ? R.status : S.introOn && S.intro < 1 && S.auto && !S.userTouched ? 'intro' : 'idle';
    if (statusBox) { statusBox.dataset.state = st === 'paused' || st === 'intro' ? 'run' : st; statusBox.dataset.regime = M.q >= 1 ? 'over' : 'under'; }
    set(C('mode'), R.solver === 'picard' ? 'Picard · <span class="cos-math">x ← F(x)</span>' : 'Safeguarded Newton');
    set(C('regime'), M.q >= 1 ? 'q ≥ 1 · no certificate' : 'contraction');
    const [title, sub] = STATUS[st] || STATUS.idle;
    set(C('status'), title);
    set(C('status-sub'), sub());
    const r = R.res.length ? lastRes() : null;
    set(C('k'), String(R.k)); set(C('calls'), String(R.shown[0])); set(C('jac'), String(R.shown[1]));
    set(C('res'), r == null ? '—' : sci(r));
    const bd = C('bound');
    set(bd, r == null ? '—' : M.q < 1 ? sci(r / (1 - M.q)) : 'none · q ≥ 1');
    bd?.classList.toggle('is-good', st === 'certified');
    bd?.classList.toggle('is-bad', M.q >= 1 && r != null);
    set(hud('solver'), R.solver === 'picard' ? 'Picard' : 'Newton');
    set(hud('k'), String(R.k));
    set(hud('q'), M.q.toFixed(2));
    set(hud('res'), r == null ? '—' : sci(r));
    alphaText();
    newtonPanel?.classList.toggle('is-idle', R.solver !== 'newton');
    const ref = C24REF[R.solver] || C24REF.picard;
    refEls.forEach((n) => set(n, ref[n.dataset.c24] || ''));
    const sb = btn('solve');
    if (sb) {
      const playing = R.active && R.playing;
      sb.classList.toggle('is-playing', playing);
      set(C('solve-label'), playing ? 'Pause' : R.active ? 'Resume' : 'Solve');
    }
  }
  function alphaText(inTest = false) {
    const a = inTest ? R.alpha : R.shown[2];
    const has = R.solver === 'newton' && (inTest || R.shown[1] > 0);
    set(C('alpha'), has ? (a == null ? 'fallback p' : `α = ${NT[a]} ✓`) : '—');
  }
  function renderPhases(u) {
    const on = u < 0 ? '' : u < 0.28 ? 'j' : u < 0.6 ? 's' : 'a';
    if (on === S.phase) return;
    S.phase = on;
    phaseEls.forEach((p) => p.classList.toggle('is-on', p.dataset.ph === on));
    if (on === 'a') alphaText(true);
    S.phaseOn = !!on;
  }
  function onFinish() {
    S.domDirty = true;
    const st = R.status, name = R.solver === 'picard' ? 'Picard' : 'Newton';
    const msg = {
      certified: `${name} certified the fixed point after ${R.k} steps and ${R.calls} map calls.`,
      fixed: `${name} found a fixed point after ${R.k} steps, but q is at least 1, so it is not certified.`,
      diverged: `${name} diverges: the residual keeps growing.`,
      stalled: `${name} did not converge in ${R.k} steps.`,
      slow: `${name} is still contracting after ${R.k} steps; the certificate is not reached yet.`,
    }[st];
    if (msg) announce(msg);
    if (!reduced) { S.flash = 1; S.flashC = st === 'certified' ? RGB[0] : st === 'fixed' || st === 'slow' ? AMBER : RED; }
    renderYours();
    if (st === 'certified' && R.solver === 'picard' && !S.nudged && !reduced) {
      S.nudged = true;
      solverSegEl?.classList.add('is-nudge');
      setTimeout(() => solverSegEl?.classList.remove('is-nudge'), 4400);
    }
  }

  // ---------------------------------------------------------------- residual chart
  const ghost = () => {
    const other = last[R.solver === 'picard' ? 'newton' : 'picard'];
    return other && other.key === (R.key || cfgKey()) ? other : null;
  };
  const chartEl = q$('.cos-chart');
  const chart = chartEl ? createStage(chartEl, { canvas: q$('[data-cos-chart]'), continuous: false, draw: drawChart }) : null;
  const YT = 2, YB = -14;
  function drawChart(ctx, t, dt, s) {
    if (!s.visible) return; // off screen: drawn by its first frame on screen
    const w = s.w, h = s.h, L = 40, Rm = 8, T = 9, B = 19;
    ctx.clearRect(0, 0, w, h);
    const X = (k) => L + (k / Math.max(1, S.chartX)) * (w - L - Rm);
    const Y = (v) => T + (YT - clamp(Math.log10(Math.max(v, 1e-16)), YB, YT)) / (YT - YB) * (h - T - B);
    if (chart) chart._x = S.chartX;
    // grid
    ctx.font = '500 11px "JetBrains Mono", monospace'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
    for (let e = YT; e >= YB; e -= 4) {
      const y = Y(10 ** e);
      ctx.strokeStyle = 'rgba(160,180,255,0.09)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(w - Rm, y); ctx.stroke();
      ctx.fillStyle = 'rgba(125,134,163,0.9)';
      ctx.fillText(e === 0 ? '1' : `1e${e}`.replace('-', '−'), L - 4, y);
    }
    // x ticks
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const stepTick = S.chartX > 160 ? 50 : S.chartX > 60 ? 20 : S.chartX > 24 ? 10 : 5;
    for (let k = 0; k <= S.chartX; k += stepTick) { ctx.fillStyle = 'rgba(76,84,112,0.95)'; ctx.fillText(String(k), X(k), h - 4); }
    // the certificate target
    const yt = Y(TOL);
    ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(77,243,255,0.5)';
    ctx.beginPath(); ctx.moveTo(L, yt); ctx.lineTo(w - Rm, yt); ctx.stroke(); ctx.setLineDash([]);
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(77,243,255,0.75)';
    ctx.fillText('1e−10 target', w - Rm - 2, yt - 4);
    if (M.q >= 1) { ctx.fillStyle = 'rgba(255,93,108,0.9)'; ctx.fillText('q ≥ 1 · no bound', w - Rm - 2, T + 8); }
    const g = ghost();
    if (g) series(ctx, g.res, g === last.newton ? RGB[2] : RGB[0], 0.32, X, Y, false, g.res.length - 1);
    if (R.res.length) {
      const col = R.solver === 'newton' ? RGB[2] : RGB[0];
      // in-flight: extend smoothly toward the next value
      let tail = R.res.length - 1;
      if (R.inflight) tail += R.solver === 'newton' ? easeInOut(clamp((R.t / R.T - 0.6) / 0.4)) : clamp(R.t / R.T);
      series(ctx, R.res, col, 1, X, Y, true, tail);
    }
  }
  function series(ctx, res, col, alpha, X, Y, live, tail) {
    const n = res.length;
    const draw1 = (scale, a, width, dash) => {
      ctx.setLineDash(dash); ctx.strokeStyle = rgb(col, a); ctx.lineWidth = width;
      ctx.beginPath();
      for (let k = 0; k < n; k++) { const x = X(k), y = Y(res[k] * scale); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      if (live && tail > n - 1 && R.inflight) {
        const nr = resid(R.nx, R.nfx) * scale, f = tail - (n - 1);
        const ly = lerp(Math.log10(Math.max(res[n - 1] * scale, 1e-16)), Math.log10(Math.max(nr, 1e-16)), f);
        ctx.lineTo(X(n - 1 + f), Y(10 ** ly));
      }
      ctx.stroke(); ctx.setLineDash([]);
    };
    if (M.q < 1) draw1(1 / (1 - M.q), alpha * 0.45, 1, [2, 3]);
    draw1(1, alpha, live ? 1.8 : 1.3, []);
    if (live) {
      const k = Math.min(tail, n - 1);
      const x = X(tail), y = Y(R.inflight ? 10 ** lerp(Math.log10(Math.max(res[n - 1], 1e-16)), Math.log10(Math.max(resid(R.nx, R.nfx), 1e-16)), tail - (n - 1)) : res[k]);
      ctx.drawImage(R.solver === 'newton' ? SPR.k[2] : SPR.k[0], x - 9, y - 9, 18, 18);
    }
  }

  // ---------------------------------------------------------------- the (I − J) matrix
  const matEl = q$('.cos-mat');
  const mat = matEl ? createStage(matEl, { canvas: q$('[data-cos-mat]'), continuous: false, draw: drawMat }) : null;
  const JM = new Float64Array(D * D);
  function drawMat(ctx, t, dt, s) {
    if (!s.visible) return; // off screen: drawn by its first frame on screen
    const w = s.w, h = s.h;
    ctx.clearRect(0, 0, w, h);
    const useRun = R.solver === 'newton' && R.hasJ;
    const J = useRun ? R.J : jacobian(R.x, JM);
    const cell = Math.max(3, Math.floor(Math.min((w - 8) / (D + 5), (h - 18) / D)));
    const ox = Math.round((w - cell * (D + 5)) / 2), oy = 2;
    const ph = R.inflight && R.solver === 'newton' ? clamp(R.t / R.T) : -1;
    const piv = ph >= 0.28 && ph < 0.6 ? Math.floor((ph - 0.28) / 0.32 * D) : -1;
    const reveal = ph >= 0 && ph < 0.28 ? ph / 0.28 : 1;
    for (let i = 0; i < D; i++) {
      for (let j = 0; j < D; j++) {
        const v = (i === j ? 1 : 0) - J[i * D + j];
        if (Math.abs(v) < 1e-9) continue;
        if ((i * D + j) / (D * D) > reveal) continue;
        const a = clamp(Math.abs(v) / 0.6) ** 0.55;
        let c = v > 0 ? RGB[0] : RGB[2];
        if (i === j) c = WHITE;
        let alpha = (i === j ? 0.5 : 0.25 + 0.75 * a);
        if (piv >= 0 && j < piv && i > j) alpha *= 0.18;      // eliminated below the pivots
        ctx.fillStyle = rgb(c, alpha);
        ctx.fillRect(ox + j * cell, oy + i * cell, cell - 1, cell - 1);
      }
    }
    if (piv >= 0) {
      ctx.strokeStyle = rgb(RGB[2], 0.9); ctx.lineWidth = 1;
      ctx.strokeRect(ox + piv * cell - 0.5, oy + piv * cell - 0.5, cell, cell);
      ctx.fillStyle = rgb(RGB[2], 0.12);
      ctx.fillRect(ox, oy + piv * cell, D * cell, cell - 1);
    }
    // block grid: one 2 × 2 block per node pair
    ctx.strokeStyle = 'rgba(160,180,255,0.08)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let b = 0; b <= N; b++) {
      ctx.moveTo(ox + b * 2 * cell - 0.5, oy); ctx.lineTo(ox + b * 2 * cell - 0.5, oy + D * cell);
      ctx.moveTo(ox, oy + b * 2 * cell - 0.5); ctx.lineTo(ox + D * cell, oy + b * 2 * cell - 0.5);
    }
    ctx.stroke();
    // Δ and r columns
    const cols = [[useRun ? R.dl : null, 'Δ', D + 1], [useRun ? R.rv : null, 'r', D + 3]];
    for (const [vec, lab, at] of cols) {
      let mx = 1e-16;
      if (vec) for (let k = 0; k < D; k++) mx = Math.max(mx, Math.abs(vec[k]));
      for (let k = 0; k < D; k++) {
        const v = vec ? vec[k] / mx : 0;
        ctx.fillStyle = vec ? rgb(v >= 0 ? RGB[0] : RGB[2], 0.15 + 0.85 * Math.abs(v)) : 'rgba(160,180,255,0.06)';
        ctx.fillRect(ox + at * cell, oy + k * cell, cell - 1, cell - 1);
      }
      ctx.fillStyle = 'rgba(125,134,163,0.95)'; ctx.font = '500 11px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
      ctx.fillText(lab, ox + at * cell + cell / 2, oy + D * cell + 13);
    }
    ctx.fillText('I − J', ox + D * cell / 2, oy + D * cell + 13);
    ctx.fillText('=', ox + (D + 2) * cell + cell / 2, oy + D * cell / 2 + 3);
  }

  // ---------------------------------------------------------------- Cycle 24 ledger
  const ledger = q$('.cos-ledger');
  const mini = q$('[data-cos-mini]');
  const L$ = (k) => ledger && $(`[data-l="${k}"]`, ledger);
  function setL(k, v) {
    const n = L$(k);
    if (!n || n.textContent === v) return;
    n.textContent = v;
    if (!reduced) { n.classList.remove('is-swap'); void n.offsetWidth; n.classList.add('is-swap'); }
  }
  function drawMini(size) {
    if (!mini) return;
    const d = LEDGER[size];
    const NS = 'http://www.w3.org/2000/svg';
    const g = document.createElementNS(NS, 'g');
    if (!reduced) g.setAttribute('class', 'g-in');
    const cx = 80, cy = 66, rc = size === 12 ? 36 : 34, rs = size === 12 ? 58 : 56;
    const pts = [];
    for (let i = 0; i < d.c; i++) { const a = -Math.PI / 2 + (i / d.c) * TAU; pts.push([cx + rc * Math.cos(a), cy + rc * Math.sin(a)]); }
    const sat = [];
    for (let k = 0; k < d.s; k++) {
      const p = Math.floor((k * d.c) / d.s), a = -Math.PI / 2 + (p / d.c) * TAU;
      sat.push([p, cx + rs * Math.cos(a), cy + rs * Math.sin(a)]);
    }
    const line = (x1, y1, x2, y2, cls) => { const l = document.createElementNS(NS, 'line'); l.setAttribute('x1', x1.toFixed(1)); l.setAttribute('y1', y1.toFixed(1)); l.setAttribute('x2', x2.toFixed(1)); l.setAttribute('y2', y2.toFixed(1)); l.setAttribute('class', cls); g.append(l); };
    for (let i = 0; i < d.c; i++) for (let j = i + 1; j < d.c; j++) line(pts[i][0], pts[i][1], pts[j][0], pts[j][1], 'l');
    for (const [p, x, y] of sat) line(pts[p][0], pts[p][1], x, y, 'l l--s');
    const node = (x, y, r, cls) => {
      const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', x.toFixed(1)); c.setAttribute('cy', y.toFixed(1)); c.setAttribute('r', r); c.setAttribute('class', cls); g.append(c);
    };
    pts.forEach(([x, y]) => node(x, y, 5.2, 'n'));
    sat.forEach(([, x, y]) => node(x, y, 4.4, 'n n--s'));
    mini.replaceChildren(g);
  }
  function setSize(size) {
    const d = LEDGER[size];
    if (!d) return;
    setL('cs', `${d.c} · ${d.s}`); setL('links', String(d.links)); setL('params', String(d.params));
    setL('n1', d.n[0][0]); setL('u1', `≤ ${d.n[0][1]}`); setL('n2', d.n[1][0]); setL('u2', `≤ ${d.n[1][1]}`);
    for (const m of ['picard', 'anderson', 'newton']) {
      setL(`${m}-steps`, d[m][0]); setL(`${m}-calls`, d[m][1]); setL(`${m}-ms`, d[m][3]);
      const bar = ledger && $(`[data-bar="${m}-calls"]`, ledger);
      if (bar) bar.style.setProperty('--v', (d[m][2] / 30).toFixed(3));
    }
    setL('ratio', d.ratio); setL('jac', d.jac);
    if (mini) mini.setAttribute('aria-label', `Schematic of DLCOSMOS with ${size} nodes: a complete directed core of ${d.c} nodes and ${d.s} bidirectional satellites, ${d.links} links`);
    drawMini(size);
  }
  const sizeSegEl = q$('[data-cos-size]');
  if (sizeSegEl) bindSeg(sizeSegEl, (v) => setSize(+v));
  setSize(9);
  function renderYours() {
    const n = L$('yours');
    if (!n) return;
    const key = cfgKey();
    const parts = ['picard', 'newton'].filter((m) => last[m] && last[m].key === key).map((m) => {
      const r = last[m];
      const verb = { certified: 'certified', fixed: 'uncertified', diverged: 'diverged', stalled: 'no convergence', slow: 'stopped, still contracting' }[r.status];
      return `<b>${m === 'picard' ? 'Picard' : 'Newton'}</b> ${r.k} steps · ${r.calls} map calls · ${verb}${r.cold ? '' : ' · warm'}`;
    });
    n.innerHTML = parts.length
      ? `This page’s engine · q ${M.q.toFixed(2)} · ${M.sig ? 'tanh' : 'linear'}${Array.from(M.clamp).some(Boolean) ? ' · clamped' : ''}<br>${parts.join('<br>')}`
      : 'This page’s engine · run a solve to compare';
    if (!reduced) { n.classList.add('is-new'); clearTimeout(S.yoursT); S.yoursT = setTimeout(() => n.classList.remove('is-new'), 1400); }
  }

  // ---------------------------------------------------------------- scroll choreography
  const triggers = [];
  const ios = [];
  const fig = q$('.cos-hand__img img');
  let figTween = null;
  if (fig && !reduced && gsap && ST) {
    figTween = gsap.fromTo(fig, { clipPath: 'inset(0% 0% 100% 0%)' }, {
      clipPath: 'inset(0% 0% 0% 0%)', ease: 'none',
      scrollTrigger: { trigger: fig, start: 'top 88%', end: 'top 38%', scrub: 0.6 },
    });
  }
  const rail = q$('.cos-rail__list');
  const steps = $$('.cos-step', section);
  if (rail && !reduced && ST) {
    rail.style.setProperty('--rail', '0');
    triggers.push(ST.create({ trigger: rail, start: 'top 72%', end: 'bottom 62%', scrub: 0.4, onUpdate: (self) => rail.style.setProperty('--rail', self.progress.toFixed(3)) }));
    steps.forEach((stp) => triggers.push(ST.create({ trigger: stp, start: 'top 68%', onEnter: () => stp.classList.add('is-on'), onLeaveBack: () => stp.classList.remove('is-on') })));
  } else steps.forEach((stp) => stp.classList.add('is-on'));
  if (ledger) {
    if (reduced) ledger.classList.add('is-in');
    else {
      const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { ledger.classList.add('is-in'); io.disconnect(); } }, { threshold: 0.25 });
      io.observe(ledger); ios.push(io);
    }
  }
  // the engine assembles from the drawing when it is well in view, then solves once
  if (!reduced) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { S.introOn = true; S.domDirty = true; io.disconnect(); }
    }, { threshold: 0.2 });
    io.observe(stageEl); ios.push(io);
  }
  // createStage (core) reads only the first IntersectionObserver entry of a batch: when the stage leaves and re-enters
  // the viewport between two deliveries (a fast scroll jump, a resize) it can stay paused on screen, a solve frozen
  // mid-step. One frame after any visibility change, check the real geometry and resume or pause to match.
  const ioWake = new IntersectionObserver(() => requestAnimationFrame(() => {
    const r = canvas.getBoundingClientRect(), vis = r.width > 0 && r.bottom > -120 && r.top < innerHeight + 120;
    if (vis && !stage.running) { stage.visible = true; stage.play(); } else if (!vis && stage.visible) { stage.visible = false; stage.pause(); }
  }), { rootMargin: '120px 0px' });
  ioWake.observe(canvas); ios.push(ioWake);

  // ---------------------------------------------------------------- initial state
  if (reduced) {
    // a meaningful static frame: the certified Picard equilibrium, chart filled
    startRun('picard', true);
  } else {
    R.x.fill(0); mapF(R.x, R.fx);
  }
  S.ready = true;
  renderDOM();
  renderYours();

  Object.defineProperty(section, '__cosmos', {
    configurable: true,
    value: {
      state: () => ({ q: M.q, sig: M.sig, solver: R.solver, k: R.k, calls: R.calls, status: R.active ? 'run' : R.status, playing: R.playing, res: R.res.length ? lastRes() : null, clamp: Array.from(M.clamp),
        inflight: R.inflight, t: R.t, T: R.T, tw: !!S.tw, running: stage.running, visible: stage.visible }),
      nodes: () => nodes.map((nd) => ({ i: nd.i, x: nd.x, y: nd.y, r: nd.r })),
    },
  });

  return {
    destroy() {
      stage.destroy(); chart?.destroy(); mat?.destroy();
      triggers.forEach((tg) => tg.kill());
      figTween?.scrollTrigger?.kill(); figTween?.kill();
      ios.forEach((o) => o.disconnect());
      clearTimeout(S.tipT); clearTimeout(S.hintT); clearTimeout(S.yoursT);
      tip.hide();
    },
  };
}
