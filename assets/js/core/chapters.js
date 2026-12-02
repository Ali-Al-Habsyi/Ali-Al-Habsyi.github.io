// Lazy chapter modules.
//
// Every <section data-module="name"> gets assets/js/chapters/name.js imported
// when it comes within ~1 viewport of the screen. The module's default export
// is called once:   export default function init(section, ctx) { … return { destroy } }
// ctx = { gsap, ScrollTrigger, lenis, reduced, initReveals }.
// Errors are contained: a failing module marks its section and logs, the rest of
// the page keeps working.

import { $$ } from './utils.js';
import { initReveals } from './motion.js';

const loaded = new WeakMap();
let onModuleReady = null;

let refreshTimer = 0;
function scheduleRefresh() {
  // lazily created pins must be ordered by page position before refreshing
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    const ST = window.__site?.ScrollTrigger;
    if (!ST) return;
    ST.sort?.();
    ST.refresh();
  }, 120);
}

export function initChapters() {
  const sections = $$('[data-module]');
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) { io.unobserve(e.target); load(e.target); }
    }
  }, { rootMargin: '100% 0px' });
  sections.forEach((s) => io.observe(s));

  // CSS animation loops off screen are paused (.is-far, see base.css): a running loop costs a style recalc
  // every frame even when it is composited, because the page renders frames all the time (Lenis on the
  // GSAP ticker), and a loop on a paint or layout property repaints or re-lays out the page as well.
  // Watched are the sections, their blocks (the children of .wrap and the section's other children) and
  // the blocks' children, so a loop in one part of a tall chapter rests while the visitor reads another.
  // A paused loop resumes where it stopped, so no margin is needed; a group of loops that belong
  // together lives inside one block and pauses and resumes together.
  const far = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const t = e.target;
      if (!t.isConnected) { far.unobserve(t); watched.delete(t); continue; }
      // an element without a box of its own (display: contents or none) never intersects: leave it to the
      // elements around it
      t.classList.toggle('is-far', !e.isIntersecting && t.getClientRects().length > 0);
    }
  });
  const watched = new WeakSet();
  const skip = /^(SCRIPT|STYLE|TEMPLATE|DIALOG|LINK|META)$/i;
  // an <svg> that only holds definitions (symbols, gradients) has no box of its own to watch
  const defsOnly = (el) => el.tagName.toLowerCase() === 'svg' && Array.from(el.children).every((k) => /^(defs|symbol|style|lineargradient|radialgradient|filter|clippath|mask|marker|pattern)$/i.test(k.tagName));
  const watch = (el) => { if (!watched.has(el)) { watched.add(el); far.observe(el); } };
  const watchSection = (s) => {
    watch(s);
    for (const c of s.children) {
      if (skip.test(c.tagName) || defsOnly(c)) continue;
      for (const b of c.classList.contains('wrap') ? c.children : [c]) {
        if (skip.test(b.tagName) || defsOnly(b)) continue;
        watch(b);
        for (const k of b.children) if (!skip.test(k.tagName) && !defsOnly(k)) watch(k);
      }
    }
  };
  $$('main > section').forEach(watchSection);
  // chapter modules build parts of their blocks: watch those once the module has started
  onModuleReady = (s) => { if (s.matches('main > section, main > .pin-spacer > section')) watchSection(s); };

  // Load every remaining module in page order during idle time, so pinned chapters create their
  // pin-spacers early and menu / palette / hash jumps land where they should.
  const idle = window.requestIdleCallback || ((cb) => setTimeout(() => cb({ timeRemaining: () => 8 }), 60));
  const queue = sections.slice();
  const pump = () => {
    const next = queue.shift();
    if (!next) { window.__site && (window.__site.chaptersReady = true); return; }
    load(next).finally(() => idle(pump, { timeout: 600 }));
  };
  setTimeout(() => idle(pump, { timeout: 800 }), 900);
  const all = () => Promise.all(sections.map(load));
  if (window.__site) window.__site.loadAllChapters = all;
  return { loadAll: all };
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
