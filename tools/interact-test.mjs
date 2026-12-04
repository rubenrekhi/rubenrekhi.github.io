// End-to-end interaction checks with real pointer and keyboard input.
// Usage: node tools/interact-test.mjs [url]   (against `npm run preview` or the dev server)
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const url = process.argv[2] || 'http://127.0.0.1:4173/';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!cond) failures++;
};

async function open(ctxOpts, { skip = true, hash = '' } = {}) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  if (skip) await page.addInitScript(() => sessionStorage.setItem('rr-intro', '1'));
  await page.goto(url + hash);
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 60000 });
  return { page, ctx, errors };
}

// ---------------------------------------------------------------- desktop
{
  const { page, ctx, errors } = await open({ viewport: { width: 1440, height: 900 } });
  const valueText = () => page.$eval('.head', (t) => t.getAttribute('aria-valuetext'));
  ok((await valueText()) === 'Dec 2026', `starts at now (${await valueText()})`);

  // click a work bar with the mouse
  const bar = await page.$('.bar[data-select="shopify"]');
  await bar.click();
  await page.waitForTimeout(300);
  ok((await page.$eval('.pane-detail', (d) => d.dataset.pane && !d.hidden && d.querySelector('.detail')?.dataset.id)) === 'shopify', 'bar click opens Shopify detail');
  ok((await page.evaluate(() => location.hash)) === '#shopify', 'hash updated to #shopify');
  ok(await page.$eval('.bar[data-select="shopify"]', (b) => b.classList.contains('sel')), 'bar marked selected');

  // Escape closes
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  ok(await page.$eval('.pane-detail', (d) => d.hidden), 'Escape returns to index');
  ok((await page.evaluate(() => location.hash)) === '', 'hash cleared');

  // drag across the track
  const box = await (await page.$('.track')).boundingBox();
  const xAt = (year) => box.x + ((year - 2023) / 5) * box.width;
  await page.mouse.move(xAt(2024.55), box.y + 8);
  await page.mouse.down();
  await page.mouse.move(xAt(2024.9), box.y + 8, { steps: 4 });
  await page.mouse.move(xAt(2025.3), box.y + 8, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const vt = await valueText();
  ok(/2025/.test(vt), `drag scrubs the timeline (${vt})`);
  ok(!(await page.$eval('.skip-intro', (b) => b.hidden)), '"Back to now" appears after scrubbing away');

  // keyboard on the slider
  await page.focus('.head');
  await page.keyboard.press('Home');
  ok((await valueText()) === 'Jan 2023', `Home goes to Jan 2023 (${await valueText()})`);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  ok((await valueText()) === 'Mar 2023', `ArrowRight steps a month (${await valueText()})`);
  await page.keyboard.press('End');
  ok((await valueText()) === 'Dec 2026', `End returns to now (${await valueText()})`);

  // select from the index list, and travel
  await page.click('.pane-index [data-select="jenna"]');
  await page.waitForTimeout(200);
  ok((await page.$eval('.pane-detail .detail', (d) => d.dataset.id)) === 'jenna', 'index row opens Jenna AI');
  await page.click('[data-travel="jenna"]');
  await page.waitForTimeout(400);
  const tv = await valueText();
  ok(/2025/.test(tv), `"Watch it being built" rewinds to its start (${tv})`);
  await page.click('.back');
  ok(await page.$eval('.pane-detail', (d) => d.hidden), 'back button returns to index');

  // project dot click
  await page.click('.dot[data-select="zeus"]');
  await page.waitForTimeout(200);
  ok((await page.$eval('.pane-detail .detail', (d) => d.dataset.id)) === 'zeus', 'project tick opens Zeus');
  await page.keyboard.press('Escape');

  // a label in the scene
  await page.click('[data-act="overview"]');
  await page.waitForTimeout(2500);
  // a label whose centre is not covered by a panel (labels follow the camera, so click where it is now)
  let lblHit = null;
  for (let i = 0; i < 5 && !lblHit?.id; i++) {
    const at = await page.evaluate(() => {
      for (const t of document.querySelectorAll('.lbl.on .lbl-t')) {
        const r = t.getBoundingClientRect();
        const x = r.x + r.width / 2;
        const y = r.y + r.height / 2;
        if (x > 0 && y > 0 && x < innerWidth && y < innerHeight && t.contains(document.elementFromPoint(x, y))) return { x, y, name: t.textContent };
      }
      return null;
    });
    if (!at) {
      await page.waitForTimeout(500);
      continue;
    }
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(300);
    lblHit = { name: at.name, id: await page.$eval('.pane-detail .detail', (d) => d.dataset.id).catch(() => null) };
  }
  if (lblHit) {
    ok(!!lblHit.id, `clicking the "${lblHit.name}" label opens its detail (${lblHit.id})`);
    await page.keyboard.press('Escape');
  } else ok(false, 'a scene label is visible');

  // time of day
  await page.click('[data-tod="night"]');
  ok((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'night switches to the dark theme');
  await page.click('[data-tod="day"]');
  ok((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'day switches back');

  // labels toggle
  await page.click('[data-act="labels"]');
  await page.waitForTimeout(100);
  ok((await page.$$('.lbl.on')).length === 0, 'labels toggle hides labels');
  await page.click('[data-act="labels"]');

  // play / pause
  await page.click('.play');
  await page.waitForTimeout(400);
  ok(await page.$eval('#timeline', (t) => t.classList.contains('playing')), 'play starts the time-lapse');
  ok((await page.$eval('.skip-intro', (b) => b.textContent)) === 'Skip to now', 'replay offers "Skip to now"');
  await page.click('.play');
  ok(!(await page.$eval('#timeline', (t) => t.classList.contains('playing'))), 'pause stops it');

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- deep link + intro
{
  const { page, ctx, errors } = await open({ viewport: { width: 1280, height: 800 } }, { hash: '#prime' });
  ok((await page.$eval('.pane-detail .detail', (d) => d.dataset.id).catch(() => null)) === 'prime', 'deep link #prime opens Prime Intellect');
  ok(errors.length === 0, `no page errors on deep link${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}
{
  const { page, ctx, errors } = await open({ viewport: { width: 1280, height: 800 } }, { skip: false });
  await page.waitForTimeout(1500);
  ok(await page.$eval('#timeline', (t) => t.classList.contains('playing')), 'intro plays on first visit');
  await page.click('.skip-intro');
  await page.waitForTimeout(300);
  ok((await page.$eval('.head', (t) => t.getAttribute('aria-valuetext'))) === 'Dec 2026', 'skip jumps to now');
  ok(await page.evaluate(() => sessionStorage.getItem('rr-intro') === '1'), 'intro marked as seen');
  ok(errors.length === 0, `no page errors in intro${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- mobile
{
  const { page, ctx, errors } = await open({ ...devices['iPhone 13'] });
  await page.tap('[data-act="index"]');
  await page.waitForTimeout(500);
  ok(await page.$eval('#panel', (p) => p.classList.contains('open')), 'index button opens the sheet');
  await page.tap('.pane-index [data-select="stripe"]');
  await page.waitForTimeout(300);
  ok((await page.$eval('.pane-detail .detail', (d) => d.dataset.id)) === 'stripe', 'tap row opens Stripe in the sheet');
  await page.tap('.close');
  await page.waitForTimeout(500);
  ok(!(await page.$eval('#panel', (p) => p.classList.contains('open'))), 'close button closes the sheet');
  // ticks too close to tell apart fold into a cluster, which opens the index
  const tickGap = await page.evaluate(() => {
    const ds = [...document.querySelectorAll('.lane-proj .dot')].filter((d) => !d.hidden).map((d) => d.getBoundingClientRect());
    let m = Infinity;
    for (const a of ds) for (const b of ds) if (a !== b && Math.round(a.top) === Math.round(b.top)) m = Math.min(m, Math.abs(a.left - b.left));
    return m;
  });
  ok(tickGap >= 10, `ticks in a row are at least 10px apart on phones (${tickGap.toFixed(1)}px)`);
  const cluster = await page.$('.lane-proj .dot.cluster');
  if (cluster) {
    await cluster.tap();
    await page.waitForTimeout(500);
    ok(await page.$eval('#panel', (p) => p.classList.contains('open')), 'a tick cluster opens the index');
    await page.tap('.close');
    await page.waitForTimeout(500);
  }
  // the "now" label goes to now (it never opens the blog post marked next to it)
  await page.focus('.head');
  await page.keyboard.press('Home');
  const nowBox = await page.locator('.nowmark span').boundingBox();
  await page.touchscreen.tap(nowBox.x + nowBox.width / 2, nowBox.y + nowBox.height / 2);
  await page.waitForTimeout(800);
  ok(!page.url().includes('/blog/') && (await page.$eval('.head', (h) => h.getAttribute('aria-valuetext'))) === 'Dec 2026', 'tapping "now" goes to now');
  await page.tap('.id-toggle');
  ok(await page.$eval('#identity', (p) => p.classList.contains('expanded')), 'identity expands');
  ok((await page.$eval('#panel', (p) => getComputedStyle(p).visibility)) === 'hidden', 'closed sheet is hidden from focus and screen readers');
  // tabbing through the page never scrolls the fixed shell
  for (let i = 0; i < 14; i++) await page.keyboard.press('Tab');
  ok((await page.$eval('#app', (a) => a.scrollTop)) === 0, 'tabbing never scrolls the shell');
  ok(errors.length === 0, `no page errors on mobile${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- edge cases from review
{
  // a malformed escape in the hash must not stop the page from booting
  const { page, ctx, errors } = await open({ viewport: { width: 1280, height: 800 } }, { hash: '#100%' });
  ok(!(await page.evaluate(() => document.documentElement.classList.contains('no-3d'))), 'malformed hash still boots the 3D view');
  ok(errors.length === 0, `no page errors on a malformed hash${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}
{
  // a project without a building opens its detail, with no "watch it being built"
  const { page, ctx, errors } = await open({ viewport: { width: 1280, height: 800 } }, { hash: '#cvlution' });
  ok((await page.$eval('.pane-detail .detail', (d) => d.dataset.id).catch(() => null)) === 'cvlution', 'deep link to a project without a building opens it');
  ok((await page.$$('[data-travel="cvlution"]')).length === 0, 'no travel button without a building');
  ok(errors.length === 0, `no page errors on #cvlution${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}
{
  const { page, ctx, errors } = await open({ viewport: { width: 1440, height: 900 } });
  const vt = () => page.$eval('.head', (t) => t.getAttribute('aria-valuetext'));
  // selecting something that already exists from an earlier date never lands past now
  await page.focus('.head');
  await page.keyboard.press('Home');
  await page.click('.pane-index [data-select="stripe"]');
  await page.waitForTimeout(200);
  ok((await vt()) === 'Dec 2026', `Stripe from 2023 lands on now, not "planned" (${await vt()})`);
  ok(!/planned/.test(await page.$eval('.cap-date', (d) => d.textContent)), 'date pill does not say planned');
  // keyboard: Enter on a row focuses the detail; Escape returns to the row
  await page.keyboard.press('Escape');
  await page.focus('.pane-index [data-select="zeus"]');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  ok(await page.evaluate(() => document.activeElement?.classList.contains('d-title')), 'opening a row moves focus to the detail title');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  ok(await page.evaluate(() => document.activeElement?.dataset.select === 'zeus'), 'Escape returns focus to the row');
  // a pending "watch it being built" is cancelled by moving time
  await page.click('.pane-index [data-select="jenna"]');
  await page.click('[data-travel="jenna"]');
  await page.waitForTimeout(150);
  await page.focus('.head');
  await page.keyboard.press('End');
  await page.waitForTimeout(1500);
  ok(!(await page.$eval('#timeline', (t) => t.classList.contains('playing'))), 'moving time cancels a pending travel');
  ok((await vt()) === 'Dec 2026', `and time stays where it was put (${await vt()})`);
  await page.keyboard.press('Escape');
  // the skip link shows the text version, and there is a way back
  await page.focus('.skip');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  ok(await page.$eval('#static', (s) => getComputedStyle(s).display !== 'none'), 'skip link shows the text version');
  ok(await page.$eval('#app', (s) => getComputedStyle(s).display === 'none'), 'and hides the 3D view');
  await page.click('#static h1');
  await page.keyboard.press(' ');
  await page.waitForTimeout(400);
  ok((await page.evaluate(() => scrollY)) > 0, 'Space scrolls the text version');
  ok(!(await page.$eval('#timeline', (t) => t.classList.contains('playing'))), 'and does not start the hidden time-lapse');
  await page.click('.s-back');
  await page.waitForTimeout(150);
  ok(await page.$eval('#app', (s) => getComputedStyle(s).display !== 'none'), '"Back to the 3D city" returns');
  ok(errors.length === 0, `no page errors in edge cases${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}
{
  // using the interface while the city is still downloading keeps what the visitor did
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/\/assets\/world-.*\.js$/, async (r) => {
    await new Promise((res) => setTimeout(res, 2500));
    await r.continue();
  });
  await page.goto(url);
  await page.waitForSelector('.pane-index [data-select="shopify"]');
  await page.click('.pane-index [data-select="shopify"]');
  ok(!(await page.evaluate(() => document.documentElement.classList.contains('ready'))), 'clicked before the city loaded');
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 60000 });
  await page.waitForTimeout(600);
  ok((await page.$eval('.pane-detail .detail', (d) => d.dataset.id).catch(() => null)) === 'shopify', 'selection made during loading is kept');
  ok(!(await page.$eval('#timeline', (t) => t.classList.contains('playing'))), 'and the intro does not override it');
  ok(errors.length === 0, `no page errors when used during loading${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

await browser.close();
console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
