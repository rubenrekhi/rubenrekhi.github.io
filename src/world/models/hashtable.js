// Generic Hashtable module in C (2023) — a literal pun: a long wooden TABLE carrying a row of
// eight metal BUCKETS. Most buckets hold a coloured value or two, one is empty, and one bucket
// has a collision: a little linked list of nodes spills out over the rim, across the table and
// down to the floor (separate chaining). Key tags on posts stand in front of each bucket, a
// crate of keys waits to be inserted, two stools sit behind and a string of bulbs hangs above.
import { P } from './palette.js';

export const meta = { footprint: [7, 6], height: 4, title: 'Generic Hashtable in C' };

export function build(b) {
  const PI = Math.PI;
  const steel = '#b9c1cb'; // galvanised pail
  const steelLight = '#cfd5dc';
  const steelDark = '#6f7987';
  const pink = '#e98fb0';
  const vals = [P.red, P.gold, P.water, P.leaf, P.terracotta, P.copper, P.stripe, pink];

  // ---- plinth + floor -----------------------------------------------------------------------
  b.box([0, 0, 0], [6.9, 0.2, 5.9], P.stone);
  b.box([0, 0.2, 0], [6.6, 0.05, 5.6], P.cream, { mat: 'road' });
  b.box([0, 0.25, -0.5], [6.0, 0.04, 2.9], '#c9a46a'); // woven rug under the table
  b.box([0, 0.29, -0.5], [5.6, 0.03, 2.5], '#d9b97f');

  // ---- the table ----------------------------------------------------------------------------
  const TZ = -0.45; // table centre (z)
  const TOP = 1.7; // table top surface (y)
  const TD = 1.9; // table depth
  b.box([0, TOP - 0.2, TZ], [6.7, 0.2, TD], P.wood);
  b.box([0, TOP - 0.46, TZ], [6.2, 0.26, TD - 0.36], P.woodDark); // apron
  for (const x of [-3.05, 3.05]) {
    for (const z of [TZ - 0.7, TZ + 0.7]) b.box([x, 0.25, z], [0.24, TOP - 0.45, 0.24], P.woodDark);
  }
  b.box([0, 0.62, TZ], [6.0, 0.1, 1.5], P.wood); // low shelf
  // spare parts on the shelf: a crate and two spare buckets
  b.box([-2.0, 0.72, TZ], [1.0, 0.45, 0.8], P.cream);
  b.cyl([1.8, 0.72, TZ], [0.56, 0.42, 0.56], steel, { seg: 12, mat: 'shiny' });
  b.cyl([2.45, 0.72, TZ], [0.56, 0.42, 0.56], steel, { seg: 12, mat: 'shiny' });

  // ---- the eight buckets --------------------------------------------------------------------
  const BZ = TZ - 0.3; // bucket row (a little behind the tags)
  const BH = 0.74; // bucket height
  const BD = 0.7; // bucket diameter
  const xs = [];
  for (let i = 0; i < 8; i++) xs.push(-2.87 + i * 0.82);
  for (const x of xs) {
    b.cyl([x, TOP, BZ], [BD, BH, BD], steel, { seg: 12, mat: 'shiny' });
    b.cyl([x, TOP + 0.2, BZ], [BD + 0.06, 0.08, BD + 0.06], steelDark, { seg: 12 }); // hoop
    // the bucket mouth: dark by day, glowing from inside at night like a lantern
    b.cyl([x, TOP + BH - 0.05, BZ], [BD - 0.12, 0.08, BD - 0.12], P.warmLight, { seg: 12, mat: 'win' });
    b.torus([x, TOP + BH, BZ], [BD + 0.08, BD + 0.08, 0.08], steelLight, { rot: [PI / 2, 0, 0], center: true }); // rim
    // handle, folded back
    const a = -0.6;
    const h = 0.46;
    b.arch([x, TOP + BH + (h / 2) * Math.cos(a), BZ + (h / 2) * Math.sin(a)], [BD + 0.06, h, 0.06], steelDark, {
      rot: [a, 0, 0],
      center: true,
    });
  }
  const IN = TOP + BH + 0.03; // floor of the visible bucket interior

  // values (balls and cubes); bucket 3 is empty, bucket 5 has the collision chain
  const ball = (x, z, d, c) => b.sphere([x, IN - d * 0.3, z], [d, d, d], c, { detail: 1 });
  const cube = (x, z, s, c, ry) => b.box([x, IN - s * 0.25, z], [s, s, s], c, { rot: [0.25, ry, 0.15] });
  ball(xs[0], BZ, 0.44, vals[0]);
  cube(xs[1] - 0.08, BZ + 0.03, 0.34, vals[1], 0.4);
  ball(xs[1] + 0.12, BZ - 0.08, 0.3, vals[2]);
  ball(xs[2], BZ, 0.46, vals[3]);
  cube(xs[4], BZ, 0.38, vals[4], 0.9);
  ball(xs[6] - 0.09, BZ, 0.36, vals[6]);
  ball(xs[6] + 0.12, BZ + 0.06, 0.28, vals[1]);
  cube(xs[7], BZ, 0.36, vals[7], 0.2);

  // bucket 5: a collision -> separate chaining. A linked list spills over the bucket's front rim,
  // across the table, drops over the edge and runs out across the floor toward the road.
  // The pointer links glow (screen blue) so the list still reads at night.
  const cx = xs[5];
  const LW = 0.1; // link thickness
  const lnk = (pos, size, opts = {}) => b.box(pos, size, P.screen, { mat: 'lit', ...opts });
  b.box([cx, IN, BZ], [0.36, 0.36, 0.36], vals[5], { rot: [0.25, 0.3, 0.1] }); // head, in the bucket
  // out of the bucket, over the rim and down its side to the next node
  lnk([cx + 0.04, TOP + BH + 0.04, BZ + 0.3], [LW, LW, 0.28]);
  lnk([cx + 0.04, TOP + 0.28, BZ + 0.42], [LW, BH - 0.14, LW]);
  b.box([cx + 0.06, TOP, BZ + 0.62], [0.34, 0.3, 0.34], vals[0], { rot: [0, 0.2, 0] }); // node 2, on the table
  const ex = cx + 0.16; // where the list runs over the edge
  const FZ = TZ + TD / 2; // table front
  lnk([ex, TOP, FZ - 0.2], [LW, LW, 0.44]); // across the table to the edge
  lnk([ex, 0.25, FZ + 0.05], [LW, TOP - 0.25 + LW, LW]); // over the edge, straight down to the floor
  // node 3 and node 4 out on the open floor, joined by links lying on the floor
  const N3 = [1.4, 1.3];
  const N4 = [2.1, 2.25];
  const floorLink = (a, b2, ra, rb) => {
    const dx = b2[0] - a[0];
    const dz = b2[1] - a[1];
    const L = Math.hypot(dx, dz);
    const ux = dx / L;
    const uz = dz / L;
    const len = L - ra - rb + 0.04;
    const mx = a[0] + ux * (ra + len / 2 - 0.02);
    const mz = a[1] + uz * (ra + len / 2 - 0.02);
    lnk([mx, 0.25 + LW / 2, mz], [LW, LW, len], { rot: [0, Math.atan2(dx, dz), 0], center: true });
  };
  floorLink([ex, FZ + 0.05], N3, 0.03, 0.16);
  b.box([N3[0], 0.25, N3[1]], [0.34, 0.32, 0.34], vals[3], { rot: [0, 0.2, 0] }); // node 3
  floorLink(N3, N4, 0.16, 0.16);
  b.box([N4[0], 0.25, N4[1]], [0.34, 0.32, 0.34], vals[2], { rot: [0, -0.3, 0] }); // node 4, the tail

  // ---- key tags in front of each bucket -----------------------------------------------------
  const TAGZ = TZ + 0.62;
  xs.forEach((x, i) => {
    if (i === 5) return; // the chain lies here
    b.box([x, TOP, TAGZ], [0.06, 0.24, 0.06], P.woodDark);
    b.box([x, TOP + 0.22, TAGZ], [0.42, 0.3, 0.06], P.paper);
    // a "digit": a chunky mark that changes with the index (no text)
    const mh = 0.08 + (i % 4) * 0.04;
    b.box([x - 0.06 + (i % 2) * 0.12, TOP + 0.37 - mh / 2, TAGZ + 0.05], [0.08, mh, 0.03], P.charcoal);
  });

  // ---- a crate of keys waiting to be inserted -----------------------------------------------
  b.group({ at: [-2.1, 0.25, 1.75], ry: 0.25 }, (g) => {
    g.box([0, 0, 0], [1.2, 0.55, 0.85], P.wood);
    g.box([0, 0.05, 0], [1.26, 0.12, 0.91], P.woodDark);
    g.box([0, 0.38, 0], [1.26, 0.1, 0.91], P.woodDark);
    g.sphere([-0.3, 0.38, -0.1], [0.42, 0.42, 0.42], P.gold);
    g.sphere([0.12, 0.4, 0.12], [0.4, 0.4, 0.4], P.stripe);
    g.sphere([0.32, 0.36, -0.14], [0.38, 0.38, 0.38], P.red);
  });
  b.sphere([-0.9, 0.25, 2.1], [0.36, 0.36, 0.36], P.leaf); // one rolled away
  b.sphere([-0.55, 0.25, 2.35], [0.3, 0.3, 0.3], pink); // ...and another

  // ---- two stools behind the table ----------------------------------------------------------
  for (const x of [-1.4, 1.3]) {
    b.cyl([x, 0.25, -2.3], [0.54, 0.06, 0.54], P.woodDark, { seg: 12 });
    b.cyl([x, 0.31, -2.3], [0.16, 0.76, 0.16], P.woodDark, { seg: 8 });
    b.cyl([x, 1.07, -2.3], [0.7, 0.16, 0.7], P.wood, { seg: 12 });
  }

  // ---- string of bulbs overhead -------------------------------------------------------------
  const LZ = -2.6;
  for (const x of [-3.25, 3.25]) {
    b.box([x, 0.25, LZ], [0.18, 3.3, 0.18], P.woodDark);
    b.sphere([x, 3.52, LZ], [0.24, 0.24, 0.24], P.woodDark, { detail: 0 });
  }
  b.box([0, 3.33, LZ], [6.36, 0.05, 0.05], P.charcoal);
  for (let i = 0; i < 8; i++) {
    const x = -2.87 + i * 0.82;
    b.box([x, 3.2, LZ], [0.03, 0.13, 0.03], P.charcoal);
    b.sphere([x, 2.98, LZ], [0.22, 0.24, 0.22], P.warmLight, { mat: 'lit', detail: 1 });
  }
}
