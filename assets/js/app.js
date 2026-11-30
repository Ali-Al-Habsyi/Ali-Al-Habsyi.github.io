// Entry point. Boot order: grain → motion (Lenis/GSAP) → hero → preloader →
// reveals, cursor, nav, lazy chapter modules → hero intro.

import { initMotion, initReveals, scrollToTarget } from './core/motion.js';
import { initCursor } from './core/cursor.js';
import { initNav } from './core/nav.js';
import { runPreloader } from './core/preloader.js';
import { initChapters } from './core/chapters.js';
import { initPalette } from './core/palette.js';
import { initSound } from './core/sound.js';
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
          onTarget: (i, name, sources) => {
            const out = heroSection.querySelector('[data-hero-infer]');
            if (out) out.innerHTML = `<b>${name}</b> ← (${sources.join(', ')})`;
          },
        });
      })
      .catch((err) => { console.error('[creation] hero failed', err); heroSection.classList.add('no-webgl'); resolve(); });
  });
  const fonts = document.fonts?.ready ?? Promise.resolve();
  const ready = Promise.all([heroReady, fonts]).catch(() => {});

  await runPreloader(ready);

  initReveals(document);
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
        .from('.nav', { yPercent: -100, opacity: 0, duration: 1.1 }, 0.2);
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
  window.addEventListener('load', () => ScrollTrigger.refresh());
  // deep links (index.html#evidence): land on the section once every pinned chapter above it exists,
  // then correct a couple of times for late layout shifts, unless the visitor has started scrolling
  if (location.hash.length > 1) {
    let t = null;
    try { t = document.querySelector(location.hash); } catch { t = null; }
    if (t) {
      let touched = false;
      const stop = () => { touched = true; };
      ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => addEventListener(ev, stop, { once: true, passive: true }));
      const settle = (n) => scrollToTarget(t, { immediate: true }).then(() => setTimeout(() => {
        if (!touched && n > 0 && Math.abs(t.getBoundingClientRect().top) > 4) settle(n - 1);
      }, 650));
      setTimeout(() => settle(3), 60);
    }
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
