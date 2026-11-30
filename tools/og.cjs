#!/usr/bin/env node
// Render the Open Graph preview image (assets/img/og.jpg, 1200×630) from the live hero.
//   node tools/og.cjs

const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/opt/node-tools/node_modules'] }));
const { spawn } = require('node:child_process');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8100 + Math.floor(Math.random() * 800);

(async () => {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load' });
  await page.waitForSelector('.preloader', { state: 'detached', timeout: 30000 });
  await page.addStyleTag({ content: '.nav,.rail,.progress,.hero__hud,.hero__actions,.cursor,.grain{display:none!important}.hero__lede{font-size:1.25rem!important;max-width:34ch}' });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(ROOT, 'assets/img/og.jpg'), type: 'jpeg', quality: 88 });
  await browser.close();
  server.kill();
  console.log('wrote assets/img/og.jpg');
})().catch((e) => { console.error(e); process.exit(1); });
