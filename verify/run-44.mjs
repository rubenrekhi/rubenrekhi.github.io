import fs from 'node:fs';
import { launch, open } from './lib.mjs';
const b = await launch();
const { page, errors } = await open(b, { viewport: { width: 480, height: 270 } });
const out = {};
for (const kind of (process.env.K || 'building,landmark').split(',')) {
  const c = await page.evaluate((kind) => {
    const W = window.__world; const res = [];
    for (const o of W.colliders.all.filter((o) => o.kind === kind && !o.breakable && o.type === 'box')) {
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const ext = Math.abs(dx) ? o.hw : o.hd; let ok = true;
        if (Math.min(o.hw, o.hd) < (kind === 'landmark' ? 1.5 : 3.5)) continue; for (let d = ext + 1.5; d <= ext + 9; d += 0.7) if (W.colliders.query(o.x + dx*d, o.z + dz*d, 0.6).length) { ok = false; break; }
        if (ok) { res.push({ idx: W.colliders.all.indexOf(o), dx, dz, ext, h: o.h, hw: o.hw, hd: o.hd, score: o.h * Math.min(o.hw, o.hd) }); break; }
      }
    }
    return res.sort((a, b) => b.score - a.score)[0] || null;
  }, kind);
  if (!c) { out[kind] = 'NO_LANE'; continue; }
  await page.evaluate((c) => { const G = window.__game, o = window.__world.colliders.all[c.idx]; window.T = o; G.P.x = o.x + c.dx * (c.ext + 9); G.P.z = o.z + c.dz * (c.ext + 9); G.P.vx = G.P.vz = 0; G.P.surge = 0; G.P.facing = Math.atan2(-c.dx, -c.dz); G.cam.yaw = G.P.facing; G.cam.snap = true; }, c);
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
  const peaks = [];
  for (let i = 0; i < 14; i++) { await page.waitForTimeout(700); peaks.push(await page.evaluate(() => +Math.hypot(window.__game.P.vx, window.__game.P.vz).toFixed(1))); }
  await page.screenshot({ path: `verify/shots/4.4-${kind}-surging-into.png` });
  await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
  const r = await page.evaluate(() => { const o = window.T, P = window.__game.P; const dx = P.x - o.x, dz = P.z - o.z; const lx = dx*o.c - dz*o.s, lz = dx*o.s + dz*o.c; return { stillCollider: window.__world.colliders.all.includes(o), insideFootprint: Math.abs(lx) < o.hw && Math.abs(lz) < o.hd, edgeGap: +Math.max(Math.abs(lx) - o.hw, Math.abs(lz) - o.hd).toFixed(2) }; });
  out[kind] = { ...c, ...r, speedLog: peaks };
  console.log('4.4', kind, JSON.stringify(out[kind]));
}
out.errors = errors.filter((e) => !/GPU stall/.test(e));
fs.writeFileSync('verify/results-44.json', JSON.stringify(out, null, 1));
await b.close();
