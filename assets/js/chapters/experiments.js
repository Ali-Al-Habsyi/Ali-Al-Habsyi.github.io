// Chapter 15 — Twenty-two experiments: the lab notebook of Claude-CCycleI-2-Result1.
//
// Every number on screen is read from the page (written from REPORT.md and results/*.json) or from
// assets/data/experiments/*, extracted from the repository:
//   · patch bay (canvas): the site chapters on top, the 22 experiments below, one cable per tested
//     concept, coloured by verdict; pulses flow from concept to test
//   · index + notebook page: filter by concept, act · chapter or verdict; opening a page develops its
//     plate, stamps the verdict and decodes the numbers. Result cards elsewhere open a page through the
//     window event "creation:experiment" (and window.__site.pendingExperiment on init)
//   · A  five held-out targets descending onto their Bayes floors   (results/e04_combinatorics.json)
//   · B  the 75 integrations against their floors                    (same file)
//   · C  16 inferred test samples per node (artifacts/e04_e2e_pred_D*.npy; truth regenerated from the
//        world generator's seed and verified bit for bit against the experiment's split)

import { createStage } from '../core/stage.js';
import { pauseAnchoring } from '../core/motion.js';
import { C, rgba, clamp, lerp, tip, el, $, $$, bindSeg, isTouch } from '../core/utils.js';

const URL_E04 = new URL('../../data/experiments/e04.json', import.meta.url);
const URL_EXM = new URL('../../data/experiments/e04-examples.json', import.meta.url);
const URL_EXB = new URL('../../data/experiments/e04-examples.bin', import.meta.url);

const VC = { confirms: C.lime, corrects: C.amber, refutes: C.red, measures: C.cyan };
const VNAME = { confirms: 'Confirms', corrects: 'Corrects', refutes: 'Refutes', measures: 'Measures' };
const TC = [C.cyan, C.violet, C.magenta, C.lime, C.amber];
const NAMES = ['D1', 'D2', 'D3', 'D4', 'D5'];
const MOD = ['image', 'spectrogram', 'time series', 'vector', 'graph'];
const FLOOR = C.amber;
// glyph geometry (16-unit boxes), mirrors the <symbol>s of the partial
const GLYPH = {
  confirms: ['M14.3 8a6.3 6.3 0 1 1-12.6 0a6.3 6.3 0 1 1 12.6 0', 'M5.1 8.2l2 2.1 3.9-4.3'],
  corrects: ['M8 2.2 14.3 13.4H1.7z', 'M5.6 10.4h4.8'],
  refutes: ['M4.5 2.1h7a2.4 2.4 0 0 1 2.4 2.4v7a2.4 2.4 0 0 1-2.4 2.4h-7a2.4 2.4 0 0 1-2.4-2.4v-7a2.4 2.4 0 0 1 2.4-2.4z', 'M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8'],
  measures: ['M2.1 11.6a5.9 5.9 0 0 1 11.8 0', 'M8 11.6l3.1-4.4'],
};
const f4 = (v) => (+v).toFixed(4);
const pad2 = (n) => String(n).padStart(2, '0');
const subsetLabel = (mask) => NAMES.filter((_, i) => mask & (1 << i)).join(' + ');
const L10 = Math.log10;
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export default function init(section, site = {}) {
  const reduced = !!site.reduced;
  const gsap = site.gsap || window.gsap;
  const ST = site.ScrollTrigger || window.ScrollTrigger;
  const touch = isTouch();
  const q = (s) => $(s, section);
  const qa = (s) => $$(s, section);
  const offs = [], ios = [], tweens = [], stages = [], timers = [];
  const on = (t, ev, fn, opt) => { if (!t) return; t.addEventListener(ev, fn, opt); offs.push(() => t.removeEventListener(ev, fn, opt)); };
  const tw = (t) => { if (t) tweens.push(t); return t; };
  const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
  const once = (node, fn, threshold = 0.25, rootMargin = '0px') => {
    if (!node) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { threshold, rootMargin });
    io.observe(node); ios.push(io);
  };
  const lenis = () => window.__site?.lenis || site.lenis || null;
  const navH = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 72;
  const anim = () => !reduced && !!gsap;
  let refreshT = 0;
  // ScrollTrigger.refresh() after the page height changes, but never in the middle of a page movement
  const refreshLater = () => { clearTimeout(refreshT); refreshT = setTimeout(() => (homing ? refreshLater() : ST?.refresh?.()), 480); };
  // One page movement that homes in on the live position of its target: every frame covers the eased
  // share of the distance that is left, measured on screen. Content that changes height above the
  // target while the page travels (chapters loading, a notebook page opening, scroll anchoring) can
  // neither stop it short nor make it jump, and it always lands exactly. Any wheel, touch or key
  // input of the visitor ends it. onNear(): called once, as the target enters the viewport.
  let homing = null, homingOff = null, homingEnd = null;
  // While the movement travels, window.__site.flightTo holds the scroll position it is heading for (updated every
  // frame, as the target can move): the chapters it flies past judge "near" and "on screen" there (core/onscreen.js
  // travel()), so none of them starts its intro on the way. null once it lands or is interrupted.
  let ownFlight = false; // flightTo is ours to clear
  const setFlight = (y) => {
    const s = window.__site;
    if (!s) return;
    if (y == null) { if (ownFlight) { s.flightTo = null; ownFlight = false; } return; }
    const L = lenis();
    const max = L && Number.isFinite(L.limit) ? L.limit : document.documentElement.scrollHeight - innerHeight;
    s.flightTo = clamp(y, 0, Math.max(0, max)); ownFlight = true;
  };
  const stopHoming = () => {
    homing?.kill(); homing = null; homingOff?.(); homingOff = null; setFlight(null);
    const end = homingEnd; homingEnd = null; end?.(); // a page held for its entrance is never left hidden
  };
  const setPageY = (y) => {
    const L = lenis();
    if (L) L.scrollTo(y, { immediate: true, force: true }); else window.scrollTo(0, y);
  };
  // After landing, the target is held in place for a moment: chapters far above may still change height
  // (late loads, ScrollTrigger.refresh() restoring a stale offset). A ResizeObserver and the refresh
  // event correct it before paint; a frame loop catches the rest. Any input of the visitor ends it, and so
  // does anything else that moves the page (a hash change, Back / Forward, the scrollbar, find in page): a
  // scroll that settle did not make and that moved the node is someone else's, never pulled back (as the
  // core's holdPlace). The browser's own scroll anchoring is paused meanwhile, so it cannot pass for one.
  let settleOff = null;
  const settle = (node, ms = 3000) => {
    settleOff?.();
    const off = navH() + 10, t0 = performance.now(), main = section.closest('main') || document.body;
    const resumeAnchoring = pauseAnchoring();
    let raf = 0, setY = window.scrollY, over = false;
    const drift = () => node.getBoundingClientRect().top - off;
    const pageMax = () => { const L = lenis(); return L && Number.isFinite(L.limit) ? L.limit : document.documentElement.scrollHeight - innerHeight; };
    // the page moved since settle last placed it, and the node with it: someone else's scroll (except the
    // browser's clamp when the end of the page moves up under it)
    const taken = () => Math.abs(window.scrollY - setY) >= 1 && Math.abs(drift()) >= 2 && window.scrollY < pageMax() - 1;
    const fix = () => {
      if (over) return;
      if (taken()) { stop(); return; }
      const d = drift(); if (Math.abs(d) > 0.5) setPageY(window.scrollY + d);
      setY = window.scrollY;
    };
    const onScroll = () => { if (over || Math.abs(window.scrollY - setY) < 1) return; if (taken()) stop(); else fix(); };
    const ro = new ResizeObserver(fix);
    function stop() {
      if (over) return;
      over = true;
      cancelAnimationFrame(raf); ro.disconnect(); ST?.removeEventListener?.('refresh', fix);
      removeEventListener('wheel', stop); removeEventListener('touchstart', stop); removeEventListener('keydown', stop); removeEventListener('pointerdown', stop);
      removeEventListener('scroll', onScroll); removeEventListener('hashchange', stop); removeEventListener('popstate', stop);
      resumeAnchoring();
      settleOff = null;
    }
    const loop = () => { if (performance.now() - t0 > ms || !node.isConnected) { stop(); return; } fix(); if (!over) raf = requestAnimationFrame(loop); };
    ro.observe(main); ST?.addEventListener?.('refresh', fix);
    addEventListener('wheel', stop, { passive: true }); addEventListener('touchstart', stop, { passive: true }); addEventListener('keydown', stop); addEventListener('pointerdown', stop);
    addEventListener('scroll', onScroll, { passive: true }); addEventListener('hashchange', stop); addEventListener('popstate', stop);
    raf = requestAnimationFrame(loop);
    settleOff = stop;
  };
  const scrollPageTo = (node, duration = 1.1, { onNear } = {}) => {
    if (!node) return;
    stopHoming(); settleOff?.();
    const off = navH() + 10;
    const left = () => node.getBoundingClientRect().top - off; // read before scrollY: flushes anchoring
    if (reduced || !gsap || duration <= 0) { setPageY(window.scrollY + left()); onNear?.(); settle(node); return; }
    const ease = (t) => 1 - (1 - t) ** 4;
    const st = { p: 0 };
    let e0 = 0, near = false;
    const nearNow = (d) => { if (!near && onNear && d + off < innerHeight * 1.02) { near = true; homingEnd = null; onNear(); } };
    homingEnd = () => nearNow(-1e9);
    nearNow(left());
    setFlight(window.scrollY + left());
    homing = tw(gsap.to(st, {
      p: 1, duration, ease: 'none',
      onUpdate() {
        const d = left(), y = window.scrollY, e1 = ease(st.p);
        const k = e1 >= 1 ? 1 : (e1 - e0) / (1 - e0);
        e0 = e1;
        setFlight(y + d); // before the step: the scroll it causes already knows where the page is going
        setPageY(y + d * k);
        nearNow(d * (1 - k));
      },
      onComplete() { homing = null; homingOff?.(); homingOff = null; homingEnd = null; setFlight(null); nearNow(-1e9); settle(node); },
    }));
    const quit = () => stopHoming();
    const keys = (e) => { if (/^(Arrow|Page|Home|End| )/.test(e.key)) stopHoming(); };
    addEventListener('wheel', quit, { passive: true }); addEventListener('touchstart', quit, { passive: true }); addEventListener('keydown', keys);
    homingOff = () => { removeEventListener('wheel', quit); removeEventListener('touchstart', quit); removeEventListener('keydown', keys); };
  };
  // a newer jump of the core (the menu, the palette, a link, J / K: scrollToTarget sends "creation:jump" as it
  // starts) takes the page over: the movement and the hold after it end at once
  on(window, 'creation:jump', () => { stopHoming(); settleOff?.(); });
  // tooltips: a touch tooltip stays until the next tap elsewhere or a scroll
  let tipTouch = false;
  const showTip = (x, y, html, e) => { tipTouch = e?.pointerType === 'touch'; tip.show(x, y, html, 'top'); };
  on(window, 'scroll', () => { if (tipTouch) { tipTouch = false; tip.hide(); } }, { passive: true });

  // ====================================================================== model (read from the page)
  const lab = q('.xp-lab'), spread = q('.xp-spread'), index = q('.xp-index'), list = q('.xp-list');
  const detail = q('.xp-detail'), crumb = q('[data-xp-page]'), liveEl = q('[data-xp-live]');
  const announceEl = q('[data-xp-announce]'), emptyEl = q('[data-xp-empty]'), clearBtn = q('[data-xp-clear]');
  if (!lab || !spread || !detail) return {};
  const X = qa('.xp-row').map((row, i) => {
    const id = row.dataset.id;
    return {
      id, key: id.toLowerCase(), i, row, btn: $('.xp-row__btn', row), v: row.dataset.v,
      tags: (row.dataset.tags || '').split(' ').filter(Boolean), chs: (row.dataset.chs || '').split(' ').filter(Boolean),
      acts: (row.dataset.acts || '').split(' ').filter(Boolean).map(Number), short: row.dataset.short || id,
      title: ($('.xp-row__title', row)?.textContent || '').trim(), result: ($('.xp-row__result', row)?.textContent || '').trim(),
      entry: q(`#xp-${id}`), on: true, jx: 0,
    };
  }).filter((x) => x.entry && x.btn);
  const byKey = new Map(X.map((x) => [x.key, x]));
  // a key number whose longest unbreakable token is long (2,147,483,647) is set smaller, never broken
  qa('.xp-num__v').forEach((n) => { if (Math.max(...n.textContent.split(/[\s–]+/).map((t) => t.length)) >= 10) n.classList.add('is-long'); });
  const PORTS = [];
  qa('.xp-chipgroup').forEach((g, gi) => {
    $$('.xp-chip--ch', g).forEach((c) => {
      const id = (c.dataset.f || '').slice(3);
      PORTS.push({ id, act: gi + 1, num: $('i', c)?.textContent || '', short: ($('span', c)?.textContent || '').replace(/^\s*\d+\s*/, '').trim(), full: c.getAttribute('title') || '', x: 0 });
    });
  });
  const portById = new Map(PORTS.map((p) => [p.id, p]));
  const ACTN = ['', 'I', 'II', 'III', 'IV', 'V'];

  const S = { open: null, mode: 'concept', key: 'all', verdict: null, desk: false, introDone: false, lockSeg: false };
  const deskMQ = matchMedia('(min-width: 1100px) and (min-height: 700px)');
  S.desk = deskMQ.matches;

  // ====================================================================== patch bay
  const bayEl = q('.xp-bay');
  const B = { ports: PORTS, cables: [], hover: null, hoverPort: null, down: null, sel: null, lock: null, small: false, portY: 0, jackY: 0, jstep: 30, pstep: 60, sprites: {} };
  const sprite = (hex) => {
    if (B.sprites[hex]) return B.sprites[hex];
    const s = document.createElement('canvas'); s.width = s.height = 32;
    const g = s.getContext('2d');
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, rgba(hex, 0.95)); gr.addColorStop(0.5, rgba(hex, 0.28)); gr.addColorStop(1, rgba(hex, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    return (B.sprites[hex] = s);
  };
  const glyphPaths = {};
  for (const k in GLYPH) glyphPaths[k] = GLYPH[k].map((d) => new Path2D(d));
  function drawGlyph(g, v, x, y, size, color, alpha = 1, bg = true) {
    const s = size / 16;
    g.save();
    g.translate(x - size / 2, y - size / 2); g.scale(s, s);
    if (bg) { g.fillStyle = '#060812'; g.beginPath(); g.arc(8, 8, 9.2, 0, Math.PI * 2); g.fill(); }
    g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = 1.7; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const p of glyphPaths[v]) g.stroke(p);
    if (v === 'measures') { g.fillStyle = color; g.beginPath(); g.arc(8, 11.6, 1.35, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }
  function sampleCable(x1, y1, x2, y2) {
    const n = 40, pts = new Float32Array((n + 1) * 2), k = (y2 - y1) * 0.55;
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const cy1 = y1 + k, cy2 = y2 - k;
      pts[i * 2] = u * u * u * x1 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x2;
      pts[i * 2 + 1] = u * u * u * y1 + 3 * u * u * t * cy1 + 3 * u * t * t * cy2 + t * t * t * y2;
    }
    return pts;
  }
  const cablePoint = (pts, t) => {
    const n = pts.length / 2 - 1, f = clamp(t) * n, i = Math.min(n - 1, Math.floor(f)), r = f - i;
    return [lerp(pts[i * 2], pts[i * 2 + 2], r), lerp(pts[i * 2 + 1], pts[i * 2 + 3], r)];
  };
  function bayLayout(s) {
    B.small = s.w < 640;
    const padX = B.small ? 18 : 40;
    B.portY = B.small ? 96 : 104; // clear of the stage label and the act numerals on phones
    B.jackY = s.h - (B.small ? 64 : 82);
    const n = PORTS.length;
    let gaps = 0;
    for (let i = 1; i < n; i++) if (PORTS[i].act !== PORTS[i - 1].act) gaps++;
    const step = (s.w - 2 * padX) / Math.max(1, n - 1 + gaps * 0.75);
    B.pstep = step;
    let x = padX;
    PORTS.forEach((p, i) => { if (i && p.act !== PORTS[i - 1].act) x += step * 0.75; p.x = x; x += step; });
    // chapter names above the ports: one row where they fit, a second, staggered row where two would touch (a tablet),
    // none where even that fails (the tooltip and the numbers remain)
    lctx.font = '500 9px "JetBrains Mono", monospace';
    const last = [-Infinity, -Infinity];
    PORTS.forEach((p) => {
      p.row = -1;
      if (B.small) return;
      const hw = lctx.measureText(p.short.toUpperCase()).width / 2;
      for (let r = 0; r < 2; r++) if (p.x - hw >= last[r] + 6) { p.row = r; last[r] = p.x + hw; break; }
    });
    B.jstep = (s.w - 2 * padX) / Math.max(1, X.length - 1);
    X.forEach((e, i) => { e.jx = padX + i * B.jstep; });
    B.cables = [];
    let seed = 7;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    X.forEach((e) => e.chs.forEach((c, k) => {
      const p = portById.get(c);
      if (!p) return;
      B.cables.push({ e, p, sec: k > 0, pts: sampleCable(p.x, B.portY + 10, e.jx, B.jackY - 12), phase: rnd(), speed: 0.11 + rnd() * 0.07 });
    }));
  }
  // the static layer (rails, labels, base cables, ports, idle jacks) is redrawn only when the state changes;
  // every frame then blits it and adds the lit cables, the pulses and the open / hovered jacks
  const layer = document.createElement('canvas');
  const lctx = layer.getContext('2d');
  let layerSig = '';
  function strokeCable(g, cab, alpha, width) {
    g.strokeStyle = rgba(VC[cab.e.v], alpha); g.lineWidth = width;
    g.setLineDash(cab.sec ? [3, 4] : []);
    g.beginPath();
    const p = cab.pts;
    g.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.stroke();
    g.setLineDash([]);
  }
  const isLit = (cab) => cab.e === B.hover || cab.e === B.sel || cab.p === B.hoverPort;
  function drawJack(g, e, small) {
    const isSel = e === B.sel, isHot = e === B.hover;
    const size = (small ? 13 : 16) * (isSel ? 1.32 : isHot ? 1.18 : 1);
    if (isSel && !reduced) g.drawImage(sprite(VC[e.v]), e.jx - 24, B.jackY - 24, 48, 48);
    drawGlyph(g, e.v, e.jx, B.jackY, size, VC[e.v], e.on ? 1 : 0.22);
    g.fillStyle = isSel || isHot ? C.ink : e.on ? C.ink3 : C.ink4;
    g.font = `${isSel ? 600 : 500} ${small ? 8 : 9.5}px "JetBrains Mono", monospace`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(small ? e.id.replace(/^E0?/, '') : e.id, e.jx, B.jackY + (small ? 17 : 21));
  }
  function bayStatic(s) {
    const W = Math.round(s.w * s.dpr), H = Math.round(s.h * s.dpr);
    if (layer.width !== W || layer.height !== H) { layer.width = W; layer.height = H; }
    const g = lctx, small = B.small, { portY, jackY } = B;
    const hot = B.hover, hotPort = B.hoverPort, sel = B.sel;
    g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    g.clearRect(0, 0, s.w, s.h);
    // rails
    g.strokeStyle = 'rgba(160,180,255,0.08)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, portY); g.lineTo(s.w, portY); g.moveTo(0, jackY); g.lineTo(s.w, jackY); g.stroke();
    g.font = `500 ${small ? 8.5 : 9.5}px "JetBrains Mono", monospace`; g.textBaseline = 'middle';
    if (!small) { g.fillStyle = C.ink4; g.textAlign = 'right'; g.fillText('TESTS · CLAUDE-CCYCLEI-2-RESULT1', s.w - 40, jackY + 40); }
    // act brackets
    let a0 = 0;
    for (let i = 1; i <= PORTS.length; i++) {
      if (i === PORTS.length || PORTS[i].act !== PORTS[a0].act) {
        const x0 = PORTS[a0].x, x1 = PORTS[i - 1].x, y = portY - (small ? 34 : 52);
        g.strokeStyle = 'rgba(140,107,255,0.45)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x0 - 6, y + 5); g.lineTo(x0 - 6, y); g.lineTo(x1 + 6, y); g.lineTo(x1 + 6, y + 5); g.stroke();
        g.fillStyle = C.violet; g.textAlign = 'center';
        g.font = `600 ${small ? 9 : 10}px "JetBrains Mono", monospace`;
        g.fillText(ACTN[PORTS[a0].act], (x0 + x1) / 2, y - 8);
        a0 = i;
      }
    }
    // idle cables
    for (const cab of B.cables) if (!isLit(cab)) strokeCable(g, cab, !cab.e.on ? 0.05 : hot || hotPort ? 0.1 : 0.26, 1.1);
    // ports
    g.textAlign = 'center';
    for (const p of PORTS) {
      const pHot = p === hotPort || (sel && sel.chs[0] === p.id) || (hot && hot.chs.includes(p.id));
      const pOn = X.some((e) => e.on && e.chs.includes(p.id));
      if (pHot && !reduced) g.drawImage(sprite(C.violet), p.x - 16, portY - 16, 32, 32);
      g.fillStyle = '#060812'; g.beginPath(); g.arc(p.x, portY, 9, 0, Math.PI * 2); g.fill();
      g.strokeStyle = pHot ? C.violet : rgba(C.ink3, pOn ? 0.7 : 0.25); g.lineWidth = pHot ? 2 : 1.2;
      g.beginPath(); g.arc(p.x, portY, 8, 0, Math.PI * 2); g.stroke();
      g.fillStyle = pHot ? C.ink : rgba(C.ink2, pOn ? 0.8 : 0.3);
      g.beginPath(); g.arc(p.x, portY, pHot ? 3.4 : 2.6, 0, Math.PI * 2); g.fill();
      g.fillStyle = pHot ? C.ink : pOn ? C.ink3 : C.ink4;
      g.font = `600 ${small ? 8.5 : 9.5}px "JetBrains Mono", monospace`;
      g.fillText(p.num, p.x, portY - (small ? 17 : 20));
      if (!small && p.row >= 0) {
        g.font = '500 9px "JetBrains Mono", monospace';
        g.fillStyle = pHot ? C.ink2 : C.ink3;
        g.fillText(p.short.toUpperCase(), p.x, portY - 33 - p.row * 10);
      }
    }
    // idle jacks
    for (const e of X) if (e !== sel && e !== hot) drawJack(g, e, small);
  }
  function bayDraw(g, t, dt, s) {
    const sig = `${s.w}x${s.h}@${s.dpr}|${B.hover?.id}|${B.hoverPort?.id}|${B.sel?.id}|${B.filterSig}`;
    if (sig !== layerSig) { bayStatic(s); layerSig = sig; }
    g.clearRect(0, 0, s.w, s.h);
    g.drawImage(layer, 0, 0, s.w, s.h);
    const sel = B.sel, hot = B.hover, hotPort = B.hoverPort, { jackY } = B;
    // lit cables
    for (const cab of B.cables) if (isLit(cab)) strokeCable(g, cab, !cab.e.on ? 0.05 : cab.e === sel ? 0.82 : 0.72, cab.e === sel ? 1.8 : 1.5);
    // pulses flowing from concept to test
    if (!reduced) {
      for (const cab of B.cables) {
        if (!cab.e.on || cab.sec) continue;
        const isSel = cab.e === sel, lit = isLit(cab);
        const count = isSel ? 4 : 1, spd = isSel ? 0.42 : cab.speed;
        for (let k = 0; k < count; k++) {
          const u = (t * spd + cab.phase + k / count) % 1;
          const [x, y] = cablePoint(cab.pts, u);
          // the open experiment's cable carries the bright stream; the others only murmur
          const r = isSel ? 11 : lit ? 10 : 7;
          g.globalAlpha = isSel ? 1 : lit ? 0.9 : hot || hotPort ? 0.14 : 0.5;
          g.drawImage(sprite(VC[cab.e.v]), x - r, y - r, r * 2, r * 2);
        }
      }
      g.globalAlpha = 1;
    }
    // lock-on comet + ring after a selection
    if (B.lock && !reduced) {
      const el2 = (performance.now() - B.lock.at) / 1000;
      if (el2 < 1.4) {
        const cab = B.cables.find((c) => c.e === B.lock.e && !c.sec);
        if (cab && el2 < 0.8) {
          const u = easeIO(clamp(el2 / 0.8));
          for (let k = 0; k < 6; k++) {
            const [x, y] = cablePoint(cab.pts, u - k * 0.025);
            g.globalAlpha = 1 - k / 6;
            const r = 17 - k * 2;
            g.drawImage(sprite('#ffffff'), x - r, y - r, r * 2, r * 2);
          }
          g.globalAlpha = 1;
        }
        if (el2 > 0.6) {
          const u = clamp((el2 - 0.6) / 0.8);
          g.strokeStyle = rgba(VC[B.lock.e.v], (1 - u) * 0.9); g.lineWidth = 2 * (1 - u) + 0.5;
          g.beginPath(); g.arc(B.lock.e.jx, jackY, 10 + u * 30, 0, Math.PI * 2); g.stroke();
        }
      } else B.lock = null;
    }
    // the open and the hovered jack sit on top
    if (hot && hot !== sel) drawJack(g, hot, B.small);
    if (sel) drawJack(g, sel, B.small);
  }
  function bayHit(x, y) {
    if (Math.abs(y - B.portY) < 26 || (y < B.portY && y > B.portY - 42)) {
      let best = null, bd = Math.max(16, B.pstep / 2);
      for (const p of PORTS) { const d = Math.abs(p.x - x); if (d < bd) { bd = d; best = p; } }
      if (best) return { type: 'port', p: best };
    }
    if (Math.abs(y - B.jackY) < 30) {
      let best = null, bd = Math.max(11, B.jstep / 2);
      for (const e of X) { const d = Math.abs(e.jx - x); if (d < bd) { bd = d; best = e; } }
      if (best) return { type: 'jack', e: best };
    }
    let best = null, bd = 64; // squared px
    for (const cab of B.cables) {
      if (!cab.e.on) continue;
      const p = cab.pts;
      for (let i = 0; i < p.length; i += 4) {
        const dx = p[i] - x, dy = p[i + 1] - y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = cab; }
      }
    }
    return best ? { type: 'jack', e: best.e } : null;
  }
  const bayTip = (hit, e) => {
    const r = bayEl.getBoundingClientRect();
    if (hit.type === 'jack') {
      const x = hit.e;
      const chs = x.chs.map((c) => portById.get(c)?.num).filter(Boolean).join(' · ');
      showTip(r.left + x.jx, r.top + B.jackY - 16, `<b>${x.id}</b> · ${x.short}<br><span style="color:${VC[x.v]}">${VNAME[x.v]}</span> · ch. ${chs}<br><span style="color:var(--ink-3)">${x.result}</span>`, e);
    } else {
      const p = hit.p, n = X.filter((x) => x.chs.includes(p.id)).length;
      tipTouch = e?.pointerType === 'touch';
      tip.show(r.left + p.x, r.top + B.portY + 14, `<b>${p.full || p.short}</b><br>${n} experiment${n === 1 ? '' : 's'} · click to filter`, 'bottom');
    }
  };
  let bayStage = null;
  if (bayEl) {
    bayStage = createStage(bayEl, {
      canvas: $('canvas', bayEl), continuous: true, maxDpr: 1.5,
      onResize: (s) => bayLayout(s),
      draw: bayDraw,
      onPointer(type, p, e) {
        if (type === 'leave') {
          if (e.pointerType === 'touch') return;
          B.hover = null; B.hoverPort = null; tip.hide(); bayEl.style.cursor = ''; return;
        }
        if (type === 'move' || type === 'down') {
          const hit = bayHit(p.x, p.y);
          B.hover = hit?.type === 'jack' ? hit.e : null;
          B.hoverPort = hit?.type === 'port' ? hit.p : null;
          bayEl.style.cursor = hit ? 'pointer' : '';
          if (hit) bayTip(hit, e); else if (e.pointerType !== 'touch') tip.hide();
          if (type === 'down') B.down = hit;
          return;
        }
        if (type === 'up') {
          const d = B.down; B.down = null;
          if (!d) return;
          const hit = bayHit(p.x, p.y);
          if (!hit || hit.type !== d.type || (hit.e || hit.p) !== (d.e || d.p)) return;
          if (hit.type === 'jack') { openExp(hit.e.key, { source: 'bay' }); if (!S.desk) tip.hide(); }
          else { setMode('act', true); setKey(`ch:${hit.p.id}`); tip.hide(); }
        }
      },
    });
    stages.push(bayStage);
    // the HUD's live dot pulses only while the patch bay itself is on screen
    const lio = new IntersectionObserver((es) => bayEl.classList.toggle('is-live', es[es.length - 1].isIntersecting));
    lio.observe(bayEl); ios.push(lio);
  }
  const hudEl = (k) => bayEl && $(`[data-hud="${k}"]`, bayEl);

  // ====================================================================== filters
  const segModeEl = q('[data-xp-mode]');
  const segMode = segModeEl ? bindSeg(segModeEl, (v) => { if (!S.lockSeg) setMode(v); }) : null;
  const chipRows = qa('[data-xp-chips]');
  const keyBtns = qa('[data-xp-verdict]');
  function setMode(m, keep = false) {
    S.mode = m;
    if (segMode && segModeEl.querySelector(`[aria-pressed="true"]`)?.dataset.value !== m) { S.lockSeg = true; segMode.select(m); S.lockSeg = false; }
    chipRows.forEach((r) => { r.hidden = r.dataset.xpChips !== m; });
    if (!keep) setKey('all');
  }
  function setKey(key) {
    S.key = key;
    chipRows.forEach((r) => $$('.xp-chip', r).forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.f === key))));
    applyFilter();
  }
  const matches = (x) => {
    const [kind, val] = S.key.split(':');
    let ok = true;
    if (kind === 'tag') ok = x.tags.includes(val);
    else if (kind === 'act') ok = x.acts.includes(+val);
    else if (kind === 'ch') ok = x.chs.includes(val);
    return ok && (!S.verdict || x.v === S.verdict);
  };
  function applyFilter(animate = true) {
    const shown = [];
    const counts = { confirms: 0, corrects: 0, refutes: 0, measures: 0 };
    for (const x of X) {
      x.on = matches(x);
      x.row.classList.toggle('is-out', !x.on);
      if (x.on) { shown.push(x.row); counts[x.v]++; }
    }
    if (emptyEl) emptyEl.hidden = shown.length > 0;
    if (liveEl) liveEl.textContent = `Showing ${shown.length} / ${X.length}`;
    if (clearBtn) clearBtn.hidden = S.key === 'all' && !S.verdict;
    for (const v in counts) { const h = hudEl(v); if (h) h.textContent = counts[v]; }
    B.filterSig = X.map((x) => (x.on ? 1 : 0)).join('');
    const hn = hudEl('n'); if (hn) hn.textContent = shown.length;
    const hc = hudEl('ch'); if (hc) hc.textContent = PORTS.filter((p) => X.some((x) => x.on && x.chs.includes(p.id))).length;
    keyBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.xpVerdict === S.verdict)));
    if (animate && anim() && shown.length) {
      tw(gsap.fromTo(shown, { opacity: 0, x: -12 }, { opacity: 1, x: 0, duration: 0.45, stagger: 0.022, ease: 'power3.out', clearProps: 'opacity,transform' }));
    }
    const cur = X.find((x) => x.btn.tabIndex === 0);
    if (!cur || !cur.on) setRoving(X.find((x) => x.on && x === S.open) || X.find((x) => x.on) || X[0]);
    bayStage?.invalidate();
    if (!S.desk) { if (S.open && !S.open.on) flowClose(); refreshLater(); }
  }
  chipRows.forEach((r) => on(r, 'click', (e) => {
    const c = e.target.closest('.xp-chip');
    if (!c) return;
    const f = c.dataset.f;
    setKey(f !== 'all' && f === S.key ? 'all' : f);
  }));
  keyBtns.forEach((b) => on(b, 'click', () => {
    const v = b.dataset.xpVerdict;
    S.verdict = S.verdict === v ? null : v;
    applyFilter();
    if (S.verdict && lab.getBoundingClientRect().top > innerHeight * 0.85) scrollPageTo(lab, 1.0);
  }));
  on(clearBtn, 'click', () => { S.verdict = null; setKey('all'); });

  // ====================================================================== index: roving focus + open
  function setRoving(x) { X.forEach((y) => { y.btn.tabIndex = y === x ? 0 : -1; }); }
  setRoving(X[0]);
  on(list, 'click', (e) => {
    const b = e.target.closest('[data-xp-open]');
    if (!b || !list.contains(b)) return;
    const x = byKey.get(b.dataset.xpOpen.toLowerCase());
    if (!x) return;
    if (!S.desk && S.open === x) { flowClose(); return; }
    openExp(x.key, { source: 'click' });
  });
  on(list, 'keydown', (e) => {
    const vis = X.filter((x) => x.on);
    const cur = vis.findIndex((x) => x.btn === document.activeElement);
    if (cur < 0) return;
    let nx = null;
    if (e.key === 'ArrowDown') nx = vis[Math.min(vis.length - 1, cur + 1)];
    else if (e.key === 'ArrowUp') nx = vis[Math.max(0, cur - 1)];
    else if (e.key === 'Home') nx = vis[0];
    else if (e.key === 'End') nx = vis[vis.length - 1];
    if (!nx) return;
    e.preventDefault();
    setRoving(nx); nx.btn.focus({ preventScroll: !S.desk });
    if (!S.desk) nx.btn.scrollIntoView({ block: 'nearest' });
  });
  // A plate is fetched only for a page that opens, or is about to: a press on its row, a hover that
  // rests on it (not rows sweeping past the pointer while the page scrolls), a result card on its way.
  const prime = (x, k = 0) => {
    const img = x && $$('.xp-plate__img', x.entry)[k];
    if (img && img.loading !== 'eager') img.loading = 'eager';
  };
  let dwellT = 0;
  on(list, 'pointerout', (e) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(dwellT);
    if (B.hover && !list.contains(e.relatedTarget)) B.hover = null;
  });
  on(list, 'pointerover', (e) => {
    const b = e.target.closest('[data-xp-open]');
    if (!b || e.pointerType !== 'mouse') return;
    const x = byKey.get(b.dataset.xpOpen.toLowerCase());
    if (!x) return;
    B.hover = x;
    clearTimeout(dwellT); dwellT = later(() => prime(x), 220);
  });
  on(list, 'pointerdown', (e) => { const b = e.target.closest('[data-xp-open]'); if (b) prime(byKey.get(b.dataset.xpOpen.toLowerCase())); });

  // ---------------------------------------------------------------- page transitions
  const pristine = new WeakMap();
  function decode(node, delay = 0) {
    if (!anim() || !node) return;
    if (!pristine.has(node)) pristine.set(node, node.innerHTML);
    const orig = pristine.get(node);
    node.innerHTML = orig;
    const token = (node._xpDec = (node._xpDec || 0) + 1);
    const texts = [];
    const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) texts.push({ n: walk.currentNode, s: walk.currentNode.data });
    const total = texts.reduce((a, t) => a + t.s.length, 0);
    if (!total) return;
    const t0 = performance.now() + delay * 1000, dur = 620;
    const step = (now) => {
      if (!node.isConnected || node._xpDec !== token) return;
      const p = (now - t0) / dur;
      if (p >= 1) { node.innerHTML = orig; return; }
      if (p >= 0) {
        let k = 0;
        for (const t of texts) {
          let out = '';
          for (let i = 0; i < t.s.length; i++, k++) {
            const ch = t.s[i];
            out += /\d/.test(ch) && k / total > p ? String((Math.random() * 10) | 0) : ch;
          }
          t.n.data = out;
        }
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function stampFx(stamp, head) {
    if (!anim() || !stamp) return;
    stamp.classList.remove('is-stamped'); void stamp.offsetWidth; stamp.classList.add('is-stamped');
    tw(gsap.fromTo(head, { x: -3 }, { x: 0, duration: 0.55, ease: 'elastic.out(1.2, 0.28)', clearProps: 'transform' }));
  }
  function plateImg(fig) { return $$('.xp-plate__img', fig).find((i) => !i.hidden) || $('.xp-plate__img', fig); }
  function develop(fig, animate) {
    if (!fig) return;
    const img = plateImg(fig), scan = $('.xp-plate__scan', fig);
    if (!img) return;
    if (gsap) { gsap.killTweensOf(img); gsap.killTweensOf(scan); gsap.set(img, { clearProps: 'filter,clipPath,opacity' }); gsap.set(scan, { opacity: 0 }); }
    if (!animate || !anim()) return;
    gsap.set(img, { opacity: 0 });
    const run = () => {
      if (!img.isConnected) return;
      const tl = gsap.timeline({ onComplete: () => gsap.set(img, { clearProps: 'filter,clipPath,opacity' }) });
      tl.fromTo(img, { opacity: 1, filter: 'invert(1) saturate(0) blur(5px)' }, { filter: 'invert(0) saturate(1) blur(0px)', duration: 1.15, ease: 'power2.inOut' }, 0)
        .fromTo(img, { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.95, ease: 'power3.inOut' }, 0)
        .fromTo(scan, { left: '0%', opacity: 1 }, { left: '100%', duration: 0.95, ease: 'power3.inOut' }, 0)
        .to(scan, { opacity: 0, duration: 0.3 }, 0.9);
      tw(tl);
    };
    if (img.complete && img.naturalWidth) run();
    else {
      const ok = () => { img.removeEventListener('error', ok); run(); };
      img.addEventListener('load', ok, { once: true });
      img.addEventListener('error', () => gsap.set(img, { clearProps: 'opacity' }), { once: true });
    }
  }
  const entryParts = (entry) => ({
    head: $('.xp-entry__head', entry), id: $('.xp-entry__id', entry), stamp: $('.xp-stamp', entry), fig: $('.xp-plate', entry),
    parts: [$('.xp-entry__title', entry), $('.xp-entry__concept', entry), $('.xp-entry__chs', entry), $('.xp-nums', entry), $('.xp-plate', entry),
      ...$$('.xp-qa__item', entry), $('.xp-claim', entry), ...$$('.xp-ledger li', entry), $('.xp-ledger__note', entry), $('.xp-entry__jump', entry), $('.xp-entry__links', entry)].filter(Boolean),
  });
  // a page on its way to the viewport waits in its entrance state, so the entrance plays where it is seen
  function holdEntry(entry) {
    if (!anim() || !entry) return;
    const { id, stamp, parts } = entryParts(entry);
    gsap.killTweensOf([id, stamp, ...parts]);
    gsap.set([id, stamp, ...parts], { opacity: 0 });
  }
  function animateEntry(entry) {
    if (!entry) return;
    const { head, id, stamp, fig, parts } = entryParts(entry);
    if (!anim()) { develop(fig, false); return; }
    gsap.killTweensOf([id, stamp, ...parts]);
    const tl = gsap.timeline();
    tl.fromTo(id, { opacity: 0, x: -26, filter: 'blur(8px) drop-shadow(0px 0px 26px rgba(140,107,255,0.35))' }, { opacity: 1, x: 0, filter: 'blur(0px) drop-shadow(0px 0px 26px rgba(140,107,255,0.35))', duration: 0.6, ease: 'power3.out', clearProps: 'filter,transform,opacity' }, 0)
      .fromTo(parts, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.62, stagger: 0.045, ease: 'power3.out', clearProps: 'opacity,transform' }, 0.06)
      .fromTo(stamp, { opacity: 0, scale: 2.5, rotate: -22 }, { opacity: 1, scale: 1, rotate: -6, duration: 0.4, ease: 'power4.in' }, 0.42)
      .add(() => stampFx(stamp, head), 0.82);
    tw(tl);
    decode($('.xp-entry__id', entry), 0);
    $$('.xp-num__v', entry).forEach((n, i) => decode(n, 0.3 + i * 0.07));
    later(() => develop(fig, true), 160);
  }
  function resetPlate(entry) {
    const fig = $('.xp-plate', entry);
    if (fig) selectPlate(fig, 0, false);
  }
  function showEntry(x) { X.forEach((y) => { if (y.entry) y.entry.hidden = y !== x; }); }
  function scrollIndexTo(x) {
    if (!S.desk || !index) return;
    const top = x.row.offsetTop, h = index.clientHeight, cur = index.scrollTop, head = 44;
    if (top < cur + head || top + x.row.offsetHeight > cur + h) index.scrollTo({ top: Math.max(0, top - h * 0.3), behavior: reduced ? 'auto' : 'smooth' });
  }
  const isOpen = (x) => S.open === x && (S.desk || detail.classList.contains('is-open'));
  function openExp(key, { source = 'click', animate = !reduced } = {}) {
    const x = byKey.get(String(key).toLowerCase());
    if (!x) return false;
    const prev = S.open;
    if (isOpen(x)) return true;
    // 'init' and 'arrive' open the page silently: the entrance plays later, where the visitor sees it
    const quiet = source === 'init' || source === 'arrive';
    const play = animate && !quiet && anim();
    S.open = x;
    X.forEach((y) => y.btn.setAttribute('aria-pressed', String(y === x)));
    setRoving(x);
    if (crumb) crumb.textContent = `p. ${pad2(x.i + 1)} / ${X.length}`;
    const ho = hudEl('open'); if (ho) ho.textContent = x.id;
    B.sel = x; B.lock = { at: performance.now(), e: x }; bayStage?.invalidate();
    showEntry(x);
    resetPlate(x.entry);
    if (source !== 'init') prime(x); // the page open by default keeps its lazy plate until it nears the viewport
    if (S.desk) {
      if (detail.parentElement !== spread) spread.append(detail);
      detail.scrollTop = 0;
      if (play) animateEntry(x.entry); else develop($('.xp-plate', x.entry), false);
      scrollIndexTo(x);
    } else {
      // the one notebook page moves under the chosen row. A tapped row stays where the finger is, and
      // a page turned with ‹ › takes the place of the page before it; the arrival scroll does the rest
      const keep = !quiet && (source === 'click' || source === 'step');
      const ref = keep ? (source === 'step' && prev ? prev.row : x.row) : null;
      const before = ref ? ref.getBoundingClientRect().top : 0;
      if (gsap) { gsap.killTweensOf(detail); gsap.set(detail, { clearProps: 'height,opacity' }); } // a closing page must not finish on top of this one
      x.row.append(detail);
      detail.classList.add('is-open');
      detail.scrollTop = 0;
      if (ref) { const d = x.row.getBoundingClientRect().top - before; if (Math.abs(d) > 0.5) setPageY(window.scrollY + d); }
      if (play) {
        tw(gsap.fromTo(detail, { height: 0, opacity: 0 }, { height: 'auto', opacity: 1, duration: 0.65, ease: 'power3.inOut', clearProps: 'height,opacity' }));
        animateEntry(x.entry);
      } else develop($('.xp-plate', x.entry), false);
      if (!quiet) later(() => scrollPageTo(x.row, 0.9), play ? 60 : 0);
      refreshLater();
    }
    if (announceEl) announceEl.textContent = `${x.id} open: ${x.title}. Verdict: ${VNAME[x.v].toLowerCase()}.`;
    return true;
  }
  function flowClose() {
    const x = S.open;
    if (!x || S.desk) return;
    S.open = null; B.sel = null;
    x.btn.setAttribute('aria-pressed', 'false');
    const ho = hudEl('open'); if (ho) ho.textContent = '–';
    const done = () => { detail.classList.remove('is-open'); if (gsap) gsap.set(detail, { clearProps: 'height,opacity' }); spread.append(detail); refreshLater(); };
    if (anim()) { gsap.killTweensOf(detail); tw(gsap.to(detail, { height: 0, opacity: 0, duration: 0.4, ease: 'power3.inOut', onComplete: done })); }
    else done();
    x.btn.focus({ preventScroll: true });
  }
  function flash(x) {
    x.btn.classList.remove('is-flash'); void x.btn.offsetWidth; x.btn.classList.add('is-flash');
    later(() => x.btn.classList.remove('is-flash'), 1800);
  }
  // result card → this page, in one movement: the page opens at once (off screen), the page scrolls
  // to it, and its entrance (id, stamp, numbers, developing plate) plays as it comes into view
  function arrive(id) {
    const x = byKey.get(String(id || '').trim().toLowerCase());
    if (!x) return;
    S.introDone = true;
    if (!x.on) { S.verdict = null; setKey('all'); }
    openExp(x.key, { source: 'arrive' });
    prime(x);
    holdEntry(x.entry);
    scrollPageTo(S.desk ? spread : x.row, S.desk ? 1.15 : 1.0, {
      onNear: () => {
        B.lock = { at: performance.now(), e: x }; bayStage?.invalidate();
        animateEntry(x.entry);
        later(() => flash(x), reduced ? 0 : 380);
      },
    });
  }
  qa('[data-xp-step]').forEach((b) => on(b, 'click', () => {
    const vis = X.filter((x) => x.on);
    const pool = vis.length ? vis : X;
    const i = pool.indexOf(S.open);
    const nx = pool[(i + (+b.dataset.xpStep) + pool.length) % pool.length] || pool[0];
    openExp(nx.key, { source: 'step' });
  }));
  on(q('[data-xp-close]'), 'click', flowClose);

  // ---------------------------------------------------------------- plates: tabs, loupe, lightbox
  function selectPlate(fig, k, animate = true) {
    const imgs = $$('.xp-plate__img', fig);
    if (!imgs[k]) return;
    imgs.forEach((im, j) => { im.hidden = j !== k; im.classList.toggle('is-on', j === k); });
    $$('.xp-plate__tab', fig).forEach((t, j) => t.setAttribute('aria-selected', String(j === k)));
    const tab = $$('.xp-plate__tab', fig)[k];
    const cap = $('[data-xp-cap]', fig);
    if (cap) cap.textContent = tab?.dataset.cap || imgs[k].alt.replace(/ — figure from REPORT\.md$/, '');
    const pl = $('[data-xp-pl]', fig); if (pl) pl.textContent = 'abcdefgh'[k];
    const im = imgs[k];
    if (animate && im.loading !== 'eager') im.loading = 'eager';
    if (im.naturalWidth) fig.style.setProperty('--ar', `${im.naturalWidth}/${im.naturalHeight}`);
    else fig.style.setProperty('--ar', `${im.getAttribute('width')}/${im.getAttribute('height')}`);
    if (animate) develop(fig, true);
  }
  // the notebook's plates and plate R1 of the intro (the implemented architecture) share tabs, loupe and lightbox
  const archFig = q('.xp-arch');
  const plateRoots = [detail, archFig].filter(Boolean);
  const plateClick = (e) => {
    const tab = e.target.closest('.xp-plate__tab');
    if (tab) { selectPlate(tab.closest('.xp-plate'), +tab.dataset.p); return; }
    const z = e.target.closest('[data-xp-zoom], .xp-plate__paper');
    if (z) { const fig = z.closest('.xp-plate'); if (fig) openLightbox(fig); }
  };
  plateRoots.forEach((r) => on(r, 'click', plateClick));
  on(detail, 'keydown', (e) => {
    const tab = e.target.closest?.('.xp-plate__tab');
    if (!tab || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    const tabs = $$('.xp-plate__tab', tab.parentElement);
    const k = (tabs.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    e.preventDefault(); selectPlate(tab.closest('.xp-plate'), k); tabs[k].focus();
  });
  // loupe (fine pointers only)
  let loupe = null;
  const loupeOff = () => { if (loupe) { loupe.paper.classList.remove('is-loupe'); loupe = null; } };
  const loupeMove = (e) => {
    if (e.pointerType !== 'mouse') return;
    const paper = e.target.closest?.('.xp-plate__paper');
    if (!paper) { loupeOff(); return; }
    const img = plateImg(paper.closest('.xp-plate'));
    if (!img || !img.naturalWidth) return;
    if (!loupe || loupe.paper !== paper) {
      if (loupe) loupe.paper.classList.remove('is-loupe');
      const lens = $('.xp-plate__loupe', paper);
      loupe = { paper, lens, img, src: '' };
    }
    const pr = paper.getBoundingClientRect(), ir = img.getBoundingClientRect();
    // the image is object-fit: contain inside its box: find the drawn rectangle
    const s = Math.min(ir.width / img.naturalWidth, ir.height / img.naturalHeight);
    const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
    const ox = ir.left + (ir.width - dw) / 2, oy = ir.top + (ir.height - dh) / 2;
    const x = e.clientX - ox, y = e.clientY - oy;
    if (x < 0 || y < 0 || x > dw || y > dh) { paper.classList.remove('is-loupe'); return; }
    const Z = clamp(img.naturalWidth / dw, 1.7, 3), R = 100;
    const src = img.currentSrc || img.src;
    if (loupe.src !== src) { loupe.src = src; loupe.lens.style.backgroundImage = `url("${src}")`; }
    loupe.lens.style.backgroundSize = `${dw * Z}px ${dh * Z}px`;
    loupe.lens.style.backgroundPosition = `${R - x * Z}px ${R - y * Z}px`;
    loupe.lens.style.backgroundBlendMode = 'multiply';
    loupe.lens.style.left = `${e.clientX - pr.left}px`; loupe.lens.style.top = `${e.clientY - pr.top}px`;
    paper.classList.add('is-loupe');
  };
  plateRoots.forEach((r) => { on(r, 'pointermove', loupeMove); on(r, 'pointerleave', loupeOff); });
  on(detail, 'scroll', loupeOff, { passive: true });
  on(window, 'scroll', loupeOff, { passive: true }); // the lens is placed by the pointer: a page scroll leaves it stale
  // plate R1 develops like a notebook plate, once, as it comes into view
  if (archFig && anim()) {
    const img = $('.xp-plate__img', archFig);
    if (img) {
      gsap.set(img, { opacity: 0 });
      once(archFig, () => { if (img.loading !== 'eager') img.loading = 'eager'; develop(archFig, true); }, 0.2);
    }
  }

  let lb = null;
  function openLightbox(fig) {
    const img = plateImg(fig);
    if (!img) return;
    if (!lb) {
      lb = el('dialog', { class: 'xp-lightbox', 'aria-label': 'Enlarged plate' });
      lb.innerHTML = '<div class="xp-lightbox__bar"><p class="xp-lightbox__cap" data-lb-cap></p><div class="xp-lightbox__acts">'
        + '<button type="button" class="btn btn--sm" data-lb="fit" aria-pressed="false">1:1</button>'
        + '<a class="btn btn--sm" data-lb="orig" target="_blank" rel="noopener">Original <span aria-hidden="true">↗</span></a>'
        + '<button type="button" class="btn btn--sm" data-lb="close" aria-label="Close the enlarged plate">✕</button></div></div>'
        + '<div class="xp-lightbox__view" data-lenis-prevent><img alt=""></div>';
      section.append(lb);
      on(lb, 'click', (e) => {
        if (e.target === lb) { lb.close(); return; }
        const b = e.target.closest('[data-lb]');
        if (!b) return;
        if (b.dataset.lb === 'close') lb.close();
        if (b.dataset.lb === 'fit') { const n = lb.classList.toggle('is-natural'); b.setAttribute('aria-pressed', String(n)); b.textContent = n ? 'Fit' : '1:1'; }
      });
      on(lb, 'close', () => { lenis()?.start(); document.documentElement.classList.remove('xp-lb-open'); });
    }
    const big = $('img', lb);
    big.src = img.currentSrc || img.getAttribute('src');
    big.alt = img.alt;
    const capTxt = ($('[data-xp-cap]', fig)?.textContent || '').replace(/^(?:E\d+b?|R1) · /, '');
    const plateNo = fig.dataset.plate || `${fig.closest('.xp-entry')?.dataset.id || ''}·${$('[data-xp-pl]', fig)?.textContent || 'a'}`;
    $('[data-lb-cap]', lb).textContent = `Plate ${plateNo} — ${capTxt}`;
    $('[data-lb="orig"]', lb).href = img.dataset.full || img.src;
    lb.classList.remove('is-natural');
    const fit = $('[data-lb="fit"]', lb); fit.textContent = '1:1'; fit.setAttribute('aria-pressed', 'false');
    tip.hide();
    try { lb.showModal(); } catch { lb.setAttribute('open', ''); }
    lenis()?.stop();
  }

  // the two panels of the spread scroll on their own; at either end a wheel gesture belongs to the page
  // (Chrome can latch a gesture to a panel left with a sub-pixel of scroll range, so hand it over explicitly)
  const handOver = (panel) => on(panel, 'wheel', (e) => {
    if (!S.desk || e.ctrlKey) return;
    const max = panel.scrollHeight - panel.clientHeight;
    const atEnd = max <= 1 || (e.deltaY > 0 && panel.scrollTop >= max - 1) || (e.deltaY < 0 && panel.scrollTop <= 1);
    if (!atEnd) { panel.setAttribute('data-lenis-prevent', ''); return; }
    if (lenis()) { panel.removeAttribute('data-lenis-prevent'); return; }
    e.preventDefault();
    window.scrollBy(0, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY);
  }, { passive: false });
  handOver(index); handOver(detail);

  // ---------------------------------------------------------------- modes (spread on desktop, accordion below)
  function setDesk(desk) {
    if (desk === S.desk) return;
    S.desk = desk;
    if (gsap) { gsap.killTweensOf(detail); gsap.set(detail, { clearProps: 'height,opacity' }); }
    if (desk) {
      spread.append(detail); detail.classList.remove('is-open');
      if (S.open) { showEntry(S.open); develop($('.xp-plate', S.open.entry), false); } else openExp('e00', { source: 'init' });
    } else if (S.open) {
      S.open.row.append(detail); detail.classList.add('is-open');
    }
    refreshLater();
  }
  on(deskMQ, 'change', (e) => setDesk(e.matches));

  // ---------------------------------------------------------------- result cards → this chapter
  const takePending = () => {
    const s = window.__site;
    const p = s?.pendingExperiment;
    if (s && p) s.pendingExperiment = null;
    return p ? String(p).trim().toLowerCase() : null;
  };
  on(window, 'creation:experiment', (e) => {
    const id = e?.detail?.id;
    if (window.__site) window.__site.pendingExperiment = null;
    // handled here: arrive() scrolls to the notebook, so the core skips its own jump to #experiments
    if (id && byKey.has(String(id).trim().toLowerCase())) { e.preventDefault?.(); arrive(id); }
  });
  const pending = takePending();
  if (pending && byKey.has(pending)) {
    openExp(pending, { source: 'init', animate: false });
    S.introDone = true;
  } else if (S.desk) openExp('e00', { source: 'init', animate: false });
  applyFilter(false);
  if (!S.open) { const ho = hudEl('open'); if (ho) ho.textContent = '–'; }
  // first sight of the notebook: play the open page once
  once(spread, () => { if (!S.introDone && S.desk && S.open) { S.introDone = true; animateEntry(S.open.entry); } }, 0.35);

  // ====================================================================== A · five targets
  const HL = { data: null, k: 4, p: 4, hover: -1, hlT: -1, hoverB: -1, introB: reduced ? 1 : 0 };
  const segKEl = q('[data-xp-k]');
  let segK = null, stA = null, stB = null;
  const aHud = (k) => q(`[data-a="${k}"]`), bHud = (k) => q(`[data-b="${k}"]`);
  function steps(t) {
    // best integration per number of sources, then the tuned full integration
    const D = HL.data, rowsT = D.rows.filter((r) => r[0] === t);
    const out = [];
    for (let k = 1; k <= 4; k++) {
      const best = rowsT.filter((r) => r[2] === k).sort((a, b) => a[3] - b[3])[0];
      out.push({ v: best[3], f: best[4], mask: best[1], k });
    }
    const e = D.e2e[NAMES[t]];
    out.push({ v: e.test, f: e.floor, mask: 31 & ~(1 << t), k: 5, ci: e.ci, before: e.before });
    return out;
  }
  const xLog = (v, x0, x1, lo = 0.0012, hi = 1.4) => x0 + (x1 - x0) * (L10(v) - L10(lo)) / (L10(hi) - L10(lo));
  const hatches = new WeakMap();
  function hatchPattern(g) {
    if (hatches.has(g)) return hatches.get(g);
    const c = document.createElement('canvas'); c.width = c.height = 8;
    const h = c.getContext('2d');
    h.strokeStyle = rgba(FLOOR, 0.34); h.lineWidth = 1;
    h.beginPath(); h.moveTo(-2, 10); h.lineTo(10, -2); h.moveTo(-2, 2); h.lineTo(2, -2); h.moveTo(6, 10); h.lineTo(10, 6); h.stroke();
    const pat = g.createPattern(c, 'repeat');
    hatches.set(g, pat);
    return pat;
  }
  function interp(st, p) {
    // log-space interpolation between integer steps 0..4
    const i = Math.min(3, Math.floor(p)), r = p - i;
    const a = st[i], b = st[Math.min(4, i + 1)];
    return { v: 10 ** lerp(L10(a.v), L10(b.v), r), f: 10 ** lerp(L10(a.f), L10(b.f), r) };
  }
  function drawA(g, t, dt, s) {
    g.clearRect(0, 0, s.w, s.h);
    if (!HL.data) return;
    const small = s.w < 520;
    const x0 = small ? 54 : 80, x1 = s.w - (small ? 50 : 76), top = 34, bot = s.h - (small ? 62 : 52);
    const rowH = (bot - top) / 5;
    // axis
    g.font = '500 9.5px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const v of [0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1]) {
      const x = xLog(v, x0, x1);
      const major = v === 0.01 || v === 0.1 || v === 1;
      g.strokeStyle = major ? 'rgba(160,180,255,0.14)' : 'rgba(160,180,255,0.06)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, top - 6); g.lineTo(x, bot); g.stroke();
      if (!small || major || v === 0.002) { g.fillStyle = major ? C.ink3 : C.ink4; g.fillText(String(v), x, top - 16); }
    }
    g.textAlign = 'left'; g.fillStyle = C.ink4; g.fillText(small ? 'NMSE' : 'TEST NMSE · LOG', 8, top - 16);
    const pat = hatchPattern(g);
    for (let ti = 0; ti < 5; ti++) {
      const st = HL.steps[ti], y = top + (ti + 0.5) * rowH, col = TC[ti];
      const hot = ti === HL.hover || ti === HL.hlT;
      const cur = interp(st, Math.min(HL.p, 4));
      const xf = xLog(cur.f, x0, x1), xv = xLog(cur.v, x0, x1);
      if (hot) { g.fillStyle = 'rgba(140,107,255,0.08)'; g.fillRect(x0 - (small ? 48 : 74), y - rowH / 2 + 2, x1 - x0 + (small ? 92 : 144), rowH - 4); }
      // unreachable zone + floor wall
      const zg = g.createLinearGradient(x0, 0, xf, 0);
      zg.addColorStop(0, rgba(FLOOR, 0)); zg.addColorStop(1, rgba(FLOOR, 0.12));
      g.fillStyle = zg; g.fillRect(x0, y - rowH * 0.32, xf - x0, rowH * 0.64);
      g.fillStyle = pat; g.fillRect(x0, y - rowH * 0.32, xf - x0, rowH * 0.64);
      g.strokeStyle = rgba(FLOOR, 0.95); g.lineWidth = 2;
      g.beginPath(); g.moveTo(xf, y - rowH * 0.36); g.lineTo(xf, y + rowH * 0.36); g.stroke();
      if (!reduced) g.drawImage(sprite(FLOOR), xf - 9, y - rowH * 0.36 - 9, 18, 18);
      // track
      g.strokeStyle = 'rgba(160,180,255,0.12)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      // descent trail: steps already passed
      const kmax = Math.floor(Math.min(HL.p, 4) + 1e-6);
      g.strokeStyle = rgba(col, 0.45); g.lineWidth = 1.4; g.setLineDash([2, 3]);
      g.beginPath();
      for (let k = 0; k <= kmax; k++) { const xx = xLog(st[k].v, x0, x1); if (k === 0) g.moveTo(xx, y); else g.lineTo(xx, y); }
      g.lineTo(xv, y); g.stroke(); g.setLineDash([]);
      let lastLx = xv; // step numbers that would collide with the marker or with each other are left out
      for (let k = 0; k < Math.min(4, kmax + 1); k++) {
        if (k === kmax && HL.p - kmax < 1e-6 && k < 4) continue;
        const xx = xLog(st[k].v, x0, x1);
        g.fillStyle = rgba(col, 0.35); g.beginPath(); g.arc(xx, y, 3, 0, Math.PI * 2); g.fill();
        if (Math.abs(xx - lastLx) < 11 || Math.abs(xx - xv) < 11) continue;
        g.fillStyle = C.ink4; g.font = '500 8.5px "JetBrains Mono", monospace'; g.textAlign = 'center';
        g.fillText(String(k + 1), xx, y + 12);
        lastLx = xx;
      }
      // tuned: CI and before-tuning ring
      if (HL.p > 3.5) {
        const a = clamp((HL.p - 3.5) * 2);
        const s4 = st[4];
        const c0 = xLog(s4.ci[0], x0, x1), c1 = xLog(s4.ci[1], x0, x1);
        g.strokeStyle = rgba(C.ink, 0.85 * a); g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(c0, y); g.lineTo(c1, y); g.moveTo(c0, y - 5); g.lineTo(c0, y + 5); g.moveTo(c1, y - 5); g.lineTo(c1, y + 5); g.stroke();
        const xb = xLog(s4.before, x0, x1);
        g.strokeStyle = rgba(col, 0.6 * a); g.lineWidth = 1.2;
        g.beginPath(); g.arc(xb, y, 5, 0, Math.PI * 2); g.stroke();
      }
      // marker
      if (!reduced) g.drawImage(sprite(col), xv - 15, y - 15, 30, 30);
      g.fillStyle = col; g.beginPath(); g.arc(xv, y, hot ? 6 : 5, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#05060c'; g.beginPath(); g.arc(xv, y, 1.8, 0, Math.PI * 2); g.fill();
      // labels
      g.textAlign = 'left'; g.fillStyle = hot ? C.ink : C.ink2;
      g.font = `600 ${small ? 13 : 15}px Unbounded, "Space Grotesk", sans-serif`;
      g.fillText(NAMES[ti], small ? 8 : 12, y - (small ? 0 : 5));
      if (!small) { g.font = '500 8.5px "JetBrains Mono", monospace'; g.fillStyle = C.ink4; g.fillText(MOD[ti].toUpperCase(), 12, y + 11); }
      g.textAlign = 'right';
      g.font = `600 ${small ? 11 : 13}px "JetBrains Mono", monospace`;
      g.fillStyle = hot ? C.ink : C.ink2;
      g.fillText(`×${(cur.v / cur.f).toFixed(2)}`, s.w - (small ? 6 : 12), y - (small ? 0 : 5));
      if (!small) { g.font = '500 8.5px "JetBrains Mono", monospace'; g.fillStyle = C.ink4; g.fillText('OF FLOOR', s.w - 12, y + 11); }
    }
  }
  function hudA() {
    if (!HL.data) return;
    const ti = HL.hover >= 0 ? HL.hover : HL.hlT >= 0 ? HL.hlT : 0;
    const k = Math.round(Math.min(HL.p, 4));
    const st = HL.steps[ti][k];
    const set = (key, v) => { const n = aHud(key); if (n) n.textContent = v; };
    set('t', NAMES[ti]);
    set('src', `${k === 4 ? 'tuned · ' : `best of |S| = ${k + 1} · `}${subsetLabel(st.mask)}`);
    set('v', k === 4 ? `${f4(st.v)} [${f4(st.ci[0])}, ${f4(st.ci[1])}]` : f4(st.v));
    set('f', f4(st.f));
    set('r', `${(st.v / st.f).toFixed(2)}×`);
  }
  function setStep(k, animate = true) {
    HL.k = k;
    const target = k - 1;
    if (segK && segKEl.querySelector('[aria-pressed="true"]')?.dataset.value !== String(k)) { HL.lock = true; segK.select(String(k)); HL.lock = false; }
    if (gsap && animate && anim()) {
      gsap.killTweensOf(HL, 'p');
      tw(gsap.to(HL, { p: target, duration: 0.5 + Math.abs(target - HL.p) * 0.22, ease: 'power3.inOut', onUpdate: () => { stA?.invalidate(); hudA(); }, onComplete: hudA }));
    } else { HL.p = target; stA?.invalidate(); hudA(); }
  }
  function descend() {
    if (!anim()) { setStep(5, false); return; }
    gsap.killTweensOf(HL, 'p');
    HL.p = 0; setStep(1, false);
    const tl = gsap.timeline({ onUpdate: () => { stA?.invalidate(); hudA(); } });
    for (let k = 1; k <= 4; k++) {
      tl.to(HL, { p: k, duration: 0.75, ease: 'power3.inOut', onStart: () => { if (segK) { HL.lock = true; segK.select(String(k + 1)); HL.lock = false; } } }, `+=${k === 1 ? 0.35 : 0.25}`);
    }
    tl.add(() => { HL.k = 5; hudA(); });
    tw(tl);
  }
  if (segKEl) segK = bindSeg(segKEl, (v) => { if (!HL.lock) setStep(+v); });
  on(q('[data-xp-descend]'), 'click', descend);
  const aEl = q('.xp-stage--targets');
  const rowAt = (s, y) => { const top = 34, bot = s.h - (s.w < 520 ? 62 : 52); const r = Math.floor((y - top) / ((bot - top) / 5)); return r >= 0 && r < 5 ? r : -1; };
  if (aEl) {
    stA = createStage(aEl, {
      canvas: $('canvas', aEl), continuous: false, draw: drawA,
      onPointer(type, p, e) {
        if (type === 'leave') { if (e.pointerType === 'touch') return; HL.hover = -1; HL.hlT = -1; stA.invalidate(); stB?.invalidate(); hudA(); return; }
        if (type === 'move' || type === 'down') {
          const r = rowAt(stA, p.y);
          if (r !== HL.hover) { HL.hover = r; HL.hlT = r; stA.invalidate(); stB?.invalidate(); hudA(); syncTChips(); }
        }
      },
    });
    stages.push(stA);
  }

  // ====================================================================== B · 75 integrations
  const tchips = qa('[data-xp-tchips] .xp-tchip');
  function syncTChips() { tchips.forEach((c) => c.setAttribute('aria-pressed', String(+c.dataset.t === HL.hlT))); }
  tchips.forEach((c) => on(c, 'click', () => { HL.hlT = +c.dataset.t; HL.hover = -1; syncTChips(); stA?.invalidate(); stB?.invalidate(); hudA(); }));
  const Bp = { pts: [], x0: 0, x1: 0, y0: 0, y1: 0 };
  // the axis keeps clear of the HUD, which wraps to two lines in a half-width card (height read by a ResizeObserver)
  let bHudH = 0;
  function layoutB(s) {
    const small = s.w < 520;
    Bp.x0 = small ? 46 : 62; Bp.x1 = s.w - 18; Bp.y0 = s.h - Math.max(small ? 112 : 70, bHudH + 40); Bp.y1 = 20;
  }
  const bx = (v) => xLog(v, Bp.x0, Bp.x1);
  const by = (v) => Bp.y0 - (Bp.y0 - Bp.y1) * (L10(v) - L10(0.0012)) / (L10(1.4) - L10(0.0012));
  function drawB(g, t, dt, s) {
    g.clearRect(0, 0, s.w, s.h);
    if (!HL.data) return;
    layoutB(s);
    const { x0, x1, y0, y1 } = Bp;
    // grid + labels
    g.font = '500 9.5px "JetBrains Mono", monospace'; g.textBaseline = 'middle';
    for (const v of [0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1]) {
      const major = v === 0.01 || v === 0.1 || v === 1;
      g.strokeStyle = major ? 'rgba(160,180,255,0.13)' : 'rgba(160,180,255,0.05)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(bx(v), y0); g.lineTo(bx(v), y1); g.moveTo(x0, by(v)); g.lineTo(x1, by(v)); g.stroke();
      if (major || v === 0.002) {
        g.fillStyle = C.ink3; g.textAlign = 'center'; g.fillText(String(v), bx(v), y0 + 12);
        g.textAlign = 'right'; g.fillText(String(v), x0 - 6, by(v));
      }
    }
    g.fillStyle = C.ink4; g.textAlign = 'center'; g.fillText('BAYES FLOOR →', (x0 + x1) / 2, y0 + 28);
    g.save(); g.translate(12, (y0 + y1) / 2); g.rotate(-Math.PI / 2); g.fillText('ACHIEVED TEST NMSE →', 0, 0); g.restore();
    // unreachable half + the floor diagonal
    g.fillStyle = hatchPattern(g);
    g.beginPath(); g.moveTo(bx(0.0012), by(0.0012)); g.lineTo(bx(1.4), by(1.4)); g.lineTo(bx(1.4), y0); g.lineTo(bx(0.0012), y0); g.closePath(); g.fill();
    g.strokeStyle = rgba(FLOOR, 0.9); g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(bx(0.0012), by(0.0012)); g.lineTo(bx(1.4), by(1.4)); g.stroke();
    g.save(); g.translate(bx(0.05), by(0.05)); g.rotate(-Math.atan2(by(0.0012) - by(1.4), bx(1.4) - bx(0.0012)));
    g.fillStyle = FLOOR; g.textAlign = 'center'; g.font = '600 9px "JetBrains Mono", monospace'; g.fillText(s.w < 520 ? 'ERROR = FLOOR' : 'ERROR = FLOOR · UNREACHABLE BELOW', 0, 13); g.restore();
    const hl = HL.hlT, hov = HL.hoverB >= 0 ? HL.data.rows[HL.hoverB] : null;
    // Hasse edges of the highlighted target (subsets one source apart)
    if (hl >= 0 || hov) {
      const tt = hov ? hov[0] : hl;
      const rs = HL.data.rows.filter((r) => r[0] === tt);
      g.lineWidth = 1;
      for (const a of rs) for (const b of rs) {
        if (b[2] !== a[2] + 1 || (a[1] & b[1]) !== a[1]) continue;
        const on2 = hov && (a === hov || b === hov);
        g.strokeStyle = rgba(TC[tt], on2 ? 0.85 : 0.16); g.lineWidth = on2 ? 1.6 : 1;
        g.beginPath(); g.moveTo(bx(a[4]), Bp.yAt(a)); g.lineTo(bx(b[4]), Bp.yAt(b)); g.stroke();
      }
    }
    // points
    HL.data.rows.forEach((r, i) => {
      const yv = Bp.yAt(r), xv = bx(r[4]);
      const dim = (hl >= 0 && r[0] !== hl) || (hov && r[0] !== hov[0]);
      const rad = 2.4 + r[2] * 1.15;
      g.globalAlpha = dim ? 0.13 : 1;
      if (!dim && !reduced) g.drawImage(sprite(TC[r[0]]), xv - rad * 2.6, yv - rad * 2.6, rad * 5.2, rad * 5.2);
      g.fillStyle = TC[r[0]]; g.beginPath(); g.arc(xv, yv, rad, 0, Math.PI * 2); g.fill();
      if (i === HL.hoverB) { g.strokeStyle = C.ink; g.lineWidth = 1.6; g.beginPath(); g.arc(xv, yv, rad + 4, 0, Math.PI * 2); g.stroke(); }
    });
    g.globalAlpha = 1;
  }
  Bp.yAt = (r) => {
    // intro: every point starts on its floor and lifts to its achieved error (staggered by |S|)
    const p = clamp((HL.introB * 1.6 - (4 - r[2]) * 0.15));
    return by(10 ** lerp(L10(r[4]), L10(r[3]), easeIO(p)));
  };
  const bEl = q('.xp-stage--scatter');
  function pickB(x, y) {
    let best = -1, bd = 18 * 18;
    HL.data.rows.forEach((r, i) => {
      if (HL.hlT >= 0 && r[0] !== HL.hlT) return;
      const dx = bx(r[4]) - x, dy = Bp.yAt(r) - y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  function hudB() {
    const n = bHud('pick');
    if (!n || !HL.data) return;
    const r = HL.hoverB >= 0 ? HL.data.rows[HL.hoverB] : null;
    n.textContent = r ? `${NAMES[r[0]]} ← ${subsetLabel(r[1])} · ${f4(r[3])} · floor ${f4(r[4])} · ×${(r[3] / r[4]).toFixed(2)}` : touch ? 'Tap a point' : 'Hover or tap a point';
  }
  if (bEl) {
    stB = createStage(bEl, {
      canvas: $('canvas', bEl), continuous: false, draw: drawB, onResize: layoutB,
      onPointer(type, p, e) {
        if (!HL.data) return;
        if (type === 'leave') { if (e.pointerType === 'touch') return; HL.hoverB = -1; tip.hide(); stB.invalidate(); hudB(); return; }
        if (type === 'move' || type === 'down') {
          const i = pickB(p.x, p.y);
          if (i !== HL.hoverB) { HL.hoverB = i; stB.invalidate(); hudB(); }
          if (i >= 0) {
            const r = HL.data.rows[i], rect = bEl.getBoundingClientRect();
            showTip(rect.left + bx(r[4]), rect.top + Bp.yAt(r) - 8, `<b>${NAMES[r[0]]} ← ${subsetLabel(r[1])}</b><br>test NMSE ${f4(r[3])} · floor ${f4(r[4])}<br>×${(r[3] / r[4]).toFixed(2)} of the floor · latent ${f4(r[5])}`, e);
          } else if (e.pointerType !== 'touch') tip.hide();
        }
      },
    });
    stages.push(stB);
    const bHudEl = q('[data-xp-bhud]');
    if (bHudEl && typeof ResizeObserver === 'function') {
      // measured idle only: a picked point's longer label must not move the plot under the pointer
      const ro = new ResizeObserver(() => { if (HL.hoverB >= 0) return; const h = bHudEl.offsetHeight; if (h !== bHudH) { bHudH = h; stB?.invalidate(); } });
      ro.observe(bHudEl); ios.push(ro);
    }
  }

  // load the E04 data when the headline approaches
  const hlEl = q('#xp-headline');
  let hlLoaded = false;
  async function loadHeadline() {
    if (hlLoaded) return; hlLoaded = true;
    try {
      const res = await fetch(URL_E04);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const D = await res.json();
      if (!D?.rows?.length || !D.e2e) throw new Error('bad data');
      HL.data = D;
      HL.steps = NAMES.map((_, t) => steps(t));
      const set = (k, v) => { const n = bHud(k); if (n) n.textContent = v; };
      set('rho', (+D.spearman).toFixed(3)); set('r', (+D.pearson).toFixed(3)); set('m', `${(+D.meanRatio).toFixed(2)}×`);
      HL.p = reduced ? 4 : 0;
      stA?.invalidate(); stB?.invalidate(); hudA(); hudB(); hudC();
      if (anim()) {
        once(aEl, () => descend(), 0.45);
        once(bEl, () => tw(gsap.to(HL, { introB: 1, duration: 1.8, ease: 'power2.out', onUpdate: () => stB?.invalidate() })), 0.4);
      } else { HL.introB = 1; setStep(5, false); stB?.invalidate(); }
    } catch {
      section.classList.add('xp-nodata');
    }
  }
  if (hlEl) once(hlEl, loadHeadline, 0, '60% 0px');

  // ====================================================================== C · inferred examples
  const exEl = q('.xp-stage--ex'), stripEl = q('[data-xp-strip]'), cycleBtn = q('[data-xp-cycle]');
  const EX = { meta: null, buf: null, node: 'D1', i: 0, prev: -1, prevNode: null, wipe: 1, auto: !reduced, visible: false, timer: 0, lut: null, edges: new Map() };
  let stC = null;
  const cHud = (k) => q(`[data-c="${k}"]`);
  function lutBuild(stops) {
    const lut = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) {
      const f = (i / 255) * (stops.length - 1), j = Math.min(stops.length - 2, Math.floor(f)), r = f - j;
      for (let c = 0; c < 3; c++) lut[i * 3 + c] = lerp(stops[j][c], stops[j + 1][c], r);
    }
    return lut;
  }
  const arr = (node, kind, i) => {
    const m = EX.meta.nodes[node], off = (kind === 'truth' ? m.truthOffset : m.predOffset) + i * m.dim;
    return EX.buf.subarray(off, off + m.dim);
  };
  const SC = () => EX.meta.scale;
  const heatCanvas = document.createElement('canvas');
  function drawHeat(g, data, w, h, x, y, size, lo, hi, signed = false) {
    heatCanvas.width = w; heatCanvas.height = h;
    const hg = heatCanvas.getContext('2d'), im = hg.createImageData(w, h), sc = SC();
    for (let k = 0; k < w * h; k++) {
      const v = data[k] / sc;
      let r, gg, b;
      if (signed) {
        const u = clamp(v / hi, -1, 1), a = Math.abs(u) ** 0.8;
        const c = u < 0 ? [77, 243, 255] : [255, 79, 216];
        r = c[0] * a + 6 * (1 - a); gg = c[1] * a + 8 * (1 - a); b = c[2] * a + 18 * (1 - a);
      } else {
        const li = clamp(Math.round(((v - lo) / (hi - lo)) * 255), 0, 255) * 3;
        r = EX.lut[li]; gg = EX.lut[li + 1]; b = EX.lut[li + 2];
      }
      im.data[k * 4] = r; im.data[k * 4 + 1] = gg; im.data[k * 4 + 2] = b; im.data[k * 4 + 3] = 255;
    }
    hg.putImageData(im, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(heatCanvas, x, y, size * (w / Math.max(w, h)), size * (h / Math.max(w, h)));
    g.imageSmoothingEnabled = true;
  }
  function edgesCanvas(size) {
    const key = Math.round(size);
    if (EX.edges.has(key)) return EX.edges.get(key);
    const c = document.createElement('canvas'), dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.height = Math.ceil(key * dpr);
    const g = c.getContext('2d'); g.scale(dpr, dpr);
    const P = EX.meta.graph.pos, E = EX.meta.graph.edges;
    g.strokeStyle = 'rgba(160,180,255,0.13)'; g.lineWidth = 0.6;
    g.beginPath();
    for (let k = 0; k < E.length; k += 2) {
      const a = E[k], b = E[k + 1];
      g.moveTo(P[a * 2] * key, (1 - P[a * 2 + 1]) * key); g.lineTo(P[b * 2] * key, (1 - P[b * 2 + 1]) * key);
    }
    g.stroke();
    EX.edges.set(key, c);
    return c;
  }
  function drawGraph(g, data, x, y, size, lo, hi, signed = false) {
    g.drawImage(edgesCanvas(size), x, y, size, size);
    const P = EX.meta.graph.pos, sc = SC();
    for (let k = 0; k < 512; k++) {
      const v = data[k] / sc;
      let col;
      if (signed) { const u = clamp(v / hi, -1, 1); col = rgba(u < 0 ? C.cyan : C.magenta, 0.15 + Math.abs(u) * 0.85); }
      else { const li = clamp(Math.round(((v - lo) / (hi - lo)) * 255), 0, 255) * 3; col = `rgb(${EX.lut[li]},${EX.lut[li + 1]},${EX.lut[li + 2]})`; }
      g.fillStyle = col;
      g.beginPath(); g.arc(x + P[k * 2] * size, y + (1 - P[k * 2 + 1]) * size, size / 150 + 1.1, 0, Math.PI * 2); g.fill();
    }
  }
  function drawLines(g, series, x, y, w, h, lo, hi, color, lw = 1.2) {
    const n = series.length, sc = SC();
    g.strokeStyle = color; g.lineWidth = lw; g.beginPath();
    for (let k = 0; k < n; k++) {
      const px = x + (k / (n - 1)) * w, py = y + h - ((series[k] / sc - lo) / (hi - lo)) * h;
      if (k) g.lineTo(px, py); else g.moveTo(px, py);
    }
    g.stroke();
  }
  function renderSample(g, s, node, i, x0, y0, W, H) {
    const m = EX.meta.nodes[node], tr = arr(node, 'truth', i), pr = arr(node, 'pred', i), sc = SC();
    const diff = new Float32Array(m.dim);
    let lo = Infinity, hi = -Infinity, dmax = 1e-6;
    for (let k = 0; k < m.dim; k++) { const a = tr[k]; if (a < lo) lo = a; if (a > hi) hi = a; diff[k] = pr[k] - tr[k]; dmax = Math.max(dmax, Math.abs(diff[k])); }
    lo /= sc; hi /= sc; dmax /= sc;
    const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
    const lab = (t, x, y) => { g.fillStyle = C.ink3; g.font = '500 9.5px "JetBrains Mono", monospace'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(t, x, y); };
    const diffQ = new Int16Array(m.dim);
    for (let k = 0; k < m.dim; k++) diffQ[k] = clamp(Math.round(diff[k]), -32767, 32767);
    const errHi = Math.max(dmax, (hi - lo) * 0.25);
    const small = W < 560;
    if (m.modality === 'image' || m.modality === 'spectrogram' || m.modality === 'graph') {
      const gap = small ? 10 : 22, size = Math.min((W - 2 * gap) / 3, H - 30);
      const xs = [0, 1, 2].map((k) => x0 + (W - (3 * size + 2 * gap)) / 2 + k * (size + gap));
      const yy = y0 + 20 + Math.max(0, (H - 30 - size) / 2);
      const names = ['TRUTH', small ? 'INFERRED' : `INFERRED ← ${m.sources.join('+')}`, 'DIFFERENCE'];
      [tr, pr, diffQ].forEach((d, k) => {
        lab(names[k], xs[k], yy - 8);
        if (m.modality === 'graph') drawGraph(g, d, xs[k], yy, size, k === 2 ? -errHi : lo, k === 2 ? errHi : hi, k === 2);
        else drawHeat(g, d, m.shape[1], m.shape[0], xs[k], yy, size, lo, k === 2 ? errHi : hi, k === 2);
        g.strokeStyle = 'rgba(160,180,255,0.16)'; g.lineWidth = 1; g.strokeRect(xs[k] - 0.5, yy - 0.5, size + 1, size + 1);
      });
    } else {
      const gap = small ? 12 : 26, wA = (W - gap) * 0.66, wB = W - gap - wA, yy = y0 + 20, hh = H - 30;
      lab(small ? 'TRUTH · INFERRED (VIOLET)' : `TRUTH (WHITE LINE) · INFERRED ← ${m.sources.join('+')} (VIOLET BAND)`, x0, yy - 8);
      lab('DIFFERENCE', x0 + wA + gap, yy - 8);
      g.strokeStyle = 'rgba(160,180,255,0.12)'; g.lineWidth = 1;
      g.strokeRect(x0 - 0.5, yy - 0.5, wA + 1, hh + 1); g.strokeRect(x0 + wA + gap - 0.5, yy - 0.5, wB + 1, hh + 1);
      if (m.modality === 'timeseries') {
        const T = m.shape[0], Cn = m.shape[1], lane = hh / Cn;
        const chan = (src, c) => { const o = new Int16Array(T); for (let t = 0; t < T; t++) o[t] = src[t * Cn + c]; return o; };
        for (let c = 0; c < Cn; c++) {
          const ly = yy + c * lane + 3, lh = lane - 6;
          drawLines(g, chan(pr, c), x0 + 4, ly, wA - 8, lh, lo, hi, rgba(C.violet, 0.6), 3.2);
          drawLines(g, chan(tr, c), x0 + 4, ly, wA - 8, lh, lo, hi, 'rgba(238,241,250,0.92)', 1);
          g.strokeStyle = 'rgba(160,180,255,0.07)'; g.beginPath(); g.moveTo(x0 + wA + gap + 4, ly + lh / 2); g.lineTo(x0 + wA + gap + wB - 4, ly + lh / 2); g.stroke();
          drawLines(g, chan(diffQ, c), x0 + wA + gap + 4, ly, wB - 8, lh, -errHi, errHi, rgba(C.magenta, 0.9), 1.1);
        }
      } else {
        drawLines(g, pr, x0 + 4, yy + 6, wA - 8, hh - 12, lo, hi, rgba(C.violet, 0.55), 2.6);
        drawLines(g, tr, x0 + 4, yy + 6, wA - 8, hh - 12, lo, hi, 'rgba(238,241,250,0.9)', 0.9);
        g.strokeStyle = 'rgba(160,180,255,0.08)'; g.beginPath(); g.moveTo(x0 + wA + gap, yy + hh / 2); g.lineTo(x0 + W, yy + hh / 2); g.stroke();
        drawLines(g, diffQ, x0 + wA + gap + 4, yy + 6, wB - 8, hh - 12, -errHi, errHi, rgba(C.magenta, 0.9), 1);
      }
    }
  }
  function drawC(g, t, dt, s) {
    g.clearRect(0, 0, s.w, s.h);
    if (!EX.meta || !EX.buf) {
      g.fillStyle = C.ink4; g.font = '500 10px "JetBrains Mono", monospace'; g.textAlign = 'center';
      g.fillText(EX.failed ? 'THE EXAMPLES COULD NOT LOAD' : 'LOADING 16 TEST SAMPLES PER NODE…', s.w / 2, s.h / 2);
      return;
    }
    const x0 = s.w < 520 ? 10 : 18, y0 = 14, W = s.w - 2 * x0, H = s.h - y0 - (s.w < 520 ? 70 : 54);
    const wipe = EX.wipe;
    if (wipe < 1 && EX.prev >= 0) {
      renderSample(g, s, EX.prevNode || EX.node, EX.prev, x0, y0, W, H);
      const wx = x0 + W * easeIO(wipe);
      g.save(); g.beginPath(); g.rect(0, 0, wx, s.h); g.clip();
      g.fillStyle = '#060812'; g.fillRect(0, 0, wx, s.h);
      renderSample(g, s, EX.node, EX.i, x0, y0, W, H);
      g.restore();
      g.drawImage(sprite(C.violet), wx - 10, y0, 20, H);
      g.fillStyle = rgba(C.cyan, 0.9); g.fillRect(wx - 0.75, y0, 1.5, H + 12);
    } else renderSample(g, s, EX.node, EX.i, x0, y0, W, H);
  }
  function buildStrip() {
    if (!stripEl || !EX.meta) return;
    const m = EX.meta.nodes[EX.node], mx = Math.max(...m.perSample);
    stripEl.innerHTML = ''; // also the 16 placeholders of the partial
    stripEl.removeAttribute('aria-busy');
    m.perSample.forEach((e, i) => {
      const b = el('button', { type: 'button', 'aria-pressed': String(i === EX.i), 'aria-label': `Test sample ${i + 1}, per-sample NMSE ${f4(e)}`, style: `--e:${Math.max(6, (e / mx) * 100)}%` },
        [el('span', {}, [`#${i + 1}`]), el('b', {}, [f4(e)]), el('i', { 'aria-hidden': 'true' })]);
      b.dataset.i = i;
      stripEl.append(b);
    });
  }
  function hudC() {
    if (!EX.meta) return;
    const m = EX.meta.nodes[EX.node], t = NAMES.indexOf(EX.node);
    const set = (k, v) => { const n = cHud(k); if (n) n.textContent = v; };
    set('node', `${EX.node} · ${MOD[t]} ${m.shape.join('×')}`);
    set('i', `${EX.i + 1} / ${m.perSample.length}`);
    set('src', m.sources.join(' + '));
    set('e', f4(m.perSample[EX.i]));
    if (HL.data) {
      const e2 = HL.data.e2e[EX.node];
      set('split', f4(e2.test)); set('p50', f4(e2.p50)); set('floor', f4(e2.floor));
    }
    $$('button', stripEl).forEach((b, i) => b.setAttribute('aria-pressed', String(i === EX.i)));
  }
  function showSample(i, node = EX.node, animate = true) {
    if (!EX.meta) return;
    const changedNode = node !== EX.node;
    EX.prev = EX.i; EX.prevNode = EX.node;
    EX.node = node; EX.i = i;
    if (changedNode) buildStrip();
    hudC();
    if (animate && anim()) {
      gsap.killTweensOf(EX, 'wipe');
      EX.wipe = 0;
      tw(gsap.to(EX, { wipe: 1, duration: 0.55, ease: 'none', onUpdate: () => stC?.invalidate(), onComplete: () => { EX.prev = -1; stC?.invalidate(); } }));
    } else { EX.wipe = 1; EX.prev = -1; stC?.invalidate(); }
  }
  const segNodeEl = q('[data-xp-node]');
  const segNode = segNodeEl ? bindSeg(segNodeEl, (v) => { if (EX.lock) return; stopAuto(); showSample(0, v); }) : null;
  on(stripEl, 'click', (e) => { const b = e.target.closest('button'); if (!b) return; stopAuto(); showSample(+b.dataset.i); });
  function setCycleUi() {
    if (!cycleBtn) return;
    cycleBtn.setAttribute('aria-pressed', String(EX.auto));
    const lab = $('[data-xp-cycle-l]', cycleBtn), ic = $('.xp-play__i', cycleBtn);
    if (lab) lab.textContent = EX.auto ? 'Pause' : 'Play';
    if (ic) ic.textContent = EX.auto ? '❚❚' : '▶';
  }
  function tick() {
    clearTimeout(EX.timer);
    if (!EX.auto || !EX.visible || !EX.meta || document.hidden) return;
    EX.timer = setTimeout(() => {
      if (!EX.auto || !EX.visible) return;
      const n = EX.meta.nodes[EX.node].perSample.length;
      showSample((EX.i + 1) % n);
      tick();
    }, 2600);
  }
  function stopAuto() { EX.auto = false; clearTimeout(EX.timer); setCycleUi(); }
  on(cycleBtn, 'click', () => { EX.auto = !EX.auto; setCycleUi(); tick(); });
  on(document, 'visibilitychange', tick);
  setCycleUi();
  if (exEl) {
    stC = createStage(exEl, { canvas: $('canvas', exEl), continuous: false, draw: drawC });
    stages.push(stC);
    const vio = new IntersectionObserver((es) => { EX.visible = es[es.length - 1].isIntersecting; tick(); }, { threshold: 0.3 });
    vio.observe(exEl); ios.push(vio);
  }
  let exLoaded = false;
  async function loadExamples() {
    if (exLoaded) return; exLoaded = true;
    try {
      const [mr, br] = await Promise.all([fetch(URL_EXM), fetch(URL_EXB)]);
      if (!mr.ok || !br.ok) throw new Error('HTTP');
      const meta = await mr.json();
      const buf = new Int16Array(await br.arrayBuffer());
      if (!meta?.nodes?.D1 || !buf.length) throw new Error('bad data');
      EX.meta = meta; EX.buf = buf; EX.lut = lutBuild(meta.magma);
      buildStrip(); hudC(); stC?.invalidate(); tick();
    } catch {
      EX.failed = true; stC?.invalidate();
      stripEl?.removeAttribute('aria-busy');
      section.classList.add('xp-noexamples');
    }
  }
  const exCard = q('.xp-card--examples');
  if (exCard) once(exCard, () => { loadHeadline(); loadExamples(); }, 0, '80% 0px');

  // ====================================================================== probe for automated checks
  Object.defineProperty(section, '__experiments', {
    configurable: true,
    value: {
      open: () => S.open?.id || null,
      shown: () => X.filter((x) => x.on).length,
      filter: () => ({ mode: S.mode, key: S.key, verdict: S.verdict }),
      desk: () => S.desk,
      headline: () => ({ loaded: !!HL.data, step: HL.k, p: HL.p, hl: HL.hlT, pick: HL.hoverB }),
      examples: () => ({ loaded: !!EX.meta, node: EX.node, i: EX.i, auto: EX.auto }),
      openExp: (id) => openExp(id, { source: 'probe' }),
    },
  });

  return {
    destroy() {
      offs.forEach((f) => f()); ios.forEach((o) => o.disconnect());
      tweens.forEach((t) => t.kill?.()); timers.forEach(clearTimeout);
      clearTimeout(refreshT); clearTimeout(EX.timer); clearTimeout(dwellT);
      homingEnd = null; stopHoming(); settleOff?.();
      stages.forEach((s) => s.destroy?.());
      if (gsap) gsap.killTweensOf(HL);
      try { lb?.close(); } catch { /* closed */ }
      tip.hide();
    },
  };
}
