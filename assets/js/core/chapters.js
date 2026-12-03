// Lazy chapter modules.
//
// Every <section data-module="name"> gets assets/js/chapters/name.js imported
// when it comes within ~1 viewport of the screen. The module's default export
// is called once:   export default function init(section, ctx) { … return { destroy } }
// ctx = { gsap, ScrollTrigger, lenis, reduced, initReveals }.
// Errors are contained: a failing module marks its section and logs, the rest of
// the page keeps working.

import { $$ } from './utils.js';
import { initReveals, sortedRefresh, followBy, placePage, pauseAnchoring, jumpBusy, settleHolds } from './motion.js';
import { sinceScroll } from './onscreen.js';

const loaded = new WeakMap();
let onModuleReady = null;

let refreshTimer = 0, refreshAsked = 0;
function scheduleRefresh() {
  // lazily created pins must be ordered by page position before refreshing; skipped when a sorted refresh
  // has run since the request (a menu or palette jump refreshes before it moves)
  refreshAsked = performance.now();
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refreshNow, 120);
}
// A refresh puts the scroll position back where it found it, which cuts a native smooth scroll short (a key, the
// scrollbar, a touch fling on a phone): while the visitor's own native scroll is under way it waits. (Lenis's
// animations set the position every frame and the core's holds move it instantly: neither needs a wait.)
let lastInput = -1e9, pointerDown = false;
const input = () => { lastInput = performance.now(); };
['keydown', 'touchstart', 'touchmove', 'wheel'].forEach((ev) => addEventListener(ev, input, { capture: true, passive: true }));
addEventListener('pointerdown', () => { input(); pointerDown = true; }, { capture: true, passive: true });
['pointerup', 'pointercancel'].forEach((ev) => addEventListener(ev, () => { input(); pointerDown = false; }, { capture: true, passive: true }));
const scrollingNatively = () => sinceScroll() < 200 && (pointerDown || performance.now() - lastInput < 3000) && !window.__site?.lenis?.animate?.isRunning;
function refreshNow() {
  if ((window.__site?.refreshedAt || 0) >= refreshAsked) return;
  if (scrollingNatively()) { refreshTimer = setTimeout(refreshNow, 150); return; }
  sortedRefresh();
}

// What the visitor sees stays where it is while chapters start above it, and through every ScrollTrigger refresh
// until 4 s after the last one has started (theirs and the core's): the block at the middle of the screen is
// measured before, and the page follows it if it moved (core/motion.js followBy), before the frame is painted.
// That block is the innermost one there (blockAt, below: a chapter that starts around the reader, or grows above
// them inside the same section, keeps what they look at), or the box around it that no transform moves (a reveal
// under way moves its element by itself); in a pinned scene, or when that block is gone after the start, the block
// of #main at the middle (a section, or the pin-spacer around a pinned one). The browser's own scroll anchoring
// would do this, but the transforms and pins on this page often suppress it. Not while a jump is guided or held, or
// chapter 15 moves to a page: those keep their own target in place. After a resize keepViewOnResize (below) keeps
// the reader's place instead.
let readyAt = 0;
function keepViewInRefreshes() {
  const ST = window.__site?.ScrollTrigger;
  if (!ST?.addEventListener) return;
  let follow = null;
  ST.addEventListener('refreshInit', () => { follow = !readyAt || performance.now() - readyAt < 4000 ? keepView() : null; });
  ST.addEventListener('refresh', () => { const f = follow; follow = null; f?.(); });
}
const moves = (n) => { const cs = getComputedStyle(n); return (cs.transform !== 'none' && cs.transform !== 'matrix(1, 0, 0, 1, 0, 0)') || (cs.translate && cs.translate !== 'none'); };
// el, or the innermost box around it (inside sec) that no transform moves
function steady(el, sec) {
  let pick = el;
  for (let n = el; n && n !== sec; n = n.parentElement) if (moves(n)) pick = n.parentElement;
  return pick;
}
function keepView() {
  const main = document.getElementById('main');
  if (!main || jumpBusy()) return () => {};
  if (resizeKept()) return () => followResize?.(false);
  const mid = innerHeight / 2;
  let sec = null;
  for (const c of main.children) { const r = c.getBoundingClientRect(); if (r.top <= mid && r.bottom > mid) { sec = c; break; } }
  if (!sec) return () => {};
  const { el, sc } = blockAt(innerWidth / 2, mid);
  const inner = sc || el; // inside a box that scrolls by itself, that box (its own scrolling moves what it shows)
  const block = inner && inner !== sec && sec.contains(inner) ? steady(inner, sec) : null;
  const at = block?.getBoundingClientRect().top, secAt = sec.getBoundingClientRect().top;
  return () => {
    if (jumpBusy()) return;
    let d;
    if (block && block !== sec && block.isConnected && steady(block, sec) === block) d = block.getBoundingClientRect().top - at;
    else if (sec.isConnected) d = sec.getBoundingClientRect().top - secAt;
    else return;
    if (Math.abs(d) >= 1) followBy(d);
  };
}

// The block that shows at (x, y), in #main or the footer: the innermost box there that is not inline (or display:
// contents), and the outermost box around it that scrolls by itself (sc); fixed: the fixed element it is part of
// (a pinned scene, the bar). A sticky element moves with its box, so what holds it counts. A block taller than the
// screen at that point (the point falls in the gap between a grid's columns) tells little about what the reader
// looks at: the first of its children across that line (where that row starts) stands for it, and so on down.
const scrolls = (n, cs) => /auto|scroll/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1;
function blockAt(x, y) {
  const body = document.body;
  const hit = document.elementFromPoint(x, y);
  if (!hit || hit === body || !body.contains(hit)) return {};
  let el = null, sc = null;
  for (let n = hit; n && n !== body; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.position === 'fixed') return { fixed: n };
    if (cs.position === 'sticky') { el = null; sc = null; continue; } // it moves with its box: what holds it
    if (!el && !/^(inline|contents)/.test(cs.display) && n.getBoundingClientRect().height > 0) el = n;
    if (el && el !== n && scrolls(n, cs)) sc = n;
  }
  while (el && el.getBoundingClientRect().height > innerHeight) {
    const across = Array.prototype.find.call(el.children, (k) => {
      const cs = getComputedStyle(k);
      if (cs.position === 'fixed' || cs.position === 'sticky' || /^(inline|contents|none)/.test(cs.display)) return false;
      const r = k.getBoundingClientRect();
      return r.top <= y && r.bottom > y;
    });
    if (!across) break;
    if (!sc && scrolls(el, getComputedStyle(el))) sc = el;
    el = across;
  }
  return { el, sc };
}

// The view is kept through window resizes and orientation changes. A resize reflows the page, and 0.2 s later
// ScrollTrigger measures its pins again and puts the scroll position back in pixels: whatever changed size above
// the reader (text that wraps anew, pins as long as the screen is high) moves what they were reading, by
// thousands of pixels on a phone that turns. So whenever the page comes to rest the core notes the reader's
// place (place()):
//  · in a pinned scene (the middle of the screen falls in the pinned element): that pin and its progress;
//  · elsewhere the block at the middle of the screen (blockAt: the innermost one there that is not fixed or
//    sticky, in #main or the footer; for a block taller than the screen, the first of its children across the
//    middle line) and the share of it above the middle; inside a box that scrolls by itself (chapter 15's
//    notebook pages on wide screens), that box's share too. With none there, the first such block below the bar
//    and its distance from the bar;
//  · at the very top or the very end of the page: that.
// A resize keeps the note as it is (a phone turned and turned back comes back to the same place). An element is put
// back at once, in the resize event (the layout is current there); then every ScrollTrigger refresh, and every
// change of #main's height (a chapter laying itself out again for the new screen, a pin rebuilt by gsap.matchMedia
// seconds later), and within 1.5 s of the resize or of a late change that moved the place every change of #main's
// content made in a task, puts that place back before the frame is painted: the element's share at the new middle
// (or the same distance below the bar; a box that still scrolls by itself is put back at its share and scrolled so
// that the element is at the middle again), the pin at the same progress of its new length (once the refresh has
// measured it). The note stands until the visitor's first input (wheel, touch, a key, a pointer) or a jump, or until
// anything else moves the page more than 1.5 s after the last resize or late change (until then the movements are
// the resize's own: ScrollTrigger putting its pixels back, the browser's clamp). The browser's own scroll anchoring
// is paused meanwhile. It does nothing while a jump is guided or held, chapter 15 moves to a page or Lenis animates
// a scroll (theirs). A scroll in progress leaves no note: the next one is taken when the page rests (0.25 s after
// the last scroll, and again 1.2 s later, when reveals that were under way have settled).
let kept = false, followResize = null;
const resizeKept = () => kept;
function keepViewOnResize() {
  const site = window.__site || {};
  const ST = site.ScrollTrigger, main = document.getElementById('main'), root = document.documentElement;
  if (!ST?.addEventListener || !main) return;
  const navH = () => parseFloat(getComputedStyle(root).getPropertyValue('--nav-h')) || 0;
  let note = null, noteAt = 0, noteT = 0, endT = 0, ownY = NaN, resizedAt = 0, refreshedAt = 0, resume = null, until = 0;

  const scrollerOf = (el) => {
    let sc = null;
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) if (scrolls(n, getComputedStyle(n))) sc = n;
    return sc;
  };
  function place() {
    const y = window.scrollY;
    if (y < 1) return { top: true };
    if (y >= root.scrollHeight - innerHeight - 1) return { end: true };
    const mid = innerHeight / 2;
    let pin = null;
    for (const fx of [0.5, 0.3, 0.7, 0.15, 0.85]) {
      const { el, sc, fixed } = blockAt(innerWidth * fx, mid);
      if (el) {
        const r = el.getBoundingClientRect(), rs = sc?.getBoundingClientRect();
        return { el, f: (mid - r.top) / Math.max(1, r.height), sc, fs: rs ? (mid - rs.top) / Math.max(1, rs.height) : 0 };
      }
      if (fixed && !pin) pin = ST.getAll().find((t) => t.pin && t.isActive && t.pin.contains(fixed)) || null;
    }
    if (pin) {
      const sp = pin.pin.parentElement, r = sp.getBoundingClientRect(); // the spacer, in the flow
      return { pin: pin.pin, p: pin.progress, f: (mid - r.top) / Math.max(1, r.height) };
    }
    const bar = navH();
    for (let yy = bar + 8; yy < innerHeight; yy += 24) {
      const { el, sc } = blockAt(innerWidth / 2, yy);
      const a = sc || el; // below the bar, the box that scrolls by itself stands for what it shows
      if (a) { const t = a.getBoundingClientRect().top; if (t >= bar - 1) return { el: a, off: t - bar }; }
    }
    return null;
  }
  const shown = (el) => el.isConnected && el.getClientRects().length > 0; // laid out (not display: none)
  function restore() {
    if (!note || jumpBusy() || site.lenis?.animate?.isRunning) return;
    let y = null;
    if (note.top) y = 0;
    else if (note.end) y = Infinity;
    else if (note.pin) {
      const t = note.pin.isConnected && ST.getAll().find((x) => x.pin === note.pin && x.end > x.start);
      if (t) y = t.start + note.p * (t.end - t.start);
      else if (shown(note.pin)) { const r = note.pin.getBoundingClientRect(); y = window.scrollY + r.top - (innerHeight / 2 - note.f * r.height); }
    } else if (shown(note.el)) {
      const sc = note.off == null && scrollerOf(note.el);
      if (sc && sc === note.sc) {
        // the box that scrolls by itself at its share, then the element at the middle inside it
        const rs = sc.getBoundingClientRect();
        placePage(window.scrollY + rs.top - (innerHeight / 2 - note.fs * rs.height));
        const r = note.el.getBoundingClientRect();
        sc.scrollTop += r.top + note.f * r.height - innerHeight / 2;
        ownY = window.scrollY;
        return;
      }
      if (sc) { const r = note.el.getBoundingClientRect(), rs = sc.getBoundingClientRect(); sc.scrollTop += r.top + note.f * r.height - (rs.top + rs.height / 2); }
      const r = note.el.getBoundingClientRect();
      y = window.scrollY + r.top - (note.off != null ? navH() + note.off : innerHeight / 2 - note.f * r.height);
    }
    if (y === null) return;
    placePage(y);
    ownY = window.scrollY;
  }
  const settling = () => performance.now() < until; // within 1.5 s of the last resize or late change
  // meanwhile a change of #main's content made in a task (a chapter laying itself out again after a debounce) is
  // followed at the end of that task, not only before the next frame
  const mo = new MutationObserver(() => followResize(false));
  let watching = false;
  const unwatch = () => { if (watching) { mo.disconnect(); watching = false; } };
  const letGo = () => { kept = false; until = 0; clearTimeout(endT); unwatch(); resume?.(); resume = null; };
  // 1.5 s after the last resize or late change: if the page is not where the core put it (a jump's hold placed it
  // meanwhile), the place it shows now is the reader's; otherwise the note stands
  const end = () => {
    if (!kept) return;
    if (settling()) { endT = setTimeout(end, until - performance.now() + 20); return; }
    unwatch();
    if (!(Math.abs(window.scrollY - ownY) < 1)) { letGo(); note = null; later(); }
  };
  const keep = () => {
    kept = true;
    until = Math.max(until, performance.now() + 1500);
    resume ||= pauseAnchoring();
    if (!watching) { watching = true; mo.observe(main, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open', 'src', 'width', 'height'] }); }
    clearTimeout(endT); endT = setTimeout(end, until - performance.now() + 20);
  };
  // the reader's place is put back (an element at once, a pin once a refresh has measured it); a refresh, or a
  // late change that moved it, starts the 1.5 s again
  followResize = (always = true) => {
    if (!kept || !note || !(refreshedAt > resizedAt || !note.pin)) return;
    const y = window.scrollY;
    restore();
    if (always || Math.abs(window.scrollY - y) >= 1) keep();
  };
  function rest() {
    noteT = 0;
    if (kept) return; // the note stands as it was taken before the resize
    if (ST.isRefreshing || site.lenis?.animate?.isRunning || sinceScroll() < 200) { noteT = setTimeout(rest, 250); return; }
    note = place(); noteAt = performance.now(); ownY = NaN;
    // once more when reveals that were under way have settled (not after a resize: the note is kept as it was)
    noteT = setTimeout(() => { noteT = 0; if (note && resizedAt < noteAt && !kept && sinceScroll() > 1000) { note = place(); noteAt = performance.now(); } }, 1200);
  }
  const later = () => { clearTimeout(noteT); noteT = setTimeout(rest, 250); };

  addEventListener('scroll', () => {
    if (ST.isRefreshing || Math.abs(window.scrollY - ownY) < 1) return;
    if (kept) { if (settling()) return; letGo(); } // the resize's own movements; later, someone else's
    note = null; later();
  }, { passive: true });
  addEventListener('resize', () => {
    resizedAt = performance.now();
    if (!note) return;
    keep();
    if (!note.pin) restore();
  });
  ST.addEventListener('refresh', () => {
    refreshedAt = performance.now();
    // other refreshes: the note is taken again, unless it came through a resize (the reader has not moved since)
    if (kept) followResize(); else if (!noteT && resizedAt < noteAt) later();
  });
  // content that changes height meanwhile (chapters laying themselves out again for the new screen, a pin rebuilt)
  new ResizeObserver(() => followResize(false)).observe(main);
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => addEventListener(ev, () => { if (kept) letGo(); }, { capture: true, passive: true }));
  addEventListener('creation:jump', () => { letGo(); note = null; later(); });
  later();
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
  keepViewInRefreshes();
  keepViewOnResize();

  // Load every remaining module in page order during idle time, so pinned chapters create their
  // pin-spacers early and menu / palette / hash jumps land where they should.
  const idle = window.requestIdleCallback || ((cb) => setTimeout(() => cb({ timeRemaining: () => 8 }), 60));
  const queue = sections.slice();
  const ready = () => { if (window.__site) window.__site.chaptersReady = true; readyAt = performance.now(); };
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
  if (window.__site) Object.assign(window.__site, { loadAllChapters: all, holdChapterStarts: holdStarts, startChapter: startNow });
  return { loadAll: all };
}

// A chapter's start (its module's init) is one long task. While a guided jump flies (core/motion.js), new starts
// wait: the flight gets every frame, and nothing it flies past changes size under it, so it lands where it aimed;
// what the chapters then add above the target is followed by the hold that keeps the target in place. The starts
// that waited go on once the last hold is released (at the latest after 8 s), in page order, one per task.
let startHolds = 0;
const waitingStarts = [];
function holdStarts() {
  startHolds++;
  let done = false;
  const release = () => { if (done) return; done = true; clearTimeout(cap); if (--startHolds === 0) releaseStarts(); };
  const cap = setTimeout(release, 8000);
  return release;
}
function releaseStarts() {
  waitingStarts.sort((a, b) => (a.section.compareDocumentPosition(b.section) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  const next = () => {
    if (startHolds || !waitingStarts.length) return;
    waitingStarts.shift().go();
    if (waitingStarts.length) nextTask().then(next);
  };
  next();
}
const urgent = new WeakSet();
const startAllowed = (section) => (startHolds && !urgent.has(section) ? new Promise((go) => waitingStarts.push({ section, go })) : null);
// window.__site.startChapter(section): start this one now, out of page order and past any hold (chapter 15 for a
// result card: the sorted refreshes that follow put its triggers in order). Resolves when it has started.
function startNow(section) {
  urgent.add(section);
  const i = waitingStarts.findIndex((w) => w.section === section);
  if (i >= 0) waitingStarts.splice(i, 1)[0].go();
  return load(section);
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
      const wait = startAllowed(section); // a guided jump is flying (holdStarts)
      if (wait) await wait;
      const site = window.__site || {};
      const follow = keepView();
      const api = (await mod.default(section, { ...site, initReveals })) || {};
      follow();
      settleHolds();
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
