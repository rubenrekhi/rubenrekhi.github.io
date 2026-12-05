// Part B checks, stage 1: 4.x (surge smash) and 5.x (punch). Run against `npm run preview`.
import fs from 'node:fs';
import { launch, open, frames } from './lib.mjs';
const out = {}; const SH = (n) => `verify/shots/${n}.png`;
const browser = await launch();
const { page, errors } = await open(browser, { viewport: { width: 480, height: 270 } });

// ---- helpers inside the page
await page.evaluate(() => {
  const W = window.__world, G = window.__game;
  const scene = W.debug.scene;
  window.T = {
    near(x, z, r) { // visible (non-zero scale) instances near x,z across all InstancedMeshes
      let n = 0; const m = new W.debug.camera.matrixWorld.constructor(), e = new Float32Array(16);
      scene.traverse((o) => { if (!o.isInstancedMesh || o.count === 0) return; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const el = m.elements; if (Math.hypot(el[12]-x, el[14]-z) < r && (Math.abs(el[0])+Math.abs(el[5])+Math.abs(el[10])) > 1e-4) n++; } });
      return n;
    },
    rec: null,
    startRec(o) { // per-frame log of the player + target collider
      const log = []; window.T.rec = log; window.T.stop = false;
      const f = () => { log.push({ t: performance.now(), x: G.P.x, z: G.P.z, y: G.P.y, vx: G.P.vx, vz: G.P.vz, surge: G.P.surge, there: o ? W.colliders.all.includes(o) : null, shake: G.cam.shake }); if (!window.T.stop) requestAnimationFrame(f); };
      requestAnimationFrame(f);
    },
    place(x, z, yaw) { G.P.x = x; G.P.z = z; G.P.vx = G.P.vz = 0; G.P.surge = 0; G.P.facing = yaw; G.cam.yaw = yaw; G.cam.snap = true; },
  };
});

// 4.1 / 4.2 / 4.3 / 4.5 / 4.6: per kind
const kinds = (process.env.KINDS || 'bin,tree,bollard').split(',');
out.smash = {};
out.kindCounts = await page.evaluate(() => { const c = {}; for (const o of window.__world.colliders.all) { const k = o.kind + (o.breakable ? '*' : ''); c[k] = (c[k]||0)+1; } return c; });
console.log(JSON.stringify(out.kindCounts));
async function trySmash(kind, filterFn, label) {
  // find a candidate with a clear 10 m lane
  const cand = await page.evaluate(({ kind, filt }) => {
    const W = window.__world; const f = filt ? eval(filt) : () => true;
    const all = W.colliders.all.filter((o) => o.kind === kind && o.breakable && f(o));
    for (const o of all) {
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        let clear = true;
        for (let d = -9; d <= 12; d += 0.7) { const x = o.x + dx*d, z = o.z + dz*d; if (Math.abs(d) > 0.9 && W.colliders.query(x, z, 0.9).some((q) => q !== o)) { clear = false; break; } }
        if (clear) return { x: o.x, z: o.z, dx, dz, idx: W.colliders.all.indexOf(o), n: all.length };
      }
    }
    return { none: true, n: all.length };
  }, { kind, filt: filterFn });
  if (cand.none) return { result: 'NO_CLEAR_LANE', candidates: cand.n };
  const r = await page.evaluate(({ c }) => { const W = window.__world; const o = W.colliders.all[c.idx]; window.T.o = o; window.T.before = window.T.near(o.x, o.z, 0.9); const yaw = Math.atan2(-c.dx, -c.dz); window.T.place(o.x + c.dx * 11, o.z + c.dz * 11, yaw); window.T.yaw = yaw; window.__spy.rec = true; window.__spy.sets.length = 0; window.__spy.audio.length = 0; window.T.startRec(o); return { before: window.T.before, kindH: o.h, R: o.R }; }, { c: cand });
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
  // wait until removed, or timeout
  let removed = false; const t0 = Date.now();
  while (Date.now() - t0 < 70000) { await page.waitForTimeout(500); const s = await page.evaluate(() => ({ there: window.__world.colliders.all.includes(window.T.o) })); if (!s.there) { removed = true; break; } }
  await frames(page, 2);
  const shot = await page.screenshot({ path: SH(`4.2c-${label}-just-after-impact`) });
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
  const res = await page.evaluate(() => {
    window.T.stop = true; window.__spy.rec = false; const o = window.T.o; const log = window.T.rec;
    const sp = (s) => Math.hypot(s.vx, s.vz);
    const iRem = log.findIndex((s) => s.there === false);
    const pre = iRem > 0 ? Math.max(...log.slice(Math.max(0, iRem - 4), iRem).map(sp)) : null;
    const post = iRem >= 0 ? log.slice(iRem, iRem + 5).map(sp) : [];
    const yaw = window.T.yaw, hx = Math.sin(yaw), hz = Math.cos(yaw);
    // debris spawns (pos, vel, color sets come in triples): keep those starting near the prop and above heel height
    const s = window.__spy.sets, deb = [];
    for (let i = 0; i + 1 < s.length; i++) { const a = s[i], b = s[i + 1]; if (Math.hypot(a[2]-o.x, a[4]-o.z) < 1.5 && a[3] > 0.25 && Math.hypot(b[2], b[4]) > 3 && b[1] === a[1]) { deb.push([b[2], b[3], b[4]]); i++; } }
    const dots = deb.map((v) => (v[0]*hx + v[2]*hz) / (Math.hypot(v[0], v[2]) || 1));
    const aud = window.__spy.audio.length;
    return { speedLog: log.map((s) => +sp(s).toFixed(1)), pos: log.map((s) => [+s.x.toFixed(1), +s.z.toFixed(1)]), removed: !window.__world.colliders.all.includes(o), after: window.T.near(o.x, o.z, 0.9), pre, post, minPostRatio: pre ? Math.min(...post) / pre : null,
      moving: log.length ? sp(log[log.length - 1]) : 0, finalDist: Math.hypot(log[log.length-1].x - o.x, log[log.length-1].z - o.z),
      debris: deb.length, meanForwardDot: dots.length ? dots.reduce((a, b) => a + b, 0) / dots.length : null, fracForward: dots.length ? dots.filter((d) => d > 0).length / dots.length : null,
      audioCalls: aud, frames: log.length, o: { x: o.x, z: o.z } };
  });
  return { removedWithinTimeout: removed, instBefore: r.before, ...cand, ...res };
}
for (const k of kinds) { out.smash[k] = await trySmash(k, null, k); console.log(k, JSON.stringify(out.smash[k])); }
fs.writeFileSync('verify/results-C-clean.json', JSON.stringify(out, null, 1));
fs.writeFileSync('verify/errors-C-clean.json', JSON.stringify(errors, null, 1));
await browser.close();
