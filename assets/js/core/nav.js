// Navigation: hide-on-scroll top bar, current-chapter indicator, fullscreen
// menu with chapter previews, side rail of chapter dots and a progress bar.

import { $, $$, prefersReducedMotion } from './utils.js';

export function initNav() {
  const { gsap, ScrollTrigger } = window;
  const nav = $('.nav');
  const menu = $('.menu');
  const btn = $('.menu-btn');
  const chapterLabel = $('.nav__chapter');
  const chapterNum = $('.nav__num');
  const progress = $('.progress');
  const rail = $('.rail');
  const preview = $('.menu__preview');
  const reduced = prefersReducedMotion();
  const chapters = $$('section.chapter[id]');

  // progress bar
  if (progress) {
    gsap.to(progress, { scaleX: 1, ease: 'none', scrollTrigger: { trigger: document.body, start: 'top top', end: 'bottom bottom', scrub: 0.3 } });
  }

  // hide nav on scroll down, show on scroll up
  let lastY = 0;
  ScrollTrigger.create({
    start: 0, end: 'max',
    onUpdate(self) {
      const y = self.scroll();
      nav?.classList.toggle('is-scrolled', y > 40);
      if (!document.body.classList.contains('menu-open')) nav?.classList.toggle('is-hidden', y > lastY && y > 400);
      lastY = y;
    },
  });

  // chapter indicator + rail
  const railLinks = new Map();
  if (rail) {
    chapters.forEach((c, i) => {
      const a = document.createElement('a');
      a.href = `#${c.id}`;
      a.setAttribute('aria-label', `${String(i + 1).padStart(2, '0')} ${c.dataset.title || c.id}`);
      a.innerHTML = `<span>${String(i + 1).padStart(2, '0')} · ${c.dataset.title || c.id}</span>`;
      rail.append(a);
      railLinks.set(c, a);
    });
  }
  const setCurrent = (c, i) => {
    if (chapterLabel) chapterLabel.textContent = c ? c.dataset.title || c.id : 'Creation';
    if (chapterNum) chapterNum.textContent = c ? `${String(i + 1).padStart(2, '0')} / ${String(chapters.length).padStart(2, '0')}` : `00 / ${String(chapters.length).padStart(2, '0')}`;
    railLinks.forEach((a, sec) => a.classList.toggle('is-active', sec === c));
    if (c?.dataset.accent) document.documentElement.style.setProperty('--accent', `var(--${c.dataset.accent})`);
    if (c?.dataset.accent) document.documentElement.style.setProperty('--accent-rgb', `var(--${c.dataset.accent}-rgb)`);
  };
  chapters.forEach((c, i) => {
    ScrollTrigger.create({
      trigger: c, start: 'top 55%', end: 'bottom 55%',
      onToggle: (self) => { if (self.isActive) setCurrent(c, i); },
    });
  });
  if (document.querySelector('.hero')) {
    ScrollTrigger.create({ trigger: '.hero', start: 'top top', end: 'bottom 55%', onToggle: (self) => { if (self.isActive) setCurrent(null, -1); } });
  }

  // fullscreen menu
  if (menu && btn) {
    const items = $$('.menu__item', menu);
    const aside = $$('.menu__aside > *', menu);
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'creationInOut' } })
      .set(menu, { visibility: 'visible' })
      .to(menu, { clipPath: 'inset(0 0 0% 0)', duration: reduced ? 0.01 : 0.9 });
    if (items.length) tl.from(items, { yPercent: 120, opacity: 0, stagger: 0.035, duration: reduced ? 0.01 : 0.9, ease: 'creation' }, '-=0.45');
    if (aside.length) tl.from(aside, { opacity: 0, y: 20, stagger: 0.08, duration: reduced ? 0.01 : 0.6 }, '-=0.6');
    const open = () => {
      document.body.classList.add('menu-open');
      menu.classList.add('is-open');
      btn.setAttribute('aria-expanded', 'true');
      menu.removeAttribute('inert');
      window.__site?.lenis?.stop();
      tl.timeScale(1).play();
      items[0]?.querySelector('a')?.focus({ preventScroll: true });
    };
    const close = () => {
      document.body.classList.remove('menu-open');
      btn.setAttribute('aria-expanded', 'false');
      menu.setAttribute('inert', '');
      window.__site?.lenis?.start();
      tl.timeScale(1.6).reverse();
      tl.eventCallback('onReverseComplete', () => { menu.classList.remove('is-open'); gsap.set(menu, { visibility: 'hidden' }); });
    };
    menu.setAttribute('inert', '');
    btn.addEventListener('click', () => (btn.getAttribute('aria-expanded') === 'true' ? close() : open()));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') { close(); btn.focus(); } });
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
    items.forEach((it) => {
      const a = it.querySelector('a');
      const show = () => { if (preview) preview.textContent = a.dataset.preview || ''; };
      a.addEventListener('mouseenter', show);
      a.addEventListener('focus', show);
    });
  }
}
