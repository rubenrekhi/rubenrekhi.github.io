// Part A section 3: 8.7 deep links, 8.8 static fallbacks, #1 logos
import { launch, open, rec, cam, snap, tod, frames_, GL, URL } from './lib.mjs';
const b = await launch();
const only = process.argv[2] || 'all';

if (only === 'all' || only === 'deep') {
  const ids = ['waterloo', 'jenna', 'shopify', 'sevino', 'studio', 'prime', 'studio3d', 'stripe', 'robinhood', 'blog', 'contact', 'graduation'];
  const rows = [];
  for (const id of ids) {
    const { page, ctx, errors } = await open(b, { path: `?debug#${id}`, w: 480, h: 270 });
    await page.waitForFunction(() => document.getElementById('app').classList.contains('reading'), null, { timeout: 60000 }).catch(() => {});
    const r = await page.evaluate((id) => {
      const g = window.__game; const d = document.querySelector('.pane-detail .detail');
      const o = window.__world.debug.prims.objects.get(id); const e = o?.world?.elements;
      return { detail: d?.dataset.id || null, reading: document.getElementById('app').classList.contains('reading'), playing: document.getElementById('app').classList.contains('playing'), P: g ? [+g.P.x.toFixed(1), +g.P.z.toFixed(1)] : null, lm: e ? [+e[12].toFixed(1), +e[14].toFixed(1)] : null };
    }, id);
    r.dist = r.P && r.lm ? +Math.hypot(r.P[0] - r.lm[0], r.P[1] - r.lm[1]).toFixed(1) : null;
    rows.push({ id, ...r, errs: errors.length });
    if (['waterloo', 'prime', 'robinhood'].includes(id)) await snap(page, `8.7-deeplink-${id}`);
    await ctx.close();
  }
  console.log(JSON.stringify(rows));
  const bad = rows.filter((r) => r.detail !== r.id || !r.reading || (r.dist !== null && r.dist > 40));
  rec('8.7', bad.length ? 'FAIL' : 'PASS', `${rows.length} deep links #id: detail opened for right id in ${rows.filter((r) => r.detail === r.id).length}/${rows.length}; player->landmark distance m: ${rows.map((r) => r.id + '=' + r.dist).join(', ')}; console errors: ${rows.reduce((a, r) => a + r.errs, 0)}`, bad.length ? 'bad: ' + JSON.stringify(bad) : 'hash routing in main.js only handles this deep link (grep: readHash/location.hash)');
}

if (only === 'all' || only === 'static') {
  // no JS
  {
    const ctx = await b.newContext({ viewport: { width: 480, height: 800 }, javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto(URL);
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => { const s = document.getElementById('static'); const cs = getComputedStyle(s); return { display: cs.display, vis: cs.visibility, h: s.getBoundingClientRect().height, len: s.innerText.length }; }).catch((e) => ({ err: String(e) }));
    // JS disabled => evaluate fails; fall back to screenshot + HTML
    const html = await page.content();
    await page.screenshot({ path: 'verify/shots/8.8-no-js.png', fullPage: false });
    const txt = (await page.locator('#static').innerText().catch(() => '')) || '';
    const need = ['Waterloo', 'Robinhood', 'Stripe', 'Prime Intellect', 'Shopify', 'Jenna', 'Sevino', 'Blog'];
    const missing = need.filter((n) => !txt.includes(n));
    const vis = await page.locator('#static').isVisible();
    rec('8.8a', vis && !missing.length ? 'PASS' : 'FAIL', `JS disabled: #static visible=${vis}, text length=${txt.length}, missing keywords=${JSON.stringify(missing)}`, 'screenshot 8.8-no-js.png');
    await ctx.close();
  }
  // no WebGL
  {
    const b2 = await chromium_nogl();
    const ctx = await b2.newContext({ viewport: { width: 480, height: 800 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(URL);
    await page.waitForTimeout(4000);
    const txt = (await page.locator('#static').innerText().catch(() => '')) || '';
    const vis = await page.locator('#static').isVisible();
    const gl = await page.evaluate(() => { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); });
    const need = ['Waterloo', 'Robinhood', 'Stripe', 'Prime Intellect', 'Shopify', 'Jenna', 'Sevino', 'Blog'];
    const missing = need.filter((n) => !txt.includes(n));
    await page.screenshot({ path: 'verify/shots/8.8-no-webgl.png' });
    rec('8.8b', vis && !missing.length && !gl ? 'PASS' : 'FAIL', `WebGL disabled (webgl available=${gl}): #static visible=${vis}, text length=${txt.length}, missing=${JSON.stringify(missing)}, page errors=${errs.length}`, 'screenshot 8.8-no-webgl.png');
    await ctx.close(); await b2.close();
  }
}
await b.close();
async function chromium_nogl() { const { createRequire } = await import('node:module'); const { chromium } = createRequire(import.meta.url)('playwright'); return chromium.launch({ args: ['--disable-3d-apis', '--disable-gpu'] }); }
