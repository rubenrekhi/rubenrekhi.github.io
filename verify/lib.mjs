import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
export const URL0 = process.env.URL || 'http://127.0.0.1:4173/';
export const GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
export const INIT = `
window.__spy = { audio: [], text: [], sets: [], rec: false };
for (const n of ['createOscillator','createBufferSource']) {
  const C = window.AudioContext || window.webkitAudioContext; if (!C) break;
  const o = C.prototype[n]; C.prototype[n] = function(...a){ window.__spy.audio.push([performance.now(), n]); return o.apply(this,a); };
}
const ft = CanvasRenderingContext2D.prototype.fillText;
CanvasRenderingContext2D.prototype.fillText = function(t,...a){ if (String(this.font).startsWith('700 84px')) window.__spy.text.push([performance.now(), t]); return ft.call(this,t,...a); };
const fs = Float32Array.prototype.set;
Float32Array.prototype.set = function(a, off){ if (window.__spy.rec && Array.isArray(a) && a.length===3) window.__spy.sets.push([performance.now(), off|0, a[0],a[1],a[2]]); return fs.call(this,a,off); };
`;
export async function launch() { return chromium.launch({ args: GL }); }
export async function open(browser, opts = {}, path = '?debug', {play = true} = {}) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (['error','warning'].includes(m.type())) errors.push(m.type() + ': ' + m.text()); });
  await page.goto(URL0 + path);
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 120000 });
  if (play) {
    await page.click('#play-game', { noWaitAfter: true, timeout: 120000 });
    await page.waitForFunction(() => window.__game && document.getElementById('app').classList.contains('playing'), null, { timeout: 60000 });
    await page.waitForTimeout(3000);
  }
  return { page, ctx, errors };
}
export const frames = (page, n) => page.evaluate((n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
