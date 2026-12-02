// Shared by the chapter modules 01–13: a chapter that is far from the visitor stays idle.
//
// Every chapter module is imported and initialised early (idle time after boot, or all at once when the
// menu, the palette, a deep link or a result card jumps down the page), usually far from the viewport.
// These helpers keep that cheap:
//
//   whenNear(el, fn, { margin = 1 })   run fn once, when el comes within `margin` viewports of the screen:
//                                      heavy builds (heat maps, precomputation, layer bitmaps) wait for it
//   onceOnScreen(ST, el, start, fn[, vars])  a once-only ScrollTrigger at `start` that only fires while el
//                                      is really on screen: a jump that passes over the element leaves the
//                                      animation for the visitor's return instead of playing it off screen
//                                      (vars: extra ScrollTrigger options, e.g. pinnedContainer)
//   landing(el, margin = 0)            is el within `margin` viewports of the screen where the current
//                                      scroll stops? IntersectionObserver callbacks that start something
//                                      ("play when seen") check it, so a jump flying past does not start it
//   watchNear(ST, el, onChange, { margin = 1 })  onChange(true / false) as el comes within / leaves
//                                      `margin` viewports; decided in the scroll update itself, before the
//                                      frame is painted, so layout work done on arrival is never a frame
//                                      late (an instant deep-link jump included). Returns { near, kill() }.
//
// A jump is a Lenis scroll animation (scrollTo): while one runs, "near" and "on screen" are judged where it
// is going to stop, so a jump that only flies past a chapter never wakes it. Ordinary scrolling (wheel,
// touch, keys) stops a few hundred pixels ahead at most and behaves exactly as without these helpers.

/** Pixels the page still has to travel (a Lenis jump or smooth scroll in progress), else 0. */
function travel() {
  const a = window.__site?.lenis?.animate;
  return a && a.isRunning && Number.isFinite(a.to) ? a.to - window.scrollY : 0;
}

/** Is el within m viewports of the screen after the page has scrolled dy further? */
function within(el, m, dy = 0) {
  const r = el.getBoundingClientRect(), H = window.innerHeight, pad = H * m;
  return r.width + r.height > 0 && r.bottom - dy > -pad && r.top - dy < H + pad;
}

export function landing(el, margin = 0) { return within(el, margin, travel()); }

export function whenNear(el, fn, { margin = 1 } = {}) {
  let done = !el, inside = false, timer = 0, io = null;
  const check = () => {
    timer = 0;
    if (done || !inside) return;
    // flying past (or not quite there yet): look again shortly, the observer stops the polling once it leaves
    if (!within(el, margin, travel())) { timer = setTimeout(check, 150); return; }
    done = true; io.disconnect();
    fn();
  };
  if (!done) {
    io = new IntersectionObserver((entries) => {
      inside = entries[entries.length - 1].isIntersecting;
      if (!inside) { clearTimeout(timer); timer = 0; } else if (!timer) check();
    }, { rootMargin: `${Math.round(margin * 100)}% 0px` });
    io.observe(el);
  }
  return { cancel() { done = true; io?.disconnect(); clearTimeout(timer); } };
}

export function onceOnScreen(ST, el, start, fn, vars = {}) {
  let st = null, done = false;
  const fire = (self) => {
    if (done || !self.isActive || !within(el, 0) || !within(el, 0, travel())) return;
    done = true;
    st?.kill(); st = null;
    fn();
  };
  // active from `start` until the element's bottom has left the top of the viewport: coming back up after a
  // jump starts the animation as soon as the element shows again
  // (refreshed after every other trigger: pins above or inside the element have their spacing by then)
  st = ST.create({ refreshPriority: -1, ...vars, trigger: el, start, end: 'bottom top', onToggle: fire, onUpdate: fire });
  if (done) { st.kill(); st = null; }
  return { kill() { done = true; st?.kill(); st = null; } };
}

export function watchNear(ST, el, onChange, { margin = 1 } = {}) {
  let near = false;
  const pct = Math.round(margin * 100);
  const check = (self) => {
    const act = self.isActive;
    if (act === near) return;
    if (act && !within(el, margin, travel())) return; // a jump flying past: decided on a later update
    near = act;
    onChange(near);
  };
  const st = ST.create({ trigger: el, start: `top bottom+=${pct}%`, end: `bottom top-=${pct}%`, refreshPriority: -1, onToggle: check, onUpdate: check, onRefresh: check });
  check(st);
  return { get near() { return near; }, kill() { st.kill(); } };
}
