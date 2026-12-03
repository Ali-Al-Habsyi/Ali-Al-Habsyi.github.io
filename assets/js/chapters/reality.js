// Chapter 14 — The synthetic reality (#reality).
//
// Claude-CCycleI-2-Result1's test bench D_f, live. ./reality/world.js ports creation/world (and numpy's
// random stream) to JavaScript, so World(WorldSpec.default5(seed=7)) is rebuilt in the browser.
//   Lab    — six factor faders (and draggable orbs) re-render the five data nodes, each in its own
//            modality; a wiring canvas lights the coverage wires of the moved factor (line weight =
//            Sobol total-effect share, E01) and dims the nodes that cannot see it. Slow drift until
//            the visitor touches something. Sample = world.sample(1, seed).
//   Floors — Bayes-floor explorer over the 75 integrations (E01 floors, E04 test NMSE).
//   E00    — the nine calibration designs of the world.
//   Proof  — world.sample(8, seed=99) beside the repository's figure E01, with a live bit-level check
//            against the Python output in assets/data/reality/reference.{json,bin}.

import { createStage } from '../core/stage.js';
import { C, clamp, lerp, TAU, bindSeg, paintRange, tip, el, $, $$, isTouch } from '../core/utils.js';
import { scrollToTarget } from '../core/motion.js';
import { World, NODES, WEIGHTS, SIGNAL_STD, PCG64 } from './reality/world.js';

const BENCH_URL = new URL('../../data/reality/bench.json', import.meta.url);
const REF_URL = new URL('../../data/reality/reference.json', import.meta.url);
const REF_BIN = new URL('../../data/reality/reference.bin', import.meta.url);

const NAMES = NODES.map((n) => n.name);
// render cost per lens: D4 (four tanh nets) and D5 (56-term heat kernel) ≈ 0.5 ms each, D1–D3 < 0.06 ms
const LIGHT = ['D1', 'D2', 'D3'], HEAVY = ['D4', 'D5'];
const NODE = Object.fromEntries(NODES.map((n) => [n.name, n]));
const GHEX = [C.cyan, C.violet, C.magenta, C.lime, C.amber, C.red];
const GRGB = [[77, 243, 255], [140, 107, 255], [255, 79, 216], [195, 255, 74], [255, 181, 71], [255, 93, 108]];
const rgb = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const SEEN = Array.from({ length: 6 }, (_, g) => NAMES.filter((n) => NODE[n].groups.includes(g)));
const OBJ = { D1: 'blob', D2: 'partial', D3: 'oscillator', D4: 'sub-network', D5: 'source' };
const OBJ_DEFAULT = { D1: '3 blobs + grating', D2: '3 chirping partials', D3: '3 oscillators · 8 channels', D4: '3 sub-networks + 1', D5: '3 heat sources + trend' };
// Sobol total-effect share of each visible group (results/e01_world.json · sobol), in node.groups order
const SOBOL = { D1: [0.4682, 0.5381, 0.671], D2: [0.2383, 0.4091, 0.4903], D3: [0.5864, 0.3399, 0.5833], D4: [0.2805, 0.3732, 0.338], D5: [0.3558, 0.3647, 0.7771] };
// display ranges of the observations (renders of world.sample(8, 99) lie inside them)
const RANGE = { D1: [-0.3, 1.2], D2: [0, 0.95], D5: [-0.34, 0.47] };
// drift: slow, incommensurate angular speeds (rad/s) and phases per factor
const DW = [0.21, 0.17, 0.26, 0.13, 0.19, 0.23];
const DP = [0.4, 2.1, 4.0, 1.2, 5.3, 3.1];

const fmtZ = (v) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}`;
const f4 = (v) => (v == null ? '—' : v.toFixed(4));
const lg = (v) => clamp((Math.log10(Math.max(v, 1e-4)) + 3) / 3, 0, 1); // 0.001 … 1 → 0 … 1
const sciHTML = (v) => {
  if (v === 0) return '0';
  const e = Math.floor(Math.log10(v)), m = v / 10 ** e;
  return `${m.toFixed(1)}×10<sup>${e < 0 ? '−' : ''}${Math.abs(e)}</sup>`;
};

// magma-like colour ramp for observations (the repository's figures use matplotlib's magma)
const LUT = (() => {
  const st = [[0, 0, 0, 4], [0.13, 28, 16, 68], [0.25, 79, 18, 123], [0.38, 129, 37, 129], [0.5, 181, 54, 122], [0.63, 229, 89, 100], [0.75, 251, 135, 97], [0.88, 254, 194, 135], [1, 252, 253, 191]];
  const out = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0; while (k < st.length - 2 && t > st[k + 1][0]) k++;
    const a = st[k], b = st[k + 1], f = (t - a[0]) / (b[0] - a[0]);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.round(lerp(a[c + 1], b[c + 1], f));
  }
  return out;
})();
const lutIdx = (v, lo, hi) => (clamp((v - lo) / (hi - lo)) * 255) | 0;
// the ramp in NB buckets, as fill styles (graph vertices are drawn one bucket at a time)
const NB = 32;
const BUCKET = Array.from({ length: NB }, (_, q) => { const li = Math.round((q / (NB - 1)) * 255) * 3; return `rgb(${LUT[li]},${LUT[li + 1]},${LUT[li + 2]})`; });

function glowSprite(c, size = 64) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, rgb(c, 0.85)); grd.addColorStop(0.25, rgb(c, 0.32)); grd.addColorStop(1, rgb(c, 0));
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  return cv;
}

export default function init(section, site = {}) {
  const reduced = !!site.reduced;
  const gsap = site.gsap || window.gsap;
  const touch = isTouch();
  const cleanups = [];
  const benchP = fetch(BENCH_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null);

  const lab = setupLab();
  benchP.then((bench) => {
    if (!bench) { section.classList.add('rl-nodata'); return; }
    cleanups.push(setupFloors(bench), setupCalibration(bench));
  });
  cleanups.push(setupSheet());

  return { destroy() { lab.destroy(); cleanups.forEach((d) => d?.()); } };

  /* =================================================================== the lab */
  function setupLab() {
    const root = $('.rl-lab', section);
    const stageEl = $('.rl-stage', root);
    const coreEl = $('.rl-core', root);
    const hud = Object.fromEntries($$('[data-hud]', root).map((n) => [n.dataset.hud, n]));
    // The HUD is a wrapping row: a value that changes width can move its items to another line and so change the
    // chapter's height. The partial holds every value at the width of its final text (an invisible .rl-ghost after a
    // shorter text), and the two values that keep changing are padded here the same way: the status to its widest
    // automatic state ("drifting", or "live" without motion), the render time to "0.0 ms".
    const hudLive = hud.status.closest('.rl-hud__live') || hud.status;
    const hudPad = $('[data-hud-pad]', root);
    const STATUS_FIT = reduced ? 'Port · live' : 'Port · live · drifting';
    const ghost = (s) => `<span class="rl-ghost" aria-hidden="true">${s}</span>`;
    function setStatus(t) {
      if (hud.status.textContent !== t) hud.status.textContent = t;
      const pad = t.length < STATUS_FIT.length ? STATUS_FIT.slice(t.length) : '';
      if (hudPad && hudPad.textContent !== pad) hudPad.textContent = pad;
    }
    hudPad?.classList.remove('rl-ghost--motion'); // the partial's pad, hidden by CSS under reduced motion until now
    setStatus(hud.status.textContent);
    const S = {
      z: new Float64Array(6), act: new Float64Array(6), focus: -1,
      drift: false, noiseOn: true, objects: false, ready: false, dirty: false,
      hoverG: -1, hoverNode: '', drag: null, tweening: false,
      ms: 0, frame: 0, sampleSeed: 0, xiSeed: 0, label: 'seed 99 · 1 / 8', status: '', statusUntil: 0,
      wireMode: true, checked: null,
    };
    let world = null, stage = null; // stage: the wiring canvas (createStage, assigned below)
    const xi = {}, noise = {}, clean = {}, shown = {};
    const sprites = GRGB.map((c) => glowSprite(c));
    const coreSprite = glowSprite([77, 243, 255], 128);

    /* ---------------------------------------------------------- cards */
    const cards = NAMES.map((name) => {
      const fig = $(`.rl-node[data-node="${name}"]`, root);
      const card = {
        name, fig, node: NODE[name], cv: $('.rl-node__cv', fig), view: $('.rl-node__view', fig), boot: $('[data-boot]', fig),
        obj: $('.rl-node__obj', fig), chipsEl: $('[data-chips]', fig), chips: [], g: null, w: 1, h: 1, dpr: 1,
        state: '', objText: OBJ_DEFAULT[name], x: 0, y: 0, cw: 0, ch: 0, ports: [],
      };
      card.g = card.cv.getContext('2d');
      // the chips are in the partial (the card has its final height before this module runs); built if missing
      const have = $$('.rl-gchip', card.chipsEl);
      if (have.length !== card.node.groups.length) card.chipsEl.replaceChildren();
      card.node.groups.forEach((g, k) => {
        let chip = have.length === card.node.groups.length ? have[k] : null;
        if (!chip) { chip = el('span', { class: 'rl-gchip', style: `--c: ${GHEX[g]}` }, `g${g}`); card.chipsEl.append(chip); }
        card.chips.push({ g, chip });
      });
      const dim = name === 'D1' || name === 'D2' ? 1024 : 512;
      clean[name] = new Float64Array(dim); shown[name] = new Float64Array(dim); noise[name] = null; xi[name] = new Float64Array(2);
      if (name === 'D1' || name === 'D2') { card.off = document.createElement('canvas'); card.off.width = 32; card.off.height = 32; card.offG = card.off.getContext('2d'); card.imgData = card.offG.createImageData(32, 32); }
      if (!touch) {
        fig.addEventListener('pointerenter', () => { S.hoverNode = name; wake(); });
        fig.addEventListener('pointerleave', () => { S.hoverNode = ''; wake(); });
      }
      return card;
    });
    const CARD = Object.fromEntries(cards.map((c) => [c.name, c]));
    const ros = [];
    for (const card of cards) {
      const ro = new ResizeObserver(() => sizeCard(card));
      ro.observe(card.view); ros.push(ro);
    }

    function sizeCard(card) {
      const w = Math.max(1, Math.round(card.view.clientWidth)), h = Math.max(1, Math.round(card.view.clientHeight));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (w === card.w && h === card.h && dpr === card.dpr) return;
      card.w = w; card.h = h; card.dpr = dpr;
      card.cv.width = Math.round(w * dpr); card.cv.height = Math.round(h * dpr);
      if (card.name === 'D5') card.edges = null;
      // off screen the card is only marked: the stage draws it once it is visible again
      if (stage?.visible) drawCard(card); else { card.stale = true; S.staleCards = true; }
    }

    /* ---------------------------------------------------------- faders + buttons */
    const fadersEl = $('[data-rl-faders]', root);
    // the six faders are in the partial (the deck has its final height before this module runs); built if missing
    const prebuilt = $$('.rl-fader', fadersEl).filter((w) => $('input', w) && $('output', w));
    if (prebuilt.length !== 6) fadersEl.replaceChildren();
    const faders = [];
    for (let g = 0; g < 6; g++) {
      let wrap = prebuilt.length === 6 ? prebuilt[g] : null;
      if (!wrap) {
        const id = `rl-g${g}`;
        wrap = el('div', { class: 'ctrl rl-fader', style: `--accent: ${GHEX[g]}; --accent-rgb: ${GRGB[g].join(', ')}` });
        const label = el('label', { class: 'ctrl__label', for: id, html: `<span><b>g${g}</b></span><output>+0.00</output>` });
        const input = el('input', { type: 'range', id, min: '-1', max: '1', step: '0.001', value: '0', 'aria-label': `Latent factor g${g}, observed by ${SEEN[g].join(', ')}`, disabled: true });
        const seen = el('span', { class: 'rl-fader__seen', 'aria-hidden': 'true', title: `g${g} is observed by ${SEEN[g].join(', ')}` }, `→ ${SEEN[g].join(' · ')}`);
        wrap.append(label, input, seen);
        fadersEl.append(wrap);
      }
      const input = $('input', wrap);
      input.disabled = true;
      input.addEventListener('input', () => { setZ(g, +input.value, true); });
      input.addEventListener('focus', () => { S.focus = g; wake(); });
      input.addEventListener('blur', () => { if (S.focus === g) S.focus = -1; wake(); });
      faders.push({ wrap, input, out: $('output', wrap), shown: NaN });
    }
    const btn = Object.fromEntries($$('[data-rl]', root).map((b) => [b.dataset.rl, b]));
    Object.values(btn).forEach((b) => { b.disabled = true; });
    if (reduced) btn.drift.hidden = true; // no autoplay loop under reduced motion
    btn.sample.addEventListener('click', () => sampleNext());
    btn.drift.addEventListener('click', () => setDrift(!S.drift));
    btn.noise.addEventListener('click', () => { S.noiseOn = !S.noiseOn; btn.noise.setAttribute('aria-pressed', String(S.noiseOn)); S.dirty = true; wake(); });
    btn.objects.addEventListener('click', () => setObjects(!S.objects));
    btn.xi.addEventListener('click', () => redrawXi());

    function syncFader(g, minStep = 0) {
      const f = faders[g], v = S.z[g];
      if (f.shown === v || Math.abs(v - f.shown) < minStep) return;
      f.shown = v; f.input.value = String(v); paintRange(f.input);
      const txt = fmtZ(v);
      if (f.out.textContent !== txt) f.out.textContent = txt;
    }
    // minStep: the drift moves a fader only once its value changed by ~half a pixel of thumb travel
    function syncFaders(minStep = 0) { for (let g = 0; g < 6; g++) syncFader(g, minStep); }
    function setDrift(on) {
      S.drift = !!on && !reduced;
      btn.drift.setAttribute('aria-pressed', String(S.drift));
      if (S.drift) wake();
    }
    function setObjects(on) { S.objects = !!on; btn.objects.setAttribute('aria-pressed', String(S.objects)); markCards(); wake(); }
    function interacted() { setDrift(false); S.hinted = true; }
    function setZ(g, v, user) {
      v = clamp(v, -1, 1);
      const d = Math.abs(v - S.z[g]);
      if (user) { interacted(); S.focus = g; }
      if (d === 0) return;
      S.z[g] = v; S.dirty = true;
      if (reduced) S.act.fill(0);
      S.act[g] = Math.min(1, Math.max(S.act[g], 0.55) + d * 4);
      if (user) syncFader(g);
      wake();
    }
    // the HUD status changes by itself (build progress, drift in and out of view), so it is not a live region: the
    // visually hidden [data-hud-say] announces only the port's arrival with its check result, and the visitor's actions
    const hudSay = $('[data-hud-say]', root);
    const announce = (t) => { if (hudSay && hudSay.textContent !== t) hudSay.textContent = t; };
    function say(text, secs = 4.5) { S.status = text; S.statusUntil = performance.now() + secs * 1000; hudText(); announce(text); }

    /* ---------------------------------------------------------- world */
    let buildCancelled = false, worker = null;
    // one ring flash per lens as its weights are drawn (Web Animations: no class toggle, no forced reflow);
    // only while the stage is on screen
    const flash = (fig) => {
      if (reduced || !stage?.visible || !fig.animate) return;
      fig.animate([{ boxShadow: '0 0 0 0 rgba(77,243,255,0)' }, { boxShadow: '0 0 0 6px rgba(77,243,255,.35)', offset: 0.2 }, { boxShadow: '0 0 0 0 rgba(77,243,255,0)' }], { duration: 1600, easing: 'cubic-bezier(.16,1,.3,1)' });
    };
    const startBuild = () => {
      let done = 0;
      const total = 8;
      const onStep = (step) => {
        done++;
        const card = CARD[step.node];
        if (card && step.part === step.parts) flash(card.fig);
        if (card?.boot) card.boot.textContent = step.parts > 1
          ? `Lens ${step.node} · sub-network ${step.part} / ${step.parts} · ${(WEIGHTS[step.node] * step.part / step.parts).toLocaleString('en-US')} weights`
          : `Lens ${step.node} · ${WEIGHTS[step.node].toLocaleString('en-US')} weights drawn`;
        setStatus(`Port · world 7 · ${Math.round((done / total) * 100)}%`); // shown, not announced (the status is not live)
      };
      const finish = (w, s) => {
        if (buildCancelled) return;
        world = w;
        S.ref99 = s;
        loadRealisation(s, 0, 'seed 99 · 1 / 8', false);
        S.ready = true;
        cards.forEach((c) => c.boot?.classList.add('is-done'));
        Object.values(btn).forEach((b) => { b.disabled = false; });
        faders.forEach((f) => { f.input.disabled = false; });
        hudLive.classList.add('is-live');
        hudText();
        setDrift(!reduced);
        wake();
        idle(() => runCheck());
      };
      // fallback: the same build on this thread, in idle-time slices of at most ~16 ms
      const onThread = () => {
        World.create({ seed: 7 }, onStep, () => new Promise((r) => { if (!buildCancelled) idle(r, 150); }))
          .then((w) => finish(w, w.sample(8, 99)))
          .catch((err) => { console.error('[reality] world build failed', err); });
      };
      // The world (331,786 weights from numpy's PCG64 stream) and world.sample(8, 99) are built in a module
      // worker: ~250 ms of number drawing that would otherwise land on the main thread as the chapter arrives.
      try { worker = new Worker(new URL('./reality/world-worker.js', import.meta.url), { type: 'module' }); } catch { worker = null; }
      if (!worker) { onThread(); return; }
      const fail = () => { worker?.terminate(); worker = null; if (!buildCancelled && !world) { done = 0; onThread(); } };
      worker.onmessage = (e) => {
        const m = e.data || {};
        if (buildCancelled) return;
        if (m.type === 'step') onStep(m.step);
        else if (m.type === 'done') {
          worker.terminate(); worker = null;
          let w = null;
          try { w = World.revive(m.world); } catch { fail(); return; }
          finish(w, m.sample);
        } else fail();
      };
      worker.onerror = (e) => { e.preventDefault?.(); fail(); };
      worker.postMessage({ seed: 7, sample: [8, 99] });
    };
    const idle = (fn, timeout = 1500) => (window.requestIdleCallback ? window.requestIdleCallback(() => fn(), { timeout }) : setTimeout(fn, 40));
    // The world is built only once some part of the chapter is within a viewport of the screen (the lab, or a
    // jump straight to the floors or the proof), in idle-time slices of at most ~16 ms; never while the
    // visitor is in another chapter (the module itself is loaded early, in page order, by the core).
    // It waits for a short dwell, so a menu jump that flies past the chapter on its way elsewhere starts nothing.
    let built = false, dwell = 0;
    const near = new IntersectionObserver((es) => {
      if (built) return;
      clearTimeout(dwell);
      if (es[es.length - 1].isIntersecting) dwell = setTimeout(() => { built = true; near.disconnect(); startBuild(); }, 350);
    }, { rootMargin: '100% 0px' });
    near.observe(section);

    function loadRealisation(s, j, label, animate = true) {
      const z = s.z[j];
      for (const n of NAMES) {
        xi[n].set(s.xi[n][j]);
        const dim = clean[n].length;
        noise[n] = s.noise[n].subarray(j * dim, (j + 1) * dim);
      }
      S.label = label;
      tweenZ(z, animate);
    }
    let zTween = null;
    function tweenZ(z, animate) {
      zTween?.kill?.();
      if (!animate || reduced || !gsap) {
        // the wires light up for the jump only if someone is watching the stage (otherwise one frame is drawn);
        // under reduced motion the highlight is static and always shown
        const lightUp = reduced || S.inView;
        for (let g = 0; g < 6; g++) { if (lightUp) S.act[g] = Math.max(S.act[g], Math.min(1, Math.abs(z[g] - S.z[g]) * 2)); S.z[g] = z[g]; }
        S.dirty = true; syncFaders(); hudText(); wake();
        return;
      }
      const from = Float64Array.from(S.z), o = { p: 0 };
      S.tweening = true;
      zTween = gsap.to(o, {
        p: 1, duration: 1.1, ease: 'power3.inOut',
        onUpdate: () => {
          for (let g = 0; g < 6; g++) {
            const v = lerp(from[g], z[g], o.p);
            S.act[g] = Math.max(S.act[g], Math.min(0.9, Math.abs(v - S.z[g]) * 30));
            S.z[g] = v;
          }
          S.dirty = true; syncFaders(); wake();
        },
        onComplete: () => { S.tweening = false; hudText(); },
      });
      hudText();
    }
    function sampleNext() {
      if (!world) return;
      interacted();
      const seed = ++S.sampleSeed;
      const s = world.sample(1, seed);
      S.shock = 1;
      loadRealisation(s, 0, `sample(1, seed=${seed})`);
    }
    function redrawXi() {
      if (!world) return;
      interacted();
      const r = new PCG64(5000 + ++S.xiSeed);
      const before = {};
      for (const n of NAMES) before[n] = Float64Array.from(clean[n]);
      for (const n of NAMES) { xi[n][0] = r.uniform(-1, 1); xi[n][1] = r.uniform(-1, 1); }
      renderNodes();
      const parts = NAMES.map((n) => {
        let ss = 0; const a = clean[n], b = before[n];
        for (let i = 0; i < a.length; i++) ss += (a[i] - b[i]) ** 2;
        return `${n} ${((Math.sqrt(ss / a.length) / SIGNAL_STD[n]) * 100).toFixed(1)}%`;
      });
      say(`ξ redrawn · RMS change in signal std: ${parts.join(' · ')}`, 7);
      cards.forEach((c) => flash(c.fig));
      wake();
    }

    // renders (and draws) the given nodes; S.ms is the time of all five, from each node's latest render
    const nodeMs = Object.fromEntries(NAMES.map((n) => [n, 0]));
    function renderNodes(names = NAMES) {
      if (!world) return;
      for (const n of names) {
        const t0 = performance.now();
        world.render(n, S.z, xi[n], clean[n]);
        const o = clean[n], v = shown[n], e = noise[n];
        if (S.noiseOn && e) for (let i = 0; i < o.length; i++) v[i] = o[i] + e[i];
        else v.set(o);
        nodeMs[n] = performance.now() - t0;
      }
      let ms = 0; for (const n of NAMES) ms += nodeMs[n];
      S.ms = S.ms ? lerp(S.ms, ms, 0.15) : ms;
      if (names === NAMES) { S.dirty = false; drawCards(); } else for (const n of names) drawCard(CARD[n]);
    }

    /* ---------------------------------------------------------- node drawings */
    function activeFactor() {
      let g = -1, a = 0.12;
      for (let k = 0; k < 6; k++) if (S.act[k] > a) { a = S.act[k]; g = k; }
      if (S.hoverG >= 0) return S.hoverG;
      if (S.drag) return S.drag.g;
      if (S.focus >= 0 && S.act[S.focus] > 0.02) return S.focus;
      return g;
    }
    function drawCards() { for (const c of cards) drawCard(c); S.staleCards = false; }
    // redraw the cards on the next visible frame of the stage (never off screen)
    function markCards() { for (const c of cards) c.stale = true; S.staleCards = true; }
    function annotations(card, ag) {
      // [{k, g, a}] objects to annotate: component k driven by group g, alpha a
      const out = [];
      const gs = card.node.groups;
      if (S.objects) gs.forEach((g, k) => out.push({ k, g, a: 0.9 }));
      else if (ag >= 0 && gs.includes(ag)) out.push({ k: gs.indexOf(ag), g: ag, a: clamp(0.35 + S.act[ag], 0, 1) });
      return out;
    }
    function drawCard(card) {
      card.stale = false;
      const g = card.g, { w, h, dpr } = card;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      if (!world || !S.ready) { drawIdleCard(card); return; }
      const ag = activeFactor();
      const ann = annotations(card, ag);
      const v = shown[card.name], lens = world.lenses[card.name];
      if (card.name === 'D1') drawImageCard(card, v, lens, ann);
      else if (card.name === 'D2') drawSpecCard(card, v, lens, ann);
      else if (card.name === 'D3') drawSeriesCard(card, v, lens, ann);
      else if (card.name === 'D4') drawRingCard(card, v, lens, ann);
      else drawGraphCard(card, v, lens, ann);
    }
    function drawIdleCard(card) {
      const g = card.g, { w, h } = card;
      g.strokeStyle = 'rgba(160,180,255,0.08)'; g.lineWidth = 1;
      for (let x = 12; x < w; x += 16) { g.beginPath(); g.moveTo(x + 0.5, 8); g.lineTo(x + 0.5, h - 8); g.stroke(); }
    }
    function paintHeat(card, v, lo, hi, flipY) {
      const d = card.imgData.data;
      for (let r = 0; r < 32; r++) {
        const src = flipY ? 31 - r : r;
        for (let c = 0; c < 32; c++) {
          const li = lutIdx(v[src * 32 + c], lo, hi) * 3, o = (r * 32 + c) * 4;
          d[o] = LUT[li]; d[o + 1] = LUT[li + 1]; d[o + 2] = LUT[li + 2]; d[o + 3] = 255;
        }
      }
      card.offG.putImageData(card.imgData, 0, 0);
    }
    function frameRect(g, x, y, w, h) {
      g.strokeStyle = 'rgba(160,180,255,0.22)'; g.lineWidth = 1;
      g.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
    }
    function drawImageCard(card, v, lens, ann) {
      const g = card.g, { w, h } = card;
      const sq = Math.max(40, Math.min(h - 18, w * (w > 250 ? 0.52 : 0.62)));
      const x0 = w > 250 ? 14 : Math.round((w - sq) / 2), y0 = Math.round((h - sq) / 2);
      paintHeat(card, v, RANGE.D1[0], RANGE.D1[1], false);
      g.imageSmoothingEnabled = false;
      g.drawImage(card.off, x0, y0, sq, sq);
      frameRect(g, x0, y0, sq, sq);
      const px = (x) => x0 + ((x * 31 + 0.5) / 32) * sq, py = (y) => y0 + ((y * 31 + 0.5) / 32) * sq;
      const B = lens.blobs;
      for (const { k, g: grp, a } of ann) {
        // band of blob k (rows k/3 … (k+1)/3) and the blob itself
        g.fillStyle = rgb(GRGB[grp], 0.1 * a);
        g.fillRect(x0, y0 + (k / 3) * sq, sq, sq / 3);
        g.setLineDash([3, 3]); g.strokeStyle = rgb(GRGB[grp], 0.6 * a); g.lineWidth = 1;
        g.beginPath(); g.moveTo(x0, y0 + (k / 3) * sq + 0.5); g.lineTo(x0 + sq, y0 + (k / 3) * sq + 0.5);
        g.moveTo(x0, y0 + ((k + 1) / 3) * sq - 0.5); g.lineTo(x0 + sq, y0 + ((k + 1) / 3) * sq - 0.5); g.stroke();
        g.setLineDash([]);
        const cx = px(B[k * 4]), cy = py(B[k * 4 + 1]), r = Math.max(4, 2 * B[k * 4 + 2] * sq);
        g.strokeStyle = rgb(GRGB[grp], a); g.lineWidth = 1.5;
        g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
        g.beginPath(); g.moveTo(cx - r - 4, cy); g.lineTo(cx - r + 2, cy); g.moveTo(cx + r - 2, cy); g.lineTo(cx + r + 4, cy); g.stroke();
      }
      if (w > 250) {
        // live readout of the objects' parameters
        const tx = x0 + sq + 16;
        g.font = '500 9.5px "JetBrains Mono", monospace'; g.textBaseline = 'middle';
        const lines = card.node.groups.map((grp, k) => ({ grp, k, t: `blob ${k + 1}  c (${B[k * 4].toFixed(2)}, ${B[k * 4 + 1].toFixed(2)})`, s: `σ ${B[k * 4 + 2].toFixed(3)}  a ${B[k * 4 + 3].toFixed(2)}` }));
        const step = Math.min(34, (h - 26) / 4);
        let y = Math.max(16, h / 2 - step * 1.5);
        for (const L of lines) {
          const lit = ann.some((q) => q.k === L.k);
          g.fillStyle = GHEX[L.grp]; g.beginPath(); g.arc(tx + 3, y, 3, 0, TAU); g.fill();
          g.fillStyle = lit ? '#eef1fa' : 'rgba(185,192,214,0.8)'; g.fillText(L.t, tx + 12, y - 5);
          g.fillStyle = 'rgba(125,134,163,0.9)'; g.fillText(L.s, tx + 12, y + 7);
          y += step;
        }
        const G = lens.grating;
        g.fillStyle = 'rgba(125,134,163,0.9)';
        g.fillText(`grating θ ${((G[0] * 180) / Math.PI).toFixed(0)}°  f ${G[1].toFixed(2)}`, tx, y + 1);
      }
    }
    function drawSpecCard(card, v, lens, ann) {
      const g = card.g, { w, h } = card;
      const x0 = 26, y0 = 10, rw = w - x0 - 12, rh = h - 22;
      paintHeat(card, v, RANGE.D2[0], RANGE.D2[1], true);
      g.imageSmoothingEnabled = false;
      g.drawImage(card.off, x0, y0, rw, rh);
      frameRect(g, x0, y0, rw, rh);
      g.font = '500 8.5px "JetBrains Mono", monospace'; g.fillStyle = 'rgba(125,134,163,0.95)'; g.textBaseline = 'middle';
      g.save(); g.translate(11, y0 + rh / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText('FREQ', 0, 0); g.restore();
      g.textAlign = 'right'; g.fillText('TIME →', x0 + rw, h - 5); g.textAlign = 'left';
      const fx = (t) => x0 + ((t * 31 + 0.5) / 32) * rw, fy = (f) => y0 + rh - ((f * 31 + 0.5) / 32) * rh;
      const nt = lens.nt;
      for (const { k, g: grp, a } of ann) {
        g.fillStyle = rgb(GRGB[grp], 0.09 * a);
        g.fillRect(x0, y0 + rh - ((k + 1) / 3) * rh, rw, rh / 3);
        g.strokeStyle = rgb(GRGB[grp], a); g.lineWidth = 1.6;
        g.beginPath();
        for (let j = 0; j < nt; j++) { const x = fx(lens.lt[j]), y = fy(lens.track[k * nt + j]); if (j) g.lineTo(x, y); else g.moveTo(x, y); }
        g.stroke();
        const tc = lens.par[k * 8 + 4];
        g.setLineDash([2, 3]); g.lineWidth = 1;
        g.beginPath(); g.moveTo(fx(tc), y0); g.lineTo(fx(tc), y0 + rh); g.stroke(); g.setLineDash([]);
      }
    }
    function drawSeriesCard(card, v, lens, ann) {
      const g = card.g, { w, h } = card;
      const x0 = 24, x1 = w - 10, top = 8, H = h - 16, lane = H / 8, T = lens.tLen, ch = lens.ch;
      g.font = '500 8px "JetBrains Mono", monospace'; g.textBaseline = 'middle';
      for (const { k, g: grp, a } of ann) {
        // the oscillator itself, behind the channels it is mixed into
        g.strokeStyle = rgb(GRGB[grp], 0.5 * a); g.lineWidth = 2.2;
        g.beginPath();
        for (let t = 0; t < T; t++) { const x = x0 + (t / (T - 1)) * (x1 - x0), y = top + H / 2 - lens.osc[t * 3 + k] * (H / 2 - 4); if (t) g.lineTo(x, y); else g.moveTo(x, y); }
        g.stroke();
        if (ann.length === 1) {
          g.fillStyle = rgb(GRGB[grp], 0.9 * a); g.textAlign = 'right';
          g.fillText(`oscillator ${k + 1} · ν ${lens.par[k * 3].toFixed(2)}  d ${lens.par[k * 3 + 2].toFixed(2)}`, x1, top + 5); g.textAlign = 'left';
        }
      }
      for (let m = 0; m < ch; m++) {
        const cy = top + lane * (m + 0.5);
        g.strokeStyle = 'rgba(160,180,255,0.07)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x0, Math.round(cy) + 0.5); g.lineTo(x1, Math.round(cy) + 0.5); g.stroke();
        g.fillStyle = 'rgba(88,97,128,1)'; g.fillText(String(m + 1), 8, cy);
        g.strokeStyle = 'rgba(238,241,250,0.82)'; g.lineWidth = 1.1;
        g.beginPath();
        for (let t = 0; t < T; t++) { const x = x0 + (t / (T - 1)) * (x1 - x0), y = cy - v[t * ch + m] * lane * 0.46; if (t) g.lineTo(x, y); else g.moveTo(x, y); }
        g.stroke();
      }
    }
    function miniRing(g, cx, cy, R0, sc, data, col, alpha) {
      const n = data.length;
      g.beginPath();
      for (let j = 0; j <= n; j += 2) {
        const jj = j % n, an = (jj / n) * TAU - Math.PI / 2, r1 = R0 + clamp(data[jj], -3, 3) * sc;
        const x = cx + Math.cos(an) * r1, y = cy + Math.sin(an) * r1;
        if (j) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.strokeStyle = col.length === 3 ? rgb(col, alpha) : col; g.lineWidth = 1; g.stroke();
    }
    function drawRingCard(card, v, lens, ann) {
      const g = card.g, { w, h } = card;
      const split = w > 300;
      const cx = split ? w * 0.68 : w / 2, cy = h / 2, R0 = Math.min(split ? w * 0.32 : w, h) * 0.27, sc = (Math.min(split ? w * 0.32 : w, h) * 0.2) / 2.8;
      const n = v.length;
      if (split) {
        // x = Σ_j part_j: the three sub-networks (one per group) and the interaction net
        const cell = Math.min((w * 0.46) / 2, (h - 10) / 2), r0 = cell * 0.27, s0 = (cell * 0.24) / 2.8;
        const gs = card.node.groups;
        g.font = '500 8px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
        for (let q = 0; q < 4; q++) {
          const mx = 10 + cell * (q % 2 + 0.5), my = h / 2 + cell * (Math.floor(q / 2) - 0.5);
          const on = ann.find((a) => a.k === q);
          const col = q < 3 ? GRGB[gs[q]] : [238, 241, 250];
          g.strokeStyle = 'rgba(160,180,255,0.1)'; g.beginPath(); g.arc(mx, my, r0, 0, TAU); g.stroke();
          miniRing(g, mx, my, r0, s0, lens.parts[q].out, col, on ? 0.95 : 0.42);
          g.fillStyle = q < 3 ? rgb(col, on ? 1 : 0.7) : 'rgba(185,192,214,0.8)';
          g.fillText(q < 3 ? `g${gs[q]}` : '×0.3', mx, my);
        }
        g.fillStyle = 'rgba(185,192,214,0.8)'; g.font = '500 12px "JetBrains Mono", monospace';
        g.fillText('Σ', 12 + cell * 2 + (cx - R0 - 14 - (12 + cell * 2)) / 2, cy);
        g.textAlign = 'left';
      }
      g.strokeStyle = 'rgba(160,180,255,0.16)'; g.lineWidth = 1;
      g.beginPath(); g.arc(cx, cy, R0, 0, TAU); g.stroke();
      g.lineWidth = 1;
      g.beginPath();
      for (let j = 0; j < n; j++) {
        const a = (j / n) * TAU - Math.PI / 2, c = Math.cos(a), s = Math.sin(a), r1 = R0 + clamp(v[j], -3, 3) * sc;
        g.moveTo(cx + c * R0, cy + s * R0); g.lineTo(cx + c * r1, cy + s * r1);
      }
      g.strokeStyle = 'rgba(238,241,250,0.55)'; g.stroke();
      for (const { k, g: grp, a } of ann) {
        const part = lens.parts[k].out;
        g.strokeStyle = rgb(GRGB[grp], 0.95 * a); g.lineWidth = 1.4;
        g.beginPath();
        for (let j = 0; j <= n; j++) {
          const jj = j % n, an = (jj / n) * TAU - Math.PI / 2, r1 = R0 + clamp(part[jj], -3, 3) * sc;
          const x = cx + Math.cos(an) * r1, y = cy + Math.sin(an) * r1;
          if (j) g.lineTo(x, y); else g.moveTo(x, y);
        }
        g.stroke();
      }
      g.font = '600 11px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(238,241,250,0.85)'; g.fillText('512', cx, cy - 6);
      g.font = '500 8px "JetBrains Mono", monospace'; g.fillStyle = 'rgba(125,134,163,1)';
      g.fillText(ann.length === 1 ? `SUB-NET ${ann[0].k + 1}` : 'VALUES', cx, cy + 8);
      g.textAlign = 'left';
    }
    function drawGraphCard(card, v, lens, ann) {
      const g = card.g, { w, h, dpr } = card;
      const x0 = 12, y0 = 8, gw = w - 24, gh = h - 16, pos = lens.pos;
      if (!card.edges) {
        const off = document.createElement('canvas');
        off.width = Math.round(w * dpr); off.height = Math.round(h * dpr);
        const o = off.getContext('2d'); o.setTransform(dpr, 0, 0, dpr, 0, 0);
        o.strokeStyle = 'rgba(160,180,255,0.1)'; o.lineWidth = 0.6;
        o.beginPath();
        const E = lens.edges;
        for (let e = 0; e < E.length; e += 2) {
          const a = E[e], b = E[e + 1];
          o.moveTo(x0 + pos[a * 2] * gw, y0 + pos[a * 2 + 1] * gh); o.lineTo(x0 + pos[b * 2] * gw, y0 + pos[b * 2 + 1] * gh);
        }
        o.stroke();
        card.edges = off;
      }
      g.drawImage(card.edges, 0, 0, w, h);
      const [lo, hi] = RANGE.D5;
      for (const { k, g: grp, a } of ann) {
        g.fillStyle = rgb(GRGB[grp], 0.07 * a);
        g.fillRect(x0 + (k / 3) * gw, y0, gw / 3, gh);
      }
      // vertices: one path per colour bucket of the ramp (32 fills, not 512 style changes), brightest on top
      const bk = card.buckets || (card.buckets = Array.from({ length: NB }, () => []));
      for (let q = 0; q < NB; q++) bk[q].length = 0;
      for (let i = 0; i < 512; i++) bk[(clamp((v[i] - lo) / (hi - lo)) * (NB - 1) + 0.5) | 0].push(i);
      for (let q = 0; q < NB; q++) {
        const list = bk[q];
        if (!list.length) continue;
        const r = 1.1 + (q / (NB - 1)) * 1.5;
        g.fillStyle = BUCKET[q];
        g.beginPath();
        for (let m = 0; m < list.length; m++) { const i = list[m]; g.rect(x0 + pos[i * 2] * gw - r, y0 + pos[i * 2 + 1] * gh - r, r * 2, r * 2); }
        g.fill();
      }
      const Sr = lens.src;
      for (const { k, g: grp, a } of ann) {
        const cx = x0 + Sr[k * 4] * gw, cy = y0 + Sr[k * 4 + 1] * gh, r = Math.max(5, Sr[k * 4 + 2] * 2 * Math.min(gw, gh));
        g.strokeStyle = rgb(GRGB[grp], a); g.lineWidth = 1.5;
        g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
        g.beginPath(); g.arc(cx, cy, 2, 0, TAU); g.fillStyle = rgb(GRGB[grp], a); g.fill();
        g.setLineDash([3, 3]); g.strokeStyle = rgb(GRGB[grp], 0.45 * a); g.lineWidth = 1;
        g.beginPath(); g.moveTo(x0 + (k / 3) * gw + 0.5, y0); g.lineTo(x0 + (k / 3) * gw + 0.5, y0 + gh);
        g.moveTo(x0 + ((k + 1) / 3) * gw - 0.5, y0); g.lineTo(x0 + ((k + 1) / 3) * gw - 0.5, y0 + gh); g.stroke(); g.setLineDash([]);
      }
    }

    /* ---------------------------------------------------------- card states (DOM, only on change) */
    function updateCardStates() {
      const ag = activeFactor();
      const strong = ag >= 0 && (S.act[ag] > 0.32 || S.hoverG === ag || S.drag?.g === ag || S.focus === ag);
      for (const c of cards) {
        const sees = ag >= 0 && c.node.groups.includes(ag);
        const hov = S.hoverNode === c.name;
        const state = strong ? (sees ? `lit${ag}` : `blind${ag}`) : hov ? 'hover' : '';
        if (state !== c.state) {
          c.state = state;
          c.fig.classList.toggle('is-lit', state.startsWith('lit') || state === 'hover');
          c.fig.classList.toggle('is-blind', state.startsWith('blind'));
          if (state.startsWith('lit')) c.fig.style.setProperty('--lit-rgb', GRGB[ag].join(','));
          else if (state === 'hover') c.fig.style.setProperty('--lit-rgb', '238,241,250');
          for (const { g, chip } of c.chips) chip.classList.toggle('is-on', strong && g === ag);
          const txt = state.startsWith('lit') ? `g${ag} drives ${OBJ[c.name]} ${c.node.groups.indexOf(ag) + 1}`
            : state.startsWith('blind') ? `blind to g${ag}` : OBJ_DEFAULT[c.name];
          if (txt !== c.objText) { c.objText = txt; c.obj.textContent = txt; c.obj.classList.toggle('is-say', txt !== OBJ_DEFAULT[c.name]); }
        }
      }
      for (let g = 0; g < 6; g++) faders[g].wrap.classList.toggle('is-active', strong && g === ag);
    }

    /* ---------------------------------------------------------- HUD */
    let hudKey = '';
    function hudText() {
      if (!S.ready) return;
      const now = performance.now();
      const status = now < S.statusUntil ? S.status : (S.drift ? (S.inView ? 'Port · live · drifting' : 'Port · drift paused') : 'Port · live');
      const z = Array.from(S.z, (v) => fmtZ(v)).join(' ');
      const ms = S.ms ? `${S.ms.toFixed(S.ms < 10 ? 1 : 0)} ms` : '—';
      const key = `${status}|${S.label}|${z}|${ms}`;
      if (key === hudKey) return;
      hudKey = key;
      setStatus(status);
      hud.sample.textContent = S.label;
      hud.z.textContent = `(${z})`;
      if (ms.length < 6) hud.ms.innerHTML = ms + ghost('0'.repeat(6 - ms.length)); else hud.ms.textContent = ms;
    }

    /* ---------------------------------------------------------- wiring canvas */
    const L = { cx: 0, cy: 0, R: 60, ro: 16, orbs: [], wires: [], matrix: null, W: 1, H: 1 };
    function layout(s) {
      L.W = s.w; L.H = s.h;
      const cw = coreEl.offsetWidth, ch = coreEl.offsetHeight, cx0 = coreEl.offsetLeft, cy0 = coreEl.offsetTop;
      L.wireMode = cw < s.w * 0.62;
      if (L.wireMode) {
        L.cx = cx0 + cw / 2; L.cy = cy0 + ch / 2 + 6;
        L.ro = 18;
        L.R = clamp(Math.min(cw * 0.32 - 10, (ch / 2 - L.ro - 30) / 0.866), 48, 120);
        L.matrix = null;
      } else {
        L.ro = 15;
        L.cx = cx0 + Math.min(cw * 0.27, 150); L.cy = cy0 + ch / 2 + 8;
        L.R = clamp(Math.min(cw * 0.22, (ch / 2 - L.ro - 26) / 0.866), 40, 96);
        const mx0 = cx0 + Math.max(cw * 0.54, L.cx + L.R + 60), mx1 = cx0 + cw - 8;
        L.matrix = { x0: mx0, x1: mx1, y0: cy0 + 44, y1: cy0 + ch - 20 };
      }
      // flat-top hexagon, g0 upper left, clockwise
      L.orbs = Array.from({ length: 6 }, (_, g) => {
        const a = (-2 * Math.PI) / 3 + (g * TAU) / 6;
        return { g, a, x: L.cx + Math.cos(a) * L.R, y: L.cy + Math.sin(a) * L.R };
      });
      for (const c of cards) { c.x = c.fig.offsetLeft; c.y = c.fig.offsetTop; c.cw = c.fig.offsetWidth; c.ch = c.fig.offsetHeight; }
      L.wires = [];
      if (!L.wireMode) return;
      for (const c of cards) {
        const dxOut = L.cx < c.x ? c.x - L.cx : L.cx > c.x + c.cw ? L.cx - (c.x + c.cw) : 0;
        const dyOut = L.cy < c.y ? c.y - L.cy : L.cy > c.y + c.ch ? L.cy - (c.y + c.ch) : 0;
        const vertical = dxOut >= dyOut;
        const gs = c.node.groups.slice().sort((a, b) => (vertical ? L.orbs[a].y - L.orbs[b].y : L.orbs[a].x - L.orbs[b].x));
        gs.forEach((g, i) => {
          let px, py, nx, ny;
          if (vertical) {
            px = L.cx < c.x ? c.x : c.x + c.cw; nx = L.cx < c.x ? -1 : 1; ny = 0;
            py = clamp(L.cy, c.y + 40, c.y + c.ch - 40) + (i - 1) * 18;
          } else {
            py = L.cy < c.y ? c.y : c.y + c.ch; ny = L.cy < c.y ? -1 : 1; nx = 0;
            px = clamp(L.cx, c.x + 40, c.x + c.cw - 40) + (i - 1) * 22;
          }
          const o = L.orbs[g];
          const tx = px - o.x, ty = py - o.y, tl = Math.hypot(tx, ty) || 1;
          let ux = Math.cos(o.a) + 1.4 * (tx / tl), uy = Math.sin(o.a) + 1.4 * (ty / tl);
          const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
          const x0 = o.x + ux * (L.ro + 3), y0 = o.y + uy * (L.ro + 3);
          const d = Math.hypot(px - x0, py - y0), k = d * 0.38;
          L.wires.push({ g, node: c.name, x0, y0, x1: x0 + ux * k, y1: y0 + uy * k, x2: px + nx * k, y2: py + ny * k, x3: px + nx * 2, y3: py + ny * 2, w: SOBOL[c.name][c.node.groups.indexOf(g)], seed: (g * 7 + i * 3 + c.name.charCodeAt(1)) * 0.137 });
        });
      }
    }
    const bez = (w, t, out) => {
      const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      out[0] = a * w.x0 + b * w.x1 + c * w.x2 + d * w.x3; out[1] = a * w.y0 + b * w.y1 + c * w.y2 + d * w.y3;
      return out;
    };
    const P = [0, 0];

    function wireLit(w) {
      let lit = S.act[w.g];
      if (S.hoverG === w.g || S.drag?.g === w.g || S.focus === w.g) lit = Math.max(lit, 0.85);
      if (S.hoverNode === w.node) lit = Math.max(lit, 0.7);
      return clamp(lit, 0, 1);
    }

    let skipDt = 0;
    function draw(ctx, t, dt, s) {
      // nothing is computed or drawn off screen (a resize or invalidate() can still ask for a frame there)
      if (!s.visible) return;
      // while only the slow drift moves, every other frame is skipped (30 fps); touch restores 60 fps
      const drifting = S.drift && S.inView;
      const calm = drifting && !S.drag && !S.tweening && S.hoverG < 0 && !S.hoverNode && !(S.shock > 0) && S.focus < 0;
      // the ambient drift yields to scrolling: while the page moves (any input) it holds its last frame and
      // resumes 150 ms after the scroll settles, so scrolling past the lab keeps the whole frame budget
      const sy = window.scrollY;
      if (sy !== S.lastY) { S.lastY = sy; S.scrollAt = t; }
      if (calm && t - (S.scrollAt ?? -1) < 0.15) { skipDt = 0; return; }
      if (calm && !reduced && (S.tick = (S.tick || 0) + 1) % 2) { skipDt += dt; return; }
      dt = Math.min(0.1, dt + skipDt); skipDt = 0;
      // During a calm drift the factors move slowly (|dz/dt| < 0.3 per second) and the work is interleaved so
      // that no frame carries it all: even frames re-render the heavy lenses D4 and D5, odd frames the light
      // lenses D1–D3 and the fader / HUD readouts. Each lens updates at 15 Hz, the wiring at 30 Hz.
      const f = S.frame++;
      // ---- dynamics
      if (S.ready && drifting && !reduced && !S.drag) {
        const k = 1 - Math.exp(-dt * 0.9);
        for (let g = 0; g < 6; g++) {
          const target = 0.82 * Math.sin(t * DW[g] + DP[g]) * Math.cos(t * DW[g] * 0.37 + DP[5 - g]);
          const nz = S.z[g] + (target - S.z[g]) * k;
          const vel = Math.abs(nz - S.z[g]) / Math.max(dt, 1e-3);
          S.z[g] = nz;
          S.act[g] = Math.max(S.act[g], Math.min(0.3, vel * 1.3));
        }
        S.dirty = true;
        if (f % 4 === 1) syncFaders(0.004);
      }
      if (!reduced) for (let g = 0; g < 6; g++) S.act[g] = Math.max(0, S.act[g] - dt * (S.drag?.g === g ? 0 : 0.5));
      if (S.ready && S.dirty) renderNodes(calm ? (f % 2 ? LIGHT : HEAVY) : NAMES);
      if (S.staleCards) { for (const c of cards) if (c.stale) drawCard(c); S.staleCards = false; }
      if (S.ready) { updateCardStates(); if (f % 8 === 3 || reduced) hudText(); }

      // ---- picture
      ctx.clearRect(0, 0, s.w, s.h);
      const ag = activeFactor();
      drawCore(ctx, t, ag);
      if (L.wireMode) drawWires(ctx, t);
      else drawMatrix(ctx, ag);
      drawOrbs(ctx, t, ag);

      // ---- sleep when nothing moves
      let maxAct = 0; for (let g = 0; g < 6; g++) maxAct = Math.max(maxAct, S.act[g]);
      if (!reduced && S.ready && !drifting && !S.drag && !S.tweening && maxAct < 0.004 && !S.dirty && S.hoverG < 0 && !S.hoverNode && !(S.shock > 0)) s.pause();
    }

    function drawCore(ctx, t, ag) {
      const { cx, cy, R } = L;
      let total = 0; for (let g = 0; g < 6; g++) total += S.act[g];
      const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.7);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gr = R * (1.35 + 0.08 * pulse + Math.min(0.35, total * 0.12));
      ctx.globalAlpha = 0.22 + Math.min(0.3, total * 0.1);
      ctx.drawImage(coreSprite, cx - gr, cy - gr, gr * 2, gr * 2);
      ctx.restore();
      // rings + hexagon
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(160,180,255,0.12)';
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.46, 0, TAU); ctx.stroke();
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(reduced ? 0 : t * 0.08);
      ctx.setLineDash([2, 6]); ctx.strokeStyle = 'rgba(77,243,255,0.22)';
      ctx.beginPath(); ctx.arc(0, 0, R * 1.24, 0, TAU); ctx.stroke();
      ctx.restore();
      ctx.setLineDash([]);
      if (S.shock > 0 && !reduced) {
        // a new realisation of D_f: one ring sweeps out through the factors
        const u = 1 - S.shock;
        ctx.strokeStyle = `rgba(238,241,250,${0.55 * S.shock})`; ctx.lineWidth = 1 + 2 * S.shock;
        ctx.beginPath(); ctx.arc(cx, cy, R * (0.3 + 1.4 * u), 0, TAU); ctx.stroke();
        S.shock = Math.max(0, S.shock - 0.022);
      }
      ctx.strokeStyle = 'rgba(160,180,255,0.1)';
      ctx.beginPath();
      L.orbs.forEach((o, i) => (i ? ctx.lineTo(o.x, o.y) : ctx.moveTo(o.x, o.y)));
      ctx.closePath(); ctx.stroke();
      // spokes
      for (const o of L.orbs) {
        const a = S.act[o.g], hot = o.g === ag;
        ctx.strokeStyle = rgb(GRGB[o.g], 0.08 + 0.55 * a + (hot ? 0.2 : 0));
        ctx.lineWidth = hot ? 1.6 : 1;
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(o.a) * R * 0.48, cy + Math.sin(o.a) * R * 0.48); ctx.lineTo(o.x - Math.cos(o.a) * L.ro, o.y - Math.sin(o.a) * L.ro); ctx.stroke();
      }
      // D_f
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const fs = clamp(R * 0.3, 15, 26);
      ctx.font = `600 ${fs}px Unbounded, "Space Grotesk", sans-serif`;
      ctx.fillStyle = 'rgba(238,241,250,0.95)';
      ctx.fillText('D', cx - fs * 0.16, cy - fs * 0.06);
      ctx.font = `500 ${fs * 0.5}px Unbounded, "Space Grotesk", sans-serif`;
      ctx.fillStyle = 'rgba(77,243,255,0.95)';
      ctx.fillText('f', cx + fs * 0.36, cy + fs * 0.26);
      ctx.textAlign = 'left';
    }

    function drawWires(ctx, t) {
      ctx.lineCap = 'round';
      for (const w of L.wires) {
        const lit = wireLit(w), c = GRGB[w.g];
        ctx.lineWidth = 0.7 + w.w * 3.2;
        ctx.strokeStyle = rgb(c, 0.1 + 0.62 * lit);
        ctx.beginPath(); ctx.moveTo(w.x0, w.y0); ctx.bezierCurveTo(w.x1, w.y1, w.x2, w.y2, w.x3, w.y3); ctx.stroke();
        if (lit > 0.35) {
          ctx.lineWidth = 3 + w.w * 7;
          ctx.strokeStyle = rgb(c, 0.08 * lit);
          ctx.stroke();
        }
        // port
        ctx.fillStyle = rgb(c, 0.35 + 0.65 * lit);
        ctx.beginPath(); ctx.arc(w.x3, w.y3, 2.4 + lit * 1.4, 0, TAU); ctx.fill();
      }
      if (reduced) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const w of L.wires) {
        const lit = wireLit(w);
        if (lit < 0.05) continue;
        const spr = sprites[w.g];
        for (let i = 0; i < 3; i++) {
          const u = (t * (0.42 + w.w * 0.3) + i / 3 + w.seed) % 1;
          bez(w, u, P);
          const r = (5 + w.w * 8) * (0.5 + lit) * Math.sin(Math.PI * u);
          ctx.globalAlpha = Math.min(1, lit * 1.2);
          ctx.drawImage(spr, P[0] - r, P[1] - r, r * 2, r * 2);
        }
      }
      ctx.restore();
    }

    function drawMatrix(ctx, ag) {
      const M = L.matrix;
      if (!M) return;
      const cols = NAMES.length, rows = 6;
      const cw = (M.x1 - M.x0) / cols, rh = (M.y1 - M.y0) / rows;
      ctx.font = '500 9px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      NAMES.forEach((n, j) => {
        const sees = ag >= 0 && NODE[n].groups.includes(ag);
        ctx.fillStyle = sees ? rgb(GRGB[ag], 1) : 'rgba(125,134,163,0.95)';
        ctx.fillText(n, M.x0 + cw * (j + 0.5), M.y0 - 14);
      });
      for (let g = 0; g < rows; g++) {
        const y = M.y0 + rh * (g + 0.5), lit = Math.max(S.act[g], g === ag ? 0.6 : 0);
        ctx.strokeStyle = rgb(GRGB[g], 0.08 + 0.4 * lit); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(M.x0 + cw * 0.2, y); ctx.lineTo(M.x1 - cw * 0.2, y); ctx.stroke();
        NAMES.forEach((n, j) => {
          const k = NODE[n].groups.indexOf(g);
          const x = M.x0 + cw * (j + 0.5);
          if (k < 0) { ctx.fillStyle = 'rgba(88,97,128,0.5)'; ctx.fillRect(x - 1, y - 1, 2, 2); return; }
          const r = 2.5 + Math.sqrt(SOBOL[n][k]) * 5;
          ctx.fillStyle = rgb(GRGB[g], 0.35 + 0.65 * lit);
          ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        });
        // link from the orb to its row
        const o = L.orbs[g];
        ctx.strokeStyle = rgb(GRGB[g], 0.06 + 0.4 * lit);
        ctx.beginPath(); ctx.moveTo(o.x + L.ro + 2, o.y); ctx.bezierCurveTo(o.x + L.ro + 40, o.y, M.x0 - 30, y, M.x0 + cw * 0.15, y); ctx.stroke();
      }
      ctx.textAlign = 'left';
    }

    function drawOrbs(ctx, t, ag) {
      const ro = L.ro;
      for (const o of L.orbs) {
        const g = o.g, a = S.act[g], c = GRGB[g], hot = g === ag || S.hoverG === g;
        if (a > 0.02 || hot) {
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = Math.min(1, 0.35 + a);
          const r = ro * (2.2 + a * 1.2);
          ctx.drawImage(sprites[g], o.x - r, o.y - r, r * 2, r * 2);
          ctx.restore();
        }
        ctx.fillStyle = '#060812';
        ctx.beginPath(); ctx.arc(o.x, o.y, ro, 0, TAU); ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgb(c, 0.35 + 0.5 * Math.min(1, a + (hot ? 0.5 : 0)));
        ctx.stroke();
        // value arc: z from the top, ±150°
        const z = S.z[g], sweep = z * (Math.PI * 5 / 6);
        ctx.lineWidth = 2.6; ctx.strokeStyle = rgb(c, 0.95); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(o.x, o.y, ro - 4, -Math.PI / 2, -Math.PI / 2 + sweep, sweep < 0); ctx.stroke();
        const ex = o.x + Math.cos(-Math.PI / 2 + sweep) * (ro - 4), ey = o.y + Math.sin(-Math.PI / 2 + sweep) * (ro - 4);
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex, ey, 1.8, 0, TAU); ctx.fill();
        ctx.font = `600 ${ro > 15 ? 10 : 9}px "JetBrains Mono", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = rgb(c, 1);
        ctx.fillText(`g${g}`, o.x, o.y + 0.5);
        // value under the orb
        ctx.font = '500 9px "JetBrains Mono", monospace';
        ctx.fillStyle = hot ? '#eef1fa' : 'rgba(125,134,163,1)';
        ctx.fillText(fmtZ(z), o.x, o.y + ro + 10);
      }
      // until the first touch: chevrons beside g2 say "drag sideways"
      if (!S.hinted && S.ready) {
        const o = L.orbs[2], sh = reduced ? 3 : 3 + 3 * Math.sin(t * 3.2);
        ctx.strokeStyle = 'rgba(238,241,250,0.75)'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
        for (const dir of [-1, 1]) {
          const x = o.x + dir * (ro + 7 + sh);
          ctx.beginPath(); ctx.moveTo(x, o.y - 4); ctx.lineTo(x + dir * 4, o.y); ctx.lineTo(x, o.y + 4); ctx.stroke();
        }
        ctx.font = '500 8.5px "JetBrains Mono", monospace'; ctx.fillStyle = 'rgba(185,192,214,0.85)';
        ctx.fillText('DRAG', o.x, o.y - ro - 8);
      }
      ctx.textAlign = 'left';
    }

    function orbAt(x, y) {
      for (const o of L.orbs) if (Math.hypot(x - o.x, y - o.y) < L.ro + 9) return o.g;
      return -1;
    }
    function showTip(g, e) {
      const r = stageCanvas.getBoundingClientRect();
      const o = L.orbs[g];
      const shares = SEEN[g].map((n) => `${n} ${SOBOL[n][NODE[n].groups.indexOf(g)].toFixed(3)}`).join(' · ');
      const blind = NAMES.filter((n) => !SEEN[g].includes(n)).join(', ');
      tip.show(r.left + (o.x / L.W) * r.width, r.top + ((o.y - L.ro) / L.H) * r.height,
        `<b>g${g}</b> = ${fmtZ(S.z[g])}<br>seen by ${SEEN[g].join(', ')} · Sobol ${shares}<br><span style="opacity:.7">blind: ${blind}</span>`, 'top');
      void e;
    }
    function onPointer(type, p, e) {
      if (!S.ready) return;
      if (type === 'down') {
        const g = orbAt(p.x, p.y);
        if (g >= 0) {
          S.drag = { g, x0: p.x, z0: S.z[g] };
          interacted(); S.focus = g;
          try { e.target.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
          wake();
        }
      } else if (type === 'move') {
        if (S.drag && p.down) {
          setZ(S.drag.g, S.drag.z0 + (p.x - S.drag.x0) / 130, false);
          syncFader(S.drag.g);
          showTip(S.drag.g, e);
          return;
        }
        if (e && e.pointerType === 'touch') return;
        const g = orbAt(p.x, p.y);
        if (g !== S.hoverG) { S.hoverG = g; stageCanvas.style.cursor = g >= 0 ? 'ew-resize' : ''; wake(); }
        if (g >= 0) showTip(g, e); else tip.hide();
      } else if (type === 'up') {
        if (S.drag) { S.drag = null; S.focus = -1; wake(); }
      } else if (type === 'leave') {
        if (S.drag) { S.drag = null; S.focus = -1; wake(); }
        if (e && e.pointerType === 'touch') return;
        if (S.hoverG >= 0) { S.hoverG = -1; stageCanvas.style.cursor = ''; wake(); }
        tip.hide();
      }
    }

    const stageCanvas = $('.rl-stage__wires', root);
    stage = createStage(stageEl, { canvas: stageCanvas, draw, onResize: layout, onPointer, continuous: true, maxDpr: 1.5 });
    const endDrag = () => { if (S.drag) { S.drag = null; S.focus = -1; tip.hide(); wake(); } };
    stageCanvas.addEventListener('pointercancel', endDrag);
    function wake() { if (reduced) stage.invalidate(); else stage.play(); }
    // The drift is there to be watched: it runs only while at least a fifth of the stage is on screen (the
    // stage's own observer keeps a 120 px margin), so a stage peeking in at the foot of the screen costs nothing.
    S.inView = false;
    const viewIO = new IntersectionObserver((es) => {
      const e = es[es.length - 1];
      const on = e.isIntersecting && e.intersectionRatio >= 0.2;
      if (on !== S.inView) { S.inView = on; if (on) wake(); hudKey = ''; }
    }, { threshold: [0, 0.2, 0.35] });
    viewIO.observe(stageEl);
    // the cards can move without the canvas changing size (fonts, wrapping): re-measure them
    const cardRO = new ResizeObserver(() => { layout(stage); stage.invalidate(); });
    cards.forEach((c) => cardRO.observe(c.fig));
    cardRO.observe(coreEl);

    /* ---------------------------------------------------------- port check (also feeds the proof panel) */
    const proof = setupProof();
    // the result keeps the width (and the superscript) of the success text the partial reserves; a shorter one is padded
    const CHECK_FIT = 'bit-identical · max |Δ| 1.3×10';
    const setCheck = (html) => {
      const plain = html.replace(/<[^>]+>/g, '');
      hud.check.innerHTML = html.includes('<sup>') ? html : html + ghost(`${CHECK_FIT.slice(Math.min(plain.length, CHECK_FIT.length))}<sup>−15</sup>`);
    };
    async function runCheck() {
      if (!world) return;
      try {
        const [ref, buf] = await Promise.all([
          fetch(REF_URL).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }),
          fetch(REF_BIN).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }),
        ]);
        const s = S.ref99 || world.sample(8, 99);
        const res = {};
        let allExact = true, worst = 0;
        const seedsOk = ref.node_seeds.every((v, i) => v === world.nodeSeeds[i]);
        let zSame = 0;
        for (let i = 0; i < 8; i++) for (let g = 0; g < 6; g++) if (s.z[i][g] === ref.z[i][g]) zSame++;
        for (const n of NAMES) {
          const lay = ref.layout[n], dim = clean[n].length;
          const c64 = new Float64Array(buf, lay.clean_f64[0], lay.clean_f64[1]);
          const x32 = new Float32Array(buf, lay.noisy_f32[0], lay.noisy_f32[1]);
          let maxd = 0, same = 0;
          ref.kept.forEach((j, q) => {
            for (let i = 0; i < dim; i++) {
              maxd = Math.max(maxd, Math.abs(s.clean[n][j * dim + i] - c64[q * dim + i]));
              if (s.X[n][j * dim + i] === x32[q * dim + i]) same++;
            }
          });
          const wl = ref.weights[n], flat = world.flatWeights(n), wr = new Float64Array(buf, wl.at[0], wl.at[1]);
          let wSame = 0;
          for (let q = 0; q < wr.length; q++) if (flat[q * wl.stride] === wr[q]) wSame++;
          let xiSame = 0;
          for (let i = 0; i < 8; i++) for (let d = 0; d < 2; d++) if (s.xi[n][i][d] === ref.xi[n][i][d]) xiSame++;
          let zn = 0;
          for (let i = 0; i < 8; i++) for (const g of NODE[n].groups) if (s.z[i][g] === ref.z[i][g]) zn++;
          res[n] = { maxd, same, total: x32.length, wSame, wN: wr.length, wTotal: wl.total, lat: zn + xiSame, latN: 8 * 5 };
          if (same !== x32.length || wSame !== wr.length || zn + xiSame !== 40) allExact = false;
          worst = Math.max(worst, maxd);
        }
        S.checked = { res, allExact: allExact && seedsOk && zSame === 48, worst, seedsOk };
        setCheck(S.checked.allExact ? `bit-identical · max |Δ| ${sciHTML(worst)}` : 'mismatch');
        hud.check.classList.toggle('is-ok', S.checked.allExact);
        hud.check.classList.toggle('is-bad', !S.checked.allExact);
        proof.fill(S.checked, s);
        announce(`Port live · port check ${S.checked.allExact ? 'bit-identical' : 'mismatch'}`);
      } catch (err) {
        setCheck('reference unavailable');
        proof.fail();
        announce('Port live · port check: reference unavailable');
        console.warn('[reality] port check skipped:', err.message);
      }
    }

    /* ---------------------------------------------------------- proof panel: the E01 grid */
    function setupProof() {
      const proot = $('.rl-proof', section);
      const wrap = $('.rl-proof__cvwrap', proot), cv = $('.rl-proof__cv', proot);
      const rows = $$('[data-proof-rows] tr', proot), verdict = $('[data-proof-verdict]', proot);
      // until the success text replaces it, the verdict keeps that text's size (its .rl-ghost in the partial): a
      // shorter message goes into the visible half only
      const verdictSay = $('[data-proof-say]', verdict) || verdict;
      // the table's scroller (a phone) is a tab stop only while it hides columns: the keys can then scroll it
      const scroller = $('.rl-proof__scroll', proot);
      if (scroller && 'ResizeObserver' in window) {
        const ro = new ResizeObserver(() => {
          if (scroller.scrollWidth > scroller.clientWidth + 1) scroller.setAttribute('tabindex', '0'); else scroller.removeAttribute('tabindex');
        });
        ro.observe(scroller); ros.push(ro);
      }
      let sample = null, panels = null, hoverCol = -1;
      const GL = { m: 0, title: 0, rowH: 0, labH: 0, pw: 0, ph: 0, gap: 0 };
      function geo(s) {
        GL.m = s.w * 0.012; GL.title = s.h * 0.065; GL.gap = s.w * 0.011;
        GL.rowH = (s.h - GL.title - GL.m) / 5; GL.labH = GL.rowH * 0.17; GL.ph = GL.rowH - GL.labH - GL.rowH * 0.06;
        GL.pw = (s.w - 2 * GL.m - 7 * GL.gap) / 8;
      }
      const px = (j) => GL.m + j * (GL.pw + GL.gap);
      const py = (r) => GL.title + r * GL.rowH + GL.labH;
      function buildPanels() {
        panels = {};
        for (const n of ['D1', 'D2', 'D3']) {
          const [hh, ww] = NODE[n].shape;
          panels[n] = [];
          for (let j = 0; j < 8; j++) {
            const c = document.createElement('canvas'); c.width = ww; c.height = hh;
            const g = c.getContext('2d'), im = g.createImageData(ww, hh), X = sample.X[n], dim = ww * hh;
            let lo = Infinity, hi = -Infinity;
            for (let i = 0; i < dim; i++) { const v = X[j * dim + i]; if (v < lo) lo = v; if (v > hi) hi = v; }
            for (let i = 0; i < dim; i++) { const li = lutIdx(X[j * dim + i], lo, hi) * 3; im.data[i * 4] = LUT[li]; im.data[i * 4 + 1] = LUT[li + 1]; im.data[i * 4 + 2] = LUT[li + 2]; im.data[i * 4 + 3] = 255; }
            g.putImageData(im, 0, 0);
            panels[n].push(c);
          }
        }
      }
      function drawGrid(ctx, t, dt, s) {
        if (!s.visible) return; // drawn by the stage once it scrolls into view
        ctx.clearRect(0, 0, s.w, s.h);
        ctx.fillStyle = '#05060c'; ctx.fillRect(0, 0, s.w, s.h);
        if (!sample) {
          ctx.font = '500 11px "JetBrains Mono", monospace'; ctx.fillStyle = 'rgba(125,134,163,1)'; ctx.textAlign = 'center';
          ctx.fillText('WAITING FOR THE WORLD', s.w / 2, s.h / 2); ctx.textAlign = 'left';
          return;
        }
        ctx.font = `500 ${clamp(s.w * 0.0125, 8, 12)}px Inter, sans-serif`; ctx.fillStyle = 'rgba(238,241,250,0.9)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('E01 · Eight realisations of reality D_f seen through the five lenses (rows = data nodes)', s.w / 2, GL.title * 0.5);
        ctx.textAlign = 'left';
        const mods = ['image', 'spectrogram', 'timeseries', 'vector', 'graph'];
        NAMES.forEach((n, r) => {
          ctx.font = `500 ${clamp(s.w * 0.0095, 7, 10)}px Inter, sans-serif`; ctx.fillStyle = 'rgba(185,192,214,0.95)';
          ctx.fillText(`${n} (${mods[r]})`, px(0) + 4, py(r) - GL.labH * 0.45);
          for (let j = 0; j < 8; j++) {
            const x = px(j), y = py(r);
            if (panels[n]) { ctx.imageSmoothingEnabled = false; ctx.drawImage(panels[n][j], x, y, GL.pw, GL.ph); }
            else {
              const X = sample.X[n], dim = 512;
              let lo = Infinity, hi = -Infinity;
              for (let i = 0; i < dim; i++) { const v = X[j * dim + i]; if (v < lo) lo = v; if (v > hi) hi = v; }
              const pad = (hi - lo) * 0.05;
              ctx.strokeStyle = 'rgba(77,243,255,0.85)'; ctx.lineWidth = 0.6;
              ctx.beginPath();
              for (let i = 0; i < dim; i++) {
                const xx = x + (i / (dim - 1)) * GL.pw, yy = y + GL.ph - ((X[j * dim + i] - lo + pad) / (hi - lo + 2 * pad)) * GL.ph;
                if (i) ctx.lineTo(xx, yy); else ctx.moveTo(xx, yy);
              }
              ctx.stroke();
              ctx.strokeStyle = 'rgba(160,180,255,0.3)'; ctx.lineWidth = 1;
              ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + GL.ph); ctx.lineTo(x + GL.pw, y + GL.ph); ctx.stroke();
            }
          }
        });
        if (hoverCol >= 0) {
          const x = px(hoverCol) - GL.gap * 0.4, w = GL.pw + GL.gap * 0.8;
          ctx.strokeStyle = 'rgba(77,243,255,0.9)'; ctx.lineWidth = 1.5;
          ctx.strokeRect(x, GL.title - 2, w, s.h - GL.title - GL.m * 0.3);
          ctx.fillStyle = 'rgba(77,243,255,0.08)'; ctx.fillRect(x, GL.title - 2, w, s.h - GL.title - GL.m * 0.3);
        }
      }
      const colAt = (x, y) => {
        if (y < GL.title) return -1;
        for (let j = 0; j < 8; j++) if (x >= px(j) - GL.gap / 2 && x <= px(j) + GL.pw + GL.gap / 2) return j;
        return -1;
      };
      const gridStage = createStage(wrap, {
        canvas: cv, continuous: false, draw: drawGrid, onResize: (s) => geo(s),
        onPointer: (type, p, e) => {
          if (!sample) return;
          if (type === 'move' || type === 'down') {
            const j = colAt(p.x, p.y);
            if (j !== hoverCol) { hoverCol = j; cv.style.cursor = j >= 0 ? 'pointer' : ''; gridStage?.invalidate(); }
            if (j >= 0) {
              const r = cv.getBoundingClientRect();
              tip.show(r.left + ((px(j) + GL.pw / 2) / gridStage.w) * r.width, r.top + (GL.title / gridStage.h) * r.height,
                `Realisation ${j + 1} of 8 · seed 99<br>z = (${Array.from(sample.z[j], (v) => fmtZ(v)).join(' ')})<br><span style="opacity:.7">click: load into the lab</span>`, 'top');
            } else tip.hide();
          } else if (type === 'leave') {
            if (e && e.pointerType === 'touch') return;
            hoverCol = -1; cv.style.cursor = ''; tip.hide(); gridStage?.invalidate();
          }
        },
      });
      cv.addEventListener('keydown', (e) => {
        if (!sample) return;
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          hoverCol = clamp((hoverCol < 0 ? -1 : hoverCol) + (e.key === 'ArrowRight' ? 1 : -1), 0, 7);
          gridStage.invalidate();
          const r = cv.getBoundingClientRect();
          tip.show(r.left + ((px(hoverCol) + GL.pw / 2) / gridStage.w) * r.width, r.top + (GL.title / gridStage.h) * r.height,
            `Realisation ${hoverCol + 1} of 8 · seed 99<br><span style="opacity:.7">Enter: load into the lab</span>`, 'top');
        } else if ((e.key === 'Enter' || e.key === ' ') && hoverCol >= 0) {
          e.preventDefault(); tip.hide(); interacted();
          loadRealisation(sample, hoverCol, `seed 99 · ${hoverCol + 1} / 8`);
          scrollToTarget(root, { offset: -70 });
        }
      });
      cv.addEventListener('blur', () => { hoverCol = -1; tip.hide(); gridStage.invalidate(); });
      cv.addEventListener('click', (e) => {
        if (!sample) return;
        const r = cv.getBoundingClientRect();
        const j = colAt(((e.clientX - r.left) / r.width) * gridStage.w, ((e.clientY - r.top) / r.height) * gridStage.h);
        if (j < 0) return;
        tip.hide();
        interacted();
        loadRealisation(sample, j, `seed 99 · ${j + 1} / 8`);
        scrollToTarget(root, { offset: -70 });
      });
      return {
        fill(chk, s) {
          sample = s; buildPanels(); gridStage.invalidate();
          rows.forEach((tr, i) => {
            const n = NAMES[i], r = chk.res[n], td = $$('td', tr);
            const okW = r.wSame === r.wN, okL = r.lat === r.latN, okX = r.same === r.total;
            td[0].textContent = `${r.wSame} / ${r.wN} of ${r.wTotal.toLocaleString('en-US')}`; td[0].className = okW ? 'is-ok' : 'is-bad';
            td[1].textContent = `${r.lat} / ${r.latN}`; td[1].className = okL ? 'is-ok' : 'is-bad';
            td[2].textContent = `${r.same.toLocaleString('en-US')} / ${r.total.toLocaleString('en-US')}`; td[2].className = okX ? 'is-ok' : 'is-bad';
            td[3].innerHTML = sciHTML(r.maxd); td[3].className = r.maxd < 1e-12 ? 'is-ok' : 'is-bad';
          });
          if (chk.allExact) verdict.innerHTML = `<b>Bit-identical</b> in this browser: node seeds, sampled lens weights, the latents of all eight realisations and every float32 observation compared. The float64 renders before noise agree to ${sciHTML(chk.worst)}, the order of summation and the last bit of <code>exp</code> and <code>tanh</code>.`;
          else verdictSay.textContent = 'The port disagrees with the reference in this browser: see the cells marked in red.';
        },
        fail() { verdictSay.textContent = 'The Python reference could not be loaded, so the comparison did not run.'; },
        destroy() { gridStage.destroy(); },
      };
    }

    /* ---------------------------------------------------------- hooks for the other parts */
    section.__rlLab = {
      // Inert test hook: returns a fresh snapshot when called (no side effects, no timers, nothing retained);
      // used by the automated checks. The three show… methods serve the E00 buttons below.
      state: () => ({ ready: S.ready, drift: S.drift, z: Array.from(S.z), label: S.label, orbs: L.orbs.map((o) => ({ g: o.g, x: o.x, y: o.y })), wireMode: L.wireMode, checked: S.checked && { allExact: S.checked.allExact, worst: S.checked.worst }, running: stage.running }),
      showObjects() { setObjects(true); scrollToTarget(root, { offset: -70 }); },
      showFactors() { scrollToTarget(root, { offset: -70 }); faders.forEach((f, g) => { setTimeout(() => { f.wrap.classList.add('is-active'); setTimeout(() => f.wrap.classList.remove('is-active'), 900); }, 500 + g * 90); }); },
      showPrivate() { scrollToTarget(root, { offset: -70 }); setTimeout(() => redrawXi(), 700); },
    };

    return {
      destroy() {
        buildCancelled = true; worker?.terminate();
        zTween?.kill?.();
        stage.destroy(); proof.destroy();
        clearTimeout(dwell); near.disconnect(); viewIO.disconnect(); cardRO.disconnect(); ros.forEach((r) => r.disconnect());
        tip.hide();
      },
    };
  }

  /* =================================================================== lens sheet */
  function setupSheet() {
    // each lens grows its Sobol shares as it comes into view (on a phone the list is ~2,000 px tall)
    const lenses = $$('.rl-lens', section);
    if (!lenses.length) return null;
    if (reduced) { lenses.forEach((l) => l.classList.add('is-on')); return null; }
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) { e.target.classList.add('is-on'); io.unobserve(e.target); }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.3 });
    lenses.forEach((l) => io.observe(l));
    return () => io.disconnect();
  }

  /* =================================================================== floors */
  function setupFloors(bench) {
    const root = $('.rl-floor', section);
    const F = bench.floors;
    const o = Object.fromEntries($$('[data-fl-o]', root).map((n) => [n.dataset.flO, n]));
    const srcEl = $('[data-fl-src]', root), coverEl = $('[data-fl-cover]', root), ladderEl = $('[data-fl-ladder]', root), exprEl = $('[data-fl-expr]', root);
    const st = { T: 'D1', S: new Set() };
    const others = (T) => NAMES.filter((n) => n !== T);
    const keyOf = (T, Sset) => `${T}<-${NAMES.filter((n) => Sset.has(n)).join('+')}`;
    const bestSingle = (T) => others(T).reduce((b, n) => (F[`${T}<-${n}`].floor < F[`${T}<-${b}`].floor ? n : b), others(T)[0]);
    const subsetsOf = (T) => {
      const os = others(T), out = [];
      for (let m = 1; m < 16; m++) out.push(os.filter((_, i) => m & (1 << i)));
      return out;
    };

    /* ---- budget canvas */
    const cur = { n: 0, p: 0, h: 1, gap: 0, test: null, floor: 1, zmax: 1 };
    let tween = null;
    const pats = {};
    function pattern(ctx, kind) {
      if (pats[kind]) return pats[kind];
      const c = document.createElement('canvas'); c.width = c.height = 8;
      const g = c.getContext('2d');
      if (kind === 'hidden') {
        g.fillStyle = 'rgba(255,93,108,0.28)'; g.fillRect(0, 0, 8, 8);
        g.strokeStyle = 'rgba(255,140,150,0.95)'; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(-2, 10); g.lineTo(10, -2); g.moveTo(-2, 2); g.lineTo(2, -2); g.moveTo(6, 10); g.lineTo(10, 6); g.stroke();
      } else if (kind === 'private') {
        g.fillStyle = 'rgba(255,181,71,0.2)'; g.fillRect(0, 0, 8, 8);
        g.fillStyle = 'rgba(255,210,150,0.95)'; g.beginPath(); g.arc(2, 2, 1.2, 0, TAU); g.arc(6, 6, 1.2, 0, TAU); g.fill();
      } else {
        g.strokeStyle = 'rgba(255,79,216,0.7)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(-2, 10); g.lineTo(10, -2); g.stroke();
      }
      pats[kind] = ctx.createPattern(c, 'repeat');
      return pats[kind];
    }
    function bar(ctx, x, y, w, h, max, v) {
      // segments in NMSE units: noise | private | hidden | gap | explained
      const sx = (u) => x + clamp(u / max, 0, 1) * w;
      const segs = [
        ['noise', 0, v.n], ['private', v.n, v.n + v.p], ['hidden', v.n + v.p, v.floor], ['gap', v.floor, v.floor + v.gap],
      ];
      ctx.fillStyle = 'rgba(160,180,255,0.05)'; ctx.fillRect(x, y, w, h);
      const ex0 = sx(v.floor + v.gap);
      if (ex0 < x + w) {
        const grd = ctx.createLinearGradient(ex0, 0, x + w, 0);
        grd.addColorStop(0, 'rgba(77,243,255,0.75)'); grd.addColorStop(1, 'rgba(140,107,255,0.45)');
        ctx.fillStyle = grd; ctx.fillRect(ex0, y, x + w - ex0, h);
      }
      for (const [kind, a, b] of segs) {
        const x0 = sx(a), x1 = sx(b);
        if (x1 - x0 < 0.4) continue;
        ctx.fillStyle = kind === 'noise' ? 'rgba(185,192,214,0.85)' : pattern(ctx, kind);
        ctx.fillRect(x0, y, x1 - x0, h);
        if (kind === 'gap') { ctx.strokeStyle = 'rgba(255,79,216,0.9)'; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, y + 0.5, x1 - x0 - 1, h - 1); }
      }
      // floor and achieved markers
      const fx = sx(v.floor);
      ctx.fillStyle = '#eef1fa'; ctx.fillRect(Math.round(fx) - 1, y - 6, 2, h + 12);
      if (v.test != null) {
        const tx = sx(v.test);
        ctx.strokeStyle = C.magenta; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(tx, y - 6); ctx.lineTo(tx, y + h + 6); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(160,180,255,0.3)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
    function ticks(ctx, x, y, w, max, n = 4) {
      ctx.font = '500 9px "JetBrains Mono", monospace'; ctx.fillStyle = 'rgba(125,134,163,1)'; ctx.textBaseline = 'top';
      for (let i = 0; i <= n; i++) {
        const u = (max * i) / n, xx = x + (w * i) / n;
        ctx.textAlign = i === 0 ? 'left' : i === n ? 'right' : 'center';
        ctx.fillText(max < 0.01 ? u.toFixed(4) : max < 0.1 ? u.toFixed(3) : u.toFixed(2), xx, y);
        ctx.fillStyle = 'rgba(160,180,255,0.25)'; ctx.fillRect(Math.round(xx), y - 5, 1, 3); ctx.fillStyle = 'rgba(125,134,163,1)';
      }
      ctx.textAlign = 'left';
    }
    function drawBudget(ctx, t, dt, s) {
      if (!s.visible) return; // drawn by the stage once it scrolls into view
      ctx.clearRect(0, 0, s.w, s.h);
      const x = 2, w = s.w - 4, h = 34;
      const narrow = s.w < 460;
      ctx.font = '500 10px "JetBrains Mono", monospace'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = 'rgba(185,192,214,1)';
      ctx.fillText(`VARIANCE OF ${st.T} · NMSE SCALE 0 – 1`, x, 14);
      bar(ctx, x, 24, w, h, 1, cur);
      ticks(ctx, x, 24 + h + 9, w, 1);
      const y2 = 108;
      ctx.fillStyle = 'rgba(185,192,214,1)'; ctx.font = '500 10px "JetBrains Mono", monospace';
      const zt = cur.zmax < 0.01 ? cur.zmax.toFixed(4) : cur.zmax < 0.1 ? cur.zmax.toFixed(3) : cur.zmax.toFixed(2);
      ctx.fillText(cur.zmax > 0.95 ? 'THE FLOOR · NO ZOOM NEEDED, 0 – 1' : `ZOOM ×${(1 / cur.zmax).toFixed(0)} · THE FLOOR, 0 – ${zt}`, x, y2 - 10);
      bar(ctx, x, y2, w, h, cur.zmax, cur);
      ticks(ctx, x, y2 + h + 9, w, cur.zmax);
      // legend
      const items = [['noise', 'noise'], ['private', 'private ξ'], ['hidden', 'hidden groups'], ['gap', 'gap to E04 test'], ['explained', `explained by S`]];
      ctx.font = '500 9.5px "JetBrains Mono", monospace'; ctx.textBaseline = 'middle';
      let lx = x, ly = y2 + h + 40;
      for (const [kind, label] of items) {
        const tw = ctx.measureText(label).width + 30;
        if (lx + tw > x + w) { lx = x; ly += 18; }
        if (kind === 'noise') ctx.fillStyle = 'rgba(185,192,214,0.85)';
        else if (kind === 'explained') { const grd = ctx.createLinearGradient(lx, 0, lx + 12, 0); grd.addColorStop(0, 'rgba(77,243,255,0.8)'); grd.addColorStop(1, 'rgba(140,107,255,0.6)'); ctx.fillStyle = grd; }
        else ctx.fillStyle = pattern(ctx, kind);
        ctx.fillRect(lx, ly - 5, 12, 10);
        if (kind === 'gap') { ctx.strokeStyle = 'rgba(255,79,216,0.9)'; ctx.strokeRect(lx + 0.5, ly - 4.5, 11, 9); }
        ctx.fillStyle = 'rgba(185,192,214,1)'; ctx.fillText(label, lx + 17, ly);
        lx += tw;
      }
      void narrow;
    }
    const budgetWrap = $('.rl-budget', root), budgetCv = $('.rl-budget__cv', root);
    const budget = createStage(budgetWrap, { canvas: budgetCv, continuous: false, draw: drawBudget });

    function targetsFor(T, Sset) {
      if (!Sset.size) return { n: 0, p: 0, floor: 1, h: 1, gap: 0, test: null, zmax: 1 };
      const f = F[keyOf(T, Sset)];
      const n = f.noise, p = f.private * (1 - n), floor = f.floor;
      const test = f.test;
      const top = Math.max(floor, test ?? floor);
      const zmax = niceMax(top * 1.3);
      return { n, p, floor, gap: Math.max(0, (test ?? floor) - floor), test, zmax };
    }
    function niceMax(v) {
      const e = 10 ** Math.floor(Math.log10(v)), m = v / e;
      const k = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10;
      return Math.min(1, k * e);
    }
    function animateTo(tg) {
      tween?.kill?.();
      if (reduced || !gsap || !budget.visible) { Object.assign(cur, tg); budget.invalidate(); return; }
      if (tg.test == null) tg.test = null;
      const from = { ...cur, test: cur.test ?? tg.test ?? cur.floor };
      const to = { ...tg, test: tg.test ?? tg.floor };
      const o2 = { p: 0 };
      tween = gsap.to(o2, {
        p: 1, duration: 0.95, ease: 'power3.inOut',
        onUpdate: () => {
          for (const k of ['n', 'p', 'floor', 'gap', 'test']) cur[k] = lerp(from[k], to[k], o2.p);
          // the zoom interpolates in log space
          cur.zmax = 10 ** lerp(Math.log10(from.zmax), Math.log10(to.zmax), o2.p);
          budget.invalidate();
        },
        onComplete: () => { if (tg.test == null) cur.test = null; budget.invalidate(); },
      });
    }

    /* ---- controls */
    const srcButtons = new Map();
    function buildSources() {
      srcEl.innerHTML = '';
      srcButtons.clear();
      for (const n of others(st.T)) {
        const b = el('button', { type: 'button', class: 'rl-src__b', 'aria-pressed': 'false', 'aria-label': `Source ${n}, sees ${NODE[n].groups.map((g) => `g${g}`).join(', ')}` });
        b.innerHTML = `${n}<small>${NODE[n].groups.map((g) => `g${g}`).join(' ')}</small>`;
        b.addEventListener('click', () => { if (st.S.has(n)) st.S.delete(n); else st.S.add(n); update(); });
        srcEl.append(b); srcButtons.set(n, b);
      }
    }
    function update() {
      const T = st.T, Sset = st.S;
      for (const [n, b] of srcButtons) b.setAttribute('aria-pressed', String(Sset.has(n)));
      const list = NAMES.filter((n) => Sset.has(n));
      exprEl.innerHTML = `${T} ← ${list.length ? `(${list.join(', ')})` : '<span>∅ · the training mean</span>'}`;
      // coverage slots
      coverEl.innerHTML = `<p class="rl-cover__k">${T} observes</p>`;
      for (const g of NODE[T].groups) {
        const by = list.filter((n) => NODE[n].groups.includes(g));
        const slot = el('div', { class: `rl-slot ${by.length ? 'is-seen' : 'is-hidden'}`, style: `--c: ${GHEX[g]}` });
        slot.innerHTML = `<b>g${g}</b><span>${by.length ? `seen by ${by.join(', ')}` : 'hidden · no source'}</span>`;
        coverEl.append(slot);
      }
      const tg = targetsFor(T, Sset);
      animateTo(tg);
      const f = list.length ? F[keyOf(T, Sset)] : null;
      o.floor.textContent = f ? f4(f.floor) : '1.0000';
      o.test.textContent = f && f.test != null ? f4(f.test) : '—';
      o.ratio.textContent = f && f.test != null ? `${(f.test / f.floor).toFixed(2)}×` : '—';
      o.hidden.textContent = f ? (f.hidden.length ? f.hidden.map((g) => `g${g}`).join(' ') : 'none') : 'all';
      const e2e = bench.end_to_end?.[T];
      o.note.innerHTML = list.length === 4 && e2e
        ? `Tuned end to end through the target decoder (E04 headline): test NMSE <b>${f4(e2e.test)}</b>, 95% CI [${f4(e2e.ci95[0])}, ${f4(e2e.ci95[1])}], ${(e2e.test / e2e.floor).toFixed(2)}× the floor.`
        : list.length ? `E04 trained this integration as a fusion interlink on 100k training codes; values are test NMSE in data space.` : 'With no source the best prediction is the training mean: NMSE 1 by definition.';
      // ladder selection
      const key = list.length ? keyOf(T, Sset) : '';
      $$('.rl-rung', ladderEl).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.key === key)));
    }
    function buildLadder() {
      const T = st.T;
      o['ladder-title'].textContent = `All 15 source sets for ${T}, by floor`;
      const rows = subsetsOf(T).map((Sl) => ({ Sl, key: `${T}<-${Sl.join('+')}`, f: F[`${T}<-${Sl.join('+')}`] }))
        .sort((a, b) => a.f.floor - b.f.floor || a.Sl.length - b.Sl.length);
      ladderEl.innerHTML = '';
      rows.forEach(({ Sl, key, f }, i) => {
        const li = el('li');
        const full = !f.hidden.length;
        const b = el('button', { type: 'button', class: 'rl-rung', 'aria-pressed': 'false', 'data-key': key, 'aria-label': `${T} from ${Sl.join(', ')}: floor ${f4(f.floor)}, E04 test ${f4(f.test)}` });
        b.innerHTML = `<span class="rl-rung__s"${full ? ` title="every group of ${T} is seen"` : ''}>${Sl.join(' + ')}${full ? '<em aria-hidden="true">✓</em>' : ''}</span>`
          + `<span class="rl-rung__track" style="--f: ${lg(f.floor).toFixed(4)}; --t: ${lg(f.test ?? f.floor).toFixed(4)}"><i class="rl-rung__gap"></i><i class="rl-rung__f"></i><i class="rl-rung__t"></i></span>`
          + `<span class="rl-rung__v"><b>${f4(f.floor)}</b> · ${f4(f.test)}</span>`;
        b.addEventListener('click', () => { st.S = new Set(Sl); update(); });
        li.append(b); ladderEl.append(li);
        if (!reduced && gsap && budget.visible) gsap.fromTo(li, { opacity: 0, x: -10 }, { opacity: 1, x: 0, duration: 0.5, delay: i * 0.025, ease: 'power2.out', clearProps: 'transform,opacity' });
      });
    }
    function setTarget(T) {
      st.T = T;
      st.S = new Set([bestSingle(T)]);
      buildSources(); buildLadder(); update();
    }
    const seg = bindSeg($('[data-fl-target]', root), (v) => { if (v !== st.T) setTarget(v); });
    void seg;
    $$('[data-fl]', root).forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.fl;
      if (a === 'single') st.S = new Set([bestSingle(st.T)]);
      else if (a === 'all') st.S = new Set(others(st.T));
      else st.S = new Set();
      update();
    }));
    setTarget('D1');
    return () => { tween?.kill?.(); budget.destroy(); };
  }

  /* =================================================================== E00 calibration */
  function setupCalibration(bench) {
    const root = $('.rl-cal', section);
    const track = $('[data-rl-cal]', root), detail = $('[data-rl-cal-detail]', root);
    const D = Object.fromEntries($$('[data-cal]', detail).map((n) => [n.dataset.cal, n]));
    const showBtn = $('[data-cal-show]', detail), showLabel = $('[data-cal-show-t]', detail);
    const stages = bench.calibration.stages;
    // what each design changed and taught (R1 · REPORT.md § E00, table and findings)
    const WHY = {
      1: 'Dense random tanh parameter nets entangle all groups (MLP interlink, 12k samples): the link stays near 0.876 while the floor is 0.012.',
      2: 'Each latent group now drives one object, but the objects are exchangeable (the same parameter ranges). Lenses whose objects are exchangeable make the inverse map multi-valued.',
      3: 'Every latent group owns its own region of the sensor, its own band or strip: the inverse map alone (D2 + D5 → latent) improved from 0.240 to 0.065.',
      4: 'Injective parameter nets: train 0.245 against test 0.503 (latent). The link is data-limited.',
      5: 'A deeper, longer link on 20k samples memorises: train 0.017, test 0.79.',
      6: '100k simulated samples cut the error from 0.79 to 0.27 (latent): data, not capacity, was the bottleneck.',
      7: 'Two-dimensional groups on 100k samples: 0.153 against a floor of 0.047. The intrinsic dimension of the latent groups is the decisive knob.',
      8: 'With scalar groups the pipeline reaches the Bayes floor, 0.141 against 0.141; the private factors carry 14% of the variance, so the floor itself is high.',
      9: 'Scalar groups and private factors scaled by 0.03: D1 ← (D2, D5) reaches 0.045 against a floor of 0.0245. This is the world in the lab above.',
    };
    const LINK = {
      2: ['Show the objects in the lab', 'showObjects'], 3: ['Show the bands in the lab', 'showObjects'],
      8: ['Turn the six scalar factors', 'showFactors'], 9: ['Redraw the private factors', 'showPrivate'],
    };
    const hgt = (v) => clamp((Math.log10(v) + 2.1) / 2.1, 0.02, 1); // 0.008 … 1, log
    // the partial holds the same nine designs (the track has its final height before this module runs): rebuilt here
    track.replaceChildren();
    const buttons = stages.map((sg, i) => {
      const b = el('button', { type: 'button', class: 'rl-cal__stage', 'aria-pressed': 'false', 'aria-label': `Design ${sg.stage}: ${sg.label.replace(/\n/g, ' ')}, test NMSE ${sg.nmse}, floor ${sg.floor}` });
      b.innerHTML = `<span class="rl-cal__n">${String(sg.stage).padStart(2, '0')}</span>`
        + `<span class="rl-cal__bars" aria-hidden="true"><i class="is-nmse" style="--h: ${hgt(sg.nmse).toFixed(3)}; --i: ${i}"></i><i class="is-floor" style="--h: ${hgt(sg.floor).toFixed(3)}; --i: ${i}"></i></span>`
        + `<span class="rl-cal__lab">${sg.label.split('\n')[0].replace(/[,;:]\s*$/, '')}</span>`;
      b.addEventListener('click', () => select(i));
      const li = el('li'); li.append(b); track.append(li);
      return b;
    });
    let curLink = null;
    function select(i) {
      const sg = stages[i];
      buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
      D.n.textContent = `Design ${sg.stage} / ${stages.length}`;
      D.codes.textContent = sg.codes;
      D.label.textContent = sg.label.replace(/\n/g, ' ');
      D.nmse.textContent = sg.nmse.toFixed(sg.nmse < 0.1 ? 4 : 3);
      D.floor.textContent = sg.floor.toFixed(sg.floor < 0.1 ? 4 : 3);
      D.ratio.textContent = `${(sg.nmse / sg.floor).toFixed(sg.nmse / sg.floor < 10 ? 2 : 0)}×`;
      D.note.textContent = sg.note || '—';
      D.why.textContent = WHY[sg.stage] || '';
      curLink = LINK[sg.stage] || null;
      showBtn.hidden = !curLink;
      if (curLink) showLabel.textContent = curLink[0];
      if (!reduced && gsap) gsap.fromTo([D.label, D.why], { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.06, ease: 'power2.out', clearProps: 'transform,opacity' });
    }
    showBtn.addEventListener('click', () => { if (curLink) section.__rlLab?.[curLink[1]]?.(); });
    select(stages.length - 1);
    if (reduced) { track.classList.add('is-on'); return null; }
    const io = new IntersectionObserver((es) => { if (es[es.length - 1].isIntersecting) { track.classList.add('is-on'); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(track);
    return () => io.disconnect();
  }
}
