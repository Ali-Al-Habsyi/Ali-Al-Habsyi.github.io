// Lazy chapter modules.
//
// Every <section data-module="name"> gets assets/js/chapters/name.js imported
// when it comes within ~1 viewport of the screen. The module's default export
// is called once:   export default function init(section, ctx) { … return { destroy } }
// ctx = { gsap, ScrollTrigger, lenis, reduced, initReveals }.
// Errors are contained: a failing module marks its section and logs, the rest of
// the page keeps working.

import { $$ } from './utils.js';
import { initReveals, sortedRefresh } from './motion.js';

const loaded = new WeakMap();
let onModuleReady = null;

let refreshTimer = 0, refreshAsked = 0;
function scheduleRefresh() {
  // lazily created pins must be ordered by page position before refreshing; skipped when a sorted refresh
  // has run since the request (a menu or palette jump refreshes before it moves)
  refreshAsked = performance.now();
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => { if ((window.__site?.refreshedAt || 0) < refreshAsked) sortedRefresh(); }, 120);
}

export function initChapters() {
  const sections = $$('[data-module]');
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) { io.unobserve(e.target); load(e.target); }
    }
  }, { rootMargin: '100% 0px' });
  sections.forEach((s) => io.observe(s));

  pauseFarLoops();
  refreshOnGrowth();

  // Load every remaining module in page order during idle time, so pinned chapters create their
  // pin-spacers early and menu / palette / hash jumps land where they should.
  const idle = window.requestIdleCallback || ((cb) => setTimeout(() => cb({ timeRemaining: () => 8 }), 60));
  const queue = sections.slice();
  const ready = () => { if (window.__site) window.__site.chaptersReady = true; };
  const pump = () => {
    const next = queue.shift();
    if (!next) { ready(); return; }
    load(next).finally(() => idle(pump, { timeout: 600 }));
  };
  setTimeout(() => idle(pump, { timeout: 800 }), 900);
  // Every module at once (a jump down the page, a deep link): all are fetched together, then started one by one
  // in page order with a task in between, so a jump that is already flying keeps getting frames and the pins
  // are created in page order.
  let allP = null;
  const all = () => (allP ||= (async () => {
    sections.forEach((s) => { if (!loaded.has(s)) import(`../chapters/${s.dataset.module}.js`).catch(() => {}); });
    const out = [];
    for (const s of sections) {
      const fresh = !loaded.has(s);
      out.push(await load(s));
      if (fresh) await nextTask();
    }
    ready();
    return out;
  })());
  if (window.__site) window.__site.loadAllChapters = all;
  return { loadAll: all };
}

// a new task (not throttled in a background tab, unlike timers): the browser can paint a frame in between
const nextTask = () => new Promise((resolve) => {
  const ch = new MessageChannel();
  ch.port1.onmessage = () => { ch.port1.close(); resolve(); };
  ch.port2.postMessage(0);
});

// CSS animation loops off screen are paused (.is-far, see base.css): a running loop costs a style recalc in
// every frame the page renders, and a loop on a paint or layout property (any loop inside an SVG) makes the
// page render frames. Watched are the sections, and those of their blocks (the children of .wrap and the
// section's other children) and of the blocks' children that hold a loop, so a loop in one part of a tall
// chapter rests while the visitor reads another; blocks without a loop are not watched, which keeps the
// observer's work per scrolled frame small. A paused loop resumes where it stopped, so no margin is needed.
function pauseFarLoops() {
  const watched = new WeakSet();
  let farther = false;
  const far = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const t = e.target;
      if (!t.isConnected) { far.unobserve(t); watched.delete(t); continue; }
      // an element without a box of its own (display: contents or none) never intersects: leave it to the
      // elements around it
      const isFar = !e.isIntersecting && t.getClientRects().length > 0;
      if (isFar && !t.classList.contains('is-far')) farther = true;
      t.classList.toggle('is-far', isFar);
    }
    if (farther) { farther = false; finishFinite(); }
  });
  const skip = /^(SCRIPT|STYLE|TEMPLATE|DIALOG|LINK|META)$/i;
  // an <svg> that only holds definitions (symbols, gradients) has no box of its own to watch
  const defsOnly = (el) => el.tagName.toLowerCase() === 'svg' && Array.from(el.children).every((k) => /^(defs|symbol|style|lineargradient|radialgradient|filter|clippath|mask|marker|pattern)$/i.test(k.tagName));
  const watch = (el) => { if (!watched.has(el)) { watched.add(el); far.observe(el); } };
  // the elements of a section that hold an infinite CSS animation (and those elements' ancestors)
  const looping = (s) => {
    const set = new Set();
    for (const a of s.getAnimations({ subtree: true })) {
      if (!(a instanceof CSSAnimation) || a.effect?.getTiming().iterations !== Infinity) continue;
      for (let n = a.effect.target; n && n !== s; n = n.parentElement) set.add(n);
    }
    return set;
  };
  const watchSection = (s) => {
    watch(s);
    const loops = looping(s);
    for (const c of s.children) {
      if (skip.test(c.tagName) || defsOnly(c)) continue;
      for (const b of c.classList.contains('wrap') ? c.children : [c]) {
        if (skip.test(b.tagName) || defsOnly(b) || !loops.has(b)) continue;
        watch(b);
        for (const k of b.children) if (loops.has(k) && !skip.test(k.tagName) && !defsOnly(k)) watch(k);
      }
    }
  };
  $$('main > section').forEach(watchSection);
  // chapter modules build parts of their blocks: watch those once the module has started
  onModuleReady = (s) => { if (s.matches('main > section, main > .pin-spacer > section')) watchSection(s); };

  // .is-far is for loops. A one-shot animation it caught would stay paused off screen for good, and some
  // paused animations cost a full repaint of the page in every frame it renders (Chromium does so for a
  // paused animation of the background shorthand): one-shot animations run to their end instead, as they
  // would off screen, both those under an element that moves away and those that start under one.
  const finite = (a) => a instanceof CSSAnimation && a.playState !== 'finished' && Number.isFinite(a.effect?.getTiming().iterations);
  const finish = (a) => { try { a.finish(); } catch { /* not finishable (zero playback rate) */ } };
  const finishFinite = () => {
    for (const a of document.getAnimations()) if (finite(a) && a.effect.target?.closest('.is-far')) finish(a);
  };
  document.addEventListener('animationstart', (e) => {
    const t = e.target;
    if (!t.closest?.('.is-far')) return;
    for (const a of t.getAnimations({ subtree: true })) if (a.effect?.target === t && a.animationName === e.animationName && finite(a)) finish(a);
  }, true);
}

// Chapters keep growing after the last refresh (fonts, images, data, modules building their parts), which
// leaves the scroll triggers below them where the content used to be. When #main changes height, a sorted
// refresh runs once the page has been still for a moment: never while it scrolls, a jump runs, the menu or
// a lightbox holds the page, or a refresh is under way, since a refresh mid-scroll can move the page.
// window.__site.refreshWhenStill() asks for the same still-gated refresh for other reasons (triggers measured
// inside an element that still carried its reveal offset: core/motion.js).
function refreshOnGrowth() {
  const main = document.getElementById('main');
  const site = window.__site || {};
  const ST = site.ScrollTrigger;
  if (!main || !ST || !window.ResizeObserver) return;
  let measured = main.offsetHeight, timer = 0, lastScroll = 0, asked = false;
  ST.addEventListener('refresh', () => { measured = main.offsetHeight; asked = false; });
  addEventListener('scroll', () => { lastScroll = performance.now(); }, { passive: true });
  const still = () => {
    const l = site.lenis;
    // a running Lenis animation or a held page (menu, lightbox) is not still; native scrolling shows in lastScroll.
    // (Lenis's isScrolling is no guide: a scroll event without movement leaves it at 'native' for good)
    return !ST.isRefreshing && !document.hidden && performance.now() - lastScroll > 400 && !(l && (l.animate?.isRunning || l.isStopped));
  };
  const attempt = () => {
    timer = 0;
    if (Math.abs(main.offsetHeight - measured) < 2 && !asked) return; // refreshed meanwhile (a chapter's own refresh)
    if (!still()) { timer = setTimeout(attempt, 300); return; }
    sortedRefresh();
  };
  new ResizeObserver(() => {
    if (Math.abs(main.offsetHeight - measured) < 2) return;
    clearTimeout(timer);
    timer = setTimeout(attempt, 700);
  }).observe(main);
  site.refreshWhenStill = () => { asked = true; if (!timer) timer = setTimeout(attempt, 700); };
}

async function load(section) {
  if (loaded.has(section)) return loaded.get(section);
  const name = section.dataset.module;
  const p = (async () => {
    try {
      const mod = await import(`../chapters/${name}.js`);
      const site = window.__site || {};
      const api = (await mod.default(section, { ...site, initReveals })) || {};
      section.classList.add('module-ready');
      onModuleReady?.(section);
      scheduleRefresh();
      return api;
    } catch (err) {
      console.error(`[creation] chapter module "${name}" failed`, err);
      section.classList.add('module-failed');
      return null;
    }
  })();
  loaded.set(section, p);
  return p;
}
