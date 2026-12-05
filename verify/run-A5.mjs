// Part A section 5: #6 missions (6.10), edges (6.9), traffic (6.8), perf (6.7), N key (6.11)
import { launch, open, rec, cam, snap, tod, frames_, URL } from './lib.mjs';
const b = await launch();
const only = process.argv[2] || 'all';
const play = async (page) => {
  await page.click('#play-game', { noWaitAfter: true, timeout: 90000 });
  await page.waitForFunction(() => document.getElementById('app').classList.contains('playing') && window.__game, null, { timeout: 60000 });
  await page.waitForTimeout(2500);
};

if (only === 'all' || only === 'missions') {
  const { page, ctx, errors } = await open(b, { w: 320, h: 180 });
  await play(page);
  const order = ['waterloo', 'jenna', 'shopify', 'sevino', 'studio', 'prime', 'studio3d', 'stripe', 'robinhood'];
  const rows = [];
  for (const id of order) {
    const pre = await page.evaluate((id) => {
      const o = window.__world.debug.prims.objects.get(id); const e = o.world.elements;
      return { title: document.querySelector('.hud-m-title')?.textContent, kind: document.querySelector('.hud-m-kind')?.textContent, dist: document.querySelector('.hud-dist b')?.textContent, distVisible: !document.querySelector('.hud-dist')?.hidden, lm: [e[12], e[14]], fr: [e[8], e[10]] };
    }, id);
    // locate the mission entry by trilateration on the HUD distance read-out (rounded to 1 m), then start 12 m before it
    const probe = async (x, z) => { await page.evaluate(({ x, z }) => { const g = window.__game; g.P.x = x; g.P.z = z; g.P.y = 0; g.P.vx = g.P.vz = 0; }, { x, z }); await page.waitForTimeout(1800); return +(await page.evaluate(() => document.querySelector('.hud-dist b')?.textContent)); };
    const lm = pre.lm; const pts = [[lm[0] + 40, lm[1]], [lm[0], lm[1] + 40], [lm[0] - 40, lm[1] - 40]];
    const ds = []; for (const p of pts) ds.push(await probe(p[0], p[1]));
    // solve |E-p_i| = d_i  (linearise against p0)
    const [p0, p1, p2] = pts; const A = [[2 * (p1[0] - p0[0]), 2 * (p1[1] - p0[1])], [2 * (p2[0] - p0[0]), 2 * (p2[1] - p0[1])]];
    const B = [ds[0] ** 2 - ds[1] ** 2 + p1[0] ** 2 - p0[0] ** 2 + p1[1] ** 2 - p0[1] ** 2, ds[0] ** 2 - ds[2] ** 2 + p2[0] ** 2 - p0[0] ** 2 + p2[1] ** 2 - p0[1] ** 2];
    const det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
    const E = [(B[0] * A[1][1] - A[0][1] * B[1]) / det, (A[0][0] * B[1] - B[0] * A[1][0]) / det];
    const ux = E[0] - lm[0], uz = E[1] - lm[1], ul = Math.hypot(ux, uz) || 1;
    const sx = E[0] + (ux / ul) * 12, sz = E[1] + (uz / ul) * 12;
    await page.evaluate(({ sx, sz, E }) => { const g = window.__game; g.P.x = sx; g.P.z = sz; g.P.y = 0; g.P.vx = g.P.vz = 0; g.P.facing = Math.atan2(-(E[0] - sx), -(E[1] - sz)); g.cam.yaw = Math.atan2(E[0] - sx, E[1] - sz); g.cam.snap = true; }, { sx, sz, E });
    await page.waitForTimeout(1500);
    const d0 = await page.evaluate(() => document.querySelector('.hud-dist b')?.textContent);
    await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
    let reading = false; const t0 = Date.now();
    while (Date.now() - t0 < 45000) {
      reading = await page.evaluate(() => document.getElementById('app').classList.contains('reading'));
      if (reading) break;
      await page.waitForTimeout(250);
    }
    await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
    const post = await page.evaluate(() => ({ detail: document.querySelector('.pane-detail .detail')?.dataset.id, panel: getComputedStyle(document.getElementById('panel')).display, prog: document.querySelector('.hud-prog-m')?.textContent, toast: [...document.querySelectorAll('.hud-toasts > *')].map((t) => t.textContent).join(' / ') }));
    if (['waterloo', 'robinhood', 'prime'].includes(id)) await snap(page, `6.10-mission-${id}-story`);
    rows.push({ id, hudTitle: pre.title, kind: pre.kind, distShown: pre.dist, dist16m: d0, reading, detail: post.detail, prog: post.prog, secs: ((Date.now() - t0) / 1000).toFixed(1) });
    if (reading) { await page.keyboard.press('Escape'); await page.waitForTimeout(700); }
    if (await page.evaluate(() => !document.getElementById('app').classList.contains('playing'))) { rows[rows.length - 1].exitedGame = true; break; }
  }
  console.log(JSON.stringify(rows, null, 1));
  const bad = rows.filter((r) => !r.reading || r.detail !== r.id);
  rec('6.10', rows.length === 9 && !bad.length ? 'PASS' : 'FAIL', `${rows.length} missions walked in order with real W+Shift from 12 m before the located entry: story opened with right id in ${rows.filter((r) => r.detail === r.id).length}/9; HUD titles: ${rows.map((r) => r.hudTitle).join(' | ')}; HUD dist shown (m): ${rows.map((r) => r.dist16m).join(',')}; progress after last: ${rows.at(-1)?.prog}; page errors: ${errors.length}`, `${bad.length ? 'FAIL rows: ' + JSON.stringify(bad) : ''} start-of-mission teleport used (distance to landmarks across the large city is long); shots 6.10-mission-*-story.png`);
  await ctx.close();
}
await b.close();
