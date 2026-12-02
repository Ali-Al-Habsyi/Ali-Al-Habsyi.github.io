// Chapter 02 — DL-StarSystem · the star builder.
//
// A complete bidirectional graph of n data nodes (3–12, the data-node-count).
// Every ordered pair (Di → Dj) is a directed interlink, drawn as a curved
// filament along which pulses of data travel; the two directions of a pair bend
// to opposite sides. Every vertex carries an intralink glyph that opens into an
// encoder/decoder (observation → code → reconstruction) on hover, focus or tap.
// Clicking a node makes it the target D_T. Views:
//   Interlinks — the n−1 interlinks into D_T carry its inference
//   Subsets    — combinatoric integration D_T ← S over every nonempty source set
//   Routes     — simple directed paths into D_T, composed hop by hop
// plus the p. 16 inquiry (D1, D2 → D5) replayed with the Cycle 24 route errors.
// Counts are exact; the data flow is an illustrative simulation.

import { createStage } from '../core/stage.js';
import { clamp, lerp, damp, TAU, rng, bindRange, bindSeg, el, $, $$, isTouch } from '../core/utils.js';

const MAXN = 12;
const ORDINAL = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const STOPS = [[77, 243, 255], [140, 107, 255], [255, 79, 216]];
const PAL = 32; // palette steps of the pre-rendered glow sprites
const VIEWS = ['links', 'subsets', 'routes'];
const SWEEP_DUR = 1.9; // s: one pass over every ordered pair

// abbreviated document names carry their full file name (hover)
const C2P = '<abbr title="CREATION_CONSTRUCTION_CYCLE_2_PRIME.pdf">C2P</abbr>';
const CPRIME = '<abbr title="Creation-Construction-Cycle-PRIME.pdf">CPRIME</abbr>';

const FAMILIES = {
  linear: {
    name: 'Linear', bend: 0.07, dash: null, hiDash: null, square: false, speed: 0.62, count: 1, burst: 1, wobble: 0, layers: false,
    desc: 'A bounded linear map: one learned matrix per ordered pair, the plainest translation.',
    cite: `${CPRIME} · p. 4 · “a bounded linear map”`,
  },
  mlp: {
    name: 'MLP', bend: 0.13, dash: null, hiDash: null, square: false, speed: 0.46, count: 2, burst: 1, wobble: 0, layers: true,
    desc: 'A bounded multilayer stack: the Cycle code trains one Linear → ReLU → Linear per ordered pair.',
    cite: `${CPRIME} · p. 4 · src/crossdl/star.py`,
  },
  cnn: {
    name: 'CNN', bend: 0.13, dash: [2.5, 4.5], hiDash: [7, 4], square: true, speed: 0.38, count: 1, burst: 3, wobble: 0, layers: false,
    desc: 'Convolutional links: windows of data stride along every edge — “special star-NN’s start with basic CNN’s”.',
    cite: `${C2P} · p. 13`,
  },
  cnnrnn: {
    name: 'CNN-RNN', bend: 0.18, dash: [2.5, 4.5], hiDash: null, square: true, speed: 0.33, count: 2, burst: 1, wobble: 1, layers: false,
    desc: 'Convolution in space, recurrence in time: “Indeed, the DLStarSystem is full CNNRNN-linked.”',
    cite: `${C2P} · p. 3`,
  },
};

// Cycle 24, results/proposal-fusion/summary.json, run complete-5-131:
// held-out test MSE of the four routes the proposal names (target D5, sources D1, D2).
const INQUIRY = [
  { path: [0, 4], mse: 0.005152669735252857 },
  { path: [1, 4], mse: 0.006169384811073542 },
  { path: [0, 1, 4], mse: 0.011016168631613255 },
  { path: [1, 0, 4], mse: 0.010967747308313847 },
];
const INQ_MAX = 0.011016168631613255;

// ---------------------------------------------------------------- exact counts
const nLinks = (n) => n * (n - 1);
const nSubsets = (n) => 2 ** (n - 1) - 1;
/** Simple directed paths of k = 1 … n−1 interlinks ending at a fixed target: (n−1)!/(n−1−k)!. */
function pathCounts(n) { const out = []; let p = 1; for (let k = 1; k <= n - 1; k++) { p *= n - k; out.push(p); } return out; }
const nPaths = (n) => pathCounts(n).reduce((a, b) => a + b, 0);

const fmtInt = (v) => Math.round(v).toLocaleString('en-US');
const short = (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M` : v >= 1e4 ? `${Math.round(v / 1e3)}k` : String(v));
const fract = (v) => v - Math.floor(v);
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const bump = (x, c, w = 0.05) => Math.exp(-(((x - c) / w) ** 2));
const name = (i) => `D${i + 1}`;
const rgbStr = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

function mix(t, out) {
  t = clamp(t) * 2;
  const i = Math.min(1, Math.floor(t)), f = t - i;
  for (let k = 0; k < 3; k++) out[k] = Math.round(lerp(STOPS[i][k], STOPS[i + 1][k], f));
  return out;
}

function makeSprite(c, square) {
  const S = 64, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(square ? 0.1 : 0.13, rgbStr(c, 0.95));
  grad.addColorStop(0.42, rgbStr(c, 0.26));
  grad.addColorStop(1, rgbStr(c, 0));
  g.fillStyle = grad;
  if (square) {
    g.globalAlpha = 0.75; g.fillRect(0, 0, S, S); g.globalAlpha = 1;
    g.fillStyle = rgbStr(c, 1); g.fillRect(S / 2 - 6, S / 2 - 6, 12, 12);
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.fillRect(S / 2 - 3, S / 2 - 3, 6, 6);
  } else {
    g.fillRect(0, 0, S, S);
  }
  return cv;
}

export default function init(section, site = {}) {
  const reduced = !!site.reduced;
  const gsap = site.gsap || window.gsap;
  const ST = site.ScrollTrigger || window.ScrollTrigger;
  const touch = isTouch();
  const q = (sel) => $(sel, section);

  const stageEl = q('.star-stage');
  const canvas = q('.star-stage canvas');
  const insp = q('.star-insp');
  const builderEl = q('#star-builder');
  if (!stageEl || !canvas || !insp) return {};

  // ---------------------------------------------------------------- sprites
  const DOT = [], SQ = [];
  const tmp = [0, 0, 0];
  for (let k = 0; k < PAL; k++) {
    mix(k / (PAL - 1), tmp);
    DOT.push(makeSprite(tmp, false));
    SQ.push(makeSprite(tmp, true));
  }
  const WHITE = makeSprite([238, 241, 250], false);

  // ---------------------------------------------------------------- state
  const S = {
    n: 5, target: 0, family: 'cnnrnn', view: 'links',
    assembled: false, presetting: false, inquiry: false, playing: !reduced,
    hover: -1, focus: -1, focusIn: false, pin: -1, pinUntil: 0, down: null, lens: -1,
    subs: [], subIdx: 0, subT: 0, src: [], srcPos: new Int8Array(MAXN),
    routes: null, routeIdx: 0, route: null, routeU: 0, routeHold: 0, routeArrived: false,
    rot: 0, rotT: 0, bend: FAMILIES.cnnrnn.bend, base: 0.15, wave: 1, time: 0,
    w: 1, h: 1, cx: 0, cy: 0, R: 100, r: 12, small: false, lensMax: 70,
    shocks: [], sweepAt: 0, sweepS: -1,
  };
  const rand = rng(20241130);
  const nodes = Array.from({ length: MAXN }, (_, i) => {
    const r = rng(i * 977 + 13);
    return {
      i, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, ang: 0,
      p: 0, pv: 0, pt: 0, want: 0, delay: 0,
      ex: 0, exv: 0, lit: 0.6, ct: 0, rgb: [77, 243, 255], spr: 0,
      seed: r() * TAU, obs: Array.from({ length: 9 }, () => 0.18 + 0.82 * r()),
    };
  });
  const E = MAXN * MAXN;
  const G = new Float32Array(E), EW = new Uint8Array(E), ED = new Float32Array(E), H = new Float32Array(E), SEED = new Float32Array(E);
  const X0 = new Float32Array(E), Y0 = new Float32Array(E), CXa = new Float32Array(E), CYa = new Float32Array(E), X1 = new Float32Array(E), Y1 = new Float32Array(E);
  const T0 = new Float32Array(E), T1 = new Float32Array(E);
  for (let e = 0; e < E; e++) SEED[e] = rand();

  const FAM = () => FAMILIES[S.family];

  // ---------------------------------------------------------------- DOM refs
  const nInput = q('#star-n');
  const nOut = q('[data-star-n-out]');
  const liveEl = q('[data-star-live]');
  const chipList = q('[data-star-nodes]');
  const ordEl = q('[data-star-ordinal]');
  const sigEl = q('[data-star-sig]');
  const hintEl = q('[data-star-hint]');
  const hud = (k) => q(`[data-hud="${k}"]`);
  const out = (k) => $(`[data-o="${k}"]`, insp);
  const panels = $$('[data-panel]', insp);
  const statTiles = Object.fromEntries($$('[data-stat]', section).map((t) => [t.dataset.stat, t]));
  const statVals = { n: 5, links: 20, subsets: 15, routes: 64 };
  if (hintEl && touch) hintEl.innerHTML = 'Tap a node: make it <b>D<sub>T</sub></b> and open its intralink';

  // ---------------------------------------------------------------- stage
  const stage = createStage(stageEl, {
    canvas,
    draw,
    onResize: layout,
    onPointer,
  });

  function layout(s) {
    S.w = s.w; S.h = s.h;
    const overlay = getComputedStyle(insp).position === 'absolute';
    const iw = overlay ? insp.offsetWidth + 28 : 0;
    const top = 80, bottom = 54;
    const availW = s.w - iw;
    S.small = s.w < 600;
    S.cx = availW / 2 + (overlay ? 6 : 0);
    S.cy = top + (s.h - top - bottom) / 2;
    S.R = Math.max(70, Math.min(availW / 2 - (S.small ? 56 : 80), (s.h - top - bottom) / 2 - (S.small ? 30 : 40)));
    S.r = S.small ? 10.5 : clamp(S.R * 0.055, 11, 15);
    S.lensMax = S.small ? 62 : clamp(S.R * 0.4, 74, 108);
    for (const nd of nodes) if (nd.want) slot(nd);
    if (reduced) for (const nd of nodes) { nd.x = nd.tx; nd.y = nd.ty; }
  }

  function slot(nd) {
    const a = -Math.PI / 2 + (nd.i * TAU) / S.n + S.rot;
    nd.ang = a;
    nd.tx = S.cx + S.R * Math.cos(a);
    nd.ty = S.cy + S.R * Math.sin(a);
  }

  // ---------------------------------------------------------------- sequences
  function rebuildSequences() {
    const T = S.target, n = S.n;
    S.src = [];
    for (let i = 0; i < n; i++) { S.srcPos[i] = -1; if (i !== T) { S.srcPos[i] = S.src.length; S.src.push(i); } }
    // combinatoric integration, ordered like the file's listing: by size, then lexicographically
    const m = S.src.length, subs = [];
    const rec = (start, size, mask, depth) => {
      if (depth === size) { subs.push(mask); return; }
      for (let x = start; x < m; x++) rec(x + 1, size, mask | (1 << x), depth + 1);
    };
    for (let size = 1; size <= m; size++) rec(0, size, 0, 0);
    S.subs = subs; S.subIdx = 0; S.subT = 0;
    // routes: enumerate for small stars, sample for large ones
    if (S.inquiry) S.routes = INQUIRY.map((r) => r.path);
    else if (n <= 5) {
      // every simple path into D_T, shortest first: ordered sequences of k distinct sources, then D_T
      const list = [];
      const build = (acc, k) => {
        if (acc.length === k) { list.push([...acc, T]); return; }
        for (const s of S.src) if (!acc.includes(s)) { acc.push(s); build(acc, k); acc.pop(); }
      };
      for (let k = 1; k <= m; k++) build([], k);
      S.routes = list;
    } else S.routes = null;
    S.routeIdx = 0;
    setRoute(S.routes ? S.routes[0] : sampleRoute());
    renderSequenceDOM();
  }

  function sampleRoute() {
    const m = S.src.length, kmax = Math.min(m, 7);
    let tot = 0;
    for (let k = 1; k <= kmax; k++) tot += 1 / k;
    let r = rand() * tot, k = 1;
    for (; k < kmax; k++) { r -= 1 / k; if (r <= 0) break; }
    const pool = S.src.slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return [...pool.slice(0, k), S.target];
  }

  function setRoute(path) {
    S.route = path || null; S.routeU = reduced ? (path ? path.length - 1 : 0) : 0; S.routeHold = 0; S.routeArrived = !!reduced;
  }

  function stepSubset(dir) {
    if (!S.subs.length) return;
    S.subIdx = (S.subIdx + dir + S.subs.length) % S.subs.length; S.subT = 0;
    if (S.view === 'subsets') shock(S.target, 0.45);
    renderSubsetDOM();
    stage.invalidate();
  }

  function stepRoute(dir) {
    if (S.routes) { S.routeIdx = (S.routeIdx + dir + S.routes.length) % S.routes.length; setRoute(S.routes[S.routeIdx]); }
    else { S.routeIdx++; setRoute(sampleRoute()); }
    renderRouteDOM();
    stage.invalidate();
  }

  const subsetHas = (i) => { const b = S.srcPos[i]; return b >= 0 && S.subs.length > 0 && ((S.subs[S.subIdx] >> b) & 1) === 1; };

  // ---------------------------------------------------------------- state changes
  function setN(n, { intro = false } = {}) {
    n = clamp(Math.round(n), 3, MAXN);
    S.n = n;
    if (S.target >= n) { S.target = n - 1; }
    let order = 0;
    for (const nd of nodes) {
      const want = nd.i < n ? 1 : 0;
      if (want && !nd.want) {
        nd.want = 1; nd.pt = 0; nd.p = 0; nd.pv = 0; nd.ex = 0; nd.exv = 0;
        nd.delay = reduced ? 0 : intro ? 0.12 + nd.i * 0.1 : 0.04 + order * 0.07;
        order++;
        const a = -Math.PI / 2 + (nd.i * TAU) / n + S.rot;
        const k = intro ? 0.12 : 1.32;
        nd.x = S.cx + Math.cos(a) * S.R * k; nd.y = S.cy + Math.sin(a) * S.R * k; nd.vx = 0; nd.vy = 0;
        nd.ct = n > 1 ? nd.i / (n - 1) : 0;
        if (reduced) { nd.pt = 1; nd.p = 1; }
      } else if (!want && nd.want) { nd.want = 0; nd.pt = 0; nd.delay = 0; }
    }
    for (const nd of nodes) if (nd.want) slot(nd);
    let k = 0;
    for (let i = 0; i < MAXN; i++) {
      for (let j = 0; j < MAXN; j++) {
        if (i === j) continue;
        const e = i * MAXN + j, want = i < n && j < n ? 1 : 0;
        if (want && !EW[e]) {
          EW[e] = 1;
          if (reduced) { G[e] = 1; ED[e] = 0; } else {
            G[e] = 0;
            ED[e] = Math.max(nodes[i].delay, nodes[j].delay) + (intro ? 0.45 + (k++) * 0.028 : 0.18 + rand() * 0.22);
          }
        } else if (!want && EW[e]) { EW[e] = 0; ED[e] = 0; }
      }
    }
    rebuildSequences();
    buildChips();
    renderCountsDOM(intro);
    renderTargetDOM();
    stage.invalidate();
  }

  function setTarget(i, user = true) {
    if (i < 0 || i >= S.n) return;
    if (user && S.inquiry && !S.presetting) S.inquiry = false;
    const changed = i !== S.target;
    S.target = i;
    shock(i, 1);
    rebuildSequences();
    renderTargetDOM();
    if (user && changed) announce(`Target ${name(i)}: inferred from ${S.n - 1} data nodes through ${S.n - 1} incoming interlinks.`);
    stage.invalidate();
  }

  function setFamily(v) {
    if (!FAMILIES[v] || v === S.family) return;
    S.family = v; S.wave = reduced ? 1 : 0;
    renderFamilyDOM();
    announce(`Interlink family: ${FAMILIES[v].name}.`);
    stage.invalidate();
  }

  function setView(v) {
    if (!VIEWS.includes(v)) return;
    if (!S.presetting) S.inquiry = false;
    S.view = v;
    rebuildSequences();
    renderViewDOM();
    announce(v === 'links' ? 'Showing all interlinks.' : v === 'subsets' ? `Combinatoric integration: ${fmtInt(nSubsets(S.n))} source subsets.` : `Routes: ${fmtInt(nPaths(S.n))} simple directed paths into the target.`);
    stage.invalidate();
  }

  function shock(i, strength = 1) {
    if (reduced) return;
    S.shocks.push({ i, t0: S.time, s: strength });
    if (S.shocks.length > 8) S.shocks.shift();
  }

  function assemble() {
    if (S.assembled) return;
    S.assembled = true;
    if (!reduced) S.rot = -0.9;
    setN(S.n, { intro: !reduced });
    sweep(2.3);
  }

  function announce(msg) { if (liveEl) liveEl.textContent = msg; }
  // count the n(n−1) interlinks: one ordered pair after another, source by source
  function sweep(delay = 0) {
    if (reduced || S.view !== 'links' || !S.assembled) return;
    S.sweepAt = performance.now() + delay * 1000;
    stage.invalidate();
  }

  // ---------------------------------------------------------------- controls
  const applyN = nInput ? bindRange(nInput, nOut, (v) => {
    if (!S.assembled) { if (v !== S.n) { S.n = v; } return; }
    if (v === S.n) return;
    if (!S.presetting) S.inquiry = false;
    setN(v);
    sweep(0.55);
    announce(`${v} data nodes: ${fmtInt(nLinks(v))} directed interlinks, ${fmtInt(nSubsets(v))} source subsets and ${fmtInt(nPaths(v))} simple paths into the target.`);
  }) : null;
  if (nInput) {
    // the first slider touch assembles the star if it has not appeared yet
    nInput.addEventListener('pointerdown', () => assemble(), { passive: true });
    nInput.addEventListener('keydown', () => assemble());
  }
  const famSegEl = q('[data-star-family]');
  const viewSegEl = q('[data-star-view]');
  if (famSegEl) bindSeg(famSegEl, (v) => setFamily(v));
  const viewSeg = viewSegEl ? bindSeg(viewSegEl, (v) => setView(v)) : null;

  function playInquiry() {
    assemble();
    S.presetting = true;
    S.inquiry = true;
    if (S.n !== 5 && nInput) { nInput.value = '5'; applyN?.(); }
    if (S.n !== 5) setN(5);
    S.target = 4;
    shock(4, 1.2);
    if (S.view !== 'routes' && viewSeg) viewSeg.select('routes');
    else { S.view = 'routes'; renderViewDOM(); }
    S.presetting = false;
    S.playing = !reduced;
    rebuildSequences();
    renderTargetDOM();
    renderViewDOM();
    announce('Inquiry towards D5 with access to D1 and D2: four routes, with the held-out errors measured in Cycle 24.');
    stage.invalidate();
  }

  section.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !section.contains(b)) return;
    const act = b.dataset.act;
    if (act === 'inquiry') {
      playInquiry();
      // bring the whole stage into view so the replay is seen from its first hop
      const r = stageEl.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight + 40) {
        const lenis = site.lenis || window.__site?.lenis;
        if (lenis) lenis.scrollTo(stageEl, { offset: -24, duration: 1.2 });
        else stageEl.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      }
    } else if (act === 'play') {
      S.playing = !S.playing; renderPlayDOM(); stage.invalidate();
    } else if (act === 'next' || act === 'prev') {
      const dir = act === 'next' ? 1 : -1;
      S.playing = false; renderPlayDOM();
      if (S.view === 'subsets') stepSubset(dir); else if (S.view === 'routes') stepRoute(dir);
    }
  });

  // the count tiles double as view switches: each number opens the view that explains it
  $$('.star-stat[data-view]', section).forEach((tile) => {
    const go = () => { assemble(); if (viewSeg) viewSeg.select(tile.dataset.view); else setView(tile.dataset.view); };
    tile.addEventListener('click', go);
    if (tile.dataset.view === 'links') {
      tile.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && S.view === 'links' && !S.sweepAt) sweep(0); });
      tile.addEventListener('focus', () => { if (S.view === 'links' && !S.sweepAt) sweep(0); });
    }
    tile.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });

  // target chips (keyboard + touch friendly way to choose D_T and open intralinks)
  if (chipList) {
    chipList.addEventListener('click', (e) => {
      const b = e.target.closest('.star-chip');
      if (!b) return;
      assemble();
      setTarget(+b.dataset.i, true);
    });
    const focusChip = (e, on) => {
      const b = e.target.closest?.('.star-chip');
      if (!b) return;
      S.focus = on ? +b.dataset.i : -1;
      stage.invalidate();
    };
    chipList.addEventListener('focusin', (e) => focusChip(e, true));
    chipList.addEventListener('focusout', (e) => focusChip(e, false));
    chipList.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') focusChip(e, true); });
    chipList.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse') focusChip(e, false); });
  }
  // the inspector's incoming interlinks: hovering one lights that interlink (and its source) on the stage
  const inList = out('in-list');
  if (inList) {
    const overIn = (e, on) => {
      const c = e.target.closest?.('.star-ichip');
      if (!c || e.pointerType !== 'mouse') return;
      S.focus = on ? +c.dataset.i : -1; S.focusIn = on;
      c.classList.toggle('is-hover', on);
      stage.invalidate();
    };
    inList.addEventListener('pointerover', (e) => overIn(e, true));
    inList.addEventListener('pointerout', (e) => overIn(e, false));
  }

  // ---------------------------------------------------------------- pointer on the canvas
  function hit(x, y) {
    let best = -1, bd = Infinity;
    const rr = (S.r + 13) ** 2;
    for (const nd of nodes) {
      if (!nd.want || nd.p < 0.5) continue;
      const d = (nd.x - x) ** 2 + (nd.y - y) ** 2;
      if (d < rr && d < bd) { bd = d; best = nd.i; }
    }
    if (best < 0 && S.lens >= 0) {
      const nd = nodes[S.lens];
      const L = lerp(S.r, S.lensMax, clamp(nd.ex));
      const lx = clamp(nd.x, L + 10, S.w - L - 10), ly = clamp(nd.y, L + 10, S.h - L - 10);
      if ((lx - x) ** 2 + (ly - y) ** 2 < L * L && nd.ex > 0.5) best = S.lens;
    }
    return best;
  }

  function setHover(h) {
    if (h === S.hover) return;
    S.hover = h;
    if (chipList) $$('.star-chip', chipList).forEach((b) => b.classList.toggle('is-hover', +b.dataset.i === h));
  }

  function onPointer(type, p, ev) {
    if (type === 'move' || type === 'down') setHover(hit(p.x, p.y));
    else if (type === 'leave') setHover(-1);
    if (type === 'down') {
      assemble();
      S.down = { x: p.x, y: p.y, t: performance.now() };
    } else if (type === 'up' && S.down) {
      const moved = Math.hypot(p.x - S.down.x, p.y - S.down.y);
      if (moved < 12 && performance.now() - S.down.t < 900) {
        const i = hit(p.x, p.y);
        const isMouse = ev?.pointerType === 'mouse';
        if (i >= 0) {
          if (i !== S.target) setTarget(i, true);
          else shock(i, 0.7);
          if (!isMouse) { S.pin = i; S.pinUntil = S.time + 3.2; }
        } else if (!isMouse) S.pin = -1;
      }
      S.down = null;
    }
  }

  // ---------------------------------------------------------------- simulation step
  function baseWant() {
    const dashed = FAM().dash ? 1.25 : 1;
    if (S.view === 'links') return (S.n <= 6 ? 0.5 : S.n <= 9 ? 0.4 : 0.32) * dashed;
    return 0.13 * dashed;
  }
  function litWant(i) {
    const T = S.target;
    if (i === T) return 1;
    if (S.view === 'links') return i === S.hover || i === S.focus ? 1 : 0.62;
    if (S.view === 'subsets') return subsetHas(i) ? 1 : 0.26;
    if (S.inquiry && (i === 2 || i === 3)) return 0.16;
    if (S.route && S.route.includes(i)) return 0.9;
    return 0.3;
  }
  function edgeWant(i, j) {
    const T = S.target;
    if (S.view === 'links') {
      let w = j === T ? 1 : 0;
      if (S.sweepS > 0) {
        const N = S.n * (S.n - 1), d = (S.sweepS / SWEEP_DUR) * N - (i * (S.n - 1) + (j < i ? j : j - 1)), win = 2 + N * 0.18;
        if (d > 0 && d < win) w = Math.max(w, 0.9 * (1 - d / win));
      }
      const h = S.hover >= 0 ? S.hover : S.focus;
      if (h >= 0 && (i === h || j === h)) w = Math.max(w, i === h && j === T ? 1 : 0.42);
      return w;
    }
    if (S.view === 'subsets') return j === T && subsetHas(i) ? 1 : 0;
    const r = S.route;
    if (!r) return 0;
    for (let q2 = 0; q2 < r.length - 1; q2++) if (r[q2] === i && r[q2 + 1] === j) return S.routeU > q2 ? 1 : 0.2;
    return 0;
  }

  function step(dt, t) {
    S.time = t;
    const fam = FAM();
    S.rot = reduced ? 0 : damp(S.rot, S.rotT, 2.6, dt);
    S.bend = reduced ? fam.bend : damp(S.bend, fam.bend, 5, dt);
    S.base = reduced ? baseWant() : damp(S.base, baseWant(), 5, dt);
    if (S.wave < 1) S.wave = Math.min(1, S.wave + dt / 1.15);
    if (S.pin >= 0 && !reduced && t > S.pinUntil) S.pin = -1;

    const k = 150, c = 2 * Math.sqrt(k) * 0.58;
    const kp = 170, cp = 2 * Math.sqrt(kp) * 0.4;
    const kx = 190, cx = 2 * Math.sqrt(kx) * 0.52;
    const ptr = stage.pointer;
    let lens = -1, lensEx = 0.015;
    for (const nd of nodes) {
      if (nd.delay > 0) {
        // waiting to be born: hold the spawn position
        nd.delay -= dt;
        if (nd.delay > 0) continue;
        nd.delay = 0; nd.pt = nd.want;
      }
      if (!nd.want && nd.p <= 0 && nd.pv === 0) { nd.p = 0; continue; }
      if (nd.want) slot(nd);
      let tx = nd.tx, ty = nd.ty;
      if (!reduced) {
        tx += Math.sin(t * 0.7 + nd.seed) * 2.4;
        ty += Math.cos(t * 0.55 + nd.seed * 1.3) * 2.4;
        if (nd.i === S.hover && ptr.inside) {
          tx += clamp((ptr.x - tx) * 0.14, -8, 8);
          ty += clamp((ptr.y - ty) * 0.14, -8, 8);
        }
      }
      if (reduced) {
        nd.x = tx; nd.y = ty; nd.vx = nd.vy = 0; nd.p = nd.pt; nd.pv = 0;
      } else {
        nd.vx += (k * (tx - nd.x) - c * nd.vx) * dt; nd.vy += (k * (ty - nd.y) - c * nd.vy) * dt;
        nd.x += nd.vx * dt; nd.y += nd.vy * dt;
        nd.pv += (kp * (nd.pt - nd.p) - cp * nd.pv) * dt; nd.p += nd.pv * dt;
        if (nd.pt === 0 && nd.p < 0.004 && Math.abs(nd.pv) < 0.08) { nd.p = 0; nd.pv = 0; }
        if (nd.p < -0.15) nd.p = -0.15;
      }
      const ctT = S.n > 1 ? Math.min(nd.i, S.n - 1) / (S.n - 1) : 0;
      nd.ct = reduced ? ctT : damp(nd.ct, ctT, 4, dt);
      mix(nd.ct, nd.rgb);
      nd.spr = Math.round(clamp(nd.ct) * (PAL - 1));
      const exWant = nd.want && (nd.i === S.hover || nd.i === S.focus || nd.i === S.pin) ? 1 : 0;
      if (reduced) { nd.ex = exWant; nd.exv = 0; } else {
        nd.exv += (kx * (exWant - nd.ex) - cx * nd.exv) * dt; nd.ex += nd.exv * dt;
        if (exWant === 0 && nd.ex < 0.003 && Math.abs(nd.exv) < 0.05) { nd.ex = 0; nd.exv = 0; }
      }
      if (nd.ex > lensEx) { lensEx = nd.ex; lens = nd.i; }
      const lw = nd.want ? litWant(nd.i) : 0;
      nd.lit = reduced ? lw : damp(nd.lit, lw, 8, dt);
    }
    S.lens = lens;

    for (let i = 0; i < MAXN; i++) {
      for (let j = 0; j < MAXN; j++) {
        if (i === j) continue;
        const e = i * MAXN + j;
        if (EW[e]) {
          if (reduced) G[e] = 1;
          else if (ED[e] > 0) ED[e] -= dt;
          else if (G[e] < 1) G[e] = Math.min(1, G[e] + dt * 1.55);
        } else if (G[e] > 0) G[e] = reduced ? 0 : Math.max(0, G[e] - dt * 5);
        if (!EW[e] && G[e] <= 0) { H[e] = 0; continue; }
        const hw = edgeWant(i, j);
        H[e] = reduced ? hw : damp(H[e], hw, 9, dt);
      }
    }

    // the counting sweep runs on wall-clock time (the stage clock pauses off screen)
    S.sweepS = S.sweepAt ? (performance.now() - S.sweepAt) / 1000 : -1;
    if (S.sweepAt && (S.view !== 'links' || S.sweepS > SWEEP_DUR + 1.3)) { S.sweepAt = 0; S.sweepS = -1; }
    if (S.view === 'subsets' && S.playing && !reduced && S.subs.length) {
      S.subT += dt;
      const stepDur = clamp(14 / S.subs.length, 0.16, 1.1);
      if (S.subT >= stepDur) stepSubset(1);
    }
    if (S.view === 'routes' && S.route) {
      const hops = S.route.length - 1;
      if (reduced) S.routeU = hops;
      else if (S.routeU < hops) {
        const hopDur = hops > 4 ? 0.36 : 0.52;
        const prev = S.routeU;
        S.routeU = Math.min(hops, S.routeU + dt / hopDur);
        if (Math.floor(prev) < Math.floor(S.routeU) && S.routeU < hops) shock(S.route[Math.floor(S.routeU)], 0.35);
        if (S.routeU >= hops && !S.routeArrived) { S.routeArrived = true; shock(S.target, 0.9); }
      } else if (S.playing) {
        S.routeHold += dt;
        if (S.routeHold > (S.inquiry ? 1.5 : 0.85)) stepRoute(1);
      }
    }
    if (S.shocks.length && t - S.shocks[0].t0 > 1.4) S.shocks.shift();
  }

  // ---------------------------------------------------------------- geometry helpers
  function geom(e, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    X0[e] = a.x; Y0[e] = a.y; X1[e] = b.x; Y1[e] = b.y;
    CXa[e] = (a.x + b.x) / 2 - dy * S.bend;
    CYa[e] = (a.y + b.y) / 2 + dx * S.bend;
    T0[e] = Math.min(0.4, (S.r * Math.max(0, a.p) + 4) / len);
    T1[e] = Math.max(0.6, 1 - (S.r * Math.max(0, b.p) + 7) / len);
  }
  const px = (e, t) => { const u = 1 - t; return u * u * X0[e] + 2 * u * t * CXa[e] + t * t * X1[e]; };
  const py = (e, t) => { const u = 1 - t; return u * u * Y0[e] + 2 * u * t * CYa[e] + t * t * Y1[e]; };
  const tdx = (e, t) => 2 * (1 - t) * (CXa[e] - X0[e]) + 2 * t * (X1[e] - CXa[e]);
  const tdy = (e, t) => 2 * (1 - t) * (CYa[e] - Y0[e]) + 2 * t * (Y1[e] - CYa[e]);
  function sub(g, e, ta, tb) {
    const ua = 1 - ta, ub = 1 - tb;
    g.moveTo(ua * ua * X0[e] + 2 * ua * ta * CXa[e] + ta * ta * X1[e], ua * ua * Y0[e] + 2 * ua * ta * CYa[e] + ta * ta * Y1[e]);
    g.quadraticCurveTo(
      ua * ub * X0[e] + (ua * tb + ta * ub) * CXa[e] + ta * tb * X1[e],
      ua * ub * Y0[e] + (ua * tb + ta * ub) * CYa[e] + ta * tb * Y1[e],
      ub * ub * X0[e] + 2 * ub * tb * CXa[e] + tb * tb * X1[e],
      ub * ub * Y0[e] + 2 * ub * tb * CYa[e] + tb * tb * Y1[e],
    );
  }
  const grown = (e) => lerp(T0[e], T1[e], easeOut(G[e]));
  const live = (nd) => nd.p > 0.01;

  function arrow(g, e, size) {
    const t = T1[e];
    const x = px(e, t), y = py(e, t);
    const a = Math.atan2(tdy(e, t), tdx(e, t));
    g.moveTo(x - size * Math.cos(a - 0.42), y - size * Math.sin(a - 0.42));
    g.lineTo(x, y);
    g.lineTo(x - size * Math.cos(a + 0.42), y - size * Math.sin(a + 0.42));
  }

  // ---------------------------------------------------------------- render
  function draw(g, t, dt, s) {
    if (!s.visible) return; // off screen: drawn by its first frame on screen
    step(reduced ? 0 : dt, t);
    g.clearRect(0, 0, S.w, S.h);
    drawBackdrop(g, t);
    if (!S.assembled) return;
    drawEdges(g, t);
    drawRoute(g);
    drawPulses(g, t);
    drawWave(g);
    drawShocks(g, t);
    drawNodes(g, t);
    drawLabels(g);
    drawCount(g, t);
    drawLens(g, t);
  }

  // the counting sweep's read-out at the centre: k of n(n−1), then n × (n−1) = |E|
  function drawCount(g, t) {
    if (S.sweepS <= 0) return;
    const N = nLinks(S.n), u = S.sweepS / SWEEP_DUR;
    const a = clamp(Math.min(u * 6, (SWEEP_DUR + 1.3 - S.sweepS) / 0.45));
    if (a <= 0.01) return;
    const done = u >= 1;
    const big = done ? fmtInt(N) : fmtInt(Math.max(1, Math.min(N, Math.ceil(u * N))));
    const small = done ? `${S.n} × ${S.n - 1} = n(n−1)` : `of ${fmtInt(N)} interlinks`;
    const fb = S.small ? 24 : 30, fsm = S.small ? 10 : 11;
    g.save();
    g.globalAlpha = a;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `600 ${fsm}px "JetBrains Mono", ui-monospace, monospace`;
    const w = Math.max(g.measureText(small).width + 26, fb * 2.4), h = fb + fsm + 26;
    const x = S.cx, y = S.cy;
    g.beginPath();
    if (g.roundRect) g.roundRect(x - w / 2, y - h / 2, w, h, 12); else g.rect(x - w / 2, y - h / 2, w, h);
    g.fillStyle = 'rgba(5,7,15,0.82)'; g.fill();
    g.lineWidth = 1; g.strokeStyle = done ? 'rgba(168,144,255,0.75)' : 'rgba(160,180,255,0.28)'; g.stroke();
    g.font = `600 ${fb}px Unbounded, "Space Grotesk", sans-serif`;
    g.fillStyle = done ? '#e6e0ff' : '#eef1fa';
    g.fillText(big, x, y - fsm * 0.55 - 2);
    g.font = `500 ${fsm}px "JetBrains Mono", ui-monospace, monospace`;
    g.fillStyle = done ? 'rgba(168,144,255,0.95)' : 'rgba(185,192,214,0.85)';
    g.fillText(small, x, y + fb * 0.5 + 1);
    g.restore();
  }

  function drawBackdrop(g, t) {
    const { cx, cy, R } = S;
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(160,180,255,0.055)';
    g.beginPath(); g.arc(cx, cy, R * 0.5, 0, TAU); g.stroke();
    g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke();
    const rr = R + (S.small ? 30 : 46);
    const rot = (reduced ? 0 : t * 0.02) + S.rot;
    g.beginPath();
    for (let k = 0; k < 120; k++) {
      const a = rot + (k * TAU) / 120, l = k % 10 === 0 ? 7 : k % 5 === 0 ? 4 : 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      g.moveTo(cx + ca * rr, cy + sa * rr); g.lineTo(cx + ca * (rr + l), cy + sa * (rr + l));
    }
    g.strokeStyle = 'rgba(160,180,255,0.26)'; g.stroke();
    g.beginPath(); g.arc(cx, cy, rr - 4, 0, TAU);
    g.strokeStyle = 'rgba(160,180,255,0.07)'; g.stroke();
    // a slow sweep along the dial track: the instrument is live
    if (!reduced) {
      const a = t * 0.35 + S.rot;
      g.beginPath(); g.arc(cx, cy, rr - 4, a, a + 0.42);
      g.strokeStyle = 'rgba(140,107,255,0.5)'; g.lineWidth = 1.4; g.stroke();
      g.lineWidth = 1;
    }
  }

  function drawEdges(g, t) {
    const fam = FAM();
    for (const a of nodes) {
      if (!live(a)) continue;
      for (const b of nodes) {
        if (a === b || !live(b)) continue;
        const e = a.i * MAXN + b.i;
        if (G[e] > 0) geom(e, a, b);
      }
    }
    // base pass: every interlink, batched per source colour
    g.lineWidth = S.view === 'links' ? (S.small ? 0.85 : 1.05) : (S.small ? 0.7 : 0.85);
    if (fam.dash) { g.setLineDash(fam.dash); g.lineDashOffset = reduced ? 0 : -t * 16; }
    for (const a of nodes) {
      if (!live(a)) continue;
      g.beginPath();
      let any = false;
      for (const b of nodes) {
        if (a === b || !live(b)) continue;
        const e = a.i * MAXN + b.i;
        if (G[e] <= 0.002) continue;
        sub(g, e, T0[e], grown(e)); any = true;
        if (reduced) arrow(g, e, 4.5);
      }
      if (any) {
        g.strokeStyle = rgbStr(a.rgb, (S.base * (0.55 + 0.45 * a.lit) * clamp(a.p)).toFixed(3));
        g.stroke();
      }
    }
    g.setLineDash([]);
    // highlight pass: additive, gradient from source to target colour
    g.globalCompositeOperation = 'lighter';
    for (const a of nodes) {
      if (!live(a)) continue;
      for (const b of nodes) {
        if (a === b || !live(b)) continue;
        const e = a.i * MAXN + b.i;
        const h = H[e];
        if (h < 0.02 || G[e] <= 0.002) continue;
        const grad = g.createLinearGradient(X0[e], Y0[e], X1[e], Y1[e]);
        grad.addColorStop(0, rgbStr(a.rgb)); grad.addColorStop(1, rgbStr(b.rgb));
        g.strokeStyle = grad;
        if (fam.hiDash) { g.setLineDash(fam.hiDash); g.lineDashOffset = reduced ? 0 : -t * 22; }
        g.beginPath(); sub(g, e, T0[e], grown(e));
        g.globalAlpha = 0.11 * h; g.lineWidth = 7; g.stroke();
        g.globalAlpha = 0.9 * h; g.lineWidth = 0.9 + 1.4 * h; g.stroke();
        g.setLineDash([]);
        if (G[e] > 0.97) {
          g.beginPath(); arrow(g, e, 6 + 2 * h);
          g.globalAlpha = h; g.lineWidth = 1.4; g.strokeStyle = rgbStr(b.rgb); g.stroke();
        }
        if (fam.layers && h > 0.25 && G[e] > 0.97) {
          // MLP: two hidden layers marked on the link
          for (const lt of [0.38, 0.62]) {
            const tt = lerp(T0[e], T1[e], lt);
            g.beginPath(); g.arc(px(e, tt), py(e, tt), 2.6, 0, TAU);
            g.globalAlpha = 0.85 * h; g.lineWidth = 1; g.strokeStyle = '#eef1fa'; g.stroke();
          }
        }
        if (fam.wobble && h > 0.25 && G[e] > 0.97) {
          // CNN-RNN: a recurrence loop riding on the link
          const tt = lerp(T0[e], T1[e], 0.5);
          const dx = tdx(e, tt), dy = tdy(e, tt), l = Math.hypot(dx, dy) || 1;
          const ox = px(e, tt) - (dy / l) * 9, oy = py(e, tt) + (dx / l) * 9;
          const a0 = reduced ? 0 : -t * 3, a1 = a0 + 4.6, rr = 4.2;
          const ex = ox + Math.cos(a1) * rr, ey = oy + Math.sin(a1) * rr;
          const ta = a1 + Math.PI / 2; // tangent direction at the arc end
          g.beginPath(); g.arc(ox, oy, rr, a0, a1);
          g.moveTo(ex - Math.cos(ta - 0.5) * 3, ey - Math.sin(ta - 0.5) * 3); g.lineTo(ex, ey); g.lineTo(ex - Math.cos(ta + 0.5) * 3, ey - Math.sin(ta + 0.5) * 3);
          g.globalAlpha = 0.9 * h; g.lineWidth = 1.1; g.strokeStyle = rgbStr(a.rgb); g.stroke();
        }
      }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  function drawPulses(g, t) {
    const fam = FAM();
    const spr = fam.square ? SQ : DOT;
    g.globalCompositeOperation = 'lighter';
    const baseSize = S.small ? 11 : 13;
    for (const a of nodes) {
      if (!live(a)) continue;
      const sprite = spr[a.spr];
      for (const b of nodes) {
        if (a === b || !live(b)) continue;
        const e = a.i * MAXN + b.i;
        if (G[e] <= 0.02) continue;
        const h = H[e];
        const alpha = S.base * 1.7 * (0.5 + 0.5 * a.lit) + h * 0.95;
        if (alpha < 0.02) continue;
        const cnt = fam.count + (h > 0.5 ? 1 : 0);
        const spd = fam.speed * (1 + h * 0.75);
        const size = baseSize * (0.7 + h * 0.7);
        const reach = easeOut(G[e]);
        for (let k = 0; k < cnt; k++) {
          const ph = reduced ? (k + 0.5) / cnt : fract(t * spd + SEED[e] + k / cnt);
          for (let bb = 0; bb < fam.burst; bb++) {
            const p = ph - bb * 0.05;
            if (p <= 0 || p >= reach) continue;
            const tt = lerp(T0[e], T1[e], p);
            let x = px(e, tt), y = py(e, tt);
            if (fam.wobble) {
              const dx = tdx(e, tt), dy = tdy(e, tt), l = Math.hypot(dx, dy) || 1;
              const w = Math.sin(p * TAU * 2.5 - (reduced ? 0 : t * 3)) * (1.8 + 2.6 * h);
              x += (-dy / l) * w; y += (dx / l) * w;
            }
            let al = alpha * Math.sin(Math.PI * p) ** 0.5;
            if (fam.layers) al *= 1 + 1.5 * (bump(p, 0.38) + bump(p, 0.62));
            const sz = size * (bb ? 0.78 : 1);
            g.globalAlpha = Math.min(1, al);
            g.drawImage(sprite, x - sz / 2, y - sz / 2, sz, sz);
            if (fam.wobble && h > 0.4 && !reduced) {
              // short memory trail for the recurrent family
              for (let tr = 1; tr <= 2; tr++) {
                const p2 = p - tr * 0.022;
                if (p2 <= 0) break;
                const t2 = lerp(T0[e], T1[e], p2);
                const dx = tdx(e, t2), dy = tdy(e, t2), l = Math.hypot(dx, dy) || 1;
                const w = Math.sin(p2 * TAU * 2.5 - t * 3) * (1.8 + 2.6 * h);
                const s2 = sz * (1 - tr * 0.22);
                g.globalAlpha = Math.min(1, al) * (0.45 / tr);
                g.drawImage(sprite, px(e, t2) + (-dy / l) * w - s2 / 2, py(e, t2) + (dx / l) * w - s2 / 2, s2, s2);
              }
            }
          }
        }
      }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  function drawWave(g) {
    if (S.wave >= 1 || reduced) return;
    const w = easeInOut(S.wave), fade = (1 - S.wave) ** 1.2;
    g.globalCompositeOperation = 'lighter';
    const sz = S.small ? 16 : 20;
    for (const a of nodes) {
      if (!live(a)) continue;
      for (const b of nodes) {
        if (a === b || !live(b)) continue;
        const e = a.i * MAXN + b.i;
        if (G[e] < 0.9) continue;
        const tt = lerp(T0[e], T1[e], w);
        g.globalAlpha = 0.85 * fade;
        g.drawImage(WHITE, px(e, tt) - sz / 2, py(e, tt) - sz / 2, sz, sz);
      }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  function drawRoute(g) {
    if (S.view !== 'routes' || !S.route) return;
    const r = S.route, hops = r.length - 1;
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < hops; k++) {
      const e = r[k] * MAXN + r[k + 1];
      if (G[e] < 0.6) continue;
      const f = clamp(S.routeU - k);
      if (f <= 0) break;
      const tb = lerp(T0[e], T1[e], f);
      g.beginPath(); sub(g, e, T0[e], tb);
      g.strokeStyle = '#ffffff'; g.globalAlpha = 0.18; g.lineWidth = 8; g.stroke();
      g.globalAlpha = 0.95; g.lineWidth = 2; g.stroke();
      if (f < 1) {
        const sz = S.small ? 26 : 32;
        g.globalAlpha = 1;
        g.drawImage(WHITE, px(e, tb) - sz / 2, py(e, tb) - sz / 2, sz, sz);
        g.drawImage(DOT[nodes[r[k]].spr], px(e, tb) - sz, py(e, tb) - sz, sz * 2, sz * 2);
      }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  function drawShocks(g, t) {
    if (!S.shocks.length) return;
    for (const sh of S.shocks) {
      const nd = nodes[sh.i];
      if (!live(nd)) continue;
      const u = (t - sh.t0) / 1.2;
      if (u < 0 || u > 1) continue;
      const rad = S.r + 8 + (S.small ? 50 : 76) * easeOut(u) * sh.s;
      g.beginPath(); g.arc(nd.x, nd.y, rad, 0, TAU);
      g.strokeStyle = rgbStr(sh.i === S.target ? [168, 144, 255] : nd.rgb, ((1 - u) ** 2 * 0.85 * Math.min(1, sh.s)).toFixed(3));
      g.lineWidth = 0.6 + 1.6 * (1 - u);
      g.stroke();
    }
  }

  function drawNodes(g, t) {
    const order = [];
    for (const nd of nodes) if (live(nd) && nd.i !== S.target && nd.i !== S.hover) order.push(nd);
    if (live(nodes[S.target]) && S.target !== S.hover) order.push(nodes[S.target]);
    if (S.hover >= 0 && live(nodes[S.hover])) order.push(nodes[S.hover]);
    for (const nd of order) drawNode(g, nd, t);
  }

  function drawNode(g, nd, t) {
    const isT = nd.i === S.target, isH = nd.i === S.hover || nd.i === S.focus;
    const sc = Math.max(0, nd.p);
    const r = S.r * sc * (1 + (isH ? 0.2 : 0) + (isT ? 0.14 : 0));
    if (r < 0.4) return;
    const vis = clamp(nd.p);
    const a = vis * (0.3 + 0.7 * nd.lit);
    // halo
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (0.16 + 0.5 * nd.lit) * vis;
    const hs = r * (isT ? 6.4 : 4.6);
    g.drawImage(DOT[nd.spr], nd.x - hs / 2, nd.y - hs / 2, hs, hs);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    // body
    g.beginPath(); g.arc(nd.x, nd.y, r, 0, TAU);
    g.fillStyle = '#060814'; g.fill();
    g.lineWidth = 1.3; g.strokeStyle = rgbStr(nd.rgb, a.toFixed(3)); g.stroke();
    // intralink glyph: two arcs chasing each other inside the vertex (bidirectional intralink)
    const ph = reduced ? nd.seed : t * 1.6 + nd.seed;
    g.lineWidth = 1.2; g.strokeStyle = rgbStr(nd.rgb, (0.35 + 0.65 * a).toFixed(3));
    g.beginPath(); g.arc(nd.x, nd.y, r * 0.56, ph, ph + 2.2); g.stroke();
    g.beginPath(); g.arc(nd.x, nd.y, r * 0.56, -ph + Math.PI, -ph + Math.PI + 2.2); g.stroke();
    g.beginPath(); g.arc(nd.x, nd.y, Math.max(1, r * 0.13), 0, TAU); g.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`; g.fill();
    if (isT) {
      const ro = r + 6;
      g.beginPath(); g.arc(nd.x, nd.y, ro, 0, TAU);
      g.strokeStyle = `rgba(168,144,255,${(0.9 * vis).toFixed(3)})`; g.lineWidth = 1.2; g.stroke();
      const sp = reduced ? 0 : t * 0.9;
      g.lineWidth = 2;
      for (let k2 = 0; k2 < 3; k2++) {
        const a0 = sp + (k2 * TAU) / 3;
        g.beginPath(); g.arc(nd.x, nd.y, ro + 5, a0, a0 + 0.55); g.stroke();
      }
      if (!reduced) {
        const u = fract(t * 0.55);
        g.beginPath(); g.arc(nd.x, nd.y, ro + 4 + u * 22, 0, TAU);
        g.strokeStyle = `rgba(168,144,255,${((1 - u) * 0.45 * vis).toFixed(3)})`; g.lineWidth = 1; g.stroke();
      }
    }
    if (isH && nd.ex < 0.4) {
      // reticle
      const d = r + 10, l = 5;
      g.strokeStyle = 'rgba(238,241,250,0.85)'; g.lineWidth = 1;
      g.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        g.moveTo(nd.x + sx * d, nd.y + sy * (d - l)); g.lineTo(nd.x + sx * d, nd.y + sy * d); g.lineTo(nd.x + sx * (d - l), nd.y + sy * d);
      }
      g.stroke();
    }
  }

  function drawLabels(g) {
    const f = S.small ? 10 : 11;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const nd of nodes) {
      if (!live(nd) || nd.p < 0.25) continue;
      const isT = nd.i === S.target;
      const dx = nd.x - S.cx, dy = nd.y - S.cy, l = Math.hypot(dx, dy) || 1;
      const ux = dx / l, uy = dy / l;
      const d = S.r * 1.25 + (isT ? 22 : 15);
      const x = nd.x + ux * d, y = nd.y + uy * d;
      const vis = clamp(nd.p);
      g.font = `${isT ? 600 : 500} ${f}px "JetBrains Mono", ui-monospace, monospace`;
      g.fillStyle = isT ? `rgba(238,241,250,${vis})` : `rgba(185,192,214,${(vis * (0.35 + 0.65 * nd.lit)).toFixed(3)})`;
      g.fillText(name(nd.i), x, y);
      let tag = '';
      if (isT) tag = 'TARGET';
      else if (S.inquiry && (nd.i === 0 || nd.i === 1)) tag = 'SOURCE';
      if (tag) {
        g.font = `600 ${f - 1}px "JetBrains Mono", ui-monospace, monospace`;
        g.fillStyle = isT ? `rgba(168,144,255,${vis})` : `rgba(77,243,255,${(0.85 * vis).toFixed(3)})`;
        g.fillText(tag, x, y + (uy >= -0.2 ? 13 : -13));
      }
    }
  }

  function drawLens(g, t) {
    if (S.lens < 0) return;
    const nd = nodes[S.lens];
    if (!live(nd)) return;
    const e = clamp(nd.ex, 0, 1.12);
    if (e < 0.02) return;
    const L = lerp(S.r, S.lensMax, e);
    const x = clamp(nd.x, L + 10, S.w - L - 10), y = clamp(nd.y, L + 10, S.h - L - 10);
    // glow + body
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.5 * clamp(e);
    g.drawImage(DOT[nd.spr], x - L * 1.9, y - L * 1.9, L * 3.8, L * 3.8);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.beginPath(); g.arc(x, y, L, 0, TAU);
    g.fillStyle = 'rgba(5,7,15,0.95)'; g.fill();
    g.lineWidth = 1.3; g.strokeStyle = rgbStr(nd.rgb, 0.9); g.stroke();
    // tick ring
    const rot = reduced ? 0 : t * 0.5;
    g.beginPath();
    for (let k = 0; k < 48; k++) {
      const a = rot + (k * TAU) / 48, l = k % 4 === 0 ? 4 : 2;
      g.moveTo(x + Math.cos(a) * (L - 3), y + Math.sin(a) * (L - 3));
      g.lineTo(x + Math.cos(a) * (L - 3 - l), y + Math.sin(a) * (L - 3 - l));
    }
    g.strokeStyle = rgbStr(nd.rgb, 0.35); g.lineWidth = 1; g.stroke();
    const vis = clamp((e - 0.35) / 0.6);
    if (vis <= 0) return;
    g.save();
    g.globalAlpha = vis;
    codec(g, x, y, L, nd, t);
    g.restore();
  }

  // the intralink, opened: observation (order −1) → encoder → code → decoder → reconstruction
  function codec(g, x, y, L, nd, t) {
    const sc = L / 80;
    const cell = 7.4 * sc, gap = 1.8 * sc, gw = 3 * cell + 2 * gap;
    const colX = [-0.6, -0.3, 0, 0.3, 0.6].map((v) => x + v * L);
    const encY = [-15, 0, 15].map((v) => y + v * sc);
    const codeY = [-7.5, 7.5].map((v) => y + v * sc);
    const rgb = nd.rgb;
    const cyc = reduced ? 0.75 : fract(t * 0.42 + nd.seed);
    // wires
    g.lineWidth = 0.6;
    g.strokeStyle = 'rgba(160,180,255,0.18)';
    g.beginPath();
    const gridR = colX[0] + gw / 2, gridL = colX[4] - gw / 2;
    for (let r2 = 0; r2 < 3; r2++) {
      const yy = y + (r2 - 1) * (cell + gap);
      for (const ey of encY) { g.moveTo(gridR, yy); g.lineTo(colX[1], ey); }
      for (const ey of encY) { g.moveTo(colX[3], ey); g.lineTo(gridL, yy); }
    }
    for (const ey of encY) for (const cy of codeY) { g.moveTo(colX[1], ey); g.lineTo(colX[2], cy); g.moveTo(colX[2], cy); g.lineTo(colX[3], ey); }
    g.stroke();
    // grids
    for (let r2 = 0; r2 < 3; r2++) {
      for (let c2 = 0; c2 < 3; c2++) {
        const v = nd.obs[r2 * 3 + c2];
        const gx = colX[0] - gw / 2 + c2 * (cell + gap), gy = y - gw / 2 + r2 * (cell + gap);
        g.fillStyle = rgbStr(rgb, (0.15 + 0.85 * v).toFixed(3));
        g.fillRect(gx, gy, cell, cell);
        const k = r2 * 3 + c2;
        const arrive = clamp((cyc - 0.62 - k * 0.025) * 6);
        const rx = colX[4] - gw / 2 + c2 * (cell + gap);
        g.fillStyle = rgbStr(rgb, ((0.08 + 0.8 * v) * arrive + 0.06).toFixed(3));
        g.fillRect(rx, gy, cell, cell);
      }
    }
    // neurons
    const neuron = (cx, cy, rad, fill) => {
      g.beginPath(); g.arc(cx, cy, rad, 0, TAU);
      g.fillStyle = fill; g.fill();
      g.lineWidth = 1; g.strokeStyle = rgbStr(rgb, 0.9); g.stroke();
    };
    for (const ey of encY) neuron(colX[1], ey, 3.4 * sc, '#0a0d1c');
    for (const ey of encY) neuron(colX[3], ey, 3.4 * sc, '#0a0d1c');
    const beat = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t * 5);
    for (const cy of codeY) neuron(colX[2], cy, (4.2 + 1.2 * beat) * sc, rgbStr(rgb, 0.55));
    // particles: obs → enc → code → dec → recon
    if (!reduced) {
      g.globalCompositeOperation = 'lighter';
      const sz = 9 * sc;
      for (let k = 0; k < 5; k++) {
        const u = fract(t * 0.42 + nd.seed + k * 0.2);
        const r0 = k % 3, e0 = (k * 2) % 3, c0 = k % 2, d0 = (k + 1) % 3, r1 = (k * 2 + 1) % 3;
        const pts = [[gridR, y + (r0 - 1) * (cell + gap)], [colX[1], encY[e0]], [colX[2], codeY[c0]], [colX[3], encY[d0]], [gridL, y + (r1 - 1) * (cell + gap)]];
        const s4 = u * 4, seg = Math.min(3, Math.floor(s4)), f = s4 - seg;
        const qx = lerp(pts[seg][0], pts[seg + 1][0], f), qy = lerp(pts[seg][1], pts[seg + 1][1], f);
        g.globalAlpha = 0.9 * Math.sin(Math.PI * u) ** 0.4;
        g.drawImage(WHITE, qx - sz / 2, qy - sz / 2, sz, sz);
      }
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    }
    // captions
    const fs = clamp(8.8 * sc, 10, 12);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `600 ${fs + 0.5}px "JetBrains Mono", ui-monospace, monospace`;
    g.fillStyle = 'rgba(238,241,250,0.92)';
    g.fillText(`INTRALINK ${name(nd.i)}`, x, y - L * 0.56);
    g.font = `500 ${fs}px "JetBrains Mono", ui-monospace, monospace`;
    g.fillStyle = rgbStr(rgb, 0.95);
    g.fillText(g.measureText('ENCODE → CODE → DECODE').width < L * 1.7 ? 'ENCODE → CODE → DECODE' : 'ENCODE → DECODE', x, y - L * 0.38);
    g.fillStyle = 'rgba(185,192,214,0.75)';
    g.fillText(`obs ${name(nd.i)}⁻¹`, colX[0], y + L * 0.4);
    g.fillText('code', colX[2], y + L * 0.4);
    g.fillText('recon', colX[4], y + L * 0.4);
  }

  // ---------------------------------------------------------------- DOM rendering
  function tweenStat(key, to, from) {
    const tile = statTiles[key];
    const node = tile && $('[data-v]', tile);
    if (!node) return;
    const start = from ?? statVals[key];
    statVals[key] = to;
    tile.classList.toggle('is-long', fmtInt(to).length > 7);
    if (reduced || !gsap || start === to) { node.textContent = fmtInt(to); return; }
    node.__tw?.kill?.();
    const o = { v: start };
    node.__tw = gsap.to(o, { v: to, duration: 1.1, ease: 'power3.out', onUpdate: () => { node.textContent = fmtInt(o.v); } });
    tile.classList.remove('is-bump');
    void tile.offsetWidth; // restart the bump animation
    tile.classList.add('is-bump');
  }

  let lastOrdinal = '';
  function renderCountsDOM(intro = false) {
    const n = S.n;
    if (nOut) nOut.textContent = String(n);
    if (nInput && +nInput.value !== n) { nInput.value = String(n); nInput.style.setProperty('--pct', `${((n - 3) / 9) * 100}%`); }
    const set = (node, v) => { if (node) node.textContent = v; };
    set(hud('n'), String(n));
    set(hud('links'), fmtInt(nLinks(n)));
    set(hud('pairs'), `${fmtInt(nLinks(n) / 2)} × 2`);
    if (sigEl) sigEl.innerHTML = `<i class="nocase">n</i> = ${n} · ${fmtInt(nLinks(n))} interlinks`;
    const ord = ORDINAL[n] || `${n}th`;
    if (ordEl && ord !== lastOrdinal) {
      lastOrdinal = ord;
      if (!reduced && gsap && window.ScrambleTextPlugin) gsap.to(ordEl, { duration: 0.7, scrambleText: { text: ord, chars: 'abcdefghijklmnopqrstuvwxyz', speed: 0.7 }, overwrite: true });
      else ordEl.textContent = ord;
    }
    const from = intro ? 0 : undefined;
    tweenStat('n', n, from);
    tweenStat('links', nLinks(n), from);
    tweenStat('subsets', nSubsets(n), from);
    tweenStat('routes', nPaths(n), from);
  }

  function buildChips() {
    if (!chipList) return;
    const existing = $$('.star-chip', chipList);
    existing.forEach((b) => { if (+b.dataset.i >= S.n) b.remove(); });
    for (let i = 0; i < S.n; i++) {
      let b = chipList.querySelector(`.star-chip[data-i="${i}"]`);
      if (!b) {
        b = el('button', { type: 'button', class: 'star-chip', 'data-i': String(i), 'data-cursor': 'target', 'aria-pressed': 'false' }, [el('i', { 'aria-hidden': 'true' }), name(i)]);
        b.style.setProperty('--k', String(Math.max(0, i - existing.length)));
        chipList.append(b);
      }
      const c = mix(S.n > 1 ? i / (S.n - 1) : 0, [0, 0, 0]);
      b.style.setProperty('--c', rgbStr(c));
      b.setAttribute('aria-label', `Make ${name(i)} the target`);
    }
  }

  function renderTargetDOM() {
    const T = S.target;
    const tEl = out('target'), sub = out('target-sub');
    if (tEl) tEl.textContent = name(T);
    if (sub) sub.innerHTML = S.inquiry ? 'inquiry · access to D1 and D2' : `D<sub>T</sub> · inferred from ${S.n - 1} data nodes`;
    const setO = (k, v) => { const o = out(k); if (o) o.textContent = v; };
    setO('split-in', fmtInt(S.n - 1));
    setO('split-out', fmtInt(S.n - 1));
    setO('split-rest', fmtInt((S.n - 1) * (S.n - 2)));
    const hT = hud('target');
    if (hT) hT.textContent = name(T);
    if (chipList) $$('.star-chip', chipList).forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.i === T)));
    const cnt = out('in-count');
    if (cnt) cnt.textContent = String(S.n - 1);
    const list = out('in-list');
    if (list) {
      if (S.focusIn) { S.focus = -1; S.focusIn = false; } // the hovered chip is about to be replaced
      list.textContent = '';
      S.src.forEach((i, k) => {
        const c = mix(S.n > 1 ? i / (S.n - 1) : 0, [0, 0, 0]);
        const chip = el('span', { class: 'star-ichip', 'data-i': String(i) }, [el('i', { 'aria-hidden': 'true' }), `${name(i)} → ${name(T)}`]);
        chip.style.setProperty('--c', rgbStr(c));
        chip.style.setProperty('--k', String(k));
        list.append(chip);
      });
    }
    builderEl?.classList.toggle('is-inquiry', S.inquiry);
  }

  function renderFamilyDOM() {
    const f = FAM();
    const set = (k, v) => { const n = out(k); if (n) n.textContent = v; };
    set('fam-name', f.name);
    set('fam-desc', f.desc);
    const fc = out('fam-cite');
    if (fc) fc.innerHTML = f.cite;
    const hf = hud('family');
    if (hf) hf.textContent = f.name;
  }

  function renderViewDOM() {
    panels.forEach((p) => {
      const v = p.dataset.panel;
      p.hidden = v !== S.view;
    });
    const map = { links: 'links', subsets: 'subsets', routes: 'routes' };
    Object.entries(statTiles).forEach(([k, tile]) => tile.classList.toggle('is-active', k === map[S.view]));
    renderPlayDOM();
    renderSequenceDOM();
    builderEl?.classList.toggle('is-inquiry', S.inquiry);
  }

  function renderPlayDOM() {
    $$('.star-play', insp).forEach((b) => {
      b.hidden = reduced;
      b.textContent = S.playing ? 'Pause' : 'Play';
      b.setAttribute('aria-label', S.playing ? 'Pause the sequence' : 'Play the sequence');
    });
  }

  function renderSequenceDOM() {
    if (S.view === 'subsets') renderSubsetDOM(true);
    if (S.view === 'routes') renderRouteDOM(true);
  }

  function renderSubsetDOM(rebuild = false) {
    const bits = out('bits');
    if (bits && (rebuild || bits.childElementCount !== S.src.length)) {
      bits.textContent = '';
      S.src.forEach((i) => {
        const c = mix(S.n > 1 ? i / (S.n - 1) : 0, [0, 0, 0]);
        const b = el('span', { class: 'star-bit' }, [name(i)]);
        b.style.setProperty('--c', rgbStr(c));
        bits.append(b);
      });
    }
    const mask = S.subs[S.subIdx] || 0;
    if (bits) Array.from(bits.children).forEach((b, k) => b.classList.toggle('is-on', ((mask >> k) & 1) === 1));
    const members = S.src.filter((_, k) => ((mask >> k) & 1) === 1).map(name);
    const expr = out('sub-expr');
    if (expr) expr.textContent = `${name(S.target)} ← ${members.length === 1 ? members[0] : `(${members.join(', ')})`}`;
    const kk = out('sub-k');
    if (kk) kk.textContent = `${fmtInt(S.subIdx + 1)} / ${fmtInt(S.subs.length)}`;
  }

  function composition(path) {
    const parts = [];
    for (let k = path.length - 2; k >= 0; k--) parts.push(`T<sub>${path[k] + 1}→${path[k + 1] + 1}</sub>`);
    return `${parts.join(' ∘ ')} (z<sub>${path[0] + 1}</sub>)`;
  }

  function renderRouteDOM(rebuild = false) {
    const hist = out('hist');
    const r = S.route;
    const title = out('route-title');
    const note = out('route-note');
    if (hist && rebuild) {
      hist.textContent = '';
      if (S.inquiry) {
        const ul = el('ul', { class: 'star-inq', role: 'list' });
        INQUIRY.forEach((row, k) => {
          const li = el('li', { 'data-k': String(k) }, [
            el('span', {}, [row.path.map(name).join(' → ')]),
            el('span', { class: 'star-inq__bar' }, [el('i', {})]),
            el('b', {}, [row.mse.toFixed(5)]),
          ]);
          li.style.setProperty('--v', (row.mse / INQ_MAX).toFixed(4));
          ul.append(li);
        });
        hist.append(ul);
        hist.classList.remove('is-dense');
        hist.style.height = 'auto';
      } else {
        hist.style.height = '';
        const counts = pathCounts(S.n);
        hist.classList.toggle('is-dense', counts.length >= 9);
        const lmax = Math.log10(Math.max(...counts) + 1);
        counts.forEach((c, k) => {
          const h = 12 + 88 * (Math.log10(c + 1) / (lmax || 1));
          const bar = el('div', { class: 'star-hbar', 'data-k': String(k + 1) }, [
            el('span', { class: 'star-hbar__v' }, [short(c)]),
            el('span', { class: 'star-hbar__b' }),
            el('span', { class: 'star-hbar__k' }, [`k${k + 1}`]),
          ]);
          bar.style.setProperty('--h', `${h.toFixed(1)}%`);
          hist.append(bar);
        });
      }
    }
    if (title) title.innerHTML = S.inquiry ? 'Inquiry · <abbr title="CREATION__CONSTRUCTION_CYCLE_2.pdf">C2</abbr> · p. 16' : 'Paths into D<sub>T</sub>';
    if (note) {
      note.innerHTML = S.inquiry
        ? 'Held-out MSE per named route, Cycle 24 (run complete-5-131). Two-hop routes accumulate error; all four, calibrated: 0.0669 NRMSE.'
        : 'A route composes fitted translations of the original source, link by link. Bars: simple paths of each length <i>k</i> (log scale).';
    }
    if (!r) return;
    const hops = r.length - 1;
    if (hist) {
      if (S.inquiry) $$('li', hist).forEach((li) => li.classList.toggle('is-on', +li.dataset.k === S.routeIdx));
      else $$('.star-hbar', hist).forEach((b) => b.classList.toggle('is-on', +b.dataset.k === hops));
    }
    const expr = out('route-expr');
    if (expr) expr.textContent = r.map(name).join(' → ');
    const comp = out('route-comp');
    if (comp) comp.innerHTML = composition(r);
    const kk = out('route-k');
    if (kk) {
      const total = nPaths(S.n);
      kk.textContent = S.inquiry ? `${S.routeIdx + 1} / ${INQUIRY.length}` : S.routes ? `${S.routeIdx + 1} / ${fmtInt(S.routes.length)}` : `sampled · ${fmtInt(total)}`;
    }
  }

  // ---------------------------------------------------------------- scroll choreography
  const triggers = [];
  if (!reduced && ST) {
    triggers.push(ST.create({
      trigger: stageEl, start: 'top bottom', end: 'bottom top',
      onUpdate: (self) => { S.rotT = (self.progress - 0.5) * 0.75; },
    }));
  }
  const fig = q('.star-fig1__svg');
  let figTl = null;
  if (fig && !reduced && gsap && ST) {
    const fe = $$('.e', fig), fh = $$('.h', fig), fn = $$('.n', fig);
    gsap.set(fe, { strokeDashoffset: 1 });
    gsap.set(fh, { opacity: 0 });
    gsap.set(fn, { scale: 0, transformOrigin: '50% 50%' });
    figTl = gsap.timeline({ scrollTrigger: { trigger: fig, start: 'top 88%', end: 'bottom 45%', scrub: 0.8 } });
    figTl.to(fn, { scale: 1, stagger: 0.08, duration: 0.3, ease: 'back.out(2.2)' }, 0)
      .to(fe, { strokeDashoffset: 0, stagger: 0.03, duration: 0.35, ease: 'none' }, 0.25)
      .to(fh, { opacity: 1, stagger: 0.03, duration: 0.08 }, 0.5);
  }

  // the long C2P p. 3 formula scrolls sideways on phones: its fade follows the side that has more to read
  const longEq = q('.star-nota__eq--long .math-display');
  const onEqScroll = () => {
    const max = longEq.scrollWidth - longEq.clientWidth, x = longEq.scrollLeft;
    longEq.classList.toggle('is-mid', max > 2 && x > 2 && x < max - 2);
    longEq.classList.toggle('is-end', max > 2 && x >= max - 2);
  };
  longEq?.addEventListener('scroll', onEqScroll, { passive: true });

  const ios = [];
  // assemble the star when the stage is well in view
  const ioStage = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { assemble(); ioStage.disconnect(); }
  }, { threshold: 0.3 });
  if (reduced) assemble(); else ioStage.observe(stageEl);
  ios.push(ioStage);
  // card diagrams only animate while visible
  const duo = q('.star-duo');
  if (duo) {
    const ioDuo = new IntersectionObserver((es) => duo.classList.toggle('is-live', es[es.length - 1].isIntersecting), { rootMargin: '80px 0px' });
    ioDuo.observe(duo);
    ios.push(ioDuo);
  }

  // ---------------------------------------------------------------- initial DOM
  rebuildSequences();
  buildChips();
  renderTargetDOM();
  renderFamilyDOM();
  renderViewDOM();
  renderPlayDOM();

  // read-only probe for automated checks (node positions in canvas pixels)
  Object.defineProperty(section, '__star', {
    configurable: true,
    value: { nodes: () => nodes.filter((nd) => nd.want).map((nd) => ({ i: nd.i, x: nd.x, y: nd.y, p: nd.p })), state: () => ({ n: S.n, target: S.target, view: S.view, family: S.family, inquiry: S.inquiry }) },
  });

  return {
    destroy() {
      stage.destroy();
      triggers.forEach((t) => t.kill());
      figTl?.scrollTrigger?.kill();
      figTl?.kill();
      longEq?.removeEventListener('scroll', onEqScroll);
      ios.forEach((o) => o.disconnect());
    },
  };
}
