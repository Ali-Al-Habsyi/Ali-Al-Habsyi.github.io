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

  let lenis = null;
  if (!reduced && window.Lenis) {
    lenis = new window.Lenis({ lerp: 0.09, smoothWheel: true, wheelMultiplier: 0.95, touchMultiplier: 1.4 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
    document.documentElement.classList.add('lenis');
  }
  const site = (window.__site = window.__site || {});
  Object.assign(site, { gsap, ScrollTrigger, lenis, reduced });

  // in-page anchors go through Lenis
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href');
    if (id.length < 2) return;
    const target = document.querySelector(id);
    if (!target) return;
    e.preventDefault();
    // result cards (data-exp="E07") open their experiment in the #experiments chapter. Once every chapter
    // exists, the event goes out first: the chapter opens the page and, if it handles the event
    // (preventDefault), scrolls to it itself in one movement; otherwise the plain jump runs.
    const exp = a.dataset.exp;
    if (exp) {
      site.pendingExperiment = exp;
      const ready = !site.chaptersReady && site.loadAllChapters
        ? site.loadAllChapters().then(() => { site.ScrollTrigger?.sort?.(); site.ScrollTrigger?.refresh(); })
        : Promise.resolve();
      ready.then(() => requestAnimationFrame(() => {
        const ev = new CustomEvent('creation:experiment', { detail: { id: exp }, cancelable: true });
        if (window.dispatchEvent(ev)) scrollToTarget(target);
      }));
    } else scrollToTarget(target);
    history.replaceState(null, '', id);
  });

  return { lenis, reduced };
}

export function scrollToTarget(target, { offset = 0, immediate = false } = {}) {
  const site = window.__site || {};
  const go = () => {
    const { lenis } = site;
    if (lenis) lenis.scrollTo(target, { offset, duration: immediate ? 0 : 1.6, easing: (t) => 1 - Math.pow(1 - t, 4), immediate, force: true });
    else target.scrollIntoView({ behavior: immediate || prefersReducedMotion() ? 'auto' : 'smooth' });
  };
  // make sure every pinned chapter above the target exists first, otherwise the target moves after the jump
  if (!site.chaptersReady && site.loadAllChapters) {
    return site.loadAllChapters().then(() => new Promise((res) => {
      site.ScrollTrigger?.sort?.(); site.ScrollTrigger?.refresh();
      requestAnimationFrame(() => { go(); res(); });
    }));
  }
  go();
  return Promise.resolve();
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
  // half: period = (content width + gap) / 2, the exact distance between an item and its twin. It is
  // measured when the track or the marquee changes size (fonts, viewport), never per frame.
  const original = Array.from(track.children);
  let period = 0, rebuild = 0;
  const build = () => {
    while (track.children.length > original.length) track.lastElementChild.remove();
    let guard = 0;
    while (track.scrollWidth < Math.max(innerWidth, m.clientWidth) * 2.2 && guard++ < 8) original.forEach((n) => track.append(n.cloneNode(true)));
    Array.from(track.children).forEach((n) => { const c = n.cloneNode(true); c.setAttribute('aria-hidden', 'true'); track.append(c); });
  };
  const gap = () => parseFloat(getComputedStyle(track).columnGap) || 0;
  const measure = () => {
    const w = m.clientWidth;
    if (!w) return; // not rendered
    const g = gap();
    period = (track.scrollWidth + g) / 2;
    // the second half must cover the marquee for a seamless wrap: a much wider viewport needs more copies
    // (rebuilt in the next frame, outside the ResizeObserver callback, which then measures again)
    if (period < w + g + 1 && !rebuild) {
      rebuild = requestAnimationFrame(() => { rebuild = 0; build(); period = (track.scrollWidth + gap()) / 2; });
    }
  };
  build();
  if (reduced) return;
  measure();
  const ro = new ResizeObserver(measure);
  ro.observe(track); ro.observe(m);
  document.fonts?.ready?.then(measure);
  const dir = m.dataset.direction === 'right' ? 1 : -1;
  const base = parseFloat(m.dataset.speed) || 60; // px/s
  let x = 0, boost = 0, skew = 0;
  const onTick = (_, dtMs) => {
    const dt = dtMs / 1000;
    const vel = window.__site?.lenis?.velocity || 0;
    boost += (Math.min(40, Math.abs(vel)) * 14 - boost) * Math.min(1, dt * 4);
    skew += ((dir * Math.max(-8, Math.min(8, vel * 0.35))) - skew) * Math.min(1, dt * 6);
    x += dir * (base + boost) * dt * (vel < 0 ? -1 : 1);
    if (period > 0) { x %= period; if (x > 0) x -= period; }
    track.style.transform = `translate3d(${x.toFixed(2)}px,0,0) skewX(${skew.toFixed(2)}deg)`;
  };
  let active = false;
  const io = new IntersectionObserver((entries) => {
    const e = entries[entries.length - 1];
    if (e.isIntersecting && !active) { gsap.ticker.add(onTick); active = true; }
    else if (!e.isIntersecting && active) { gsap.ticker.remove(onTick); active = false; }
  });
  io.observe(m);
}
