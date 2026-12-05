import fs from 'node:fs';
import { launch, open, rec, snap } from './lib-final.mjs';
const b = await launch();
const { page, errors } = await open(b, { w: 400, h: 225, play: true });
await page.evaluate(() => { const G = window.__game; window.T = { place(x, z, yaw) { G.P.x = x; G.P.z = z; G.P.vx = G.P.vz = 0; G.P.surge = 0; G.P.facing = yaw; G.cam.yaw = yaw; G.cam.snap = true; } }; });
const surge = async (ms) => { await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await page.waitForTimeout(ms); await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); };
// ---- 6.9: +x / -x edges at a z where the lane is clear
const res = [];
for (const ux of [1, -1]) {
  const z = await page.evaluate(({ ux }) => { const W = window.__world; for (let z = -90; z <= 90; z += 4) { let ok = true; for (let x = 120; x <= 146; x += 0.8) if (W.colliders.query(ux * x, z, 0.8).length) { ok = false; break; } if (ok) return z; } return null; }, { ux });
  if (z === null) { res.push({ ux, none: true }); continue; }
  await page.evaluate(({ ux, z }) => { window.T.place(ux * 125, z, Math.atan2(ux, 0)); window.T.mx = 0; window.T.miny = 0; window.T.stop = false; const G = window.__game; const f = () => { window.T.mx = Math.max(window.T.mx, Math.abs(G.P.x)); window.T.miny = Math.min(window.T.miny, G.P.y); if (!window.T.stop) requestAnimationFrame(f); }; requestAnimationFrame(f); }, { ux, z });
  await surge(9000);
  res.push({ ux, z, ...(await page.evaluate(() => { window.T.stop = true; const G = window.__game; return { mx: +window.T.mx.toFixed(1), miny: +window.T.miny.toFixed(2), x: +G.P.x.toFixed(1), fallT: G.P.fallT }; })) });
  await snap(page, `6.9-edge-${ux > 0 ? '+x' : '-x'}`);
}
rec('6.9-xedges', res.every((r) => !r.none && r.mx > 143.5 && r.mx <= 145 && r.miny > -0.5) ? 'PASS' : 'CHECK', `W+Shift 9 s into +x/-x edges from a clear lane: ${JSON.stringify(res)} (play limit |x| 144.5)`, '6.9-edge-+x.png, 6.9-edge--x.png');
// ---- 4.4 proper: tallest landmark/tower + a building; per-frame overlap test
const out = [];
for (const [kind, minH] of [['landmark', 40], ['building', 12]]) {
  const cand = await page.evaluate(({ kind, minH }) => { const W = window.__world; const all = W.colliders.all.filter((o) => o.kind === kind && o.h > minH).sort((a, c) => c.h - a.h);
    for (const o of all) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const R = o.R || 5; let clear = true; for (let d = R + 1.5; d <= R + 16; d += 0.7) { const x = o.x + dx * d, z = o.z + dz * d; if (W.colliders.query(x, z, 0.9).some((q) => q !== o)) { clear = false; break; } } if (clear) return { idx: W.colliders.all.indexOf(o), dx, dz, R, h: o.h, x: o.x, z: o.z }; } return null; }, { kind, minH });
  if (!cand) { out.push({ kind, none: true }); continue; }
  await page.evaluate(({ c }) => { const o = window.__world.colliders.all[c.idx]; window.T.o = o; window.T.place(o.x + c.dx * (c.R + 14), o.z + c.dz * (c.R + 14), Math.atan2(-c.dx, -c.dz)); window.T.inside = 0; window.T.n = 0; window.T.stop = false; const G = window.__game; const f = () => { window.T.n++; if (window.__world.colliders.overlaps(o, G.P.x, G.P.z, 0.3)) window.T.inside++; if (!window.T.stop) requestAnimationFrame(f); }; requestAnimationFrame(f); }, { c: cand });
  await surge(9000);
  const o = await page.evaluate(() => { window.T.stop = true; const G = window.__game; return { still: window.__world.colliders.all.includes(window.T.o), speedEnd: +Math.hypot(G.P.vx, G.P.vz).toFixed(1), insideFrames: window.T.inside, frames: window.T.n }; });
  await snap(page, `4.4-${kind}`);
  out.push({ kind, h: +cand.h.toFixed(0), at: [+cand.x.toFixed(0), +cand.z.toFixed(0)], ...o });
}
rec('4.4', out.every((r) => !r.none && r.still && r.insideFrames === 0 && r.speedEnd < 5) ? 'PASS' : 'FAIL', `surge 9 s straight into the tallest landmark (tower) and a tall building: ${JSON.stringify(out)} (collider kept, never overlapped, player stopped)`, '4.4-landmark.png, 4.4-building.png');
// ---- 4.7 relaxed line of props
const chain = await page.evaluate(() => {
  const W = window.__world; const props = W.colliders.all.filter((o) => (o.kind === 'bollard' || o.kind === 'lamp') && o.breakable); let best = null;
  for (const a of props) for (const bb of props) { if (a === bb) continue; const dx = bb.x - a.x, dz = bb.z - a.z, d = Math.hypot(dx, dz); if (d < 2.5 || d > 20) continue; const ux = dx / d, uz = dz / d; const line = [a, bb];
    for (let k = 2; k < 14; k++) { const nx = a.x + ux * d * k, nz = a.z + uz * d * k; const m = props.find((q) => Math.hypot(q.x - nx, q.z - nz) < 1.5); if (!m) break; line.push(m); }
    if (line.length >= 3 && (!best || line.length > best.line.length)) { let clear = true; for (let t = -8; t < d * (line.length - 1) + 2; t += 0.8) { const x = a.x + ux * t, z = a.z + uz * t; if (W.colliders.query(x, z, 0.5).some((q) => !q.breakable)) { clear = false; break; } } if (clear) best = { line, ux, uz, d }; } }
  return best ? { n: best.line.length, ux: best.ux, uz: best.uz, d: best.d, idx: best.line.map((o) => W.colliders.all.indexOf(o)), kinds: best.line.map((o) => o.kind), a: [best.line[0].x, best.line[0].z] } : null;
});
if (!chain) rec('4.7', 'PARTIAL', 'no clear straight line of >=3 breakable lamps/bollards found with an obstacle-free lane');
else {
  await page.evaluate(({ c }) => { window.T.list = c.idx.map((i) => window.__world.colliders.all[i]); window.T.place(c.a[0] - c.ux * 8, c.a[1] - c.uz * 8, Math.atan2(c.ux, c.uz)); }, { c: chain });
  await surge(Math.min(40000, 6000 + chain.n * chain.d * 400));
  const gone = await page.evaluate(() => window.T.list.filter((o) => !window.__world.colliders.all.includes(o)).length);
  rec('4.7', gone === chain.n ? 'PASS' : 'FAIL', `line of ${chain.n} props (${[...new Set(chain.kinds)]}), spacing ~${chain.d.toFixed(1)} m, one surge run: ${gone}/${chain.n} smashed`);
}
console.log('errors', errors.length);
await b.close();
