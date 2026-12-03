// Chapter 11 — Construction cycles · the construction ledger.
//
// Five stops: the core files (Construction-Cycle 1/2), Cycle PRIME (the Cycle 2
// implementation), Cycle 22, Cycle 23 and Cycle 24. On large screens the ledger
// is pinned and vertical scroll drives a horizontal track; every card holds for a
// moment at the centre (a soft, scroll-linked snap), the next one peeks in, and
// the track can also be dragged. A canvas rail draws the progress line, data
// flowing along it and one glyph per cycle (the five-node star, an equilibrium
// ring, a star in a browser window, an edited ring, the nine-node DLCOSMOS); a
// live HUD counts tracked source lines, browser checkpoints and pinned upstream
// repositories. Phones and reduced motion get a vertical stack with a sticky
// console. Below, the report anatomy draws the four PDFs page by page and shows
// how each report reprints the one before it.
//
// All numbers come from the reports, their inventories and the README; nothing
// on this page is simulated.

import { createStage } from '../core/stage.js';
import { clamp, TAU, $, $$, tip, debounce } from '../core/utils.js';
import { onceOnScreen, watchNear, seen } from './_offscreen.js';

const N = 5;
const HOLD = 0.17;                      // part of every segment that holds a card at the centre
const NS = 'http://www.w3.org/2000/svg';

// HUD values per stop · PDF pages; results/source-, integration-, cycle23- and cycle24-inventory.json
// (tracked lines, languages, pinned upstream revisions); website/data/checkpoints
const STOPS = [
  { name: 'Core files', title: 'CREATION: CONSTRUCTION-CYCLE 2', sub: 'Project Progress-Essay, Research Proposal. (Formalize later)', rgb: [243, 227, 192], report: '246', lines: null, lang: '', ckpt: null, repos: null },
  { name: 'Cycle PRIME', title: 'Cycle PRIME', sub: 'Configurable equilibrium graphs', rgb: [255, 181, 71], report: '17', lines: 10012, lang: 'Python only', ckpt: null, repos: null },
  { name: 'Cycle 22', title: 'Cycle 22 PRIME', sub: 'Configurable graphs and browser inference', rgb: [77, 243, 255], report: '20', lines: 15806, lang: 'six languages', ckpt: 25, repos: 2 },
  { name: 'Cycle 23', title: 'Cycle 23 PRIME', sub: 'Adapting trained graphs after structural edits', rgb: [140, 107, 255], report: '25', lines: 16970, lang: 'six languages', ckpt: 61, repos: 3 },
  { name: 'Cycle 24', title: 'Cycle 24 PRIME', sub: 'Multi-domain inference and certified equilibria', rgb: [255, 79, 216], report: '32', lines: 18152, lang: 'six languages', ckpt: 61, repos: 4 },
];
const MAX = { lines: 18152, ckpt: 61 };

// report anatomy · layer positions in PDF pages, measured from the section headings
const ANAT = [
  { name: 'Cycle PRIME', note: '17 pp. · 10,012 Python lines', pages: 17, segs: [['f', 0, 1.38], ['P', 1.38, 17]] },
  { name: 'Cycle 22', note: '20 pp. · 15,806 lines', pages: 20, segs: [['f', 0, 1.45], ['22', 1.45, 3.41], ['P', 3.41, 18.66], ['22a', 18.66, 20]] },
  { name: 'Cycle 23', note: '25 pp. · 16,970 lines', pages: 25, segs: [['f', 0, 1.51], ['23', 1.51, 4.04], ['22', 4.04, 6.03], ['P', 6.03, 21.66], ['22a', 21.66, 23.03], ['23a', 23.03, 25]] },
  { name: 'Cycle 24', note: '32 pp. · 18,152 lines', pages: 32, segs: [['f', 0, 2.04], ['24', 2.04, 9.13], ['23', 9.13, 11.51], ['22', 11.51, 13.55], ['P', 13.55, 28.66], ['22a', 28.66, 30.03], ['23a', 30.03, 32]] },
];
const LAYER = {
  f: { group: 'f', label: '', color: '#3a4058' },
  P: { group: 'P', label: 'Cycle PRIME', color: '#cc8a24' },
  22: { group: '22', label: '22', color: '#1aa6ad' },
  '22a': { group: '22', label: '22 app.', color: '#1aa6ad', hatch: true },
  23: { group: '23', label: '23', color: '#6f63f2' },
  '23a': { group: '23', label: '23 app.', color: '#6f63f2', hatch: true },
  24: { group: '24', label: 'Cycle 24', color: '#e05aa8' },
};
const READOUT = {
  P: '<b>Cycle PRIME report</b> · reprinted with its original metrics: Cycle PRIME pp. 2–17 → Cycle 22 pp. 4–19 → Cycle 23 pp. 7–22 → Cycle 24 pp. 14–29.',
  22: '<b>Cycle 22</b> · chapter: pp. 2–4 in Cycle 22 → pp. 5–6 in Cycle 23 → pp. 12–14 in Cycle 24 · integration appendix: pp. 19–20 → 22–23 → 29–30.',
  23: '<b>Cycle 23</b> · chapter: pp. 2–4 in Cycle 23 → pp. 10–12 in Cycle 24 · numerical appendix: pp. 24–25 → 31–32.',
  24: '<b>Cycle 24</b> · chapter and numerical appendix, pp. 3–10: the newest cycle always comes first.',
  f: '<b>Cover and contents</b> · every report opens with its cover; in Cycle 24 the contents fill page 2.',
};
const READ0 = 'Hover or tap a layer to follow it through the reports.';

// rail glyphs (unit coordinates) · one small graph per stop
const ringPts = (n, r, a0 = -Math.PI / 2) => Array.from({ length: n }, (_, k) => [Math.cos(a0 + (k * TAU) / n) * r, Math.sin(a0 + (k * TAU) / n) * r]);
const allPairs = (n) => { const e = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) e.push([i, j]); return e; };
const GLYPHS = [
  { nodes: ringPts(5, 1), edges: allPairs(5) },                                                        // DL-StarSystem, fifth order
  { nodes: ringPts(6, 1), edges: ringPts(6, 1).map((_, i) => [i, (i + 1) % 6]), spiral: true },        // equilibrium ring + Picard spiral
  { nodes: [[0, 0.12], ...ringPts(6, 0.72, -Math.PI / 2).map(([x, y]) => [x, y + 0.12])], edges: [1, 2, 3, 4, 5, 6].map((k) => [0, k]), frame: true }, // star in a browser
  { nodes: [...ringPts(8, 0.82), [1.18, -1.02], [1.42, -0.2]], edges: [...ringPts(8, 0.82).map((_, i) => [i, (i + 1) % 8]), [1, 8], [8, 9], [9, 2]], fresh: [8, 9], cut: 5 }, // edited ring
  { nodes: [...ringPts(6, 0.66), ...[0, 2, 4].map((k) => [Math.cos(-Math.PI / 2 + (k * TAU) / 6) * 1.24, Math.sin(-Math.PI / 2 + (k * TAU) / 6) * 1.24])], edges: [...allPairs(6), [0, 6], [2, 7], [4, 8]], sat: true }, // DLCOSMOS 9
];

const smooth = (t) => t * t * (3 - 2 * t);
const fract = (v) => v - Math.floor(v);
const fmtN = (v, dec) => (dec ? v.toFixed(dec) : Math.round(v).toLocaleString('en-US'));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/** Scroll progress (0..N-1, linear) → displayed position with a hold around every card. */
function dwell(p) {
  const i = Math.min(N - 2, Math.floor(p));
  return i + smooth(clamp((p - i - HOLD) / (1 - 2 * HOLD)));
}
/** Inverse of dwell on its travelling part (used to keep the scroll position in step while dragging). */
function undwell(v) {
  const i = Math.min(N - 2, Math.floor(v)), f = v - i;
  let lo = 0, hi = 1;
  for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (smooth(m) < f) lo = m; else hi = m; }
  return i + HOLD + ((lo + hi) / 2) * (1 - 2 * HOLD);
}

export default function init(section, site = {}) {
  const reduced = !!site.reduced;
  const gsap = site.gsap || window.gsap;
  const ST = site.ScrollTrigger || window.ScrollTrigger;
  const lenis = site.lenis || null;
  const armed = !reduced && !!gsap;
  const q = (s) => $(s, section);

  const ledger = q('.cy-ledger'), pin = q('.cy-pin'), view = q('.cy-view'), track = q('.cy-track');
  const cards = $$('.cy-card', section);
  const railEl = q('.cy-rail'), canvas = q('.cy-rail__canvas');
  if (!ledger || !pin || !view || !track || !railEl || !canvas || cards.length !== N) return {};
  const nums = cards.map((c) => $('.cy-num', c));
  const numB = nums.map((n) => $('b', n));
  const glows = $$('.cy-glows i', section);
  const marks = $$('.cy-mark', section);
  const hud = Object.fromEntries($$('[data-hud]', section).map((n) => [n.dataset.hud, n]));
  const meters = Object.fromEntries($$('[data-meter]', section).map((n) => [n.dataset.meter, n]));

  const S = { mode: 'none', target: 0, pos: 0, active: -1, step: 1, lastX: NaN, seen: reduced, drag: false, hint: true };
  const HOV = new Float32Array(N), HOVT = new Float32Array(N);
  const F = new Array(N).fill(-1), D = new Array(N).fill(99);
  const revealed = new Array(N).fill(false);
  const HV = { lines: 0, ckpt: 0 };
  const tweens = [], cleanups = [];
  let st = null, stStack = null, tops = [], trackH = 1;

  // Far from the viewport (the module is usually initialised long before the ledger is reached) the
  // ledger stays idle: refreshes and resizes only mark its layout stale. Within a viewport of the screen it
  // measures (card fitting reads the layout several times) and fetches the five report figures, so a card's
  // entrance wipe never reveals an empty sheet (lazy images inside the translated track load late).
  let near = false, stale = true, primed = false;
  const remeasure = () => { if (near) measure(); else stale = true; };

  if (armed) {
    ledger.classList.add('is-armed');
    $$('.cy-count', section).forEach((n) => { n.textContent = fmtN(0, +n.dataset.dec || 0); });
  }

  // ---------------------------------------------------------------- the core-file highlighter (sits on the printed line)
  const hlImg = q('.cy-card--core .cy-fig__btn img'), hl = q('.cy-card--core .cy-hl');
  const HL = { x: 0.162, y: 0.9616, w: 0.8185, h: 0.0357, ar: 1100 / 921 };
  function placeHL() {
    if (!hl || !hlImg) return;
    const bw = hlImg.clientWidth, bh = hlImg.clientHeight;
    if (!bw || !bh) return;
    let w = bw, h = bw / HL.ar;
    if (h > bh) { h = bh; w = bh * HL.ar; }
    const L = hlImg.offsetLeft + (bw - w) / 2, T = hlImg.offsetTop + (bh - h) / 2;
    hl.style.left = `${(L + w * HL.x).toFixed(1)}px`; hl.style.top = `${(T + h * HL.y).toFixed(1)}px`;
    hl.style.width = `${(w * HL.w).toFixed(1)}px`; hl.style.height = `${Math.max(3, h * HL.h).toFixed(1)}px`;
  }
  // ---------------------------------------------------------------- rail (canvas) + per-frame update
  const R = { w: 1, h: 1, x: new Float32Array(N), ly: 12, gy: 24, gs: 13, compact: true, grad: null, head: null };
  const NP = 46, PH = new Float32Array(NP), SP = new Float32Array(NP), DY = new Float32Array(NP), SZ = new Float32Array(NP);
  for (let k = 0; k < NP; k++) { PH[k] = Math.random(); SP[k] = 0.07 + Math.random() * 0.16; DY[k] = (Math.random() - 0.5) * 3.2; SZ[k] = 1 + Math.random() * 1.3; }
  R.head = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,246,226,1)'); gr.addColorStop(0.18, 'rgba(255,200,120,0.85)'); gr.addColorStop(0.5, 'rgba(255,181,71,0.22)'); gr.addColorStop(1, 'rgba(255,181,71,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return c;
  })();

  const stage = createStage(railEl, {
    canvas,
    draw: (g, t, dt) => { update(dt); drawRail(g, t); },
    onResize: layoutRail,
  });

  function layoutRail(s) {
    R.w = s.w; R.h = s.h; R.compact = s.h < 64;
    const pad = R.compact ? 22 : 48;
    for (let i = 0; i < N; i++) R.x[i] = pad + (i * (R.w - 2 * pad)) / (N - 1);
    R.ly = R.compact ? 12 : 55; R.gy = 24; R.gs = 13;
    const gr = s.ctx.createLinearGradient(R.x[0], 0, R.x[N - 1], 0);
    STOPS.forEach((c, i) => gr.addColorStop(i / (N - 1), rgb(c.rgb)));
    R.grad = gr;
    marks.forEach((m, i) => { m.style.left = `${R.x[i].toFixed(1)}px`; });
  }

  const posX = (p) => { const i = Math.min(N - 2, Math.floor(p)), f = p - i; return R.x[i] + (R.x[i + 1] - R.x[i]) * f; };

  function update(dt) {
    const k = reduced ? 1 : 1 - Math.exp(-dt * 8.5);
    S.pos += (S.target - S.pos) * k;
    if (Math.abs(S.target - S.pos) < 2e-4) S.pos = S.target;
    for (let i = 0; i < N; i++) HOV[i] += (HOVT[i] - HOV[i]) * (reduced ? 1 : 1 - Math.exp(-dt * 12));
    if (S.mode === 'track') applyTrack(false);
    const a = clamp(S.mode === 'track' ? Math.round(S.pos) : Math.floor(S.pos + 1e-4), 0, N - 1);
    if (a !== S.active) setActive(a);
    if (S.hint && S.pos > 0.22) { S.hint = false; hud.hint?.classList.add('is-gone'); }
  }

  function drawRail(g, t) {
    g.clearRect(0, 0, R.w, R.h);
    const y = R.ly, x0 = R.x[0], x4 = R.x[N - 1], xh = posX(S.pos);
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(160,180,255,0.18)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x0, y); g.lineTo(x4, y); g.stroke();
    if (xh > x0 + 0.5) {
      g.strokeStyle = R.grad;
      g.globalAlpha = 0.22; g.lineWidth = 7; g.beginPath(); g.moveTo(x0, y); g.lineTo(xh, y); g.stroke();
      g.globalAlpha = 1; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y); g.lineTo(xh, y); g.stroke();
      if (!reduced) {                                    // data flowing forward along the travelled arc
        g.fillStyle = R.grad;
        const span = xh - x0;
        for (let k = 0; k < NP; k++) {
          const u = fract(PH[k] + t * SP[k]);
          g.globalAlpha = Math.min(1, u * 10) * (1 - u) * 0.95;
          const s = SZ[k];
          g.fillRect(x0 + u * span - s / 2, y + DY[k] - s / 2, s, s);
        }
        g.globalAlpha = 1;
      }
    }
    g.drawImage(R.head, xh - 15, y - 15, 30, 30);
    for (let i = 0; i < N; i++) {
      const c = STOPS[i].rgb, reached = clamp((S.pos - i) * 6 + 1), x = R.x[i], hv = HOV[i];
      if (i === S.active && !reduced) {
        const ph = fract(t * 0.75);
        g.strokeStyle = rgb(c, 0.55 * (1 - ph)); g.lineWidth = 1;
        g.beginPath(); g.arc(x, y, 6 + ph * 9, 0, TAU); g.stroke();
      }
      g.fillStyle = '#04050a'; g.strokeStyle = reached > 0 ? rgb(c, 0.4 + 0.6 * reached) : 'rgba(125,134,163,0.55)'; g.lineWidth = 1.2;
      g.beginPath(); g.arc(x, y, 5 + hv * 2, 0, TAU); g.fill(); g.stroke();
      if (reached > 0) { g.fillStyle = rgb(c, reached); g.beginPath(); g.arc(x, y, 2.6 + hv, 0, TAU); g.fill(); }
      if (!R.compact) drawGlyph(g, i, t, reached, hv);
    }
  }

  function drawGlyph(g, i, t, reached, hv) {
    const G = GLYPHS[i], c = STOPS[i].rgb, act = i === S.active ? 1 : 0;
    const lit = clamp((S.pos - i) * 3 + 1);
    const sc = R.gs * (1 + 0.18 * hv + (reduced ? 0 : 0.04 * act * Math.sin(t * 2.4)));
    const col = lit > 0.02 ? rgb(c) : '#7d86a3';
    const P = G.nodes;
    g.save(); g.translate(R.x[i], R.gy);
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1;
    if (G.frame) {                                       // browser window around the star
      g.globalAlpha = 0.25 + 0.45 * lit;
      g.beginPath(); g.roundRect?.(-1.45 * sc, -1.2 * sc, 2.9 * sc, 2.4 * sc, 3); g.stroke();
      g.beginPath(); g.moveTo(-1.45 * sc, -0.78 * sc); g.lineTo(1.45 * sc, -0.78 * sc); g.stroke();
      for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(-1.2 * sc + k * 3.4, -1.0 * sc, 0.9, 0, TAU); g.fill(); }
    }
    g.globalAlpha = 0.16 + 0.5 * lit + 0.25 * hv;
    g.beginPath();
    for (let e = 0; e < G.edges.length; e++) {
      if (e === G.cut) continue;
      const [a, b] = G.edges[e];
      g.moveTo(P[a][0] * sc, P[a][1] * sc); g.lineTo(P[b][0] * sc, P[b][1] * sc);
    }
    g.stroke();
    if (G.cut != null) {                                 // a replaced interlink, dashed
      const [a, b] = G.edges[G.cut];
      g.setLineDash([1.5, 2]); g.beginPath(); g.moveTo(P[a][0] * sc, P[a][1] * sc); g.lineTo(P[b][0] * sc, P[b][1] * sc); g.stroke(); g.setLineDash([]);
    }
    if (G.spiral) {                                      // Picard iterates closing in on x*
      g.globalAlpha = 0.3 + 0.6 * lit;
      const rot = reduced ? 0 : -t * 0.9 * (0.25 + act);
      g.beginPath();
      for (let k = 0; k <= 44; k++) {
        const th = (k / 44) * 4 * Math.PI, r = 0.72 * sc * Math.exp(-0.24 * th);
        const x = Math.cos(th + rot) * r, yy = Math.sin(th + rot) * r;
        if (k) g.lineTo(x, yy); else g.moveTo(x, yy);
      }
      g.stroke();
      g.globalAlpha = 0.5 + 0.5 * lit; g.beginPath(); g.arc(0, 0, 1.6, 0, TAU); g.fill();
    }
    for (let k = 0; k < P.length; k++) {
      const fresh = G.fresh?.includes(k), sat = G.sat && k >= 6;
      let a = 0.35 + 0.65 * lit;
      if (fresh && !reduced) a *= 0.55 + 0.45 * Math.sin(t * 3.2 + k);
      g.globalAlpha = a;
      g.beginPath(); g.arc(P[k][0] * sc, P[k][1] * sc, sat || fresh ? 2.1 : (G.frame && k === 0 ? 2.3 : 1.6), 0, TAU); g.fill();
    }
    if (act && !reduced && lit > 0.5) {                  // a pulse travelling one interlink after another
      const e = G.edges[Math.floor(t * 1.4) % G.edges.length], u = fract(t * 1.4);
      const x = (P[e[0]][0] + (P[e[1]][0] - P[e[0]][0]) * u) * sc, yy = (P[e[0]][1] + (P[e[1]][1] - P[e[0]][1]) * u) * sc;
      g.globalAlpha = 1; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, yy, 1.5, 0, TAU); g.fill();
    }
    g.restore();
  }

  // ---------------------------------------------------------------- track mode: pinned horizontal travel
  function measure() {
    stale = false;
    if (S.mode === 'track') {
      const pad = Math.max(0, (view.clientWidth - cards[0].offsetWidth) / 2);
      track.style.setProperty('--cy-pad', `${pad.toFixed(1)}px`);
      S.step = Math.max(1, cards[1].offsetLeft - cards[0].offsetLeft);
      F.fill(-1);
      applyTrack(true);
      fitCards();
    } else if (S.mode === 'stack') {
      fitCards();
      tops = cards.map((c) => c.offsetTop);
      trackH = Math.max(1, track.offsetHeight);
    }
    placeHL();
  }

  // a pinned card has the height of the viewport: drop optional parts, one level at a time, until its text fits.
  // Level 1 tightens the spacing; when any card needs more, the cover kickers leave every card at once (the five
  // cards keep one header layout), and only then does each card drop its own optional parts (data-drop="2"…)
  const FIT = ['is-c1', 'is-c2', 'is-c3', 'is-c4', 'is-c5'];
  function fitCards() {
    ledger.classList.remove('is-tight');
    cards.forEach((c) => c.classList.remove(...FIT));
    if (S.mode !== 'track') return;
    const over = (c) => {
      const body = $('.cy-card__body', c), text = $('.cy-card__text', c);
      return !!body && !!text && Math.max(body.scrollHeight - body.clientHeight, text.scrollHeight - text.clientHeight) > 1;
    };
    cards.forEach((c) => { if (over(c)) c.classList.add(FIT[0]); });
    if (!cards.some(over)) return;
    ledger.classList.add('is-tight');
    cards.forEach((c) => { for (let k = 1; k < FIT.length && over(c); k++) c.classList.add(FIT[k]); });
  }

  function applyTrack(force) {
    const x = -S.pos * S.step;
    if (force || !(Math.abs(x - S.lastX) < 0.04)) {
      S.lastX = x;
      track.style.transform = `translate3d(${x.toFixed(2)}px,0,0)`;
      view.style.backgroundPosition = `${(x * 0.3).toFixed(1)}px 0`;
    }
    for (let i = 0; i < N; i++) {
      const d = i - S.pos, f = Math.round(clamp(1 - Math.abs(d)) * 600) / 600;
      if (!force && f === F[i] && Math.abs(d - D[i]) < 0.002) continue;
      F[i] = f; D[i] = d;
      cards[i].style.opacity = (0.3 + 0.7 * f).toFixed(3);
      cards[i].style.transform = `scale(${(0.93 + 0.07 * f).toFixed(4)})`;
      nums[i].style.transform = `translate3d(${(clamp(d, -1.6, 1.6) * -46).toFixed(1)}px,0,0)`;
      numB[i].style.backgroundSize = `${(f * 100).toFixed(1)}% 100%`;
      if (glows[i]) glows[i].style.opacity = f.toFixed(3);
    }
  }

  function setTarget(v) {
    S.target = clamp(v, 0, N - 1);
    // (off screen, e.g. a refresh far from the ledger, the rail is drawn by its first frame on screen)
    if ((reduced || !stage.running) && stage.visible) stage.invalidate();
  }

  const yFor = (raw) => (st ? st.start + (raw / (N - 1)) * (st.end - st.start) : 0);
  let glideEnd = 0; // while the ledger glides to a stop
  function scrollToY(y, immediate) {
    if (!immediate) glideEnd = performance.now() + 1250;
    if (lenis) lenis.scrollTo(y, { immediate, force: true, duration: immediate ? 0 : 1.2, easing: (t) => 1 - (1 - t) ** 4 });
    else window.scrollTo({ top: y, behavior: immediate || reduced ? 'auto' : 'smooth' });
  }
  let goal = 0, goalT = -1e9; // last requested stop, so repeated keys or swipes add up while the ledger travels
  const base = () => (performance.now() - goalT < 1300 ? goal : Math.max(0, S.active));
  function goTo(i, now = false) {
    i = clamp(Math.round(i), 0, N - 1);
    goal = i; goalT = performance.now();
    if (S.mode === 'track' && st) { scrollToY(yFor(i), now); return; }
    const card = cards[i];
    if (lenis) lenis.scrollTo(card, { offset: -88, duration: 1.2 });
    else card.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }

  function enterTrack() {
    S.mode = 'track';
    ledger.classList.add('is-track');
    remeasure();
    // the ledger is pinned, not .cy-pin (its only child, the same box): pinned itself, .cy-pin reported a layout shift
    // of about 1.0 at every crossing of the pin's start and end (Chrome; nothing moved on screen)
    st = ST.create({
      trigger: ledger, start: 'top top', end: () => `+=${Math.round(window.innerHeight * 2.4)}`,
      pin: true, anticipatePin: 1, invalidateOnRefresh: true,
      onUpdate: (self) => { if (!S.drag) setTarget(dwell(self.progress * (N - 1))); },
      onRefresh: (self) => { remeasure(); if (!S.drag) setTarget(dwell(self.progress * (N - 1))); },
    });
    S.target = dwell(st.progress * (N - 1));
    S.pos = S.target;
    applyTrack(true);
    return () => {
      st?.kill(); st = null;
      ledger.classList.remove('is-track', 'is-dragging', 'is-tight');
      track.style.transform = ''; view.style.backgroundPosition = ''; track.style.removeProperty('--cy-pad');
      cards.forEach((c, i) => { c.style.opacity = ''; c.style.transform = ''; nums[i].style.transform = ''; numB[i].style.backgroundSize = ''; });
      glows.forEach((gl) => { gl.style.opacity = ''; });
      cards.forEach((c) => { const fb = $('.cy-fig__btn', c); if (fb) fb.dataset.cursor = 'enlarge'; });
      S.mode = 'none'; S.lastX = NaN; F.fill(-1);
    };
  }

  function stackPos(prog) {
    if (tops.length !== N) return clamp(S.target, 0, N - 1); // not measured yet (far from the viewport)
    const y = prog * trackH;
    let i = N - 1;
    while (i > 0 && y < tops[i]) i--;
    const next = i < N - 1 ? tops[i + 1] : trackH;
    return clamp(i + (y - tops[i]) / Math.max(1, next - tops[i]), 0, N - 1);
  }
  function enterStack() {
    S.mode = 'stack';
    remeasure();
    if (ST) {
      stStack = ST.create({
        trigger: track, start: 'top 62%', end: 'bottom 62%',
        onUpdate: (self) => setTarget(stackPos(self.progress)),
        onRefresh: (self) => { remeasure(); setTarget(stackPos(self.progress)); },
      });
    }
    return () => { stStack?.kill(); stStack = null; S.mode = 'none'; };
  }

  // ---------------------------------------------------------------- activation: cards, counters, HUD
  function setActive(i) {
    S.active = i;
    cards.forEach((c, k) => {
      c.classList.toggle('is-active', k === i);
      const fb = $('.cy-fig__btn', c);
      if (fb) fb.dataset.cursor = S.mode !== 'track' || k === i ? 'enlarge' : 'view';
    });
    marks.forEach((m, k) => { if (k === i) m.setAttribute('aria-current', 'step'); else m.removeAttribute('aria-current'); });
    if (S.seen && S.mode === 'track') reveal(i);
    renderHud(i);
  }

  function reveal(i) {
    if (revealed[i]) return;
    revealed[i] = true;
    const card = cards[i];
    card.classList.add('is-on');
    runCounters(card);
    if (!armed) return;
    const btn = $('.cy-fig__btn', card), img = $('.cy-fig__btn img', card), scan = $('.cy-fig__scan', card);
    const items = $$('.cy-built li', card);
    const extra = [...$$('.cy-sig, .cy-files, .cy-kpis, .cy-card__note, .cy-gauge', card)];
    const tl = gsap.timeline({ defaults: { ease: 'creation' } });
    if (btn) tl.fromTo(btn, { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.25, ease: 'creationInOut', clearProps: 'clipPath' }, 0);
    if (img) tl.fromTo(img, { scale: 1.07 }, { scale: 1, duration: 1.8, clearProps: 'transform' }, 0);
    if (scan) tl.fromTo(scan, { xPercent: -101, opacity: 1 }, { xPercent: 101, opacity: 1, duration: 1.3, ease: 'power2.inOut', clearProps: 'transform,opacity' }, 0.6);
    if (items.length) tl.fromTo(items, { x: -18, opacity: 0 }, { x: 0, opacity: 1, duration: 0.9, stagger: 0.08, clearProps: 'transform,opacity' }, 0.15);
    if (extra.length) tl.fromTo(extra, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, stagger: 0.08, clearProps: 'transform,opacity' }, 0.35);
    tweens.push(tl);
  }

  function runCounters(card) {
    $$('.cy-count', card).forEach((n, k) => {
      const to = +n.dataset.to, dec = +n.dataset.dec || 0;
      if (!armed) { n.textContent = fmtN(to, dec); return; }
      const o = { v: 0 };
      tweens.push(gsap.to(o, {
        v: to, duration: 1.6, delay: 0.3 + k * 0.08, ease: 'power3.out',
        onUpdate: () => { n.textContent = fmtN(o.v, dec); }, onComplete: () => { n.textContent = fmtN(to, dec); },
      }));
    });
  }

  // compare with the text the label is heading for, not the one on screen (a scramble may still be running),
  // and always land on the requested text even when a newer scramble interrupted the last one
  const want = new WeakMap();
  function setText(node, text, scramble = false) {
    if (!node || (want.get(node) ?? node.textContent) === text) return;
    want.set(node, text);
    if (scramble && armed && window.ScrambleTextPlugin) {
      gsap.killTweensOf(node);
      gsap.to(node, { duration: 0.6, scrambleText: { text, chars: '01░▒▓<>/', speed: 0.9 }, onComplete: () => { node.textContent = want.get(node); } });
    } else node.textContent = text;
  }
  function tweenHud(key, to) {
    const node = hud[key], meter = meters[key];
    if (meter) meter.style.transform = `scaleX(${to == null ? 0 : (to / MAX[key]).toFixed(4)})`;
    if (!node) return;
    if (to == null) { if (gsap) gsap.killTweensOf(HV, key); HV[key] = 0; node.textContent = '—'; return; }
    if (!armed) { HV[key] = to; node.textContent = fmtN(to, 0); return; }
    gsap.to(HV, { [key]: to, duration: 0.9, ease: 'power3.out', overwrite: 'auto', onUpdate: () => { node.textContent = fmtN(HV[key], 0); } });
  }
  function renderHud(i) {
    const s = STOPS[i];
    setText(hud.cycle, s.name, true);
    setText(hud.report, s.report);
    setText(hud.repos, s.repos == null ? '—' : String(s.repos));
    setText(hud.lang, s.lang);
    setText(hud.step, String(i + 1).padStart(2, '0'));
    tweenHud('lines', s.lines);
    tweenHud('ckpt', s.ckpt);
  }

  // the ledger counts as "seen" once a good part of it is on screen (track mode); a jump that only flies over it
  // does not count (see seen())
  const ioSeen = seen(pin, () => {
    S.seen = true;
    if (S.mode === 'track' && S.active >= 0) reveal(S.active);
  }, { threshold: 0.3 });
  // stack mode: each card plays its entrance when it scrolls in
  const ioCards = seen(cards, (c) => { if (S.mode !== 'track') reveal(+c.dataset.i); }, { threshold: 0.18, once: false });
  if (!armed) cards.forEach((_, i) => reveal(i));

  const roImg = new ResizeObserver(() => { if (near) placeHL(); else stale = true; });
  if (hlImg) roImg.observe(hlImg);
  const roView = new ResizeObserver(debounce(remeasure, 120));
  roView.observe(view);
  // near: decided in the scroll update, so a jump that lands on the ledger finds it measured in its first frame
  const onNear = (v) => {
    near = v;
    if (!near) return;
    if (!primed) {
      primed = true;
      $$('.cy-fig__btn img', section).forEach((img) => { img.loading = 'eager'; });
      document.fonts?.ready?.then(remeasure);
    }
    if (stale) {
      measure();
      const p = st ? st.progress : stStack ? stStack.progress : null;
      if (p != null && !S.drag) setTarget(st ? dwell(p * (N - 1)) : stackPos(p));
    }
    // back within reach (the visitor returning from far, a jump): the ledger shows the stop its scroll
    // position calls for at once instead of sliding there as it comes into view (its rail does not draw
    // off screen, so the eased position has not followed the target meanwhile)
    if (!stage.running && !S.drag) { S.pos = S.target; if (S.mode === 'track') applyTrack(true); }
  };
  const nearW = ST ? watchNear(ST, ledger, onNear) : (onNear(true), null);

  // ---------------------------------------------------------------- interactions
  marks.forEach((m, i) => {
    m.addEventListener('click', () => goTo(i));
    const on = () => {
      HOVT[i] = 1; if (!stage.running) stage.invalidate();
      const r = m.getBoundingClientRect();
      tip.show(r.left + r.width / 2, r.top + 4, `<b>${STOPS[i].title}</b><br>${STOPS[i].sub}`, 'top');
    };
    const off = () => { HOVT[i] = 0; if (!stage.running) stage.invalidate(); tip.hide(); };
    m.addEventListener('pointerenter', on); m.addEventListener('pointerleave', off);
    m.addEventListener('focus', on); m.addEventListener('blur', off);
  });

  ledger.addEventListener('keydown', (e) => {
    if ((e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || e.altKey || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    goTo(base() + (e.key === 'ArrowRight' ? 1 : -1));
  });
  track.addEventListener('focusin', (e) => {
    if (S.mode !== 'track') return;
    view.scrollLeft = 0;
    const card = e.target.closest('.cy-card');
    // keyboard focus moves the ledger at once: a glide would carry the page away from the next focus
    if (card && +card.dataset.i !== S.active) goTo(+card.dataset.i, !!e.target.matches?.(':focus-visible'));
  });
  // focus that leaves the ledger while it glides (arrow keys, then Tab): stop the glide, show the new focus
  track.addEventListener('focusout', (e) => {
    const to = e.relatedTarget;
    if (S.mode !== 'track' || !to || track.contains(to) || performance.now() > glideEnd) return;
    glideEnd = 0;
    if (lenis) lenis.scrollTo(window.scrollY, { immediate: true, force: true });
    requestAnimationFrame(() => to.scrollIntoView?.({ block: 'nearest' }));
  });
  const noScroll = () => { if (view.scrollLeft) view.scrollLeft = 0; };
  view.addEventListener('scroll', noScroll);

  // spotlight that follows the pointer on a card
  track.addEventListener('pointermove', (e) => {
    const inn = e.target.closest?.('.cy-card__in');
    if (!inn || e.pointerType !== 'mouse') return;
    const r = inn.getBoundingClientRect();
    inn.style.setProperty('--mx', `${(e.clientX - r.left) * (inn.offsetWidth / r.width)}px`);
    inn.style.setProperty('--my', `${(e.clientY - r.top) * (inn.offsetHeight / r.height)}px`);
  });

  // drag the track (mouse, track mode)
  let drag = null, suppress = false;
  const onDown = (e) => {
    if (S.mode !== 'track' || !st || e.pointerType !== 'mouse' || e.button !== 0) return;
    drag = { x: e.clientX, pos0: S.target, moved: false, lx: e.clientX, lt: performance.now(), v: 0 };
  };
  const onMove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < 6) return;
      drag.moved = true; S.drag = true; ledger.classList.add('is-dragging');
      window.getSelection?.()?.removeAllRanges();
    }
    const now = performance.now();
    drag.v = (e.clientX - drag.lx) / Math.max(1, now - drag.lt); drag.lx = e.clientX; drag.lt = now;
    const v = clamp(drag.pos0 - dx / S.step, 0, N - 1);
    S.target = v;
    scrollToY(yFor(undwell(v)), true);
  };
  const onUp = () => {
    if (!drag) return;
    if (drag.moved) {
      suppress = true; setTimeout(() => { suppress = false; }, 0);
      S.drag = false;
      // fling with the release velocity; a deliberate drag always moves at least one card that way
      let to = Math.round(S.target - (drag.v * 140) / S.step);
      if (Math.abs(S.target - drag.pos0) > 0.12 && to === Math.round(drag.pos0)) to += Math.sign(S.target - drag.pos0);
      goTo(clamp(to, 0, N - 1));
    }
    drag = null; ledger.classList.remove('is-dragging');
  };
  let swipe = null;
  const onSwipeDown = (e) => { swipe = S.mode === 'track' && st && e.pointerType !== 'mouse' ? { x: e.clientX, y: e.clientY } : null; };
  const onSwipeUp = (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) < 44 || Math.abs(dx) < 1.6 * Math.abs(dy)) return;
    suppress = true; setTimeout(() => { suppress = false; }, 0);
    // pointerup arrives before touchend, and Lenis stops any running scroll animation on touchend: start after it
    const to = base() + (dx < 0 ? 1 : -1);
    setTimeout(() => goTo(to), 60);
  };
  const onSwipeCancel = () => { swipe = null; };
  view.addEventListener('pointerdown', onSwipeDown);
  window.addEventListener('pointerup', onSwipeUp);
  window.addEventListener('pointercancel', onSwipeCancel);
  const noNativeDrag = (e) => e.preventDefault();
  view.addEventListener('pointerdown', onDown);
  view.addEventListener('dragstart', noNativeDrag);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  // clicks: a peeking card comes to the centre; an active figure opens the lightbox
  const lb = q('.cy-lb'), lbImg = lb && $('img', lb), lbCap = lb && $('figcaption', lb);
  function openLB(btn) {
    if (!lb || typeof lb.showModal !== 'function' || lb.open) return;
    const img = $('img', btn), cap = btn.closest('figure')?.querySelector('figcaption');
    lbImg.src = img.currentSrc || img.src; lbImg.alt = img.alt;
    lbCap.innerHTML = cap ? cap.innerHTML : '';
    lb.showModal();
    lenis?.stop();
    if (armed) gsap.fromTo(lb, { opacity: 0, y: 18, scale: 0.985 }, { opacity: 1, y: 0, scale: 1, duration: 0.55, ease: 'creation', clearProps: 'opacity,transform' });
  }
  track.addEventListener('click', (e) => {
    if (suppress) { e.preventDefault(); e.stopPropagation(); return; }
    const card = e.target.closest('.cy-card');
    if (!card) return;
    const i = +card.dataset.i;
    if (S.mode === 'track' && i !== S.active) { e.preventDefault(); goTo(i); return; }
    const z = e.target.closest('[data-zoom]');
    if (z) openLB(z);
  });
  lb?.addEventListener('click', (e) => { if (e.target === lb || e.target.closest('[data-close]')) lb.close(); });
  lb?.addEventListener('close', () => { lenis?.start(); });

  // ---------------------------------------------------------------- report anatomy
  const anat = initAnatomy();

  let mm = null;
  const TRACK_MQ = '(min-width: 1000px) and (min-height: 700px)';
  if (armed && ST && gsap.matchMedia) {
    mm = gsap.matchMedia();
    mm.add(TRACK_MQ, enterTrack);
    mm.add('(max-width: 999px), (max-height: 699px)', enterStack);
  } else {
    cleanups.push(enterStack());
  }

  // read-only probe for automated checks
  Object.defineProperty(section, '__cycles', { configurable: true, value: { state: () => ({ mode: S.mode, pos: S.pos, target: S.target, active: S.active, step: S.step, drag: S.drag }) } });

  // first frame
  remeasure();
  setTarget(S.target);
  if (S.active < 0) setActive(0);

  return {
    destroy() {
      stage.destroy(); mm?.revert(); cleanups.forEach((f) => f?.());
      st?.kill(); stStack?.kill();
      tweens.forEach((t) => t.kill());
      ioSeen.disconnect(); ioCards.disconnect(); roImg.disconnect(); roView.disconnect(); nearW?.kill();
      view.removeEventListener('scroll', noScroll); view.removeEventListener('pointerdown', onDown); view.removeEventListener('dragstart', noNativeDrag);
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('pointerup', onSwipeUp); window.removeEventListener('pointercancel', onSwipeCancel);
      anat?.destroy(); tip.hide();
    },
  };

  // ================================================================ anatomy: four PDFs, page by page
  function initAnatomy() {
    const box = q('[data-anat-chart]'), readout = q('[data-anat-readout]'), say = q('[data-anat-say]');
    if (!box) return null;
    const keys = $$('.cy-key[data-layer]', section);
    const A = { k: armed ? 0 : 4, pinned: null, hover: null, guide: null, touched: false, w: 0, rows: [], ribs: [], svg: null };
    let tween = null, trig = null, guideT = 0;
    const touch = () => { A.touched = true; if (A.guide) { A.guide = null; clearTimeout(guideT); } };

    const mk = (tag, attrs = {}, parent) => {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      if (parent) parent.append(n);
      return n;
    };

    function build() {
      const W = Math.max(280, Math.round(box.clientWidth));
      if (W === A.w && A.svg) return;
      A.w = W;
      const small = W < 640;
      const x0 = small ? 0 : 118, x1 = W - (small ? 0 : 218), pw = (x1 - x0) / 32;
      const rowH = small ? 24 : 30, gap = small ? 46 : 34, top = small ? 52 : 34;
      const yRow = (r) => top + r * (rowH + gap);
      const H = yRow(3) + rowH + 6;
      Object.assign(A, { x0, pw, rowH, yRow, small });
      box.textContent = '';
      const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'presentation' }, box);
      const defs = mk('defs', {}, svg);
      const pat = mk('pattern', { id: 'cy-hatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
      mk('rect', { width: 2.2, height: 6, fill: 'rgba(4,5,10,0.42)' }, pat);
      // page ruler
      const ax = mk('g', { class: 'an-axis' }, svg);
      const ay = top - (small ? 34 : 16);
      mk('line', { class: 'an-axis__base', x1: x0, x2: x0 + 32 * pw, y1: ay + 6, y2: ay + 6 }, ax);
      for (let p = 0; p <= 32; p++) mk('line', { x1: x0 + p * pw, x2: x0 + p * pw, y1: ay + 6, y2: ay + (p % 8 === 0 ? 11 : 8.5) }, ax);
      [1, 8, 16, 24, 32].forEach((p) => { const t = mk('text', { x: x0 + (p - 0.5) * pw, y: ay, 'text-anchor': 'middle' }, ax); t.textContent = p === 1 ? 'p. 1' : String(p); });
      if (!small) { const t = mk('text', { x: 0, y: ay }, ax); t.textContent = 'PDF PAGE'; }
      const gRib = mk('g', {}, svg), gRows = mk('g', {}, svg);
      A.rows = ANAT.map((row, r) => {
        const g = mk('g', {}, gRows);
        const lab = mk('text', { class: 'an-row-label', x: 0, y: small ? yRow(r) - 9 : yRow(r) + rowH / 2 + 4.5 }, g);
        lab.textContent = small ? `${row.name}  ·  ${row.note}` : row.name;
        if (!small) { const sub = mk('text', { class: 'an-row-sub', x: x1 + 16, y: yRow(r) + rowH / 2 + 3.5 }, g); sub.textContent = row.note.toUpperCase(); }
        const prev = ANAT[r - 1];
        const segs = row.segs.map(([id, a, b], si) => {
          const L = LAYER[id];
          let a0 = 0, b0 = 0;                         // inherited layout: where this layer sat in the previous report
          if (prev) {
            const old = prev.segs.find((s) => s[0] === id);
            if (old) { a0 = old[1]; b0 = old[2]; } else if (si === 1) { a0 = b0 = prev.segs[0][2]; } else { a0 = b0 = prev.pages; }
          }
          const sg = mk('g', { class: 'an-seg', 'data-layer': L.group }, g);
          const rect = mk('rect', { rx: 4, height: rowH, fill: L.color }, sg);
          const hatch = L.hatch ? mk('rect', { rx: 4, height: rowH, fill: 'url(#cy-hatch)' }, sg) : null;
          let text = null;
          const tw = L.label.length * 6.9 + 12;
          if (L.label && (b - a) * pw > tw) { text = mk('text', { 'text-anchor': 'middle' }, sg); text.textContent = L.label; }
          return { id, a, b, a0, b0, rect, hatch, text, g: sg };
        });
        return { g, lab, segs };
      });
      // ribbons: the same layer in consecutive reports
      A.ribs = [];
      for (let r = 1; r < ANAT.length; r++) {
        ANAT[r].segs.forEach(([id, a, b]) => {
          if (id === 'f') return;
          const old = ANAT[r - 1].segs.find((s) => s[0] === id);
          if (!old) return;
          const yb = yRow(r - 1) + rowH, yt = yRow(r), ym = (yb + yt) / 2;
          const X = (v) => (x0 + v * pw).toFixed(1);
          const d = `M${X(old[1])},${yb} C${X(old[1])},${ym} ${X(a)},${ym} ${X(a)},${yt} L${X(b)},${yt} C${X(b)},${ym} ${X(old[2])},${ym} ${X(old[2])},${yb} Z`;
          A.ribs.push({ r, el: mk('path', { class: 'an-rib', d, fill: LAYER[id].color, 'fill-opacity': 0.16, 'data-layer': LAYER[id].group, style: `--r:${r}` }, gRib) });
        });
      }
      A.svg = svg;
      svg.addEventListener('pointerover', (e) => { const s = e.target.closest?.('.an-seg'); if (s) { touch(); A.hover = s.dataset.layer; paintHL(); } });
      svg.addEventListener('pointerleave', () => { A.hover = null; paintHL(); });
      svg.addEventListener('click', (e) => { const s = e.target.closest?.('.an-seg'); touch(); setPinned(s && A.pinned !== s.dataset.layer ? s.dataset.layer : null); });
      render();
      paintHL();
    }

    function render() {
      const { x0, pw, rowH, yRow } = A;
      A.rows.forEach((row, r) => {
        const u = clamp(A.k - r);
        const uA = smooth(clamp(u / 0.42)), uB = smooth(clamp((u - 0.42) / 0.5));
        const y = r ? yRow(r - 1) + (yRow(r) - yRow(r - 1)) * uA : yRow(0);
        row.g.setAttribute('opacity', clamp(u * 3).toFixed(3));
        row.lab.setAttribute('opacity', clamp(u * 2 - 0.4).toFixed(3));
        row.segs.forEach((s) => {
          const a = r ? s.a0 + (s.a - s.a0) * uB : s.a * uB, b = r ? s.b0 + (s.b - s.b0) * uB : s.b * uB;
          const x = x0 + a * pw + 1, w = Math.max(0, (b - a) * pw - 2);
          for (const el of [s.rect, s.hatch]) if (el) { el.setAttribute('x', x.toFixed(1)); el.setAttribute('y', y.toFixed(1)); el.setAttribute('width', w.toFixed(1)); }
          if (s.text) {
            s.text.setAttribute('x', (x + w / 2).toFixed(1)); s.text.setAttribute('y', (y + rowH / 2 + 4).toFixed(1));
            s.text.setAttribute('opacity', clamp((u - 0.9) * 10).toFixed(2));
          }
        });
      });
      A.ribs.forEach((rb) => rb.el.setAttribute('opacity', clamp((A.k - rb.r - 0.85) * 6).toFixed(3)));
    }

    function paintHL() {
      const L = A.hover || A.pinned || A.guide;
      keys.forEach((k) => k.classList.toggle('is-hl', k.dataset.layer === L));
      if (!A.svg) return;
      if (L) A.svg.setAttribute('data-hl', L); else A.svg.removeAttribute('data-hl');
      A.rows.forEach((row) => row.segs.forEach((s) => s.g.classList.toggle('is-hl', LAYER[s.id].group === L)));
      A.ribs.forEach((rb) => rb.el.classList.toggle('is-hl', rb.el.dataset.layer === L));
      if (readout) readout.innerHTML = L ? READOUT[L] : READ0;
    }
    function setPinned(L) {
      A.pinned = L;
      keys.forEach((k) => k.setAttribute('aria-pressed', String(k.dataset.layer === L)));
      paintHL();
    }
    keys.forEach((k) => {
      // the readout itself is not a live region (the guide and hovers change it): a pin by the visitor is spoken
      k.addEventListener('click', () => { touch(); setPinned(A.pinned === k.dataset.layer ? null : k.dataset.layer); if (say && readout) say.textContent = readout.textContent; });
      k.addEventListener('pointerenter', () => { touch(); A.hover = k.dataset.layer; paintHL(); });
      k.addEventListener('pointerleave', () => { A.hover = null; paintHL(); });
    });

    build();
    const ro = new ResizeObserver(debounce(() => build(), 160));
    ro.observe(box);
    // once the four reports have assembled, follow the reprinted Cycle PRIME layer through them for a moment
    // (the chapter's point: each report carries the last one), unless the visitor is already exploring
    function guide() {
      if (A.touched) return;
      A.guide = 'P'; paintHL();
      guideT = setTimeout(() => { A.guide = null; paintHL(); }, 3400);
    }
    if (armed && ST) {
      // the reports assemble once the chart is really on screen (a jump that only passes over it leaves
      // the assembly for the visitor's return)
      trig = onceOnScreen(ST, box, 'top 88%', () => { tween = gsap.to(A, { k: 4, duration: 2.6, delay: 0.15, ease: 'power2.inOut', onUpdate: render, onComplete: guide }); });
    } else { A.k = 4; render(); }
    return { destroy() { ro.disconnect(); trig?.kill(); tween?.kill(); clearTimeout(guideT); } };
  }
}
