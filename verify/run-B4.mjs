// Part B stage 3: 5.x punch checks (desktop key + phone touch button), 2.x NPC checks.
import fs from 'node:fs';
import { launch, open, frames } from './lib.mjs';
const SH = (n) => `verify/shots/${n}.png`;
const out = {};
const browser = await launch();
const { page, errors } = await open(browser, { viewport: { width: 480, height: 270 } });
await page.evaluate(() => {
  const W = window.__world, G = window.__game, folk = W.debug.folk, scene = W.debug.scene;
  const T = (window.T = {});
  T.aim = (i) => { const p = folk.people[i]; const a = Math.random() * 6.28; G.P.x = p.x + Math.sin(a) * 1.4; G.P.z = p.z + Math.cos(a) * 1.4; G.P.vx = G.P.vz = 0; G.P.facing = Math.atan2(p.x - G.P.x, p.z - G.P.z); G.cam.yaw = G.P.facing; return p; };
  T.words = () => { const o = []; scene.traverse((s) => { if (s.isSprite && s.renderOrder === 20) o.push(s); }); return o; };
  const sk = []; scene.traverse((o) => { if (o.isSkinnedMesh) sk.push(o); });
  T.hero = sk.map((s) => [Math.hypot(s.getWorldPosition(new s.position.constructor()).x - G.P.x, s.getWorldPosition(new s.position.constructor()).z - G.P.z), s]).sort((a, b) => a[0] - b[0])[0][1];
  T.arm = T.hero.skeleton.bones.filter((b) => /arm|hand/i.test(b.name));
  T.rec = (p) => { T.log = []; T.run = true; T.q0 = T.arm.map((b) => b.quaternion.clone()); const f = () => { T.log.push({ t: performance.now(), px: p.x, pz: p.z, hitT: p.hitT, kx: p.kx, kz: p.kz, dist: Math.hypot(p.x - G.P.x, p.z - G.P.z), shake: G.cam.shake, arm: Math.min(...T.arm.map((b, k) => Math.abs(b.quaternion.dot(T.q0[k])))), words: T.words().map((s) => [s.position.y, s.material.opacity]), audio: window.__spy.audio.length }); if (T.run) requestAnimationFrame(f); }; requestAnimationFrame(f); };
});
// ---- 5.5: 10 punches, collect words
const words = [];
for (let n = 0; n < 10; n++) {
  const before = await page.evaluate(() => window.__spy.text.length);
  for (let a = 0; a < 6; a++) {
    await page.evaluate((i) => { window.T.aim(i % 14); }, n + a);
    await frames(page, 1);
    await page.evaluate((i) => { window.T.aim(i % 14); }, n + a);
    await page.keyboard.press('KeyJ');
    await frames(page, 6);
    const now = await page.evaluate(() => window.__spy.text.length);
    if (now > before) break;
    await frames(page, 4);
  }
}
out.words = await page.evaluate(() => window.__spy.text.map((t) => t[1]));
fs.writeFileSync('verify/results-B4.json', JSON.stringify(out, null, 1));
console.log('words', JSON.stringify(out.words));
fs.writeFileSync('verify/errors-B4.json', JSON.stringify(errors, null, 1));
await browser.close();
