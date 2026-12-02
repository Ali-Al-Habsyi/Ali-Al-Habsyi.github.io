// Entry point. Boot order: grain → motion (Lenis/GSAP) → hero → preloader →
// reveals, cursor, nav, lazy chapter modules → hero intro.

import { initMotion, initReveals, initScrollRegions, scrollToTarget, sortedRefresh, openExperiment, experimentFromHash, holdPlace, focusTarget } from './core/motion.js';
import { initCursor } from './core/cursor.js';
import { initNav } from './core/nav.js';
import { runPreloader } from './core/preloader.js';
import { initChapters } from './core/chapters.js';
import { initPalette } from './core/palette.js';
import { initSound } from './core/sound.js';
import { initMotionPause } from './core/pause.js';
import { prefersReducedMotion } from './core/utils.js';

document.documentElement.classList.add('js');
// lazily created pins make restored scroll positions unreliable: start at the top (or at the #hash)
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

function makeGrain() {
  const node = document.querySelector('.grain');
  if (!node) return;
  const c = document.createElement('canvas');
  c.width = c.height = 220;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(220, 220);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  node.style.backgroundImage = `url(${c.toDataURL('image/png')})`;
}

async function boot() {
  makeGrain();
  initMotionPause(); // before any loop starts (hero, marquees, stages)
  const { gsap, ScrollTrigger } = window;
  if (!gsap || !ScrollTrigger) {
    console.error('[creation] GSAP failed to load; showing static page');
    document.documentElement.classList.remove('js');
    document.querySelector('.preloader')?.remove();
    document.body.classList.remove('is-loading');
    return;
  }
  initMotion();
  const reduced = prefersReducedMotion();

  // hero (three.js) — imported dynamically so a WebGL failure never blocks the page
  const heroSection = document.querySelector('.hero');
  let hero = null;
  const heroReady = new Promise((resolve) => {
    if (!heroSection) return resolve();
    import('./core/hero.js')
      .then(({ initHero }) => {
        hero = initHero(heroSection, {
          onReady: resolve,
          onTarget: (i, name, sources, { say = false } = {}) => {
            const out = heroSection.querySelector('[data-hero-infer]');
            if (out) out.innerHTML = `<b>${name}</b> ← (${sources.join(', ')})`;
            // the HUD changes every few seconds by itself and is not a live region: only a target the visitor
            // chose (a click, Enter) is said
            const said = heroSection.querySelector('[data-hero-say]');
            if (said && say) said.textContent = `${name} is the inference target, inferred from ${sources.join(', ')}.`;
          },
        });
      })
      .catch((err) => { console.error('[creation] hero failed', err); heroSection.classList.add('no-webgl'); resolve(); });
  });
  const fonts = document.fonts?.ready ?? Promise.resolve();
  const ready = Promise.all([heroReady, fonts]).catch(() => {});

  // A deep link shows its place as the preloader opens: the browser's own jump to the fragment leaves the root's
  // scroll-padding above the target (the bar's height, for focus scrolling), so the page is put where the jump
  // below lands (the target's top less its own scroll-margin; chapter 15 for an experiment), now and again once
  // the fonts and the hero are in.
  const exp = experimentFromHash(location.hash);
  const chapter15 = document.getElementById('experiments');
  const hashTarget = () => { try { return location.hash.length > 1 ? document.querySelector(location.hash) : null; } catch { return null; } };
  const deep = exp ? chapter15 : hashTarget();
  const showDeep = () => { if (deep?.isConnected) window.scrollTo(0, deep.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(deep).scrollMarginTop) || 0)); };
  showDeep();

  await runPreloader(ready.then(showDeep));

  initReveals(document);
  initScrollRegions(document);
  initCursor();
  initNav();
  initChapters();
  initPalette();
  initSound();

  // hero intro + scroll-linked hero exit
  if (heroSection) {
    heroSection.querySelectorAll('[data-split-now]').forEach((n) => { n.__played = true; n.__splitTween?.play(); });
    const intro = gsap.timeline({ defaults: { ease: 'creation' } });
    if (!reduced) {
      intro
        .from('.hero__eyebrow > *', { y: 20, opacity: 0, stagger: 0.08, duration: 0.9 }, 0.15)
        .from('.hero__lede', { y: 30, opacity: 0, duration: 1.1 }, 0.45)
        .from('.hero__actions > *', { y: 24, opacity: 0, stagger: 0.08, duration: 1 }, 0.55)
        .from('.hero__labels', { opacity: 0, duration: 1.6 }, 0.3)
        .from('.hero__hud', { opacity: 0, y: 12, duration: 1 }, 0.8)
        // the bar's inline transform must go afterwards: it would override .nav.is-hidden (hide on scroll)
        .from('.nav', { yPercent: -100, opacity: 0, duration: 1.1, clearProps: 'transform,opacity' }, 0.2);
    }
    ScrollTrigger.create({
      trigger: heroSection, start: 'top top', end: 'bottom top', scrub: true,
      onUpdate: (self) => hero?.setScroll?.(self.progress),
    });
    if (!reduced) {
      gsap.to('.hero__content', { yPercent: -18, opacity: 0.15, ease: 'none', scrollTrigger: { trigger: heroSection, start: 'top top', end: 'bottom top', scrub: true } });
    }
  }

  // re-measure once everything (images, fonts) is in
  window.addEventListener('load', sortedRefresh);
  // Deep links: index.html#evidence lands on the section at once, index.html#xp-E07 (or #E07) shows chapter 15 at
  // once and opens experiment E07 there (chapter 15 starts first and moves to its page itself; the other chapters
  // start after that movement), and its heading takes the focus (the next Tab goes on from there). The landing is
  // held in place while the chapters above start and keep growing (fonts, images, data, modules building their
  // parts), until the visitor scrolls, presses a key or touches the page, something else moves it, or 15 s after
  // the last chapter has started (core/motion.js holdPlace).
  if (exp && chapter15) {
    let touched = false;
    const touch = () => { touched = true; };
    const INPUT = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    INPUT.forEach((ev) => addEventListener(ev, touch, { capture: true, passive: true }));
    // the chapter's own movement to the page takes about a second: hold from where it ends
    openExperiment(exp, { jump: true, focus: true }).then((handled) => setTimeout(() => {
      INPUT.forEach((ev) => removeEventListener(ev, touch, { capture: true }));
      if (handled && !touched) holdPlace(chapter15, { ms: 12000 });
    }, 1500));
  } else if (deep) {
    setTimeout(() => scrollToTarget(deep, { immediate: true, hold: 15000 }), 60);
  }
  // An address edited to another place, Back and Forward between places: the browser has jumped to the fragment
  // (the root's scroll-padding above it); the page goes where a jump puts it, at once, and the focus with it. An
  // experiment (#xp-E12) opens in chapter 15 as from a result card.
  addEventListener('hashchange', () => {
    const id = experimentFromHash(location.hash);
    if (id) { openExperiment(id, { focus: true }); return; }
    const t = hashTarget();
    if (!t) return;
    scrollToTarget(t, { immediate: true });
    focusTarget(t);
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
