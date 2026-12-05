import { createRequire } from 'node:module';
import { appendFileSync } from 'node:fs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
export const GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
export const URL0 = process.env.URL || 'http://127.0.0.1:4173/';
export const SH = 'verify/shots-final/';
export function rec(id, result, evidence, shots = '') {
  console.log(`[${result}] ${id}: ${evidence} ${shots}`);
  appendFileSync('verify/results-final.jsonl', JSON.stringify({ id, result, evidence, shots }) + '\n');
}
export const launch = () => chromium.launch({ args: GL });
export async function open(browser, { w = 480, h = 270, mobile = false, path = '?debug', play = false, js = true, init = null } = {}) {
  const ctx = await browser.newContext(mobile ? { ...devices['iPhone 13'], viewport: { width: 390, height: 664 }, deviceScaleFactor: 1 } : { viewport: { width: w, height: h }, deviceScaleFactor: 1, javaScriptEnabled: js });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver|ReadPixels/.test(m.text()) && errors.push(`${m.type()}: ${m.text()}`));
  await page.goto(URL0 + path);
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 240000 });
  if (play) {
    await page.click('#play-game', { noWaitAfter: true, timeout: 120000 });
    await page.waitForFunction(() => window.__game && document.getElementById('app').classList.contains('playing'), null, { timeout: 120000 });
    await page.waitForTimeout(3000);
  }
  return { page, ctx, errors };
}
export const frames_ = (page, n) => page.evaluate((n) => new Promise((res) => { let k = 0; const off = window.__world.addTick(() => { if (++k >= n) { off(); res(); } }); }), n);
export async function cam(page, { pos, look, fov = 55, frames = 4, hide = true }) {
  await page.evaluate(({ pos, look, fov, hide }) => {
    const w = window.__world;
    if (hide && !document.getElementById('v-hide')) {
      const s = document.createElement('style'); s.id = 'v-hide';
      s.textContent = '#app > *:not(#scene){display:none!important} body>*:not(#app):not(script){display:none!important}';
      document.head.appendChild(s);
    }
    w.setCameraOverride((dt, c) => { c.fov = fov; c.updateProjectionMatrix(); c.position.set(...pos); c.lookAt(...look); });
  }, { pos, look, fov, hide });
  await frames_(page, frames);
}
export const snap = async (page, name) => { await page.screenshot({ path: `${SH}${name}.png`, timeout: 180000 }); return name; };
export const tod = async (page, n) => { await page.evaluate((n) => window.__world.setTimeOfDay(n, true), n); await frames_(page, 3); };
