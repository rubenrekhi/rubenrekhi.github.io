// Squirll Digital — intern Jan–Jun 2025, Toronto: a receipt-management app with an AI
// receipt-parsing pipeline. A small modern two-storey office (white base, warm wood upper floor)
// with a receipt printer on the roof feeding out a GIANT paper receipt that curls up, over and
// drapes down the facade with a torn zig-zag end. Out front: a cute squirrel statue holding an
// acorn on a pedestal.
import { P } from './palette.js';

export const meta = { footprint: [10, 10], height: 10, title: 'Squirll Digital' };

const FUR = '#b3592e';
const FUR_D = '#86401f';
const FUR_L = '#c86d3a';
const OAK = '#c9a173';
const ACORN = '#c9934a';

// thin flat strip between two points in the (y, z) plane, `w` wide along x
function strip(b, x, w, a, c, t, color, ext = 0, mat = 'std') {
  const dy = c[0] - a[0];
  const dz = c[1] - a[1];
  const L = Math.hypot(dy, dz);
  const th = Math.atan2(dz, dy);
  b.box([x, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2], [w, L + ext, t], color, { center: true, rot: [th, 0, 0], mat });
  return { th, L };
}

export function build(b) {
  // ---- plinth + plaza ----------------------------------------------------------------------
  b.box([0, 0, 0], [10, 0.2, 10], P.stone);
  b.box([0, 0.2, 3.25], [9.7, 0.05, 3.3], P.cream, { mat: 'road' }); // z 1.6..4.9

  // ---- the office ----------------------------------------------------------------------------
  // ground floor: white, z -4.4..0.6
  const GZ = -1.9, GD = 5.0, GW = 6.8;
  const gFront = GZ + GD / 2; // 0.6
  b.box([0, 0.2, GZ], [GW, 3.2, GD], P.white);
  // upper floor: warm wood, cantilevered 0.7 m over the entrance, y 3.4..6.4
  const UZ = -1.55, UD = 5.7, UW = 7.2;
  const uFront = UZ + UD / 2; // 1.3
  b.box([0, 3.4, UZ], [UW, 3.0, UD], OAK);
  // white roof slab / parapet cap, y 6.4..6.7
  b.box([0, 6.4, UZ], [UW + 0.2, 0.3, UD + 0.2], P.paper);
  const capFront = UZ + (UD + 0.2) / 2; // 1.4
  // thin white floor line where the wood box meets the white base
  b.box([0, 3.3, UZ], [UW + 0.06, 0.14, UD + 0.06], P.paper);

  // ground floor glazing + door (under the cantilever)
  b.windows({ at: [-1.15, 0.5, gFront], face: '+z', cols: 3, rows: 1, w: 1.35, h: 2.45, gapX: 0.18, color: P.warmLight });
  b.box([2.15, 0.25, gFront + 0.03], [1.3, 2.75, 0.1], P.woodDark); // door frame
  b.box([2.15, 0.3, gFront + 0.06], [1.0, 2.55, 0.1], P.warmLight, { mat: 'win' });
  // wood fin columns at the front corners carrying the cantilever
  for (const x of [-3.25, 3.25]) b.box([x, 0.2, uFront - 0.35], [0.3, 3.1, 0.3], P.woodDark);

  // upper floor windows (front: left pair + a narrow one right of the receipt)
  b.windows({ at: [-1.95, 4.15, uFront], face: '+z', cols: 2, rows: 1, w: 1.1, h: 1.65, gapX: 0.45, color: P.warmLight });
  b.windows({ at: [3.0, 4.15, uFront], face: '+z', cols: 1, rows: 1, w: 0.7, h: 1.65, color: P.warmLight });
  // white window surrounds on the wood (sit just proud of the wall, behind the panes)
  b.box([-1.95, 4.0, uFront + 0.02], [2.95, 0.12, 0.08], P.paper);
  b.box([3.0, 4.0, uFront + 0.02], [0.95, 0.12, 0.08], P.paper);
  // sides
  b.windows({ at: [UW / 2, 4.15, UZ], face: '+x', cols: 3, rows: 1, w: 1.0, h: 1.65, gapX: 0.65, color: P.warmLight });
  b.windows({ at: [-UW / 2, 4.15, UZ], face: '-x', cols: 3, rows: 1, w: 1.0, h: 1.65, gapX: 0.65, color: P.warmLight });
  b.windows({ at: [GW / 2, 0.75, GZ - 0.3], face: '+x', cols: 2, rows: 1, w: 1.3, h: 2.0, gapX: 0.7, color: P.warmLight });
  b.windows({ at: [-GW / 2, 0.75, GZ - 0.3], face: '-x', cols: 2, rows: 1, w: 1.3, h: 2.0, gapX: 0.7, color: P.warmLight });
  b.windows({ at: [0, 4.15, UZ - UD / 2], face: '-z', cols: 4, rows: 1, w: 1.0, h: 1.65, gapX: 0.6, color: P.warmLight });
  b.windows({ at: [-1.0, 0.75, GZ - GD / 2], face: '-z', cols: 2, rows: 1, w: 1.2, h: 2.0, gapX: 0.8, color: P.warmLight });
  // back door (wood) where the third window was
  b.box([2.0, 0.2, GZ - GD / 2 - 0.03], [1.0, 2.3, 0.1], P.woodDark);
  b.box([2.0, 0.25, GZ - GD / 2 - 0.06], [0.7, 1.9, 0.1], P.warmLight, { mat: 'win' });

  // ---- roof: receipt printer + the giant receipt ---------------------------------------------
  const RX = 1.2, RW = 2.4, T = 0.08; // receipt centre x, width, paper thickness
  const roofTop = 6.7;
  // printer housing (slate), a lighter lid and a dark paper slot
  b.box([RX, roofTop, -2.3], [3.0, 0.62, 1.7], P.slate);
  b.box([RX, roofTop + 0.62, -2.05], [3.0, 0.14, 1.2], P.concrete); // lid
  b.box([RX, roofTop + 0.6, -2.82], [2.6, 0.1, 0.26], '#ffe2a8', { mat: 'lit' }); // lit paper slot (just proud of the top)
  b.box([RX + 1.15, roofTop + 0.25, -2.3 + 0.86], [0.18, 0.18, 0.06], '#7ee08a', { mat: 'blink' }); // status LED
  // rooftop AC unit at the back-left (slate box + a fan grille)
  b.box([-2.3, roofTop, -3.7], [1.5, 0.7, 0.9], P.slate);
  b.cyl([-2.3, roofTop + 0.7, -3.7], [0.62, 0.05, 0.62], P.concrete, { seg: 12 });
  // little rooftop planters on the left
  b.box([-2.3, roofTop, -2.6], [2.2, 0.45, 0.9], P.woodDark);
  b.sphere([-2.85, roofTop + 0.35, -2.6], [0.9, 0.7, 0.8], P.leaf, { mat: 'leaf' });
  b.sphere([-1.85, roofTop + 0.35, -2.6], [0.8, 0.6, 0.75], P.leafDark, { mat: 'leaf' });

  // centreline of the paper (y, z): up out of the slot, an arc over, down to the front edge
  const z0 = -2.82;
  const yUp = 8.3;
  const R = 1.45;
  const C = [yUp, z0 + R]; // arc centre (y, z)
  const E = [roofTop + T / 2 + 0.02, capFront + T / 2 + 0.03]; // drape point over the parapet edge
  // tangent point from E to the circle on the upper-front side
  const ex = E[1] - C[1], ey = E[0] - C[0];
  const d = Math.hypot(ex, ey);
  const alpha = Math.atan2(ey, ex);
  const beta = Math.acos(R / d);
  const tAng = alpha + beta; // angle in (z, y) plane measured from +z
  const phiEnd = Math.PI - tAng; // our arc param: z = Cz - R cos(phi), y = Cy + R sin(phi)
  const pts = [[roofTop + 0.3, z0], [yUp, z0]];
  const N = 5;
  for (let i = 1; i <= N; i++) {
    const phi = (phiEnd * i) / N;
    pts.push([C[0] + R * Math.sin(phi), C[1] - R * Math.cos(phi)]);
  }
  pts.push(E);
  const yEnd = 4.35;
  pts.push([yEnd, E[1]]);
  const segs = [];
  // the vertical hanging panel glows warm at night like a backlit receipt (no shading lost by day)
  const PAPER_LIT = '#f1e9d8';
  for (let i = 0; i < pts.length - 1; i++) {
    const hang = i === pts.length - 2;
    segs.push(strip(b, RX, RW, pts[i], pts[i + 1], T, hang ? PAPER_LIT : P.paper, i === 0 ? 0 : T, hang ? 'lit' : 'std'));
  }

  // print lines on the slanted run (it faces up-front, very visible)
  const sa = pts[pts.length - 3], sb = pts[pts.length - 2];
  const sth = segs[segs.length - 2].th;
  const oY = Math.sin(sth), oZ = -Math.cos(sth); // outward (up-front) normal of the slanted run
  for (const f of [0.3, 0.55, 0.8]) {
    const cy = sa[0] + (sb[0] - sa[0]) * f + oY * (T / 2 + 0.015);
    const cz = sa[1] + (sb[1] - sa[1]) * f + oZ * (T / 2 + 0.015);
    b.box([RX - 0.25, cy, cz], [1.3, 0.1, 0.03], P.warmGray, { center: true, rot: [sth, 0, 0] });
    b.box([RX + 0.72, cy, cz], [0.38, 0.1, 0.03], P.warmGray, { center: true, rot: [sth, 0, 0] });
  }
  // print lines on the hanging part (faces +z)
  const fz = E[1] + T / 2 + 0.015;
  const rows = [6.25, 5.9, 5.55, 5.2];
  rows.forEach((y, i) => {
    b.box([RX - 0.3 + (i % 2) * 0.1, y, fz], [1.2 - (i % 2) * 0.2, 0.1, 0.03], P.warmGray, { center: true });
    b.box([RX + 0.72, y, fz], [0.38, 0.1, 0.03], P.warmGray, { center: true });
  });
  b.box([RX, 4.92, fz], [1.9, 0.05, 0.03], P.warmGray, { center: true }); // rule
  b.box([RX - 0.45, 4.72, fz], [0.9, 0.16, 0.03], P.slate, { center: true }); // TOTAL
  b.box([RX + 0.68, 4.72, fz], [0.5, 0.16, 0.03], P.slate, { center: true });
  // torn zig-zag end: diamonds whose lower halves poke out under the paper
  const teeth = 5;
  const sp = RW / teeth;
  const s = sp / Math.SQRT2;
  for (let i = 0; i < teeth; i++) {
    b.box([RX - RW / 2 + sp / 2 + i * sp, yEnd, E[1]], [s, s, T - 0.01], PAPER_LIT, { mat: 'lit', center: true, rot: [0, 0, Math.PI / 4] });
  }

  // ---- plaza: squirrel statue -----------------------------------------------------------------
  const SX = -2.9, SZ = 3.7;
  b.box([SX, 0.25, SZ], [1.8, 0.75, 1.8], P.stone);
  b.box([SX, 1.0, SZ], [2.0, 0.14, 2.0], P.paper);
  b.box([SX, 0.45, SZ + 0.9], [0.9, 0.35, 0.06], P.gold, { mat: 'shiny' }); // brass plaque
  b.box([SX, 0.95, SZ + 0.97], [1.6, 0.05, 0.14], '#ffe2a8', { mat: 'lit' }); // warm strip under the cap lip (peeks 0.04 past it)
  b.group({ at: [SX, 1.14, SZ + 0.05], ry: -0.38 }, (b) => {
    const k = 1.2; // statue scale
    const sp = (x, y, z, w, h, d, c) => b.sphere([x * k, y * k, z * k], [w * k, h * k, d * k], c);
    // big bushy tail: a dense chain of fluffy balls along a smooth curve that sweeps up behind
    // the back and curls forward over the head (Catmull-Rom through a few control points)
    const ctl = [[0.35, -0.5], [0.4, -0.62], [1.2, -1.12], [2.1, -1.18], [2.85, -0.78], [3.15, -0.18], [2.95, 0.28], [2.8, 0.05], [2.72, -0.05]];
    const cr = (p0, p1, p2, p3, t) => {
      const t2 = t * t, t3 = t2 * t;
      return [0, 1].map((i) => 0.5 * (2 * p1[i] + (-p0[i] + p2[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3));
    };
    const NT = 13;
    for (let j = 0; j < NT; j++) {
      const u = (j / (NT - 1)) * (ctl.length - 3);
      const i = Math.min(ctl.length - 4, Math.floor(u));
      const [y, z] = cr(ctl[i], ctl[i + 1], ctl[i + 2], ctl[i + 3], u - i);
      const f = j / (NT - 1);
      const w = 0.78 + 0.42 * Math.sin(Math.min(1, f * 1.6) * Math.PI * 0.5) - 0.62 * Math.max(0, f - 0.6) / 0.4 * 0.9;
      const x = 0.55 * k * Math.sin(f * Math.PI * 0.85); // S-curve bulges to the side so it sits beside the head
      b.sphere([x, y * k, z * k], [w * 1.1 * k, w * k, w * k], j === NT - 1 ? P.cream : FUR_L, { center: true });
    }
    // haunches + feet
    sp(0, 0, 0, 1.15, 0.85, 1.05, FUR);
    sp(-0.28, 0, 0.42, 0.34, 0.2, 0.5, FUR_D);
    sp(0.28, 0, 0.42, 0.34, 0.2, 0.5, FUR_D);
    // body + belly
    sp(0, 0.42, 0.02, 0.92, 1.25, 0.82, FUR);
    sp(0, 0.55, 0.26, 0.6, 0.92, 0.42, P.cream);
    // head
    const hy = 1.5, hz = 0.1;
    sp(0, hy, hz, 0.82, 0.74, 0.76, FUR);
    sp(0, hy + 0.12, hz + 0.33, 0.42, 0.3, 0.34, P.cream); // muzzle
    sp(0, hy + 0.3, hz + 0.49, 0.11, 0.09, 0.08, P.ink); // nose
    sp(-0.19, hy + 0.42, hz + 0.31, 0.12, 0.15, 0.08, P.ink); // eyes
    sp(0.19, hy + 0.42, hz + 0.31, 0.12, 0.15, 0.08, P.ink);
    b.cone([-0.25 * k, (hy + 0.6) * k, (hz - 0.02) * k], [0.2 * k, 0.36 * k, 0.15 * k], FUR_D, { rot: [0, 0, 0.25] });
    b.cone([0.25 * k, (hy + 0.6) * k, (hz - 0.02) * k], [0.2 * k, 0.36 * k, 0.15 * k], FUR_D, { rot: [0, 0, -0.25] });
    // paws holding the acorn
    sp(0, 0.82, 0.48, 0.32, 0.38, 0.32, ACORN);
    b.dome([0, 1.14 * k, 0.48 * k], [0.38 * k, 0.16 * k, 0.38 * k], P.woodDark);
    b.cyl([0, 1.28 * k, 0.48 * k], [0.05 * k, 0.1 * k, 0.05 * k], P.woodDark, { seg: 6 });
    sp(-0.2, 0.88, 0.42, 0.2, 0.3, 0.22, FUR_D);
    sp(0.2, 0.88, 0.42, 0.2, 0.3, 0.22, FUR_D);
  });

  // ---- plaza: bench, planter tree, bike rack ----------------------------------------------------
  b.box([1.4, 0.25, 4.25], [2.2, 0.42, 0.55], P.wood); // bench faces the street
  b.box([1.4, 0.67, 4.0], [2.2, 0.45, 0.1], P.wood);
  b.box([4.1, 0.25, 3.3], [1.2, 0.6, 1.2], P.paper);
  b.cyl([4.1, 0.85, 3.3], [0.18, 1.0, 0.18], P.trunk, { seg: 6 });
  b.sphere([4.1, 1.5, 3.3], [1.6, 1.6, 1.6], P.leaf, { mat: 'leaf' });
  // street lamp
  b.box([4.25, 0.25, 4.55], [0.4, 0.15, 0.4], P.charcoal);
  b.cyl([4.25, 0.4, 4.55], [0.12, 2.9, 0.12], P.charcoal, { seg: 8 });
  b.sphere([4.25, 3.25, 4.55], [0.42, 0.42, 0.42], '#ffe2a8', { mat: 'lit' });
  b.cone([4.25, 3.6, 4.55], [0.5, 0.25, 0.5], P.charcoal, { seg: 8 });
  // path to the door
  b.box([2.15, 0.2, 1.1], [1.4, 0.07, 1.0], P.concrete, { mat: 'road' });
}
