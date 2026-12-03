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
  // a little with the scroll instead (deltas only, capped, so a jump never spins it wildly). A refresh
  // measures with the page scrolled to 0 and moves it back: those updates are not scrolling, and are skipped.
  let lastY = window.scrollY, twist = 0;
  const mark = reduced ? null : $('.brand__mark');
  ScrollTrigger.create({
    start: 0, end: 'max',
    onUpdate(self) {
      if (ScrollTrigger.isRefreshing) return;
      const y = self.scroll();
      nav?.classList.toggle('is-scrolled', y > 40);
      if (!document.body.classList.contains('menu-open')) nav?.classList.toggle('is-hidden', y > lastY && y > 400);
      if (mark && y !== lastY) {
        twist = (twist + Math.max(-120, Math.min(120, y - lastY)) * 0.025) % 360;
        mark.style.rotate = `${twist.toFixed(2)}deg`;
      }
      lastY = y;
    },
  });
  ScrollTrigger.addEventListener('refresh', () => { lastY = window.scrollY; nav?.classList.toggle('is-scrolled', lastY > 40); });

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
  // the viewport. Positions are measured on every ScrollTrigger refresh and whenever #main changes size
  // (chapters keep growing after a refresh: fonts, images, data, modules building their parts), so jumps
  // (menu, palette, deep links), lazily created pins and late growth always resolve to the right label.
  // A section pinned as a whole is measured by its pin-spacer, which holds its place in the page.
  const total = String(chapters.length).padStart(2, '0');
  const marks = $$('main > section').map((s) => ({
    s, chapter: s.classList.contains('chapter') && s.id ? chapters.indexOf(s) : -1,
    act: s.classList.contains('interlude') ? (s.getAttribute('aria-label') || '').split(':') : null,
  }));
  let tops = [];
  let current = null;
  const box = (s) => (s.parentElement?.classList.contains('pin-spacer') ? s.parentElement : s);
  const measure = () => { tops = marks.map((m) => box(m.s).getBoundingClientRect().top + window.scrollY); };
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
    railLinks.forEach((a, sec) => {
      a.classList.toggle('is-active', sec === c);
      if (sec === c) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
    });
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
    const main = document.getElementById('main');
    if (main && window.ResizeObserver) new ResizeObserver(() => { measure(); update(); }).observe(main);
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
    // While the menu is open it keeps the focus: everything else on the page (the skip link, the rest of the bar,
    // the rail, the chapters, the footer) is inert, so Tab and Shift+Tab move between the Index button and the
    // menu's links only (Escape closes it and hands the focus back to the button).
    let benched = [];
    const bench = () => {
      const rest = Array.from(document.body.children).filter((n) => n !== menu && n !== nav && !n.matches('script, .palette, .cursor'));
      const bar = nav ? Array.from(nav.querySelectorAll('.brand, .nav__center, .nav__right > *')).filter((n) => n !== btn) : [];
      benched = [...rest, ...bar].filter((n) => !n.inert);
      benched.forEach((n) => { n.inert = true; });
    };
    const unbench = () => { benched.forEach((n) => { n.inert = false; }); benched = []; };
    const open = () => {
      document.body.classList.add('menu-open');
      menu.classList.add('is-open');
      btn.setAttribute('aria-expanded', 'true');
      menu.removeAttribute('inert');
      bench();
      window.__site?.lenis?.stop();
      tl.timeScale(1).play();
      items[0]?.querySelector('a')?.focus({ preventScroll: true });
    };
    const close = () => {
      document.body.classList.remove('menu-open');
      btn.setAttribute('aria-expanded', 'false');
      menu.setAttribute('inert', '');
      unbench();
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
