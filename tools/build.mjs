#!/usr/bin/env node
// Static build for the GitHub Pages site.
//
//   node tools/build.mjs
//
// 1. Assembles index.html from src/partials (head, preloader, nav, hero,
//    chapters in file-name order, footer, tail).
// 2. Pre-renders math with KaTeX: <tex>…</tex> (inline) and <tex display>…</tex>
//    (display) become static KaTeX HTML+MathML, so the static math is not typeset at
//    runtime (only the live formulas of chapters 07 and 10 load KaTeX on demand).
// 3. Generates the fullscreen-menu items from each chapter's
//    <section id data-title data-preview data-index> attributes.
// 4. Concatenates src/css/base.css + src/css/chapters/*.css into assets/css/site.css.
// 5. Builds 404.html from the same head/nav/footer.

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import katex from 'katex';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P = (...p) => join(ROOT, ...p);
const read = (p) => readFileSync(P(p), 'utf8');

const BUILD_DATE = new Date().toISOString().slice(0, 10);
const argv = process.argv.slice(2);
const ONLY = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : '';
const VERSION = process.env.SITE_VERSION || BUILD_DATE.replace(/-/g, '');

// ------------------------------------------------------------------ math
let mathCount = 0;
const mathErrors = [];
function renderMath(html, file) {
  // a short inline formula keeps the punctuation that follows it on its line (.tex-nw in base.css)
  return html.replace(/<tex(\s+display)?>([\s\S]*?)<\/tex>([.,;:!?)\]’”]*)/g, (_, display, tex, punct = '') => {
    const src = tex.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
    mathCount++;
    try {
      const out = katex.renderToString(src, {
        displayMode: Boolean(display), throwOnError: true, output: 'htmlAndMathml', strict: 'ignore', trust: false,
        macros: { '\\R': '\\mathbb{R}', '\\N': '\\mathbb{N}' },
      });
      if (display) return `<div class="math-display">${out}</div>${punct}`;
      return punct && src.length <= 48 ? `<span class="tex-nw">${out}${punct}</span>` : out + punct;
    } catch (err) {
      mathErrors.push(`${file}: ${err.message}`);
      return `<code class="math-error">${src}</code>${punct}`;
    }
  });
}

// ------------------------------------------------------------------ chapters
const chapterDir = P('src/partials/chapters');
const allChapterFiles = existsSync(chapterDir) ? readdirSync(chapterDir).filter((f) => f.endsWith('.html')).sort() : [];
const chapterFiles = ONLY ? allChapterFiles.filter((f) => f.replace(/^\d+-/, '').replace(/\.html$/, '') === ONLY) : allChapterFiles;
if (ONLY && !chapterFiles.length) { console.error(`no chapter partial for --only ${ONLY}`); process.exit(1); }
const parts = chapterFiles.map((f) => {
  const html = read(`src/partials/chapters/${f}`);
  const m = html.match(/<section\b[^>]*>/);
  const tag = m ? m[0] : '';
  const attr = (name) => (tag.match(new RegExp(`${name}="([^"]*)"`)) || [])[1] || '';
  const isChapter = /class="chapter\b/.test(tag);
  return { file: f, html, isChapter, id: attr('id'), title: attr('data-title'), preview: attr('data-preview'), kicker: attr('data-kicker') };
});
// interludes (files whose first <section> is not class="chapter") sit between chapters but are not numbered or listed
const chapters = parts.filter((c) => c.isChapter);
const missing = chapters.filter((c) => !c.id || !c.title);
if (missing.length) console.warn('chapters without id/data-title:', missing.map((c) => c.file).join(', '));

const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const menuItems = chapters.map((c, i) => `
        <li class="menu__item"><a href="#${c.id}" data-preview="${esc(c.preview)}"><span class="n">${String(i + 1).padStart(2, '0')}</span><span class="t">${c.title}</span></a></li>`).join('');

function fill(html) {
  return html
    .replaceAll('{{MENU_ITEMS}}', menuItems)
    .replaceAll('{{CHAPTER_COUNT}}', String(chapters.length).padStart(2, '0'))
    .replaceAll('{{BUILD_DATE}}', BUILD_DATE)
    .replaceAll('{{VERSION}}', VERSION)
    .replaceAll('{{YEAR}}', BUILD_DATE.slice(0, 4));
}

// number the chapters (data-index placeholder {{N}} inside each chapter)
let n = 0;
const chapterHtml = parts.map((c) => (c.isChapter ? c.html.replaceAll('{{N}}', String(++n).padStart(2, '0')) : c.html)).join('\n');

const part = (name) => (existsSync(P(`src/partials/${name}`)) ? read(`src/partials/${name}`) : '');
// dev page for a single chapter (used by parallel builders): _dev-<id>.html with source CSS, no hero
if (ONLY) {
  const cssLinks = ['/src/css/base.css', ...(existsSync(P('src/css/chapters')) ? readdirSync(P('src/css/chapters')).filter((f) => f.endsWith('.css') && f.replace(/^\d+-/, '').replace(/\.css$/, '') === ONLY).map((f) => `/src/css/chapters/${f}`) : [])]
    .map((h) => `<link rel="stylesheet" href="${h}?t=${Date.now()}">`).join('\n  ');
  const head = part('_head.html').replace(/<link rel="stylesheet" href="assets\/css\/site\.css[^>]*>/, cssLinks);
  const n = String(allChapterFiles.filter((f) => !/interlude/.test(f)).indexOf(chapterFiles[0]) + 1).padStart(2, '0');
  const dev = [head, '<body class="is-loading">', part('_preloader.html'), part('_nav.html'), '<main id="main">',
    parts[0].html.replaceAll('{{N}}', n), '</main>', part('_footer.html'), part('_tail.html'), '</body>\n</html>\n'].join('\n');
  writeFileSync(P(`_dev-${ONLY}.html`), renderMath(fill(dev), `_dev-${ONLY}.html`));
  console.log(`built _dev-${ONLY}.html (${mathCount} formulas)`);
  if (mathErrors.length) { console.error(`${mathErrors.length} KaTeX error(s):\n  ${mathErrors.join('\n  ')}`); process.exitCode = 1; }
  process.exit();
}

let index = [
  part('_head.html'),
  '<body class="is-loading">',
  part('_preloader.html'),
  part('_nav.html'),
  '<main id="main">',
  part('_hero.html'),
  chapterHtml,
  '</main>',
  part('_footer.html'),
  part('_tail.html'),
  '</body>\n</html>\n',
].join('\n');
index = renderMath(fill(index), 'index.html');
writeFileSync(P('index.html'), index);

// 404 page
if (existsSync(P('src/partials/404.html'))) {
  const notFound = [
    part('_head.html').replace(/<title>[^<]*<\/title>/, '<title>Signal lost · CREATION</title>')
      .replace(/\s*<link rel="canonical"[^>]*>/, '\n  <meta name="robots" content="noindex">')
      .replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/, ''),
    '<body class="page-404">',
    part('_nav.html'),
    '<main id="main">',
    part('404.html'),
    '</main>',
    part('_footer.html'),
    part('_tail.html'),
    '</body>\n</html>\n',
  ].join('\n');
  const absolute = renderMath(fill(notFound), '404.html')
    .replace(/(href|src)="\.?\/?(?=assets\/|index\.html)/g, '$1="/')
    .replace(/"\.\/assets\//g, '"/assets/')
    .replace(/href="#(?!main")/g, 'href="/#');
  writeFileSync(P('404.html'), absolute);
}

// ------------------------------------------------------------------ css
const cssDir = P('src/css/chapters');
const cssFiles = ['src/css/base.css', ...(existsSync(cssDir) ? readdirSync(cssDir).filter((f) => f.endsWith('.css')).sort().map((f) => `src/css/chapters/${f}`) : [])];
const css = cssFiles.map((f) => `/* ${f} */\n${read(f)}`).join('\n')
  .replace(/\/\*(?!\s*src\/)[\s\S]*?\*\//g, '')
  .replace(/\n{3,}/g, '\n\n');
mkdirSync(P('assets/css'), { recursive: true });
writeFileSync(P('assets/css/site.css'), css);

console.log(`built index.html (${chapters.length} chapters, ${mathCount} formulas), site.css (${cssFiles.length} files, ${(css.length / 1024).toFixed(1)} KB)`);
if (mathErrors.length) {
  console.error(`\n${mathErrors.length} KaTeX error(s):\n  ${mathErrors.join('\n  ')}`);
  process.exitCode = 1;
}
