// Shared by the chapter modules: a chapter that is far from the visitor stays idle. The helpers live in core
// (core/onscreen.js), where the page's own reveals use them too; this file re-exports them for the chapters.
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
//                                      scroll stops?
//   seen(els, fn, { once = true, ...io })  "play when seen": fn(el) when el comes into view (IntersectionObserver
//                                      options io: threshold, rootMargin) where the scroll is going to stop. An
//                                      element a jump is flying over is looked at again every 150 ms while it is
//                                      in view, so a jump that ends over it (it lands there, or a touch stops it
//                                      mid-flight) still plays it. once: false calls fn on every entry into view.
//                                      Returns { disconnect() }.
//   watchNear(ST, el, onChange, { margin = 1 })  onChange(true / false) as el comes within / leaves
//                                      `margin` viewports; decided in the scroll update itself, before the
//                                      frame is painted, so layout work done on arrival is never a frame
//                                      late (an instant deep-link jump included). Returns { near, kill() }.
//
// A jump is a Lenis scroll animation (scrollTo): while one runs, "near" and "on screen" are judged where it
// is going to stop, so a jump that only flies past a chapter never wakes it. A jump that moves the page
// frame by frame without Lenis's animation (the experiments chapter homing in on a result card) is
// recognised by its steps: while the last two frames each moved the page by more than a third of a
// viewport nothing is landing, and the helpers look again shortly; such a script can also say where it is
// going (window.__site.flightTo, a scroll position, while it travels; null when it stops). An instant jump
// is a single step and is already where it stops. Ordinary scrolling (wheel, touch, keys) stops a few
// hundred pixels ahead at most, moves in smaller steps, and behaves exactly as without these helpers.

export { whenNear, onceOnScreen, landing, seen, watchNear } from '../core/onscreen.js';
