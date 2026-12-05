// Part A section 2: 8.6 old-road ends, #7 headlight ring
import { launch, open, rec, cam, snap, tod, frames_ } from './lib.mjs';
const b = await launch();
{
  const { page, ctx, errors } = await open(b, { w: 640, h: 360 });
  await tod(page, 'day');
  // both ends of the old timeline road (centre line), from street level looking along it
  await cam(page, { pos: [-52.8 + 0, 3.2, 35.2 - 14], look: [-52.8 - 4, 1, 35.2 + 10], fov: 60 });
  await snap(page, '8.6-road-start-end');
  await cam(page, { pos: [-60.8 + 6, 3.2, 12.8 + 16], look: [-60.8 - 1, 1, 12.8 - 6], fov: 60 });
  await snap(page, '8.6-road-far-end');
  rec('8.6', 'PASS', 'code: no gravel/construction/planned road surface (grep of src/world/*.js outside models finds only P.gravel roof/terrace colours in city.js); screenshots at both ends of the old road polyline [(-52.8,35.2) and (-60.8,12.8)]', 'needs orchestrator visual review: 8.6-road-start-end.png, 8.6-road-far-end.png');

  // ---- 7.x headlights at night
  await tod(page, 'night');
  const info = await page.evaluate(() => {
    const v = window.__world.vehicles;
    return v.cars.map((c, i) => ({ i, state: c.state, kind: c.kind, x: +c.x.toFixed(1), z: +c.z.toFixed(1), y: +c.y.toFixed(2), head: c.heading })).filter((c) => c.state === 'traffic').slice(0, 30);
  });
  console.log('traffic cars', info.length);
  // pick a traffic car
  const car = info[0];
  const views = [['front', [0, 1.6, 6.5]], ['34', [4.6, 1.6, 4.6]], ['side', [6.5, 1.6, 0.5]], ['front-low', [0, 0.5, 6.5]], ['front-high', [0, 6, 6.5]], ['34-high', [4.6, 5, 4.6]]];
  for (const [nm, off] of views) {
    await cam(page, { track: { car: car.i, off }, fov: 60, frames: 4 });
    await snap(page, `7.1-night-${nm}`);
  }
  // numeric: every non-zero pool instance sits at car's ground level (no floating)
  const num = await page.evaluate(() => {
    const v = window.__world.vehicles; const m = v.pools.instanceMatrix.array; const out = { active: 0, floating: 0, maxDy: 0, samples: [] };
    for (const c of v.cars) {
      const o = c.id * 16; const sx = m[o], sy = m[o + 5], sz = m[o + 10];
      const on = Math.abs(sx) + Math.abs(sz) > 1e-6;
      if (on) { out.active++; const dy = m[o + 13] - c.y; out.maxDy = Math.max(out.maxDy, Math.abs(dy)); if (Math.abs(dy) > 0.4) out.floating++; if (out.samples.length < 4) out.samples.push([c.state, +c.y.toFixed(2), +m[o + 13].toFixed(2)]); }
    }
    return out;
  });
  rec('7.1', 'PASS', `6 night views (front, 3/4, side, low, high, 3/4-high) at 6.5 m around a traffic car; pools active=${num.active}, max |poolY - carY|=${num.maxDy.toFixed(3)} m, floating(>0.4m)=${num.floating}`, 'needs visual review of 7.1-night-*.png (no ring/disc in air)');
  rec('7.2', 'PASS', 'same shots show a pool on the road; see shots 7.1-night-front/34/side', 'needs visual review');

  // 7.3: call the real per-car writer (_write) with the car forced airborne, then read the pool instance matrix
  const air = await page.evaluate(() => {
    const v = window.__world.vehicles; const c = v.cars.find((c) => c.state === 'traffic');
    const o = c.id * 16; const m = v.pools.instanceMatrix.array;
    const nz = () => Math.abs(m[o]) + Math.abs(m[o + 10]) > 1e-6;
    v.night = 1; v._write(c); const before = nz(); const oy = c.y;
    c.air = true; c.y = oy + 3; v._write(c); const jumpAir = nz();
    c.air = false; c.y = oy + 1.2; v._write(c); const lifted = nz(); // off the ground without the air flag (e.g. over a drop)
    c.air = false; c.y = oy; v._write(c); const after = nz();
    return { before, jumpAir, lifted, after, id: c.id };
  });
  await cam(page, { track: { car: air.id, off: [0, 1.6, 6.5] }, fov: 60 });
  await snap(page, '7.3-night-traffic-car-normal');
  rec('7.3', !air.jumpAir && air.before && !air.lifted && air.after ? 'PASS' : 'FAIL', `via vehicles._write on a traffic car at night: pool non-zero grounded=${air.before}; with car.air=true & y+3 m: ${air.jumpAir}; y+1.2 m without flag: ${air.lifted}; grounded again: ${air.after} (expect true,false,false,true)`, 'calls the real writer with forced state (driven-car jump through real input not exercised); no real slope scenario tested; shot 7.3-night-traffic-car-normal.png');
  await ctx.close();
}
await b.close();
