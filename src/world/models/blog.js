// The Blog — a street newsstand where you can read what Ruben writes (agent infra + RL).
// A cosy cream kiosk with blue posts, a striped blue-and-white awning over the counter, a glowing
// (blank) header board on the roof, magazines clipped all around, newspapers stacked on the
// counter and a vendor in the hatch. Out front: a tiered paper rack, a sandwich board, a stool
// and a couple of tied bundles of today's papers.
import { P } from './palette.js';

export const meta = { footprint: [6, 5], height: 5, title: 'The Blog' };

const BLUE = '#2753cf';
const BLUE_D = '#1d3f9e';
const STRIPE_W = '#f6f2ea';
const KIOSK = '#f2e9d6';
const SIGN = '#fff3d2';
const MAGS = ['#2753cf', '#e0473c', '#f2c12e', '#5e8e3e', '#635bff', '#d4795a', '#6fae9c', '#e48aa8', '#33363d', '#fbf8f1'];

export function build(b) {
  // ---- plinth + paving -----------------------------------------------------------------------
  b.box([0, 0, 0], [6, 0.2, 5], P.stone);
  b.box([0, 0.2, 0], [5.8, 0.04, 4.8], P.cream, { mat: 'road' });
  const G = 0.24;

  // ---- the kiosk booth -------------------------------------------------------------------------
  const HX = 1.75; // half width
  const Z0 = -2.15, Z1 = 0.25, ZC = (Z0 + Z1) / 2, D = Z1 - Z0;
  const TOP = 3.2;
  const CT = 1.15; // counter height
  const FA = 2.6; // fascia bottom (top of the hatch)
  b.box([0, G, ZC], [2 * HX + 0.06, 0.3, D + 0.06], BLUE); // base band
  b.box([0, G, Z0 + 0.07], [2 * HX, TOP - G, 0.14], KIOSK); // back wall
  for (const s of [-1, 1]) b.box([s * (HX - 0.07), G, ZC], [0.14, TOP - G, D], KIOSK); // side walls
  b.box([0, G, Z1 - 0.07], [2 * HX, CT - G, 0.14], KIOSK); // front panel under the counter
  b.box([0, FA, Z1 - 0.07], [2 * HX, TOP - FA, 0.14], KIOSK); // fascia over the hatch
  b.box([0, CT, Z1 + 0.06], [2 * HX + 0.2, 0.1, 0.66], P.wood); // counter
  b.box([0, CT - 0.08, Z1 + 0.36], [2 * HX + 0.16, 0.08, 0.06], BLUE); // counter edge trim
  // blue corner posts
  for (const x of [-HX, HX]) for (const z of [Z0, Z1]) b.box([x, G, z], [0.18, TOP - G, 0.18], BLUE);
  // roof slab with a blue edge
  b.box([0, TOP, ZC + 0.05], [2 * HX + 0.5, 0.18, D + 0.5], BLUE_D);
  b.box([0, TOP + 0.18, ZC + 0.05], [2 * HX + 0.36, 0.06, D + 0.36], KIOSK);

  // the glowing header board (blank, no text) standing on the roof
  const SZ = Z1 + 0.02;
  b.box([0, TOP + 0.24, SZ], [3.0, 0.92, 0.16], BLUE);
  b.box([0, TOP + 0.38, SZ + 0.1], [2.7, 0.64, 0.06], SIGN, { mat: 'lit' });
  b.box([0, TOP + 0.38, SZ - 0.1], [2.7, 0.64, 0.06], SIGN, { mat: 'lit' }); // glows on the back too
  // a small blue quill at the left end of the (otherwise blank) board: no text, just an emblem
  {
    const qa = -0.62; // tilt: top leans right
    const up = [-Math.sin(qa), Math.cos(qa)];
    const qc = [-0.95, TOP + 0.72];
    b.box([qc[0], qc[1], SZ + 0.14], [0.1, 0.46, 0.04], BLUE, { rot: [0, 0, qa], center: true });
    const nb = [qc[0] - up[0] * (0.23 + 0.08), qc[1] - up[1] * (0.23 + 0.08)];
    b.cone([nb[0], nb[1], SZ + 0.14], [0.1, 0.16, 0.04], BLUE_D, { rot: [0, 0, qa + Math.PI], center: true });
  }
  for (const x of [-1.3, 1.3]) {
    b.cyl([x, TOP + 1.14, SZ], [0.08, 0.12, 0.08], P.gold, { seg: 8, mat: 'shiny' });
    b.sphere([x, TOP + 1.24, SZ], [0.24, 0.24, 0.24], P.warmLight, { mat: 'lit' }); // globe lamps
  }

  // ---- awning: blue and white stripes, tilted down towards the street -----------------------
  const N = 7;
  const AW = 2 * HX + 0.3;
  const SW = AW / N;
  const T = 0.24; // tilt
  const AL = 1.15; // awning length
  const ay0 = FA + 0.18, az0 = Z1;
  const acy = ay0 - (AL / 2) * Math.sin(T);
  const acz = az0 + (AL / 2) * Math.cos(T);
  const fy = ay0 - AL * Math.sin(T); // front edge
  const fz = az0 + AL * Math.cos(T);
  for (let i = 0; i < N; i++) {
    const x = -AW / 2 + SW / 2 + i * SW;
    const c = i % 2 ? STRIPE_W : BLUE;
    b.box([x, acy, acz], [SW, 0.06, AL], c, { rot: [T, 0, 0], center: true });
    b.box([x, fy - 0.24, fz + 0.01], [SW, 0.24, 0.04], c); // valance
  }

  // little warm bulbs hanging from the awning's edge
  for (let i = 0; i < 4; i++) b.sphere([-1.35 + i * 0.9, fy - 0.24 - 0.19, fz + 0.01], [0.2, 0.2, 0.2], P.warmLight, { mat: 'lit' });

  // ---- inside the hatch: vendor, magazines on the back wall, a bulb ---------------------------
  // magazines on the back wall
  // the inside of the booth glows warm at night
  for (const x of [-1.1, 0, 1.1]) b.box([x, CT, Z0 + 0.16], [1.08, FA - CT, 0.04], P.warmLight, { mat: 'win' });
  b.box([0, 1.45, Z0 + 0.22], [3.2, 0.05, 0.1], P.woodDark);
  for (let i = 0; i < 7; i++) {
    b.box([-1.44 + i * 0.48, 1.5, Z0 + 0.2], [0.36, 0.48, 0.04], MAGS[(i * 3 + 1) % MAGS.length]);
  }
  // the vendor
  const VX = 0.35, VZ = -0.4;
  b.capsule([VX, G, VZ], [0.6, 1.42, 0.44], P.red);
  b.sphere([VX, 1.56, VZ], [0.4, 0.42, 0.4], '#e8c4a0');
  b.cyl([VX, 1.88, VZ], [0.42, 0.12, 0.42], BLUE, { seg: 12 }); // cap
  b.box([VX, 1.88, VZ + 0.22], [0.32, 0.04, 0.2], BLUE); // cap brim
  // hanging bulb
  b.cyl([-0.7, FA - 0.3, -0.4], [0.03, TOP - FA + 0.3, 0.03], P.charcoal, { seg: 6 });
  b.sphere([-0.7, FA - 0.46, -0.4], [0.2, 0.22, 0.2], P.warmLight, { mat: 'lit' });

  // newspapers stacked on the counter
  for (const [x, h, ry, photo] of [[-1.3, 0.2, 0.1, '#9fb6c9'], [-0.6, 0.16, -0.1, '#e0473c'], [1.3, 0.22, -0.08, '#5e8e3e']]) {
    b.group({ at: [x, CT + 0.1, Z1 + 0.12], ry }, (g) => {
      g.box([0, 0, 0], [0.55, h, 0.42], P.paper);
      g.box([0, h, -0.15], [0.4, 0.03, 0.05], P.ink); // masthead bar (abstract, no text)
      g.box([0.12, h, 0.06], [0.16, 0.03, 0.12], photo); // a small front-page photo
    });
  }
  // a little brass counter lamp, below the awning's edge so the road can see it glow
  b.cyl([0.8, CT + 0.1, Z1 + 0.26], [0.16, 0.05, 0.16], P.gold, { seg: 10, mat: 'shiny' });
  b.sphere([0.8, CT + 0.13, Z1 + 0.26], [0.25, 0.25, 0.25], P.warmLight, { mat: 'lit' });

  // ---- magazines clipped around the outside ------------------------------------------------
  // under the counter, on the front
  b.box([0, 0.98, Z1 + 0.03], [3.3, 0.04, 0.06], P.charcoal);
  for (let i = 0; i < 7; i++) {
    b.box([-1.44 + i * 0.48, 0.54, Z1 + 0.02], [0.38, 0.46, 0.04], MAGS[(i * 7 + 2) % MAGS.length]);
  }
  // both side walls: three rows of covers on wire rails
  for (const s of [-1, 1]) {
    const wx = s * HX;
    let k = s > 0 ? 0 : 5;
    for (const y of [0.66, 1.26, 1.86, 2.46]) {
      b.box([wx + s * 0.01, y - 0.04, ZC], [0.06, 0.04, 2.0], P.charcoal);
      for (let i = 0; i < 4; i++) {
        b.box([wx + s * 0.02, y, -1.65 + i * 0.46 + (y > 1 ? 0.06 : 0)], [0.04, 0.48, 0.36], MAGS[k++ % MAGS.length]);
      }
      k += 1;
    }
  }

  // ---- out front -------------------------------------------------------------------------------
  // a tiered paper rack, angled towards the street
  b.group({ at: [1.7, G, 1.8], ry: -0.35 }, (g) => {
    const steps = [[0.35, 0.28], [0.7, 0.0], [1.05, -0.28]];
    steps.forEach(([h, z], i) => {
      g.box([0, 0, z], [1.1, h, 0.28], P.wood);
      for (let j = 0; j < 3; j++) {
        g.box([-0.35 + j * 0.35, h, z - 0.04], [0.3, 0.4, 0.03], MAGS[(i * 3 + j + 4) % MAGS.length], { rot: [-0.25, 0, 0] });
      }
    });
  });
  // sandwich board (blank chalkboard)
  b.group({ at: [-2.15, G, 1.5], ry: 0.4 }, (g) => {
    g.box([0, 0.48, 0.12], [0.66, 0.96, 0.05], P.woodDark, { rot: [-0.24, 0, 0], center: true });
    g.box([0, 0.48, -0.12], [0.66, 0.96, 0.05], P.woodDark, { rot: [0.24, 0, 0], center: true });
    g.box([0, 0.5, 0.165], [0.52, 0.72, 0.03], '#2f4a3e', { rot: [-0.24, 0, 0], center: true });
  });
  // a stool by the counter
  b.cyl([-1.25, G, 1.05], [0.36, 0.04, 0.36], P.charcoal, { seg: 10 });
  b.cyl([-1.25, G, 1.05], [0.07, 0.62, 0.07], P.charcoal, { seg: 6 });
  b.cyl([-1.25, G + 0.62, 1.05], [0.46, 0.08, 0.46], P.red, { seg: 12 });
  // tied bundles of today's papers
  const TWINE = '#c9a46a';
  for (const [x, z, y, r] of [[-2.35, -1.2, G, 0.12], [-2.33, -1.22, G + 0.2, -0.12], [-2.37, -1.18, G + 0.4, 0.32], [-2.4, -0.35, G, 0.45]]) {
    b.box([x, y, z], [0.6, 0.2, 0.42], P.paper, { rot: [0, r, 0] });
    b.box([x, y - 0.02, z], [0.06, 0.24, 0.46], TWINE, { rot: [0, r, 0] }); // string
  }
  // back: a door and a couple of posters
  b.box([0.7, G + 0.3, Z0 - 0.03], [0.9, 2.1, 0.08], BLUE);
  b.box([0.95, G + 1.2, Z0 - 0.08], [0.08, 0.08, 0.04], P.gold);
  for (const [x, y, c] of [[-0.6, 1.3, P.red], [-1.2, 1.05, P.waterlooGold]]) b.box([x, y, Z0 - 0.02], [0.5, 0.72, 0.04], c);
  // a potted shrub at the back corner
  b.cyl([2.35, G, -1.7], [0.6, 0.5, 0.6], P.terracotta, { seg: 10 });
  b.sphere([2.35, G + 0.45, -1.7], [0.9, 0.85, 0.9], P.pine, { mat: 'conifer' }); // evergreen, holds snow
}
