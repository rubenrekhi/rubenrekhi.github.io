# Verification report, part B (2.x, 4.x, 5.x, X.1–X.4)

Tested: `origin/main` at cef5831 (`npm ci && npm run build && npm run preview`), Chromium + swiftshader, `?debug`. Viewports 480×270 (desktop small), 390×664 (touch phone). Nothing in the game source was modified. Scripts: `verify/run-B1…B8.mjs`, `verify/lib.mjs`. Raw numbers: `verify/results-B*.json`. Screenshots: `verify/shots/`.

## FAIL / PARTIAL / UNTESTABLE
- **4.1 PARTIAL**: lamp, bench, bin, hydrant and street tree are smashed (collider removed, player keeps going). **Bollards: UNTESTABLE.** There are zero `bollard` colliders in the built world (the colliders list has 143 lamp, 59 bin, 41 hydrant, 123+55 tree, 11 bench, 7 furniture, 0 bollard), so there is nothing to smash. The bollard code in `decor.js:817-831` produces none. Globe lamps: no separate collider kind was found, so they are untested.
- **4.5 UNTESTABLE** in the time available: the respawn needs 25 s of game time plus 40 m away, which is about 4 min per prop at 2 fps. Not run. Code read only (`respawnSmashed`, game.js:309).
- **4.4 UNTESTABLE** (not run): no building or tower was surged into. Code read only: `BREAKABLE_KINDS` excludes `building` and `landmark`, and `MAX_BREAK_H` is 7.
- **4.6 / 4.7 NOT RUN**: no district-specific prop test and no line-of-props run. Lamp (x=-80, z=41) and bin (x=75, z=-51) were outside the old city extent, so incidentally in the new area, but this was not checked against district bounds.
- **2.4 PARTIAL**: phone NPC count is unchanged (14 at 105dac3 and on main). But phone draw calls went from 329 to 585 and triangles from 1.55M to 2.24M. Part of the NPC share is 14 × 10 skinned meshes ≈ 140 calls; the rest is the bigger city (#6). I could not isolate the NPC cost. Desktop NPC count rose from 24 to 42 (draw calls 346 to 1151).
- **2.3 PARTIAL**: at the **title view all 14/14 mixers update every frame** (`playerPos` is null, so distance = 0 and the LOD never culls). In the street view only 2–3 of 14 update. Likely unintended, but a small cost with 14 NPCs on small screens; with 42 on large screens it is 42.
- **5.7 PARTIAL**: the skills list is consistent with `content.js` stacks, but TypeScript, JavaScript, React, Reinforcement learning, Evals and Benchmarks do not appear elsewhere in `content.js`. There is no resume file in the repo, so a match against the actual resume could not be checked.
- **4.1 instance-hiding sub-check inconclusive**: counted instanced meshes near the prop before and after. Lamp 0→2 (prim-built, not counted correctly), bench 3→3, bin 2→1, hydrant 6→5, tree 4→3. Only the collider removal is reliable evidence. The 480×270 screenshots are mostly HUD and don't show the prop.
- **X.4 PARTIAL**: deploy workflow for cef5831 is `success`. The live site could not be fetched (egress proxy returned 403 for rubenrekhi.github.io).
- **X.2 PARTIAL**: 3-minute sessions ran with 0 errors, but drive and a full mission were not part of the script (see below).

## Results

| ID | Result | Evidence | Notes |
|---|---|---|---|
| 2.1 | PASS | 14 NPCs, each 10 `SkinnedMesh`, 14/14 distinct outfit colour combinations; `shots/2.1-npcs-next-to-player.png` | Clones of the player model; recoloured hoodie/pants/shoes/skin/hair. |
| 2.2 | PASS | walk weight 0.61→1.0 while idle weight 0.39→0 over 24 frames; bone pose changed in 9 of 23 frame pairs; `2.2-pose-frame-b.png` | Blend works. Only one blend direction observed (idle→walk); the stagger path forces idle. |
| 2.3 | PARTIAL | street view: 2–3 mixers/frame of 14, 7–11 visible; title view: 14/14 mixers; `2.3-title-view.png`. `LOD_ANIM=70`, `LOD_HIDE=150` in actors.js:285 | See above. |
| 2.4 | PARTIAL | phone old/new: 14/14 NPCs; calls 329→585; tris 1,552,076→2,235,036 | Costs rose; cause not isolated. |
| 2.5 | PASS | GLB request aborted: `rigged=false`, box NPCs visible, 14 people; only console output is the expected `Townsfolk model failed; keeping boxes` warning and one failed-resource error; `2.5-fallback-boxes-title.png` | No uncaught page errors. |
| 5.1 | PASS | Key: `KeyJ` triggered a hit (hitT jumped to 1.1) on desktop. Touch: tapped `[data-act=punch]` in the 390×664 touch context, word "Alpaca" spawned, 3 audio nodes; `5.1-phone-touch-punch.png` | |
| 5.2 | PASS | player arm/hand bone quaternions diverge from rest during the punch (min dot to rest 0.81–0.95, then back to 1.0); `5.2-mid-punch.png` | Measured via bone rotation, not by reading the action state. |
| 5.3 | PASS | after hit: knock-back offset kx 1.02→0 over about 1.3 s of game time, hitT 1.1→0, walk resumes when hitT ≤ 0.55 | Verified via the numbers; NPC walks on. |
| 5.4 | PASS | word y: 3.52 (falling) → 0.28 ground → 0.85 (bounce 1) → 0.28 → … ; opacity 1 → 0 over about 0.8 s after about 3 s on the ground; `5.3-5.4-just-after-hit.png`, `5.4-word-in-flight-or-landed.png` | At least 2 bounces observed (code allows 3). The upward launch itself fell between samples (2 fps); peak y 3.52 is on the way down. |
| 5.5 | PASS | 10 punches: SwiftUI, SSE, React, Vercel Sandbox, Python, Prime sandboxes, FastAPI, Reinforcement learning, Alpaca, ARQ. All are in `content.skills`; no consecutive repeats | |
| 5.6 | PASS | camera shake 0.17 on the first sampled frame after hit (set to 0.3 in code); 3 audio nodes created on a punch | Audio spied by counting AudioContext node creation; I did not separate punch and thump sounds. |
| 5.7 | PARTIAL | see above | |
| 4.1 | PARTIAL | lamp, bench, bin, hydrant, tree: collider removed, player still moving (35, 35, 15, 34, 3 m/s one second later) and debris spawned (26 particles each); `4.1-*-just-after-impact.png` | Bollard untestable (0 colliders). Bin and tree ended slower, see 4.2. |
| 4.2 | PASS | frame speeds at impact: lamp 28.9→27.6 (96%), bench and hydrant the same, bin 28.9→27.6 (96%), tree 31.4→29.6 | In the bin and tree runs the speed fell to about 8–10 m/s one frame **after** the prop was gone: the path deflected sideways, so a second obstacle just beyond the prop was hit (`4.2r-*` logs in `results-B7.json`). Not the smash itself. |
| 4.3 | PASS | debris spawn velocities (26 per smash): 100% have a forward component, mean cos to heading 0.99 | Measured from spawn velocities, not by screenshot (HUD covers the view at 480×270). |
| 4.4 | UNTESTABLE | not run | code: buildings and landmarks are not in `BREAKABLE_KINDS`. |
| 4.5 | UNTESTABLE | not run | |
| 4.6 | NOT RUN | | |
| 4.7 | NOT RUN | | |
| X.1 | PASS | `npm run build` clean (one Rollup INEFFECTIVE_DYNAMIC_IMPORT warning for GLTFLoader); `tools/interact-test.mjs`: 19 ok, "all passed" (`X.1-interact-test.log`) | |
| X.2 | PARTIAL | desktop 189 s and phone 187 s: walk, surge, 4 punches, 4 N-cycle steps, jump, horn, missions list, turn+surge, then repeated walk+punch. 0 console errors or warnings apart from 4 `GPU stall due to ReadPixels` driver messages on desktop (swiftshader noise); `X.2-*-end.png` | Driving and a full mission were not scripted here (missions are covered by 6.10 elsewhere). |
| X.3 | PASS | 11 visible HUD controls on 390×664; no pairwise overlaps (`results-B5.json`); `X.3-phone-hud.png` | The punch (244,478,48×48) and horn (250,526,48×48) buttons touch edge to edge (0 px gap). |
| X.4 | PARTIAL | `gh api …/actions/runs?branch=main`: "Deploy to GitHub Pages" for cef5831 completed/success (also 0f913ff, e9b8366) | Live site fetch blocked by the egress proxy. |
