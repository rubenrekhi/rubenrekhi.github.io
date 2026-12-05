import fs from 'node:fs';
import { launch, open, rec, cam, snap, frames_ } from './lib-final.mjs';
const b = await launch();
const { page, errors } = await open(b, { w: 400, h: 225, play: true });
await page.evaluate(() => { const G = window.__game; window.T = { place(x, z, yaw) { G.P.x = x; G.P.z = z; G.P.vx = G.P.vz = 0; G.P.surge = 0; G.P.facing = yaw; G.cam.yaw = yaw; G.cam.snap = true; } }; });
// ---- 6.8 NPC walkers: sweep the whole oscillation of every walker + live sampling
const sweep = await page.evaluate(async () => {
  const W = window.__world, ppl = W.folk.people; const bad = []; let n = 0; const HW = 150, HD = 110;
  const solid = new Set(['building', 'wall', 'landmark', 'fountain', 'quay', 'fence']);
  for (let step = 0; step < 36; step++) {
    const a = (step / 36) * Math.PI * 2;
    for (const p of ppl) p.t = ((a - p.ph) * p.range) / p.v;
    await new Promise((r) => requestAnimationFrame(r)); await new Promise((r) => requestAnimationFrame(r));
    for (const p of ppl) { n++; const off = Math.abs(p.x) > HW - 0.5 || Math.abs(p.z) > HD - 0.5; const hit = W.colliders.query(p.x, p.z, 0.25).filter((o) => solid.has(o.kind)); if (off || hit.length) bad.push({ x: +p.x.toFixed(1), z: +p.z.toFixed(1), off, kinds: hit.map((o) => o.kind) }); }
  }
  return { n, bad: bad.length, sample: bad.slice(0, 6), people: ppl.length };
});
rec('6.8-npc', sweep.bad === 0 ? 'PASS' : 'FAIL', `swept full walk range of ${sweep.people} NPCs in 36 phase steps (${sweep.n} samples): ${sweep.bad} inside solid colliders (building/wall/landmark/fountain/quay/fence, r=0.25) or off island; ${JSON.stringify(sweep.sample)}`);
// ---- 6.9 edges: 8 directions
const dirs = [['+x', 1, 0], ['-x', -1, 0], ['+z', 0, 1], ['-z', 0, -1], ['+x+z', 1, 1], ['+x-z', 1, -1], ['-x+z', -1, 1], ['-x-z', -1, -1]];
const edge = [];
for (const [nm, ux, uz] of dirs) {
  const r = await page.evaluate(({ ux, uz }) => { const G = window.__game; const px = ux ? ux * (144.5 - 8) : 0, pz = uz ? uz * (104.5 - 8) : 0; window.T.place(px, pz, Math.atan2(ux, uz)); window.T.mx = 0; window.T.mz = 0; window.T.miny = 0; window.T.fell = 0; window.T.stop = false;
    const f = () => { window.T.mx = Math.max(window.T.mx, Math.abs(G.P.x)); window.T.mz = Math.max(window.T.mz, Math.abs(G.P.z)); window.T.miny = Math.min(window.T.miny, G.P.y); if (G.P.fallT > 0) window.T.fell++; if (!window.T.stop) requestAnimationFrame(f); }; requestAnimationFrame(f); return 1; }, { ux, uz });
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
  if (ux) await page.keyboard.down(ux > 0 ? 'KeyD' : 'KeyA'); // camera yaw is set to heading, so W goes outward; sideways keys unneeded
  await page.waitForTimeout(8000);
  if (ux) await page.keyboard.up(ux > 0 ? 'KeyD' : 'KeyA');
  await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
  const o = await page.evaluate(() => { window.T.stop = true; const G = window.__game; return { mx: +window.T.mx.toFixed(1), mz: +window.T.mz.toFixed(1), miny: +window.T.miny.toFixed(2), fell: window.T.fell, x: +G.P.x.toFixed(1), z: +G.P.z.toFixed(1) }; });
  edge.push({ nm, ...o });
  if (nm === '+x+z') await snap(page, '6.9-corner-+x+z');
}
const fellAny = edge.filter((e) => e.mx > 145 || e.mz > 105 || e.miny < -0.5 || e.fell > 0);
rec('6.9-walk', fellAny.length ? 'FAIL' : 'PASS', `W+Shift (8 s) into 8 edges/corners from 8 m inside: ${JSON.stringify(edge)}; max |x| allowed ~144.5, |z| ~104.5; offenders ${JSON.stringify(fellAny)}`, '6.9-corner-+x+z.png');
// ---- 6.9 car into 2 edges
async function carEdge(label, ux, uz) {
  const info = await page.evaluate(({ ux, uz }) => { const W = window.__world, G = window.__game; const v = W.vehicles; const car = v.cars.find((c) => c.state === 'traffic' || c.state === 'parked') || v.cars[0]; window.T.car = car; const x0 = ux ? ux * 128 : 0, z0 = uz ? uz * 90 : 0; car.x = x0; car.z = z0; car.heading = Math.atan2(ux, uz); window.T.place(x0 + 1.5, z0 + 1.5, 0); return { id: car.id, state: car.state }; }, { ux, uz });
  await page.keyboard.press('KeyE'); await page.waitForTimeout(1500);
  const mode = await page.evaluate(() => window.__game.P.mode);
  await page.evaluate(({ ux, uz }) => { const car = window.T.car; car.x = ux ? ux * 128 : 0; car.z = uz ? uz * 90 : 0; car.heading = Math.atan2(ux, uz); window.T.mx = 0; window.T.mz = 0; window.T.miny = 0; window.T.stop = false; const f = () => { window.T.mx = Math.max(window.T.mx, Math.abs(car.x)); window.T.mz = Math.max(window.T.mz, Math.abs(car.z)); window.T.miny = Math.min(window.T.miny, car.y); if (!window.T.stop) requestAnimationFrame(f); }; requestAnimationFrame(f); }, { ux, uz });
  await page.keyboard.down('KeyW'); await page.waitForTimeout(25000); await page.keyboard.up('KeyW');
  const o = await page.evaluate(() => { window.T.stop = true; const c = window.T.car; return { mx: +window.T.mx.toFixed(1), mz: +window.T.mz.toFixed(1), miny: +window.T.miny.toFixed(2), x: +c.x.toFixed(1), z: +c.z.toFixed(1), y: +c.y.toFixed(2), speed: +(c.speed ?? c.v ?? 0).toFixed(1) }; });
  await snap(page, `6.9-car-${label}`);
  await page.keyboard.press('KeyE'); await page.waitForTimeout(800);
  return { mode, ...o };
}
const c1 = await carEdge('+x', 1, 0), c2 = await carEdge('-z', 0, -1);
rec('6.9-car', [c1, c2].every((c) => c.mode === 'car' && c.mx < 152 && c.mz < 112 && c.miny > -0.5) ? 'PASS' : 'PARTIAL', `drove a car 25 s W into +x edge and -z edge: ${JSON.stringify([c1, c2])} (island half-extents 150 x 110)`, '6.9-car-+x.png, 6.9-car--z.png');
// ---- 4.4 buildings stay solid under surge
const bres = [];
for (const kind of ['building', 'landmark']) {
  const cand = await page.evaluate(({ kind }) => { const W = window.__world; const all = W.colliders.all.filter((o) => o.kind === kind && o.h > 12);
    for (const o of all) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let clear = true; const R = o.R || Math.max(o.w || 4, o.d || 4) / 2; for (let d = R + 1.5; d <= R + 14; d += 0.7) { const x = o.x + dx * d, z = o.z + dz * d; if (W.colliders.query(x, z, 0.9).some((q) => q !== o)) { clear = false; break; } } if (clear) return { idx: W.colliders.all.indexOf(o), dx, dz, R, h: o.h, x: o.x, z: o.z }; } return null; }, { kind });
  if (!cand) { bres.push({ kind, result: 'no clear lane' }); continue; }
  const d0 = cand.R + 12; // start 12 m from the face
  await page.evaluate(({ c, d0 }) => { const o = window.__world.colliders.all[c.idx]; window.T.o = o; window.T.place(o.x + c.dx * d0, o.z + c.dz * d0, Math.atan2(-c.dx, -c.dz)); window.T.mind = 1e9; window.T.stop = false; const G = window.__game; const f = () => { window.T.mind = Math.min(window.T.mind, Math.hypot(G.P.x - o.x, G.P.z - o.z)); if (!window.T.stop) requestAnimationFrame(f); }; requestAnimationFrame(f); }, { c: cand, d0 });
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await page.waitForTimeout(9000); await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
  const o = await page.evaluate(() => { window.T.stop = true; const G = window.__game; return { still: window.__world.colliders.all.includes(window.T.o), speed: Math.hypot(G.P.vx, G.P.vz), minDist: window.T.mind, x: G.P.x, z: G.P.z }; });
  bres.push({ kind, h: cand.h, R: +cand.R.toFixed(1), startDist: +d0.toFixed(1), ...o, minDist: +o.minDist.toFixed(1), speed: +o.speed.toFixed(1) });
}
rec('4.4', bres.every((r) => r.still && r.minDist > (r.R || 0) - 0.5) ? 'PASS' : 'FAIL', `surge 9 s straight into: ${JSON.stringify(bres)} (collider still present, player never got closer than ~its radius)`);
// ---- 4.7 line of props
const chain = await page.evaluate(() => {
  const W = window.__world; const props = W.colliders.all.filter((o) => (o.kind === 'bollard' || o.kind === 'lamp') && o.breakable); let best = null;
  for (const a of props) for (const bb of props) { if (a === bb) continue; const dx = bb.x - a.x, dz = bb.z - a.z, d = Math.hypot(dx, dz); if (d < 3 || d > 14) continue; const ux = dx / d, uz = dz / d; const line = [a]; for (let k = 1; k < 14; k++) { const nx = a.x + ux * d * k, nz = a.z + uz * d * k; const m = props.find((q) => Math.hypot(q.x - nx, q.z - nz) < 0.9); if (!m) break; line.push(m); }
    if (line.length >= 4 && (!best || line.length > best.line.length)) { // lane free of non-breakable solids
      let clear = true; for (let t = -8; t < d * line.length; t += 0.8) { const x = a.x + ux * t, z = a.z + uz * t; if (W.colliders.query(x, z, 0.7).some((q) => !q.breakable)) { clear = false; break; } }
      if (clear) best = { line, ux, uz, d }; } }
  return best ? { n: best.line.length, ux: best.ux, uz: best.uz, d: best.d, idx: best.line.map((o) => W.colliders.all.indexOf(o)), kinds: best.line.map((o) => o.kind), a: [best.line[0].x, best.line[0].z] } : null;
});
if (!chain) rec('4.7', 'PARTIAL', 'no clear straight line of >=4 breakable props found');
else {
  await page.evaluate(({ c }) => { window.T.list = c.idx.map((i) => window.__world.colliders.all[i]); window.T.place(c.a[0] - c.ux * 8, c.a[1] - c.uz * 8, Math.atan2(c.ux, c.uz)); }, { c: chain });
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await page.waitForTimeout(Math.min(40000, 6000 + chain.n * chain.d * 400)); await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
  const gone = await page.evaluate(() => window.T.list.filter((o) => !window.__world.colliders.all.includes(o)).length);
  rec('4.7', gone === chain.n ? 'PASS' : 'FAIL', `line of ${chain.n} props (${[...new Set(chain.kinds)]}), spacing ${chain.d.toFixed(1)} m, one surge run: ${gone}/${chain.n} smashed`);
}
console.log('errors', errors.length, errors.slice(0, 3));
fs.writeFileSync('verify/results-f6.json', JSON.stringify({ edge, c1, c2, bres, chain, errors }, null, 1));
await b.close();
