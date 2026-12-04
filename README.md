# rubenrekhi.github.io

My personal site. Each job, project and post is a building in a small 3D town. The town grows along a road as you scrub through a timeline from 2023 to 2027. It runs on the current date and time:

- In December the town is under snow.
- At night the windows light up.
- Stripe and Robinhood (2027) are still blueprints on a building site.

**Stack:** Vite and three.js, with no framework.

- The page interface and a complete text version are pre-rendered into `index.html` at build time. The site paints instantly, works without JavaScript and WebGL, and is readable by search engines.
- The 3D town is a separately loaded chunk. Every landmark is built from primitives batched into instanced meshes, so the whole town of thousands of pieces takes about 170 draw calls.

## Editing the content

Everything the site says lives in [`src/content.js`](src/content.js): profile, links, experience, projects, writing and the time-lapse captions. To add something:

1. Add an entry to `experience` or `projects`. The timeline, index, text version and road pick it up automatically.
2. Optionally give it a building. Add `src/world/models/<id>.js` (see [the model guide](src/world/models/README.md)), set `model: '<id>'` on the entry, and add a slot for it in `SLOTS` in [`src/world/layout.js`](src/world/layout.js).
3. Update `asOf` when the content changes. "Now" on the timeline is derived from it.

New blog posts appear on their own. At runtime the site reads the blog's Atom feed (`/blog/feed.xml`) and adds any post that isn't in `writing` yet to the index, the Blog building and the timeline.

## Develop

```bash
npm install
npm run dev          # http://127.0.0.1:5173
```

The scripts in `tools/` drive a headless browser with Playwright, which is not a project dependency. To use them, run `npm i -D playwright && npx playwright install chromium` once.

Preview a single model at `/preview.html?m=<id>&season=winter&tod=night`. You can also render it to a PNG:

```bash
node tools/shot.mjs shopify /tmp/shopify.png --season autumn --tod dusk --yaw 35
```

To screenshot the whole app against a running dev or preview server:

```bash
node tools/app-shot.mjs /tmp/app.png --skip --size 1440x900
```

To run the end-to-end interaction checks against a production build:

```bash
npm run build && npm run preview    # serves http://127.0.0.1:4173
npm run test:e2e                    # in a second terminal
```

The checks drive the site with real mouse, keyboard and touch input on desktop and phone sizes. They cover the timeline, selection, deep links, the intro, the mobile sheet, focus handling and the text version.

## Deploy

`.github/workflows/deploy.yml` builds the site and publishes `dist/` to GitHub Pages on every push to `main`.

One-time setup: in **Settings → Pages**, set **Source** to **GitHub Actions**.

The blog is a separate repository (`rubenrekhi/blog`), which GitHub serves at `/blog/`. This site links to it and never shadows that path.

## Layout

```
index.html              shell; build step injects the pre-rendered UI and text version
src/content.js          all copy and dates
src/main.js             interface: timeline scrubbing, panel, deep links (#shopify), intro
src/ui/render.js        pure HTML renderers (used at build time and in the browser)
src/world/world.js      renderer, camera, time, picking, labels, frame loop
src/world/layout.js     the road, landmark slots, time→road mapping, water
src/world/terrain.js    island, creek, pond, waterfall, road ribbon
src/world/prims.js      instanced primitive builder with grow / un-grow animation
src/world/materials.js  seasonal snow, glowing windows, autumn leaves, blueprint shaders
src/world/models/       one file per building
```
