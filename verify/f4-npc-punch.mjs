import fs from 'node:fs';
import { launch, open, rec, cam, snap, frames_, tod } from './lib-final.mjs';
const INIT = fs.readFileSync('verify/lib-B.mjs', 'utf8').match(/INIT = `([\s\S]*?)`;/)[1];
const b = await launch();
const { page, errors } = await open(b, { w: 480, h: 270, play: true, init: INIT });
await page.evaluate(() => { const W = window.__world; window.T = { place(x, z, yaw) { const G = window.__game; G.P.x = x; G.P.z = z; G.P.vx = G.P.vz = 0; G.P.surge = 0; G.P.facing = yaw; G.cam.yaw = yaw; G.cam.snap = true; }, nearest() { const G = window.__game; let best = null, bd = 1e9; for (const p of W.folk.people) { const d = Math.hypot(p.x - G.P.x, p.z - G.P.z); if (d < bd && p.actor?.group.visible) { bd = d; best = p; } } return best; } }; });
// ---- 2.1 / 2.2 rigged + animated, SkinnedMesh count
const info = await page.evaluate(() => {
  const W = window.__world, folk = W.folk; const rows = [];
  for (const p of folk.people) { let sk = 0, cols = new Set(); p.actor?.group.traverse((o) => { if (o.isSkinnedMesh) { sk++; } }); rows.push({ sk, hasActor: !!p.actor }); }
  return { n: rows.length, rigged: rows.filter((r) => r.hasActor).length, skCounts: [...new Set(rows.map((r) => r.sk))], mixers: folk.people.filter((p) => p.actor?.mixer).length };
});
console.log('npc info', JSON.stringify(info));
// close-up of 3 NPCs next to player: teleport player to the first NPC, look at it
const target = await page.evaluate(() => { const p = window.T.nearest(); const G = window.__game; window.T.place(p.x + 1.8, p.z, Math.atan2(-1.8, 0)); return { x: p.x, z: p.z, id: window.__world.folk.people.indexOf(p) }; });
await page.waitForTimeout(1500);
const pos = await page.evaluate(() => { const G = window.__game; const near = window.__world.folk.people.filter((p) => p.actor?.group.visible).sort((a, c) => Math.hypot(a.x - G.P.x, a.z - G.P.z) - Math.hypot(c.x - G.P.x, c.z - G.P.z)).slice(0, 4).map((p) => ({ x: p.x, z: p.z })); return { P: [G.P.x, G.P.z], near }; });
console.log(JSON.stringify(pos));
const n0 = pos.near[0];
await cam(page, { pos: [n0.x + 2.6, 1.6, n0.z + 2.6], look: [n0.x, 1.0, n0.z], fov: 50 });
await snap(page, '2.1-npc-closeup-a'); await frames_(page, 4); await snap(page, '2.2-npc-closeup-b');
const pose = await page.evaluate(async () => {
  const p = window.T.nearest(); const bones = []; p.actor.group.traverse((o) => o.isBone && bones.length < 12 && bones.push(o));
  const snapQ = () => bones.map((o) => o.quaternion.toArray());
  const a = snapQ(); const wts = []; for (let i = 0; i < 8; i++) { await new Promise((r) => requestAnimationFrame(r)); wts.push([+(p.actor.act.walk?.getEffectiveWeight() ?? -1).toFixed(2), +(p.actor.act.idle?.getEffectiveWeight() ?? -1).toFixed(2)]); }
  const c = snapQ(); let diff = 0; for (let i = 0; i < a.length; i++) for (let k = 0; k < 4; k++) diff += Math.abs(a[i][k] - c[i][k]);
  return { bones: bones.length, poseDiff: +diff.toFixed(3), wts };
});
console.log('pose', JSON.stringify(pose));
rec('2.1/2.2-rigged', info.skCounts.length === 1 && info.skCounts[0] === 1 && pose.poseDiff > 0.02 ? 'PASS' : 'CHECK', `${info.rigged}/${info.n} NPCs have actor; SkinnedMesh per NPC set=${JSON.stringify(info.skCounts)}; bone pose diff over 8 frames=${pose.poseDiff} (${pose.bones} bones); walk/idle weights ${JSON.stringify(pose.wts.slice(0, 4))}`, '2.1-npc-closeup-a.png, 2.2-npc-closeup-b.png');
// ---- 5.x punch
await page.evaluate(() => window.__world.setCameraOverride(null));
await page.waitForTimeout(500);
const words = [];
let first = null;
for (let i = 0; i < 10; i++) {
  await page.evaluate(() => { const p = window.T.nearest(); const G = window.__game; const dx = G.P.x - p.x, dz = G.P.z - p.z; const d = Math.hypot(dx, dz) || 1; const nx = p.x + dx / d * 0.9, nz = p.z + dz / d * 0.9; window.T.place(nx, nz, Math.atan2(p.x - nx, p.z - nz)); window.__spy.rec = false; window.__spy.text.length = 0; window.__spy.audio.length = 0; window.T.hp = p; window.T.log = []; });
  await page.waitForTimeout(400);
  await page.keyboard.press('KeyJ');
  const r = await page.evaluate(async () => {
    const G = window.__game, p = window.T.hp, log = []; const t0 = performance.now();
    while (performance.now() - t0 < (window.T.first ? 2500 : 6500)) {
      await new Promise((r) => requestAnimationFrame(r));
      let sp = null; window.__world.scene.traverse((o) => { if (o.isSprite && o.material?.map?.image?.height === 140) sp = o; });
      log.push({ t: Math.round(performance.now() - t0), hitT: +p.hitT.toFixed(2), kx: +p.kx.toFixed(2), kz: +p.kz.toFixed(2), px: +p.x.toFixed(1), wy: sp ? +sp.position.y.toFixed(2) : null, wo: sp ? +sp.material.opacity.toFixed(2) : null, shake: +G.cam.shake.toFixed(2) });
    }
    return { log, text: window.__spy.text.map((t) => t[1]), audio: window.__spy.audio.length };
  });
  if (i === 0) { first = r; await page.evaluate(() => { window.T.first = true; }); }
  words.push(r.text[0] || null);
  if (i === 0) await page.screenshot({ path: 'verify/shots-final/5.4-after-first-punch.png' });
}
const L = first.log;
const wys = L.map((l) => l.wy).filter((v) => v !== null);
let bounces = 0; for (let i = 2; i < wys.length; i++) if (wys[i - 1] < wys[i - 2] && wys[i] > wys[i - 1] + 0.05) bounces++;
const kb = L.filter((l) => Math.abs(l.kx) > 0.05 || Math.abs(l.kz) > 0.05).length;
const skills = await page.evaluate(() => null);
console.log('first punch log', JSON.stringify(L.filter((_, i) => i % 3 === 0)));
console.log('words', JSON.stringify(words));
const consec = words.some((w, i) => i && w && w === words[i - 1]);
rec('5.x-punch', 'DATA', `knockback frames=${kb}, max|kx,kz|=${Math.max(...L.map((l) => Math.max(Math.abs(l.kx), Math.abs(l.kz)))).toFixed(2)}, hitT max=${Math.max(...L.map((l) => l.hitT))}; word y samples=${wys.length} max=${Math.max(...wys)} min=${Math.min(...wys)} bounces=${bounces}; final opacity=${[...L].reverse().find((l) => l.wo !== null)?.wo}; shake max=${Math.max(...L.map((l) => l.shake))}; audio nodes on punch=${first.audio}; words=${JSON.stringify(words)} consecutive-repeat=${consec}`, '5.4-after-first-punch.png');
fs.writeFileSync('verify/results-f4.json', JSON.stringify({ info, pose, first, words, errors }, null, 1));
console.log('errors', errors.length, errors.slice(0, 3));
await b.close();
