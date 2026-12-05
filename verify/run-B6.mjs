// 2.4: renderer.info and NPC count, phone + desktop-size, old (105dac3, :4174) vs main (:4173)
import fs from 'node:fs';
import { launch } from './lib.mjs';
const b = await launch(); const out = {};
for (const [name, url] of [['old105dac3', 'http://127.0.0.1:4174/'], ['main', 'http://127.0.0.1:4173/']]) {
  for (const [vn, vp, mobile] of [['phone390x664', { width: 390, height: 664 }, true], ['desktop1280x720', { width: 1280, height: 720 }, false]]) {
    const ctx = await b.newContext({ viewport: vp, hasTouch: mobile, isMobile: mobile });
    const page = await ctx.newPage();
    await page.goto(url + '?debug'); await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 120000 });
    await page.click('#play-game', { noWaitAfter: true, timeout: 120000 });
    await page.waitForFunction(() => window.__game, null, { timeout: 90000 }); await page.waitForTimeout(6000);
    const r = await page.evaluate(() => { const W = window.__world; const i = W.renderer.info; const f = W.debug.folk; return { calls: i.render.calls, tris: i.render.triangles, people: f.people.length, rigged: f.rigged, geometries: i.memory.geometries }; });
    out[name + '/' + vn] = r; console.log(name, vn, JSON.stringify(r)); await ctx.close();
  }
}
fs.writeFileSync('verify/results-B6.json', JSON.stringify(out, null, 1)); console.log('DONE6'); await b.close();
