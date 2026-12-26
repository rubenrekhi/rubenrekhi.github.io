# rubenrekhi.github.io

My personal site. It is an open-world 3D city that you explore as me. Each job, project and post is a landmark along the main road, and the companies stand as skyscrapers with their logos on top. Missions walk you through the story in order, starting at Waterloo. Arrive at a landmark and press E to read about it. Or skip the game: on the title screen, click any landmark or its label to open its story.

You can also:

- Surge (Shift) to sprint at speed and smash through lamps, benches and other street props.
- Punch the townsfolk (left click) to knock skill words out of them.
- Get into a car (E) and drive around the city.

The city opens at night and moves on every two minutes: night, day, dusk, and round again. Press N to skip ahead.

**Stack:** Vite and three.js, with no framework.

- The page shell and a complete text version are pre-rendered into `index.html` at build time. The site paints instantly, works without JavaScript and WebGL, and is readable by search engines.
- The city and the game load as separate chunks. Landmarks are built from primitives batched into instanced meshes. The cars, street props, building facades and my character are CC0 glTF models (credits sit next to them in `public/`).

## Controls

| On foot | | In a car | |
|---|---|---|---|
| Mouse | Look around | | |
| WASD or arrows | Move, relative to where you look | W / S | Throttle, brake |
| Shift | Surge | A / D | Steer |
| Space | Jump | Shift | Boost |
| Left click | Punch | Space | Handbrake |
| E | Use, read, get in a car | E | Get out |
| M | Missions list | R | Recover the car |
| H | Horn | H | Horn |
| V | Sound on or off | V | Sound on or off |

T skips to the current mission. The game captures the mouse while you are on foot and gives it back when a story or the missions list opens or you get in a car, where the camera follows the car. Esc frees the cursor, and Esc again leaves the game. C recentres the camera and N changes the time of day. On phones and tablets, a joystick in the left half of the screen moves you and buttons on the right do the rest.

## Editing the content

Everything the site says lives in [`src/content.js`](src/content.js): profile, links, experience, projects, writing, places and the skill words. Dates are shown as written, and nothing on the site depends on today's date. To add something:

1. Add an entry to `experience` or `projects`. The index and the text version pick it up automatically.
2. Optionally give it a building. Add `src/world/models/<id>.js` (see [the model guide](src/world/models/README.md)), set `model: '<id>'` on the entry, and add a slot for it in `SLOTS` in [`src/world/layout.js`](src/world/layout.js).
3. To make it a mission, add its id to `STORY` (in order) or `EXTRA` in [`src/game/game.js`](src/game/game.js).

When an internship starts, give the entry real dates instead of `fuzzy: true`. The company towers are built by `src/world/skyscraper.js`, each from a real tower type (see the comment at its top).

New blog posts appear on their own. At runtime the site reads the blog's Atom feed (`/blog/feed.xml`) and adds any post that isn't in `writing` yet to the index.

Links straight to a landmark work too: `/#shopify` starts the game at Shopify's story.

## Develop

```bash
npm install
npm run dev          # http://127.0.0.1:5173
```

Add `?debug` to the URL to expose the world as `window.__world` in the console.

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

The checks drive the site with real mouse, keyboard and touch input on desktop and phone sizes. They cover the first paint, starting the game, opening and closing a story, the phone layout, the text version and the no-WebGL fallback.

## Deploy

`.github/workflows/deploy.yml` builds the site and publishes `dist/` to GitHub Pages on every push to `main`.

One-time setup: in **Settings → Pages**, set **Source** to **GitHub Actions**.

The blog is a separate repository (`rubenrekhi/blog`), which GitHub serves at `/blog/`. This site links to it and never shadows that path.

## Layout

```
index.html              shell; the build step injects the pre-rendered UI and text version
src/content.js          all copy and dates
src/main.js             page interface: title screen, story panel, deep links (#shopify), blog feed
src/ui/render.js        pure HTML renderers (used at build time and in the browser)
src/game/               the game: player and missions (game.js), character (hero.js), HUD and
                        touch controls, minimap, surge effects, skill words, synthesised audio
src/world/world.js      renderer, camera, picking, labels, frame loop
src/world/layout.js     the main road, landmark slots, streets, water
src/world/city.js       districts of procedural buildings, Central Park, the harbour
src/world/skyscraper.js the company towers and their logo crowns
src/world/vehicles.js   parked, driving and drivable cars
src/world/actors.js     townsfolk, geese, clouds
src/world/colliders.js  2D collision for walking, driving and smashable props
src/world/terrain.js    island, creek, pond, waterfall, road surfaces
src/world/environment.js sky, sun, time of day, weather
src/world/prims.js      instanced primitive builder
src/world/materials.js  shared materials: glowing windows, snow, blueprint shaders
src/world/models/       one file per landmark
```
