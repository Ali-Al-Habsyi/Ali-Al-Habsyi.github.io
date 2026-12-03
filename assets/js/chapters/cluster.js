// Chapter 08 — "Learning, to the 6th order" (DLClusterSystem).
//
// 1) The H-tree of learning. 2^d data nodes are laid out as an H-tree (32 by default, the
//    hand drawing on CONSTRUCTION-CYCLE 2 PRIME p. 4, numbered as drawn). Scrolling through the
//    pinned stage (or the stepper) merges them pairwise, order by order, into interlink nodes
//    up to the root. From the 3rd order on the camera tilts and every order is lifted one
//    floor higher, energy flows upward along the lit links and the typographic counter grows
//    ("learning learning …"). Hover / tap traces a node's ancestry and descendants; + / −
//    keep doubling or halving the data nodes (each doubling adds one order).
// 2) The ▽-algebra. Two star systems x = Ax + e — the six-node graph of eqs. (0.11)–(0.16)
//    (WORMPROPAGATION_PRIME p. 6) and an eight-node ring — merge into one block system
//    A_{k1+k2}; a Gauss–Seidel loop estimates node after node "until convergence in the
//    graph". Coefficients and the block layout are illustrative.

import { createStage } from '../core/stage.js';
import { clamp, lerp, damp, rng, bindSeg, tip, fmt, $, isTouch, prefersReducedMotion } from '../core/utils.js';
import { onceOnScreen } from './_offscreen.js';

const TAU = Math.PI * 2;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
const frac = (v) => v - Math.floor(v);
const ordinal = (k) => (k === 1 ? 'st' : k === 2 ? 'nd' : k === 3 ? 'rd' : 'th');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

const STOPS = [[77, 243, 255], [140, 107, 255], [255, 79, 216]];
function sigRGB(t) {
  t = clamp(t) * 2;
  const i = Math.min(1, Math.floor(t)), f = t - i, a = STOPS[i], b = STOPS[i + 1];
  return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)];
}
const rgbStr = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
function makeSprite(c) {
  const S = 64, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.14, rgbStr(c, 0.95));
  gr.addColorStop(0.4, rgbStr(c, 0.32));
  gr.addColorStop(1, rgbStr(c, 0));
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  return cv;
}

export default function init(section, ctx = {}) {
  const env = {
    reduced: ctx.reduced ?? prefersReducedMotion(),
    gsap: ctx.gsap || window.gsap,
    ScrollTrigger: ctx.ScrollTrigger || window.ScrollTrigger,
    lenis: ctx.lenis || window.__site?.lenis || null,
  };
  const tree = initTree(section, env);
  const nabla = initNabla(section, env);
  const aside = initAside(section, env);
  return { destroy() { tree?.destroy(); nabla?.destroy(); aside?.destroy(); } };
}

/* The H-tree as a clock tree: one edge runs from the root to all sixteen leaves at once.
   The CSS animation only runs while the figure is on screen (and never with reduced motion). */
function initAside(section, { reduced }) {
  const aside = $('.cl-aside', section);
  if (!aside || reduced || !('IntersectionObserver' in window)) return null;
  const io = new IntersectionObserver((ens) => aside.classList.toggle('is-live', ens[ens.length - 1].isIntersecting), { rootMargin: '0px 0px -10% 0px' });
  io.observe(aside);
  return { destroy() { io.disconnect(); aside.classList.remove('is-live'); } };
}

/* =====================================================================================
   1 · The H-tree of learning
   ===================================================================================== */

const MAXD = 8;                         // up to 256 data nodes (9 orders)
const MAXN = (1 << (MAXD + 1)) - 1;     // heap size
const TOP = new Uint8Array(MAXN);       // level counted from the root
for (let i = 0; i < MAXN; i++) TOP[i] = Math.floor(Math.log2(i + 1) + 1e-9);

const CAP32 = [
  null,
  ['Intralinks — 32 data nodes', 'Each data node D<sub>1</sub> … D<sub>32</sub> learns its own data environment through CNN–RNN links. This is learning.'],
  ['Interlinks — 16', 'A bar joins two data nodes. Its interlink learns from both intralinks: learning learning.'],
  ['Interinterlinks — 8', 'Bars join into the H’s of the drawing, four data nodes each: learning, three times over.'],
  ['Inter<sup>3</sup>links — 4', 'Stems join pairs of H’s into four quadrants of eight data nodes.'],
  ['Inter<sup>4</sup>links — 2', 'Long bars join the quadrants into an upper and a lower half.'],
  ['Inter<sup>5</sup>link — the root', 'One stem in the middle joins the halves: thirty-two data nodes, learning to the 6th order.'],
];
function linkName(L, plural = false) {
  if (L === 1) return plural ? 'Intralinks' : 'Intralink';
  if (L === 2) return plural ? 'Interlinks' : 'Interlink';
  if (L === 3) return plural ? 'Interinterlinks' : 'Interinterlink';
  return `Inter<sup>${L - 1}</sup>link${plural ? 's' : ''}`;
}

function initTree(section, { reduced, gsap, ScrollTrigger, lenis }) {
  const pin = $('.cl-pin', section);
  const stageEl = $('.cl-stage', section);
  const canvas = $('.cl-canvas', section);
  if (!pin || !stageEl || !canvas) return null;
  const typeEl = $('.cl-type', stageEl), uiEl = $('.cl-ui', stageEl), hudEl = $('.cl-hud', stageEl), labelEl = $('.cl-label', stageEl);
  const reel = $('.cl-order__reel', stageEl), orderEl = $('.cl-order', stageEl), numEl = $('.cl-order__num', stageEl);
  const digitW = [];
  function measureDigits() {
    if (!reel) return;
    Array.from(reel.children).forEach((d, i) => { digitW[i] = d.offsetWidth; });
    if (numEl && shownK && digitW[shownK - 1]) numEl.style.width = `${digitW[shownK - 1]}px`;
  }
  const O = (k) => $(`[data-o="${k}"]`, stageEl);
  const suffixEl = O('suffix'), srEl = O('sr'), titleEl = O('title'), textEl = O('text'), stepsEl = O('steps'), countEl = O('count');
  const levelEl = $('.cl-level', stageEl), wordsEl = $('.cl-words', stageEl);
  const Hd = (k) => $(`[data-h="${k}"]`, stageEl);
  const hudOrder = Hd('order'), hudNodes = Hd('nodes'), hudLinks = Hd('links'), hudSel = Hd('sel');
  const selDefault = hudSel ? hudSel.innerHTML : '';
  const touch = isTouch();

  // ---------------------------------------------------------------- tree state
  let depth = 5, levels = 6, leaves = 32, nCount = 63, leafStart = 31;
  const gx = new Float32Array(MAXN), gy = new Float32Array(MAXN);     // ground layout (unit R = 1)
  const hz = new Float32Array(MAXN);                                    // animated height
  const app = new Float32Array(MAXN).fill(1);                           // sprout / appear 0..1
  const UX = new Float32Array(MAXN), UY = new Float32Array(MAXN), UK = new Float32Array(MAXN);
  const GUX = new Float32Array(MAXN), GUY = new Float32Array(MAXN);
  const PX = new Float32Array(MAXN), PY = new Float32Array(MAXN), GX = new Float32Array(MAXN), GY = new Float32Array(MAXN);
  const PR = new Float32Array(MAXN), VIS = new Float32Array(MAXN);
  const SEED = new Float32Array(MAXN);
  for (let i = 0; i < MAXN; i++) SEED[i] = frac(i * 0.61803398875 + 0.17);
  const rel = new Uint8Array(MAXN);
  const act = new Float32Array(12), prevAct = new Float32Array(12), igniteT = new Float32Array(12).fill(-9);
  let labels = [], leafNo = new Int16Array(MAXN);
  let colors = [], sprites = [];
  let ghost = null;                                                      // retracting leaves after halving

  const orderOf = (i) => depth - TOP[i] + 1;

  function layout(d) {
    gx[0] = 0; gy[0] = 0;
    const n = (1 << (d + 1)) - 1;
    for (let i = 0; i < n; i++) {
      const t = TOP[i];
      if (t >= d) continue;
      const h = 1 / (1 << (t >> 1));
      const a = 2 * i + 1, b = a + 1;
      if ((t & 1) === 0) { gx[a] = gx[i]; gy[a] = gy[i] - h; gx[b] = gx[i]; gy[b] = gy[i] + h; } // vertical bar
      else { gx[a] = gx[i] - h; gy[a] = gy[i]; gx[b] = gx[i] + h; gy[b] = gy[i]; }               // horizontal bar
    }
  }
  // D-numbers as drawn on p. 4 (32 nodes): quadrant TL D1–8, BL D9–16, TR D17–24, BR D25–32;
  // inside every H: top-left, top-right, bottom-left, bottom-right.
  function leafNumber(i, d) {
    const j = i - ((1 << d) - 1);
    if (d === 5) {
      const half = (j >> 4) & 1, side = (j >> 3) & 1, hpos = (j >> 2) & 1, bar = (j >> 1) & 1, tb = j & 1;
      return 8 * (side * 2 + half) + 4 * hpos + tb * 2 + bar + 1;
    }
    return j + 1;
  }
  function leafRange(i) {
    let lo = i, hi = i;
    while (lo < leafStart) { lo = 2 * lo + 1; hi = 2 * hi + 2; }
    const out = [];
    for (let j = lo; j <= hi; j++) out.push(leafNo[j]);
    return out.sort((a, b) => a - b);
  }
  function ranges(list) {
    const parts = [];
    for (let k = 0; k < list.length;) {
      let e = k;
      while (e + 1 < list.length && list[e + 1] === list[e] + 1) e++;
      parts.push(e > k + 1 ? `D${list[k]}–D${list[e]}` : e === k + 1 ? `D${list[k]}, D${list[e]}` : `D${list[k]}`);
      k = e + 1;
    }
    return parts.join(', ');
  }
  function computeLabels() {
    for (let i = leafStart; i < nCount; i++) leafNo[i] = leafNumber(i, depth);
    labels = new Array(nCount);
    for (let i = nCount - 1; i >= 0; i--) {
      const L = orderOf(i);
      if (L === 1) labels[i] = `D${leafNo[i]}`;
      else if (L <= 3) labels[i] = `[${labels[2 * i + 1]} ↔ ${labels[2 * i + 2]}]`;
      else labels[i] = `[{${ranges(leafRange(2 * i + 1))}} ↔ {${ranges(leafRange(2 * i + 2))}}]`;
    }
  }
  function buildColors() {
    colors = []; sprites = [];
    for (let L = 1; L <= levels; L++) {
      const c = sigRGB(levels > 1 ? (L - 1) / (levels - 1) : 0);
      colors[L] = c; sprites[L] = makeSprite(c);
    }
  }

  // fibres: CNN–RNN links from two ports at the left (as in the drawing) into the data nodes
  let fibres = [];
  function buildFibres() {
    const r = rng(7 + depth);
    fibres = [];
    const step = Math.max(1, leaves / 64);
    let n = 0;
    for (let j = 0; j < leaves; j += step) {
      const leaf = leafStart + Math.floor(j);
      const ports = leaves <= 32 ? [0, 1] : [n++ % 2];
      for (const p of ports) fibres.push({ leaf, port: p, a: r(), b: r(), c: r(), d: r() });
    }
  }
  // ground grid (chip-like dot lattice)
  let grid = new Float32Array(0);
  function buildGrid() {
    const ext = 2.25, st = 0.25, pts = [];
    for (let x = -ext; x <= ext + 1e-6; x += st) for (let y = -ext; y <= ext + 1e-6; y += st) pts.push(x, y);
    grid = new Float32Array(pts);
  }

  // ---------------------------------------------------------------- DOM: counter, captions, stepper
  const words = [];
  for (let i = 0; i < MAXD + 1; i++) {
    const w = document.createElement('span');
    w.className = 'cl-word';
    w.innerHTML = '<span>learning</span>';
    wordsEl?.append(w);
    words.push(w);
  }
  let steps = [], fillEl = null, fillV = -1;
  function buildSteps() {
    if (!stepsEl) return;
    stepsEl.textContent = '';
    steps = [];
    fillEl = document.createElement('span');
    fillEl.className = 'cl-steps__fill';
    fillEl.setAttribute('aria-hidden', 'true');
    stepsEl.append(fillEl);
    fillV = -1;
    for (let k = 1; k <= levels; k++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cl-step';
      b.textContent = String(k);
      b.setAttribute('aria-label', `Order ${k}: ${k} × learning`);
      b.setAttribute('aria-pressed', 'false');
      b.style.setProperty('--c', rgbStr(colors[k]));
      b.addEventListener('click', () => { goTo(k); announce(k); });
      stepsEl.append(b);
      steps.push(b);
    }
  }
  function caption(L) {
    if (depth === 5) return CAP32[L];
    const n = leaves >> (L - 1);
    if (L === 1) return [`Intralinks — ${n} data node${n > 1 ? 's' : ''}`, 'Each data node learns its own data environment through CNN–RNN links. This is learning.'];
    if (L === levels) return [`${linkName(L)} — the root`, `One junction holds all ${leaves} data nodes: learning to the ${L}${ordinal(L)} order.`];
    if (L === 2) return [`Interlinks — ${n}`, 'A bar joins two data nodes. Its interlink learns from both intralinks: learning learning.'];
    return [`${linkName(L, true)} — ${n}`, `Each junction joins two of the order below and learns from what they learned: “learning”, ${L} times over.`];
  }
  // screen readers hear the order a step button chose (once), not every order the scroll passes
  function announce(k) {
    const live = O('live');
    if (!live) return;
    const plain = (h) => String(h).replace(/<[^>]+>/g, '');
    const [ti, tx] = caption(k);
    live.textContent = `Order ${k} of ${levels}. ${plain(ti)}. ${plain(tx)}`;
  }
  let shownK = 0, capTimer = 0, capFirst = true;
  function swapCaption(ti, tx) {
    if (!titleEl || !textEl) return;
    clearTimeout(capTimer);
    if (reduced || !levelEl || capFirst) { capFirst = false; titleEl.innerHTML = ti; textEl.innerHTML = tx; return; }
    levelEl.classList.add('is-out');
    capTimer = setTimeout(() => { titleEl.innerHTML = ti; textEl.innerHTML = tx; levelEl.classList.remove('is-out'); }, 200);
  }
  function setOrderUI(k, force = false) {
    if (k === shownK && !force) return;
    shownK = k;
    if (reel) reel.style.transform = `translate3d(0, ${-(k - 1)}em, 0)`;
    if (numEl && digitW[k - 1]) numEl.style.width = `${digitW[k - 1]}px`;
    if (suffixEl) suffixEl.textContent = ordinal(k);
    if (srEl) srEl.textContent = `Order ${k} of ${levels}.`;
    words.forEach((w, i) => {
      w.hidden = i >= levels;
      w.classList.toggle('is-on', i < k);
      w.classList.toggle('is-new', i === k - 1);
    });
    const [ti, tx] = caption(k);
    swapCaption(ti, tx);
    steps.forEach((b, i) => {
      b.classList.toggle('is-current', i === k - 1);
      b.classList.toggle('is-done', i < k - 1);
      b.setAttribute('aria-pressed', String(i === k - 1));
    });
    const at = leaves >> (k - 1);
    if (hudOrder) hudOrder.textContent = `${k} / ${levels}`;
    if (hudNodes) hudNodes.textContent = String(at);
    if (hudLinks) hudLinks.textContent = `${leaves - at} / ${leaves - 1}`;
    stageEl.dataset.state = String(k);
  }
  let pulseTimer = 0;
  function pulseOrder() {
    if (reduced || !orderEl) return;
    orderEl.classList.remove('is-pulse');
    clearTimeout(pulseTimer);
    pulseTimer = setTimeout(() => orderEl.classList.add('is-pulse'), 30); // restart the CSS animation without a forced reflow
  }

  // ---------------------------------------------------------------- progress → order
  let prog = reduced ? 1 : 0, o = reduced ? 6 : 1, manual = null;
  const plateau = (x) => { const k = Math.floor(x), f = x - k; return k + smooth(0.12, 0.88, f); };
  const targetOrder = () => {
    if (manual != null) return manual;
    return 1 + plateau(clamp(prog) * (levels - 1));
  };
  const currentK = () => clamp(Math.floor(o + 0.08), 1, levels);

  let st = null;
  function goTo(k) {
    k = clamp(k, 1, levels);
    if (st && !reduced) {
      const y = st.start + ((k - 1) / Math.max(1, levels - 1)) * (st.end - st.start);
      if (lenis) lenis.scrollTo(y, { duration: 1.4 });
      else window.scrollTo({ top: y, behavior: 'smooth' });
    } else {
      manual = k;
      if (reduced) { o = k; setOrderUI(currentK()); }
      stage.invalidate();
    }
  }

  // ---------------------------------------------------------------- grow / shrink
  function setDepth(nd, old) {
    depth = nd; levels = nd + 1; leaves = 1 << nd; nCount = (1 << (nd + 1)) - 1; leafStart = leaves - 1;
    layout(nd);
    if (old != null && nd > old) {
      // new data nodes sprout from their parents (and never inherit a stale height from an earlier, deeper tree)
      for (let i = (1 << (old + 1)) - 1; i < nCount; i++) { hz[i] = hz[(i - 1) >> 1]; if (!reduced) app[i] = 0; }
    }
    if (old != null && nd < old && !reduced) ghost = { depth: old, t0: tNow };
    for (let i = 0; i < nCount; i++) if (old == null || reduced) hz[i] = 0;
    computeLabels(); buildColors(); buildFibres(); buildSteps();
    if (countEl) countEl.textContent = String(leaves);
    if (manual != null) manual = clamp(manual + (old != null ? nd - old : 0), 1, levels);
    o = targetOrder();
    if (reduced) o = manual ?? levels;
    for (let L = 0; L < act.length; L++) prevAct[L] = clamp(o - (L - 1));
    lock = -1; hover = -1; setHL(-1);
    setOrderUI(currentK(), true);
    stage?.invalidate();
  }
  const growBtns = Array.from(stageEl.querySelectorAll('[data-grow]'));
  growBtns.forEach((b) => b.addEventListener('click', () => {
    const dir = +b.dataset.grow;
    const nd = clamp(depth + dir, 1, MAXD);
    if (nd === depth) { b.classList.remove('is-denied'); void b.offsetWidth; b.classList.add('is-denied'); return; }
    setDepth(nd, depth);
  }));

  // ---------------------------------------------------------------- highlight / picking
  let hover = -1, lock = -1, hl = -1;
  function setHL(i) {
    if (i === hl) return;
    hl = i;
    rel.fill(0);
    if (i >= 0) {
      for (let a = i; ; a = (a - 1) >> 1) { rel[a] = 1; if (a === 0) break; }
      let lo = i, hi = i;
      while (lo < nCount) { for (let j = lo; j <= Math.min(hi, nCount - 1); j++) rel[j] = 1; lo = 2 * lo + 1; hi = 2 * hi + 2; }
    }
    if (hudSel) hudSel.innerHTML = i >= 0 ? selHTML(i) : selDefault;
    stage?.invalidate();
  }
  function describe(i) {
    const L = orderOf(i), n = 1 << (L - 1), floors = levels - L;
    const kind = L === levels && L > 1 ? 'Root' : L === 1 ? 'Data node · intralink' : linkName(L);
    const where = floors === 0 ? 'the root itself' : `${floors} order${floors > 1 ? 's' : ''} below the root`;
    return { L, n, kind, where };
  }
  function selHTML(i) {
    const { L, n, kind } = describe(i);
    return `<b>${esc(labels[i])}</b> · ${kind} · order ${L} · ${n} data node${n > 1 ? 's' : ''}`;
  }
  function tipHTML(i) {
    const { L, n, kind, where } = describe(i);
    const learning = Array.from({ length: Math.min(L, 9) }, () => 'learning').join(' ');
    return `<b>${esc(labels[i])}</b><br>${kind} · order ${L}<br>${n} data node${n > 1 ? 's' : ''} beneath · ${where}<br><span style="color:var(--ink-3)">${learning}</span>`;
  }
  function pick(x, y) {
    let best = -1, bd = (touch ? 26 : 15) ** 2;
    for (let i = 0; i < nCount; i++) {
      if (VIS[i] < 0.5) continue;
      const dx = PX[i] - x, dy = PY[i] - y, dd = dx * dx + dy * dy;
      const lim = Math.max(touch ? 26 * 26 : 15 * 15, (PR[i] + 6) ** 2);
      if (dd < lim && dd < bd) { bd = dd; best = i; }
    }
    return best;
  }
  function showTip(i, e) {
    if (touch || e.pointerType === 'touch') {
      const ub = uiEl?.getBoundingClientRect();
      tip.show(window.innerWidth / 2, (ub ? ub.top : window.innerHeight * 0.8) - 6, tipHTML(i));
    } else tip.show(e.clientX + 168, e.clientY + 150, tipHTML(i));
  }
  function onPointer(type, p, e) {
    if (type === 'move') {
      if (e.pointerType === 'touch') return;
      const i = pick(p.x, p.y);
      hover = i;
      setHL(lock >= 0 ? lock : hover);
      if (i >= 0) showTip(i, e);
      else if (lock < 0) tip.hide();
      canvas.style.cursor = i >= 0 ? 'pointer' : '';
    } else if (type === 'down') {
      const i = pick(p.x, p.y);
      lock = i >= 0 && i !== lock ? i : -1;
      setHL(lock >= 0 ? lock : -1);
      if (lock >= 0) showTip(lock, e); else tip.hide();
    } else if (type === 'leave') {
      hover = -1;
      if (lock < 0) { setHL(-1); tip.hide(); }
    }
  }
  const onScroll = () => { if (hover >= 0 || lock >= 0) { tip.hide(); hover = -1; if (lock < 0) setHL(-1); } };
  window.addEventListener('scroll', onScroll, { passive: true });

  // ---------------------------------------------------------------- layout of the free area (measured on resize only)
  let area = { x: 0, y: 0, w: 1, h: 1 }, ports = [[0, 0], [0, 0]], small = false;
  const stackMQ = window.matchMedia ? window.matchMedia('(max-width: 760px), (max-width: 1100px) and (max-aspect-ratio: 5/6)') : null;
  function measure() {
    measureDigits();
    const r = stageEl.getBoundingClientRect();
    const W = r.width, Hh = r.height;
    small = stackMQ ? stackMQ.matches : W < 760;   // the CSS query that stacks type, tree and controls
    const tb = typeEl?.getBoundingClientRect();
    const ub = uiEl?.getBoundingClientRect();
    if (small) {
      const top = (tb ? tb.bottom - r.top : Hh * 0.3) + 8;
      const bottom = (ub ? ub.top - r.top : Hh * 0.82) - 8;
      area = { x: W * 0.1, y: top, w: W * 0.86, h: Math.max(140, bottom - top) };
      ports = [[W * 0.045, top + (bottom - top) * 0.42], [W * 0.045, top + (bottom - top) * 0.96]];
    } else {
      const left = tb ? tb.left - r.left : W * 0.62;
      const x0 = W * 0.12;
      area = { x: x0, y: Hh * 0.21, w: Math.max(240, left - x0 - W * 0.035), h: Hh * 0.62 };
      ports = [[W * 0.05, Hh * 0.52], [W * 0.05, Hh * 0.86]];
    }
  }
  const ro = new ResizeObserver(() => { measure(); stage?.invalidate(); });
  if (typeEl) ro.observe(typeEl);
  if (uiEl) ro.observe(uiEl);

  // ---------------------------------------------------------------- camera
  const D0 = 7, PITCH = 0.98, YAW0 = -0.5;
  let yaw = 0, pitch = 0, S = 160, ox = 0, oy = 0, fitted = false, lift = 0, flash = 0, tNow = 0, boot0 = -1;
  let pox = 0, poy = 0;                                      // pointer parallax (damped)
  let cyw = 1, syw = 0, cp = 1, sp = 0, _x = 0, _y = 0, _k = 1;
  function proj(X, Y, Z) {
    const xr = X * cyw - Y * syw, yr = X * syw + Y * cyw;
    const k = D0 / Math.max(0.6, D0 - yr * sp - Z * cp);
    _x = xr * k; _y = (yr * cp - Z * sp) * k; _k = k;
  }
  const approach = (cur, target, lambda, dt) => (reduced ? target : damp(cur, target, lambda, dt));
  let fz = 1;
  function fibrePath(g, f) {
    const P = ports[f.port], qx = PX[f.leaf], qy = PY[f.leaf], dx = qx - P[0];
    g.moveTo(P[0], P[1]);
    g.bezierCurveTo(P[0] + dx * (0.22 + 0.25 * f.a), P[1] - (40 + 150 * f.b) * fz, qx - dx * (0.15 + 0.2 * f.c), qy + (8 + 40 * f.d) * fz * (f.port ? 1 : -1), qx, qy);
  }

  // ---------------------------------------------------------------- render
  function draw(g, t, dt, s) {
    tNow = t;
    const W = s.w, Hh = s.h;
    g.clearRect(0, 0, W, Hh);

    // order and activation
    const oT = targetOrder();
    o = reduced ? oT : damp(o, oT, 6.5, dt);
    if (Math.abs(o - oT) < 1e-4) o = oT;
    act[1] = 1;
    for (let L = 2; L <= levels; L++) {
      act[L] = clamp(o - (L - 1));
      if (!reduced && act[L] >= 0.999 && prevAct[L] < 0.999) {
        igniteT[L] = t;
        if (L === levels) { flash = 1; pulseOrder(); }
      }
      prevAct[L] = act[L];
    }
    setOrderUI(currentK());
    if (fillEl) {
      const v = levels > 1 ? clamp((o - 1) / (levels - 1)) : 1;
      if (Math.abs(v - fillV) > 0.0015) { fillV = v; fillEl.style.transform = `scaleX(${v.toFixed(4)})`; }
    }
    if (boot0 < 0) boot0 = t;
    const bootT = reduced ? 99 : t - boot0;

    // camera: flat like the drawing for orders 1–2, then tilt and lift
    const tilt = reduced ? 1 : smooth(1.85, 3.0, o);
    const liftT = reduced ? 1 : smooth(1.85, 3.25, o);
    lift = approach(lift, liftT, 8, dt);
    const pin = s.pointer.inside && !touch && !reduced;
    pox = approach(pox, pin ? (s.pointer.x / W - 0.5) : 0, 2.5, dt);
    poy = approach(poy, pin ? (s.pointer.y / Hh - 0.5) : 0, 2.5, dt);
    const idle = reduced ? 0 : Math.sin(t * 0.17) * 0.06;
    yaw = (YAW0 + 0.32 * (clamp(prog) - 0.5) + idle) * tilt + pox * 0.32 * tilt;
    pitch = tilt * PITCH + poy * 0.16 * tilt;
    cyw = Math.cos(yaw); syw = Math.sin(yaw); cp = Math.cos(pitch); sp = Math.sin(pitch);
    const dz = Math.min(0.46, 2.3 / Math.max(1, levels - 1));

    // project
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    for (let i = 0; i < nCount; i++) {
      const L = orderOf(i);
      hz[i] = approach(hz[i], (L - 1) * dz * lift, 6, dt);
      if (app[i] < 1) app[i] = reduced ? 1 : Math.min(1, app[i] + dt * 1.25);
      let X = gx[i], Y = gy[i];
      if (app[i] < 1 && i > 0) { const pr = (i - 1) >> 1, e = easeOut(app[i]); X = lerp(gx[pr], X, e); Y = lerp(gy[pr], Y, e); }
      proj(X, Y, hz[i]); UX[i] = _x; UY[i] = _y; UK[i] = _k;
      proj(X, Y, 0); GUX[i] = _x; GUY[i] = _y;
      if (UX[i] < minx) minx = UX[i]; if (UX[i] > maxx) maxx = UX[i];
      if (UY[i] < miny) miny = UY[i]; if (UY[i] > maxy) maxy = UY[i];
      if (GUY[i] > maxy) maxy = GUY[i]; if (GUY[i] < miny) miny = GUY[i];
    }
    const bw = Math.max(0.2, maxx - minx), bh = Math.max(0.2, maxy - miny);
    const St = Math.min(area.w / bw, area.h / bh) * 0.92;
    const oxT = area.x + area.w / 2 - (minx + bw / 2) * St, oyT = area.y + area.h / 2 - (miny + bh / 2) * St;
    if (!fitted || reduced) { S = St; ox = oxT; oy = oyT; fitted = true; }
    else { S = damp(S, St, 3, dt); ox = damp(ox, oxT, 3, dt); oy = damp(oy, oyT, 3, dt); }
    const zf = clamp(S / 175, 0.5, 1.45);
    for (let i = 0; i < nCount; i++) {
      PX[i] = ox + UX[i] * S; PY[i] = oy + UY[i] * S;
      GX[i] = ox + GUX[i] * S; GY[i] = oy + GUY[i] * S;
    }
    const dim = hl >= 0;

    // ground lattice
    g.fillStyle = 'rgba(160,180,255,0.085)';
    for (let k = 0; k < grid.length; k += 2) {
      proj(grid[k] * 1.0, grid[k + 1] * 1.0, 0);
      g.fillRect(ox + _x * S - 0.7, oy + _y * S - 0.7, 1.4, 1.4);
    }

    // footprint: the H-tree of the drawing, always present on the ground
    g.lineCap = 'round';
    g.strokeStyle = `rgba(170,185,255,${0.10 + 0.08 * (1 - tilt)})`;
    g.lineWidth = Math.max(1, 1.6 * zf * (1 - 0.5 * tilt));
    g.beginPath();
    for (let i = 1; i < nCount; i++) { const p = (i - 1) >> 1; g.moveTo(GX[i], GY[i]); g.lineTo(GX[p], GY[p]); }
    g.stroke();

    // CNN–RNN fibres (data environments → data nodes)
    const fibreA = (0.06 + 0.06 * (1 - tilt)) * (dim ? 0.55 : 1) * smooth(0.6, 1.6, bootT);
    fz = zf;
    const fpath = (f) => fibrePath(g, f);
    g.lineWidth = 0.8;
    g.strokeStyle = `rgba(77,243,255,${fibreA})`;
    g.beginPath(); for (const f of fibres) fpath(f); g.stroke();
    if (!reduced) {
      g.setLineDash([2, 22]);
      g.lineDashOffset = -t * 42;
      g.strokeStyle = `rgba(150,250,255,${(0.34 - 0.12 * tilt) * (dim ? 0.45 : 1) * smooth(0.6, 1.6, bootT)})`;
      g.lineWidth = 1.2;
      g.beginPath(); for (const f of fibres) fpath(f); g.stroke();
      g.setLineDash([]);
    }
    if (dim) {
      g.strokeStyle = 'rgba(150,250,255,0.55)'; g.lineWidth = 1;
      g.beginPath(); for (const f of fibres) if (rel[f.leaf]) fpath(f); g.stroke();
    }
    // ports, labelled as in the drawing
    g.font = `500 10px "JetBrains Mono", monospace`;
    g.textAlign = 'right';
    for (const P of ports) {
      g.fillStyle = '#04050b'; g.beginPath(); g.arc(P[0], P[1], 4, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(77,243,255,0.8)'; g.lineWidth = 1.2; g.stroke();
      if (!reduced) { const ph = frac(t * 0.6 + P[1] * 0.01); g.strokeStyle = `rgba(77,243,255,${0.5 * (1 - ph)})`; g.beginPath(); g.arc(P[0], P[1], 4 + ph * 12, 0, TAU); g.stroke(); }
      g.fillStyle = 'rgba(185,192,214,0.7)';
      if (small) { g.textAlign = 'left'; g.fillText('CNN–RNN', P[0] - 4, P[1] - 10); }
      else { g.fillText('CNN', P[0] - 9, P[1] - 2); g.fillText('–RNN', P[0] - 9, P[1] + 10); }
    }

    // drop lines from lifted junctions to their footprint
    if (lift > 0.03) {
      g.strokeStyle = `rgba(160,180,255,${0.08 * lift})`; g.lineWidth = 1;
      g.beginPath();
      for (let i = 0; i < leafStart; i++) if (act[orderOf(i)] > 0.7) { g.moveTo(PX[i], PY[i]); g.lineTo(GX[i], GY[i]); }
      g.stroke();
    }

    // links (child → parent), order by order
    for (let L = 2; L <= levels; L++) {
      const a = act[L];
      if (a <= 0.001) continue;
      const t0 = depth - L + 1, p0 = (1 << t0) - 1, p1 = (1 << (t0 + 1)) - 1;
      g.beginPath();
      for (let p = p0; p < p1; p++) {
        for (let c = 2 * p + 1; c <= 2 * p + 2; c++) {
          g.moveTo(PX[c], PY[c]);
          g.lineTo(lerp(PX[c], PX[p], a), lerp(PY[c], PY[p], a));
        }
      }
      // bloom: a wide, faint additive stroke under the core line
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = rgbStr(colors[L]);
      g.globalAlpha = dim ? 0.04 : 0.13;
      g.lineWidth = (5 + 1.6 * (L - 1)) * zf;
      g.stroke();
      g.globalCompositeOperation = 'source-over';
      g.lineWidth = (0.9 + 0.42 * (L - 1)) * zf;
      g.globalAlpha = dim ? 0.22 : 0.92;
      g.stroke();
      if (dim) {
        g.globalAlpha = 1;
        g.lineWidth = (1.6 + 0.5 * (L - 1)) * zf;
        g.beginPath();
        for (let p = p0; p < p1; p++) if (rel[p]) for (let c = 2 * p + 1; c <= 2 * p + 2; c++) if (rel[c]) { g.moveTo(PX[c], PY[c]); g.lineTo(lerp(PX[c], PX[p], a), lerp(PY[c], PY[p], a)); }
        g.stroke();
      }
    }
    g.globalAlpha = 1;

    // energy: beads flowing upward along completed links, sparks at the growing tips
    g.globalCompositeOperation = 'lighter';
    for (let L = 2; L <= levels; L++) {
      const a = act[L];
      if (a <= 0.001) continue;
      const t0 = depth - L + 1, p0 = (1 << t0) - 1, p1 = (1 << (t0 + 1)) - 1;
      const spr = sprites[L], sz = (3 + 0.9 * L) * zf;
      if (a < 1) {
        for (let p = p0; p < p1; p++) for (let c = 2 * p + 1; c <= 2 * p + 2; c++) {
          const x = lerp(PX[c], PX[p], a), y = lerp(PY[c], PY[p], a);
          g.globalAlpha = 0.95; g.drawImage(spr, x - sz * 1.6, y - sz * 1.6, sz * 3.2, sz * 3.2);
        }
        continue;
      }
      if (reduced) continue;
      const nb = L >= 4 ? 2 : 1, spd = 0.32 + 0.045 * L;
      for (let p = p0; p < p1; p++) {
        const on = !dim || rel[p];
        for (let c = 2 * p + 1; c <= 2 * p + 2; c++) {
          for (let b = 0; b < nb; b++) {
            const u = frac(t * spd + SEED[c] + b / nb);
            const al = Math.sin(Math.PI * u) * (on && (!dim || rel[c]) ? 0.95 : 0.12);
            if (al < 0.02) continue;
            g.globalAlpha = al;
            g.drawImage(spr, lerp(PX[c], PX[p], u) - sz, lerp(PY[c], PY[p], u) - sz, sz * 2, sz * 2);
          }
        }
      }
    }
    g.globalAlpha = 1;

    // data nodes (leaves): small chips, as the boxed D's of the typeset figure
    const sp1 = sprites[1];
    for (let i = leafStart; i < nCount; i++) {
      const bo = bootT > 2 ? 1 : clamp((bootT - 0.15 - (leafNo[i] - 1) * (0.9 / leaves)) / 0.35);
      VIS[i] = app[i] * bo;
      const k = UK[i], sz = Math.max(2.4, 4.2 * zf * k) * (0.4 + 0.6 * easeOut(app[i])) * (0.2 + 0.8 * easeOut(bo)) * (1 + 0.6 * Math.sin(Math.PI * bo));
      PR[i] = sz;
      const al = VIS[i] * (dim && !rel[i] ? 0.28 : 1);
      g.globalAlpha = al * 0.55;
      g.drawImage(sp1, PX[i] - sz * 2.6, PY[i] - sz * 2.6, sz * 5.2, sz * 5.2);
    }
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#e8fdff';
    for (let i = leafStart; i < nCount; i++) {
      const sz = PR[i];
      g.globalAlpha = VIS[i] * (dim && !rel[i] ? 0.3 : 1);
      g.fillRect(PX[i] - sz / 2, PY[i] - sz / 2, sz, sz);
    }
    g.globalAlpha = 1;

    // retracting leaves after halving
    if (ghost) {
      const age = (t - ghost.t0) / 0.55;
      if (age >= 1) ghost = null;
      else {
        const e = easeOut(age), n0 = (1 << ghost.depth) - 1, n1 = (1 << (ghost.depth + 1)) - 1;
        g.fillStyle = '#e8fdff'; g.globalAlpha = 1 - age;
        for (let i = n0; i < n1; i++) {
          const pr = (i - 1) >> 1;
          proj(lerp(gx[i], gx[pr], e), lerp(gy[i], gy[pr], e), 0);
          const sz = 3.6 * zf;
          g.fillRect(ox + _x * S - sz / 2, oy + _y * S - sz / 2, sz, sz);
        }
        g.globalAlpha = 1;
      }
    }

    // interlink junctions, low orders first (nearer the camera last)
    for (let L = 2; L <= levels; L++) {
      const v = smooth(0.62, 1, act[L]);
      const t0 = depth - L + 1, p0 = (1 << t0) - 1, p1 = (1 << (t0 + 1)) - 1;
      const col = colors[L], spr = sprites[L];
      const age = t - igniteT[L];
      for (let p = p0; p < p1; p++) {
        VIS[p] = v;
        if (v <= 0.001) { PR[p] = 0; continue; }
        const pop = reduced ? 1 : 1 + 0.35 * Math.max(0, 1 - age / 0.5) * Math.sin(Math.min(1, age / 0.5) * Math.PI);
        const r = (2.2 + 1.05 * (L - 1)) * zf * UK[p] * (0.55 + 0.45 * v) * pop;
        PR[p] = r;
        const al = v * (dim && !rel[p] ? 0.25 : 1);
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = al * 0.8;
        const gr = r * (L === levels ? 4.6 : 3.4);
        g.drawImage(spr, PX[p] - gr, PY[p] - gr, gr * 2, gr * 2);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = al;
        g.beginPath(); g.arc(PX[p], PY[p], r, 0, TAU);
        g.fillStyle = '#070a17'; g.fill();
        g.lineWidth = Math.max(1, 1.3 * zf); g.strokeStyle = rgbStr(col); g.stroke();
        g.beginPath(); g.arc(PX[p], PY[p], r * 0.42, 0, TAU);
        g.fillStyle = '#ffffff'; g.fill();
      }
      // ignition shockwaves
      if (!reduced && age >= 0 && age < 1.1 && v > 0.5) {
        g.globalAlpha = (1 - age / 1.1) * 0.65;
        g.strokeStyle = rgbStr(col); g.lineWidth = 1.2;
        g.beginPath();
        for (let p = p0; p < p1; p++) { const rr = PR[p] + age * (L === levels ? 120 : 46) * zf; g.moveTo(PX[p] + rr, PY[p]); g.arc(PX[p], PY[p], rr, 0, TAU); }
        g.stroke();
      }
    }
    g.globalAlpha = 1;

    // the root: rotating rings once the last order has formed
    if (act[levels] >= 0.999 && levels > 1) {
      const r = PR[0];
      g.strokeStyle = rgbStr(colors[levels], 0.7); g.lineWidth = 1;
      g.setLineDash([3, 5]); g.lineDashOffset = reduced ? 0 : -t * 14;
      g.beginPath(); g.arc(PX[0], PY[0], r * 2.3, 0, TAU); g.stroke();
      g.setLineDash([14, 10]); g.lineDashOffset = reduced ? 0 : t * 9;
      g.strokeStyle = rgbStr(colors[levels], 0.35);
      g.beginPath(); g.arc(PX[0], PY[0], r * 3.4, 0, TAU); g.stroke();
      g.setLineDash([]);
      g.font = '600 10px "JetBrains Mono", monospace';
      g.fillStyle = 'rgba(255,200,240,0.85)'; g.textAlign = 'left';
      g.fillText(`ROOT · ORDER ${levels}`, PX[0] + r * 3.6 + 6, PY[0] + 3);
    }
    if (flash > 0.01) {
      const R = Math.max(W, Hh) * 0.55, gr = g.createRadialGradient(PX[0], PY[0], 0, PX[0], PY[0], R);
      gr.addColorStop(0, `rgba(255,79,216,${0.2 * flash})`); gr.addColorStop(1, 'rgba(255,79,216,0)');
      g.fillStyle = gr; g.fillRect(0, 0, W, Hh);
      flash = damp(flash, 0, 2.4, dt);
    }

    // labels of the data nodes while the view is flat (as in the drawing)
    if (depth <= 5 && tilt < 0.6 && W > 620) {
      g.font = '500 10px "JetBrains Mono", monospace';
      g.textAlign = 'right';
      g.fillStyle = `rgba(185,192,214,${0.5 * (1 - tilt / 0.6)})`;
      for (let i = leafStart; i < nCount; i++) g.fillText(labels[i], PX[i] - 7, PY[i] - 6);
    }

    // highlighted node
    if (hl >= 0 && VIS[hl] > 0.4) {
      const r = Math.max(PR[hl], 3) + 7;
      g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1.2;
      g.beginPath(); g.arc(PX[hl], PY[hl], r, 0, TAU); g.stroke();
      g.beginPath();
      for (let q = 0; q < 4; q++) {
        const ang = q * Math.PI / 2 + (reduced ? 0 : t * 0.8);
        g.moveTo(PX[hl] + Math.cos(ang) * (r + 3), PY[hl] + Math.sin(ang) * (r + 3));
        g.lineTo(PX[hl] + Math.cos(ang) * (r + 9), PY[hl] + Math.sin(ang) * (r + 9));
      }
      g.stroke();
      g.font = '600 11px "JetBrains Mono", monospace'; g.fillStyle = '#ffffff'; g.textAlign = 'left';
      const txt = labels[hl].length > 26 ? `${labels[hl].slice(0, 25)}…` : labels[hl];
      g.fillText(txt, PX[hl] + r + 12, PY[hl] - r * 0.4);
    }
  }

  // ---------------------------------------------------------------- boot
  let stage = null;
  layout(depth);
  setDepth(5, null);
  buildGrid();
  stage = createStage(stageEl, { canvas, draw, onPointer, onResize: () => { measure(); fitted = false; }, maxDpr: 1.75 });
  measure();

  // pinned only where the frame fits the screen (its min-height is 620px stacked, 560px side by side): on a phone
  // held sideways or at 200% zoom the block scrolls, and the step buttons drive the order
  let mm = null;
  if (!reduced && ScrollTrigger) {
    const pinIt = () => {
      st = ScrollTrigger.create({
        trigger: pin, start: 'top top', end: () => `+=${Math.round(window.innerHeight * 2.2)}`,
        pin: true, anticipatePin: 1, invalidateOnRefresh: true,
        onUpdate: (self) => { prog = self.progress; manual = null; },
        onRefresh: (self) => { prog = self.progress; },
      });
      prog = st.progress || 0;
      ScrollTrigger.sort?.();
      return () => { st?.kill(true); st = null; };
    };
    if (gsap?.matchMedia) { mm = gsap.matchMedia(); mm.add('(min-height: 620px), (min-width: 761px) and (min-height: 560px)', pinIt); }
    else pinIt();
  }
  let intro = null;
  if (!reduced && gsap) {
    const kids = [labelEl, ...(typeEl ? Array.from(typeEl.children).filter((n) => n !== levelEl) : []), uiEl, hudEl].filter(Boolean);
    levelEl?.classList.add('is-out');
    gsap.set(kids, { y: 26, opacity: 0 });
    const enter = () => {
      gsap.to(kids, { y: 0, opacity: 1, duration: 1.1, stagger: 0.07, ease: 'creation', clearProps: 'transform,opacity' });
      setTimeout(() => levelEl?.classList.remove('is-out'), 450);
    };
    // the type and controls rise in once the stage is really on screen (not while a jump flies past it)
    if (ScrollTrigger) intro = onceOnScreen(ScrollTrigger, stageEl, 'top 75%', enter, { pinnedContainer: pin }); else enter();
  }

  return {
    destroy() {
      mm?.revert(); st?.kill(); intro?.kill(); stage?.destroy(); ro.disconnect();
      window.removeEventListener('scroll', onScroll);
      clearTimeout(capTimer); tip.hide();
    },
  };
}

/* =====================================================================================
   2 · The ▽-algebra: (A1)k1 ▽ (A2)k2 = A(k1+k2), solved by a loop bootstrap
   ===================================================================================== */

/** Draw text runs on a canvas; runs flagged 1 are set as subscripts. */
function subText(g, runs, x, y, size) {
  g.textAlign = 'left';
  for (const [txt, isSub] of runs) {
    g.font = `${isSub ? 500 : 600} ${isSub ? Math.round(size * 0.72) : size}px "JetBrains Mono", monospace`;
    g.fillText(txt, x, isSub ? y + size * 0.28 : y);
    x += g.measureText(txt).width + (isSub ? 1 : 0);
  }
  return x;
}

function initNabla(section, { reduced }) {
  const panel = $('.cl-nabla', section);
  if (!panel) return null;
  const box = $('.cl-nabla__stage', panel), canvas = $('canvas', box);
  if (!box || !canvas) return null;
  const q = (k) => $(`[data-n="${k}"]`, panel);
  const btnMerge = q('merge'), mergeLabel = q('merge-label'), seg = q('order'), btnLinks = q('links'), btnReseed = q('reseed');
  const outFormula = q('formula'), outDim = q('dim'), outNnz = q('nnz'), outSweep = q('sweep'), outRes = q('res'), outState = q('state');
  const touch = isTouch();

  // ---- the two systems, in merged index space [X1..X6 | D1..D8]
  const K1 = 6, K2 = 8, N = K1 + K2;
  const BASE = new Float64Array(N * N), BR = new Float64Array(N * N);
  const set = (i, j, v) => { BASE[i * N + j] = v; };
  // A1 — eqs. (0.11)–(0.16): X1 = f1(X5, X4), X2 = f2(X1, X5), X3 = f3(X1, X2, X3), X4 = f4(X2, X3), X5 = f5(X4), X6 = f6(X4, X5)
  set(0, 4, 0.42); set(0, 3, -0.31);
  set(1, 0, 0.55); set(1, 4, 0.22);
  set(2, 0, -0.28); set(2, 1, 0.33); set(2, 2, 0.2);
  set(3, 1, 0.47); set(3, 2, -0.26);
  set(4, 3, 0.62);
  set(5, 3, 0.38); set(5, 4, 0.35);
  // A2 — an eight-node loop D1 → D2 → … → D8 → D1
  const ringW = [0.72, -0.7, 0.74, 0.69, -0.73, 0.71, 0.7, -0.68];
  for (let i = 0; i < K2; i++) set(K1 + i, K1 + ((i + K2 - 1) % K2), ringW[i]);
  // interlinks laid between the rings after the merge
  const BRIDGES = [[0, K1 + 6, 0.18], [K1 + 2, 1, 0.22], [5, K1 + 0, -0.2], [K1 + 5, 3, 0.2]];
  for (const [i, j, v] of BRIDGES) BR[i * N + j] = v;
  // eqs. (0.11)–(0.16), set with <sub> (subscript digits fall back to system fonts)
  const EQ = [[1, '54'], [2, '15'], [3, '123'], [4, '23'], [5, '4'], [6, '45']]
    .map(([i, args]) => `X<sub>${i}</sub> = f<sub>${i}</sub>(${[...args].map((a) => `X<sub>${a}</sub>`).join(', ')}, ε<sub>${i}</sub>)`);
  const NAME = (i) => (i < K1 ? `X${i + 1}` : `D${i - K1 + 1}`);

  // ---- state
  let merged = false, order21 = false, links = false;
  let m = 0, ordP = 0, lk = 0;                         // animated
  const x = new Float64Array(N), e = new Float64Array(N);
  const r = rng(808);
  const reseed = () => { for (let i = 0; i < N; i++) e[i] = (r() * 2 - 1) * 0.9; };
  reseed();
  const M = (i, j) => BASE[i * N + j] + (links ? BR[i * N + j] : 0);
  // sweep sequences
  const seqA1 = [0, 1, 2, 3, 4, 5], seqA2 = [6, 7, 8, 9, 10, 11, 12, 13];
  const seqMerged = () => (order21 ? [...seqA2, ...seqA1] : [...seqA1, ...seqA2]);
  let cursors = [];
  const history = [];
  let sweeps = 0, residual = NaN, hold = 0, tickAcc = 0, lastStep = new Float64Array(N).fill(-9);
  let xMax = 1;

  function residualOf(list) {
    let mx = 0;
    for (const i of list) {
      let s2 = e[i];
      for (let j = 0; j < N; j++) s2 += M(i, j) * x[j];
      mx = Math.max(mx, Math.abs(s2 - x[i]));
    }
    return mx;
  }
  function stepNode(i) {
    let s2 = e[i];
    for (let j = 0; j < N; j++) s2 += M(i, j) * x[j];
    x[i] = s2;
  }
  function resetCursors() {
    sweeps = 0;
    cursors = merged ? [{ seq: seqMerged(), k: 0, sweeps: 0 }] : [{ seq: seqA1, k: 0, sweeps: 0 }, { seq: seqA2, k: 0, sweeps: 0 }];
  }
  // reduced motion: solve at once, keeping the convergence curve of the first sweeps for the static chart
  function solveNow() {
    history.length = 0; sweeps = 0;
    const all = [...seqA1, ...seqA2];
    for (let k = 0; k < N; k++) x[k] = 0;
    for (let s2 = 1; s2 <= 400; s2++) {
      for (const i of (merged ? seqMerged() : all)) stepNode(i);
      if (s2 <= 48) {
        const r2 = residualOf(all);
        history.push(Math.log10(Math.max(1e-12, r2)));
        if (!sweeps && r2 < 1e-6) sweeps = s2;
      }
    }
    residual = residualOf(all);
  }
  resetCursors();

  // ---- DOM
  const sub = (s2) => `<sub>${s2}</sub>`;
  function updateText() {
    const A1 = `(A${sub(1)})${sub(6)}`, A2 = `(A${sub(2)})${sub(8)}`;
    if (outFormula) {
      outFormula.innerHTML = !merged ? `${A1} and ${A2} · two systems`
        : `${order21 ? A2 : A1} ▽ ${order21 ? A1 : A2} = A${sub(14)}${links ? ' <span class="cl-nabla__plus">+ interlinks</span>' : ''}`;
    }
    if (outDim) outDim.textContent = merged ? (order21 ? '14 = 8 + 6' : '14 = 6 + 8') : '6 · 8';
    if (outNnz) outNnz.textContent = String(20 + (links ? BRIDGES.length : 0));
    if (mergeLabel) mergeLabel.textContent = merged ? 'Split' : 'Merge';
    btnMerge?.setAttribute('aria-pressed', String(merged));
    btnLinks?.setAttribute('aria-pressed', String(links));
  }
  function updateHud() {
    if (outSweep) outSweep.textContent = reduced ? (sweeps ? `${sweeps} to 1e-6` : '—') : String(sweeps);
    if (outRes) outRes.textContent = !Number.isFinite(residual) ? '–' : residual < 1e-12 ? '< 1e-12' : fmt(residual, 3);
    const conv = residual < 1e-6;
    if (outState) { outState.textContent = conv ? 'equilibrium' : 'looping'; outState.classList.toggle('is-conv', conv); }
  }
  function changed() {
    resetCursors(); hold = 0;
    if (reduced) solveNow();
    else residual = residualOf([...seqA1, ...seqA2]);
    updateText(); updateHud();
    stage.invalidate();
  }
  btnMerge?.addEventListener('click', () => { merged = !merged; if (!merged) links = false; changed(); });
  btnLinks?.addEventListener('click', () => { links = !links; if (links) merged = true; changed(); });
  btnReseed?.addEventListener('click', () => { reseed(); changed(); });
  if (seg) bindSeg(seg, (v) => { order21 = v === '21'; changed(); });

  // ---- geometry (computed on resize)
  let Ls = null;
  // tablets held upright stack the rings above the matrix too (the CSS gives the stage the height for it)
  const tallQ = window.matchMedia ? window.matchMedia('(max-width: 1100px) and (max-aspect-ratio: 5/6)') : null;
  function geometry(W, Hh) {
    const narrow = W < 640, stacked = narrow || (!!tallQ?.matches && Hh > W * 0.75);
    const hudH = narrow ? 76 : 50;
    const ring = stacked ? { x0: 0, y0: 6, w: W, h: Hh * 0.36 } : { x0: 0, y0: Hh * 0.03, w: W * 0.56, h: Hh * 0.68 };
    const matTop = stacked ? ring.y0 + ring.h + 26 : Hh * 0.09;
    const spark = stacked
      ? { x0: W * 0.06, y0: Hh - hudH - 44, w: W * 0.88, h: 32 }
      : { x0: W * 0.07, y0: Hh - hudH - 66, w: W * 0.42, h: 46 };
    const matBottom = stacked ? spark.y0 - 34 : Hh - hudH - 34;
    // stacked: leave a 22 px margin on the left of the matrix for the row labels X1 … D8
    const mat = stacked ? { x0: W * 0.05 + 22, y0: matTop, w: W * 0.9 - 22, h: matBottom - matTop } : { x0: W * 0.585, y0: matTop, w: W * 0.39, h: matBottom - matTop };
    // the exploded layout needs (N + 1.7) rows; the x̂ column needs ~4.5 more columns
    const cs = Math.max(7, Math.min(mat.w / (N + 1.7 + 4.6), mat.h / (N + 1.7), 26));
    // stacked and height-bound (tablets): centre the matrix and its x̂ column under the rings
    if (stacked) mat.x0 += Math.max(0, mat.w - (N + 1.7 + 4.6) * cs) / 2;
    const r1 = Math.min(ring.w * (stacked ? 0.155 : 0.14), ring.h * (stacked ? 0.33 : 0.3));
    const r2 = r1 * 1.22;
    const cy = ring.y0 + ring.h * 0.52;
    const mid = ring.x0 + ring.w * 0.5;
    // facing extents: X1/X2 sit at ±30° (x = 0.866 r1), D7/D8 at 180° ± 22.5° (x = 0.924 r2)
    const touchD = 0.866 * r1 + 0.924 * r2 + (narrow ? 34 : 58);
    const splitD = touchD + (narrow ? Math.min(W * 0.1, 40) : ring.w * 0.17);
    const c1s = [mid - splitD / 2 + (r1 - r2) * 0.5, cy], c2s = [c1s[0] + splitD, cy];
    const c1m = [mid - touchD / 2 + (r1 - r2) * 0.5, cy], c2m = [c1m[0] + touchD, cy];
    Ls = { W, Hh, narrow, ring, mat, cs, r1, r2, c1s, c2s, c1m, c2m, spark };
  }
  // node positions on the rings (A1: X6 top, X1 upper right … X5 upper left, as on p. 7)
  const A1ANG = [-30, 30, 90, 150, 210, -90].map((d) => (d * Math.PI) / 180);
  const A2ANG = Array.from({ length: K2 }, (_, i) => -Math.PI / 2 - Math.PI / 8 + (i * TAU) / K2);
  const NX = new Float32Array(N), NY = new Float32Array(N), RLX = new Float32Array(N), RLY = new Float32Array(N);

  // ---- render
  let hoverN = -1, hoverCell = -1;
  function cellXY(i, j, out) {
    // block position of row/column index for the current animated layout
    const cs = Ls.cs, gap = (1 - m) * 1.7;                     // exploded diagonal before the merge
    const off = (k) => {
      const inA1 = k < K1;
      const pos12 = inA1 ? k : k + gap;                          // A1 first
      const pos21 = inA1 ? K2 + gap + k : k - K1;                // A2 first
      return lerp(pos12, pos21, ordP);
    };
    out[0] = Ls.mat.x0 + off(j) * cs;
    out[1] = Ls.mat.y0 + off(i) * cs;
  }
  const tmp = [0, 0], tmp2 = [0, 0], curRows = [];
  const RUN_A1 = [['(A', 0], ['1', 1], [')', 0], ['6', 1]], RUN_A2 = [['(A', 0], ['2', 1], [')', 0], ['8', 1]];
  const RUN_12 = [['A', 0], ['14', 1], [' = ', 0], ...RUN_A1, [' ▽ ', 0], ...RUN_A2];
  const RUN_21 = [['A', 0], ['14', 1], [' = ', 0], ...RUN_A2, [' ▽ ', 0], ...RUN_A1];
  const RUN_SPLIT = [['x = Ax + e, two systems', 0]];

  function draw(g, t, dt, s) {
    if (!Ls || Ls.W !== s.w || Ls.Hh !== s.h) geometry(s.w, s.h);
    const { W, Hh, cs, r1, r2 } = Ls;
    g.clearRect(0, 0, W, Hh);
    m = reduced ? +merged : damp(m, +merged, 4, dt);
    ordP = reduced ? +order21 : damp(ordP, +order21, 4, dt);
    lk = reduced ? +links : damp(lk, +links, 4, dt);
    const me = easeOut(m);
    // a hovered matrix cell (row i, column j) lights its two nodes: X_j feeds X_i
    const hotRow = hoverCell >= 0 ? Math.floor(hoverCell / N) : -1, hotCol = hoverCell >= 0 ? hoverCell % N : -1;

    // --- loop bootstrap: one estimate per tick and cursor
    if (!reduced) {
      tickAcc += dt;
      const TICK = 0.075;
      while (tickAcc >= TICK) {
        tickAcc -= TICK;
        if (hold > 0) { hold -= TICK; if (hold <= 0) { reseed(); resetCursors(); } continue; }
        for (const c of cursors) {
          const i = c.seq[c.k];
          stepNode(i); lastStep[i] = t;
          c.k++;
          if (c.k >= c.seq.length) {
            c.k = 0; c.sweeps++;
            sweeps = Math.max(...cursors.map((cc) => cc.sweeps));
            residual = residualOf([...seqA1, ...seqA2]);
            history.push(Math.log10(Math.max(1e-12, residual)));
            if (history.length > 48) history.shift();
            if (residual < 1e-6) hold = 2.6;
            updateHud();
          }
        }
      }
    }
    let mx = 0.3;
    for (let i = 0; i < N; i++) mx = Math.max(mx, Math.abs(x[i]));
    xMax = reduced ? mx : damp(xMax, mx, 2, dt);

    // --- ring centres: apart → touching ("two belts, or rings can merge, forming an 8")
    const c1 = [lerp(Ls.c1s[0], Ls.c1m[0], me), Ls.c1s[1]], c2 = [lerp(Ls.c2s[0], Ls.c2m[0], me), Ls.c2s[1]];
    for (let i = 0; i < K1; i++) { NX[i] = c1[0] + Math.cos(A1ANG[i]) * r1; NY[i] = c1[1] + Math.sin(A1ANG[i]) * r1; }
    for (let i = 0; i < K2; i++) { NX[K1 + i] = c2[0] + Math.cos(A2ANG[i]) * r2; NY[K1 + i] = c2[1] + Math.sin(A2ANG[i]) * r2; }
    const C1 = [77, 243, 255], C2 = [255, 79, 216], CL = [195, 255, 74];

    // halos of the two systems
    for (const [c, rr, col] of [[c1, r1, C1], [c2, r2, C2]]) {
      const gr = g.createRadialGradient(c[0], c[1], 0, c[0], c[1], rr * 1.6);
      gr.addColorStop(0, rgbStr(col, 0.10)); gr.addColorStop(1, rgbStr(col, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(c[0], c[1], rr * 1.6, 0, TAU); g.fill();
    }
    // inner circulation (the curly arrows of the octagons)
    {
      g.lineWidth = 1;
      for (const [c, rr, col, dir] of [[c1, r1, C1, 1], [c2, r2, C2, -1]]) {
        g.strokeStyle = rgbStr(col, 0.28);
        for (let k = 0; k < 6; k++) {
          const a0 = (k * TAU) / 6 + (reduced ? 0 : t * 0.5 * dir);
          g.beginPath(); g.arc(c[0], c[1], rr * 0.55, a0, a0 + 0.55 * dir, dir < 0); g.stroke();
        }
        g.beginPath(); g.arc(c[0], c[1], rr * 0.16, 0, TAU * 0.8); g.stroke();
      }
    }
    // estimation loops (the order of the sweep) as perimeters
    g.setLineDash([3, 5]); g.lineWidth = 1;
    g.strokeStyle = rgbStr(C1, 0.35);
    g.beginPath(); for (let i = 0; i <= K1; i++) { const k = i % K1; if (i) g.lineTo(NX[k], NY[k]); else g.moveTo(NX[k], NY[k]); } g.stroke();
    g.setLineDash([]);
    // A1 dependencies: X_j → X_i
    const arrow = (x1, y1, x2, y2, col, al, bend, w = 1.2) => {
      const mx2 = (x1 + x2) / 2, my2 = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const cx = mx2 - dy * bend, cy = my2 + dx * bend;
      // shorten to node rims
      const sh = 10 / len;
      const sx = lerp(x1, cx, sh * 1.4), sy = lerp(y1, cy, sh * 1.4);
      const ex = lerp(x2, cx, sh * 1.4), ey = lerp(y2, cy, sh * 1.4);
      g.strokeStyle = rgbStr(col, al); g.lineWidth = w;
      g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(cx, cy, ex, ey); g.stroke();
      const ang = Math.atan2(ey - cy, ex - cx), hd = 6;
      g.fillStyle = rgbStr(col, al);
      g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - hd * Math.cos(ang - 0.42), ey - hd * Math.sin(ang - 0.42)); g.lineTo(ex - hd * Math.cos(ang + 0.42), ey - hd * Math.sin(ang + 0.42)); g.closePath(); g.fill();
    };
    for (let i = 0; i < K1; i++) for (let j = 0; j < K1; j++) {
      if (i === j || !BASE[i * N + j]) continue;
      const hot = hoverN === i || hoverN === j;
      arrow(NX[j], NY[j], NX[i], NY[i], C1, hot ? 0.95 : 0.5, 0.14, hot ? 1.6 : 1.1);
    }
    // X3 self-loop
    { const a = A1ANG[2], lx = NX[2] + Math.cos(a) * 14, ly = NY[2] + Math.sin(a) * 14; g.strokeStyle = rgbStr(C1, 0.6); g.lineWidth = 1.1; g.beginPath(); g.arc(lx, ly, 7, 0, TAU); g.stroke(); }
    // A2 ring D_i → D_{i+1}
    for (let i = 0; i < K2; i++) {
      const a = K1 + i, b = K1 + ((i + 1) % K2);
      const hot = hoverN === a || hoverN === b;
      arrow(NX[a], NY[a], NX[b], NY[b], C2, hot ? 0.95 : 0.6, -0.08, hot ? 1.6 : 1.2);
    }
    // interlinks between the rings
    if (lk > 0.01) {
      for (const [i, j] of BRIDGES) arrow(NX[j], NY[j], NX[i], NY[i], CL, 0.85 * lk, 0.22, 1.4);
    }

    // nodes
    g.font = `500 ${Ls.narrow ? 10 : 11}px "JetBrains Mono", monospace`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < N; i++) {
      const col = i < K1 ? C1 : C2;
      const v = Math.min(1, Math.abs(x[i]) / (xMax || 1));
      const age = t - lastStep[i];
      const hot = !reduced && age < 0.35;
      const rr = (Ls.narrow ? 7 : 8.5) + (hot ? 3 * (1 - age / 0.35) : 0);
      g.beginPath(); g.arc(NX[i], NY[i], rr, 0, TAU);
      g.fillStyle = '#070a17'; g.fill();
      g.fillStyle = rgbStr(col, 0.15 + 0.75 * v); g.fill();
      const lit = hoverN === i || hotRow === i || hotCol === i;
      g.lineWidth = lit ? 2 : 1.2; g.strokeStyle = lit ? '#fff' : rgbStr(col, 0.95); g.stroke();
      if (hot) { g.strokeStyle = `rgba(255,255,255,${0.9 * (1 - age / 0.35)})`; g.lineWidth = 1.5; g.beginPath(); g.arc(NX[i], NY[i], rr + 5, 0, TAU); g.stroke(); }
      // label outside the ring; labels facing the other ring move above/below once the rings sit side by side
      const c = i < K1 ? c1 : c2, ang = Math.atan2(NY[i] - c[1], NX[i] - c[0]);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const facing = (i < K1 && ca > 0.5) || (i >= K1 && ca < -0.5);
      const f = facing ? me : 0, sy = sa < 0 ? -1 : 1;
      g.fillStyle = 'rgba(214,220,240,0.85)';
      g.fillText(NAME(i), NX[i] + ca * 22 * (1 - f), NY[i] + sa * 20 * (1 - f) + sy * 19 * f);
    }
    g.textBaseline = 'alphabetic';

    // --- matrix
    // zero blocks + frame (appear with the merge)
    if (me > 0.02) {
      const fx = Ls.mat.x0, fy = Ls.mat.y0, fw = N * cs, fh = N * cs;
      g.globalAlpha = me;
      g.strokeStyle = 'rgba(200,210,255,0.35)'; g.lineWidth = 1;
      g.strokeRect(fx - 4.5, fy - 4.5, fw + 9, fh + 9);
      // brackets
      g.strokeStyle = 'rgba(238,241,250,0.75)'; g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(fx - 4, fy - 8); g.lineTo(fx - 10, fy - 8); g.lineTo(fx - 10, fy + fh + 8); g.lineTo(fx - 4, fy + fh + 8);
      g.moveTo(fx + fw + 4, fy - 8); g.lineTo(fx + fw + 10, fy - 8); g.lineTo(fx + fw + 10, fy + fh + 8); g.lineTo(fx + fw + 4, fy + fh + 8);
      g.stroke();
      // the two zero blocks (rows of one system × columns of the other), following the animated layout
      g.font = `500 ${Math.round(Math.max(12, cs * 1.25))}px "JetBrains Mono", monospace`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const [ri, ci, nr, nc] of [[0, K1, K1, K2], [K1, 0, K2, K1]]) {
        cellXY(ri, ci, tmp);
        const bx = tmp[0], by = tmp[1];
        g.fillStyle = 'rgba(160,180,255,0.035)'; g.fillRect(bx + 1, by + 1, nc * cs - 2, nr * cs - 2);
        g.fillStyle = `rgba(200,210,255,${0.45 * (1 - lk * 0.7)})`;
        g.fillText('0', bx + (nc * cs) / 2, by + (nr * cs) / 2 + 1);
      }
      g.textBaseline = 'alphabetic';
      g.globalAlpha = 1;
    }
    // cells
    curRows.length = 0;
    if (!reduced) for (const c of cursors) curRows.push(c.seq[c.k]);
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const sameBlock = (i < K1) === (j < K1);
        const v = BASE[i * N + j], b = BR[i * N + j];
        if (!sameBlock && !(b && lk > 0.01)) continue;
        cellXY(i, j, tmp);
        // cascade: cells lag slightly by their index for a fluid merge
        const x0 = tmp[0], y0 = tmp[1];
        const col = !sameBlock ? CL : i < K1 ? C1 : C2;
        if (sameBlock) {
          if (v) {
            g.fillStyle = rgbStr(col, 0.22 + 0.7 * Math.min(1, Math.abs(v) / 0.75));
            g.fillRect(x0 + 1, y0 + 1, cs - 2, cs - 2);
            if (v < 0) { g.fillStyle = 'rgba(4,5,10,0.55)'; g.fillRect(x0 + cs * 0.3, y0 + cs / 2 - 0.75, cs * 0.4, 1.5); }
          } else {
            g.fillStyle = 'rgba(160,180,255,0.16)';
            g.fillRect(x0 + cs / 2 - 0.75, y0 + cs / 2 - 0.75, 1.5, 1.5);
          }
        } else if (b) {
          g.globalAlpha = lk;
          g.fillStyle = rgbStr(CL, 0.85);
          g.fillRect(x0 + 1, y0 + 1, cs - 2, cs - 2);
          g.globalAlpha = 1;
        }
        if (hoverCell === i * N + j) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect(x0 + 0.5, y0 + 0.5, cs - 1, cs - 1); }
      }
    }
    // block outlines + labels
    for (const blk of [0, 1]) {
      const k0 = blk ? K1 : 0, k = blk ? K2 : K1, col = blk ? C2 : C1;
      cellXY(k0, k0, tmp);
      g.strokeStyle = rgbStr(col, 0.75); g.lineWidth = 1;
      g.strokeRect(tmp[0] + 0.5, tmp[1] + 0.5, k * cs - 1, k * cs - 1);
      if (me < 0.98) {
        g.globalAlpha = 1 - me;
        g.fillStyle = rgbStr(col, 0.95);
        subText(g, blk ? RUN_A2 : RUN_A1, tmp[0], tmp[1] - 7, Ls.narrow ? 10 : 11);
        g.globalAlpha = 1;
      }
    }
    // current estimate rows
    for (const ri of curRows) {
      cellXY(ri, 0, tmp);
      const kBlock = ri < K1 ? 0 : K1;
      cellXY(ri, kBlock, tmp2);
      const x0 = me > 0.5 ? Ls.mat.x0 : tmp2[0], wRow = me > 0.5 ? N * cs : (ri < K1 ? K1 : K2) * cs;
      g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(x0, tmp[1], wRow, cs);
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1; g.strokeRect(x0 + 0.5, tmp[1] + 0.5, wRow - 1, cs - 1);
    }
    // row labels: row i of A is node i's equation; the labels travel with their rows through ▽ and the swap
    g.font = `500 ${Ls.narrow ? 10 : 11}px "JetBrains Mono", monospace`;
    g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let i = 0; i < N; i++) {
      cellXY(i, i < K1 ? 0 : K1, tmp);
      RLX[i] = lerp(tmp[0] - 7, Ls.mat.x0 - 15, me); RLY[i] = tmp[1] + cs / 2;
      const age = t - lastStep[i], on = !reduced && age < 0.45 ? 1 - age / 0.45 : 0;
      g.fillStyle = on > 0 || hoverN === i || hotRow === i ? `rgba(255,255,255,${Math.max(0.8, on)})` : rgbStr(i < K1 ? C1 : C2, 0.6);
      g.fillText(NAME(i), RLX[i], RLY[i] + 0.5);
    }
    g.textBaseline = 'alphabetic';
    // each estimate throws a short-lived thread from the node on its ring to the row it solves:
    // one bright thread per loop with a brief tail, so the sweep reads as a single moving beam
    if (!reduced) {
      g.lineWidth = 1.1;
      for (let i = 0; i < N; i++) {
        const age = t - lastStep[i];
        if (age < 0 || age > 0.22) continue;
        const a = (1 - age / 0.22) ** 1.5, col = i < K1 ? C1 : C2;
        const tx = RLX[i] - (Ls.narrow ? 17 : 19), ty = RLY[i];
        const dx = tx - NX[i], dy = ty - NY[i], L = Math.hypot(dx, dy) || 1;
        const sx = NX[i] + (dx / L) * 12, sy = NY[i] + (dy / L) * 12, mx = (sx + tx) / 2;
        g.strokeStyle = rgbStr(col, 0.55 * a);
        g.beginPath(); g.moveTo(sx, sy); g.bezierCurveTo(mx, sy, mx, ty, tx, ty); g.stroke();
        g.fillStyle = rgbStr(col, 0.9 * a); g.beginPath(); g.arc(tx, ty, 2, 0, TAU); g.fill();
      }
    }
    // x̂ column: the current estimates, one bar per row
    {
      const colX = Ls.mat.x0 + (N + 1.7 + (1 - m) * 1.7) * cs, half = cs * 1.25;
      g.font = `600 ${Ls.narrow ? 10 : 11}px "JetBrains Mono", monospace`;
      g.fillStyle = 'rgba(214,220,240,0.8)'; g.textAlign = 'center';
      g.fillText('x̂', colX, Ls.mat.y0 - 8);
      g.strokeStyle = 'rgba(200,210,255,0.25)'; g.beginPath();
      cellXY(0, 0, tmp); cellXY(N - 1, 0, tmp2);
      g.moveTo(colX, Math.min(tmp[1], tmp2[1]) - 2); g.lineTo(colX, Math.max(tmp[1], tmp2[1]) + cs + 2); g.stroke();
      for (let i = 0; i < N; i++) {
        cellXY(i, 0, tmp);
        const v = clamp(x[i] / (xMax || 1), -1, 1), col = i < K1 ? C1 : C2;
        g.fillStyle = rgbStr(col, 0.85);
        const w = v * half;
        g.fillRect(v >= 0 ? colX : colX + w, tmp[1] + cs * 0.25, Math.abs(w), cs * 0.5);
      }
    }
    // equation label under the matrix
    {
      const y = Ls.mat.y0 + (N + 1.7) * cs + 18;
      g.fillStyle = 'rgba(214,220,240,0.85)';
      subText(g, me > 0.5 ? (order21 ? RUN_21 : RUN_12) : RUN_SPLIT, Ls.mat.x0, y, Ls.narrow ? 10 : 11);
    }
    // residual sparkline (log10)
    {
      const sp2 = Ls.spark, n = history.length;
      const yOf = (v) => sp2.y0 + sp2.h * (1 - (clamp(v, -8, 1) + 8) / 9);
      g.strokeStyle = 'rgba(160,180,255,0.18)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(sp2.x0, yOf(-6)); g.lineTo(sp2.x0 + sp2.w, yOf(-6)); g.stroke();
      g.font = `500 ${Ls.narrow ? 10 : 11}px "JetBrains Mono", monospace`; g.fillStyle = 'rgba(150,158,186,0.95)'; g.textAlign = 'right';
      g.fillText('1e-6', sp2.x0 + sp2.w, yOf(-6) - 4);
      g.textAlign = 'left'; g.fillText('RESIDUAL · LOG', sp2.x0, sp2.y0 - 4);
      if (n > 1) {
        // the time axis stretches with the run (16 sweeps at first, at most 48), so a fresh run already spans the chart
        const span = Math.max(16, n - 1);
        g.strokeStyle = 'rgba(255,79,216,0.9)'; g.lineWidth = 1.5;
        g.beginPath();
        for (let k = 0; k < n; k++) { const px = sp2.x0 + (k / span) * sp2.w, py = yOf(history[k]); if (k) g.lineTo(px, py); else g.moveTo(px, py); }
        g.stroke();
        g.lineTo(sp2.x0 + ((n - 1) / span) * sp2.w, sp2.y0 + sp2.h); g.lineTo(sp2.x0, sp2.y0 + sp2.h); g.closePath();
        g.fillStyle = 'rgba(255,79,216,0.07)'; g.fill();
        const px = sp2.x0 + ((n - 1) / span) * sp2.w, py = yOf(history[n - 1]);
        g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 2.4, 0, TAU); g.fill();
      }
    }
  }

  function pickN(p) {
    if (!Ls) return [-1, -1];
    let best = -1, bd = (touch ? 22 : 14) ** 2;
    for (let i = 0; i < N; i++) { const dx = NX[i] - p.x, dy = NY[i] - p.y, d2 = dx * dx + dy * dy; if (d2 < bd) { bd = d2; best = i; } }
    if (best >= 0) return [best, -1];
    // matrix cell
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      cellXY(i, j, tmp);
      if (p.x >= tmp[0] && p.x < tmp[0] + Ls.cs && p.y >= tmp[1] && p.y < tmp[1] + Ls.cs) {
        const sameBlock = (i < K1) === (j < K1);
        if (sameBlock || (links && BR[i * N + j])) return [-1, i * N + j];
      }
    }
    return [-1, -1];
  }
  function onPointer(type, p, ev) {
    if (type === 'leave') { if (ev?.pointerType === 'touch') return; hoverN = -1; hoverCell = -1; tip.hide(); return; }
    if (type !== 'move' && type !== 'down') return;
    const [n, c] = pickN(p);
    hoverN = n; hoverCell = c;
    if (n >= 0) {
      const html = n < K1
        ? `<b>${EQ[n]}</b><br>Node of A<sub>1</sub> · eq. (0.1${n + 1}) · WP · p. 6<br>x̂ = ${x[n].toFixed(4)}`
        : `<b>D${n - K1 + 1} ← D${((n - K1 + K2 - 1) % K2) + 1}</b><br>Node of the ring A<sub>2</sub><br>x̂ = ${x[n].toFixed(4)}`;
      tip.show(ev.clientX, ev.clientY, html);
    } else if (c >= 0) {
      const i = Math.floor(c / N), j = c % N, v = BASE[c] + (links ? BR[c] : 0);
      const kind = (i < K1) === (j < K1) ? (i < K1 ? 'A<sub>1</sub>' : 'A<sub>2</sub>') : 'interlink between the rings';
      tip.show(ev.clientX, ev.clientY, v ? `<b>${NAME(j)} → ${NAME(i)}</b><br>${kind} · coefficient ${v.toFixed(2)}` : `<b>${NAME(j)} ↛ ${NAME(i)}</b><br>${kind} · 0`);
    } else tip.hide();
    if (type === 'down' && n < 0 && c < 0) tip.hide();
  }

  const stage = createStage(box, { canvas, draw, onPointer, onResize: (s2) => geometry(s2.w, s2.h), maxDpr: 2 });
  if (reduced) solveNow(); else residual = residualOf([...seqA1, ...seqA2]);
  updateText(); updateHud();
  const onScroll = () => { if (hoverN >= 0 || hoverCell >= 0) { hoverN = -1; hoverCell = -1; tip.hide(); } };
  window.addEventListener('scroll', onScroll, { passive: true });
  // invite the first merge: a soft pulse on the ▽ button while the panel is on screen, until any control is used
  let inviteIO = null;
  if (btnMerge && 'IntersectionObserver' in window) {
    inviteIO = new IntersectionObserver((ens) => btnMerge.classList.toggle('is-invite', ens[ens.length - 1].isIntersecting), { threshold: 0.35 });
    inviteIO.observe(panel);
    const stopInvite = () => { inviteIO?.disconnect(); inviteIO = null; btnMerge.classList.remove('is-invite'); };
    [btnMerge, btnLinks, btnReseed, seg].forEach((n) => n?.addEventListener('click', stopInvite, { once: true }));
  }
  return { destroy() { stage.destroy(); inviteIO?.disconnect(); window.removeEventListener('scroll', onScroll); } };
}
