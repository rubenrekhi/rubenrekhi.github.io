// Part B stage 5: 2.x NPCs, 5.1 touch punch, X.3 overlap, 2.4 phone stats, 2.5 fallback.
import fs from 'node:fs';
import { launch, open, frames } from './lib.mjs';
const SH = (n) => `verify/shots/${n}.png`;
const out = {};
const browser = await launch();
// ---------- desktop
if (!process.env.SKIPD) {
  const { page, errors } = await open(browser, { viewport: { width: 480, height: 270 } });
  out.d2_3 = await page.evaluate(async () => {
    const W = window.__world, G = window.__game, f = W.debug.folk;
    let n = 0; for (const p of f.people) { const m = p.actor.mixer, u = m.update.bind(m); m.update = (dt) => { n++; return u(dt); }; }
    const count = async (label) => { n = 0; for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r)); return { label, mixersPerFrame: n / 4, people: f.people.length, visible: f.people.filter((p) => p.actor.group.visible).length }; };
    const res = [await count('street (spawn)')];
    const far = f.people.reduce((b, p) => (Math.hypot(p.x - G.P.x, p.z - G.P.z) > b.d ? { d: Math.hypot(p.x - G.P.x, p.z - G.P.z), p } : b), { d: 0 });
    res.push({ farthestDist: far.d });
    G.P.x = 100; G.P.z = 100; res.push(await count('player far from most people'));
    return res;
  });
  console.log('2.3', JSON.stringify(out.d2_3));
  // 2.1: cluster 4 npcs next to the player
  out.d2_1 = await page.evaluate(async () => {
    const W = window.__world, G = window.__game, f = W.debug.folk;
    const p0 = f.people[0]; G.P.vx = G.P.vz = 0; G.P.x = p0.x + 3; G.P.z = p0.z; G.P.facing = Math.atan2(p0.x - G.P.x, 0); G.cam.yaw = G.P.facing;
    [1, 2, 3].forEach((k, j) => { const p = f.people[k]; p.st = p0.st; p.s0 = p0.s0 + (j + 1) * 2.2; p.range = p0.range; p.v = p0.v; p.ph = p0.ph; p.side = p0.side; p.t = p0.t; });
    const info = f.people.slice(0, 4).map((p) => { let sk = 0; const cols = new Set(); p.actor.group.traverse((o) => { if (o.isSkinnedMesh) sk++; if (o.isMesh) { const m = o.material; if (m.color) cols.add(m.color.getHexString()); } }); return { skinned: sk, colors: [...cols].sort().join(',') }; });
    const all = new Set(f.people.map((p) => { const c = []; p.actor.group.traverse((o) => o.isMesh && o.material.color && c.push(o.material.color.getHexString())); return c.join('-'); }));
    return { info, distinctOutfitsOfAll: all.size, total: f.people.length };
  });
  console.log('2.1', JSON.stringify(out.d2_1));
  await frames(page, 6);
  await page.screenshot({ path: SH('2.1-npcs-next-to-player') });
  // 2.2 weights + bone pose over time
  const s = await page.evaluate(async () => {
    const f = window.__world.debug.folk; const p = f.people[1]; const bone = p.actor.group.getObjectByProperty('isSkinnedMesh', true).skeleton.bones[8]; const log = [];
    for (let i = 0; i < 24; i++) { await new Promise((r) => requestAnimationFrame(r)); log.push({ w: +p.actor.act.walk.getEffectiveWeight().toFixed(2), i: +p.actor.act.idle.getEffectiveWeight().toFixed(2), q: bone.quaternion.toArray().map((v) => +v.toFixed(3)) }); }
    return log;
  });
  out.d2_2 = { walkW: s.map((x) => x.w), idleW: s.map((x) => x.i), poseChanges: s.filter((x, i) => i && JSON.stringify(x.q) !== JSON.stringify(s[i - 1].q)).length, frames: s.length };
  console.log('2.2', JSON.stringify(out.d2_2));
  await page.screenshot({ path: SH('2.2-pose-frame-b') });
  out.errD = errors;
  await page.context().close();
}
// ---------- 2.3 title view (no Play)
{
  const { page } = await open(browser, { viewport: { width: 480, height: 270 } }, '?debug', { play: false });
  out.titleRiggedBeforeWait = await page.evaluate(() => window.__world.debug.folk.rigged);
  await page.waitForFunction(() => window.__world.debug.folk.rigged, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1500);
  out.title = await page.evaluate(async () => {
    const f = window.__world.debug.folk; let n = 0; for (const p of f.people) { const m = p.actor.mixer, u = m.update.bind(m); m.update = (dt) => { n++; return u(dt); }; }
    for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r)); return { mixersPerFrame: n / 4, people: f.people.length };
  });
  console.log('2.3 title', JSON.stringify(out.title));
  await page.screenshot({ path: SH('2.3-title-view') });
  await page.context().close();
}
// ---------- 2.5 fallback
{
  const ctx = await browser.newContext({ viewport: { width: 480, height: 270 } });
  await ctx.route('**/ruben.glb', (r) => r.abort());
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror ' + e.message)); page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errs.push(m.type() + ' ' + m.text().slice(0, 140)));
  await page.goto('http://127.0.0.1:4173/?debug');
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 120000 });
  await page.waitForTimeout(4000);
  out.fallback = await page.evaluate(() => { const f = window.__world.debug.folk; return { rigged: f.rigged, boxVisible: f.body.visible, n: f.people.length }; });
  out.fallback.errs = errs;
  console.log('2.5', JSON.stringify(out.fallback));
  await frames(page, 4); await page.screenshot({ path: SH('2.5-fallback-boxes-title') });
  await ctx.close();
}
// ---------- phone
{
  const { page, errors } = await open(browser, { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  out.phone = await page.evaluate(() => { const W = window.__world; const i = W.renderer.info; return { coarse: matchMedia('(pointer: coarse)').matches, calls: i.render.calls, tris: i.render.triangles, people: W.debug.folk.people.length }; });
  console.log('phone', JSON.stringify(out.phone));
  await frames(page, 3); await page.screenshot({ path: SH('X.3-phone-hud') });
  out.rects = await page.evaluate(() => { const r = []; document.querySelectorAll('#app button, .hud-tb, #joystick, .joystick, [data-act], .hud-stick').forEach((e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); if (b.width > 0 && cs.display !== 'none' && cs.visibility !== 'hidden') r.push({ id: e.id || e.className.toString().slice(0, 30) || e.tagName, act: e.dataset.act || '', x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }); }); return r; });
  const R = out.rects, ov = [];
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h && !(a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h) && !(b.x <= a.x && b.y <= a.y && b.x + b.w >= a.x + a.w && b.y + b.h >= a.y + a.h)) ov.push([a, b]); }
  out.overlaps = ov;
  // 5.1 touch punch: person in front, tap the button
  const hitBefore = await page.evaluate(() => { const W = window.__world, G = window.__game, f = W.debug.folk; window.__spy.text.length = 0; window.__spy.audio.length = 0; window.T = { aim: (i) => { const p = f.people[i]; const a = Math.random() * 6.28; G.P.x = p.x + Math.sin(a) * 1.4; G.P.z = p.z + Math.cos(a) * 1.4; G.P.vx = G.P.vz = 0; G.P.facing = Math.atan2(p.x - G.P.x, p.z - G.P.z); G.cam.yaw = G.P.facing; return p; } }; return true; });
  let touched = false;
  for (let a = 0; a < 8 && !touched; a++) {
    await page.evaluate((a) => window.T.aim(a % 14), a); await frames(page, 1);
    await page.evaluate((a) => window.T.aim(a % 14), a);
    const btn = await page.$('[data-act="punch"]'); await btn.tap();
    await frames(page, 8);
    touched = await page.evaluate(() => window.__spy.text.length > 0);
    await frames(page, 4);
  }
  out.touchPunch = { wordSpawned: touched, text: await page.evaluate(() => window.__spy.text.map((t) => t[1])), audio: await page.evaluate(() => window.__spy.audio.length) };
  console.log('5.1 touch', JSON.stringify(out.touchPunch));
  await page.screenshot({ path: SH('5.1-phone-touch-punch') });
  out.errP = errors;
}
fs.writeFileSync('verify/results-B5.json', JSON.stringify(out, null, 1));
console.log('DONE5');
await browser.close();
