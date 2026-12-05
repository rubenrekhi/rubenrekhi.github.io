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
  const { page, ctx, errors } = await open(b, { w: 640, h: 360 });
  await play(page);
  const order = ['waterloo', 'jenna', 'shopify', 'sevino', 'studio', 'prime', 'studio3d', 'stripe', 'robinhood'];
  const rows = [];
  for (const id of order) {
    const pre = await page.evaluate((id) => {
      const o = window.__world.debug.prims.objects.get(id); const e = o.world.elements;
      return { title: document.querySelector('.hud-m-title')?.textContent, kind: document.querySelector('.hud-m-kind')?.textContent, dist: document.querySelector('.hud-dist b')?.textContent, distVisible: !document.querySelector('.hud-dist')?.hidden, lm: [e[12], e[14]], fr: [e[8], e[10]] };
    }, id);
    // put the player 16 m in front of the landmark, facing it, then walk in with real keys
    const fl = Math.hypot(...pre.fr) || 1;
    await page.evaluate(({ lm, fr, fl }) => {
      const g = window.__game; const x = lm[0] + (fr[0] / fl) * 16, z = lm[1] + (fr[1] / fl) * 16;
      g.P.x = x; g.P.z = z; g.P.y = 0; g.P.vx = g.P.vz = 0; g.P.facing = Math.atan2(-(lm[0] - x), -(lm[1] - z)); g.cam.yaw = g.P.facing; g.cam.snap = true;
    }, { lm: pre.lm, fr: pre.fr, fl });
    await page.waitForTimeout(600);
    const d0 = await page.evaluate(() => document.querySelector('.hud-dist b')?.textContent);
    await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
    let reading = false; const t0 = Date.now();
    while (Date.now() - t0 < 25000) {
      reading = await page.evaluate(() => document.getElementById('app').classList.contains('reading'));
      if (reading) break;
      await page.waitForTimeout(250);
    }
    await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
    const post = await page.evaluate(() => ({ detail: document.querySelector('.pane-detail .detail')?.dataset.id, panel: getComputedStyle(document.getElementById('panel')).display, prog: document.querySelector('.hud-prog-m')?.textContent, toast: [...document.querySelectorAll('.hud-toasts > *')].map((t) => t.textContent).join(' / ') }));
    if (['waterloo', 'robinhood', 'prime'].includes(id)) await snap(page, `6.10-mission-${id}-story`);
    rows.push({ id, hudTitle: pre.title, kind: pre.kind, distShown: pre.dist, dist16m: d0, reading, detail: post.detail, prog: post.prog, secs: ((Date.now() - t0) / 1000).toFixed(1) });
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    if (await page.evaluate(() => !document.getElementById('app').classList.contains('playing'))) { rows[rows.length - 1].exitedGame = true; break; }
  }
  console.log(JSON.stringify(rows, null, 1));
  const bad = rows.filter((r) => !r.reading || r.detail !== r.id);
  rec('6.10', rows.length === 9 && !bad.length ? 'PASS' : 'FAIL', `${rows.length} missions walked in order with real W+Shift from 16 m in front of the landmark: story opened with right id in ${rows.filter((r) => r.detail === r.id).length}/9; HUD titles: ${rows.map((r) => r.hudTitle).join(' | ')}; HUD dist shown (m): ${rows.map((r) => r.dist16m).join(',')}; progress after last: ${rows.at(-1)?.prog}; page errors: ${errors.length}`, `${bad.length ? 'FAIL rows: ' + JSON.stringify(bad) : ''} start-of-mission teleport used (distance to landmarks across the large city is long); shots 6.10-mission-*-story.png`);
  await ctx.close();
}
await b.close();
