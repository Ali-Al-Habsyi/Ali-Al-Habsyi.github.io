// Chapter 13 — Live explorer: the real checkpoints of the Cycle 24 release, solved in the visitor's browser.
//
// Loads the 61 portable checkpoints of Creation-CCycleI-24-PRIME (byte-identical copies of
// website/data/checkpoints/*.json, SHA-256 checked here) and runs them with a line-for-line port
// of that repository's website/js/checkpoint.mjs (./explorer/engine.js); the original explorer
// view is website/js/checkpoint-view.mjs. Every solve is the Picard iteration to the certified
// equilibrium x* = F(x*; u) with ε = 1e-12, recorded iterate by iterate and replayed: messages
// pulse along the interlinks, node states settle, the certificate falls through ε.
// Held-out scenarios (first 8 of 320 per checkpoint) and each synthetic teacher were regenerated
// with the repository's own scripts and seeds (assets/data/explorer/holdout/*.json).
// Interventions: edit a drive (the teacher is re-solved for the new target), withhold a node
// (its outgoing messages are zeroed — a one-node version of the report's all-message ablation), cut interlinks, measure a
// node (its state is clamped to the target), scale every drive.

import { createStage, qPoint } from '../core/stage.js';
import { clamp, lerp, damp, TAU, el, $, $$, tip, isTouch, bindSeg, bindRange, paintRange } from '../core/utils.js';
import { compile, solve } from './explorer/engine.js';
import { seen, whenNear } from './_offscreen.js';

const BASE = new URL('../../data/explorer/', import.meta.url);
const TOL = 1e-12;
const MINUS = '−';
const ROWS = ['benchmark', 'topology-matrix', 'tetrahedron', 'migration'];
const ROW_LABEL = { benchmark: 'Benchmark', 'topology-matrix': 'Topology', tetrahedron: 'Tetrahedron', migration: 'Migration' };
const METHOD_SHORT = { cold: 'Scratch', strict: 'Reuse', aligned: 'Aligned' };
const RGB = {
  cyan: [77, 243, 255], violet: [140, 107, 255], magenta: [255, 79, 216], amber: [255, 181, 71], lime: [195, 255, 74],
  red: [255, 93, 108], ink: [238, 241, 250], ink2: [185, 192, 214],
};
const DOT = { benchmark: RGB.cyan, 'topology-matrix': RGB.violet, tetrahedron: RGB.magenta, cold: RGB.amber, strict: RGB.ink2, aligned: RGB.lime };
const HEAT = [[0, [19, 80, 106]], [0.3, RGB.cyan], [0.65, RGB.violet], [1, RGB.magenta]];
// Cycle 24 PDF p. 28, "All interlinks ablated" (NRMSE over 320 scenarios, six seed-7 checkpoints)
const ABLATED = { 'bidirectional12-7': 0.26828, 'complete5-7': 0.1969, 'mixed8-7': 0.1711, 'ring3-7': 0.40566, 'ring32-7': 0.34334, 'sensor6-7': 0.45602 };

const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const backOut = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const fract = (v) => v - Math.floor(v);
const errT = (e) => clamp((Math.log10(Math.max(e, 1e-7)) + 4) / 3);
function heat(t, out = [0, 0, 0]) {
  for (let i = 1; i < HEAT.length; i++) {
    if (t <= HEAT[i][0] || i === HEAT.length - 1) {
      const [t0, a] = HEAT[i - 1], [t1, b] = HEAT[i], f = clamp((t - t0) / (t1 - t0));
      for (let k = 0; k < 3; k++) out[k] = Math.round(lerp(a[k], b[k], f));
      return out;
    }
  }
  return out;
}
function fmtE(v, d = 2) {
  if (v == null || !Number.isFinite(v)) return '–';
  if (v === 0) return '0';
  return v.toExponential(d).replace('e-', `e${MINUS}`).replace('e+', 'e');
}
const fmtN = (v, d = 4) => (Number.isFinite(v) ? v.toFixed(d).replace('-', MINUS) : '–');
const sign = (v, d = 3) => (v < 0 ? MINUS : '+') + Math.abs(v).toFixed(d);
function sprite(c, size = 64) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d'), r = size / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.16, rgb(c, 0.95)); gr.addColorStop(0.42, rgb(c, 0.3)); gr.addColorStop(1, rgb(c, 0));
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return cv;
}
function treeLabel(t) { return !t ? 'drive only' : t.edge !== undefined ? 'single link' : t.merge; }

export default function init(section, site = {}) {
  const reduced = !!site.reduced;
  const gsap = site.gsap || window.gsap;
  const touch = isTouch();
  const q = (s) => $(s, section);
  const X = (k) => q(`[data-x="${k}"]`);
  const H = (k) => q(`[data-h="${k}"]`);
  const consoleEl = q('#xp-console');
  const stageEl = q('.xp-stage');
  const canvas = q('.xp-stage canvas');
  if (!consoleEl || !stageEl || !canvas) return {};
  const inspEl = X('insp'), loadingEl = X('loading'), scaleInput = q('#xp-scale');
  // phones: the node inspector moves out of the stage, below it, so the graph stays visible
  const mqSmall = matchMedia('(max-width: 860px)');
  const placeInsp = () => {
    const host = q('.xp-console');
    if (mqSmall.matches) { if (inspEl.parentElement !== host) stageEl.after(inspEl); } else if (inspEl.parentElement !== stageEl) stageEl.insertBefore(inspEl, q('.xp-hud'));
  };
  placeInsp();
  mqSmall.addEventListener('change', placeInsp);
  const SPR = { cyan: sprite(RGB.cyan), violet: sprite(RGB.violet), amber: sprite(RGB.amber), lime: sprite(RGB.lime), white: sprite(RGB.ink) };
  canvas.tabIndex = 0;
  // (an interactive graph: role application in the markup, its keys described by #xp-keys)
  if (touch && X('hint')) X('hint').textContent = 'Tap a node to perturb, withhold or measure it · tap an interlink to cut it';
  // first visit: once the first solve is certified, a callout beside one node says what the stage does,
  // until the visitor touches the stage (or loads another checkpoint)
  const coachEl = X('coach');
  if (coachEl && touch) { const b = $('b', coachEl), sp = $('span', coachEl); if (b) b.textContent = 'Tap a node'; if (sp) sp.textContent = 'perturb · withhold · measure'; }
  let coachXY = '';
  function coachOn() {
    if (S.coached || S.coachAt || !coachEl) return;
    S.coachAt = performance.now();
    coachEl.hidden = false;
    requestAnimationFrame(() => coachEl.classList.add('is-on'));
  }
  function coachOff() {
    if (S.coached) return;
    S.coached = true;
    if (!coachEl || coachEl.hidden) return;
    coachEl.classList.remove('is-on');
    setTimeout(() => { coachEl.hidden = true; }, 450);
    stage.invalidate();
  }

  // ---------------------------------------------------------------- state
  const S = {
    index: null, entry: null, model: null, teacher: null, hold: null, program: null,
    nodes: [], edges: [], ghosts: [], byId: new Map(), blockUse: new Map(),
    scen: 0, scale: 1, edits: [], modes: new Map(), cut: new Set(), cutAll: false,
    sel: -1, hoverNode: -1, hoverEdge: -1, down: null,
    run: null, target: null, drive: null, cutNow: new Set(), clamps: new Map(), dist: [], ms: 0, maxFlow: 1,
    m: null, pristine: true, t: 0, playing: false, speed: 8, boot: 1, shift: 0, disp: new Float64Array(0),
    cx: 0, cy: 0, R: 10, rot: false, loadSeq: 0, started: false, bankIn: reduced ? 1 : 0, lastK: -1, coachAt: 0, coached: false,
  };
  let inspFor = -1, inspScen = -1; // node / scenario the inspector's drive sliders were built for

  // ---------------------------------------------------------------- data
  const cache = new Map();
  const getJSON = (path) => fetch(new URL(path, BASE)).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
  function fetchCheckpoint(id) {
    if (!cache.has(id)) {
      cache.set(id, Promise.all([
        fetch(new URL(`models/${id}.json`, BASE)).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }),
        getJSON(`holdout/${id}.json`),
      ]).catch((err) => { cache.delete(id); throw err; }));
    }
    return cache.get(id);
  }
  async function sha256(buf) {
    if (!globalThis.crypto?.subtle) return null;
    const h = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let indexP = null;
  function loadIndex() {
    if (!indexP) {
      indexP = getJSON('index.json').then((d) => { S.index = d; bank.invalidate(); return d; })
        .catch((err) => { indexP = null; status(`The checkpoint bank could not be loaded (${err.message}).`); throw err; });
    }
    return indexP;
  }
  const status = (msg, html = false) => { const n = X('status'); if (n) n[html ? 'innerHTML' : 'textContent'] = msg; };
  const announce = (msg) => { const n = X('live'); if (n) n.textContent = msg; };

  // ---------------------------------------------------------------- stages
  const stage = createStage(stageEl, { canvas, draw, onResize: layout, onPointer });
  const trace = createStage(q('.xp-trace'), { canvas: q('.xp-trace canvas'), continuous: false, draw: drawTrace, onPointer: tracePointer });
  const strip = createStage(q('.xp-stripcv'), { canvas: q('.xp-stripcv canvas'), continuous: false, draw: drawStrip, onPointer: stripPointer });
  const bank = createStage(q('.xp-bankcv'), { canvas: q('.xp-bankcv canvas'), continuous: false, draw: drawBank, onPointer: bankPointer });
  const redrawAll = () => { stage.invalidate(); trace.invalidate(); strip.invalidate(); };

  // animation clock: advances the replayed solve and the intro, independent of which canvas is on screen.
  // While motion is paused (core/pause.js) it runs only in the moment after the visitor used the chapter (the
  // stage's awake(): a pressed Solve plays out); otherwise the intro and the solve show their end at once, as
  // with reduced motion, and the clock stops. Unpaused, the next solve plays as before.
  let tickRaf = 0, tickLast = 0, onScreen = true, held = false;
  const still = () => !stage.awake();
  function kick() { if (!tickRaf) { tickLast = performance.now(); tickRaf = requestAnimationFrame(tick); } }
  function finish() {
    S.boot = 1;
    if (S.playing && S.run) { S.t = S.run.iterations; S.playing = false; settled(); }
    renderLive(); redrawAll();
  }
  function tick(now) {
    // the chapter left the screen: hold the clock (and the redraws) until it comes back
    if (!onScreen) { tickRaf = 0; held = true; return; }
    if (still()) { tickRaf = 0; finish(); return; }
    const dt = clamp((now - tickLast) / 1000, 0, 0.05); // a rAF stamp can precede the kick() time
    tickLast = now;
    let busy = false;
    if (S.boot < 1) { S.boot = Math.min(1, S.boot + dt / 1.15); busy = true; }
    if (S.playing && S.run) {
      busy = true;
      if (S.boot >= 0.72) {
        S.t += dt * S.speed;
        if (S.t >= S.run.iterations) { S.t = S.run.iterations; S.playing = false; S.lockAt = now; settled(); }
      }
    }
    renderLive();
    redrawAll();
    tickRaf = busy ? requestAnimationFrame(tick) : 0;
  }

  // ---------------------------------------------------------------- loading a checkpoint
  async function load(id) {
    const entry = S.index?.checkpoints.find((c) => c.id === id);
    if (!entry) return;
    const seq = ++S.loadSeq;
    if (S.entry && S.entry.id !== id) coachOff();
    S.entry = entry;
    S.group = entry.group;
    renderPicker(); renderHead();
    loadingEl.hidden = false;
    let buf, hold;
    try { [buf, hold] = await fetchCheckpoint(id); } catch (err) {
      if (seq === S.loadSeq) { loadingEl.hidden = true; status(`Could not load ${id} (${err.message}).`); }
      return;
    }
    if (seq !== S.loadSeq) return;
    let program, model, teacher;
    try {
      program = JSON.parse(new TextDecoder().decode(buf));
      model = compile(program);
      teacher = compile(hold.teacher);
    } catch (err) { loadingEl.hidden = true; status(`${id}: ${err.message}`); return; }
    Object.assign(S, { program, model, teacher, hold, scen: 0, scale: 1, cutAll: false, sel: -1, hoverNode: -1, hoverEdge: -1 });
    S.edits = hold.drives.map(() => new Map());
    S.modes.clear(); S.cut.clear();
    inspFor = -1;
    if (scaleInput) { scaleInput.value = '1'; applyScale(); }
    buildGraph();
    layout(stage);
    loadingEl.hidden = true;
    select(-1);
    renderScenarios();
    checkSha(buf, entry, seq);
    S.boot = reduced || still() ? 1 : 0;
    recompute({ animate: true });
    bank.invalidate();
    announce(`${entry.label}, ${entry.id}: ${entry.nodes} nodes, ${entry.links} interlinks. Certified after ${S.run?.iterations ?? '–'} iterations.`);
  }

  function checkSha(buf, entry, seq) {
    const out = X('sha');
    if (!out) return;
    const short = `${entry.sha256.slice(0, 8)}…${entry.sha256.slice(-4)}`;
    out.classList.remove('is-ok');
    out.textContent = `sha256 ${short} · checking`;
    sha256(buf).then((h) => {
      if (seq !== S.loadSeq) return;
      if (h === null) out.textContent = `sha256 ${short} · listed`;
      else if (h === entry.sha256) { out.textContent = stage.w < 640 ? `sha256 ✓ identical` : `sha256 ${short} ✓ identical to the published file`; out.classList.add('is-ok'); }
      else out.textContent = `sha256 mismatch (${h.slice(0, 8)}…)`;
    }).catch(() => { out.textContent = `sha256 ${short} · listed`; });
  }

  function buildGraph() {
    const { model, entry, program } = S;
    const createdN = new Set(entry.change?.created_nodes || []);
    const createdL = new Set(entry.change?.created_links || []);
    S.nodes = program.nodes.map((spec, i) => {
      const n = model.nodes.get(spec.id);
      return {
        id: spec.id, i, name: spec.id.replace('__', '·'), lx: entry.layout[i][0], ly: entry.layout[i][1], x: 0, y: 0, r: 10, ux: 0, uy: -1,
        so: n.stateOffset, sw: n.state_width, dOff: n.driveOffset, dw: n.drive_width, enc: spec.encoder.kind, merge: treeLabel(spec.tree),
        ins: [], outs: [], created: createdN.has(spec.id),
      };
    });
    S.byId = new Map(S.nodes.map((n) => [n.id, n]));
    S.blockUse = new Map();
    program.links.forEach((l) => S.blockUse.set(l.block, (S.blockUse.get(l.block) || 0) + 1));
    const pairs = new Set(program.links.map((l) => `${l.source}>${l.target}`));
    const dup = new Map();
    S.edges = program.links.map((l, k) => {
      const a = S.byId.get(l.source), b = S.byId.get(l.target);
      const key = `${l.source}>${l.target}`, nth = dup.get(key) || 0;
      dup.set(key, nth + 1);
      const e = {
        id: l.id, k, a: a.i, b: b.i, block: l.block, w: model.links.get(l.id).stack.width,
        bend: (pairs.has(`${l.target}>${l.source}`) ? 0.13 : 0.05) + nth * 0.1, created: createdL.has(l.id),
        x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0, seed: fract(Math.sin(k * 91.7 + 3.1) * 4375.5),
      };
      a.outs.push(k); b.ins.push(k);
      return e;
    });
    S.ghosts = (entry.ghosts || []).map(([id, x, y]) => ({ id, lx: x, ly: y, x: 0, y: 0 }));
    const roles = new Map();
    S.nodes.forEach((n) => { const k = n.id.includes('__') ? n.id.split('__')[0] : null; if (k) roles.set(k, [...(roles.get(k) || []), n.i]); });
    S.roles = [...roles].map(([name, idx]) => ({ name, idx, x: 0, y: 0, r: 0 }));
    S.disp = new Float64Array(model.stateWidth);
  }

  // ---------------------------------------------------------------- layout
  function layout(s = stage) {
    if (!S.nodes.length) return;
    const w = s.w, h = s.h, small = w < 640;
    const left = (small ? 22 : 40) + (small ? 0 : 292 * S.shift), right = w - (small ? 22 : 40);
    const top = small ? 62 : 84, bottom = h - (small ? 52 : 66);
    const pts = S.nodes.map((n) => [n.lx, n.ly]).concat(S.ghosts.map((g) => [g.lx, g.ly]));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    pts.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    const rw = Math.max(40, right - left), rh = Math.max(40, bottom - top);
    S.rot = (x1 - x0) / Math.max(1e-6, y1 - y0) > 1.3 && rw / rh < 0.9;
    const [lw, lh] = S.rot ? [y1 - y0 || 1, x1 - x0 || 1] : [x1 - x0 || 1, y1 - y0 || 1];
    const n = S.nodes.length;
    const R = clamp((Math.min(rw, rh) / Math.sqrt(n)) * 0.12, 5, small ? 15 : 27);
    const m = R * 1.9 + (small ? 14 : 20);
    const sc = Math.min((rw - 2 * m) / lw, (rh - 2 * m) / lh, small ? 150 : 260);
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, ox = (left + right) / 2, oy = (top + bottom) / 2;
    const place = (p) => {
      const dx = p.lx - mx, dy = p.ly - my;
      p.x = ox + (S.rot ? dy : dx) * sc;
      p.y = oy + (S.rot ? dx : dy) * sc;
    };
    S.nodes.forEach(place); S.ghosts.forEach(place);
    S.R = R;
    S.cx = S.nodes.reduce((a, p) => a + p.x, 0) / n;
    S.cy = S.nodes.reduce((a, p) => a + p.y, 0) / n;
    for (const p of S.nodes) {
      p.r = R;
      const dx = p.x - S.cx, dy = p.y - S.cy, L = Math.hypot(dx, dy);
      [p.ux, p.uy] = L > R * 1.5 ? [dx / L, dy / L] : [0, 1];
    }
    for (const e of S.edges) edgeGeom(e);
    for (const ro of S.roles || []) {
      const ps = ro.idx.map((i) => S.nodes[i]);
      ro.x = ps.reduce((a, p) => a + p.x, 0) / ps.length; ro.y = ps.reduce((a, p) => a + p.y, 0) / ps.length;
      ro.r = Math.max(...ps.map((p) => Math.hypot(p.x - ro.x, p.y - ro.y))) + R * 2.2;
    }
  }
  // (the bank has no self-links or parallel links; a duplicate pair would simply bend further)
  function edgeGeom(e) {
    const A = S.nodes[e.a], B = S.nodes[e.b];
    const dx = B.x - A.x, dy = B.y - A.y;
    const cx = (A.x + B.x) / 2 - dy * e.bend, cy = (A.y + B.y) / 2 + dx * e.bend;
    const ua = Math.hypot(cx - A.x, cy - A.y) || 1, ub = Math.hypot(cx - B.x, cy - B.y) || 1;
    e.cx = cx; e.cy = cy;
    e.x0 = A.x + ((cx - A.x) / ua) * (A.r + 3); e.y0 = A.y + ((cy - A.y) / ua) * (A.r + 3);
    e.x1 = B.x + ((cx - B.x) / ub) * (B.r + 5); e.y1 = B.y + ((cy - B.y) / ub) * (B.r + 5);
  }

  // ---------------------------------------------------------------- solving
  const pristineFor = (s) => S.scale === 1 && S.edits[s].size === 0;
  function driveFor(s) {
    const base = S.hold.drives[s], ed = S.edits[s], out = new Array(base.length);
    for (let i = 0; i < base.length; i++) out[i] = (ed.has(i) ? ed.get(i) : base[i]) * S.scale;
    return out;
  }
  const targetFor = (s, drive) => (pristineFor(s) ? S.hold.targets[s] : solve(S.teacher, drive, { tolerance: TOL }).state);
  function cutSet() {
    const c = new Set(S.cut);
    if (S.cutAll) S.edges.forEach((e) => c.add(e.id));
    for (const [id, mode] of S.modes) if (mode === 'withheld') S.byId.get(id)?.outs.forEach((k) => c.add(S.edges[k].id));
    return c;
  }
  function clampsFor(target) {
    const m = new Map();
    for (const [id, mode] of S.modes) {
      if (mode !== 'measured') continue;
      const n = S.byId.get(id);
      for (let j = 0; j < n.sw; j++) m.set(n.so + j, target[n.so + j]);
    }
    return m;
  }
  // scenario loss over the evaluated (unmeasured) coordinates, as in the report's scoring mask
  function losses(state, target, clamps) {
    let em = 0, eb = 0, c = 0;
    const mean = S.hold.mean;
    for (let i = 0; i < state.length; i++) {
      if (clamps.has(i)) continue;
      em += (state[i] - target[i]) ** 2; eb += (mean[i] - target[i]) ** 2; c++;
    }
    return c ? [em / c, eb / c] : [NaN, NaN];
  }

  function recompute({ animate = false, fast = false } = {}) {
    if (!S.model) return;
    const cut = cutSet(), s = S.scen;
    const drive = driveFor(s), target = targetFor(s, drive), clamps = clampsFor(target);
    let run;
    try { run = solve(S.model, drive, { tolerance: TOL, clamps, cut, trace: true }); } catch (err) { status(err.message); return; }
    if (animate) {
      // wall time of the plain solve: median of three runs after a warm-up, as the report times its solvers (C24 · p. 7)
      const opts = { tolerance: TOL, clamps, cut }, ts = [];
      solve(S.model, drive, opts);
      for (let i = 0; i < 3; i++) { const t0 = performance.now(); solve(S.model, drive, opts); ts.push(performance.now() - t0); }
      S.ms = ts.sort((a, b) => a - b)[1];
    }
    Object.assign(S, { run, target, drive, cutNow: cut, clamps });
    S.dist = run.states.map((x) => x.reduce((mx, v, i) => Math.max(mx, Math.abs(v - run.state[i])), 0));
    S.maxFlow = Math.max(1e-12, ...run.flows[0].values(), 0);
    S.pristine = pristineFor(s) && !cut.size && !clamps.size;
    let sm = 0, sb = 0, one = [NaN, NaN];
    S.hold.drives.forEach((_, k) => {
      let st = run.state, tg = target, cl = clamps;
      if (k !== s) {
        const d = driveFor(k);
        tg = targetFor(k, d); cl = clampsFor(tg);
        st = solve(S.model, d, { tolerance: TOL, clamps: cl, cut }).state;
      }
      const [em, eb] = losses(st, tg, cl);
      if (k === s) one = [em, eb];
      sm += em; sb += eb;
    });
    S.m = { scen: Math.sqrt(one[0] / one[1]), eight: Math.sqrt(sm / sb), mse: one[0], base: one[1] };
    const K = run.iterations;
    S.speed = clamp(K / 2.3, 5, 13) * (fast ? 1.8 : 1);
    if (animate && !reduced && !still()) { S.t = 0; S.playing = true; kick(); } else { S.t = K; S.playing = false; }
    S.lastK = -1;
    renderReadouts();
    renderLive();
    if (!S.playing) settled();
    if (S.sel >= 0) renderInspector();
    redrawAll();
  }
  let pend = 0;
  const schedule = () => { if (!pend) pend = requestAnimationFrame(() => { pend = 0; recompute(); }); };

  function curK(r) { return clamp(Math.floor(S.t + 1e-9), 0, r.iterations); }
  function displayState() {
    const r = S.run;
    if (!r) return;
    const K = r.iterations, t = clamp(S.t, 0, K), k = Math.min(Math.floor(t), K), f = ease(t - k);
    const a = r.states[k], b = r.states[Math.min(k + 1, K)];
    for (let i = 0; i < S.disp.length; i++) S.disp[i] = a[i] + (b[i] - a[i]) * f;
  }
  function settled() {
    const r = S.run;
    if (!r) return;
    coachOn();
    status(`Certified in ${r.iterations} iterations · <span class="nocase">‖x − x*‖<sub>∞</sub> ≤ ${fmtE(r.errorBound)} · ${S.ms.toFixed(2)}\u00a0ms</span> in your browser`, true);
  }

  // ---------------------------------------------------------------- DOM readouts
  function renderHead() {
    const e = S.entry, lab = X('label');
    if (lab.textContent !== e.label) {
      lab.textContent = e.label;
      if (!reduced && gsap) gsap.fromTo(lab, { yPercent: 35, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.7, ease: 'power3.out', overwrite: true });
    }
    X('sig').textContent = e.id;
    const bits = [`<b>${e.id}</b>`, `seed ${e.seed}`, `${e.nodes} nodes`, `${e.links} interlinks`];
    if (e.group === 'migration') bits.push(`${e.method_label}`, `${e.change.before_nodes} → ${e.change.after_nodes} nodes`);
    else bits.push(`${e.params.toLocaleString('en-US')} trainable scalars`);
    bits.push(`encoders ${e.encoders.join(' · ')}`, `merge ${e.merges.length ? e.merges.join(' · ') : 'single link'}`);
    X('meta').innerHTML = bits.map((b) => `<span>${b}</span>`).join('');
    status('Real fitted checkpoint · running in your browser');
  }
  function renderLive() {
    const r = S.run;
    if (!r) return;
    const k = curK(r);
    if (k === S.lastK) return;
    S.lastK = k;
    const res = r.residuals[k], cert = res / (1 - S.model.bound);
    H('k').textContent = `${k} / ${r.iterations}`;
    H('res').textContent = fmtE(res);
    H('cert').textContent = fmtE(cert);
    X('kk').textContent = `k = ${k}`;
    X('res').textContent = fmtE(res);
    X('cert').textContent = fmtE(cert);
    if (S.playing) status(`Solving · Picard iteration ${k} · certificate <span class="nocase">${fmtE(cert)}</span>`, true);
  }
  function setMetric(key, v) {
    const n = X(key);
    if (!n) return;
    n.classList.toggle('is-bad', v > 0.15);
    n.classList.toggle('is-good', v <= 0.15);
    const from = n.__v;
    n.__v = v;
    gsap?.killTweensOf(n);
    if (!Number.isFinite(v)) { n.textContent = '–'; return; }
    if (reduced || !gsap || !Number.isFinite(from) || from === v) { n.textContent = v.toFixed(4); return; }
    const o = { v: from }; // numbers roll to their new value
    gsap.to(o, { v, duration: 0.7, ease: 'power3.out', onUpdate: () => { n.textContent = o.v.toFixed(4); } });
    gsap.to(n, { keyframes: [{ scale: 1.06, duration: 0.15 }, { scale: 1, duration: 0.45, ease: 'power2.out' }] });
  }
  function renderReadouts() {
    const r = S.run, e = S.entry, s = S.scen;
    H('ms').textContent = `${S.ms.toFixed(2)}\u00a0ms`;
    X('its').textContent = `${r.iterations} · ${S.pristine ? S.hold.recorded.iterations[s] : '—'}`;
    X('q').textContent = `${fmtN(S.model.bound)} · ${fmtN(S.model.measuredBound)}`;
    const par = X('parity');
    if (S.pristine) {
      const d = r.state.reduce((mx, v, i) => Math.max(mx, Math.abs(v - S.hold.reference[s][i])), 0);
      par.textContent = `Δ ${fmtE(d)} ✓`;
      par.classList.toggle('is-ok', d <= 3e-12);
    } else { par.textContent = 'n/a · intervened'; par.classList.remove('is-ok'); }
    setMetric('m-scen', S.m.scen);
    setMetric('m-eight', S.m.eight);
    const abl = S.cutAll && ABLATED[e.id];
    setMetric('m-rec', abl || e.nrmse);
    X('m-rec-l').innerHTML = abl ? 'Recorded · all interlinks ablated · <span title="Creation-Construction-Cycle-24-PRIME.pdf">C24 · p.&nbsp;28</span>' : 'Recorded · 320 scenarios';
    X('scen-k').textContent = `scenario ${s + 1} / ${S.hold.drives.length}`;
    const nW = [...S.modes.values()].filter((m) => m === 'withheld').length, nM = S.modes.size - nW;
    const nE = S.edits.reduce((a, m) => a + m.size, 0);
    const parts = [];
    if (S.scale !== 1) parts.push(`×${S.scale.toFixed(2)}`);
    if (nE) parts.push(`${nE} drive edit${nE > 1 ? 's' : ''}`);
    if (nW) parts.push(`${nW} withheld`);
    if (nM) parts.push(`${nM} measured`);
    if (S.cutAll) parts.push('all cut'); else if (S.cut.size) parts.push(`${S.cut.size} cut`);
    X('int').textContent = parts.length ? parts.join(' · ') : 'none';
    const note = X('abl-note');
    if (S.cutAll) {
      note.innerHTML = abl
        ? `Every message zeroed; each node keeps only its local drive path. The report measured <b>${abl}</b> NRMSE for ${e.id} this way, against <b>${e.nrmse.toFixed(4)}</b> intact <span class="xp-ref" title="Creation-Construction-Cycle-24-PRIME.pdf">C24 · p. 28</span>.`
        : 'Every message zeroed; each node keeps only its local drive path — the report’s all-message ablation <span class="xp-ref" title="Creation-Construction-Cycle-24-PRIME.pdf">C24 · p. 23</span>.';
    } else note.textContent = `All-message ablation keeps each node’s local drive path and zeroes every message. ${touch ? 'Tap' : 'Click'} an interlink on the stage to cut it alone.`;
    const cutBtn = q('[data-act="cut-all"]');
    if (cutBtn) cutBtn.setAttribute('aria-pressed', String(S.cutAll));
    $$('.xp-chip', X('scens')).forEach((b, i) => b.setAttribute('aria-pressed', String(i === s)));
  }

  // ---------------------------------------------------------------- picker
  let syncing = false;
  const groupSeg = bindSeg(X('groups'), (v) => {
    if (syncing || !S.index) return;
    const first = S.index.checkpoints.find((c) => c.group === v);
    if (first) pick(first.family);
  });
  function chip(label, sub, attrs) {
    return el('button', { type: 'button', class: 'xp-chip', ...attrs }, [label, sub ? el('i', {}, sub) : null]);
  }
  function renderPicker() {
    const e = S.entry, all = S.index.checkpoints;
    syncing = true; groupSeg.select(e.group); syncing = false;
    const fams = [...new Set(all.filter((c) => c.group === e.group).map((c) => c.family))];
    X('fams').replaceChildren(...fams.map((f) => {
      const c = all.find((x) => x.family === f);
      const ch = c.change, sub = !ch ? `${c.nodes}·${c.links}` : ch.before_nodes === ch.after_nodes ? `${c.nodes} nodes` : `${ch.before_nodes}→${ch.after_nodes}`;
      return chip(c.short, sub, { 'data-fam': f, 'aria-pressed': String(f === e.family), title: c.label, 'data-cursor': 'load' });
    }));
    const sameFam = all.filter((c) => c.family === e.family);
    const seeds = [...new Set(sameFam.map((c) => c.seed))];
    X('seeds').replaceChildren(...seeds.map((sd) => chip(String(sd), null, { 'data-seed': sd, 'aria-pressed': String(sd === e.seed) })));
    const mEl = X('methods');
    mEl.hidden = e.group !== 'migration';
    if (!mEl.hidden) {
      mEl.replaceChildren(...['cold', 'strict', 'aligned'].map((m) => {
        const v = sameFam.find((c) => c.seed === e.seed && c.method === m)?.nrmse;
        return chip(METHOD_SHORT[m], v ? v.toFixed(3) : null, { 'data-method': m, 'aria-pressed': String(m === e.method), title: `NRMSE ${v}` });
      }));
    }
  }
  function pick(family, seed = null, method = null) {
    const all = S.index.checkpoints.filter((c) => c.family === family);
    if (!all.length) return;
    const sd = seed ?? (all.some((c) => c.seed === S.entry?.seed) ? S.entry.seed : all[0].seed);
    const md = method ?? S.entry?.method ?? 'aligned';
    const c = all.find((x) => x.seed === sd && (!x.method || x.method === md)) || all.find((x) => x.seed === sd) || all[0];
    if (c.id !== S.entry?.id || !S.model) load(c.id);
  }
  X('fams').addEventListener('click', (ev) => { const b = ev.target.closest('[data-fam]'); if (b) pick(b.dataset.fam); });
  X('seeds').addEventListener('click', (ev) => { const b = ev.target.closest('[data-seed]'); if (b) pick(S.entry.family, +b.dataset.seed); });
  X('methods').addEventListener('click', (ev) => { const b = ev.target.closest('[data-method]'); if (b) pick(S.entry.family, S.entry.seed, b.dataset.method); });

  function renderScenarios() {
    X('scens').replaceChildren(...S.hold.drives.map((_, i) => chip(String(i + 1), null, { 'data-scen': i, 'aria-pressed': String(i === S.scen), 'aria-label': `Held-out scenario ${i + 1}` })));
  }
  X('scens').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-scen]');
    if (!b || !S.model) return;
    S.scen = +b.dataset.scen;
    recompute({ animate: true });
  });

  // ---------------------------------------------------------------- interventions
  function applyScale() {
    paintRange(scaleInput);
    const out = X('scale-out');
    if (out) out.textContent = `×${(+scaleInput.value).toFixed(2)}`;
  }
  if (scaleInput) {
    bindRange(scaleInput, null, () => {
      applyScale();
      const v = +scaleInput.value;
      if (!S.model || v === S.scale) return;
      S.scale = v;
      schedule();
    });
    scaleInput.addEventListener('change', () => { if (S.model) recompute({ animate: true, fast: true }); });
  }
  section.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-act]');
    if (!b || !S.model) return;
    const act = b.dataset.act;
    if (act === 'solve') recompute({ animate: true });
    else if (act === 'step') {
      if (S.playing) S.playing = false;
      S.boot = 1;
      S.t = S.t >= S.run.iterations ? 0 : Math.floor(S.t) + 1;
      S.lastK = -1; renderLive(); redrawAll();
    } else if (act === 'cut-all') { S.cutAll = !S.cutAll; recompute({ animate: true }); }
    else if (act === 'reset') {
      S.scale = 1; S.cutAll = false; S.cut.clear(); S.modes.clear(); S.edits.forEach((m) => m.clear());
      if (scaleInput) { scaleInput.value = '1'; applyScale(); }
      recompute({ animate: true });
    } else if (act === 'close') select(-1);
    else if (act === 'node-reset' && S.sel >= 0) {
      const n = S.nodes[S.sel];
      for (let j = 0; j < n.dw; j++) S.edits[S.scen].delete(n.dOff + j);
      recompute({ animate: true, fast: true });
    }
  });

  // ---------------------------------------------------------------- inspector
  const modeBtns = $$('[data-mode]', inspEl);
  modeBtns.forEach((b) => b.addEventListener('click', () => { if (S.sel >= 0) setMode(S.nodes[S.sel], b.dataset.mode); }));
  function setMode(n, mode) {
    if (mode === 'live' || S.modes.get(n.id) === mode) S.modes.delete(n.id); else S.modes.set(n.id, mode);
    recompute({ animate: true });
    announce(`${n.name} ${S.modes.get(n.id) || 'live'}.`);
  }
  function select(i) {
    S.sel = i;
    inspEl.hidden = i < 0;
    if (i >= 0) renderInspector();
    if (reduced) { S.shift = i >= 0 ? 1 : 0; layout(); }
    stage.invalidate();
  }
  function renderInspector() {
    const n = S.nodes[S.sel];
    if (!n) return;
    const mode = S.modes.get(n.id) || 'live';
    X('node').textContent = n.name;
    X('node-sub').textContent = `${n.enc} encoder · drive ${n.dw} → state ${n.sw} · ${n.ins.length} in (${n.merge}) · ${n.outs.length} out`;
    modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    inspEl.classList.toggle('is-withheld', mode === 'withheld');
    inspEl.classList.toggle('is-measured', mode === 'measured');
    X('mode-note').innerHTML = mode === 'withheld'
      ? `Its ${n.outs.length} outgoing message${n.outs.length === 1 ? ' is' : 's are'} zeroed: the rest of the graph solves without hearing ${n.name}. Its own drive path stays intact.`
      : mode === 'measured'
        ? '<q>A clamp replaces each observed output coordinate with its supplied value at every update.</q><cite title="Creation-Construction-Cycle-24-PRIME.pdf">C24 · p. 6</cite>Supplied values: the teacher’s target. Measured coordinates leave the score.'
        : `Its drive enters through the ${n.enc} encoder; its state feeds ${n.outs.length} interlink${n.outs.length === 1 ? '' : 's'}. Drag a drive — the teacher is re-solved for the new target.`;
    if (inspFor !== n.i || inspScen !== S.scen) {
      inspFor = n.i; inspScen = S.scen;
      X('drives').replaceChildren(...Array.from({ length: n.dw }, (_, j) => {
        const input = el('input', { type: 'range', min: '-4', max: '4', step: '0.01', 'aria-label': `${n.name} drive coordinate ${j + 1}` });
        const out = el('output', {});
        const row = el('div', { class: 'xp-drive' }, [el('span', { html: `u<sub>${j + 1}</sub>` }), input, out]);
        const coord = n.dOff + j;
        input.addEventListener('input', () => {
          const v = +input.value, orig = S.hold.drives[S.scen][coord];
          if (Math.abs(v - orig) < 0.005) S.edits[S.scen].delete(coord); else S.edits[S.scen].set(coord, v);
          paintRange(input); out.textContent = sign(v, 2);
          row.classList.toggle('is-moved', S.edits[S.scen].has(coord));
          schedule();
        });
        input.addEventListener('change', () => recompute({ animate: true, fast: true }));
        return row;
      }));
    }
    $$('.xp-drive', X('drives')).forEach((row, j) => {
      const coord = n.dOff + j, input = $('input', row), v = S.edits[S.scen].get(coord) ?? S.hold.drives[S.scen][coord];
      if (document.activeElement !== input) input.value = String(v);
      paintRange(input);
      $('output', row).textContent = sign(+input.value, 2);
      row.classList.toggle('is-moved', S.edits[S.scen].has(coord));
    });
  }

  // ---------------------------------------------------------------- pointer on the stage
  function hitNode(x, y) {
    let best = -1, bd = Infinity;
    for (const n of S.nodes) {
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < n.r + (touch ? 12 : 7) && d < bd) { bd = d; best = n.i; }
    }
    return best;
  }
  function hitEdge(x, y) {
    let best = -1, bd = touch ? 12 : 6;
    for (const e of S.edges) {
      for (let k = 1; k < 16; k++) {
        const [px, py] = qPoint(e.x0, e.y0, e.cx, e.cy, e.x1, e.y1, k / 16);
        const d = Math.hypot(px - x, py - y);
        if (d < bd) { bd = d; best = e.k; }
      }
    }
    return best;
  }
  function nodeTip(n) {
    const v = (j) => S.disp[n.so + j], t = (j) => S.target[n.so + j];
    const rows = Array.from({ length: n.sw }, (_, j) => `x<sub>${j + 1}</sub> ${sign(v(j))} · target ${sign(t(j))}`).join('<br>');
    const err = Math.max(...Array.from({ length: n.sw }, (_, j) => Math.abs(v(j) - t(j))));
    const mode = S.modes.get(n.id);
    return `<b>${n.name}</b>${mode ? ` · ${mode}` : ''}${n.created ? ' · new node' : ''}<br><span style="color:#7d86a3">${n.enc} · ${n.dw} → ${n.sw} · ${n.ins.length} in (${n.merge}) · ${n.outs.length} out</span><br>${rows}<br>max |error| ${fmtE(err)}`;
  }
  function edgeTip(e) {
    const A = S.nodes[e.a], B = S.nodes[e.b], uses = S.blockUse.get(e.block) || 1;
    const cut = S.cutNow.has(e.id), lv = S.run?.levels?.get(e.id) ?? 0;
    const why = cut ? (S.cut.has(e.id) ? 'cut' : S.cutAll ? 'cut · all-message ablation' : `cut · ${A.name} withheld`) : `standing message ${fmtN(lv, 3)}`;
    return `<b>${e.id}</b> · ${A.name} → ${B.name}${e.created ? ' · new link' : ''}<br><span style="color:#7d86a3">block ${e.block}${uses > 1 ? ` · shared by ${uses} links` : ''} · width ${e.w}</span><br>${why}<br><span style="color:#7d86a3">click to ${S.cut.has(e.id) ? 'restore' : 'cut'}</span>`;
  }
  function onPointer(type, p, ev) {
    if (!S.nodes.length) return;
    if (type === 'leave') { S.hoverNode = S.hoverEdge = -1; tip.hide(); return; }
    if (type === 'down') { S.down = { x: p.x, y: p.y }; return; }
    if (type === 'up' && (ev?.target !== canvas || !S.down)) { S.down = null; return; }
    const ni = hitNode(p.x, p.y), ei = ni < 0 ? hitEdge(p.x, p.y) : -1;
    if (ni >= 0 || ei >= 0 || type === 'up') coachOff();
    if (type === 'move') {
      if (ni !== S.hoverNode || ei !== S.hoverEdge) { S.hoverNode = ni; S.hoverEdge = ei; stage.invalidate(); }
      if (ni >= 0 || ei >= 0) {
        const r = canvas.getBoundingClientRect(), sx = r.width / canvas.clientWidth;
        const tx = ni >= 0 ? S.nodes[ni].x : p.x, ty = ni >= 0 ? S.nodes[ni].y - S.nodes[ni].r : p.y;
        tip.show(r.left + tx * sx, r.top + ty * sx - 4, ni >= 0 ? nodeTip(S.nodes[ni]) : edgeTip(S.edges[ei]), ty < 150 ? 'bottom' : 'top');
      } else tip.hide();
      return;
    }
    if (type === 'up' && Math.hypot(p.x - S.down.x, p.y - S.down.y) < 8) {
      S.down = null;
      if (ni >= 0) select(S.sel === ni ? -1 : ni);
      else if (ei >= 0) {
        const id = S.edges[ei].id;
        if (S.cut.has(id)) S.cut.delete(id); else S.cut.add(id);
        recompute({ animate: true, fast: true });
        announce(`Interlink ${id} ${S.cut.has(id) ? 'cut' : 'restored'}.`);
      } else select(-1);
      if (touch) setTimeout(() => tip.hide(), 2200);
    }
    S.down = null;
  }
  canvas.addEventListener('keydown', (ev) => {
    if (!S.nodes.length) return;
    coachOff();
    const n = S.nodes.length;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') select((S.sel + 1) % n);
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') select((S.sel - 1 + n) % n);
    else if (ev.key === 'Escape') select(-1);
    else if ((ev.key === 'w' || ev.key === 'm') && S.sel >= 0) setMode(S.nodes[S.sel], ev.key === 'w' ? 'withheld' : 'measured');
    else return;
    ev.preventDefault();
    if (S.sel >= 0) announce(`${S.nodes[S.sel].name} selected.`);
  });

  // ---------------------------------------------------------------- drawing: graph stage
  const tmp = [0, 0, 0];
  function nodeErr(n) {
    let e = 0;
    for (let j = 0; j < n.sw; j++) e = Math.max(e, Math.abs(S.disp[n.so + j] - S.target[n.so + j]));
    return e;
  }
  function nodeAct(n) {
    const r = S.run;
    if (!S.playing || !r) return 0;
    const k = curK(r), a = r.states[k], b = r.states[Math.min(k + 1, r.iterations)];
    let d = 0;
    for (let j = 0; j < n.sw; j++) d = Math.max(d, Math.abs(b[n.so + j] - a[n.so + j]));
    return clamp(Math.sqrt(d / 0.6));
  }
  function draw(g, time, dt, s) {
    g.clearRect(0, 0, s.w, s.h);
    if (!S.run || !S.nodes.length) return;
    const want = S.sel >= 0 && s.w >= 640 ? 1 : 0;
    if (Math.abs(S.shift - want) > 0.002) { S.shift = reduced ? want : damp(S.shift, want, 7, dt); layout(s); }
    displayState();
    drawRoles(g);
    drawGhosts(g);
    drawEdges(g);
    if (!reduced) drawPulses(g, time);
    for (const n of S.nodes) drawNode(g, n, time);
    if (!reduced && S.lockAt) drawLock(g);
    drawLabels(g);
    if (S.coachAt && !S.coached) drawCoach(g, time, s);
  }
  // the coach: rings leaving one node, and the callout placed beside it (no layout reads here)
  function drawCoach(g, time, s) {
    let n = S.nodes[0];
    for (const m of S.nodes) if (m.y < n.y - 1) n = m; // the topmost node has room beside it
    if (!n) return;
    const a0 = clamp((performance.now() - S.coachAt) / 600);
    g.save();
    g.lineWidth = 1.3;
    for (let k = 0; k < (reduced ? 1 : 2); k++) {
      const ph = reduced ? 0.3 : fract(time * 0.55 + k * 0.5);
      g.strokeStyle = rgb(RGB.ink, 0.6 * (1 - ph) * a0);
      g.beginPath(); g.arc(n.x, n.y, n.r + 7 + ph * S.R * 1.7, 0, TAU); g.stroke();
    }
    g.restore();
    if (!coachEl) return;
    if (s.w < 640) { // phones: no room beside a node — the callout sits under the stage label, the rings mark the node
      if (coachXY !== 'top') { coachXY = 'top'; coachEl.classList.add('is-top'); coachEl.style.left = ''; coachEl.style.top = ''; }
      return;
    }
    coachEl.classList.remove('is-top');
    const gap = n.r + 16 + S.R * 0.5, side = n.x + gap + 200 < s.w - 12 ? 1 : -1;
    const x = Math.round(n.x + side * gap), y = Math.round(n.y), key = `${x},${y},${side}`;
    if (key === coachXY) return;
    coachXY = key;
    coachEl.style.left = `${x}px`;
    coachEl.style.top = `${y}px`;
    coachEl.classList.toggle('is-left', side < 0);
  }
  // the moment the certificate drops below ε: one ring leaves every node, the equilibrium is locked in
  function drawLock(g) {
    const age = (performance.now() - S.lockAt) / 1100;
    if (age >= 1 || age < 0) return;
    const e = 1 - (1 - age) ** 3, a = (1 - age) ** 2;
    g.save();
    g.lineWidth = 1.4;
    for (const n of S.nodes) {
      const c = S.modes.get(n.id) === 'measured' ? RGB.lime : RGB.cyan;
      g.strokeStyle = rgb(c, 0.55 * a);
      g.beginPath(); g.arc(n.x, n.y, n.r + 4 + e * S.R * 1.9, 0, TAU); g.stroke();
    }
    g.restore();
  }
  function drawRoles(g) {
    if (!S.roles?.length) return;
    g.save();
    g.font = '600 11px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'bottom';
    for (const ro of S.roles) {
      const ap = clamp(S.boot * 1.6 - 0.3);
      const gr = g.createRadialGradient(ro.x, ro.y, ro.r * 0.2, ro.x, ro.y, ro.r);
      gr.addColorStop(0, rgb(RGB.violet, 0.07 * ap)); gr.addColorStop(1, rgb(RGB.violet, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(ro.x, ro.y, ro.r, 0, TAU); g.fill();
      g.strokeStyle = rgb(RGB.violet, 0.22 * ap); g.setLineDash([2, 6]);
      g.beginPath(); g.arc(ro.x, ro.y, ro.r, 0, TAU); g.stroke(); g.setLineDash([]);
      g.fillStyle = rgb(RGB.violet, 0.75 * ap); g.fillText(ro.name, ro.x, ro.y - ro.r - 4);
    }
    g.restore();
  }
  function drawGhosts(g) {
    g.save();
    g.setLineDash([3, 4]); g.lineWidth = 1; g.strokeStyle = 'rgba(125,134,163,.45)';
    g.font = '500 10.5px "JetBrains Mono", monospace'; g.fillStyle = 'rgba(125,134,163,.75)'; g.textAlign = 'center';
    for (const gh of S.ghosts) {
      g.beginPath(); g.arc(gh.x, gh.y, S.R * 0.85, 0, TAU); g.stroke();
      g.fillText(`${gh.id} · removed`, gh.x, gh.y + S.R + 14);
    }
    g.restore();
  }
  function bootFor(i, n, span = 0.5) { return clamp((S.boot - (i / Math.max(1, n)) * span) / (1 - span)); }
  function drawEdges(g) {
    const ne = S.edges.length;
    for (const e of S.edges) {
      const ap = clamp((S.boot - 0.2 - (e.k / Math.max(1, ne)) * 0.4) / 0.4);
      if (ap <= 0) continue;
      const A = S.nodes[e.a];
      const cut = S.cutNow.has(e.id);
      const hot = S.hoverEdge === e.k || S.sel === e.a || S.sel === e.b || S.hoverNode === e.a || S.hoverNode === e.b;
      const col = cut ? (S.modes.get(A.id) === 'withheld' && !S.cut.has(e.id) && !S.cutAll ? RGB.amber : RGB.red) : e.created ? RGB.violet : RGB.cyan;
      g.lineWidth = 0.7 + e.w * 0.32 + (hot ? 0.9 : 0);
      g.strokeStyle = rgb(col, cut ? 0.5 : hot ? 0.72 : 0.2 + (e.created ? 0.15 : 0));
      g.setLineDash(cut ? [3, 5] : []);
      // partial quadratic (de Casteljau) for the intro draw-in
      const c1x = lerp(e.x0, e.cx, ap), c1y = lerp(e.y0, e.cy, ap);
      const [ex, ey] = qPoint(e.x0, e.y0, e.cx, e.cy, e.x1, e.y1, ap);
      g.beginPath(); g.moveTo(e.x0, e.y0); g.quadraticCurveTo(c1x, c1y, ex, ey); g.stroke();
      g.setLineDash([]);
      if (ap > 0.96) {
        const [px, py] = qPoint(e.x0, e.y0, e.cx, e.cy, e.x1, e.y1, 0.9);
        const ang = Math.atan2(e.y1 - py, e.x1 - px), hd = 5 + e.w * 0.6 + (hot ? 1.5 : 0);
        g.beginPath();
        g.moveTo(e.x1 - hd * Math.cos(ang - 0.42), e.y1 - hd * Math.sin(ang - 0.42));
        g.lineTo(e.x1, e.y1);
        g.lineTo(e.x1 - hd * Math.cos(ang + 0.42), e.y1 - hd * Math.sin(ang + 0.42));
        g.stroke();
        if (cut) {
          const [mx, my] = qPoint(e.x0, e.y0, e.cx, e.cy, e.x1, e.y1, 0.5), z = 3.5;
          g.strokeStyle = rgb(col, 0.9); g.lineWidth = 1.4;
          g.beginPath(); g.moveTo(mx - z, my - z); g.lineTo(mx + z, my + z); g.moveTo(mx + z, my - z); g.lineTo(mx - z, my + z); g.stroke();
        }
      }
    }
  }
  function drawPulses(g, time) {
    const r = S.run;
    if (S.boot < 0.8) return;
    const K = r.iterations, solving = S.t < K;
    const k = curK(r), f = ease(fract(Math.max(0, S.t)));
    g.globalCompositeOperation = 'lighter';
    for (const e of S.edges) {
      if (S.cutNow.has(e.id)) continue;
      let a, pos;
      if (solving) { a = Math.sqrt(clamp((r.flows[k].get(e.id) || 0) / S.maxFlow)); pos = f; }
      else { a = 0.1 + 0.32 * (r.levels.get(e.id) || 0); pos = fract(time * 0.3 + e.seed); }
      if (a < 0.03) continue;
      const [px, py] = qPoint(e.x0, e.y0, e.cx, e.cy, e.x1, e.y1, pos);
      const sz = (solving ? 9 : 6) + e.w * 1.4;
      g.globalAlpha = Math.min(1, a);
      g.drawImage(e.created ? SPR.violet : SPR.cyan, px - sz, py - sz, sz * 2, sz * 2);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
  function drawNode(g, n, time) {
    const ap = bootFor(n.i, S.nodes.length);
    if (ap <= 0) return;
    const sc = backOut(ap), r = n.r * sc * (S.hoverNode === n.i ? 1.12 : 1);
    const mode = S.modes.get(n.id), err = nodeErr(n), act = nodeAct(n);
    const c = mode === 'measured' ? RGB.lime : heat(errT(err), tmp);
    // drive fan: one tick per drive coordinate, pointing away from the graph
    const base = Math.atan2(n.uy, n.ux), spread = Math.min(0.9, 0.24 * n.dw);
    g.lineWidth = 1.2; g.lineCap = 'round';
    for (let j = 0; j < n.dw; j++) {
      const u = S.drive[n.dOff + j], edited = S.edits[S.scen].has(n.dOff + j);
      const a = base + (n.dw > 1 ? (j / (n.dw - 1) - 0.5) * spread : 0), len = (0.2 + 0.75 * Math.min(1, Math.abs(u) / 3)) * S.R * sc;
      g.strokeStyle = edited ? rgb(RGB.amber, 0.95) : u >= 0 ? 'rgba(185,192,214,.5)' : 'rgba(125,134,163,.42)';
      g.beginPath(); g.moveTo(n.x + Math.cos(a) * (r + 4), n.y + Math.sin(a) * (r + 4));
      g.lineTo(n.x + Math.cos(a) * (r + 4 + len), n.y + Math.sin(a) * (r + 4 + len)); g.stroke();
    }
    // halo
    const glow = 0.18 + act * 0.8 + (S.sel === n.i ? 0.3 : 0);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = Math.min(1, glow);
    const hs = r * (2.6 + act * 1.4);
    g.drawImage(mode === 'measured' ? SPR.lime : mode === 'withheld' ? SPR.amber : SPR.cyan, n.x - hs, n.y - hs, hs * 2, hs * 2);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    // body + error ring
    g.fillStyle = '#060912';
    g.beginPath(); g.arc(n.x, n.y, r, 0, TAU); g.fill();
    g.lineWidth = 1.7; g.strokeStyle = rgb(c, 0.95);
    g.beginPath(); g.arc(n.x, n.y, r, 0, TAU); g.stroke();
    // state bars (value in [-1, 1]) with the target as a tick
    if (r >= 7.5) {
      const bw = (r * 1.15) / n.sw, x0 = n.x - (bw * n.sw) / 2, hh = r * 0.66;
      for (let j = 0; j < n.sw; j++) {
        const v = clamp(S.disp[n.so + j], -1, 1), tv = clamp(S.target[n.so + j], -1, 1), bx = x0 + j * bw;
        g.fillStyle = mode === 'measured' ? rgb(RGB.lime, 0.9) : rgb(RGB.cyan, 0.85);
        g.fillRect(bx + bw * 0.18, n.y, bw * 0.64, -v * hh);
        g.fillStyle = 'rgba(238,241,250,.95)';
        g.fillRect(bx + bw * 0.05, n.y - tv * hh - 0.8, bw * 0.9, 1.6);
      }
    }
    // role rings
    if (mode) {
      g.save();
      g.strokeStyle = rgb(mode === 'measured' ? RGB.lime : RGB.amber, 0.9); g.lineWidth = 1.3;
      if (mode === 'withheld') { g.setLineDash([3, 3]); g.lineDashOffset = -time * 8; }
      g.beginPath(); g.arc(n.x, n.y, r + 4.5, 0, TAU); g.stroke();
      if (mode === 'measured') {
        for (let k = 0; k < 4; k++) {
          const a = k * (TAU / 4) + TAU / 8, x = n.x + Math.cos(a) * (r + 8), y = n.y + Math.sin(a) * (r + 8);
          g.beginPath(); g.arc(x, y, 1.6, 0, TAU); g.fillStyle = rgb(RGB.lime, 0.95); g.fill();
        }
      }
      g.restore();
    }
    if (S.sel === n.i) {
      g.save(); g.strokeStyle = 'rgba(238,241,250,.8)'; g.lineWidth = 1; g.setLineDash([2, 4]); g.lineDashOffset = time * 6;
      g.beginPath(); g.arc(n.x, n.y, r + 9, 0, TAU); g.stroke(); g.restore();
    }
  }
  function drawLabels(g) {
    const n = S.nodes.length, fs = n > 24 && S.R < 9 ? 10 : 11;
    g.font = `500 ${fs}px "JetBrains Mono", monospace`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of S.nodes) {
      const ap = bootFor(p.i, n);
      if (ap <= 0.3) continue;
      const hot = S.hoverNode === p.i || S.sel === p.i;
      const d = p.r + S.R * 0.95 + 14;
      g.fillStyle = hot ? 'rgba(238,241,250,1)' : p.created ? 'rgba(170,150,255,.95)' : 'rgba(185,192,214,.78)';
      g.globalAlpha = clamp((ap - 0.3) / 0.5);
      g.fillText(p.name, p.x + p.ux * d, p.y + p.uy * d);
    }
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- drawing: convergence trace
  const traceGeo = { padL: 46, padR: 12, padT: 12, padB: 24, kmax: 1 };
  function drawTrace(g, time, dt, s) {
    if (!s.visible) return; // off screen: drawn by its first frame on screen
    g.clearRect(0, 0, s.w, s.h);
    const r = S.run;
    if (!r) return;
    const { padL, padR, padT, padB } = traceGeo, K = r.iterations, qb = S.model.bound;
    const kmax = (traceGeo.kmax = Math.max(K, 3));
    const cert = r.residuals.map((v) => v / (1 - qb));
    const top = Math.ceil(Math.log10(Math.max(cert[0], 1e-11))), bot = -14;
    const xk = (k) => padL + (k / kmax) * (s.w - padL - padR);
    const y = (v) => padT + ((top - Math.log10(Math.max(v, 1e-16))) / (top - bot)) * (s.h - padT - padB);
    g.font = '500 10.5px "JetBrains Mono", monospace'; g.textBaseline = 'middle'; g.textAlign = 'right';
    for (let d = top; d >= bot; d -= 2) {
      const yy = y(10 ** d);
      g.strokeStyle = 'rgba(160,180,255,.08)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(padL, yy); g.lineTo(s.w - padR, yy); g.stroke();
      g.fillStyle = 'rgba(125,134,163,.8)'; g.fillText(`1e${d < 0 ? MINUS : ''}${Math.abs(d)}`, padL - 6, yy);
    }
    g.textAlign = 'center'; g.textBaseline = 'top';
    const stepK = kmax > 24 ? 10 : 5;
    for (let k = 0; k <= kmax; k += stepK) { g.fillStyle = 'rgba(125,134,163,.7)'; g.fillText(String(k), xk(k), s.h - padB + 7); }
    // tolerance ε
    const ye = y(TOL);
    g.strokeStyle = rgb(RGB.lime, 0.55); g.setLineDash([4, 4]);
    g.beginPath(); g.moveTo(padL, ye); g.lineTo(s.w - padR, ye); g.stroke(); g.setLineDash([]);
    g.textAlign = 'left'; g.textBaseline = 'bottom'; g.fillStyle = rgb(RGB.lime, 0.8); g.fillText('ε = 1e−12 · stop', padL + 4, ye - 3);
    // q^k: the contraction the certificate guarantees
    g.strokeStyle = 'rgba(125,134,163,.55)'; g.setLineDash([1, 3]);
    g.beginPath();
    for (let k = 0; k <= kmax; k++) { const v = cert[0] * qb ** k; if (k) g.lineTo(xk(k), y(v)); else g.moveTo(xk(k), y(v)); }
    g.stroke(); g.setLineDash([]);
    const tt = clamp(S.t, 0, K);
    const series = (vals, color, dash, upto) => {
      g.strokeStyle = color; g.lineWidth = 1.6; g.setLineDash(dash);
      g.beginPath();
      let started = false;
      for (let k = 0; k <= Math.min(Math.floor(tt), upto); k++) {
        if (!(vals[k] > 0)) continue;
        if (started) g.lineTo(xk(k), y(vals[k])); else { g.moveTo(xk(k), y(vals[k])); started = true; }
      }
      const k = Math.floor(tt);
      if (started && k < upto && vals[k + 1] > 0) {
        const f = tt - k, ly = lerp(Math.log10(vals[k]), Math.log10(vals[k + 1]), f);
        g.lineTo(xk(k + f), y(10 ** ly));
      }
      g.stroke(); g.setLineDash([]);
    };
    series(S.dist, rgb(RGB.cyan, 0.95), [], K - 1);
    series(cert, rgb(RGB.violet, 0.95), [5, 3], K);
    const k = Math.min(Math.floor(tt), K), cx = xk(tt);
    g.strokeStyle = 'rgba(238,241,250,.25)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(cx, padT); g.lineTo(cx, s.h - padB); g.stroke();
    g.globalCompositeOperation = 'lighter';
    g.drawImage(SPR.violet, cx - 9, y(cert[k]) - 9, 18, 18);
    if (k < K && S.dist[k] > 0) g.drawImage(SPR.cyan, cx - 9, y(S.dist[k]) - 9, 18, 18);
    g.globalCompositeOperation = 'source-over';
  }
  function tracePointer(type, p) {
    if (!S.run || !(type === 'down' || (type === 'move' && trace.pointer.down))) return;
    const { padL, padR, kmax } = traceGeo;
    S.playing = false; S.boot = 1;
    S.t = clamp(Math.round(((p.x - padL) / (trace.w - padL - padR)) * kmax), 0, S.run.iterations);
    S.lastK = -1; renderLive(); redrawAll();
  }

  // ---------------------------------------------------------------- drawing: error strip
  const stripGeo = { cols: [] };
  function drawStrip(g, time, dt, s) {
    if (!s.visible) return; // off screen: drawn by its first frame on screen
    g.clearRect(0, 0, s.w, s.h);
    if (!S.run) return;
    displayState();
    const padL = 32, padR = 10, padT = 14, labelH = 24, heatH = 12;
    const nodes = S.nodes, SW = S.model.stateWidth, gap = SW > 40 ? 3 : 7;
    const cw = (s.w - padL - padR - gap * (nodes.length - 1)) / SW;
    const yTop = padT, yBot = s.h - labelH - heatH - 10, mid = (yTop + yBot) / 2, half = (yBot - yTop) / 2;
    const yv = (v) => mid - clamp(v, -1.05, 1.05) * half;
    g.font = '500 10.5px "JetBrains Mono", monospace'; g.textAlign = 'right'; g.textBaseline = 'middle';
    [[1, '+1'], [0, '0'], [-1, `${MINUS}1`]].forEach(([v, l]) => {
      g.fillStyle = 'rgba(125,134,163,.75)'; g.fillText(l, padL - 8, yv(v));
      g.strokeStyle = v === 0 ? 'rgba(160,180,255,.16)' : 'rgba(160,180,255,.07)';
      g.beginPath(); g.moveTo(padL, yv(v)); g.lineTo(s.w - padR, yv(v)); g.stroke();
    });
    stripGeo.cols = [];
    let x = padL;
    const mean = S.hold.mean, hy = yBot + 8;
    for (const n of nodes) {
      const x0 = x;
      for (let j = 0; j < n.sw; j++) {
        const i = n.so + j, cx = x + cw / 2, pv = S.disp[i], tv = S.target[i], e = Math.abs(pv - tv), measured = S.clamps.has(i);
        stripGeo.cols.push({ x0: x, x1: x + cw, i, n, j });
        const tw = Math.min(cw * 0.7, 30);
        g.strokeStyle = 'rgba(125,134,163,.55)'; g.setLineDash([2, 2]); g.lineWidth = 1;
        g.beginPath(); g.moveTo(cx - tw / 2, yv(mean[i])); g.lineTo(cx + tw / 2, yv(mean[i])); g.stroke(); g.setLineDash([]);
        heat(errT(e), tmp);
        g.strokeStyle = rgb(tmp, 0.85); g.lineWidth = Math.max(1, Math.min(3, cw * 0.18));
        g.beginPath(); g.moveTo(cx, yv(pv)); g.lineTo(cx, yv(tv)); g.stroke();
        g.fillStyle = 'rgba(238,241,250,.95)'; g.fillRect(cx - tw / 2, yv(tv) - 0.75, tw, 1.5);
        const pr = Math.max(1.6, Math.min(3.6, cw * 0.22));
        if (measured) { g.fillStyle = rgb(RGB.lime, 1); g.fillRect(cx - pr, yv(pv) - pr, pr * 2, pr * 2); }
        else { g.drawImage(SPR.cyan, cx - pr * 3, yv(pv) - pr * 3, pr * 6, pr * 6); }
        g.fillStyle = measured ? rgb(RGB.lime, 0.75) : rgb(tmp, 0.95);
        g.fillRect(x + (cw > 4 ? 0.6 : 0), hy, Math.max(0.8, cw - (cw > 4 ? 1.2 : 0.2)), heatH);
        if (cw >= 50) {
          g.save(); g.font = '500 10px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'top';
          g.fillStyle = measured ? rgb(RGB.lime, 0.8) : rgb(tmp, 0.9);
          g.fillText(measured ? 'measured' : fmtE(e, 1), cx, yTop + 1); g.restore();
        }
        x += cw;
      }
      const wN = x - x0;
      if (wN >= 24 || nodes.length <= 12) {
        g.fillStyle = S.sel === n.i || S.hoverNode === n.i ? 'rgba(238,241,250,1)' : 'rgba(125,134,163,.85)';
        g.textAlign = 'center'; g.textBaseline = 'top';
        g.font = `500 ${wN < 34 ? 9.5 : 11}px "JetBrains Mono", monospace`;
        g.fillText(wN < 46 ? n.name.replace(/^.*·/, '') : n.name, x0 + wN / 2, hy + heatH + 6);
      }
      if (S.sel === n.i) { g.strokeStyle = 'rgba(238,241,250,.35)'; g.strokeRect(x0 - 2, yTop - 4, wN + 4, hy + heatH - yTop + 6); }
      x += gap;
    }
  }
  function stripPointer(type, p) {
    if (type === 'leave' || !S.run) { tip.hide(); return; }
    if (type !== 'move' && type !== 'down') return;
    if (touch && type === 'down') setTimeout(() => tip.hide(), 2200);
    const c = stripGeo.cols.find((col) => p.x >= col.x0 && p.x < col.x1);
    if (!c) { tip.hide(); return; }
    const pv = S.disp[c.i], tv = S.target[c.i], r = strip.canvas.getBoundingClientRect();
    tip.show(r.left + (c.x0 + c.x1) / 2, r.top + 8, `<b>${c.n.name}</b> · state ${c.j + 1}${S.clamps.has(c.i) ? ' · measured' : ''}<br>prediction ${sign(pv)}<br>target ${sign(tv)}<br>|error| ${fmtE(Math.abs(pv - tv))}<br><span style="color:#7d86a3">training mean ${sign(S.hold.mean[c.i])}</span>`, 'top');
  }

  // ---------------------------------------------------------------- drawing: the bank
  const bankGeo = { dots: [], hover: -1 };
  const LMIN = Math.log10(0.002), LMAX = Math.log10(0.25);
  function drawBank(g, time, dt, s) {
    if (!s.visible) return; // off screen (the index arrived far from the viewport): drawn by its first frame on screen
    g.clearRect(0, 0, s.w, s.h);
    const idx = S.index;
    if (!idx) return;
    const small = s.w < 560, labelW = small ? 6 : 118, padR = small ? 40 : 12, top = small ? 12 : 8, bottom = 24;
    const rowH = (s.h - top - bottom) / ROWS.length;
    const xv = (v) => labelW + ((Math.log10(v) - LMIN) / (LMAX - LMIN)) * (s.w - labelW - padR);
    g.font = `500 ${small ? 10 : 11}px "JetBrains Mono", monospace`;
    if ('letterSpacing' in g) g.letterSpacing = '0.08em';
    ROWS.forEach((row, i) => {
      const y = top + rowH * (i + 0.5);
      g.fillStyle = S.entry?.group === row ? 'rgba(238,241,250,.95)' : 'rgba(125,134,163,.85)';
      // phones: the row name sits above its lane band, so the plot keeps the full width
      g.textAlign = 'left'; g.textBaseline = small ? 'top' : 'middle'; g.fillText(ROW_LABEL[row].toUpperCase(), 0, small ? y - rowH / 2 - 3 : y);
      if (i === ROWS.length - 1 && 'letterSpacing' in g) g.letterSpacing = '0px';
      g.strokeStyle = 'rgba(160,180,255,.08)'; g.beginPath(); g.moveTo(labelW, y); g.lineTo(s.w - padR, y); g.stroke();
    });
    g.textAlign = 'center'; g.textBaseline = 'top';
    [0.003, 0.01, 0.03, 0.1].forEach((v) => {
      const x = xv(v);
      g.strokeStyle = 'rgba(160,180,255,.07)'; g.beginPath(); g.moveTo(x, top); g.lineTo(x, s.h - bottom); g.stroke();
      g.fillStyle = 'rgba(125,134,163,.75)'; g.fillText(String(v), x, s.h - bottom + 7);
    });
    const xt = xv(0.15);
    g.strokeStyle = rgb(RGB.magenta, 0.7); g.setLineDash([4, 4]);
    g.beginPath(); g.moveTo(xt, top); g.lineTo(xt, s.h - bottom); g.stroke(); g.setLineDash([]);
    g.fillStyle = rgb(RGB.magenta, 0.9); g.textBaseline = 'top';
    if (small) { g.textAlign = 'left'; g.fillText('0.15', xt + 5, top); g.fillText('target', xt + 5, top + 13); }
    else { g.textAlign = 'right'; g.fillText('0.15 target', xt - 5, top); }
    bankGeo.dots = [];
    const lane = (c) => (c.group === 'migration' ? { cold: -1, strict: 0, aligned: 1 }[c.method]
      : c.group === 'topology-matrix' ? (c.family.startsWith('star') ? -0.6 : 0.6) : c.group === 'benchmark' ? (c.seed === 7 ? -0.5 : 0.5) : 0);
    const trios = new Map(), caseOf = (c) => `${c.family}|${c.seed}`;
    idx.checkpoints.forEach((c, i) => {
      const row = ROWS.indexOf(c.group), y = top + rowH * (row + 0.5) + lane(c) * rowH * 0.27;
      const appear = clamp((S.bankIn - (i / idx.checkpoints.length) * 0.6) / 0.4);
      if (appear <= 0) return;
      const d = { i, x: lerp(labelW, xv(c.nrmse), ease(appear)), y, c, appear };
      bankGeo.dots.push(d);
      if (c.group === 'migration') { const k = caseOf(c); if (!trios.has(k)) trios.set(k, {}); trios.get(k)[c.method] = d; }
    });
    // each edited graph was fitted three ways; for the loaded or hovered one an arc carries its scratch fit
    // over to its aligned fit, so the gain of channel alignment reads as a jump to the left
    // (all twelve at once would blur into a band)
    const hovC = bankGeo.dots.find((d) => d.i === bankGeo.hover)?.c, focus = [S.entry, hovC].filter((c) => c?.group === 'migration').map(caseOf);
    g.lineWidth = 1.2; g.strokeStyle = 'rgba(238,241,250,.75)';
    for (const k of new Set(focus)) {
      const t = trios.get(k);
      if (!t?.cold || !t.aligned || Math.min(t.cold.appear, t.aligned.appear) < 0.98) continue;
      const x0 = t.cold.x, y0 = t.cold.y - 4, x1 = t.aligned.x, y1 = t.aligned.y - 4;
      const lift = clamp(Math.abs(x0 - x1) * 0.16, 7, rowH * 0.62), cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - lift;
      g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke();
      const ang = Math.atan2(y1 - cy, x1 - cx);
      g.beginPath();
      g.moveTo(x1 - 5 * Math.cos(ang - 0.45), y1 - 5 * Math.sin(ang - 0.45));
      g.lineTo(x1, y1);
      g.lineTo(x1 - 5 * Math.cos(ang + 0.45), y1 - 5 * Math.sin(ang + 0.45));
      g.stroke();
    }
    g.lineWidth = 1;
    for (const d of bankGeo.dots) {
      const { x, y, c, i } = d, cur = S.entry?.id === c.id, hov = bankGeo.hover === i;
      const col = DOT[c.method || c.group], rr = cur ? 5.2 : hov ? 5 : 3.4;
      if (cur || hov) { g.globalCompositeOperation = 'lighter'; g.drawImage(SPR.white, x - 14, y - 14, 28, 28); g.globalCompositeOperation = 'source-over'; }
      g.fillStyle = rgb(col, cur || hov ? 1 : 0.8);
      g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
      if (cur) { g.strokeStyle = 'rgba(238,241,250,.9)'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, rr + 4, 0, TAU); g.stroke(); g.lineWidth = 1; }
    }
  }
  function bankPointer(type, p, ev) {
    if (!S.index) return;
    if (type === 'leave') { bankGeo.hover = -1; tip.hide(); bank.invalidate(); return; }
    if (type === 'up' && ev?.target !== bank.canvas) return;
    let best = -1, bd = touch ? 16 : 10;
    for (const d of bankGeo.dots) { const dd = Math.hypot(d.x - p.x, d.y - p.y); if (dd < bd) { bd = dd; best = d.i; } }
    if (best !== bankGeo.hover) { bankGeo.hover = best; bank.invalidate(); }
    const d = bankGeo.dots.find((x) => x.i === best);
    if (d) {
      const r = bank.canvas.getBoundingClientRect(), c = d.c;
      let trio = '';
      if (c.group === 'migration') {
        const v = (m) => S.index.checkpoints.find((x) => x.family === c.family && x.seed === c.seed && x.method === m)?.nrmse;
        const vc = v('cold'), va = v('aligned');
        if (vc && va) trio = `<br><span style="color:#9aa3bf">scratch ${vc.toFixed(4)} → aligned ${va.toFixed(4)} · ${MINUS}${Math.round((1 - va / vc) * 100)}%</span>`;
      }
      tip.show(r.left + d.x, r.top + d.y - 6, `<b>${c.id}</b><br>${c.label}${c.method_label ? ` · ${c.method_label}` : ''}<br>NRMSE ${c.nrmse.toFixed(4)} · ${c.nodes} nodes · ${c.links} links${trio}`, 'top');
    } else tip.hide();
    if (type === 'up' && d) {
      tip.hide();
      load(d.c.id);
      const rr = stageEl.getBoundingClientRect();
      if (rr.bottom < 80 || rr.top > innerHeight - 80) {
        const lenis = site.lenis;
        if (lenis) lenis.scrollTo(consoleEl, { offset: -90 }); else consoleEl.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
      }
    }
  }

  // ---------------------------------------------------------------- start-up + scroll choreography
  const ios = [];
  function start() {
    if (S.started) return;
    S.started = true;
    loadingEl.hidden = false;
    loadIndex().then((d) => load(d.default || d.checkpoints[0].id)).catch(() => { loadingEl.hidden = true; });
  }
  // The checkpoint index is fetched as the chapter comes within 1.2 viewports (not while a jump flies past it).
  // The default checkpoint's name, facts and picker go in as soon as it arrives, while the console is still out
  // of sight: the head has its final size before the reader gets there, so it does not push the stage down
  // when the solve starts.
  function preview() {
    const d = S.index, id = d && (d.default || d.checkpoints[0]?.id), e = id && d.checkpoints.find((c) => c.id === id);
    if (S.entry || !e) return;
    S.entry = e; S.group = e.group;
    renderPicker(); renderHead();
  }
  const pre = whenNear(section, () => { loadIndex().then(preview).catch(() => {}); }, { margin: 1.2 });
  ios.push({ disconnect: () => pre.cancel() });
  const ioHold = new IntersectionObserver((en) => {
    onScreen = en[en.length - 1].isIntersecting;
    if (onScreen && held) { held = false; kick(); }
  });
  ioHold.observe(section); ios.push(ioHold);
  // (a menu or palette jump that only flies past the chapter does not start it: see seen())
  ios.push(seen(stageEl, () => start(), { threshold: 0.22 }));
  ios.push(seen(q('.xp-bankcv'), () => {
    start();
    if (reduced || !gsap) { S.bankIn = 1; bank.invalidate(); return; }
    gsap.to(S, { bankIn: 1, duration: 1.6, ease: 'power2.out', delay: 0.15, onUpdate: () => bank.invalidate() });
  }, { threshold: 0.3 }));

  // read-only probe for automated checks
  Object.defineProperty(section, '__explorer', {
    configurable: true,
    value: {
      state: () => ({ id: S.entry?.id, iterations: S.run?.iterations, t: S.t, playing: S.playing, nrmse8: S.m?.eight, pristine: S.pristine, ids: S.index?.checkpoints.map((c) => c.id) }),
      nodes: () => S.nodes.map((n) => ({ id: n.id, x: n.x, y: n.y, r: n.r })),
      edges: () => S.edges.map((e) => ({ id: e.id, x: (e.x0 + 2 * e.cx + e.x1) / 4, y: (e.y0 + 2 * e.cy + e.y1) / 4 })),
      bank: () => bankGeo.dots.map((d) => ({ id: d.c.id, x: d.x, y: d.y })),
      load: (id) => load(id),
    },
  });

  return {
    destroy() {
      [stage, trace, strip, bank].forEach((s) => s.destroy());
      ios.forEach((o) => o.disconnect());
      mqSmall.removeEventListener('change', placeInsp);
      cancelAnimationFrame(tickRaf);
      if (pend) cancelAnimationFrame(pend);
      gsap?.killTweensOf(S);
      tip.hide();
    },
  };
}
