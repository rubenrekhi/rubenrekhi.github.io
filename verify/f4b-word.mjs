import fs from 'node:fs';
import { launch, open, rec, snap } from './lib-final.mjs';
const INIT = fs.readFileSync('verify/lib-B.mjs', 'utf8').match(/INIT = `([\s\S]*?)`;/)[1];
const b = await launch();
const { page, errors } = await open(b, { w: 480, h: 270, play: true, init: INIT });
await page.evaluate(() => { const W = window.__world, G = window.__game; window.T = { place(x, z, yaw) { G.P.x = x; G.P.z = z; G.P.vx = G.P.vz = 0; G.P.facing = yaw; G.cam.yaw = yaw; G.cam.snap = true; } };
  const p = W.folk.people.filter((q) => q.actor?.group.visible).sort((a, c) => Math.hypot(a.x - G.P.x, a.z - G.P.z) - Math.hypot(c.x - G.P.x, c.z - G.P.z))[0]; window.T.p = p; });
await page.evaluate(() => { const G = window.__game, p = window.T.p; const dx = G.P.x - p.x, dz = G.P.z - p.z, d = Math.hypot(dx, dz) || 1; const nx = p.x + dx / d * 0.9, nz = p.z + dz / d * 0.9; window.T.place(nx, nz, Math.atan2(p.x - nx, p.z - nz)); });
await page.waitForTimeout(500);
await page.setViewportSize({ width: 160, height: 90 });
await page.keyboard.press('KeyJ');
const log = await page.evaluate(async () => {
  const G = window.__game, out = []; const t0 = performance.now(); let gone = 0, seen = false, game = 0, last = performance.now();
  while (performance.now() - t0 < 400000) {
    await new Promise((r) => requestAnimationFrame(r)); const now = performance.now(); game += Math.min(0.05, (now - last) / 1000); last = now;
    let sp = null; window.__world.scene.traverse((o) => { if (o.isSprite && o.material?.map?.image?.height === 140) sp = o; });
    out.push({ g: +game.toFixed(2), y: sp ? +sp.position.y.toFixed(2) : null, o: sp ? +sp.material.opacity.toFixed(2) : null });
    if (sp) { seen = true; gone = 0; } else if (seen && ++gone > 3) break;
  }
  return out;
});
const ys = log.filter((l) => l.y !== null);
let bounces = 0; for (let i = 2; i < ys.length; i++) if (ys[i - 1].y <= ys[i - 2].y && ys[i].y > ys[i - 1].y + 0.04) bounces++;
const peak = Math.max(...ys.map((l) => l.y)), ground = Math.min(...ys.map((l) => l.y)), last = ys[ys.length - 1];
const rose = ys.length > 2 && ys[1].y >= ys[0].y - 0.01 || peak > ys[0].y;
console.log(JSON.stringify(ys.filter((_, i) => i % 6 === 0)));
rec('5.4-word', bounces >= 1 && (last.o < 0.1 || log[log.length - 1].y === null) ? 'PASS' : 'CHECK', `word sprite sampled ${ys.length} frames over ~${last.g} game-s: first y=${ys[0].y}, peak y=${peak}, lowest y=${ground}, bounces(rise after fall)=${bounces}, final opacity=${last.o}, sprite removed=${log[log.length - 1].y === null}`);
fs.writeFileSync('verify/results-f4b.json', JSON.stringify({ log, errors }));
await b.close();
