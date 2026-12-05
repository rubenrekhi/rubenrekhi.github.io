// End-to-end checks for the game, with real pointer and keyboard input.
// Usage: node tools/interact-test.mjs [url]   (against `npm run preview` or the dev server)
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const url = process.argv[2] || 'http://127.0.0.1:4173/';
const GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args: GL });
let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!cond) failures++;
};

async function open(ctxOpts, { path = '' } = {}) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url + (path || '?debug'));
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 90000 });
  return { page, ctx, errors };
}

// ---------------------------------------------------------------- the first paint
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'commit' });
  await page.waitForSelector('#app');
  const early = await page.evaluate(() => ({
    game: document.getElementById('app').classList.contains('game'),
    old: !!document.querySelector('#timeline, #caption, #osd, .pane-index'),
    panel: getComputedStyle(document.getElementById('panel')).display,
  }));
  ok(early.game, '#app is in game mode from the first paint');
  ok(!early.old, 'the old timeline UI is not in the page at all');
  ok(early.panel === 'none', 'the story panel is hidden before the game starts');
  await ctx.close();
}

// ---------------------------------------------------------------- desktop
{
  const { page, ctx, errors } = await open({ viewport: { width: 1440, height: 900 } });
  ok(await page.$eval('#start-card', (c) => getComputedStyle(c).display !== 'none'), 'the title screen shows the Play button');
  ok(await page.$eval('#panel', (p) => getComputedStyle(p).display === 'none'), 'no story panel on the title screen');

  await page.click('#play-game', { noWaitAfter: true, timeout: 90000 });
  await page.waitForFunction(() => document.getElementById('app').classList.contains('playing'), null, { timeout: 30000 });
  ok(true, 'Play starts the game');
  await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  const pos = () => page.evaluate(() => [window.__game.P.x, 0, window.__game.P.z]);
  const p0 = await pos();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(4000);
  await page.keyboard.up('KeyW');
  const p1 = await pos();
  ok(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 0.2, 'W moves the player');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- arriving at a mission shows its story
{
  const { page, ctx, errors } = await open({ viewport: { width: 1440, height: 900 } }, { path: '?debug#prime' });
  await page.waitForFunction(() => document.getElementById('app').classList.contains('reading'), null, { timeout: 30000 }).catch(() => {});
  const id = await page.$eval('.pane-detail .detail', (d) => d.dataset.id).catch(() => null);
  ok(id === 'prime', `a deep link arrives at its mission and opens the story (${id})`);
  ok(await page.$eval('#panel', (p) => getComputedStyle(p).display !== 'none'), 'the story panel is visible');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  ok(!(await page.$eval('#app', (a) => a.classList.contains('reading'))), 'Escape closes the story');
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- phone
{
  const { page, ctx, errors } = await open({ ...devices['iPhone 13'] });
  ok(await page.$eval('#play-game', (b) => b.getBoundingClientRect().width > 0), 'the Play button shows on a phone');
  ok(errors.length === 0, `no page errors on a phone${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- the text version
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.waitForSelector('#app');
  await page.focus('.skip');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  ok(await page.$eval('#static', (s) => getComputedStyle(s).display !== 'none'), 'the skip link shows the text version');
  ok(await page.$eval('#app', (s) => getComputedStyle(s).display === 'none'), 'and hides the 3D view');
  await page.click('.s-back');
  await page.waitForTimeout(150);
  ok(await page.$eval('#app', (s) => getComputedStyle(s).display !== 'none'), '"Back to the 3D city" returns');
  await ctx.close();

  // without WebGL the text version is the page
  const nogl = await chromium.launch({ args: ['--disable-3d-apis'] });
  const p2 = await (await nogl.newContext()).newPage();
  await p2.goto(url);
  await p2.waitForFunction(() => document.documentElement.classList.contains('no-3d'), null, { timeout: 15000 });
  ok(await p2.$eval('#static', (s) => getComputedStyle(s).display !== 'none'), 'no WebGL: the text version shows');
  ok(await p2.$eval('#static h1', (h) => h.textContent.includes('Ruben')), 'and it has the content');
  await nogl.close();
}

await browser.close();
console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
