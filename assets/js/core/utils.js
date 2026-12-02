// Shared helpers for every module of the site.

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (v - a) / (b - a);
export const map = (v, a, b, c, d) => c + (d - c) * clamp(invLerp(a, b, v));
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const TAU = Math.PI * 2;

export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isTouch = () =>
  typeof matchMedia === 'function' && matchMedia('(hover: none), (pointer: coarse)').matches;
export const isSmall = () => innerWidth < 760;

/** "Pause motion" (the nav button, core/pause.js) sets html.motion-paused: loops that run on their own (marquees,
 *  the hero, createStage loops, CSS animations) stop, and run again only for a moment after the visitor
 *  interacts with them. The window event "creation:motion" (detail.paused) says when it changes. */
export const motionPaused = () => document.documentElement.classList.contains('motion-paused');
export function onMotionChange(fn) {
  const h = (e) => fn(!!e.detail?.paused);
  addEventListener('creation:motion', h);
  return () => removeEventListener('creation:motion', h);
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Read a CSS custom property from :root (or an element). */
export function cssVar(name, el = document.documentElement) {
  return getComputedStyle(el).getPropertyValue(name).trim();
}

/** Palette used by canvases (kept in sync with base.css tokens). */
export const C = {
  bg: '#04050a', ink: '#eef1fa', ink2: '#b9c0d6', ink3: '#7d86a3', ink4: '#737fa8', // ink4: >= 4.5:1 as text (was #4c5470)
  line: 'rgba(160,180,255,0.12)', lineStrong: 'rgba(160,180,255,0.24)',
  cyan: '#4df3ff', violet: '#8c6bff', magenta: '#ff4fd8', lime: '#c3ff4a', amber: '#ffb547', red: '#ff5d6c',
};
export const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
/** Interpolate along the cyan → violet → magenta signal gradient (t in [0,1]). */
export function signal(t, a = 1) {
  const stops = [[77, 243, 255], [140, 107, 255], [255, 79, 216]];
  t = clamp(t) * 2;
  const i = Math.min(1, Math.floor(t));
  const f = t - i;
  const c = stops[i].map((v, k) => Math.round(lerp(v, stops[i + 1][k], f)));
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'html') node.innerHTML = v;
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) if (c != null) node.append(c.nodeType ? c : document.createTextNode(c));
  return node;
}

export const fmt = (v, d = 4) => {
  if (v == null || Number.isNaN(v)) return '–';
  if (Math.abs(v) >= 1000) return Math.round(v).toLocaleString('en-US');
  if (v !== 0 && Math.abs(v) < 1e-3) return v.toExponential(2);
  return Number(v).toFixed(d);
};

export function debounce(fn, ms = 150) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/** Binomial coefficient (exact for the sizes used on this site). */
export function choose(n, k) {
  if (k < 0 || k > n) return 0;
  k = Math.min(k, n - k);
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

/** Tooltip singleton for canvases: tip.show(x, y, html) / tip.hide(). */
export const tip = (() => {
  let node = null;
  const ensure = () => {
    if (!node) {
      node = el('div', { class: 'tip', role: 'status', 'aria-live': 'polite' });
      document.body.append(node);
      // a tooltip belongs to the point it was shown for: hide it once the page scrolls away
      addEventListener('scroll', () => { if (node.classList.contains('is-on')) node.classList.remove('is-on'); }, { passive: true });
    }
    return node;
  };
  const M = 8; // viewport margin
  return {
    /** placement: 'top' (default, above the point), 'bottom', 'left' or 'right'; kept inside the viewport */
    show(x, y, html, placement = 'top') {
      const n = ensure();
      if (n.innerHTML !== html) n.innerHTML = html;
      n.style.left = '0px'; n.style.top = '0px'; // measure with the whole viewport available
      const w = n.offsetWidth, h = n.offsetHeight, W = document.documentElement.clientWidth, H = innerHeight;
      let place = placement;
      if (place === 'top' && y - h - 14 < M) place = 'bottom';
      else if (place === 'bottom' && y + h + 16 > H - M && y - h - 14 >= M) place = 'top';
      else if (place === 'right' && x + w + 16 > W - M) place = 'left';
      else if (place === 'left' && x - w - 16 < M) place = 'right';
      if (place === 'top' || place === 'bottom') x = clamp(x, M + w / 2, Math.max(M + w / 2, W - M - w / 2));
      else y = clamp(y, M + h / 2, Math.max(M + h / 2, H - M - h / 2));
      n.style.left = `${x}px`; n.style.top = `${y}px`;
      n.dataset.place = place; n.classList.add('is-on');
    },
    hide() { if (node) node.classList.remove('is-on'); },
  };
})();

/** Update the filled part of a range input (CSS var --pct). */
export function paintRange(input) {
  const min = +input.min || 0, max = +input.max || 100;
  input.style.setProperty('--pct', `${((+input.value - min) / (max - min)) * 100}%`);
}
export function bindRange(input, out, onInput, format = (v) => v) {
  const apply = () => { paintRange(input); if (out) out.textContent = format(+input.value); onInput?.(+input.value); };
  input.addEventListener('input', apply);
  apply();
  return apply;
}

/** Segmented control: <div class="seg"><button data-value>…</div>. */
export function bindSeg(seg, onChange) {
  const buttons = $$('button', seg);
  let thumb = $('.seg__thumb', seg);
  if (!thumb) { thumb = el('span', { class: 'seg__thumb', 'aria-hidden': 'true' }); seg.prepend(thumb); }
  const place = (b) => {
    thumb.style.width = `${b.offsetWidth}px`;
    thumb.style.transform = `translateX(${b.offsetLeft - 3}px)`;
  };
  const select = (b, emit = true) => {
    buttons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    place(b);
    if (emit) onChange?.(b.dataset.value, b);
  };
  buttons.forEach((b) => b.addEventListener('click', () => select(b)));
  const initial = buttons.find((b) => b.getAttribute('aria-pressed') === 'true') || buttons[0];
  requestAnimationFrame(() => select(initial, false));
  new ResizeObserver(() => { const cur = buttons.find((b) => b.getAttribute('aria-pressed') === 'true'); if (cur) place(cur); }).observe(seg);
  return { select: (v) => { const b = buttons.find((x) => x.dataset.value === v); if (b) select(b); } };
}

/** Animate a number in an element (respects reduced motion). */
export function countTo(node, to, { duration = 1.6, decimals = 0, prefix = '', suffix = '' } = {}) {
  const from = 0;
  const g = window.gsap;
  const render = (v) => {
    node.textContent = `${prefix}${decimals ? v.toFixed(decimals) : Math.round(v).toLocaleString('en-US')}${suffix}`;
  };
  if (!g || prefersReducedMotion()) { render(to); return; }
  const o = { v: from };
  g.to(o, { v: to, duration, ease: 'power3.out', onUpdate: () => render(o.v) });
}
