// Chapter 07 — CrossDL derivatives · the derivative cascade, the CrossDL ring, △(A, B, C).
//
// 1. Derivative cascade. The nine-state DLCosmos of CROSSDL_DERIVATIVES (I pp. 1–2): six core
//    nodes A–F, every ordered pair linked, terminal points G, H, I beside A, C, E — 36 matrices
//    M_XY (x_X into node Y). Choosing M_UV sends the direct term [x_U(M)] into V, then one
//    indirect term M_XY ∂x_X/∂M_UV along every link (37 terms, 9 σ′), and InnerConvergence
//    sweeps the nine sensitivities in the documented step order (x_A … x_F, terminal triple)
//    until ‖Δ‖∞ < 1e-6. Sweeps use an illustrative scalar toy (σ = tanh, ⊕ = +, seeded random
//    M). The inspector typesets the derivative live with KaTeX in the documents' notation;
//    "II" shows the page shape of the nested x_F of CROSSDL_DERIVATIVES_II.
// 2. CrossDL ring (CREATION_CONSTRUCTION_CYCLE_2_PRIME pp. 12–14): Clock, then StarShock.
// 3. Cross-backpropagation on △(A, B, C) (same file, p. 12).

import { createStage } from '../core/stage.js';
import { clamp, lerp, damp, TAU, rng, bindRange, bindSeg, el, $, $$, isTouch, tip } from '../core/utils.js';
import { seen as inView } from './_offscreen.js'; // (crossdl's equations use `seen` for lit terms)

// ------------------------------------------------------------------ the system (I p. 2)
const NODES = 'ABCDEFGHI'.split('');
const IDX = Object.fromEntries(NODES.map((n, i) => [n, i]));
const INPUTS = { A: 'BCDGEF', B: 'ACDEF', C: 'ABDHEF', D: 'ABCEF', E: 'ABCIDF', F: 'ABCDE', G: 'A', H: 'C', I: 'E' };
const EDGES = [];
for (const V of NODES) for (const U of INPUTS[V]) EDGES.push({ k: U + V, U, V, u: IDX[U], v: IDX[V], sat: IDX[U] > 5 || IDX[V] > 5 });
const NE = EDGES.length; // 36
const EK = Object.fromEntries(EDGES.map((e, i) => [e.k, i]));
const OUTS = NODES.map((n) => EDGES.flatMap((e, i) => (e.U === n ? [i] : [])));
const INS = NODES.map((n) => EDGES.flatMap((e, i) => (e.V === n ? [i] : [])));

// ------------------------------------------------------------------ where each matrix sits in the documents
const table = (s) => Object.fromEntries(s.split(' ').map((t) => [t.slice(0, 2), t.slice(2)]));
// derivative blocks of I (pp. 2–54), in the printed order; M_CA is printed again on pp. 53–54
const BLOCK = table('BA2–3 CA4–5 DA5–6 GA6–7 EA8–9 FA9–10 AB11–12 CB12–13 DB13–14 EB15–16 FB16–17 AC18–19 BC19–20 DC20–21 HC22–23 EC23–24 FC25–26 AD26–27 BD27–28 CD29–30 ED30–31 FD32–33 AE33–34 BE34–35 CE36–37 IE37–38 DE39–40 FE40–41 AF41–42 BF43–44 CF44–45 DF46–47 EF47–48 AG48–49 CH50–51 EI51–52');
const ORDER = Object.keys(BLOCK);
// InnerConvergence (I pp. 54–103): first step number @ pages
const INNER = table('BA1@54–55 CA8@55–56 GA15@57–58 EA22@58–59 FA29@60–61 AB36@61–62 CB43@62–63 DB50@64–65 EB57@65–66 FB64@66–68 AC71@68–69 BC78@69–70 DC85@71–72 HC92@72–73 EC99@74–75 FC106@75–76 AD113@76–77 BD120@78–79 CD127@79–80 ED133@81–82 FD140@82–83 AE147@83–84 BE154@85–86 CE161@86–87 IE168@88–89 DE175@89–90 FE182@90–91 AF189@92–93 BF196@93–94 CF203@95–96 DF210@96–97 EF217@97–98 AG224@99–100 CH231@100–101 EI238@102–103');
// one page per matrix in II (pp. 5–41)
const PAGE2 = table('BA5 CA6 DA7 EA8 FA9 GA10 AB11 CB12 DB13 EB14 FB15 BC16 AC17 HC18–19 DC20 EC21 FC22 AD23 BD24 CD25 ED26 FD27 AE28 BE29 CE30 IE31 FE32 AG33 CH34 EI35–36 AF37 BF38 CF39 DF40 EF41');
const FLAG = {
  CA: 'Printed twice in document I: pp. 4–5, and again on pp. 53–54.',
  GA: 'In document I this block is announced as “M_DA” (p. 6); InnerConvergence repeats the slip at step 15.',
  DA: 'InnerConvergence has no M_DA block: its slot, step 15, holds M_GA.',
  CD: 'In InnerConvergence the step for the three terminal points of this block carries no number.',
};
const FROW = 'Missing from the tuple M printed in document I (p. 2); listed in document II (p. 2).';
const pg = (v) => `${String(v).includes('–') ? 'pp.' : 'p.'} ${v}`;

// ------------------------------------------------------------------ illustrative toy: scalar states, σ = tanh, ⊕ = +
const TOY = (() => {
  const r = rng(5);
  const W = Float64Array.from(EDGES, () => 0.65 * (2 * r() - 1));
  const b = Float64Array.from(NODES, () => 0.8 * (2 * r() - 1));
  const x = new Float64Array(9);
  for (let it = 0; it < 400; it++) for (let y = 0; y < 9; y++) { let a = b[y]; for (const i of INS[y]) a += W[i] * x[EDGES[i].u]; x[y] = Math.tanh(a); }
  return { W, x, sp: x.map((v) => 1 - v * v) };
})();

function sweepsFor(ei) {
  const e = EDGES[ei], d = new Float64Array(9), snaps = [], res = [];
  for (let k = 0; k < 40; k++) {
    let r = 0;
    for (let j = 0; j < 7; j++) {
      for (let y = j < 6 ? j : 6; y <= (j < 6 ? j : 8); y++) {
        let a = y === e.v ? TOY.x[e.u] : 0;
        for (const i of INS[y]) a += TOY.W[i] * d[EDGES[i].u];
        const nv = TOY.sp[y] * a;
        r = Math.max(r, Math.abs(nv - d[y])); d[y] = nv;
      }
      snaps.push(Float64Array.from(d));
    }
    res.push(r);
    if (r < 1e-6) break;
  }
  const mag = Float32Array.from(EDGES, (ed, i) => Math.abs(TOY.W[i] * d[ed.u]) + (i === ei ? Math.abs(TOY.x[e.u]) : 0));
  const mm = Math.max(...mag) || 1, dm = Math.max(...d.map(Math.abs)) || 1;
  return { snaps, res, n: res.length, final: d, mag: mag.map((v) => v / mm), dmax: dm };
}

// ------------------------------------------------------------------ cascade plans (timings in seconds)
const DIRECT = 0.75, HOP = 0.62;
function planFirst(ei) {
  const e = EDGES[ei], T = new Float32Array(9).fill(1e9), dep = new Int8Array(9).fill(-1), done = new Uint8Array(9);
  const evs = [{ e: ei, t0: 0, t1: DIRECT, kind: 0, d: 0 }];
  T[e.v] = DIRECT; dep[e.v] = 0;
  for (;;) {
    let b = -1;
    for (let i = 0; i < 9; i++) if (!done[i] && T[i] < 1e9 && (b < 0 || T[i] < T[b])) b = i;
    if (b < 0) break;
    done[b] = 1;
    OUTS[b].forEach((oi, k) => {
      const t0 = T[b] + 0.05 * k, t1 = t0 + HOP, y = EDGES[oi].v;
      evs.push({ e: oi, t0, t1, kind: 1, d: dep[b] });
      if (!done[y] && t1 < T[y]) { T[y] = t1; dep[y] = dep[b] + 1; }
    });
  }
  return { evs, T, dep, end: Math.max(...evs.map((v) => v.t1)), terms: evs.length, sig: 9, maxDep: Math.max(...dep) };
}
function planNested(ei) {
  const e = EDGES[ei], T = new Float32Array(9).fill(1e9), dep = new Int8Array(9).fill(-1), evs = [];
  T[IDX.F] = 0.12; dep[IDX.F] = 0;
  'ABCDE'.split('').forEach((Y, b) => {
    const oi = EK[`${Y}F`], t1 = 0.8 + 0.1 * b, yi = IDX[Y];
    evs.push({ e: oi, t0: t1 - 0.6, t1, kind: oi === ei ? 2 : 3, d: 0 });
    T[yi] = Math.min(T[yi], t1); dep[yi] = 1;
    INS[yi].forEach((ii, k) => {
      const t0 = 1.05 + 0.17 * b + 0.04 * k, x = EDGES[ii].u;
      evs.push({ e: ii, t0, t1: t0 + 0.6, kind: ii === ei ? 2 : 4, d: 1 });
      if (dep[x] < 0) { dep[x] = 2; T[x] = t0 + 0.6; }
    });
  });
  return { evs, T, dep, end: Math.max(...evs.map((v) => v.t1)), terms: 28, sig: 6, maxDep: 2 };
}

// ------------------------------------------------------------------ TeX in the documents' notation
const LIME = '#c3ff4a', HOT = '#ff8fe8', DIM = '#7d86a3'; // DIM: terms not reached yet, still 4.5:1 on the panel
const xs = (n) => `\\mathbf{x}_${n}(\\mathbf{M})`;
const Ms = (a, b) => `\\mathbf{M}_{${a}${b}}`;
const dfr = (n, k, t = 'frac') => `\\${t}{\\partial\\mathbf{x}_${n}(\\mathbf{M})}{\\partial\\mathbf{M}_{${k}}}`;
const tint = (c, s) => (c ? `\\textcolor{${c}}{${s}}` : s);
/** join terms with ⊕, n per line, inside an aligned block */
const rows = (list, n, ind = '\\qquad') => list.reduce((acc, t, i) => acc + (i === 0 ? '' : i % n === 0 ? `\\\\&${ind}\\oplus ` : '\\oplus ') + t, '');

// Layouts tried in turn until the equation fits its box (no sideways scrolling at any width):
// "aligned" keeps the left-hand side beside the terms; "stack" puts it on its own line and
// starts every row at the left edge, which frees the width of ∂x/∂M for the terms.
const CFG_I = [{ stack: false, n: 2 }, { stack: false, n: 1 }, { stack: true, n: 1 }];
const CFG_II = [{ stack: false, n: 3 }, { stack: true, n: 3 }, { stack: true, n: 2 }, { stack: true, n: 2, tight: true }, { stack: true, n: 1, tight: true }];
function texFirst(Y, ei, seen, hot, cfg = CFG_I[0]) {
  const e = EDGES[ei], ins = INPUTS[Y].split(''), y = IDX[Y], sig = seen(-2 - y) ? '' : DIM;
  const arg = ins.map((X) => tint(sig, `${Ms(X, Y)}${xs(X)}`));
  const terms = ins.map((X) => {
    const i = EK[X + Y], c = i === hot ? HOT : seen(i) ? '' : DIM;
    const t = `${Ms(X, Y)}${dfr(X, e.k)}`;
    if (i !== ei) return tint(c, t);
    const dir = tint(seen(-1) ? LIME : DIM, `[${xs(X)}]`);
    return `\\bigl(${dir}+${tint(c, t)}\\bigr)`;
  });
  const open = tint(sig, "\\sigma'\\bigl("), close = tint(sig, '\\bigr)');
  if (ins.length === 1) {
    return cfg.stack ? `\\begin{aligned}&${dfr(Y, e.k)}=${open}${arg[0]}${close}\\\\&\\quad\\cdot\\bigl(${terms[0]}\\bigr)\\end{aligned}`
      : `${dfr(Y, e.k)}=${open}${arg[0]}${close}\\cdot\\bigl(${terms[0]}\\bigr)`;
  }
  if (cfg.stack) return `\\begin{aligned}&${dfr(Y, e.k)}=${open}${rows(arg, 1, '\\quad')}${close}\\\\&\\quad\\cdot\\Bigl(${rows(terms, 1, '\\qquad')}\\Bigr)\\end{aligned}`;
  return `\\begin{aligned}${dfr(Y, e.k)}&=${open}${rows(arg, 2)}${close}\\\\&\\quad\\cdot\\Bigl(${rows(terms, cfg.n)}\\Bigr)\\end{aligned}`;
}
function texNested(ei, seen, cfg = CFG_II[0]) {
  const e = EDGES[ei];
  const br = 'ABCDE'.split('').map((Y) => {
    const terms = INPUTS[Y].split('').map((X) => {
      const i = EK[X + Y], t = `${Ms(X, Y)}\\tfrac{\\partial\\mathbf{x}_${X}}{\\partial\\mathbf{M}_{${e.k}}}`;
      return tint(seen(i) ? '' : DIM, i === ei ? `\\bigl(${t}+\\textcolor{${LIME}}{${xs(X)}}\\bigr)` : t);
    });
    let s = `${Ms(Y, 'F')}\\,\\sigma'_{${Y}}(\\cdot)\\cdot\\bigl(${rows(terms, cfg.n, cfg.tight ? '\\qquad' : '\\qquad\\quad')}\\bigr)`;
    if (e.V === 'F' && e.U === Y) s += `+\\textcolor{${LIME}}{\\sigma_{${Y}}(\\cdot)}`;
    return s;
  });
  const outer = `\\sigma'\\Bigl(\\textstyle\\bigoplus_{Y}\\mathbf{M}_{YF}\\,\\sigma_{Y}(\\cdot)\\Bigr)`;
  // stacked: the outer σ′ on the first line, one branch σ′_Y per line below it, each branch's inner factors indented
  const bi = cfg.tight ? '\\enspace' : '\\quad';
  if (cfg.stack) return `\\begin{aligned}&${dfr('F', e.k)}=${outer}\\cdot\\Bigl(\\\\&${bi}${br.join(`\\\\&${bi}\\oplus `)}\\Bigr)\\end{aligned}`;
  return `\\begin{aligned}${dfr('F', e.k)}&=${outer}\\\\&\\quad\\cdot\\Bigl(${br.join('\\\\&\\qquad\\oplus ')}\\Bigr)\\end{aligned}`;
}
function plainFirst(Y, ei) {
  const e = EDGES[ei];
  const t = INPUTS[Y].split('').map((X) => (X === e.U && Y === e.V ? `([x_${X}] + M_${X}${Y} ∂x_${X}/∂M_${e.k})` : `M_${X}${Y} ∂x_${X}/∂M_${e.k}`));
  return `∂x_${Y}/∂M_${e.k} = σ′(…) · (${t.join(' ⊕ ')})`;
}

let katexP = null;
function loadKatex() {
  if (window.katex) return Promise.resolve(window.katex);
  if (katexP) return katexP;
  katexP = new Promise((resolve) => {
    const src = new URL('../../vendor/katex/katex.min.js', import.meta.url).href;
    let s = Array.from(document.scripts).find((x) => x.src === src);
    if (!s) { s = document.createElement('script'); s.src = src; s.async = true; document.head.append(s); }
    s.addEventListener('load', () => resolve(window.katex || null));
    s.addEventListener('error', () => resolve(null));
    setTimeout(() => resolve(window.katex || null), 8000);
  });
  return katexP;
}

// ------------------------------------------------------------------ canvas helpers
const RGB = { lime: [195, 255, 74], cyan: [77, 243, 255], violet: [140, 107, 255], magenta: [255, 79, 216], white: [238, 241, 250], amber: [255, 181, 71], ink: [125, 134, 163] };
const DEPTH = [RGB.cyan, RGB.violet, RGB.magenta, RGB.magenta];
const KIND = (ev) => (ev.kind === 0 || ev.kind === 2 ? RGB.lime : ev.kind === 1 ? DEPTH[Math.min(3, ev.d)] : ev.kind === 3 ? RGB.cyan : RGB.violet);
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const sprites = new Map();
function sprite(c) {
  const key = c.join();
  if (sprites.has(key)) return sprites.get(key);
  const s = document.createElement('canvas'); s.width = s.height = 48;
  const g = s.getContext('2d'), gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, rgba(c, 0.95)); gr.addColorStop(0.45, rgba(c, 0.28)); gr.addColorStop(1, rgba(c, 0));
  g.fillStyle = gr; g.fillRect(0, 0, 48, 48);
  sprites.set(key, s);
  return s;
}
function blot(g, c, x, y, size, a) { if (a <= 0.01) return; g.globalAlpha = Math.min(1, a); g.drawImage(sprite(c), x - size / 2, y - size / 2, size, size); g.globalAlpha = 1; }
const qp = (G, o, t, out) => { const u = 1 - t; out[0] = u * u * G[o] + 2 * u * t * G[o + 2] + t * t * G[o + 4]; out[1] = u * u * G[o + 1] + 2 * u * t * G[o + 3] + t * t * G[o + 5]; return out; };
function head(g, x, y, ang, s) { g.beginPath(); g.moveTo(x, y); g.lineTo(x - s * Math.cos(ang - 0.45), y - s * Math.sin(ang - 0.45)); g.moveTo(x, y); g.lineTo(x - s * Math.cos(ang + 0.45), y - s * Math.sin(ang + 0.45)); g.stroke(); }
/** text with subscript (and optional superscript) on canvas */
function subText(g, base, sub, x, y, size, sup = '') {
  g.font = `500 ${size}px "JetBrains Mono", monospace`;
  const w0 = g.measureText(base).width;
  g.font = `500 ${size * 0.72}px "JetBrains Mono", monospace`;
  const ws = g.measureText(sub).width, wp = sup ? g.measureText(sup).width : 0, w = w0 + Math.max(ws, wp);
  let x0 = g.textAlign === 'center' ? x - w / 2 : g.textAlign === 'right' ? x - w : x;
  const al = g.textAlign; g.textAlign = 'left';
  g.font = `500 ${size}px "JetBrains Mono", monospace`; g.fillText(base, x0, y);
  x0 += w0; g.font = `500 ${size * 0.72}px "JetBrains Mono", monospace`; g.fillText(sub, x0, y + size * 0.3);
  if (sup) g.fillText(sup, x0, y - size * 0.42);
  g.textAlign = al;
  return w;
}
const fmtE = (v) => (v >= 0.01 ? v.toFixed(3) : v.toExponential(1).replace('e-', 'e−'));

// ==================================================================== 1 · derivative cascade
function initCascade(section, { reduced, touch }) {
  const root = $('#crossdl-cascade', section);
  const stageEl = root && $('.cdl-stage', root), canvas = stageEl && $('canvas', stageEl), insp = root && $('.cdl-insp', root);
  if (!root || !stageEl || !canvas || !insp) return null;
  const o = (k) => $(`[data-o="${k}"]`, root);
  const hudEl = Object.fromEntries($$('[data-hud]', root).map((n) => [n.dataset.hud, n]));
  const gridEl = $('[data-cdl-grid]', root), liveEl = $('[data-cdl-live]', root), refrainEl = $('[data-cdl-refrain]', root);
  const autoBtn = $('[data-act="auto"]', root), hintEl = $('[data-cdl-hint]', root);
  if (hintEl && touch) hintEl.textContent = 'Tap a link to differentiate by its matrix · tap a node to read its equation';

  const S = {
    sel: EK.BA, order: 'I', focus: IDX.A, hoverE: -1, hoverN: -1, auto: !reduced, started: false,
    phase: 'idle', clock: 0, sweepPos: 0, hold: 0, pulse: 0, down: null, intro: reduced ? 1 : 0,
    cx: 0, cy: 0, R: 100, r: 14, rs: 10, w: 1, h: 1,
  };
  let plan = planFirst(S.sel), sw = sweepsFor(S.sel);
  const P = new Float32Array(18), G = new Float32Array(NE * 6), HIT = new Float32Array(NE * 26);
  const glow = new Float32Array(NE), glowT = new Float32Array(NE), flash = new Float32Array(NE), arr = new Uint8Array(NE);
  const ecol = EDGES.map(() => RGB.violet), nodeOn = new Float32Array(9), nflash = new Float32Array(9), dShow = new Float32Array(9);
  const SEED = Float32Array.from(EDGES, (_, i) => (i * 0.6180339) % 1);
  let directOn = false, arrivals = 0, innerN = 0, stepIdx = -1, cells = [], tabs = [], stepLis = [];
  const heads = { r: {}, c: {} };
  let eqQueued = false, eqKey = '', fitKey = '', fitIdx = 0;
  const tmp = [0, 0];

  const stage = createStage(stageEl, { canvas, draw, onResize: layout, onPointer });

  // ---------------------------------------------------------------- layout
  function layout(s) {
    const overlay = getComputedStyle(insp).position === 'absolute';
    // wide screens: CSS already ends the canvas left of the inspector; reserve only what still lies under it
    const reserve = overlay ? clamp(s.w - (stageEl.clientWidth - insp.offsetWidth - 28), 0, insp.offsetWidth + 28) : 0;
    const aw = Math.max(200, s.w - reserve), top = s.w < 560 ? 64 : 78, bot = s.h - (s.w < 560 ? 64 : 58);
    S.r = clamp(Math.min(aw, bot - top) * 0.034, 11, 19); S.rs = S.r * 0.74;
    S.R = Math.max(40, Math.min((bot - top - 2 * S.r) / 2.62, (aw - 2 * S.r - 16) / 2.8));
    S.cx = aw / 2 + (overlay ? 6 : 0);
    S.cy = top + S.r + 1.6 * S.R + Math.max(0, (bot - top - 2 * S.r - 2.6 * S.R) / 2);
    for (let i = 0; i < 9; i++) {
      const sat = i > 5, a = (-90 + 60 * (sat ? [0, 2, 4][i - 6] : i)) * Math.PI / 180, rr = sat ? 1.6 * S.R : S.R;
      P[i * 2] = S.cx + rr * Math.cos(a); P[i * 2 + 1] = S.cy + rr * Math.sin(a);
    }
    EDGES.forEach((e, i) => {
      const x0 = P[e.u * 2], y0 = P[e.u * 2 + 1], x1 = P[e.v * 2], y1 = P[e.v * 2 + 1];
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
      const r0 = (e.u > 5 ? S.rs : S.r) + 3, r1 = (e.v > 5 ? S.rs : S.r) + 6, bend = e.sat ? 0.2 : 0.12;
      const o6 = i * 6;
      G[o6] = x0 + ux * r0; G[o6 + 1] = y0 + uy * r0; G[o6 + 4] = x1 - ux * r1; G[o6 + 5] = y1 - uy * r1;
      G[o6 + 2] = (x0 + x1) / 2 - dy * bend; G[o6 + 3] = (y0 + y1) / 2 + dx * bend;
      for (let k = 0; k <= 12; k++) { qp(G, o6, k / 12, tmp); HIT[i * 26 + k * 2] = tmp[0]; HIT[i * 26 + k * 2 + 1] = tmp[1]; }
    });
    S.w = s.w; S.h = s.h;
    queueEq();
  }

  // ---------------------------------------------------------------- selection + playback
  function select(ei, { user = false, refrain = false } = {}) {
    if (ei == null || ei < 0 || ei >= NE) return;
    if (user && S.auto) setAuto(false);
    S.sel = ei; S.focus = EDGES[ei].v; S.started = true; S.intro = 1;
    if (S.order === 'II') S.focus = IDX.F;
    plan = S.order === 'II' ? planNested(ei) : planFirst(ei);
    sw = sweepsFor(ei);
    S.clock = 0; S.sweepPos = 0; S.hold = 0; S.pulse = 1; stepIdx = -1; arrivals = 0; innerN = 0; directOn = false;
    glowT.fill(0); arr.fill(0); nodeOn.fill(0); dShow.fill(0);
    if (S.order === 'II') EDGES.forEach((e, i) => { glowT[i] = e.V === 'F' || 'ABCDE'.includes(e.V) ? 0.12 : 0; });
    S.phase = 'cascade';
    if (reduced) finishCascade();
    cells.forEach((c, i) => { c.setAttribute('aria-pressed', String(i === ei)); if (i === ei) c.classList.add('is-seen'); });
    showRefrain(refrain ? ei : -1);
    renderInspector(); queueEq(); renderSteps(); renderSpark(reduced ? sw.n : 0); renderHud();
    const e = EDGES[ei];
    if (liveEl && (user || reduced || !S.auto)) liveEl.textContent = `Differentiating by M ${e.k}: it carries x ${e.U} into node ${e.V}. ${S.order === 'II' ? 'Nested x F, document II.' : `Nine equations, ${plan.terms} terms.`}`;
    stage.invalidate();
  }
  function finishCascade() {
    for (const ev of plan.evs) arrive(ev, true);
    nodeOn.fill(1); S.clock = plan.end + 0.01; S.phase = 'settled'; S.hold = 0;
    if (S.order === 'I') { S.sweepPos = sw.n * 7; dShow.set(sw.final); EDGES.forEach((_, i) => { glowT[i] = 0.34 + 0.66 * Math.sqrt(sw.mag[i]); }); }
  }
  function arrive(ev, silent = false) {
    arrivals++;
    if (ev.kind === 0) directOn = true;
    if (ev.kind === 4 || (ev.kind === 2 && EDGES[ev.e].V !== 'F')) innerN++;
    arr[ev.e] = 1; glowT[ev.e] = 1; ecol[ev.e] = KIND(ev); flash[ev.e] = 1;
    const v = EDGES[ev.e].v;
    if (!silent) {
      nflash[v] = 1;
      hudEl.big?.animate?.([{ color: '#f1ffd0', textShadow: '0 0 30px rgba(195,255,74,.9)' }, { color: '#eef1fa', textShadow: '0 0 26px rgba(140,107,255,.75)' }], { duration: 380, easing: 'ease-out' });
      if (v === S.focus || S.order === 'II') queueEq();
    }
  }
  function setAuto(on) {
    S.auto = !!on && !reduced;
    if (!autoBtn) return;
    const l = $('[data-o="auto-l"]', autoBtn);
    if (reduced) { autoBtn.removeAttribute('aria-pressed'); if (l) l.textContent = 'Next block →'; return; }
    autoBtn.setAttribute('aria-pressed', String(S.auto)); if (l) l.textContent = S.auto ? 'Playing the tables' : 'Play the tables';
  }
  function next() {
    const k = EDGES[S.sel].k, i = ORDER.indexOf(k);
    select(EK[ORDER[(i + 1) % ORDER.length]], { refrain: true });
  }
  let refrainTimer = 0;
  function showRefrain(ei) {
    if (!refrainEl) return;
    clearTimeout(refrainTimer);
    if (ei < 0) { refrainEl.classList.remove('is-on'); return; }
    const k = EDGES[ei].k;
    refrainEl.innerHTML = `“Use the structure in the equations for ease in taking derivatives.” → <b>M<sub>${k}</sub></b><cite title="CROSSDL_DERIVATIVES.pdf">CD · the refrain between blocks · next block pp. ${BLOCK[k]}</cite>`;
    refrainEl.classList.add('is-on');
    refrainTimer = setTimeout(() => refrainEl.classList.remove('is-on'), 3600);
  }

  // ---------------------------------------------------------------- per-frame state
  const STEP_DUR = (j) => (j < 7 ? 0.12 : 0.065);
  function step(dt) {
    S.pulse = Math.max(0, S.pulse - dt * 0.8);
    for (let i = 0; i < NE; i++) { glow[i] = damp(glow[i], glowT[i], 6, dt); flash[i] = Math.max(0, flash[i] - dt * 2.2); }
    for (let n = 0; n < 9; n++) nflash[n] = Math.max(0, nflash[n] - dt * 2.4);
    if (S.phase === 'intro') {
      S.intro = Math.min(1, S.intro + dt / 1.8);
      if (S.intro >= 1) select(EK.BA);
    } else if (S.phase === 'cascade') {
      const before = S.clock; S.clock += dt;
      for (const ev of plan.evs) if (ev.t1 > before && ev.t1 <= S.clock) arrive(ev);
      for (let n = 0; n < 9; n++) if (plan.T[n] <= S.clock && nodeOn[n] === 0) { nodeOn[n] = 1; markTab(n); }
      if (S.clock > plan.end + 0.35) {
        if (S.order === 'I') { S.phase = 'sweep'; S.sweepPos = 0; } else { S.phase = 'settled'; S.hold = 0; }
      }
    } else if (S.phase === 'sweep') {
      S.sweepPos += dt / STEP_DUR(Math.floor(S.sweepPos));
      const total = sw.n * 7, j = Math.min(total - 1, Math.floor(S.sweepPos));
      if (j !== stepIdx) {
        stepIdx = j; const sj = j % 7;
        for (let y = sj < 6 ? sj : 6; y <= (sj < 6 ? sj : 8); y++) { nflash[y] = 1; for (const i of INS[y]) flash[i] = Math.max(flash[i], 0.9); }
        renderSteps(sj); if (sj === 6) renderSpark(Math.floor(j / 7) + 1);
      }
      const snap = sw.snaps[j];
      for (let n = 0; n < 9; n++) dShow[n] = damp(dShow[n], snap[n], 14, dt);
      if (S.sweepPos >= total) {
        S.phase = 'settled'; S.hold = 0; renderSteps(-1); renderSpark(sw.n);
        EDGES.forEach((_, i) => { glowT[i] = 0.34 + 0.66 * Math.sqrt(sw.mag[i]); });
      }
    } else if (S.phase === 'settled') {
      S.hold += dt;
      if (S.order === 'I') for (let n = 0; n < 9; n++) dShow[n] = damp(dShow[n], sw.final[n], 6, dt);
      if (S.auto && S.hold > 3.4) next();
    }
    renderHud();
  }

  // ---------------------------------------------------------------- drawing
  function draw(g, t, dt, s) {
    step(reduced ? 0 : dt);
    g.clearRect(0, 0, s.w, s.h);
    drawBack(g, t);
    drawEdges(g, t);
    drawPackets(g, t);
    drawNodes(g, t);
    drawLabels(g);
  }
  function drawBack(g, t) {
    g.save();
    g.strokeStyle = 'rgba(140,107,255,0.10)'; g.lineWidth = 1; g.setLineDash([2, 7]); g.lineDashOffset = reduced ? 0 : -t * 6;
    g.beginPath(); g.arc(S.cx, S.cy, S.R, 0, TAU); g.stroke();
    g.beginPath(); g.arc(S.cx, S.cy, 1.6 * S.R, 0, TAU); g.stroke();
    g.setLineDash([]);
    const size = S.R * (1.05 + 0.08 * S.pulse);
    g.font = `400 ${size}px "Noto Sans Math", "Inter", serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = `rgba(140,107,255,${0.05 + 0.08 * S.pulse})`;
    g.fillText('∂', S.cx, S.cy + size * 0.04);
    g.restore();
  }
  function edgeIn(i) { return S.intro >= 1 ? 1 : clamp((S.intro - 0.22) * 2.1 - i * 0.012); }
  const backOut = (p) => 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;
  function edgeOn(i) {
    if (S.order !== 'II') return 1;
    const e = EDGES[i];
    return e.V === 'F' || 'ABCDE'.includes(e.V) ? 1 : 0.25;
  }
  function drawEdges(g, t) {
    g.lineCap = 'round';
    for (let i = 0; i < NE; i++) {
      const o6 = i * 6, k = edgeOn(i), hov = i === S.hoverE, et = edgeIn(i);
      if (et <= 0) continue;
      g.strokeStyle = `rgba(140,107,255,${(0.11 + (hov ? 0.4 : 0) + (et < 1 ? 0.3 * (1 - et) : 0)) * k})`; g.lineWidth = hov ? 1.6 : 1;
      if (et < 1) {
        g.beginPath(); g.moveTo(G[o6], G[o6 + 1]);
        for (let j = 1; j <= 10; j++) { qp(G, o6, (et * j) / 10, tmp); g.lineTo(tmp[0], tmp[1]); }
        g.stroke(); g.globalCompositeOperation = 'lighter'; blot(g, EDGES[i].sat ? RGB.cyan : RGB.violet, tmp[0], tmp[1], 16, 0.9); g.globalCompositeOperation = 'source-over';
        continue;
      }
      g.beginPath(); g.moveTo(G[o6], G[o6 + 1]); g.quadraticCurveTo(G[o6 + 2], G[o6 + 3], G[o6 + 4], G[o6 + 5]); g.stroke();
      if (hov) { const a = Math.atan2(G[o6 + 5] - G[o6 + 3], G[o6 + 4] - G[o6 + 2]); head(g, G[o6 + 4], G[o6 + 5], a, 7); }
    }
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < NE; i++) {
      const a = glow[i] * edgeOn(i) + flash[i] * 0.6;
      if (a < 0.02) continue;
      const o6 = i * 6, c = ecol[i];
      g.strokeStyle = rgba(c, Math.min(0.95, 0.15 + 0.6 * a)); g.lineWidth = 1 + 1.6 * a;
      g.beginPath(); g.moveTo(G[o6], G[o6 + 1]); g.quadraticCurveTo(G[o6 + 2], G[o6 + 3], G[o6 + 4], G[o6 + 5]); g.stroke();
      if (a > 0.3) { g.lineWidth = 1.2; const ang = Math.atan2(G[o6 + 5] - G[o6 + 3], G[o6 + 4] - G[o6 + 2]); head(g, G[o6 + 4], G[o6 + 5], ang, 6); }
    }
    // the selected matrix: a bright dashed sheath
    if (S.phase === 'idle' || S.phase === 'intro') { g.globalCompositeOperation = 'source-over'; return; }
    const o6 = S.sel * 6;
    g.setLineDash([3, 5]); g.lineDashOffset = reduced ? 0 : -t * 18;
    g.strokeStyle = rgba(RGB.lime, 0.85); g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(G[o6], G[o6 + 1]); g.quadraticCurveTo(G[o6 + 2], G[o6 + 3], G[o6 + 4], G[o6 + 5]); g.stroke();
    g.setLineDash([]);
    g.globalCompositeOperation = 'source-over';
  }
  function drawPackets(g, t) {
    g.globalCompositeOperation = 'lighter';
    if (S.phase === 'cascade' && !reduced) {
      for (const ev of plan.evs) {
        const p = (S.clock - ev.t0) / (ev.t1 - ev.t0);
        if (p <= 0 || p >= 1) continue;
        const c = KIND(ev), big = ev.kind === 0 || ev.kind === 2, o6 = ev.e * 6, e = easeIO(p);
        for (let k = 3; k >= 0; k--) {
          const tt = e - k * 0.045; if (tt < 0) continue;
          qp(G, o6, tt, tmp); blot(g, c, tmp[0], tmp[1], (big ? 30 : 22) * (1 - k * 0.18), (1 - k * 0.24) * (edgeOn(ev.e) * 0.8 + 0.2));
        }
      }
    } else if (S.phase === 'settled' && !reduced) {
      for (let i = 0; i < NE; i++) {
        const m = S.order === 'I' ? sw.mag[i] : 0.35 * (edgeOn(i) > 0.5 ? 1 : 0);
        if (m < 0.04) continue;
        const ph = (t * (0.18 + 0.45 * m) + SEED[i]) % 1;
        qp(G, i * 6, ph, tmp); blot(g, ecol[i], tmp[0], tmp[1], 10 + 16 * m, 0.25 + 0.7 * m);
      }
    }
    g.globalCompositeOperation = 'source-over';
  }
  function drawNodes(g, t) {
    const e = EDGES[S.sel];
    for (let n = 0; n < 9; n++) {
      const x = P[n * 2], y = P[n * 2 + 1], r = n > 5 ? S.rs : S.r, on = nodeOn[n], dep = plan.dep[n];
      const c = dep < 0 ? RGB.ink : S.order === 'II' ? [RGB.lime, RGB.cyan, RGB.violet][dep] || RGB.violet : DEPTH[Math.min(3, dep)];
      const pop = S.intro >= 1 ? 1 : backOut(clamp(S.intro * 2.4 - n * 0.1));
      if (pop <= 0.02) continue;
      const hov = n === S.hoverN, rr = r * pop * (hov ? 1.12 : 1) * (1 + 0.12 * nflash[n]);
      // sensitivity halo |∂x_n/∂M_UV|
      if (S.order === 'I' && sw.dmax > 0 && (S.phase === 'sweep' || S.phase === 'settled')) {
        const h = Math.sqrt(Math.abs(dShow[n]) / sw.dmax);
        blot(g, c, x, y, rr * (3 + 4.2 * h), 0.18 + 0.5 * h);
      } else if (on) blot(g, c, x, y, rr * 4, 0.22 + 0.3 * nflash[n]);
      if (nflash[n] > 0.02 && !reduced) { g.strokeStyle = rgba(c, 0.7 * nflash[n]); g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, rr + 6 + (1 - nflash[n]) * 22, 0, TAU); g.stroke(); }
      g.fillStyle = '#070913'; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
      g.strokeStyle = on ? rgba(c, 0.95) : 'rgba(125,134,163,0.55)'; g.lineWidth = on ? 1.6 : 1;
      g.stroke();
      // input ticks: one per incoming term, lit as the term arrives
      const ins = INS[n], k = ins.length, gap = k > 1 ? 0.22 : 0;
      for (let j = 0; j < k; j++) {
        const a0 = -Math.PI / 2 + (j / k) * TAU + gap / 2, a1 = a0 + TAU / k - gap;
        const lit = arr[ins[j]] && (S.order === 'I' || edgeOn(ins[j]) > 0.5);
        g.strokeStyle = lit ? rgba(ecol[ins[j]], 0.95) : 'rgba(125,134,163,0.22)'; g.lineWidth = lit ? 2.2 : 1.4;
        g.beginPath(); g.arc(x, y, rr + 4.5, a0, k === 1 ? a0 + TAU * 0.999 : a1); g.stroke();
      }
      // the node the matrix feeds: bracketed direct term
      if ((n === e.v && S.order === 'I' && directOn) || (S.order === 'II' && n === IDX.F)) {
        g.strokeStyle = rgba(RGB.lime, 0.9); g.lineWidth = 1.2; g.setLineDash(S.order === 'II' ? [] : [2, 3]);
        g.beginPath(); g.arc(x, y, rr + 9.5, 0, TAU); g.stroke(); g.setLineDash([]);
        if (S.order === 'II') { g.beginPath(); g.arc(x, y, rr + 13, 0, TAU); g.strokeStyle = rgba(RGB.lime, 0.4); g.stroke(); }
      }
      if (n === S.focus) {
        g.strokeStyle = 'rgba(238,241,250,0.7)'; g.lineWidth = 1; g.setLineDash([1.5, 4]); g.lineDashOffset = reduced ? 0 : t * 8;
        g.beginPath(); g.arc(x, y, rr + (S.order === 'II' ? 17 : 13.5), 0, TAU); g.stroke(); g.setLineDash([]);
      }
      g.fillStyle = on || n === S.hoverN ? '#eef1fa' : '#b9c0d6';
      g.font = `600 ${Math.round(rr * (n > 5 ? 0.98 : 0.92))}px Unbounded, "Space Grotesk", sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(NODES[n], x, y + 1);
    }
  }
  function drawLabels(g) {
    const lab = (i, c, bright) => {
      const o6 = i * 6; qp(G, o6, 0.5, tmp);
      const x = tmp[0], y = tmp[1], e = EDGES[i];
      g.font = '500 11px "JetBrains Mono", monospace';
      const w = g.measureText(`M${e.k}`).width + 12;
      g.fillStyle = 'rgba(5,6,14,0.86)'; g.strokeStyle = rgba(c, bright ? 0.9 : 0.6); g.lineWidth = 1;
      g.beginPath(); g.roundRect ? g.roundRect(x - w / 2, y - 10, w, 20, 10) : g.rect(x - w / 2, y - 10, w, 20); g.fill(); g.stroke();
      g.fillStyle = '#eef1fa'; g.textAlign = 'center'; g.textBaseline = 'middle';
      subText(g, 'M', e.k, x - 1, y - 1, 11);
    };
    if (S.phase === 'idle' || S.phase === 'intro') return;
    if (S.hoverE >= 0 && S.hoverE !== S.sel) lab(S.hoverE, RGB.violet, false);
    lab(S.sel, RGB.lime, true);
    if (S.order === 'I' && directOn && S.phase !== 'idle') {
      const e = EDGES[S.sel], x = P[e.v * 2], y = P[e.v * 2 + 1], r = e.v > 5 ? S.rs : S.r;
      const a = Math.atan2(y - S.cy, x - S.cx) + (e.v > 5 ? 0.9 : 0.62), d = r + 30;
      g.fillStyle = rgba(RGB.lime, 0.95); g.textAlign = 'center'; g.textBaseline = 'middle';
      subText(g, '[x', `${e.U}]`, x + d * Math.cos(a), y + d * Math.sin(a), 12);
    }
  }
  const easeIO = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

  // ---------------------------------------------------------------- pointer
  function hit(px, py) {
    for (let n = 0; n < 9; n++) { const r = (n > 5 ? S.rs : S.r) + 7; if ((px - P[n * 2]) ** 2 + (py - P[n * 2 + 1]) ** 2 < r * r) return { n, e: -1 }; }
    let best = -1, bd = touch ? 196 : 81;
    for (let i = 0; i < NE; i++) for (let k = 1; k < 12; k++) {
      const d = (px - HIT[i * 26 + k * 2]) ** 2 + (py - HIT[i * 26 + k * 2 + 1]) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return { n: -1, e: best };
  }
  function onPointer(type, p, ev) {
    if (type === 'leave') { setHover(-1, -1); tip.hide(); return; }
    const h = hit(p.x, p.y);
    if (type === 'move' && ev.pointerType === 'mouse') {
      setHover(h.n, h.e);
      if (h.e >= 0) {
        const e = EDGES[h.e];
        tip.show(ev.clientX, ev.clientY - 12, `<b>M<sub>${e.k}</sub></b> carries x<sub>${e.U}</sub> into x<sub>${e.V}</sub><br><span style="color:#7d86a3">CD · pp. ${BLOCK[e.k]} · click to differentiate</span>`, 'top');
      } else if (h.n >= 0) {
        const N = NODES[h.n];
        tip.show(ev.clientX, ev.clientY - 12, `<b>x<sub>${N}</sub></b> = σ(${INPUTS[N].split('').map((X) => `M<sub>${X}${N}</sub>x<sub>${X}</sub>`).join(' ⊕ ')})<br><span style="color:#7d86a3">${INPUTS[N].length} input${INPUTS[N].length > 1 ? 's' : ''} · click to read its derivative</span>`, 'top');
      } else tip.hide();
    } else if (type === 'down') S.down = { x: p.x, y: p.y, h };
    else if (type === 'up' && S.down) {
      const d = S.down; S.down = null;
      if (Math.hypot(p.x - d.x, p.y - d.y) > 12 || !p.inside && ev.pointerType === 'mouse') return;
      if (d.h.n >= 0) setFocus(d.h.n);
      else if (d.h.e >= 0) select(d.h.e, { user: true });
      tip.hide();
    }
  }
  function setHover(n, e) {
    if (n === S.hoverN && e === S.hoverE) return;
    const was = S.hoverE;
    S.hoverN = n; S.hoverE = e;
    cells.forEach((c, i) => c.classList.toggle('is-hover', i === e));
    NODES.forEach((N) => { heads.r[N]?.classList.toggle('is-hot', e >= 0 && EDGES[e].U === N); heads.c[N]?.classList.toggle('is-hot', e >= 0 && EDGES[e].V === N); });
    if ((was >= 0 && EDGES[was].v === S.focus) || (e >= 0 && EDGES[e].v === S.focus)) queueEq();
    if (reduced) stage.invalidate();
  }
  function setFocus(n) {
    if (S.order === 'II' || n === S.focus) return;
    S.focus = n; renderEq(true); renderTabs(); stage.invalidate();
  }

  // ---------------------------------------------------------------- DOM: grid, tabs, inspector, HUD
  function buildGrid() {
    if (!gridEl) return;
    gridEl.textContent = '';
    cells = new Array(NE);
    gridEl.append(el('span', { class: 'cdl-grid__h', 'aria-hidden': 'true' }, ['']));
    NODES.forEach((Y) => gridEl.append(heads.c[Y] = el('span', { class: 'cdl-grid__h', 'aria-hidden': 'true' }, [Y])));
    NODES.forEach((X) => {
      gridEl.append(heads.r[X] = el('span', { class: 'cdl-grid__h', 'aria-hidden': 'true' }, [X]));
      NODES.forEach((Y) => {
        const i = EK[X + Y];
        if (i == null) { gridEl.append(el('span', { class: 'cdl-grid__x', 'aria-hidden': 'true' }, [X === Y ? '·' : ''])); return; }
        const e = EDGES[i];
        const b = el('button', {
          type: 'button', class: `cdl-cell${e.sat ? ' is-sat' : ''}${X === 'F' && IDX[Y] < 5 ? ' is-frow' : ''}`,
          'aria-pressed': 'false', 'aria-label': `M ${X}${Y}: carries x ${X} into node ${Y}`, 'data-cursor': 'none', tabindex: i === S.sel ? '0' : '-1',
        }, [X + Y]);
        b.addEventListener('click', () => select(i, { user: true }));
        b.addEventListener('pointerenter', () => setHover(-1, i));
        b.addEventListener('pointerleave', () => setHover(-1, -1));
        b.addEventListener('focus', () => { cells.forEach((c) => c.setAttribute('tabindex', c === b ? '0' : '-1')); });
        cells[i] = b; gridEl.append(b);
      });
    });
    gridEl.addEventListener('keydown', (ev) => {
      const cur = cells.indexOf(document.activeElement);
      const dir = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[ev.key];
      if (cur < 0 || !dir) return;
      ev.preventDefault();
      let r = IDX[EDGES[cur].U], c = IDX[EDGES[cur].V];
      for (let s = 0; s < 9; s++) {
        r = (r + dir[0] + 9) % 9; c = (c + dir[1] + 9) % 9;
        const j = EK[NODES[r] + NODES[c]];
        if (j != null) { cells[j].focus(); return; }
      }
    });
  }
  function buildTabs() {
    const box = o('tabs'); if (!box) return;
    tabs = NODES.map((N, n) => {
      const b = el('button', { type: 'button', class: 'cdl-tab', 'aria-pressed': 'false', 'aria-label': `Show the derivative of x ${N}`, 'data-cursor': 'none' }, [N]);
      b.addEventListener('click', () => setFocus(n));
      b.addEventListener('pointerenter', () => { S.hoverN = n; if (reduced) stage.invalidate(); });
      b.addEventListener('pointerleave', () => { S.hoverN = -1; if (reduced) stage.invalidate(); });
      box.append(b);
      return b;
    });
  }
  function renderTabs() {
    tabs.forEach((b, n) => {
      b.setAttribute('aria-pressed', String(n === S.focus));
      b.classList.toggle('is-reached', !!nodeOn[n]);
      const d = plan.dep[n]; b.style.setProperty('--c', rgba(d < 0 ? RGB.ink : DEPTH[Math.min(3, d)], 1));
    });
  }
  function markTab(n) { const b = tabs[n]; if (b) { b.classList.add('is-reached'); b.style.setProperty('--c', rgba(DEPTH[Math.min(3, Math.max(0, plan.dep[n]))], 1)); } if (n === S.focus) queueEq(); }

  function renderInspector() {
    const e = EDGES[S.sel], k = e.k, II = S.order === 'II';
    const set = (key, html) => { const n = o(key); if (n) n.innerHTML = html; };
    set('mat', `M<sub>${k}</sub>`);
    set('mat-sub', `carries x<sub>${e.U}</sub> into x<sub>${e.V}</sub>`);
    const bi = ORDER.indexOf(k);
    set('src', II ? (PAGE2[k] ? `CD2 · ${pg(PAGE2[k])} · one page per matrix` : 'CD2 · no page for this matrix') : `CD · pp. ${BLOCK[k]} · block ${bi + 1} of 37`);
    o('src')?.setAttribute('title', II ? 'CROSSDL_DERIVATIVES_II.pdf' : 'CROSSDL_DERIVATIVES.pdf');
    const flag = o('flag');
    if (flag) {
      const txt = II ? (k === 'DE' ? 'Document II has no page for M_DE.' : k === 'HC' || k === 'EI' ? `Document II prints this page twice (pp. ${PAGE2[k]}).` : '') : FLAG[k] || (e.U === 'F' && IDX[e.V] < 5 ? FROW : '');
      flag.hidden = !txt; flag.innerHTML = txt.replace(/M_([A-I]{2})/g, 'M<sub>$1</sub>');
    }
    set('eq-title', II ? 'Nested x<sub>F</sub> · document II' : 'Equation of');
    const tb = o('tabs'); if (tb) tb.hidden = II;
    const inner = o('inner-sec'), nest = o('nest-sec');
    if (inner) inner.hidden = II;
    if (nest) nest.hidden = !II;
    if (II) {
      set('nest-page', PAGE2[k] ? `CD2 · ${pg(PAGE2[k])}` : 'no page');
      let note = '';
      if (e.V === 'F') note = `M<sub>${k}</sub> multiplies the inner σ of branch ${e.U}: the product rule adds <b>+ σ<sub>${e.U}</sub>(·)</b> at the outer level, as on CD2 · pp. 37–41.`;
      else if ('ABCDE'.includes(e.V)) note = `The direct term <b>+ x<sub>${e.U}</sub>(M)</b> sits inside branch ${e.V}${k === 'BA' ? ' — “an internal parameter-matrix” (CD2 · pp. 4–5)' : e.U === 'F' ? `${k === 'FA' ? ' — “an external parameter-matrix” (CD2 · p. 5)' : ''}: here x<sub>F</sub> itself is the leaf` : ''}.`;
      else note = `No direct term: x<sub>${e.V}</sub> is a leaf of branch ${e.U}, so M<sub>${k}</sub> acts only through ∂x<sub>${e.V}</sub>/∂M<sub>${k}</sub>.`;
      set('nest-note', `${note} σ<sub>Y</sub>(·) and σ′<sub>Y</sub>(·) abbreviate σ and σ′ of node Y’s own input, which document II writes out in full. The inputs follow the derivative pages; the printed nested equations repeat the full equations’ slips.`);
    }
    renderTabs();
  }
  function renderSteps(active = -2) {
    const list = o('steps-list'); if (!list) return;
    const k = EDGES[S.sel].k, info = INNER[k];
    if (active === -2) {
      list.textContent = '';
      const [first, pages] = info ? info.split('@') : [null, null];
      const head = o('steps');
      if (head) head.innerHTML = info ? `steps ${first}–${+first + 6 - (k === 'CD' ? 1 : 0)} of 244 · CD · pp. ${pages}` : 'no block · step 15 holds M<sub>GA</sub>';
      const labels = ['A', 'B', 'C', 'D', 'E', 'F', 'G H I'];
      stepLis = labels.map((lab, j) => {
        let num = info ? String(+first + j) : '–', un = false;
        if (k === 'CD' && j === 6) { num = '·'; un = true; }
        const li = el('li', { class: un ? 'is-unnum' : '', title: un ? 'unnumbered in the document' : `step ${num}` }, [el('b', {}, [num]), el('span', {}, [j < 6 ? `x${lab}` : lab])]);
        list.append(li); return li;
      });
      return;
    }
    stepLis.forEach((li, j) => li.classList.toggle('is-on', j === active));
  }
  function renderSpark(nShown) {
    const path = o('spark'); if (!path) return;
    const pts = sw.res.slice(0, nShown), n = Math.max(2, sw.n);
    path.setAttribute('d', pts.map((r, i) => `${i ? 'L' : 'M'}${((i / (n - 1)) * 240).toFixed(1)} ${clamp(6 + (-Math.log10(Math.max(r, 1e-9)) / 6) * 48, 2, 58).toFixed(1)}`).join(''));
    const cap = o('spark-cap');
    if (cap) cap.innerHTML = nShown >= sw.n ? `‖Δ‖<sub>∞</sub> per sweep · converged after <b>${sw.n}</b> sweeps (${sw.n * 7} steps) · illustrative` : `‖Δ‖<sub>∞</sub> per sweep · log scale · tolerance 10<sup>−6</sup>`;
  }
  const hudCache = {};
  function hudSet(k, html) { if (hudCache[k] !== html && hudEl[k]) { hudCache[k] = html; hudEl[k].innerHTML = html; } }
  function renderHud() {
    const II = S.order === 'II', e = EDGES[S.sel];
    const inner = II ? innerN : arrivals;
    if (S.phase === 'idle' || S.phase === 'intro') {
      let m = 0; for (let i = 0; i < NE; i++) if (edgeIn(i) >= 1) m++;
      hudSet('big', String(m)); hudSet('big-l', 'matrices M<sub>XY</sub>'); hudSet('mat', '–');
      return;
    }
    hudSet('mat', `M<sub>${e.k}</sub>`);
    hudSet('big', String(inner));
    hudSet('big-l', II ? 'inner factors ∂x/∂M' : S.phase === 'settled' ? 'terms · settled' : 'terms written');
    hudSet('terms', `${inner} / ${II ? 28 : plan.terms}`);
    let sig = 0; for (let n = 0; n < 9; n++) if (nodeOn[n] && (!II || plan.dep[n] < 2)) sig++;
    hudSet('sig', `${sig} / ${plan.sig}`);
    hudSet('depth', S.phase === 'idle' ? '–' : II ? '2 levels' : `${plan.maxDep} hop${plan.maxDep === 1 ? '' : 's'}`);
    const sweepN = S.phase === 'sweep' ? Math.min(sw.n, Math.floor(S.sweepPos / 7) + 1) : S.phase === 'settled' && !II ? sw.n : 0;
    hudSet('sweep', II || !sweepN ? '–' : `${sweepN} / ${sw.n}`);
    hudSet('res', II || !sweepN ? '–' : fmtE(sw.res[sweepN - 1]));
  }

  // ---------------------------------------------------------------- KaTeX equation (live)
  function queueEq() { if (!eqQueued) { eqQueued = true; setTimeout(() => { eqQueued = false; renderEq(); }, 0); } }
  function renderEq(swap = false) {
    const box = o('eq'); if (!box) return;
    const II = S.order === 'II', Y = NODES[S.focus];
    const seen = (i) => (i === -1 ? directOn : i <= -2 ? nodeOn[-2 - i] > 0 : arr[i] > 0);
    const hot = S.hoverE >= 0 && EDGES[S.hoverE].v === S.focus ? S.hoverE : -1;
    box.classList.toggle('is-nested', II);
    // the layout that fits depends on the box width and on which terms are shown, not on their colours
    const cw = box.clientWidth, cfgs = II ? CFG_II : CFG_I;
    const key = `${S.order}|${cw}|${S.sel}|${II ? '' : S.focus}`;
    if (key !== fitKey) { fitKey = key; fitIdx = 0; eqKey = ''; }
    const texAt = (k) => (II ? texNested(S.sel, seen, cfgs[k]) : texFirst(Y, S.sel, seen, hot, cfgs[k]));
    let tex = texAt(fitIdx);
    if (tex === eqKey && !swap) return;
    eqKey = tex;
    const note = o('eq-note');
    if (note && !II) {
      const e = EDGES[S.sel];
      note.innerHTML = S.focus === e.v
        ? `x<sub>${Y}</sub> is the node M<sub>${e.k}</sub> feeds: its slot for x<sub>${e.U}</sub> gains the bracketed direct term <b style="color:${LIME}">[x<sub>${e.U}</sub>(M)]</b>. ${INPUTS[Y].length} matrix-weighted terms.`
        : S.focus > 5 ? 'A terminal point: one input, one chain-rule term.' : `No direct term here: all ${INPUTS[Y].length} terms arrive through neighbours’ derivatives — which is why the equations refer to each other.`;
    } else if (note) note.innerHTML = 'Dim terms are not yet reached by the cascade; lime marks the direct term, where the page has one.';
    const K = window.katex;
    if (K) {
      for (;;) {
        try { K.render(tex, box, { displayMode: true, throwOnError: false, strict: 'ignore', output: 'html' }); } catch (err) { box.textContent = plainFirst(Y, S.sel); break; }
        if (!cw || box.scrollWidth <= box.clientWidth + 1 || fitIdx >= cfgs.length - 1) break;
        fitIdx++; tex = eqKey = texAt(fitIdx);
      }
    } else {
      box.textContent = II ? `∂x_F/∂M_${EDGES[S.sel].k} = σ′(⊕ M_YF σ_Y(·)) · (M_AF σ′_A(·)·(…) ⊕ … ⊕ M_EF σ′_E(·)·(…))` : plainFirst(Y, S.sel);
      loadKatex().then((k) => { if (k) { eqKey = ''; renderEq(); } });
    }
    if (swap) { box.classList.remove('is-swap'); void box.offsetWidth; box.classList.add('is-swap'); }
  }

  // ---------------------------------------------------------------- controls
  const orderSeg = $('[data-cdl-order]', root);
  if (orderSeg) bindSeg(orderSeg, (v) => { S.order = v === 'II' ? 'II' : 'I'; select(S.sel, { user: false }); renderEq(true); });
  autoBtn?.addEventListener('click', () => {
    if (reduced) { next(); return; }
    setAuto(!S.auto); if (S.auto && S.phase === 'settled') S.hold = 3;
  });
  $('[data-act="replay"]', root)?.addEventListener('click', () => select(S.sel, { user: false }));

  buildGrid(); buildTabs(); setAuto(S.auto);
  renderInspector(); renderSteps(); renderSpark(0); renderEq(); renderHud();
  loadKatex().then((k) => { if (k) { eqKey = ''; renderEq(); } });
  document.fonts?.ready?.then(() => stage.invalidate());

  // the intro plays once the stage is in view (not while a menu or palette jump flies over it: inView())
  let io = null;
  if (reduced) select(EK.BA);
  else io = inView(stageEl, () => { if (!S.started) { S.started = true; S.phase = 'intro'; stage.invalidate(); } }, { threshold: 0.3 });

  return { destroy() { stage.destroy(); io?.disconnect(); clearTimeout(refrainTimer); tip.hide(); } };
}

// ==================================================================== 2 · CrossDL ring: Clock, then StarShock
function initRing(section, { reduced }) {
  const box = $('#crossdl-ring', section);
  const stageEl = box && $('.cdl-rstage', box), canvas = stageEl && $('canvas', stageEl);
  if (!box || !stageEl || !canvas) return null;
  const r = (k) => $(`[data-r="${k}"]`, box), o = (k) => $(`[data-o="${k}"]`, box);
  const drl = $$('.cdl-drl li', box), stateEl = o('ring-state'), phaseEl = o('ring-phase');
  const TOL = 0.02, LINK = 0.26, RHO0 = 0.45;
  const S = { mode: 'clock', M: 4, link: 0, u: 0, loop: 0, res: 1, rho: RHO0, tunes: 0, tuneT: -1, shockT: 0, pulses: 0, started: reduced, cx: 0, cy: 0, R: 100 };
  const fire = new Float32Array(8), nf = new Float32Array(8), tmp = [0, 0];
  let segApi = null, mute = false;
  const segTo = (v) => { if (!segApi) return; mute = true; segApi.select(v); mute = false; };

  const stage = createStage(stageEl, { canvas, draw, onResize: (s) => { S.cx = s.w / 2; S.cy = s.h / 2 - (s.w < 560 ? 8 : 4); S.R = Math.min(s.w, s.h - 70) * 0.36; }, onPointer });
  const nodeA = (k) => ((-67.5 + 45 * k) * Math.PI) / 180;      // D_{k+1}^{-1}, as on p. 13
  const linkA = (k) => ((45 - 45 * k) * Math.PI) / 180;         // numbered link k+1, as on p. 12
  const apo = () => S.R * Math.cos(Math.PI / 8);

  function say(txt, cls = '') { if (stateEl && stateEl.textContent !== txt) { stateEl.textContent = txt; stateEl.className = `cdl-ringside__state${cls ? ` ${cls}` : ''}`; } }
  function setMode(m, user = false) {
    S.mode = m;
    if (m === 'clock') { S.link = 0; S.u = 0; S.loop = 0; S.res = 1; if (user) { S.rho = RHO0; S.tunes = 0; } S.tuneT = -1; say('Clock: one numbered link after another, hoping for inner convergence after M loops.'); }
    else { S.shockT = 0; S.pulses = 0; say(user ? 'StarShock: every link at once — “by sampling in itseslf”.' : `Inner convergence after ${S.loop} loop${S.loop > 1 ? 's' : ''} (residual ${S.res.toFixed(3)} ≤ ${TOL}) — then StarShock.`, user ? '' : 'is-ok'); }
    if (phaseEl) phaseEl.textContent = m === 'clock' ? 'Clock' : 'StarShock';
    if (!user) segTo(m === 'clock' ? 'clock' : 'shock');
    drl.forEach((li) => li.classList.remove('is-on'));
    hud(); stage.invalidate();
  }
  function hud() {
    const set = (k, v) => { const n = r(k); if (n && n.textContent !== v) n.textContent = v; };
    set('link', S.mode === 'clock' ? `${S.link + 1} / 8` : 'all 8');
    set('loop', `${S.loop} / ${S.M}`);
    set('res', S.res.toFixed(3));
    set('tunes', String(S.tunes));
  }
  function advanceLink() {
    fire[S.link] = 1; nf[S.link] = 1; nf[(S.link + 1) % 8] = 0.7;
    S.link++;
    if (S.link < 8) return;
    S.link = 0; S.loop++; S.res = S.rho ** S.loop;
    if (S.loop < S.M) { say(`Clock: loop ${S.loop} of ${S.M} · residual ${S.res.toFixed(3)}.`); return; }
    if (S.res <= TOL) { setMode('shock'); return; }
    S.tuneT = 0; S.tunes++;
    say(`No inner convergence after ${S.M} loop${S.M > 1 ? 's' : ''} (residual ${S.res.toFixed(3)} > ${TOL}): else hyperparametrization — the outer DRL specifies another interlink NN.`, 'is-tune');
  }
  function step(dt) {
    for (let k = 0; k < 8; k++) { fire[k] = Math.max(0, fire[k] - dt * 1.6); nf[k] = Math.max(0, nf[k] - dt * 1.8); }
    if (!S.started) return;
    if (S.mode === 'clock') {
      if (S.tuneT >= 0) {
        S.tuneT += dt;
        drl.forEach((li, i) => li.classList.toggle('is-on', S.tuneT > i * 0.35 && S.tuneT < 1.7));
        if (S.tuneT > 1.9) { S.tuneT = -1; S.rho *= 0.6; S.loop = 0; S.res = 1; say(`Re-tuned interlink NN #${S.tunes + 1}: Clock again, M = ${S.M}.`); }
      } else { S.u += dt / LINK; while (S.u >= 1) { S.u -= 1; advanceLink(); } }
    } else {
      S.shockT += dt;
      if (S.shockT > 2.6) { S.shockT = 0; S.pulses++; }
    }
    hud();
  }
  function draw(g, t, dt, s) {
    step(reduced ? 0 : dt);
    g.clearRect(0, 0, s.w, s.h);
    const { cx, cy, R } = S, A = apo(), rc = R * 0.15, sh = S.mode === 'shock' ? S.shockT : -1;
    // ring edges, circulating D_k → D_{k−1} (counter-clockwise as drawn on p. 13)
    for (let k = 0; k < 8; k++) {
      const a0 = nodeA(k), a1 = nodeA((k + 7) % 8);
      const x0 = cx + R * Math.cos(a0), y0 = cy + R * Math.sin(a0), x1 = cx + R * Math.cos(a1), y1 = cy + R * Math.sin(a1);
      g.strokeStyle = 'rgba(160,180,255,0.32)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2; g.strokeStyle = 'rgba(200,210,255,0.6)'; g.lineWidth = 1.3;
      head(g, mx, my, Math.atan2(y1 - y0, x1 - x0), 6);
      if (!reduced) for (let j = 0; j < 2; j++) {
        const p = (t * (S.mode === 'shock' ? 0.9 : 0.42) + j / 2 + k * 0.13) % 1;
        g.globalCompositeOperation = 'lighter'; blot(g, RGB.violet, lerp(x0, x1, p), lerp(y0, y1, p), 14, 0.55); g.globalCompositeOperation = 'source-over';
      }
    }
    // numbered links into the cross-parameters at the centre
    for (let k = 0; k < 8; k++) {
      const a = linkA(k), sx = cx + A * 0.82 * Math.cos(a), sy = cy + A * 0.82 * Math.sin(a), ex = cx + (rc + 8) * Math.cos(a + 0.5), ey = cy + (rc + 8) * Math.sin(a + 0.5);
      const qx = cx + A * 0.48 * Math.cos(a + 0.42), qy = cy + A * 0.48 * Math.sin(a + 0.42);
      const shockOn = sh >= 0 && sh < 0.9 ? 1 - sh / 0.9 : 0;
      const on = Math.max(fire[k], shockOn, S.mode === 'clock' && S.link === k && S.tuneT < 0 ? 0.55 : 0);
      g.strokeStyle = on > 0.05 ? rgba(S.mode === 'shock' ? RGB.lime : RGB.cyan, 0.35 + 0.6 * on) : 'rgba(160,180,255,0.28)'; g.lineWidth = 1.2 + 1.4 * on;
      g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(qx, qy, ex, ey); g.stroke();
      head(g, ex, ey, Math.atan2(ey - qy, ex - qx), 6);
      g.fillStyle = on > 0.05 ? '#eef1fa' : '#7d86a3'; g.font = `600 ${Math.round(R * 0.075 + 4)}px Unbounded, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(k + 1), cx + A * 0.66 * Math.cos(a - 0.2), cy + A * 0.66 * Math.sin(a - 0.2));
      // packets: forward into the centre, then back out (cross-backpropagation)
      if (!reduced) {
        let p = -1, c = RGB.cyan;
        if (S.mode === 'clock' && S.link === k && S.tuneT < 0) { p = S.u < 0.5 ? S.u * 2 : 2 - S.u * 2; c = S.u < 0.5 ? RGB.cyan : RGB.magenta; }
        if (sh >= 0 && sh < 0.45) { p = sh / 0.45; c = RGB.lime; }
        if (p >= 0) {
          const u = 1 - p; tmp[0] = u * u * sx + 2 * u * p * qx + p * p * ex; tmp[1] = u * u * sy + 2 * u * p * qy + p * p * ey;
          g.globalCompositeOperation = 'lighter'; blot(g, c, tmp[0], tmp[1], 26, 0.95); g.globalCompositeOperation = 'source-over';
        }
      }
    }
    // the clock hand
    if (S.mode === 'clock') {
      const a = linkA(S.link) - (reduced ? 0 : S.u * Math.PI / 4) * (S.tuneT < 0 ? 1 : 0), len = A * 0.86;
      g.save(); g.globalCompositeOperation = 'lighter';
      g.fillStyle = 'rgba(77,243,255,0.07)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, len, a, a + Math.PI / 4); g.closePath(); g.fill();
      g.strokeStyle = S.tuneT >= 0 ? rgba(RGB.amber, 0.9) : rgba(RGB.cyan, 0.9); g.lineWidth = 2;
      g.beginPath(); g.moveTo(cx + rc * Math.cos(a), cy + rc * Math.sin(a)); g.lineTo(cx + len * Math.cos(a), cy + len * Math.sin(a)); g.stroke();
      blot(g, S.tuneT >= 0 ? RGB.amber : RGB.cyan, cx + len * Math.cos(a), cy + len * Math.sin(a), 22, 1);
      g.restore();
    }
    // StarShock: one synchronous shock ring + sampling sparks
    if (sh >= 0.4 && sh < 1.6 && !reduced) {
      const p = (sh - 0.4) / 1.2, rr = rc + p * (R * 1.35 - rc);
      g.strokeStyle = rgba(RGB.lime, 0.75 * (1 - p)); g.lineWidth = 2 + 6 * (1 - p); g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.stroke();
      g.strokeStyle = rgba(RGB.lime, 0.3 * (1 - p)); g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, rr * 0.86, 0, TAU); g.stroke();
      if (p < 0.6) for (let k = 0; k < 3; k++) {
        const j = (Math.floor(sh * 9) * 5 + k * 3) % 8, a = nodeA(j);
        g.strokeStyle = rgba(RGB.lime, 0.4); g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R * Math.cos(a), cy + R * Math.sin(a)); g.stroke();
      }
    }
    // centre: the cross-parameters, a self-loop and the inner-convergence gauge
    const conv = clamp(Math.log(Math.max(S.res, 1e-6)) / Math.log(TOL));
    blot(g, S.mode === 'shock' ? RGB.lime : RGB.violet, cx, cy, rc * (5 + (sh >= 0 && sh < 0.6 ? 3 * (1 - sh / 0.6) : 0)), 0.55);
    g.fillStyle = '#070913'; g.beginPath(); g.arc(cx, cy, rc, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(238,241,250,0.65)'; g.lineWidth = 1.4;
    const spin = reduced ? 0 : t * 1.4;
    g.beginPath(); g.arc(cx, cy, rc * 0.55, spin, spin + TAU * 0.8); g.stroke();
    head(g, cx + rc * 0.55 * Math.cos(spin + TAU * 0.8), cy + rc * 0.55 * Math.sin(spin + TAU * 0.8), spin + TAU * 0.8 + Math.PI / 2, 5);
    g.strokeStyle = 'rgba(160,180,255,0.18)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, rc + 6, 0, TAU); g.stroke();
    g.strokeStyle = conv >= 1 ? rgba(RGB.lime, 0.95) : rgba(RGB.cyan, 0.9); g.beginPath(); g.arc(cx, cy, rc + 6, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0.001, conv)); g.stroke();
    // nodes D_k^{-1}
    for (let k = 0; k < 8; k++) {
      const a = nodeA(k), x = cx + R * Math.cos(a), y = cy + R * Math.sin(a);
      const hit = sh >= 0.4 && sh < 1.6 ? Math.max(0, 1 - Math.abs((sh - 0.4) / 1.2 * (R * 1.35) - R) / 40) : 0;
      const glow = Math.max(nf[k], hit);
      blot(g, hit > 0 ? RGB.lime : RGB.cyan, x, y, 40 + 30 * glow, 0.25 + 0.6 * glow);
      g.fillStyle = '#070913'; g.beginPath(); g.arc(x, y, 7.5, 0, TAU); g.fill();
      g.strokeStyle = glow > 0.1 ? '#eef1fa' : 'rgba(185,192,214,0.8)'; g.lineWidth = 1.4; g.stroke();
      g.fillStyle = '#b9c0d6'; g.textBaseline = 'middle';
      const lx = x + 22 * Math.cos(a), ly = y + 20 * Math.sin(a);
      g.textAlign = Math.cos(a) > 0.3 ? 'left' : Math.cos(a) < -0.3 ? 'right' : 'center';
      subText(g, 'D', String(k + 1), lx, ly, 13, '−1');
    }
    // "Grok?" — the drawing's pointer at D_1^{-1}
    const a1 = nodeA(0), gx = cx + R * Math.cos(a1), gy = cy + R * Math.sin(a1);
    g.strokeStyle = 'rgba(125,134,163,0.55)'; g.lineWidth = 1; g.beginPath(); g.moveTo(gx + 14, gy - 16);
    for (let j = 1; j <= 8; j++) g.lineTo(gx + 14 + j * 6, gy - 16 - j * 1.6 + (j % 2 ? 3 : -3));
    g.stroke(); g.fillStyle = 'rgba(125,134,163,0.9)'; g.font = 'italic 500 12px "Space Grotesk", sans-serif'; g.textAlign = 'left'; g.fillText('Grok?', gx + 66, gy - 30);
  }
  let pressed = false;
  function onPointer(type) {
    if (type === 'down') pressed = true;
    else if (type === 'leave') pressed = false;
    else if (type === 'up' && pressed) { pressed = false; if (reduced && S.mode === 'clock') { advanceLink(); hud(); stage.invalidate(); } }
  }

  const seg = $('[data-cdl-phase]', box);
  if (seg) segApi = bindSeg(seg, (v) => { if (mute) return; S.started = true; setMode(v === 'shock' ? 'shock' : 'clock', true); });
  const m = $('#cdl-m', box);
  if (m) bindRange(m, o('m-out'), (v) => { S.M = v; hud(); });
  $('[data-act="ring-restart"]', box)?.addEventListener('click', () => { S.started = true; setMode('clock', true); segTo('clock'); });
  if (reduced) say('Clock (static): click the ring to train the next numbered link; StarShock fires all eight at once.');
  const io = inView(stageEl, () => { S.started = true; }, { threshold: 0.35 });
  hud();
  return { destroy() { stage.destroy(); io.disconnect(); } };
}

// ==================================================================== 3 · cross-backpropagation on △(A, B, C)
function initTriangle(section, { reduced }) {
  const box = $('#crossdl-triangle', section);
  const stageEl = box && $('.cdl-tstage', box), canvas = stageEl && $('canvas', stageEl);
  if (!box || !stageEl || !canvas) return null;
  const S = { sol: 'A', t: 0, P: [[0, 0], [0, 0], [0, 0]], r: 22, cx: 0, cy: 0 };
  const ROT = { A: [0, 1, 2], B: [1, 0, 2], C: [2, 0, 1] }; // X ↦ [Y : Z]
  const tmp = [0, 0];
  const stage = createStage(stageEl, {
    canvas, draw,
    onResize: (s) => {
      const w = Math.min(s.w, (s.h - 40) * 1.25), cx = s.w / 2, cy = s.h / 2 - 12;
      S.r = clamp(w * 0.055, 16, 24);
      const nx = s.w < 480 ? 0.26 : 0.3;
      S.P = [[cx - w * 0.37, cy + 4], [cx + w * nx, cy - w * 0.3], [cx + w * nx, cy + w * 0.32]];
      S.cx = (S.P[0][0] + S.P[1][0] + S.P[2][0]) / 3; S.cy = (S.P[0][1] + S.P[1][1] + S.P[2][1]) / 3;
    },
  });
  const P = (i) => S.P[i];
  function line(g, a, b, c, alpha, w = 1.4, shorten = true) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, s0 = shorten ? S.r + 4 : 0;
    g.strokeStyle = rgba(c, alpha); g.lineWidth = w;
    g.beginPath(); g.moveTo(a[0] + dx / L * s0, a[1] + dy / L * s0); g.lineTo(b[0] - dx / L * (S.r + 6), b[1] - dy / L * (S.r + 6)); g.stroke();
    head(g, b[0] - dx / L * (S.r + 6), b[1] - dy / L * (S.r + 6), Math.atan2(dy, dx), 7);
  }
  function packet(g, a, b, p, c, size = 24) {
    if (p <= 0 || p >= 1) return;
    tmp[0] = lerp(a[0], b[0], p); tmp[1] = lerp(a[1], b[1], p);
    g.globalCompositeOperation = 'lighter'; blot(g, c, tmp[0], tmp[1], size, 0.95); g.globalCompositeOperation = 'source-over';
  }
  /** one solution X ↦ [Y : Z], Y ↔ Z at local time u ∈ [0, 1) with opacity k */
  function solution(g, X, u, k = 1) {
    const [x, y, z] = ROT[X], py = P(y), pz = P(z), mid = [(py[0] + pz[0]) / 2, (py[1] + pz[1]) / 2], px = P(x);
    g.strokeStyle = `rgba(140,107,255,${0.18 * k})`; g.lineWidth = S.r * 2 + 16; g.lineCap = 'round';
    g.beginPath(); g.moveTo(py[0], py[1]); g.lineTo(pz[0], pz[1]); g.stroke();
    const dx = pz[0] - py[0], dy = pz[1] - py[1], L = Math.hypot(dx, dy), rr = S.r + 8;
    g.save(); g.translate(mid[0], mid[1]); g.rotate(Math.atan2(dy, dx));
    g.strokeStyle = `rgba(183,166,255,${0.55 * k})`; g.lineWidth = 1; g.setLineDash([3, 4]);
    g.beginPath(); if (g.roundRect) g.roundRect(-L / 2 - rr, -rr, L + 2 * rr, 2 * rr, rr); else g.rect(-L / 2 - rr, -rr, L + 2 * rr, 2 * rr); g.stroke();
    g.restore(); g.setLineDash([]);
    const ox = mid[0] - px[0], oy = mid[1] - px[1], ol = Math.hypot(ox, oy) || 1;
    g.fillStyle = `rgba(201,189,255,${0.9 * k})`; g.font = '500 12px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`[${'ABC'[y]} : ${'ABC'[z]}]`, mid[0] + (ox / ol) * (rr + 22), mid[1] + (oy / ol) * (rr + 22));
    const lx = -oy / ol * 9, ly = ox / ol * 9, bm = [mid[0] + lx, mid[1] + ly], bx = [px[0] + lx, px[1] + ly];
    line(g, px, mid, RGB.cyan, 0.5 * k + 0.3 * k * (u < 0.4 ? 1 : 0), 1.4, true);
    line(g, py, pz, RGB.violet, 0.4 * k, 1.2); line(g, pz, py, RGB.violet, 0.4 * k, 1.2);
    g.setLineDash([4, 5]); line(g, bm, bx, RGB.magenta, (reduced ? 0.7 : 0.3 + 0.5 * (u > 0.6 ? 1 : 0)) * k, 1.2, false); g.setLineDash([]);
    if (reduced) return;
    packet(g, px, mid, u / 0.4, RGB.cyan, 26 * Math.sqrt(k));
    packet(g, py, pz, (u - 0.28) / 0.42, RGB.violet, 22 * Math.sqrt(k)); packet(g, pz, py, (u - 0.28) / 0.42, RGB.violet, 22 * Math.sqrt(k));
    packet(g, bm, bx, (u - 0.62) / 0.36, RGB.magenta, 26 * Math.sqrt(k));
  }
  function draw(g, t, dt, s) {
    if (!reduced) S.t += dt;
    g.clearRect(0, 0, s.w, s.h); g.lineCap = 'round';
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { g.strokeStyle = 'rgba(160,180,255,0.22)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(...P(a)); g.lineTo(...P(b)); g.stroke(); }
    const sol = S.sol;
    if (sol === 'A' || sol === 'B' || sol === 'C') solution(g, sol, (S.t % 2.4) / 2.4);
    else if (sol === 'seq') { const u = (S.t % 4.5) / 4.5, k = Math.min(2, Math.floor(u * 3)); solution(g, 'ABC'[k], u * 3 - k); }
    else if (sol === 'pool') {
      const u = (S.t % 2.8) / 2.8, cen = [S.cx, S.cy];
      'ABC'.split('').forEach((X) => solution(g, X, Math.min(u / 0.7, 0.99), 0.36));
      const p = clamp((u - 0.55) / 0.4);
      blot(g, RGB.magenta, cen[0], cen[1], 30 + 40 * p, 0.25 + 0.6 * p);
      g.fillStyle = '#eef1fa'; g.font = '600 13px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('mean', cen[0], cen[1]);
    } else if (sol === 'cycle') {
      const u = (S.t % 3) / 3, k = Math.min(2, Math.floor(u * 3)), v = u * 3 - k, pairs = [[0, 1], [1, 2], [2, 0]];
      pairs.forEach(([a, b], i) => {
        const on = reduced ? 1 : i === k ? 1 : 0.25;
        line(g, P(a), P(b), RGB.violet, 0.3 + 0.6 * on, 1.2 + on); line(g, P(b), P(a), RGB.violet, 0.3 + 0.6 * on, 1.2 + on);
        const mx = (P(a)[0] + P(b)[0]) / 2, my = (P(a)[1] + P(b)[1]) / 2, cx = S.cx, cy = S.cy;
        g.fillStyle = i === k || reduced ? '#c3ff4a' : '#737fa8'; g.font = '600 13px Unbounded, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(i + 1), mx + (mx - cx) * 0.22, my + (my - cy) * 0.22);
        if (i === k && !reduced) { packet(g, P(a), P(b), v, RGB.cyan); packet(g, P(b), P(a), v, RGB.magenta); }
      });
    }
    S.P.forEach((p, i) => {
      blot(g, RGB.violet, p[0], p[1], S.r * 4, 0.35);
      g.fillStyle = '#070913'; g.beginPath(); g.arc(p[0], p[1], S.r, 0, TAU); g.fill();
      g.strokeStyle = '#eef1fa'; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = '#eef1fa'; g.font = `600 ${Math.round(S.r * 0.9)}px Unbounded, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ABC'[i], p[0], p[1] + 1);
    });
  }
  const chips = $$('[data-sol]', box);
  chips.forEach((c) => c.addEventListener('click', () => {
    S.sol = c.dataset.sol; S.t = 0;
    chips.forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
    $$('[data-tt]', box).forEach((n) => { n.hidden = n.dataset.tt !== S.sol; });
    $$('[data-tq]', box).forEach((n) => { n.hidden = n.dataset.tq !== S.sol; });
    stage.invalidate();
  }));
  return { destroy() { stage.destroy(); } };
}

// ==================================================================== anatomy bars (scrubbed by scroll)
function initAnatomy(section, { reduced, ST }) {
  const anat = $('.cdl-anat', section);
  if (!anat) return null;
  const docs = $$('.cdl-anat__doc', anat).map((d) => {
    const segs = $$('.cdl-pg', d), g = segs.map((s) => parseFloat(s.style.getPropertyValue('--g')) || 1), lis = $$('.cdl-anat__list li', d);
    lis.forEach((li, i) => {
      li.addEventListener('pointerenter', () => segs[i]?.classList.add('is-hot'));
      li.addEventListener('pointerleave', () => segs[i]?.classList.remove('is-hot'));
    });
    return { segs, g, total: g.reduce((a, b) => a + b, 0) };
  });
  // phones: each document's contents list opens on demand (the page bars stay visible)
  $$('.cdl-anat__more', anat).forEach((b) => b.addEventListener('click', () => {
    const doc = b.closest('.cdl-anat__doc');
    if (!doc) return;
    const open = !doc.classList.contains('is-open');
    doc.classList.toggle('is-open', open); b.setAttribute('aria-expanded', String(open));
    (ST || window.ScrollTrigger)?.refresh?.(); // later pinned sections move with the height change
  }));
  const apply = (p) => docs.forEach((d) => {
    let acc = 0; const f = p * d.total;
    d.segs.forEach((s, i) => { s.style.setProperty('--f', clamp((f - acc) / d.g[i]).toFixed(3)); acc += d.g[i]; });
  });
  if (reduced || !ST) { apply(1); return null; }
  apply(0);
  const trig = ST.create({ trigger: anat, start: 'top 85%', end: 'bottom 60%', scrub: 0.6, onUpdate: (self) => apply(self.progress) });
  return { destroy() { trig.kill(); } };
}

// ==================================================================== notation: read the pattern, step 1, the loss in turn
function initNota(section, { reduced, ST }) {
  const wrap = $('.cdl-nota__eqs', section);
  if (!wrap || reduced || !ST) return null;
  const items = $$('.cdl-nota__item', wrap);
  if (!items.length) return null;
  wrap.classList.add('is-reading');
  let cur = -1;
  const focus = (i) => {
    if (i === cur) return;
    cur = i;
    wrap.classList.toggle('has-focus', i >= 0);
    items.forEach((it, k) => it.classList.toggle('is-focus', k === i));
  };
  const trigs = items.map((it, i) => ST.create({
    trigger: it, start: 'top 66%', end: 'bottom 34%',
    onToggle: (self) => { if (self.isActive) focus(i); else if (i === 0 && cur === 0 && self.direction < 0) focus(-1); },
  }));
  trigs.push(ST.create({ trigger: wrap, start: 'top 66%', end: 'bottom 34%', scrub: 0.4, onUpdate: (self) => wrap.style.setProperty('--p', self.progress.toFixed(3)) }));
  return { destroy() { trigs.forEach((t) => t.kill()); } };
}

// ==================================================================== entry
export default function init(section, site = {}) {
  const opts = { reduced: !!site.reduced, touch: isTouch(), ST: site.ScrollTrigger || window.ScrollTrigger };
  const parts = [initCascade, initRing, initTriangle, initAnatomy, initNota].map((f) => {
    try { return f(section, opts); } catch (err) { console.error('[crossdl]', err); return null; }
  });
  return { destroy() { parts.forEach((p) => p?.destroy?.()); } };
}
