// Robinhood — incoming internship, 2027 (the future).
// A construction site today: a charcoal hoarding with a lime stripe, a square pad where the
// concrete lift core has just started to climb out of its formwork, a yard of stacked beams,
// pallets and pipes, a cement mixer, and a luffing-jib tower crane in the back corner whose steep
// jib slowly slews the other way round. The tower itself (slender, gently twisting, its crown
// flaring into a fan of feather-like blades) stands in the middle of it.
import { P } from './palette.js';
import { skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { x: 0, z: -2, w: 13.5, d: 8, h: 96, tiers: 3, crown: 'spire', skin: '#1c2622', glass: '#d3ece0', clad: '#151a19', logo: 'robinhood', logoSide: 'robinhoodMark' };
export const meta = { footprint: [12, 12], height: 16, title: 'Robinhood (2027)' , sign: towerSign(TOWER) };

const LIME = P.robinhood;
const HOARD = '#666b74';
const CRANE = '#f1eee6';
const DIRT = '#c9b592';
const GRAVEL = '#bcb19f';
const OXIDE = '#b5523b';
const CONE = '#f07a2a';

/** A square-section bar from p0 to p1 (centre line), t thick. */
function beam(b, p0, p1, t, color, opts = {}) {
  const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  const u = d.map((v) => v / L);
  const rot = [Math.atan2(u[2], u[1]), 0, -Math.asin(u[0])];
  const c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
  return b.box(c, [t, L, t], color, { ...opts, rot, center: true });
}

/** A square lattice mast: 4 corner legs + one zig-zag diagonal per face per section. */
function mast(b, cx, cz, y0, y1, hw, n, color) {
  const C = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  for (const [sx, sz] of C) b.box([cx + sx * hw, y0, cz + sz * hw], [0.17, y1 - y0, 0.17], color);
  for (let i = 0; i < n; i++) {
    const ya = y0 + ((y1 - y0) * i) / n;
    const yb = y0 + ((y1 - y0) * (i + 1)) / n;
    for (let k = 0; k < 4; k++) {
      const A = C[k], B = C[(k + 1) % 4];
      const [p, q] = (i + k) % 2 ? [A, B] : [B, A];
      beam(b, [cx + p[0] * hw, ya, cz + p[1] * hw], [cx + q[0] * hw, yb, cz + q[1] * hw], 0.09, color);
    }
  }
}

export function build(b) {
  skyscraper(b, TOWER);
  const G = 0.2; // plinth top
  const G2 = G + 0.05; // site ground

  // ---- ground --------------------------------------------------------------------------------
  b.box([0, 0, 0], [12, G, 12], P.concrete);
  b.box([0, G, 0], [11.56, 0.05, 11.56], DIRT);
  b.box([-3.6, G2, 4.33], [2.8, 0.03, 2.85], GRAVEL, { mat: 'road' }); // haul track from the gate

  // ---- hoarding: charcoal panels with a lime stripe ------------------------------------------
  const FH = 1.9, FT = 0.12, F = 5.8;
  const GX0 = -5.0, GX1 = -2.2; // gate opening in the front run
  const run = (x, z, w, d) => {
    const alongX = w > d;
    b.box([x, G, z], [w, FH, d], HOARD);
    b.box([x, G + 1.25, z], alongX ? [w, 0.42, d + 0.08] : [w + 0.08, 0.42, d], LIME);
  };
  run(0, -F, 2 * F, FT); // back
  run(-F, 0, FT, 2 * F); // left
  run(F, 0, FT, 2 * F); // right
  run((-F + GX0) / 2, F, GX0 + F, FT); // front-left
  run((GX1 + F) / 2, F, F - GX1, FT); // front-right
  const posts = [[-F, -F], [F, -F], [-F, F], [F, F], [GX0, F], [GX1, F], [2.0, F], [F, 0], [-F, 0], [0, -F]];
  for (const [x, z] of posts) b.box([x, G, z], [0.26, FH + 0.15, 0.26], P.slate);
  // little warm lamps on a few posts so the hoarding still reads at night
  for (const [x, z] of [[2.0, F], [F, 0], [-F, 0], [0, -F]]) b.box([x, G + FH + 0.15, z], [0.2, 0.2, 0.2], P.warmLight, { mat: 'lit' });
  for (const x of [GX0, GX1]) b.box([x, G + FH + 0.15, F], [0.2, 0.16, 0.2], '#ffb340', { mat: 'blink' });
  // lime water-filled barriers parked by the open gate
  for (const x of [-1.45, -0.15]) {
    b.box([x, G2, 5.3], [1.24, 0.3, 0.5], LIME);
    b.box([x, G2 + 0.3, 5.3], [1.24, 0.42, 0.26], LIME);
  }

  // ---- the tower pad and the concrete core climbing out of its formwork ------------------------
  const TX = -1.8, TZ = -0.4; // tower centre
  const SL = G2 + 0.45; // pad top
  b.box([TX, G2, TZ], [6.6, 0.45, 6.6], '#cdc8bf');
  b.box([TX, SL, TZ], [2.0, 3.1, 2.0], '#bdb8ae'); // core walls
  b.box([TX, SL + 2.7, TZ], [2.3, 0.9, 2.3], P.wood); // climbing formwork
  b.box([TX, SL + 3.6, TZ], [2.5, 0.08, 2.5], P.woodDark); // its working deck
  for (const [dx, dz] of [[-0.8, 0.8], [0.8, 0.8], [0.8, -0.8], [-0.8, -0.8], [0, 0.85]]) {
    b.box([TX + dx, SL + 3.68, TZ + dz], [0.05, 0.7, 0.05], '#8a5a3c'); // rebar starters
  }

  // ---- materials yard ----------------------------------------------------------------------------
  // steel beams on bearers
  for (const z of [3.2, 4.9]) b.box([3.0, G2, z], [2.9, 0.18, 0.28], P.wood);
  for (let i = 0; i < 3; i++) b.box([2.4 + i * 0.6, G2 + 0.18, 4.05], [0.34, 0.24, 2.8], OXIDE);
  for (let i = 0; i < 2; i++) b.box([2.7 + i * 0.6, G2 + 0.42, 4.05], [0.34, 0.24, 2.8], OXIDE);
  // two pallets of blocks + a pallet of bagged cement
  // (kept clear of the tower pad, the beam bearers and the lime barriers)
  for (const [x, z, h] of [[1.0, 4.6, 0.9], [1.0, 3.5, 0.6]]) {
    b.box([x, G2, z], [1.0, 0.14, 1.0], P.wood);
    b.box([x, G2 + 0.14, z], [0.9, h, 0.9], h > 0.7 ? P.stone : P.cream);
  }
  // pipes stacked on chocks (set forward, clear of the cabin door and its step)
  for (const x of [3.6, 5.0]) b.box([x, G2, 1.8], [0.25, 0.16, 1.5], P.woodDark);
  for (const [z, y] of [[1.35, 0], [1.8, 0], [2.25, 0], [1.57, 0.39], [2.03, 0.39]]) {
    b.cyl([4.3, G2 + 0.16 + y + 0.22, z], [0.44, 2.2, 0.44], P.steel, { rot: [0, 0, Math.PI / 2], center: true, seg: 10 });
  }
  // a cement mixer
  b.box([2.4, G2, 1.6], [0.9, 0.5, 0.6], OXIDE);
  b.cyl([2.4, G2 + 0.95, 1.6], [0.85, 0.95, 0.85], LIME, { rot: [0, 0, 0.6], center: true, seg: 10 });
  b.cone([2.4 - Math.sin(0.6) * 0.72, G2 + 0.95 + Math.cos(0.6) * 0.72, 1.6], [0.6, 0.5, 0.6], LIME, { rot: [0, 0, 0.6], center: true, seg: 10 });
  // cones at the gate
  for (const [x, z] of [[-5.25, 3.3], [-1.95, 3.4]]) b.cone([x, G2 + 0.03, z], [0.34, 0.55, 0.34], CONE, { seg: 8 });

  // ---- site cabin between the crane and the pipe stack ----------------------------------------
  const KX = 4.0, KZ = -0.75, KW = 2.6, KD = 1.9, KH = 2.3;
  for (const x of [KX - 1.0, KX + 1.0]) b.box([x, G2, KZ], [0.28, 0.18, KD + 0.1], P.woodDark);
  b.box([KX, G2 + 0.18, KZ], [KW, KH, KD], P.paper);
  b.box([KX, G2 + 0.18, KZ], [KW + 0.08, 0.2, KD + 0.08], HOARD); // skirt
  b.box([KX, G2 + 0.18 + KH, KZ], [KW + 0.1, 0.12, KD + 0.1], HOARD); // roof cap
  b.windows({ at: [KX - 0.45, G2 + 1.05, KZ + KD / 2], face: '+z', cols: 2, rows: 1, w: 0.7, h: 0.75, gapX: 0.3, color: P.warmLight });
  b.box([KX + 0.85, G2 + 0.38, KZ + KD / 2 + 0.03], [0.7, 1.85, 0.08], LIME); // door
  b.windows({ at: [KX - KW / 2, G2 + 1.05, KZ], face: '-x', cols: 1, rows: 1, w: 0.9, h: 0.75, color: P.warmLight });
  b.windows({ at: [KX + 0.6, G2 + 1.05, KZ - KD / 2], face: '-z', cols: 1, rows: 1, w: 0.9, h: 0.75, color: P.warmLight }); // back, so it isn't a blank slab from behind
  b.box([KX + 0.85, G2, KZ + KD / 2 + 0.3], [0.8, 0.18, 0.5], P.steel); // step

  // ---- luffing-jib tower crane in the back-right corner --------------------------------------
  const MX = 3.3, MZ = -3.3;
  const MB = G2 + 0.6, MT = 9.0;
  b.box([MX, G2, MZ], [2.1, 0.6, 2.1], P.concrete); // footing
  mast(b, MX, MZ, MB, MT, 0.55, 5, CRANE);
  b.box([MX, MT - 0.2, MZ], [1.4, 0.2, 1.4], CRANE); // top collar
  b.box([MX, MT - 0.7, MZ], [1.34, 0.5, 1.34], LIME); // lime band round the top section
  // a floodlight on the mast, aimed down into the site
  b.group({ at: [MX, MT - 0.4, MZ + 0.67], ry: -0.62 }, (g) => {
    g.box([0, -0.25, 0.15], [0.75, 0.5, 0.3], P.charcoal, { rot: [0.5, 0, 0], center: true });
    g.box([0, -0.33, 0.32], [0.6, 0.36, 0.06], P.warmLight, { mat: 'lit', rot: [0.5, 0, 0], center: true });
  });

  b.rig({ pivot: [MX, MT, MZ], spin: 'y', speed: -0.12, ry: -2.5 }, (r) => {
    r.box([0, 0, 0], [1.4, 0.4, 1.4], CRANE); // slewing unit
    r.box([-1.35, 0.15, 0], [2.0, 0.45, 1.1], P.warmGray); // machinery deck (counter-jib)
    r.box([-2.05, -0.75, 0], [0.7, 1.5, 1.15], P.concrete); // counterweight
    r.box([-2.05, -0.2, 0], [0.74, 0.3, 1.19], LIME); // its lime band
    r.box([0.35, 0, 0.95], [0.95, 1.4, 0.7], CRANE); // cab (sits clear of the mast top as it slews)
    r.box([0.84, 0.5, 0.95], [0.06, 0.6, 0.55], P.coolLight, { mat: 'win' });
    r.pyramid([-0.35, 0.4, 0], [0.8, 2.3, 0.9], CRANE); // A-frame
    // the luffing jib, raised steeply so its sweep stays inside the lot
    const a = 1.25, L = 6.3;
    const R0 = [0.4, 0.45, 0];
    const u = [Math.cos(a), Math.sin(a)], v = [Math.sin(a), -Math.cos(a)];
    const at = (s, off, z) => [R0[0] + u[0] * s + v[0] * off, R0[1] + u[1] * s + v[1] * off, z];
    const chords = [[0.22, 0.3], [0.22, -0.3], [-0.24, 0]];
    for (const [off, z] of chords) beam(r, at(0, off, z), at(L, off * 0.4, z * 0.4), 0.12, CRANE);
    const n = 4;
    for (let i = 0; i < n; i++) {
      const s0 = (L * i) / n, s1 = (L * (i + 1)) / n;
      const k0 = 1 - 0.6 * (i / n), k1 = 1 - 0.6 * ((i + 1) / n);
      for (const z of [0.3, -0.3]) beam(r, at(s0, 0.22 * k0, z * k0), at(s1, -0.24 * k1, 0), 0.08, CRANE);
    }
    const tip = at(L, 0, 0);
    r.box([tip[0], tip[1] - 0.15, 0], [0.45, 0.35, 0.4], LIME); // jib head
    r.sphere([tip[0], tip[1] + 0.1, 0], [0.26, 0.26, 0.26], P.red, { mat: 'blink' });
    beam(r, [-0.35, 2.65, 0], [tip[0] - 0.1, tip[1], 0], 0.04, P.charcoal); // luffing rope
    // hoist rope + hook block with a bundle of lime-painted beams
    const HY = -2.6; // hook height (local)
    r.box([tip[0], HY + 0.3, 0], [0.04, tip[1] - 0.3 - HY - 0.3, 0.04], P.charcoal);
    r.box([tip[0], HY, 0], [0.3, 0.32, 0.24], CRANE);
    r.box([tip[0], HY - 0.16, 0], [0.22, 0.16, 1.2], LIME);
  });

  // ---- the slender twisting tower with a feather crown ---------------------------------
  {
    // glass lobby podium (one tall 3 m storey)
    b.box([TX, SL, TZ + 0.2], [5.4, 3.0, 5.2], P.glassTeal, { mat: 'shiny' });
    b.box([TX, SL + 3.0, TZ + 0.2], [5.6, 0.14, 5.4], P.white);
    const W = 3.0, FLOOR = 3.0, N = 3; // 3 m storeys, like the city around it
    const Y0 = SL + 3.14;
    const TW = 0.16; // twist per floor (rad)
    for (let i = 0; i < N; i++) {
      const y0 = Y0 + i * FLOOR;
      b.box([TX, y0, TZ], [W, FLOOR, W], P.glassTeal, { mat: 'shiny', rot: [0, i * TW, 0] });
      b.box([TX, y0 + FLOOR - 0.12, TZ], [W + 0.24, 0.12, W + 0.24], P.white, { rot: [0, i * TW, 0] });
      b.group({ at: [TX, y0, TZ], ry: i * TW }, (g) => {
        for (const s of [-1, 1]) {
          g.box([s * W / 6, 0, W / 2 + 0.03], [0.05, FLOOR - 0.12, 0.05], P.white); // curtain-wall mullions
          g.box([W / 2 + 0.03, 0, s * W / 6], [0.05, FLOOR - 0.12, 0.05], P.white);
        }
      });
    }
    // the crown: flat paddles fanned in one plane that faces the road, the long middle one the
    // quill, the shorter ones its vanes, together leaning right like a single feather
    const top = Y0 + N * FLOOR;
    b.group({ at: [TX, top, TZ], ry: (N - 1) * TW }, (g) => {
      const blades = [
        // [x of base, tilt (rad, - leans right), length, width]
        [-0.75, 0.1, 1.7, 0.6],
        [-0.38, -0.12, 2.15, 0.8],
        [0.0, -0.35, 2.6, 0.95],
        [0.38, -0.58, 2.1, 0.8],
        [0.72, -0.8, 1.6, 0.6],
      ];
      blades.forEach(([x, t, l, w], k) => {
        g.box([x - Math.sin(t) * l / 2, Math.cos(t) * l / 2, (k - 2) * 0.18], [w, l, 0.14], '#b5e000', { rot: [0, 0, t], center: true });
      });
      g.box([0, 0, 0], [W + 0.24, 0.22, W + 0.24], P.white); // roof slab
    });
  }
}
