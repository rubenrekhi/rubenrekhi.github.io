// Part B stage 2: 5.x (punch) and 2.x (NPCs) on desktop viewport 480x270, plus phone 390x664 touch punch.
import fs from 'node:fs';
import { launch, open, frames } from './lib.mjs';
const SH = (n) => `verify/shots/${n}.png`;
const out = {};
const browser = await launch();
const { page, errors } = await open(browser, { viewport: { width: 480, height: 270 } });
await page.evaluate(() => {
  const W = window.__world, G = window.__game, folk = W.debug.folk, scene = W.debug.scene;
  window.T = {
    // stand 1.6 m from person i, facing them
    setup(i) { const p = folk.people[i]; const yaw = Math.atan2(1, 0); const dx = p.x - G.P.x, dz = p.z - G.P.z; return p; },
    face(i) { const p = folk.people[i]; const ang = Math.atan2(0.0, 1.0); const px = p.x, pz = p.z; const sx = Math.sin(p.actor ? p.actor.group.rotation.y : 0), sz = Math.cos(p.actor ? p.actor.group.rotation.y : 0);
      const yaw = Math.atan2(-sx, -sz); // approach from the front of the NPC
      G.P.x = px + Math.sin(yaw+Math.PI)*-1.6*-1; G.P.z = pz + Math.cos(yaw+Math.PI)*-1.6*-1; return yaw; },
  };
});
// find a person to punch: just place the player 1.5 m behind them along the line to them
await page.evaluate(() => {
  const W = window.__world, G = window.__game, folk = W.debug.folk;
  window.T.aim = (i) => { const p = folk.people[i]; const a = Math.random()*Math.PI*2; G.P.x = p.x + Math.sin(a)*1.5; G.P.z = p.z + Math.cos(a)*1.5; G.P.vx = G.P.vz = 0; G.P.facing = Math.atan2(p.x - G.P.x, p.z - G.P.z); G.cam.yaw = G.P.facing; return p; };
  window.T.words = () => { const o = []; W.debug.scene.traverse((s) => { if (s.isSprite && s.renderOrder === 20) o.push(s); }); return o; };
});
// ---- 5.1 key, 5.2 punch anim (arm bone movement), 5.3 NPC state, 5.4 word, 5.6 shake/audio
const idx = await page.evaluate(() => { const f = window.__world.debug.folk; return { n: f.people.length, rigged: f.rigged, hasActor: f.people.every((p) => !!p.actor) }; });
out.folk = idx;
// hero arm bone sampler: find player skinned mesh (the one closest to P)
await page.evaluate(() => {
  const G = window.__game; let best = null, bd = 1e9; const sk = [];
  window.__world.debug.scene.traverse((o) => { if (o.isSkinnedMesh) sk.push(o); });
  const near = sk.map((s) => { const v = s.getWorldPosition(new s.position.constructor()); return [Math.hypot(v.x - G.P.x, v.z - G.P.z), s]; }).sort((a, b) => a[0] - b[0]);
  window.T.hero = near[0][1]; window.T.nSkinned = sk.length;
  window.T.arm = window.T.hero.skeleton.bones.filter((b) => /arm|hand|shoulder/i.test(b.name));
  window.T.armNames = window.T.arm.map((b) => b.name);
});
out.skinned = await page.evaluate(() => ({ n: window.T.nSkinned, arm: window.T.armNames }));

async function punchOnce(i, { shot } = {}) {
  await page.evaluate((i) => { const p = window.T.aim(i); window.__spy.audio.length = 0; window.__spy.text.length = 0;
    window.T.log = []; window.T.run = true; const p0 = { x: p.x, z: p.z };
    window.T.armQ0 = window.T.arm.map((b) => b.quaternion.toArray());
    const f = () => { window.T.log.push({ t: performance.now(), x: p.x, z: p.z, hitT: p.hitT, kx: p.kx, kz: p.kz, shake: window.__game.cam.shake, arm: window.T.arm.map((b, k) => b.quaternion.angleTo ? Math.abs(b.quaternion.dot(new b.quaternion.constructor().fromArray(window.T.armQ0[k]))) : 0), words: window.T.words().map((s) => ({ y: s.position.y, o: s.material.opacity, x: s.position.x, z: s.position.z })), audio: window.__spy.audio.length }); if (window.T.run) requestAnimationFrame(f); }; requestAnimationFrame(f); }, i);
  await frames(page, 2);
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(600);
  if (shot) await page.screenshot({ path: SH(shot) });
}
// 5.1/5.2/5.3/5.6 on person 0
await punchOnce(0, { shot: '5.2-mid-punch' });
await page.waitForTimeout(6000);
const r1 = await page.evaluate(() => { window.T.run = false; return { log: window.T.log, text: window.__spy.text.slice(), audio: window.__spy.audio.slice() }; });
out.punch1 = { frames: r1.log.length, firstHit: r1.log.find((l) => l.hitT > 0) ? true : false, hitT: r1.log.map((l) => +l.hitT.toFixed(2)), kx: r1.log.map((l) => +l.kx.toFixed(2)), shake: r1.log.map((l) => +l.shake.toFixed(2)), armMinDot: r1.log.map((l) => +Math.min(...l.arm).toFixed(3)), text: r1.text.map((t) => t[1]), audio: r1.audio.length };
fs.writeFileSync('verify/results-B2-punch1.json', JSON.stringify({ r1 }, null, 1));
console.log('punch1', JSON.stringify(out.punch1).slice(0, 1500));
fs.writeFileSync('verify/results-B2.json', JSON.stringify(out, null, 1));
fs.writeFileSync('verify/errors-B2.json', JSON.stringify(errors, null, 1));
await browser.close();
