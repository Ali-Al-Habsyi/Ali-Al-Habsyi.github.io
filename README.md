# CREATION — interactive website

**Live:** https://ali-al-habsyi.github.io/

An interactive, dark, high-technology website about the research programme **Creation**:
DL-StarSystems of data nodes and interlinks, interlink orders, the DLCosmos equilibrium,
WormPropagation, CrossDL derivatives, cluster systems, DRL agents, the mathematical
technicality checks, the construction cycles and their evidence, a live in-browser
explorer of the Cycle 24 checkpoints, and a from-scratch reconstruction of the core files
put to twenty-two experiments against a synthetic reality with known answers.

The content is based on three repositories:

* [Claude-CCycleI-2](https://github.com/Ali-Al-Habsyi/Claude-CCycleI-2): the core files
  (Final Proposal, Creation: Construction-Cycle 2 and its PRIME version, WormPropagation PRIME,
  CrossDL Derivatives).
* [Creation-CCycleI-24-PRIME](https://github.com/Ali-Al-Habsyi/Creation-CCycleI-24-PRIME):
  the Cycle 24 implementation, reports (Cycles PRIME, 22, 23, 24), results, CrossDL Derivatives II,
  the Creation Notes and the exported browser checkpoints.
* [Claude-CCycleI-2-Result1](https://github.com/Ali-Al-Habsyi/Claude-CCycleI-2-Result1):
  an implementation of the core files from first principles (a numpy autodiff engine included,
  13,215 lines of Python), its synthetic reality, and the 22 experiments E00–E20 and E07b with
  their results, figures, REPORT.md and REPORT.pdf.

<!-- chapters:start -->
## Chapters

| # | Chapter | What you can do |
| --- | --- | --- |
| | **Act I: Architecture** | |
| 01 | [Vision](https://ali-al-habsyi.github.io/#vision) | One reality, many lenses: observe a hidden reality through many lenses and let every observation become a data node of a DL-StarSystem. |
| 02 | [DL-StarSystem](https://ali-al-habsyi.github.io/#star) | Build a complete bidirectional graph of n data nodes, choose a target and watch its interlinks, source subsets and routes converge on it. |
| 03 | [Combinatoric integration](https://ali-al-habsyi.github.io/#integration) | Pick a target and climb the lattice of all fifteen source subsets; then watch Cycle 24 fuse four routes from D1 and D2 into D5, with sources seen or withheld. |
| 04 | [Interlink orders](https://ali-al-habsyi.github.io/#orders) | Swap every interlink of a complete graph for a node, order after order, and count exactly what vanishes, holds or explodes. |
| | **Act II: Dynamics** | |
| 05 | [DLCosmos equilibrium](https://ali-al-habsyi.github.io/#cosmos) | Every node is written in terms of every other: solve the nine-state DLCosmos for its fixed point with Picard or Newton, clamp observations and watch the certified bound fall. |
| 06 | [WormPropagation](https://ali-al-habsyi.github.io/#worm) | Release worms on a DLCosmos: they crawl against the interlinks with gradient packets, and their path contributions converge on the implicit adjoint, computed live in your browser. |
| 07 | [CrossDL derivatives](https://ali-al-habsyi.github.io/#crossdl) | Differentiate all nine states of the DLCosmos by every parameter matrix, iterate the sensitivities with InnerConvergence, then train a CrossDL ring: Clock, then StarShock. |
| 08 | [Learning to the 6th order](https://ali-al-habsyi.github.io/#cluster) | Thirty-two data nodes merge pair by pair into one root: the DLClusterSystem, learning to the 6th order, the ▽-algebra and the loop bootstrap. |
| | **Act III: Agency** | |
| 09 | [Agents on the star](https://ali-al-habsyi.github.io/#agents) | WalkerDRL, NavigatorDRL and HypersimplecticDRL: learners by reinforcement that choose which data node to integrate next and how to mix the avenues of inference. |
| 10 | [Finite linear systems](https://ali-al-habsyi.github.io/#math) | The proposal’s technicality check: x′ = Ax solved by the matrix exponential — Jordan blocks, the Fibonacci matrix and y″ = y in closed form, checked in float64. |
| | **Act IV: Evidence** | |
| 11 | [Construction cycles](https://ali-al-habsyi.github.io/#cycles) | Travel the arc from the core files to Cycle 24 PRIME: what each construction cycle built, its cover numbers and one figure from its report, and how every report reprints the last. |
| 12 | [Evidence board](https://ali-al-habsyi.github.io/#evidence) | Every held-out score against the 0.15 line, the Picard–Anderson–Newton race and an audit of 32,380 trained scalars: the whole Cycle 24 record on one board. |
| 13 | [Live explorer](https://ali-al-habsyi.github.io/#explorer) | Run the 61 real checkpoints of the Cycle 24 release in your browser: watch the certified equilibrium solve, set it against held-out targets, perturb a drive or withhold a source. |
| | **Act V: Reconstruction** | |
| 14 | [The synthetic reality](https://ali-al-habsyi.github.io/#reality) | Turn six hidden factors and watch five lenses re-render 3,584 dimensions in a port of the repository’s generator, then see why no data node can be inferred from any single other one. |
| 15 | [Twenty-two experiments](https://ali-al-habsyi.github.io/#experiments) | Open the lab notebook of Claude-CCycleI-2-Result1: all twenty-two experiments by concept or chapter, each with its question, numbers, plate and verdict — then hide a data node and watch it inferred within 1.16–1.52× of its Bayes floor. |
| 16 | [What the experiments found](https://ali-al-habsyi.github.io/#findings) | Sixteen verdicts from twenty-two experiments: what the numbers confirm in the documents, what they correct and what fails as prescribed, each panel replaying its own evidence as you scroll. |
| | **Coda: Archive** | |
| 17 | [Library](https://ali-al-habsyi.github.io/#library) | Every document and every line of code behind Creation: sixteen documents, 447 PDF pages and 31,367 lines of code across three repositories, each one click from GitHub. |
<!-- chapters:end -->

## How it is built

A static site with no runtime dependencies beyond the files in this repository (GitHub Pages
serves `index.html` from the root of `main`).

```
index.html, 404.html        generated by tools/build.mjs (commit them)
src/partials/               page partials: head, preloader, nav, hero, footer, tail, and 404 (the 404 page's body)
src/partials/chapters/      one partial per chapter (NN-<id>.html) + act interludes
src/css/base.css            design system (tokens, typography, components, motion utilities)
src/css/chapters/           chapter styles, concatenated into assets/css/site.css
assets/js/app.js            entry: Lenis smooth scroll, GSAP, preloader, cursor, nav, lazy chapters, deep links
assets/js/core/             hero.js (three.js star), motion.js (Lenis, guided jumps, reveals, marquees),
                            onscreen.js (on-screen helpers), chapters.js (lazy chapter loader), nav.js (bar,
                            menu, rail), palette.js (⌘K search, J / K), preloader.js, cursor.js, sound.js,
                            pause.js ("Pause motion"), stage.js (canvas stage helper), utils.js
assets/js/chapters/         one lazily imported interactive module per chapter
assets/js/chapters/explorer/ engine.js: the bit-exact port of Creation-CCycleI-24-PRIME's checkpoint.mjs that
                            runs the exported Cycle 24 checkpoints in chapter 13
assets/js/chapters/reality/ world.js: a port of Claude-CCycleI-2-Result1's synthetic-reality generator,
                            checked against reference output of the Python original
                            (assets/data/reality/reference.*); world-worker.js builds it off the main thread
assets/data/, assets/img/   chapter data (results, checkpoints, experiment records) and optimised images
assets/vendor/              three.js r186, GSAP 3.15, Lenis 1.3, KaTeX 0.19 (with licences)
assets/fonts/               Unbounded, Space Grotesk, Inter, JetBrains Mono, Noto Sans Math (OFL)
docs/CHAPTER-GUIDE.md       contract for writing a chapter (incl. jumps, holds and reveals of the core)
tools/build.mjs             assembles the page, pre-renders the static maths with KaTeX
tools/check.cjs             headless-Chromium smoke test (console errors, overflow, frame rate, screenshots)
tools/overflow.cjs          finds the elements behind any horizontal overflow (--mobile for a phone)
tools/quotes.py             checks every quotation on the site against its source: the PDFs' text,
                            the READMEs and Claude-CCycleI-2-Result1's REPORT.md
tools/pdftext.sh            extracts the per-page text of the source PDFs for quotes.py
tools/og.cjs                renders the social preview image assets/img/og.jpg from the live hero
```

```bash
npm install            # KaTeX for build-time maths rendering
npm run build          # writes index.html, 404.html and assets/css/site.css
npm run serve          # http://localhost:8080
node tools/check.cjs   # browser smoke test (needs Playwright + Chromium); --mobile, --reduced, --only <id>
tools/pdftext.sh ../Claude-CCycleI-2 ../Creation-CCycleI-24-PRIME   # per-page PDF text (poppler-utils)
python3 tools/quotes.py  # every quotation vs. its source (needs beautifulsoup4); the three repositories are
                         # found next to this one, or pass --repos <dir>,<dir>,<dir>
```

Accessibility and performance: every chapter module is lazy-loaded and pauses its animation
loop off-screen; a page at rest does almost no work (Lenis runs only while a scroll animates,
marquees loop on the compositor, CSS loops far from the viewport are paused); menu, palette and
deep-link jumps re-aim while they fly, so they land exactly even while chapters above them are
still building; `prefers-reduced-motion` turns autoplaying motion into static frames; all
interactive controls are real buttons and inputs; the static maths is pre-rendered (HTML + MathML),
and the live formulas of chapters 07 and 10 load KaTeX on demand. The "Pause motion" button in the bar
stops the marquees, the hero and the canvas loops (kept per visitor; on by default with reduced motion),
and the single-key shortcuts (J, K, [, ], /) can be switched off in the ⌘K palette.
