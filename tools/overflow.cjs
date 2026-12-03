#!/usr/bin/env node
// Find elements that cause horizontal page overflow (ignores content clipped by an ancestor).
//   node tools/overflow.cjs [--mobile] [--page index.html]
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/opt/node-tools/node_modules'] }));
const { spawn } = require('node:child_process');
const path = require('node:path');
const args = process.argv.slice(2);
const MOBILE = args.includes('--mobile');
const PAGE = args.includes('--page') ? args[args.indexOf('--page') + 1] : '';
const PORT = 8100 + Math.floor(Math.random() * 800);
(async () => {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  let browser = null;
  try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: MOBILE, hasTouch: MOBILE });
  await page.goto(`http://127.0.0.1:${PORT}/${PAGE}`, { waitUntil: 'load' });
  await page.waitForSelector('.preloader', { state: 'detached', timeout: 30000 }).catch(() => {});
  // scroll through so lazy modules initialise
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 800) { await page.evaluate((yy) => window.scrollTo(0, yy), y); await page.waitForTimeout(120); }
  await page.waitForTimeout(1500);
  const res = await page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const clipped = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (/(hidden|clip|auto|scroll)/.test(cs.overflowX) || /(hidden|clip)/.test(cs.overflow)) return true;
        if (cs.position === 'fixed') return true;
      }
      return false;
    };
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= W + 0.5) continue;
      if (getComputedStyle(el).position === 'fixed' || clipped(el)) continue;
      const sec = el.closest('section');
      out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className.baseVal ?? el.className).split(' ').slice(0, 3).join('.')} right=${r.right.toFixed(1)} in ${sec ? sec.id || sec.className : 'body'}`);
    }
    return { W, scrollW: document.documentElement.scrollWidth, offenders: out.slice(0, 30) };
  });
  console.log(JSON.stringify(res, null, 2));
  } finally { await browser?.close().catch(() => {}); server.kill(); } // the server goes on a crash too
})().catch((e) => { console.error(e); process.exitCode = 2; });
