// Chapter 14 — Library · the document constellation, the code panel and the closing orbit.
//
// Constellation: every PDF of the two source repositories drawn as a real
// cover on a star map. Two repository orbits overlap like a Venn diagram:
// Claude-CCycleI-2 (one upload of five core files) and Creation-CCycleI-24-PRIME
// (documents, reports and code). The four byte-identical core files (same md5
// in both clones) sit in the overlap; the Final Proposal is a binary star whose
// two editions straddle it. A cover's size and the stack behind it grow with
// its page count. Lines show documented relations only:
//   implemented in  — results/source-inventory.json (Cycle PRIME, five proposal
//                     PDFs) and results/cycle24-inventory.json (Cycle 24, the
//                     final proposal and CrossDL Derivatives II)
//   reprinted in    — each technical report reprints the one before it
//   same title      — the WORMPROPAGATION FOR TRAINING THE DLCOSMOS running title
//   two editions    — FINAL_PROPOSAL, md5 differ; draft → PRIME for Cycle 2
// The card deck below carries the same documents; filter chips, hover and
// focus are shared between map and deck (Flip re-layout, animated totals,
// 3D tilt + glow). Code panel: language composition, growth by cycle, copy
// buttons. Finale: an orbit that closes as the chapter ends.

import { createStage } from '../core/stage.js';
import { clamp, lerp, TAU, rng, $, $$, isTouch, tip } from '../core/utils.js';

const A_RGB = [140, 107, 255]; // Claude-CCycleI-2
const B_RGB = [77, 243, 255]; // Creation-CCycleI-24-PRIME
const M_RGB = [255, 79, 216]; // accent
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

// One star per PDF edition. wide / tall: [u, v, label side] (u = null: middle of the lens).
const STARS = [
  { id: 'fp', doc: 'fp', repo: 'A', label: 'Final Proposal', note: 'newer edition', img: 'fp', wide: [0.08, -0.56, 't'], tall: [0.06, -0.6, 'b'] },
  { id: 'fp0', doc: 'fp', repo: 'B', label: 'Final Proposal', note: 'earlier edition', img: 'fp-earlier', wide: [0.72, -0.56, 't'], tall: [0.74, -0.6, 'b'] },
  { id: 'cc2', doc: 'cc2', repo: 'AB', label: 'Cycle 2', img: 'cc2', wide: [null, -0.31, 'r'], tall: [0.22, -0.18, 'b'] },
  { id: 'cc2p', doc: 'cc2p', repo: 'AB', label: 'Cycle 2 PRIME', img: 'cc2-prime', wide: [null, -0.02, 'r'], tall: [0.22, 0.38, 'b'] },
  { id: 'wp', doc: 'wp', repo: 'AB', label: 'WormPropagation', img: 'wp-prime', wide: [null, 0.27, 'r'], tall: [0.55, -0.18, 'b'] },
  { id: 'cdl1', doc: 'cdl1', repo: 'AB', label: 'CrossDL I', img: 'crossdl-1', wide: [null, 0.56, 'r'], tall: [0.55, 0.38, 'b'] },
  { id: 'notes', doc: 'notes', repo: 'B', label: 'Notes', img: 'notes', wide: [1.13, -0.22, 'b'], tall: [1.13, -0.45, 'b'] },
  { id: 'cdl2', doc: 'cdl2', repo: 'B', label: 'CrossDL II', img: 'crossdl-2', wide: [1.13, 0.46, 'b'], tall: [1.13, 0.45, 'b'] },
  { id: 'cp', doc: 'cp', repo: 'B', label: 'Report PRIME', img: 'cycle-prime', wide: [1.56, -0.56, 'r'], tall: [1.5, -0.55, 'b'] },
  { id: 'c22', doc: 'c22', repo: 'B', label: 'Report 22', img: 'cycle-22', wide: [1.8, -0.19, 'r'], tall: [1.86, -0.25, 'b'] },
  { id: 'c23', doc: 'c23', repo: 'B', label: 'Report 23', img: 'cycle-23', wide: [1.8, 0.21, 'r'], tall: [1.86, 0.25, 'b'] },
  { id: 'c24', doc: 'c24', repo: 'B', label: 'Report 24', img: 'cycle-24', wide: [1.56, 0.58, 'r'], tall: [1.5, 0.55, 'b'] },
];
const SI = Object.fromEntries(STARS.map((s, i) => [s.id, i]));
const KIND = {
  edition: { label: '≠ two editions', col: M_RGB, alpha: 0.6, width: 1.4, dash: [5, 5], bend: -0.5 },
  draft: { label: 'draft → PRIME', col: W_RGB, alpha: 0.3, width: 1, dash: null, bend: 0.5 },
  title: { label: 'same running title', col: A_RGB, alpha: 0.5, width: 1.2, dash: [2, 4], bend: 0.35 },
  impl: { label: 'implemented in', col: M_RGB, alpha: 0.25, width: 1, dash: null, bend: -0.14, flow: true },
  reprint: { label: 'reprinted in', col: B_RGB, alpha: 0.34, width: 1.2, dash: null, bend: -0.22, flow: true },
};
const EDGES = [
  ['fp', 'fp0', 'edition'], ['cc2', 'cc2p', 'draft'], ['wp', 'cdl1', 'title'], ['cdl1', 'cdl2', 'title'],
  ['cc2', 'cp', 'impl'], ['cc2p', 'cp', 'impl'], ['wp', 'cp', 'impl'], ['cdl1', 'cp', 'impl'], ['notes', 'cp', 'impl'],
  ['fp0', 'c24', 'impl'], ['cdl2', 'c24', 'impl'],
  ['cp', 'c22', 'reprint'], ['c22', 'c23', 'reprint'], ['c23', 'c24', 'reprint'],
].map(([a, b, kind], i) => ({ i, a: SI[a], b: SI[b], kind, k: KIND[kind], x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0, hi: 0, inc: false, lab: 0 }));
const REPO_NAME = { A: 'Claude-CCycleI-2', B: 'Creation-CCycleI-24-PRIME' };
const FAMILY_LABEL = { all: 'all documents', core: 'proposal and core files', deriv: 'derivatives', notes: 'notes', reports: 'cycle reports' };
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
    DOC[d.doc] = { family: d.family, pages: +d.pages || 0, key: d.key || d.doc, title: d.title || '', repos: (d.repos || '').split(' ').filter(Boolean) };
  });
  const triggers = [], ios = [], timers = [];
  const imgBase = (cards[0].querySelector('.lib-card__img')?.getAttribute('src') || 'assets/img/library/x.webp').replace(/[^/]*$/, '');

  // ---------------------------------------------------------------- state
  const S = {
    filter: 'all', hover: -1, tapSel: -1, cardDoc: null, focusDoc: null, tourDoc: null, tourT: 0, tourSlot: -1, userAt: -1e9,
    introT: reduced ? 99 : 0, started: reduced, par: 0, parT: 0,
    tall: false, s: 100, k: 1, w: 1, h: 1, map: (u, v) => [u, v],
    oa: { x: 0, y: 0, rx: 1, ry: 1 }, ob: { x: 0, y: 0, rx: 1, ry: 1 },
    labA: [0, 0, 'center'], labB: [0, 0, 'center'], labL: null, gradA: null, gradB: null, lensHot: false,
  };
  const STAR = STARS.map((def, i) => {
    const info = DOC[def.doc] || { pages: 20, family: 'core', key: def.doc, title: '', repos: [] };
    const img = new Image();
    img.decoding = 'async';
    const st = {
      ...def, i, info, img, bmp: null, x: 0, y: 0, hx: 0, hy: 0, cw: 20, ch: 28, layers: 1, side: 'b',
      hov: 0, dim: 1, fa: 1, rel: 1, phase: i * 1.71, ox: 0, oy: 0,
    };
    img.onload = () => { st.bmp = null; prepBitmap(st); stage?.invalidate(); };
    img.src = `${imgBase}${def.img}.webp`;
    return st;
  });
  const GLOW = { A: sprite(A_RGB), B: sprite(B_RGB), AB: sprite(M_RGB), M: sprite(M_RGB, 32), C: sprite(B_RGB, 32), W: sprite(W_RGB, 32) };
  let field = null;
  const twinkles = [];

  // ---------------------------------------------------------------- DOM refs
  const chips = $$('.lib-chip', section);
  const liveEl = q('[data-lib-live]');
  const hintEl = q('[data-lib-hint]');
  const totDocs = q('[data-lib-docs]');
  const totPages = q('[data-lib-pages]');
  const hud = (k) => q(`[data-hud="${k}"]`);
  if (hintEl && touch) hintEl.textContent = 'Tap a document · tap again to open its card';

  // ---------------------------------------------------------------- stage
  const stage = createStage(stageEl, { canvas, draw, onResize: layout, onPointer });

  function layout(s) {
    const w = s.w, h = s.h;
    S.w = w; S.h = h;
    S.tall = w < 640 || w / h < 1.05;
    let sc, k;
    if (!S.tall) {
      const padT = 58, padB = 66, padX = 36;
      sc = Math.min((h - padT - padB) / 2, (w - 2 * padX) / (U1 - U0));
      k = clamp((w - 2 * padX - 230) / ((U1 - U0) * sc), 1, 1.42);
      const ox = w / 2 - ((U0 + U1) / 2) * sc * k, oy = padT + (h - padT - padB) / 2;
      S.map = (u, v) => [ox + u * sc * k, oy + v * sc];
      S.oa = { x: ox, y: oy, rx: RA * sc * k, ry: RA * sc };
      S.ob = { x: ox + D * sc * k, y: oy, rx: RB * sc * k, ry: RB * sc };
      S.labA = [...S.map(-0.42, 0.14), 'center'];
      S.labB = [...S.map(D, 0.84), 'center'];
      S.labL = [...S.map(CUSP_U, CUSP_V + 0.1), 'center'];
    } else {
      const padT = 56, padB = 104, padX = 12;
      sc = Math.min((w - 2 * padX) / 2, (h - padT - padB) / (U1 - U0));
      k = clamp((w - 2 * padX) / (2 * sc), 1, 1.16);
      const cx = w / 2, top = padT + Math.max(0, (h - padT - padB - (U1 - U0) * sc) / 2);
      S.map = (u, v) => [cx + v * sc * k, top + (u - U0) * sc];
      S.oa = { x: cx, y: top - U0 * sc, rx: RA * sc * k, ry: RA * sc };
      S.ob = { x: cx, y: top + (D - U0) * sc, rx: RB * sc * k, ry: RB * sc };
      S.labA = [...S.map(-0.5, 0), 'center'];
      S.labB = [...S.map(U1 + 0.09, 0), 'center'];
      S.labL = null;
    }
    S.s = sc; S.k = k;
    const base = clamp(sc * (S.tall ? 0.2 : 0.21), 24, 58);
    STAR.forEach((st) => {
      const [u0, v, side] = S.tall ? st.tall : st.wide;
      const u = u0 == null ? lensMid(v) : u0;
      const [x, y] = S.map(u, v);
      st.hx = x; st.hy = y; st.side = side;
      const f = 0.84 + 0.16 * Math.sqrt(st.info.pages / 32);
      st.ch = base * f; st.cw = st.ch * (480 / 678);
      st.layers = clamp(Math.round(st.info.pages / 18), 1, 6);
      st.ox = st.repo === 'A' ? S.oa.x : st.repo === 'B' ? S.ob.x : (S.oa.x + S.ob.x) / 2;
      st.oy = st.repo === 'A' ? S.oa.y : st.repo === 'B' ? S.ob.y : (S.oa.y + S.ob.y) / 2;
      st.bmp = null; prepBitmap(st);
    });
    EDGES.forEach((e) => {
      const a = STAR[e.a], b = STAR[e.b];
      const dx = b.hx - a.hx, dy = b.hy - a.hy, len = Math.hypot(dx, dy) || 1;
      e.x0 = a.hx; e.y0 = a.hy; e.x1 = b.hx; e.y1 = b.hy;
      // flow edges bow by a fixed share of their length, short links by a fixed few pixels;
      // the report arc and the binary star bow outwards in either layout
      const flip = S.tall && (e.kind === 'reprint' || e.kind === 'edition') ? -1 : 1;
      const bend = flip * e.k.bend * (e.k.flow ? 1 : Math.min(1, 60 / len) * 0.6);
      e.cx = (a.hx + b.hx) / 2 - dy * bend;
      e.cy = (a.hy + b.hy) / 2 + dx * bend;
    });
    const grad = (o, c, a) => {
      const grd = s.ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, Math.max(o.rx, o.ry));
      grd.addColorStop(0, rgb(c, a * 1.4)); grd.addColorStop(0.75, rgb(c, a * 0.5)); grd.addColorStop(1, rgb(c, a * 0.15));
      return grd;
    };
    S.gradA = grad(S.oa, A_RGB, 0.07);
    S.gradB = grad(S.ob, B_RGB, 0.05);
    buildField(s);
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
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    field = field || document.createElement('canvas');
    field.width = Math.round(s.w * dpr); field.height = Math.round((s.h + 80) * dpr);
    const g = field.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, s.w, s.h + 80);
    const r = rng(1405);
    const n = Math.round((s.w * (s.h + 80)) / 4200);
    for (let i = 0; i < n; i++) {
      const x = r() * s.w, y = r() * (s.h + 80), big = r() > 0.94;
      g.fillStyle = rgb(r() > 0.7 ? (r() > 0.5 ? A_RGB : B_RGB) : W_RGB, big ? 0.55 : 0.12 + r() * 0.3);
      g.beginPath(); g.arc(x, y, big ? 1.1 : 0.55 + r() * 0.35, 0, TAU); g.fill();
    }
    twinkles.length = 0;
    for (let i = 0; i < 26; i++) twinkles.push({ x: r() * s.w, y: r() * s.h, ph: r() * TAU, sp: 0.6 + r() * 1.4, c: r() > 0.5 ? 'W' : r() > 0.5 ? 'M' : 'C' });
  }

  // ---------------------------------------------------------------- focus, filter, hover
  function refocus() {
    const doc = S.hover >= 0 ? STAR[S.hover].doc : S.cardDoc || S.tourDoc;
    S.focusDoc = doc || null;
    S.lensHot = !!doc && (doc === 'fp' || STAR.some((st) => st.doc === doc && st.repo === 'AB'));
    STAR.forEach((st) => { st.rel = doc ? (st.doc === doc ? 2 : 0) : 1; });
    EDGES.forEach((e) => {
      const a = STAR[e.a], b = STAR[e.b];
      e.inc = !!doc && (a.doc === doc || b.doc === doc);
      if (e.inc) { if (!a.rel) a.rel = 1; if (!b.rel) b.rel = 1; }
    });
    updateHud();
    stage.invalidate();
  }

  const matches = (doc) => S.filter === 'all' || DOC[doc]?.family === S.filter;

  function hit(x, y) {
    for (let n = STAR.length - 1; n >= 0; n--) {
      const st = STAR[n];
      const sc = 1 + st.hov * 0.45;
      if (st.fa < 0.4) continue;
      if (Math.abs(x - st.x) <= (st.cw * sc) / 2 + 7 && Math.abs(y - st.y) <= (st.ch * sc) / 2 + 7) return n;
    }
    return -1;
  }

  function tipHtml(st) {
    const d = st.info;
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
    const half = (st.ch * (1 + st.hov * 0.45)) / 2 + 10;
    const below = st.y < S.h * 0.42;
    tip.show(r.left + st.x * fx, r.top + (below ? st.y + half : st.y - half) * fy, tipHtml(st), below ? 'bottom' : 'top');
  }

  function setHover(i) {
    if (i === S.hover) { if (i >= 0) placeTip(i); return; }
    S.hover = i;
    if (!document.documentElement.classList.contains('has-cursor')) canvas.style.cursor = i >= 0 ? 'pointer' : '';
    if (i >= 0) { placeTip(i); hintEl?.classList.add('is-off'); } else tip.hide();
    const doc = i >= 0 ? STAR[i].doc : null;
    cards.forEach((c) => c.classList.toggle('is-linked', !!doc && c.dataset.doc === doc));
    refocus();
  }

  function onPointer(type, p, e) {
    S.userAt = performance.now();
    // a lifted finger also "leaves": touch selections stay until the next tap or a scroll
    if (type === 'leave') { if (e?.pointerType !== 'touch') { setHover(-1); S.tapSel = -1; } return; }
    const i = hit(p.x, p.y);
    const pt = e?.pointerType;
    if (type === 'move') {
      if (pt === 'mouse') setHover(i);
    } else if (type === 'down') {
      if (pt === 'mouse') { if (i >= 0) goToCard(STAR[i].doc); return; }
      if (i >= 0 && i === S.tapSel) { S.tapSel = -1; setHover(-1); goToCard(STAR[i].doc); }
      else { S.tapSel = i; setHover(i); }
    }
  }

  function goToCard(doc) {
    const card = cardByDoc[doc];
    if (!card) return;
    if (card.hidden) setFilter('all');
    tip.hide();
    const flash = () => { card.classList.remove('is-flash'); void card.offsetWidth; card.classList.add('is-flash'); };
    const lenis = site.lenis || window.__site?.lenis;
    if (lenis) lenis.scrollTo(card, { offset: -120, duration: 1.3 });
    else card.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    timers.push(setTimeout(flash, reduced ? 30 : 900));
  }

  function updateHud() {
    const shown = cards.filter((c) => matches(c.dataset.doc)).length;
    const pages = cards.filter((c) => matches(c.dataset.doc)).reduce((t, c) => t + (+c.dataset.pages || 0), 0);
    const set = (k, v) => { const n = hud(k); if (n && n.textContent !== v) n.textContent = v; };
    set('shown', `${shown} / ${cards.length}`);
    set('pages', fmtInt(pages));
    const st = S.hover >= 0 ? STAR[S.hover] : null;
    const d = S.focusDoc ? DOC[S.focusDoc] : null;
    set('focus', d ? `${d.key} · ${d.pages} pp.${st?.note ? ` · ${st.note}` : ''}` : '—');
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
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.filter === f)));
    revealAll();
    const animate = !reduced && gsap && Flip;
    const state = animate ? Flip.getState(moreEl ? [...cards, moreEl] : cards) : null;
    cards.forEach((c) => { c.hidden = !matches(c.dataset.doc); });
    if (moreEl) moreEl.hidden = f !== 'all';
    const vis = cards.filter((c) => !c.hidden);
    const pages = vis.reduce((t, c) => t + (+c.dataset.pages || 0), 0);
    if (state) {
      flipTween?.kill();
      flipTween = Flip.from(state, {
        duration: 0.75, ease: 'power3.inOut', absolute: true, stagger: 0.02,
        onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: 0.86, y: 30 }, { opacity: 1, scale: 1, y: 0, duration: 0.65, delay: 0.12, stagger: 0.05, ease: 'power3.out' }),
        onLeave: (els) => gsap.to(els, { opacity: 0, scale: 0.86, duration: 0.35, ease: 'power2.in' }),
        onComplete: scheduleRefresh,
      });
    } else scheduleRefresh();
    animateTotals(vis.length, pages);
    if (liveEl) liveEl.textContent = `Showing ${vis.length} document${vis.length === 1 ? '' : 's'}, ${pages} pages: ${FAMILY_LABEL[f]}.`;
    if (S.hover >= 0 && !matches(STAR[S.hover].doc)) setHover(-1);
    updateHud();
    stage.invalidate();
  }
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => { ST?.refresh(); }, 160);
  }
  chips.forEach((c) => c.addEventListener('click', () => setFilter(c.dataset.filter)));

  // the tooltip is fixed to the viewport: drop it (and a touch selection) once the page scrolls
  const onScroll = () => {
    if (S.hover < 0) return;
    tip.hide();
    if (S.tapSel >= 0) { S.tapSel = -1; setHover(-1); }
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  // ---------------------------------------------------------------- draw
  function draw(g, t, dt, s) {
    if (S.started && !reduced) S.introT += dt;
    const time = reduced ? 2.4 : t;
    const kk = (l) => (reduced ? 1 : 1 - Math.exp(-l * dt));
    S.par += (S.parT - S.par) * kk(5);
    STAR.forEach((st) => {
      st.hov += ((st.rel === 2 ? 1 : 0) - st.hov) * kk(11);
      st.dim += ((S.focusDoc && st.rel === 0 ? 0.3 : 1) - st.dim) * kk(9);
      st.fa += ((matches(st.doc) ? 1 : 0.1) - st.fa) * kk(8);
    });
    EDGES.forEach((e) => { e.hi += ((e.inc ? 1 : 0) - e.hi) * kk(9); });
    if (!reduced) tourStep(dt);

    g.clearRect(0, 0, s.w, s.h);
    if (field) g.drawImage(field, 0, -40 + S.par, s.w, s.h + 80);
    drawTwinkles(g, time);
    drawOrbits(g, time);
    drawRegionLabels(g);
    drawEdges(g);
    if (!reduced) drawPulses(g, time);
    drawStars(g, time);
    drawnLabels.length = 0;
    for (let n = 0; n < EDGES.length; n++) if (EDGES[n].lab > 0.02) edgeLabel(g, EDGES[n], EDGES[n].lab);
  }
  const drawnLabels = [];

  // idle tour: while nobody points at the map, it explains itself one relation at a time
  // (byte-identical copies, the two proposal editions, the shared running title, the reprint chain)
  const TOUR = ['cc2p', 'fp', 'cdl1', 'c23'], TOUR_DWELL = 3.6;
  function tourStep(dt) {
    const idle = S.introT > 3.6 && S.hover < 0 && S.tapSel < 0 && !S.cardDoc && performance.now() - S.userAt > 6000;
    if (!idle) {
      S.tourT = 0;
      if (S.tourDoc) { S.tourDoc = null; S.tourSlot = -1; refocus(); }
      return;
    }
    S.tourT += dt;
    const docs = TOUR.filter((d) => matches(d));
    if (!docs.length) return;
    const slot = Math.floor(S.tourT / TOUR_DWELL);
    if (slot === S.tourSlot) return;
    S.tourSlot = slot;
    // every fourth beat the map rests with nothing in focus
    const pick = slot % (docs.length + 1);
    S.tourDoc = pick < docs.length ? docs[pick] : null;
    refocus();
  }

  function drawTwinkles(g, time) {
    const a0 = clamp(S.introT / 1.2);
    for (let i = 0; i < twinkles.length; i++) {
      const tw = twinkles[i];
      const a = a0 * (0.25 + 0.6 * (0.5 + 0.5 * Math.sin(time * tw.sp + tw.ph)) ** 3);
      const sz = 7 + 5 * a;
      g.globalAlpha = a;
      g.drawImage(GLOW[tw.c], tw.x - sz / 2, tw.y + S.par * 0.5 - sz / 2, sz, sz);
    }
    g.globalAlpha = 1;
  }

  function ellipsePath(g, o, p) {
    g.beginPath();
    g.ellipse(o.x, o.y, o.rx, o.ry, 0, -Math.PI / 2, -Math.PI / 2 + TAU * p);
  }

  function drawOrbits(g, time) {
    const p = easeInOut(clamp(S.introT / 1.3));
    if (p <= 0) return;
    const { oa, ob } = S;
    const lensHot = S.lensHot;
    // fills
    g.globalAlpha = p;
    g.fillStyle = S.gradA; g.beginPath(); g.ellipse(oa.x, oa.y, oa.rx, oa.ry, 0, 0, TAU); g.fill();
    g.fillStyle = S.gradB; g.beginPath(); g.ellipse(ob.x, ob.y, ob.rx, ob.ry, 0, 0, TAU); g.fill();
    // the lens: both repositories
    g.save();
    g.beginPath(); g.ellipse(oa.x, oa.y, oa.rx, oa.ry, 0, 0, TAU); g.clip();
    g.fillStyle = rgb(M_RGB, lensHot ? 0.13 : 0.075);
    g.beginPath(); g.ellipse(ob.x, ob.y, ob.rx, ob.ry, 0, 0, TAU); g.fill();
    g.restore();
    // dashed rims, slowly turning
    g.lineWidth = 1.2;
    g.setLineDash([3, 7]);
    g.lineDashOffset = -time * 6;
    g.strokeStyle = rgb(A_RGB, 0.6); ellipsePath(g, oa, p); g.stroke();
    g.lineDashOffset = time * 5;
    g.strokeStyle = rgb(B_RGB, 0.5); ellipsePath(g, ob, p); g.stroke();
    g.setLineDash([]);
    g.lineDashOffset = 0;
    // outer halo rims
    g.lineWidth = 6; g.strokeStyle = rgb(A_RGB, 0.05); ellipsePath(g, oa, p); g.stroke();
    g.strokeStyle = rgb(B_RGB, 0.04); ellipsePath(g, ob, p); g.stroke();
    g.globalAlpha = 1;
  }

  function setFont(g, px, weight = 500) {
    g.font = `${weight} ${px}px "JetBrains Mono", ui-monospace, monospace`;
    if ('letterSpacing' in g) g.letterSpacing = `${(px * 0.12).toFixed(1)}px`;
  }

  function drawRegionLabels(g) {
    const a = clamp((S.introT - 0.7) / 0.9);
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
    block(S.labB, 'CREATION-CCYCLEI-24-PRIME', small ? '11 DOCUMENTS + CODE' : '11 DOCUMENTS · 405 PP. · CODE', B_RGB);
    if (S.labL) {
      // the lens label sits on the B label's line: on narrower stages slide it left so the two never touch
      setFont(g, small ? 10.5 : 11.5, 600);
      const wB = g.measureText('CREATION-CCYCLEI-24-PRIME').width;
      setFont(g, 11, 600);
      const txt = '≡ 4 BYTE-IDENTICAL', wL = g.measureText(txt).width;
      const x = Math.min(S.labL[0], S.labB[0] - wB / 2 - 16 - wL / 2);
      g.fillStyle = rgb(M_RGB, 0.9 * a);
      g.fillText(txt, x, S.labL[1]);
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
      const p = easeOut(clamp((S.introT - 1.45 - n * 0.06) / 0.9));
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

  function edgeLabel(g, e, a) {
    const [x, y] = qp(e, 0.5);
    const text = e.kind === 'impl' ? `implemented in ${STAR[e.b].label}` : e.kind === 'reprint' ? `reprinted in ${STAR[e.b].label}` : e.k.label;
    if (drawnLabels.includes(text)) return;
    drawnLabels.push(text);
    setFont(g, 10.5, 500);
    const tw = g.measureText(text.toUpperCase()).width;
    const px = clamp(x, tw / 2 + 8, S.w - tw / 2 - 8);
    g.globalAlpha = a;
    g.fillStyle = 'rgba(6,7,16,0.86)';
    g.strokeStyle = rgb(e.k.col, 0.55);
    g.lineWidth = 1;
    g.beginPath();
    if (g.roundRect) g.roundRect(px - tw / 2 - 7, y - 10, tw + 14, 20, 10); else g.rect(px - tw / 2 - 7, y - 10, tw + 14, 20);
    g.fill(); g.stroke();
    g.fillStyle = rgb(W_RGB, 0.92);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text.toUpperCase(), px, y + 0.5);
    g.textBaseline = 'alphabetic';
    g.globalAlpha = 1;
    if ('letterSpacing' in g) g.letterSpacing = '0px';
  }

  function drawPulses(g, time) {
    const a0 = clamp((S.introT - 2.4) / 0.8);
    if (a0 <= 0) return;
    for (let n = 0; n < EDGES.length; n++) {
      const e = EDGES[n];
      if (!e.k.flow) continue;
      const a = STAR[e.a], b = STAR[e.b];
      const vis = Math.min(a.fa, b.fa) * Math.max(Math.min(a.dim, b.dim), e.hi) * a0;
      if (vis < 0.05) continue;
      const spr = e.kind === 'impl' ? GLOW.M : GLOW.C;
      const speed = e.kind === 'impl' ? 0.16 : 0.22;
      for (let m = 0; m < 2; m++) {
        const t = (time * speed + n * 0.37 + m * 0.5) % 1;
        const [x, y] = qp(e, t);
        const fade = Math.sin(Math.PI * t);
        const sz = 9 + e.hi * 5;
        g.globalAlpha = vis * fade * (0.75 + e.hi * 0.25);
        g.drawImage(spr, x - sz / 2, y - sz / 2, sz, sz);
        g.drawImage(GLOW.W, x - 2, y - 2, 4, 4);
      }
    }
    g.globalAlpha = 1;
  }

  function drawStars(g, time) {
    // non-focused first, then focused on top
    for (let pass = 0; pass < 2; pass++) {
      for (let n = 0; n < STAR.length; n++) {
        const st = STAR[n];
        if ((st.hov > 0.5) !== (pass === 1)) continue;
        drawStar(g, st, n, time);
      }
    }
  }

  function drawStar(g, st, n, time) {
    const p = easeOut(clamp((S.introT - 0.5 - n * 0.075) / 0.85));
    if (p <= 0) return;
    const bob = reduced ? 0 : Math.sin(time * 0.7 + st.phase) * 2.2 * (1 - st.hov);
    st.x = lerp(st.ox, st.hx, p);
    st.y = lerp(st.oy, st.hy, p) + bob;
    const sc = (0.35 + 0.65 * p) * (1 + st.hov * 0.45);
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
    const rc = st.repo === 'A' ? A_RGB : st.repo === 'B' ? B_RGB : M_RGB;
    g.strokeStyle = rgb(rc, 0.55 + st.hov * 0.45);
    g.lineWidth = 1 + st.hov;
    g.strokeRect(x - w / 2 + 0.5, y - h / 2 + 0.5, w - 1, h - 1);
    if (st.repo === 'AB') badge(g, x + w / 2, y - h / 2, '≡', alpha);
    else if (st.doc === 'fp') badge(g, x + w / 2, y - h / 2, '≠', alpha);
    // label
    label(g, st, x, y, w, h, alpha);
    g.globalAlpha = 1;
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

  function label(g, st, x, y, w, h, alpha) {
    const small = S.w < 420;
    const fs = small ? 10 : 11;
    setFont(g, fs, st.hov > 0.5 ? 600 : 500);
    g.fillStyle = rgb(st.hov > 0.5 ? W_RGB : [185, 192, 214], alpha * (0.75 + st.hov * 0.25));
    const txt = st.label.toUpperCase();
    let lx = x, ly;
    if (st.side === 'r') { g.textAlign = 'left'; lx = x + w / 2 + 9; ly = y + (st.note ? -1 : 3.5); }
    else if (st.side === 't') { g.textAlign = 'center'; ly = y - h / 2 - (st.note ? 20 : 8); }
    else { g.textAlign = 'center'; ly = y + h / 2 + fs + 5; }
    g.fillText(txt, lx, ly);
    if (st.note) {
      setFont(g, fs - 1);
      g.fillStyle = rgb(st.repo === 'A' ? A_RGB : B_RGB, alpha * 0.95);
      g.fillText(st.note.toUpperCase(), lx, ly + fs + 3);
    }
    if ('letterSpacing' in g) g.letterSpacing = '0px';
  }

  // ---------------------------------------------------------------- deck: links, tilt, reveal
  cards.forEach((c) => {
    const doc = c.dataset.doc;
    const on = () => { if (S.cardDoc !== doc) { S.cardDoc = doc; if (S.hover < 0) refocus(); } };
    const off = () => { if (S.cardDoc === doc) { S.cardDoc = null; if (S.hover < 0) refocus(); } };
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
      if (rx && e.pointerType === 'mouse') { rx((0.5 - py) * 9); ry((px - 0.5) * 11); }
    });
    c.addEventListener('pointerleave', () => { rx?.(0); ry?.(0); });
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

  // ---------------------------------------------------------------- scroll choreography (stage)
  if (!reduced && ST) {
    triggers.push(ST.create({
      trigger: stageEl, start: 'top bottom', end: 'bottom top',
      onUpdate: (self) => { S.parT = (0.5 - self.progress) * 36; },
    }));
  }
  const ioStage = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { S.started = true; stage.invalidate(); ioStage.disconnect(); }
  }, { threshold: 0.3 });
  if (!reduced) ioStage.observe(stageEl);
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
    const inView = [code, q('[data-lib-lang]'), q('[data-lib-growth]')].filter(Boolean);
    if (reduced) inView.forEach((n) => n.classList.add('is-in'));
    else {
      const ioCode = new IntersectionObserver((entries) => entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('is-in'); ioCode.unobserve(e.target); }
      }), { threshold: 0.25 });
      inView.forEach((n) => ioCode.observe(n));
      ios.push(ioCode);
    }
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

    // terminal: copy buttons + typing
    const term = q('[data-lib-term]');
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
            onUpdate: () => { l.textContent = text.slice(0, Math.round(o.n)); },
            onComplete: () => { l.textContent = text; l.classList.remove('is-typing'); },
          }, '+=0.18');
        });
      }, { threshold: 0.6 });
      ioTerm.observe(term);
      ios.push(ioTerm);
    }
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
  const star = q('.lib-end__star');
  const setOrbit = (p) => {
    if (ring) ring.style.strokeDashoffset = (1 - p).toFixed(4);
    if (star) {
      const a = -Math.PI / 2 + p * TAU;
      star.setAttribute('cx', (500 + 470 * Math.cos(a)).toFixed(1));
      star.setAttribute('cy', (500 + 470 * Math.sin(a)).toFixed(1));
    }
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
  if (reduced) stage.invalidate();

  // read-only probe for automated checks (star positions in canvas pixels, interaction state)
  Object.defineProperty(section, '__library', {
    configurable: true,
    value: {
      stars: () => STAR.map((st) => ({ id: st.id, doc: st.doc, x: st.x, y: st.y, w: st.cw, h: st.ch, fa: st.fa })),
      state: () => ({ filter: S.filter, hover: S.hover, focus: S.focusDoc, started: S.started, intro: S.introT, tall: S.tall }),
    },
  });

  return {
    destroy() {
      stage.destroy();
      tip.hide();
      window.removeEventListener('scroll', onScroll);
      triggers.forEach((t) => t?.kill?.());
      ios.forEach((o) => o.disconnect());
      timers.forEach((t) => clearTimeout(t));
      clearTimeout(refreshTimer);
      flipTween?.kill();
    },
  };
}
