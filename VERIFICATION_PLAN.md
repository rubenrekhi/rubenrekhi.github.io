# Verification plan: issues #1–#8

This plan checks every requirement in the issue text against `main` once PR #14 (#6) is merged. An issue only counts as verified when **every** line under it passes. Anything that fails becomes a fix PR, which is then re-verified.

## Method

1. **Static audit (code).** Grep and read the code for each requirement, to confirm that deleted code is gone and that behaviour is actually wired up, not just declared.
2. **Automated run (Playwright, Chromium with swiftshader).** Use `npm run build && npm run preview`, then `?debug` (which exposes `window.__world` and `window.__game`). Drive real keyboard and pointer input and state set through JS. Collect console errors on every page. Use small viewports (480×270, plus a 390×664 phone) because swiftshader runs at about 2 fps. Take a still screenshot after letting a few frames settle.
3. **Visual review.** The orchestrator looks at every screenshot itself rather than trusting a worker's summary. Each screenshot is named after the check ID below.
4. **Performance proxy.** Real fps can't be measured here. Compare `renderer.info` (draw calls, triangles) and the count of animated mixers updated per frame on `main@before-#6` against final `main`, on desktop and phone viewports.
5. **Regression sweep.** Re-run `tools/interact-test.mjs` on final `main`, then play through all 9 missions.

Outputs: `verify/report.md` (a pass/fail table with notes), and `verify/shots/*.png`.

---

## #8 Delete the timeline view (covers #3)

| ID | Check | How |
|---|---|---|
| 8.1 | Cold load: no old UI at any moment (no date, Index panel, caption or timeline bar) | Load with `waitUntil:'commit'`, then screenshot at commit, at DOMContentLoaded and at 500 ms intervals until `.ready`. Assert that `#timeline, #caption, #osd, .pane-index` don't exist and that `#app.game` is present from the first paint |
| 8.2 | The loading screen shows only the loading state and top links | Screenshot during loading, reviewed visually |
| 8.3 | No timeline code paths remain | Grep `src/` for `renderTimeline`, `renderCaption`, `renderTime`, `onTick`, `setRate`, `pendingPlay`, `landOn`, `tour`, `intro`, `followRuben`, `presence`, `S_NOW`, `S_FUTURE`, `buildTimeMap`, `timeMap`, `under construction`/`planned`, and the timeline key handlers. Expect 0 hits, or each one justified |
| 8.4 | `#app.game …` hide rules and the old CSS are deleted | Grep `styles.css` |
| 8.5 | The season is fixed to late summer and doesn't change per frame | Read the code (`seasonAt` called once, at about 2026.6). Screenshot shows green trees |
| 8.6 | The timeline road is a normal finished street (no gravel or construction) | Screenshot along the old road's far end |
| 8.7 | No unused hash routing or fly-to outside the game, and game deep links still work | Open each mission deep link and assert it lands at the right place |
| 8.8 | The plain-text version works (no-JS and no-WebGL) | Open with JS disabled, and with WebGL disabled. `#static` shows all content |
| 8.9 | The bundle is smaller than before #8 | Compare `dist/` sizes: 105dac3 against the #8 merge commit |
| 8.10 | `tools/interact-test.mjs`, `og.mjs` and `app-shot.mjs` drive the game | Run each one, and expect them to pass or produce output |
| 8.11 | Missions work as before | Covered by 6.10 |

## #7 Headlight floating ring

| ID | Check | How |
|---|---|---|
| 7.1 | At night, no ring or disc floats in the air in front of cars, from any angle | Night: place the camera 5–8 m from an oncoming car at front, ¾ and side angles and at low and high pitch, giving 6 screenshots |
| 7.2 | Headlight light shows on the ground | The same shots show the pool on the road |
| 7.3 | Airborne or on a slope: no floating pool | Jump a car (or set `car.air`) and screenshot. Assert pool instance matrices are zero while in the air |
| 7.4 | The beam cones are really gone | Grep `cones`, `coneMaterial` |

## #1 Company logos (re-checked after #6 changes the buildings)

| ID | Check | How |
|---|---|---|
| 1.1 | Every company landmark has its logo: Prime Intellect, Stripe, Robinhood, Shopify, Waterloo, Jenna AI, Sevino (plus any other company in `PLACES`) | List the sign meshes through `__world` and screenshot each landmark close up |
| 1.2 | Readable from the title-screen overview | Title overview screenshot at desktop and phone sizes. The orchestrator judges whether logos can be told apart |
| 1.3 | Readable from the street | Street-level screenshot of each tower from about 40–80 m away |
| 1.4 | Readable at golden hour and at night (emissive glow) | Repeat 1.2 at golden hour and at night |
| 1.5 | No z-fighting | Close, grazing-angle shots of each sign. Check for a polygon offset or depth gap in the code |

## #2 Realistic NPCs

| ID | Check | How |
|---|---|---|
| 2.1 | NPCs are rigged and animated, in the player's style, with varied outfits | Close screenshot of 3–4 NPCs next to the player. Assert they are `SkinnedMesh` with distinct colours |
| 2.2 | Idle and walk are blended (no sliding, no T-pose) | Two frames 0.5 s apart show changing poses. Check that action weights move between 0 and 1 |
| 2.3 | Low cost: LOD and distance culling | Code check (`LOD_ANIM`, `LOD_HIDE`). Count the mixers updated per frame at the title view and at the street view |
| 2.4 | Smooth on phones | Phone draw calls and triangles compared with before. NPC count on phones isn't higher than before |
| 2.5 | Fallback if the model fails to load | Block the GLB request and check there are no errors and the box NPCs show |

## #5 Punch NPCs → skill words

| ID | Check | How |
|---|---|---|
| 5.1 | Punch on a key (J/X) and a touch button | Keyboard press, then a tap on the button in the phone viewport |
| 5.2 | Punch animation on the player | Screenshot mid-punch, or assert the punch action is active |
| 5.3 | The NPC is knocked back, staggers, then recovers and walks on | Record the NPC position and state over 3 s after a hit |
| 5.4 | A word pops up with upward velocity, falls with gravity, bounces once or twice, then fades after a few seconds | Sample the word's y position and opacity every 100 ms for 6 s. Assert it rises, then falls, has at least 1 bounce, and opacity reaches 0. Screenshot it mid-air and on the ground |
| 5.5 | The word is a random skill from the resume, different each time | Punch 10 times and collect the words. Every word is in `content.skills`, and consecutive words are never the same |
| 5.6 | Hit sound plays and the camera shakes a little | Spy on the audio call. Camera offset is non-zero just after the hit |
| 5.7 | `skills` list in `content.js` matches the resume | Read it |

## #4 Surge smash

| ID | Check | How |
|---|---|---|
| 4.1 | Surging into each breakable kind smashes it: lamp, globe lamp, bench, bin, hydrant, bollard, street tree (cars optional) | For each kind, teleport in front of one, hold Shift+W, then assert the collider is removed, the instance is hidden, and the player keeps moving |
| 4.2 | Impact sound plus only a slight slowdown (no stop, no bounce) | Speed samples around the impact: it dips but stays above about 50 % of the speed before |
| 4.3 | Debris and sparks fly in the direction of travel | Screenshot just after impact. Particle velocities point roughly along the heading |
| 4.4 | Buildings and landmarks (including the new skyscrapers) stay solid | Surge into a building and a tower. The player is stopped and the building remains |
| 4.5 | Smashed props respawn off-screen | Smash, move away, come back, and the prop is restored |
| 4.6 | Works on the new #6 districts' props | Repeat 4.1 for one prop in a new district |
| 4.7 | A street of props | Surge down a line of bollards and lamps. All are smashed in one run |

## #6 Bigger city + skyscrapers

| ID | Check | How |
|---|---|---|
| 6.1 | The map is 2–3× the area | Compare `HW`/`HD` before and after: the area ratio is between 2 and 3 |
| 6.2 | New districts are filled with real-model buildings, props and trees (no empty grid) | Overview and 3 street screenshots in new districts |
| 6.3 | Open land or horizon continues past the city (no floating slab edge) | Screenshots looking outward at the edges and from the title overview |
| 6.4 | Company buildings are tall, distinctive, lit skyscrapers with rooftop crowns or spires and LED or emissive facade strips | Night screenshots of each tower. Each design differs from the others |
| 6.5 | The skyline reads as striking from anywhere in the city | Screenshots from 4 corners of the map towards the centre |
| 6.6 | Original designs (not copies of real buildings) | Visual review |
| 6.7 | Performance: instancing, distance culling, fewer trees on phones, shadow extents | Code check, plus draw calls and triangles before and after on desktop and phone (phone at or below the old level) |
| 6.8 | NPCs and traffic use the new streets, and cars stay on the roads | Screenshots and position sampling: no car off-road or inside buildings |
| 6.9 | The player can't fall off the edge or get stuck. Bounds and colliders match the new layout | Walk and surge to each edge |
| 6.10 | All 9 missions start, guide the player, trigger on arrival and open their story | Play through each mission, partly with real input |
| 6.11 | Night works (the N key cycles time of day) | Press N and compare screenshots before and after |

## Cross-cutting

| ID | Check |
|---|---|
| X.1 | `npm run build` is clean and `tools/interact-test.mjs` passes |
| X.2 | Zero console errors and warnings during a 3-minute scripted session (walk, surge, punch, drive, missions, N cycle) on desktop and on phone |
| X.3 | Touch controls on phone: joystick, surge, punch and the other buttons don't overlap |
| X.4 | Production deploy: the GitHub Pages workflow for the final `main` succeeds, and the live site loads |

## Execution

- **Who:** one Sonnet verification session runs the scripted checks and writes `verify/report.md` with the screenshots. The orchestrator reviews every screenshot and the report.
- **Failures:** each failed check becomes a small fix PR from a Sonnet worker, re-verified on just the failing IDs plus X.1 and X.2.
- **Done when:** every ID passes on final `main`, all issues are closed, and the deploy is green.
