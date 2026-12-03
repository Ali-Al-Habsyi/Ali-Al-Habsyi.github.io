// Chapter 04 — Interlink orders · the vertex–edge swap machine.
//
// Start from the complete graph K_n (n = 2…7, the data-environment counts of C2 Task One).
// One swap turns every edge into a node at its midpoint and joins two new nodes whenever
// their edges met at a vertex: the line graph L(G) when a pair carries one edge, the line
// digraph when it carries two interlinks (the documents' complete bidirectional graphs).
// Every frame is a pure function of the scrub position, so the timeline can be dragged:
//   (a) edges contract into nodes                     |V(L)| = |E|
//   (b) each vertex unfolds into a clique: every wedge x–v–y straightens into a new link,
//       Σ_v C(deg v, 2) of them (Σ_v deg⁻·deg⁺ with two interlinks)
//   (c) the new graph relaxes into an illustrative force-directed layout.
// Past 480 nodes / 6,000 links the drawing turns into a cloud; the counts stay exact.
// Secondary: the order ladder of C2P p. 6 — select a node to unfold its brackets.

import { createStage } from '../core/stage.js';
import { clamp, lerp, damp, TAU, bindSeg, paintRange, tip, $, $$, isTouch } from '../core/utils.js';
import { seen } from './_offscreen.js';

const NMIN = 2, NMAX = 7, SMAX = 4, ROWS = 6;
const CAP_V = 480, CAP_E = 6000, CLOUD = 1400, NB = 20, BEND = 0.16;
const ORDINAL = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
const NAMES = ['data nodes', 'interlinks', 'interinterlinks', 'inter<sup>3</sup>links', 'inter<sup>4</sup>links', 'inter<sup>5</sup>links'];
const PLAIN = ['data nodes', 'interlinks', 'interinterlinks', 'inter3links', 'inter4links', 'inter5links'];
const ORGB = [[195, 255, 74], [77, 243, 255], [140, 107, 255], [255, 79, 216], [255, 181, 71], [255, 93, 108]];
const WHEEL = [[195, 255, 74], [77, 243, 255], [140, 107, 255], [255, 79, 216], [255, 181, 71]];
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const RUNG = ['observation', 'interlink', 'interinterlink', 'inter3link', 'deeper interlink'];

const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const backOut = (t) => (t <= 0 ? 0 : 1 + 2.9 * (t - 1) ** 3 + 1.9 * (t - 1) ** 2);
const fract = (v) => v - Math.floor(v);
const hash = (i) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const fmtN = (v) => Math.round(v).toLocaleString('en-US');
const sub = (n) => `K<sub>${n}</sub>`;
function wheel(t) {
  t = fract(t) * WHEEL.length;
  const i = Math.floor(t), f = t - i, a = WHEEL[i], b = WHEEL[(i + 1) % WHEEL.length];
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f));
}

// ------------------------------------------------------------------ exact counts
/** Rows s = 0…ROWS-1 of the iterated swap of K_n: nodes V, links E, degree d (in = out with two interlinks). */
export function counts(n, dir) {
  const rows = [];
  let V = n, d = n - 1;
  for (let s = 0; s < ROWS; s++) {
    if (V <= 0) { V = 0; d = 0; }
    if (dir) d = V ? n - 1 : 0;
    const E = dir ? V * d : (V * d) / 2;
    const pairs = dir ? V * (V - 1) : (V * (V - 1)) / 2;
    rows.push({ s, V, E, d, complete: V > 0 && E === pairs, density: pairs ? E / pairs : 0 });
    V = E;
    if (!dir) d = 2 * d - 2;
  }
  return rows;
}

// ------------------------------------------------------------------ graphs
function complete(n, dir) {
  const x = new Float32Array(n), y = new Float32Array(n);
  const a0 = -Math.PI / 2 + (n % 2 ? 0 : Math.PI / n);
  for (let i = 0; i < n; i++) { x[i] = Math.cos(a0 + (i * TAU) / n); y[i] = Math.sin(a0 + (i * TAU) / n); }
  const ea = [], eb = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (dir ? i !== j : i < j) { ea.push(i); eb.push(j); }
  return finish({ s: 0, V: n, E: ea.length, ea: Int32Array.from(ea), eb: Int32Array.from(eb), ep: new Int32Array(ea.length).fill(-1), x, y }, null);
}

/** Midpoint of edge e of A (apex of its curve with two interlinks), in A's coordinates. */
function apex(A, e, dir, out) {
  const a = A.ea[e], b = A.eb[e];
  out[0] = (A.x[a] + A.x[b]) / 2; out[1] = (A.y[a] + A.y[b]) / 2;
  if (dir) { out[0] -= (A.y[b] - A.y[a]) * BEND * 0.5; out[1] += (A.x[b] - A.x[a]) * BEND * 0.5; }
  return out;
}

/** The vertex–edge swap: one node per edge of A, one link per wedge (pair of edges meeting at a vertex). */
function swapStage(A, dir) {
  const s = A.s + 1, V = A.E, nA = A.V;
  const din = new Int32Array(nA), dout = new Int32Array(nA);
  for (let e = 0; e < A.E; e++) { dout[A.ea[e]]++; din[A.eb[e]]++; }
  let E = 0;
  for (let v = 0; v < nA; v++) {
    const d = din[v] + dout[v];
    E += dir ? din[v] * dout[v] : (d * (d - 1)) / 2;
  }
  if (V === 0) return { s, V: 0, E: 0, empty: true };
  if (V > CAP_V || E > CAP_E) return cloudStage(s, V, E, A, dir);
  // incidence lists: undirected → all edges at v; directed → in-arcs and out-arcs of v
  const st = new Int32Array(nA + 1), so = new Int32Array(nA + 1);
  for (let v = 0; v < nA; v++) { st[v + 1] = st[v] + (dir ? din[v] : din[v] + dout[v]); so[v + 1] = so[v] + dout[v]; }
  const li = new Int32Array(st[nA]), lo = new Int32Array(so[nA]), fi = st.slice(0, nA), fo = so.slice(0, nA);
  for (let e = 0; e < A.E; e++) {
    const a = A.ea[e], b = A.eb[e];
    if (dir) { li[fi[b]++] = e; lo[fo[a]++] = e; } else { li[fi[a]++] = e; li[fi[b]++] = e; }
  }
  const ea = new Int32Array(E), eb = new Int32Array(E), ep = new Int32Array(E);
  let k = 0;
  for (let v = 0; v < nA; v++) {
    if (dir) {
      for (let p = st[v]; p < st[v + 1]; p++) for (let q = so[v]; q < so[v + 1]; q++) { ea[k] = li[p]; eb[k] = lo[q]; ep[k++] = v; }
    } else {
      for (let p = st[v]; p < st[v + 1]; p++) for (let q = p + 1; q < st[v + 1]; q++) { ea[k] = li[p]; eb[k] = li[q]; ep[k++] = v; }
    }
  }
  const bx = new Float32Array(V), by = new Float32Array(V), m = [0, 0];
  for (let e = 0; e < V; e++) { apex(A, e, dir, m); bx[e] = m[0]; by[e] = m[1]; }
  const B = { s, V, E, ea, eb, ep, bx, by };
  relax(B);
  return finish(B, A);
}

/** Illustrative Fruchterman–Reingold relaxation seeded at the birth positions, normalised to the unit disk. */
function relax(B) {
  const { V, E, ea, eb } = B;
  const x = (B.x = new Float32Array(V)), y = (B.y = new Float32Array(V));
  let m = 1e-6;
  for (let i = 0; i < V; i++) m = Math.max(m, Math.hypot(B.bx[i], B.by[i]));
  for (let i = 0; i < V; i++) { x[i] = B.bx[i] / m + (hash(2 * i + 1) - 0.5) * 0.03; y[i] = B.by[i] / m + (hash(2 * i + 2) - 0.5) * 0.03; }
  if (V === 1) { x[0] = 0; y[0] = 0; return; }
  const dx = new Float32Array(V), dy = new Float32Array(V);
  const k = 1.1 * Math.sqrt(Math.PI / V), k2 = k * k, grav = 0.6 * k * Math.sqrt(V);
  const iters = V < 40 ? 260 : V < 160 ? 170 : 95;
  let t = 0.12;
  const cool = Math.pow(0.004 / t, 1 / iters);
  for (let it = 0; it < iters; it++) {
    dx.fill(0); dy.fill(0);
    for (let i = 0; i < V; i++) {
      const xi = x[i], yi = y[i];
      let sx = 0, sy = 0;
      for (let j = i + 1; j < V; j++) {
        const ux = xi - x[j], uy = yi - y[j], f = k2 / (ux * ux + uy * uy + 1e-5);
        sx += ux * f; sy += uy * f; dx[j] -= ux * f; dy[j] -= uy * f;
      }
      dx[i] += sx; dy[i] += sy;
    }
    for (let e = 0; e < E; e++) {
      const a = ea[e], b = eb[e], ux = x[a] - x[b], uy = y[a] - y[b], f = Math.sqrt(ux * ux + uy * uy) / k;
      dx[a] -= ux * f; dy[a] -= uy * f; dx[b] += ux * f; dy[b] += uy * f;
    }
    for (let i = 0; i < V; i++) {
      const gx = dx[i] - x[i] * grav, gy = dy[i] - y[i] * grav, L = Math.hypot(gx, gy) || 1, sc = Math.min(L, t) / L;
      x[i] += gx * sc; y[i] += gy * sc;
    }
    t *= cool;
  }
  let cx = 0, cy = 0, r = 1e-6;
  for (let i = 0; i < V; i++) { cx += x[i] / V; cy += y[i] / V; }
  for (let i = 0; i < V; i++) { x[i] -= cx; y[i] -= cy; r = Math.max(r, Math.hypot(x[i], y[i])); }
  for (let i = 0; i < V; i++) { x[i] /= r; y[i] /= r; }
}

/** Colour buckets (by the angle of the vertex an edge was born at), drawing order, ranks. */
function finish(B, A) {
  const bk = new Int32Array(B.E), bs = new Int32Array(NB + 1);
  for (let e = 0; e < B.E; e++) {
    const v = B.ep[e];
    bk[e] = v < 0 || !A ? 0 : Math.floor(fract(Math.atan2(A.y[v], A.x[v]) / TAU + 0.25) * NB) % NB;
    bs[bk[e] + 1]++;
  }
  for (let b = 0; b < NB; b++) bs[b + 1] += bs[b];
  const ord = new Int32Array(B.E), fill = bs.slice(0, NB);
  for (let e = 0; e < B.E; e++) ord[fill[bk[e]]++] = e;
  B.ord = ord; B.bs = bs;
  // stagger rank of each vertex (by angle) for the clique unfolding of the next swap
  const ang = Array.from({ length: B.V }, (_, i) => [fract(Math.atan2(B.y[i], B.x[i]) / TAU + 0.25), i]).sort((p, q) => p[0] - q[0]);
  B.rank = new Float32Array(B.V);
  ang.forEach(([, i], r) => { B.rank[i] = r / Math.max(1, B.V); });
  return B;
}

/** Too large to draw: N ≤ CLOUD particles seeded at the parent edges (or parent particles), bound for a golden spiral. */
function cloudStage(s, V, E, A, dir) {
  const N = Math.min(V, CLOUD), px = new Float32Array(N), py = new Float32Array(N), bx = new Float32Array(N), by = new Float32Array(N);
  for (let i = 0; i < N; i++) { const r = Math.sqrt((i + 0.5) / N), a = i * GOLDEN; px[i] = r * Math.cos(a); py[i] = r * Math.sin(a); }
  const births = [], m = [0, 0];
  for (let j = 0; j < N; j++) {
    if (A && A.cloud) births.push([A.px[j % A.N], A.py[j % A.N]]);
    else if (A && A.E) { apex(A, Math.floor((j * A.E) / N), dir, m); births.push([m[0], m[1]]); } else births.push([0, 0]);
  }
  const byAng = (p) => Math.atan2(p[1], p[0]);
  const bi = births.map((p, i) => [byAng(p), i]).sort((p, q) => p[0] - q[0]);
  const ti = Array.from({ length: N }, (_, i) => [Math.atan2(py[i], px[i]), i]).sort((p, q) => p[0] - q[0]);
  for (let k = 0; k < N; k++) { const p = births[bi[k][1]]; bx[ti[k][1]] = p[0]; by[ti[k][1]] = p[1]; }
  const h = new Float32Array(N);
  for (let i = 0; i < N; i++) h[i] = hash(i);
  return { s, V, E, cloud: true, N, px, py, bx, by, h };
}

function sprite(c) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.13, rgb(c, 1));
  gr.addColorStop(0.32, rgb(c, 0.42));
  gr.addColorStop(0.62, rgb(c, 0.09));
  gr.addColorStop(1, rgb(c, 0));
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return cv;
}

// =====================================================================================
export default function init(section, site = {}) {
  const reduced = !!site.reduced;
  const gsap = site.gsap || window.gsap;
  const ST = site.ScrollTrigger || window.ScrollTrigger;
  const touch = isTouch();
  const q = (sel) => $(sel, section);
  const o = (k) => q(`[data-o="${k}"]`);

  const stageEl = q('.od-stage');
  const canvas = q('.od-stage canvas');
  if (!stageEl || !canvas) return {};

  const SPR = ORGB.map(sprite), SPR_W = sprite([238, 241, 250]);
  const BCOL = Array.from({ length: NB }, (_, b) => rgb(wheel((b + 0.5) / NB)));
  const SX = new Float32Array(CLOUD), SY = new Float32Array(CLOUD), TX = new Float32Array(CAP_V), TY = new Float32Array(CAP_V);

  const S = {
    n: 5, dir: false, pos: 0, tw: null, drag: false, hover: -1, boot: reduced ? 1 : 0, booted: reduced, form: 1,
    rot: 0, rotT: 0, frame: '', shown: -1, cx: 0, cy: 0, R: 1, cs: 1, sn: 0, w: 1, h: 1, gen: 0, silent: false, tipT: 0,
    touched: false, autoT: 0, autoDone: reduced, autoRun: false, ms: 0, lb: 0,
  };
  let stages = [], rows = counts(S.n, S.dir);
  const timers = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };

  // ---------------------------------------------------------------- DOM
  const hud = Object.fromEntries($$('[data-hud]', stageEl).map((n) => [n.dataset.hud, n]));
  const hudCache = {};
  const setHud = (k, v) => { if (hud[k] && hudCache[k] !== v) { hudCache[k] = v; hud[k].textContent = v; } };
  const scrub = q('#od-scrub'), ticks = $$('[data-od-ticks] button', section);
  const swapBtn = q('[data-act="swap"]'), backBtn = q('[data-act="back"]'), resetBtn = q('[data-act="reset"]');
  const tbody = o('rows'), plotSvg = q('.od-plot__svg'), capEl = o('cap'), liveEl = o('live');
  const statusEl = o('status'), statusTxt = o('status-text');
  const overTop = [q('.od-stage__label'), q('.od-stage__hint'), statusEl].filter(Boolean), hudEl = q('.od-hud');
  const fLines = $$('[data-read]', q('.od-formula') || section);

  function getStage(s) {
    if (stages[s] !== undefined) return stages[s];
    let B;
    if (s === 0) B = complete(S.n, S.dir);
    else {
      const A = getStage(s - 1);
      if (A.empty || (!A.cloud && A.E === 0)) B = { s, V: 0, E: 0, empty: true };
      else if (A.cloud) B = cloudStage(s, rows[s].V, rows[s].E, A, S.dir);
      else B = swapStage(A, S.dir);
    }
    stages[s] = B;
    return B;
  }
  function prebuild() {
    const s = Math.min(SMAX, Math.round(S.pos) + 1), gen = S.gen;
    if (stages[s] === undefined) later(() => { if (gen === S.gen) getStage(s); }, 90);
  }

  // ---------------------------------------------------------------- canvas
  // (declared before createStage, which lays the graph out at once)
  const RING = 27, GAP = 6; // node labels sit about 27 px outside the node centres
  const stage = createStage(stageEl, { canvas, draw, onPointer, onResize, maxDpr: 1.75 });
  document.fonts?.ready.then(() => layout()); // the overlays' heights can change once the web fonts are in
  function onResize(st) {
    S.w = st.w; S.h = st.h;
    layout();
  }
  // The graph and its node labels fit in the band between the overlays: the label, the hint and the status
  // chip above (the chip measured with its longest text, so the graph does not move when the text changes),
  // the HUD below. Layout boxes (offset*), so a reveal transform on the stage does not skew the measure.
  function layout() {
    const small = S.w < 640;
    let top = 0;
    let keep = null;
    if (statusTxt) { keep = statusTxt.innerHTML; statusTxt.textContent = 'Holds · two interlinks swap into two'; }
    for (const el of overTop) if (el.offsetParent) top = Math.max(top, el.offsetTop + el.offsetHeight);
    if (statusTxt) statusTxt.innerHTML = keep;
    let bot = S.h;
    if (hudEl && hudEl.offsetParent) bot = hudEl.offsetTop + (parseFloat(getComputedStyle(hudEl).paddingTop) || 0);
    if (!(bot > top + 120)) { top = 0; bot = S.h; } // overlays not laid out yet: use the whole frame
    const free = bot - top - 2 * GAP;
    S.cx = S.w / 2; S.cy = top + GAP + free / 2;
    S.R = Math.max(40, Math.min(S.w * (small ? 0.4 : 0.36), free / 2 - RING));
  }
  const px = (x, y) => S.cx + (x * S.cs - y * S.sn) * S.R;
  const py = (x, y) => S.cy + (x * S.sn + y * S.cs) * S.R;
  const nodeR = (V) => clamp(8.5 * Math.pow(6 / Math.max(V, 1), 0.38), 1.7, 8.5) * clamp(S.R / 250, 0.7, 1.15);
  const edgeA = (E) => clamp(3.2 / Math.sqrt(E + 4), 0.07, 0.7);
  const lineW = (E) => (E < 60 ? 1.4 : E < 400 ? 1.05 : E < 2000 ? 0.8 : 0.6);

  function draw(g, t, dt) {
    const t0 = performance.now();
    step(dt);
    const sI = Math.min(SMAX, Math.floor(S.pos + 1e-4)), u = S.pos - sI;
    const A = getStage(sI), still = u < 1e-3 || sI >= SMAX;
    // a settled stage held entirely in the cached layer, with nothing live on top, is left as drawn
    const key = still && quiet(A) ? `${S.gen}|${A.s}|${S.rot}|${S.hover}|${canvas.width}x${canvas.height}` : '';
    if (key && key === S.frame) { syncLive(); return; }
    g.clearRect(0, 0, S.w, S.h);
    if (still) drawStatic(g, A, t);
    else drawMorph(g, A, getStage(sI + 1), u, t);
    S.frame = key && S.rot === layerRot(A) ? key : '';
    syncLive();
    S.ms += (performance.now() - t0 - S.ms) * 0.1; // draw cost, read by automated checks
  }
  const quiet = (A) => !reduced && !A.empty && !A.cloud && A.V > LIVE_V && A.E > PULSE_E && S.boot >= 1 && S.form >= 1;

  function step(dt) {
    if (S.tw) {
      S.tw.t += dt;
      const p = clamp(S.tw.t / S.tw.dur);
      S.pos = lerp(S.tw.from, S.tw.to, 0.5 - 0.5 * Math.cos(Math.PI * p));
      if (p >= 1) { S.pos = S.tw.to; S.tw = null; settle(); }
    }
    if (S.booted && S.boot < 1) S.boot = Math.min(1, S.boot + dt / 1.7);
    // intro: once K_n has formed, show one swap by itself (every link becomes a node), then hand over
    if (!S.autoDone && S.boot >= 1) {
      S.autoT += dt;
      if (S.touched || S.tw || S.pos > 1e-3) S.autoDone = true;
      else if (S.autoT > 1.1) { S.autoDone = true; S.autoRun = true; goTo(1, 0.7); }
    }
    if (S.form < 1) S.form = Math.min(1, S.form + dt / 0.7);
    // the scroll-linked tilt eases in and snaps once it is close, so a settled stage stops changing
    if (reduced) S.rot = 0;
    else { S.rot = damp(S.rot, S.rotT, 3, dt); if (Math.abs(S.rot - S.rotT) < 4e-4) S.rot = S.rotT; }
    S.cs = Math.cos(S.rot); S.sn = Math.sin(S.rot);
  }

  // ------------------------------------------------------------- static layer
  // A settled stage from CACHE_E links up is rendered once into an offscreen layer — its links, the
  // nodes of graphs above LIVE_V nodes, or the whole particle cloud — and blitted under the live parts
  // (pulses, breathing nodes, labels, hover, sparkles). While the scroll-linked tilt moves, the layer
  // is turned as a bitmap; it is rendered again once the tilt settles. Two slots: the two ends of a swap.
  const LIVE_V = 150, PULSE_E = 1500, CACHE_E = 60, MORPH_E = 1000;
  const LX = new Float32Array(CAP_V), LY = new Float32Array(CAP_V);
  const layers = [{ cv: null, key: '', rot: 0, used: 0 }, { cv: null, key: '', rot: 0, used: 0 }];
  let layerUse = 0, cur = null;
  const layerKey = (A) => `${S.gen}|${A.s}|${canvas.width}x${canvas.height}`;
  const layerRot = (A) => { const k = layerKey(A), L = layers.find((l) => l.key === k); return L ? L.rot : NaN; };
  function ensureLayer(A) {
    if (A.empty || (!A.cloud && A.E < CACHE_E)) return null;
    const key = layerKey(A);
    let L = layers.find((l) => l.key === key);
    if (L && (L.rot === S.rot || S.rot !== S.rotT)) { L.used = ++layerUse; cur = L; return L; } // a stale tilt is turned until it settles
    if (!L) L = layers[0].used <= layers[1].used ? layers[0] : layers[1];
    if (!L.cv) L.cv = document.createElement('canvas');
    const cv = L.cv;
    if (cv.width !== canvas.width || cv.height !== canvas.height) { cv.width = canvas.width; cv.height = canvas.height; }
    const c = cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(stage.dpr, 0, 0, stage.dpr, 0, 0); c.globalAlpha = 1;
    if (A.cloud) { cloudHaze(c, A, 1); cloudDots(c, A, 1, 1, 0, 1, false); }
    else {
      for (let i = 0; i < A.V; i++) { LX[i] = px(A.x[i], A.y[i]); LY[i] = py(A.x[i], A.y[i]); }
      strokeEdges(c, A, LX, LY, edgeA(A.E), 0, null);
      if (A.V > LIVE_V) {
        const R = nodeR(A.V) * 3.1, spr = SPR[Math.min(5, A.s)];
        c.globalAlpha = 1;
        for (let i = 0; i < A.V; i++) c.drawImage(spr, LX[i] - R, LY[i] - R, 2 * R, 2 * R);
      }
    }
    L.key = key; L.rot = S.rot; L.used = ++layerUse; cur = L; S.lb++;
    return L;
  }
  function blitLayer(g, alpha) {
    if (!cur || alpha <= 0.002) return;
    g.globalAlpha = Math.min(1, alpha);
    const d = S.rot - cur.rot;
    if (d === 0) g.drawImage(cur.cv, 0, 0, S.w, S.h);
    else {
      g.save(); g.translate(S.cx, S.cy); g.rotate(d); g.translate(-S.cx, -S.cy);
      g.drawImage(cur.cv, 0, 0, S.w, S.h);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------- static stage
  function drawStatic(g, A, t) {
    if (A.empty) { drawEmpty(g, 1); return; }
    if (A.cloud) {
      if (ensureLayer(A)) blitLayer(g, 1);
      if (!reduced) sparkles(g, A, t);
      return;
    }
    const f = sstep(0, 1, S.form), boot = A.s === 0 ? S.boot : 1, sc = 0.86 + 0.14 * f;
    for (let i = 0; i < A.V; i++) {
      const bi = boot >= 1 ? 1 : backOut(clamp(boot * 1.7 - i * 0.09));
      SX[i] = px(A.x[i] * sc * bi, A.y[i] * sc * bi); SY[i] = py(A.x[i] * sc * bi, A.y[i] * sc * bi);
    }
    const dim = S.hover >= 0 ? 0.45 : 1;
    const cached = boot >= 1 && S.form >= 1 && !!ensureLayer(A);
    if (cached) blitLayer(g, dim);
    else {
      g.globalAlpha = f;
      const grow = boot >= 1 ? null : (e) => clamp(boot * 1.9 - 0.55 - (e * 0.5) / A.E);
      strokeEdges(g, A, SX, SY, edgeA(A.E) * dim, 0, grow);
    }
    if (S.hover >= 0 && S.hover < A.V) hoverEdges(g, A, S.hover);
    if (!reduced && boot >= 1 && A.E <= PULSE_E) pulses(g, A, t);
    const r = nodeR(A.V), spr = SPR[Math.min(5, A.s)];
    g.globalAlpha = f;
    if (!cached || A.V <= LIVE_V) {
      for (let i = 0; i < A.V; i++) {
        const bi = boot >= 1 ? 1 : backOut(clamp(boot * 1.7 - i * 0.09));
        const br = reduced ? 1 : 1 + 0.07 * Math.sin(t * 1.7 + i * 1.3);
        const R = r * 3.1 * br * bi * (i === S.hover ? 1.6 : 1);
        if (R > 0.2) g.drawImage(i === S.hover ? SPR_W : spr, SX[i] - R, SY[i] - R, 2 * R, 2 * R);
      }
    } else if (S.hover >= 0 && S.hover < A.V) {
      const R = r * 3.1 * 1.6;
      g.drawImage(SPR_W, SX[S.hover] - R, SY[S.hover] - R, 2 * R, 2 * R);
    }
    labels(g, A, r);
    g.globalAlpha = 1;
  }

  /** Stroke A's edges (ends at X, Y) by colour bucket; contraction a pulls both ends toward the edge's midpoint/apex. */
  function strokeEdges(g, A, X, Y, alpha, a, grow, stride = 1) {
    if (!A.E) return;
    g.globalCompositeOperation = 'lighter';
    g.lineWidth = lineW(A.E) * (1 + a * 0.8);
    g.globalAlpha *= clamp(alpha);
    const base = g.globalAlpha;
    for (let b = 0; b < NB; b++) {
      if (A.bs[b] === A.bs[b + 1]) continue;
      g.strokeStyle = A.s === 0 ? rgb(ORGB[0]) : BCOL[b];
      g.beginPath();
      for (let k = A.bs[b]; k < A.bs[b + 1]; k += stride) {
        const e = A.ord[k], ia = A.ea[e], ib = A.eb[e];
        let x1 = X[ia], y1 = Y[ia], x2 = X[ib], y2 = Y[ib];
        if (grow) { const gr = grow(e); if (gr <= 0) continue; x2 = lerp(x1, x2, gr); y2 = lerp(y1, y2, gr); }
        if (S.dir) {
          const cx = (x1 + x2) / 2 - (y2 - y1) * BEND, cy = (y1 + y2) / 2 + (x2 - x1) * BEND;
          if (a > 0) { subCurve(g, x1, y1, cx, cy, x2, y2, a / 2, 1 - a / 2); continue; }
          g.moveTo(x1, y1); g.quadraticCurveTo(cx, cy, x2, y2);
        } else {
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          g.moveTo(lerp(x1, mx, a), lerp(y1, my, a)); g.lineTo(lerp(x2, mx, a), lerp(y2, my, a));
        }
      }
      g.stroke();
    }
    if (S.dir && A.E <= 160 && a === 0 && !grow) arrows(g, A, X, Y, base);
    g.globalCompositeOperation = 'source-over';
  }
  function subCurve(g, x1, y1, cx, cy, x2, y2, t0, t1) {
    const P = (t) => { const u = 1 - t; return [u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2]; };
    const D = (t) => [2 * (1 - t) * (cx - x1) + 2 * t * (x2 - cx), 2 * (1 - t) * (cy - y1) + 2 * t * (y2 - cy)];
    const p0 = P(t0), p1 = P(t1), d0 = D(t0), h = (t1 - t0) / 2;
    g.moveTo(p0[0], p0[1]); g.quadraticCurveTo(p0[0] + d0[0] * h, p0[1] + d0[1] * h, p1[0], p1[1]);
  }
  function arrows(g, A, X, Y, alpha) {
    g.globalAlpha = Math.min(1, alpha * 1.6);
    g.strokeStyle = A.s === 0 ? rgb(ORGB[0]) : 'rgba(238,241,250,0.8)';
    g.lineWidth = 1.1;
    g.beginPath();
    for (let e = 0; e < A.E; e++) {
      const x1 = X[A.ea[e]], y1 = Y[A.ea[e]], x2 = X[A.eb[e]], y2 = Y[A.eb[e]];
      const cx = (x1 + x2) / 2 - (y2 - y1) * BEND, cy = (y1 + y2) / 2 + (x2 - x1) * BEND, t = 0.8, u = 0.2;
      const hx = u * u * x1 + 2 * u * t * cx + t * t * x2, hy = u * u * y1 + 2 * u * t * cy + t * t * y2;
      const ang = Math.atan2(2 * u * (cx - x1) + 2 * t * (x2 - cx), 2 * u * (cy - y1) + 2 * t * (y2 - cy));
      const ax = Math.sin(ang), ay = Math.cos(ang), s = 5;
      g.moveTo(hx - s * (ax * 0.9 - ay * 0.5), hy - s * (ay * 0.9 + ax * 0.5)); g.lineTo(hx, hy);
      g.lineTo(hx - s * (ax * 0.9 + ay * 0.5), hy - s * (ay * 0.9 - ax * 0.5));
    }
    g.stroke();
  }
  function hoverEdges(g, A, i) {
    const adj = adjacency(A);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.95; g.lineWidth = 1.6; g.strokeStyle = 'rgba(232,255,170,0.95)';
    g.beginPath();
    for (let k = adj.st[i]; k < adj.st[i + 1]; k++) {
      const e = adj.li[k], x1 = SX[A.ea[e]], y1 = SY[A.ea[e]], x2 = SX[A.eb[e]], y2 = SY[A.eb[e]];
      g.moveTo(x1, y1);
      if (S.dir) g.quadraticCurveTo((x1 + x2) / 2 - (y2 - y1) * BEND, (y1 + y2) / 2 + (x2 - x1) * BEND, x2, y2); else g.lineTo(x2, y2);
    }
    g.stroke();
    g.globalCompositeOperation = 'source-over';
  }
  function adjacency(A) {
    if (A.adj) return A.adj;
    const st = new Int32Array(A.V + 1), li = new Int32Array(2 * A.E);
    for (let e = 0; e < A.E; e++) { st[A.ea[e] + 1]++; st[A.eb[e] + 1]++; }
    for (let i = 0; i < A.V; i++) st[i + 1] += st[i];
    const f = st.slice(0, A.V);
    for (let e = 0; e < A.E; e++) { li[f[A.ea[e]]++] = e; li[f[A.eb[e]]++] = e; }
    return (A.adj = { st, li });
  }
  function pulses(g, A, t) {
    const NP = Math.min(64, Math.ceil(A.E / 2)), r = nodeR(A.V) * 1.5 + 2;
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < NP; k++) {
      const e = (k * 7919 + A.s * 131) % A.E;
      let p = fract(t * (0.14 + 0.12 * hash(k + 7)) + hash(k + 3));
      if (!S.dir && k & 1) p = 1 - p;
      const x1 = SX[A.ea[e]], y1 = SY[A.ea[e]], x2 = SX[A.eb[e]], y2 = SY[A.eb[e]];
      let x = lerp(x1, x2, p), y = lerp(y1, y2, p);
      if (S.dir) {
        const cx = (x1 + x2) / 2 - (y2 - y1) * BEND, cy = (y1 + y2) / 2 + (x2 - x1) * BEND, u = 1 - p;
        x = u * u * x1 + 2 * u * p * cx + p * p * x2; y = u * u * y1 + 2 * u * p * cy + p * p * y2;
      }
      g.globalAlpha = Math.sin(Math.PI * p) * 0.85 * S.form;
      g.drawImage(SPR_W, x - r, y - r, 2 * r, 2 * r);
    }
    g.globalCompositeOperation = 'source-over';
  }
  function labels(g, A, r) {
    const small = A.V <= 15 && (A.s <= 1 || (S.dir && A.s === 2 && A.V <= 12));
    if (!small) return;
    g.font = `500 11px "JetBrains Mono", monospace`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < A.V; i++) {
      const dx = SX[i] - S.cx, dy = SY[i] - S.cy, L = Math.hypot(dx, dy) || 1, off = r + (A.s ? 13 : 15);
      g.fillStyle = i === S.hover ? '#fff' : A.s ? 'rgba(185,192,214,0.85)' : 'rgba(238,241,250,0.95)';
      g.fillText(shortLabel(A.s, i), SX[i] + (dx / L) * off, SY[i] + (dy / L) * off);
    }
  }

  // ------------------------------------------------------------- the swap
  // Heavy swaps draw at most MORPH_E links per frame (alpha-compensated); at either end the live
  // drawing cross-fades with the cached layer of the settled stage, so nothing pops.
  function drawMorph(g, A, B, u, t) {
    const a = sstep(0, 0.42, u), b = sstep(0.26, 0.76, u), c = sstep(0.56, 1, u);
    if (A.empty) { drawEmpty(g, 1); return; }
    if (A.cloud) { cloudMorph(g, B, 1, c, t, sstep(0.1, 0.9, b)); return; }
    for (let i = 0; i < A.V; i++) { SX[i] = px(A.x[i], A.y[i]); SY[i] = py(A.x[i], A.y[i]); }
    // (a) every edge contracts into its midpoint — the birth place of a node
    const sa = Math.max(1, Math.ceil(A.E / MORPH_E)), k0 = sa > 1 ? 1 - sstep(0, 0.12, u) : 0;
    if (k0 > 0 && ensureLayer(A)) blitLayer(g, k0);
    g.globalAlpha = 1 - k0;
    strokeEdges(g, A, SX, SY, (edgeA(A.E) * (1 - 0.85 * a) + 0.3 * Math.sin(Math.PI * a) * (1 - c)) * Math.sqrt(sa), a, null, sa);
    // (b) every vertex dissolves into the clique of its edges
    const rA = nodeR(A.V), cachedA = k0 > 0 && A.V > LIVE_V;
    for (let i = 0; i < A.V; i++) {
      const fade = (1 - sstep(A.rank[i] * 0.45, A.rank[i] * 0.45 + 0.5, b)) * (cachedA ? 1 - k0 : 1);
      if (fade <= 0.01) continue;
      g.globalAlpha = fade;
      const R = rA * 3.1 * (1 + 0.5 * (1 - fade));
      g.drawImage(SPR[Math.min(5, A.s)], SX[i] - R, SY[i] - R, 2 * R, 2 * R);
    }
    g.globalAlpha = 1;
    if (B.empty) { drawEmpty(g, c); return; }
    if (B.cloud) { cloudMorph(g, B, a, c, t, b); return; }
    const pop = backOut(a), rB = nodeR(B.V);
    for (let i = 0; i < B.V; i++) {
      const x = lerp(B.bx[i], B.x[i], c), y = lerp(B.by[i], B.y[i], c);
      TX[i] = px(x, y); TY[i] = py(x, y);
    }
    // the final layout takes over from the live drawing over the last stretch of the relaxation
    const sb = Math.max(1, Math.ceil(B.E / MORPH_E)), k1 = sb > 1 ? sstep(0.8, 1, c) : 0;
    if (B.E && k1 < 1) {
      g.globalCompositeOperation = 'lighter';
      g.lineWidth = lineW(B.E);
      g.globalAlpha = edgeA(B.E) * sstep(0, 0.3, b) * Math.sqrt(sb) * (1 - k1);
      for (let k = 0; k < NB; k++) {
        if (B.bs[k] === B.bs[k + 1]) continue;
        g.strokeStyle = BCOL[k];
        g.beginPath();
        for (let j = B.bs[k]; j < B.bs[k + 1]; j += sb) {
          const e = B.ord[j], v = B.ep[e], x1 = TX[B.ea[e]], y1 = TY[B.ea[e]], x2 = TX[B.eb[e]], y2 = TY[B.eb[e]];
          const bb = sstep(A.rank[v] * 0.45, A.rank[v] * 0.45 + 0.55, b);
          let fx = (x1 + x2) / 2, fy = (y1 + y2) / 2;
          if (S.dir) { fx -= (y2 - y1) * BEND; fy += (x2 - x1) * BEND; }
          g.moveTo(x1, y1); g.quadraticCurveTo(lerp(SX[v], fx, bb), lerp(SY[v], fy, bb), x2, y2);
        }
        g.stroke();
      }
      g.globalCompositeOperation = 'source-over';
    }
    if (k1 > 0 && ensureLayer(B)) blitLayer(g, k1);
    const nodeA = k1 > 0 && B.V > LIVE_V ? 1 - k1 : 1;
    g.globalAlpha = nodeA;
    for (let i = 0; i < B.V && nodeA > 0.01; i++) {
      const R = rB * 3.1 * pop * (1 + 0.6 * Math.sin(Math.PI * a));
      if (R > 0.2) g.drawImage(SPR[Math.min(5, B.s)], TX[i] - R, TY[i] - R, 2 * R, 2 * R);
    }
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------- the cloud
  const cloudR = (C) => clamp(2.6 * Math.sqrt(600 / C.N), 1.4, 3.4) * clamp(S.R / 250, 0.75, 1.1);
  function cloudHaze(g, C, haze) {
    if (haze <= 0.01) return;
    const col = ORGB[Math.min(5, C.s)];
    const hz = g.createRadialGradient(S.cx, S.cy, 0, S.cx, S.cy, S.R * 1.15);
    hz.addColorStop(0, rgb(col, 0.16 * haze)); hz.addColorStop(0.6, rgb(col, 0.06 * haze)); hz.addColorStop(1, rgb(col, 0));
    g.globalAlpha = 1; g.fillStyle = hz;
    g.beginPath(); g.arc(S.cx, S.cy, S.R * 1.15, 0, TAU); g.fill();
  }
  /** Cloud particles on their way from birth (c = 0) to the spiral (c = 1); live ones twinkle. */
  function cloudDots(g, C, alpha, c, t, stride, live) {
    g.globalCompositeOperation = 'lighter';
    const R = cloudR(C) * 2.4 * (0.7 + 0.3 * alpha), spr = SPR[Math.min(5, C.s)], comp = Math.sqrt(stride);
    for (let i = 0; i < C.N; i += stride) {
      const x = lerp(C.bx[i], C.px[i], c), y = lerp(C.by[i], C.py[i], c);
      const tw = reduced ? 0.8 : !live ? 0.55 : 0.55 + 0.45 * Math.sin(t * 1.4 + C.h[i] * TAU);
      g.globalAlpha = Math.min(1, alpha * tw * comp);
      g.drawImage(spr, px(x, y) - R, py(x, y) - R, 2 * R, 2 * R);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }
  /** A settled cloud: the cached layer, with a travelling glitter of brighter particles. */
  function sparkles(g, C, t) {
    g.globalCompositeOperation = 'lighter';
    const R = cloudR(C) * 2.4 * 1.25, spr = SPR[Math.min(5, C.s)];
    for (let i = 0; i < C.N; i++) {
      const ph = fract(t * 0.22 + C.h[i]);
      if (ph > 0.16) continue;
      g.globalAlpha = Math.sin((Math.PI * ph) / 0.16) * 0.75;
      g.drawImage(spr, px(C.px[i], C.py[i]) - R, py(C.px[i], C.py[i]) - R, 2 * R, 2 * R);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }
  function cloudMorph(g, C, alpha, c, t, haze) {
    const k = sstep(0.8, 1, c);
    if (k < 1) { cloudHaze(g, C, haze * (1 - k)); cloudDots(g, C, alpha * (1 - k), c, t, C.N > 700 ? 2 : 1, true); }
    if (k > 0 && ensureLayer(C)) blitLayer(g, k);
  }
  function drawEmpty(g, alpha) {
    if (alpha <= 0.01) return;
    g.globalAlpha = alpha;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `300 ${Math.round(S.R * 0.62)}px "Noto Sans Math", "Unbounded", sans-serif`;
    g.strokeStyle = rgb(ORGB[0], 0.75); g.lineWidth = 1.2;
    g.strokeText('∅', S.cx, S.cy);
    g.font = '500 11px "JetBrains Mono", monospace';
    g.fillStyle = 'rgba(185,192,214,0.8)';
    g.fillText('NOTHING LEFT TO SWAP', S.cx, S.cy + S.R * 0.5);
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------- labels & tooltips
  function walk(s, i) {
    if (s === 0) return [i];
    const P = getStage(s - 1), w = walk(s - 1, P.ea[i]);
    return w.concat(walk(s - 1, P.eb[i]).slice(-1));
  }
  function nest(s, i, inner) {
    if (s === 0) return inner ? `${i + 1}` : `D${i + 1}`;
    const P = getStage(s - 1), sep = inner ? '↔' : ' ↔ ';
    return `[${nest(s - 1, P.ea[i], true)}${sep}${nest(s - 1, P.eb[i], true)}]`;
  }
  function shortLabel(s, i) {
    if (s === 0) return `D${i + 1}`;
    if (S.dir) return walk(s, i).map((k) => k + 1).join('→');
    const P = getStage(0);
    return `${P.ea[i] + 1}–${P.eb[i] + 1}`;
  }
  function tipHtml(A, i) {
    const name = A.s === 0 ? `D${i + 1}` : S.dir ? walk(A.s, i).map((k) => `D${k + 1}`).join(' → ') : nest(A.s, i, false);
    const adj = adjacency(A), deg = adj.st[i + 1] - adj.st[i];
    let meta;
    if (A.s === 0) meta = `data node · joined to all ${A.V - 1} others`;
    else if (S.dir) meta = `a route of ${A.s} interlink${A.s > 1 ? 's' : ''} · in ${S.n - 1} · out ${S.n - 1}`;
    else {
      const P = getStage(A.s - 1), da = adjacency(P), d1 = da.st[P.ea[i] + 1] - da.st[P.ea[i]], d2 = da.st[P.eb[i] + 1] - da.st[P.eb[i]];
      meta = `${PLAIN[A.s].replace(/s$/, '')} · degree ${d1} + ${d2} − 2 = ${deg}`;
    }
    return `<b>${name}</b><br><span style="color:var(--ink-3)">${meta}</span>`;
  }
  function onPointer(type, p, e) {
    const sI = Math.round(S.pos), A = stages[sI];
    const still = !S.tw && Math.abs(S.pos - sI) < 1e-3 && A && !A.cloud && !A.empty && S.boot >= 1;
    if (type === 'leave' && e && e.pointerType === 'touch') return; // a tap ends with a leave: keep the tooltip until its timer
    if (type === 'leave' || !still) { if (S.hover !== -1) { S.hover = -1; tip.hide(); } return; }
    if (type !== 'move' && type !== 'down') return;
    let best = -1, bd = Math.max(14, nodeR(A.V) + 8) ** 2;
    for (let i = 0; i < A.V; i++) { const d = (SX[i] - p.x) ** 2 + (SY[i] - p.y) ** 2; if (d < bd) { bd = d; best = i; } }
    if (best !== S.hover) {
      S.hover = best;
      if (best < 0) tip.hide();
      else {
        const r = canvas.getBoundingClientRect(), k = r.width / (canvas.clientWidth || 1);
        tip.show(r.left + SX[best] * k, r.top + (SY[best] - nodeR(A.V) - 4) * k, tipHtml(A, best), 'top');
      }
      stage.invalidate();
    }
    if (touch && type === 'down' && best >= 0) { clearTimeout(S.tipT); S.tipT = setTimeout(() => { S.hover = -1; tip.hide(); stage.invalidate(); }, 2600); }
  }

  // ------------------------------------------------------------- tween & UI sync
  const current = () => (S.tw ? S.tw.to : Math.round(S.pos));
  function goTo(target, speed = 1) {
    target = clamp(Math.round(target), 0, SMAX);
    S.hover = -1; tip.hide();
    getStage(target);
    if (reduced || Math.abs(target - S.pos) < 1e-3) { S.tw = null; S.pos = target; settle(); stage.invalidate(); return; }
    const fwd = target > S.pos, dist = Math.abs(target - S.pos);
    S.tw = { from: S.pos, to: target, t: 0, dur: clamp((dist * (fwd ? 2.4 : 0.85)) / speed, 0.45, 7.5) };
    syncButtons();
  }
  function settle() {
    if (S.autoRun) { S.autoRun = false; if (swapBtn && !S.touched) { swapBtn.classList.add('is-invite'); later(() => swapBtn.classList.remove('is-invite'), 4200); } }
    const s = Math.round(S.pos);
    S.shown = s;
    syncButtons();
    const r = rows[s];
    const label = `Vertex–edge swap of K${S.n}, ${S.dir ? 'two interlinks per pair' : 'one edge per pair'}, interlink order ${s}: ${fmtN(r.V)} nodes and ${fmtN(r.E)} links${r.complete ? ', a complete graph' : ''}.`;
    canvas.setAttribute('aria-label', label);
    if (liveEl) liveEl.textContent = label;
    prebuild();
  }
  function syncButtons() {
    const cur = current(), r = rows[cur];
    if (swapBtn) {
      const dead = cur >= SMAX || r.V === 0;
      swapBtn.disabled = dead;
      const subEl = o('swap-sub');
      if (subEl) subEl.textContent = r.V === 0 ? 'nothing left' : cur >= SMAX ? 'last drawn order' : `order ${cur} → ${cur + 1}`;
    }
    if (backBtn) backBtn.disabled = cur <= 0;
    if (resetBtn) resetBtn.disabled = cur <= 0 && !S.tw;
  }

  let lastRound = -1, lastPos = -1;
  function syncLive() {
    const sI = Math.min(ROWS - 2, Math.floor(S.pos + 1e-4)), u = S.pos - sI, r0 = rows[sI], r1 = rows[sI + 1];
    const moving = u > 1e-3;
    const a = sstep(0, 0.42, u), b = sstep(0.26, 0.76, u), rr = moving && u > 0.5 ? r1 : r0;
    setHud('order', moving ? `${sI} → ${sI + 1}` : `${sI}`);
    setHud('nodes', fmtN(moving ? lerp(r0.V, r1.V, a) : r0.V));
    setHud('links', fmtN(moving ? lerp(r0.E, r1.E, b) : r0.E));
    // mid-swap: properties that change are shown as "old → new", like the order
    const dTxt = (r) => (S.dir ? `${r.d} in · ${r.d} out` : `${r.d}`);
    const cTxt = (r) => (r.V === 0 ? 'empty' : r.complete ? 'yes' : 'no');
    const dens = (r) => (r.V > 1 ? r.density.toFixed(r.density < 0.01 ? 4 : 3) : '–');
    const pair = (f) => (moving && f(r0) !== f(r1) ? `${f(r0)} → ${f(r1)}` : f(moving ? r1 : r0));
    setHud('deg', pair(dTxt));
    setHud('density', moving && r0.V > 1 && r1.V > 1 ? lerp(r0.density, r1.density, b).toFixed(r1.density < 0.01 ? 4 : 3) : dens(rr));
    setHud('complete', pair(cTxt));
    const pv = S.tw && S.tw.to > S.tw.from ? (moving ? u : 1).toFixed(3) : '0';
    if (swapBtn && pv !== hudCache.p) { hudCache.p = pv; swapBtn.style.setProperty('--p', pv); }
    if (scrub && !S.drag && Math.abs(+scrub.value - S.pos) > 0.004) { scrub.value = S.pos.toFixed(3); paintRange(scrub); }
    const R = Math.round(S.pos);
    if (R !== lastRound) { lastRound = R; syncRound(R); }
    if (Math.abs(S.pos - lastPos) > 1e-4) { lastPos = S.pos; placeMarker(); }
    if (capEl) {
      const A = stages[sI];
      const show = !moving && A && A.cloud;
      if (capEl.hidden === !!show) capEl.hidden = !show;
    }
  }
  function syncRound(s) {
    ticks.forEach((b) => { const on = +b.dataset.s === s; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
    // the table rows mirror the tick buttons (click only); the current row says so to screen readers
    if (tbody) $$('tr', tbody).forEach((tr) => { const on = +tr.dataset.s === s; tr.classList.toggle('is-on', on); if (on) tr.setAttribute('aria-current', 'true'); else tr.removeAttribute('aria-current'); });
    const nEl = o('now-n'), nmEl = o('now-name');
    if (nEl) {
      nEl.textContent = String(s);
      if (gsap && !reduced) gsap.fromTo(nEl, { yPercent: 40, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.55, ease: 'creation' });
    }
    if (nmEl) nmEl.innerHTML = NAMES[s];
    const sig = o('sig');
    if (sig) sig.innerHTML = `L<sup>${s}</sup>(${sub(S.n)})`;
    if (scrub) scrub.setAttribute('aria-valuetext', `Order ${s}: ${PLAIN[s]}`);
    const r = rows[s], A = stages[s];
    if (capEl && A && A.cloud) capEl.innerHTML = `<b>${fmtN(r.V)}</b> nodes · <b>${fmtN(r.E)}</b> links<span>Drawn as a cloud above ${CAP_V} nodes or ${CAP_E.toLocaleString('en-US')} links · the counts stay exact</span>`;
    syncFormula(s);
    syncStatus(s);
  }
  function syncFormula(s) {
    fLines.forEach((l) => { l.hidden = (l.dataset.read === 'dir') !== S.dir; });
    const r = rows[Math.min(s, ROWS - 2)], nx = rows[Math.min(s, ROWS - 2) + 1];
    const k = o('f-k');
    if (k) k.textContent = `Next swap · order ${Math.min(s, ROWS - 2)} → ${Math.min(s, ROWS - 2) + 1}`;
    const put = (key, html) => { $$(`[data-o="${key}"]`, section).forEach((n) => { n.innerHTML = html; }); };
    put('f1', fmtN(r.E));
    put('f2', r.V === 0 ? '0' : S.dir ? `${fmtN(r.V)} × ${r.d} × ${r.d} = ${fmtN(nx.E)}` : `${fmtN(r.V)} × C(${r.d}, 2) = ${fmtN(nx.E)}`);
  }
  function syncStatus(s) {
    if (!statusEl) return;
    let kind = 'grow', text;
    if (!S.dir && S.n === 2) { kind = 'vanish'; text = `Vanishes · ${sub(2)} → ${sub(1)} → ∅`; }
    else if (!S.dir && S.n === 3) { kind = 'hold'; text = `Holds · ${sub(3)} swaps into ${sub(3)}`; }
    else if (S.dir && S.n === 2) { kind = 'hold'; text = 'Holds · two interlinks swap into two'; }
    else {
      const i = Math.min(s, ROWS - 2), ratio = rows[i + 1].V / Math.max(1, rows[i].V);
      text = `Grows · ×${+ratio.toFixed(2)} nodes at the next swap`;
    }
    statusEl.dataset.kind = kind;
    const tEl = o('status-text');
    if (tEl) tEl.innerHTML = text;
  }

  // ------------------------------------------------------------- table & plot
  function buildTable() {
    if (!tbody) return;
    tbody.innerHTML = rows.map((r, s) => {
      const cloud = r.V > CAP_V || r.E > CAP_E, cls = [cloud ? 'is-cloud' : '', s > SMAX ? 'is-beyond' : ''].join(' ').trim();
      return `<tr data-s="${s}" class="${cls}" style="--c:${rgb(ORGB[s])}"><th scope="row"><i aria-hidden="true"></i>${s}<span>${NAMES[s]}</span></th><td>${fmtN(r.V)}</td><td>${fmtN(r.E)}</td><td class="${r.complete ? 'od-yes' : 'od-no'}">${r.V === 0 ? '∅' : r.complete ? '✓' : '—'}</td></tr>`;
    }).join('');
    const th = o('th-links');
    if (th) th.textContent = S.dir ? 'Interlinks' : 'Links';
    if (gsap && !reduced) gsap.fromTo($$('tr', tbody), { opacity: 0, x: 12 }, { opacity: 1, x: 0, duration: 0.5, stagger: 0.045, ease: 'creation', clearProps: 'transform,opacity' });
    lastRound = -1;
  }
  const PW = 320, PH = 190, PL = 34, PR = 24, PT = 12, PB = 30;
  const pX = (s) => PL + (s / (ROWS - 1)) * (PW - PL - PR);
  const pY = (v) => (v <= 0 ? PH - PB + 9 : PT + (1 - Math.log10(v) / 6) * (PH - PT - PB));
  function buildPlot() {
    if (!plotSvg) return;
    let h = '<g class="ax">';
    for (const [v, lab] of [[1, '1'], [100, '100'], [1e4, '10k'], [1e6, '1M']]) h += `<line x1="${PL}" x2="${PW - PR}" y1="${pY(v).toFixed(1)}" y2="${pY(v).toFixed(1)}"/><text x="${PL - 6}" y="${(pY(v) + 3).toFixed(1)}" text-anchor="end">${lab}</text>`;
    for (let s = 0; s < ROWS; s++) h += `<text x="${pX(s).toFixed(1)}" y="${PH - 5}" text-anchor="middle">${s}</text>`;
    h += `</g><line class="cap" x1="${PL}" x2="${PW - PR}" y1="${pY(CAP_V).toFixed(1)}" y2="${pY(CAP_V).toFixed(1)}"/>`;
    for (let n = NMIN; n <= NMAX; n++) {
      const rr = counts(n, S.dir);
      let d = '', end = -1;
      for (let s = 0; s < ROWS; s++) { d += `${s ? 'L' : 'M'}${pX(s).toFixed(1)} ${pY(rr[s].V).toFixed(1)}`; if (rr[s].V <= 0) { end = s; break; } }
      h += `<g class="pg" data-n="${n}" tabindex="-1"><path class="pl" d="${d}"/><path class="hit" d="${d}"/>`;
      h += end >= 0 ? `<text class="lab" x="${(pX(end) + 6).toFixed(1)}" y="${(pY(0) + 3).toFixed(1)}">∅ n=${n}</text>` : `<text class="lab" x="${(pX(ROWS - 1) + 5).toFixed(1)}" y="${(pY(rr[ROWS - 1].V) + 3).toFixed(1)}">${n}</text>`;
      h += '</g>';
    }
    // the cap label over the curves, on its halo
    h += `<text class="cap-t" x="${PW - PR}" y="${(pY(CAP_V) - 4).toFixed(1)}" text-anchor="end">drawn up to ${CAP_V} nodes</text>`;
    h += '<circle class="mk" r="4.2" cx="0" cy="0"/>';
    plotSvg.innerHTML = h;
    plotSel();
    placeMarker();
  }
  function plotSel() { if (plotSvg) $$('.pg', plotSvg).forEach((gEl) => gEl.classList.toggle('is-sel', +gEl.dataset.n === S.n)); }
  function placeMarker() {
    const mk = plotSvg && $('.mk', plotSvg);
    if (!mk) return;
    const sI = Math.min(ROWS - 2, Math.floor(S.pos + 1e-4)), u = S.pos - sI, v0 = rows[sI].V, v1 = rows[sI + 1].V;
    const y = v0 > 0 && v1 > 0 ? lerp(pY(v0), pY(v1), u) : lerp(pY(v0), pY(v1), u);
    mk.setAttribute('cx', lerp(pX(sI), pX(sI + 1), u).toFixed(1));
    mk.setAttribute('cy', y.toFixed(1));
  }

  // ------------------------------------------------------------- controls
  function rebuild() {
    S.gen++;
    stages = [];
    rows = counts(S.n, S.dir);
    const keep = clamp(Math.round(current()), 0, SMAX);
    S.tw = null; S.pos = keep; S.hover = -1; tip.hide();
    getStage(keep);
    S.form = reduced ? 1 : 0;
    buildTable();
    buildPlot();
    const ord = o('ordinal');
    if (ord) ord.textContent = ORDINAL[S.n];
    const nOut = o('n-out');
    if (nOut) nOut.textContent = String(S.n);
    const rl = o('read-label');
    if (rl) rl.textContent = S.dir ? 'two interlinks per pair' : 'one edge per pair';
    layout(); // the label may wrap differently now
    lastRound = -1;
    settle();
    stage.invalidate();
  }
  const nSeg = q('[data-od-n]') ? bindSeg(q('[data-od-n]'), (v) => { if (S.silent) return; S.n = clamp(+v, NMIN, NMAX); rebuild(); }) : null;
  const readSeg = q('[data-od-read]') ? bindSeg(q('[data-od-read]'), (v) => { if (S.silent) return; S.dir = v === 'dir'; rebuild(); }) : null;

  const onClick = (e) => {
    const btn = e.target.closest('[data-act]');
    if (btn && section.contains(btn)) {
      const act = btn.dataset.act;
      if (act === 'swap') goTo(current() + 1);
      else if (act === 'back') goTo(current() - 1);
      else if (act === 'reset') goTo(0, 2.2);
      else if (act === 'demo') demo(+btn.dataset.n, btn.dataset.read === 'dir', +btn.dataset.to);
      return;
    }
    const tick = e.target.closest('[data-od-ticks] button');
    if (tick) { goTo(+tick.dataset.s); return; }
    const tr = tbody && e.target.closest('tr[data-s]');
    if (tr && tbody.contains(tr) && +tr.dataset.s <= SMAX) { goTo(+tr.dataset.s); return; }
    const pg = plotSvg && e.target.closest('.pg');
    if (pg && nSeg) nSeg.select(pg.dataset.n);
  };
  section.addEventListener('click', onClick);
  const machineEl = q('.od-machine');
  const touchedNow = () => { S.touched = true; swapBtn?.classList.remove('is-invite'); };
  machineEl?.addEventListener('pointerdown', touchedNow);
  machineEl?.addEventListener('keydown', touchedNow);
  if (scrub) {
    paintRange(scrub);
    scrub.addEventListener('input', () => {
      S.tw = null; S.drag = true; S.hover = -1; tip.hide();
      S.pos = clamp(+scrub.value, 0, SMAX);
      getStage(Math.min(SMAX, Math.ceil(S.pos)));
      paintRange(scrub); syncButtons(); stage.invalidate();
    });
    scrub.addEventListener('change', () => { S.drag = false; goTo(Math.round(+scrub.value)); });
    scrub.addEventListener('keydown', (e) => {
      const map = { ArrowRight: 1, ArrowUp: 1, PageUp: 1, ArrowLeft: -1, ArrowDown: -1, PageDown: -1 };
      if (e.key in map) { e.preventDefault(); goTo(current() + map[e.key]); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); goTo(e.key === 'Home' ? 0 : SMAX); }
    });
  }

  function demo(n, dir, to) {
    touchedNow();
    S.silent = true;
    nSeg?.select(String(n)); readSeg?.select(dir ? 'dir' : 'und');
    S.silent = false;
    S.n = n; S.dir = dir; S.tw = null; S.pos = 0;
    rebuild();
    const top = stageEl.getBoundingClientRect().top;
    if (top < 0 || top > innerHeight * 0.45) {
      if (site.lenis) site.lenis.scrollTo(stageEl, { offset: -90, duration: 1.2 });
      else stageEl.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
    later(() => goTo(to), reduced ? 0 : 900);
  }

  // ------------------------------------------------------------- ladder (secondary)
  const ladder = initLadder();
  function initLadder() {
    const svg = q('.od-lad__svg');
    if (!svg) return null;
    const nodes = $$('.od-ln', svg), links = $$('.od-ll', svg), rungs = $$('.od-lad__rungs li', section);
    const D = (r, i) => `D<sup>${r === 0 ? '−1' : `(${r - 1})`}</sup><sub>${i + 1}</sub>`;
    const expand = (r, i, d) => (r === 0 ? `D<sub>${i + 1}</sub>` : `<span class="b${(d % 4) + 1}">[</span>${expand(r - 1, i, d + 1)} ↔ ${expand(r - 1, i + 1, d + 1)}<span class="b${(d % 4) + 1}">]</span>`);
    let pinned = [2, 0];
    function show(r, i) {
      const cone = (rr, ii) => rr <= r && ii >= i && ii <= i + (r - rr);
      nodes.forEach((el) => {
        const rr = +el.dataset.r, ii = +el.dataset.i, sel = rr === r && ii === i;
        el.classList.toggle('is-cone', cone(rr, ii)); el.classList.toggle('is-sel', sel);
        el.setAttribute('aria-pressed', String(sel));
      });
      links.forEach((el) => el.classList.toggle('is-cone', cone(+el.dataset.r, +el.dataset.i)));
      rungs.forEach((li) => li.classList.toggle('is-on', +li.dataset.r === r));
      const printed = (r === 1 && i <= 2) || (r === 2 && i <= 1);
      const set = (k, html) => { const n = o(k); if (n) n.innerHTML = html; };
      set('lad-name', D(r, i));
      set('lad-meta', r === 0 ? 'order −1 · observation' : `order ${r - 1} · ${RUNG[r]}${printed ? ' · printed on p. 6' : ''}`);
      set('lad-def', r === 0 ? '“the bservations in their purest forms” — <span title="CREATION_CONSTRUCTION_CYCLE_2_PRIME.pdf">C2P · p. 6</span>' : `:≅ [${D(r - 1, i)} ↔ ${D(r - 1, i + 1)}]`);
      set('lad-exp', r <= 1 ? (r === 1 ? 'one interlink between two neighbouring observations' : 'no intralink output in front of it: the raw data node') : `= ${expand(r, i, 0)}`);
      set('lad-stats', r === 0 ? 'bracket depth 0' : `rests on ${r + 1} observations · ${2 ** r} references · bracket depth ${r}`);
    }
    const at = (el) => [+el.dataset.r, +el.dataset.i];
    const enter = (e) => { if (!touch) show(...at(e.currentTarget)); };
    const pick = (e) => { pinned = at(e.currentTarget); show(...pinned); };
    const key = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } };
    nodes.forEach((el) => { el.addEventListener('pointerenter', enter); el.addEventListener('click', pick); el.addEventListener('keydown', key); el.addEventListener('focus', pick); });
    const leave = () => show(...pinned);
    svg.addEventListener('pointerleave', leave);
    // keyboard focus on a node still at scale 0 (the scrubbed reveal): finish the reveal and stop scrubbing it
    const revealAll = () => { if (tl && tl.progress() < 1) { tl.scrollTrigger?.kill(); tl.progress(1); } };
    svg.addEventListener('focusin', revealAll);
    show(...pinned);
    let tl = null;
    if (!reduced && gsap && ST) {
      const row = (list, r) => list.filter((el) => +el.dataset.r === r);
      gsap.set(nodes, { scale: 0, svgOrigin: (i, el) => ((el.getAttribute('transform') || '').match(/[-\d.]+/g) || [0, 0]).slice(0, 2).join(' ') });
      gsap.set(links, { strokeDashoffset: 1 });
      gsap.set(rungs, { opacity: 0, x: 16 });
      tl = gsap.timeline({ scrollTrigger: { trigger: q('.od-lad'), start: 'top 85%', end: 'bottom 60%', scrub: 0.8 } });
      for (let r = 0; r < 5; r++) {
        const at0 = r * 0.7;
        if (r) tl.to(row(links, r), { strokeDashoffset: 0, duration: 0.5, stagger: 0.04, ease: 'none' }, at0);
        tl.to(row(nodes, r), { scale: 1, duration: 0.42, stagger: 0.05, ease: 'back.out(2.2)' }, at0 + (r ? 0.35 : 0));
        tl.to(row(rungs, r), { opacity: 1, x: 0, duration: 0.5, ease: 'power2.out' }, at0 + 0.2);
      }
    }
    return {
      destroy() {
        tl?.scrollTrigger?.kill(); tl?.kill();
        svg.removeEventListener('pointerleave', leave);
        svg.removeEventListener('focusin', revealAll);
        nodes.forEach((el) => { el.removeEventListener('pointerenter', enter); el.removeEventListener('click', pick); el.removeEventListener('keydown', key); el.removeEventListener('focus', pick); });
      },
    };
  }

  // ------------------------------------------------------------- choreography & boot
  const triggers = [];
  if (!reduced && ST) {
    triggers.push(ST.create({ trigger: stageEl, start: 'top bottom', end: 'bottom top', onUpdate: (self) => { S.rotT = (self.progress - 0.5) * 0.42; } }));
  }
  // the machine boots once it is in view (not while a menu or palette jump flies over it: seen())
  const io = reduced ? null : seen(stageEl, () => { S.booted = true; stage.invalidate(); }, { threshold: 0.3 });

  rebuild();

  // read-only probe for automated checks
  Object.defineProperty(section, '__orders', {
    configurable: true,
    value: { state: () => ({ n: S.n, dir: S.dir, pos: S.pos, rows, ms: S.ms, lb: S.lb, rot: S.rot, rotT: S.rotT }), goTo, counts,
      bench: (k = 30, force = false) => { const g = stage.ctx; const t0 = performance.now(); for (let i = 0; i < k; i++) { if (force) S.frame = ''; g.setTransform(stage.dpr, 0, 0, stage.dpr, 0, 0); draw(g, 10 + i / 60, 1 / 60); g.getImageData(0, 0, 1, 1); } return (performance.now() - t0) / k; } },
  });

  return {
    destroy() {
      stage.destroy();
      io?.disconnect();
      triggers.forEach((t) => t.kill());
      ladder?.destroy();
      timers.forEach((id) => clearTimeout(id));
      clearTimeout(S.tipT);
      section.removeEventListener('click', onClick);
      machineEl?.removeEventListener('pointerdown', touchedNow);
      machineEl?.removeEventListener('keydown', touchedNow);
      tip.hide();
    },
  };
}
