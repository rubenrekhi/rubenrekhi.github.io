# Writing a model

The site is a 3D city that the visitor explores as Ruben, with a building for each part of his
career along the main road. Each landmark (a job, a project, the blog...) is a **model**: one file in this folder
that exports `build(b)`. The file name is the model id (`shopify.js` → `shopify`). No registry
edit is needed. See `shopify.js` for a complete example.

```js
import { P } from './palette.js';
export const meta = { footprint: [12, 10], height: 11 }; // informational
export function build(b) {
  b.box([0, 0, 0], [8, 6, 5], P.white);           // a block sitting on the ground
  b.roof([0, 6, 0], [8.4, 2, 5.4], P.roofRed);    // gable roof on top of it
}
```

## Space and units

- Units are metres. A person is 1.8 m tall. A storey is about 3 m.
- Origin = centre of the model's footprint, on the ground (y = 0). +y is up.
- **The front faces +z** (the road is in front of the model, towards +z). Put entrances,
  signs and the most interesting side on +z. The camera usually sees the front and one side
  from above at ~25–40°, from 60–120 m away, so silhouettes and big shapes matter far more than
  tiny details.
- Stay inside your footprint: x ∈ [-W/2, W/2], z ∈ [-D/2, D/2], and under the height budget.

## Primitives

Every call is `b.<prim>(pos, size, color, opts?)`.

- `pos = [x, y, z]` is the **centre of the primitive's base** (its bottom face): a box of
  height 3 at `[0, 0, 0]` spans y 0..3. Stack things by putting the next one's y at the top of
  the previous one.
- `size = [width(x), height(y), depth(z)]` is the bounding box of the primitive.
- `color` is a hex string; use the palette `P` from `./palette.js` where it fits.
- `opts.rot = [rx, ry, rz]` rotates (radians, order YXZ) about the primitive's centre. When you
  rotate, pass `opts.center = true` and give the centre in `pos`; otherwise base-centre
  semantics refer to the unrotated box and get confusing.
- `opts.mat` picks the material (below). `opts.seg` sets radial segments for cyl/cone/frustum
  (6, 8, 12, 16, 24…; default 16). `opts.detail` for sphere (0 = chunky, 1 default, 2 smooth).

| prim | shape |
| --- | --- |
| `box` | cuboid |
| `cyl` | cylinder (axis = y) |
| `cone` | cone, point up |
| `frustum` | truncated cone, top radius = half the bottom |
| `sphere` | faceted icosphere |
| `dome` | half sphere, flat side down |
| `torus` | ring standing in the XY plane (faces ±z). size = [outer w, outer h, tube thickness] |
| `arch` | half ring standing in the XY plane, legs at the bottom (a handle / an arch) |
| `capsule` | pill, axis = y |
| `roof` | gable prism: ridge along x at the top, slopes face ±z, triangular gables at ±x |
| `wedge` | ramp: tall edge at the back (-z), slope faces +z |
| `pyramid` | 4-sided pyramid |

Rotate prims to get other orientations (e.g. a ridge along z: `rot: [0, Math.PI/2, 0]` and
swap width/depth).

## Materials (`opts.mat`)

- `std` (default): matte painted maquette. **Snow automatically settles on up-facing
  surfaces in winter**, so flat roofs, ledges and slopes go white without any work.
- `win`: windows. Tinted dark glass by day; at night they glow in the given colour
  (use `P.warmLight`, sometimes `P.coolLight`). Some windows randomly stay dark at night.
- `lit`: always glowing (screens, neon, signs, lightning). No lighting, no snow.
- `blink`: glowing and blinking (server LEDs, aviation lights). Use small parts.
- `leaf`: deciduous foliage: green in summer, orange/red in autumn, gone in winter,
  blossoms in spring. Use for round bushes and tree crowns, not for structure.
- `conifer`: evergreen foliage that holds snow on its slopes (pine cones etc).
- `road`: paving that gets only light snow (paths, plazas).
- `shiny`: a slightly glossy std (metal, polished stone).

## Helpers

- `b.windows({ at, face, cols, rows, w, h, gapX, gapY, color })`: a grid of window panes on a
  facade. `at` = centre-bottom of the grid, placed ON the wall surface (e.g. wall front at
  z = 2.5 → `at: [0, 1, 2.5]`). `face` = `'+z' | '-z' | '+x' | '-x'`. Panes stick out 0.1 m.
- `b.group({ at: [x, y, z], ry }, (b) => { ... })`: build a sub-assembly translated / rotated
  about y. Handy for repeated parts (columns, benches, pieces).
- `b.rig({ pivot: [x, y, z], spin: 'x'|'y'|'z', speed }, (b) => { ... })`: an animated part
  that spins about its pivot (rotor blades, radar, crane jib). Prims inside are relative to the
  pivot. Keep rigs small (≤ 30 prims). Rigs cast no shadow.
- `b.plan((b) => { ... })`: parts that are **planned, not built yet**. They render as a glowing
  blueprint (cyan edges + faint fill) instead of solid geometry. Only for future things.

## Rules

1. Everything rests on something. Nothing floats (except deliberately, e.g. a lightning bolt).
2. No z-fighting: never put two faces of different colour in the same plane. Offset trim,
   panels and windows by ≥ 0.03 m from the wall they sit on.
3. Budget: ≤ 160 primitives per model (solid + planned), rigs ≤ 30 prims each.
4. Recognisable from far away. One strong idea per model (a giant pill, a funnel, a bull),
   supported by a few secondary details. Clean silhouette, chunky proportions, toy-like.
5. Cohesive look: soft warm whites and stones, a few saturated accents. Avoid pure black and
   pure white; avoid neon everywhere. Lit / blink parts should be accents, not whole walls.
6. Logos: evoke, don't copy. Use shapes and colours (a bag, a feather, a stripe), never text.
7. Give the base a small plaza / plinth (0.15–0.3 m) so the model sits nicely on the grass.

## Previewing

A dev server runs at http://127.0.0.1:5173. Render your model and look at the PNG:

```bash
node tools/shot.mjs <id> /path/out.png --season summer --tod day --yaw 35 --pitch 26
```

Options: `--season spring|summer|autumn|winter`, `--tod day|dusk|night`, `--yaw <deg>`
(0 = straight at the front, 90 = from +x, 180 = from behind), `--pitch <deg>`,
`--zoom <factor>`, `--size WxH`, `--grid 1` (1 m grid). The script prints prim counts and the
bounding box, plus any console errors (ignore "GPU stall due to ReadPixels").
