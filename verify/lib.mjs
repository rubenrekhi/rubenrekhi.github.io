import { createRequire } from 'node:module';
import { writeFileSync, appendFileSync, existsSync, readFileSync } from 'node:fs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
export const GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
export const URL = process.env.URL || 'http://127.0.0.1:4173/';
export const SHOTS = new URL_('verify/shots/').pathname;
function URL_(p) { return new globalThis.URL(p, 'file://' + process.cwd() + '/'); }
export const results = [];
export function rec(id, result, evidence, notes = '') {
  console.log(`[${result}] ${id}: ${evidence} ${notes}`);
  results.push({ id, result, evidence, notes });
  appendFileSync('verify/results-A.jsonl', JSON.stringify({ id, result, evidence, notes }) + '\n');
}
export async function launch() { return chromium.launch({ args: GL }); }
export async function open(browser, { w = 480, h = 270, mobile = false, path = '?debug', base = URL, wait = true, js = true } = {}) {
  const ctx = await browser.newContext(mobile ? { ...devices['iPhone 13'], viewport: { width: 390, height: 664 }, deviceScaleFactor: 1 } : { viewport: { width: w, height: h }, deviceScaleFactor: 1, javaScriptEnabled: js });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && errors.push(`${m.type()}: ${m.text()}`));
  await page.goto(base + path);
  if (wait) await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 180000 });
  return { page, ctx, errors };
}
export const shotPath = (name) => `verify/shots/${name}.png`;
// freeze the camera at pos looking at look (re-applied every frame), hide the UI, wait N frames, screenshot
export async function cam(page, { pos, look, fov = 55, track = null, frames = 4 }) {
  await page.evaluate(({ pos, look, fov, track }) => {
    const w = window.__world;
    if (!document.getElementById('v-hide')) {
      const s = document.createElement('style'); s.id = 'v-hide';
      s.textContent = '#app > *:not(#scene){display:none!important} body>*:not(#app):not(script){display:none!important}';
      document.head.appendChild(s);
    }
    w.setCameraOverride((dt, c) => {
      let p = pos, l = look;
      if (track) { const car = w.vehicles.cars[track.car]; const [fx, fy, fz] = track.off; const sh = Math.sin(car.heading), ch = Math.cos(car.heading); p = [car.x + sh * fz + ch * fx, car.y + fy, car.z + ch * fz - sh * fx]; l = [car.x, car.y + 0.5, car.z]; }
      c.fov = fov; c.updateProjectionMatrix(); c.position.set(p[0], p[1], p[2]); c.lookAt(l[0], l[1], l[2]);
    });
  }, { pos, look, fov, track });
  await frames_(page, frames);
}
export async function frames_(page, n) {
  await page.evaluate((n) => new Promise((res) => { let k = 0; const off = window.__world.addTick(() => { if (++k >= n) { off(); res(); } }); }), n);
}
export async function snap(page, name) { await page.screenshot({ path: shotPath(name) }); return shotPath(name); }
export async function tod(page, name) { await page.evaluate((n) => window.__world.setTimeOfDay(n, true), name); await frames_(page, 3); }
export function flush() { writeFileSync('verify/results-A.json', JSON.stringify(results, null, 1)); }
