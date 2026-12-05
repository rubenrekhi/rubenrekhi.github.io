// 6.7 / 2.3 / 2.4: renderer.info at title and in-game street, phone viewport. LABEL env names the build.
import { launch, open, rec, frames_, snap } from './lib-final.mjs';
const LABEL = process.env.LABEL || 'main';
const b = await launch();
const measure = (page) => page.evaluate(async () => {
  const w = window.__world, r = w.renderer; r.info.autoReset = false; r.info.reset();
  let n = 0; await new Promise((res) => { const off = w.addTick(() => { if (++n >= 4) { off(); res(); } }); });
  const calls = r.info.render.calls / 4, tris = r.info.render.triangles / 4;
  r.info.autoReset = true;
  let sk = 0, meshes = 0; w.scene.traverse((o) => { if (o.isSkinnedMesh && o.visible) sk++; });
  return { calls, tris, animated: w.folk.animated ?? null, skinned: sk, npcs: w.folk.people?.length ?? null };
});
const out = {};
let r = await open(b, { mobile: true });
await r.page.waitForTimeout(10000);
out.titleA = await measure(r.page);
out.titleB = await measure(r.page);
console.log(LABEL, 'title', JSON.stringify(out.titleA), JSON.stringify(out.titleB));
await r.page.screenshot({ path: `verify/shots-final/6.7-${LABEL}-title-phone.png` });
await r.page.click('#play-game', { noWaitAfter: true, timeout: 120000 });
await r.page.waitForFunction(() => window.__game && document.getElementById('app').classList.contains('playing'), null, { timeout: 120000 });
await r.page.waitForTimeout(40000);
out.streetA = await measure(r.page);
out.streetB = await measure(r.page);
console.log(LABEL, 'street', JSON.stringify(out.streetA), JSON.stringify(out.streetB));
await r.page.screenshot({ path: `verify/shots-final/6.7-${LABEL}-street-phone.png` });
console.log('errors', r.errors.length, r.errors.slice(0, 3));
import fs from 'node:fs'; fs.writeFileSync(`verify/results-perf-${LABEL}.json`, JSON.stringify(out, null, 1));
await b.close();
