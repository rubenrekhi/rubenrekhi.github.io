import { launch, open, rec, cam, snap, tod, frames_ } from './lib.mjs';
const b = await launch();
const only = process.argv[2] || 'all';
const play = async (page) => {
  await page.click('#play-game', { noWaitAfter: true, timeout: 90000 });
  await page.waitForFunction(() => document.getElementById('app').classList.contains('playing') && window.__game, null, { timeout: 60000 });
  await page.waitForTimeout(2000);
};
if (only === 'all' || only === 'shots') {
  const { page, ctx } = await open(b, { w: 640, h: 360 });
  await tod(page, 'day');
  await cam(page, { pos: [0, 150, 200], look: [0, 0, 0], fov: 50 }); await snap(page, '6.2-overview-oblique');
  for (const [i, [p, l]] of [[[125, 2.5, 60], [105, 6, 40]], [[-125, 2.5, -50], [-100, 6, -35]], [[20, 2.5, 95], [45, 6, 80]], [[130, 2.5, -70], [105, 6, -60]]].entries()) { await cam(page, { pos: p, look: l, fov: 65 }); await snap(page, `6.2-newdistrict-street-${i + 1}`); }
  for (const [nm, p, l] of [['east', [140, 6, 0], [220, 2, 0]], ['west', [-140, 6, 0], [-220, 2, 0]], ['north', [0, 6, -100], [0, 2, -190]], ['south', [0, 6, 100], [0, 2, 190]], ['outside-oblique', [0, 70, 260], [0, 0, 0]], ['corner-outside', [230, 40, 170], [100, 0, 60]]]) { await cam(page, { pos: p, look: l, fov: 60 }); await snap(page, `6.3-edge-${nm}`); }
  for (const [nm, p] of [['NE', [130, 25, -90]], ['NW', [-130, 25, -90]], ['SE', [130, 25, 90]], ['SW', [-130, 25, 90]]]) { await cam(page, { pos: p, look: [0, 30, 0], fov: 60 }); await snap(page, `6.5-corner-${nm}-day`); }
  await tod(page, 'night');
  const towers = await page.evaluate(() => { const o = window.__world.debug.prims.objects; return ['stripe', 'robinhood', 'shopify', 'prime', 'jenna', 'sevino'].map((id) => { const e = o.get(id).world.elements; return { id, x: e[12], z: e[14], fx: e[8], fz: e[10] }; }); });
  for (const t of towers) { const l = Math.hypot(t.fx, t.fz) || 1; await cam(page, { pos: [t.x + (t.fx / l) * 95, 6, t.z + (t.fz / l) * 95], look: [t.x, 45, t.z], fov: 65 }); await snap(page, `6.4-tower-${t.id}-night`); }
  await cam(page, { pos: [0, 40, 130], look: [0, 40, 0], fov: 70 }); await snap(page, '6.4-skyline-night-wide');
  await ctx.close();
}
if (only === 'all' || only === 'traffic') {
  const { page, ctx } = await open(b, { w: 320, h: 180 });
  const r = await page.evaluate(() => {
    const w = window.__world; const v = w.vehicles; const col = w.colliders;
    v.update(0.05, 0, { night: 0 });
    const bad = { off: 0, inBuilding: 0 }; let n = 0; const maxXZ = [0, 0]; let outsideOld = 0; const worst = [];
    for (let s = 0; s < 6000; s++) {
      v.update(0.05, s * 0.05, { night: 0 });
      if (s % 20) continue;
      for (const c of v.cars) {
        if (c.state !== 'traffic') continue; n++;
        maxXZ[0] = Math.max(maxXZ[0], Math.abs(c.x)); maxXZ[1] = Math.max(maxXZ[1], Math.abs(c.z));
        if (Math.abs(c.x) > 95 || Math.abs(c.z) > 70) outsideOld++;
        let best = 1e9; for (const st of v.streets) { const p = st.path.project(c.x, c.z); best = Math.min(best, p.dist - st.width / 2); }
        if (best > 1.5) { bad.off++; if (worst.length < 3) worst.push(['off', +c.x.toFixed(1), +c.z.toFixed(1), +best.toFixed(1)]); }
        const hits = col.query(c.x, c.z, 0.5).filter((o) => o.h > 4 && o.kind !== 'tree' && o.kind !== 'lamp');
        if (hits.length) { bad.inBuilding++; if (worst.length < 6) worst.push(['bld', +c.x.toFixed(1), +c.z.toFixed(1), hits[0].kind]); }
      }
    }
    const folk = w.folk; const f0 = folk.people?.[0];
    return { n, bad, maxXZ, outsideOld, worst, traffic: v.cars.filter((c) => c.state === 'traffic').length, folkKeys: f0 ? Object.keys(f0) : null, folkN: folk.people?.length };
  });
  console.log(JSON.stringify(r));
  rec('6.8a', r.bad.off === 0 && r.bad.inBuilding === 0 ? 'PASS' : 'FAIL', `simulated 300 game-seconds (vehicles.update dt .05 x6000, sampled every 1 s): ${r.n} traffic-car samples from ${r.traffic} cars; off-road(>1.5 m outside any street)=${r.bad.off}; inside tall collider=${r.bad.inBuilding}; max |x|,|z| reached=${r.maxXZ.map((v) => v.toFixed(0))}; samples outside old bounds (±95,±70)=${r.outsideOld}; ${JSON.stringify(r.worst)}`, 'traffic only; NPC walking not simulated');
  await ctx.close();
}
if (only === 'all' || only === 'game') {
  const { page, ctx, errors } = await open(b, { w: 320, h: 180 });
  await play(page);
  const rows = [];
  const HW = 150, HD = 110;
  for (const [nm, x, z, dx, dz] of [['+x', HW - 8, 0, 1, 0], ['-x', -HW + 8, 0, -1, 0], ['+z', 0, HD - 8, 0, 1], ['-z', 0, -HD + 8, 0, -1], ['+x+z', HW - 8, HD - 8, 1, 1], ['-x-z', -HW + 8, -HD + 8, -1, -1], ['+x-z', HW - 8, -HD + 8, 1, -1], ['-x+z', -HW + 8, HD - 8, -1, 1]]) {
    await page.evaluate(({ x, z, dx, dz }) => { const g = window.__game; g.P.x = x; g.P.z = z; g.P.y = 0; g.P.vx = g.P.vz = g.P.vy = 0; g.P.facing = Math.atan2(-dx, -dz); g.cam.yaw = Math.atan2(dx, dz); g.cam.snap = true; }, { x, z, dx, dz });
    await page.waitForTimeout(500);
    const start = await page.evaluate(() => [window.__game.P.x, window.__game.P.z, window.__game.P.y]);
    await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
    let mx = 0, mz = 0; const traj = [];
    for (let i = 0; i < 24; i++) { await page.waitForTimeout(500); const p = await page.evaluate(() => [window.__game.P.x, window.__game.P.z, window.__game.P.y]); mx = Math.max(mx, Math.abs(p[0])); mz = Math.max(mz, Math.abs(p[1])); traj.push(p.map((v) => +v.toFixed(1))); }
    await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
    // not stuck: walk back
    await page.evaluate(({ dx, dz }) => { window.__game.cam.yaw = Math.atan2(-dx, -dz); }, { dx, dz });
    const pe = await page.evaluate(() => [window.__game.P.x, window.__game.P.z]);
    await page.keyboard.down('KeyW'); await page.waitForTimeout(6000); await page.keyboard.up('KeyW');
    const pb = await page.evaluate(() => [window.__game.P.x, window.__game.P.z, window.__game.P.y]);
    const moved = Math.hypot(pb[0] - pe[0], pb[1] - pe[1]);
    rows.push({ nm, start: start.map((v) => +v.toFixed(1)), end: traj.at(-1), maxAbsX: +mx.toFixed(1), maxAbsZ: +mz.toFixed(1), fellBelow: traj.some((p) => p[2] < -2), movedBack: +moved.toFixed(1), traj: traj.filter((_, i) => i % 6 === 5) });
    if (nm === '+x' || nm === '+x+z') await snap(page, `6.9-edge-${nm.replace(/[+]/g, 'p').replace('-', 'm')}`);
  }
  console.log(JSON.stringify(rows));
  const bad = rows.filter((r) => r.maxAbsX > HW + 0.5 || r.maxAbsZ > HD + 0.5 || r.fellBelow || r.movedBack < 0.5);
  rec('6.9', bad.length ? 'FAIL' : 'PASS', `8 edge/corner runs (8 m inside edge, W+Shift 12 s real time toward the edge, then W away 6 s): max|x|=${Math.max(...rows.map((r) => r.maxAbsX))} (HW=150), max|z|=${Math.max(...rows.map((r) => r.maxAbsZ))} (HD=110); fell below -2: ${rows.filter((r) => r.fellBelow).length}; moved back out in all: ${rows.every((r) => r.movedBack >= 0.5)}`, (bad.length ? 'issues: ' + JSON.stringify(bad.map((r) => [r.nm, r.maxAbsX, r.maxAbsZ, r.movedBack])) : '') + ' slow game clock (~1 fps) limits distance covered; start point may be a colliding spot (see log)');
  // 6.11 N key
  await page.evaluate(() => { const g = window.__game; g.P.x = 0; g.P.z = 40; g.cam.snap = true; });
  const seq = [];
  const todName = () => page.evaluate(() => window.__world.env.todName);
  seq.push(await todName()); await page.waitForTimeout(1500); await snap(page, '6.11-N-0-' + seq[0]);
  for (let i = 1; i <= 3; i++) { await page.keyboard.press('KeyN'); await page.waitForTimeout(5000); seq.push(await todName()); await snap(page, `6.11-N-${i}-${seq[i]}`); }
  rec('6.11', new Set(seq).size >= 3 ? 'PASS' : 'FAIL', `N pressed 3x in game; time-of-day sequence: ${seq.join(' -> ')}; screenshots 6.11-N-*.png`, 'needs visual check that screenshots differ');
  rec('6.x-console', errors.length ? 'FAIL' : 'PASS', `console errors/warnings during missions-edge-N session: ${errors.length} ${errors.slice(0, 3).join(' | ')}`);
  await ctx.close();
}
await b.close();
