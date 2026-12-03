// Custom cursor: a dot plus a lagging ring that grows over interactive
// elements and can show a short label (data-cursor="drag" / "open" / …).

import { isTouch, prefersReducedMotion } from './utils.js';

export function initCursor() {
  if (isTouch()) return null;
  const root = document.createElement('div');
  root.className = 'cursor is-hidden';
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = '<div class="cursor__ring"><span class="cursor__label"></span></div><div class="cursor__dot"></div>';
  document.body.append(root);
  document.documentElement.classList.add('has-cursor');
  const ring = root.querySelector('.cursor__ring');
  const dot = root.querySelector('.cursor__dot');
  const label = root.querySelector('.cursor__label');
  const reduced = prefersReducedMotion();

  let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y, raf = 0;
  const interactive = 'a, button, [role="button"], input, select, label, summary, [data-cursor]';

  // the ring eases towards the pointer; once it has caught up the loop stops (no frame work at rest)
  // and the next pointermove starts it again
  const tick = () => {
    rx += (x - rx) * 0.18; ry += (y - ry) * 0.18;
    if (Math.abs(x - rx) < 0.05 && Math.abs(y - ry) < 0.05) { rx = x; ry = y; raf = 0; } else raf = requestAnimationFrame(tick);
    ring.style.transform = `translate3d(${rx.toFixed(2)}px, ${ry.toFixed(2)}px, 0)`;
  };

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    x = e.clientX; y = e.clientY;
    root.classList.remove('is-hidden');
    dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    if (reduced) ring.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    else if (!raf) raf = requestAnimationFrame(tick);
  }, { passive: true });
  document.addEventListener('pointerleave', () => root.classList.add('is-hidden'));
  window.addEventListener('pointerdown', () => root.classList.add('is-down'));
  window.addEventListener('pointerup', () => root.classList.remove('is-down'));

  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest?.(interactive);
    if (!t) return;
    const text = t.dataset.cursor || (t.matches('a[href^="http"]') ? 'open' : '');
    label.textContent = text && text !== 'none' ? text : '';
    root.classList.toggle('is-hover', text !== 'none');
  });
  document.addEventListener('pointerout', (e) => {
    const t = e.target.closest?.(interactive);
    if (!t) return;
    if (e.relatedTarget && t.contains(e.relatedTarget)) return;
    root.classList.remove('is-hover');
  });

  // A modal dialog (the figure lightboxes: the browser's top layer) or the palette (z 130) lies above the cursor's
  // layer, so the cursor would move under it: while one is open the system pointer is back and the custom one hides.
  const overlay = () => !!document.querySelector('dialog[open], .palette:not([hidden])');
  let off = false;
  const sync = () => {
    const o = overlay();
    if (o === off) return;
    off = o;
    document.documentElement.classList.toggle('has-cursor', !o);
    root.classList.toggle('is-off', o);
    if (o) root.classList.remove('is-hover', 'is-down');
  };
  const mo = new MutationObserver(sync);
  mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open', 'hidden'] });

  if (!reduced) raf = requestAnimationFrame(tick);
  return { destroy() { cancelAnimationFrame(raf); raf = 0; mo.disconnect(); root.remove(); } };
}
