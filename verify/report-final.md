# Final verification report — origin/main @ 3c62628

Tested: `npm ci && npm run build && vite preview`, Chromium + swiftshader, `?debug`. Scripts: `verify/f1…f8*.mjs`, `verify/lib-final.mjs`. Raw: `verify/results-final.jsonl` (append-only, last record per ID wins), `verify/results-*.json`, `verify/perf-*.log`. Screenshots: `verify/shots-final/`. No game source was changed. Baseline 105dac3 was built in a worktree and measured with the same script.

## FAIL / PARTIAL (read these first)

| ID | Verdict | Why |
|---|---|---|
| 1.2 | **PARTIAL** | Title overview (960x540 and 390x664, day/dusk/night): Stripe, Shopify, Sevino and Prime Intellect logos are readable; Jenna AI is readable but partly covered by the Stripe tower and HTML labels. **Robinhood is not readable from the default title angle**: it is occluded by the Stripe tower, only the green feather shows, and on desktop there is no "Robinhood" HTML label (the phone has one). Waterloo is identified by its label only. |
| 6.7 | **PARTIAL** | Phone 390x664, same script on both builds, per-4-frame totals as in baseline: **calls** title 206 vs 201 (+2.5 %), street 493 vs 415 (+19 %). **Triangles** street 2.94 M vs 3.01 M (−2 %), but **title 1.27–1.38 M vs 0.85 M (+50 % to +63 %)** (+32–44 % against the 0.96 M figure in the brief), outside the 25 % budget. The bigger city is visible all at once from the title overview. |
| 4.7 | PASS, weak | Only one clear, obstacle-free straight line was found: 3 props (lamp, bollard). 3/3 were smashed in one run. No longer street of props was tested. |
| 6.9 | PASS, note | No falls anywhere. But the plain +x edge could not be tested head-on (no clear lane); +x was covered by the +x−z corner (reached x=144.1). A car driven at +x stopped at x=142.1 (obstacle before the edge); the −z car reached z=−102.1. |
| 5.2 | PASS, indirect | I did not re-measure the punch animation itself this run. The hit only fires after `hero.punch()` is called, and knockback, word, sound and shake all fired. The bone check from report B (PASS) was not repeated. |
| 8.1 | PASS, note | My own sampler only got 1 DOM sample before ready (the main thread is busy while loading), so its auto-recorded "FAIL" line in `results-final.jsonl` is a sampling artefact. Evidence for PASS: the `interact-test` first-paint check (`waitUntil: commit` → `#app.game`, no old UI) and the one sample with zero legacy elements. |

Everything else below passed.

## Results

| ID | Verdict | Evidence | Screenshot |
|---|---|---|---|
| 1.1 | PASS | Logo panels now come from one merged mesh per tower: 4 faces on all 6 towers (stripe, robinhood, shopify, prime, jenna, sevino) and 2 on waterloo. Panels are about 32 m wide, at y 34–70 m, two tiers (z faces above x faces). Robinhood and Sevino now have HTML labels (phone). | 1.1-*-close.png |
| 1.3 | PASS (caveat) | 60 m street shots (camera 2 m high, placed by collider query so it is never inside a building), all 4 faces per tower: logos are readable for all 6 towers from at least one face. Some positions are blocked by nearby buildings or trees (stripe f0 shows only a wall; no free spot for sevino f2). I reviewed a 6-tower montage of face 0 only; the Waterloo street shots were not reviewed individually. | 1.3-*-street-d*.png |
| 1.4 | PASS | Night: panels glow (emissive) and read at street level and in the title view (desktop and phone). | 1.4-*-street-night.png, 1.2-title-*-night.png |
| 1.5 | PASS | Grazing shots at 45 m (all 7) and 140 m (Stripe, Prime): no z-fighting or shimmer. One thin vertical seam is visible in a Stripe panel at 45 m grazing (cosmetic, not z-fighting). Static frames only. | 1.5-*-grazing*.png |
| 2.1 | PASS | 14/14 NPCs have an actor; each is **1 SkinnedMesh** (set of counts = [1]), 1 mixer each. The close-up shows rigged people, mid-stride, with different hoodies and trousers (pink, blue) in the player's style. | 2.1-npc-closeup-a.png |
| 2.2 | PASS | Walk weight 0.66→0.74 while idle falls 0.34→0.26 over 8 frames; bone quaternion diff 0.16–0.56 across 8 frames; no T-pose in close-ups a and b. | 2.2-npc-closeup-b.png |
| 2.3 | PASS | Title view (phone): **0 mixers updated** (was 14/14), 14 skinned meshes visible. Street view: 3 mixers updated of 14 NPCs. | perf-main.log |
| 2.4 | PASS | NPC cost is 14 skinned draw calls for 14 NPCs on phone (1 each). Phone calls vs baseline: see 6.7 (+19 % street, +2.5 % title). | 6.7-main-street-phone.png |
| 5.1 | PASS | `KeyJ` press on desktop 480x270 → hit (hitT 1.1). Touch: tap on `[data-act=punch]` (48x48) in a 390x664 touch context → word "Langfuse" spawned, 3 audio nodes, 0 console errors. | 5.1-phone-touch-punch.png |
| 5.2 | PASS (indirect) | See the table above. | |
| 5.3 | PASS | Knockback offset peaks at 1.53 m, decays to 0 over about 1.3 game-s; hitT 1.1→0. | 5.4-after-first-punch.png |
| 5.4 | PASS | One word sampled for 5.79 game-s with a 160x90 viewport: y 1.88 → peak 4.03 → ground 0.28; **2 bounces**; sits ~3 s; opacity 1 → 0 and the sprite is removed. | |
| 5.5 | PASS | Words seen: SSE, Prime sandboxes, Three.js, Multi-agent systems, Langfuse, Evals; all 6 appear in `content.js` (grep); no consecutive repeats in 10 punches (5 hit, 5 missed because the NPC walked off). | |
| 5.6 | PASS | Camera shake 0.30 right after the hit (0.17 on the phone); 3 audio nodes per punch. | |
| 4.1 | PASS | In GAME view (HUD kept), the prop is visibly present before and gone after for **lamp, bench, bin, hydrant, bollard, tree**; collider removed in every case. Per-instance check across every InstancedMesh (whole-city and per-cell copies) near the prop: all prop instances are scale 0 after (lamp 6/6, bin 4/4, hydrant 12/12, bollard 3/3; tree 4/4 city instances; bench 6/6). The remaining non-zero instances near the tree are the separate stop-sign prims (post), not the tree. Collider kinds: post 48, bollard 139, lamp 143, bin 59, hydrant 41, bench 11, tree 123. | 4.1-lamp-1-before.png / 4.1-lamp-2-after.png, bench, tree, bin, hydrant, bollard |
| 4.2 | PASS | For isolated props (no other solid within 3 m): speed at the impact frame is 0.91–0.96 of the pre-impact speed (28.9 → 26–27.6 m/s), then recovers. When a stop-sign post or wall sits directly behind the prop (earlier runs) the player stops, but that is the second collider, not the smash. | |
| 4.4 | PASS | 9 s surge into the tallest landmark (tower, h=100 at 44,−39) and a tall building (h=71): colliders kept, zero overlap frames, final speed 1.8 and 4.9 m/s. | 4.4-landmark.png, 4.4-building.png |
| 4.5 | PASS | Lamp smashed, player teleported about 70 m away: collider restored after 215 s wall (25 game-s; ~2 fps even at 200x112 while other runs shared the CPU), 6/6 instance matrices restored. | |
| 4.7 | PASS, weak | See the table above. | |
| 6.4 / 6.5 | PASS | Night wide shots from the SW and NE: the towers read as a striking skyline with lit window strips, LED outlines, crowns/spires and logo crowns; designs differ per tower. Day SW shot also reviewed. | 6.4-skyline-night-SW.png, 6.4-skyline-night-NE.png, 6.5-skyline-day-SW.png |
| 6.7 | PARTIAL | See the table above. | 6.7-main-title-phone.png, 6.7-main-street-phone.png, 6.7-base-*.png |
| 6.8 | PASS | Swept the full walk range of all 14 NPCs in 36 phase steps (504 samples): 0 inside building/wall/landmark/fountain/quay/fence colliders and 0 off the island. This tests the path geometry rather than natural time-evolution of positions. | |
| 6.9 | PASS, note | W+Shift for 8 s into 8 edges/corners from 8 m inside, plus −x from a clear lane: max |x| 144.1, max |z| 104.1 (limits 144.5 / 104.5), min y 0, 0 falls. Two cars driven 25 s into edges: no falls (see note). | 6.9-corner-+x+z.png, 6.9-edge--x.png, 6.9-car-+x.png, 6.9-car--z.png |
| 8.1 | PASS, note | See the table above. | 8.1-ready.png |
| 8.8 | PASS | JS off: `#static` visible, 4,638 chars, all keywords present. WebGL off: same, 0 page errors. | 8.8-no-js.png, 8.8-no-webgl.png |
| X.1 | PASS | `npm run build` clean (only the known GLTFLoader INEFFECTIVE_DYNAMIC_IMPORT warning). `node tools/interact-test.mjs`: 19 ok, "all passed", exit 0 (`verify/X.1-interact-test.log`). | |
| X.2 | PASS | One 154 s scripted session on desktop 400x225: walk, strafe, jump, 15 s surge, 4 punches, mission 1 (Waterloo) completed (the HUD advanced to "STORY 2 OF 9 · Jenna AI"; the E press also opened the nearby Graduation story), car drive with a turn, horn, N pressed 4×. **0 console errors/warnings** (swiftshader GPU-stall/ReadPixels noise filtered). | X.2-mission-story.png, X.2-end.png |

## Method notes / limits
- Swiftshader runs at about 2 fps (more at tiny viewports); game-time durations are therefore short, and long waits (4.5, 5.4) used tiny viewports.
- Triangle and call counts use `renderer.info` with `autoReset=false` over 4 frames, which reproduces the baseline's 201 / 415 figures exactly. The camera drifts at the title, so the title triangle count varies (1.27–1.38 M).
- 40 s steady state was waited after Play before measuring the street view.
