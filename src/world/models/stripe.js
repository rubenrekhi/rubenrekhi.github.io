// Stripe — incoming internship, 2027 (the future).
// A construction site today: a crisp white hoarding wrapped in a wide blurple stripe, a freshly
// poured slab, a double-stacked site office with an outside stair, a materials yard, and a yellow
// hammerhead tower crane rising through the core of the future building, its jib slowly slewing.
// The building itself is a stepped stack of offset glass volumes slashed by a diagonal band.
import { P } from './palette.js';
import { skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { x: 0, z: -1.8, w: 13.5, d: 8.5, h: 92, tiers: 3, crown: 'prism', skin: '#243047', glass: '#cfe3f5', clad: '#eef1f5', cladMat: 'std', logo: 'stripe' };
export const meta = { footprint: [12, 12], height: 16, title: 'Stripe (2027)' , sign: towerSign(TOWER) };

const BLURPLE = P.stripe;
const NAVY = '#1d2b4f';
const CYAN = '#4fc9f0';
const YEL = '#f2b62e';
const DIRT = '#c7b08b';
const GRAVEL = '#b9ae9c';
const SLAB = '#cdc8bf';
const CONE = '#f07a2a';

/** A bar from p0 to p1 (centre line), t thick (x) and tz deep (defaults to a square section). */
function beam(b, p0, p1, t, color, opts = {}, tz = t) {
  const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  const u = d.map((v) => v / L);
  const rot = [Math.atan2(u[2], u[1]), 0, -Math.asin(u[0])];
  const c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
  return b.box(c, [t, L, tz], color, { ...opts, rot, center: true });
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
  b.box([1.9, G2, 3.9], [3.0, 0.03, 3.7], GRAVEL, { mat: 'road' }); // haul track from the gate

  // ---- hoarding: white panels wrapped in a blurple stripe + a thin cyan pinstripe --------------
  const FH = 1.9, FT = 0.12, F = 5.8;
  const GX0 = 0.4, GX1 = 3.4; // gate opening in the front run
  const run = (x, z, w, d) => {
    const alongX = w > d;
    b.box([x, G, z], [w, FH, d], P.paper);
    b.box([x, G + 0.55, z], alongX ? [w, 0.7, d + 0.08] : [w + 0.08, 0.7, d], BLURPLE);
    b.box([x, G + 1.38, z], alongX ? [w, 0.12, d + 0.08] : [w + 0.08, 0.12, d], CYAN);
  };
  run(0, -F, 2 * F, FT); // back
  run(-F, 0, FT, 2 * F); // left
  run(F, 0, FT, 2 * F); // right
  run((-F + GX0) / 2, F, GX0 + F, FT); // front-left
  run((GX1 + F) / 2, F, F - GX1, FT); // front-right
  // posts at the corners and the gate (navy), amber beacons on the gate posts
  for (const [x, z] of [[-F, -F], [F, -F], [-F, F], [F, F], [GX0, F], [GX1, F]]) {
    b.box([x, G, z], [0.3, FH + 0.2, 0.3], NAVY);
  }
  for (const x of [GX0, GX1]) b.box([x, G + FH + 0.2, F], [0.2, 0.16, 0.2], '#ffb340', { mat: 'blink' });
  // gate leaves swung open into the site
  const leaf = 1.42, ang = 1.22;
  b.box([GX0 + 0.15 + Math.cos(ang) * leaf / 2, G2, F - 0.05 - Math.sin(ang) * leaf / 2], [leaf, 1.7, 0.07], P.steel, { rot: [0, ang, 0] });
  b.box([GX1 - 0.15 - Math.cos(ang) * leaf / 2, G2, F - 0.05 - Math.sin(ang) * leaf / 2], [leaf, 1.7, 0.07], P.steel, { rot: [0, Math.PI - ang, 0] });

  // ---- the poured slab with rebar starters ------------------------------------------------------
  const SL = G2 + 0.45; // slab top
  b.box([-0.2, G2, -1.6], [8.8, 0.45, 7.2], SLAB);
  for (const [x, z] of [[-4.0, 1.2], [3.4, 1.2], [-4.0, -4.6], [3.4, -4.6], [-0.3, 1.2]]) {
    for (const dx of [-0.12, 0.12]) b.box([x + dx, SL, z], [0.05, 0.8, 0.05], '#8a5a3c');
  }

  // ---- site office: two stacked cabins + an outside stair -------------------------------------
  const CX = -3.65, CZ = 4.0, CW = 3.5, CD = 2.2, CH = 2.4;
  const C0 = G2 + 0.2;
  for (const x of [CX - 1.3, CX + 1.3]) b.box([x, G2, CZ], [0.3, 0.2, CD + 0.1], P.woodDark); // sleepers
  for (let k = 0; k < 2; k++) {
    const y = C0 + k * (CH + 0.12);
    b.box([CX, y, CZ], [CW, CH, CD], P.paper);
    b.box([CX, y + CH, CZ], [CW + 0.1, 0.12, CD + 0.1], P.slate); // roof cap
    b.box([CX, y, CZ], [CW + 0.08, 0.22, CD + 0.08], k ? BLURPLE : NAVY); // skirt
  }
  b.windows({ at: [CX - 0.8, C0 + 1.0, CZ + CD / 2], face: '+z', cols: 2, rows: 1, w: 0.9, h: 0.8, gapX: 0.35, color: P.warmLight });
  b.box([CX + 1.15, C0 + 0.22, CZ + CD / 2 + 0.03], [0.8, 1.9, 0.08], BLURPLE); // door
  b.windows({ at: [CX, C0 + CH + 0.12 + 1.0, CZ + CD / 2], face: '+z', cols: 3, rows: 1, w: 0.8, h: 0.8, gapX: 0.3, color: P.warmLight });
  b.windows({ at: [CX + CW / 2, C0 + 1.0, CZ - 0.4], face: '+x', cols: 1, rows: 1, w: 0.9, h: 0.8, color: P.warmLight });
  b.box([CX + CW / 2 + 0.03, C0 + CH + 0.34, CZ - 0.55], [0.08, 1.9, 0.8], BLURPLE); // upper door
  // stair up the side
  const SX = CX + CW / 2 + 0.45;
  const LY = C0 + CH + 0.12; // landing level = upper floor
  const S0 = [G2 + 0.1, CZ + 1.35], S1 = [LY - 0.05, CZ - 0.2]; // stringer foot / head (y, z)
  const sAt = (t) => [S0[0] + (S1[0] - S0[0]) * t, S0[1] + (S1[1] - S0[1]) * t];
  for (const dx of [-0.34, 0.34]) beam(b, [SX + dx, S0[0], S0[1]], [SX + dx, S1[0], S1[1]], 0.07, P.steel, {}, 0.26); // stringers
  for (let i = 1; i <= 5; i++) { const [y, z] = sAt(i / 6); b.box([SX, y, z], [0.75, 0.05, 0.28], P.steel, { center: true }); } // treads
  b.box([SX, G2, CZ + 1.35], [0.8, 0.12, 0.3], P.steel); // bottom tread (hides the stringer feet)
  b.box([SX, LY - 0.15, CZ - 0.6], [0.8, 0.15, 1.0], P.steel); // landing
  b.box([SX + 0.35, G2, CZ - 0.95], [0.08, LY - 0.15 - G2, 0.08], P.steel); // landing post
  const R0 = [G2 + 1.0, CZ + 1.35], R1 = [LY + 0.85, CZ - 0.2]; // handrail (y, z)
  beam(b, [SX + 0.38, R0[0], R0[1]], [SX + 0.38, R1[0], R1[1]], 0.05, YEL);
  { const t = 0.04, ry = R0[0] + (R1[0] - R0[0]) * t, [sy, sz] = sAt(t); b.box([SX + 0.38, sy, sz], [0.05, ry - sy, 0.05], YEL); } // rail posts
  b.box([SX + 0.38, LY, CZ - 0.15], [0.05, R1[0] - LY - 0.04, 0.05], YEL);
  // site floodlight on a pole behind the office, aimed into the site
  b.cyl([-5.2, G2, 1.2], [0.16, 4.6, 0.16], P.steel, { seg: 6 });
  b.group({ at: [-5.2, G2 + 4.6, 1.2], ry: Math.PI / 4 }, (g) => {
    g.box([0, -0.25, 0.15], [0.75, 0.5, 0.3], P.charcoal, { rot: [0.5, 0, 0], center: true });
    g.box([0, -0.33, 0.32], [0.6, 0.36, 0.06], P.warmLight, { mat: 'lit', rot: [0.5, 0, 0], center: true });
  });
  // a rack of glazing panels waiting on the slab (the glass volumes to come)
  b.roof([2.2, SL, 0.7], [1.6, 1.4, 0.5], P.steel);
  for (const s of [-1, 1]) {
    b.box([2.2, SL + 0.62, 0.7 + s * 0.2], [1.5, 1.2, 0.06], '#a9cfe0', { mat: 'shiny', rot: [-s * 0.18, 0, 0], center: true });
  }

  // ---- materials yard (front right) -------------------------------------------------------------
  for (const x of [3.0, 4.9]) b.box([x, G2, 3.3], [0.25, 0.18, 1.5], P.wood); // bearers
  for (let i = 0; i < 3; i++) b.box([3.95, G2 + 0.18, 2.85 + i * 0.45], [2.8, 0.22, 0.3], '#b5523b'); // steel beams
  for (let i = 0; i < 2; i++) b.box([3.95, G2 + 0.4, 3.07 + i * 0.45], [2.8, 0.22, 0.3], '#b5523b');
  b.box([4.6, G2, 4.75], [1.1, 0.14, 1.1], P.wood); // pallet of blocks
  b.box([4.6, G2 + 0.14, 4.75], [1.0, 0.75, 1.0], P.stone);
  // porta-loo by the slab
  b.box([5.05, G2, 0.6], [0.95, 2.15, 0.95], '#3f86d6');
  b.box([5.05, G2 + 2.15, 0.6], [1.05, 0.14, 1.05], P.paper);
  b.box([4.55, G2 + 0.15, 0.6], [0.06, 1.8, 0.7], '#2f6db5'); // door, facing the site
  // cones at the gate
  for (const [x, z] of [[0.9, 3.6], [2.3, 4.3], [1.9, 2.5]]) {
    b.cone([x, G2 + 0.03, z], [0.34, 0.55, 0.34], CONE, { seg: 8 });
  }

  // ---- tower crane: lattice mast through the core of the future building -----------------------
  const MX = 0.0, MZ = -1.0;
  const MB = SL + 0.35, MT = 12.6;
  b.box([MX, SL, MZ], [2.0, 0.35, 2.0], P.concrete); // mast footing
  mast(b, MX, MZ, MB, MT, 0.6, 7, YEL);
  b.box([MX, MT - 0.2, MZ], [1.5, 0.2, 1.5], YEL); // top collar

  b.rig({ pivot: [MX, MT, MZ], spin: 'y', speed: 0.15, ry: -0.5 }, (r) => {
    r.box([0, 0, 0], [1.5, 0.45, 1.5], YEL); // slewing unit
    r.box([0.5, 0, 1.05], [1.0, 1.4, 0.7], P.paper); // operator cab (clear of the mast top as it slews)
    r.box([1.02, 0.55, 1.05], [0.06, 0.6, 0.55], P.coolLight, { mat: 'win' });
    r.pyramid([0, 0.45, 0], [0.95, 2.6, 0.95], YEL); // cathead
    r.sphere([0, 2.94, 0], [0.26, 0.26, 0.26], P.red, { mat: 'blink' });
    // jib: triangular lattice
    const J0 = 0.75, J1 = 4.92, JB = 0.55, JT = 1.2, JW = 0.32; // tip sweep stays within the lot (pivot z -1, edge z -6)
    for (const z of [-JW, JW]) r.box([(J0 + J1) / 2, JB - 0.07, z], [J1 - J0, 0.14, 0.14], YEL);
    r.box([(J0 + J1 - 0.3) / 2, JT - 0.07, 0], [J1 - 0.3 - J0, 0.14, 0.14], YEL);
    const n = 4;
    for (let i = 0; i < n; i++) {
      const xa = J0 + ((J1 - 0.3 - J0) * i) / n;
      const xb = J0 + ((J1 - 0.3 - J0) * (i + 1)) / n;
      for (const z of [-JW, JW]) beam(r, [xa, JB, z], [xb, JT, 0], 0.09, YEL);
    }
    beam(r, [J1 - 0.3, JT, 0], [J1, JB, 0], 0.08, YEL); // tip
    r.box([2.1, JB - 0.25, 0], [1.0, 0.2, 0.62], P.warmLight, { mat: 'lit' }); // work-light bar slung under the jib
    r.sphere([J1 - 0.05, JB + 0.02, 0], [0.24, 0.24, 0.24], P.red, { mat: 'blink' }); // obstruction lights at the tips
    // counter-jib + counterweights + winch
    r.box([-1.95, JB - 0.12, 0], [2.6, 0.22, 0.8], YEL);
    r.box([-2.85, JB - 1.1, 0], [0.7, 1.4, 0.95], P.concrete);
    r.sphere([-3.25, JB - 0.12, 0], [0.24, 0.24, 0.24], P.red, { mat: 'blink' });
    r.box([-1.75, JB + 0.1, 0], [1.6, 0.5, 0.86], BLURPLE); // banner wrapped on the rail
    // pendant ties from the cathead
    beam(r, [0, 2.9, 0], [3.3, JT, 0], 0.04, P.charcoal);
    beam(r, [0, 2.9, 0], [-2.85, JB + 0.1, 0], 0.04, P.charcoal);
    // trolley, hoist rope, hook block
    const TX = 3.8;
    r.box([TX, JB - 0.2, 0], [0.55, 0.14, 0.8], P.charcoal);
    r.box([TX, JB - 1.4, 0], [0.04, 1.2, 0.04], P.charcoal);
    r.box([TX, JB - 1.75, 0], [0.34, 0.36, 0.26], YEL);
    r.cone([TX, JB - 1.86, 0], [0.18, 0.22, 0.18], P.charcoal, { rot: [Math.PI, 0, 0], center: true });
  });

  // ---- the stepped glass tower --------------------------------------------------------
  // Three offset glass volumes stepping to the right as they rise (the top one cantilevers out
  // past the one below); they share a front plane slashed by one bold diagonal band + pinstripe.
  {
    const FZ = 1.7; // shared front plane
    const vols = [
      // [x0, x1, z0, z1, y0, h, bays on: front (+z), right (+x), left (-x), back (-z)]
      [-4.4, 3.0, -4.9, FZ, SL, 3.6, 4, 4, 3, 3],
      [-3.0, 3.9, -4.3, FZ, SL + 3.6, 3.4, 5, 4, 3, 0],
      [-1.5, 4.3, -3.6, FZ, SL + 7.0, 3.0, 4, 4, 0, 0],
    ];
    for (const [x0, x1, z0, z1, y0, h, nf, ns, nl, nb] of vols) {
      const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      b.box([cx, y0, cz], [w, h, d], P.glassBlue, { mat: 'shiny' });
      b.box([cx, y0 + h - 0.14, cz], [w + 0.08, 0.14, d + 0.08], P.white); // slab edge
      for (let i = 1; i < nf; i++) b.box([x0 + (w * i) / nf, y0, z1 + 0.03], [0.05, h - 0.14, 0.05], P.white);
      for (let i = 1; i < ns; i++) b.box([x1 + 0.03, y0, z0 + (d * i) / ns], [0.05, h - 0.14, 0.05], P.white);
      for (let i = 1; i < nl; i++) b.box([x0 - 0.03, y0, z0 + (d * i) / nl], [0.05, h - 0.14, 0.05], P.white);
      for (let i = 1; i < nb; i++) b.box([x0 + (w * i) / nb, y0, z0 - 0.03], [0.05, h - 0.14, 0.05], P.white);
    }
    // the bold diagonal band slashing corner to corner across all three volumes: one 1.5 m wide,
    // 0.6 m deep band proud of the glass, with nested inner bands narrowing to a core pinstripe so
    // the slash reads brighter than the glass around it. A return
    // wraps round the +x corner of the top volume so the slash still reads from the side.
    const BZ0 = FZ + 0.07, BD = 0.6; // back face + depth of the band, clear of mullions / slab edges
    const B0 = [-4.4, SL + 0.6], B1 = [4.3, SL + 9.4];
    {
      const L = Math.hypot(B1[0] - B0[0], B1[1] - B0[1]);
      const a = Math.atan2(B1[1] - B0[1], B1[0] - B0[0]);
      const c = [(B0[0] + B1[0]) / 2, (B0[1] + B1[1]) / 2];
      for (const [dl, t, d] of [[0, 1.5, BD], [0.2, 1.1, BD - 0.1], [0.4, 0.7, BD - 0.2], [0.6, 0.3, BD - 0.3]]) {
        b.box([c[0], c[1], BZ0 + BD / 2], [L - dl, t, d], P.stripe, { rot: [0, 0, a], center: true });
      }
    }
    { const zf = BZ0 + BD, zb = FZ - 1.8; b.box([4.3 + 0.07 + BD / 2, SL + 8.35, (zf + zb) / 2], [BD, 1.5, zf - zb], P.stripe); } // return on the +x face
    // roof parapet on the top volume
    b.box([1.4, SL + 10.0, -0.95], [5.9, 0.3, 5.4], P.white);
  }
}
