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

  // hide nav on scroll down, show on scroll up. Below the top the brand mark rests (base.css) and turns
  // a little with the scroll instead (deltas only, capped, so jumps never spin it wildly)
  let lastY = 0, twist = 0;
  const mark = reduced ? null : $('.brand__mark');
  ScrollTrigger.create({
    start: 0, end: 'max',
    onUpdate(self) {
      const y = self.scroll();
      nav?.classList.toggle('is-scrolled', y > 40);
      if (!document.body.classList.contains('menu-open')) nav?.classList.toggle('is-hidden', y > lastY && y > 400);
      if (mark) {
        twist = (twist + Math.max(-400, Math.min(400, y - lastY)) * 0.025) % 360;
        mark.style.rotate = `${twist.toFixed(2)}deg`;
      }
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
  // The current section is the last one (hero, act interlude or chapter) whose top has passed 55 % of
  // the viewport. Positions are measured on every ScrollTrigger refresh, so jumps (menu, palette,
  // deep links) and lazily created pins always resolve to the right label.
  const total = String(chapters.length).padStart(2, '0');
  const marks = $$('main > section').map((s) => ({
    s, chapter: s.classList.contains('chapter') && s.id ? chapters.indexOf(s) : -1,
    act: s.classList.contains('interlude') ? (s.getAttribute('aria-label') || '').split(':') : null,
  }));
  let tops = [];
  let current = null;
  const measure = () => { tops = marks.map((m) => m.s.getBoundingClientRect().top + window.scrollY); };
  const setCurrent = (m) => {
    if (m === current) return;
    current = m;
    const i = m ? m.chapter : -1;
    const c = i >= 0 ? chapters[i] : null;
    let num = `00 / ${total}`, label = 'Creation';
    if (c) { num = `${String(i + 1).padStart(2, '0')} / ${total}`; label = c.dataset.title || c.id; }
    else if (m?.act) { num = (m.act[0] || '').trim(); label = (m.act[1] || '').trim() || 'Creation'; }
    if (chapterNum) chapterNum.textContent = num;
    if (chapterLabel) chapterLabel.textContent = label;
    railLinks.forEach((a, sec) => a.classList.toggle('is-active', sec === c));
    const accent = (c || m?.s)?.dataset.accent;
    if (accent) {
      document.documentElement.style.setProperty('--accent', `var(--${accent})`);
      document.documentElement.style.setProperty('--accent-rgb', `var(--${accent}-rgb)`);
    }
  };
  const update = (y = window.scrollY) => {
    if (!tops.length) return;
    const probe = y + window.innerHeight * 0.55;
    let k = -1;
    for (let j = 0; j < tops.length; j++) { if (tops[j] <= probe) k = j; else break; }
    setCurrent(k >= 0 ? marks[k] : null);
  };
  if (chapters.length) {
    ScrollTrigger.addEventListener('refresh', () => { measure(); update(); });
    measure();
    ScrollTrigger.create({ start: 0, end: 'max', onUpdate: (self) => update(self.scroll()) });
    update();
  } else if (document.body.classList.contains('page-404')) {
    if (chapterNum) chapterNum.textContent = '404';
    if (chapterLabel) chapterLabel.textContent = 'Signal lost';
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
