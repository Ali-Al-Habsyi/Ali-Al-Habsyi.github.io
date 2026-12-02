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

import { prefersReducedMotion, isTouch, $$, countTo } from './utils.js';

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
      openExperiment(exp);
      history.replaceState(null, '', `#xp-${exp}`);
      return;
    }
    let target = null;
    try { target = document.querySelector(id); } catch { target = null; }
    if (!target) return;
    e.preventDefault();
    scrollToTarget(target);
    history.replaceState(null, '', id);
  });

  return { lenis, reduced };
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

// Open one experiment of chapter 15 (result cards, the palette, #xp-E07 links). Once every chapter exists,
// the cancelable window event "creation:experiment" goes out: the experiments chapter opens that page and, if
// it handles the event (preventDefault), scrolls to it itself in one movement; otherwise the plain jump to
// #experiments runs. window.__site.pendingExperiment covers a chapter that starts after the event.
// Resolves to true when the chapter handled it.
export function openExperiment(id, { jump = false } = {}) {
  const site = window.__site || {};
  const chapter = document.getElementById('experiments');
  site.pendingExperiment = id;
  const ready = !site.chaptersReady && site.loadAllChapters ? site.loadAllChapters().then(sortedRefresh) : Promise.resolve();
  return ready.then(() => new Promise((resolve) => requestAnimationFrame(() => {
    // jump: land on the chapter first (a deep link), so the chapter's own movement to the page is short
    if (jump && chapter) scrollToTarget(chapter, { immediate: true });
    const ev = new CustomEvent('creation:experiment', { detail: { id }, cancelable: true });
    const handled = !window.dispatchEvent(ev);
    if (handled) jumpSerial++; // the chapter moves the page itself now: no jump guidance may pull it back
    if (!handled && chapter && !jump) scrollToTarget(chapter);
    resolve(handled);
  })));
}

export function scrollToTarget(target, { offset = 0, immediate = false } = {}) {
  const site = window.__site || {};
  const go = () => {
    const { lenis } = site;
    if (lenis) guideJump(lenis, target, offset, immediate);
    else target.scrollIntoView({ behavior: immediate || prefersReducedMotion() ? 'auto' : 'smooth' });
  };
  // make sure every pinned chapter above the target exists first, otherwise the target moves after the jump
  if (!site.chaptersReady && site.loadAllChapters) {
    return site.loadAllChapters().then(() => new Promise((res) => {
      sortedRefresh();
      requestAnimationFrame(() => { go(); res(); });
    }));
  }
  go();
  return Promise.resolve();
}

// Lenis turns a jump to an element into a fixed destination when it starts. Content above the element that
// changes height while the page flies (a chapter building its parts as the jump passes it, late fonts and
// images) would leave the landing short, so the flight is re-aimed whenever #main changes size, and a landing
// that still missed glides the rest of the way (at most three times; never past the end of the page). After
// landing, the target is held where it landed for a few seconds: when #main changes size or a ScrollTrigger
// refresh moves the pins above it (a chapter that finished building, refreshOnGrowth), the page follows it in
// the same frame. The visitor taking over (wheel, touch, a key, a pointer) or a newer jump ends it at once.
const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);
const TAKEOVER = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
let jumpSerial = 0;
function guideJump(lenis, target, offset, immediate) {
  const id = ++jumpSerial;
  const main = document.getElementById('main');
  const ST = window.__site?.ScrollTrigger;
  const t0 = performance.now();
  let state = 'flying', tries = 0, ro = null, holdTimer = 0;
  // where Lenis puts the target's top: its scroll-margin and the root's scroll-padding, less the offset
  const px = (v) => parseFloat(v) || 0;
  const rest = () => px(getComputedStyle(target).scrollMarginTop) + px(getComputedStyle(document.documentElement).scrollPaddingTop) - offset;
  const miss = () => target.getBoundingClientRect().top - rest(); // 0 once the target sits where it should
  // the page cannot move further that way (the target sits near the end or the start of the page)
  const blocked = (d) => (d > 0 && lenis.animatedScroll >= lenis.limit - 1) || (d < 0 && lenis.animatedScroll <= 1);
  const stop = () => {
    if (state === 'over') return;
    state = 'over'; ro?.disconnect(); clearTimeout(holdTimer);
    ST?.removeEventListener?.('refresh', moved);
    TAKEOVER.forEach((ev) => removeEventListener(ev, stop, true));
  };
  const fly = (duration) => {
    if (state === 'over' || id !== jumpSerial) { stop(); return; }
    state = immediate ? 'landing' : 'flying';
    lenis.scrollTo(target, { offset, duration: immediate ? 0 : duration, easing: easeOutQuart, immediate, force: true, onComplete: landed });
  };
  function landed() {
    if (state === 'over' || id !== jumpSerial) { stop(); return; }
    const d = miss();
    if (Math.abs(d) > 2 && !blocked(d) && tries++ < 3) {
      fly(Math.min(1.1, 0.45 + Math.abs(d) / 2400)); // the rest of the way: a short glide
      return;
    }
    state = 'holding';
    clearTimeout(holdTimer);
    holdTimer = setTimeout(stop, 5000);
  }
  // #main changed size, or a refresh moved the pins
  function moved() {
    if (state === 'over' || id !== jumpSerial) { stop(); return; }
    if (state === 'flying') { fly(Math.max(0.5, 1.6 - (performance.now() - t0) / 1000)); return; } // aim again, in the time the jump had left
    if (state !== 'holding') return;
    const d = miss();
    if (Math.abs(d) >= 2 && !blocked(d)) lenis.scrollTo(target, { offset, immediate: true, force: true });
  }
  TAKEOVER.forEach((ev) => addEventListener(ev, stop, { capture: true, passive: true }));
  if (main && window.ResizeObserver) {
    let h = main.offsetHeight;
    ro = new ResizeObserver(() => {
      const nh = main.offsetHeight;
      if (Math.abs(nh - h) < 2) return;
      h = nh;
      moved();
    });
    ro.observe(main);
  }
  ST?.addEventListener?.('refresh', moved);
  fly(1.6);
  setTimeout(stop, 15000); // guidance never outlives a jump by much
}

/** ScrollTrigger.refresh() with the triggers in page order first (lazily created pins); window.__site.refreshedAt
 *  tells the core's own scheduled refreshes that one has just run. */
export function sortedRefresh() {
  const site = window.__site || {};
  if (!site.ScrollTrigger) return;
  site.ScrollTrigger.sort?.();
  site.ScrollTrigger.refresh();
  site.refreshedAt = performance.now();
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
    let split;
    try {
      split = SplitText.create(node, {
        type: types, mask: 'lines', linesClass: 'split-line', autoSplit: true,
        onSplit(self) {
          const targets = type === 'chars' ? self.chars : type === 'words' ? self.words : self.lines;
          const manual = node.dataset.splitNow != null; // played explicitly (e.g. hero title after the preloader)
          const tween = gsap.from(targets, {
            yPercent: 115, rotate: type === 'lines' ? 2.5 : 0, opacity: type === 'chars' ? 0 : 1,
            duration: type === 'chars' ? 1.1 : 1.25, stagger: type === 'chars' ? 0.018 : type === 'words' ? 0.035 : 0.09,
            delay: +node.dataset.delay || 0,
            scrollTrigger: manual ? undefined : { trigger: node, start: 'top 88%', once: true },
            paused: manual,
          });
          if (manual && node.__played) tween.progress(1);
          node.__splitTween = tween;
          return tween;
        },
      });
    } catch (err) { console.warn('split failed', err); }
    node.classList.add('is-split');
    node.__splitter = split;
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
    gsap.fromTo(node, { ...from }, {
      x: 0, y: 0, scale: 1, opacity: 1, clipPath: 'inset(0 0 0% 0)', duration: 1.2, delay: +node.dataset.delay || 0,
      scrollTrigger: { trigger: node, start: 'top 90%', once: true },
      onStart: () => node.classList.add('is-in'),
      onComplete: () => { gsap.set(node, { clearProps: 'transform,clipPath,willChange' }); },
    });
  });

  $$('[data-stagger]', root).forEach((group) => {
    if (group.__stag) return;
    group.__stag = true;
    const kids = Array.from(group.children);
    if (reduced) return;
    gsap.from(kids, {
      y: 40, opacity: 0, duration: 1.1, stagger: +group.dataset.stagger || 0.08,
      scrollTrigger: { trigger: group, start: 'top 88%', once: true },
    });
  });

  // --- scramble
  $$('[data-scramble]', root).forEach((node) => {
    if (node.__scr) return;
    node.__scr = true;
    if (reduced) return;
    const text = node.textContent;
    ScrollTrigger.create({
      trigger: node, start: 'top 92%', once: true,
      onEnter: () => gsap.to(node, { duration: 1.2, scrambleText: { text, chars: '01░▒▓<>/\\|=+*#', revealDelay: 0.25, speed: 0.6 } }),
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
    ScrollTrigger.create({ trigger: node, start: 'top 92%', once: true, onEnter: () => countTo(node, to, opts) });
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
    if (!visible) anim.pause();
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
  window.__site?.lenis?.on?.('scroll', () => { if (visible && !reacting) { reacting = true; gsap.ticker.add(onTick); } });
  const io = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible) { try { anim?.play(); } catch { /* reversed past its start: restarted on the next resize */ } return; }
    // off screen: paused, and back at rest for the next time it shows
    anim?.pause();
    boost = 0; skew = 0; track.style.transform = '';
    if (anim && rate !== 1) { rate = 1; anim.updatePlaybackRate(1); }
  });
  io.observe(m);
}
