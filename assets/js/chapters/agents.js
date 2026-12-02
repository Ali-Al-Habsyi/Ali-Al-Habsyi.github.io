// Chapter 09 — Agents on the star.
//
// (A) WalkerDRL over a nine-node DL-StarSystem: tabular Q-learning / SARSA(λ)
//     with the documents' loss-configuration reward minus an acquisition cost,
//     on a synthetic world with a synergy pair (D4, D7). Losses are computed in
//     the browser (ridge regression on CombPer features, held-out error).
// (B) HypersimplecticDRL: durations over three avenues of inference on a
//     lattice of the scaled 2-simplex; actions shrink / expand / fluctuate.
// (C) Algorithms 1–3 as step cards driven by scroll (sticky) or a timer.
// (D) CompletionExpansionDRL schematic interactions, (E) AlphaChip illustration.
// Everything here is an illustrative simulation and labelled as such in the page.

import { createStage } from '../core/stage.js';
import { C, rgba, clamp, lerp, rng, bindRange, bindSeg, tip, el, $, $$, TAU, isTouch } from '../core/utils.js';
import { whenNear, onceOnScreen, watchNear } from './_offscreen.js';

/* =============================================================== helpers */
const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const HEAD = '"Space Grotesk", "Inter", system-ui, sans-serif';
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const sgn = (v, d = 3) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`;
const num = (v, d = 3) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
const LIME_RGB = [195, 255, 74];

function gaussian(R) {
  let spare = null;
  return () => {
    if (spare !== null) { const s = spare; spare = null; return s; }
    let u = 0;
    while (u < 1e-12) u = R();
    const v = R(), m = Math.sqrt(-2 * Math.log(u));
    spare = m * Math.sin(TAU * v);
    return m * Math.cos(TAU * v);
  };
}

/** Soft radial glow sprite (cheaper than shadowBlur). */
function sprite(hex, size = 96) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, rgba(hex, 1));
  grd.addColorStop(0.2, rgba(hex, 0.55));
  grd.addColorStop(0.5, rgba(hex, 0.14));
  grd.addColorStop(1, rgba(hex, 0));
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return c;
}
function glow(ctx, spr, x, y, r, a = 1) {
  if (a <= 0.004 || r <= 0.5) return;
  ctx.globalAlpha = Math.min(1, a);
  ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}
function setFont(ctx, size, weight = 500, family = MONO) { ctx.font = `${weight} ${size}px ${family}`; }
function spacing(ctx, v) { if ('letterSpacing' in ctx) ctx.letterSpacing = v; }

/* =============================================================== A · WalkerDRL world */
const K = 8, NA = 9, SETTLE = 8, FULL = 255;
const NAMES = ['D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9'];
const ROLES = ['direct signal', 'partial signal', 'synergy — useful only with D7', 'noisy copy of D2', 'weak signal', 'synergy — useful only with D4', 'noise', 'noise'];
const SYN_A = 2, SYN_B = 5;
const popcount = (m) => { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; };
const setLabel = (m) => { const a = []; for (let j = 0; j < K; j++) if ((m >> j) & 1) a.push(NAMES[j]); return a.length ? `(${a.join(', ')})` : '( )'; };

function cholSolve(A, b, f) {
  const Lm = new Float64Array(f * f);
  for (let i = 0; i < f; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i * f + j];
      for (let k = 0; k < j; k++) s -= Lm[i * f + k] * Lm[j * f + k];
      if (i === j) Lm[i * f + i] = Math.sqrt(Math.max(s, 1e-12));
      else Lm[i * f + j] = s / Lm[j * f + j];
    }
  }
  const y = new Float64Array(f);
  for (let i = 0; i < f; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= Lm[i * f + k] * y[k]; y[i] = s / Lm[i * f + i]; }
  const x = new Float64Array(f);
  for (let i = f - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < f; k++) s -= Lm[k * f + i] * x[k]; x[i] = s / Lm[i * f + i]; }
  return x;
}

/* =============================================================== idle-time work */
// Heavy precomputation (the 256 regressions of the star world, the loss-surface heat map) runs as
// a generator stepped in short slices during idle time, so loading the chapter never blocks the
// main thread with a long task. Without requestIdleCallback (Safari) a slice runs every frame.
function sliced(gen, onDone, { budget = 7, timeout = 400 } = {}) {
  const ric = window.requestIdleCallback, cic = window.cancelIdleCallback;
  let id = 0, dead = false;
  const schedule = () => { id = ric ? ric(tick, { timeout }) : setTimeout(tick, 16); };
  function tick(dl) {
    id = 0;
    if (dead) return;
    try {
      const t0 = performance.now();
      const limit = dl && !dl.didTimeout ? clamp(dl.timeRemaining(), 2, budget) : budget;
      let r = gen.next();
      while (!r.done && performance.now() - t0 < limit) r = gen.next();
      if (r.done) onDone(r.value); else schedule();
    } catch (err) { console.error('[agents] precomputation failed', err); }
  }
  schedule();
  return { cancel() { dead = true; if (id) { if (ric) cic?.(id); else clearTimeout(id); } id = 0; } };
}

/** Synthetic star world: L[s] for all 256 subsets, ridge on "CombPer" features, held-out error.
 *  A generator that yields after every subset (stepped by sliced()). */
function* starWorld(seed = 7, n = 260) {
  const g = gaussian(rng(seed));
  const sample = () => {
    const X = new Float64Array(n * K), y = new Float64Array(n);
    for (let s = 0; s < n; s++) {
      const o = s * K;
      for (let j = 0; j < K; j++) X[o + j] = g();
      X[o + 3] = X[o] + 0.35 * g(); // D5 ≈ D2
      y[s] = 0.85 * X[o] + 0.55 * X[o + 1] + 1.15 * X[o + 2] * X[o + 5] + 0.18 * X[o + 4] + 0.3 * g();
    }
    return { X, y };
  };
  const tr = sample(), va = sample();
  const raw = new Float64Array(256);
  const v = new Float64Array(1 + K + (K * (K - 1)) / 2);
  for (let m = 0; m < 256; m++) {
    const idx = [];
    for (let j = 0; j < K; j++) if ((m >> j) & 1) idx.push(j);
    const f = 1 + idx.length + (idx.length * (idx.length - 1)) / 2;
    const feat = (X, s) => {
      const o = s * K;
      let p = 0;
      v[p++] = 1;
      for (let a = 0; a < idx.length; a++) v[p++] = X[o + idx[a]];
      for (let a = 0; a < idx.length; a++) for (let b = a + 1; b < idx.length; b++) v[p++] = X[o + idx[a]] * X[o + idx[b]];
    };
    const A = new Float64Array(f * f), b = new Float64Array(f);
    for (let s = 0; s < n; s++) {
      feat(tr.X, s);
      const ys = tr.y[s];
      for (let i = 0; i < f; i++) { const vi = v[i]; b[i] += vi * ys; for (let j = 0; j <= i; j++) A[i * f + j] += vi * v[j]; }
    }
    for (let i = 0; i < f; i++) for (let j = 0; j < i; j++) A[j * f + i] = A[i * f + j];
    for (let i = 1; i < f; i++) A[i * f + i] += 1.0;
    const w = cholSolve(A, b, f);
    let se = 0;
    for (let s = 0; s < n; s++) {
      feat(va.X, s);
      let p = 0;
      for (let i = 0; i < f; i++) p += w[i] * v[i];
      const e = p - va.y[s];
      se += e * e;
    }
    raw[m] = se / n;
    yield;
  }
  const L = new Float64Array(256);
  for (let m = 0; m < 256; m++) L[m] = raw[m] / raw[0];
  return { L };
}

function starBaselines(L, c) {
  let best = 0, bestG = 0;
  for (let m = 0; m < 256; m++) { const G = L[0] - L[m] - c * popcount(m); if (G > bestG + 1e-12) { bestG = G; best = m; } }
  let m = 0, gG = 0;
  for (;;) {
    let ba = -1, br = 0;
    for (let a = 0; a < K; a++) if (!((m >> a) & 1)) { const r = L[m] - L[m | (1 << a)] - c; if (r > br) { br = r; ba = a; } }
    if (ba < 0) break;
    m |= 1 << ba; gG += br;
  }
  const R = rng(99);
  let tot = 0;
  const runs = 2000;
  const valid = new Int8Array(NA);
  for (let i = 0; i < runs; i++) {
    let mm = 0, G = 0;
    for (;;) {
      let nv = 0;
      valid[nv++] = SETTLE;
      for (let a = 0; a < K; a++) if (!((mm >> a) & 1)) valid[nv++] = a;
      const a = valid[Math.floor(R() * nv)];
      if (a === SETTLE) break;
      const m2 = mm | (1 << a);
      G += L[mm] - L[m2] - c; mm = m2;
      if (mm === FULL) break;
    }
    tot += G;
  }
  return { optimal: bestG, optimalSet: best, greedy: gG, greedySet: m, random: tot / runs };
}

/** Tabular Q-learning / SARSA(λ) over the 256 subset-states (+ settle). */
function makeWalkerLearner(L, opts = {}) {
  const o = { gamma: 0.98, lambda: 0.6, eps0: 0.8, epsMin: 0.04, decay: 0.996, aPow: 0.6, aMin: 0.05, c: 0.04, algo: 'q', seed: 1, ...opts };
  const R = rng(o.seed * 7919 + 13);
  const Q = new Float32Array(256 * NA);
  const N = new Uint16Array(256 * NA);
  const returns = [];
  const api = { o, Q, returns, ep: 0, state: 0, G: 0, path: [], seenCount: 0 };
  let pending = -1, keys = [], trc = [];
  const valid = new Int8Array(NA);
  api.eps = () => Math.max(o.epsMin, o.eps0 * Math.pow(o.decay, api.ep));
  function greedy(s, randomTies = true) {
    let best = SETTLE, bv = Q[s * NA + SETTLE], ties = 1;
    for (let a = 0; a < K; a++) {
      if ((s >> a) & 1) continue;
      const q = Q[s * NA + a];
      if (q > bv + 1e-9) { bv = q; best = a; ties = 1; } else if (randomTies && Math.abs(q - bv) <= 1e-9) { ties++; if (R() * ties < 1) best = a; }
    }
    return best;
  }
  function pick(s) {
    if (R() < api.eps()) {
      let nv = 0;
      valid[nv++] = SETTLE;
      for (let a = 0; a < K; a++) if (!((s >> a) & 1)) valid[nv++] = a;
      return { a: valid[Math.floor(R() * nv)], explore: true };
    }
    return { a: greedy(s), explore: false };
  }
  function maxQ(s) { let v = Q[s * NA + SETTLE]; for (let a = 0; a < K; a++) if (!((s >> a) & 1)) v = Math.max(v, Q[s * NA + a]); return v; }
  api.maxQ = maxQ;
  api.step = (forced = -1) => {
    const s = api.state;
    let a, explore;
    if (forced >= 0 && (forced === SETTLE || !((s >> forced) & 1))) { a = forced; explore = true; } else if (o.algo === 'sarsa' && pending >= 0) { a = pending; explore = false; } else ({ a, explore } = pick(s));
    pending = -1;
    const k = s * NA + a;
    if (N[k] === 0) api.seenCount++;
    N[k] = Math.min(65000, N[k] + 1);
    const al = Math.max(o.aMin, 1 / Math.pow(N[k], o.aPow));
    let r = 0, s2 = s, done = false;
    if (a === SETTLE) done = true;
    else { s2 = s | (1 << a); r = L[s] - L[s2] - o.c; api.G += r; api.path.push(a); if (s2 === FULL) done = true; }
    if (o.algo === 'sarsa') {
      let delta;
      if (done) delta = r - Q[k];
      else { const nx = pick(s2); pending = nx.a; delta = r + o.gamma * Q[s2 * NA + nx.a] - Q[k]; }
      const at = keys.indexOf(k);
      if (at < 0) { keys.push(k); trc.push(1); } else trc[at] = 1;
      for (let i = 0; i < keys.length; i++) { Q[keys[i]] += al * delta * trc[i]; trc[i] *= o.gamma * o.lambda; }
    } else {
      const target = done ? r : r + o.gamma * maxQ(s2);
      Q[k] += al * (target - Q[k]);
    }
    const t = { s, a, s2, r, explore, done, G: api.G, lp: L[s], ln: L[s2], path: done ? api.path.slice() : null };
    if (done) {
      api.returns.push(api.G);
      if (api.returns.length > 60000) api.returns.splice(0, 10000);
      api.ep++; api.state = 0; api.G = 0; api.path = []; pending = -1; keys = []; trc = [];
    } else api.state = s2;
    return t;
  };
  api.episode = () => { for (let i = 0; i < 12; i++) { const t = api.step(); if (t.done) return t; } return null; };
  api.rollout = () => {
    let s = 0, G = 0;
    const trs = [];
    for (let i = 0; i < K + 1; i++) {
      const a = greedy(s, false);
      if (a === SETTLE) { trs.push({ s, a, s2: s, r: 0, explore: false, done: true, lp: L[s], ln: L[s] }); break; }
      const s2 = s | (1 << a), r = L[s] - L[s2] - o.c;
      G += r;
      trs.push({ s, a, s2, r, explore: false, done: s2 === FULL, lp: L[s], ln: L[s2] });
      s = s2;
      if (s === FULL) break;
    }
    return { trs, G, set: s };
  };
  return api;
}

/* =============================================================== B · HypersimplecticDRL world */
/** Three avenues of inference; their generation errors have covariance M, so Loss(w) = wᵀMw. */
function makeSimplexWorld(seed = 5, T = 180) {
  const sd = [0.32, 0.41, 0.4], rho = [-0.47, -0.63, 0.35];
  const M = [
    sd[0] * sd[0], sd[0] * sd[1] * rho[0], sd[0] * sd[2] * rho[1],
    sd[0] * sd[1] * rho[0], sd[1] * sd[1], sd[1] * sd[2] * rho[2],
    sd[0] * sd[2] * rho[1], sd[1] * sd[2] * rho[2], sd[2] * sd[2],
  ];
  const loss = (a, b, c) => a * a * M[0] + b * b * M[4] + c * c * M[8] + 2 * (a * b * M[1] + a * c * M[2] + b * c * M[5]);
  // smooth orthonormal basis series -> error series with covariance exactly M
  const R = rng(seed), g = gaussian(R);
  const basis = [0, 1, 2].map((k) => {
    const out = new Float64Array(T);
    const f1 = 1 + k * 1.3 + R() * 0.8, f2 = 3.2 + k * 1.7 + R(), p1 = R() * TAU, p2 = R() * TAU;
    const noise = Array.from({ length: T + 8 }, g);
    for (let i = 0; i < T; i++) {
      let sm = 0;
      for (let j = 0; j < 9; j++) sm += noise[i + j];
      const t = i / T;
      out[i] = Math.sin(TAU * f1 * t + p1) + 0.55 * Math.sin(TAU * f2 * t + p2) + 0.22 * sm / 3;
    }
    return out;
  });
  const dot = (a, b) => { let s = 0; for (let i = 0; i < T; i++) s += a[i] * b[i]; return s / T; };
  for (let k = 0; k < 3; k++) {
    for (let j = 0; j < k; j++) { const p = dot(basis[k], basis[j]); for (let i = 0; i < T; i++) basis[k][i] -= p * basis[j][i]; }
    const nrm = Math.sqrt(dot(basis[k], basis[k]));
    for (let i = 0; i < T; i++) basis[k][i] /= nrm;
  }
  const l00 = Math.sqrt(M[0]), l10 = M[3] / l00, l11 = Math.sqrt(M[4] - l10 * l10);
  const l20 = M[6] / l00, l21 = (M[7] - l20 * l10) / l11, l22 = Math.sqrt(M[8] - l20 * l20 - l21 * l21);
  const E = [new Float64Array(T), new Float64Array(T), new Float64Array(T)];
  const y = new Float64Array(T);
  for (let i = 0; i < T; i++) {
    const t = i / T;
    y[i] = 0.95 * Math.sin(TAU * 2 * t + 0.3) + 0.42 * Math.sin(TAU * 5 * t + 0.7) + 0.22 * Math.cos(TAU * 9 * t);
    E[0][i] = l00 * basis[0][i];
    E[1][i] = l10 * basis[0][i] + l11 * basis[1][i];
    E[2][i] = l20 * basis[0][i] + l21 * basis[1][i] + l22 * basis[2][i];
  }
  let best = [1 / 3, 1 / 3, 1 / 3], bestLoss = Infinity, worst = 0;
  const S = 240;
  for (let i = 0; i <= S; i++) for (let j = 0; i + j <= S; j++) {
    const l = loss(i / S, j / S, (S - i - j) / S);
    if (l < bestLoss) { bestLoss = l; best = [i / S, j / S, (S - i - j) / S]; }
    if (l > worst) worst = l;
  }
  return { T, y, E, loss, best, bestLoss, worst };
}

const MOVES = [[0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1]]; // [expand j, shrink k]
const AV = ['A', 'B', 'C'];
const FLUCT = 6, HSETTLE = 7, HA = 8;

function makeLattice(N, loss) {
  const pts = [], index = new Map();
  for (let i = 0; i <= N; i++) for (let j = 0; i + j <= N; j++) { index.set(i * 1000 + j, pts.length); pts.push([i, j, N - i - j]); }
  const S = pts.length;
  const nb = new Int16Array(S * 6).fill(-1);
  for (let s = 0; s < S; s++) {
    for (let m = 0; m < 6; m++) {
      const p = pts[s].slice(), [to, from] = MOVES[m];
      if (p[from] === 0) continue;
      p[to]++; p[from]--;
      nb[s * 6 + m] = index.get(p[0] * 1000 + p[1]);
    }
  }
  const Ls = pts.map((p) => loss(p[0] / N, p[1] / N, p[2] / N));
  let lo = Infinity, hi = -Infinity, argmin = 0;
  Ls.forEach((v, i) => { if (v < lo) { lo = v; argmin = i; } if (v > hi) hi = v; });
  return { N, pts, index, S, nb, Ls, lo, hi, argmin };
}

function makeSimplexLearner(lat, seed = 1) {
  const o = { q0: 0.05, eps0: 0.5, decay: 0.99, epsMin: 0.05, aPow: 0.6, aMin: 0.05, gamma: 0.9 };
  const R = rng(seed * 104729 + 7);
  const { S, nb, Ls, lo, hi, N } = lat;
  const Q = new Float32Array(S * HA), Nn = new Uint16Array(S * HA);
  for (let i = 0; i < S; i++) for (let a = 0; a < 7; a++) Q[i * HA + a] = o.q0;
  const api = { Q, ep: 0, R };
  const span = Math.max(1e-9, hi - lo);
  const validMoves = (s) => { const v = []; for (let m = 0; m < 6; m++) if (nb[s * 6 + m] >= 0) v.push(m); return v; };
  const VM = Array.from({ length: S }, (_, s) => validMoves(s));
  api.VM = VM;
  api.reward = (a, b) => (Ls[a] - Ls[b]) / span;
  api.greedy = (s, randomTies = false) => {
    let best = HSETTLE, bv = Q[s * HA + HSETTLE], ties = 1;
    const cand = VM[s];
    for (let i = 0; i <= cand.length; i++) {
      const a = i < cand.length ? cand[i] : FLUCT;
      const q = Q[s * HA + a];
      if (q > bv + 1e-9) { bv = q; best = a; ties = 1; } else if (randomTies && Math.abs(q - bv) <= 1e-9) { ties++; if (R() * ties < 1) best = a; }
    }
    return best;
  };
  api.target = (s, a) => (a === HSETTLE ? s : a === FLUCT ? nb[s * 6 + VM[s][Math.floor(R() * VM[s].length)]] : nb[s * 6 + a]);
  api.eps = () => Math.max(o.epsMin, o.eps0 * Math.pow(o.decay, api.ep));
  api.episode = (start = -1) => {
    let s = start >= 0 ? start : Math.floor(R() * S);
    const eps = api.eps();
    for (let t = 0; t < 3 * N; t++) {
      let a;
      if (R() < eps) { const c = VM[s]; const k = Math.floor(R() * (c.length + 2)); a = k < c.length ? c[k] : k === c.length ? FLUCT : HSETTLE; } else a = api.greedy(s, true);
      const k = s * HA + a;
      Nn[k] = Math.min(65000, Nn[k] + 1);
      const al = Math.max(o.aMin, 1 / Math.pow(Nn[k], o.aPow));
      if (a === HSETTLE) { Q[k] += al * (0 - Q[k]); break; }
      const s2 = api.target(s, a);
      const r = api.reward(s, s2);
      let mx = Q[s2 * HA + HSETTLE];
      const c2 = VM[s2];
      for (let i = 0; i < c2.length; i++) mx = Math.max(mx, Q[s2 * HA + c2[i]]);
      mx = Math.max(mx, Q[s2 * HA + FLUCT]);
      Q[k] += al * (r + o.gamma * mx - Q[k]);
      s = s2;
    }
    api.ep++;
  };
  return api;
}

/* =============================================================== module */
export default function init(section, ctx) {
  const parts = [], jobs = [];
  let dead = false;
  const safe = (fn, name) => {
    if (dead) return;
    try { const p = fn(section, ctx); if (p) parts.push(p); } catch (err) { console.error(`[agents] ${name} failed`, err); }
  };
  // The algorithm cards and the tower's caption go in at once: their text is part of the page layout, so
  // it must be in place before the page measures its pins (the tower's build animation is prepared later).
  safe(initAlgos, 'algorithms');
  safe(initTower, 'tower');
  // The walker (it first needs the losses of its 256 states: 256 ridge regressions), the hypersimplex (a
  // per-pixel loss-surface heat map) and the chip illustration are built in short idle-time slices once
  // they come near the screen: far from the visitor this chapter costs nothing. With reduced motion their
  // static frames set text that is part of the layout, so they are built at once, in page order.
  if (ctx.reduced) {
    jobs.push(sliced((function* boot() {
      const world = yield* starWorld(7);
      safe((s, c) => initWalker(s, c, world), 'walker'); yield;
      safe(initSimplex, 'hypersimplex'); yield;
      safe(initChip, 'chip');
    })(), () => {}));
  } else {
    // (margins in viewports: the walker's regressions and the heat map take a moment, so they start early
    // enough to be ready for a reader who scrolls quickly)
    const near = (sel, margin, gen) => {
      const node = $(sel, section);
      if (!node) return;
      // short slices that also run while the page scrolls (a slice at least every 120 ms), so the part is
      // ready by the time the reader gets there
      const w = whenNear(node, () => { if (!dead) jobs.push(sliced(gen(), () => {}, { timeout: 120 })); }, { margin });
      jobs.push({ cancel: () => w.cancel() });
    };
    near('[data-ag="walker"]', 3, function* walker() { const world = yield* starWorld(7); safe((s, c) => initWalker(s, c, world), 'walker'); });
    near('[data-ag="simplex"]', 2, function* simplex() { safe(initSimplex, 'hypersimplex'); });
    near('[data-ag="chip"]', 1, function* chip() { safe(initChip, 'chip'); });
  }
  return { destroy() { dead = true; jobs.forEach((j) => j.cancel()); parts.forEach((p) => p.destroy?.()); } };
}

/* =============================================================== (A) walker UI */
function initWalker(root, ctx, world) {
  const wrap = $('[data-ag="walker"]', root);
  if (!wrap) return null;
  const reduced = Boolean(ctx.reduced);
  const canvas = $('.ag-walk__canvas', wrap);
  const curveCanvas = $('.ag-curve__canvas', wrap);
  const outs = {};
  $$('[data-o]', wrap).forEach((n) => { outs[n.dataset.o] = n; });
  const setText = (k, v) => { const n = outs[k]; if (n && n.textContent !== v) n.textContent = v; };
  const live = $('.ag-live', wrap);
  const statusEl = outs.status;
  const playBtn = $('[data-act="play"]', wrap);

  const { L } = world;
  // what each candidate removes from the loss on its own: D4 and D7 remove nothing alone
  const SOLO = Float32Array.from({ length: K }, (_, j) => Math.max(0, L[0] - L[1 << j]));
  const SOLO_MAX = Math.max(1e-6, ...SOLO);
  let cost = 0.04;
  let base = starBaselines(L, cost);
  let seedN = 1;
  let algo = 'q';
  let learner = makeWalkerLearner(L, { c: cost, algo, seed: seedN });
  let segments = [{ from: 0, ...base }];
  let marks = [];
  let speed = 'fast';
  const RATE = { watch: 0, fast: 20, turbo: 90 };
  let playing = !reduced;
  let foundAt = -1;
  let trails = [];
  let acc = 0;
  let curveDirty = true, curveT = 0, hudT = 0;

  // ---- display state (what the canvas shows)
  const show = {
    set: 0, anchor: -1, G: 0, kind: 'replay', queue: [], cur: null, phase: 'idle', t: 0,
    loss: 1, lossShown: 1, settleG: 0, holdFinal: false, exploring: false, lastExplore: false,
  };
  const fx = { rings: [], pops: [], packets: [] };
  const tail = [];
  let comet = { x: 0, y: 0, on: false, color: C.lime };
  let hover = -2; // -2 none, -1 target, 0..7 nodes
  let press = null;
  let tipTimer = 0;
  let queued = null; // a node, the target (-1) or 'step' chosen while the last hop was still animating

  // ---- geometry
  let W = 1, H = 1, cx = 0, cy = 0, rx = 1, ry = 1, nodeR = 9, small = false, orbit = 0, starfield = null;
  let intro = reduced ? 1 : 0;
  const pos = new Float32Array(K * 2);
  const SCAN = [0, 1, 2, 3, 4].map((k) => rgba(C.lime, 0.2 * (1 - k / 5)));
  const spr = { lime: sprite(C.lime), magenta: sprite(C.magenta), cyan: sprite(C.cyan), white: sprite('#ffffff'), violet: sprite(C.violet), red: sprite(C.red) };

  function buildStarfield(s) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(s.w * s.dpr)); c.height = Math.max(1, Math.round(s.h * s.dpr));
    const g = c.getContext('2d');
    g.scale(s.dpr, s.dpr);
    const R = rng(42);
    for (let i = 0; i < 170; i++) {
      const x = R() * s.w, y = R() * s.h, r = 0.3 + R() * 1.1;
      g.fillStyle = `rgba(200,215,255,${(0.06 + R() * 0.32).toFixed(3)})`;
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    // spokes + rings (technical grid)
    g.strokeStyle = 'rgba(160,180,255,0.05)';
    g.lineWidth = 1;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40); g.lineTo(cx + Math.cos(a) * rx * 1.5, cy + Math.sin(a) * ry * 1.5); g.stroke();
    }
    for (const k of [0.3, 0.62, 1.32]) { g.beginPath(); g.ellipse(cx, cy, rx * k, ry * k, 0, 0, TAU); g.stroke(); }
    g.strokeStyle = 'rgba(160,180,255,0.13)';
    g.setLineDash([2, 7]);
    g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU); g.stroke();
    g.setLineDash([]);
    return c;
  }
  function onResize(s) {
    W = s.w; H = s.h; small = W < 560;
    const top = small ? 84 : 92, bot = small ? 74 : 64;
    cy = top + (H - top - bot) / 2;
    cx = W / 2;
    ry = Math.max(80, (H - top - bot) / 2 - (small ? 22 : 30));
    rx = Math.min(W / 2 - (small ? 40 : 70), ry * (small ? 1.02 : 1.38));
    nodeR = small ? 7.5 : 9.5;
    starfield = null; // rebuilt by the next frame that is drawn
  }
  function layoutNodes() {
    for (let j = 0; j < K; j++) {
      const e = intro >= 1 ? 1 : easeOutBack(clamp(intro * 1.35 - j * 0.045));
      const a = -Math.PI / 2 + (j + 0.5) * (TAU / K) + orbit - (1 - e) * 0.9;
      pos[j * 2] = cx + Math.cos(a) * rx * e;
      pos[j * 2 + 1] = cy + Math.sin(a) * ry * e;
    }
  }
  const px = (i) => (i < 0 ? cx : pos[i * 2]);
  const py = (i) => (i < 0 ? cy : pos[i * 2 + 1]);
  const ctrlPt = (x1, y1, x2, y2, bend) => {
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1;
    return [mx - dy * bend, my + dx * bend];
  };
  const qpt = (x1, y1, qx, qy, x2, y2, t) => { const u = 1 - t; return [u * u * x1 + 2 * u * t * qx + t * t * x2, u * u * y1 + 2 * u * t * qy + t * t * y2]; };

  // ---- episode animation -----------------------------------------------------
  const DUR = () => (show.kind === 'replay' ? { hop: speed === 'turbo' ? 0.34 : 0.44, dwell: 0.12, settle: 0.7, fade: 0.38 } : { hop: 0.62, dwell: 0.22, settle: 0.9, fade: 0.45 });
  function resetDisplay(kind) {
    show.set = 0; show.anchor = -1; show.G = 0; show.loss = L[0]; show.kind = kind; show.queue = []; show.cur = null; show.holdFinal = false;
    tail.length = 0;
  }
  function syncToLearner() {
    show.kind = 'train'; show.queue = []; show.exploring = false;
    show.set = learner.state; show.G = learner.G; show.loss = L[learner.state]; show.holdFinal = false;
    show.anchor = learner.path.length ? learner.path[learner.path.length - 1] : -1;
  }
  // While the greedy policy is still trivial (an untrained Q-table settles at once) and while ε is
  // high, the stage replays the latest exploring training episode in magenta between greedy rollouts:
  // the visitor sees exploration first, then the policy that it builds.
  function exploringTrs() {
    const tr = trails[trails.length - 1];
    if (!tr || !tr.path.length) return null;
    const trs = [];
    let s = 0;
    for (const a of tr.path) {
      const s2 = s | (1 << a);
      trs.push({ s, a, s2, r: L[s] - L[s2] - learner.o.c, explore: true, done: s2 === FULL, lp: L[s], ln: L[s2] });
      s = s2;
    }
    if (s !== FULL) trs.push({ s, a: SETTLE, s2: s, r: 0, explore: true, done: true, lp: L[s], ln: L[s] });
    return trs;
  }
  function beginEpisode() {
    const kind = speed === 'watch' ? 'train' : 'replay';
    resetDisplay(kind);
    show.exploring = false;
    if (kind === 'replay') {
      const ro = learner.rollout();
      const trivial = ro.trs.length < 2;
      // the very first display: train until there is an exploring episode that integrates something
      for (let k = 0; trivial && k < 8 && !(trails.length && trails[trails.length - 1].path.length); k++) {
        const t = learner.episode();
        if (t) onEpisodeDone(t);
      }
      const ex = (trivial || (learner.eps() > 0.4 && !show.lastExplore)) ? exploringTrs() : null;
      show.exploring = Boolean(ex);
      show.lastExplore = show.exploring;
      show.queue = ex || ro.trs;
    }
    setMode();
    nextHop();
  }
  function nextHop(forced = -1) {
    let tr;
    if (forced >= 0 || show.kind === 'train') {
      tr = learner.step(forced);
      tr.kind = forced >= 0 ? 'manual' : tr.explore ? 'explore' : 'exploit';
      if (tr.done) onEpisodeDone(tr);
    } else {
      tr = show.queue.shift() || { s: show.set, a: SETTLE, s2: show.set, r: 0, explore: false, done: true, lp: L[show.set], ln: L[show.set] };
      tr.kind = show.exploring ? 'explore' : 'replay';
    }
    show.cur = tr;
    show.phase = 'hop';
    show.t = 0;
    comet.color = tr.kind === 'explore' ? C.magenta : tr.kind === 'manual' ? C.cyan : C.lime;
    setAct(tr, false);
    if (reduced) { arrive(); show.phase = tr.done ? 'final' : 'idle'; }
  }
  function onEpisodeDone(tr) {
    if (tr.path) trails.push({ path: tr.path, G: tr.G, born: performance.now() / 1000 });
    if (trails.length > 22) trails.splice(0, trails.length - 22);
    curveDirty = true;
    checkFound();
  }
  function checkFound() {
    if (foundAt >= 0) return;
    const ro = learner.rollout();
    if (Math.abs(ro.G - base.optimal) < 1e-9 && base.optimal > 0) {
      foundAt = learner.ep;
      fx.rings.push({ i: -1, t0: now(), life: 1.6, r0: 20, r1: Math.min(W, H) * 0.42, color: C.lime, w: 2 });
      updateStatus();
    }
  }
  const now = () => performance.now() / 1000;
  function arrive() {
    const tr = show.cur;
    if (!tr) return;
    const t0 = now();
    if (tr.a !== SETTLE) {
      show.set = tr.s2; show.anchor = tr.a; show.G += tr.r; show.loss = L[tr.s2];
      if (!reduced) {
        fx.rings.push({ i: tr.a, t0, life: 0.75, r0: nodeR, r1: nodeR * 3.4, color: tr.r >= 0 ? C.lime : C.red, w: 1.5 });
        fx.pops.push({ x: px(tr.a), y: py(tr.a) - nodeR - 8, text: sgn(tr.r), color: tr.r >= 0 ? C.lime : C.red, t0, life: 1.25 });
        fx.packets.push({ i: tr.a, t0, life: 0.55 });
      }
    } else {
      show.settleG = show.G;
      if (!reduced) {
        fx.rings.push({ i: -1, t0, life: 1.1, r0: 18, r1: small ? 90 : 130, color: C.lime, w: 1.6 });
        fx.pops.push({ x: cx, y: cy - (small ? 50 : 62), text: `SETTLE · G ${sgn(show.G)}`, color: C.lime, t0, life: 1.4, rise: -22 });
      }
    }
    setEquation(tr);
  }
  function setEquation(tr) {
    setText('lp', tr.lp.toFixed(3));
    setText('ln', tr.ln.toFixed(3));
    setText('cv', (tr.a === SETTLE ? 0 : learner.o.c).toFixed(3));
    const r = tr.a === SETTLE ? 0 : tr.r;
    setText('r', sgn(r));
    if (outs.r) { outs.r.classList.toggle('is-pos', r > 0.0005); outs.r.classList.toggle('is-neg', r < -0.0005); }
    if (live && !reduced && live.animate) live.animate([{ borderColor: rgba(C.lime, 0.9), boxShadow: `0 0 24px -6px ${rgba(C.lime, 0.8)}` }, { borderColor: 'rgba(160,180,255,0.12)', boxShadow: '0 0 0 0 transparent' }], { duration: 650, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
  function setAct(tr) {
    if (!outs.act) return;
    const tag = tr.kind === 'explore' ? '<span class="is-explore">explore · ε</span>' : tr.kind === 'manual' ? '<span class="is-manual">your move</span>' : tr.kind === 'replay' ? '<span class="is-exploit">greedy</span>' : '<span class="is-exploit">exploit</span>';
    const from = show.anchor < 0 ? 'D1' : NAMES[show.anchor];
    if (tr.a === SETTLE) outs.act.innerHTML = `${tag} · settle at <b>${setLabel(tr.s)}</b>`;
    else outs.act.innerHTML = `${tag} · ${from} → <b>${NAMES[tr.a]}</b> · Q ${num(learner.Q[tr.s * NA + tr.a], 3)}`;
  }

  function update(dt) {
    // background training in fast modes
    if (playing && speed !== 'watch') {
      acc += RATE[speed] * dt;
      let n = Math.min(12, Math.floor(acc));
      acc -= n;
      while (n-- > 0) { const t = learner.episode(); if (t) onEpisodeDone(t); }
    }
    // display animation
    if (show.kind === 'replay' && speed === 'watch' && (show.phase === 'idle' || show.phase === 'dwell')) { show.phase = 'fade'; show.t = 0; }
    const d = DUR();
    show.t += dt;
    switch (show.phase) {
      case 'hop':
        if (show.t >= d.hop) { show.t = 0; arrive(); show.phase = show.cur.done || show.cur.a === SETTLE ? 'settle' : 'dwell'; }
        break;
      case 'dwell':
        if (show.t >= d.dwell) {
          if (playing && (show.kind === 'replay' || speed === 'watch')) nextHop();
          else show.phase = 'wait';
        }
        break;
      case 'settle':
        if (show.t >= d.settle) { show.t = 0; if (playing) show.phase = 'fade'; else { show.phase = 'final'; show.holdFinal = true; } }
        break;
      case 'fade':
        if (show.t >= d.fade) { show.t = 0; if (playing) beginEpisode(); else { resetDisplay(speed === 'watch' ? 'train' : 'replay'); show.phase = 'wait'; } }
        break;
      case 'idle':
        if (playing) beginEpisode();
        break;
      case 'wait':
        if (playing) { if (show.kind === 'train' && speed === 'watch' && learner.state === show.set) nextHop(); else { show.phase = 'fade'; show.t = 0; } }
        break;
      default: break;
    }
    show.lossShown += (show.loss - show.lossShown) * Math.min(1, dt * 5);
    // run a choice made during the previous animation as soon as it has finished
    if (queued !== null && !playing && !busy()) {
      const p = queued; queued = null;
      if (p === 'step') stepOnce(); else manual(p);
      updateStatus();
    }
  }

  // ---- drawing ---------------------------------------------------------------------
  const qProb = new Float32Array(NA);
  function softmaxQ(s) {
    let mx = -Infinity;
    for (let a = 0; a < NA; a++) if (a === SETTLE || !((s >> a) & 1)) mx = Math.max(mx, learner.Q[s * NA + a]);
    let sum = 0;
    for (let a = 0; a < NA; a++) {
      if (a !== SETTLE && ((s >> a) & 1)) { qProb[a] = 0; continue; }
      const e = Math.exp((learner.Q[s * NA + a] - mx) / 0.06);
      qProb[a] = e; sum += e;
    }
    for (let a = 0; a < NA; a++) qProb[a] /= sum || 1;
  }

  function draw(g, t, dt, s) {
    if (!reduced) { update(dt); orbit += dt * 0.022; if (intro < 1) intro = Math.min(1, intro + dt / 1.6); }
    layoutNodes();
    g.clearRect(0, 0, W, H);
    if (!starfield) starfield = buildStarfield(s);
    g.drawImage(starfield, 0, 0, W, H);
    const T = now();

    // orbit scanner
    if (!reduced) {
      const sa = (t * 0.35) % TAU;
      g.lineWidth = 1.4;
      for (let k = 0; k < 5; k++) {
        const a0 = sa - k * 0.09;
        g.strokeStyle = SCAN[k];
        g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, a0 - 0.09, a0); g.stroke();
      }
    }

    // exploring-episode trails
    if (trails.length) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.lineWidth = 1;
      const span = Math.max(0.05, base.optimal - Math.min(0, base.random));
      for (let k = 0; k < trails.length; k++) {
        const tr = trails[k];
        const age = reduced ? 0.5 : (T - tr.born) / 4;
        if (age >= 1) continue;
        const q = clamp((tr.G - Math.min(0, base.random)) / span);
        const col = q > 0.85 ? LIME_RGB : [Math.round(lerp(140, 195, q)), Math.round(lerp(107, 255, q)), Math.round(lerp(255, 74, q))];
        g.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${(0.085 * (1 - age) * (0.5 + 0.5 * q)).toFixed(3)})`;
        g.beginPath();
        let x0 = cx, y0 = cy;
        g.moveTo(x0, y0);
        for (const j of tr.path) {
          const x1 = px(j), y1 = py(j);
          const [qx, qy] = ctrlPt(x0, y0, x1, y1, 0.14);
          g.quadraticCurveTo(qx, qy, x1, y1);
          x0 = x1; y0 = y1;
        }
        g.stroke();
      }
      g.restore();
    }

    const fade = show.phase === 'fade' ? 1 - clamp(show.t / DUR().fade) : 1;
    const setNow = show.set;

    // synergy bond D4 · D7
    {
      const both = ((setNow >> SYN_A) & 1) && ((setNow >> SYN_B) & 1);
      const x1 = px(SYN_A), y1 = py(SYN_A), x2 = px(SYN_B), y2 = py(SYN_B);
      const [qx, qy] = [lerp((x1 + x2) / 2, cx, 0.55), lerp((y1 + y2) / 2, cy, 0.55) + (small ? 26 : 40)];
      g.save();
      if (both) {
        const grd = g.createLinearGradient(x1, y1, x2, y2);
        grd.addColorStop(0, rgba(C.magenta, 0.9 * fade)); grd.addColorStop(0.5, rgba(C.lime, 0.95 * fade)); grd.addColorStop(1, rgba(C.magenta, 0.9 * fade));
        g.strokeStyle = grd; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(qx, qy, x2, y2); g.stroke();
        const ph = (t * 0.6) % 1;
        for (const k of [0, 0.5]) { const [sx, sy] = qpt(x1, y1, qx, qy, x2, y2, (ph + k) % 1); glow(g, spr.magenta, sx, sy, 10, 0.9 * fade); }
        const [lx, ly] = qpt(x1, y1, qx, qy, x2, y2, 0.5);
        setFont(g, 11, 600); spacing(g, '0.14em');
        g.fillStyle = rgba(C.magenta, 0.95 * fade); g.textAlign = 'center';
        g.fillText('SYNERGY', lx, ly + 16);
        spacing(g, '0px');
      } else {
        g.strokeStyle = rgba(C.magenta, 0.16);
        g.setLineDash([2, 6]); g.lineWidth = 1;
        g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(qx, qy, x2, y2); g.stroke();
      }
      g.restore();
    }

    // interlinks of the integrated set → D1, with flowing information
    for (let j = 0; j < K; j++) {
      if (!((setNow >> j) & 1)) continue;
      const x1 = px(j), y1 = py(j);
      const grd = g.createLinearGradient(x1, y1, cx, cy);
      grd.addColorStop(0, rgba(C.lime, 0.75 * fade)); grd.addColorStop(1, rgba(C.lime, 0.12 * fade));
      g.strokeStyle = grd; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(cx, cy); g.stroke();
      if (!reduced) {
        for (let k = 0; k < 2; k++) {
          const ph = (t * 0.55 + k * 0.5 + j * 0.13) % 1;
          glow(g, spr.lime, lerp(x1, cx, ph), lerp(y1, cy, ph), 6, 0.75 * fade * (1 - ph * 0.6));
        }
      }
    }

    // Q-value edges from the walker's anchor (decision state)
    const decisionSet = show.phase === 'hop' && show.cur ? show.cur.s : setNow;
    const anchor = show.anchor;
    const showEdges = show.phase !== 'fade' && show.phase !== 'final' && !(show.phase === 'settle');
    if (showEdges) {
      softmaxQ(decisionSet);
      const ax = px(anchor), ay = py(anchor);
      let gBest = -1, gv = -Infinity;
      for (let a = 0; a < NA; a++) if (qProb[a] > 0 && learner.Q[decisionSet * NA + a] > gv) { gv = learner.Q[decisionSet * NA + a]; gBest = a; }
      g.save();
      for (let a = 0; a < K; a++) {
        if ((decisionSet >> a) & 1) continue;
        const p = qProb[a], q = learner.Q[decisionSet * NA + a];
        const x2 = px(a), y2 = py(a);
        const [qx, qy] = ctrlPt(ax, ay, x2, y2, 0.14);
        const isChosen = show.phase === 'hop' && show.cur && show.cur.a === a;
        const positive = q >= 0;
        const alpha = isChosen ? 0.9 : (positive ? 0.07 + 0.7 * p : 0.05 + 0.22 * p);
        g.strokeStyle = positive ? rgba(C.lime, alpha) : rgba(C.red, alpha);
        g.lineWidth = isChosen ? 2.4 : 0.7 + 2.6 * p;
        if (a === gBest && !reduced) { g.setLineDash([7, 9]); g.lineDashOffset = -t * 40; } else g.setLineDash([]);
        g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(qx, qy, x2, y2); g.stroke();
        if (hover === a) {
          const [mx, my] = qpt(ax, ay, qx, qy, x2, y2, 0.5);
          setFont(g, 11, 600); g.textAlign = 'center';
          g.fillStyle = 'rgba(4,5,10,0.8)'; g.fillRect(mx - 36, my - 16, 72, 19);
          g.fillStyle = positive ? C.lime : C.red; g.fillText(`Q ${num(q, 3)}`, mx, my - 2);
        }
      }
      g.setLineDash([]);
      // settle option: ring around the target
      const ps = qProb[SETTLE];
      const rr = small ? 34 : 42;
      g.strokeStyle = rgba(C.ink, 0.08 + 0.55 * ps);
      g.lineWidth = 1 + 2 * ps;
      g.setLineDash([3, 5]);
      g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.stroke();
      g.setLineDash([]);
      if (gBest === SETTLE) {
        setFont(g, 11, 600); spacing(g, '0.14em'); g.textAlign = 'left';
        g.fillStyle = rgba(C.ink, 0.75);
        g.fillText('SETTLE', cx + rr + 6, cy - rr + 6);
        spacing(g, '0px');
      }
      g.restore();
    }

    // packets travelling into the target
    for (let k = fx.packets.length - 1; k >= 0; k--) {
      const pk = fx.packets[k];
      const u = (T - pk.t0) / pk.life;
      if (u >= 1) { fx.packets.splice(k, 1); fx.rings.push({ i: -1, t0: T, life: 0.6, r0: 14, r1: 44, color: C.lime, w: 1.4 }); continue; }
      const e = easeInOut(u);
      glow(g, spr.white, lerp(px(pk.i), cx, e), lerp(py(pk.i), cy, e), 9, 1);
      glow(g, spr.lime, lerp(px(pk.i), cx, e), lerp(py(pk.i), cy, e), 18, 0.8);
    }

    // candidate nodes
    for (let j = 0; j < K; j++) {
      const x = px(j), y = py(j);
      const on = (setNow >> j) & 1;
      const hv = hover === j;
      const r = nodeR * (hv ? 1.25 : 1);
      if (on) {
        glow(g, spr.lime, x, y, r * 4.2, 0.85 * fade + 0.15);
        g.fillStyle = C.lime;
      } else {
        g.fillStyle = '#0a0d1c';
      }
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      g.lineWidth = on ? 0 : 1.2;
      if (!on) { g.strokeStyle = j === SYN_A || j === SYN_B ? rgba(C.magenta, 0.75) : rgba(C.ink, 0.45); g.stroke(); }
      // gauge: the share of the loss this node removes on its own (empty for D4 and D7)
      {
        const gr = r + (small ? 4.5 : 5.5), sweep = (SOLO[j] / SOLO_MAX) * TAU * 0.94 * clamp(intro * 1.4 - 0.3);
        g.lineWidth = 2; g.lineCap = 'round';
        g.strokeStyle = 'rgba(238,241,250,0.09)';
        g.beginPath(); g.arc(x, y, gr, 0, TAU); g.stroke();
        if (sweep > 0.02) {
          g.strokeStyle = rgba(C.lime, on ? 0.95 : 0.7);
          g.beginPath(); g.arc(x, y, gr, -Math.PI / 2, -Math.PI / 2 + sweep); g.stroke();
        }
        g.lineCap = 'butt';
      }
      if (hv) { g.strokeStyle = rgba(C.ink, 0.8); g.lineWidth = 1; g.beginPath(); g.arc(x, y, r + 10, 0, TAU); g.stroke(); }
      // label outward
      const dx = x - cx, dy = y - cy, dl = Math.hypot(dx, dy) || 1;
      const lx = x + (dx / dl) * (nodeR + (small ? 17 : 22)), ly = y + (dy / dl) * (nodeR + (small ? 15 : 19));
      setFont(g, small ? 11 : 12, 600); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = on ? C.lime : hv ? C.ink : C.ink2;
      g.fillText(NAMES[j], lx, ly);
      g.textBaseline = 'alphabetic';
    }

    // target D1 with loss gauge
    {
      const lossV = show.lossShown;
      const gr = small ? 22 : 27;
      glow(g, spr.lime, cx, cy, (small ? 60 : 84) * (0.35 + 0.65 * clamp(1 - lossV)), 0.55 + 0.4 * clamp(1 - lossV));
      glow(g, spr.white, cx, cy, small ? 20 : 26, 0.55);
      g.fillStyle = '#f4ffe0';
      g.beginPath(); g.arc(cx, cy, small ? 9 : 11, 0, TAU); g.fill();
      g.lineWidth = 3; g.lineCap = 'round';
      g.strokeStyle = 'rgba(238,241,250,0.1)';
      g.beginPath(); g.arc(cx, cy, gr, 0, TAU); g.stroke();
      g.strokeStyle = C.lime;
      g.beginPath(); g.arc(cx, cy, gr, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(1 - lossV)); g.stroke();
      g.lineCap = 'butt';
      setFont(g, small ? 11 : 12, 700); g.textAlign = 'center';
      g.fillStyle = C.ink;
      g.fillText('D1 · TARGET', cx, cy - gr - (small ? 10 : 14));
      setFont(g, small ? 11 : 11.5, 500);
      g.fillStyle = C.lime;
      g.fillText(`LOSS ${lossV.toFixed(3)}`, cx, cy + gr + (small ? 18 : 22));
      if (hover === -1) { g.strokeStyle = rgba(C.ink, 0.7); g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, gr + 8, 0, TAU); g.stroke(); }
    }

    // walker comet
    if (show.phase === 'hop' && show.cur) {
      const d = DUR();
      const u = reduced ? 1 : easeInOut(clamp(show.t / d.hop));
      const a = show.cur.a;
      const x1 = px(show.anchor), y1 = py(show.anchor);
      const x2 = a === SETTLE ? cx : px(a), y2 = a === SETTLE ? cy : py(a);
      let hx, hy;
      if (a === SETTLE && show.anchor < 0) { const ang = u * TAU; hx = cx + Math.cos(ang - Math.PI / 2) * (small ? 34 : 42); hy = cy + Math.sin(ang - Math.PI / 2) * (small ? 34 : 42); } else {
        const [qx, qy] = ctrlPt(x1, y1, x2, y2, 0.14);
        [hx, hy] = qpt(x1, y1, qx, qy, x2, y2, u);
      }
      comet.x = hx; comet.y = hy; comet.on = true;
    } else if (show.phase !== 'fade' && show.phase !== 'final') {
      comet.x = px(show.anchor); comet.y = py(show.anchor); comet.on = show.anchor >= 0;
    } else comet.on = false;
    if (comet.on && !reduced) { tail.push(comet.x, comet.y); if (tail.length > 44) tail.splice(0, 2); } else if (tail.length) tail.splice(0, Math.min(4, tail.length));
    const cs = comet.color === C.magenta ? spr.magenta : comet.color === C.cyan ? spr.cyan : spr.lime;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const nT = tail.length / 2;
    for (let k = 0; k < nT; k++) { const f = (k + 1) / nT; glow(g, cs, tail[k * 2], tail[k * 2 + 1], 3 + 10 * f, 0.08 + 0.4 * f); }
    if (comet.on) { glow(g, cs, comet.x, comet.y, 26, 0.95); glow(g, spr.white, comet.x, comet.y, 8, 1); }
    g.restore();

    // rings + popups
    for (let k = fx.rings.length - 1; k >= 0; k--) {
      const rg = fx.rings[k];
      const u = (T - rg.t0) / rg.life;
      if (u >= 1) { fx.rings.splice(k, 1); continue; }
      const e = easeOut(u);
      g.strokeStyle = rgba(rg.color, 0.85 * (1 - u));
      g.lineWidth = rg.w;
      g.beginPath(); g.arc(px(rg.i), py(rg.i), lerp(rg.r0, rg.r1, e), 0, TAU); g.stroke();
    }
    for (let k = fx.pops.length - 1; k >= 0; k--) {
      const pp = fx.pops[k];
      const u = (T - pp.t0) / pp.life;
      if (u >= 1) { fx.pops.splice(k, 1); continue; }
      setFont(g, small ? 11 : 12.5, 700); g.textAlign = 'center';
      g.fillStyle = rgba(pp.color, u < 0.15 ? u / 0.15 : 1 - Math.max(0, (u - 0.55) / 0.45));
      g.fillText(pp.text, pp.x, pp.y - easeOut(u) * (pp.rise != null ? -pp.rise : 26) - (pp.rise != null ? 16 : 0));
    }

    // HUD + curve refresh (throttled)
    if (T - hudT > 0.1) { hudT = T; renderHud(); }
    if (curveDirty && T - curveT > 0.07) { curveT = T; curveDirty = false; curve?.invalidate(); }
  }

  function movingAverage() {
    const R = learner.returns, n = R.length;
    if (!n) return null;
    const w = Math.min(n, 60);
    let s = 0;
    for (let i = n - w; i < n; i++) s += R[i];
    return s / w;
  }
  function renderHud() {
    setText('ep', learner.ep.toLocaleString('en-US'));
    setText('eps', learner.eps().toFixed(2));
    setText('set', setLabel(show.set));
    setText('loss', L[show.set].toFixed(3));
    setText('ret', sgn(show.G));
    setText('seen', learner.seenCount.toLocaleString('en-US'));
    const ma = movingAverage();
    setText('ma', ma == null ? 'avg —' : `avg ${sgn(ma)}`);
  }
  function setMode() {
    setText('mode', !playing ? 'your move or Step' : speed === 'watch' ? 'training episode' : show.exploring ? 'an exploring episode' : 'greedy policy now');
  }
  function updateStatus() {
    if (!statusEl) return;
    statusEl.classList.toggle('is-paused', !playing);
    statusEl.classList.toggle('is-found', foundAt >= 0);
    let txt;
    if (reduced && !playing) txt = foundAt >= 0 ? `Optimal optimum · ep ${foundAt}` : 'Static frame';
    else if (!playing) txt = 'Paused · your move';
    else if (foundAt >= 0) txt = `Optimal optimum found · ep ${foundAt}`;
    else txt = speed === 'watch' ? 'Training · watch every step' : `Training · ${RATE[speed]}\u00a0ep/s`;
    statusEl.innerHTML = `<i></i>${txt}`;
    setMode();
  }
  function renderBaselines() {
    setText('optv', sgn(base.optimal));
    setText('greedyv', sgn(base.greedy));
    setText('randv', sgn(base.random));
  }

  // ---- learning curve -------------------------------------------------------------
  const curveWrap = curveCanvas?.parentElement;
  let curve = null;
  if (curveWrap) {
    curve = createStage(curveWrap, {
      canvas: curveCanvas, continuous: false,
      draw(g, t, dt, s) {
        const w = s.w, h = s.h;
        g.clearRect(0, 0, w, h);
        const R = learner.returns, n = R.length;
        const pl = 40, pr = 8, pt = 12, pb = 18;
        const X = Math.max(150, Math.ceil((n + 10) / 50) * 50);
        let lo = Math.min(-0.25, base.random - 0.1), hi = 0.1;
        for (const sg of segments) { lo = Math.min(lo, sg.random - 0.1); hi = Math.max(hi, sg.optimal + 0.12); }
        for (let i = Math.max(0, n - 4000); i < n; i++) if (R[i] < lo) lo = Math.max(-1.2, R[i]);
        const xs = (e) => pl + (e / X) * (w - pl - pr);
        const ys = (v) => pt + (1 - (v - lo) / (hi - lo)) * (h - pt - pb);
        // grid
        setFont(g, 11, 500); g.textAlign = 'right'; g.fillStyle = C.ink4;
        g.strokeStyle = 'rgba(160,180,255,0.07)'; g.lineWidth = 1;
        const step = hi - lo > 1.2 ? 0.5 : 0.25;
        for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
          const y = Math.round(ys(v)) + 0.5;
          g.beginPath(); g.moveTo(pl, y); g.lineTo(w - pr, y); g.stroke();
          g.fillText(num(v, 2), pl - 5, y + 4);
        }
        g.textAlign = 'right';
        g.fillText(`${X.toLocaleString('en-US')} ep`, w - pr, h - 4);
        g.textAlign = 'left';
        g.fillText('0', pl, h - 4);
        // baselines (step functions over cost changes)
        for (let k = 0; k < segments.length; k++) {
          const sg = segments[k], x0 = xs(sg.from), x1 = k + 1 < segments.length ? xs(segments[k + 1].from) : w - pr;
          for (const [v, col] of [[sg.random, rgba(C.ink3, 0.7)], [sg.greedy, rgba(C.amber, 0.85)], [sg.optimal, rgba(C.ink, 0.85)]]) {
            g.strokeStyle = col; g.setLineDash([4, 4]); g.lineWidth = 1;
            g.beginPath(); g.moveTo(x0, ys(v)); g.lineTo(x1, ys(v)); g.stroke();
          }
        }
        g.setLineDash([]);
        for (const mk of marks) {
          const x = Math.round(xs(mk.ep)) + 0.5;
          g.strokeStyle = rgba(C.cyan, 0.4); g.setLineDash([2, 3]);
          g.beginPath(); g.moveTo(x, pt); g.lineTo(x, h - pb); g.stroke();
          g.setLineDash([]);
          g.fillStyle = rgba(C.cyan, 0.8); setFont(g, 11, 500);
          g.fillText(`c ${mk.c.toFixed(3)}`, x + 4, pt + 9);
        }
        if (!n) {
          setFont(g, 11, 500); g.fillStyle = C.ink3; g.textAlign = 'center';
          g.fillText('returns appear here as the agent learns', (w + pl) / 2, h / 2 + 3);
          return;
        }
        // returns: dots or min/max band
        const bins = Math.min(n, Math.floor((w - pl - pr) / 2));
        const per = n / bins;
        g.fillStyle = rgba(C.violet, 0.55);
        for (let b = 0; b < bins; b++) {
          const i0 = Math.floor(b * per), i1 = Math.max(i0 + 1, Math.floor((b + 1) * per));
          let mn = Infinity, mxv = -Infinity;
          for (let i = i0; i < i1; i++) { if (R[i] < mn) mn = R[i]; if (R[i] > mxv) mxv = R[i]; }
          const x = xs((i0 + i1) / 2);
          const y0 = ys(mxv), y1 = ys(mn);
          g.fillRect(x - 0.75, y0 - 0.75, 1.5, Math.max(1.5, y1 - y0 + 1.5));
        }
        // moving average
        const win = clamp(Math.round(n / 25), 5, 60);
        g.strokeStyle = C.lime; g.lineWidth = 1.8;
        g.beginPath();
        let sum = 0;
        const stride = Math.max(1, Math.floor(n / 400));
        for (let i = 0; i < n; i++) {
          sum += R[i]; if (i >= win) sum -= R[i - win];
          if (i % stride && i !== n - 1) continue;
          const v = sum / Math.min(i + 1, win);
          if (i === 0) g.moveTo(xs(i), ys(v)); else g.lineTo(xs(i), ys(v));
        }
        g.stroke();
        g.globalAlpha = 0.25; g.lineWidth = 5; g.stroke(); g.globalAlpha = 1;
        if (foundAt >= 0) {
          const x = xs(foundAt);
          glow(g, spr.lime, x, ys(segments[segments.length - 1].optimal), 9, 1);
        }
      },
    });
  }

  // ---- stage + pointer ------------------------------------------------------------------
  function pick(x, y) {
    const hit = small ? 22 : 20;
    if (Math.hypot(x - cx, y - cy) < (small ? 30 : 34)) return -1;
    let best = -2, bd = hit;
    for (let j = 0; j < K; j++) { const d = Math.hypot(x - pos[j * 2], y - pos[j * 2 + 1]); if (d < bd) { bd = d; best = j; } }
    return best;
  }
  function tipFor(i, e) {
    const s = decisionState();
    const r = canvas.getBoundingClientRect();
    if (i === -1) {
      tip.show(r.left + cx, r.top + cy - 40, `<b>D1 · target D<sub>T</sub></b><br>L<sub>s</sub> ${L[s].toFixed(3)} · Q(s, settle) ${num(learner.Q[s * NA + SETTLE])}`);
      return;
    }
    const inSet = (s >> i) & 1;
    const gain = inSet ? null : L[s] - L[s | (1 << i)] - learner.o.c;
    tip.show(r.left + pos[i * 2], r.top + pos[i * 2 + 1] - 14,
      `<b>${NAMES[i]}</b> · ${ROLES[i]}<br>L alone ${L[1 << i].toFixed(3)}${inSet ? ' · integrated' : `<br>r if integrated now ${sgn(gain)} · Q ${num(learner.Q[s * NA + i])}`}`);
    if (e && e.pointerType !== 'mouse') { clearTimeout(tipTimer); tipTimer = setTimeout(() => tip.hide(), 2600); }
  }
  const decisionState = () => (show.phase === 'hop' && show.cur ? show.cur.s : show.set);
  const busy = () => show.phase === 'hop' || show.phase === 'settle' || show.phase === 'fade';
  function manual(i) {
    if (playing) return false;
    if (busy()) { queued = i; return true; }
    if (show.kind !== 'train' || show.holdFinal || learner.state !== show.set) { syncToLearner(); }
    const s = learner.state;
    const a = i === -1 ? SETTLE : i;
    if (a !== SETTLE && ((s >> a) & 1)) return false;
    nextHop(a);
    if (reduced) stage.invalidate();
    return true;
  }
  const stage = createStage(canvas.parentElement, {
    canvas, onResize, maxDpr: 1.6,
    draw,
    onPointer(type, p, e) {
      if (type === 'move') {
        if (e.pointerType !== 'mouse') return;
        const i = pick(p.x, p.y);
        if (i !== hover) { hover = i; if (i === -2) tip.hide(); }
        if (i !== -2) tipFor(i, e);
        if (reduced) stage.invalidate();
      } else if (type === 'leave') {
        if (e.pointerType === 'mouse') { hover = -2; tip.hide(); if (reduced) stage.invalidate(); }
      } else if (type === 'down') {
        press = { x: p.x, y: p.y, t: performance.now(), id: e.pointerId };
      } else if (type === 'up') {
        const pr = press;
        press = null;
        if (!pr || pr.id !== e.pointerId || Math.hypot(p.x - pr.x, p.y - pr.y) > 12 || performance.now() - pr.t > 650) return;
        const i = pick(p.x, p.y);
        if (i === -2) return;
        if (!manual(i)) tipFor(i, e);
        updateStatus();
      }
    },
  });

  // ---- controls -------------------------------------------------------------------------
  function setPlaying(v) {
    playing = v;
    queued = null;
    if (playBtn) playBtn.setAttribute('aria-pressed', String(v));
    setText('playlabel', reduced ? 'Train ×100' : v ? 'Pause' : 'Play');
    setText('note', v ? 'Pause to take over: click a node to integrate it yourself, or the target D1 to settle.' : 'Paused — click a node to integrate it yourself, the target D1 to settle, or Step to let the agent act.');
    updateStatus();
  }
  playBtn?.addEventListener('click', () => {
    if (reduced) {
      for (let i = 0; i < 100; i++) { const t = learner.episode(); if (t) onEpisodeDone(t); }
      showGreedyStatic();
      return;
    }
    setPlaying(!playing);
  });
  function stepOnce() {
    if (show.kind !== 'train' || show.holdFinal || learner.state !== show.set) syncToLearner();
    nextHop();
    if (reduced) stage.invalidate();
  }
  $('[data-act="step"]', wrap)?.addEventListener('click', () => {
    if (playing) setPlaying(false);
    if (busy()) { queued = 'step'; return; }
    stepOnce();
  });
  function resetAll(pretrain = false) {
    seedN++;
    learner = makeWalkerLearner(L, { c: cost, algo, seed: seedN });
    if (reduced && pretrain) for (let i = 0; i < 700; i++) learner.episode();
    segments = [{ from: 0, ...base }];
    marks = []; trails = []; foundAt = -1; acc = 0;
    fx.rings.length = 0; fx.pops.length = 0; fx.packets.length = 0;
    resetDisplay(speed === 'watch' ? 'train' : 'replay');
    show.phase = playing ? 'idle' : 'wait';
    setText('act', 'New learner — Q-table cleared');
    curveDirty = true;
    if (reduced) showGreedyStatic();
    updateStatus(); renderHud(); curve?.invalidate(); stage.invalidate();
  }
  $('[data-act="reset"]', wrap)?.addEventListener('click', () => resetAll(false));
  const algoSeg = $('[data-seg="algo"]', wrap);
  if (algoSeg) bindSeg(algoSeg, (v) => { algo = v === 'sarsa' ? 'sarsa' : 'q'; resetAll(true); });
  const speedSeg = $('[data-seg="speed"]', wrap);
  if (speedSeg) {
    if (reduced) speedSeg.closest('.ctrl')?.setAttribute('hidden', '');
    const map = { 1: 'watch', 12: 'fast', 60: 'turbo' };
    bindSeg(speedSeg, (v) => { speed = map[v] || 'fast'; acc = 0; updateStatus(); });
  }
  const costInput = $('[data-range="cost"]', wrap);
  if (costInput) {
    bindRange(costInput, outs.cout, (v) => {
      if (Math.abs(v - cost) < 1e-9) return;
      cost = v;
      learner.o.c = v;
      base = starBaselines(L, v);
      // coalesce rapid slider moves into one baseline segment / marker
      const last = segments[segments.length - 1];
      if (learner.ep - last.from < 25 && segments.length > 1) segments[segments.length - 1] = { from: last.from, ...base };
      else if (last.from === learner.ep) segments[segments.length - 1] = { from: learner.ep, ...base };
      else segments.push({ from: learner.ep, ...base });
      const lm = marks[marks.length - 1];
      if (lm && learner.ep - lm.ep < 25) lm.c = v; else marks.push({ ep: learner.ep, c: v });
      foundAt = -1;
      renderBaselines(); updateStatus(); curveDirty = true; curve?.invalidate();
      if (reduced) showGreedyStatic();
    }, (v) => v.toFixed(3));
  }

  function showGreedyStatic() {
    const ro = learner.rollout();
    show.kind = 'replay'; show.set = ro.set; show.G = ro.G; show.loss = L[ro.set]; show.lossShown = show.loss;
    show.anchor = ro.trs.length > 1 ? ro.trs[ro.trs.length - 2].a : -1;
    if (show.anchor === SETTLE) show.anchor = -1;
    show.phase = 'final'; show.holdFinal = true;
    checkFound();
    setText('act', `Greedy policy after ${learner.ep} episodes: ${setLabel(ro.set)} · G ${sgn(ro.G)}`);
    setEquation(ro.trs[ro.trs.length - 1] || { lp: 1, ln: 1, a: SETTLE, r: 0 });
    curveDirty = true;
    renderHud(); updateStatus(); curve?.invalidate(); stage.invalidate();
  }

  renderBaselines();
  if (reduced) {
    for (let i = 0; i < 700; i++) { const t = learner.episode(); if (t) onEpisodeDone(t); }
    setPlaying(false);
    showGreedyStatic();
  } else {
    setPlaying(true);
    renderHud();
  }
  // read-only probe for automated checks
  Object.defineProperty(wrap, '__agWalker', {
    configurable: true,
    value: () => ({ pos: Array.from(pos), cx, cy, playing, speed, algo, cost, ep: learner.ep, set: show.set, phase: show.phase, kind: show.kind, running: stage.running }),
  });

  return {
    destroy() { stage.destroy(); curve?.destroy(); tip.hide(); clearTimeout(tipTimer); },
  };
}

/* =============================================================== (B) hypersimplex UI */
function initSimplex(root, ctx) {
  const wrap = $('[data-ag="simplex"]', root);
  if (!wrap) return null;
  const reduced = Boolean(ctx.reduced);
  const stageEl = $('.ag-hs__stage', wrap);
  const canvas = $('.ag-hs__canvas', wrap);
  const genCanvas = $('.ag-gen__canvas', wrap);
  const outs = {};
  $$('[data-h]', wrap).forEach((n) => { outs[n.dataset.h] = n; });
  const setText = (k, v) => { const n = outs[k]; if (n && n.textContent !== v) n.textContent = v; };
  const playBtn = $('[data-hs="play"]', wrap);

  const world = makeSimplexWorld();
  let N = 10;
  let lat = makeLattice(N, world.loss);
  let seedN = 1;
  let agent = makeSimplexLearner(lat, seedN);
  let playing = !reduced;
  let acc = 0;
  let bestSettled = Infinity;
  let reveal = reduced ? 1 : 0;

  const probe = { w: [0.2, 0.62, 0.18], lastT: -100, dragging: false };
  const show = { s: 0, prev: 0, t: 0, phase: 'pause', steps: 0, path: [], last: -1, glyph: 1, dropped: -1 };
  const spr = { lime: sprite(C.lime), white: sprite('#ffffff'), cyan: sprite(C.cyan), magenta: sprite(C.magenta) };

  // geometry
  let W = 1, H = 1, small = false, V = [[0, 0], [0, 0], [0, 0]], heat = null, heatBox = [0, 0, 1, 1];
  const P = (w0, w1, w2) => [w0 * V[0][0] + w1 * V[1][0] + w2 * V[2][0], w0 * V[0][1] + w1 * V[1][1] + w2 * V[2][1]];
  const latP = (s) => { const p = lat.pts[s]; return P(p[0] / N, p[1] / N, p[2] / N); };
  function bary(x, y) {
    const [x1, y1] = V[0], [x2, y2] = V[1], [x3, y3] = V[2];
    const d = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3);
    const a = ((y2 - y3) * (x - x3) + (x3 - x2) * (y - y3)) / d;
    const b = ((y3 - y1) * (x - x3) + (x1 - x3) * (y - y3)) / d;
    return [a, b, 1 - a - b];
  }
  function clampW(w) {
    let [a, b, c] = w.map((v) => Math.max(0, v));
    const s = a + b + c || 1;
    return [a / s, b / s, c / s];
  }
  const lo = world.bestLoss, hiL = world.worst;
  function colormap(v) { // v in [0,1], 0 = best
    const stops = [[0, 205, 255, 96], [0.1, 150, 248, 150], [0.24, 70, 214, 228], [0.45, 112, 96, 236], [0.7, 58, 34, 120], [1, 14, 14, 38]];
    for (let i = 1; i < stops.length; i++) {
      if (v <= stops[i][0]) {
        const a = stops[i - 1], b = stops[i], f = (v - a[0]) / (b[0] - a[0]);
        return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f];
      }
    }
    return [14, 14, 38];
  }
  // The heat map is a per-pixel loss evaluation (≈ 0.5–1 M pixels): built as a generator in idle
  // slices, never inside onResize. Until it is ready the previous bitmap is stretched to the new box.
  function* heatRows() {
    const VV = V.map((p) => p.slice());
    const [x1, y1] = VV[0], [x2, y2] = VV[1], [x3, y3] = VV[2];
    const det = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3);
    const minX = Math.min(x1, x2), maxX = Math.max(x1, x3), minY = y1, maxY = y2;
    const q = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
    const cw = Math.max(2, Math.ceil((maxX - minX) * q)), ch = Math.max(2, Math.ceil((maxY - minY) * q));
    const vals = new Float32Array(cw * ch);
    const inside = new Uint8Array(cw * ch);
    for (let j = 0; j < ch; j++) {
      const y = minY + (j + 0.5) / q;
      for (let i = 0; i < cw; i++) {
        const x = minX + (i + 0.5) / q;
        const w0 = ((y2 - y3) * (x - x3) + (x3 - x2) * (y - y3)) / det;
        const w1 = ((y3 - y1) * (x - x3) + (x1 - x3) * (y - y3)) / det;
        const w2 = 1 - w0 - w1;
        const k = j * cw + i;
        if (w0 < -0.01 || w1 < -0.01 || w2 < -0.01) { vals[k] = -1; continue; }
        const a = Math.max(0, w0), b = Math.max(0, w1), cc = Math.max(0, w2), sm = a + b + cc || 1;
        vals[k] = Math.sqrt(clamp((world.loss(a / sm, b / sm, cc / sm) - lo) / (hiL - lo)));
        inside[k] = w0 >= 0 && w1 >= 0 && w2 >= 0 ? 1 : 0;
      }
      if (j % 6 === 5) yield;
    }
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const g = c.getContext('2d');
    const img = g.createImageData(cw, ch);
    const d = img.data;
    const LEVELS = 13;
    for (let j = 0; j < ch; j++) {
      for (let i = 0; i < cw; i++) {
        const k = j * cw + i;
        if (!inside[k]) continue;
        const v = vals[k];
        let [r, gg, b] = colormap(v);
        // anti-aliased iso-lines: distance to the nearest level in pixels via the local gradient
        const vx = (vals[k + (i < cw - 1 ? 1 : 0)] >= 0 ? vals[k + (i < cw - 1 ? 1 : 0)] : v) - (vals[k - (i > 0 ? 1 : 0)] >= 0 ? vals[k - (i > 0 ? 1 : 0)] : v);
        const vy = (j < ch - 1 && vals[k + cw] >= 0 ? vals[k + cw] : v) - (j > 0 && vals[k - cw] >= 0 ? vals[k - cw] : v);
        const grad = Math.max(1e-6, Math.hypot(vx, vy) * 0.5 * LEVELS);
        const f = v * LEVELS, dist = Math.abs(f - Math.round(f)) / grad;
        const line = clamp(1 - dist / (0.75 * q));
        if (line > 0) { const m = 1 - 0.42 * line; r *= m; gg *= m; b *= m; }
        d[k * 4] = r; d[k * 4 + 1] = gg; d[k * 4 + 2] = b; d[k * 4 + 3] = 235;
      }
      if (j % 6 === 5) yield;
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  let heatJob = null, stageRef = null, heatNear = false, heatStale = false;
  function buildHeat() {
    heatJob?.cancel();
    heatStale = false;
    // built as the stage approaches (see ioHeat): slices keep coming while the page scrolls
    heatJob = sliced(heatRows(), (c) => { heat = c; heatJob = null; stageRef?.invalidate(); }, { timeout: 120 });
  }
  // a resize far from the viewport only marks the heat map stale: it is rebuilt when the stage comes near
  const ioHeat = new IntersectionObserver((entries) => {
    heatNear = entries[entries.length - 1].isIntersecting;
    if (heatNear && heatStale) buildHeat();
  }, { rootMargin: '200% 0px' });
  ioHeat.observe(stageEl);
  function onResize(s) {
    W = s.w; H = s.h; small = W < 560;
    const top = small ? 74 : 70, bot = small ? 92 : 86;
    const availH = H - top - bot, availW = W - (small ? 56 : 150);
    const side = Math.max(120, Math.min(availW, (availH * 2) / Math.sqrt(3)));
    const th = (side * Math.sqrt(3)) / 2;
    const x0 = W / 2, y0 = top + (availH - th) / 2;
    V = [[x0, y0], [x0 - side / 2, y0 + th], [x0 + side / 2, y0 + th]];
    heatBox = [x0 - side / 2, y0, side, th];
    if (heatNear) buildHeat(); else { heatJob?.cancel(); heatJob = null; heatStale = true; }
    placeHandle();
  }

  // policy arrows cache
  let arrows = [];
  let arrowsT = -1;
  function buildArrows() {
    arrows = [];
    const Q = agent.Q;
    for (let s = 0; s < lat.S; s++) {
      const a = agent.greedy(s, false);
      const vals = [];
      for (const m of agent.VM[s]) vals.push(Q[s * HA + m]);
      vals.push(Q[s * HA + FLUCT], Q[s * HA + HSETTLE]);
      vals.sort((x, y) => y - x);
      const conf = clamp((vals[0] - (vals[1] ?? vals[0])) * 6);
      arrows.push({ s, a, conf, to: a < 6 ? lat.nb[s * 6 + a] : -1 });
    }
  }

  // showcase (greedy rollout animation)
  function startShowcase(start = -1) {
    show.s = start >= 0 ? start : Math.floor(agent.R() * lat.S);
    show.prev = show.s; show.t = 0; show.phase = 'walk'; show.steps = 0; show.path = [show.s]; show.glyph = 1.35;
  }
  function showStep() {
    const a = agent.greedy(show.s, false);
    if (a === HSETTLE || show.steps >= 3 * N) { show.phase = 'settle'; show.t = 0; bestSettled = Math.min(bestSettled, lat.Ls[show.s]); return; }
    const s2 = agent.target(show.s, a);
    show.prev = show.s; show.s = s2; show.t = 0; show.steps++; show.last = a; show.path.push(s2); show.glyph = a === FLUCT ? 0.8 : 1.3;
    gen.invalidate();
  }

  function update(dt) {
    if (playing) {
      acc += 46 * dt;
      let n = Math.min(8, Math.floor(acc));
      acc -= n;
      while (n-- > 0) agent.episode();
    }
    show.t += dt;
    show.glyph += (1 - show.glyph) * Math.min(1, dt * 6);
    if (show.phase === 'walk' && show.t >= 0.26) showStep();
    else if (show.phase === 'settle' && show.t >= 1.0) { show.phase = 'pause'; show.t = 0; }
    else if (show.phase === 'pause' && show.t >= 0.45 && playing) {
      startShowcase(show.dropped);
      show.dropped = -1;
      gen.invalidate();
    }
    if (arrowsT < 0 || performance.now() - arrowsT > 220) { buildArrows(); arrowsT = performance.now(); }
  }

  function arrow(g, x1, y1, x2, y2, head) {
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    g.moveTo(x2, y2); g.lineTo(x2 - head * Math.cos(ang - 0.5), y2 - head * Math.sin(ang - 0.5));
    g.moveTo(x2, y2); g.lineTo(x2 - head * Math.cos(ang + 0.5), y2 - head * Math.sin(ang + 0.5));
    g.stroke();
  }

  function draw(g, t, dt) {
    if (!reduced) { update(dt); if (heat && reveal < 1) reveal = Math.min(1, reveal + dt / 1.3); }
    const rv = easeOut(reveal);
    g.clearRect(0, 0, W, H);
    // halo behind the simplex
    glow(g, spr.lime, (V[0][0] + V[1][0] + V[2][0]) / 3, (V[0][1] + V[1][1] + V[2][1]) / 3, (V[2][0] - V[1][0]) * 0.7, 0.07);
    if (heat) {
      g.imageSmoothingEnabled = true;
      if (rv < 1) {
        // the loss surface grows out of the optimum
        const [ox, oy] = P(...world.best);
        g.save();
        g.beginPath(); g.arc(ox, oy, rv * Math.max(W, H), 0, TAU); g.clip();
        g.globalAlpha = 0.35 + 0.65 * rv;
        g.drawImage(heat, heatBox[0], heatBox[1], heatBox[2], heatBox[3]);
        g.restore();
      } else g.drawImage(heat, heatBox[0], heatBox[1], heatBox[2], heatBox[3]);
    }
    // triangle edges
    g.strokeStyle = rgba(C.lime, 0.55); g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(V[0][0], V[0][1]); g.lineTo(V[1][0], V[1][1]); g.lineTo(V[2][0], V[2][1]); g.closePath(); g.stroke();
    // vertex labels
    const vlabel = [['A', 'D1 ← D2'], ['B', 'D1 ← (D3, D4)'], ['C', 'D1 ← (D2, D4, D5)']];
    for (let k = 0; k < 3; k++) {
      const [x, y] = V[k];
      glow(g, spr.white, x, y, 12, 0.7);
      const l = world.loss(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0);
      g.textAlign = k === 2 ? 'right' : 'left';
      const lx = k === 0 ? x + 16 : k === 1 ? x - 6 : x + 6;
      const ly = k === 0 ? y + 4 : y + 22;
      setFont(g, small ? 11 : 12, 700); g.fillStyle = C.ink;
      g.fillText(`${vlabel[k][0]} · ${vlabel[k][1]}`, lx, ly);
      setFont(g, 11, 500); g.fillStyle = C.ink3;
      g.fillText(`Loss ${l.toFixed(3)}`, lx, ly + (small ? 13 : 15));
    }
    // lattice + policy arrows
    const sp = Math.hypot(V[2][0] - V[1][0], V[2][1] - V[1][1]) / N;
    g.lineWidth = 1.1;
    for (const ar of arrows) {
      const [x, y] = latP(ar.s);
      g.fillStyle = 'rgba(4,5,10,0.55)';
      g.beginPath(); g.arc(x, y, 1.6, 0, TAU); g.fill();
      const alpha = 0.18 + 0.72 * ar.conf;
      if (ar.a === HSETTLE) {
        g.strokeStyle = rgba(C.ink, 0.25 + 0.6 * ar.conf);
        g.beginPath(); g.arc(x, y, Math.max(2.5, sp * 0.16), 0, TAU); g.stroke();
      } else if (ar.a === FLUCT) {
        g.strokeStyle = rgba(C.magenta, 0.5 * alpha);
        g.setLineDash([1.5, 2.5]);
        g.beginPath(); g.arc(x, y, Math.max(3, sp * 0.2), 0, TAU); g.stroke();
        g.setLineDash([]);
      } else if (ar.to >= 0) {
        const [x2, y2] = latP(ar.to);
        const ex = lerp(x, x2, 0.58), ey = lerp(y, y2, 0.58);
        g.strokeStyle = `rgba(6,8,18,${(alpha * 0.85).toFixed(3)})`;
        g.lineWidth = 2.6;
        arrow(g, x, y, ex, ey, Math.max(3, sp * 0.16));
        g.strokeStyle = `rgba(240,255,220,${alpha.toFixed(3)})`;
        g.lineWidth = 1.1;
        arrow(g, x, y, ex, ey, Math.max(3, sp * 0.16));
        if (!reduced) {
          const ph = (t * 0.9 + ((ar.s * 0.618) % 1)) % 1;
          glow(g, spr.lime, lerp(x, ex, ph), lerp(y, ey, ph), 4, alpha * 0.9);
        }
      }
    }
    // optimum marker
    {
      const [ox, oy] = P(...world.best);
      g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1.2; g.setLineDash([3, 3]);
      g.beginPath(); g.arc(ox, oy, 9, 0, TAU); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.moveTo(ox - 14, oy); g.lineTo(ox - 5, oy); g.moveTo(ox + 5, oy); g.lineTo(ox + 14, oy); g.moveTo(ox, oy - 14); g.lineTo(ox, oy - 5); g.moveTo(ox, oy + 5); g.lineTo(ox, oy + 14); g.stroke();
      setFont(g, 11, 600); g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,0.9)';
      spacing(g, '0.12em'); g.fillText('OPTIMUM', ox - 17, oy + 3.5); spacing(g, '0px');
    }
    // agent path + agent
    if (show.path.length > 1) {
      g.strokeStyle = rgba(C.lime, 0.55); g.lineWidth = 1.6; g.setLineDash([]);
      g.beginPath();
      show.path.forEach((s, k) => { const [x, y] = latP(s); if (k) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke();
    }
    {
      const u = reduced ? 1 : easeInOut(clamp(show.t / 0.22));
      const [x1, y1] = latP(show.prev), [x2, y2] = latP(show.s);
      const x = show.phase === 'walk' ? lerp(x1, x2, u) : x2, y = show.phase === 'walk' ? lerp(y1, y2, u) : y2;
      // candidate actions (6 hex neighbours) brightness ∝ softmax Q
      const Q = agent.Q, s = show.s;
      let mx = -Infinity;
      for (const m of agent.VM[s]) mx = Math.max(mx, Q[s * HA + m]);
      mx = Math.max(mx, Q[s * HA + HSETTLE], Q[s * HA + FLUCT]);
      let sum = 0;
      const ps = agent.VM[s].map((m) => { const e = Math.exp((Q[s * HA + m] - mx) / 0.05); sum += e; return e; });
      const eSettle = Math.exp((Q[s * HA + HSETTLE] - mx) / 0.05), eFl = Math.exp((Q[s * HA + FLUCT] - mx) / 0.05);
      sum += eSettle + eFl;
      agent.VM[s].forEach((m, k) => {
        const [nx, ny] = latP(lat.nb[s * 6 + m]);
        const p = ps[k] / sum;
        g.strokeStyle = rgba(C.lime, 0.15 + 0.7 * p); g.lineWidth = 1;
        g.beginPath(); g.moveTo(x, y); g.lineTo(lerp(x, nx, 0.8), lerp(y, ny, 0.8)); g.stroke();
        glow(g, spr.lime, nx, ny, 5 + 9 * p, 0.25 + 0.75 * p);
      });
      // the agent's hypersimplex glyph
      const gs = sp * 0.42 * show.glyph;
      const rot = show.last === FLUCT && !reduced ? Math.sin(t * 20) * 0.3 : 0;
      g.save(); g.translate(x, y); g.rotate(rot);
      g.strokeStyle = rgba(C.lime, 0.95); g.lineWidth = 1.4;
      g.fillStyle = rgba(C.lime, 0.12);
      g.beginPath();
      for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * (TAU / 3); const vx = Math.cos(a) * gs, vy = Math.sin(a) * gs; if (k) g.lineTo(vx, vy); else g.moveTo(vx, vy); }
      g.closePath(); g.fill(); g.stroke();
      g.restore();
      glow(g, spr.lime, x, y, 20, 0.9);
      glow(g, spr.white, x, y, 6, 1);
      if (show.phase === 'settle') {
        const u2 = clamp(show.t / 1.0);
        g.strokeStyle = rgba(C.lime, 1 - u2); g.lineWidth = 1.5;
        g.beginPath(); g.arc(x2, y2, lerp(8, 46, easeOut(u2)), 0, TAU); g.stroke();
        setFont(g, small ? 11 : 11.5, 700); g.textAlign = 'center'; g.fillStyle = rgba(C.lime, 1 - u2 * 0.6);
        g.fillText(`SETTLED · LOSS ${lat.Ls[show.s].toFixed(4)}`, x2, y2 + 34 + u2 * 6);
      }
    }
    // probe: barycentric guide lines = durations τ_A, τ_B, τ_C
    {
      const w = probe.w;
      const [x, y] = P(w[0], w[1], w[2]);
      const feet = [[1, 2], [0, 2], [0, 1]].map(([i, j]) => {
        const [ax, ay] = V[i], [bx, by] = V[j];
        const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        const u = ((x - ax) * dx + (y - ay) * dy) / L2;
        return [ax + u * dx, ay + u * dy];
      });
      const act = probe.dragging || performance.now() / 1000 - probe.lastT < 4;
      g.strokeStyle = rgba(C.ink, act ? 0.6 : 0.35); g.lineWidth = 1; g.setLineDash([2, 3]);
      feet.forEach(([fx2, fy2]) => { g.beginPath(); g.moveTo(x, y); g.lineTo(fx2, fy2); g.stroke(); });
      g.setLineDash([]);
      setFont(g, 11, 600); g.textAlign = 'center'; g.fillStyle = rgba(C.ink, act ? 0.95 : 0.6);
      feet.forEach(([fx2, fy2], k) => {
        const mx = lerp(x, fx2, 0.55), my = lerp(y, fy2, 0.55);
        g.fillText(`τ${'ABC'[k]} ${w[k].toFixed(2)}`, mx + (k === 0 ? 0 : k === 1 ? 4 : -4), my + (k === 0 ? 12 : -4));
      });
      g.strokeStyle = '#fff'; g.lineWidth = 1.6;
      g.beginPath(); g.arc(x, y, 9, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.fill();
      g.beginPath(); g.arc(x, y, 2.2, 0, TAU); g.fillStyle = '#fff'; g.fill();
      if (!probe.dragging && !isTouch() && act === false && !reduced) {
        const k = 0.5 + 0.5 * Math.sin(t * 3);
        g.strokeStyle = rgba(C.ink, 0.25 * k); g.beginPath(); g.arc(x, y, 14 + 4 * k, 0, TAU); g.stroke();
      }
    }
    renderHud();
  }

  function probeActive() { return probe.dragging || performance.now() / 1000 - probe.lastT < 4; }
  let hudT = 0;
  function renderHud(force) {
    const T = performance.now();
    if (!force && T - hudT < 100) return;
    hudT = T;
    setText('ep', agent.ep.toLocaleString('en-US'));
    const useProbe = probeActive();
    const w = useProbe ? probe.w : lat.pts[show.s].map((v) => v / N);
    setText('tau', `(${w.map((v) => v.toFixed(2)).join(', ')})`);
    setText('loss', world.loss(w[0], w[1], w[2]).toFixed(4));
    setText('best', Number.isFinite(bestSettled) ? bestSettled.toFixed(4) : '—');
    setText('opt', world.bestLoss.toFixed(4));
    setText('src', useProbe ? 'probe' : 'agent');
  }

  // generation strip
  const gen = createStage(genCanvas.parentElement, {
    canvas: genCanvas, continuous: false,
    draw(g, t, dt, s) {
      const w = s.w, h = s.h;
      g.clearRect(0, 0, w, h);
      const useProbe = probeActive();
      const wt = useProbe ? probe.w : lat.pts[show.s].map((v) => v / N);
      const { y, E, T } = world;
      let mn = Infinity, mxv = -Infinity;
      for (let i = 0; i < T; i++) { mn = Math.min(mn, y[i] - 0.9); mxv = Math.max(mxv, y[i] + 0.9); }
      const xs = (i) => (i / (T - 1)) * w;
      const ys = (v) => 6 + (1 - (v - mn) / (mxv - mn)) * (h - 12);
      const yh = new Float64Array(T);
      let se = 0;
      for (let i = 0; i < T; i++) { const e = wt[0] * E[0][i] + wt[1] * E[1][i] + wt[2] * E[2][i]; yh[i] = y[i] + e; se += e * e; }
      // error band
      g.fillStyle = rgba(C.red, 0.2);
      g.beginPath();
      for (let i = 0; i < T; i++) g.lineTo(xs(i), ys(yh[i]));
      for (let i = T - 1; i >= 0; i--) g.lineTo(xs(i), ys(y[i]));
      g.closePath(); g.fill();
      g.strokeStyle = C.ink2; g.lineWidth = 1.2;
      g.beginPath(); for (let i = 0; i < T; i++) { if (i) g.lineTo(xs(i), ys(y[i])); else g.moveTo(xs(i), ys(y[i])); } g.stroke();
      g.strokeStyle = C.lime; g.lineWidth = 1.7;
      g.beginPath(); for (let i = 0; i < T; i++) { if (i) g.lineTo(xs(i), ys(yh[i])); else g.moveTo(xs(i), ys(yh[i])); } g.stroke();
      setFont(g, 11, 600); g.textAlign = 'right'; g.fillStyle = C.ink;
      g.fillText(`error in generation · Loss ${(se / T).toFixed(4)}`, w - 4, 12);
    },
  });

  // ---- handle (draggable, keyboard-accessible) -------------------------------------------
  const handle = el('button', { class: 'ag-handle', type: 'button', 'data-cursor': 'none', 'aria-label': 'Probe: drag, or use the arrow keys, to choose a mixture of the three avenues. Press Enter to drop the agent here.' });
  stageEl.append(handle);
  function placeHandle() {
    const [x, y] = P(...probe.w);
    handle.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
  function setProbeXY(x, y) {
    probe.w = clampW(bary(x, y));
    probe.lastT = performance.now() / 1000;
    placeHandle();
    gen.invalidate();
    renderHud(true);
    if (reduced || !stage.running) stage.invalidate();
  }
  function nearestLattice(w) {
    const i = Math.round(w[0] * N), j = Math.min(N - i, Math.round(w[1] * N));
    return lat.index.get(i * 1000 + j) ?? 0;
  }
  function drop() {
    const s = nearestLattice(probe.w);
    if (reduced) { staticRollout(s); return; }
    show.dropped = s;
    show.phase = 'pause'; show.t = 1;
    if (!playing) { startShowcase(s); show.dropped = -1; }
  }
  let dragId = null, mouseDrag = false, press = null;
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  handle.addEventListener('pointerdown', (e) => {
    dragId = e.pointerId; probe.dragging = true;
    handle.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  });
  handle.addEventListener('pointermove', (e) => { if (dragId !== e.pointerId) return; setProbeXY(...local(e)); });
  const endDrag = (e) => { if (dragId !== e.pointerId) return; dragId = null; probe.dragging = false; probe.lastT = performance.now() / 1000; drop(); };
  handle.addEventListener('pointerup', endDrag);
  handle.addEventListener('pointercancel', endDrag);
  handle.addEventListener('keydown', (e) => {
    const step = 6;
    const [x, y] = P(...probe.w);
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (d) { e.preventDefault(); setProbeXY(x + d[0], y + d[1]); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop(); }
  });

  const stage = createStage(canvas.parentElement, {
    canvas, onResize, draw, maxDpr: 1.6,
    onPointer(type, p, e) {
      const inside = () => { const w = bary(p.x, p.y); return w[0] > -0.08 && w[1] > -0.08 && w[2] > -0.08; };
      if (type === 'down') {
        if (!inside()) return;
        if (e.pointerType === 'mouse') { mouseDrag = true; probe.dragging = true; setProbeXY(p.x, p.y); } else press = { x: p.x, y: p.y, t: performance.now(), id: e.pointerId };
      } else if (type === 'move') {
        if (mouseDrag && dragId === null) setProbeXY(p.x, p.y);
      } else if (type === 'up') {
        if (mouseDrag) { mouseDrag = false; probe.dragging = false; probe.lastT = performance.now() / 1000; drop(); return; }
        const pr = press;
        press = null;
        if (!pr || pr.id !== e.pointerId || Math.hypot(p.x - pr.x, p.y - pr.y) > 12 || performance.now() - pr.t > 650 || !inside()) return;
        setProbeXY(p.x, p.y);
        drop();
      }
    },
  });
  stageRef = stage;

  // ---- controls ---------------------------------------------------------------------------
  function setPlaying(v) {
    playing = v;
    playBtn?.setAttribute('aria-pressed', String(v));
    setText('playlabel', reduced ? 'Train ×300' : v ? 'Pause' : 'Play');
  }
  function staticRollout(start) {
    show.s = start; show.prev = start; show.path = [start]; show.steps = 0;
    for (let k = 0; k < 3 * N; k++) {
      const a = agent.greedy(show.s, false);
      if (a === HSETTLE) break;
      const s2 = agent.target(show.s, a);
      show.path.push(s2); show.prev = show.s; show.s = s2; show.last = a;
    }
    bestSettled = Math.min(bestSettled, lat.Ls[show.s]);
    show.phase = 'pause'; show.t = 0;
    buildArrows();
    gen.invalidate(); renderHud(true); stage.invalidate();
  }
  playBtn?.addEventListener('click', () => {
    if (reduced) {
      for (let i = 0; i < 300; i++) agent.episode();
      staticRollout(show.path[0] ?? 0);
      return;
    }
    setPlaying(!playing);
  });
  function rebuild(newN) {
    if (newN) { N = newN; lat = makeLattice(N, world.loss); }
    seedN++;
    agent = makeSimplexLearner(lat, seedN);
    bestSettled = Infinity; acc = 0;
    if (reduced) { for (let i = 0; i < 900; i++) agent.episode(); staticRollout(nearestLattice([0.04, 0.9, 0.06])); } else { startShowcase(); buildArrows(); }
    renderHud(true); gen.invalidate(); stage.invalidate();
  }
  $('[data-hs="reset"]', wrap)?.addEventListener('click', () => rebuild(0));
  const latSeg = $('[data-seg="lattice"]', wrap);
  if (latSeg) bindSeg(latSeg, (v) => rebuild(Math.max(4, Math.min(24, +v || 10))));

  setPlaying(playing);
  if (reduced) { for (let i = 0; i < 900; i++) agent.episode(); staticRollout(nearestLattice([0.04, 0.9, 0.06])); } else { startShowcase(); buildArrows(); }
  renderHud(true);
  Object.defineProperty(wrap, '__agSimplex', {
    configurable: true,
    value: () => ({ V: V.map((v) => v.slice()), N, probe: probe.w.slice(), playing, phase: show.phase, s: show.s, ep: agent.ep ?? null }),
  });

  return { destroy() { heatJob?.cancel(); ioHeat.disconnect(); stage.destroy(); gen.destroy(); handle.remove(); } };
}

/* =============================================================== (C) algorithms */
const STEP_NOTES = [
  'Environment learning first: state–action–reward tuples (s′, a′, r′) are gathered, for example by exploring starts. In the walker above every episode starts afresh from D1.',
  'Navigation learning fits the policies (π<sub>A</sub>, π<sub>C</sub>), PPO for example. Training may also be performed by SARSA(λ); both are online reinforcement learning algorithms (<cite class="ag-ref" title="CREATION__CONSTRUCTION_CYCLE_2.pdf">C2 · p.&nbsp;4</cite>).',
  'Generation: the learned navigation and [CrossDL] for D<sub>f</sub> generate the target. □',
  'Second preliminary algorithm: the environment is learned again, now with exploring starts over {s<sup>2</sup>, a<sup>2</sup>}.',
  'Generation from a single policy π with [CrossDL]…',
  '…and from the policy pair (π<sub>A</sub>, π<sub>C</sub>).',
  'Re-define {s<sup>2</sup>, a<sup>2</sup>, r<sup>2</sup>} and vary over loss-configuration. In the walker above, the acquisition cost c is such a knob — change it and the agent re-learns. □',
  'Third preliminary algorithm, the configuror: exploring starts over {s, a, loss-configuration(r, L)} output its environment {s, a, r}.',
  'The configuror learns its navigation {π}, PPO for example.',
  'Target generation from that policy.',
  'Steps 4–6 repeat Algorithm 1 inside the configuror’s loop: {s, a, r} by exploring starts…',
  '…navigation (π<sub>A</sub>, π<sub>C</sub>) by PPO…',
  '…and generation with [CrossDL]. Iterate until threshold criterion or (near) guaranteed eventual convergence (<cite class="ag-ref" title="CREATION__CONSTRUCTION_CYCLE_2.pdf">C2 · p.&nbsp;6</cite>). □',
];

function initAlgos(root, ctx) {
  const block = $('[data-ag="algos"]', root);
  if (!block) return null;
  const steps = $$('[data-step]', block).sort((a, b) => +a.dataset.step - +b.dataset.step);
  if (!steps.length) return null;
  const cards = $$('.ag-algo', block);
  const rail = $('.ag-algos__foot > .ag-algos__panel .ag-algos__rail i', block) || $('.ag-algos__rail i', block);
  const note = $('[data-a="note"]', block), count = $('[data-a="count"]', block);
  // the foot's invisible copies hold the first and the last note (the partial has them, so the foot has its height
  // before this module runs; kept in step with STEP_NOTES here)
  const ghostFirst = $('[data-a-ghost="first"]', block), ghostLast = $('[data-a-ghost="last"]', block);
  if (ghostFirst && ghostFirst.innerHTML !== STEP_NOTES[0]) ghostFirst.innerHTML = STEP_NOTES[0];
  if (ghostLast && ghostLast.innerHTML !== STEP_NOTES[steps.length - 1]) ghostLast.innerHTML = STEP_NOTES[steps.length - 1] || '';
  const reduced = Boolean(ctx.reduced);
  // each step is a <button> inside its <li> (the partial); a step without one is made focusable itself
  steps.forEach((li) => { li.__btn = $('button.ag-step', li); });
  // the note follows the scroll and is not a live region: a step the visitor picks is announced here instead
  const say = $('[data-a="say"]', block);
  let cur = -1;
  function set(i, animate = true) {
    i = clamp(Math.floor(i), 0, steps.length - 1);
    if (i === cur) return;
    cur = i;
    steps.forEach((li, k) => { li.classList.toggle('is-active', k === i); li.classList.toggle('is-done', k < i); (li.__btn || li).setAttribute('aria-current', k === i ? 'step' : 'false'); });
    const ai = i < 3 ? 0 : i < 7 ? 1 : 2;
    cards.forEach((c, k) => c.classList.toggle('is-current', k === ai));
    if (rail) rail.style.transform = `scaleX(${((i + 1) / steps.length).toFixed(4)})`;
    if (count) count.textContent = `Step ${String(i + 1).padStart(2, '0')} / ${steps.length}`;
    if (note) {
      note.innerHTML = STEP_NOTES[i] || '';
      if (animate && !reduced && window.gsap) window.gsap.fromTo(note, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out', overwrite: true });
    }
  }
  set(0, false);

  const sticky = !reduced && matchMedia('(min-width: 1200px) and (min-height: 800px), (min-width: 1001px) and (min-height: 900px)').matches /* = 09-agents.css */ && ctx.ScrollTrigger;
  let st = null, timer = 0, io = null, holdUntil = 0;
  if (sticky) {
    st = ctx.ScrollTrigger.create({
      trigger: block, start: 'top top', end: 'bottom bottom',
      onUpdate: (self) => set(Math.min(steps.length - 1, Math.floor(self.progress * steps.length))),
    });
  } else if (!reduced && ctx.ScrollTrigger) {
    const list = $('.ag-algos__cards', block) || block;
    // the floating step card shows once the steps it narrates have reached the line (before that it would cover them)
    const shown = (self) => block.classList.toggle('is-on', self.progress > 0);
    st = ctx.ScrollTrigger.create({
      trigger: list, start: 'top 62%', end: 'bottom 62%',
      onUpdate: (self) => { shown(self); if (performance.now() > holdUntil) set(Math.min(steps.length - 1, Math.floor(self.progress * steps.length))); },
      onRefresh: shown,
    });
    st.__free = true;
    block.classList.add('is-tracked');
    shown(st);
  }
  const plain = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent.replace(/\s+/g, ' ').trim(); };
  steps.forEach((li, k) => {
    const go = () => {
      if (st && !st.__free) {
        const y = st.start + ((k + 0.5) / steps.length) * (st.end - st.start);
        if (ctx.lenis) ctx.lenis.scrollTo(y, { duration: 1.1 }); else window.scrollTo({ top: y, behavior: 'smooth' });
      } else { holdUntil = performance.now() + 9000; set(k); }
      if (say) say.textContent = `Step ${k + 1} of ${steps.length}: ${plain(STEP_NOTES[k] || '')}`;
    };
    li.addEventListener('click', go); // a click on the row's edge too; the button's own keys arrive here as clicks
    if (!li.__btn) {
      li.tabIndex = 0;
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    }
  });
  return { destroy() { st?.kill(); io?.disconnect(); clearInterval(timer); } };
}

/* =============================================================== (D) tower */
function initTower(root, ctx) {
  const fig = $('.ag-tower', root);
  if (!fig) return null;
  const svg = $('.ag-tower__svg', fig);
  const paths = $$('.ag-tw__arrows path', svg);
  const boxes = $$('.ag-tw__box', svg);
  const LABEL = { dlc: 'DLClusterSystem', ce1: 'CompletionExpansionDRL', hyp: 'HypersimplecticDRL', ce2: 'CompletionExpansionDRL II', ce3: 'CompletionExpansionDRL III' };
  const TO = { hyp: ['dlc'], ce1: ['dlc', 'hyp'], ce2: ['hyp', 'dlc', 'ce1'], ce3: ['ce2', 'dlc', 'hyp', 'ce1'], dlc: [] };
  const cap = $('figcaption', fig);
  // the live line is in the partial (the caption has its final height before this module runs); added if missing
  let liveLine = cap && $('.ag-tower__live', cap);
  if (!liveLine) { liveLine = el('span', { class: 'ag-tower__live', 'aria-live': 'polite' }); cap?.append(liveLine); }
  const focus = (id) => {
    fig.classList.add('is-focus');
    paths.forEach((p) => p.classList.toggle('is-hot', p.dataset.from === id));
    boxes.forEach((b) => { b.classList.toggle('is-src', b.dataset.box === id); b.classList.toggle('is-dst', TO[id]?.includes(b.dataset.box)); });
    liveLine.textContent = TO[id]?.length ? `${LABEL[id]} → ${TO[id].map((k) => LABEL[k]).join(' · ')}` : `${LABEL[id]}: the system every agent above configures`;
  };
  const blur = () => {
    fig.classList.remove('is-focus');
    paths.forEach((p) => p.classList.remove('is-hot'));
    boxes.forEach((b) => b.classList.remove('is-src', 'is-dst'));
    liveLine.textContent = '';
  };
  boxes.forEach((b) => {
    // a focused box says itself what it configures (the caption's line shows the same for the eye)
    const id = b.dataset.box, to = TO[id] || [];
    b.setAttribute('role', 'img');
    b.setAttribute('aria-label', to.length ? `${LABEL[id]} configures ${to.map((k) => LABEL[k]).join(', ')}` : `${LABEL[id]}: the system every agent above configures`);
    b.addEventListener('pointerenter', () => focus(b.dataset.box));
    b.addEventListener('pointerleave', blur);
    b.addEventListener('focus', () => focus(b.dataset.box));
    b.addEventListener('blur', blur);
    b.addEventListener('click', () => focus(b.dataset.box));
  });
  const g = window.gsap;
  let nearW = null, intro = null;
  if (g && !ctx.reduced && ctx.ScrollTrigger) {
    nearW = watchNear(ctx.ScrollTrigger, fig, (near) => { if (near && !intro) prepare(); });
    if (intro) nearW.kill();
  }
  function prepare() {
    nearW?.kill();
    // build the tower the way the text does: the system first, then each new agent appears and
    // draws its configuring arrows to everything above it — "no limit to CompletionExpansionDRL"
    const order = ['dlc', 'hyp', 'ce1', 'ce2', 'ce3'];
    const box = (id) => boxes.find((b) => b.dataset.box === id);
    const etc = $('.ag-tower__etc', fig);
    g.set(order.map(box).filter(Boolean), { opacity: 0, y: 14 });
    if (etc) g.set(etc, { opacity: 0 });
    paths.forEach((p) => {
      const len = p.getTotalLength?.() || 300;
      p.__len = len;
      g.set(p, { opacity: 0, strokeDasharray: `${len} ${len}`, strokeDashoffset: len, animation: 'none', markerEnd: 'none' });
    });
    const tl = g.timeline({ paused: true });
    order.forEach((id, k) => {
      const at = k === 0 ? 0 : 0.35 + (k - 1) * 0.62;
      const b = box(id);
      if (b) tl.to(b, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out' }, at);
      const mine = paths.filter((p) => p.dataset.from === id);
      if (mine.length) {
        tl.set(mine, { opacity: 1 }, at + 0.2);
        tl.to(mine, { strokeDashoffset: 0, duration: 0.55, ease: 'power2.inOut', stagger: 0.06 }, at + 0.2);
        // hand the arrows back to the stylesheet: dashed, flowing, with arrowheads
        tl.set(mine, { clearProps: 'strokeDasharray,strokeDashoffset,animation,markerEnd,opacity' }, at + 0.2 + 0.55 + mine.length * 0.06);
      }
    });
    if (etc) tl.to(etc, { opacity: 1, duration: 0.6 }, '>-0.1');
    intro = onceOnScreen(ctx.ScrollTrigger, fig, 'top 78%', () => tl.play());
  }
  return { destroy() { blur(); nearW?.kill(); intro?.kill(); } };
}

/* =============================================================== (E) AlphaChip illustration */
function initChip(root, ctx) {
  const wrap = $('[data-ag="chip"]', root);
  if (!wrap) return null;
  const canvas = $('.ag-chip__canvas', wrap);
  if (!canvas) return null;
  const reduced = Boolean(ctx.reduced);
  const COLS = 10, ROWS = 8;
  const MACROS = [
    { c: 1, r: 1, w: 3, h: 2 }, { c: 6, r: 0, w: 2, h: 3 }, { c: 0, r: 4, w: 2, h: 3 },
    { c: 3, r: 4, w: 3, h: 2 }, { c: 7, r: 4, w: 3, h: 3 }, { c: 4, r: 7, w: 3, h: 1 },
  ];
  const LAYERS = ['3×16×7×7', '16×32×5×5', '32×64×3×3', '64×64×3×3', '64×128×3×3', '128×10×1×1'];
  const STEP = 1.3, LEAD = 0.5, HOLD = 2.4;
  const PERIOD = LEAD + MACROS.length * STEP + HOLD;
  const spr = { lime: sprite(C.lime), cyan: sprite(C.cyan), white: sprite('#ffffff') };
  const R = rng(17);
  const scans = MACROS.map(() => Array.from({ length: 5 }, () => [Math.floor(R() * COLS), Math.floor(R() * ROWS)]));
  let W = 1, H = 1, wide = true;
  // the cycle runs on its own clock, which only advances while the canvas is on screen,
  // so the placement always starts from an empty chip when the reader arrives
  let clock = 0;

  function draw(g, t, dt) {
    g.clearRect(0, 0, W, H);
    clock += dt || 0;
    const time = reduced ? PERIOD - HOLD : clock % PERIOD;
    const placedF = (k) => clamp((time - LEAD - k * STEP - 0.55) / 0.45);
    wide = W > H * 1.15;
    const pad = W < 520 ? 18 : 28;
    const n = LAYERS.length;
    let chip, stack;
    if (wide) {
      const cw = (W - pad * 2) * 0.42;
      const cell = Math.min(cw / COLS, (H - 110) / ROWS);
      chip = { x: pad + (cw - cell * COLS) / 2, y: (H - cell * ROWS) / 2 + 12, cell };
      const sh = Math.min(H - 120, n * 40);
      stack = { x: W - pad - (W - pad * 2) * 0.4, y: (H - sh) / 2 + 12, w: (W - pad * 2) * 0.4, h: sh };
    } else {
      const cell = Math.min((W - pad * 2) / COLS, (H * 0.44 - 44) / ROWS);
      chip = { x: (W - cell * COLS) / 2, y: 40, cell };
      stack = { x: pad, y: chip.y + cell * ROWS + 74, w: W - pad * 2, h: H - (chip.y + cell * ROWS + 74) - 14 };
    }
    // titles
    setFont(g, 11, 600); spacing(g, '0.14em'); g.fillStyle = C.ink3; g.textAlign = 'left';
    const ty = wide ? Math.min(chip.y, stack.y) - 16 : 0;
    g.fillText('CHIP PLACEMENT · DRL POLICY', chip.x, wide ? ty : chip.y - 14);
    g.fillText('LENS CONSTRUCTION · CNN LAYERS', stack.x + (wide ? 14 : 0), wide ? ty : stack.y - 8);
    spacing(g, '0px');
    // chip grid
    const { cell } = chip;
    g.fillStyle = 'rgba(10,13,28,0.85)';
    g.fillRect(chip.x, chip.y, cell * COLS, cell * ROWS);
    g.strokeStyle = 'rgba(160,180,255,0.09)'; g.lineWidth = 1;
    for (let c = 0; c <= COLS; c++) { const x = Math.round(chip.x + c * cell) + 0.5; g.beginPath(); g.moveTo(x, chip.y); g.lineTo(x, chip.y + cell * ROWS); g.stroke(); }
    for (let r = 0; r <= ROWS; r++) { const y = Math.round(chip.y + r * cell) + 0.5; g.beginPath(); g.moveTo(chip.x, y); g.lineTo(chip.x + cell * COLS, y); g.stroke(); }
    g.strokeStyle = rgba(C.lime, 0.4); g.strokeRect(chip.x, chip.y, cell * COLS, cell * ROWS);
    // layer slabs geometry
    const slabH = Math.min(30, stack.h / (n + 0.5) - 6);
    const slab = (k) => {
      const y = stack.y + stack.h - (k + 1) * (slabH + 6);
      const inset = k * (wide ? 6 : 4);
      return { x: stack.x + inset, y, w: stack.w - inset * 2 - 12, h: slabH };
    };
    for (let k = 0; k < MACROS.length; k++) {
      const m = MACROS[k];
      const t0 = LEAD + k * STEP;
      const f = placedF(k);
      const scanning = !reduced && time > t0 && time < t0 + 0.55;
      if (scanning) {
        const u = (time - t0) / 0.55;
        const pts = scans[k];
        const idx = Math.min(pts.length - 1, Math.floor(u * pts.length));
        for (let q = 0; q <= idx; q++) {
          const [sc, sr] = pts[q];
          glow(g, spr.cyan, chip.x + (sc + 0.5) * cell, chip.y + (sr + 0.5) * cell, cell * 1.4, 0.35 * (q === idx ? 1 : 0.4));
        }
        const tx = chip.x + (m.c + m.w / 2) * cell, ty = chip.y + (m.r + m.h / 2) * cell;
        g.strokeStyle = rgba(C.cyan, 0.8); g.lineWidth = 1;
        g.beginPath(); g.moveTo(tx - cell, ty); g.lineTo(tx + cell, ty); g.moveTo(tx, ty - cell); g.lineTo(tx, ty + cell); g.stroke();
      }
      if (f > 0) {
        const e = reduced ? 1 : easeOutBack(f);
        const x = chip.x + m.c * cell, y = chip.y + m.r * cell, w = m.w * cell, h = m.h * cell;
        const sc = 0.6 + 0.4 * e;
        g.save();
        g.translate(x + w / 2, y + h / 2); g.scale(sc, sc);
        g.globalAlpha = clamp(f * 1.6);
        const grd = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
        grd.addColorStop(0, rgba(C.lime, 0.35)); grd.addColorStop(1, rgba(C.cyan, 0.15));
        g.fillStyle = grd; g.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
        g.strokeStyle = rgba(C.lime, 0.9); g.lineWidth = 1.2; g.strokeRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
        setFont(g, Math.max(11, Math.min(12, cell * 0.44)), 700); g.fillStyle = C.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(`M${k + 1}`, 0, 0);
        g.textBaseline = 'alphabetic';
        g.restore();
        g.globalAlpha = 1;
        // layer slab
        const sb = slab(k);
        const slide = reduced ? 0 : (1 - easeOut(clamp(f * 1.3))) * 40;
        g.save();
        g.globalAlpha = clamp(f * 1.5);
        const sk = wide ? 14 : 10;
        g.beginPath();
        g.moveTo(sb.x + sk + slide, sb.y); g.lineTo(sb.x + sb.w + sk + slide, sb.y); g.lineTo(sb.x + sb.w + slide, sb.y + sb.h); g.lineTo(sb.x + slide, sb.y + sb.h); g.closePath();
        const lg = g.createLinearGradient(sb.x, 0, sb.x + sb.w, 0);
        const tcol = k / (n - 1);
        lg.addColorStop(0, `rgba(${Math.round(lerp(77, 195, tcol))},${Math.round(lerp(243, 255, tcol))},${Math.round(lerp(255, 74, tcol))},0.32)`);
        lg.addColorStop(1, 'rgba(12,15,30,0.6)');
        g.fillStyle = lg; g.fill();
        g.strokeStyle = rgba(C.lime, 0.75); g.lineWidth = 1; g.stroke();
        setFont(g, 11, 600); g.fillStyle = C.ink; g.textAlign = 'left';
        g.fillText(`L${k + 1}  ${LAYERS[k]}`, sb.x + sk + 12 + slide, sb.y + sb.h / 2 + 4);
        g.restore();
        // correspondence link, flashes at placement
        const flash = reduced ? 0.12 : clamp(1 - (time - (t0 + 0.55)) / 1.0) * 0.8 + 0.08;
        const ax = chip.x + (m.c + m.w) * cell, ay = chip.y + (m.r + m.h / 2) * cell;
        const bx = sb.x + sk, by = sb.y + sb.h / 2;
        g.strokeStyle = rgba(C.lime, flash); g.lineWidth = 1;
        g.setLineDash([3, 4]);
        g.beginPath(); g.moveTo(ax, ay);
        if (wide) g.bezierCurveTo(ax + (bx - ax) * 0.5, ay, ax + (bx - ax) * 0.5, by, bx, by);
        else g.bezierCurveTo(ax, ay + (by - ay) * 0.5, bx, by - (by - ay) * 0.5, bx, by);
        g.stroke(); g.setLineDash([]);
        if (!reduced && flash > 0.3) glow(g, spr.lime, bx, by, 12, flash);
      }
    }
    // one-to-one badge
    const bx = wide ? (chip.x + cell * COLS + stack.x) / 2 + 4 : W / 2;
    const by = wide ? chip.y + (cell * ROWS) / 2 : chip.y + cell * ROWS + 28;
    const gap = wide ? stack.x - (chip.x + cell * COLS) : W;
    const label = gap > 128 ? 'ONE-TO-ONE' : '1 : 1';
    const bw = gap > 128 ? 104 : 46, bh = 24;
    g.fillStyle = 'rgba(6,8,18,0.92)';
    g.strokeStyle = rgba(C.lime, 0.55); g.lineWidth = 1;
    g.beginPath();
    if (g.roundRect) g.roundRect(bx - bw / 2, by - bh / 2, bw, bh, 12); else g.rect(bx - bw / 2, by - bh / 2, bw, bh);
    g.fill(); g.stroke();
    setFont(g, 11, 600); spacing(g, '0.14em'); g.fillStyle = C.lime; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, bx, by + 0.5);
    g.textBaseline = 'alphabetic'; spacing(g, '0px');
  }

  const stage = createStage(canvas.parentElement, {
    canvas, draw,
    onResize(s) { W = s.w; H = s.h; },
  });
  return { destroy() { stage.destroy(); } };
}
