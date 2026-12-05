// X.2: ~3 min scripted session per viewport, collecting console errors/warnings (GL driver perf noise separated).
import fs from 'node:fs';
import { launch, open, frames } from './lib.mjs';
const b = await launch(); const out = {};
for (const [name, vp, mob] of [['desktop480x270', { width: 480, height: 270 }, false], ['phone390x664', { width: 390, height: 664 }, true]]) {
  const { page, errors, ctx } = await open(b, { viewport: vp, hasTouch: mob, isMobile: mob });
  const t0 = Date.now(); const steps = [];
  const hold = async (keys, ms) => { for (const k of keys) await page.keyboard.down(k); await page.waitForTimeout(ms); for (const k of keys.reverse()) await page.keyboard.up(k); };
  await hold(['KeyW'], 8000); steps.push('walk');
  await hold(['ShiftLeft', 'KeyW'], 12000); steps.push('surge');
  for (let i = 0; i < 4; i++) { await page.keyboard.press('KeyJ'); await page.waitForTimeout(1500); } steps.push('punch x4');
  for (let i = 0; i < 4; i++) { await page.keyboard.press('KeyN'); await page.waitForTimeout(4000); } steps.push('N cycle x4');
  await page.keyboard.press('Space'); await page.waitForTimeout(3000); steps.push('jump');
  await page.keyboard.press('KeyH'); await page.waitForTimeout(1000); steps.push('horn');
  await page.keyboard.press('KeyM'); await page.waitForTimeout(2500); await page.keyboard.press('Escape'); steps.push('missions list');
  const ids = await page.evaluate(() => { try { return window.__world.landmarks?.map?.((l) => l.id) || null; } catch { return null; } });
  await hold(['KeyA'], 4000); await hold(['KeyW'], 6000); await hold(['ShiftLeft', 'KeyD'], 6000); steps.push('turn+surge');
  while (Date.now() - t0 < 180000) { await hold(['KeyW'], 4000); await page.keyboard.press('KeyJ'); }
  const res = await page.evaluate(() => window.__game.active);
  out[name] = { seconds: Math.round((Date.now() - t0) / 1000), steps, stillActive: res, errors: errors.filter((e) => !/GPU stall due to ReadPixels/.test(e)), glStallWarnings: errors.filter((e) => /GPU stall/.test(e)).length };
  console.log(name, JSON.stringify(out[name]));
  await page.screenshot({ path: `verify/shots/X.2-${name}-end.png` }); await ctx.close();
}
fs.writeFileSync('verify/results-B8.json', JSON.stringify(out, null, 1)); console.log('DONE8'); await b.close();
