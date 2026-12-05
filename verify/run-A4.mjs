// Part A section 4: #1 logos
import { launch, open, rec, cam, snap, tod, frames_ } from './lib.mjs';
const b = await launch();
{
  const { page, ctx, errors } = await open(b, { w: 640, h: 360 });
  const signs = await page.evaluate(() => {
    const w = window.__world; const out = []; const objs = w.debug.prims.objects;
    const lm = [...objs.entries()].map(([id, o]) => ({ id, x: o.world.elements[12], z: o.world.elements[14] }));
    w.scene.updateMatrixWorld(true);
    w.scene.traverse((m) => {
      if (!m.isMesh || m.geometry?.type !== 'PlaneGeometry' || !m.material?.emissiveMap || !m.material.map?.image) return;
      const im = m.material.map.image; if (im.width !== 1024 || im.height !== 256) return;
      if (Math.abs(m.rotation.y) > 1e-3) return; // front face (the back copy is turned round)
      const e = m.matrixWorld.elements; const pos = [e[12], e[13], e[14]];
      const n = [e[8], e[9], e[10]], t = [e[0], e[1], e[2]]; const nl = Math.hypot(...n), tl = Math.hypot(...t);
      let best = null, bd = 1e9; for (const l of lm) { const d = Math.hypot(l.x - pos[0], l.z - pos[2]); if (d < bd) { bd = d; best = l.id; } }
      out.push({ id: best, pos, n: n.map((v) => v / nl), t: t.map((v) => v / tl), width: m.geometry.parameters.width * tl, height: m.geometry.parameters.height * tl, dist: bd, visible: m.visible && m.parent?.visible });
    });
    return out;
  });
  console.log(JSON.stringify(signs.map((s) => ({ id: s.id, y: +s.pos[1].toFixed(1), w: +s.width.toFixed(1), d: +s.dist.toFixed(1) }))));
  const want = ['prime', 'stripe', 'robinhood', 'shopify', 'waterloo', 'jenna', 'sevino'];
  const have = signs.map((s) => s.id);
  const missing = want.filter((w) => !have.includes(w));
  rec('1.1', missing.length ? 'FAIL' : 'PASS', `sign meshes (1024x256 logo planes) found for: ${JSON.stringify(have)}; missing: ${JSON.stringify(missing)}; sizes m: ${signs.map((s) => `${s.id} ${s.width.toFixed(1)}x${s.height.toFixed(1)} @y=${s.pos[1].toFixed(0)}`).join('; ')}`, "close-up shots 1.1-<id>-close.png. 'studio' and 'studio3d' (projects, not companies) have no logo design");
  await tod(page, 'day');
  const P = (s, k, up = 0) => [s.pos[0] + s.n[0] * k, s.pos[1] + up, s.pos[2] + s.n[2] * k];
  for (const s of signs) {
    await cam(page, { pos: P(s, Math.max(14, s.width * 1.6)), look: s.pos, fov: 40 }); await snap(page, `1.1-${s.id}-close`);
  }
  for (const s of signs) {
    await cam(page, { pos: [s.pos[0] + s.n[0] * 60, 2, s.pos[2] + s.n[2] * 60], look: s.pos, fov: 55 }); await snap(page, `1.3-${s.id}-street60m`);
  }
  for (const s of signs) { // grazing: along the wall plane, 1.2 m off it
    await cam(page, { pos: [s.pos[0] + s.t[0] * 45 + s.n[0] * 1.2, s.pos[1] + 3, s.pos[2] + s.t[2] * 45 + s.n[2] * 1.2], look: s.pos, fov: 40 }); await snap(page, `1.5-${s.id}-grazing45m`);
  }
  for (const s of signs.filter((s) => ['prime', 'stripe'].includes(s.id))) { // far grazing for depth precision
    await cam(page, { pos: [s.pos[0] + s.t[0] * 140 + s.n[0] * 3, s.pos[1] + 5, s.pos[2] + s.t[2] * 140 + s.n[2] * 3], look: s.pos, fov: 25 }); await snap(page, `1.5-${s.id}-grazing140m`);
  }
  for (const t of ['dusk', 'night']) {
    await tod(page, t);
    for (const s of signs) { await cam(page, { pos: [s.pos[0] + s.n[0] * 60, 2, s.pos[2] + s.n[2] * 60], look: s.pos, fov: 55 }); await snap(page, `1.4-${s.id}-street60m-${t}`); }
  }
  // 1.2 title overview, real UI (no hiding), desktop + phone, three times of day
  await ctx.close();
  for (const [nm, o] of [['desktop', { w: 960, h: 540 }], ['phone', { mobile: true }]]) {
    const r = await open(b, o);
    for (const t of ['day', 'dusk', 'night']) {
      await r.page.evaluate((t) => window.__world.setTimeOfDay(t, true), t);
      await frames_(r.page, 4);
      await r.page.screenshot({ path: `verify/shots/1.2-title-${nm}-${t}.png` });
    }
    await r.ctx.close();
  }
  rec('1.2/1.4', 'TBD', 'title overview screenshots desktop 960x540 + phone 390x664 at day, dusk(golden), night: verify/shots/1.2-title-*.png; street 60 m at dusk/night: 1.4-*.png', 'PASS/FAIL on legibility is a visual judgement - see notes in report');
  rec('1.5', 'TBD', 'grazing shots at 45 m (all) and 140 m (prime, stripe); code: sign face z=0.05 vs frame front z=+0.03 (2 cm gap), no polygonOffset in signs.js', 'visual judgement - see notes');
}
await b.close();
