// Studio3D Bench — an RL environment where models write Blender code to build whole 3D scenes.
// Shown as a museum exhibit: a white pedestal inside a slim vitrine frame, roped off with
// brass stanchions, holding a tiny diorama of the benchmark's cover scene — a rainy-night street
// corner with a ramen stand (noren curtain, red stools, paper lanterns, a neon bowl sign), a
// glowing vending machine, a utility pole with a street lamp, a zebra crossing and puddles.
import { P } from './palette.js';

export const meta = { footprint: [5, 5], height: 4, title: 'Studio3D Bench' };

const ASPHALT = '#3d424d';
const KERB = '#a8a399';
const NOREN = '#2f4277';
const ROOF = '#6e2c26';
const NEON = '#ff5c93';
const NEON2 = '#6ff3ff';
const LANTERN = '#ff7a45';
const BRASS = '#d4a84a';
const VELVET = '#a3262e';

// A thin box from p0 to p1.
function beam(b, p0, p1, t, color, opts = {}) {
  const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  const u = d.map((v) => v / L);
  const rot = [Math.atan2(u[2], u[1]), 0, -Math.asin(u[0])];
  const c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
  return b.box(c, [t, L, t], color, { ...opts, rot, center: true });
}

export function build(b) {
  // ---- gallery floor ------------------------------------------------------------------------------
  b.box([0, 0, 0], [5, 0.16, 5], P.stone);
  b.box([0, 0.16, 0], [4.8, 0.05, 4.8], P.cream, { mat: 'road' });
  const F = 0.21;

  // ---- pedestal -------------------------------------------------------------------------------------
  b.box([0, F, 0], [3.5, 0.14, 3.5], P.concrete); // kick plinth
  b.box([0, F + 0.14, 0], [3.2, 1.0, 3.2], P.white);
  const PT = F + 1.14;
  b.box([0, PT, 0], [3.36, 0.1, 3.36], P.woodDark); // top slab
  b.box([0, F + 0.55, 1.63], [0.7, 0.32, 0.06], BRASS, { mat: 'shiny' }); // brass plaque
  b.box([0, F + 0.63, 1.67], [0.46, 0.05, 0.03], P.woodDark); // engraved line (no text)
  b.box([0, F + 0.73, 1.67], [0.3, 0.05, 0.03], P.woodDark);

  // ---- vitrine frame (slim brass) ---------------------------------------------------------------------
  const VT = PT + 0.1; // diorama floor
  const VH = 2.1;
  const FR = 1.6;
  for (const x of [-FR, FR]) for (const z of [-FR, FR]) b.box([x, VT, z], [0.05, VH, 0.05], BRASS, { mat: 'shiny' });
  for (const z of [-FR, FR]) b.box([0, VT + VH, z], [2 * FR + 0.05, 0.05, 0.05], BRASS, { mat: 'shiny' });
  for (const x of [-FR, FR]) b.box([x, VT + VH, 0], [0.05, 0.05, 2 * FR + 0.05], BRASS, { mat: 'shiny' });
  // warm museum-light bars hung under the front and back top rails: the case reads as a lit exhibit
  for (const z of [FR - 0.03, -FR + 0.03]) b.box([0, VT + VH - 0.035, z], [2 * FR - 0.1, 0.035, 0.05], P.warmLight, { mat: 'lit' });

  // ---- the diorama ------------------------------------------------------------------------------------
  const D = VT + 0.08; // street level inside
  b.box([0, VT, 0], [3.0, 0.08, 3.0], ASPHALT, { mat: 'road' }); // wet asphalt
  b.box([0, D, -0.9], [3.0, 0.06, 1.2], KERB, { mat: 'road' }); // back sidewalk
  b.box([-1.15, D, 0.5], [0.7, 0.06, 2.0], KERB, { mat: 'road' }); // side sidewalk
  const S = D + 0.06; // sidewalk top
  // zebra crossing
  for (let i = 0; i < 5; i++) b.box([-0.45 + i * 0.36, D, 1.05], [0.18, 0.03, 0.55], P.paper);
  // puddles, one catching the neon
  const PUDDLE = '#3b4d6e';
  b.cyl([0.75, D, 0.45], [0.7, 0.03, 0.42], PUDDLE, { mat: 'shiny', seg: 12 });
  b.box([0.75, D + 0.03, 0.42], [0.26, 0.03, 0.06], NEON, { mat: 'lit' });
  b.cyl([-0.35, D, 0.55], [0.38, 0.03, 0.26], PUDDLE, { mat: 'shiny', seg: 10 });
  b.box([-0.33, D + 0.03, 0.53], [0.14, 0.03, 0.05], NEON2, { mat: 'lit' });

  // ramen stand (yatai)
  const RX = 0.25, RZ = -0.8;
  b.box([RX, S, RZ - 0.05], [1.5, 0.55, 0.55], P.wood); // cart body
  b.box([RX, S, RZ + 0.24], [1.5, 0.16, 0.03], P.woodDark); // kick board
  b.box([RX, S + 0.55, RZ + 0.08], [1.66, 0.06, 0.86], P.woodDark); // counter
  for (const x of [RX - 0.74, RX + 0.74]) for (const z of [RZ - 0.27, RZ + 0.4]) b.box([x, S + 0.61, z], [0.05, 0.68, 0.05], P.woodDark);
  const RT = S + 1.29;
  // the stall glows from inside: a warm back panel between the back posts + a lamp strip under the roof
  b.box([RX, S + 0.61, RZ - 0.245], [1.46, 0.68, 0.03], '#ffcf8a', { mat: 'lit' });
  b.box([RX, S + 0.61, RZ - 0.31], [1.5, 0.68, 0.04], P.woodDark); // its wooden back (seen from behind)
  b.box([RX, RT - 0.04, RZ + 0.07], [1.2, 0.04, 0.08], P.warmLight, { mat: 'lit' });
  // ...and spills out under the counter lip, so the front of the stall glows from the road camera too
  b.box([RX, S + 0.34, RZ + 0.24], [1.3, 0.07, 0.03], '#ffcf8a', { mat: 'lit' });
  b.roof([RX, RT, RZ + 0.07], [1.86, 0.36, 1.1], ROOF);
  // noren curtain strip
  for (let i = 0; i < 3; i++) b.box([RX - 0.49 + i * 0.49, RT - 0.3, RZ + 0.47], [0.45, 0.3, 0.025], NOREN);
  // neon bowl sign on the ridge
  b.box([RX, RT + 0.2, RZ + 0.07], [0.9, 0.46, 0.06], P.ink);
  b.arch([RX - 0.1, RT + 0.28, RZ + 0.115], [0.38, 0.22, 0.03], NEON, { mat: 'lit', rot: [0, 0, Math.PI] });
  b.box([RX - 0.29, RT + 0.39, RZ + 0.115], [0.56, 0.03, 0.03], NEON, { mat: 'lit' });
  beam(b, [RX + 0.04, RT + 0.45, RZ + 0.115], [RX + 0.32, RT + 0.6, RZ + 0.115], 0.03, NEON2, { mat: 'lit' });
  beam(b, [RX + 0.09, RT + 0.42, RZ + 0.115], [RX + 0.37, RT + 0.54, RZ + 0.115], 0.03, NEON2, { mat: 'lit' });
  // paper lanterns
  for (const x of [RX - 0.84, RX + 0.84]) {
    b.box([x, RT - 0.14, RZ + 0.52], [0.015, 0.14, 0.015], P.ink);
    b.sphere([x, RT - 0.42, RZ + 0.52], [0.24, 0.3, 0.24], LANTERN, { mat: 'lit' });
  }
  // bowls + a steaming pot
  for (const x of [RX - 0.35, RX + 0.25]) b.cyl([x, S + 0.61, RZ + 0.32], [0.15, 0.07, 0.15], P.paper, { seg: 10 });
  b.cyl([RX + 0.5, S + 0.61, RZ - 0.14], [0.26, 0.2, 0.26], P.steel, { seg: 10 });
  b.sphere([RX + 0.5, S + 0.9, RZ - 0.14], [0.18, 0.13, 0.18], P.paper);
  b.sphere([RX + 0.56, S + 1.07, RZ - 0.12], [0.12, 0.1, 0.12], P.paper);
  // red stools
  for (const x of [RX - 0.5, RX, RX + 0.5]) {
    b.cyl([x, D, RZ + 0.86], [0.06, 0.36, 0.06], P.steel, { seg: 6 });
    b.cyl([x, D + 0.36, RZ + 0.86], [0.24, 0.07, 0.24], P.red, { seg: 12 });
  }

  // vending machine
  const VX = -1.12, VZ = -0.95;
  b.box([VX, S, VZ], [0.5, 1.15, 0.4], '#e9e5dc'); // front face at VZ + 0.2
  b.box([VX, S + 0.5, VZ + 0.21], [0.4, 0.5, 0.04], P.coolLight, { mat: 'lit' });
  for (let i = 0; i < 3; i++) b.box([VX - 0.12 + i * 0.12, S + 0.68, VZ + 0.24], [0.07, 0.16, 0.04], ['#e0473c', '#f2c12e', '#5aa7cf'][i], { mat: 'lit' });
  b.box([VX, S + 0.12, VZ + 0.21], [0.32, 0.12, 0.04], P.ink); // dispenser slot
  b.cyl([VX + 0.41, S, VZ + 0.02], [0.18, 0.26, 0.18], '#3d6fb6', { seg: 10 }); // recycle bin

  // utility pole with a street lamp
  const UX = -1.2, UZ = 1.15;
  b.cyl([UX, S, UZ], [0.09, 1.95, 0.09], P.concrete, { seg: 8 });
  b.box([UX, S + 1.75, UZ], [0.55, 0.05, 0.05], P.warmGray);
  for (const x of [UX - 0.22, UX + 0.22]) b.cyl([x, S + 1.8, UZ], [0.04, 0.07, 0.04], P.paper, { seg: 6 });
  b.cyl([UX, S + 1.2, UZ - 0.08], [0.18, 0.26, 0.18], P.steel, { seg: 10 }); // transformer
  beam(b, [UX, S + 1.45, UZ], [UX + 0.4, S + 1.55, UZ], 0.035, P.warmGray);
  b.box([UX + 0.42, S + 1.47, UZ], [0.16, 0.06, 0.1], P.warmLight, { mat: 'lit' });
  b.box([UX + 0.42, S + 1.53, UZ], [0.2, 0.04, 0.12], P.warmGray);
  // a string of festoon bulbs from the pole to the stand's sign
  const w0 = [UX + 0.27, S + 1.8, UZ], w1 = [RX - 0.45, RT + 0.42, RZ + 0.07];
  beam(b, w0, w1, 0.015, P.ink);
  for (const t of [0.25, 0.5, 0.75]) {
    const p = w0.map((v, i) => v + (w1[i] - v) * t);
    b.sphere([p[0], p[1] - 0.07, p[2]], [0.07, 0.09, 0.07], P.warmLight, { mat: 'lit' });
  }

  // a passer-by with an umbrella
  // (diorama scale is about x0.64, so a 1.1 m figure ≈ a 1.75 m adult). Waiting at the crossing
  // under the street lamp, left of the stall, so the glowing yatai stays visible from the road.
  const MX = -0.35, MZ = 1.1;
  b.capsule([MX, D, MZ], [0.24, 0.78, 0.2], '#4a5a7a');
  b.sphere([MX, D + 0.74, MZ], [0.17, 0.17, 0.17], '#e6c3a0');
  b.cyl([MX + 0.13, D + 0.5, MZ + 0.03], [0.02, 0.55, 0.02], P.ink, { seg: 4 }); // umbrella shaft, held at the side
  b.cone([MX + 0.07, D + 1.05, MZ + 0.02], [0.75, 0.2, 0.75], '#e9eef0', { seg: 8 });

  // ---- velvet rope stanchions --------------------------------------------------------------------------
  const posts = [[-2.15, 2.15], [2.15, 2.15], [-2.15, -2.15], [2.15, -2.15]];
  for (const [x, z] of posts) {
    b.cyl([x, F, z], [0.3, 0.04, 0.3], BRASS, { mat: 'shiny', seg: 12 });
    b.cyl([x, F, z], [0.06, 0.95, 0.06], BRASS, { mat: 'shiny', seg: 8 });
    b.sphere([x, F + 0.98, z], [0.12, 0.12, 0.12], BRASS, { mat: 'shiny' });
  }
  const sag = (a, c) => {
    const m = [(a[0] + c[0]) / 2, F + 0.62, (a[1] + c[1]) / 2];
    beam(b, [a[0], F + 0.88, a[1]], m, 0.05, VELVET);
    beam(b, m, [c[0], F + 0.88, c[1]], 0.05, VELVET);
  };
  sag(posts[0], posts[1]);
  sag(posts[0], posts[2]);
  sag(posts[1], posts[3]);
  sag(posts[2], posts[3]);
}
