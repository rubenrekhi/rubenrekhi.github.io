# Advisor review: game look and feel (2026-12-04)

Played the build (`?play&debug`) on an M5 Pro (120 fps at DPR 2, 161 draw calls, 537k tris) and an emulated 375×812 phone, by day, at night and in a cab, and read the game, actor, fx, audio, world, post, environment, materials, vehicles and city code. Phone fps could not be measured (the pane was throttled).

**Verdict.** The overview diorama already looks good, especially at night. At street level, where the game happens, it reads as a prototype: flat-shaded boxes in flat light, a character with no shadow, and two bugs that break the camera and the shadows. Photorealism is out of reach with procedural low-poly geometry, so aim for "premium miniature" (bruno-simon.com's bar): real lighting, grounded shadows, bevelled edges, a believable character and constant small motion.

## Top 10, ranked

**1. The camera breaks after the first story (bug).** *Observed:* after Skip → story → Esc, `world.insets` became `{right:1024, bottom:768}`: Ruben in the top-left corner, the view on the ground. *Cause:* `updateInsets` (main.js:729–732) measures the hidden timeline and panel as zero rects, so `right = W − 0`, `bottom = H − 0`. *Fix:* in game mode, inset only for the open panel (`p.width ? W − p.left : 0`), never the timeline, and ignore zero rects. *Owner:* lead. **S**

**2. Shadows freeze, and nothing that moves casts one.** *Observed:* `followShadow()` returns true, but game.js:678 ignores the return value and `shadowMap.autoUpdate` is false, so the map is never redrawn when the 64 m box moves (0 shadow renders in the 4 s after moving it). Ruben and all vehicle meshes have `castShadow = false`. Ruben's 0.55-scale blob disappears on the pond. *Fix:* in game mode, set `renderer.shadowMap.autoUpdate = true` (the follow box culls ~85% of the city, so it's one cheap depth pass) and `castShadow` on Ruben and cars. Extent 24 m on foot, 40 m in the car; 2048 map (1024 on phones). Keep the blob at 0.25 opacity as contact shadow. *Owner:* lead + rendering. **S**

**3. Ruben is a box-man at the wrong scale.** He is 1.85 world-m (actors.js:156, scale 0.82), but the world is 1.5× human scale (`KMH` in vehicles.js) and townsfolk stand 2.5 m, so cars and doors dwarf him. *Fix:* adopt the Quaternius Hoodie GLB (CC0, ~4k tris, smooth-shaded, tinted `#2753cf` / `#2e3546`) and scale it to about 2.6 world-m. Use an `AnimationMixer` (Idle / Walk / Run / Jump / Land), blend by speed with `crossFadeTo(next, 0.15)`, and set `timeScale = speed / clipStrideSpeed` so feet don't skate. Turn the head bone toward the active beacon (±60°). Scale `EYE` 1.7→2.4 and `R` 0.5→0.65. Cut squash to ≤0.05; a realistic rig made of rubber looks wrong. *Owner:* lead (`actors.js`). **M**

**4. Flat light: no IBL, noon by default.** `scene.environment` is null, and ambient comes from a hemisphere light at 1.15 against a 2.8 sun, so every surface is matte grey and noon snow blows out. *Fix:* render the existing sky shader through `PMREMGenerator.fromScene()` (sky-only scene, 256² cube) into `scene.environment` with `environmentIntensity` 0.7; regenerate on time-of-day change (~5 ms). Hemisphere → 0.25. Default the game to golden hour: sun elevation ~20°, `#ffc58a`, intensity 3.2, long shadows. That alone does more for "real" than anything else here. *Owner:* rendering. **S–M**

**5. Movement: port the Doodle model.** *Now:* exponential approach (ACCEL 11/s, DECEL 15/s, AIR 2.4/s). Measured 0→90% speed takes ~0.25 s, which feels mushy. With no input in the air, Ruben bleeds speed at 2.4/s, which is air drag and feels floaty. *Doodle (enemies-data.ts):* friction 8/s and capped accel 140 m/s² on the ground; no air friction, air accel 36 m/s² up to 7.5 m/s; jump 9.6 at gravity 22; coyote 0.13 s; buffer 0.14 s; friction ×0.25 for 0.4 s after landing faster than 9 m/s. *Fix:* use those numbers, with ground accel 70 so a third-person start pose can read. After the scale fix, JOG 6.4 / SPRINT 10.6 (world units) are right; keep the 0.45 jump cut. Remove the second facing filter in `pose()` (actors.js:174–176): TURN 13 in game.js already smooths it, and two filters in series feel laggy. A >120° reversal at >5 m/s → 0.15 s skid pose plus dust puff. *Owner:* lead. **S**

**6. Camera.**
- *Collision:* the 2D colliders miss plinths and steps. Pressing C beside the Waterloo steps put the camera inside geometry. Spherecast (r 0.35) against one merged static collision mesh with three-mesh-bvh `shapecast`. Set near 0.5→0.15 and far 900 in game mode.
- *Shake:* `Math.random()` per frame gives white-noise jitter that gets worse at 120 Hz. Use 2-octave value noise at 18 Hz × trauma², and add roll ±1.5° and yaw ±1°.
- *Landing dip:* replace the exp decay with `Spring(170, 15)` and `kick(fallSpeed × 0.085)`.
- *FOV:* raise the base from 50° to 58°. Make sprint continuous, `+6·smoothstep(6.4, 10.6, v)`, instead of the current step at 8 m/s.
- *Portrait phones:* a vertical 50° gives 24° horizontal, which is tunnel vision. Lock horizontal FOV at 65° (`vFov = 2·atan(tan(32.5°)/aspect)`, clamped to 80°), use pitch 0.42, and put Ruben in the lower third via `setViewOffset`.

*Owner:* lead. **M**

**7. The first 30 seconds.** *Observed:* `?play` spawns at the origin, which is the frozen goose pond, because the timeline walker never placed Ruben. The ice is drawn as walkable but treated as water (`wade`: half speed, no jump). A white vertical slab sticks out of the ice (probably the creek back face, terrain.js ~900). The first beacon is 64 m away, behind fences. *Fix:* spawn on a curated sidewalk spot 30 m from Waterloo, camera yawed so the 1.8 s intro crane ends on the beacon; first arrival in ~5 s. Frozen water is ground (`groundAt` returns 0 when `uFreeze > 0.5`). Collapse the controls card after 3 s of movement. Show the HUD only after the loader (on phones it appears over "Surveying the land"). *Owner:* lead + HUD. **S**

**8. Night at street level looks like day with a blue filter.** There are no light pools under lamps, Ruben is unlit, and the driven car's headlight pool smears onto a wall as a glowing rectangle. *Fix:* draw instanced additive ground decals, one per lamp (r 5 m, `#ffb46b`, `1/(1+d²)` falloff, `depthWrite:false`, polygonOffset), in one draw call. Lower the moon from 0.85 to 0.4 and raise exposure to 1.15. At night, attach a PointLight to the player (0.5, distance 6). Clip the headlight pool by raycasting to the first collider ahead. *Owner:* rendering + cars. **M**

**9. Buildings at street level are plain boxes.** At eye height you see ground floors. Give them storefronts (recessed glass, awnings, lit signs). Use interior-mapped windows: one 1024² atlas of 8 rooms and ~15 shader lines, very convincing at night. Add 5 cm bevels, which catch specular from the new IBL, and parapets. *Owner:* city + materials. **L**

**10. Juice and sound.**
- Arrival sparkles (fx.js `Fireworks`, attenuated points of size 0.9) become giant blurred discs over Ruben's head. Use size 0.15, velocity-stretched quads.
- Footstep snow/dust puffs, a landing ring when impact >6 m/s, a +3° FOV spring on pickups.
- Swap synthesized steps and engine for ~200 KB of CC0 samples (snow/concrete steps, door thunk, engine loop pitched by rpm through 4 gears), plus an ambient bed (traffic and birds by day, crickets at night).

*Owner:* lead + cars. **M**

## Visual fidelity notes
- **Shadows:** keep PCF and the radius-in-metres logic; a 24 m box at 4096 gives 1.2 cm texels. **AO:** the custom SSAO is good; phones at night only.
- **Post:** add a gentle grade in the composite (cool shadows, warm highlights, +5% saturation) and a 0.15 vignette. No DOF at street level. Bloom is fine.
- **Atmosphere:** add sun in-scattering to the fog chunk, `mix(horizon, sunColor, pow(max(dot(v, sunDir), 0.), 8.) * 0.5)`. Cheap, and it sells golden hour.
- **Water:** unfrozen water already has normals, glints and foam. Reflect the PMREM env; skip planar reflections.
- **Materials:** `flatShading` everywhere is the main "toy" signal. Smooth-shade trees, character and cars; add world-space noise to walls and roads (albedo ±6%, roughness ±0.1).
- **Ghost buildings:** the blue translucent "future" volumes look like debug geometry at street level. In game mode, show hoarding and a crane only.
- **Budget:** laptop 60 fps is easy (120 now). For phones at 30 fps: game DPR cap 1.25, 1024 shadow map, AO off, bloom at night only (already so).

## Driving
- The cab did 0→24 km/h in 1.6 s and 0→38 in ~3.5 s: slow for arcade. Accel ×1.6 (sedan 8→13).
- A post at 24 km/h stops the car dead (→2 km/h). Deflect instead: keep 70% of tangential velocity, yaw kick, trauma 0.3.
- The car fills ~40% of the chase view: pitch 0.3, distance ×1.5, 0.4 s look-ahead, lateral offset into turns. The taxi roof sign is oversized and blooms.
- Handbrake: tyre marks (instanced decals, 200-slot ring buffer) and smoke.

## Mission loop, onboarding, mobile
- Pacing is right (12 stops, 10–15 s apart on foot). When the next is >80 m away, toast "Grab a car" pointing at the nearest parked one.
- At Waterloo the prompt reads "Read about Graduation" (the ghost next door); `nearLandmark` should prefer the active mission.
- Make "Skip" secondary until the first mission is walked; today the HUD's first pitch is to not play.
- Mobile: float the joystick where the thumb lands (left half); on touch, auto-yaw at 2.5/s after 0.6 s (now 0.9/s after 1.6 s), since moving and looking with two thumbs is hard.

## Cut / don't bother
- True photorealism: no SSR, volumetric clouds, GI, or photo textures on flat-shaded boxes (uncanny).
- Season cycling inside the game: pick one curated look (late-summer golden hour), with winter only via a toggle.
- More easter-egg types, a double jump, a dash, or per-car spotlights for traffic.
- More HUD: at 1024×768 it already covers about a third of the screen.
