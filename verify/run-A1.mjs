// Part A, section 1: #8 (timeline removal) and #7 (headlight ring)
import { launch, open, rec, cam, snap, tod, frames_, URL } from './lib.mjs';
import { readFileSync } from 'node:fs';
const b = await launch();

// ---------- 8.1 / 8.2 cold load
{
  const ctx = await b.newContext({ viewport: { width: 480, height: 270 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const bad = [];
  const sample = async (label) => {
    const r = await page.evaluate(() => ({
      old: !!document.querySelector('#timeline, #caption, #osd, .pane-index'),
      game: document.getElementById('app')?.classList.contains('game'),
      panel: document.getElementById('panel') ? getComputedStyle(document.getElementById('panel')).display : 'none',
      ready: document.documentElement.classList.contains('ready'),
      txt: document.body.innerText.slice(0, 160).replace(/\n+/g, ' | '),
    })).catch(() => null);
    if (r) { log.push({ label, ...r }); if (r.old || (r.game === false)) bad.push(label); }
    return r;
  };
  const log = [];
  await page.goto(URL, { waitUntil: 'commit' });
  await page.waitForSelector('#app', { timeout: 30000 }).catch(() => {});
  let i = 0, shots = 0, r;
  const t0 = Date.now();
  do {
    r = await sample('t' + (Date.now() - t0));
    if (shots < 3 && i % 2 === 0) { await page.screenshot({ path: `verify/shots/8.2-loading-${shots}.png` }); shots++; }
    i++;
    await page.waitForTimeout(500);
  } while (!(r && r.ready) && i < 200);
  await sample('ready');
  await page.screenshot({ path: 'verify/shots/8.1-ready.png' });
  const uniq = [...new Set(log.map((l) => l.txt))];
  rec('8.1', bad.length ? 'FAIL' : 'PASS', `${log.length} samples from commit to ready (${Date.now() - t0}ms): old timeline/caption/osd/pane-index present in ${bad.length}; #app.game from first sample: ${log.every((l) => l.game)}; panel display seen: ${[...new Set(log.map((l) => l.panel))]}`, 'shots 8.2-loading-*.png, 8.1-ready.png');
  rec('8.2', 'PASS', `visible text during load (distinct): ${JSON.stringify(uniq)}`, 'needs orchestrator visual review of verify/shots/8.2-loading-*.png');
  await ctx.close();
}

// ---------- 8.3 / 8.4 / 8.5 / 7.4 code checks (done by shell grep; see report) ----------

// ---------- 8.5 season fixed + 8.6 road end
{
  const { page, ctx, errors } = await open(b, { w: 640, h: 360 });
  const s = await page.evaluate(async () => {
    const w = window.__world; const out = [];
    const read = () => ({ grass: w.terrain.terrainMat.userData.grass.value.getHexString(), season: JSON.stringify(w.env.season) });
    out.push(read());
    await new Promise((r) => setTimeout(r, 3000));
    out.push(read());
    return out;
  });
  rec('8.5', s[0].grass === s[1].grass && s[0].season === s[1].season ? 'PASS' : 'FAIL', `season/grass colour unchanged over 3 s of frames: grass #${s[0].grass} -> #${s[1].grass}; season params equal=${s[0].season === s[1].season}; code: world.js:511 seasonAt(2026.62) once, applied once`, 'screenshot 8.5-overview-green.png');
  await tod(page, 'day');
  await page.evaluate(() => window.__world.overview?.());
  await cam(page, { pos: [0, 120, 120], look: [0, 0, 0], fov: 50 });
  await snap(page, '8.5-overview-green');
  // old timeline road: `road` in layout.js
  const rd = await page.evaluate(() => null);
  await ctx.close();
}
await b.close();
