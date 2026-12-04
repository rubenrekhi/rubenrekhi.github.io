// Screenshot a model in the preview harness.
//   node tools/shot.mjs <model> <out.png> [--season summer] [--tod day] [--yaw 35] [--pitch 26] [--zoom 1] [--size 900x700] [--grid 1]
// Needs the dev server running: npx vite --port 5173 --host 127.0.0.1
// Pass several models as a comma list to get a contact sheet of individual files: <out> is then a directory.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const pos = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1] || '').startsWith('--'));
const opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[i + 1];
const [models, out] = pos;
if (!models || !out) {
  console.error('usage: node tools/shot.mjs <model[,model]> <out.png|dir> [--season s] [--tod t] [--yaw deg] [--pitch deg] [--zoom z] [--size WxH]');
  process.exit(1);
}
const [w, h] = (opt.size || '900x700').split('x').map(Number);
const base = opt.url || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
const list = models.split(',');
if (list.length > 1) mkdirSync(out, { recursive: true });
for (const m of list) {
  const qs = new URLSearchParams({ m, season: opt.season || 'summer', tod: opt.tod || 'day', yaw: opt.yaw || '35', pitch: opt.pitch || '26', zoom: opt.zoom || '1', grid: opt.grid || '0', info: opt.info || '1' });
  await page.goto(`${base}/preview.html?${qs}`, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  } catch {
    console.error(`timeout waiting for ${m}`);
  }
  await page.waitForTimeout(300);
  const file = list.length > 1 ? join(out, `${m}.png`) : out;
  await page.screenshot({ path: file });
  const info = await page.evaluate(() => window.__info);
  console.log(JSON.stringify({ model: m, file, ...info }));
}
if (errors.length) console.log('console errors/warnings:\n' + [...new Set(errors)].join('\n'));
await browser.close();
