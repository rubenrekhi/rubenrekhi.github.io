// Part A section 6: perf proxy (6.7), fps probe
import { launch, open, rec, frames_ } from './lib.mjs';
const b = await launch();
const out = {};
for (const [label, base] of [['105dac3', 'http://127.0.0.1:4174/'], ['main', 'http://127.0.0.1:4173/']]) {
  for (const [vp, o] of [['desktop 480x270', { w: 480, h: 270 }], ['phone 390x664', { mobile: true }]]) {
    const { page, ctx } = await open(b, { ...o, base });
    await page.waitForTimeout(1500);
    const r = await page.evaluate(async () => {
      const w = window.__world; const info = w.renderer.info;
      await new Promise((res) => { let k = 0; const off = w.addTick(() => { if (++k >= 6) { off(); res(); } }); });
      const t0 = performance.now(); let n = 0; await new Promise((res) => { const off = w.addTick(() => { if (++n >= 6) { off(); res(); } }); });
      const fps = 6 / ((performance.now() - t0) / 1000);
      let meshes = 0, inst = 0, skinned = 0, tris = 0;
      w.scene.traverse((m) => { if (m.isInstancedMesh) inst++; if (m.isSkinnedMesh) skinned++; if (m.isMesh) meshes++; });
      return { calls: info.render.calls, tris: info.render.triangles, geoms: info.memory.geometries, tex: info.memory.textures, programs: info.programs?.length, meshes, inst, skinned, fps: +fps.toFixed(1), dpr: w.renderer.getPixelRatio(), shadowMap: w.env?.sun?.shadow?.mapSize?.x };
    });
    out[`${label} | ${vp}`] = r;
    console.log(label, vp, JSON.stringify(r));
    await ctx.close();
  }
}
await b.close();
import { writeFileSync } from 'node:fs'; writeFileSync('verify/perf-A.json', JSON.stringify(out, null, 1));
