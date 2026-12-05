import fs from 'node:fs';
import { launch, open, rec, cam, snap, frames_ } from './lib-final.mjs';
const INIT = fs.readFileSync('verify/lib-B.mjs', 'utf8').match(/INIT = `([\s\S]*?)`;/)[1];
const b = await launch();
const { page, errors } = await open(b, { w: 760, h: 430, play: true, init: INIT });
await page.evaluate(() => {
  const W = window.__world, G = window.__game;
  window.T = {
    place(x, z, yaw) { G.P.x = x; G.P.z = z; G.P.vx = G.P.vz = 0; G.P.surge = 0; G.P.facing = yaw; G.cam.yaw = yaw; G.cam.snap = true; },
    // every instanced-mesh instance within r of x,z that is currently non-zero
    near(x, z, r) { const out = []; const m = new W.camera.matrixWorld.constructor(); let mi = 0;
      W.scene.traverse((o) => { if (!o.isInstancedMesh) return; const id = mi++; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const e = m.elements; if (Math.hypot(e[12] - x, e[14] - z) < r && Math.abs(e[0]) + Math.abs(e[5]) + Math.abs(e[10]) > 1e-4) out.push({ id, i }); } }); return out; },
    scales(list) { const m = new W.camera.matrixWorld.constructor(); const meshes = []; W.scene.traverse((o) => o.isInstancedMesh && meshes.push(o)); return list.map(({ id, i }) => { meshes[id].getMatrixAt(i, m); const e = m.elements; return { id, i, name: (meshes[id].userData.items?.[i]?.name || meshes[id].name || meshes[id].geometry.type) + '|' + (meshes[id].userData.items ? 'city' : 'prim'), hy: +e[13].toFixed(2), verts: meshes[id].geometry.attributes.position.count, s: Math.abs(e[0]) + Math.abs(e[5]) + Math.abs(e[10]) }; }); },
  };
});
const kinds = await page.evaluate(() => { const c = {}; for (const o of window.__world.colliders.all) { const k = o.kind + (o.breakable ? '*' : ''); c[k] = (c[k] || 0) + 1; } return c; });
console.log('collider kinds', JSON.stringify(kinds));
rec('4.x-collider-kinds', 'INFO', JSON.stringify(kinds));
const frames = (n) => frames_(page, n);
async function lane(kind, label, extra = '') {
  const cand = await page.evaluate(({ kind }) => {
    const W = window.__world; const all = W.colliders.all.filter((o) => o.kind === kind && o.breakable);
    for (const o of all) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (W.colliders.query(o.x, o.z, 3).some((q) => q !== o && !q.breakable)) continue;
      let clear = true; for (let d = 1.5; d <= 12; d += 0.7) { const x = o.x + dx * d, z = o.z + dz * d; if (W.colliders.query(x, z, 0.9).some((q) => q !== o)) { clear = false; break; } }
      if (clear) return { x: o.x, z: o.z, dx, dz, idx: W.colliders.all.indexOf(o), n: all.length };
    }
    return { none: true, n: all.length };
  }, { kind });
  if (cand.none) { rec(`4.1-${label}`, 'FAIL', `no clear lane / zero candidates among ${cand.n} breakable ${kind} colliders`); return; }
  const pre = await page.evaluate(({ c }) => { const o = window.__world.colliders.all[c.idx]; window.T.o = o; const near = window.T.near(o.x, o.z, 0.9); window.T.nearList = near; window.T['list_' + o.kind] = near; window.__spy.audio.length = 0;
    window.T.place(o.x + c.dx * 11, o.z + c.dz * 11, Math.atan2(-c.dx, -c.dz));
    window.T.log = []; window.T.stop = false; const G = window.__game; const f = () => { window.T.log.push({ x: G.P.x, z: G.P.z, v: Math.hypot(G.P.vx, G.P.vz), there: window.__world.colliders.all.includes(o) }); if (!window.T.stop) requestAnimationFrame(f); }; requestAnimationFrame(f);
    return { near: near.length, o: { x: o.x, z: o.z } }; }, { c: cand });
  // 'before' picture from the side (game view, HUD kept)
  const px = -cand.dz, pz = cand.dx;
  await cam(page, { pos: [cand.x + px * 4.5 + cand.dx * 3, 2.2, cand.z + pz * 4.5 + cand.dz * 3], look: [cand.x + px * 1.2, 2.6, cand.z + pz * 1.2], fov: 50, hide: false, frames: 3 });
  await snap(page, `4.1-${label}-1-before`);
  await page.evaluate(() => window.__world.setCameraOverride(null));
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
  let removed = false; const t0 = Date.now();
  while (Date.now() - t0 < 90000) { await page.waitForTimeout(500); if (await page.evaluate(() => !window.__world.colliders.all.includes(window.T.o))) { removed = true; break; } }
  await page.waitForTimeout(800);
  await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
  const res = await page.evaluate(() => { window.T.stop = true; const o = window.T.o; const log = window.T.log; const i = log.findIndex((s) => !s.there);
    const pre = i > 0 ? Math.max(...log.slice(Math.max(0, i - 4), i).map((s) => s.v)) : null; const post = i >= 0 ? log.slice(i, i + 4).map((s) => s.v) : [];
    return { pre, post, ratio: pre ? Math.min(...post) / pre : null, blk: (() => { let mi = 0, lo = 1e9; for (let k = 0; k < 6; k++) if (log[i + k] && log[i + k].v < lo) { lo = log[i + k].v; mi = k; } const q = log[i + mi]; return q ? window.__world.colliders.query(q.x, q.z, 1.0).filter((c) => c !== o).map((c) => c.kind) : []; })(), scales: window.T.scales(window.T.nearList), audio: window.__spy.audio.length }; });
  await cam(page, { pos: [cand.x + px * 4.5 + cand.dx * 3, 2.2, cand.z + pz * 4.5 + cand.dz * 3], look: [cand.x + px * 1.2, 2.6, cand.z + pz * 1.2], fov: 50, hide: false, frames: 3 });
  await snap(page, `4.1-${label}-2-after`);
  await page.evaluate(() => window.__world.setCameraOverride(null));
  const zeroed = res.scales.filter((s) => s.s < 1e-4).length, left = res.scales.filter((s) => s.s >= 1e-4);
  const ok = removed && zeroed >= 1;
  rec(`4.1-${label}`, ok ? 'PASS' : 'FAIL', `collider removed=${removed}; instances within 0.9 m before=${pre.near}, now zero-scale=${zeroed}, still visible=${left.length} ${JSON.stringify(left.slice(0, 6).map((l) => ({ m: l.name, y: l.hy, v: l.verts, s: +l.s.toFixed(2) })))}; speed pre ${res.pre?.toFixed(1)} -> min post ${Math.min(...res.post).toFixed(1)} (ratio ${res.ratio?.toFixed(2)}; frame-of-impact ${(res.post[0]/res.pre).toFixed(2)}; post frames ${res.post.map((v)=>v.toFixed(1))}); audio nodes ${res.audio}; solid colliders near the slowest post-impact frame: ${JSON.stringify(res.blk)}${extra}`, `4.1-${label}-1-before.png, 4.1-${label}-2-after.png`);
  return { cand };
}
const out = {};
const KS = (process.env.KINDS || 'lamp,bench,bin,hydrant,bollard,tree').split(',');
for (const l of KS) out[l] = await lane(l, l);
// ---- 4.5 respawn of the last smashed lamp-ish prop: smash a bench again? use lamp: re-run state check via a tiny viewport
// the lamp smashed first is out.lamp; teleport 60 m away and wait for the game to restore it
if (out.lamp && process.env.RESP) {
  await page.setViewportSize({ width: 200, height: 112 });
  const o = out.lamp.cand;
  await page.evaluate(({ o }) => { const G = window.__game; window.T.place(o.x + 70 * (o.x < 0 ? 1 : -1), o.z, 0); }, { o });
  let back = false; const t0 = Date.now();
  while (Date.now() - t0 < 420000) { await page.waitForTimeout(3000); if (await page.evaluate(({ o }) => window.__world.colliders.all.some((q) => q.kind === 'lamp' && Math.abs(q.x - o.x) < 0.01 && Math.abs(q.z - o.z) < 0.01), { o })) { back = true; break; } }
  const sc = await page.evaluate(() => window.T.scales(window.T.list_lamp));
  rec('4.5', back && sc.every((s) => s.s > 1e-4) ? 'PASS' : 'FAIL', `lamp smashed, player teleported ~70 m away; collider restored=${back} after ${Math.round((Date.now() - t0) / 1000)} s wall; instance scales restored: ${sc.filter((s) => s.s > 1e-4).length}/${sc.length}`);
  await page.setViewportSize({ width: 480, height: 270 });
}
console.log('errors', errors.length, errors.slice(0, 3));
fs.writeFileSync('verify/results-f5.json', JSON.stringify({ kinds, errors }, null, 1));
await b.close();
