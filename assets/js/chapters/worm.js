// Chapter 06 — WormPropagation · the worm garden.
//
// An illustrative linear DLCOSMOS computed in the browser: nine scalar nodes
// wired like the CROSSDL system (complete directed core A–F, terminal points
// G, H, I attached to A, C, E in both directions: 36 interlinks), ⊕ read as +
// and σ as the identity, so x = Jx + b with ‖J‖∞ < 1. The objective sits on one
// node X: Q = ½(x_X − y_X)², ∂Q/∂M_uv = λ_v x_u with λ = (I − Jᵀ)⁻¹∇ₓQ.
//
// Worms start at X and crawl against the interlinks, choosing each one with
// probability ∝ |M_uv| and carrying an importance weight (the Cycle 24 walk
// sampler). They drop that weight at every node they reach, so the average of
// the drops of steps ≤ L is an unbiased estimate of Σ_{k≤L}(Jᵀ)^k ∇ₓQ:
//   finite · looped    exactly L hops            → truncated Neumann series
//   ∞ · looped         Russian roulette, s = 0.9 → the full adjoint λ
//   finite · loopless  self-avoiding, ≤ L hops   → simple-path sum, truncated
//   ∞ · loopless       self-avoiding until stuck → simple-path sum
// Batches ("multi-worm") are sampled at release and committed step by step
// while a few representatives crawl on screen. The exact gradient comes from a
// linear solve, checked against 400 Neumann terms.

import { createStage } from '../core/stage.js';
import { clamp, lerp, TAU, rng, bindRange, bindSeg, tip, el, $, $$, isTouch, motionPaused, onMotionChange } from '../core/utils.js';
import { onceOnScreen } from './_offscreen.js';

// ---------------------------------------------------------------- the illustrative cosmos
const NAMES = 'ABCDEFGHI';
const NN = 9, KMAX = 24, KT = KMAX + 1, NB = KMAX + 2;
const SEED = 64, QMAX = 0.9, NEG = 0.08, SURV = 0.9, NEUMANN = 400;
const EDGES = [];
for (let u = 0; u < 6; u++) for (let v = 0; v < 6; v++) if (u !== v) EDGES.push([u, v]);
EDGES.push([0, 6], [6, 0], [2, 7], [7, 2], [4, 8], [8, 4]);
const NE = EDGES.length;
const EID = new Int16Array(NN * NN).fill(-1);
EDGES.forEach(([u, v], e) => { EID[u * NN + v] = e; });
const PARENT = [-1, -1, -1, -1, -1, -1, 0, 2, 4];
const BASE = [[0, -0.8], [0.45, -0.07], [0.9, 0.66], [0, 0.66], [-0.9, 0.66], [-0.45, -0.07]];
const MOON = [[6, -Math.PI / 2 - 0.62, 0.7], [7, 0.36, 1.9], [8, Math.PI - 0.36, 3.3]];
const isCorner = (u, v) => u < 6 && v < 6 && u % 2 === 0 && v % 2 === 0;
const MAXW = 30, MAXP = 64, TRAIL = 200, NSEG = 12, MAXF = 48;
const VIS = { 1: 1, 32: 3, 512: 5 };

const fmtInt = (v) => Math.round(v).toLocaleString('en-US');
const fmtCos = (v) => (Number.isFinite(v) ? v.toFixed(4) : '–');
const expo = (v) => v.toExponential(1).replace('e-', 'e−');
const fmtRel = (v) => (!Number.isFinite(v) ? '–' : v === 0 ? '0' : v >= 0.1 ? v.toFixed(3) : v >= 1e-3 ? v.toPrecision(3) : expo(v));
const fmtE = (v) => (v === 0 ? '0' : v >= 0.01 ? v.toPrecision(3) : expo(v));
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeBack = (t) => { const c = 1.7; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };

function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return Float64Array.from(M, (r, i) => r[n] / r[i]);
}

/** Random signed interlinks, each node's incoming absolute weight scaled to ≤ QMAX (same generator as the tuning run). */
function buildCosmos() {
  const r = rng(SEED);
  const W = new Float64Array(NE);
  for (let e = 0; e < NE; e++) { const mag = 0.25 + r(); W[e] = (r() < NEG ? -1 : 1) * mag; }
  const inE = Array.from({ length: NN }, () => []);
  EDGES.forEach(([, v], e) => inE[v].push(e));
  for (let v = 0; v < NN; v++) {
    let tot = 0; for (const e of inE[v]) tot += Math.abs(W[e]);
    const qv = QMAX * (0.86 + 0.14 * r());
    for (const e of inE[v]) W[e] *= qv / tot;
  }
  const b = Array.from({ length: NN }, () => 2 * r() - 1);
  const y = Float64Array.from({ length: NN }, () => 2 * r() - 1);
  const J = Array.from({ length: NN }, () => new Array(NN).fill(0)); // J[v][u] = M_uv
  EDGES.forEach(([u, v], e) => { J[v][u] = W[e]; });
  const x = solve(J.map((row, i) => row.map((a, k) => (i === k ? 1 : 0) - a)), b);
  // predecessor tables for the sampler (edges into v)
  const P0 = new Int16Array(NN), PL = new Int16Array(NN), PU = new Int8Array(NE), PA = new Float64Array(NE), PSG = new Float64Array(NE), RS = new Float64Array(NN);
  let j = 0, q = 0;
  for (let v = 0; v < NN; v++) {
    P0[v] = j;
    for (const e of inE[v]) { PU[j] = EDGES[e][0]; PA[j] = Math.abs(W[e]); PSG[j] = W[e] < 0 ? -1 : 1; RS[v] += PA[j]; j++; }
    PL[v] = j - P0[v]; q = Math.max(q, RS[v]);
  }
  // spectral radius ≈ geometric growth of (Jᵀ)^k v
  let vec = new Array(NN).fill(1), lg = 0;
  for (let k = 1; k <= 300; k++) {
    const nv = new Array(NN).fill(0);
    for (let u = 0; u < NN; u++) for (let v = 0; v < NN; v++) nv[u] += J[v][u] * vec[v];
    const s = Math.hypot(...nv) || 1e-300;
    if (k > 100) lg += Math.log(s);
    vec = nv.map((a) => a / s);
  }
  return { W, J, x, y, q, rho: Math.exp(lg / 200), P0, PL, PU, PA, PSG, RS };
}

export default function init(section, site = {}) {
  const reduced = !!site.reduced;
  const gsap = site.gsap || window.gsap;
  const ST = site.ScrollTrigger || window.ScrollTrigger;
  const touch = isTouch();
  const q = (sel) => $(sel, section);
  const garden = q('#worm-garden');
  const stageEl = q('.worm-stage');
  const canvas = q('.worm-stage canvas');
  const chartBox = q('.worm-chart');
  const chartCanvas = q('.worm-chart canvas');
  const keyEl = q('.worm-stage__key');
  if (!garden || !stageEl || !canvas || !chartBox || !chartCanvas) return {};

  const C = buildCosmos();
  const rand = rng(20261130);

  // ---------------------------------------------------------------- state
  const S = {
    obj: 5, res: 1, L: 8, loopless: false, infinite: false, multi: 512, auto: !reduced, mode: 0,
    simT: 0, lastRel: -9, started: false, intro: reduced ? 1 : 0, introGo: reduced,
    hops: 0, dirty: true, lastCalc: 0, hover: -1, down: -1, tilt: 0, tiltT: 0,
    w: 1, h: 1, cx: 0, cy: 0, sc: 100, ax: 1, k: 1, small: false, hoverL: -2,
  };
  // exact quantities for the current objective
  let LAM = new Float64Array(NN), LMAX = 1, GX = new Float64Array(NE), GN2 = 1, GMAX = 1, NDIFF = 0;
  const EXL = new Float64Array(NB * NN), EXS = new Float64Array(NB * NN); // cumulative expectations per length
  const EXP = [0, 1].map(() => ({ cos: new Float64Array(NB), rel: new Float64Array(NB), tr: new Float64Array(NB) }));
  const INF = [{ cos: 1, rel: 0, tr: 0 }, { cos: 1, rel: 0, tr: 0 }];
  // sampled statistics: 4 modes × buckets
  const SUM = new Float64Array(4 * NB * NN), NK = new Float64Array(4 * NB);
  const LIVE = { cos: new Float64Array(NB), rel: new Float64Array(NB), max: -1, infOk: false, icos: 0, irel: 0 };
  const LAMK = new Float64Array(NB * NN), ACC = new Float64Array(NN), LAMH = new Float64Array(NN), GH = new Float64Array(NE);
  let hasEst = false;
  const cohorts = [];

  // ---------------------------------------------------------------- exact math per objective
  function metrics(lam) {
    let dot = 0, nh = 0, df = 0;
    for (let e = 0; e < NE; e++) {
      const g = lam[EDGES[e][1]] * C.x[EDGES[e][0]], d = g - GX[e];
      dot += g * GX[e]; nh += g * g; df += d * d;
    }
    return [nh > 0 ? dot / Math.sqrt(nh * GN2) : 0, Math.sqrt(df / GN2)];
  }
  function setMath(o) {
    S.obj = o;
    S.res = C.x[o] - C.y[o];
    const g = new Array(NN).fill(0); g[o] = S.res;
    LAM = solve(C.J.map((row, i) => row.map((_, k) => (i === k ? 1 : 0) - C.J[k][i])), g);
    // Neumann check and cumulative truncated series
    let t = g.slice(); const acc = g.slice(); NDIFF = 0;
    for (let k = 0; k <= NEUMANN; k++) {
      if (k > 0) {
        const nt = new Array(NN).fill(0);
        for (let u = 0; u < NN; u++) for (let v = 0; v < NN; v++) nt[u] += C.J[v][u] * t[v];
        t = nt; for (let u = 0; u < NN; u++) acc[u] += t[u];
      }
      if (k <= KMAX) for (let u = 0; u < NN; u++) EXL[k * NN + u] = acc[u];
    }
    for (let u = 0; u < NN; u++) NDIFF = Math.max(NDIFF, Math.abs(acc[u] - LAM[u]));
    // simple-path (self-avoiding) sum by depth
    const SA = new Float64Array(NB * NN);
    const dfs = (node, w, k, vis) => {
      SA[k * NN + node] += w;
      for (let j = C.P0[node]; j < C.P0[node] + C.PL[node]; j++) {
        const u = C.PU[j]; if (vis & (1 << u)) continue;
        dfs(u, w * C.PA[j] * C.PSG[j], k + 1, vis | (1 << u));
      }
    };
    dfs(o, S.res, 0, 1 << o);
    for (let u = 0; u < NN; u++) { let a = 0; for (let k = 0; k <= KMAX; k++) { a += SA[k * NN + u]; EXS[k * NN + u] = a; } }
    // exact gradient
    GN2 = 0; GMAX = 1e-12; LMAX = 1e-12;
    for (let e = 0; e < NE; e++) { GX[e] = LAM[EDGES[e][1]] * C.x[EDGES[e][0]]; GN2 += GX[e] * GX[e]; GMAX = Math.max(GMAX, Math.abs(GX[e])); }
    for (let u = 0; u < NN; u++) LMAX = Math.max(LMAX, Math.abs(LAM[u]));
    // expectation curves
    const tmp = new Float64Array(NN);
    [EXL, EXS].forEach((src, m) => {
      for (let k = 0; k <= KMAX; k++) {
        let tr = 0;
        for (let u = 0; u < NN; u++) { tmp[u] = src[k * NN + u]; tr += Math.abs(LAM[u] - tmp[u]); }
        const [c, r] = metrics(tmp);
        EXP[m].cos[k] = c; EXP[m].rel[k] = r; EXP[m].tr[k] = tr;
      }
    });
    INF[0] = { cos: 1, rel: 0, tr: 0 };
    INF[1] = { cos: EXP[1].cos[KMAX], rel: EXP[1].rel[KMAX], tr: EXP[1].tr[KMAX] };
  }

  // ---------------------------------------------------------------- the sampler
  let lastStuck = false;
  function crawl(L, loopless, inf, dep, path, wts) {
    let node = S.obj, w = S.res, vis = 1 << node, k = 0, stuck = false;
    dep[node] += w;
    if (path) { path[0] = node; wts[0] = w; }
    const roulette = inf && !loopless;
    const cap = roulette ? 2000 : inf ? NN : L;
    while (k < cap) {
      if (roulette && rand() >= SURV) break;
      const a = C.P0[node], n = C.PL[node];
      let R = 0;
      if (!loopless) R = C.RS[node];
      else for (let j = a; j < a + n; j++) if (!(vis & (1 << C.PU[j]))) R += C.PA[j];
      if (R <= 0) { stuck = true; break; }
      let pick = rand() * R, ch = -1;
      for (let j = a; j < a + n; j++) {
        if (loopless && (vis & (1 << C.PU[j]))) continue;
        ch = j; pick -= C.PA[j];
        if (pick <= 0) break;
      }
      w *= C.PSG[ch] * R / (roulette ? SURV : 1);
      node = C.PU[ch]; vis |= 1 << node; k++;
      dep[(k < KT ? k : KT) * NN + node] += w;
      if (path && k < MAXP) { path[k] = node; wts[k] = w; }
    }
    lastStuck = stuck;
    return k;
  }
  const hopTime = () => (S.infinite ? 0.26 : clamp(2.9 / Math.max(S.L, 4), 0.11, 0.56));

  function release(B = S.multi) {
    const mode = S.mode, L = S.L, lp = S.loopless, inf = S.infinite;
    if (reduced) worms.forEach((wm) => { wm.on = false; });
    const co = { mode, B, dep: new Float64Array(NB * NN), t0: S.simT, hop: hopTime(), next: 0, horizon: inf ? KT : L, maxLen: 0 };
    const nv = Math.min(B, VIS[B] || 3);
    for (let i = 0; i < B; i++) {
      const wm = i < nv ? grabWorm() : null;
      const k = crawl(L, lp, inf, co.dep, wm && wm.path, wm && wm.wts);
      S.hops += k; co.maxLen = Math.max(co.maxLen, k);
      if (wm) startWorm(wm, Math.min(k, MAXP - 1), lastStuck, co, i);
    }
    cohorts.push(co);
    S.lastRel = S.simT;
    flash(S.obj, 0, Math.min(1, 0.35 + B / 600));
    PULSE[S.obj] = Math.min(1.4, PULSE[S.obj] + 0.5);
    if (reduced) { while (co.next <= co.horizon) commitStep(co, co.next++); cohorts.length = 0; }
    S.dirty = true;
  }
  function commitStep(co, k) {
    const base = co.mode * NB * NN + k * NN;
    for (let u = 0; u < NN; u++) SUM[base + u] += co.dep[k * NN + u];
    NK[co.mode * NB + k] += co.B;
    S.dirty = true;
  }
  function commitDue() {
    for (let c = cohorts.length - 1; c >= 0; c--) {
      const co = cohorts[c];
      while (co.next <= co.horizon && S.simT >= co.t0 + Math.min(co.next, co.maxLen + 1) * co.hop) commitStep(co, co.next++);
      if (co.next > co.horizon) cohorts.splice(c, 1);
    }
  }
  function clearStats() {
    SUM.fill(0); NK.fill(0); cohorts.length = 0; S.dirty = true;
    worms.forEach((wm) => { if (reduced) wm.on = false; else if (wm.on) { wm.state = 1; wm.fade = Math.max(wm.fade, 0.5); } });
  }

  // ---------------------------------------------------------------- estimates → chart, rings, HUD
  function recompute() {
    const m = S.mode, base = m * NB * NN, nb = m * NB;
    ACC.fill(0); LIVE.max = -1; LIVE.infOk = false;
    for (let k = 0; k <= KMAX; k++) {
      const n = NK[nb + k]; if (!n) break;
      for (let u = 0; u < NN; u++) { ACC[u] += SUM[base + k * NN + u] / n; LAMK[k * NN + u] = ACC[u]; }
      [LIVE.cos[k], LIVE.rel[k]] = metrics(ACC);
      LIVE.max = k;
    }
    if (S.infinite && LIVE.max === KMAX && NK[nb + KT] > 0) {
      for (let u = 0; u < NN; u++) ACC[u] += SUM[base + KT * NN + u] / NK[nb + KT];
      [LIVE.icos, LIVE.irel] = metrics(ACC);
      LIVE.infOk = true;
    }
    hasEst = LIVE.max >= 0;
    if (hasEst) {
      if (S.infinite && LIVE.infOk) LAMH.set(ACC);
      else { const k = S.infinite ? LIVE.max : Math.min(S.L, LIVE.max); LAMH.set(LAMK.subarray(k * NN, k * NN + NN)); }
      for (let e = 0; e < NE; e++) GH[e] = LAMH[EDGES[e][1]] * C.x[EDGES[e][0]];
    } else { LAMH.fill(0); GH.fill(0); }
    renderReadouts();
    chart.invalidate();
    if (!S.running) stage.invalidate();
  }

  // ---------------------------------------------------------------- DOM refs
  const out = (k) => q(`[data-o="${k}"]`);
  const hud = (k) => q(`[data-hud="${k}"]`);
  const liveEl = q('[data-worm-live]');
  const kindBtns = $$('.worm-kind', section);
  const kindVals = $$('[data-kv]', section);
  const sameEl = q('[data-kind-same]');
  const lenCtrl = q('.worm-ctrl--len');
  const relBtn = q('[data-act="release"]');
  const autoBtn = q('[data-act="auto"]');
  const objList = q('[data-worm-objs]');
  const hintEl = q('[data-worm-hint]');
  if (hintEl && touch) hintEl.innerHTML = 'Tap a node: move the objective <b>Q</b> there';
  const announce = (msg) => { if (liveEl) liveEl.textContent = msg; };
  const setText = (node, v) => { if (node && node.textContent !== v) node.textContent = v; };

  /** [cos, rel, length reached] of the live estimate at the selected length (or the deepest one sampled so far). */
  function current() {
    if (S.infinite && LIVE.infOk) return [LIVE.icos, LIVE.irel, Infinity];
    const k = S.infinite ? LIVE.max : Math.min(S.L, LIVE.max);
    return k >= 0 ? [LIVE.cos[k], LIVE.rel[k], k] : [NaN, NaN, -1];
  }
  function expected() {
    const m = S.loopless ? 1 : 0;
    return S.infinite ? INF[m] : { cos: EXP[m].cos[S.L], rel: EXP[m].rel[S.L], tr: EXP[m].tr[S.L] };
  }
  function renderReadouts() {
    const [c, r, kr] = current();
    const n = NK[S.mode * NB], goal = S.infinite ? '∞' : String(S.L);
    setText(out('cos'), fmtCos(c));
    setText(out('rel'), fmtRel(r));
    setText(out('at'), kr === Infinity || String(kr) === goal || kr < 0 ? `L = ${goal}` : `L = ${kr} · filling to ${goal}`);
    const ex = expected();
    setText(out('exp'), `cos ${fmtCos(ex.cos)} · rel ${fmtRel(ex.rel)}`);
    setText(out('trunc'), S.loopless ? `${fmtE(ex.tr)} · loops removed` : S.infinite ? '0 · unbiased' : fmtE(ex.tr));
    const cert = C.q ** (S.L + 1) * Math.abs(S.res) / (1 - C.q);
    setText(out('cert'), S.loopless ? 'n/a for loopless' : S.infinite ? '0' : fmtE(cert));
    setText(out('check'), `Δ = ${expo(NDIFF)}`);
    setText(out('live-label'), n ? `${fmtInt(n)} worms, live` : 'Worms, live');
    setText(hud('worms'), fmtInt(n));
    setText(hud('hops'), fmtInt(S.hops));
    setText(hud('cos'), fmtCos(c));
    setText(hud('rel'), fmtRel(r));
    const vals = [EXP[0].rel[S.L], EXP[1].rel[S.L], 0, INF[1].rel];
    kindVals.forEach((node) => { const i = +node.dataset.kv; setText(node, i === 2 ? '0 · unbiased' : fmtRel(vals[i])); });
    // a self-avoiding worm on NN nodes is stuck after at most NN − 1 hops: from there finite loopless = ∞ loopless
    if (sameEl && sameEl.hidden !== S.L < NN - 1) sameEl.hidden = S.L < NN - 1;
  }

  // ---------------------------------------------------------------- canvas assets
  function sprite(c, core = 0.18) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, `rgba(255,255,255,1)`);
    gr.addColorStop(core, `rgba(${c},1)`);
    gr.addColorStop(0.45, `rgba(${c},.35)`);
    gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return cv;
  }
  const SPR = { a: sprite('255,181,71'), c: sprite('77,243,255'), m: sprite('255,79,216', 0.1), h: sprite('255,140,80', 0.3) };
  const ramp = (c) => Array.from({ length: 21 }, (_, i) => `rgba(${c},${(i / 20).toFixed(2)})`);
  const AMB = ramp('255,181,71'), CYA = ramp('77,243,255'), INK = ramp('160,180,255'), MAG = ramp('255,79,216'), WHT = ramp('238,241,250');
  const A20 = (arr, a) => arr[Math.max(0, Math.min(20, Math.round(a * 20)))];

  // ---------------------------------------------------------------- geometry
  const NX = new Float32Array(NN), NY = new Float32Array(NN), NR = new Float32Array(NN), PULSE = new Float32Array(NN);
  const X0 = new Float32Array(NE), Y0 = new Float32Array(NE), CX = new Float32Array(NE), CY = new Float32Array(NE), X1 = new Float32Array(NE), Y1 = new Float32Array(NE);
  const HEAT = new Float32Array(NE);
  const SPORES = new Float32Array(3 * 56), BEAD = new Float32Array(3 * NSEG);
  for (let i = 0; i < 56; i++) { SPORES[i * 3] = rand(); SPORES[i * 3 + 1] = rand(); SPORES[i * 3 + 2] = rand() * TAU; }

  function layout(s) {
    S.w = s.w; S.h = s.h; S.small = s.w < 560;
    // single-column layouts put the key at the foot of the stage: keep the graph (G, H, I included) above it
    let keyGap = 0;
    if (keyEl && keyEl.offsetParent === stageEl && keyEl.offsetHeight > 0 && keyEl.offsetTop > s.h * 0.5) keyGap = s.h - keyEl.offsetTop + 14;
    const top = S.small ? 72 : 66, bot = Math.max(S.small ? 116 : 62, keyGap);
    const availH = Math.max(140, s.h - top - bot), availW = s.w - (S.small ? 20 : 70);
    S.sc = Math.min(availW / 2.36, availH / 2.02);
    S.ax = clamp(availW / 2.36 / S.sc, 1, 1.24);
    S.cx = s.w / 2; S.cy = top + availH / 2 + 0.07 * S.sc;
    S.k = clamp(S.sc / 230, 0.62, 1.18);
    positions(S.simT);
    for (const wm of worms) if (wm.on) retrail(wm);
  }
  function positions(t) {
    const ca = Math.cos(S.tilt), sa = Math.sin(S.tilt);
    for (let i = 0; i < 6; i++) {
      const bx = BASE[i][0], by = BASE[i][1] + 0.07;
      NX[i] = S.cx + (bx * ca - by * sa) * S.sc * S.ax;
      NY[i] = S.cy + (bx * sa + by * ca - 0.07) * S.sc;
      NR[i] = 15 * S.k;
    }
    for (const [m, a0, ph] of MOON) {
      const p = PARENT[m], a = a0 + (reduced ? 0 : 0.42 * Math.sin(t * 0.21 + ph));
      NX[m] = NX[p] + Math.cos(a) * 0.25 * S.sc; NY[m] = NY[p] + Math.sin(a) * 0.25 * S.sc;
      NR[m] = 9.5 * S.k;
    }
    for (let e = 0; e < NE; e++) {
      const [u, v] = EDGES[e];
      const x0 = NX[u], y0 = NY[u], x1 = NX[v], y1 = NY[v], dx = x1 - x0, dy = y1 - y0;
      let nx = -dy, ny = dx, k;
      if (isCorner(u, v)) {
        const mx = (x0 + x1) / 2 - S.cx, my = (y0 + y1) / 2 - S.cy;
        if (mx * nx + my * ny < 0) { nx = -nx; ny = -ny; }
        k = u < v ? 0.13 : 0.24;
      } else k = (u < v ? 1 : -1) * (u >= 6 || v >= 6 ? 0.3 : 0.13);
      X0[e] = x0; Y0[e] = y0; X1[e] = x1; Y1[e] = y1;
      CX[e] = (x0 + x1) / 2 + nx * k; CY[e] = (y0 + y1) / 2 + ny * k;
    }
  }
  const P = { x: 0, y: 0, nx: 0, ny: 0 };
  function onEdge(e, t) {
    const u = 1 - t;
    P.x = u * u * X0[e] + 2 * u * t * CX[e] + t * t * X1[e];
    P.y = u * u * Y0[e] + 2 * u * t * CY[e] + t * t * Y1[e];
    const tx = 2 * u * (CX[e] - X0[e]) + 2 * t * (X1[e] - CX[e]), ty = 2 * u * (CY[e] - Y0[e]) + 2 * t * (Y1[e] - CY[e]);
    const l = Math.hypot(tx, ty) || 1; P.nx = -ty / l; P.ny = tx / l;
    return P;
  }

  // ---------------------------------------------------------------- visible worms + flashes
  const worms = Array.from({ length: MAXW }, () => ({
    on: false, path: new Int8Array(MAXP), wts: new Float32Array(MAXP), len: 0, stuck: false, t0: 0, hop: 0.3,
    arrived: 0, state: 0, fade: 0, tx: new Float32Array(TRAIL), ty: new Float32Array(TRAIL), tn: 0, th: -1,
    j1: 0, j2: 0, j3: 0, body: 60, sp: 0, sgn: 1, mag: 1,
  }));
  const flashes = Array.from({ length: MAXF }, () => ({ on: false, node: 0, t: 0, sgn: 1, mag: 1, stuck: false }));
  function grabWorm() {
    let best = null;
    for (const wm of worms) { if (!wm.on) return wm; if (wm.state === 1 && (!best || wm.fade > best.fade)) best = wm; }
    return best;
  }
  function startWorm(wm, len, stuck, co, i) {
    Object.assign(wm, { on: true, len, stuck, t0: co.t0 + (i ? 0.06 + rand() * 0.2 : 0), hop: co.hop, arrived: 0, state: 0, fade: 0, tn: 0, th: -1, sp: 0 });
    wm.j1 = rand() * TAU; wm.j2 = rand() * TAU; wm.j3 = rand() * TAU;
    wm.body = (42 + 2.6 * Math.min(S.infinite ? 12 : S.L, 14)) * S.k;
    if (reduced) { wm.state = 2; staticTrail(wm); }
  }
  function pushTrail(wm, x, y, force) {
    if (wm.th >= 0) { const dx = x - wm.tx[wm.th], dy = y - wm.ty[wm.th]; if (!force && dx * dx + dy * dy < 5) return; }
    wm.th = (wm.th + 1) % TRAIL; wm.tx[wm.th] = x; wm.ty[wm.th] = y; if (wm.tn < TRAIL) wm.tn++;
  }
  function headAt(wm, s) {
    if (wm.len === 0) { P.x = NX[wm.path[0]]; P.y = NY[wm.path[0]]; P.nx = 0; P.ny = 0; return P; }
    let i = Math.floor(s); if (i >= wm.len) i = wm.len - 1; if (i < 0) i = 0;
    const f = clamp(s - i), e = EID[wm.path[i + 1] * NN + wm.path[i]];
    return onEdge(e, 1 - f);
  }
  function staticTrail(wm) {
    for (let s = 0; s <= wm.len; s += 0.125) { const p = headAt(wm, s); pushTrail(wm, p.x, p.y, true); }
    wm.arrived = wm.len;
  }
  /** Redraw a worm's trail on the current geometry: the whole route for a static worm, the last two hops otherwise. */
  function retrail(wm) {
    wm.tn = 0; wm.th = -1;
    if (wm.state === 2) { staticTrail(wm); return; }
    const end = Math.min(wm.sp, wm.len);
    for (let s = Math.max(0, end - 2); s <= end + 1e-9; s += 0.125) { const p = headAt(wm, s); pushTrail(wm, p.x, p.y, true); }
  }
  function flash(node, sgn, mag, stuck = false) {
    if (reduced) return;
    const f = flashes.find((x) => !x.on) || flashes[0];
    Object.assign(f, { on: true, node, t: 0, sgn, mag, stuck });
  }

  function step(dt, t) {
    S.simT += dt;
    if (!S.introGo) return;
    S.intro = Math.min(1, S.intro + dt / 1.3);
    // the first worms set off while the interlinks are still being drawn: they carve the routes
    if (S.intro >= 0.5 && !S.started) { S.started = true; release(); }
    S.tilt = lerp(S.tilt, S.tiltT, 1 - Math.exp(-dt * 3));
    positions(S.simT);
    commitDue();
    if (S.auto && S.started && S.simT - S.lastRel > (S.multi === 1 ? 0.5 : S.multi === 32 ? 0.72 : 1.0) && cohorts.length < 7) release();
    for (let e = 0; e < NE; e++) HEAT[e] *= Math.exp(-dt * 1.4);
    for (let i = 0; i < NN; i++) PULSE[i] *= Math.exp(-dt * 4);
    for (const f of flashes) if (f.on && (f.t += dt) > 1.1) f.on = false;
    const amp = 5.5 * S.k;
    for (const wm of worms) {
      if (!wm.on || wm.state === 2) continue;
      const s = (S.simT - wm.t0) / wm.hop;
      if (wm.state === 1) { wm.fade += dt / 0.85; if (wm.fade >= 1) wm.on = false; continue; }
      if (s < 0) continue;
      const sc = Math.min(s, wm.len);
      while (wm.arrived < Math.floor(sc)) {
        const k = ++wm.arrived, node = wm.path[k];
        HEAT[EID[node * NN + wm.path[k - 1]]] += 0.55;
        PULSE[node] = Math.min(1.4, PULSE[node] + 0.6);
        flash(node, wm.wts[k] < 0 ? -1 : 1, Math.min(1, Math.abs(wm.wts[k] / (S.res || 1))));
      }
      const nsub = Math.min(14, Math.max(1, Math.ceil((sc - wm.sp) * 12)));
      for (let n = 1; n <= nsub; n++) {
        const si = lerp(wm.sp, sc, n / nsub), tau = S.simT - dt * (1 - n / nsub);
        const p = headAt(wm, si), f = si - Math.floor(si), env = si >= wm.len ? 0 : Math.sin(Math.PI * f);
        const jit = env * amp * (Math.sin(wm.j1 + tau * 3.1) + 0.6 * Math.sin(wm.j2 + tau * 5.7) + 0.35 * Math.sin(wm.j3 + tau * 9.3));
        pushTrail(wm, p.x + p.nx * jit, p.y + p.ny * jit, wm.tn === 0);
      }
      wm.sp = sc;
      const kk = Math.min(Math.floor(sc), wm.len);
      wm.sgn = wm.wts[kk] < 0 ? -1 : 1; wm.mag = Math.min(1, Math.abs(wm.wts[kk] / (S.res || 1)));
      if (s >= wm.len + 0.3) { wm.state = 1; if (wm.stuck) flash(wm.path[wm.len], 1, 1, true); }
    }
  }

  // ---------------------------------------------------------------- draw
  function draw(g, t, dt) {
    if (!reduced && S.running) step(dt, t);
    else positions(S.simT);
    if (S.dirty && (reduced || S.simT - S.lastCalc > 0.09)) { S.dirty = false; S.lastCalc = S.simT; recompute(); }
    g.clearRect(0, 0, S.w, S.h);
    drawBack(g, t);
    drawEdges(g);
    drawWorms(g);
    drawNodes(g, t);
    drawFlashes(g);
  }
  function drawBack(g, t) {
    const o = S.obj, r = (110 + 30 * Math.sin(t * 1.3)) * S.k;
    g.globalAlpha = 0.55 * S.intro;
    g.drawImage(SPR.m, NX[o] - r, NY[o] - r, 2 * r, 2 * r);
    g.globalAlpha = 1;
    g.fillStyle = A20(AMB, 0.35);
    for (let i = 0; i < 56; i++) {
      const x = SPORES[i * 3] * S.w + Math.sin(t * 0.15 + SPORES[i * 3 + 2]) * 14, y = SPORES[i * 3 + 1] * S.h + Math.cos(t * 0.11 + SPORES[i * 3 + 2]) * 10;
      const a = 0.25 + 0.25 * Math.sin(t * 0.8 + SPORES[i * 3 + 2] * 3);
      g.globalAlpha = a * S.intro; g.fillRect(x, y, 1.3, 1.3);
    }
    g.globalAlpha = 1;
  }
  function edgePath(g, e, prog) {
    if (prog >= 1) { g.moveTo(X0[e], Y0[e]); g.quadraticCurveTo(CX[e], CY[e], X1[e], Y1[e]); return; }
    const p = onEdge(e, prog);
    g.moveTo(X0[e], Y0[e]); g.quadraticCurveTo(lerp(X0[e], CX[e], prog), lerp(Y0[e], CY[e], prog), p.x, p.y);
  }
  function drawEdges(g) {
    const ip = (e) => clamp((S.intro - 0.18 - e * 0.008) / 0.5);
    g.lineCap = 'round';
    g.lineWidth = 1; g.strokeStyle = INK[2]; g.beginPath();
    for (let e = 0; e < NE; e++) { const pr = ip(e); if (pr > 0) edgePath(g, e, easeOut(pr)); }
    g.stroke();
    if (hasEst) {
      for (let e = 0; e < NE; e++) {
        const a = Math.abs(GH[e]) / GMAX; if (a < 0.03 || ip(e) < 1) continue;
        g.lineWidth = 0.8 + 1.2 * a; g.strokeStyle = A20(GH[e] < 0 ? CYA : AMB, 0.05 + 0.22 * a);
        g.beginPath(); edgePath(g, e, 1); g.stroke();
      }
    }
    for (let e = 0; e < NE; e++) {
      if (HEAT[e] < 0.03) continue;
      g.lineWidth = 1 + 1.6 * Math.min(1, HEAT[e]); g.strokeStyle = A20(AMB, Math.min(0.6, HEAT[e] * 0.5));
      g.beginPath(); edgePath(g, e, 1); g.stroke();
    }
    // data-flow arrowheads (u → v); worms crawl against them
    g.lineWidth = 1; g.strokeStyle = INK[5]; g.beginPath();
    const hs = 4.5 * S.k;
    for (let e = 0; e < NE; e++) {
      if (ip(e) < 1) continue;
      const p = onEdge(e, 0.8), ang = Math.atan2(-P.nx, P.ny), x = p.x, y = p.y;
      g.moveTo(x - hs * Math.cos(ang - 0.5), y - hs * Math.sin(ang - 0.5)); g.lineTo(x, y);
      g.lineTo(x - hs * Math.cos(ang + 0.5), y - hs * Math.sin(ang + 0.5));
    }
    g.stroke();
  }
  function drawWorms(g) {
    for (const wm of worms) {
      if (!wm.on || wm.tn < 2) continue;
      const vis = wm.state === 1 ? 1 - wm.fade : 1;
      // the route so far: the path contribution this worm carries
      g.lineWidth = 1.1; g.strokeStyle = A20(AMB, (wm.state === 2 ? 0.32 : 0.22) * vis);
      g.beginPath();
      for (let n = wm.tn - 1; n >= 0; n--) {
        const i = (wm.th - n + TRAIL) % TRAIL;
        if (n === wm.tn - 1) g.moveTo(wm.tx[i], wm.ty[i]); else g.lineTo(wm.tx[i], wm.ty[i]);
      }
      g.stroke();
      // segmented body along the trail, head first
      const len = wm.body * (wm.state === 1 ? 1 - 0.7 * wm.fade : 1), seg = len / NSEG;
      let i = wm.th, px = wm.tx[i], py = wm.ty[i], need = 0, left = wm.tn - 1, nb = 0;
      const ph = S.simT * 7 + wm.j1;
      for (let sgi = 0; sgi < NSEG; sgi++) {
        while (need > 0 && left > 0) {
          const j = (i - 1 + TRAIL) % TRAIL, dx = wm.tx[j] - px, dy = wm.ty[j] - py, d = Math.hypot(dx, dy);
          if (d >= need) { px += dx * need / d; py += dy * need / d; need = 0; break; }
          need -= d; px = wm.tx[j]; py = wm.ty[j]; i = j; left--;
        }
        if (need > 0) break;
        const fr = sgi / NSEG, wave = 1 + 0.2 * Math.sin(ph - sgi * 0.95), r = 9 * S.k * (1 - 0.55 * fr) * wave;
        g.globalAlpha = vis * 0.7 * (1 - 0.5 * fr);
        g.drawImage(SPR.a, px - r, py - r, 2 * r, 2 * r);
        BEAD[nb * 3] = px; BEAD[nb * 3 + 1] = py; BEAD[nb * 3 + 2] = (2.5 - 1.3 * fr) * S.k * wave; nb++;
        need = seg;
      }
      g.globalAlpha = vis; g.fillStyle = '#ffe6bd'; g.beginPath();
      for (let b = 0; b < nb; b++) { g.moveTo(BEAD[b * 3] + BEAD[b * 3 + 2], BEAD[b * 3 + 1]); g.arc(BEAD[b * 3], BEAD[b * 3 + 1], BEAD[b * 3 + 2], 0, TAU); }
      g.fill();
      // gradient packet at the head
      if (wm.state !== 2) {
        const r = (5 + 7 * wm.mag) * S.k;
        g.globalAlpha = vis; g.drawImage(wm.sgn < 0 ? SPR.c : SPR.h, wm.tx[wm.th] - r, wm.ty[wm.th] - r, 2 * r, 2 * r);
      }
      g.globalAlpha = 1;
    }
  }
  function ringArc(g, x, y, r, frac, col, w) {
    if (frac <= 0.002) return;
    g.lineWidth = w; g.strokeStyle = col; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, frac)); g.stroke();
  }
  function drawNodes(g, t) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < NN; i++) {
      const sc = easeBack(clamp((S.intro - i * 0.045) / 0.42));
      if (sc <= 0.01) continue;
      const x = NX[i], y = NY[i], r = NR[i] * sc * (1 + 0.12 * Math.min(1, PULSE[i])), rr = r + 7 * S.k;
      const isObj = i === S.obj, hov = i === S.hover;
      if (PULSE[i] > 0.05) { const gr = r * (2.6 + PULSE[i]); g.globalAlpha = Math.min(0.6, PULSE[i] * 0.5); g.drawImage(SPR.a, x - gr, y - gr, 2 * gr, 2 * gr); g.globalAlpha = 1; }
      g.fillStyle = '#0a0d19'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      g.lineWidth = hov ? 1.6 : 1; g.strokeStyle = isObj ? MAG[17] : hov ? WHT[16] : INK[8]; g.stroke();
      // adjoint rings: track, exact (dashed ghost), worm estimate (solid)
      g.lineWidth = 1; g.strokeStyle = INK[2]; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.stroke();
      g.setLineDash([2, 3]);
      ringArc(g, x, y, rr + 3.2 * S.k, Math.abs(LAM[i]) / LMAX * sc, WHT[9], 1);
      g.setLineDash([]);
      if (hasEst) ringArc(g, x, y, rr, Math.abs(LAMH[i]) / LMAX * sc, LAMH[i] < 0 ? CYA[19] : AMB[19], 2.6 * S.k);
      g.fillStyle = isObj ? '#ffd6f4' : i >= 6 ? WHT[15] : WHT[19];
      g.font = `600 ${Math.max(11, Math.round((i >= 6 ? 9.5 : 12) * S.k))}px "JetBrains Mono", monospace`;
      g.fillText(NAMES[i], x, y + 0.5);
      if (isObj) {
        g.lineWidth = 1.4; g.strokeStyle = MAG[16]; g.beginPath();
        const R = rr + 9 * S.k, a0 = reduced ? 0.4 : t * 0.7;
        for (let k = 0; k < 4; k++) { const a = a0 + k * Math.PI / 2; g.moveTo(x + Math.cos(a) * R, y + Math.sin(a) * R); g.lineTo(x + Math.cos(a) * (R + 6 * S.k), y + Math.sin(a) * (R + 6 * S.k)); }
        g.stroke();
        g.fillStyle = '#ff9be6'; g.font = `600 ${Math.max(14, Math.round(13 * S.k))}px "Space Grotesk", sans-serif`;
        const ly = y - R - 12 * S.k;
        g.fillText('Q', x - 3 * S.k, ly);
        g.font = `600 ${Math.max(11, Math.round(9 * S.k))}px "JetBrains Mono", monospace`; g.fillText(NAMES[i], x + 4 + 5 * S.k, ly - 5 * S.k);
      }
    }
  }
  function drawFlashes(g) {
    for (const f of flashes) {
      if (!f.on) continue;
      const x = NX[f.node], y = NY[f.node], p = easeOut(clamp(f.t / 1.1)), a = 1 - p;
      if (f.stuck) {
        const s = 5 * S.k; g.lineWidth = 1.6; g.strokeStyle = A20(WHT, 0.8 * a); g.beginPath();
        g.moveTo(x - s, y - NR[f.node] - 10 * S.k - s); g.lineTo(x + s, y - NR[f.node] - 10 * S.k + s);
        g.moveTo(x + s, y - NR[f.node] - 10 * S.k - s); g.lineTo(x - s, y - NR[f.node] - 10 * S.k + s); g.stroke();
        continue;
      }
      const spawn = f.sgn === 0;
      g.lineWidth = spawn ? 2 : 1.4; g.strokeStyle = A20(spawn ? MAG : f.sgn < 0 ? CYA : AMB, 0.7 * a * (0.4 + 0.6 * f.mag));
      g.beginPath(); g.arc(x, y, NR[f.node] + (8 + (spawn ? 60 : 26) * p) * S.k, 0, TAU); g.stroke();
    }
  }

  // ---------------------------------------------------------------- pointer
  function hit(x, y) {
    let best = -1, bd = 1e9;
    for (let i = 0; i < NN; i++) { const d = Math.hypot(x - NX[i], y - NY[i]); if (d < NR[i] + 12 && d < bd) { bd = d; best = i; } }
    return best;
  }
  let tipTimer = 0;
  function showTip(i, ev) {
    const r = canvas.getBoundingClientRect();
    const html = `<b>x<sub>${NAMES[i]}</sub> = ${C.x[i].toFixed(3)}</b><br>λ<sub>${NAMES[i]}</sub> exact ${LAM[i].toFixed(3)}<br>worms ${hasEst ? LAMH[i].toFixed(3) : '–'}${i === S.obj ? '<br>objective Q here' : ''}`;
    tip.show(r.left + NX[i] * (r.width / S.w), r.top + (NY[i] - NR[i] - 8) * (r.height / S.h), html, 'top');
    clearTimeout(tipTimer);
    if (ev && ev.pointerType === 'touch') tipTimer = setTimeout(() => tip.hide(), 2600);
  }
  function onPointer(type, p, ev) {
    const h = hit(p.x, p.y);
    if (type === 'move') {
      if (h !== S.hover) { S.hover = h; canvas.style.cursor = h >= 0 ? 'pointer' : ''; }
      if (h >= 0 && ev.pointerType !== 'touch') showTip(h, ev); else if (ev.pointerType !== 'touch') tip.hide();
    } else if (type === 'down') S.down = h;
    else if (type === 'up') {
      if (h >= 0 && h === S.down) { setObjective(h); showTip(h, ev); }
      S.down = -1;
    } else if (type === 'leave') { S.hover = -1; S.down = -1; if (!ev || ev.pointerType !== 'touch') tip.hide(); }
    if (!S.running) stage.invalidate();
  }

  // ---------------------------------------------------------------- stages
  const stage = createStage(stageEl, { canvas, draw, onResize: layout, onPointer });
  Object.defineProperty(S, 'running', { get: () => stage.running });
  const chart = createStage(chartBox, { canvas: chartCanvas, draw: drawChart, onPointer: chartPointer, continuous: false });

  // ---------------------------------------------------------------- chart: cos and rel. error vs worm length
  let chartTimer = 0;
  const CH = { l: 38, r: 8, t: 20, b: 24, gap: 26, infW: 24, infGap: 16, pw: 1, ph: 1 };
  const chX = (k) => CH.l + CH.pw * k / KMAX;
  const chXI = () => CH.l + CH.pw + CH.infGap + CH.infW / 2;
  const chY1 = (c) => CH.t + CH.ph * (1 - clamp(c, 0, 1));
  const LOGLO = -3, LOGHI = 0.25;
  const chY2 = (v) => CH.t + CH.ph + CH.gap + CH.ph * (LOGHI - Math.log10(clamp(v, 10 ** LOGLO, 10 ** LOGHI))) / (LOGHI - LOGLO);
  function drawChart(g, t, dt, s) {
    if (!s.visible) return; // off screen: drawn by its first frame on screen
    const W = s.w, H = s.h;
    CH.pw = W - CH.l - CH.r - CH.infW - CH.infGap;
    CH.ph = (H - CH.t - CH.b - CH.gap) / 2;
    g.clearRect(0, 0, W, H);
    const m = S.loopless ? 1 : 0, xi = chXI(), top2 = CH.t + CH.ph + CH.gap;
    g.font = '500 11px "JetBrains Mono", monospace'; g.textBaseline = 'middle';
    // ∞ band + panels
    g.fillStyle = 'rgba(255,181,71,0.05)'; g.fillRect(xi - CH.infW / 2, CH.t - 4, CH.infW, H - CH.t - CH.b + 4);
    g.lineWidth = 1; g.strokeStyle = INK[2]; g.beginPath();
    for (const c of [0, 0.5, 1]) { const y = Math.round(chY1(c)) + 0.5; g.moveTo(CH.l, y); g.lineTo(xi + CH.infW / 2, y); }
    for (const v of [1, 0.1, 0.01, 0.001]) { const y = Math.round(chY2(v)) + 0.5; g.moveTo(CH.l, y); g.lineTo(xi + CH.infW / 2, y); }
    g.stroke();
    g.fillStyle = WHT[9]; g.textAlign = 'right';
    [[1, '1'], [0.5, '.5'], [0, '0']].forEach(([c, s2]) => g.fillText(s2, CH.l - 6, chY1(c)));
    [[1, '1'], [0.1, '.1'], [0.01, '.01'], [0.001, '.001']].forEach(([v, s2]) => g.fillText(s2, CH.l - 6, chY2(v)));
    g.textAlign = 'left'; g.fillStyle = WHT[11];
    g.fillText('COSINE SIMILARITY', CH.l, CH.t - 11);
    g.fillText('RELATIVE ERROR · LOG', CH.l, top2 - 11);
    g.textAlign = 'center'; g.fillStyle = WHT[9];
    for (let k = 0; k <= KMAX; k += 4) g.fillText(String(k), chX(k), H - CH.b + 12);
    g.font = '600 12px "Noto Sans Math", "JetBrains Mono", monospace'; g.fillText('∞', xi, H - CH.b + 12);
    g.font = '500 11px "JetBrains Mono", monospace';
    // axis break between L = 24 and ∞
    g.strokeStyle = WHT[7]; g.beginPath();
    const bx = CH.l + CH.pw + CH.infGap / 2 - 2;
    for (const y of [chY1(0), chY2(0.001)]) { g.moveTo(bx - 2, y + 4); g.lineTo(bx + 2, y - 4); g.moveTo(bx + 2, y + 4); g.lineTo(bx + 6, y - 4); }
    g.stroke();
    // selected L
    const sx = S.infinite ? xi : chX(S.L);
    g.strokeStyle = AMB[7]; g.beginPath(); g.moveTo(sx + 0.5, CH.t - 4); g.lineTo(sx + 0.5, H - CH.b); g.stroke();
    // expectation (∞ many worms): dashed neutral
    const E = EXP[m];
    g.setLineDash([4, 3]); g.lineWidth = 1.4; g.strokeStyle = 'rgba(185,192,214,0.75)';
    g.beginPath(); for (let k = 0; k <= KMAX; k++) { const x = chX(k), y = chY1(E.cos[k]); if (k) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke();
    g.beginPath(); for (let k = 0; k <= KMAX; k++) { const x = chX(k), y = chY2(E.rel[k]); if (k) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke();
    g.setLineDash([]);
    g.fillStyle = '#05060d'; g.strokeStyle = 'rgba(185,192,214,0.9)';
    for (const y of [chY1(INF[m].cos), chY2(INF[m].rel)]) { g.beginPath(); g.arc(xi, y, 3.5, 0, TAU); g.fill(); g.stroke(); }
    if (INF[m].rel === 0) { g.fillStyle = WHT[9]; g.fillText('↓0', xi, chY2(0.001) - 10); }
    // live worms
    const lm = LIVE.max;
    if (lm >= 0) {
      g.lineWidth = 2; g.strokeStyle = '#ffb547'; g.lineJoin = 'round';
      g.beginPath(); for (let k = 0; k <= lm; k++) { const x = chX(k), y = chY1(LIVE.cos[k]); if (k) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke();
      g.beginPath(); for (let k = 0; k <= lm; k++) { const x = chX(k), y = chY2(LIVE.rel[k]); if (k) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke();
      g.fillStyle = '#ffb547';
      for (let k = 0; k <= lm; k++) { g.beginPath(); g.arc(chX(k), chY1(LIVE.cos[k]), 2.2, 0, TAU); g.fill(); g.beginPath(); g.arc(chX(k), chY2(LIVE.rel[k]), 2.2, 0, TAU); g.fill(); }
      if (LIVE.infOk) for (const y of [chY1(LIVE.icos), chY2(LIVE.irel)]) { g.beginPath(); g.arc(xi, y, 4, 0, TAU); g.fill(); }
      // direct label at the selected length (or the deepest length sampled so far)
      const [c, r, kr] = current();
      if (Number.isFinite(c)) {
        const lx = kr === Infinity ? xi : chX(kr), t2 = CH.t + CH.ph + CH.gap;
        g.lineWidth = 2; g.strokeStyle = '#05060d';
        for (const [y, v, top] of [[chY1(c), fmtCos(c), CH.t], [chY2(r), fmtRel(r), t2]]) {
          g.fillStyle = '#ffd38a'; g.beginPath(); g.arc(lx, y, 4.6, 0, TAU); g.fill(); g.stroke();
          g.fillStyle = WHT[19]; g.textAlign = lx > CH.l + CH.pw * 0.7 ? 'right' : 'left';
          g.fillText(v, lx + (g.textAlign === 'right' ? -9 : 9), y < top + 16 ? y + 12 : y - 10);
        }
      }
    } else {
      g.fillStyle = WHT[9]; g.textAlign = 'center'; g.fillText('Release worms to sample', CH.l + CH.pw / 2, chY2(0.03));
    }
    // hover crosshair
    if (S.hoverL >= -1) {
      const hx = S.hoverL < 0 ? xi : chX(S.hoverL);
      g.strokeStyle = WHT[7]; g.lineWidth = 1; g.beginPath(); g.moveTo(hx + 0.5, CH.t - 4); g.lineTo(hx + 0.5, H - CH.b); g.stroke();
    }
  }
  function chartPointer(type, p, ev) {
    if (type === 'leave' || type === 'up') {
      if (ev && ev.pointerType === 'touch') { clearTimeout(chartTimer); chartTimer = setTimeout(() => { S.hoverL = -2; tip.hide(); chart.invalidate(); }, 2600); return; }
      if (type === 'leave') { S.hoverL = -2; tip.hide(); chart.invalidate(); }
      return;
    }
    if (type !== 'move' && type !== 'down') return;
    const W = chart.w;
    const k = p.x > CH.l + CH.pw + CH.infGap / 2 ? -1 : clamp(Math.round((p.x - CH.l) / CH.pw * KMAX), 0, KMAX);
    if (p.x < CH.l - 10 || p.x > W) { S.hoverL = -2; tip.hide(); chart.invalidate(); return; }
    S.hoverL = k;
    const m = S.loopless ? 1 : 0, ex = k < 0 ? INF[m] : { cos: EXP[m].cos[k], rel: EXP[m].rel[k] };
    let live = null;
    if (k < 0 && LIVE.infOk) live = [LIVE.icos, LIVE.irel];
    else if (k >= 0 && k <= LIVE.max) live = [LIVE.cos[k], LIVE.rel[k]];
    const r = chartCanvas.getBoundingClientRect();
    const x = k < 0 ? chXI() : chX(k);
    tip.show(r.left + x * (r.width / chart.w), r.top + 6, `<b>L = ${k < 0 ? '∞' : k}</b><br>${live ? `<b>${fmtCos(live[0])}</b> cos · <b>${fmtRel(live[1])}</b> rel — worms` : 'not sampled yet — worms'}<br>${fmtCos(ex.cos)} cos · ${fmtRel(ex.rel)} rel — expectation`, 'top');
    chart.invalidate();
  }

  // ---------------------------------------------------------------- controls
  function setMode(silent = false) {
    S.mode = (S.loopless ? 1 : 0) + (S.infinite ? 2 : 0);
    kindBtns.forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.kind === S.mode)));
    lenCtrl?.classList.toggle('is-off', S.infinite);
    S.dirty = true; recompute();
    if (!silent) announce(`${S.infinite ? 'Infinite' : 'Finite'}, ${S.loopless ? 'loopless' : 'looped'} worms${S.infinite ? '' : ` of length ${S.L}`}.`);
  }
  function setObjective(o) {
    if (o === S.obj && hasEst) return;
    setMath(o); clearStats(); buildObjDOM();
    const ho = hud('obj'); if (ho) ho.innerHTML = `Q<sup>${NAMES[o]}</sup>`;
    PULSE[o] = 1.4;
    if (reduced) seedStatic(); else if (S.started) release();
    recompute();
    announce(`Objective Q at node ${NAMES[o]}. Exact adjoint recomputed; worm statistics restarted.`);
  }
  function seedStatic() { for (let i = 0; i < 8; i++) release(512); }

  const Linput = q('#worm-L');
  if (Linput) bindRange(Linput, q('[data-worm-L-out]'), (v) => { if (v === S.L) return; S.L = v; S.dirty = true; recompute(); }, (v) => String(v));
  const segLoop = q('[data-worm-loop]'), segFin = q('[data-worm-fin]'), segMulti = q('[data-worm-multi]');
  const loopApi = segLoop ? bindSeg(segLoop, (v) => { S.loopless = v === 'loopless'; setMode(); if (reduced) seedStatic(); }) : null;
  const finApi = segFin ? bindSeg(segFin, (v) => { S.infinite = v === 'infinite'; setMode(); if (reduced) seedStatic(); }) : null;
  if (segMulti) bindSeg(segMulti, (v) => { S.multi = +v || 512; });
  kindBtns.forEach((b) => b.addEventListener('click', () => {
    const k = +b.dataset.kind;
    loopApi?.select(k & 1 ? 'loopless' : 'looped');
    finApi?.select(k & 2 ? 'infinite' : 'finite');
  }));
  relBtn?.addEventListener('click', () => {
    S.introGo = true;
    if (!S.started) { S.intro = 1; S.started = true; }
    release();
    if (!reduced) { relBtn.classList.remove('is-pulse'); void relBtn.offsetWidth; relBtn.classList.add('is-pulse'); }
    if (!S.running) stage.invalidate();
  });
  if (autoBtn) {
    if (reduced) autoBtn.hidden = true;
    autoBtn.setAttribute('aria-pressed', String(S.auto));
    autoBtn.addEventListener('click', () => { S.auto = !S.auto; autoBtn.setAttribute('aria-pressed', String(S.auto)); });
  }
  q('[data-act="reset"]')?.addEventListener('click', () => {
    clearStats(); S.hops = 0; recompute();
    if (reduced) { seedStatic(); recompute(); }
    announce('Worm statistics cleared.');
  });
  function buildObjDOM() {
    if (!objList) return;
    if (!objList.children.length) {
      for (let i = 0; i < NN; i++) {
        const b = el('button', { type: 'button', class: `worm-obj${i >= 6 ? ' worm-obj--moon' : ''}`, 'aria-pressed': 'false', 'aria-label': `Objective at node ${NAMES[i]}`, 'data-cursor': 'objective' }, NAMES[i]);
        b.addEventListener('click', () => setObjective(i));
        objList.append(b);
      }
    }
    Array.from(objList.children).forEach((b, i) => b.setAttribute('aria-pressed', String(i === S.obj)));
  }

  // ---------------------------------------------------------------- worm-directive (secondary)
  const dir = q('.worm-dir');
  const dirTl = [];
  function initDirective() {
    if (!dir) return null;
    const svg = $('.worm-dir__svg', dir);
    const trail = $('.wd-route--trail', dir), worm = $('.wd-route--worm', dir), back = $('.wd-route--back', dir);
    const labs = $$('.wd-lab', dir), heads = $$('.wd-head', dir), nodes = $$('.wd-n', dir);
    const rows = Object.fromEntries($$('[data-chain]', dir).map((r) => [r.dataset.chain, r]));
    const bounds = (svg?.dataset.bounds || '0.2,0.4,0.6,0.8').split(',').map(Number);
    const hopOf = (p) => { let i = 0; while (i < 4 && p >= bounds[i]) i++; return i; };
    const order = ['A', 'B', 'C', 'B', 'C', 'A'];
    const lightNode = (n, cls) => nodes.forEach((g) => g.classList.toggle(cls, g.dataset.n === n));
    const finalState = () => {
      trail.style.strokeDashoffset = '0';
      labs.forEach((l) => l.classList.add('is-on')); heads.forEach((h) => h.classList.add('is-on'));
      Object.values(rows).forEach((r) => r.classList.add('is-on'));
    };
    if (reduced || !gsap) { finalState(); $$('[data-dir]', dir).forEach((b) => b.addEventListener('click', finalState)); return null; }
    const st = { p: 0, b: 1 };
    let tl = null;
    const clearRun = () => { worm.style.opacity = '0'; back.style.opacity = '0'; nodes.forEach((g) => g.classList.remove('is-hit', 'is-hit-b')); };
    const fwd = () => {
      tl?.kill(); st.p = 0; clearRun();
      labs.forEach((l) => l.classList.remove('is-on', 'is-back')); heads.forEach((h) => h.classList.remove('is-on', 'is-back'));
      rows.fwd?.classList.remove('is-on'); rows.bwd?.classList.remove('is-on'); rows.f?.classList.remove('is-on');
      worm.style.opacity = '1';
      tl = gsap.timeline();
      tl.to(st, {
        p: 1.1, duration: 4.2, ease: 'none',
        onUpdate: () => {
          const p = Math.min(1, st.p), h = hopOf(p);
          worm.style.strokeDashoffset = String(0.097 - st.p);
          trail.style.strokeDashoffset = String(1 - p);
          labs.forEach((l, i) => l.classList.toggle('is-on', i <= h && p > 0.01));
          heads.forEach((hh, i) => hh.classList.toggle('is-on', i < h || p >= 1));
          lightNode(order[p >= 1 ? 5 : Math.min(5, h + 1)], 'is-hit');
        },
      }).add(() => { rows.fwd?.classList.add('is-on'); rows.f?.classList.add('is-on'); worm.style.opacity = '0'; lightNode('', 'is-hit'); });
      return tl;
    };
    const bwd = () => {
      tl?.kill(); st.b = 1; clearRun();
      trail.style.strokeDashoffset = '0';
      back.style.opacity = '1';
      tl = gsap.timeline();
      tl.to(st, {
        b: -0.06, duration: 3.2, ease: 'power1.inOut',
        onUpdate: () => {
          const p = clamp(st.b), h = hopOf(p);
          back.style.strokeDashoffset = String(-st.b);
          labs.forEach((l, i) => { l.classList.toggle('is-back', i >= h); l.classList.add('is-on'); });
          heads.forEach((hh, i) => hh.classList.toggle('is-back', i >= h));
          lightNode(order[h], 'is-hit-b');
        },
      }).add(() => { rows.bwd?.classList.add('is-on'); rows.f?.classList.add('is-on'); back.style.opacity = '0'; lightNode('', 'is-hit-b'); });
      return tl;
    };
    let intro = false; // the run playing is the forward-then-backward one below (a button's run is the visitor's)
    $('[data-dir="fwd"]', dir)?.addEventListener('click', () => { intro = false; fwd(); });
    $('[data-dir="bwd"]', dir)?.addEventListener('click', () => { intro = false; bwd(); });
    // while motion is paused (core/pause.js) that run shows its end at once, as reduced motion shows the final
    // state: the forward run completes (its last step starts the backward one), then the backward run
    const finish = () => { for (let k = 0; k < 2 && tl && tl.progress() < 1; k++) tl.progress(1); };
    // the forward-then-backward run plays once the figure is really on screen (a menu or palette jump that only
    // passes over it leaves it for the visitor's return) and holds while the figure is off screen
    const trig = ST ? onceOnScreen(ST, dir, 'top 72%', () => { intro = true; fwd().call(bwd, null, '+=0.6'); if (motionPaused()) finish(); }) : null;
    const offMotion = onMotionChange((paused) => { if (paused && intro) finish(); });
    let held = false;
    const ioHold = new IntersectionObserver((entries) => {
      const vis = entries[entries.length - 1].isIntersecting;
      if (!vis && tl?.isActive()) { tl.pause(); held = true; } else if (vis && held) { held = false; tl?.resume(); }
    });
    ioHold.observe(dir);
    return { kill: () => { tl?.kill(); trig?.kill(); ioHold.disconnect(); offMotion(); } };
  }
  const dirApi = initDirective();

  // ---------------------------------------------------------------- StarPropagation (scroll-scrubbed)
  let spTl = null;
  const sp = q('.worm-sp');
  if (sp) {
    const p1 = $$('.sp-e--p1', sp), wormsP = $$('.sp-worm', sp), all = $$('.sp-e', sp), outs = $$('.sp-n--out', sp);
    const lines = $$('.worm-algo__line', section), phs = $$('[data-sp-ph]', section);
    const phase = (n) => { lines.forEach((l) => l.classList.toggle('is-on', +l.dataset.line === n)); phs.forEach((p) => p.classList.toggle('is-on', +p.dataset.spPh === n)); };
    if (reduced || !gsap || !ST) {
      p1.forEach((e) => e.classList.add('is-lit')); outs.forEach((n) => n.classList.add('is-filled')); all.forEach((e) => e.classList.add('is-sgd'));
      lines.forEach((l) => l.classList.add('is-on')); phs.forEach((p) => p.classList.add('is-on'));
    } else {
      phase(1);
      spTl = gsap.timeline({
        scrollTrigger: { trigger: sp, start: 'top 82%', end: 'bottom 38%', scrub: 0.7, onUpdate: (self) => phase(self.progress < 0.55 ? 1 : 2) },
      });
      spTl.to(wormsP, { opacity: 1, duration: 0.05 }, 0)
        .fromTo(wormsP, { strokeDashoffset: 0.26 }, { strokeDashoffset: -1, duration: 0.4, ease: 'none', stagger: 0.03 }, 0)
        .to(p1, { stroke: 'rgba(255,181,71,.75)', strokeWidth: 1.5, duration: 0.15, stagger: 0.02 }, 0.12)
        .to(outs.map((n) => $('circle', n)), { fill: 'rgba(255,181,71,.3)', stroke: '#ffd38a', duration: 0.12, stagger: 0.05 }, 0.3)
        .to(wormsP, { opacity: 0, duration: 0.05 }, 0.5)
        .to(all, { stroke: 'rgba(255,196,120,.62)', duration: 0.06, stagger: { each: 0.012, from: 'start' } }, 0.56)
        .to(all, { stroke: 'rgba(160,180,255,.3)', duration: 0.08, stagger: { each: 0.012, from: 'start' } }, 0.66);
    }
  }

  // ---------------------------------------------------------------- scroll choreography + start
  const triggers = [];
  if (!reduced && ST) {
    triggers.push(ST.create({ trigger: stageEl, start: 'top bottom', end: 'bottom top', onUpdate: (self) => { S.tiltT = (self.progress - 0.5) * 0.09; } }));
  }
  const ios = [];
  const ioStage = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { S.introGo = true; ioStage.disconnect(); }
  }, { threshold: 0.15 });
  if (!reduced) ioStage.observe(stageEl);
  ios.push(ioStage);
  // createStage (core) reads only the first IntersectionObserver entry of a batch: when the garden leaves and re-enters
  // the viewport between two deliveries (a fast scroll jump, a resize) it can stay paused on screen, worms frozen.
  // One frame after any visibility change, check the real geometry and resume or pause to match.
  const ioWake = new IntersectionObserver(() => requestAnimationFrame(() => {
    const r = canvas.getBoundingClientRect(), vis = r.width > 0 && r.bottom > -120 && r.top < innerHeight + 120;
    if (vis && !stage.running) { stage.visible = true; stage.play(); } else if (!vis && stage.visible) { stage.visible = false; stage.pause(); }
  }), { rootMargin: '120px 0px' });
  ioWake.observe(canvas); ios.push(ioWake);
  // the kind glyphs only crawl while the cards are on screen
  const kindsGrid = q('.worm-kinds__grid');
  if (kindsGrid && !reduced) {
    const ioKinds = new IntersectionObserver((entries) => { for (const e of entries) kindsGrid.classList.toggle('is-vis', e.isIntersecting); });
    ioKinds.observe(kindsGrid); ios.push(ioKinds);
  }

  setMath(S.obj);
  buildObjDOM();
  setText(hud('q'), C.q.toFixed(3)); setText(hud('rho'), C.rho.toFixed(3));
  if (reduced) { S.started = true; seedStatic(); }
  setMode(true);

  // read-only probe for automated checks
  Object.defineProperty(section, '__worm', {
    configurable: true,
    value: {
      state: () => ({ obj: NAMES[S.obj], L: S.L, mode: S.mode, worms: NK[S.mode * NB], live: current(), expected: expected(), q: C.q, rho: C.rho, ndiff: NDIFF, auto: S.auto, multi: S.multi }),
      nodes: () => Array.from({ length: NN }, (_, i) => ({ i, x: NX[i], y: NY[i], r: NR[i] })),
    },
  });

  return {
    destroy() {
      stage.destroy(); chart.destroy();
      triggers.forEach((t) => t.kill());
      spTl?.scrollTrigger?.kill(); spTl?.kill();
      dirApi?.kill();
      ios.forEach((o) => o.disconnect());
      clearTimeout(tipTimer); clearTimeout(chartTimer); tip.hide();
    },
  };
}
