// A HiDPI 2D canvas "stage" with resize handling, pointer tracking and a
// render loop that only runs while the stage is on screen and the tab is visible.
//
//   const s = createStage(container, { draw(ctx, t, dt, s) {...}, onResize(s) {...} });
//   s.w, s.h (CSS px), s.dpr, s.ctx, s.pointer {x, y, inside, down}, s.invalidate(), s.destroy()
//
// draw() receives seconds since start (t) and frame delta (dt, capped). With
// { continuous: false } the stage only redraws after invalidate() calls.
// While motion is paused (the nav's "Pause motion", core/pause.js) a continuous stage draws on invalidate() only,
// and runs its loop just for a few seconds after the visitor interacts with it or with its chapter's controls.
// s.awake() says whether motion may run now (not paused, or paused and in that moment after an interaction):
// a chapter that runs a loop of its own beside the stage (explorer, library) asks it every frame.

import { prefersReducedMotion, motionPaused, onMotionChange } from './utils.js';

export function createStage(container, opts = {}) {
  const {
    draw, onResize, onPointer, continuous = true, maxDpr = 2, className = 'stage__canvas', canvas: given,
  } = opts;
  const canvas = given || document.createElement('canvas');
  if (!given) { canvas.className = className; container.append(canvas); }
  canvas.setAttribute('role', canvas.getAttribute('role') || 'img');
  const ctx = canvas.getContext('2d');
  const s = {
    canvas, ctx, w: 1, h: 1, dpr: 1, t: 0, frame: 0, visible: false, running: false,
    reduced: prefersReducedMotion(),
    pointer: { x: -1e4, y: -1e4, inside: false, down: false, vx: 0, vy: 0 },
    invalidate() { dirty = true; if (!s.running) requestAnimationFrame(oneShot); },
    destroy,
  };
  let dirty = true, raf = 0, last = 0, start = performance.now(), ready = false, wakeUntil = 0;
  const awake = () => !motionPaused() || s.pointer.down || performance.now() < wakeUntil;
  s.awake = awake;

  function resize() {
    // layout size (clientWidth/Height) is immune to CSS transforms such as reveal scales
    const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(canvas.clientWidth)), h = Math.max(1, Math.round(canvas.clientHeight));
    if (w === s.w && h === s.h && dpr === s.dpr) return;
    s.w = w; s.h = h; s.dpr = dpr;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    onResize?.(s);
    // resizing cleared the bitmap: redraw now, not on the next frame (no blank flash). Skipped for the
    // first sizing inside createStage, when the module's own variables may not exist yet.
    if (ready && s.visible) { try { render(performance.now()); } catch (err) { console.error(err); } }
    s.invalidate();
  }

  function render(now) {
    // the first rAF timestamp after play() can precede performance.now(): never hand out dt <= 0
    const raw = (now - last) / 1000;
    const dt = raw > 0 ? Math.min(0.05, raw) : 0.016;
    last = now;
    s.t = (now - start) / 1000;
    s.frame++;
    ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    draw?.(ctx, s.t, dt, s);
    dirty = false;
  }
  function loop(now) {
    if (!s.running) return;
    render(now);
    if (!awake()) { pause(); return; } // motion paused: the moment after an interaction is over
    raf = requestAnimationFrame(loop);
  }
  function oneShot(now) { if (dirty && !s.running) { last = now; render(now); } }

  function play() {
    if (s.running || !s.visible || document.hidden) return;
    if (!continuous || s.reduced || !awake()) { s.invalidate(); return; }
    s.running = true; last = performance.now(); raf = requestAnimationFrame(loop);
  }
  function pause() { s.running = false; cancelAnimationFrame(raf); }
  s.play = play; s.pause = pause;
  // motion paused: an interaction lets the loop run for `ms` (what it set going plays out, then the stage rests)
  function wake(ms) {
    if (!motionPaused()) return;
    wakeUntil = Math.max(wakeUntil, performance.now() + ms);
    play();
  }
  const offMotion = onMotionChange((paused) => { if (!paused) play(); });
  // the chapter's own controls (buttons, sliders, keys) drive this stage too
  const scope = container.closest?.('section') || container;
  const onControl = () => wake(6000);
  const CONTROL = ['pointerdown', 'keydown', 'input', 'change'];
  CONTROL.forEach((ev) => scope.addEventListener(ev, onControl, { capture: true, passive: true }));

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  // one batch can hold several entries for the same canvas (left and re-entered): the last one is current
  const io = new IntersectionObserver((entries) => {
    const e = entries[entries.length - 1];
    s.visible = e.isIntersecting;
    if (s.visible) play(); else pause();
  }, { rootMargin: '120px 0px' });
  io.observe(canvas);
  const onVis = () => (document.hidden ? pause() : play());
  document.addEventListener('visibilitychange', onVis);

  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    // map client coordinates through any CSS transform back to layout pixels
    const sx = r.width ? canvas.clientWidth / r.width : 1, sy = r.height ? canvas.clientHeight / r.height : 1;
    const x = (e.clientX - r.left) * sx, y = (e.clientY - r.top) * sy;
    s.pointer.vx = x - s.pointer.x; s.pointer.vy = y - s.pointer.y;
    s.pointer.x = x; s.pointer.y = y;
  };
  const pm = (e) => { local(e); s.pointer.inside = true; onPointer?.('move', s.pointer, e); wake(1500); if (!s.running) s.invalidate(); };
  const pd = (e) => { local(e); s.pointer.down = true; onPointer?.('down', s.pointer, e); wake(4000); s.invalidate(); };
  const pu = (e) => { const was = s.pointer.down; local(e); s.pointer.down = false; onPointer?.('up', s.pointer, e); if (was) wake(2500); s.invalidate(); };
  const pl = (e) => { s.pointer.inside = false; s.pointer.down = false; s.pointer.x = -1e4; s.pointer.y = -1e4; onPointer?.('leave', s.pointer, e); s.invalidate(); };
  canvas.addEventListener('pointermove', pm);
  canvas.addEventListener('pointerdown', pd);
  window.addEventListener('pointerup', pu);
  canvas.addEventListener('pointerleave', pl);

  function destroy() {
    pause(); ro.disconnect(); io.disconnect(); offMotion();
    CONTROL.forEach((ev) => scope.removeEventListener(ev, onControl, { capture: true }));
    document.removeEventListener('visibilitychange', onVis);
    canvas.removeEventListener('pointermove', pm); canvas.removeEventListener('pointerdown', pd);
    window.removeEventListener('pointerup', pu); canvas.removeEventListener('pointerleave', pl);
  }
  resize();
  ready = true;
  return s;
}

/** Draw a soft glowing dot (used for graph nodes). */
export function glowDot(ctx, x, y, r, color, glow = 18) {
  ctx.save();
  ctx.shadowColor = color; ctx.shadowBlur = glow;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Quadratic-curved directed edge with optional arrow head; returns the control point. */
export function curvedEdge(ctx, x1, y1, x2, y2, bend = 0.18, { arrow = false, head = 7 } = {}) {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const dx = x2 - x1, dy = y2 - y1;
  const cx = mx - dy * bend, cy = my + dx * bend;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cx, cy, x2, y2); ctx.stroke();
  if (arrow) {
    const t = 0.92;
    const px = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * cx + t * t * x2;
    const py = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * cy + t * t * y2;
    const ang = Math.atan2(y2 - py, x2 - px);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px - head * Math.cos(ang - 0.45), py - head * Math.sin(ang - 0.45));
    ctx.moveTo(px, py);
    ctx.lineTo(px - head * Math.cos(ang + 0.45), py - head * Math.sin(ang + 0.45));
    ctx.stroke();
  }
  return { cx, cy };
}

/** Point on a quadratic Bézier. */
export function qPoint(x1, y1, cx, cy, x2, y2, t) {
  const u = 1 - t;
  return [u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2];
}
