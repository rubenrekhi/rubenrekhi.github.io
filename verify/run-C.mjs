// 4.4–4.7 + driving test. Run against `npm run preview`.
import fs from 'node:fs';
import { launch, open, frames } from './lib.mjs';
const out = {}; if (process.env.SKIP_RESPAWN) console.log('respawn skipped (run separately)'); const SH = (n) => `verify/shots/${n}.png`;
const browser = await launch();
const { page, errors } = await open(browser, { viewport: { width: 480, height: 270 } });
await page.evaluate(() => {
  const W = window.__world, G = window.__game;
  const scene = W.debug.scene;
  window.T = {
    near(x, z, r) { let n = 0; const m = new W.debug.camera.matrixWorld.constructor(); scene.traverse((o) => { if (!o.isInstancedMesh || o.count === 0) return; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const el = m.elements; if (Math.hypot(el[12]-x, el[14]-z) < r && (Math.abs(el[0])+Math.abs(el[5])+Math.abs(el[10])) > 1e-4) n++; } }); return n; },
    place(x, z, yaw) { G.P.x = x; G.P.z = z; G.P.vx = G.P.vz = 0; G.P.surge = 0; G.P.facing = yaw; G.cam.yaw = yaw; G.cam.snap = true; },
    clear(o, dx, dz, from = 1.5, to = 12, ignore = []) { for (let d = from; d <= to; d += 0.7) if (W.colliders.query(o.x + dx*d, o.z + dz*d, 0.9).some((q) => q !== o && !ignore.includes(q))) return false; return true; },
  };
});
const surge = async (ms) => { await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await page.waitForTimeout(ms); await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); };
const state = () => page.evaluate(() => ({ x: window.__game.P.x, z: window.__game.P.z, sp: Math.hypot(window.__game.P.vx, window.__game.P.vz) }));

// ---- 4.4 solid: building + skyscraper landmark
out.solid = {};
for (const kind of ['building', 'landmark']) {
  const c = await page.evaluate((kind) => {
    const W = window.__world;
    for (const o of W.colliders.all.filter((o) => o.kind === kind && !o.breakable && o.type === 'box' && (kind !== 'building' || o.h > 8))) {
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        // approach from the side; lane free of other colliders
        const ext = (Math.abs(dx) ? o.hw : o.hd) + 0.4;
        let ok = true; for (let d = ext + 1.5; d <= ext + 14; d += 0.7) if (W.colliders.query(o.x + dx*d, o.z + dz*d, 0.9).length) { ok = false; break; }
        if (ok) return { idx: W.colliders.all.indexOf(o), dx, dz, ext, h: o.h, hw: o.hw, hd: o.hd };
      }
    }
    return null;
  }, kind);
  if (!c) { out.solid[kind] = { result: 'NO_LANE' }; continue; }
  const r = await page.evaluate((c) => { const o = window.__world.colliders.all[c.idx]; window.T.o = o; window.T.place(o.x + c.dx * (c.ext + 13), o.z + c.dz * (c.ext + 13), Math.atan2(-c.dx, -c.dz)); return { x: o.x, z: o.z, h: o.h }; }, c);
  await surge(9000);
  const s = await state();
  const res = await page.evaluate(() => { const o = window.T.o; const P = window.__game.P; const dx = P.x - o.x, dz = P.z - o.z; const lx = dx*o.c - dz*o.s, lz = dx*o.s + dz*o.c; return { still: window.__world.colliders.all.includes(o), inside: Math.abs(lx) < o.hw && Math.abs(lz) < o.hd, edgeGap: Math.max(Math.abs(lx) - o.hw, Math.abs(lz) - o.hd) }; });
  await page.screenshot({ path: SH(`4.4-${kind}-after-surge`) });
  out.solid[kind] = { ...c, ...r, playerSpeed: s.sp };
  console.log('4.4', kind, JSON.stringify(out.solid[kind]));
}

// helper: surge into a single prop, report removed + speed
async function smashOne(label, pick) {
  const c = await page.evaluate(pick, null);
  if (!c) return { result: 'NO_CANDIDATE' };
  const r = await page.evaluate((c) => { const W = window.__world; const o = W.colliders.all[c.idx]; window.T.o = o; window.T.before = window.T.near(o.x, o.z, 0.9); window.T.place(o.x + c.dx * 11, o.z + c.dz * 11, Math.atan2(-c.dx, -c.dz)); return { kind: o.kind, x: o.x, z: o.z, before: window.T.before }; }, c);
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
  const t0 = Date.now(); let removed = false;
  while (Date.now() - t0 < 60000) { await page.waitForTimeout(400); if (await page.evaluate(() => !window.__world.colliders.all.includes(window.T.o))) { removed = true; break; } }
  await frames(page, 2); await page.screenshot({ path: SH(`${label}-impact`) });
  await page.waitForTimeout(1200); await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
  const after = await page.evaluate(() => ({ near: window.T.near(window.T.o.x, window.T.o.z, 0.9) }));
  return { ...r, ...c, removed, after: after.near, speedAfter: (await state()).sp };
}
const pickKind = (kind, minR = 0) => `() => { const W = window.__world; for (const o of W.colliders.all.filter((o) => o.kind === '${kind}' && o.breakable && Math.hypot(o.x, o.z) >= ${minR})) for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) if (window.T.clear(o, dx, dz)) return { idx: W.colliders.all.indexOf(o), dx, dz, dist: Math.hypot(o.x, o.z) }; return null; }`;
const asFn = (s) => eval(s);

// ---- 4.5 respawn: smash lamp, leave, come back after 25+ game seconds
out.respawn = await smashOne('4.5-respawn', asFn(pickKind('lamp')));
console.log('4.5 smash', JSON.stringify(out.respawn));
if (out.respawn.removed && !process.env.SKIP_RESPAWN) {
  const tt = Date.now();
  await page.evaluate((o) => window.T.place(o.x + 120, o.z, 0), out.respawn);
  // ~25 s of game time = 500 frames at dt clamp 0.05; check at intervals
  let back = false, framesRun = 0;
  while (framesRun < 900 && !back) { await frames(page, 100); framesRun += 100; back = await page.evaluate(() => window.__world.colliders.all.includes(window.T.o)); }
  out.respawn.respawnedAfterFrames = framesRun; out.respawn.restoredCollider = back; out.respawn.wallSecs = (Date.now() - tt) / 1000;
  await page.evaluate((o) => window.T.place(o.x + 6, o.z, 0), out.respawn);
  await frames(page, 3);
  out.respawn.instVisibleAgain = await page.evaluate(() => window.T.near(window.T.o.x, window.T.o.z, 0.9));
  await page.screenshot({ path: SH('4.5-respawned') });
  console.log('4.5 respawn', JSON.stringify(out.respawn));
  // not respawning while near: smash again, stay within 40 m 
}

// ---- 4.6 outer districts: breakable props far from the centre
out.outer = {};
out.outer.radiusStats = await page.evaluate(() => { const a = window.__world.colliders.all.filter((o) => o.breakable); const rs = a.map((o) => Math.hypot(o.x, o.z)); return { n: a.length, max: Math.max(...rs), over100: rs.filter((r) => r > 100).length, over150: rs.filter((r) => r > 150).length }; });
console.log('4.6 stats', JSON.stringify(out.outer.radiusStats));
for (const [k, minR] of [['lamp', 150], ['bin', 120], ['bollard', 120], ['tree', 140]]) {
  out.outer[k] = await smashOne(`4.6-${k}-outer`, asFn(pickKind(k, minR)));
  console.log('4.6', k, JSON.stringify(out.outer[k]));
}

// ---- 4.7 line of props in one run
const line = await page.evaluate(() => {
  const W = window.__world; const br = W.colliders.all.filter((o) => o.breakable && o.h <= 7); let best = null;
  for (const a of br) for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const run = br.filter((b) => { const px = (b.x - a.x) * dx + (b.z - a.z) * dz; const lat = Math.abs((b.x - a.x) * -dz + (b.z - a.z) * dx); return px >= 0 && px <= 90 && lat < 0.35; }).sort((p, q) => ((p.x - a.x) * dx + (p.z - a.z) * dz) - ((q.x - a.x) * dx + (q.z - a.z) * dz));
    if (run.length < 3) continue;
    // lane between a and last must contain only these breakables
    const last = run[run.length - 1]; const L = (last.x - a.x) * dx + (last.z - a.z) * dz; let ok = true;
    for (let d = -10; d <= L + 5; d += 0.6) { const x = a.x + dx * d, z = a.z + dz * d; if (W.colliders.query(x, z, 0.5).some((q) => !q.breakable)) { ok = false; break; } }
    if (ok && (!best || run.length > best.n)) best = { n: run.length, idx: run.map((o) => W.colliders.all.indexOf(o)), dx, dz, L, kinds: run.map((o) => o.kind) };
  }
  return best;
});
if (!line) out.line = { result: 'NO_LINE' };
else {
  await page.evaluate((c) => { const W = window.__world; const os = c.idx.map((i) => W.colliders.all[i]); window.T.os = os; const a = os[0]; window.T.place(a.x - c.dx * 10, a.z - c.dz * 10, Math.atan2(c.dx, c.dz)); }, line);
  const t0 = Date.now(); await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
  let gone = 0; while (Date.now() - t0 < 60000) { await page.waitForTimeout(500); gone = await page.evaluate(() => window.T.os.filter((o) => !window.__world.colliders.all.includes(o)).length); if (gone === line.n) break; }
  await frames(page, 2); await page.screenshot({ path: SH('4.7-line-last-hit') });
  await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
  out.line = { ...line, idx: undefined, smashed: gone, speedEnd: (await state()).sp };
}
console.log('4.7', JSON.stringify(out.line));

// ---- driving
const drive = {};
const car = await page.evaluate(() => { const c = window.__world.vehicles.cars[0]; return { x: c.x ?? c.pos?.x ?? c.group?.position.x, z: c.z ?? c.pos?.z ?? c.group?.position.z, keys: Object.keys(c).slice(0, 12) }; });
drive.carInfo = car;
await page.evaluate((c) => window.T.place(c.x + 1.5, c.z, 0), car);
await frames(page, 4);
await page.keyboard.press('KeyE'); await frames(page, 6);
drive.mode1 = await page.evaluate(() => window.__game.P.mode);
await page.keyboard.down('KeyW'); await page.waitForTimeout(5000);
drive.speedDriving = await page.evaluate(() => { const v = window.__world.vehicles.driven; return v ? (v.speed ?? v.v ?? null) : null; });
await page.screenshot({ path: SH('drive-moving') });
// collide: steer into whatever is ahead; just hold W + turn for a while
await page.keyboard.down('KeyD'); await page.waitForTimeout(4000); await page.keyboard.up('KeyD'); await page.waitForTimeout(6000);
await page.keyboard.up('KeyW');
await page.screenshot({ path: SH('drive-after-collide') });
await page.keyboard.press('KeyE'); await frames(page, 6);
drive.mode2 = await page.evaluate(() => window.__game.P.mode);
out.drive = drive;
console.log('drive', JSON.stringify(drive));
const real = errors.filter((e) => !/GPU stall|ReadPixels/.test(e));
out.consoleErrors = real; console.log('console errors (excl. swiftshader stall noise):', real.length, real);
fs.writeFileSync('verify/results-C.json', JSON.stringify(out, null, 1));
await browser.close();
