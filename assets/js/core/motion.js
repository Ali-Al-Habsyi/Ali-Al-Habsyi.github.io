// Global motion system: Lenis smooth scrolling synced with GSAP ScrollTrigger,
// split-text reveals, scramble kickers, counters, parallax, marquees,
// magnetic elements and panel spotlights.
//
// Declarative hooks (all optional, all respect prefers-reduced-motion):
//   data-split="lines|words|chars"   masked staggered text reveal on enter
//   data-reveal="up|fade|scale|left|right|clip"  element reveal on enter (data-delay="0.1")
//   data-stagger                       children of this element reveal one after another
//   data-scramble                      text scrambles into place on enter
//   data-count="18152" [data-decimals="2" data-prefix="" data-suffix=""]  counter
//   data-parallax="0.15"               scrubbed vertical drift
//   data-magnetic[="0.35"]             element is pulled towards the cursor
//   .marquee > .marquee__track         infinite, scroll-velocity-reactive marquee
// The five reveals ("on enter") start when their element is on screen and the page is not flying past it
// (see armReveal); jumps go through scrollToTarget (see guideJump).

import { prefersReducedMotion, isTouch, $$, countTo, motionPaused, onMotionChange } from './utils.js';
import { onceOnScreen, sinceScroll } from './onscreen.js';

const { gsap, ScrollTrigger, SplitText, ScrambleTextPlugin, CustomEase, Observer, ScrollToPlugin } = window;

export function initMotion() {
  const reduced = prefersReducedMotion();
  const optional = ['Flip', 'DrawSVGPlugin', 'MotionPathPlugin'].map((k) => window[k]).filter(Boolean);
  gsap.registerPlugin(ScrollTrigger, SplitText, ScrambleTextPlugin, CustomEase, Observer, ScrollToPlugin, ...optional);
  CustomEase.create('creation', '0.16, 1, 0.3, 1');
  CustomEase.create('creationInOut', '0.77, 0, 0.175, 1');
  gsap.defaults({ ease: 'creation', duration: 1 });
  // the ticker goes to sleep half a second after the last tween ends (GSAP waits 120 frames by default)
  gsap.config({ autoSleep: 30 });

  let lenis = null;
  if (!reduced && window.Lenis) {
    lenis = new window.Lenis({ lerp: 0.09, smoothWheel: true, wheelMultiplier: 0.95, touchMultiplier: 1.4 });
    keepElementJumps(lenis);
    lenis.on('scroll', ScrollTrigger.update);
    driveLenis(lenis);
    gsap.ticker.lagSmoothing(0);
    document.documentElement.classList.add('lenis');
  }
  // Gecko keeps the loop: GSAP added it because Firefox repainted pinned content unevenly without one
  if (!/\bFirefox\//.test(navigator.userAgent)) stopIdleLoop();
  const site = (window.__site = window.__site || {});
  Object.assign(site, { gsap, ScrollTrigger, lenis, reduced });

  // in-page anchors go through Lenis
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href');
    if (id.length < 2) return;
    // result cards (data-exp="E07") and links to #xp-E07 open that experiment in the #experiments chapter;
    // the address then names the experiment, so a shared link opens it again (app.js)
    const exp = a.dataset.exp || experimentFromHash(id);
    if (exp && document.getElementById('experiments')) {
      e.preventDefault();
      openExperiment(exp, { focus: true });
      history.replaceState(null, '', `#xp-${exp}`);
      return;
    }
    let target = null;
    try { target = document.querySelector(id); } catch { target = null; }
    if (!target) return;
    e.preventDefault();
    scrollToTarget(target);
    history.replaceState(null, '', id);
    focusTarget(target);
  });

  return { lenis, reduced };
}

// The root's scroll-padding-top (base.css) keeps focused elements clear of the fixed bar when the browser scrolls
// them into view. Lenis subtracts it from every element jump too (scrollTo(element): Lenis 1.3), which would move
// the chapters' own jumps (offsets like -90 that already allow for the bar) about 80 px lower: an element target
// is turned into its place here, less its own scroll-margin only, as before the padding.
function keepElementJumps(lenis) {
  const scrollTo = lenis.scrollTo.bind(lenis);
  lenis.scrollTo = (target, opts) => {
    let node = target instanceof Element ? target : null;
    if (typeof target === 'string' && !/^(top|left|start|bottom|right|end)$/.test(target)) {
      try { node = document.querySelector(target); } catch { node = null; }
    }
    if (node) target = node.getBoundingClientRect().top + lenis.animatedScroll - (parseFloat(getComputedStyle(node).scrollMarginTop) || 0);
    return scrollTo(target, opts);
  };
}

// As after a native jump, the next Tab continues from the target (the skip link, the menu, the rail, the hero's
// buttons, the palette, J / K, result cards): focus moves there, without scrolling, and without a ring around a
// whole chapter (base.css). A target that is focusable anyway keeps its ring (data-jump-focus="own").
export function focusTarget(el) {
  if (!el?.isConnected) return;
  const own = el.matches('a[href], button, input, select, textarea, [tabindex], [contenteditable]');
  if (!own) el.setAttribute('tabindex', '-1');
  el.setAttribute('data-jump-focus', own ? 'own' : '');
  // focusable only for this visit: a later click inside it must not move the focus there
  el.addEventListener('blur', () => { if (!own) el.removeAttribute('tabindex'); el.removeAttribute('data-jump-focus'); }, { once: true });
  try { el.focus({ preventScroll: true }); } catch { /* not focusable */ }
}

// Lenis runs on GSAP's ticker only while it animates a scroll (a wheel gesture or a smooth jump): every such
// animation starts in animate.fromTo, and the frame that completes it hands the ticker back. At rest the
// ticker then has nothing to run and GSAP lets it sleep (autoSleep), so a page at rest renders no frames.
function driveLenis(lenis) {
  let driving = false;
  const tick = (time) => {
    lenis.raf(time * 1000);
    if (!lenis.animate.isRunning) { gsap.ticker.remove(tick); driving = false; }
  };
  const fromTo = lenis.animate.fromTo.bind(lenis.animate);
  lenis.animate.fromTo = (...args) => {
    fromTo(...args);
    if (driving) return;
    driving = true;
    lenis.time = 0; // the ticker may have slept: the first frame must not advance the scroll by the whole pause
    gsap.ticker.add(tick);
  };
}

// ScrollTrigger keeps an empty requestAnimationFrame loop alive for the life of the page (its "_rafBugFix": "in
// some browsers (like Firefox), screen repaints weren't consistent unless we had SOMETHING queued up"), which
// alone makes the browser render 60 frames a second on a page at rest. Outside Firefox its next request is
// dropped (then requestAnimationFrame is itself again); ScrollTrigger itself updates from scroll events and
// Lenis, as before.
function stopIdleLoop() {
  const raf = window.requestAnimationFrame;
  const patched = function (cb) {
    if (cb?.name === '_rafBugFix') { if (window.requestAnimationFrame === patched) window.requestAnimationFrame = raf; return 0; }
    return raf.call(window, cb);
  };
  window.requestAnimationFrame = patched;
}

/** "E07" from "#xp-E07", "#E07", "#xp-e07b" …; null otherwise. */
export function experimentFromHash(hash) {
  const m = /^#(?:xp-)?e(\d{2})(b?)$/i.exec(hash || '');
  return m ? `E${m[1]}${m[2].toLowerCase()}` : null;
}

// Open one experiment of chapter 15 (result cards, the palette, #xp-E07 links). Once chapter 15 exists, the
// cancelable window event "creation:experiment" goes out: the experiments chapter opens that page and, if it
// handles the event (preventDefault), moves the page there itself in one movement; otherwise the plain jump to
// #experiments runs. window.__site.pendingExperiment covers a chapter that starts after the event.
// Only chapter 15 has to exist for this: it starts at once if it has not yet (out of page order), and the
// chapters that have not started wait until its movement is over, so they neither cost it frames nor move the
// page under it (then they start in page order, and the view is kept: core/chapters.js keepView).
// jump (a deep link): the page shows the chapter at once and holds it there meanwhile, so the chapter's own
// movement to the page is short. A jump asked for while this one waits wins: this one then moves nothing. So
// does the visitor: a wheel, a touch, a key or a click while chapter 15 starts leaves the page theirs (it still
// opens the experiment from pendingExperiment if it starts later, without moving the page).
// Resolves to true when the chapter handled it.
// focus: the experiment's heading takes the focus once the chapter has opened it (a result card, the palette).
export function openExperiment(id, { jump = false, focus = false } = {}) {
  const site = window.__site || {};
  const chapter = document.getElementById('experiments');
  site.pendingExperiment = id;
  if (jump && chapter) scrollToTarget(chapter, { immediate: true, hold: 15000 });
  else cancelJump();
  const req = jumpSerial;
  const release = site.chaptersReady ? null : site.holdChapterStarts?.() || null;
  const ready = chapter && site.startChapter ? Promise.resolve(site.startChapter(chapter)).catch(() => {}) : chaptersSettled();
  let taken = false;
  const take = () => { taken = true; };
  if (ready) TAKEOVER.forEach((ev) => addEventListener(ev, take, capture));
  return (ready || Promise.resolve()).then(() => new Promise((resolve) => requestAnimationFrame(() => {
    TAKEOVER.forEach((ev) => removeEventListener(ev, take, capture));
    if (req !== jumpSerial || taken) { if (site.pendingExperiment === id) site.pendingExperiment = null; release?.(); resolve(false); return; }
    const ev = new CustomEvent('creation:experiment', { detail: { id }, cancelable: true });
    const handled = !window.dispatchEvent(ev);
    if (handled) { cancelJump(); startHoming(); afterHoming(release); } // the chapter moves the page itself now
    else { release?.(); if (chapter && !jump) scrollToTarget(chapter); }
    if (focus) {
      const head = document.getElementById(`xp-${id}-t`) || document.getElementById(`xp-${id}`);
      focusTarget(head && !head.closest('[hidden]') ? head : chapter);
    }
    resolve(handled);
  })));
}
// chapters held back for chapter 15's own movement start once it is over (or the visitor has taken over)
function afterHoming(release) {
  if (!release) return;
  const t0 = performance.now();
  const wait = () => { if ((Number.isFinite(window.__site?.flightTo) || homing()) && performance.now() - t0 < 6000) setTimeout(wait, 100); else release(); };
  setTimeout(wait, 300);
}

// ---------------------------------------------------------------------------------------------------- jumps
// scrollToTarget(target, { offset, immediate, hold }) moves the page to an element: in-page links, the menu,
// the palette (offset -90), J / K, deep links (immediate), chapter buttons. The target's top lands where a native
// jump puts it (below its scroll-margin; the root's scroll-padding, there for focus scrolling, is left out, so a
// chapter lands at the top of the screen), less the offset, and the jump is guided:
//  · It starts at once. Chapters that have not started yet start while the page moves (window.__site
//    .loadAllChapters), and the pins they add above the target are followed (below).
//  · In flight: Lenis fixes a destination when a flight starts, so whenever #main changes size or a
//    ScrollTrigger refresh moves the pins, the flight is aimed again, in the time it had left. A landing that
//    still missed glides the rest of the way (at most three times, while it gets closer, never past either end
//    of the page). The flight belongs to the visitor as soon as Lenis animates anything else or stops (a wheel,
//    a touch that scrolls, the menu, a chapter's own scrollTo), or a key that scrolls the page is pressed
//    outside a field (the flight stops where it is and the key scrolls from there): the guidance then lets go.
//    Inputs that do not move the page (a tap, a click, Tab) leave the flight and its guidance alone.
//    Chapters that have not started yet wait while it flies (window.__site.holdChapterStarts, core/chapters.js):
//    a chapter's start is a long task that would cost the flight its frames. They start once it has landed.
//  · After landing, the target is held where it landed (holdPlace) for `hold` ms (5 s; deep links 15 s), counted
//    from the moment every chapter has started: content above it that changes size moves the page with it
//    before the frame is painted. Any input of the visitor (wheel, touch, key, pointer), any movement of the page
//    the hold did not make (the scrollbar, find in page, a chapter scrolling by itself; the browser's own scroll
//    anchoring is paused meanwhile, its clamp at the end of the page is followed) and a newer jump end it at once.
//  · Without Lenis (reduced motion) the jump is instant and held the same way.
// A newer jump, or a chapter that takes the page over (cancelJump, done by openExperiment when the experiments
// chapter handles its event), ends the guidance and any hold, and voids jumps that still wait to start.
const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);
const TAKEOVER = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
const FLIGHT_INPUT = [...TAKEOVER, 'touchend'];
const SCROLL_KEY = /^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| |Spacebar)$/;
const inField = (el) => !!el?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
const capture = { capture: true, passive: true };
let jumpSerial = 0, guide = null, homingAt = 0, settling = null;
const holds = new Set();

/** End the running jump guidance and every hold, and void jump requests that still wait for the chapters. */
export function cancelJump() {
  jumpSerial++;
  guide?.stop(); guide = null;
  [...holds].forEach((h) => h.stop());
}

/** A promise for "every chapter module has started and the triggers are sorted", or null when they have. */
function chaptersSettled() {
  const site = window.__site || {};
  if (site.chaptersReady || !site.loadAllChapters) return null;
  if (!settling) settling = Promise.resolve(site.loadAllChapters()).catch(() => {}).then(() => { settling = null; sortedRefresh(); });
  return settling;
}

export function scrollToTarget(target, { offset = 0, immediate = false, hold = 5000 } = {}) {
  cancelJump();
  if (!target?.isConnected) return Promise.resolve();
  // A chapter that moves the page itself (chapter 15 on its way to a page, or holding it there) stops for a newer
  // jump: the window event "creation:jump" says so.
  window.dispatchEvent(new CustomEvent('creation:jump'));
  if (homingAt) endHoming();
  const loading = chaptersSettled();
  guideJump(target, { offset, immediate, hold, loading });
  return loading || Promise.resolve();
}

// The browser's scroll anchoring is paused while a jump is guided or held: Lenis overrides it in flight, the
// guidance and the hold make the same corrections exactly, and on this page it can pick an element that a pin
// refresh moves and throw the page thousands of pixels (seen: content above shrank by 661 px, the page moved
// by 2,821). Outside jumps it stays on.
let anchorPauses = 0;
export function pauseAnchoring() {
  if (anchorPauses++ === 0) document.documentElement.style.overflowAnchor = 'none';
  let done = false;
  return () => { if (done) return; done = true; if (--anchorPauses === 0) document.documentElement.style.removeProperty('overflow-anchor'); };
}

// the page's end, as Lenis clamps it (its own measure refreshed first: it is otherwise taken 250 ms late)
function pageMax() {
  const lenis = window.__site?.lenis, root = document.documentElement;
  if (lenis?.dimensions?.resize) { lenis.dimensions.resize(); return Math.max(0, lenis.limit); }
  return Math.max(0, root.scrollHeight - root.clientHeight);
}
const clampY = (y) => Math.min(pageMax(), Math.max(0, y));
function setPageY(y) {
  const lenis = window.__site?.lenis;
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else window.scrollTo(0, y);
}
// moves a running Lenis animation, and the page with it, by d px: its course and its timing stay as they were
function shiftLenis(lenis, d) {
  const a = lenis?.animate;
  if (!a?.isRunning || !Number.isFinite(a.value) || typeof lenis.setScroll !== 'function') return false;
  a.from += d; a.to += d; a.value += d;
  lenis.animatedScroll += d; lenis.targetScroll += d;
  lenis.setScroll(lenis.animatedScroll);
  return true;
}

/** The page follows content that moved by d px (content above it changed size): a Lenis animation under way (the
 *  visitor's wheel) keeps its course, shifted by d; otherwise the page moves at once. */
export function followBy(d) {
  if (shiftLenis(window.__site?.lenis, d)) return;
  const y = clampY(window.scrollY + d);
  if (Math.abs(y - window.scrollY) >= 1) setPageY(y);
}
/** The page moves to y at once, within its ends (Lenis in step; without Lenis the pins follow before the paint). */
export function placePage(y) {
  const t = clampY(y);
  if (Math.abs(t - window.scrollY) < 1) return;
  setPageY(t);
  if (!window.__site?.lenis) window.__site?.ScrollTrigger?.update?.();
}

/** Is the page being guided somewhere (a jump in flight or held, chapter 15 moving to a page)? Such guidance
 *  keeps its own target in place. (Chapter 15 holding its page after the movement is not: it corrects before the
 *  next paint, the view kept by core/chapters.js at once, and both keep the same place.) */
export const jumpBusy = () => !!guide || holds.size > 0 || Number.isFinite(window.__site?.flightTo);

function guideJump(target, { offset, immediate, hold, loading }) {
  const site = window.__site || {};
  const lenis = site.lenis, ST = site.ScrollTrigger, main = document.getElementById('main');
  const instant = immediate || !lenis;
  const t0 = performance.now();
  let state = 'flying', tries = 0, last = Infinity, dest = NaN, h = main ? main.offsetHeight : 0;
  let ro = null, offLenis = null, cap = 0, held = null, checking = false, resumeAnchoring = null, resumeStarts = null;
  const px = (v) => parseFloat(v) || 0;
  // the target's own scroll-margin counts; the root's scroll-padding (base.css: for focus scrolling) does not, so
  // a chapter lands at the top of the screen as before
  const rest = () => px(getComputedStyle(target).scrollMarginTop) - offset;
  const miss = () => target.getBoundingClientRect().top - rest(); // 0 once the target sits where it should
  const goal = () => clampY(window.scrollY + miss());
  // the page cannot move further that way (the target sits near the end or the start of the page)
  const blocked = (d) => (d > 0 && window.scrollY >= pageMax() - 1) || (d < 0 && window.scrollY <= 1);
  const ours = () => lenis.animate.isRunning && lenis.animate.to === dest;
  const api = { stop };
  guide = api; // the running guidance until it lands (then its hold is in holds) or stops

  function stop() {
    if (state === 'over') return;
    state = 'over';
    unhook();
    held?.stop();
    if (guide === api) guide = null;
  }
  function unhook() {
    clearTimeout(cap); ro?.disconnect(); ro = null; offLenis?.(); offLenis = null;
    ST?.removeEventListener?.('refresh', moved);
    FLIGHT_INPUT.forEach((ev) => removeEventListener(ev, onInput, capture));
    resumeAnchoring?.(); resumeAnchoring = null;
    resumeStarts?.(); resumeStarts = null;
  }
  function fly(duration) {
    dest = NaN;
    lenis.scrollTo(goal(), { duration, easing: easeOutQuart, force: true, onComplete: landed });
    if (state === 'flying' && lenis.animate.isRunning) dest = lenis.animate.to;
  }
  function landed() {
    if (state !== 'flying') return;
    const d = miss(), a = Math.abs(d);
    // the rest of the way: a short glide (only while glides get closer: a target in a pinned section stays put)
    if (!instant && a > 1.5 && a < last * 0.8 && !blocked(d) && tries++ < 3) { last = a; fly(Math.min(1.1, 0.45 + a / 2400)); return; }
    state = 'holding';
    held = holdPlace(target, { ms: hold, ready: loading }); // in holds: a newer jump (cancelJump) ends it
    unhook();
    if (guide === api) guide = null;
  }
  // #main changed size, or a refresh moved the pins. A target already on screen (the end of the flight) keeps
  // its place on screen and the flight its course, both moved by the same amount, as scroll anchoring would
  // (Lenis overrides the browser's own anchoring while it animates); a target farther away is aimed at again,
  // in the time the flight had left.
  function moved() {
    if (state !== 'flying') return;
    if (!target.isConnected || !ours()) { stop(); return; }
    const d = goal() - dest;
    if (Math.abs(d) < 1) return; // the target did not move (content below it changed)
    const was = target.getBoundingClientRect().top - d; // its place on screen before the change
    if (was > -0.25 * window.innerHeight && was < window.innerHeight && shift(d)) return;
    fly(Math.max(0.5, 1.6 - (performance.now() - t0) / 1000));
  }
  function shift(d) {
    if (!shiftLenis(lenis, d)) return false;
    dest = lenis.animate.to;
    return true;
  }
  // checked after Lenis's frame, by when a landing has been reported
  const check = () => { checking = false; if (state === 'flying' && !ours()) stop(); };
  const onLenis = () => { if (!checking) { checking = true; queueMicrotask(check); } };
  // a touch stops Lenis without a frame to report it; an input that changed nothing leaves the flight alone
  // (a key is looked at once its own handlers have run: a control that keeps it, a slider or a list, prevents it)
  const onInput = (e) => setTimeout(() => {
    if (e.type !== 'keydown') { check(); return; }
    if (state !== 'flying' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !SCROLL_KEY.test(e.key) || inField(e.target)) return;
    if (ours()) { if (typeof lenis.reset === 'function') lenis.reset(); else lenis.animate.stop(); }
    stop();
  }, e.type === 'keydown' ? 0 : 80);

  if (instant) { setPageY(goal()); landed(); return api; }
  resumeAnchoring = pauseAnchoring();
  resumeStarts = site.holdChapterStarts?.() || null;
  FLIGHT_INPUT.forEach((ev) => addEventListener(ev, onInput, capture));
  offLenis = lenis.on('scroll', onLenis);
  if (main && window.ResizeObserver) {
    ro = new ResizeObserver(() => { const nh = main.offsetHeight; if (Math.abs(nh - h) < 1) return; h = nh; moved(); });
    ro.observe(main);
  }
  ST?.addEventListener?.('refresh', moved);
  cap = setTimeout(stop, 20000);
  fly(1.6);
  return api;
}

/** Keeps node where it is on screen while content above it changes size: when #main resizes or a ScrollTrigger
 *  refresh moves the pins, the page follows the node before the frame is painted; so it does once per frame before
 *  the layout (GSAP's ticker, only while a hold lasts) and at the end of every task that changed #main's content (a
 *  chapter filling a part in from data, a chart drawn as it comes near), so that a change made in a task or after a
 *  frame's layout never shows. Lets go at any input of the visitor (wheel, touch, a key, a pointer), when anything
 *  else moves the page (the scrollbar, find in page, a script), when a newer jump starts (cancelJump), and `ms`
 *  after `ready` (a promise, e.g. the chapters that are still starting) has settled. Returns { stop() }. */
export function holdPlace(node, { ms = 5000, ready = null } = {}) {
  const site = window.__site || {};
  const ST = site.ScrollTrigger, main = document.getElementById('main');
  const at = node.getBoundingClientRect().top;
  let over = false, timer = 0, heldY = window.scrollY, h = main ? main.offsetHeight : 0, ro = null, mo = null;
  const drift = () => node.getBoundingClientRect().top - at;
  const resumeAnchoring = pauseAnchoring();
  const api = { stop, fix };
  function stop() {
    if (over) return;
    over = true; clearTimeout(timer); ro?.disconnect(); mo?.disconnect();
    gsap.ticker.remove(fix);
    ST?.removeEventListener?.('refresh', fix);
    removeEventListener('scroll', onScroll);
    TAKEOVER.forEach((ev) => removeEventListener(ev, stop, capture));
    holds.delete(api);
    resumeAnchoring();
  }
  function fix() {
    if (over) return;
    if (!node.isConnected) { stop(); return; }
    const d = drift();
    // the page moved since the hold placed it, and the node with it: someone else's scroll whose event has not
    // come yet (a task or a frame can run first), never pulled back
    if (Math.abs(window.scrollY - heldY) >= 1 && Math.abs(d) >= 2 && window.scrollY < pageMax() - 1) { stop(); return; }
    if (Math.abs(d) >= 1) { const y = clampY(window.scrollY + d); if (Math.abs(y - window.scrollY) >= 1) setPageY(y); }
    heldY = window.scrollY;
  }
  // A scroll that moved the node is someone else's (the browser's own scroll anchoring is paused meanwhile),
  // except the browser's clamp when the end of the page moves up under it, which is corrected.
  function onScroll() {
    if (over || Math.abs(window.scrollY - heldY) < 1) return;
    if (Math.abs(drift()) < 2) { heldY = window.scrollY; return; }
    if (window.scrollY >= pageMax() - 1) { fix(); return; }
    stop();
  }
  TAKEOVER.forEach((ev) => addEventListener(ev, stop, capture));
  addEventListener('scroll', onScroll, { passive: true });
  if (main && window.ResizeObserver) {
    ro = new ResizeObserver(() => { const nh = main.offsetHeight; if (Math.abs(nh - h) < 1) return; h = nh; fix(); });
    ro.observe(main);
  }
  if (main && window.MutationObserver) {
    mo = new MutationObserver(() => fix());
    mo.observe(main, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open', 'src', 'width', 'height'] });
  }
  gsap.ticker.add(fix);
  ST?.addEventListener?.('refresh', fix);
  const arm = () => { if (!over) { clearTimeout(timer); timer = setTimeout(stop, ms); } };
  if (ready) ready.then(arm, arm); else arm();
  holds.add(api);
  return api;
}

/** Every hold puts its node back at once. Called right after a chapter has started (core/chapters.js), so no
 *  other task sees the page moved: the hold's ResizeObserver would only correct it before the next paint. */
export function settleHolds() { holds.forEach((h) => h.fix()); }

/** ScrollTrigger.refresh() with the triggers in page order first (lazily created pins); window.__site.refreshedAt
 *  tells the core's own scheduled refreshes that one has just run. */
export function sortedRefresh() {
  const site = window.__site || {};
  if (!site.ScrollTrigger) return;
  site.ScrollTrigger.sort?.();
  site.ScrollTrigger.refresh();
  site.refreshedAt = performance.now();
}

// ---------------------------------------------------------------------------------------------------- reveals
// A reveal (data-reveal, data-split, data-stagger, data-scramble, data-count) starts when its element is on
// screen and the page is not flying past it, so a jump leaves the reveals it passes over for the visitor's
// return. Its animation is created at once, at its starting point (hidden, or the counter at 0), and played:
//  · while the page scrolls, at its line (top 90 %, 88 % or 92 % of the viewport): a once-only ScrollTrigger
//    that also wants the element on screen where the scroll is going to stop (onceOnScreen; not during the
//    experiments chapter's own movement to a result card), and
//  · whenever the page comes to rest, for every pending reveal whose element is on screen at all (below its
//    line at the foot of the screen, at the very end of the page, or measured before the layout above it
//    changed), so nothing on screen stays hidden for more than a moment.
// node.__revealedAt is the time its reveal started.
const reveals = new Map(); // element → { go(), trigger }
let sweepTimer = 0, sweepHooked = false;
// the experiments chapter moves the page itself after a result card: until the page has been still for a moment
// (a slow device can leave longer gaps between its frames), at most 4 s, and not once the visitor takes over
const homing = () => {
  if (!homingAt) return false;
  const t = performance.now() - homingAt;
  if (t >= 4000) { homingAt = 0; return false; }
  return t < 300 || sinceScroll() < 400;
};
let homingTimer = 0;
const endHoming = () => { homingAt = 0; clearTimeout(homingTimer); TAKEOVER.forEach((ev) => removeEventListener(ev, endHoming, capture)); };
function startHoming() {
  homingAt = performance.now();
  TAKEOVER.forEach((ev) => addEventListener(ev, endHoming, capture));
  clearTimeout(homingTimer);
  homingTimer = setTimeout(endHoming, 4000);
}
const calm = () => !homing();
function armReveal(node, line, play) {
  if (reveals.has(node)) return;
  const r = { trigger: null };
  r.go = () => {
    if (reveals.get(node) !== r) return;
    reveals.delete(node);
    r.trigger?.kill();
    node.__revealedAt = performance.now();
    play();
  };
  reveals.set(node, r);
  const t = onceOnScreen(ScrollTrigger, node, line, r.go, { ready: calm, revealOf: node });
  if (reveals.get(node) === r) r.trigger = t; else t.kill();
  hookSweep();
  sweepSoon();
}
// ScrollTriggers of the chapters measured inside an element that still carried its reveal offset (y 48 or 40)
// start that much late: once it has arrived, one sorted refresh when the page is still puts them right
// (window.__site.refreshWhenStill, core/chapters.js). The reveals' own triggers do not count.
function arrived(node) {
  const site = window.__site;
  if (!site?.refreshWhenStill) return;
  const within = (el) => el instanceof Element && node.contains(el);
  if (ScrollTrigger.getAll().some((t) => !t.vars?.revealOf && (within(t.trigger) || within(t.pin)))) site.refreshWhenStill();
}
// rest: no scroll for a moment, no Lenis animation with a pixel still to go (a wheel's easing ends in a long
// sub-pixel tail that moves nothing), no homing; an animation that has moved nothing for a second is not trusted
function moving() {
  const quiet = sinceScroll(), a = window.__site?.lenis?.animate;
  const going = a?.isRunning && !(Math.abs(a.to - a.value) < 1);
  return quiet < 180 || (going && quiet < 1000) || homing();
}
// A sweep runs at most `ms` after the first event that asks for it (a scroll, a resize, a refresh, new reveals) and
// then looks again every 150 ms until the page is at rest: later events never push it back, so a page that keeps
// changing (chapters starting one after another, each with its refresh) cannot hold the reveals back.
function sweepSoon(ms = 220) { if (!sweepTimer) sweepTimer = setTimeout(sweep, ms); }
function sweep() {
  sweepTimer = 0;
  if (!reveals.size || document.hidden) return;
  if (moving()) { sweepSoon(150); return; }
  const H = window.innerHeight;
  for (const [node, r] of reveals) {
    if (!node.isConnected) { reveals.delete(node); r.trigger?.kill(); continue; }
    const b = node.getBoundingClientRect();
    if (b.bottom > 0 && b.top < H && b.width + b.height > 0) r.go();
  }
}
function hookSweep() {
  if (sweepHooked) return;
  sweepHooked = true;
  const soon = () => { if (reveals.size) sweepSoon(); };
  addEventListener('scroll', soon, { passive: true });
  addEventListener('resize', soon);
  addEventListener('load', soon);
  document.addEventListener('visibilitychange', soon);
  ScrollTrigger.addEventListener('refresh', soon);
  // content that shows without a scroll (a panel that opens, a chapter that builds its parts)
  const main = document.getElementById('main');
  if (main && window.ResizeObserver) new ResizeObserver(soon).observe(main);
}

/** Wire all declarative reveal hooks inside root (call again for injected content). */
export function initReveals(root = document) {
  const reduced = prefersReducedMotion();

  // --- split text
  $$('[data-split]', root).forEach((node) => {
    if (node.__split) return;
    node.__split = true;
    const type = node.dataset.split || 'lines';
    if (reduced) { node.classList.add('is-split'); return; }
    const types = type === 'chars' ? 'lines, words, chars' : type === 'words' ? 'lines, words' : 'lines';
    const manual = node.dataset.splitNow != null; // played explicitly (e.g. hero title after the preloader)
    let split;
    try {
      split = SplitText.create(node, {
        type: types, mask: 'lines', linesClass: 'split-line', autoSplit: true,
        // Line splits keep their words whole, so the text stays as it is for screen readers (aria "none"): the
        // default puts the text in an aria-label, which a <p> may not carry (its quotes were silent) and which lost
        // the space at a <br> in headings. Word and character splits keep the default.
        aria: type === 'lines' ? 'none' : 'auto',
        onSplit(self) {
          const targets = type === 'chars' ? self.chars : type === 'words' ? self.words : self.lines;
          // a re-split (late font, new width) creates the tween again: SplitText hands it the old one's time, and
          // once the reveal has started it plays on from there
          const tween = gsap.from(targets, {
            yPercent: 115, rotate: type === 'lines' ? 2.5 : 0, opacity: type === 'chars' ? 0 : 1,
            duration: type === 'chars' ? 1.1 : 1.25, stagger: type === 'chars' ? 0.018 : type === 'words' ? 0.035 : 0.09,
            delay: +node.dataset.delay || 0,
            paused: manual || !node.__revealedAt,
          });
          if (manual && node.__played) tween.progress(1);
          node.__splitTween = tween;
          return tween;
        },
      });
    } catch (err) { console.warn('split failed', err); }
    node.classList.add('is-split');
    node.__splitter = split;
    if (split && !manual) armReveal(node, 'top 88%', () => node.__splitTween?.play());
  });

  // --- generic reveals
  const presets = {
    up: { y: 48, opacity: 0 },
    fade: { opacity: 0 },
    scale: { scale: 0.92, opacity: 0, transformOrigin: '50% 60%' },
    left: { x: -48, opacity: 0 },
    right: { x: 48, opacity: 0 },
    clip: { clipPath: 'inset(0 0 100% 0)', y: 24 },
  };
  $$('[data-reveal]', root).forEach((node) => {
    if (node.__rev) return;
    node.__rev = true;
    if (reduced) { node.classList.add('is-in'); return; }
    const from = presets[node.dataset.reveal] || presets.up;
    const tween = gsap.fromTo(node, { ...from }, {
      x: 0, y: 0, scale: 1, opacity: 1, clipPath: 'inset(0 0 0% 0)', duration: 1.2, delay: +node.dataset.delay || 0, paused: true,
      onStart: () => node.classList.add('is-in'),
      onComplete: () => { gsap.set(node, { clearProps: 'transform,clipPath,willChange' }); arrived(node); },
    });
    armReveal(node, 'top 90%', () => tween.play());
  });

  $$('[data-stagger]', root).forEach((group) => {
    if (group.__stag) return;
    group.__stag = true;
    const kids = Array.from(group.children);
    if (reduced || !kids.length) return;
    // explicit end values: a from() tween reads them when it starts, and a child with a CSS transition on its
    // transform would then report a value still on its way, which the child keeps for good
    const ends = kids.map((k) => +getComputedStyle(k).opacity);
    // once in place the children lose the inline transform, so their own CSS (a hover lift) applies again
    const tween = gsap.fromTo(kids, { y: 40, opacity: 0 }, {
      y: 0, opacity: (i) => ends[i], duration: 1.1, stagger: +group.dataset.stagger || 0.08, paused: true,
      onComplete: () => { gsap.set(kids, { clearProps: 'transform' }); arrived(group); },
    });
    armReveal(group, 'top 88%', () => tween.play());
  });

  // --- scramble
  $$('[data-scramble]', root).forEach((node) => {
    if (node.__scr) return;
    node.__scr = true;
    if (reduced) return;
    const text = node.textContent;
    // the scrambled part has no spaces (one long word): the kicker keeps its height meanwhile, and the
    // scramble breaks anywhere (base.css .is-scrambling), so the section below does not move for a second
    armReveal(node, 'top 92%', () => {
      node.style.height = `${node.offsetHeight}px`;
      node.classList.add('is-scrambling');
      gsap.to(node, {
        duration: 1.2, scrambleText: { text, chars: '01░▒▓<>/\\|=+*#', revealDelay: 0.25, speed: 0.6 },
        onComplete: () => { node.style.height = ''; node.classList.remove('is-scrambling'); },
      });
    });
  });

  // --- counters
  $$('[data-count]', root).forEach((node) => {
    if (node.__cnt) return;
    node.__cnt = true;
    const to = parseFloat(node.dataset.count);
    const opts = { decimals: +node.dataset.decimals || 0, prefix: node.dataset.prefix || '', suffix: node.dataset.suffix || '', duration: +node.dataset.duration || 1.8 };
    if (reduced) { countTo(node, to, opts); return; }
    node.textContent = `${opts.prefix}0${opts.suffix}`;
    armReveal(node, 'top 92%', () => countTo(node, to, opts));
  });

  // --- parallax
  $$('[data-parallax]', root).forEach((node) => {
    if (node.__plx || reduced) return;
    node.__plx = true;
    const k = parseFloat(node.dataset.parallax) || 0.15;
    gsap.fromTo(node, { yPercent: -k * 100 }, { yPercent: k * 100, ease: 'none', scrollTrigger: { trigger: node, start: 'top bottom', end: 'bottom top', scrub: true } });
  });

  // --- horizontal scrub (data-scrub-x="-40" moves xPercent 0 -> -40 while the section crosses the viewport)
  $$('[data-scrub-x]', root).forEach((node) => {
    if (node.__sx || reduced) return;
    node.__sx = true;
    const to = parseFloat(node.dataset.scrubX) || -30;
    const from = parseFloat(node.dataset.scrubFrom || '0');
    gsap.fromTo(node, { xPercent: from }, { xPercent: to, ease: 'none', scrollTrigger: { trigger: node.closest('section') || node, start: 'top bottom', end: 'bottom top', scrub: 0.6 } });
  });

  // --- marquees
  $$('.marquee', root).forEach((m) => initMarquee(m, reduced));

  // --- magnetic
  if (!isTouch() && !reduced) {
    $$('[data-magnetic]', root).forEach((node) => {
      if (node.__mag) return;
      node.__mag = true;
      const k = parseFloat(node.dataset.magnetic) || 0.35;
      const xTo = gsap.quickTo(node, 'x', { duration: 0.8, ease: 'elastic.out(1, 0.4)' });
      const yTo = gsap.quickTo(node, 'y', { duration: 0.8, ease: 'elastic.out(1, 0.4)' });
      node.addEventListener('pointermove', (e) => {
        const r = node.getBoundingClientRect();
        xTo((e.clientX - (r.left + r.width / 2)) * k);
        yTo((e.clientY - (r.top + r.height / 2)) * k);
      });
      node.addEventListener('pointerleave', () => { xTo(0); yTo(0); });
    });
  }

  // --- panel spotlight
  $$('.panel', root).forEach((p) => {
    if (p.__spot) return;
    p.__spot = true;
    p.addEventListener('pointermove', (e) => {
      const r = p.getBoundingClientRect();
      p.style.setProperty('--mx', `${e.clientX - r.left}px`);
      p.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
  });
}

/** Display maths and equation boxes that scroll sideways (a long formula on a phone) become focusable regions, so a
 *  keyboard can scroll them too (WCAG 2.1.1); the others stay out of the tab order. Checked again on resize. */
export function initScrollRegions(root = document) {
  const boxes = $$('.math-display, .eq', root);
  if (!boxes.length) return;
  const ATTRS = ['tabindex', 'role', 'aria-label', 'data-scroll-region'];
  const check = () => boxes.forEach((b) => {
    const scrolls = b.isConnected && b.scrollWidth > b.clientWidth + 1;
    const marked = b.hasAttribute('data-scroll-region');
    if (scrolls && !marked && !b.hasAttribute('tabindex')) {
      b.setAttribute('data-scroll-region', '');
      b.setAttribute('tabindex', '0');
      b.setAttribute('role', 'region');
      b.setAttribute('aria-label', 'Equation, scrolls sideways');
    } else if (!scrolls && marked) {
      ATTRS.forEach((a) => b.removeAttribute(a));
    }
  });
  let t = 0;
  const soon = () => { clearTimeout(t); t = setTimeout(check, 400); };
  addEventListener('resize', soon);
  addEventListener('load', soon);
  document.fonts?.ready?.then(soon);
  soon();
}

function initMarquee(m, reduced) {
  if (m.__mq) return;
  m.__mq = true;
  const track = m.querySelector('.marquee__track');
  if (!track) return;
  // The track holds the items k times, then the same k copies again (aria-hidden), and loops over one
  // half: the period is the exact distance between the first item and its twin. It is measured when the
  // track or the marquee changes size (fonts, viewport), never per frame.
  const original = Array.from(track.children);
  let period = 0, rebuild = 0;
  const build = () => {
    while (track.children.length > original.length) track.lastElementChild.remove();
    let guard = 0;
    while (track.scrollWidth < Math.max(innerWidth, m.clientWidth) * 2.2 && guard++ < 8) original.forEach((n) => track.append(n.cloneNode(true)));
    Array.from(track.children).forEach((n) => { const c = n.cloneNode(true); c.setAttribute('aria-hidden', 'true'); track.append(c); });
  };
  build();
  if (reduced) return;

  // The loop runs on the compositor: a Web Animation of the `translate` property over one period, so a
  // marquee at rest costs the page no frame work. Scrolling speeds it up and reverses it (playback rate)
  // and leans it (skew in `transform`, composed after translate) while the page moves.
  const dir = m.dataset.direction === 'right' ? 1 : -1;
  const base = parseFloat(m.dataset.speed) || 60; // px/s
  const HEADROOM = 2000; // periods in hand for playing backwards (scrolling up) before time 0
  let anim = null, visible = false, rate = 1;
  const offset = () => { // the track's current offset in (-period, 0]
    if (!anim || !period) return 0;
    const p = ((anim.currentTime || 0) / (period / base * 1000)) % 1;
    return dir < 0 ? -p * period : (p - 1) * period;
  };
  const restart = (P) => {
    const x = offset();
    anim?.cancel();
    period = P;
    const dur = period / base * 1000;
    const from = dir < 0 ? 0 : -period, to = dir < 0 ? -period : 0;
    anim = track.animate({ translate: [`${from}px 0`, `${to}px 0`] }, { duration: dur, iterations: Infinity, easing: 'linear' });
    // keep the phase (the text does not jump when the period changes) and leave room to play backwards
    const p = (((dir < 0 ? -x : x + period) % period) + period) % period / period;
    anim.currentTime = (HEADROOM + p) * dur;
    anim.playbackRate = rate;
    if (!visible || motionPaused()) anim.pause();
  };
  const measure = () => {
    const w = m.clientWidth, n = track.children.length / 2;
    if (!w || n < 1) return; // not rendered
    const a = track.children[0].getBoundingClientRect(), b = track.children[n].getBoundingClientRect();
    const P = b.left - a.left;
    if (!(P > 0)) return;
    // the second half must cover the marquee for a seamless wrap: a much wider viewport needs more copies
    // (rebuilt in the next frame, outside the ResizeObserver callback, which then measures again)
    const g = parseFloat(getComputedStyle(track).columnGap) || 0;
    if (P < w + g + 1) {
      if (!rebuild) rebuild = requestAnimationFrame(() => { rebuild = 0; build(); measure(); });
      return;
    }
    if (Math.abs(P - period) > 0.01) restart(P);
  };
  measure();
  const ro = new ResizeObserver(measure);
  ro.observe(track); ro.observe(m);
  document.fonts?.ready?.then(measure);

  // scroll response: runs on GSAP's ticker from the first scroll event until the boost and the lean have
  // eased back to rest, then stops
  let boost = 0, skew = 0, reacting = false;
  const onTick = (_, dtMs) => {
    if (!visible) { gsap.ticker.remove(onTick); reacting = false; return; } // reset when it left the screen
    const dt = Math.min(0.1, dtMs / 1000);
    const vel = window.__site?.lenis?.velocity || 0;
    boost += (Math.min(40, Math.abs(vel)) * 14 - boost) * Math.min(1, dt * 4);
    skew += ((dir * Math.max(-8, Math.min(8, vel * 0.35))) - skew) * Math.min(1, dt * 6);
    const settled = vel === 0 && boost < 0.5 && Math.abs(skew) < 0.01;
    if (settled) { boost = 0; skew = 0; }
    const r = ((base + boost) / base) * (vel < 0 ? -1 : 1);
    if (anim && Math.abs(r - rate) > 0.002) { rate = r; anim.updatePlaybackRate(r); }
    track.style.transform = skew ? `skewX(${skew.toFixed(2)}deg)` : '';
    if (settled) { gsap.ticker.remove(onTick); reacting = false; }
  };
  window.__site?.lenis?.on?.('scroll', () => { if (visible && !reacting && !motionPaused()) { reacting = true; gsap.ticker.add(onTick); } });
  const rest = () => { // paused where it is, back at rest
    anim?.pause();
    boost = 0; skew = 0; track.style.transform = '';
    if (anim && rate !== 1) { rate = 1; anim.updatePlaybackRate(1); }
  };
  const go = () => { try { anim?.play(); } catch { /* reversed past its start: restarted on the next resize */ } };
  // "Pause motion" (core/pause.js) stops it where it is
  onMotionChange((paused) => { if (paused) { rest(); gsap.ticker.remove(onTick); reacting = false; } else if (visible) go(); });
  const io = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible) { if (!motionPaused()) go(); return; }
    // off screen: paused, and back at rest for the next time it shows
    rest();
  });
  io.observe(m);
}
