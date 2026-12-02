// Chapter 01 · Vision — "One reality, many lenses".
//
// 1. Manifesto: the words of FINAL_PROPOSAL p. 9 light up as the paragraph is
//    scrolled through (ScrollTrigger scrub); a small reading lens follows them.
// 2. Lens laboratory (centrepiece): a hidden, continuously evolving reality
//    field D_f (drifting sources + chirped waves + turbulence) is observed
//    through four draggable lenses. Each lens renders the SAME state in its own
//    modality (intensity map, spectrogram, point-cloud graph, time trace) and
//    emits a data node D1…D4. Twelve directed interlinks join the nodes; the
//    loss of each link is L_ij = 1 − ρ²(D_i(t − δ), D_j(t)) over the nodes'
//    recent histories (the diagonal holds the intralinks). Illustrative only.
// 3. obs-CNN tree: every application splits each data node into k new ones.

import { createStage } from '../core/stage.js';
import { clamp, rng, bindRange, bindSeg, tip, $, $$, TAU, debounce } from '../core/utils.js';
import { onceOnScreen } from './_offscreen.js';

const NODE_RGB = [[77, 243, 255], [140, 107, 255], [255, 79, 216], [195, 255, 74]];
const LENS_INFO = [
  { id: 'D1', name: 'Vision' }, { id: 'D2', name: 'Spectral' }, { id: 'D3', name: 'Graph' }, { id: 'D4', name: 'Trace' },
];
const HOME_WIDE = [[0.17, 0.38], [0.4, 0.68], [0.62, 0.31], [0.85, 0.63]];
const HOME_NARROW = [[0.28, 0.33], [0.72, 0.46], [0.29, 0.62], [0.71, 0.75]];
const NODE_SPREAD = [-0.42, -0.14, 0.14, 0.42];
const SHARP = {
  grid: [10, 18, 28, 40, 54], // vision lens pixels per side
  tran: [16, 24, 32, 40, 56], // spectral transect samples
  pts: [22, 36, 56, 84, 120], // graph lens sample points
  trace: [28, 48, 80, 120, 170], // trace samples over the 6 s window
  noise: [1.15, 0.62, 0.34, 0.16, 0.05], // sensor noise (relative)
};
const K_HIST = 60; // node history length (9 s: long enough that chance correlations between distant lenses stay rare)
const H_DT = 0.15; // history sampling step (s)
const LAG = 2; // δ = LAG · H_DT = 0.3 s
const TRACE_T = 6; // trace window (s)
const WF_ROWS = 34; // spectrogram rows
const WF_DT = 0.18; // spectrogram row step (s)
const GA = Math.PI * (3 - Math.sqrt(5)); // golden angle
const NONE = -2147483648; // empty slot in the time caches
const G_THR = 0.42; // graph lens: a sample point is an active vertex above this value

// ---------------------------------------------------------------- helpers
function hash01(n) {
  let x = Math.imul(n ^ 0x27d4eb2d, 0x85ebca6b);
  x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
const gauss = (n) => (hash01(n) + hash01(n + 40503) + hash01(n + 7919 * 3) - 1.5) * 2;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut3 = (x) => 1 - (1 - x) ** 3;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  return c;
}
function glowSprite(rgb, size = 64) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const h = size / 2;
  const grd = g.createRadialGradient(h, h, 0, h, h, h);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.16, `rgba(${rgb},0.95)`);
  grd.addColorStop(0.42, `rgba(${rgb},0.28)`);
  grd.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  return c;
}
function lut(stops) {
  const out = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const [t0, c0] = stops[k], [t1, c1] = stops[k + 1];
    const f = clamp01((t - t0) / (t1 - t0 || 1));
    for (let j = 0; j < 3; j++) out[i * 3 + j] = c0[j] + (c1[j] - c0[j]) * f;
  }
  return out;
}
const LUT_VISION = lut([[0, [3, 5, 12]], [0.3, [8, 30, 66]], [0.56, [22, 128, 182]], [0.78, [77, 243, 255]], [1, [240, 253, 255]]]);
const LUT_WF = lut([[0, [5, 5, 16]], [0.35, [40, 24, 104]], [0.66, [140, 107, 255]], [0.88, [255, 112, 226]], [1, [255, 236, 250]]]);
const LUT_FIELD = lut([[0, [4, 5, 12]], [0.28, [16, 34, 84]], [0.5, [40, 170, 220]], [0.66, [120, 120, 255]], [0.84, [255, 79, 216]], [1, [255, 232, 248]]]);
// stream-line colours of the hidden field, by brightness band
const STREAM = ['rgba(80,100,180,0.5)', 'rgba(100,165,255,0.62)', 'rgba(150,140,255,0.78)', 'rgba(215,160,255,0.95)'];
// static gradients, rendered once and stretched (no per-frame gradient objects)
function gradSprite(w, h, paint) {
  const c = makeCanvas(w, h);
  paint(c.getContext('2d'), w, h);
  return c;
}
function sunflower(n, jitter = 0) {
  const x = new Float32Array(n), y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt((i + 0.5) / n) + jitter * (hash01(i * 977 + 13) - 0.5);
    const a = i * GA;
    x[i] = r * Math.cos(a); y[i] = r * Math.sin(a);
  }
  return { n, x, y };
}

// ---------------------------------------------------------------- the reality field D_f
// A deterministic function of position (CSS px of the stage) and time.
export function createField(seed = 11) {
  const R = rng(seed);
  const perm = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = base[i]; base[i] = base[j]; base[j] = t; }
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255];
  const val = new Float32Array(256);
  for (let i = 0; i < 256; i++) val[i] = R() * 2 - 1;
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const a = val[perm[perm[X] + Y]], b = val[perm[perm[X + 1] + Y]];
    const c = val[perm[perm[X] + Y + 1]], d = val[perm[perm[X + 1] + Y + 1]];
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const NB = 5;
  const blobs = [];
  for (let k = 0; k < NB; k++) {
    blobs.push({
      cu: 0.14 + R() * 0.72, cv: 0.16 + R() * 0.68, au: 0.1 + R() * 0.2, av: 0.08 + R() * 0.18,
      wu: 0.07 + R() * 0.1, wv: 0.06 + R() * 0.09, pu: R() * TAU, pv: R() * TAU,
      amp: 0.6 + R() * 0.4, sig: 0.085 + R() * 0.065, ph: R() * TAU,
    });
  }
  const bx = new Float64Array(NB), by = new Float64Array(NB), ba = new Float64Array(NB), bk = new Float64Array(NB);
  for (let k = 0; k < NB; k++) bk[k] = 1 / (2 * blobs[k].sig * blobs[k].sig);
  let W = 1, H = 1, invS = 1, cA = 0, cB = 0, tt = 0, season = 0, lo = -0.3, inv = 0.6;

  function raw(x, y) {
    const X = x * invS, Y = y * invS;
    let v = season;
    for (let k = 0; k < NB; k++) {
      const dx = X - bx[k], dy = Y - by[k];
      v += ba[k] * Math.exp(-(dx * dx + dy * dy) * bk[k]);
    }
    // chirped travelling waves: local frequency rises from left to right
    const ph = cA * x + cB * x * x + 1.35 * Math.sin(Y * 2.3 + tt * 0.19) - 1.3 * tt;
    v += 0.27 * (0.5 + 0.5 * Math.sin(Y * 3.1 - tt * 0.13 + X * 1.3)) * Math.sin(ph);
    // turbulence
    v += 0.27 * (0.65 * noise(X * 2.8 + tt * 0.045, Y * 2.8 - tt * 0.03) + 0.35 * noise(X * 5.9 - tt * 0.07, Y * 5.9 + tt * 0.055 + 17.3));
    return v;
  }
  const api = {
    setTime(t) {
      tt = t;
      season = 0.1 * Math.sin(t * 0.47) + 0.05 * Math.sin(t * 1.13 + 1.7);
      for (let k = 0; k < NB; k++) {
        const b = blobs[k];
        bx[k] = (b.cu + b.au * Math.sin(b.wu * t + b.pu)) * W * invS;
        by[k] = (b.cv + b.av * Math.sin(b.wv * t + b.pv)) * H * invS;
        ba[k] = b.amp * (0.72 + 0.28 * Math.sin(t * 0.55 + b.ph));
      }
    },
    setSize(w, h, lensR) {
      W = Math.max(1, w); H = Math.max(1, h); invS = 1 / Math.min(W, H);
      cA = (TAU * 1.1) / (2 * lensR); // ≈ 1.1 cycles per lens diameter at the left edge
      cB = (TAU * 7.2) / (4 * lensR * W); // ≈ 8.3 cycles per lens diameter at the right edge
      const keep = tt;
      const vals = [];
      for (const t of [3, 17, 41, 77]) {
        api.setTime(t);
        for (let j = 0; j < 18; j++) for (let i = 0; i < 30; i++) vals.push(raw(((i + 0.5) / 30) * W, ((j + 0.5) / 18) * H));
      }
      vals.sort((a, b) => a - b);
      lo = vals[Math.floor(vals.length * 0.03)];
      inv = 1 / Math.max(0.1, vals[Math.floor(vals.length * 0.985)] - lo);
      api.setTime(keep);
    },
    f(x, y) { const v = (raw(x, y) - lo) * inv; return v < 0 ? 0 : v > 1 ? 1 : v; },
    // the slowly varying part only (sources + turbulence): drives the background stream lines
    g(x, y) {
      const X = x * invS, Y = y * invS;
      let v = season;
      for (let k = 0; k < NB; k++) {
        const dx = X - bx[k], dy = Y - by[k];
        v += ba[k] * Math.exp(-(dx * dx + dy * dy) * bk[k]);
      }
      v += 0.27 * (0.65 * noise(X * 2.8 + tt * 0.045, Y * 2.8 - tt * 0.03) + 0.35 * noise(X * 5.9 - tt * 0.07, Y * 5.9 + tt * 0.055 + 17.3));
      v = (v - lo) * inv;
      return v < 0 ? 0 : v > 1 ? 1 : v;
    },
  };
  return api;
}

// ---------------------------------------------------------------- entry
export default function init(section, ctx = {}) {
  const env = {
    gsap: ctx.gsap || window.gsap,
    ST: ctx.ScrollTrigger || window.ScrollTrigger,
    reduced: Boolean(ctx.reduced),
  };
  const parts = [initManifesto(section, env), initStamp(section, env), initLab(section, env), initTree(section, env)];
  return { destroy() { parts.forEach((p) => p?.destroy?.()); tip.hide(); } };
}

// ---------------------------------------------------------------- 1 · manifesto
function initManifesto(section, { gsap, ST, reduced }) {
  const fig = $('[data-vm]', section);
  const quote = fig && $('.vm__text', fig);
  const para = quote && $('p', quote);
  if (!para) return null;
  const words = [];
  const wrapWords = (node, key) => {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === 3) {
        const frag = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(part); return; }
          const span = document.createElement('span');
          span.className = key ? 'vm__w is-key' : 'vm__w';
          span.textContent = part;
          words.push(span);
          frag.append(span);
        });
        child.replaceWith(frag);
      } else if (child.nodeType === 1) wrapWords(child, key || child.tagName === 'EM');
    });
  };
  wrapWords(para, false);
  if (reduced || !gsap || !ST || !words.length) {
    words.forEach((w) => w.classList.add('is-lit'));
    fig.style.setProperty('--p', '1');
    return null;
  }
  const lens = $('.vm__lens', fig);
  let centers = [];
  // the word centres (one layout read per word) are measured while the paragraph is within a viewport of
  // the screen; refreshes and resizes far from it only mark them stale
  let near = false, stale = true;
  const measure = () => {
    const r = quote.getBoundingClientRect();
    centers = words.map((w) => {
      const b = w.getBoundingClientRect();
      return [b.left - r.left + b.width / 2, b.top - r.top + b.height / 2];
    });
    stale = false;
  };
  const remeasure = () => { if (near) measure(); else stale = true; };
  const xTo = lens ? gsap.quickTo(lens, 'x', { duration: 0.5, ease: 'power3.out' }) : null;
  const yTo = lens ? gsap.quickTo(lens, 'y', { duration: 0.5, ease: 'power3.out' }) : null;
  let lit = 0, reading = false, placed = false;
  const proxy = { p: 0 };
  const apply = () => {
    const n = Math.round(proxy.p * words.length);
    if (n > lit) for (let i = lit; i < n; i++) words[i].classList.add('is-lit');
    else if (n < lit) for (let i = n; i < lit; i++) words[i].classList.remove('is-lit');
    lit = n;
    fig.style.setProperty('--p', proxy.p.toFixed(3));
    const now = proxy.p > 0.003 && proxy.p < 0.997;
    if (now !== reading) { reading = now; fig.classList.toggle('is-reading', now); }
    if (stale) return; // far away: the lens follows once the paragraph comes near
    const c = centers[clamp(n - 1, 0, words.length - 1)];
    if (c && xTo) { xTo(c[0]); yTo(c[1]); }
  };
  const tween = gsap.to(proxy, {
    p: 1, ease: 'none', onUpdate: apply,
    scrollTrigger: { trigger: quote, start: 'top 82%', end: 'bottom 46%', scrub: 0.6, onRefresh: remeasure },
  });
  const ioNear = new IntersectionObserver((entries) => {
    near = entries[entries.length - 1].isIntersecting;
    if (!near || !stale) return;
    measure();
    const c = centers[clamp(lit - 1, 0, words.length - 1)];
    if (lens && c) { if (placed) { xTo(c[0]); yTo(c[1]); } else gsap.set(lens, { x: c[0], y: c[1] }); }
    placed = true;
  }, { rootMargin: '100% 0px' });
  ioNear.observe(quote);
  const ro = new ResizeObserver(debounce(remeasure, 120));
  ro.observe(quote);
  document.fonts?.ready?.then(remeasure).catch(() => {});
  return { destroy() { tween.scrollTrigger?.kill(); tween.kill(); ro.disconnect(); ioNear.disconnect(); } };
}

function initStamp(section, { gsap, ST, reduced }) {
  const rot = $('.vm__stamp-rot', section);
  if (!rot || reduced || !gsap || !ST) return null;
  const tw = gsap.to(rot, { rotate: 240, ease: 'none', scrollTrigger: { trigger: rot, start: 'top bottom', end: 'bottom top', scrub: 0.8 } });
  return { destroy() { tw.scrollTrigger?.kill(); tw.kill(); } };
}

// ---------------------------------------------------------------- 2 · lens laboratory
function initLab(section, { gsap, ST, reduced }) {
  const root = $('.vlab', section);
  const stageEl = root && $('.vlab__stage', root);
  const canvas = stageEl && $('canvas', stageEl);
  if (!canvas) return null;

  const field = createField(11);
  const btns = $$('.vlens', root);
  const glow = NODE_RGB.map((c) => glowSprite(c.join(',')));
  const vignette = (() => {
    const c = makeCanvas(256, 256);
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(128, 128, 60, 128, 128, 128);
    grd.addColorStop(0, 'rgba(4,5,10,0)');
    grd.addColorStop(0.82, 'rgba(4,5,10,0.28)');
    grd.addColorStop(1, 'rgba(4,5,10,0.9)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    return c;
  })();
  // vision lens: the scan line's glow (transparent above, cyan at the line)
  const scanSprite = gradSprite(1, 36, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, 'rgba(77,243,255,0)'); grd.addColorStop(1, 'rgba(77,243,255,0.32)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
  // graph lens: its dark magenta backdrop
  const graphBg = gradSprite(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grd.addColorStop(0, 'rgba(60,14,52,0.9)'); grd.addColorStop(1, 'rgba(8,5,14,0.95)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });

  let s = null;
  let W = 1, H = 1, R = 80;
  let simT = 0, playing = !reduced, sharp = 3;
  let reveal = 0, revealOn = false;
  let hlHover = null, hlLock = null;
  const hw = { lens: 1, node: 1, inter: 1, intra: 1 };
  let focusNode = -1, focusEdge = -1;
  const fw = new Float32Array([1, 1, 1, 1]);
  let edgeAmt = 0;
  // "Stack D4 on D1": the trace lens glides onto the vision lens; both then read (almost) the same patch
  const STACK_A = 0, STACK_B = 3, STACK_OFF = [0.07, 0.05]; // offset in lens radii: two rims stay visible
  let stackOn = false, stackAmt = 0;
  let touched = false, histDirty = true, histTimer = 0, uiTimer = 0, introStarted = reduced, visibleFor = 0;
  const intro = { field: reduced ? 1 : 0, link: reduced ? 1 : 0 };
  const order = [0, 1, 2, 3];

  const lenses = LENS_INFO.map((d, i) => ({
    ...d, i, rgbS: NODE_RGB[i].join(','), rgbF: `rgb(${NODE_RGB[i].join(',')})`, btn: btns[i] || null,
    u: 0, v: 0, x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0, placed: false,
    appear: reduced ? 1 : 0, nodeOn: reduced ? 1 : 0,
    hover: 0, hoverT: 0, press: 0, drag: false, pid: -1, offX: 0, offY: 0,
    ang: 0, angSet: false, nx: 0, ny: 0, tnx: 0, tny: 0, nodeSet: false, tagShift: 0, spin: 0, intraRot: i * 1.3, cover: 0,
    lastTf: '', lastOp: '',
    mu: 0, sd: 0, kStar: 0, gV: 0, gE: 0, gC: 0, xNow: 0, trend: 0,
  }));

  // ---- histories and link losses
  const hist = [0, 1, 2, 3].map(() => new Float32Array(K_HIST));
  const Lt = new Float32Array(16).fill(0.6); // target losses
  const Ld = new Float32Array(16).fill(0.9); // displayed (damped) losses
  const mid = new Float32Array(32); // edge midpoints for hover
  const DISK = sunflower(19);
  const GSUB = sunflower(24);
  const SPOT = sunflower(7);
  // the trace lens reads the mean over its central spot (half the lens radius): stacked on the vision lens
  // it then shares most of that lens's patch, and their interlink loss falls reliably
  const spot = (x, y) => {
    let sum = 0;
    const rr = R * 0.5;
    for (let q = 0; q < SPOT.n; q++) sum += field.f(x + SPOT.x[q] * rr, y + SPOT.y[q] * rr);
    return sum / SPOT.n;
  };

  // ---- per-sharpness buffers
  let visN = 0, visC = null, visX = null, visImg = null;
  let wfIdx = null, wfMag = null;
  let tranN = 0, bins = 0, binsV = 0, tran = null, hann = null, cosT = null, sinT = null, mag = null, rowMag = null, wfC = null, wfX = null, wfImg = null, wfPeak = 0.05;
  let gN = 0, gpts = null, gval = null, gact = null, gpairs = null, gpar = null;
  let trN = 0, trv = null, trIdx = null, trVal = null;
  function rebuild() {
    const lvl = sharp - 1;
    visN = SHARP.grid[lvl];
    visC = makeCanvas(visN, visN); visX = visC.getContext('2d'); visImg = visX.createImageData(visN, visN);
    tranN = SHARP.tran[lvl]; bins = tranN >> 1;
    tran = new Float32Array(tranN); hann = new Float32Array(tranN); mag = new Float32Array(bins + 1); rowMag = new Float32Array(bins + 1);
    cosT = new Float32Array((bins + 1) * tranN); sinT = new Float32Array((bins + 1) * tranN);
    for (let n = 0; n < tranN; n++) hann[n] = 0.5 - 0.5 * Math.cos((TAU * n) / (tranN - 1));
    for (let k = 0; k <= bins; k++) for (let n = 0; n < tranN; n++) { cosT[k * tranN + n] = Math.cos((TAU * k * n) / tranN); sinT[k * tranN + n] = Math.sin((TAU * k * n) / tranN); }
    binsV = Math.min(bins, 12);
    wfIdx = new Int32Array(WF_ROWS).fill(NONE); wfMag = new Float32Array(WF_ROWS * (bins + 1));
    wfC = makeCanvas(binsV, WF_ROWS); wfX = wfC.getContext('2d'); wfImg = wfX.createImageData(binsV, WF_ROWS);
    gN = SHARP.pts[lvl]; gpts = sunflower(gN, 0.1); gval = new Float32Array(gN); gact = new Uint8Array(gN); gpar = new Int16Array(gN);
    const thr = 2.5 / Math.sqrt(gN), pairs = [];
    for (let a = 0; a < gN; a++) for (let b = a + 1; b < gN; b++) {
      const dx = gpts.x[a] - gpts.x[b], dy = gpts.y[a] - gpts.y[b];
      if (dx * dx + dy * dy < thr * thr) pairs.push(a, b);
    }
    gpairs = Uint16Array.from(pairs);
    trN = SHARP.trace[lvl]; trv = new Float32Array(trN);
    trIdx = new Int32Array(trN).fill(NONE); trVal = new Float32Array(trN);
  }
  rebuild();

  // ---- particles of the hidden field + reveal grid
  // Every particle remembers where it was every TDT seconds (TK samples, about 1.3 s) and is drawn as a
  // stream line straight into the stage: 1 px strokes (the rasteriser's cheap hairline path) batched per
  // brightness band and age, brightest at the head. No full-size trail buffer is faded and blended every
  // frame. An expired particle stops and its tail drains into it before it respawns elsewhere.
  const TK = 20, TDT = 0.07;
  const AGE = [-1, 3, 8, TK - 1]; // polyline point index where each age bucket starts (-1 = the particle itself)
  const AGE_A = [1, 0.62, 0.3]; // opacity per age bucket: head, body, tail (the faint tail uses every other point)
  let NP = 0, px = null, py = null, pl = null, pb = null, hx = null, hy = null, hn = null, hHead = 0, hAcc = 0;
  let revC = null, revX = null, revImg = null, revCols = 0, revRows = 0, revCell = 9;
  let flowCache = null; // reduced motion: static stream lines
  function spawn(i) {
    px[i] = Math.random() * W; py[i] = Math.random() * H; pl[i] = 1.5 + Math.random() * 4.5; hn[i] = 0;
  }
  function allocField() {
    NP = W < 640 ? 230 : 620;
    px = new Float32Array(NP); py = new Float32Array(NP); pl = new Float32Array(NP); pb = new Uint8Array(NP);
    hx = new Float32Array(NP * TK); hy = new Float32Array(NP * TK); hn = new Uint8Array(NP);
    for (let i = 0; i < NP; i++) spawn(i);
    revCell = W < 640 ? 9 : 12;
    revCols = Math.ceil(W / revCell); revRows = Math.ceil(H / revCell);
    revC = makeCanvas(revCols, revRows); revX = revC.getContext('2d'); revImg = revX.createImageData(revCols, revRows);
    flowCache = null;
  }

  // ---- lens scalars (one number per data node per instant)
  function scalar(L) {
    switch (L.i) {
      case 0: {
        const rr = R * 0.86;
        let sum = 0;
        for (let q = 0; q < DISK.n; q++) sum += field.f(L.x + DISK.x[q] * rr, L.y + DISK.y[q] * rr);
        return sum / DISK.n;
      }
      case 1: {
        let e = 0;
        for (let q = 0; q < 16; q++) { const v = field.f(L.x + ((q / 15) * 2 - 1) * R * 0.9, L.y); e += v * v; }
        return Math.sqrt(e / 16);
      }
      case 2: {
        const rr = R * 0.88;
        let sum = 0;
        for (let q = 0; q < GSUB.n; q++) sum += 1 / (1 + Math.exp(-(field.f(L.x + GSUB.x[q] * rr, L.y + GSUB.y[q] * rr) - G_THR) / 0.08));
        return sum / GSUB.n;
      }
      default: return spot(L.x, L.y);
    }
  }
  function pearson(a, b, lag) {
    const n = K_HIST - lag;
    let ma = 0, mb = 0;
    for (let k = 0; k < n; k++) { ma += a[k]; mb += b[k + lag]; }
    ma /= n; mb /= n;
    let sab = 0, saa = 0, sbb = 0;
    for (let k = 0; k < n; k++) { const x = a[k] - ma, y = b[k + lag] - mb; sab += x * y; saa += x * x; sbb += y * y; }
    if (saa < 1e-12 || sbb < 1e-12) return 0;
    return sab / Math.sqrt(saa * sbb);
  }
  // node histories are cached per absolute time index; only new samples (or a moved lens) cost field evaluations
  const hIdx = [0, 1, 2, 3].map(() => new Int32Array(K_HIST).fill(NONE));
  const hVal = [0, 1, 2, 3].map(() => new Float32Array(K_HIST));
  // where each history was computed (far away at first, so the first pass fills it; NaN would never compare
  // as "moved"): a lens that moves gets its whole window recomputed at the new place, so a link's loss
  // answers a move at once instead of drifting over the 6 s window
  const hPos = new Float32Array(8).fill(-1e9);
  function computeHistories() {
    const base = Math.floor(simT / H_DT);
    for (let i = 0; i < 4; i++) {
      const L = lenses[i];
      if (Math.abs(L.x - hPos[i * 2]) > 0.2 || Math.abs(L.y - hPos[i * 2 + 1]) > 0.2) { hIdx[i].fill(NONE); hPos[i * 2] = L.x; hPos[i * 2 + 1] = L.y; }
    }
    for (let k = 0; k < K_HIST; k++) {
      const idx = base - (K_HIST - 1 - k), slot = ((idx % K_HIST) + K_HIST) % K_HIST;
      let timeSet = false;
      for (let i = 0; i < 4; i++) {
        if (hIdx[i][slot] !== idx) {
          if (!timeSet) { field.setTime(idx * H_DT); timeSet = true; }
          hVal[i][slot] = scalar(lenses[i]); hIdx[i][slot] = idx;
        }
        hist[i][k] = hVal[i][slot];
      }
    }
    field.setTime(simT);
    const nz = SHARP.noise[sharp - 1];
    for (let i = 0; i < 4; i++) {
      const h = hist[i];
      let m = 0, v = 0;
      for (let k = 0; k < K_HIST; k++) m += h[k];
      m /= K_HIST;
      for (let k = 0; k < K_HIST; k++) v += (h[k] - m) ** 2;
      const sd = Math.sqrt(v / K_HIST) + 1e-4;
      for (let k = 0; k < K_HIST; k++) h[k] = clamp01(h[k] + nz * sd * gauss((i + 1) * 104729 + (base - (K_HIST - 1 - k)) * 31));
    }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const r = pearson(hist[i], hist[j], LAG);
      Lt[i * 4 + j] = 1 - r * r;
    }
  }

  // ---- modalities --------------------------------------------------------
  function drawVision(ctx, L, r) {
    const n = visN, d = visImg.data;
    const x0 = L.x - r, y0 = L.y - r, step = (2 * r) / n;
    const nz = SHARP.noise[sharp - 1] * 0.11, tIdx = Math.floor(simT * 10);
    let s1 = 0, s2 = 0, cnt = 0;
    for (let gy = 0; gy < n; gy++) {
      const yy = y0 + (gy + 0.5) * step, ny = ((gy + 0.5) / n) * 2 - 1;
      for (let gx = 0; gx < n; gx++) {
        const nx = ((gx + 0.5) / n) * 2 - 1;
        let v = field.f(x0 + (gx + 0.5) * step, yy);
        if (nx * nx + ny * ny <= 1) { s1 += v; s2 += v * v; cnt++; }
        v = clamp01(v + nz * (hash01((gy * 131 + gx) * 7 + tIdx * 7919) - 0.5) * 2);
        const li = ((v * 255) | 0) * 3, o = (gy * n + gx) << 2;
        d[o] = LUT_VISION[li]; d[o + 1] = LUT_VISION[li + 1]; d[o + 2] = LUT_VISION[li + 2]; d[o + 3] = 255;
      }
    }
    visX.putImageData(visImg, 0, 0);
    ctx.imageSmoothingEnabled = sharp >= 4;
    ctx.drawImage(visC, x0, y0, 2 * r, 2 * r);
    ctx.imageSmoothingEnabled = true;
    if (cnt) { L.mu = s1 / cnt; L.sd = Math.sqrt(Math.max(0, s2 / cnt - L.mu * L.mu)); }
    // scan line + reticle
    const sy = y0 + ((simT * 0.38 + 0.2) % 1) * 2 * r;
    ctx.drawImage(scanSprite, x0, sy - 16, 2 * r, 18);
    ctx.strokeStyle = 'rgba(238,241,250,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(L.x - 9, L.y); ctx.lineTo(L.x - 3, L.y); ctx.moveTo(L.x + 3, L.y); ctx.lineTo(L.x + 9, L.y);
    ctx.moveTo(L.x, L.y - 9); ctx.lineTo(L.x, L.y - 3); ctx.moveTo(L.x, L.y + 3); ctx.lineTo(L.x, L.y + 9);
    ctx.stroke();
  }

  function drawSpectral(ctx, L, r) {
    const N = tranN, B = bins, BV = binsV, img = wfImg.data, B1 = B + 1;
    const x0 = L.x - R * 0.9, dx = (1.8 * R) / (N - 1);
    const nz = SHARP.noise[sharp - 1] * 0.06;
    const base = Math.floor(simT / WF_DT);
    const qm = (N - 1) / 2;
    let sqq = 0;
    for (let q = 0; q < N; q++) sqq += (q - qm) ** 2;
    let peak = 0, mean = 0, slope = 0;
    for (let row = 0; row < WF_ROWS; row++) {
      const last = row === WF_ROWS - 1;
      const idx = base - (WF_ROWS - 1 - row), slot = ((idx % WF_ROWS) + WF_ROWS) % WF_ROWS;
      if (!last && wfIdx[slot] === idx) {
        // cached row
        let rowMax = 0;
        for (let k = 1; k <= B; k++) { rowMag[k] = wfMag[slot * B1 + k]; if (rowMag[k] > rowMax) rowMax = rowMag[k]; }
        if (rowMax > peak) peak = rowMax;
        const gain = 1 / Math.max(rowMax, 0.4 * wfPeak, 0.004);
        for (let k = 1; k <= BV; k++) {
          const li = ((clamp01(rowMag[k] * gain) ** 1.4 * 255) | 0) * 3, p = (row * BV + (k - 1)) << 2;
          img[p] = LUT_WF[li]; img[p + 1] = LUT_WF[li + 1]; img[p + 2] = LUT_WF[li + 2]; img[p + 3] = 255;
        }
        continue;
      }
      field.setTime(last ? simT : idx * WF_DT);
      let m = 0;
      for (let q = 0; q < N; q++) {
        let v = field.f(x0 + q * dx, L.y);
        if (nz) v += nz * gauss(idx * 131 + q * 17 + 5);
        tran[q] = v; m += v;
      }
      m /= N;
      let sl = 0;
      for (let q = 0; q < N; q++) sl += (q - qm) * (tran[q] - m);
      sl /= sqq;
      let rowMax = 0;
      for (let k = 1; k <= B; k++) {
        let re = 0, im = 0;
        const o = k * N;
        for (let q = 0; q < N; q++) { const w = (tran[q] - m - sl * (q - qm)) * hann[q]; re += w * cosT[o + q]; im += w * sinT[o + q]; }
        const a = (Math.sqrt(re * re + im * im) * 4) / N;
        rowMag[k] = a;
        if (!last) wfMag[slot * B1 + k] = a;
        if (a > rowMax) rowMax = a;
      }
      if (!last) wfIdx[slot] = idx;
      if (rowMax > peak) peak = rowMax;
      const gain = 1 / Math.max(rowMax, 0.4 * wfPeak, 0.004);
      if (last) for (let k = 1; k <= B; k++) mag[k] = rowMag[k];
      for (let k = 1; k <= BV; k++) {
        const li = ((clamp01(rowMag[k] * gain) ** 1.4 * 255) | 0) * 3, p = (row * BV + (k - 1)) << 2;
        img[p] = LUT_WF[li]; img[p + 1] = LUT_WF[li + 1]; img[p + 2] = LUT_WF[li + 2]; img[p + 3] = 255;
      }
      if (last) { mean = m; slope = sl; }
    }
    field.setTime(simT);
    wfPeak = Math.max(peak, wfPeak * 0.97, 0.004);
    wfX.putImageData(wfImg, 0, 0);
    ctx.drawImage(wfC, L.x - r, L.y - r, 2 * r, 2 * r);
    // dominant frequency of the current transect, in cycles per lens diameter
    let kStar = 1, best = -1;
    for (let k = 1; k <= B; k++) if (mag[k] > best) { best = mag[k]; kStar = k; }
    L.kStar = kStar * (2 / 1.8);
    const kx = L.x - r + ((Math.min(kStar, BV) - 0.5) / BV) * 2 * r;
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = 'rgba(255,236,250,0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(kx, L.y - r); ctx.lineTo(kx, L.y + r); ctx.stroke();
    ctx.setLineDash([]);
    // waveform of the transect
    ctx.beginPath();
    for (let q = 0; q < N; q++) {
      const x = L.x + (x0 - L.x + q * dx) * (r / R), y = L.y - (tran[q] - mean - slope * (q - qm)) * r * 1.6;
      if (q) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.strokeStyle = 'rgba(140,107,255,0.45)'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = 'rgba(245,240,255,0.95)'; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = 'rgba(245,240,255,0.85)'; ctx.textAlign = 'center';
    ctx.fillText(`k* ${L.kStar.toFixed(1)}`, clamp(kx, L.x - r * 0.5, L.x + r * 0.5), L.y + r * 0.64);
  }

  function find(a) { while (gpar[a] !== a) { gpar[a] = gpar[gpar[a]]; a = gpar[a]; } return a; }
  function drawGraph(ctx, L, r) {
    const n = gN, rr = r * 0.88;
    const nz = SHARP.noise[sharp - 1] * 0.08, tIdx = Math.floor(simT * 8);
    ctx.drawImage(graphBg, L.x - r, L.y - r, 2 * r, 2 * r);
    let V = 0;
    for (let i = 0; i < n; i++) {
      const v = clamp01(field.f(L.x + gpts.x[i] * rr, L.y + gpts.y[i] * rr) + nz * gauss(i * 613 + tIdx * 37));
      gval[i] = v; gact[i] = v > G_THR ? 1 : 0; V += gact[i]; gpar[i] = i;
    }
    let E = 0;
    ctx.beginPath();
    for (let p = 0; p < gpairs.length; p += 2) {
      const a = gpairs[p], b = gpairs[p + 1];
      if (!gact[a] || !gact[b] || Math.abs(gval[a] - gval[b]) > 0.2) continue;
      ctx.moveTo(L.x + gpts.x[a] * rr, L.y + gpts.y[a] * rr);
      ctx.lineTo(L.x + gpts.x[b] * rr, L.y + gpts.y[b] * rr);
      E++;
      const ra = find(a), rb = find(b);
      if (ra !== rb) gpar[ra] = rb;
    }
    ctx.strokeStyle = 'rgba(255,79,216,0.6)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = 'rgba(160,150,190,0.45)';
    ctx.beginPath();
    for (let i = 0; i < n; i++) if (!gact[i]) { ctx.moveTo(L.x + gpts.x[i] * rr + 1.2, L.y + gpts.y[i] * rr); ctx.arc(L.x + gpts.x[i] * rr, L.y + gpts.y[i] * rr, 1.2, 0, TAU); }
    ctx.fill();
    let comps = 0;
    for (let i = 0; i < n; i++) {
      if (!gact[i]) continue;
      if (find(i) === i) comps++;
      const sz = 6 + 15 * clamp01((gval[i] - G_THR) / (1 - G_THR));
      ctx.drawImage(glow[2], L.x + gpts.x[i] * rr - sz / 2, L.y + gpts.y[i] * rr - sz / 2, sz, sz);
    }
    L.gV = V; L.gE = E; L.gC = comps;
  }

  let trFill = null, trFillKey = '';
  function drawTrace(ctx, L, r) {
    const n = trN, step = TRACE_T / (n - 1);
    const base = Math.floor(simT / step);
    const nz = SHARP.noise[sharp - 1] * 0.05;
    let timeMoved = false;
    for (let k = 0; k < n; k++) {
      const idx = base - (n - 1 - k), slot = ((idx % n) + n) % n, last = k === n - 1;
      if (!last && trIdx[slot] === idx) { trv[k] = trVal[slot]; continue; }
      field.setTime(last ? simT : idx * step); timeMoved = true;
      trv[k] = clamp01(spot(L.x, L.y) + nz * gauss(idx * 97 + 3));
      if (!last) { trIdx[slot] = idx; trVal[slot] = trv[k]; }
    }
    if (timeMoved) field.setTime(simT);
    const left = L.x - r, wid = 2 * r, top = L.y - r * 0.62, hgt = r * 1.24;
    const X = (k) => (k === n - 1 ? left + wid : left + wid - ((simT - (base - (n - 1 - k)) * step) / TRACE_T) * wid);
    const Y = (v) => top + hgt - v * hgt;
    ctx.fillStyle = 'rgba(6,10,4,0.9)'; ctx.fillRect(L.x - r, L.y - r, 2 * r, 2 * r);
    ctx.strokeStyle = 'rgba(195,255,74,0.12)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (const g of [0.25, 0.5, 0.75]) { ctx.moveTo(left, Y(g)); ctx.lineTo(left + wid, Y(g)); }
    for (let sec = Math.ceil(simT - TRACE_T); sec <= simT; sec++) {
      const x = left + wid - ((simT - sec) / TRACE_T) * wid;
      ctx.moveTo(x, top - 6); ctx.lineTo(x, top + hgt + 6);
    }
    ctx.stroke();
    const gk = `${Math.round(top)}|${Math.round(hgt)}`;
    if (gk !== trFillKey) {
      trFill = ctx.createLinearGradient(0, Math.round(top), 0, Math.round(top) + Math.round(hgt));
      trFill.addColorStop(0, 'rgba(195,255,74,0.3)'); trFill.addColorStop(1, 'rgba(195,255,74,0)');
      trFillKey = gk;
    }
    ctx.beginPath();
    ctx.moveTo(X(0), Y(trv[0]));
    for (let k = 1; k < n; k++) ctx.lineTo(X(k), Y(trv[k]));
    ctx.lineTo(left + wid, top + hgt); ctx.lineTo(X(0), top + hgt); ctx.closePath();
    ctx.fillStyle = trFill; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(X(0), Y(trv[0]));
    for (let k = 1; k < n; k++) ctx.lineTo(X(k), Y(trv[k]));
    ctx.strokeStyle = 'rgba(195,255,74,0.95)'; ctx.lineWidth = 1.6; ctx.stroke();
    const hx = left + wid - 4, hy = Y(trv[n - 1]);
    ctx.drawImage(glow[3], hx - 11, hy - 11, 22, 22);
    const back = Math.max(1, Math.round(1 / step));
    L.xNow = trv[n - 1];
    L.trend = (trv[n - 1] - trv[Math.max(0, n - 1 - back)]) / (back * step);
    ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = 'rgba(225,255,170,0.9)'; ctx.textAlign = 'center';
    ctx.fillText(`x(t) ${L.xNow.toFixed(2)}`, L.x, L.y + r * 0.82);
  }
  const MOD = [drawVision, drawSpectral, drawGraph, drawTrace];

  // ---- the hidden field: drifting stream particles, or the full reveal
  function drawParticles(ctx, dt) {
    const alpha = (0.5 - 0.42 * reveal) * intro.field;
    if (alpha < 0.01) return;
    if (reduced) {
      if (!flowCache) {
        flowCache = makeCanvas(Math.round(W * s.dpr), Math.round(H * s.dpr));
        const g = flowCache.getContext('2d');
        g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
        g.lineWidth = 1;
        for (let i = 0; i < NP; i++) {
          let x = px[i], y = py[i];
          g.beginPath(); g.moveTo(x, y);
          for (let st = 0; st < 14; st++) {
            const f0 = field.g(x, y), gx = field.g(x + 3, y) - f0, gy = field.g(x, y + 3) - f0;
            const m = Math.hypot(gx, gy) || 1;
            x += (-gy / m) * 3.4; y += (gx / m) * 3.4;
            g.lineTo(x, y);
          }
          g.strokeStyle = `rgba(150,170,255,${0.18 + 0.45 * field.g(px[i], py[i])})`;
          g.stroke();
        }
      }
      ctx.globalAlpha = alpha * 1.4;
      ctx.drawImage(flowCache, 0, 0, W, H);
      ctx.globalAlpha = 1;
      return;
    }
    if (playing) {
      // advance every particle one step along the iso-lines of D_f; every TDT s, record where it is
      hAcc += dt;
      const sample = hAcc >= TDT;
      if (sample) { hAcc %= TDT; hHead = (hHead + 1) % TK; }
      for (let i = 0; i < NP; i++) {
        pl[i] -= dt;
        // expired (or left the stage): it stands still while its tail drains into it, then respawns
        if (pl[i] < -TK * TDT) { spawn(i); continue; }
        if (pl[i] > 0) {
          const x = px[i], y = py[i];
          const f0 = field.g(x, y), gx = field.g(x + 3, y) - f0, gy = field.g(x, y + 3) - f0;
          const m = Math.hypot(gx, gy);
          let vx = 0, vy = 0;
          if (m > 1e-7) { vx = -gy / m; vy = gx / m; }
          const speed = 22 + 90 * f0;
          const nx = x + vx * speed * dt, ny = y + vy * speed * dt;
          if (nx < -4 || ny < -4 || nx > W + 4 || ny > H + 4) pl[i] = 0;
          else { px[i] = nx; py[i] = ny; pb[i] = f0 < 0.25 ? 0 : f0 < 0.45 ? 1 : f0 < 0.65 ? 2 : 3; }
        }
        // every sample tick writes every slot it owns (a stale slot would draw a stray line across the stage)
        if (sample && (pl[i] > 0 || hn[i])) {
          const o = i * TK + hHead;
          hx[o] = px[i]; hy[o] = py[i];
          if (pl[i] > 0 && hn[i] < TK) hn[i]++;
        }
      }
    }
    // stream lines, one stroke per brightness band and age bucket, every segment drawn once
    const a0 = Math.min(1, alpha * 1.5);
    ctx.lineWidth = 1;
    for (let b = 0; b < 4; b++) {
      for (let a = 0; a < 3; a++) {
        const k0 = AGE[a], k1 = AGE[a + 1];
        let any = false;
        ctx.beginPath();
        for (let i = 0; i < NP; i++) {
          const n = hn[i];
          if (pb[i] !== b || n <= k0 + 1) continue;
          const kEnd = n - 1 < k1 ? n - 1 : k1, base = i * TK;
          if (k0 < 0) ctx.moveTo(px[i], py[i]);
          else { const o = base + ((hHead - k0 + TK) % TK); ctx.moveTo(hx[o], hy[o]); }
          const st = a === 2 ? 2 : 1;
          for (let k = k0 + st; k <= kEnd; k += st) { const o = base + ((hHead - k + TK) % TK); ctx.lineTo(hx[o], hy[o]); }
          any = true;
        }
        if (!any) continue;
        ctx.strokeStyle = STREAM[b];
        ctx.globalAlpha = a0 * AGE_A[a];
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  let revTick = 0;
  function drawReveal(ctx) {
    if (reveal < 0.01) return;
    if (!reduced && (revTick++ & 1)) { ctx.globalAlpha = reveal * 0.92; ctx.drawImage(revC, 0, 0, revCols * revCell, revRows * revCell); ctx.globalAlpha = 1; return; }
    const d = revImg.data;
    for (let j = 0; j < revRows; j++) {
      const y = (j + 0.5) * revCell;
      for (let i = 0; i < revCols; i++) {
        const li = ((field.f((i + 0.5) * revCell, y) * 255) | 0) * 3, o = (j * revCols + i) << 2;
        d[o] = LUT_FIELD[li]; d[o + 1] = LUT_FIELD[li + 1]; d[o + 2] = LUT_FIELD[li + 2]; d[o + 3] = 255;
      }
    }
    revX.putImageData(revImg, 0, 0);
    ctx.globalAlpha = reveal * 0.92;
    ctx.drawImage(revC, 0, 0, revCols * revCell, revRows * revCell);
    ctx.globalAlpha = 1;
  }

  // ---- lenses, nodes and links (colours are fixed strings; alpha goes through globalAlpha)
  function drawLens(ctx, L, t) {
    const a = L.appear;
    if (a <= 0.01) return;
    const r = R * (0.55 + 0.45 * a) * (1 + 0.045 * L.hover - 0.035 * L.press);
    const wL = Math.min(1, hw.lens * fw[L.i]);
    // motion ghosts
    const speed = Math.hypot(L.vx, L.vy);
    ctx.strokeStyle = L.rgbF;
    if (speed > 90 && !reduced) {
      ctx.lineWidth = 1;
      for (let g = 1; g <= 2; g++) {
        ctx.globalAlpha = 0.18 / g;
        ctx.beginPath(); ctx.arc(L.x - L.vx * 0.03 * g, L.y - L.vy * 0.03 * g, r, 0, TAU); ctx.stroke();
      }
    }
    ctx.save();
    ctx.globalAlpha = Math.min(1, a * 1.3) * (0.3 + 0.7 * wL) * (1 - 0.42 * L.cover);
    ctx.beginPath(); ctx.arc(L.x, L.y, r, 0, TAU);
    ctx.fillStyle = '#05060d'; ctx.fill();
    ctx.clip();
    MOD[L.i](ctx, L, r);
    ctx.drawImage(vignette, L.x - r, L.y - r, 2 * r, 2 * r);
    ctx.restore();
    // bezel
    const al = Math.min(1, a * 1.2) * (0.25 + 0.75 * wL);
    ctx.strokeStyle = L.rgbF;
    ctx.lineWidth = 8; ctx.globalAlpha = (0.07 + 0.12 * L.hover + 0.18 * L.press) * al;
    ctx.beginPath(); ctx.arc(L.x, L.y, r + 2, 0, TAU); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.globalAlpha = 0.9 * al;
    ctx.beginPath(); ctx.arc(L.x, L.y, r, 0, TAU); ctx.stroke();
    ctx.lineWidth = 1; ctx.globalAlpha = 0.45 * al;
    ctx.beginPath();
    const rot = L.spin + t * 0.06 + L.i;
    for (let k = 0; k < 60; k++) {
      const an = rot + (k * TAU) / 60, ca = Math.cos(an), sa = Math.sin(an);
      const r2 = r + (k % 15 === 0 ? 13 : k % 5 === 0 ? 9 : 6.5);
      ctx.moveTo(L.x + ca * (r + 4), L.y + sa * (r + 4)); ctx.lineTo(L.x + ca * r2, L.y + sa * r2);
    }
    ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.globalAlpha = 0.16 * al;
    ctx.beginPath(); ctx.arc(L.x, L.y, r - 6, Math.PI * 1.08, Math.PI * 1.42); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function edgeW(i, j) {
    let w = 1;
    if (focusEdge >= 0) w = (i * 4 + j === focusEdge ? 1 : 0.12) * edgeAmt + (1 - edgeAmt);
    if (stackAmt > 0.002) {
      const pair = (i === STACK_A && j === STACK_B) || (i === STACK_B && j === STACK_A);
      w *= pair ? 1 + 0.3 * stackAmt : 1 - 0.55 * stackAmt;
    }
    return w;
  }
  // link gradients are cached per edge until its end points move (full-alpha stops)
  const linkGrad = new Array(16).fill(null);
  const linkKey = new Float32Array(64);
  function edgeGrad(ctx, e, A, B, x1, y1, x2, y2) {
    const o = e * 4;
    if (!linkGrad[e] || Math.abs(linkKey[o] - x1) > 0.5 || Math.abs(linkKey[o + 1] - y1) > 0.5 || Math.abs(linkKey[o + 2] - x2) > 0.5 || Math.abs(linkKey[o + 3] - y2) > 0.5) {
      const g = ctx.createLinearGradient(x1, y1, x2, y2);
      g.addColorStop(0, A.rgbF); g.addColorStop(1, B.rgbF);
      linkGrad[e] = g; linkKey[o] = x1; linkKey[o + 1] = y1; linkKey[o + 2] = x2; linkKey[o + 3] = y2;
    }
    return linkGrad[e];
  }
  let callA = 0, callE = -1, callG = null, callGk = '', callX = 0, callY = 0, callPE = -1, kGlide = 1;
  // does a label box (centre x, y; size tw × th) cover a data node or its two-line reading?
  function callHits(x, y, tw, th) {
    for (const L of lenses) {
      if (L.nodeOn < 0.5) continue;
      if (Math.abs(x - L.nx) < tw / 2 + 9 && Math.abs(y - L.ny) < th / 2 + 9) return true;
      const ca = Math.cos(L.ang), sa = Math.sin(L.ang), side = ca >= 0 ? 1 : -1;
      if (Math.abs(x - (L.nx - sa * 24 * side)) < tw / 2 + 19 && Math.abs(y - (L.ny + ca * 24 * side)) < th / 2 + 13) return true;
    }
    return false;
  }
  const CALL_DY = [0];
  for (let k = 1; k <= 11; k++) CALL_DY.push(-9 * k, 9 * k);
  function drawLinks(ctx) {
    const p = intro.link;
    if (p <= 0.01) return;
    let bestE = -1, bestL = 0.45;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        if (i === j) continue;
        const A = lenses[i], B = lenses[j];
        if (A.nodeOn < 0.05 || B.nodeOn < 0.05) continue;
        const e = i * 4 + j;
        const sgt = 1 - Ld[e];
        const w = hw.inter * Math.min(fw[i], fw[j]) * edgeW(i, j);
        const x1 = A.nx, y1 = A.ny, x2 = B.nx, y2 = B.ny;
        const dx = x2 - x1, dy = y2 - y1;
        const cx = (x1 + x2) / 2 - dy * 0.17, cy = (y1 + y2) / 2 + dx * 0.17;
        const pr = clamp(p * 1.6 - e * 0.03, 0, 1);
        if (pr <= 0) continue;
        const ur = 1 - pr;
        const ex = ur * ur * x1 + 2 * ur * pr * cx + pr * pr * x2, ey = ur * ur * y1 + 2 * ur * pr * cy + pr * pr * y2;
        const qx = x1 + (cx - x1) * pr, qy = y1 + (cy - y1) * pr;
        const al = Math.min(1, (0.07 + 0.75 * sgt) * w);
        ctx.globalAlpha = al;
        ctx.strokeStyle = edgeGrad(ctx, e, A, B, x1, y1, x2, y2); ctx.lineWidth = 0.6 + 2.5 * sgt * Math.min(1.3, w);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(qx, qy, ex, ey); ctx.stroke();
        mid[e * 2] = 0.25 * x1 + 0.5 * cx + 0.25 * x2; mid[e * 2 + 1] = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
        if (pr < 1) continue;
        if (w > 0.5 && Ld[e] < bestL) { bestL = Ld[e]; bestE = e; }
        // arrow head at t = 0.8
        const ax = 0.04 * x1 + 0.32 * cx + 0.64 * x2, ay = 0.04 * y1 + 0.32 * cy + 0.64 * y2;
        const an = Math.atan2(0.4 * (cy - y1) + 1.6 * (y2 - cy), 0.4 * (cx - x1) + 1.6 * (x2 - cx)), hs = 4 + 3 * sgt;
        ctx.strokeStyle = B.rgbF; ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(ax - hs * Math.cos(an - 0.5), ay - hs * Math.sin(an - 0.5)); ctx.lineTo(ax, ay);
        ctx.lineTo(ax - hs * Math.cos(an + 0.5), ay - hs * Math.sin(an + 0.5));
        ctx.stroke();
        // data pulses travelling along the interlink
        if (sgt < 0.04 || al < 0.05) continue;
        const spd = 0.14 + 0.5 * sgt, ph = hash01(e * 71), sz = 7 + 13 * sgt;
        ctx.globalAlpha = Math.min(1, (0.25 + 0.75 * sgt) * w);
        for (let k = 0; k < 2; k++) {
          const u = (simT * spd + ph + k * 0.5) % 1, v = 1 - u;
          const qx2 = v * v * x1 + 2 * v * u * cx + u * u * x2, qy2 = v * v * y1 + 2 * v * u * cy + u * u * y2;
          ctx.drawImage(u < 0.5 ? glow[i] : glow[j], qx2 - sz / 2, qy2 - sz / 2, sz, sz);
        }
      }
    }
    ctx.globalAlpha = 1;
    // the strongest interlink carries its loss on the canvas; while D4 sits on D1, their pair takes the label
    if (stackOn && intro.link > 0.9) {
      const e1 = STACK_A * 4 + STACK_B, e2 = STACK_B * 4 + STACK_A;
      bestE = Ld[e1] <= Ld[e2] ? e1 : e2;
    }
    if (bestE !== callE) { callE = bestE; callA = reduced ? 1 : 0; }
    if (callE < 0 || focusEdge >= 0) return;
    callA = Math.min(1, callA + 0.06);
    const A = lenses[callE >> 2], B = lenses[callE & 3];
    const txt = `${A.id}→${B.id}  L ${Ld[callE].toFixed(2)}`;
    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
    const tw = Math.round(ctx.measureText(txt).width + 18), th = 22;
    // at the link's midpoint, or the nearest place above / below (then beside) it that keeps every data
    // node and its reading clear; the label glides there instead of jumping
    const mx = mid[callE * 2], my = mid[callE * 2 + 1] - 16;
    let px = clamp(mx, tw / 2 + 8, W - tw / 2 - 8), py = clamp(my, th + 30, H - th - 50);
    search: for (const dx of [0, -(tw / 2 + 26), tw / 2 + 26]) {
      for (const dy of CALL_DY) {
        const x = clamp(mx + dx, tw / 2 + 8, W - tw / 2 - 8), y = clamp(my + dy, th + 30, H - th - 50);
        if (!callHits(x, y, tw, th)) { px = x; py = y; break search; }
      }
    }
    if (callE !== callPE) { callX = px; callY = py; callPE = callE; }
    callX += (px - callX) * kGlide; callY += (py - callY) * kGlide;
    const bx = callX, by = callY;
    const sc = 0.85 + 0.15 * easeOut3(callA);
    const gk = `${callE}|${tw}`;
    if (gk !== callGk) {
      callG = ctx.createLinearGradient(-tw / 2, 0, tw / 2, 0);
      callG.addColorStop(0, A.rgbF); callG.addColorStop(1, B.rgbF);
      callGk = gk;
    }
    ctx.save();
    ctx.translate(bx, by); ctx.scale(sc, sc);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-tw / 2, -th / 2, tw, th, th / 2); else ctx.rect(-tw / 2, -th / 2, tw, th);
    ctx.globalAlpha = callA;
    ctx.fillStyle = 'rgba(4,5,10,0.86)'; ctx.fill();
    ctx.globalAlpha = callA * 0.95;
    ctx.strokeStyle = callG; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.globalAlpha = callA;
    ctx.fillStyle = '#eef1fa'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, 0, 0.5);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

  const DASH_TETHER = [3, 5], NO_DASH = [];
  function drawNodes(ctx, t, dt) {
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    for (const L of lenses) {
      const on = L.nodeOn;
      if (on <= 0.01) continue;
      const i = L.i;
      const wN = Math.min(1.25, hw.node * fw[i]);
      const nx = L.nx, ny = L.ny;
      const ca = Math.cos(L.ang), sa = Math.sin(L.ang);
      const rimX = L.x + ca * R * L.appear, rimY = L.y + sa * R * L.appear;
      // tether: observation flowing out of the lens into its data node
      ctx.setLineDash(DASH_TETHER); ctx.lineDashOffset = -simT * 24;
      ctx.strokeStyle = L.rgbF; ctx.lineWidth = 1.2; ctx.globalAlpha = Math.min(1, 0.6 * on * wN);
      ctx.beginPath(); ctx.moveTo(rimX, rimY); ctx.lineTo(nx, ny); ctx.stroke();
      ctx.setLineDash(NO_DASH);
      for (let k = 0; k < 2; k++) {
        const u = (simT * 0.9 + k * 0.5 + i * 0.13) % 1;
        const ex = rimX + (nx - rimX) * u, ey = rimY + (ny - rimY) * u;
        ctx.globalAlpha = Math.min(1, on * wN * (1 - u));
        ctx.drawImage(glow[i], ex - 5, ey - 5, 10, 10);
      }
      // halo
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + i * 1.7);
      const hs = (38 + 16 * pulse) * on * (0.8 + 0.2 * wN);
      ctx.globalAlpha = Math.min(1, 0.7 * wN);
      ctx.drawImage(glow[i], nx - hs / 2, ny - hs / 2, hs, hs);
      // intralink: the node's self-loop (amber), turning faster as it predicts itself better
      const sI = 1 - Ld[i * 5];
      const wI = Math.min(1.3, hw.intra * fw[i]);
      if (!reduced) L.intraRot += dt * (0.5 + 2.6 * sI);
      const ir = 14 * on, a0 = L.intraRot, a1 = a0 + TAU * 0.74;
      ctx.strokeStyle = '#ffb547'; ctx.lineWidth = 1.2 + 1.2 * sI; ctx.globalAlpha = Math.min(1, (0.25 + 0.6 * sI) * on * wI);
      ctx.beginPath(); ctx.arc(nx, ny, ir, a0, a1); ctx.stroke();
      const tx = nx + Math.cos(a1) * ir, ty = ny + Math.sin(a1) * ir, tg = a1 + Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(tx - 5 * Math.cos(tg - 0.55), ty - 5 * Math.sin(tg - 0.55)); ctx.lineTo(tx, ty);
      ctx.lineTo(tx - 5 * Math.cos(tg + 0.55), ty - 5 * Math.sin(tg + 0.55));
      ctx.stroke();
      // core
      ctx.globalAlpha = 1;
      ctx.fillStyle = L.rgbF;
      ctx.beginPath(); ctx.arc(nx, ny, 6.2 * on, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(nx, ny, 2.6 * on, 0, TAU); ctx.fill();
      // label: id + live reading, set to the side of the node
      const side = ca >= 0 ? 1 : -1;
      const lx = nx + -sa * 24 * side, ly = ny + ca * 24 * side;
      ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = L.rgbF; ctx.globalAlpha = Math.min(1, on * (0.4 + 0.6 * wN));
      ctx.fillText(L.id, lx, ly - 6);
      ctx.font = '500 10.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = '#eef1fa'; ctx.globalAlpha = Math.min(0.85, on * (0.3 + 0.55 * wN));
      ctx.fillText(hist[i][K_HIST - 1].toFixed(3), lx, ly + 7);
    }
    ctx.globalAlpha = 1;
    ctx.textBaseline = 'alphabetic';
  }

  // ---- frame
  function syncButton(L) {
    if (!L.btn) return;
    const sc = 0.55 + 0.45 * L.appear;
    const tf = `translate3d(${(L.x - R).toFixed(1)}px,${(L.y - R).toFixed(1)}px,0) scale(${sc.toFixed(3)})`;
    if (tf !== L.lastTf) { L.btn.style.transform = tf; L.lastTf = tf; }
    const op = Math.min(1, L.appear * 1.5).toFixed(2);
    if (op !== L.lastOp) { L.btn.style.opacity = op; L.lastOp = op; }
  }
  function frame(ctx, t, dt) {
    if (!introStarted && s?.visible) { visibleFor += dt; if (visibleFor > 2.5) playIntro(); }
    if (playing) simT += dt;
    field.setTime(simT);
    const kd = reduced ? 1 : 1 - Math.exp(-dt * 16);
    const kh = reduced ? 1 : 1 - Math.exp(-dt * 10);
    kGlide = reduced ? 1 : 1 - Math.exp(-dt * 9);
    const ka = reduced ? 1 : 1 - Math.exp(-dt * 6);
    const cx = W * 0.5, cy = H * 0.5;
    for (const L of lenses) {
      const ox = L.x, oy = L.y;
      L.x += (L.tx - L.x) * kd; L.y += (L.ty - L.y) * kd;
      L.vx = dt > 0 ? (L.x - ox) / dt : 0; L.vy = dt > 0 ? (L.y - oy) / dt : 0;
      L.spin += Math.hypot(L.x - ox, L.y - oy) * 0.004;
      L.hover += (L.hoverT - L.hover) * kh;
      L.press += ((L.drag ? 1 : 0) - L.press) * kh;
      const dxc = cx - L.x, dyc = cy - L.y;
      const target = (Math.abs(dxc) + Math.abs(dyc) < 4 ? -Math.PI / 2 : Math.atan2(dyc, dxc)) + NODE_SPREAD[L.i];
      if (!L.angSet) { L.ang = target; L.angSet = true; }
      const da = ((((target - L.ang) % TAU) + TAU * 1.5) % TAU) - Math.PI;
      L.ang += da * ka;
      const rr = (R * (1 + 0.045 * L.hover) + (W < 640 ? 22 : 30)) * (0.6 + 0.4 * L.nodeOn);
      L.tnx = L.x + Math.cos(L.ang) * rr;
      L.tny = L.y + Math.sin(L.ang) * rr;
    }
    // keep data nodes (and their labels) apart when lenses crowd together
    for (let it = 0; it < 3; it++) {
      for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
        const A = lenses[a], B = lenses[b];
        let dx = B.tnx - A.tnx, dy = B.tny - A.tny, d = Math.hypot(dx, dy);
        if (d >= 58) continue;
        if (d < 1e-3) { dx = 1; dy = 0.3; d = 1.04; }
        const push = (58 - d) / (2 * d);
        A.tnx -= dx * push; A.tny -= dy * push; B.tnx += dx * push; B.tny += dy * push;
      }
    }
    for (const L of lenses) {
      const tx = clamp(L.tnx, 18, W - 18), ty = clamp(L.tny, 18, H - 18);
      if (!L.nodeSet) { L.nx = tx; L.ny = ty; L.nodeSet = true; }
      L.nx += (tx - L.nx) * kd; L.ny += (ty - L.ny) * kd;
      // lift the tag of a lens that another lens covers; a lens lying on another turns see-through
      let below = 0, over = 0;
      const k1 = order.indexOf(L.i);
      for (let k2 = 0; k2 < 4; k2++) {
        if (k2 === k1) continue;
        const O = lenses[order[k2]], d = Math.hypot(O.x - L.x, O.y - L.y);
        if (k2 > k1 && d < R * 0.8) below++;
        if (k2 < k1) over = Math.max(over, clamp01(1.25 - d / R));
      }
      L.cover += (over - L.cover) * kh;
      if (L.btn && below !== L.tagShift) { L.btn.style.setProperty('--tag-dy', `${below * 30}px`); L.tagShift = below; }
      syncButton(L);
    }
    // highlight weights
    const hl = hlHover || hlLock;
    for (const key of ['lens', 'node', 'inter', 'intra']) {
      const target = !hl ? 1 : key === hl ? 1.3 : 0.16;
      hw[key] += (target - hw[key]) * kh;
    }
    for (let i = 0; i < 4; i++) fw[i] += ((focusNode < 0 ? 1 : i === focusNode ? 1.2 : 0.22) - fw[i]) * kh;
    edgeAmt += ((focusEdge < 0 ? 0 : 1) - edgeAmt) * kh;
    stackAmt += ((stackOn ? 1 : 0) - stackAmt) * kh;
    // reveal
    reveal += ((revealOn ? 1 : 0) - reveal) * (reduced ? 1 : 1 - Math.exp(-dt * 7));
    // node histories and link losses
    histTimer -= dt;
    if (histDirty || histTimer <= 0) { computeHistories(); histTimer = 0.12; histDirty = false; }
    const kl = reduced ? 1 : 1 - Math.exp(-dt * 4);
    for (let e = 0; e < 16; e++) Ld[e] += (Lt[e] - Ld[e]) * kl;

    ctx.clearRect(0, 0, W, H);
    drawReveal(ctx);
    drawParticles(ctx, dt);
    for (const idx of order) drawLens(ctx, lenses[idx], t);
    drawLinks(ctx);
    drawNodes(ctx, t, dt);

    uiTimer -= dt;
    if (reduced || uiTimer <= 0) { updateUI(); uiTimer = 0.125; }
  }

  // ---- DOM read-outs
  const $v = (k) => $(`[data-v="${k}"]`, root);
  const out = { t: $v('t'), lbar: $v('lbar'), best: $v('best'), sense: $v('sense'), live: $v('live') };
  const setText = (node, str) => { if (node && node.__t !== str) { node.textContent = str; node.__t = str; } };
  const cards = $$('.vcard[data-card]', root).map((el) => ({
    el, val: $('[data-k="val"]', el), meta: $('[data-k="meta"]', el), line: $('.vcard__line', el), area: $('.vcard__area', el),
  }));
  const mat = $('.vmat', root);
  // the partial carries the 16 cells (the card keeps its height when this module starts); built here if missing
  const cells = mat ? $$('.vmat__c[data-e]', mat).sort((a, b) => +a.dataset.e - +b.dataset.e) : [];
  if (mat && cells.length !== 16) {
    cells.forEach((c) => c.remove()); cells.length = 0;
    $$('.vmat__h', mat).slice(5).forEach((h) => h.remove());
    for (let i = 0; i < 4; i++) {
      const head = document.createElement('span');
      head.className = 'vmat__h'; head.setAttribute('aria-hidden', 'true'); head.textContent = `D${i + 1}`;
      mat.append(head);
      for (let j = 0; j < 4; j++) {
        const cell = document.createElement('span');
        cell.className = i === j ? 'vmat__c is-diag' : 'vmat__c';
        cell.dataset.e = String(i * 4 + j);
        cell.textContent = '–';
        mat.append(cell);
        cells.push(cell);
      }
    }
  }
  function spark(h) {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < K_HIST; k++) { if (h[k] < lo) lo = h[k]; if (h[k] > hi) hi = h[k]; }
    const span = Math.max(1e-4, hi - lo);
    let d = '';
    for (let k = 0; k < K_HIST; k++) {
      const x = ((k / (K_HIST - 1)) * 120).toFixed(1), y = (31 - ((h[k] - lo) / span) * 28).toFixed(1);
      d += `${k ? 'L' : 'M'}${x} ${y}`;
    }
    return d;
  }
  function updateUI() {
    setText(out.t, `${simT.toFixed(1)} s`);
    let sum = 0, best = 0, bestL = 2;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      if (i === j) continue;
      const e = i * 4 + j;
      sum += Ld[e];
      if (Ld[e] < bestL) { bestL = Ld[e]; best = e; }
    }
    setText(out.lbar, (sum / 12).toFixed(2));
    setText(out.best, `D${(best >> 2) + 1}→D${(best & 3) + 1}`);
    setText(out.sense, !playing && !reduced ? '· paused' : revealOn ? '· revealed' : '· sensing');
    cards.forEach((c, i) => {
      const L = lenses[i], h = hist[i];
      setText(c.val, h[K_HIST - 1].toFixed(3));
      let meta = '';
      if (i === 0) meta = `σ ${L.sd.toFixed(3)} · ${visN}×${visN} px`;
      else if (i === 1) meta = `k* ≈ ${L.kStar.toFixed(1)} cycles / lens · ${tranN} samples`;
      else if (i === 2) meta = `|V| ${L.gV} · |E| ${L.gE} · ${L.gC} cluster${L.gC === 1 ? '' : 's'} of N ${gN}`;
      else meta = `trend ${L.trend >= 0 ? '↗ +' : '↘ −'}${Math.abs(L.trend).toFixed(3)}/s · ${trN} samples / 6 s`;
      setText(c.meta, meta);
      const d = spark(h);
      if (c.line && c.line.__d !== d) { c.line.setAttribute('d', d); c.area?.setAttribute('d', `${d}L120 34L0 34Z`); c.line.__d = d; }
    });
    cells.forEach((cell) => {
      const e = +cell.dataset.e;
      setText(cell, Ld[e].toFixed(2));
      const sv = (1 - Ld[e]).toFixed(2);
      if (cell.__s !== sv) { cell.style.setProperty('--s', sv); cell.__s = sv; }
    });
  }

  // ---- interaction ---------------------------------------------------------
  const kick = () => { if (s && (reduced || !s.running)) s.invalidate(); };
  const touch = () => { if (!touched) { touched = true; root.classList.add('is-touched'); } };
  const raise = (L) => { const k = order.indexOf(L.i); if (k >= 0) { order.splice(k, 1); order.push(L.i); } };
  // a zig-zag for narrow or portrait stages, a wide arc for landscape ones
  const home = (i) => (W < 640 || W < H * 1.15 ? HOME_NARROW : HOME_WIDE)[i];
  function moveTo(L, x, y) {
    L.atHome = false;
    L.tx = clamp(x, R * 0.5, W - R * 0.5);
    L.ty = clamp(y, R * 0.5, H - R * 0.5);
    L.u = L.tx / W; L.v = L.ty / H;
    if (reduced) histDirty = true;
    kick();
  }
  let rect = null;
  let liveTimer = 0, hintTimer = 0;
  const announce = (L) => {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => setText(out.live, `${L.id} ${L.name} lens at ${Math.round(L.u * 100)}% across and ${Math.round(L.v * 100)}% down.`), 250);
  };
  // Touch: a press on a lens becomes a drag only after a short hold or a clearly horizontal move,
  // so a vertical swipe that starts on a lens still scrolls the page (the lenses are touch-action: pan-y).
  const HOLD_MS = 180, SLOP = 8;
  let pend = null;
  const cancelPend = () => {
    if (!pend) return;
    clearTimeout(pend.timer);
    if (!pend.L.drag) pend.L.hoverT = 0;
    pend = null;
    kick();
  };
  function startDrag(L, id, cx, cy) {
    const b = L.btn;
    if (pend && pend.L === L) { clearTimeout(pend.timer); pend = null; }
    try { b.setPointerCapture(id); } catch { /* capture is optional */ }
    rect = canvas.getBoundingClientRect();
    L.drag = true; L.pid = id;
    L.offX = cx - rect.left - L.tx; L.offY = cy - rect.top - L.ty;
    b.classList.add('is-drag');
    if (L.i === STACK_A || L.i === STACK_B) setStack(false, true);
    touch(); raise(L); tip.hide();
    b.focus({ preventScroll: true });
    kick();
  }
  lenses.forEach((L) => {
    const b = L.btn;
    if (!b) return;
    b.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.pointerType === 'touch') {
        cancelPend();
        const id = e.pointerId, x = e.clientX, y = e.clientY;
        pend = { L, id, x, y, t: performance.now(), timer: setTimeout(() => { if (pend && pend.L === L && !L.drag) startDrag(L, id, x, y); }, HOLD_MS) };
        L.hoverT = 1; kick();
        return;
      }
      e.preventDefault();
      startDrag(L, e.pointerId, e.clientX, e.clientY);
    });
    b.addEventListener('pointermove', (e) => {
      if (pend && pend.L === L && e.pointerId === pend.id && !L.drag) {
        const dx = e.clientX - pend.x, dy = e.clientY - pend.y;
        if (Math.abs(dx) > SLOP && Math.abs(dx) > Math.abs(dy) * 1.3) startDrag(L, pend.id, pend.x, pend.y);
        else { if (Math.abs(dy) > SLOP) cancelPend(); return; }
      }
      if (!L.drag || e.pointerId !== L.pid || !rect) return;
      moveTo(L, e.clientX - rect.left - L.offX, e.clientY - rect.top - L.offY);
    });
    // once a touch drag has started, the page must not scroll under it
    b.addEventListener('touchmove', (e) => { if (L.drag && e.cancelable) e.preventDefault(); }, { passive: false });
    const end = (e) => {
      if (pend && pend.L === L) {
        // a quick tap: say how to pick the lens up
        if (e?.type === 'pointerup' && performance.now() - pend.t < HOLD_MS) {
          const r = b.getBoundingClientRect();
          tip.show(r.left + r.width / 2, r.top + 8, `<b>${L.id} · ${L.name} lens</b><br>hold it a moment, then drag`, 'top');
          clearTimeout(hintTimer);
          hintTimer = setTimeout(() => tip.hide(), 1800);
        }
        cancelPend();
      }
      if (!L.drag) return;
      L.drag = false; L.pid = -1;
      b.classList.remove('is-drag');
      histDirty = true;
      kick();
    };
    b.addEventListener('pointerup', end);
    b.addEventListener('pointercancel', end);
    b.addEventListener('lostpointercapture', end);
    b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') { L.hoverT = 1; kick(); } });
    b.addEventListener('pointerleave', () => { if (!L.drag) { L.hoverT = 0; kick(); } });
    b.addEventListener('focus', () => { L.hoverT = 1; kick(); });
    b.addEventListener('blur', () => { L.hoverT = 0; kick(); });
    b.addEventListener('keydown', (e) => {
      const st = (e.shiftKey ? 0.07 : 0.025) * Math.min(W, H);
      let dx = 0, dy = 0;
      if (e.key === 'ArrowLeft') dx = -st;
      else if (e.key === 'ArrowRight') dx = st;
      else if (e.key === 'ArrowUp') dy = -st;
      else if (e.key === 'ArrowDown') dy = st;
      else return;
      e.preventDefault();
      if (L.i === STACK_A || L.i === STACK_B) setStack(false, true);
      touch(); raise(L);
      moveTo(L, L.tx + dx, L.ty + dy);
      histDirty = true;
      announce(L);
    });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  // "Stack D4 on D1": the trace lens glides onto the vision lens, so both read (almost) the same patch;
  // the top lens turns see-through, and their pair of interlinks is emphasised on the stage and in the
  // matrix. A second press glides D4 back to where it was; a hand on either lens, or a reset, takes over.
  const stackBtn = $('.vlab__stack', root);
  let stackHome = null, stackTw = null;
  const stopGlide = () => { stackTw?.kill(); stackTw = null; };
  function glide(L, x, y, done) {
    stopGlide();
    if (!gsap || reduced) { moveTo(L, x, y); histDirty = true; done?.(); return; }
    const o = { x: L.tx, y: L.ty };
    stackTw = gsap.to(o, { x, y, duration: 1.1, ease: 'power3.inOut', onUpdate: () => moveTo(L, o.x, o.y), onComplete: () => { stackTw = null; histDirty = true; done?.(); } });
  }
  function setStack(on, silent = false) {
    if (silent) { stopGlide(); stackHome = null; } // also stops a glide back home that is still running
    if (on === stackOn) { kick(); return; }
    stackOn = on;
    stackBtn?.setAttribute('aria-pressed', String(on));
    cells.forEach((c) => { const e = +c.dataset.e; c.classList.toggle('is-pair', on && (e === STACK_A * 4 + STACK_B || e === STACK_B * 4 + STACK_A)); });
    if (silent) { kick(); return; }
    const A = lenses[STACK_A], B = lenses[STACK_B];
    touch();
    if (on) {
      if (!stackHome) stackHome = [B.tx / W, B.ty / H]; // pressed again during the glide back: keep the first place
      raise(B);
      glide(B, A.tx + R * STACK_OFF[0], A.ty + R * STACK_OFF[1]);
      setText(out.live, `${B.id} ${B.name} lens stacked on ${A.id} ${A.name} lens: both now read the same patch of the field.`);
    } else {
      const [u, v] = stackHome || home(STACK_B);
      glide(B, u * W, v * H, () => { stackHome = null; });
      setText(out.live, `${B.id} ${B.name} lens back in place.`);
    }
    kick();
  }
  stackBtn?.addEventListener('click', () => setStack(!stackOn));

  // hold (or tap to latch) to reveal D_f
  const revealBtn = $('.vlab__reveal', root);
  let revealHeld = false, revealLatched = false, revealAt = 0;
  const setReveal = (on) => { revealOn = on; revealBtn?.setAttribute('aria-pressed', String(on)); kick(); };
  const revealDown = () => {
    if (revealHeld) return;
    touch();
    if (revealLatched) { revealLatched = false; setReveal(false); return; }
    revealHeld = true; revealAt = performance.now(); setReveal(true);
  };
  const revealUp = (cancel = false) => {
    if (!revealHeld) return;
    revealHeld = false;
    if (!cancel && performance.now() - revealAt < 260) revealLatched = true;
    else setReveal(false);
  };
  if (revealBtn) {
    revealBtn.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; e.preventDefault(); revealDown(); });
    revealBtn.addEventListener('pointerup', () => revealUp(false));
    revealBtn.addEventListener('pointerleave', () => revealUp(true));
    revealBtn.addEventListener('pointercancel', () => revealUp(true));
    revealBtn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); revealDown(); } });
    revealBtn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); revealUp(false); } });
    revealBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  const pauseBtn = $('.vlab__pause', root);
  if (pauseBtn) {
    if (reduced) pauseBtn.textContent = 'Step time';
    pauseBtn.addEventListener('click', () => {
      touch();
      if (reduced) { simT += 0.75; histDirty = true; flowCache = null; kick(); return; }
      playing = !playing;
      pauseBtn.setAttribute('aria-pressed', String(!playing));
      pauseBtn.textContent = playing ? 'Pause' : 'Play';
    });
  }
  $('.vlab__reset', root)?.addEventListener('click', () => {
    touch();
    setStack(false, true);
    lenses.forEach((L) => { const [u, v] = home(L.i); moveTo(L, u * W, v * H); });
    histDirty = true;
  });
  const range = $('.vlab__sharp input', root);
  if (range) bindRange(range, $('.vlab__sharp output', root), (v) => { sharp = clamp(Math.round(v), 1, 5); rebuild(); histDirty = true; kick(); }, (v) => `${v} / 5`);
  const chips = $$('.vlab__legend [data-hl]', root);
  chips.forEach((chip) => {
    const key = chip.dataset.hl;
    chip.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { hlHover = key; kick(); } });
    chip.addEventListener('pointerleave', () => { hlHover = null; kick(); });
    chip.addEventListener('focus', () => { hlHover = key; kick(); });
    chip.addEventListener('blur', () => { hlHover = null; kick(); });
    chip.addEventListener('click', () => {
      hlLock = hlLock === key ? null : key;
      chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.hl === hlLock)));
      kick();
    });
  });
  cards.forEach((c, i) => {
    c.el.addEventListener('pointerenter', () => { focusNode = i; c.el.classList.add('is-focus'); kick(); });
    c.el.addEventListener('pointerleave', () => { focusNode = -1; c.el.classList.remove('is-focus'); kick(); });
  });
  cells.forEach((cell) => {
    const e = +cell.dataset.e, i = e >> 2, j = e & 3;
    cell.addEventListener('pointerenter', () => {
      focusEdge = i === j ? -1 : e;
      if (i === j) focusNode = i;
      const r = cell.getBoundingClientRect();
      const kind = i === j ? `intralink of D${i + 1}` : `interlink D${i + 1} → D${j + 1}`;
      tip.show(r.left + r.width / 2, r.top, `<b>${kind}</b><br>loss L = ${Ld[e].toFixed(3)} · ρ² = ${(1 - Ld[e]).toFixed(3)}`);
      kick();
    });
    cell.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') clearCell(); });
  });
  function clearCell() { if (focusEdge < 0 && focusNode < 0) return; focusEdge = -1; focusNode = -1; tip.hide(); kick(); }
  const onDocDown = (ev) => { if (ev.pointerType === 'touch' && !ev.target.closest?.('.vmat__c')) clearCell(); };
  document.addEventListener('pointerdown', onDocDown, { passive: true });

  // canvas hover: data nodes and interlinks
  function onPointer(type, p, e) {
    const tap = e?.pointerType === 'touch';
    if (type === 'leave' && tap) return;
    if (type === 'leave' || lenses.some((L) => L.drag)) { tip.hide(); return; }
    if (!e || !(type === 'move' || (type === 'down' && tap))) return;
    let hit = null, bd = (tap ? 26 : 18) ** 2;
    for (const L of lenses) {
      const d = (L.nx - p.x) ** 2 + (L.ny - p.y) ** 2;
      if (d < bd) { bd = d; hit = { node: L }; }
    }
    if (!hit && intro.link > 0.9) {
      bd = 14 * 14;
      for (let e2 = 0; e2 < 16; e2++) {
        if ((e2 >> 2) === (e2 & 3)) continue;
        const d = (mid[e2 * 2] - p.x) ** 2 + (mid[e2 * 2 + 1] - p.y) ** 2;
        if (d < bd) { bd = d; hit = { edge: e2 }; }
      }
    }
    if (!hit) { tip.hide(); return; }
    if (hit.node) {
      const L = hit.node;
      tip.show(e.clientX, e.clientY, `<b>${L.id} · ${L.name} lens</b><br>data node reading ${hist[L.i][K_HIST - 1].toFixed(3)}<br>intralink loss ${Ld[L.i * 5].toFixed(3)}`);
    } else {
      const ed = hit.edge;
      tip.show(e.clientX, e.clientY, `<b>Interlink D${(ed >> 2) + 1} → D${(ed & 3) + 1}</b><br>loss ${Ld[ed].toFixed(3)} · ρ² ${(1 - Ld[ed]).toFixed(3)}`);
    }
  }

  // ---- stage
  // a lens at its home keeps its tag (18 px under the lens, about 23 px tall) above the HUD bar over the stage's foot;
  // the bar rewraps as its values fill in (a narrow phone), and the lenses still at home follow it
  const hudEl = stageEl && $('.vlab__hud', stageEl);
  const homeMaxV = () => Math.max(R * 0.5, Math.min(H - R * 0.5, (hudEl ? hudEl.offsetTop : H) - R - 46)) / H;
  const hudRO = hudEl && 'ResizeObserver' in window ? new ResizeObserver(() => {
    if (W <= 1) return;
    const m = homeMaxV();
    lenses.forEach((L) => {
      if (!L.atHome) return;
      const v = Math.min(home(L.i)[1], m);
      if (Math.abs(v - L.v) > 1e-4) { L.v = v; L.ty = clamp(v * H, R * 0.5, H - R * 0.5); kick(); }
    });
  }) : null;
  hudRO?.observe(hudEl);
  function onResize(st) {
    const firstSize = W <= 1;
    W = st.w; H = st.h;
    R = clamp(Math.min(W, H) * 0.15, 54, 96);
    field.setSize(W, H, R);
    field.setTime(simT);
    lenses.forEach((L) => {
      if (!L.placed || firstSize) { const [u, v] = home(L.i); L.u = u; L.v = Math.min(v, homeMaxV()); L.placed = true; L.atHome = true; }
      L.tx = clamp(L.u * W, R * 0.5, W - R * 0.5); L.ty = clamp(L.v * H, R * 0.5, H - R * 0.5);
      L.x = L.tx; L.y = L.ty;
      L.btn?.style.setProperty('--d', `${Math.round(2 * R)}px`);
      L.lastTf = '';
    });
    allocField();
    // new geometry: recompute the node histories; the waterfall and the trace (recordings of what their
    // lens actually saw, so a moved lens leaves a visible seam in them) start over
    hPos.fill(-1e9); wfIdx.fill(NONE); trIdx.fill(NONE);
    histDirty = true;
  }
  // touch screens (phones, tablets) render this busy, soft-edged stage at 1.5x: 44 % fewer pixels per
  // frame than 2x; fine pointers keep 2x, so the canvas labels stay crisp on retina laptops
  const fine = window.matchMedia?.('(pointer: fine)').matches;
  s = createStage(stageEl, { canvas, draw: frame, onResize, onPointer, continuous: true, maxDpr: fine ? 2 : 1.5 });

  // ---- intro choreography
  let introTl = null, introST = null;
  function playIntro() {
    if (introStarted) return;
    introStarted = true;
    if (!gsap) {
      intro.field = intro.link = 1;
      lenses.forEach((L) => { L.appear = 1; L.nodeOn = 1; });
      kick();
      return;
    }
    introTl = gsap.timeline();
    introTl.to(intro, { field: 1, duration: 1.8, ease: 'power2.out' }, 0);
    lenses.forEach((L, i) => introTl.to(L, { appear: 1, duration: 1.15, ease: 'back.out(1.6)' }, 0.12 + i * 0.13));
    lenses.forEach((L, i) => introTl.to(L, { nodeOn: 1, duration: 0.9, ease: 'back.out(2.2)' }, 0.75 + i * 0.12));
    introTl.to(intro, { link: 1, duration: 1.8, ease: 'power2.inOut' }, 1.15);
  }
  let iris = null;
  if (!reduced) {
    if (ST) introST = onceOnScreen(ST, stageEl, 'top 82%', playIntro);
    else playIntro();
    // the stage opens like an iris as it scrolls into view
    if (gsap && ST) {
      iris = gsap.fromTo(stageEl, { clipPath: 'circle(16% at 50% 50%)' }, {
        clipPath: 'circle(82% at 50% 50%)', ease: 'none',
        scrollTrigger: { trigger: stageEl, start: 'top 100%', end: 'top 30%', scrub: 0.5 },
        // fully open: drop the clip, so the live canvas is not composited through a mask every frame
        onUpdate() { if (this.progress() > 0.999) stageEl.style.clipPath = 'none'; },
      });
    }
  }

  return {
    destroy() {
      s?.destroy(); hudRO?.disconnect(); introST?.kill(); introTl?.kill(); iris?.scrollTrigger?.kill(); iris?.kill(); stackTw?.kill();
      clearTimeout(liveTimer); clearTimeout(hintTimer); cancelPend(); tip.hide();
      document.removeEventListener('pointerdown', onDocDown);
    },
  };
}

// ---------------------------------------------------------------- 3 · obs-CNN tree
function initTree(section, { gsap, ST, reduced }) {
  const root = $('.vtree', section);
  const stageEl = root && $('.vtree__stage', root);
  const canvas = stageEl && $('canvas', stageEl);
  if (!canvas) return null;
  const RGB = [[77, 243, 255], [140, 107, 255], [255, 79, 216], [195, 255, 74], [255, 181, 71]];
  const sprites = RGB.map((c) => glowSprite(c.join(',')));
  const spriteW = glowSprite('238,241,250');
  const out = { m: $('[data-t="m"]', root), km: $('[data-t="km"]', root), sum: $('[data-t="sum"]', root) };
  const applyBtn = $('.vtree__apply', root), resetBtn = $('.vtree__reset', root), seg = $('.vtree__seg', root);
  let k = 4, m = 0, userTouched = false;
  const bloom = new Float32Array([1, 0, 0, 0]);
  let rot = 0, W = 1, H = 1, cx = 0, cy = 0, Rfill = 100;
  const radii = [0, 0, 0, 0];
  const MAXN = 1 + 5 + 25 + 125;
  const X = new Float32Array(MAXN), Y = new Float32Array(MAXN);
  const off = [0, 1, 0, 0];
  let hover = -1, hoverD = 0, hoverQ = 0;
  const pulses = Array.from({ length: 12 }, (_, i) => ({ leaf: i, u: i / 12, sp: 0.32 + hash01(i * 31 + 5) * 0.3 }));
  let s = null;

  const setOff = () => { off[2] = 1 + k; off[3] = 1 + k + k * k; };
  setOff();
  const label = (d, q) => {
    let str = '';
    for (let e = d - 1; e >= 0; e--) str += String(Math.floor(q / k ** e) % k + 1);
    return str;
  };
  function hud() {
    const km = k ** m;
    let sum = 0;
    for (let i = 0; i <= m; i++) sum += k ** i;
    if (out.m) out.m.textContent = String(m);
    if (out.km) out.km.textContent = String(km);
    if (out.sum) out.sum.textContent = String(sum);
    applyBtn?.setAttribute('aria-disabled', String(m >= 3));
  }
  hud();
  const kick = () => { if (s && (reduced || !s.running)) s.invalidate(); };
  const snapBloom = () => { if (reduced) for (let d = 1; d < 4; d++) bloom[d] = d <= m ? 1 : 0; };

  function draw(ctx, t, dt) {
    if (!reduced) {
      rot += dt * 0.045;
      const kb = 1 - Math.exp(-dt * 5.5);
      for (let d = 1; d < 4; d++) {
        let target = d <= m ? 1 : 0;
        if (target === 1 && bloom[d - 1] < 0.55) target = bloom[d];
        if (target === 0 && d < 3 && bloom[d + 1] > 0.25) target = bloom[d];
        bloom[d] += (target - bloom[d]) * kb;
      }
    }
    // the camera pulls back as every pass multiplies the nodes: the outermost grown ring always fills the stage
    const ext = Math.max(1.4, 1 + easeOut3(clamp01(bloom[2])) + easeOut3(clamp01(bloom[3])));
    for (let d = 1; d < 4; d++) radii[d] = Rfill * Math.min(1.08, 0.1 + (0.9 * d) / ext);
    ctx.clearRect(0, 0, W, H);
    // guide rings
    ctx.setLineDash([2, 6]);
    ctx.lineWidth = 1;
    for (let d = 1; d < 4; d++) {
      ctx.strokeStyle = `rgba(160,180,255,${0.07 + 0.13 * bloom[d]})`;
      ctx.beginPath(); ctx.arc(cx, cy, radii[d], 0, TAU); ctx.stroke();
    }
    ctx.setLineDash([]);
    // positions
    X[0] = cx; Y[0] = cy;
    for (let d = 1; d < 4; d++) {
      const n = k ** d, o = off[d], po = off[d - 1], e = easeOut3(clamp01(bloom[d]));
      for (let q = 0; q < n; q++) {
        const a = rot + ((q + 0.5) / n) * TAU - Math.PI / 2;
        const p = po + Math.floor(q / k);
        const ox = cx + Math.cos(a) * radii[d], oy = cy + Math.sin(a) * radii[d];
        X[o + q] = X[p] + (ox - X[p]) * e; Y[o + q] = Y[p] + (oy - Y[p]) * e;
      }
    }
    // edges, one path per branch and depth
    for (let d = 1; d < 4; d++) {
      if (bloom[d] < 0.01) continue;
      const n = k ** d, o = off[d], po = off[d - 1], per = k ** (d - 1);
      for (let b = 0; b < k; b++) {
        ctx.beginPath();
        for (let q = b * per * k; q < (b + 1) * per * k && q < n; q++) {
          const p = po + Math.floor(q / k);
          ctx.moveTo(X[p], Y[p]); ctx.lineTo(X[o + q], Y[o + q]);
        }
        ctx.strokeStyle = `rgba(${RGB[b].join(',')},${(0.5 - d * 0.09) * bloom[d]})`;
        ctx.lineWidth = d === 1 ? 1.5 : 1;
        ctx.stroke();
      }
    }
    // hovered path
    if (hover >= 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2;
      ctx.beginPath();
      let q = hoverQ;
      ctx.moveTo(X[off[hoverD] + q], Y[off[hoverD] + q]);
      for (let d = hoverD - 1; d >= 0; d--) { q = Math.floor(q / k); ctx.lineTo(X[off[d] + q], Y[off[d] + q]); }
      ctx.stroke();
    }
    // pulses: observations travelling outwards through the applications
    if (!reduced && m > 0 && bloom[m] > 0.6) {
      const leaves = k ** m;
      for (const p of pulses) {
        p.u += dt * p.sp;
        if (p.u >= 1) { p.u = 0; p.leaf = Math.floor(Math.random() * leaves); }
        if (p.leaf >= leaves) p.leaf %= leaves;
        const seg = Math.min(m - 1, Math.floor(p.u * m)), lu = p.u * m - seg;
        const qa = Math.floor(p.leaf / k ** (m - seg)), qb = Math.floor(p.leaf / k ** (m - seg - 1));
        const ia = off[seg] + qa, ib = off[seg + 1] + qb;
        const x = X[ia] + (X[ib] - X[ia]) * lu, y = Y[ia] + (Y[ib] - Y[ia]) * lu;
        const br = Math.floor(p.leaf / k ** (m - 1));
        ctx.globalAlpha = 0.9 * Math.sin(Math.PI * p.u);
        ctx.drawImage(sprites[br % 5], x - 8, y - 8, 16, 16);
      }
      ctx.globalAlpha = 1;
    }
    // nodes
    const sizes = [10, 6.5, 4.2, k === 5 ? 2.3 : 2.8];
    for (let d = 3; d >= 0; d--) {
      const bl = d === 0 ? 1 : bloom[d];
      if (bl < 0.02) continue;
      const n = k ** d, o = off[d], per = d ? k ** (d - 1) : 1;
      for (let q = 0; q < n; q++) {
        const x = X[o + q], y = Y[o + q];
        const b = d ? Math.floor(q / per) : -1;
        const r = sizes[d] * (0.4 + 0.6 * bl);
        if (d <= 2) {
          const gs = r * (d === 0 ? 7 : 5);
          ctx.globalAlpha = 0.65 * bl;
          ctx.drawImage(d === 0 ? spriteW : sprites[b % 5], x - gs / 2, y - gs / 2, gs, gs);
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = d === 0 ? '#eef1fa' : `rgba(${RGB[b % 5].join(',')},${0.55 + 0.45 * bl})`;
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        if (o + q === hover) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, TAU); ctx.stroke(); }
      }
    }
    // labels
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '600 13px "Unbounded", "Space Grotesk", sans-serif';
    ctx.fillStyle = '#04050a';
    ctx.fillText('D', cx, cy + 0.5);
    for (let d = 1; d < 3; d++) {
      const n = k ** d;
      if (bloom[d] < 0.5 || (d === 2 && n > 25)) continue;
      ctx.font = d === 1 ? '600 11px "JetBrains Mono", ui-monospace, monospace' : '500 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = `rgba(238,241,250,${(bloom[d] - 0.5) * 2 * (d === 1 ? 0.95 : 0.7)})`;
      for (let q = 0; q < n; q++) {
        const x = X[off[d] + q], y = Y[off[d] + q];
        const dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy) || 1;
        const push = d === 1 ? 17 : 13;
        ctx.fillText(`D${label(d, q)}`, x + (dx / l) * push, y + (dy / l) * push);
      }
    }
    ctx.textBaseline = 'alphabetic';
  }
  function onPointer(type, p, e) {
    const tap = e?.pointerType === 'touch';
    if (type === 'leave') { if (!tap) { hover = -1; tip.hide(); } return; }
    if (!e || !(type === 'move' || (type === 'down' && tap))) return;
    let best = -1, bd = (tap ? 22 : 14) ** 2, bdD = 0, bdQ = 0;
    for (let d = 0; d < 4; d++) {
      if (d > 0 && bloom[d] < 0.6) continue;
      const n = k ** d;
      for (let q = 0; q < n; q++) {
        const i = off[d] + q, dd = (X[i] - p.x) ** 2 + (Y[i] - p.y) ** 2;
        if (dd < bd) { bd = dd; best = i; bdD = d; bdQ = q; }
      }
    }
    hover = best; hoverD = bdD; hoverQ = bdQ;
    if (best < 0) { tip.hide(); return; }
    const lab = label(bdD, bdQ);
    let path = 'D';
    for (let d = 1; d <= bdD; d++) path += ` → D<sub>${lab.slice(0, d)}</sub>`;
    tip.show(e.clientX, e.clientY, bdD === 0 ? '<b>Observation D</b><br>the state s<sub>0</sub> before any obs-CNN pass' : `<b>D<sub>${lab}</sub></b> · after ${bdD} application${bdD > 1 ? 's' : ''}<br>${path}`);
  }
  function onResize(st) {
    W = st.w; H = st.h;
    const hud = W < 640 ? 84 : 40; // keep the tree clear of the HUD
    cx = W / 2; cy = (H - hud) / 2 + 10;
    Rfill = Math.min(W * 0.92, (H - hud) * 0.98) * 0.42;
  }
  s = createStage(stageEl, { canvas, draw, onResize, onPointer, continuous: true });

  const pop = (el) => { if (gsap && !reduced && el) gsap.fromTo(el, { scale: 0.93 }, { scale: 1, duration: 0.6, ease: 'back.out(3)', clearProps: 'transform' }); };
  applyBtn?.addEventListener('click', () => {
    userTouched = true;
    if (m >= 3) return;
    m++; hud(); snapBloom(); pop(applyBtn); kick();
  });
  resetBtn?.addEventListener('click', () => { userTouched = true; m = 0; hud(); snapBloom(); kick(); });
  if (seg) {
    bindSeg(seg, (v) => {
      userTouched = true;
      k = clamp(+v || 4, 2, 5); setOff();
      for (let d = 1; d < 4; d++) bloom[d] = 0;
      pulses.forEach((p, i) => { p.leaf = i; p.u = i / pulses.length; });
      hud(); snapBloom(); kick();
    });
  }
  let demo = null, demoCalls = [];
  if (reduced) { m = 2; hud(); snapBloom(); kick(); } else if (gsap && ST) {
    demo = onceOnScreen(ST, stageEl, 'top 75%', () => {
      demoCalls = [
        gsap.delayedCall(0.5, () => { if (!userTouched) { m = Math.max(m, 1); hud(); } }),
        gsap.delayedCall(1.9, () => { if (!userTouched) { m = Math.max(m, 2); hud(); } }),
      ];
    });
  } else { m = 2; hud(); }
  return { destroy() { s?.destroy(); demo?.kill(); demoCalls.forEach((c) => c.kill()); } };
}
