// Chapter 17 — Library · the document constellation, the code panel and the closing orbit.
//
// Constellation: every document of the three source repositories drawn as a
// real cover on a star map. Two repository orbits overlap like a Venn diagram:
// Claude-CCycleI-2 (one upload of five core files) and Creation-CCycleI-24-PRIME
// (documents, reports and code). The four byte-identical core files (same md5
// in both clones) sit in the overlap; the Final Proposal is a binary star whose
// two editions straddle it. Beside them a band holds Claude-CCycleI-2-Result1,
// which shares no file with the others: its report (PDF + Markdown) and four
// Markdown documents. A cover's size and the stack behind it grow with its page
// count (Markdown: its file count). Lines show documented relations only:
//   implemented in  — results/source-inventory.json (Cycle PRIME, five proposal
//                     PDFs) and results/cycle24-inventory.json (Cycle 24, the
//                     final proposal and CrossDL Derivatives II)
//   in Result1      — Result1's README and docs/IMPLEMENTATION_PLAN.md: it
//                     implements the five documents of Claude-CCycleI-2
//   asked for       — CREATION_CONSTRUCTION_CYCLE_2_PRIME p. 10 asks for the
//                     matrix algebra that docs/matrix_algebra/ generates
//   reprinted in    — each technical report reprints the one before it
//   same title      — the WORMPROPAGATION FOR TRAINING THE DLCOSMOS running title
//   two editions    — FINAL_PROPOSAL, md5 differ; draft → PRIME for Cycle 2
// The ledger of the three repositories lights one of them up on the map and in
// the deck. The card deck carries the same documents; filter chips, hover and
// focus are shared between map and deck (Flip re-layout, animated totals,
// 3D tilt + glow). Code panel: lines per repository; Cycle 24's language
// composition and growth by cycle; Result1's packages as a treemap wired to the
// core files they implement (with an idle tour); copy buttons. Finale: an
// orbit that closes as the chapter ends.

import { createStage } from '../core/stage.js';
import { clamp, lerp, TAU, rng, $, $$, isTouch, tip, motionPaused, onMotionChange } from '../core/utils.js';
import { seen } from './_offscreen.js';

const A_RGB = [140, 107, 255]; // Claude-CCycleI-2
const B_RGB = [77, 243, 255]; // Creation-CCycleI-24-PRIME
const M_RGB = [255, 79, 216]; // accent
const R_RGB = [195, 255, 74]; // Claude-CCycleI-2-Result1
const W_RGB = [238, 241, 250];
const rgb = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const fmtInt = (v) => Math.round(v).toLocaleString('en-US');

// Abstract frame: repository B has radius 1, A radius 0.8, centres D apart on u.
const RA = 0.8, RB = 1, D = 1.05;
const U0 = -RA, U1 = D + RB;
const lensMid = (v) => (D - Math.sqrt(RB * RB - v * v) + Math.sqrt(RA * RA - v * v)) / 2;
const CUSP_U = (D * D + RA * RA - RB * RB) / (2 * D);
const CUSP_V = Math.sqrt(RA * RA - CUSP_U * CUSP_U);
// The third repository is a band beside Claude-CCycleI-2, whose five core files it implements:
// centre (u, v) and half-axes (ru along u, rv along v) per layout. Wide stages put it left of the
// Venn, squarer ones above it, and phones (where the tall map turns u into the vertical axis) on top.
const BAND = {
  wide: { u: -1.42, v: 0, ru: 0.42, rv: 0.86 },
  mid: { u: 0.06, v: -1.5, ru: 0.86, rv: 0.36 },
  tall: { u: -1.36, v: 0, ru: 0.4, rv: 0.9 },
};

// One star per PDF edition. wide / tall: [u, v, label side] (u = null: middle of the lens).
const STARS = [
  { id: 'fp', doc: 'fp', repo: 'A', label: 'Final Proposal', note: 'newer edition', img: 'fp', wide: [0.08, -0.56, 't'], tall: [0.06, -0.6, 't'] },
  { id: 'fp0', doc: 'fp', repo: 'B', label: 'Final Proposal', note: 'earlier edition', img: 'fp-earlier', wide: [0.72, -0.56, 't'], tall: [0.74, -0.6, 'b'] },
  { id: 'cc2', doc: 'cc2', repo: 'AB', label: 'Cycle 2', img: 'cc2', wide: [null, -0.31, 'r'], tall: [0.22, -0.18, 'b'] },
  { id: 'cc2p', doc: 'cc2p', repo: 'AB', label: 'Cycle 2 PRIME', img: 'cc2-prime', wide: [null, -0.02, 'r'], tall: [0.22, 0.38, 'b'] },
  { id: 'wp', doc: 'wp', repo: 'AB', label: 'WormPropagation', img: 'wp-prime', wide: [null, 0.27, 'r'], tall: [0.55, -0.18, 'b'] },
  { id: 'cdl1', doc: 'cdl1', repo: 'AB', label: 'CrossDL I', img: 'crossdl-1', wide: [null, 0.56, 'r'], tall: [0.55, 0.38, 'b'] },
  { id: 'notes', doc: 'notes', repo: 'B', label: 'Notes', img: 'notes', wide: [1.13, -0.22, 'b'], tall: [1.13, -0.45, 'b'] },
  { id: 'cdl2', doc: 'cdl2', repo: 'B', label: 'CrossDL II', img: 'crossdl-2', wide: [1.13, 0.46, 'b'], tall: [1.13, 0.45, 'b'] },
  { id: 'cp', doc: 'cp', repo: 'B', label: 'Report PRIME', img: 'cycle-prime', wide: [1.56, -0.56, 'r'], tall: [1.5, -0.55, 'b'] },
  { id: 'c22', doc: 'c22', repo: 'B', label: 'Report 22', img: 'cycle-22', wide: [1.8, -0.19, 'r'], tall: [1.82, -0.25, 'b'] },
  { id: 'c23', doc: 'c23', repo: 'B', label: 'Report 23', img: 'cycle-23', wide: [1.8, 0.21, 'r'], tall: [1.82, 0.25, 'b'] },
  { id: 'c24', doc: 'c24', repo: 'B', label: 'Report 24', img: 'cycle-24', wide: [1.56, 0.58, 'r'], tall: [1.5, 0.55, 'b'] },
  // Result1: offsets from the band's centre in units of its half-axes, per layout
  { id: 'r1rep', doc: 'r1rep', repo: 'R', label: 'R1 Report', img: 'r1-report', band: { wide: [0, 0, 'b'], mid: [0, 0.1, 't'], tall: [0.3, 0, 'b'] } },
  { id: 'r1readme', doc: 'r1readme', repo: 'R', label: 'README', img: 'r1-readme', md: 1, band: { wide: [-0.5, -0.62, 't'], mid: [-0.78, 0.1, 't'], tall: [0.3, -0.8, 'b'] } },
  { id: 'r1plan', doc: 'r1plan', repo: 'R', label: 'Impl. plan', img: 'r1-plan', md: 1, band: { wide: [0.5, -0.62, 't'], mid: [-0.39, 0.1, 'b'], tall: [0.3, -0.4, 'b'] } },
  { id: 'r1notes', doc: 'r1notes', repo: 'R', label: 'Design notes', img: 'r1-notes', md: 1, band: { wide: [-0.5, 0.62, 'b'], mid: [0.39, 0.1, 'b'], tall: [0.3, 0.4, 'b'] } },
  { id: 'r1malg', doc: 'r1malg', repo: 'R', label: 'Matrix algebra', img: 'r1-malg', md: 8, band: { wide: [0.5, 0.62, 'b'], mid: [0.78, 0.1, 't'], tall: [0.3, 0.8, 'b'] } },
];
const SI = Object.fromEntries(STARS.map((s, i) => [s.id, i]));
const KIND = {
  edition: { label: '≠ two editions', col: M_RGB, alpha: 0.6, width: 1.4, dash: [5, 5], bend: -0.5 },
  draft: { label: 'draft → PRIME', col: W_RGB, alpha: 0.3, width: 1, dash: null, bend: 0.5 },
  title: { label: 'same running title', col: A_RGB, alpha: 0.5, width: 1.2, dash: [2, 4], bend: 0.35 },
  impl: { label: 'implemented in', col: M_RGB, alpha: 0.25, width: 1, dash: null, bend: -0.14, flow: true },
  reprint: { label: 'reprinted in', col: B_RGB, alpha: 0.34, width: 1.2, dash: null, bend: -0.22, flow: true },
  build: { label: 'implemented in Result1', col: R_RGB, alpha: 0.24, width: 1, dash: null, bend: 0.1, flow: true },
  ask: { label: 'asked for → generated', col: R_RGB, alpha: 0.42, width: 1.1, dash: [4, 4], bend: 0.22 },
};
const EDGES = [
  ['fp', 'fp0', 'edition'], ['cc2', 'cc2p', 'draft'], ['wp', 'cdl1', 'title'], ['cdl1', 'cdl2', 'title'],
  ['cc2', 'cp', 'impl'], ['cc2p', 'cp', 'impl'], ['wp', 'cp', 'impl'], ['cdl1', 'cp', 'impl'], ['notes', 'cp', 'impl'],
  ['fp0', 'c24', 'impl'], ['cdl2', 'c24', 'impl'],
  ['cp', 'c22', 'reprint'], ['c22', 'c23', 'reprint'], ['c23', 'c24', 'reprint'],
  ['fp', 'r1rep', 'build'], ['cc2', 'r1rep', 'build'], ['cc2p', 'r1rep', 'build'], ['wp', 'r1rep', 'build'], ['cdl1', 'r1rep', 'build'],
  ['cc2p', 'r1malg', 'ask'],
].map(([a, b, kind], i) => ({ i, a: SI[a], b: SI[b], kind, k: KIND[kind], x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0, hi: 0, inc: false, lab: 0 }));
const REPO_NAME = { A: 'Claude-CCycleI-2', B: 'Creation-CCycleI-24-PRIME', R: 'Claude-CCycleI-2-Result1' };
// the HUD's focus slot is narrow: the repositories by their distinctive parts
const REPO_SHORT = { A: 'Claude-CCycleI-2', B: 'CCycleI-24-PRIME', R: 'Result1' };
const FAMILY_LABEL = { all: 'all documents', core: 'proposal and core files', deriv: 'derivatives', notes: 'notes', reports: 'cycle reports', r1: 'the Result1 write-up' };
const inRepo = (st, r) => (r === 'A' ? st.repo === 'A' || st.repo === 'AB' : r === 'B' ? st.repo === 'B' || st.repo === 'AB' : st.repo === r);
const LANG = { py: 'Python', js: 'JavaScript', css: 'CSS', tex: 'TeX', html: 'HTML', sh: 'Shell' };

function sprite(c, size = 64) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, rgb(c, 1));
  grd.addColorStop(0.22, rgb(c, 0.55));
  grd.addColorStop(1, rgb(c, 0));
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return cv;
}

export default function init(section, site = {}) {
  const reduced = !!site.reduced;
  const gsap = site.gsap || window.gsap;
  const ST = site.ScrollTrigger || window.ScrollTrigger;
  const Flip = window.Flip;
  const touch = isTouch();
  const q = (sel) => $(sel, section);

  const stageEl = q('.lib-stage');
  const canvas = q('.lib-stage canvas');
  const deck = q('[data-lib-deck]');
  const cards = $$('.lib-card', section);
  const moreEl = q('[data-lib-more]');
  if (!stageEl || !canvas || !deck || !cards.length) return {};

  const DOC = {};
  const cardByDoc = {};
  cards.forEach((c) => {
    const d = c.dataset;
    cardByDoc[d.doc] = c;
    DOC[d.doc] = { family: d.family, pages: +d.pages || 0, lines: +d.lines || 0, key: d.key || d.doc, title: d.title || '', repos: (d.repos || '').split(' ').filter(Boolean) };
  });
  const triggers = [], ios = [], timers = [];
  const imgBase = (cards[0].querySelector('.lib-card__img')?.getAttribute('src') || 'assets/img/library/x.webp').replace(/[^/]*$/, '');

  // ---------------------------------------------------------------- state
  // The map renders on demand (continuous: false). Frames run only while something moves —
  // the intro, an eased focus or filter transition, a tour step's relay pulse, the flow along
  // a document the visitor points at — and stop as soon as the frame is static again. The
  // backdrop (starfield, orbits, region labels) is cached once the intro is over, and the idle
  // tour runs on a timer, so a resting map costs nothing.
  const INTRO = { orbit: 0.9, lab0: 0.45, lab: 0.6, star0: 0.25, starStep: 0.05, star: 0.7, edge0: 0.95, edgeStep: 0.04, edge: 0.7, end: 2.25 };
  const DIM = 0.42, RELAY_S = 1.35;
  const S = {
    filter: 'all', hover: -1, tapSel: -1, cardDoc: null, focusDoc: null, tourDoc: null, tourSlot: -1, userAt: -1e9,
    introT: reduced ? 99 : 0, introDoneAt: 0, started: reduced, relayT: 1, lens: 0, frames: 0,
    mode: 'wide', tall: false, s: 100, k: 1, w: 1, h: 1, map: (u, v) => [u, v],
    oa: { x: 0, y: 0, rx: 1, ry: 1 }, ob: { x: 0, y: 0, rx: 1, ry: 1 }, or: { x: 0, y: 0, rx: 1, ry: 1 },
    labA: [0, 0], labB: [0, 0], labR: [0, 0], lensLab: null, lensHot: false, regions: [],
    // the ledger: a repository pinned (pressed) or previewed (pointer, focus); its orbit glows, the others dim
    repoPin: null, repoHov: null, repoHi: null, orb: { A: 0, B: 0, R: 0 },
  };
  let needsDraw = true, animating = false, lastT = -1, loopRaf = 0, labelsStale = true, namesStale = true;
  let field = null, back = null, backOk = false, lensCv = null, lensBox = null;
  const twinkles = [];
  const STAR = STARS.map((def, i) => {
    const info = DOC[def.doc] || { pages: 20, lines: 0, family: 'core', key: def.doc, title: '', repos: [] };
    const img = new Image();
    img.decoding = 'async';
    const st = {
      ...def, i, info, img, bmp: null, x: 0, y: 0, hx: 0, hy: 0, cw: 20, ch: 28, layers: 1, side: 'b',
      hov: 0, dim: 1, fa: 1, rel: 1, ox: 0, oy: 0, tw: 0, nw: 0, lensStar: def.repo === 'AB',
    };
    img.onload = () => { st.bmp = null; prepBitmap(st); poke(); };
    img.src = `${imgBase}${def.img}.webp`;
    return st;
  });
  const GLOW = { A: sprite(A_RGB), B: sprite(B_RGB), AB: sprite(M_RGB), R: sprite(R_RGB), M: sprite(M_RGB, 32), C: sprite(B_RGB, 32), L: sprite(R_RGB, 32), W: sprite(W_RGB, 32) };

  // ---------------------------------------------------------------- DOM refs
  const chips = $$('.lib-chip', section);
  const liveEl = q('[data-lib-live]');
  const hintEl = q('[data-lib-hint]');
  const capEl = q('[data-lib-cap]');
  const totDocs = q('[data-lib-docs]');
  const totPages = q('[data-lib-pages]');
  const hud = (k) => q(`[data-hud="${k}"]`);
  if (hintEl && touch) hintEl.textContent = 'Tap a document · tap again to open its card';

  // ---------------------------------------------------------------- stage
  const stage = createStage(stageEl, { canvas, draw, onResize: layout, onPointer, continuous: false });
  function poke() { needsDraw = true; stage.invalidate(); }
  // one frame per display frame while something moves, then nothing; the stage's own
  // invalidations (resize, pointer moves, coming back on screen) arrive through draw(). While motion is paused
  // (core/pause.js) it runs only in the moment after the visitor used the map or the chapter (stage.awake());
  // otherwise every frame shows the end state at once, as with reduced motion, so the loop stops.
  function requestFrame() { if (!loopRaf) loopRaf = requestAnimationFrame(loopFrame); }
  function loopFrame(now) {
    loopRaf = 0;
    if (!stage.visible || document.hidden) return; // resumed by the stage's play() → draw()
    stage.ctx.setTransform(stage.dpr, 0, 0, stage.dpr, 0, 0);
    frame(stage.ctx, now / 1000, stage);
  }

  // the three layouts: 'wide' (Result1's band left of the Venn), 'mid' (the band above it, for squarer
  // stages) and 'tall' (phones: the whole map turned upright, the band on top). Wide stages take
  // whichever of the first two draws the map larger.
  function fitWide(mode, w, h) {
    const B = BAND[mode];
    const u0 = mode === 'mid' ? -RA : B.u - B.ru, u1 = D + RB;
    const v0 = mode === 'mid' ? B.v - B.rv : -1, v1 = 1;
    const padT = 58, padB = 66, padX = 36, LM = mode === 'mid' ? 120 : 130; // LM: room for the reports' labels
    const sc = Math.max(1, Math.min((h - padT - padB) / (v1 - v0), (w - 2 * padX - LM) / (u1 - u0)));
    return { mode, sc, u0, u1, v0, v1, padT, padB, padX, LM };
  }

  function layout(s) {
    const w = s.w, h = s.h;
    S.w = w; S.h = h;
    let F;
    if (w < 640) F = { mode: 'tall' };
    else {
      const a = fitWide('wide', w, h), b = fitWide('mid', w, h);
      F = b.sc > a.sc * 1.04 ? b : a;
    }
    S.mode = F.mode;
    S.tall = F.mode === 'tall';
    const B = BAND[F.mode];
    let sc, k, lens;
    if (!S.tall) {
      sc = F.sc;
      k = clamp((w - 2 * F.padX - F.LM) / ((F.u1 - F.u0) * sc), 1, 1.3);
      const ox = F.padX + (w - 2 * F.padX - F.LM - (F.u1 - F.u0) * sc * k) / 2 - F.u0 * sc * k;
      const oy = F.padT + (h - F.padT - F.padB - (F.v1 - F.v0) * sc) / 2 - F.v0 * sc;
      S.map = (u, v) => [ox + u * sc * k, oy + v * sc];
      S.oa = { x: ox, y: oy, rx: RA * sc * k, ry: RA * sc };
      S.ob = { x: ox + D * sc * k, y: oy, rx: RB * sc * k, ry: RB * sc };
      S.or = { x: ox + B.u * sc * k, y: oy + B.v * sc, rx: B.ru * sc * k, ry: B.rv * sc };
      S.labA = F.mode === 'wide' ? S.map(-0.38, 0.5) : S.map(-0.42, 0.14);
      S.labB = S.map(D, 0.84);
      S.labR = F.mode === 'wide' ? S.map(B.u, B.v + B.rv + 0.12) : S.map(1.52, B.v - 0.02);
      lens = S.map(CUSP_U, CUSP_V + 0.1);
    } else {
      const padT = 56, padB = 104, padX = 12;
      const u0 = B.u - B.ru, u1 = D + RB;
      sc = Math.max(1, Math.min((w - 2 * padX) / 2, (h - padT - padB) / (u1 - u0)));
      k = clamp((w - 2 * padX) / (2 * sc), 1, 1.16);
      const cx = w / 2, top = padT + Math.max(0, (h - padT - padB - (u1 - u0) * sc) / 2);
      S.map = (u, v) => [cx + v * sc * k, top + (u - u0) * sc];
      S.oa = { x: cx, y: top - u0 * sc, rx: RA * sc * k, ry: RA * sc };
      S.ob = { x: cx, y: top + (D - u0) * sc, rx: RB * sc * k, ry: RB * sc };
      S.or = { x: cx + B.v * sc * k, y: top + (B.u - u0) * sc, rx: B.rv * sc * k, ry: B.ru * sc };
      S.labA = S.map(-0.5, 0);
      S.labB = S.map(u1 + 0.09, 0);
      // the band's name sits inside its upper edge, above its five small covers
      S.labR = S.map(B.u - B.ru + 0.16, 0);
      // the lens caption sits just above the overlap, where the phone layout has room for it
      lens = S.map(-0.1, 0.2);
    }
    S.s = sc; S.k = k;
    const base = clamp(sc * (S.tall ? 0.2 : 0.21), 24, 58);
    const g = s.ctx, fs = w < 420 ? 10 : 11;
    STAR.forEach((st) => {
      let u, v, side;
      if (st.band) {
        const o = st.band[F.mode];
        u = B.u + o[0] * B.ru; v = B.v + o[1] * B.rv; side = o[2];
      } else {
        const [u0, v0, sd] = S.tall ? st.tall : st.wide;
        u = u0 == null ? lensMid(v0) : u0; v = v0; side = sd;
      }
      const [x, y] = S.map(u, v);
      st.hx = x; st.hy = y; st.side = side;
      // PDFs grow with their page count; Markdown documents are small, a folder of them stacks its files
      const f = st.md ? 0.86 : 0.84 + 0.16 * Math.sqrt(st.info.pages / 32);
      st.ch = base * f; st.cw = st.ch * (480 / 678);
      st.layers = st.md ? clamp(Math.ceil(st.md / 2), 1, 4) : clamp(Math.round(st.info.pages / 18), 1, 6);
      const o = st.repo === 'A' ? S.oa : st.repo === 'B' ? S.ob : st.repo === 'R' ? S.or : null;
      st.ox = o ? o.x : (S.oa.x + S.ob.x) / 2;
      st.oy = o ? o.y : (S.oa.y + S.ob.y) / 2;
      if (S.started && S.introT >= INTRO.end) { st.x = x; st.y = y; }
      setFont(g, fs, 600); st.tw = g.measureText(st.label.toUpperCase()).width;
      setFont(g, fs - 1); st.nw = st.note ? g.measureText(st.note.toUpperCase()).width : 0;
      st.bmp = null; prepBitmap(st);
    });
    // the two editions of the Final Proposal stand side by side: when their names would touch
    // (squarer stages), the newer edition's name moves to the left of its cover
    const half = (st) => Math.max(st.tw, st.nw) / 2;
    const fpN = STAR[SI.fp], fpE = STAR[SI.fp0];
    if (fpN.side === 't' && fpE.side === 't' && Math.abs(fpN.hy - fpE.hy) < 30) {
      if (Math.abs(fpE.hx - fpN.hx) - half(fpN) - half(fpE) < 22) fpN.side = 'l';
    }
    // Result1's small covers stand two by two in a narrow band: names on one line that would touch
    // move apart, each by half the overlap
    STAR.forEach((st) => { st.ldx = 0; });
    // (phones show these names only in focus, one at a time)
    const rs = S.tall ? [] : STAR.filter((st) => st.repo === 'R' && st.side !== 'r' && st.side !== 'l');
    for (let i = 0; i < rs.length; i++) {
      for (let j = i + 1; j < rs.length; j++) {
        const [a, b] = rs[i].hx <= rs[j].hx ? [rs[i], rs[j]] : [rs[j], rs[i]];
        if (a.side !== b.side || Math.abs(a.hy - b.hy) > 8) continue;
        const need = half(a) + half(b) + 14 - (b.hx - a.hx);
        if (need > 0) { a.ldx -= need / 2; b.ldx += need / 2; }
      }
    }
    EDGES.forEach((e) => {
      const a = STAR[e.a], b = STAR[e.b];
      const dx = b.hx - a.hx, dy = b.hy - a.hy, len = Math.hypot(dx, dy) || 1;
      e.x0 = a.hx; e.y0 = a.hy; e.x1 = b.hx; e.y1 = b.hy;
      // flow edges bow by a fixed share of their length, short links by a fixed few pixels;
      // the report arc and the binary star bow outwards in either layout
      const flip = S.tall && (e.kind === 'reprint' || e.kind === 'edition') ? -1 : 1;
      const bend = flip * e.k.bend * (e.k.flow ? 1 : Math.min(1, 60 / len) * (e.kind === 'ask' ? 1.6 : 0.6));
      e.cx = (a.hx + b.hx) / 2 - dy * bend;
      e.cy = (a.hy + b.hy) / 2 + dx * bend;
    });
    // region labels and their boxes (the edge labels keep clear of them)
    const small = w < 420;
    setFont(g, small ? 10.5 : 11.5, 600);
    const wA = g.measureText('CLAUDE-CCYCLEI-2').width, wB = g.measureText('CREATION-CCYCLEI-24-PRIME').width, wR = g.measureText('CLAUDE-CCYCLEI-2-RESULT1').width;
    S.subB = small ? '11 DOCUMENTS + CODE' : '11 DOCUMENTS · 405 PP. · CODE';
    S.subR = small ? '5 DOCUMENTS + CODE' : '5 DOCUMENTS · 42 PP. · CODE';
    setFont(g, small ? 10 : 11, 600);
    const lensTxt = '≡ 4 BYTE-IDENTICAL', wL = g.measureText(lensTxt).width;
    // wide stages: the lens label sits on the B label's line — slide it left so the two never touch
    const lx = S.tall ? lens[0] : Math.min(lens[0], S.labB[0] - wB / 2 - 30 - wL / 2);
    S.lensLab = { x: clamp(lx, wL / 2 + 8, w - wL / 2 - 8), y: lens[1], txt: lensTxt };
    // the Result1 label stays inside the stage
    S.labR = [clamp(S.labR[0], wR / 2 + 10, w - wR / 2 - 10), S.labR[1]];
    const box = (x, y, bw, up, down) => [x - bw / 2 - 4, y - up, x + bw / 2 + 4, y + down];
    S.regions = [
      box(S.labA[0], S.labA[1], Math.max(wA, 150), 13, 20), box(S.labB[0], S.labB[1], Math.max(wB, 200), 13, 20),
      box(S.labR[0], S.labR[1], Math.max(wR, 190), 13, 20), box(S.lensLab.x, S.lensLab.y, wL, 13, 5),
    ];
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    buildField(s);
    buildLens(s);
    backOk = false;
    labelsStale = true; namesStale = true; // placed at the next frame (the helpers are not set up yet on the first, synchronous call)
    needsDraw = true;
  }

  // On narrower stages a name can run into a neighbour's (Cycle 2 PRIME's into Notes', CrossDL I's into
  // CrossDL II's): the documents of Creation-CCycleI-24-PRIME alone then try the other sides of their
  // covers and keep the first that is clear of every placed name, cover and region label.
  function resolveNames() {
    const ovl = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const covers = STAR.map((st) => [st.hx - st.cw / 2 - 3, st.hy - st.ch / 2 - 3, st.hx + st.cw / 2 + 3, st.hy + st.ch / 2 + 3]);
    const movable = (st) => st.repo === 'B' && st.id !== 'fp0';
    const placed = [];
    STAR.forEach((st) => { if (!movable(st)) { const r = labelRect(st, 1); if (r) placed.push(r); } });
    for (const st of STAR) {
      if (!movable(st)) continue;
      const cost = (r) => {
        if (!r) return 0;
        let c = 0;
        for (const p of placed) c += ovl(r, p);
        covers.forEach((cv, k) => { if (k !== st.i) c += ovl(r, cv); });
        for (const reg of S.regions) c += 0.5 * ovl(r, reg);
        if (r[0] < 4 || r[1] < 4 || r[2] > S.w - 4 || r[3] > S.h - 4) c += 1e4;
        return c;
      };
      const home = st.side;
      let best = home, bestC = cost(labelRect(st, 1));
      if (bestC > 4) {
        for (const sd of ['r', 'b', 't', 'l']) {
          if (sd === home) continue;
          st.side = sd;
          const c = cost(labelRect(st, 1));
          if (c < bestC - 4) { best = sd; bestC = c; }
        }
      }
      st.side = best;
      const r = labelRect(st, 1);
      if (r) placed.push(r);
    }
  }

  function prepBitmap(st) {
    if (st.bmp || !st.img.complete || !st.img.naturalWidth) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.max(8, Math.round(st.cw * 1.7 * dpr)), bh = Math.max(8, Math.round(st.ch * 1.7 * dpr));
    const cv = document.createElement('canvas');
    cv.width = bw; cv.height = bh;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(st.img, 0, 0, bw, bh);
    st.bmp = cv;
  }

  function buildField(s) {
    field = field || document.createElement('canvas');
    field.width = Math.max(1, Math.round(s.w * s.dpr)); field.height = Math.max(1, Math.round(s.h * s.dpr));
    const g = field.getContext('2d');
    g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    g.clearRect(0, 0, s.w, s.h);
    const r = rng(1405);
    const n = Math.round((s.w * s.h) / 4200);
    for (let i = 0; i < n; i++) {
      const x = r() * s.w, y = r() * s.h, big = r() > 0.94;
      g.fillStyle = rgb(r() > 0.7 ? (r() > 0.5 ? A_RGB : B_RGB) : W_RGB, big ? 0.55 : 0.12 + r() * 0.3);
      g.beginPath(); g.arc(x, y, big ? 1.1 : 0.55 + r() * 0.35, 0, TAU); g.fill();
    }
    twinkles.length = 0;
    for (let i = 0; i < 26; i++) twinkles.push({ x: r() * s.w, y: r() * s.h, a: 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(r() * TAU)) ** 3, c: r() > 0.5 ? 'W' : r() > 0.5 ? 'M' : 'C' });
  }

  // the lens (both repositories) as a small mask: drawn once into the backdrop, and again,
  // fading, while a document that lives in both is in focus
  function buildLens(s) {
    const { oa, ob } = S;
    const x0 = Math.max(oa.x - oa.rx, ob.x - ob.rx), x1 = Math.min(oa.x + oa.rx, ob.x + ob.rx);
    const y0 = Math.max(oa.y - oa.ry, ob.y - ob.ry), y1 = Math.min(oa.y + oa.ry, ob.y + ob.ry);
    if (x1 - x0 < 2 || y1 - y0 < 2) { lensBox = null; return; }
    lensCv = lensCv || document.createElement('canvas');
    lensCv.width = Math.ceil((x1 - x0) * s.dpr); lensCv.height = Math.ceil((y1 - y0) * s.dpr);
    const g = lensCv.getContext('2d');
    g.setTransform(s.dpr, 0, 0, s.dpr, -x0 * s.dpr, -y0 * s.dpr);
    g.clearRect(x0, y0, x1 - x0, y1 - y0);
    g.save();
    g.beginPath(); g.ellipse(oa.x, oa.y, oa.rx, oa.ry, 0, 0, TAU); g.clip();
    g.fillStyle = rgb(M_RGB, 1);
    g.beginPath(); g.ellipse(ob.x, ob.y, ob.rx, ob.ry, 0, 0, TAU); g.fill();
    g.restore();
    lensBox = [x0, y0, x1 - x0, y1 - y0];
  }

  // ---------------------------------------------------------------- focus, filter, hover
  const userFocus = () => S.hover >= 0 || S.tapSel >= 0 || !!S.cardDoc || !!S.repoHov || !!S.repoPin;
  const zoom = () => (S.tall ? 0.3 : 0.45); // a document in focus grows by this share
  function refocus() {
    const doc = S.hover >= 0 ? STAR[S.hover].doc : S.cardDoc || S.tourDoc;
    // a newly focused document sends one relay of light along its relations
    if (doc && doc !== S.focusDoc && S.introT >= INTRO.end) S.relayT = 0;
    S.focusDoc = doc || null;
    // a repository from the ledger lights up when no document is in focus
    S.repoHi = doc ? null : S.repoHov || S.repoPin;
    S.lensHot = !!doc && (doc === 'fp' || STAR.some((st) => st.doc === doc && st.repo === 'AB'));
    STAR.forEach((st) => { st.rel = doc ? (st.doc === doc ? 2 : 0) : S.repoHi ? (inRepo(st, S.repoHi) ? 1 : 0) : 1; });
    EDGES.forEach((e) => {
      const a = STAR[e.a], b = STAR[e.b];
      e.inc = !!doc && (a.doc === doc || b.doc === doc);
      if (e.inc) { if (!a.rel) a.rel = 1; if (!b.rel) b.rel = 1; }
    });
    placeEdgeLabels(stage.ctx);
    updateHud();
    poke();
  }

  const matches = (doc) => S.filter === 'all' || DOC[doc]?.family === S.filter;

  function hit(x, y) {
    for (let n = STAR.length - 1; n >= 0; n--) {
      const st = STAR[n];
      const sc = 1 + st.hov * zoom();
      if (st.fa < 0.4) continue;
      if (Math.abs(x - st.x) <= (st.cw * sc) / 2 + 7 && Math.abs(y - st.y) <= (st.ch * sc) / 2 + 7) return n;
    }
    return -1;
  }

  // a Markdown document is measured in lines (a folder of them in files), a PDF in pages
  const sizeOf = (st) => (st.md > 1 ? `${st.md} files · ${fmtInt(st.info.lines)} lines` : st.md ? `${fmtInt(st.info.lines)} lines` : `${st.info.pages} pp.`);
  function tipHtml(st) {
    const d = st.info;
    if (st.repo === 'R') {
      const kind = st.md ? (st.md > 1 ? 'Markdown, generated' : 'Markdown') : `PDF · REPORT.md ${fmtInt(d.lines)} lines`;
      if (S.w < 560 || S.tapSel >= 0) return `<b>${d.key}</b> · ${sizeOf(st)}<br>${REPO_NAME.R}${S.tapSel >= 0 ? '<br><span style="color:var(--ink-3)">Tap again to open its card</span>' : ''}`;
      return `<b>${d.key}</b><br>${d.title}<br>${sizeOf(st)} · ${kind} · ${REPO_NAME.R}`;
    }
    if (S.w < 560 || S.tapSel >= 0) {
      const where = st.repo === 'AB' ? '≡ in both repositories' : `${REPO_NAME[st.repo]}${st.note ? ` · ${st.note}` : ''}`;
      return `<b>${d.key}</b> · ${d.pages} pp.<br>${where}${S.tapSel >= 0 ? '<br><span style="color:var(--ink-3)">Tap again to open its card</span>' : ''}`;
    }
    const where = st.repo === 'AB'
      ? `${REPO_NAME.A} + ${REPO_NAME.B} · ≡ byte-identical`
      : `${REPO_NAME[st.repo]}${st.note ? ` · ${st.note}` : ''}`;
    return `<b>${d.key}</b><br>${d.title}<br>${d.pages} pp. · ${where}`;
  }

  function placeTip(i) {
    const st = STAR[i];
    const r = canvas.getBoundingClientRect();
    const fx = r.width / (S.w || 1), fy = r.height / (S.h || 1);
    const half = (st.ch * (1 + st.hov * zoom())) / 2 + 10;
    const below = st.y < S.h * 0.42;
    tip.show(r.left + st.x * fx, r.top + (below ? st.y + half : st.y - half) * fy, tipHtml(st), below ? 'bottom' : 'top');
  }

  // the deck lights the card of the document under the pointer, or else the cards of the lit repository
  function linkCards() {
    const doc = S.hover >= 0 ? STAR[S.hover].doc : null;
    const r = doc ? null : S.repoHov || S.repoPin;
    cards.forEach((c) => c.classList.toggle('is-linked', doc ? c.dataset.doc === doc : !!r && (c.dataset.repos || '').split(' ').includes(r)));
  }
  function setHover(i) {
    if (i === S.hover) { if (i >= 0) placeTip(i); return; }
    S.hover = i;
    if (!document.documentElement.classList.contains('has-cursor')) canvas.style.cursor = i >= 0 ? 'pointer' : '';
    if (i >= 0) { placeTip(i); hintEl?.classList.add('is-off'); } else tip.hide();
    linkCards();
    refocus();
  }

  function onPointer(type, p, e) {
    const pt = e?.pointerType;
    // a lifted finger also "leaves": touch selections stay until the next tap or a scroll
    if (type === 'leave') { if (pt !== 'touch') { userActive(); S.tapSel = -1; setHover(-1); } return; }
    if (type !== 'move' && type !== 'down') return;
    const i = hit(p.x, p.y);
    if (type === 'move') {
      if (pt === 'mouse') { userActive(); setHover(i); }
      return;
    }
    userActive();
    if (pt === 'mouse') { if (i >= 0) goToCard(STAR[i].doc); return; }
    if (i >= 0 && i === S.tapSel) { S.tapSel = -1; setHover(-1); goToCard(STAR[i].doc); }
    else { S.tapSel = i; setHover(i); }
  }

  function goToCard(doc) {
    const card = cardByDoc[doc];
    if (!card) return;
    if (card.hidden) setFilter('all');
    tip.hide();
    const flash = () => { card.classList.remove('is-flash'); void card.offsetWidth; card.classList.add('is-flash'); };
    const lenis = site.lenis || window.__site?.lenis;
    if (lenis) lenis.scrollTo(card, { offset: -120, duration: 1.3 });
    else card.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center', inline: 'nearest' });
    shelfTo(card);
    timers.push(setTimeout(flash, reduced ? 30 : 900));
  }

  // ---------------------------------------------------------------- phones: the deck is a shelf to swipe through
  const shelfMQ = window.matchMedia('(max-width: 600px)');
  const shelfOn = () => shelfMQ.matches;
  const posEl = q('[data-lib-pos]'), cntEl = q('[data-lib-cnt]'), barEl = q('[data-lib-bar]');
  const pad2 = (n) => String(n).padStart(2, '0');
  let shelfRaf = 0;
  function shelfTo(card, smooth = !reduced) {
    if (!shelfOn() || !card || card.hidden) return;
    const first = cards.find((c) => !c.hidden);
    if (first) deck.scrollTo({ left: card.offsetLeft - first.offsetLeft, behavior: smooth ? 'smooth' : 'auto' });
  }
  // the position readout follows the swipe: which document sits at the snap line, and how far along the shelf
  function shelfUpdate() {
    shelfRaf = 0;
    if (!shelfOn()) return;
    const vis = cards.filter((c) => !c.hidden);
    if (!vis.length) return;
    const x = deck.scrollLeft, max = Math.max(1, deck.scrollWidth - deck.clientWidth), o = vis[0].offsetLeft;
    let k = 0, best = Infinity;
    vis.forEach((c, i) => { const d = Math.abs(c.offsetLeft - o - x); if (d < best) { best = d; k = i; } });
    if (x >= max - 2) k = vis.length - 1;
    const n = vis.length, txt = pad2(k + 1), cnt = pad2(n);
    if (posEl && posEl.textContent !== txt) posEl.textContent = txt;
    if (cntEl && cntEl.textContent !== cnt) cntEl.textContent = cnt;
    barEl?.style.setProperty('--p', clamp(1 / n + (1 - 1 / n) * (x / max), 0, 1).toFixed(4));
  }
  const onShelfScroll = () => { if (!shelfRaf) shelfRaf = requestAnimationFrame(shelfUpdate); };
  deck.addEventListener('scroll', onShelfScroll, { passive: true });
  const onShelfMQ = () => { if (shelfOn()) { deck.scrollLeft = 0; onShelfScroll(); } };
  shelfMQ.addEventListener?.('change', onShelfMQ);
  // a card flashed from elsewhere (the ⌘K palette) is brought into the shelf too — only when the
  // flash starts: the class stays afterwards, and other class changes (is-linked) must not move the shelf
  const hadFlash = /(^|\s)is-flash(\s|$)/;
  const flashObs = new MutationObserver((list) => {
    for (const m of list) if (m.target.classList.contains('is-flash') && !hadFlash.test(m.oldValue || '')) shelfTo(m.target);
  });
  cards.forEach((c) => flashObs.observe(c, { attributes: true, attributeFilter: ['class'], attributeOldValue: true }));

  function updateHud() {
    const shown = cards.filter((c) => matches(c.dataset.doc)).length;
    const pages = cards.filter((c) => matches(c.dataset.doc)).reduce((t, c) => t + (+c.dataset.pages || 0), 0);
    const set = (k, v) => { const n = hud(k); if (n && n.textContent !== v) n.textContent = v; };
    set('shown', `${shown} / ${cards.length}`);
    set('pages', fmtInt(pages));
    const st = S.hover >= 0 ? STAR[S.hover] : null;
    const d = S.focusDoc ? DOC[S.focusDoc] : null;
    const fst = st || (S.focusDoc ? STAR.find((x) => x.doc === S.focusDoc) : null);
    // narrow maps name the document by its short label: a long file name would be cut to a few letters
    const name = S.tall ? fst?.label : d?.key;
    let focus = '—';
    if (d && fst) focus = `${name || d.key} · ${sizeOf(fst)}${st?.note ? ` · ${st.note}` : ''}`;
    else if (S.repoHi) {
      const n = cards.filter((c) => (c.dataset.repos || '').split(' ').includes(S.repoHi)).length;
      focus = `${REPO_SHORT[S.repoHi]} · ${n} documents`;
    }
    set('focus', focus);
  }

  // ---------------------------------------------------------------- edge labels: placed once per focus, clear of covers and labels
  const edgeText = (e) => (e.kind === 'impl' ? `implemented in ${STAR[e.b].label}` : e.kind === 'reprint' ? `reprinted in ${STAR[e.b].label}` : e.k.label).toUpperCase();
  const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const T_CANDS = [0.5, 0.42, 0.58, 0.34, 0.66, 0.27, 0.73, 0.2, 0.8];
  const labelFs = () => (S.w < 420 ? 10 : 11);
  function labelPos(st, x, y, w, h, fs) {
    if (st.side === 'r') return { lx: x + w / 2 + 9, ly: y + (st.note ? -1 : 3.5), align: 'left' };
    if (st.side === 'l') return { lx: x - w / 2 - 9, ly: y + (st.note ? -1 : 3.5), align: 'right' };
    if (st.side === 't') return { lx: x + (st.ldx || 0), ly: y - h / 2 - (st.note ? fs + 9 : 8), align: 'center' };
    return { lx: x + (st.ldx || 0), ly: y + h / 2 + fs + 5, align: 'center' };
  }
  // on phones the four byte-identical covers share a small lens, and Result1's five sit in a narrow
  // band: their names appear only in focus
  const quietLabel = (st) => S.tall && (st.lensStar || st.repo === 'R');
  function labelRect(st, sc) {
    if (quietLabel(st) && st.rel !== 2) return null;
    const fs = labelFs(), w = st.cw * sc, h = st.ch * sc;
    const { lx, ly, align } = labelPos(st, st.hx, st.hy, w, h, fs);
    const tw = Math.max(st.tw, st.nw), bottom = ly + (st.note ? fs + 3 : 0) + 4;
    if (align === 'left') return [lx - 3, ly - fs - 1, lx + tw + 3, bottom];
    if (align === 'right') return [lx - tw - 3, ly - fs - 1, lx + 3, bottom];
    return [lx - tw / 2 - 3, ly - fs - 1, lx + tw / 2 + 3, bottom];
  }
  function placeEdgeLabels(g) {
    labelsStale = false;
    if (namesStale) { namesStale = false; resolveNames(); }
    const obst = S.regions.map((r) => [...r, 1]);
    STAR.forEach((st) => {
      if (!matches(st.doc)) return;
      // covering a dimmed, unrelated document is cheap; covering the one in focus is not
      const sc = st.rel === 2 ? 1 + zoom() : 1, w = st.cw * sc + 10, h = st.ch * sc + 10;
      const wt = !S.focusDoc ? 1 : st.rel === 2 ? 3 : st.rel === 1 ? 1 : 0.35;
      obst.push([st.hx - w / 2, st.hy - h / 2, st.hx + w / 2, st.hy + h / 2, wt]);
      const lr = labelRect(st, sc);
      if (lr) obst.push([...lr, wt]);
    });
    setFont(g, S.w < 420 ? 10 : 10.5, 500);
    const seen = new Set(), placed = [];
    for (const e of EDGES) {
      if (!e.inc) continue; // a label that is fading out keeps its place
      const text = edgeText(e);
      e.lt = null;
      if (seen.has(text) || !matches(STAR[e.a].doc) || !matches(STAR[e.b].doc)) continue;
      seen.add(text);
      const bw = g.measureText(text).width + 14, bh = 20;
      let best = null, bestCost = Infinity;
      for (const t of T_CANDS) {
        const [qx, qy] = qp(e, t);
        // on the curve, or just beside it when the curve itself is crowded (short links)
        const tx = 2 * (1 - t) * (e.cx - e.x0) + 2 * t * (e.x1 - e.cx), ty = 2 * (1 - t) * (e.cy - e.y0) + 2 * t * (e.y1 - e.cy);
        const tl = Math.hypot(tx, ty) || 1, nx = -ty / tl, ny = tx / tl, off = Math.abs(nx) * (bw / 2) + Math.abs(ny) * (bh / 2) + 6;
        for (const side of [0, 1, -1]) {
          const x = clamp(qx + nx * off * side, bw / 2 + 6, S.w - bw / 2 - 6), y = clamp(qy + ny * off * side, bh / 2 + 6, S.h - bh / 2 - 6);
          const r = [x - bw / 2, y - bh / 2, x + bw / 2, y + bh / 2];
          let cost = Math.abs(t - 0.5) * 60 + (side ? 40 : 0);
          for (const o of obst) cost += overlap(r, o) * o[4];
          for (const o of placed) cost += overlap(r, o) * 3;
          if (cost < bestCost) { bestCost = cost; best = [x, y, r]; }
        }
      }
      // a label that cannot find a clear place is left out: the caption and the line say it
      if (bestCost > 18 + 40 + 0.14 * bw * bh) continue;
      e.lt = text; e.lx = best[0]; e.ly = best[1]; e.lw = bw;
      placed.push(best[2]);
    }
    if ('letterSpacing' in g) g.letterSpacing = '0px';
  }

  // ---------------------------------------------------------------- filter + totals
  const tot = { d: cards.length, p: cards.reduce((t, c) => t + (+c.dataset.pages || 0), 0) };
  const renderTotals = () => {
    if (totDocs) totDocs.textContent = fmtInt(tot.d);
    if (totPages) totPages.textContent = fmtInt(tot.p);
  };
  function animateTotals(d, p, from) {
    if (from) { tot.d = from[0]; tot.p = from[1]; }
    if (!gsap || reduced) { tot.d = d; tot.p = p; renderTotals(); return; }
    gsap.to(tot, { d, p, duration: from ? 1.6 : 0.9, ease: 'power3.out', overwrite: true, onUpdate: renderTotals });
  }

  let flipTween = null, refreshTimer = 0;
  function setFilter(f) {
    if (!FAMILY_LABEL[f] || f === S.filter) return;
    S.filter = f;
    userActive();
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.filter === f)));
    revealAll();
    const shelf = shelfOn();
    const animate = !reduced && gsap && Flip && !shelf;
    const state = animate ? Flip.getState(moreEl ? [...cards, moreEl] : cards) : null;
    cards.forEach((c) => { c.hidden = !matches(c.dataset.doc); });
    if (moreEl) moreEl.hidden = f !== 'all';
    const vis = cards.filter((c) => !c.hidden);
    const pages = vis.reduce((t, c) => t + (+c.dataset.pages || 0), 0);
    if (shelf) {
      // the shelf restarts at its first document, and the new set slides in from the right
      flipTween?.kill(); flipTween = null;
      deck.scrollLeft = 0;
      if (!reduced && gsap) gsap.fromTo(vis.slice(0, 3), { opacity: 0, x: 48 }, { opacity: 1, x: 0, duration: 0.55, stagger: 0.06, ease: 'power3.out', overwrite: true, clearProps: 'transform,opacity' });
      onShelfScroll();
      scheduleRefresh();
    } else if (state) {
      flipTween?.kill();
      flipTween = Flip.from(state, {
        duration: 0.75, ease: 'power3.inOut', absolute: true, stagger: 0.02,
        onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: 0.86, y: 30 }, { opacity: 1, scale: 1, y: 0, duration: 0.65, delay: 0.12, stagger: 0.05, ease: 'power3.out' }),
        onLeave: (els) => gsap.to(els, { opacity: 0, scale: 0.86, duration: 0.35, ease: 'power2.in' }),
        onComplete: scheduleRefresh,
      });
    } else scheduleRefresh();
    animateTotals(vis.length, pages);
    if (liveEl) liveEl.textContent = `Showing ${vis.length} document${vis.length === 1 ? '' : 's'}, ${pages} PDF pages: ${FAMILY_LABEL[f]}.`;
    if (S.hover >= 0 && !matches(STAR[S.hover].doc)) setHover(-1);
    if (S.tapSel >= 0 && !matches(STAR[S.tapSel].doc)) S.tapSel = -1;
    refocus();
  }
  const onWinResize = () => { if (flipTween?.isActive()) { flipTween.progress(1); flipTween.kill(); flipTween = null; } };
  window.addEventListener('resize', onWinResize);
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => { ST?.refresh(); }, 160);
  }
  chips.forEach((c) => c.addEventListener('click', () => setFilter(c.dataset.filter)));

  // ---------------------------------------------------------------- folds (phones)
  // Below 600 px the second half of the introduction, the map's key, the deck's sources and the code
  // panel's lists of packages and folders sit behind a button; wider screens show them open (CSS).
  const folds = $$('[data-lib-fold]', section);
  folds.forEach((f) => {
    const btn = f.querySelector('.lib-fold__btn'), body = f.querySelector('.lib-fold__body');
    if (!btn || !body) return;
    btn.addEventListener('click', () => {
      const open = !f.classList.contains('is-open');
      f.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', String(open));
      if (gsap) gsap.killTweensOf(body);
      if (open && !reduced && gsap) gsap.fromTo(body, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.55, ease: 'power3.out', clearProps: 'opacity,transform' });
      scheduleRefresh();
    });
  });

  // ---------------------------------------------------------------- the ledger: one repository lit up
  // Hover or focus previews a repository, a press pins it: its orbit glows, its documents stay bright
  // on the map while the others dim, and its cards light up in the deck.
  const ledger = $$('.lib-ledger__item', section);
  function setRepo() {
    const r = S.repoHov || S.repoPin;
    ledger.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.repo === S.repoPin)));
    if (!S.cardDoc) linkCards();
    if (!r) S.repoHi = null;
    refocus();
  }
  ledger.forEach((b) => {
    const r = b.dataset.repo;
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { S.repoHov = r; userActive(); setRepo(); } });
    b.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && S.repoHov === r) { S.repoHov = null; setRepo(); } });
    b.addEventListener('focus', () => { S.repoHov = r; setRepo(); });
    b.addEventListener('blur', () => { if (S.repoHov === r) { S.repoHov = null; setRepo(); } });
    b.addEventListener('click', () => { S.repoPin = S.repoPin === r ? null : r; userActive(); setRepo(); });
  });

  // the tooltip is fixed to the viewport: drop it (and a touch selection) once the page scrolls
  const onScroll = () => {
    if (S.hover < 0) return;
    tip.hide();
    if (S.tapSel >= 0) { S.tapSel = -1; setHover(-1); }
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  // ---------------------------------------------------------------- idle tour
  // While nobody points at the map it explains itself, one relation at a time: byte-identical
  // copies, the two proposal editions, the shared running title, the reprint chain. A timer
  // drives it — between steps no frame is drawn — and a caption names what each step shows.
  const TOUR = ['cc2p', 'fp', 'r1rep', 'cdl1', 'c23'], TOUR_MS = 3800, IDLE_MS = 6000;
  const CAPS = {
    cc2p: '<b>≡ Byte-identical</b> · one file, the same md5 in both repositories',
    fp: '<b>≠ Two editions</b> · the Final Proposal differs between them',
    r1rep: '<b>Implemented again</b> · Result1 builds all five core files from first principles',
    cdl1: '<b>One running title</b> · WormPropagation for training the DLCOSMOS',
    c23: '<b>Reprinted</b> · each report carries the one before it',
  };
  let tourTimer = 0, stageOn = false, armedAt = 0;
  function scheduleTour(ms) { clearTimeout(tourTimer); tourTimer = reduced ? 0 : setTimeout(tourTick, ms); }
  function caption(doc) {
    const html = doc ? CAPS[doc] : '';
    hintEl?.classList.toggle('is-hid', !!html);
    if (!capEl) return;
    if (html) {
      capEl.innerHTML = html;
      capEl.classList.remove('is-on'); void capEl.offsetWidth; // restart the entrance
      capEl.classList.add('is-on');
    } else capEl.classList.remove('is-on');
  }
  function stopTour() {
    const was = S.tourDoc || S.tourSlot >= 0;
    S.tourDoc = null; S.tourSlot = -1;
    if (was) caption(null);
    return was;
  }
  // any pointer, tap, card focus or filter hands the map to the visitor; the tour waits for quiet
  function userActive() {
    const now = performance.now();
    S.userAt = now;
    if (stopTour()) refocus();
    if (stageOn && now - armedAt > 300) { armedAt = now; scheduleTour(IDLE_MS + 60); }
  }
  function tourTick() {
    tourTimer = 0;
    if (reduced || motionPaused() || !stageOn || document.hidden || !S.started) return; // resumed by the observers below
    if (userFocus()) { if (stopTour()) refocus(); return; } // re-armed when the visitor lets go
    const now = performance.now();
    const intro = S.introT < INTRO.end ? (INTRO.end - S.introT) * 1000 + 1400 : S.introDoneAt + 1400 - now;
    const wait = Math.max(intro, IDLE_MS - (now - S.userAt));
    if (wait > 0) { scheduleTour(Math.max(250, wait)); return; }
    const docs = TOUR.filter((d) => matches(d));
    S.tourSlot = (S.tourSlot + 1) % (docs.length + 1);
    // every fifth beat the map rests with nothing in focus
    S.tourDoc = S.tourSlot < docs.length ? docs[S.tourSlot] : null;
    caption(S.tourDoc);
    refocus();
    scheduleTour(S.tourDoc ? TOUR_MS : TOUR_MS * 0.7);
  }
  const onVisTour = () => { if (!document.hidden && stageOn && S.started && !tourTimer) scheduleTour(TOUR_MS); };
  document.addEventListener('visibilitychange', onVisTour);
  const onVisR1 = () => { if (!document.hidden && R1S.vis && !R1S.tourTimer) r1Arm(2600); };
  document.addEventListener('visibilitychange', onVisR1);
  // Pause motion: the map draws its end state and stops, the two tours wait; unpaused, they go on
  const offMotion = onMotionChange((paused) => {
    poke();
    if (paused) return;
    if (stageOn && S.started && !tourTimer) scheduleTour(TOUR_MS);
    if (R1S.vis && !R1S.tourTimer) r1Arm(2600);
  });

  // ---------------------------------------------------------------- draw
  function draw(g, _t, _dt, s) {
    if (loopRaf) { needsDraw = true; return; } // the running loop paints this frame
    // paused: the moment after an interaction picks up what the pause stopped (a document's flow under the pointer)
    if (!reduced && motionPaused() && stage.awake()) needsDraw = true;
    frame(g, performance.now() / 1000, s);
  }
  function frame(g, t, s) {
    const dt = lastT < 0 ? 1 / 60 : clamp(t - lastT, 0, 0.05);
    lastT = t;
    // the core also invalidates on every pointer move: nothing changed, nothing to draw
    if (!needsDraw && !animating) { lastT = -1; return; }
    needsDraw = false;
    S.frames++;
    if (labelsStale) placeEdgeLabels(g);
    const snap = reduced || !stage.awake(); // reduced motion, or paused with no interaction a moment ago
    if (S.started && S.introT < INTRO.end) {
      S.introT = snap ? INTRO.end : Math.min(INTRO.end, S.introT + dt);
      if (S.introT >= INTRO.end) S.introDoneAt = performance.now();
    }
    let moving = S.started && S.introT < INTRO.end;
    const kk = (l) => (snap ? 1 : 1 - Math.exp(-l * dt));
    const ease = (v, to, l) => {
      const n = v + (to - v) * kk(l);
      if (Math.abs(to - n) < 0.004) return to;
      moving = true;
      return n;
    };
    const focused = !!(S.focusDoc || S.repoHi);
    for (const st of STAR) {
      st.hov = ease(st.hov, st.rel === 2 ? 1 : 0, 11);
      st.dim = ease(st.dim, focused && st.rel === 0 ? DIM * (S.repoHi ? 0.8 : 1) : 1, 9);
      st.fa = ease(st.fa, matches(st.doc) ? 1 : 0.1, 8);
    }
    for (const e of EDGES) e.hi = ease(e.hi, e.inc ? 1 : 0, 9);
    S.lens = ease(S.lens, S.lensHot ? 1 : 0, 8);
    for (const r of ORBS) S.orb[r] = ease(S.orb[r], S.repoHi === r ? 1 : 0, 8);
    if (S.relayT < 1) { S.relayT = snap ? 1 : Math.min(1, S.relayT + dt / RELAY_S); moving = !snap; }
    // a document under the mouse keeps its relations flowing while it is pointed at; a tap,
    // a card or a tour step sends a single relay, so a selection left alone stops drawing
    const flow = !snap && S.hover >= 0 && S.tapSel < 0 && S.introT >= INTRO.end && EDGES.some((e) => e.inc && e.k.flow);
    if (flow) moving = true;

    paintBack(g, s);
    if (lensBox && S.lens > 0.005) { g.globalAlpha = 0.065 * S.lens; g.drawImage(lensCv, lensBox[0], lensBox[1], lensBox[2], lensBox[3]); g.globalAlpha = 1; }
    drawOrbitGlow(g);
    drawEdges(g);
    if (!snap) drawPulses(g, t, flow);
    drawStars(g);
    drawEdgeLabels(g);
    animating = moving;
    if (moving) requestFrame(); else lastT = -1;
  }

  // backdrop: starfield, orbit fills and rims, region labels — straight to the canvas during
  // the intro, then rendered once into a cache and copied
  function backdrop(g, s) {
    const p = easeInOut(clamp(S.introT / INTRO.orbit)), la = clamp((S.introT - INTRO.lab0) / INTRO.lab), ta = clamp(S.introT / 0.9);
    if (field) g.drawImage(field, 0, 0, s.w, s.h);
    if (ta > 0) {
      for (const tw of twinkles) {
        const sz = 7 + 5 * tw.a;
        g.globalAlpha = ta * tw.a;
        g.drawImage(GLOW[tw.c], tw.x - sz / 2, tw.y - sz / 2, sz, sz);
      }
      g.globalAlpha = 1;
    }
    drawOrbits(g, p);
    drawRegionLabels(g, la);
  }
  const BACK_STILL = Math.max(INTRO.orbit, INTRO.lab0 + INTRO.lab, 0.9);
  function paintBack(g, s) {
    if (S.introT < BACK_STILL) { g.clearRect(0, 0, s.w, s.h); backdrop(g, s); return; }
    if (!backOk) {
      back = back || document.createElement('canvas');
      back.width = canvas.width; back.height = canvas.height;
      const b = back.getContext('2d');
      b.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
      b.clearRect(0, 0, s.w, s.h);
      backdrop(b, s);
      backOk = true;
    }
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'copy';
    g.drawImage(back, 0, 0);
    g.restore();
  }

  function ellipsePath(g, o, p, ccw = false) {
    g.beginPath();
    g.ellipse(o.x, o.y, o.rx, o.ry, 0, -Math.PI / 2, -Math.PI / 2 + (ccw ? -1 : 1) * TAU * p, ccw);
  }
  function orbitFill(g, o, c, a) {
    const grd = g.createRadialGradient(o.x, o.y, 0, o.x, o.y, Math.max(o.rx, o.ry));
    grd.addColorStop(0, rgb(c, a * 1.4)); grd.addColorStop(0.75, rgb(c, a * 0.5)); grd.addColorStop(1, rgb(c, a * 0.15));
    g.fillStyle = grd;
    g.beginPath(); g.ellipse(o.x, o.y, o.rx, o.ry, 0, 0, TAU); g.fill();
  }

  function drawOrbits(g, p) {
    if (p <= 0) return;
    const { oa, ob, or } = S;
    g.globalAlpha = p;
    orbitFill(g, oa, A_RGB, 0.07);
    orbitFill(g, ob, B_RGB, 0.05);
    orbitFill(g, or, R_RGB, 0.045);
    // the lens: both repositories
    if (lensBox) { g.globalAlpha = p * 0.075; g.drawImage(lensCv, lensBox[0], lensBox[1], lensBox[2], lensBox[3]); g.globalAlpha = p; }
    // dashed rims that close as the intro runs
    g.lineWidth = 1.2;
    g.setLineDash([3, 7]);
    g.strokeStyle = rgb(A_RGB, 0.6); ellipsePath(g, oa, p); g.stroke();
    g.lineDashOffset = 4;
    g.strokeStyle = rgb(B_RGB, 0.5); ellipsePath(g, ob, p); g.stroke();
    g.setLineDash([]);
    g.lineDashOffset = 0;
    // Result1's band: a finer dash, drawn the other way round
    g.setLineDash([2, 6]);
    g.lineDashOffset = 0;
    g.strokeStyle = rgb(R_RGB, 0.5); ellipsePath(g, or, p, true); g.stroke();
    g.setLineDash([]);
    // outer halo rims
    g.lineWidth = 6; g.strokeStyle = rgb(A_RGB, 0.05); ellipsePath(g, oa, p); g.stroke();
    g.strokeStyle = rgb(B_RGB, 0.04); ellipsePath(g, ob, p); g.stroke();
    g.strokeStyle = rgb(R_RGB, 0.04); ellipsePath(g, or, p, true); g.stroke();
    g.globalAlpha = 1;
  }

  // the orbit of the repository lit from the ledger: a bright rim and a soft inner wash
  const ORBS = ['A', 'B', 'R'];
  function drawOrbitGlow(g) {
    for (const r of ORBS) {
      const a = S.orb[r];
      if (a < 0.01) continue;
      const o = r === 'A' ? S.oa : r === 'B' ? S.ob : S.or, c = r === 'A' ? A_RGB : r === 'B' ? B_RGB : R_RGB;
      g.globalAlpha = a;
      orbitFill(g, o, c, 0.06);
      g.lineWidth = 2; g.strokeStyle = rgb(c, 0.85); ellipsePath(g, o, 1); g.stroke();
      g.lineWidth = 9; g.strokeStyle = rgb(c, 0.1); ellipsePath(g, o, 1); g.stroke();
    }
    g.globalAlpha = 1;
  }

  function setFont(g, px, weight = 500) {
    g.font = `${weight} ${px}px "JetBrains Mono", ui-monospace, monospace`;
    if ('letterSpacing' in g) g.letterSpacing = `${(px * 0.12).toFixed(1)}px`;
  }

  function drawRegionLabels(g, a) {
    if (a <= 0) return;
    const small = S.w < 420;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const block = (pos, name, sub, c) => {
      const [x, y] = pos;
      setFont(g, small ? 10.5 : 11.5, 600);
      g.fillStyle = rgb(c, 0.95 * a);
      g.fillText(name, x, y);
      setFont(g, small ? 10 : 11);
      g.fillStyle = rgb(W_RGB, 0.55 * a);
      g.fillText(sub, x, y + 15);
    };
    block(S.labA, 'CLAUDE-CCYCLEI-2', '5 PDF FILES · 246 PP.', A_RGB);
    block(S.labB, 'CREATION-CCYCLEI-24-PRIME', S.subB, B_RGB);
    block(S.labR, 'CLAUDE-CCYCLEI-2-RESULT1', S.subR, R_RGB);
    const L = S.lensLab;
    if (L) {
      setFont(g, small ? 10 : 11, 600);
      g.fillStyle = rgb(M_RGB, 0.9 * a);
      g.fillText(L.txt, L.x, L.y);
      if (S.tall) {
        // a short tick from the caption down into the overlap it names
        g.strokeStyle = rgb(M_RGB, 0.5 * a);
        g.lineWidth = 1;
        g.beginPath(); g.moveTo(L.x, L.y + 5); g.lineTo(L.x, L.y + 14); g.stroke();
      }
    }
    if ('letterSpacing' in g) g.letterSpacing = '0px';
  }

  const QP = [0, 0];
  const qp = (e, t) => {
    const u = 1 - t;
    QP[0] = u * u * e.x0 + 2 * u * t * e.cx + t * t * e.x1;
    QP[1] = u * u * e.y0 + 2 * u * t * e.cy + t * t * e.y1;
    return QP;
  };

  function drawEdges(g) {
    for (let n = 0; n < EDGES.length; n++) {
      const e = EDGES[n];
      const p = easeOut(clamp((S.introT - INTRO.edge0 - n * INTRO.edgeStep) / INTRO.edge));
      e.lab = 0;
      if (p <= 0) continue;
      const a = STAR[e.a], b = STAR[e.b];
      const vis = Math.min(a.fa, b.fa) * Math.max(Math.min(a.dim, b.dim), e.hi);
      const alpha = Math.min(1, e.k.alpha * (1 + e.hi * 2.2)) * vis;
      if (alpha < 0.01) continue;
      g.lineWidth = e.k.width + e.hi * 0.9;
      g.strokeStyle = rgb(e.k.col, alpha);
      g.setLineDash(e.k.dash || []);
      g.beginPath();
      g.moveTo(e.x0, e.y0);
      if (p >= 1) g.quadraticCurveTo(e.cx, e.cy, e.x1, e.y1);
      else {
        // first part of the curve (de Casteljau split at p)
        const c1x = lerp(e.x0, e.cx, p), c1y = lerp(e.y0, e.cy, p);
        const [px, py] = qp(e, p);
        g.quadraticCurveTo(c1x, c1y, px, py);
      }
      g.stroke();
      g.setLineDash([]);
      if (p >= 1 && e.k.flow) arrow(g, e, 0.66, rgb(e.k.col, Math.min(1, alpha * 2.2)));
      e.lab = p >= 1 && e.hi > 0.05 ? e.hi * vis : 0;
    }
  }

  function arrow(g, e, t, col) {
    const [x2, y2] = qp(e, t + 0.02);
    const [x, y] = qp(e, t);
    const ang = Math.atan2(y2 - y, x2 - x);
    const L = 5.5;
    g.strokeStyle = col;
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(x - L * Math.cos(ang - 0.5), y - L * Math.sin(ang - 0.5));
    g.lineTo(x, y);
    g.lineTo(x - L * Math.cos(ang + 0.5), y - L * Math.sin(ang + 0.5));
    g.stroke();
  }

  function drawEdgeLabels(g) {
    const fs = S.w < 420 ? 10 : 10.5;
    let set = false;
    for (const e of EDGES) {
      if (!e.lt || e.lab <= 0.02) continue;
      if (!set) { setFont(g, fs, 500); g.textAlign = 'center'; g.textBaseline = 'middle'; set = true; }
      g.globalAlpha = e.lab;
      g.fillStyle = 'rgba(6,7,16,0.88)';
      g.strokeStyle = rgb(e.k.col, 0.6);
      g.lineWidth = 1;
      g.beginPath();
      const x0 = e.lx - e.lw / 2, y0 = e.ly - 10;
      if (g.roundRect) g.roundRect(x0, y0, e.lw, 20, 10); else g.rect(x0, y0, e.lw, 20);
      g.fill(); g.stroke();
      g.fillStyle = rgb(W_RGB, 0.94);
      g.fillText(e.lt, e.lx, e.ly + 0.5);
    }
    if (set) {
      g.textBaseline = 'alphabetic';
      g.globalAlpha = 1;
      if ('letterSpacing' in g) g.letterSpacing = '0px';
    }
  }

  // light travelling along the relations of the document in focus: one relay per tour step,
  // a steady flow while the visitor holds the focus
  function drawPulses(g, time, flow) {
    const relay = S.relayT < 1;
    if (!relay && !flow) return;
    const tr = easeInOut(S.relayT);
    for (let n = 0; n < EDGES.length; n++) {
      const e = EDGES[n];
      if (!e.k.flow || e.hi < 0.05) continue;
      const vis = Math.min(STAR[e.a].fa, STAR[e.b].fa) * e.hi;
      if (vis < 0.05) continue;
      const spr = e.kind === 'impl' ? GLOW.M : e.kind === 'build' ? GLOW.L : GLOW.C;
      if (flow) {
        const speed = e.kind === 'reprint' ? 0.38 : 0.3;
        for (let m = 0; m < 2; m++) {
          const tt = (time * speed + n * 0.37 + m * 0.5) % 1;
          pulseDot(g, e, tt, spr, vis * Math.sin(Math.PI * tt), 13);
        }
      } else pulseDot(g, e, tr, spr, vis * Math.sin(Math.PI * tr), 16);
    }
    g.globalAlpha = 1;
  }
  function pulseDot(g, e, t, spr, a, sz) {
    if (a < 0.02) return;
    const [x, y] = qp(e, t);
    g.globalAlpha = Math.min(1, a);
    g.drawImage(spr, x - sz / 2, y - sz / 2, sz, sz);
    g.drawImage(GLOW.W, x - 2.2, y - 2.2, 4.4, 4.4);
  }

  function drawStars(g) {
    // non-focused first, then focused on top
    for (let pass = 0; pass < 2; pass++) {
      for (let n = 0; n < STAR.length; n++) {
        const st = STAR[n];
        if ((st.hov > 0.5) !== (pass === 1)) continue;
        drawStar(g, st, n);
      }
    }
  }

  function drawStar(g, st, n) {
    const p = easeOut(clamp((S.introT - INTRO.star0 - n * INTRO.starStep) / INTRO.star));
    if (p <= 0) return;
    st.x = lerp(st.ox, st.hx, p);
    st.y = lerp(st.oy, st.hy, p);
    const sc = (0.35 + 0.65 * p) * (1 + st.hov * zoom());
    const alpha = p * st.fa * st.dim;
    if (alpha < 0.01) return;
    const w = st.cw * sc, h = st.ch * sc;
    const x = st.x, y = st.y;
    // halo in the repository colour
    const glow = GLOW[st.repo] || GLOW.B;
    g.globalAlpha = alpha * (0.32 + st.hov * 0.5);
    g.drawImage(glow, x - w * 1.25, y - h * 0.95, w * 2.5, h * 1.9);
    // page stack (thickness ~ page count)
    for (let l = st.layers; l >= 1; l--) {
      g.globalAlpha = alpha * (0.85 - l * 0.08);
      g.fillStyle = l % 2 ? '#aeb3c6' : '#d9dce7';
      g.fillRect(x - w / 2 + l * 1.5, y - h / 2 - l * 1.5, w, h);
    }
    // the second copy of a byte-identical file
    if (st.repo === 'AB') {
      g.globalAlpha = alpha * 0.9;
      g.strokeStyle = rgb(A_RGB, 0.9);
      g.lineWidth = 1;
      g.strokeRect(x - w / 2 - 3.5, y - h / 2 + 3.5, w, h);
    }
    // cover
    g.globalAlpha = alpha;
    if (st.bmp) g.drawImage(st.bmp, x - w / 2, y - h / 2, w, h);
    else { g.fillStyle = '#eceef5'; g.fillRect(x - w / 2, y - h / 2, w, h); }
    const shade = 0.16 * (1 - st.hov);
    if (shade > 0.01) { g.fillStyle = `rgba(6,7,18,${shade.toFixed(3)})`; g.fillRect(x - w / 2, y - h / 2, w, h); }
    const rc = st.repo === 'A' ? A_RGB : st.repo === 'B' ? B_RGB : st.repo === 'R' ? R_RGB : M_RGB;
    g.strokeStyle = rgb(rc, 0.55 + st.hov * 0.45);
    g.lineWidth = 1 + st.hov;
    g.strokeRect(x - w / 2 + 0.5, y - h / 2 + 0.5, w - 1, h - 1);
    if (st.repo === 'AB') badge(g, x + w / 2, y - h / 2, '≡', alpha);
    else if (st.doc === 'fp') badge(g, x + w / 2, y - h / 2, '≠', alpha);
    else if (st.md) mdTag(g, x + w / 2, y + h / 2, alpha);
    g.globalAlpha = 1;
    label(g, st, x, y, w, h, alpha);
  }

  function badge(g, x, y, ch, alpha) {
    g.globalAlpha = alpha;
    g.fillStyle = 'rgba(8,7,16,0.92)';
    g.strokeStyle = rgb(M_RGB, 0.9);
    g.lineWidth = 1;
    g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = rgb(M_RGB, 1);
    g.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(ch, x, y + 0.5);
    g.textBaseline = 'alphabetic';
  }

  // Result1's Markdown documents carry a small "md" tag on their lower corner
  function mdTag(g, x, y, alpha) {
    g.globalAlpha = alpha;
    g.fillStyle = 'rgba(8,10,16,0.92)';
    g.strokeStyle = rgb(R_RGB, 0.9);
    g.lineWidth = 1;
    g.beginPath();
    if (g.roundRect) g.roundRect(x - 11, y - 6, 18, 12, 3); else g.rect(x - 11, y - 6, 18, 12);
    g.fill(); g.stroke();
    g.fillStyle = rgb(R_RGB, 1);
    g.font = '700 8px "JetBrains Mono", ui-monospace, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('md', x - 2, y + 0.5);
    g.textBaseline = 'alphabetic';
  }

  function label(g, st, x, y, w, h, alpha) {
    // (alpha is applied once, through the fill colour: globalAlpha is 1 here)
    const la = quietLabel(st) ? alpha * st.hov : alpha;
    if (la < 0.02) return;
    const fs = labelFs();
    const { lx, ly, align } = labelPos(st, x, y, w, h, fs);
    if (S.tall && st.hov > 0.05) {
      // phones: a focused name gets a dark plate so it reads over its crowded neighbours
      const bw = Math.max(st.tw, st.nw) + 12, top = ly - fs - 3, bh = (st.note ? fs + 3 : 0) + fs + 8;
      g.fillStyle = `rgba(6,7,16,${(0.8 * st.hov * Math.min(1, la)).toFixed(3)})`;
      g.beginPath();
      const bx = align === 'left' ? lx - 6 : align === 'right' ? lx - bw + 6 : lx - bw / 2;
      if (g.roundRect) g.roundRect(bx, top, bw, bh, 6); else g.rect(bx, top, bw, bh);
      g.fill();
    }
    setFont(g, fs, st.hov > 0.5 ? 600 : 500);
    g.textAlign = align;
    g.fillStyle = rgb(st.hov > 0.5 ? W_RGB : [185, 192, 214], la * (0.75 + st.hov * 0.25));
    g.fillText(st.label.toUpperCase(), lx, ly);
    if (st.note) {
      setFont(g, fs - 1);
      g.fillStyle = rgb(st.repo === 'A' ? A_RGB : B_RGB, la * 0.95);
      g.fillText(st.note.toUpperCase(), lx, ly + fs + 3);
    }
    if ('letterSpacing' in g) g.letterSpacing = '0px';
  }

  // ---------------------------------------------------------------- deck: links, tilt, reveal
  const flatTimers = new Map();
  cards.forEach((c) => {
    const doc = c.dataset.doc;
    const on = () => { if (S.cardDoc !== doc) { S.cardDoc = doc; userActive(); if (S.hover < 0) refocus(); } };
    const off = () => { if (S.cardDoc === doc) { S.cardDoc = null; userActive(); if (S.hover < 0) refocus(); } };
    c.addEventListener('pointerenter', on);
    c.addEventListener('pointerleave', off);
    c.addEventListener('focusin', on);
    c.addEventListener('focusout', (e) => { if (!c.contains(e.relatedTarget)) off(); });
    const inner = c.querySelector('.lib-card__inner');
    if (!inner) return;
    const tilt = !touch && !reduced && gsap;
    const rx = tilt ? gsap.quickTo(inner, 'rotationX', { duration: 0.7, ease: 'power3' }) : null;
    const ry = tilt ? gsap.quickTo(inner, 'rotationY', { duration: 0.7, ease: 'power3' }) : null;
    c.addEventListener('pointermove', (e) => {
      const r = inner.getBoundingClientRect();
      if (!r.width) return;
      const px = clamp((e.clientX - r.left) / r.width), py = clamp((e.clientY - r.top) / r.height);
      inner.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
      inner.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
      if (rx && e.pointerType === 'mouse') {
        // the card becomes a 3D scene only while it tilts (CSS .is-3d), and flat again once it has settled
        if (!c.classList.contains('is-3d')) { clearTimeout(flatTimers.get(c)); c.classList.add('is-3d'); }
        rx((0.5 - py) * 9); ry((px - 0.5) * 11);
      }
    });
    c.addEventListener('pointerleave', () => {
      if (!rx) return;
      rx(0); ry(0);
      clearTimeout(flatTimers.get(c));
      flatTimers.set(c, setTimeout(() => c.classList.remove('is-3d'), 950));
    });
  });

  const unrevealed = new Set();
  if (!reduced && gsap && ST) {
    cards.forEach((c) => unrevealed.add(c));
    gsap.set(cards, { opacity: 0, y: 70, rotationX: -16, transformPerspective: 1000, transformOrigin: '50% 0%' });
    const batch = ST.batch(cards, {
      start: 'top 92%', once: true,
      onEnter: (els) => {
        const todo = els.filter((c) => unrevealed.has(c));
        todo.forEach((c) => unrevealed.delete(c));
        if (todo.length) gsap.to(todo, { opacity: 1, y: 0, rotationX: 0, duration: 1.1, ease: 'power3.out', stagger: 0.09, overwrite: true, clearProps: 'transform,opacity' });
      },
    });
    triggers.push(...batch);
  }
  function revealAll() {
    if (!unrevealed.size || !gsap) return;
    const list = [...unrevealed];
    unrevealed.clear();
    gsap.killTweensOf(list);
    gsap.set(list, { clearProps: 'transform,opacity' });
  }

  // ---------------------------------------------------------------- stage on screen: intro, then the tour
  const ioStage = new IntersectionObserver((entries) => {
    const en = entries[entries.length - 1];
    stageOn = en.isIntersecting;
    if (!S.started && en.intersectionRatio >= 0.3) { S.started = true; poke(); }
    if (stageOn && S.started) { if (!tourTimer) scheduleTour(600); } else { clearTimeout(tourTimer); tourTimer = 0; }
  }, { threshold: [0, 0.3] });
  ioStage.observe(stageEl);
  ios.push(ioStage);

  // totals count up when the head comes into view
  const head = q('.lib-const__head');
  if (head && !reduced && gsap) {
    tot.d = 0; tot.p = 0; renderTotals();
    const ioHead = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      ioHead.disconnect();
      const vis = cards.filter((c) => !c.hidden);
      animateTotals(vis.length, vis.reduce((t, c) => t + (+c.dataset.pages || 0), 0), [0, 0]);
    }, { threshold: 0.5 });
    ioHead.observe(head);
    ios.push(ioHead);
  } else renderTotals();

  // ---------------------------------------------------------------- code panel
  const code = q('.lib-code');
  if (code) {
    // each bar block grows when it comes into view on its own (the whole panel is several screens tall on
    // phones and tablets, so a share of it never shows at once); the package list may sit in a closed fold
    const inView = [q('[data-lib-split]'), q('[data-lib-lang]'), q('[data-lib-growth]'), q('.lib-pkgs')].filter(Boolean);
    if (reduced) inView.forEach((n) => n.classList.add('is-in'));
    else ios.push(seen(inView, (n) => n.classList.add('is-in'), { rootMargin: '0px 0px -12% 0px' }));
    // language highlight shared by the bar, the legend and the growth columns
    const langNodes = $$('[data-lang]', code);
    const setLang = (l) => langNodes.forEach((n) => {
      n.classList.toggle('is-on', !!l && n.dataset.lang === l);
      n.classList.toggle('is-dim', !!l && n.dataset.lang !== l);
    });
    $$('.lib-lang__legend li, .lib-lang__bar span', code).forEach((n) => {
      n.addEventListener('pointerenter', () => setLang(n.dataset.lang));
      n.addEventListener('pointerleave', () => setLang(null));
      n.addEventListener('focus', () => setLang(n.dataset.lang));
      n.addEventListener('blur', () => setLang(null));
    });
    // growth by cycle
    const out = q('[data-lib-gout]');
    const cols = $$('.lib-gcol', code);
    const showCycle = (btn) => {
      if (!btn || !out) return;
      const d = btn.dataset;
      const prev = cols[cols.indexOf(btn) - 1];
      const delta = prev && d.cycle !== 'PRIME' && prev.dataset.cycle !== 'PRIME' ? ` · +${fmtInt(+d.total - +prev.dataset.total)} since Cycle ${prev.dataset.cycle}` : '';
      const parts = (d.langs || '').split(',').map((kv) => kv.split(':')).filter((kv) => kv.length === 2 && +kv[1] > 1000).map(([k, v]) => `${LANG[k] || k} ${fmtInt(+v)}`);
      out.innerHTML = `Cycle ${d.cycle} · <b>${fmtInt(+d.total)}</b> ${d.cycle === 'PRIME' ? 'Python lines' : 'lines'} in ${d.files} files${delta}${parts.length > 1 ? ` · ${parts.join(' · ')}` : ''}`;
      cols.forEach((c) => c.classList.toggle('is-on', c === btn));
    };
    cols.forEach((b) => {
      b.addEventListener('pointerenter', () => showCycle(b));
      b.addEventListener('focus', () => showCycle(b));
      b.addEventListener('click', () => showCycle(b));
    });
    showCycle(cols[cols.length - 1]);

    // terminal: copy buttons + typing. A command breaks only between its words, never inside a flag
    // (-s, -e) or a quoted argument ('.[report]'): each word is a no-wrap span
    const term = q('[data-lib-term]');
    const showCmd = (l, s) => l.replaceChildren(...s.split(/( +)/).filter(Boolean).map((w) => {
      if (!w.trim()) return document.createTextNode(w);
      const t = document.createElement('span');
      t.className = 'lib-tk'; t.textContent = w;
      return t;
    }));
    if (term) $$('[data-cmd]', term).forEach((l) => showCmd(l, l.dataset.cmd || l.textContent));
    $$('[data-copy]', code).forEach((btn) => btn.addEventListener('click', async () => {
      const cmd = btn.parentElement?.querySelector('[data-cmd]')?.dataset.cmd || '';
      const ok = await copyText(cmd);
      btn.textContent = ok ? 'Copied' : 'Select';
      btn.classList.toggle('is-done', ok);
      timers.push(setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('is-done'); }, 1600));
    }));
    if (term && !reduced && gsap) {
      const lines = $$('[data-cmd]', term);
      lines.forEach((l) => { l.textContent = ''; });
      const ioTerm = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        ioTerm.disconnect();
        const tl = gsap.timeline();
        lines.forEach((l) => {
          const text = l.dataset.cmd || '';
          const o = { n: 0 };
          tl.to(o, {
            n: text.length, duration: Math.max(0.35, text.length * 0.028), ease: 'none',
            onStart: () => l.classList.add('is-typing'),
            onUpdate: () => { const n = Math.round(o.n); if (n !== o.k) { o.k = n; showCmd(l, text.slice(0, n)); } },
            onComplete: () => { showCmd(l, text); l.classList.remove('is-typing'); },
          }, '+=0.18');
        });
      }, { threshold: 0.6 });
      ioTerm.observe(term);
      ios.push(ioTerm);
    }
  }

  // ---------------------------------------------------------------- code panel: Result1, core file → code
  // A treemap of creation/, experiments/ and tests/ (area = lines of Python, squarified to the box) under
  // the five core files of Claude-CCycleI-2. Pick a core file: the packages that implement its concepts
  // light up and wires run to them; pick a package: wires run up to the core files it implements, and
  // the readout names its experiments. While nobody points at it, it walks through the five files.
  const r1 = q('[data-lib-r1]');
  const tree = q('[data-lib-tree]');
  const minNote = q('.lib-tree__min');
  const r1Main = q('.lib-r1__main');
  const wires = q('.lib-r1__wires');
  const outEl = q('[data-lib-r1out]');
  const cfs = $$('.lib-cf', section);
  const tiles = $$('.lib-tile', section);
  const R1GH = 'https://github.com/Ali-Al-Habsyi/Claude-CCycleI-2-Result1';
  const R1_LINES = 13215;
  const GROUP = { concept: 'Implements the core files', engine: 'numpy engine', reality: 'The synthetic reality', tool: 'Measures & reports', exp: 'Experiments', tests: 'Tests' };
  const R1_TOUR = ['wp', 'cc2p', 'fp', 'cdl1', 'cc2'];
  const R1S = { sel: null, hov: null, tour: null, tourI: -1, tourTimer: 0, userAt: -1e9, vis: false, shown: '', ro: null, io: null, aspect: 0, boxH: 0, outW: 0 };
  // where the mouse last moved or turned the wheel (window, after every handler of the move, which compares with
  // the move before): see the hover of Result1's panel below. A hover that a scroll carried away from under the
  // pointer ends at the pointer's next move off the panel (unless the focus is in it: a keyboard hover ends on blur).
  // (a pointer event's place has fractions of a pixel, a wheel event's is whole: under a pixel is no move)
  const movedFrom = (e) => !(Math.abs(e.clientX - R1S.px) < 1 && Math.abs(e.clientY - R1S.py) < 1);
  const trackPointer = (e) => {
    if (e.type === 'pointermove' && e.pointerType !== 'mouse') return;
    const movedNow = movedFrom(e);
    R1S.px = e.clientX; R1S.py = e.clientY;
    if (movedNow && e.type === 'pointermove' && R1S.hov && r1 && !r1.contains(e.target) && !r1.contains(document.activeElement)) { R1S.hov = null; r1Update(); }
  };
  window.addEventListener('pointermove', trackPointer, { passive: true });
  window.addEventListener('wheel', trackPointer, { passive: true });
  const listOf = (v) => (v || '').split(' ').filter(Boolean);
  const cfBy = Object.fromEntries(cfs.map((b) => [b.dataset.cf, b]));
  const tileBy = Object.fromEntries(tiles.map((t) => [t.dataset.pkg, t]));
  const xpLink = (e) => `<a class="lib-xp" href="#experiments" data-exp="${e}" aria-label="Experiment ${e}, Act V">${e}</a>`;
  const defaultOut = outEl ? outEl.innerHTML : '';

  // squarified treemap (Bruls, Huizing, van Wijk) of values into a w × h box; returns [x, y, w, h] per item
  function squarify(vals, W, H) {
    const total = vals.reduce((t, v) => t + v, 0) || 1, k = (W * H) / total;
    const items = vals.map((v, i) => ({ i, a: v * k, r: null })).sort((a, b) => b.a - a.a);
    let x = 0, y = 0, w = W, h = H, row = [];
    const worst = (rw, side) => {
      let sum = 0, mx = 0, mn = Infinity;
      for (const r of rw) { sum += r.a; mx = Math.max(mx, r.a); mn = Math.min(mn, r.a); }
      return Math.max((side * side * mx) / (sum * sum), (sum * sum) / (side * side * mn));
    };
    const place = (rw) => {
      const sum = rw.reduce((t, r) => t + r.a, 0);
      if (w >= h) { const cw = sum / h; let yy = y; rw.forEach((r) => { const rh = r.a / cw; r.r = [x, yy, cw, rh]; yy += rh; }); x += cw; w -= cw; }
      else { const rh = sum / w; let xx = x; rw.forEach((r) => { const rw2 = r.a / rh; r.r = [xx, y, rw2, rh]; xx += rw2; }); y += rh; h -= rh; }
    };
    for (let n = 0; n < items.length;) {
      const side = Math.min(w, h), it = items[n];
      if (!row.length || worst([...row, it], side) <= worst(row, side)) { row.push(it); n++; } else { place(row); row = []; }
    }
    if (row.length) place(row);
    const out = [];
    items.forEach((it, rank) => { out[it.i] = { rect: it.r, rank }; });
    return out;
  }

  function layoutTree() {
    if (!tree) return;
    tree.classList.add('is-laid');
    const cw = tree.clientWidth, ch = tree.clientHeight;
    if (!cw || !ch) return;
    const W = cw / ch, H = 1;
    if (Math.abs(W - R1S.aspect) > 0.01 || Math.abs(ch - R1S.boxH) > 24) {
      R1S.aspect = W; R1S.boxH = ch;
      // area = lines of Python, except that the smallest packages grow to a tile of at least 24 × 24 px once
      // drawn (2 px gaps), a target that is easy to hit (utils/ alone would be a 19 px strip on a desktop and an
      // 11 px one on a phone); their labels keep the true counts and the legend says so
      const vals = tiles.map((t) => +t.dataset.lines || 1);
      let res = squarify(vals, W, H), grown = false;
      for (let it = 0; it < 12; it++) {
        let more = false;
        res.forEach((r, i) => {
          const m = Math.min(r.rect[2], r.rect[3]) * ch; // units of the box height → px
          if (m < 28) { vals[i] *= Math.min(2, (28 / m) * 1.02); more = true; }
        });
        if (!more) break;
        grown = true;
        res = squarify(vals, W, H);
      }
      if (minNote) minNote.hidden = !grown;
      tiles.forEach((t, i) => {
        const [x, y, w, h] = res[i].rect;
        t.style.left = `calc(${((x / W) * 100).toFixed(3)}% + 2px)`;
        t.style.top = `calc(${((y / H) * 100).toFixed(3)}% + 2px)`;
        t.style.width = `calc(${((w / W) * 100).toFixed(3)}% - 4px)`;
        t.style.height = `calc(${((h / H) * 100).toFixed(3)}% - 4px)`;
        t.style.setProperty('--i', res[i].rank);
        t.dataset.w = (w / W).toFixed(5); t.dataset.h = (h / H).toFixed(5);
      });
    }
    // what fits inside each tile at this size: the name, the number, the file count
    tiles.forEach((t) => {
      const pw = +t.dataset.w * cw - 4, ph = +t.dataset.h * ch - 4;
      t.classList.toggle('is-xxs', pw < 34 || ph < 22);
      t.classList.toggle('is-xs', pw < 72 || ph < 46);
      t.classList.toggle('is-s', pw < 98 || ph < 66);
    });
  }

  // wires: from a core file down to its packages, or from a package up to its core files
  function drawWires(d, hitTiles, hitCfs, instant = false) {
    if (!wires || !r1Main) return;
    wires.classList.remove('is-on');
    if (!d || !hitTiles.length || !hitCfs.length) { wires.innerHTML = ''; return; }
    const box = r1Main.getBoundingClientRect();
    const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2, r.top - box.top, r.bottom - box.top]; };
    const pairs = d.t === 'cf' ? hitTiles.map((t) => [hitCfs[0], t]) : hitCfs.map((b) => [b, hitTiles[0]]);
    let html = '';
    for (const [b, t] of pairs) {
      const [bx, , , bb] = mid(b), [tx, ty] = mid(t);
      const dy = ty - bb;
      const dPath = `M${bx.toFixed(1)} ${bb.toFixed(1)} C${bx.toFixed(1)} ${(bb + dy * 0.55).toFixed(1)} ${tx.toFixed(1)} ${(ty - dy * 0.45).toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`;
      const ex = (d.t === 'cf' ? tx : bx).toFixed(1), ey = (d.t === 'cf' ? ty : bb).toFixed(1);
      html += `<path class="w-glow" d="${dPath}"/><path class="w-base" d="${dPath}"/><path class="w-flow" d="${dPath}"/>`;
      html += `<circle class="w-halo" cx="${ex}" cy="${ey}" r="7"/><circle cx="${ex}" cy="${ey}" r="3"/>`;
    }
    wires.setAttribute('viewBox', `0 0 ${box.width.toFixed(1)} ${box.height.toFixed(1)}`);
    wires.innerHTML = html;
    wires.querySelectorAll('path').forEach((pth) => { pth.style.setProperty('--len', (pth.getTotalLength() + 2).toFixed(1)); });
    if (instant || reduced) { wires.classList.add('is-on'); return; }
    void wires.getBoundingClientRect();
    requestAnimationFrame(() => wires.classList.add('is-on'));
  }

  function outHtml(d) {
    if (!d) return defaultOut;
    if (d.t === 'cf') {
      const b = cfBy[d.id];
      const pk = tiles.filter((t) => listOf(t.dataset.cf).includes(d.id));
      const err = b.dataset.err;
      return `<p class="lib-k t-micro"><span>Core file → code</span><b>${pk.length} package${pk.length === 1 ? '' : 's'}</b></p>`
        + `<p class="lib-r1__h">${b.querySelector('.lib-cf__k')?.textContent || ''}<small>${b.title}</small></p>`
        + `<p class="lib-r1__d">${b.querySelector('.lib-cf__c')?.innerHTML || ''}</p>`
        + `<p class="lib-r1__row"><span>Implemented in</span>${pk.map((t) => `<span class="lib-r1__pk">${t.dataset.pkg}/</span>`).join('')}</p>`
        + `<p class="lib-r1__row"><span>Tested in</span>${listOf(b.dataset.exp).map(xpLink).join('')}${err ? `<a class="lib-xp lib-xp--err" href="#experiments" data-exp="E18" aria-label="${err} in Result1’s errata, experiment E18">≠ ${err}</a>` : ''}</p>`;
    }
    const t = tileBy[d.id];
    const lines = +t.dataset.lines || 0, files = +t.dataset.files || 0;
    const cf = listOf(t.dataset.cf), ex = listOf(t.dataset.exp);
    return `<p class="lib-k t-micro"><span>${GROUP[t.dataset.group] || ''}</span><b>${((lines / R1_LINES) * 100).toFixed(1)}% of ${fmtInt(R1_LINES)} lines</b></p>`
        + `<p class="lib-r1__h">${t.querySelector('.lib-tile__k')?.textContent || ''}<small>${files} file${files === 1 ? '' : 's'} · ${fmtInt(lines)} lines</small></p>`
        + `<p class="lib-r1__d">${t.querySelector('.lib-tile__d')?.innerHTML || ''}</p>`
        + (cf.length ? `<p class="lib-r1__row"><span>Implements</span>${cf.map((c) => `<span class="lib-r1__cfk">${cfBy[c]?.title || c}</span>`).join('')}</p>` : '')
        + (ex.length ? `<p class="lib-r1__row"><span>Tested in</span>${ex.map(xpLink).join('')}</p>` : '')
        + `<a class="lib-r1__gh" href="${R1GH}/tree/main/${t.dataset.path}" target="_blank" rel="noopener" data-cursor="open">Open ${t.dataset.path} <span aria-hidden="true">↗</span></a>`;
  }
  function renderOut(d) {
    if (!outEl) return;
    outEl.innerHTML = outHtml(d);
    outEl.classList.remove('is-swap'); void outEl.offsetWidth; outEl.classList.add('is-swap');
  }
  // The readouts that change by themselves (the tour's five core files, and the default one between them) never change
  // the readout's height: it keeps the tallest of them at this width, measured on an invisible copy beside it (again
  // when its width changes, and once the fonts are in).
  function reserveOut(force = false) {
    if (!outEl?.parentElement) return;
    const w = outEl.offsetWidth;
    if (!w || (w === R1S.outW && !force)) return;
    R1S.outW = w;
    const ghost = document.createElement('div');
    ghost.className = outEl.className.replace(/\bis-swap\b/, '');
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, { position: 'absolute', left: '0', top: '0', width: `${w}px`, visibility: 'hidden', pointerEvents: 'none' });
    outEl.parentElement.append(ghost);
    let h = 0;
    for (const d of [null, ...R1_TOUR.map((id) => ({ t: 'cf', id }))]) { ghost.innerHTML = outHtml(d); h = Math.max(h, ghost.offsetHeight); }
    ghost.remove();
    outEl.style.minHeight = `${h}px`;
  }

  function r1Update(instant = false) {
    if (!r1) return;
    const d = R1S.hov || R1S.sel || R1S.tour;
    cfs.forEach((b) => b.setAttribute('aria-pressed', String(R1S.sel?.t === 'cf' && R1S.sel.id === b.dataset.cf)));
    tiles.forEach((t) => t.setAttribute('aria-pressed', String(R1S.sel?.t === 'pkg' && R1S.sel.id === t.dataset.pkg)));
    let hitTiles = [], hitCfs = [];
    if (d?.t === 'cf' && cfBy[d.id]) { hitTiles = tiles.filter((t) => listOf(t.dataset.cf).includes(d.id)); hitCfs = [cfBy[d.id]]; }
    else if (d?.t === 'pkg' && tileBy[d.id]) { hitTiles = [tileBy[d.id]]; hitCfs = listOf(tileBy[d.id].dataset.cf).map((c) => cfBy[c]).filter(Boolean); }
    tiles.forEach((t) => t.classList.toggle('is-hit', hitTiles.includes(t)));
    cfs.forEach((b) => b.classList.toggle('is-hit', hitCfs.includes(b)));
    tree?.classList.toggle('has-sel', !!d);
    const key = d ? `${d.t}:${d.id}` : '';
    if (key === R1S.shown && !instant) return;
    if (key !== R1S.shown) renderOut(d);
    R1S.shown = key;
    drawWires(d, hitTiles, hitCfs, instant);
  }

  // the visitor takes over: the tour stops and the readout speaks again
  function r1User() {
    R1S.userAt = performance.now();
    if (R1S.tour) R1S.tour = null;
    outEl?.setAttribute('aria-live', 'polite');
    r1Arm(7200);
  }
  function r1Arm(ms) { clearTimeout(R1S.tourTimer); R1S.tourTimer = reduced ? 0 : setTimeout(r1TourTick, ms); }
  function r1TourTick() {
    R1S.tourTimer = 0;
    if (reduced || motionPaused() || !R1S.vis || document.hidden) return; // re-armed when it comes back on screen
    const idle = performance.now() - R1S.userAt;
    if (R1S.sel || R1S.hov || idle < 7000) { r1Arm(Math.max(900, 7000 - idle)); return; }
    R1S.tourI = (R1S.tourI + 1) % (R1_TOUR.length + 1);
    R1S.tour = R1S.tourI < R1_TOUR.length ? { t: 'cf', id: R1_TOUR[R1S.tourI] } : null;
    outEl?.setAttribute('aria-live', 'off'); // the tour is not announced
    r1Update();
    r1Arm(R1S.tour ? 3400 : 2600);
  }

  if (r1 && tree && tiles.length) {
    const pick = (t, id) => {
      R1S.sel = R1S.sel && R1S.sel.t === t && R1S.sel.id === id ? null : { t, id };
      r1User(); r1Update();
    };
    const hoverOn = (t, id) => { R1S.hov = { t, id }; r1User(); r1Update(); };
    const hoverOff = (t, id) => { if (R1S.hov && R1S.hov.t === t && R1S.hov.id === id) { R1S.hov = null; r1Update(); } };
    // A hover follows the pointer, not the page: when the page scrolls under a pointer that stays put, the browser
    // still sends enter and leave events as the files and packages pass under it, and the readout would change its
    // height under the reader. So only a pointer that has moved hovers (R1S.px / py: where the last move or wheel
    // left it), and its next move over the panel sets right whatever the scroll passed under it.
    const moved = movedFrom;
    const hoverAt = (target) => {
      const n = target?.closest?.('.lib-cf[data-cf], .lib-tile[data-pkg]');
      const d = !n ? null : n.classList.contains('lib-cf') ? { t: 'cf', id: n.dataset.cf } : { t: 'pkg', id: n.dataset.pkg };
      if ((d ? `${d.t}:${d.id}` : '') === (R1S.hov ? `${R1S.hov.t}:${R1S.hov.id}` : '')) return;
      if (d) hoverOn(d.t, d.id); else hoverOff(R1S.hov.t, R1S.hov.id);
    };
    r1.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && moved(e)) hoverAt(e.target); }, { passive: true });
    r1.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && moved(e) && R1S.hov) hoverOff(R1S.hov.t, R1S.hov.id); });
    cfs.forEach((b) => {
      const id = b.dataset.cf;
      b.addEventListener('click', () => pick('cf', id));
      b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && moved(e)) hoverOn('cf', id); });
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) hoverOn('cf', id); });
      b.addEventListener('blur', () => hoverOff('cf', id));
    });
    tiles.forEach((t) => {
      const id = t.dataset.pkg;
      t.setAttribute('aria-label', `${t.querySelector('.lib-tile__k')?.textContent || id}: ${t.dataset.files} files, ${fmtInt(+t.dataset.lines)} lines`);
      t.addEventListener('click', () => pick('pkg', id));
      t.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && moved(e)) hoverOn('pkg', id); });
      t.addEventListener('focus', () => { if (t.matches(':focus-visible')) hoverOn('pkg', id); });
      t.addEventListener('blur', () => hoverOff('pkg', id));
    });
    r1.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || (!R1S.sel && !R1S.hov)) return;
      R1S.sel = null; R1S.hov = null; r1User(); r1Update();
    });
    layoutTree();
    reserveOut();
    document.fonts?.ready?.then(() => reserveOut(true));
    // re-squarify on a new box, and move the wires with it
    if ('ResizeObserver' in window) {
      R1S.ro = new ResizeObserver(() => { layoutTree(); reserveOut(); if (R1S.shown) r1Update(true); });
      R1S.ro.observe(tree);
    }
    if (!reduced) r1.classList.add('is-pre');
    R1S.io = new IntersectionObserver((entries) => {
      const en = entries[entries.length - 1];
      // wires may flow whenever the panel shows; the tour waits until a fifth of it is on screen
      r1.classList.toggle('is-vis', en.isIntersecting);
      R1S.vis = en.isIntersecting && en.intersectionRatio >= 0.2;
      if (R1S.vis) { if (!R1S.tourTimer) r1Arm(R1S.tour ? 3400 : 2600); }
      else { clearTimeout(R1S.tourTimer); R1S.tourTimer = 0; }
    }, { threshold: [0, 0.2, 0.4] });
    R1S.io.observe(r1);
    ios.push(R1S.io);
    // the tiles settle in, largest first, once the treemap itself is in view; afterwards hover
    // transitions run without the stagger
    if (!reduced) {
      const ioTree = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting) || !r1.classList.contains('is-pre')) return;
        ioTree.disconnect();
        r1.classList.add('is-enter');
        requestAnimationFrame(() => r1.classList.remove('is-pre'));
        timers.push(setTimeout(() => r1.classList.remove('is-enter'), 2400));
      }, { threshold: 0.25 });
      ioTree.observe(tree);
      ios.push(ioTree);
    }
  }

  // the code head: lines per repository; pointing at one fades the other repository's part of the panel
  if (code) {
    const splitNodes = $$('[data-lib-split] [data-repo]', code);
    const parts = { B: [...$$('[data-repo-part="B"]', code), q('.lib-code__grid')], R: [...$$('[data-repo-part="R"]', code), r1] };
    const setSplit = (r) => {
      splitNodes.forEach((n) => { n.classList.toggle('is-on', !!r && n.dataset.repo === r); n.classList.toggle('is-dim', !!r && n.dataset.repo !== r); });
      Object.entries(parts).forEach(([k, els]) => els.forEach((el) => el?.classList.toggle('is-dim', !!r && k !== r)));
    };
    $$('.lib-split__legend li', code).forEach((n) => {
      n.addEventListener('pointerenter', () => setSplit(n.dataset.repo));
      n.addEventListener('pointerleave', () => setSplit(null));
      n.addEventListener('focus', () => setSplit(n.dataset.repo));
      n.addEventListener('blur', () => setSplit(null));
    });
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
    } catch { /* fall through to the textarea route */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
      document.body.append(ta); ta.select();
      const ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch { return false; }
  }

  // ---------------------------------------------------------------- finale: the orbit closes
  const end = q('.lib-end');
  const ring = q('.lib-end__ring');
  const arcs = $$('.lib-end__ring, .lib-end__glow', section);
  const dots = $$('.lib-end__star, .lib-end__halo', section);
  let orbitP = -1;
  const setOrbit = (p) => {
    if (Math.abs(p - orbitP) < 0.0004) return; // the scroll moved less than the orbit can show
    orbitP = p;
    const off = (1 - p).toFixed(4), a = -Math.PI / 2 + p * TAU;
    const cx = (500 + 470 * Math.cos(a)).toFixed(1), cy = (500 + 470 * Math.sin(a)).toFixed(1);
    arcs.forEach((n) => { n.style.strokeDashoffset = off; });
    dots.forEach((n) => { n.setAttribute('cx', cx); n.setAttribute('cy', cy); });
    end?.classList.toggle('is-closed', p > 0.995);
  };
  if (end && ring) {
    if (reduced || !ST) setOrbit(1);
    else {
      setOrbit(0);
      triggers.push(ST.create({ trigger: end, start: 'top 85%', end: 'bottom bottom', onUpdate: (self) => setOrbit(self.progress) }));
    }
  }
  $$('.lib-portal', section).forEach((pEl) => pEl.addEventListener('pointermove', (e) => {
    const r = pEl.getBoundingClientRect();
    pEl.style.setProperty('--px', `${(e.clientX - r.left).toFixed(0)}px`);
    pEl.style.setProperty('--py', `${(e.clientY - r.top).toFixed(0)}px`);
  }));

  updateHud();
  poke();

  // read-only probe for automated checks (star positions in canvas pixels, interaction state)
  Object.defineProperty(section, '__library', {
    configurable: true,
    value: {
      stars: () => STAR.map((st) => ({ id: st.id, doc: st.doc, x: st.x, y: st.y, w: st.cw, h: st.ch, fa: st.fa })),
      state: () => ({ filter: S.filter, hover: S.hover, focus: S.focusDoc, started: S.started, intro: S.introT, tall: S.tall, tour: S.tourDoc, frames: S.frames, animating, stageOn, tourTimer: !!tourTimer, slot: S.tourSlot, userAt: S.userAt }),
      labels: () => EDGES.filter((e) => e.lt && e.inc).map((e) => ({ text: e.lt, x: e.lx, y: e.ly, w: e.lw })),
      names: () => STAR.map((st) => ({ id: st.id, side: st.side, r: labelRect(st, 1) })).filter((n) => n.r),
      mode: () => S.mode,
      repo: () => ({ pin: S.repoPin, hov: S.repoHov, hi: S.repoHi }),
      r1: () => ({ sel: R1S.sel, hov: R1S.hov, tour: R1S.tour, shown: R1S.shown, wires: wires ? wires.querySelectorAll('.w-base').length : 0, vis: R1S.vis }),
    },
  });

  return {
    destroy() {
      stage.destroy();
      tip.hide();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', trackPointer);
      window.removeEventListener('wheel', trackPointer);
      window.removeEventListener('resize', onWinResize);
      deck.removeEventListener('scroll', onShelfScroll);
      shelfMQ.removeEventListener?.('change', onShelfMQ);
      flashObs.disconnect();
      cancelAnimationFrame(shelfRaf);
      triggers.forEach((t) => t?.kill?.());
      ios.forEach((o) => o.disconnect());
      timers.forEach((t) => clearTimeout(t));
      clearTimeout(refreshTimer);
      clearTimeout(tourTimer);
      cancelAnimationFrame(loopRaf);
      document.removeEventListener('visibilitychange', onVisTour);
      document.removeEventListener('visibilitychange', onVisR1);
      offMotion();
      clearTimeout(R1S.tourTimer);
      R1S.ro?.disconnect();
      flatTimers.forEach((t) => clearTimeout(t));
      flipTween?.kill();
    },
  };
}
