// Render the social preview image (public/og.jpg, 1200×630) from the live site.
// Usage: node tools/og.mjs [--url http://127.0.0.1:4173/] [--tod dusk] [--t 2026.92] [--out public/og.jpg]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const url = opt('url', 'http://127.0.0.1:4173/');
const tod = opt('tod', 'dusk');
const t = opt('t', '');
const out = opt('out', 'public/og.jpg');

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.addInitScript(() => sessionStorage.setItem('rr-intro', '1'));
await page.goto(url + (url.includes('?') ? '&' : '?') + 'debug');
await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 60000 });
await page.evaluate(
  ({ tod, t }) => {
    document.querySelector(`[data-tod=${tod}]`).click();
    for (const s of ['#panel', '#timeline', '#caption', '#osd', '#topbar', '.lbl-me']) {
      const el = document.querySelector(s);
      if (el) el.style.display = 'none';
    }
    for (const el of document.querySelectorAll('.lbl-minor, .lbl-year')) el.style.display = 'none';
    const w = window.__world;
    if (t) w.setTime(Number(t), { immediate: true, followCam: false });
    w.setInsets({ left: 470, right: 0, top: 0, bottom: 0 });
    w.overview(0.01);
    const card = document.createElement('div');
    card.className = 'card';
    card.style.cssText = 'position:absolute;left:36px;bottom:36px;width:430px;padding:26px 28px 24px;z-index:50';
    card.innerHTML = `<div style="display:flex;align-items:center;gap:10px"><span style="width:24px;height:24px;display:block"><svg viewBox="0 0 64 64" width="24" height="24" aria-hidden="true"><rect width="64" height="64" rx="15" fill="#2753cf"/><path d="M24.5 46V31.5c0-6.6 4.9-11.5 11.5-11.5h4.5" fill="none" stroke="#fff" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span></div>
      <div style="font:400 64px/0.95 var(--serif);letter-spacing:-0.012em;margin:16px 0 12px">Ruben Rekhi</div>
      <div style="font-size:19px;line-height:1.4;color:var(--ink)">I build agents, the harnesses they run in, and the environments that train them.</div>
      <div style="margin-top:14px;font:500 12px/1.5 var(--mono);color:var(--muted)">Prime Intellect · Waterloo CS · Stripe and Robinhood ’27</div>`;
    document.querySelector('#app').appendChild(card);
  },
  { tod, t },
);
await page.waitForTimeout(9000);
await page.screenshot({ path: out, type: 'jpeg', quality: 88 });
console.log('wrote', out);
await browser.close();
