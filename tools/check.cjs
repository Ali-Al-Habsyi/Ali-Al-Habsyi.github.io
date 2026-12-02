#!/usr/bin/env node
// Browser smoke test for the site (headless Chromium via Playwright).
//
//   node tools/check.cjs [--url http://localhost:8080/] [--page _dev-x.html] [--out .tmp/shots] [--mobile] [--reduced]
//                        [--only id1,id2] [--deep 6] [--port 8123]   (--deep N: up to N extra screenshots down each chapter)
//
// Serves the repository on a random port from 8100 to 8899 (or --port) if no --url is given, and stops that
// server when it ends, also after a crash (exit code 2). Waits for the
// preloader, scrolls to every chapter, screenshots it, exercises basic
// interactions and reports console errors, failed requests, horizontal
// overflow, chapter modules that failed and an approximate frame rate.
// Exit code 1 if any error was found.

const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/opt/node-tools/node_modules'] }));
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const flag = (k) => args.includes(k);
const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(ROOT, opt('--out', '.tmp/shots'));
const MOBILE = flag('--mobile');
const REDUCED = flag('--reduced');
const ONLY = (opt('--only', '') || '').split(',').filter(Boolean);
let url = opt('--url', '');
const PAGE = opt('--page', '');
const PORT = +opt('--port', String(8100 + Math.floor(Math.random() * 800)));
const DEEP = +opt('--deep', '0');

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  let server = null;
  if (!url) {
    server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
    url = `http://127.0.0.1:${PORT}/${PAGE}`;
    await new Promise((r) => setTimeout(r, 800));
  }
  let browser = null;
  try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({
    viewport: MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: 1, isMobile: MOBILE, hasTouch: MOBILE,
    reducedMotion: REDUCED ? 'reduce' : 'no-preference',
  });
  const page = await ctx.newPage();
  const problems = [];
  const noise = /GL Driver Message|GPU stall due to ReadPixels|Automatic fallback to software WebGL/;
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !noise.test(m.text())) problems.push(`[console.${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`[http ${r.status()}] ${r.url()}`); });

  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('.preloader', { state: 'detached', timeout: 30000 }).catch(() => problems.push('[timeout] preloader never finished'));
  const loadMs = Date.now() - t0;
  await page.waitForTimeout(1600);
  const tag = (PAGE ? PAGE.replace(/\.html$/, '') + '-' : '') + (MOBILE ? 'mobile' : 'desktop') + (REDUCED ? '-reduced' : '');
  await page.screenshot({ path: path.join(OUT, `${tag}-00-hero.png`) });
  // load every chapter module first, so pins created by lazy modules exist and positions are final
  await page.evaluate(async () => {
    try { await window.__site?.loadAllChapters?.(); } catch (e) { /* reported by the module itself */ }
    window.__site?.ScrollTrigger?.sort?.(); window.__site?.ScrollTrigger?.refresh();
  });
  await page.waitForTimeout(600);

  const ids = await page.$$eval('section.chapter[id]', (els) => els.map((e) => e.id));
  const report = { url, loadMs, chapters: [], problems };
  for (const [i, id] of ids.entries()) {
    if (ONLY.length && !ONLY.includes(id)) continue;
    await page.evaluate((cid) => {
      const el = document.getElementById(cid);
      const l = window.__site?.lenis;
      if (l) l.scrollTo(el, { immediate: true, force: true }); else el.scrollIntoView();
    }, id);
    await page.waitForTimeout(700);
    // late layout shifts (images, pins refreshed after load): land on the chapter again
    await page.evaluate((cid) => {
      const el = document.getElementById(cid);
      if (Math.abs(el.getBoundingClientRect().top) > 4) {
        const l = window.__site?.lenis;
        if (l) l.scrollTo(el, { immediate: true, force: true }); else el.scrollIntoView();
      }
    }, id);
    await page.waitForTimeout(1500);
    const info = await page.evaluate((cid) => {
      const el = document.getElementById(cid);
      return {
        failed: el.classList.contains('module-failed'), ready: el.classList.contains('module-ready') || !el.dataset.module,
        height: Math.round(el.getBoundingClientRect().height),
        hidden: Array.from(el.querySelectorAll('[data-split],[data-reveal]')).filter((n) => getComputedStyle(n).opacity === '0').length,
      };
    }, id);
    const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const s = performance.now(); const f = () => { n++; if (performance.now() - s < 1000) requestAnimationFrame(f); else res(n); }; requestAnimationFrame(f); }));
    await page.screenshot({ path: path.join(OUT, `${tag}-${String(i + 1).padStart(2, '0')}-${id}.png`) });
    for (let k = 1; k <= DEEP; k++) {
      const more = await page.evaluate(([cid, k, n]) => {
        const el = document.getElementById(cid);
        const top = el.getBoundingClientRect().top + window.scrollY;
        // spread the N deep shots over the whole chapter (at least 0.85 viewport apart)
        const step = Math.max(innerHeight * 0.85, (el.getBoundingClientRect().height - innerHeight * 0.7) / n);
        const y = top + k * step;
        if (y > top + el.getBoundingClientRect().height - innerHeight * 0.3) return false;
        const l = window.__site?.lenis;
        if (l) l.scrollTo(y, { immediate: true, force: true }); else window.scrollTo(0, y);
        return true;
      }, [id, k, DEEP]);
      if (!more) break;
      await page.waitForTimeout(1100);
      await page.screenshot({ path: path.join(OUT, `${tag}-${String(i + 1).padStart(2, '0')}-${id}-${k}.png`) });
    }
    report.chapters.push({ id, ...info, fps });
    if (info.failed) problems.push(`[module-failed] ${id}`);
  }
  const overflow = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    // only elements that really widen the page: skip fixed elements and content clipped by an ancestor
    const clipped = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.position === 'fixed' || /(hidden|clip|auto|scroll)/.test(cs.overflowX)) return true;
      }
      return false;
    };
    return Array.from(document.querySelectorAll('body *')).filter((e) => { const r = e.getBoundingClientRect(); return r.right > w + 2 && r.width > 0 && getComputedStyle(e).position !== 'fixed' && !clipped(e); })
      .slice(0, 12).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ').slice(0, 2).join('.')} right=${Math.round(e.getBoundingClientRect().right)}`);
  });
  const docW = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  if (docW[0] > docW[1] + 1) problems.push(`[overflow] document scrollWidth ${docW[0]} > clientWidth ${docW[1]}: ${overflow.join(' | ')}`);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, `${tag}-99-footer.png`) });

  fs.writeFileSync(path.join(OUT, `report-${tag}.json`), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ loadMs, chapters: report.chapters, problems }, null, 2));
  process.exitCode = problems.some((p) => !p.startsWith('[console.warning]')) ? 1 : 0;
  } finally { await browser?.close().catch(() => {}); server?.kill(); } // the server goes on a crash too
}
main().catch((e) => { console.error(e); process.exit(2); });
