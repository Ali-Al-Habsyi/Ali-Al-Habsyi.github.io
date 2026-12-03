# Chapter guide — how a chapter of the CREATION site is built

The site is a static GitHub Pages site (no build server): `index.html` is assembled by
`node tools/build.mjs` from partials, and every chapter is an independent unit made of
**exactly three files** (plus optional data/images):

| File | Purpose |
| --- | --- |
| `src/partials/chapters/NN-<id>.html` | the chapter markup (one `<section>`), copy, equations, controls |
| `src/css/chapters/NN-<id>.css` | styles scoped to `#<id>` (prefix every selector with `#<id>`) |
| `assets/js/chapters/<id>.js` | the interactive module, lazy-loaded when the chapter nears the viewport |
| `assets/data/<id>/…`, `assets/img/<id>/…` | optional data / images owned by the chapter |

Never edit files outside your chapter (core JS, `src/css/base.css`, other chapters, `index.html`
by hand). If you need a core change, describe it in your final report instead.

## Section contract

```html
<section class="chapter" id="<id>" data-module="<id>" data-title="Short title"
         data-preview="One sentence shown in the menu." data-accent="cyan|violet|magenta|lime|amber">
  <div class="wrap">
    <header class="chapter__head">
      <div class="chapter__index"><span class="t-micro">Chapter</span><b>{{N}}</b></div>
      <div class="chapter__title">
        <p class="chapter__kicker t-micro" data-scramble>Kicker</p>
        <h2 class="t-display" data-split="lines">Title</h2>
      </div>
      <p class="chapter__lede t-lede" data-reveal="up">Lede…</p>
    </header>
    <div class="chapter__body"> … </div>
  </div>
</section>
```

`{{N}}` is replaced by the chapter number at build time. Omit `data-module` only if the chapter
has no script. `data-accent` recolours the global accent (`--accent`, `--accent-rgb`) while the
chapter is on screen.

## JavaScript module contract

```js
// assets/js/chapters/<id>.js
import { createStage } from '../core/stage.js';
import { C, rgba, signal, clamp, lerp, rng, bindRange, bindSeg, tip, fmt, el, $, $$ } from '../core/utils.js';
export default function init(section, ctx) {
  // ctx = { gsap, ScrollTrigger, lenis, reduced, initReveals }
  // build interactions; return { destroy() {} } (optional)
}
```

* **Canvas stages**: `createStage(container, { draw(ctx2d, t, dt, s) {}, onResize(s) {}, onPointer(type, p, e) {}, continuous })`
  gives a HiDPI 2D canvas (`s.w`, `s.h` in CSS px, `s.pointer`), resizes itself and only animates
  while on screen and the tab is visible. Use `continuous: false` + `s.invalidate()` for static
  diagrams. Also exported: `glowDot`, `curvedEdge`, `qPoint`.
* **WebGL**: `import * as THREE from 'three'` (and `'three-addons'`: EffectComposer, RenderPass,
  UnrealBloomPass, OutputPass, ShaderPass, AfterimagePass, OrbitControls, Line2/LineMaterial/
  LineGeometry, LineSegments2, mergeGeometries) works through the import map. At most one WebGL
  context per chapter, and only where 3D really adds something; 2D canvas/SVG is preferred. Pause it
  when off screen (IntersectionObserver), cap devicePixelRatio at 1.75.
* **GSAP** (`window.gsap`, `ScrollTrigger`, `Flip`, `DrawSVGPlugin`, `MotionPathPlugin`, `SplitText`,
  `ScrambleTextPlugin`, `Observer`) and **Lenis** (`ctx.lenis`, may be null) are global. Scroll-linked
  effects: `ctx.ScrollTrigger.create({ trigger: section, … })`; pinned sections are allowed (use
  `pin: true`, `anticipatePin: 1`), keep pin durations reasonable (≤ 250vh).
* **Reduced motion** (`ctx.reduced` true): no autoplaying loops; render a meaningful static frame;
  interactions still work.
* **Mobile**: everything must work at 390 px width with touch (pointer events); no horizontal page
  overflow; canvases must not trap vertical scrolling (CSS `touch-action: pan-y` is set on canvas;
  only set `touch-action: none` on an element if you implement dragging on it and it is small).
* **No errors**: zero console errors/warnings from your module, defensive against missing data.
* **Performance**: 60 fps target; no per-frame allocations in hot loops where avoidable; no
  layout reads inside rAF loops; throttle expensive recomputation.

## Design language

Dark, high-technology, editorial. Tokens (see `src/css/base.css`): background `--bg #04050a`,
ink `--ink #eef1fa`, `--ink-2..4` for secondary text; signal colours `--cyan #4df3ff`,
`--violet #8c6bff`, `--magenta #ff4fd8`, `--lime #c3ff4a`, `--amber #ffb547`, `--red #ff5d6c`;
gradient `--grad-signal` (cyan → violet → magenta). Canvas palette: `C` in `core/utils.js`,
`signal(t, alpha)` interpolates the gradient. Fonts: `--f-display` Unbounded (big titles, numbers),
`--f-head` Space Grotesk (UI, ledes), `--f-body` Inter (copy), `--f-mono` JetBrains Mono (labels,
data, HUDs — uppercase, letter-spaced, small).

Reusable classes: layout `.wrap`, `.chapter__body` (12-col grid) with `.col-text`, `.col-side`,
`.col-main`, `.col-wide`; typography `.t-display .t-h1 .t-h2 .t-h3 .t-lede .t-mono .t-micro .t-grad
.t-outline .t-dim`; `.prose`; components `.panel` (glass card, `.panel--pad`), `.stage` (dark canvas
frame; add `.stage__corner--tl/tr/bl/br` corners, `.stage__hud` bottom bar, `.stage__label`),
`.controls`, `.ctrl` + `.ctrl__label` (with `<output>`), `input[type=range]` (call `bindRange`),
`.btn`, `.btn--sm`, `.btn--ghost`, `.seg` (segmented control, call `bindSeg`), `.chip`, `.stats` +
`.stat` + `.stat__value` + `.stat__label`, `.pull` (quote with `<cite>`), `.eq` (+ `.eq__tag`),
`.figure`, `.marquee > .marquee__track > .marquee__item`, `.tip` (via `tip.show/hide`).

Declarative motion hooks (handled globally — just add attributes): `data-split="lines|words|chars"`,
`data-reveal="up|fade|scale|left|right|clip"` (+ `data-delay`), `data-stagger` (children cascade),
`data-scramble`, `data-count="1234"` (+ `data-decimals`, `data-prefix`, `data-suffix`),
`data-parallax="0.15"`, `data-magnetic`, `data-cursor="label"` (custom cursor label on hover).
The five reveals (split, reveal, stagger, scramble, count) play when their element is on screen and the
page is not flying past it (see "Jumps, holds and reveals" below).

Quality bar: an awwwards "Site of the Day". Every chapter needs a strong, beautiful, *explanatory*
interactive centrepiece with plenty of purposeful motion (things that flow, pulse, converge, grow),
rich hover/press micro-interactions, a clear HUD with live numbers, and impeccable typography and
spacing. Motion must explain the concept, not decorate it.

## Content rules

* Base every statement on the three source repositories (the rules for Claude-CCycleI-2-Result1 are
  under Act V below):
  `/home/user/ali-al-habsyi/claude-ccyclei-2` (Claude-CCycleI-2) and
  `/home/user/ali-al-habsyi/creation-ccyclei-24-prime` (Creation-CCycleI-24-PRIME). Read the relevant
  pages yourself (`pdftotext -layout "<pdf>" - | grep -n -i "<term>"`, then read around the hits;
  render pages with `pdftoppm -png -r 70 -f N -l N` and view them for diagrams/maths).
* Quotes are verbatim (keep the author's spelling) and cite document + page, e.g.
  `<cite>WORMPROPAGATION_PRIME · p. 7</cite>`. Numbers carry their source file.
* Mathematics in `<tex>…</tex>` (inline) or `<tex display>…</tex>` (display); escape `<`, `>`, `&`
  inside as `&lt;`, `&gt;`, `&amp;`. KaTeX renders at build time; build fails on invalid TeX.
* Use the documents' own terminology and notation. No invented claims; when the site simulates
  something (an illustrative model running in the browser), say so in the HUD or caption
  ("illustrative simulation").

## Checking your chapter

```bash
node tools/build.mjs --only <id>            # writes _dev-<id>.html (your chapter alone)
node tools/check.cjs --page _dev-<id>.html --out .tmp/<id>            # desktop 1440×900
node tools/check.cjs --page _dev-<id>.html --out .tmp/<id> --mobile   # 390×844 touch
node tools/check.cjs --page _dev-<id>.html --out .tmp/<id> --reduced  # reduced motion
```

```bash
python3 tools/quotes.py                     # every quotation on the site vs. the PDF text
```

`tools/quotes.py` reads the per-page PDF text in `.tmp/research/txt` and reports quotations that are
not verbatim, or that sit on another page or in another document than their citation says
(matching ignores case, punctuation and PDF layout noise, so a flagged quote is a real mismatch).

Look at the screenshots (Read tool) and iterate until it is excellent and error-free. Also run
`node tools/build.mjs` (full build) once at the end to make sure the whole page still builds.

## Lessons from the first chapters (read these)

* **Sticky inside the 12-column grid**: a `position: sticky` item in `.chapter__body` sticks across
  the whole grid, not its row. Give each sticky row its own `.chapter__body`.
* **Pins**: pinned ScrollTriggers created by lazy modules are sorted and refreshed by the core; all
  modules are also loaded in idle time right after boot. Do not call `ScrollTrigger.refresh()` in
  loops; one call after creating your pins is enough.
* **Canvas stages**: `createStage` measures the layout box, so reveal scales no longer blur it — but
  avoid `backdrop-filter` panels on top of animated canvases (expensive).
* **Tooltips**: `tip.show(x, y, html, placement)` with placement `top|bottom|left|right`.
* **`[hidden]`** always wins (`display: none !important`).
* **Symbols**: arrows (←, →, ↔, ⇄), ▽, ∇, ⊕, ≡ and Greek letters render in Noto Sans Math, which
  matches the type well; superscript/subscript digits (⁰, ₁) fall back to system fonts — prefer
  `<sup>`/`<sub>` or `<tex>`.
* **Command palette**: add `data-palette="Label|One-line description"` to notable sub-sections or
  interactive panels so the ⌘K palette can jump to them.
* **Tooltips (core)**: `tip.show` now keeps the tooltip inside the viewport (flips top↔bottom,
  left↔right, clamps x/y) and hides it when the page scrolls — no per-chapter clamping needed.
* **Touch and `'leave'`**: on touch screens the canvas fires `pointerleave` right after every tap.
  If a tap should keep a tooltip or selection, ignore `'leave'` when `e.pointerType === 'touch'`.
* **`'up'`** is reported for a pointer release anywhere in the window; track whether the press
  started on your canvas yourself if it matters.
* **`createStage` calls `onResize` synchronously** (before it returns), so the callback must not
  use the returned stage object or `const`s declared after the call.
* **Uppercase UI text** (`.t-micro`, `.ctrl__label`, `.stage__hud`, `.chip`, `.btn--sm`) turns ϕ
  into Φ, λ into Λ: wrap symbols in `<span class="nocase">…</span>` (or use `<tex>`).
* **`.sr-only` on a `<table>`** widens the page (tables ignore the 1 px width): wrap the table in a
  `<div class="sr-only">` instead.
* **No CSS `transition: transform`** on an element that also uses `data-reveal`/`data-stagger`:
  it fights the reveal tween and leaves the element stuck part-way.
* **`.marquee__item`** is `inline-flex` with a 3rem gap: wrap mixed content (e.g. `D<sub>1</sub>`)
  in one `<span>` so it does not split apart.
* **`data-cursor` on a canvas** turns the cursor into a large disc that hides canvas targets; use
  `data-cursor="none"` there.
* **`bindSeg(...).select(v)`** always fires the change handler; guard re-entrancy yourself.
* **check.cjs** names `--reduced` screenshots `…-desktop-reduced-…` / `…-mobile-reduced-…`, and its
  overflow list ignores content clipped by an ancestor (`node tools/overflow.cjs` finds the culprit).
* **Stage lifecycle (core)**: a stage redraws synchronously after every resize (not after the first
  sizing inside `createStage`), and its visibility observer reads the latest entry of a batch, so a
  canvas that leaves and re-enters the viewport quickly never stays paused. In your own
  `IntersectionObserver` callbacks, read `entries[entries.length - 1]`, not `([e])`.
* **A page at rest renders (almost) no frames** (core): Lenis runs on GSAP's ticker only while a scroll
  animates, GSAP's ticker sleeps half a second after the last tween, marquees loop on the compositor (a
  Web Animation of `translate`), the cursor ring stops once it has caught up and the film grain is
  static; what remains is ScrollTrigger's own check four times a second. Keep it that way: animate only
  while visible (`createStage` does), no permanent `gsap.ticker` listeners or `requestAnimationFrame`
  loops, no `repeat: -1` tweens off screen, and prefer `transform`/`opacity` for loops that stay on
  screen (a loop of `background-position`, or of anything inside an SVG, repaints in every frame).
* **Layout stability** (core): what a chapter fills in after its start (a heading or chips from fetched
  data, a chart drawn as it comes near, a readout that wraps to two lines) moves everything below it. The
  core keeps the reader's place through jumps, deep links, chapter starts and resizes, but not for a reader
  at rest while a part fills in later: give such a part its final size in the markup or CSS (the start
  instance's text, a `min-height`), and keep a readout's longest value on one line where it must not wrap.
* **`.is-far`** (core): infinite CSS loops are paused off screen (sections, and the blocks and block
  children of a section that hold a loop). One-shot CSS animations are not kept paused: under an
  element that leaves the screen, or starting under one, they run to their end at once (one with a
  delay at the next change of the observer). So do not rely on a one-shot CSS animation waiting until
  it is seen; start it from a ScrollTrigger or an observer instead.
  Prefer `background-color` to the `background` shorthand in `@keyframes` (Chromium repaints the whole
  page in every frame while such an animation is paused).

## Jumps, holds and reveals (core)

**Jumps.** Move the page to an element with `scrollToTarget(el, { offset, immediate, hold })` from
`core/motion.js` (the menu, the palette with `offset: -90`, in-page links, J / K, deep links with
`immediate: true`, chapter buttons such as reality's `offset: -70`). The element's top lands below its
`scroll-margin-top`, less the offset, exactly (within a pixel), however the page changes while it flies or
afterwards. The root's `scroll-padding-top` (the bar's height, for the browser's focus scrolling: see "Focus,
keyboard and motion" below) is not part of it, so a chapter lands at the top of the screen. After the jump the
focus moves to the target (`focusTarget`, below):

* The flight starts at once, one movement (1.6 s, ease-out). Chapters that have not started yet wait while
  it flies (`window.__site.holdChapterStarts()`, `core/chapters.js`): a chapter's start is a long task that
  would cost the flight its frames, and nothing the flight passes changes size under it. They start once it
  has landed, in page order, one per task (at the latest 8 s after the flight began).
* In flight, whenever `#main` changes size or a ScrollTrigger refresh moves the pins, the flight is aimed
  again in the time it had left (a target already on screen keeps its place, the flight its course, as
  scroll anchoring would). A landing that still missed glides the rest of the way (at most three times,
  while it gets closer, never past either end of the page).
* The flight is the visitor's as soon as Lenis animates anything else or stops (a wheel, a touch that
  scrolls, the menu or the palette opening, a chapter's own `lenis.scrollTo`), or a key that scrolls the
  page (arrows, Page Up / Down, Home, End, space) is pressed outside a field and not kept by a control: it
  stops where it is and the key scrolls from there. A tap, a click or Tab leave it alone.
* After landing, the target is held where it landed (`holdPlace`) for `hold` ms (5 s; deep links 15 s),
  counted from the moment every chapter has started: content above it that changes size (chapters
  starting, fonts, images, data a chapter fills in, a refresh) moves the page with it before the frame is
  painted. The hold corrects when `#main` resizes, at every refresh, right after each chapter's start, at the
  end of any task that changed `#main`'s content (a MutationObserver) and once per frame before the layout
  (GSAP's ticker, only while a hold lasts: nothing runs once it is over), so a change made in a task or after
  a frame's layout never shows. The hold lets go
  at once at any input (wheel, touch, a key, a pointer), when anything else moves the page (the scrollbar,
  find in page, a chapter scrolling by itself; also when a correction finds the page moved before that
  scroll's event came) and when a newer jump starts; it never pulls the page back from someone else. The
  browser's own scroll anchoring is paused while a jump flies or is held (on this
  page it can pick an element that a pin refresh moves and throw the page by thousands of pixels); the
  guidance makes the same corrections exactly.
* A newer jump always wins, also over an older one that still waits (a result card waits for chapter 15).
* Reduced motion (no Lenis): the jump is instant, then held the same way.
* `holdPlace(node, { ms, ready })` is exported for the same hold without a jump (it returns `{ stop() }`);
  `cancelJump()` ends any guidance and every hold and voids jumps that still wait.

**Deep links and hash changes** (`app.js`). `index.html#evidence` is put at its place (the target's top less
its own `scroll-margin-top`; chapter 15 for `#xp-E07` or `#E07`) before the preloader opens, at the start and
again once the fonts and the hero are in, so the wipe shows the landing (the browser's own fragment jump leaves
the root's scroll-padding above it); then the immediate jump holds it there (15 s). A hash change (an edited
address, Back and Forward between places) is a jump too: the browser jumps to the fragment, then
`scrollToTarget(target, { immediate: true })` puts it where a jump lands and `focusTarget` moves the focus
there; an experiment opens in chapter 15 as from a result card, its heading focused.

**Experiments (chapter 15).** `openExperiment(id, { jump })` (result cards with `data-exp`, links to `#xp-E07`
or `#E07`, the palette, a deep link) needs only chapter 15: it starts it at once if it has not started yet (out
of page order, `window.__site.startChapter`; the sorted refreshes that follow put its triggers in order), then
sends the cancelable window event `creation:experiment` (`detail.id`). Chapter 15 handles it
(`preventDefault()`), opens that page and moves the page there itself in one movement; the core then ends its
own guidance and holds (`cancelJump()`) and keeps its reveals waiting until that movement is over. The other
chapters that have not started wait until it is over too, then start in page order while the view is kept.
Not handled: the plain jump to `#experiments`. `window.__site.pendingExperiment` carries the id to a chapter 15
that starts after the event. A wheel, touch, key or click while chapter 15 starts leaves the page to the
visitor (no movement; the pending id still opens the page). `jump: true` (a deep link) shows chapter 15 at
once and holds it there meanwhile, so its own movement is short.

**The view is kept while chapters start.** A chapter that starts above what the visitor is looking at, or
around it (and every ScrollTrigger refresh until 4 s after the last chapter has started) would push the content
down: the core measures the innermost block at the middle of the screen before (the box around it that no
transform moves, if a reveal under way moves it; in a pinned scene, or if that block is gone after the start,
the block of `#main` there) and moves the page with it before the frame is painted (`core/chapters.js` keepView,
`followBy` in `core/motion.js`; a wheel's Lenis animation keeps its course). The browser's own scroll anchoring
does not manage this page (its transforms and pins suppress it). Not while a jump is guided or held, or chapter
15 moves to a page: those keep their own target in place. It follows what changes during the start itself: a
part that a chapter fills in later (from data it fetches) moves what is below it, so give such a part its size
in the markup or CSS ("Layout stability" in the lessons above).

**The view is kept through resizes and orientation changes.** A resize reflows the page, and ScrollTrigger
re-measures its pins 0.2 s later and puts the scroll position back in pixels, so what changed size above the
reader (text that wraps anew, pins as long as the screen is high) used to move what they were reading (seen:
1,604 px after a late resize). The core (`core/chapters.js` keepViewOnResize) notes
the reader's place whenever the page comes to rest (0.25 s after the last scroll, and again 1.2 s later, once
reveals under way have settled):

* in a pinned scene (the middle of the screen falls in the pinned element): that pin and its progress;
* elsewhere: the innermost block at the middle of the screen (not fixed, not sticky; in `#main` or the footer)
  and the share of it above the middle; when that block is taller than the screen (the middle falls in the gap
  between a grid's columns), the first of its children across the middle line instead (the card where that row
  starts), and so on down; inside a box that scrolls by itself (chapter 15's notebook page on wide screens),
  that box's share too; with nothing there, the first block below the bar and its distance from the bar;
* at the very top or the very end of the page: that.

A resize keeps the note as it was (a phone turned and turned back comes back to the same place, within a
pixel). An element is put back at once, in the resize event (the layout is current there); then every
ScrollTrigger refresh, every change of `#main`'s height and, for 1.5 s after the resize or a later change that
moved the place, every change of `#main`'s content made in a task puts the place back before the frame is
painted (`placePage` in `core/motion.js`): the element's share at the new middle (a box that still scrolls by
itself at its share, and scrolled so the element is at the middle again), the pin at the same progress of its
new length once a refresh has measured it (the pins then updated at that position). The note stands until the
visitor's first input (wheel, touch, a key, a pointer) or a jump, however late the page changes (a pin that
`gsap.matchMedia` rebuilds seconds after a phone turns), and nothing runs meanwhile but these observers. The
browser's own scroll anchoring is paused meanwhile. It never fights a scroll: besides the input and the jump,
anything else that moves the page more than 1.5 s after the last resize or change ends it (before that, the
movements are the resize's own: ScrollTrigger putting its pixels back, the browser's clamp); it does nothing
while a jump is guided or held, chapter 15 moves to a page or Lenis animates a scroll, and a scroll in progress
leaves no note. A chapter that rebuilds its layout for the new screen needs nothing; a pinned scene that has no
pin at the new size keeps the share of the screen it had (its element at the middle).

**A chapter that scrolls the page itself.** A short `lenis.scrollTo(y, { duration })` (a scrub stop, a
button that brings a stage into view) needs nothing: it ends any guidance or hold by itself. A chapter that
moves the page frame by frame (chapter 15's homing) calls `cancelJump()` first (the core does this for a
handled `creation:experiment`) and sets `window.__site.flightTo` to the scroll position it is heading for
while it travels (updated every frame), `null` when it lands or is interrupted: the on-screen helpers and the
reveals then judge "near" and "on screen" where it is going, so nothing it flies past starts on the way.
It ends at the visitor's wheel, touch or scrolling key, and when the core starts a newer jump: listen to the
window event `creation:jump` (sent at the start of every `scrollToTarget`) and stop moving and holding the page
(chapter 15 ends its homing and the settle after it there).

**Reveals.** `data-reveal`, `data-split`, `data-stagger`, `data-scramble` and `data-count` (wired by
`initReveals(root)`; a chapter that injects such markup later calls `ctx.initReveals(root)`) start when their
element is on screen and the page is not flying past it:

* while the page scrolls, when the element crosses its line (top 90 %, 88 % for split and stagger, 92 % for
  scramble and count) where the scroll is going to stop (a once-only ScrollTrigger that is active until the
  element's bottom has left the top of the screen, so coming back up after a jump plays it);
* whenever the page comes to rest (no scroll for 180 ms, no Lenis animation with a pixel to go, no chapter
  15 homing), every pending reveal whose element is on screen at all: below its line at the foot of the
  screen, at the very end of the page, after a jump, a deep link, a resize or a tab coming back. The check
  runs at most 0.22 s after something happened and then every 0.15 s until the page is at rest; nothing that
  keeps happening (chapters starting, refreshes) can postpone it.

A jump, a card arrival or a deep link leaves the reveals it passes over for the visitor's return, and nothing
on screen stays hidden: each on-screen target starts within about 0.4 s of rest. Its animation exists from
the start at its starting point (hidden, or the counter at 0) and is played then; `node.__revealedAt` is the
time it started. `.is-in` is added when a `data-reveal` starts, so CSS keyed on it (bars that grow, lines
that draw) follows the same rule. Reduced motion: everything is shown at once (`.is-in`, `.is-split`, final
counts). An element revealed with a `y` offset can leave ScrollTriggers measured inside it late: the core asks
for one still-gated sorted refresh when it arrives (`window.__site.refreshWhenStill()`).

**On-screen helpers.** `whenNear`, `onceOnScreen`, `landing`, `seen` and `watchNear` live in
`core/onscreen.js` (the reveals use them too); import them from `./_offscreen.js`, which re-exports them
and documents them. All of them judge a Lenis flight (and `window.__site.flightTo`) where it is going to stop,
and a page that moves in steps of more than a third of the screen per frame as flying.
`onceOnScreen(ST, el, start, fn, { ready, ...vars })` takes an optional predicate `ready` that can hold the
start back further (looked at again every 150 ms).

## Focus, keyboard and motion (core)

**The bar never hides the focus.** `html` has `scroll-padding-top: calc(var(--nav-h) + .75rem)` (and 1rem at
the bottom): when Tab, `focus()` or `scrollIntoView()` bring an element into view, the browser keeps it clear
of the fixed bar. Lenis 1.3 would add that padding to every `lenis.scrollTo(element, { offset })` too; the core
wraps `lenis.scrollTo` so an element target lands where it did before the padding (its own `scroll-margin-top`
still counts). So chapter jumps with `offset: -90` and the like need no change. Without Lenis (reduced
motion) `el.scrollIntoView({ block: 'start' })` now stops below the bar (plus any `scroll-margin-top` of yours).

**Jumps move the focus.** `focusTarget(el)` (exported by `core/motion.js`) is called by every in-page jump of
the core (skip link, menu, rail, hero buttons, in-page links, the palette, J / K, a hash change; a result card,
the palette, an experiment's deep link or hash change focuses the experiment's heading `#xp-<id>-t`): the
element takes the focus without scrolling, so the next Tab continues from there. An element that is not
focusable gets `tabindex="-1"` and `data-jump-focus=""` (no ring) for that visit; one that is focusable keeps
its ring (`data-jump-focus="own"`). A chapter button that jumps to a part of its own chapter may call it too.

**The menu and the palette keep the focus.** While the menu is open, everything else on the page is `inert`
(Tab moves between the Index button and the menu's links; Escape closes it and returns the focus to the
button). The palette keeps Tab between its search field and the shortcut switch; it announces the number of
results (a polite status line). The single-key shortcuts (J, K, [, ], /) never fire in a field
(input, textarea, select, contenteditable, a textbox or combobox), in an open `<dialog>` or in the open menu,
and the switch in the palette's footer turns them off (localStorage `creation:keys`). Ctrl / ⌘ K always works.

**Pause motion (WCAG 2.2.2).** The nav button beside the sound toggle (`core/pause.js`) sets
`html.motion-paused`, kept per visitor (localStorage `creation:motion`); with reduced motion the page starts
paused. While paused:

* CSS animations end at once, as with reduced motion (`animation-duration: .001ms; iteration-count: 1`), so a
  loop must look right at its end state; transitions (hover, focus) still run;
* the marquees stop where they are; the hero's star and every continuous `createStage` loop stop and draw on
  `invalidate()` only. They run again for a moment after the visitor interacts: a pointer moving over the stage
  (1.5 s), pressed on it (4 s, and 2.5 s after release), and any pointerdown, keydown, input or change inside the
  stage's `<section>` (6 s), so what a button sets going plays out. Draw code that animates something the
  visitor started (a tween, a step) therefore works unchanged; draw code that runs ambient motion stops.
* A chapter with a loop of its own (its own `requestAnimationFrame`, a GSAP tween with `repeat: -1`, an
  interval) reads `motionPaused()` and listens to `onMotionChange((paused) => …)` from `core/utils.js` (the
  window event `creation:motion`, `detail.paused`), and treats paused like reduced motion for ambient motion.
  A loop that runs beside a stage asks the stage's `awake()` every frame (motion on, or paused and within the
  moment after an interaction, as above), so what the visitor sets going plays out and then stops. Chapter 13's
  clock (explorer.js) shows the intro and a solve at their end while paused and stops; a pressed Solve plays out.
  Chapter 17's map loop (library.js) draws its end state and stops; a pointer moving over it lets a document's
  relations flow for a moment; its two tours (the map's and Result1's) wait while paused and go on when
  unpaused. Paused, with either chapter on screen, no frames are requested but ScrollTrigger's own check of the
  scroll position (every 250 ms).

**Screen readers.** `data-split="lines"` keeps the text itself readable (SplitText `aria: 'none'`: words stay
whole, no `aria-label` on a `<p>`), so a split quote needs no hidden copy. Word and character splits keep
SplitText's default (an `aria-label` on the element, the pieces hidden): use them on headings only, or hide the
split element and give a visually hidden copy (as the hero's title and chapter 08's quote do). Display maths
(`.math-display`) and `.eq` boxes that scroll sideways become focusable regions (`tabindex="0"`,
`role="region"`, checked again on resize; `initScrollRegions` in `core/motion.js`); give your own sideways
scrollers the same. A live region announces what the visitor did, never what changes by itself or with the
scroll.

**Shared components.** `.pull` has `.9rem` of top padding and its opening glyph sits at `top: -1rem`, so the
glyph no longer overprints the line above; a chapter that sets its own `.pull::before { top }` adds `.9rem` to
keep its old look (chapter 15's `.xp-quote` at `-.65rem`, chapter 17's `.lib-pull` at `-1.3rem`).
`data-stagger` children lose their inline transform when they arrive (a CSS hover lift applies again); a chapter
must still not put `transform` in a CSS transition of such a child.
Headings (`h1`–`h4`, `.t-display`, `.t-h1`–`.t-h3`) wrap with `text-wrap: balance`, ledes with `pretty`.
`--ink-4` is `#737fa8` (4.5:1 on the page and the panels; `C.ink4` in `core/utils.js` the same) and stays a
step below `--ink-3`; use `--ink-4` for text only on the page or a panel, and `--ink-3` or lighter on lighter
surfaces. The rail sits after `<main>` (in `_footer.html`), with 24 px targets and `aria-current="location"` on
the current chapter.

## Act V and the third repository (Claude-CCycleI-2-Result1)

* **Source**: `/home/user/claude-ccyclei-2-result1` (GitHub `Ali-Al-Habsyi/Claude-CCycleI-2-Result1`):
  an implementation of the five core files from first principles (numpy autodiff engine, package
  `creation/`, 13,215 lines of Python), a synthetic reality with known Bayes floors, and 22 experiments
  (E00–E20, E07b): scripts `experiments/eXX_*.py`, numbers `results/eXX_*.json`, figures
  `figures/*.png` (white background), the full write-up `REPORT.md` (+ `REPORT.pdf`) and `README.md`.
  Every number on the site must come from `REPORT.md`/`README.md` or a `results/*.json` file.
* **Citations**: cite it as `R1 · E07` (experiment id) or `R1 · README`, with
  `title="Claude-CCycleI-2-Result1 · REPORT.md § E07"`, linking (when a link helps) to
  `https://github.com/Ali-Al-Habsyi/Claude-CCycleI-2-Result1/blob/main/results/e07_cosmos.json` or the
  matching `experiments/…py` / `REPORT.md`. Quotations from REPORT.md are checked by `tools/quotes.py`.
* **Result cards** (core component, `src/css/base.css`): a concept chapter links to the experiment that
  tests it with
  `<a class="r1-card" href="#experiments" data-exp="E07"><span class="r1-card__id">E07</span><span class="r1-card__repo">Tested in Claude-CCycleI-2-Result1</span><span class="r1-card__claim">…</span><span class="r1-card__num"><b>1.0000</b>…</span></a>`
  (always wrap them in `.r1-cards`: it is a size container, and below 620 px of width the card stacks
  its claim and number at full width, so cards also fit side columns and panels). A click sets
  `window.__site.pendingExperiment`, makes sure every chapter exists, then dispatches the cancelable
  `window` event `creation:experiment` with `detail.id` ("E07", "E07b", …). The experiments chapter
  opens that experiment (reading `pendingExperiment` on init as well), scrolls to it itself and calls
  `preventDefault()`, so the visitor arrives in one movement; if nobody handles the event, the core
  jumps to `#experiments`. The address then reads `#xp-E07`: `index.html#xp-E07` (or `#E07`) opens that
  experiment on load, and so does any in-page link to `#xp-E07`. The ⌘K palette lists every experiment
  row (`#experiments .xp-row[data-id]` with `data-short` and `.xp-row__title`) and opens it the same way
  (`openExperiment(id)` in `core/motion.js`).
* **Chapter order** (17 chapters, 5 acts + coda): Act I 01 vision · 02 star · 03 integration · 04 orders —
  Act II 05 cosmos · 06 worm · 07 crossdl · 08 cluster — Act III 09 agents · 10 math — Act IV 11 cycles ·
  12 evidence · 13 explorer — Act V 14 reality · 15 experiments · 16 findings — Coda 17 library.
