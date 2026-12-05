import { launch, open, rec, cam, snap, tod, frames_ } from './lib-final.mjs';
const b = await launch();
{
  const { page, ctx } = await open(b, { w: 640, h: 360 });
  // all logo panels (any face)
  const signs = await page.evaluate(() => {
    const w = window.__world; const out = []; const lm = [...w.debug.prims.objects.entries()].map(([id, o]) => ({ id, x: o.world.elements[12], z: o.world.elements[14] }));
    w.scene.updateMatrixWorld(true);
    w.scene.traverse((m) => {
      if (!m.isMesh || !m.material?.emissiveMap || m.material.emissiveMap !== m.material.map || !m.geometry?.attributes?.position) return;
      const pos = m.geometry.attributes.position, e = m.matrixWorld.elements;
      const V = (i) => { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; };
      for (let q = 0; q + 3 < pos.count; q += 4) {
        const a = V(q), b = V(q + 1), c = V(q + 2), d = V(q + 3);
        const ctr = [0, 1, 2].map((k) => (a[k] + b[k] + c[k] + d[k]) / 4);
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const nl = Math.hypot(...n); n = n.map((x) => x / nl);
        const width = Math.max(Math.hypot(...u), Math.hypot(...v)); const t = (Math.hypot(...u) >= Math.hypot(...v) ? u : v); const tl = Math.hypot(...t);
        let best = null, bd = 1e9; for (const l of lm) { const dd = Math.hypot(l.x - ctr[0], l.z - ctr[2]); if (dd < bd) { bd = dd; best = l.id; } }
        out.push({ id: best, pos: ctr, n, t: t.map((x) => x / tl), width, height: Math.min(Math.hypot(...u), Math.hypot(...v)), dist: bd });
      }
    });
    return out;
  });
  console.log(JSON.stringify(signs.map((s) => ({ id: s.id, y: +s.pos[1].toFixed(1), w: +s.width.toFixed(1), n: s.n.map((v) => +v.toFixed(2)), d: +s.dist.toFixed(1) }))));
  const byId = {}; for (const s of signs) (byId[s.id] ||= []).push(s);
  const faces = Object.fromEntries(Object.entries(byId).map(([k, v]) => [k, v.length]));
  rec('1.1-panels', 'INFO', `logo panels per landmark: ${JSON.stringify(faces)}; sizes m: ${Object.entries(byId).map(([k, v]) => `${k} ${v[0].width.toFixed(0)}x${v[0].height.toFixed(0)}@y${v[0].pos[1].toFixed(0)}`).join('; ')}`);
  // street positions: use colliders to avoid being inside buildings; try along each panel normal at 60 m then ring of angles
  await tod(page, 'day');
  const streetPos = (s) => page.evaluate(({ s }) => {
    const c = window.__world.colliders;
    for (const d of [60, 55, 65, 50, 70, 45, 80]) for (const off of [0, 8, -8, 16, -16, 24, -24]) {
      const x = s.pos[0] + s.n[0] * d + s.t[0] * off, z = s.pos[2] + s.n[2] * d + s.t[2] * off;
      if (Math.abs(x) > 140 || Math.abs(z) > 100) continue;
      if (!c.query(x, z, 3).length) return { x, z, d, off };
    }
    return null;
  }, { s });
  const shots = [];
  for (const [id, list] of Object.entries(byId)) {
    for (const [fi, s] of list.entries()) {
      const p = await streetPos(s); if (!p) { rec(`1.3-${id}-f${fi}`, 'INFO', 'no free street spot found'); continue; }
      await cam(page, { pos: [p.x, 2, p.z], look: s.pos, fov: 55 }); shots.push(await snap(page, `1.3-${id}-f${fi}-street-d${p.d}`));
    }
  }
  // close views of one face each + grazing
  for (const [id, list] of Object.entries(byId)) {
    const s = list[0];
    await cam(page, { pos: [s.pos[0] + s.n[0] * Math.max(25, s.width * 1.7), s.pos[1] - 6, s.pos[2] + s.n[2] * Math.max(25, s.width * 1.7)], look: s.pos, fov: 45 }); await snap(page, `1.1-${id}-close`);
    await cam(page, { pos: [s.pos[0] + s.t[0] * 45 + s.n[0] * 1.2, s.pos[1] + 3, s.pos[2] + s.t[2] * 45 + s.n[2] * 1.2], look: s.pos, fov: 40 }); await snap(page, `1.5-${id}-grazing45`);
  }
  for (const id of ['prime', 'stripe']) { const s = byId[id]?.[0]; if (!s) continue; await cam(page, { pos: [s.pos[0] + s.t[0] * 140 + s.n[0] * 3, s.pos[1] + 5, s.pos[2] + s.t[2] * 140 + s.n[2] * 3], look: s.pos, fov: 25 }); await snap(page, `1.5-${id}-grazing140`); }
  // night street for each landmark first face
  await tod(page, 'night');
  for (const [id, list] of Object.entries(byId)) { const s = list[0]; const p = await streetPos(s); if (!p) continue; await cam(page, { pos: [p.x, 2, p.z], look: s.pos, fov: 55 }); await snap(page, `1.4-${id}-street-night`); }
  // skyline night wide (6.4/6.5)
  await cam(page, { pos: [-120, 45, 95], look: [0, 40, 0], fov: 60 }); await snap(page, '6.4-skyline-night-SW');
  await cam(page, { pos: [120, 45, -95], look: [0, 40, 0], fov: 60 }); await snap(page, '6.4-skyline-night-NE');
  await tod(page, 'day');
  await cam(page, { pos: [-120, 45, 95], look: [0, 40, 0], fov: 60 }); await snap(page, '6.5-skyline-day-SW');
  await ctx.close();
  fs_write(shots);
}
function fs_write() {}
// title overview: real UI
for (const [nm, o] of [['desktop', { w: 960, h: 540 }], ['phone', { mobile: true }]]) {
  const r = await open(b, o);
  for (const t of ['day', 'dusk', 'night']) {
    await r.page.evaluate((t) => window.__world.setTimeOfDay(t, true), t);
    await frames_(r.page, 4);
    await r.page.screenshot({ path: `verify/shots-final/1.2-title-${nm}-${t}.png` });
  }
  await r.ctx.close();
}
await b.close();
