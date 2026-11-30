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

  // CSS animation loops of sections far from the viewport are paused (.is-far, see base.css)
  const far = new IntersectionObserver((entries) => {
    for (const e of entries) e.target.classList.toggle('is-far', !e.isIntersecting);
  }, { rootMargin: '60% 0px' });
  $$('main > section').forEach((s) => far.observe(s));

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
