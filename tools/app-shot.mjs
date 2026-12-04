// Screenshot the full app. Usage:
//   node tools/app-shot.mjs out.png [--url http://127.0.0.1:5173/] [--size 1440x900] [--wait 2000]
//     [--mobile] [--skip] [--eval "js"] [--dpr 1] [--frames out-dir --every 1000 --count 10]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2);
const out = args[0];
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const flag = (k) => args.includes(`--${k}`);
const url = opt('url', 'http://127.0.0.1:5173/');
const [w, h] = opt('size', '1440x900').split('x').map(Number);
const wait = Number(opt('wait', '1500'));

const browser = await chromium.launch({ args: flag('nogl') ? ['--disable-3d-apis'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = flag('mobile')
  ? await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: Number(opt('dpr', '2')) })
  : await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', '1')) });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack}`));
if (flag('skip')) await page.addInitScript(() => sessionStorage.setItem('rr-intro', '1'));
const tod = opt('tod');
if (tod) await page.addInitScript((tod) => (window.__tod = tod), tod);
const t0 = Date.now();
await page.goto(url, { waitUntil: 'load' });
try {
  await page.waitForFunction(() => document.documentElement.classList.contains('ready') || document.documentElement.classList.contains('no-3d'), null, { timeout: 60000 });
} catch (e) {
  logs.push('timeout waiting for ready');
}
console.log(`ready after ${Date.now() - t0} ms`);
const ev = opt('eval');
if (ev) {
  await page.evaluate(ev);
}
const frames = opt('frames');
if (frames) {
  mkdirSync(frames, { recursive: true });
  const every = Number(opt('every', '1000'));
  const count = Number(opt('count', '10'));
  for (let i = 0; i < count; i++) {
    await page.waitForTimeout(every);
    await page.screenshot({ path: `${frames}/f${String(i).padStart(2, '0')}.png` });
  }
} else {
  await page.waitForTimeout(wait);
  const ev2 = opt('eval2');
  if (ev2) {
    await page.evaluate(ev2);
    await page.waitForTimeout(Number(opt('wait2', '1500')));
  }
  await page.screenshot({ path: out });
}
let fps = '?';
try {
  fps = await page.evaluate(
  () =>
    new Promise((r) => {
      let n = 0;
      const s = performance.now();
      const f = () => (++n, performance.now() - s < 1000 ? requestAnimationFrame(f) : r(n));
      requestAnimationFrame(f);
    }),
);
} catch (e) {
  console.log('fps measure failed (page reloaded?)');
}
console.log(`fps (swiftshader) ~${fps}`);
for (const l of logs) if (!/GPU stall|ReadPixels/.test(l)) console.log(l);
await browser.close();
