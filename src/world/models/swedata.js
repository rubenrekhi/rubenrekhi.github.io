// swedata (Sep 2026) — hundreds of SWE interview-process screenshots turned into a searchable
// guide organised by company, using a vision model. A small classical-modern archive: a warm
// stone hall with tall arched windows and a patina reading-room dome, an open reading porch
// lined with colourful binders, and out front the hero: a giant magnifying glass leaning on a
// stack of giant index cards with coloured company tabs.
import { P } from './palette.js';

export const meta = { footprint: [9, 8], height: 8, title: 'swedata' };

const WALL = '#efe6d4';
const TRIM = '#f8f4ec';
const BASE = '#d6cbb5';
const BRASS = '#d9a441';
const LENS = '#bfe2f0';
const CARD = '#fbf8f1';
const BOOKS = ['#2753cf', '#e0473c', '#f2c12e', '#5e8e3e', '#7a5a40', '#635bff', '#d4795a', '#33363d', '#6fae9c', '#ece3d0'];

const FACES = {
  '+z': { n: [0, 0, 1], alongX: true },
  '-z': { n: [0, 0, -1], alongX: true },
  '+x': { n: [1, 0, 0], alongX: false },
  '-x': { n: [-1, 0, 0], alongX: false },
};

/**
 * A tall arched window on a wall. (u = position along the wall, W = wall plane coordinate.)
 * y0 = sill height, h = height of the rectangular part, w = width.
 */
function archWindow(b, face, u, W, y0, h, w, glow = P.warmLight) {
  const f = FACES[face];
  const at = (off) => (f.alongX ? [u, 0, W + f.n[2] * off] : [W + f.n[0] * off, 0, u]);
  const sz = (along, hh, d) => (f.alongX ? [along, hh, d] : [d, hh, along]);
  const pos = (off, y) => {
    const p = at(off);
    p[1] = y;
    return p;
  };
  const discRot = f.alongX ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2];
  const archRot = f.alongX ? [0, 0, 0] : [0, Math.PI / 2, 0];
  const yTop = y0 + h;
  b.box(pos(0.04, y0), sz(w, h, 0.12), glow, { mat: 'win' });
  b.cyl(pos(0.03, yTop), sz(w, 0.1, w), glow, { mat: 'win', rot: discRot, center: true });
  b.box(pos(0.13, yTop - 0.04), sz(w, 0.08, 0.06), TRIM); // transom bar
  const aw = w * 1.34;
  b.arch(pos(0.07, yTop - 0.08 * aw), [aw, 0.58 * aw, 0.14], TRIM, { rot: archRot });
  b.box(pos(0.1, y0 - 0.12), sz(w + 0.3, 0.12, 0.2), TRIM); // sill
}

export function build(b) {
  // ---- plinth + plaza ----------------------------------------------------------------------
  b.box([0, 0, 0], [9, 0.2, 8], P.stone);
  b.box([0, 0.2, 2.15], [8.8, 0.04, 3.5], P.cream, { mat: 'road' });
  const G = 0.24; // plaza level

  // ---- the archive hall --------------------------------------------------------------------
  const X0 = -4.2, X1 = 1.6, XC = (X0 + X1) / 2, WD = X1 - X0;
  const Z0 = -3.8, Z1 = 0, ZC = (Z0 + Z1) / 2, DP = Z1 - Z0;
  const TOP = 5.4;
  b.box([XC, 0.2, ZC], [WD + 0.1, 0.4, DP + 0.1], BASE); // base course
  b.box([XC, 0.6, ZC], [WD, TOP - 0.6, DP], WALL);
  b.box([XC, 4.62, ZC], [WD + 0.08, 0.12, DP + 0.08], TRIM); // string course
  b.box([XC, TOP, ZC], [WD + 0.3, 0.28, DP + 0.3], TRIM); // cornice
  const RF = TOP + 0.28;
  // corner pilasters
  for (const x of [X0 + 0.15, X1 - 0.15]) b.box([x, 0.6, Z1 + 0.04], [0.42, 4.02, 0.1], TRIM);

  // reading-room dome
  b.cyl([XC, RF, ZC], [2.3, 0.42, 2.3], TRIM, { seg: 20 });
  b.cyl([XC, RF + 0.42, ZC], [2.44, 0.08, 2.44], BRASS, { seg: 20, mat: 'shiny' });
  b.dome([XC, RF + 0.5, ZC], [2.3, 1.12, 2.3], P.copper);
  // lantern: a pale drum with a thin glowing band, a copper cap and a brass finial
  b.cyl([XC, RF + 1.58, ZC], [0.5, 0.3, 0.5], TRIM, { seg: 10 });
  b.cyl([XC, RF + 1.67, ZC], [0.58, 0.08, 0.58], P.warmLight, { seg: 10, mat: 'lit' });
  b.cone([XC, RF + 1.88, ZC], [0.56, 0.2, 0.56], P.copper, { seg: 10 });
  b.sphere([XC, RF + 2.0, ZC], [0.22, 0.22, 0.22], BRASS, { mat: 'shiny' });

  // front: arched door between two tall arched windows
  archWindow(b, '+z', -3.05, Z1, 1.2, 2.7, 1.05);
  archWindow(b, '+z', 0.45, Z1, 1.2, 2.7, 1.05);
  // door
  const DX = XC;
  b.box([DX, 0.6, Z1 + 0.05], [1.2, 2.3, 0.1], P.woodDark);
  b.box([DX, 0.6, Z1 + 0.1], [0.04, 2.3, 0.04], P.wood);
  b.cyl([DX, 2.9, Z1 + 0.03], [1.2, 0.1, 1.2], P.warmLight, { mat: 'win', rot: [Math.PI / 2, 0, 0], center: true });
  b.arch([DX, 2.9 - 0.13, Z1 + 0.07], [1.6, 0.93, 0.14], TRIM);
  for (const x of [DX - 0.71, DX + 0.71]) b.box([x, 0.6, Z1 + 0.07], [0.22, 2.32, 0.14], TRIM);
  b.box([DX, 0.2, Z1 + 0.4], [2.0, 0.2, 0.7], BASE); // steps
  b.box([DX, 0.4, Z1 + 0.22], [2.0, 0.2, 0.34], BASE);
  // round attic windows above the bays
  for (const x of [-3.05, DX, 0.45]) {
    b.cyl([x, 5.02, Z1 + 0.04], [0.5, 0.1, 0.5], P.warmLight, { mat: 'win', rot: [Math.PI / 2, 0, 0], center: true });
  }

  // left side and back
  archWindow(b, '-x', -1.0, X0, 1.2, 2.7, 1.05);
  archWindow(b, '-x', -2.8, X0, 1.2, 2.7, 1.05);
  archWindow(b, '-z', -2.6, Z0, 1.2, 2.7, 1.05);
  archWindow(b, '-z', 0.0, Z0, 1.2, 2.7, 1.05);

  // ---- the reading porch -------------------------------------------------------------------
  const PX0 = X1, PX1 = 4.35, PXC = (PX0 + PX1) / 2;
  const DECK = 0.45;
  const CAN = 3.9; // canopy underside
  const COLX = PX1 - 0.2;
  b.box([PXC, 0.2, ZC], [PX1 - PX0, DECK - 0.2, DP], P.wood); // deck
  b.box([PXC + 0.07, CAN, ZC + 0.05], [PX1 - PX0 + 0.14, 0.24, DP + 0.3], TRIM); // canopy
  b.box([PXC + 0.07, CAN - 0.12, ZC + 0.05], [PX1 - PX0 + 0.08, 0.12, DP + 0.22], P.terracotta); // fascia
  for (const z of [Z1 - 0.2, ZC, Z0 + 0.2]) b.cyl([COLX, DECK, z], [0.24, CAN - 0.12 - DECK, 0.24], TRIM, { seg: 10 });
  // the porch's back wall carries on the hall: base course, stone skin, a pilaster at the seam
  const SKX0 = PX0, SKX1 = COLX - 0.12; // stop at the back column
  b.box([(PX0 + 0.05 + SKX1) / 2, 0.2, Z0 - 0.05 + 0.065], [SKX1 - PX0 - 0.05, 0.4, 0.13], BASE);
  b.box([(SKX0 + SKX1) / 2, 0.6, Z0 - 0.02 + 0.06], [SKX1 - SKX0, CAN - 0.12 - 0.6, 0.12], WALL);
  b.box([PX0 + 0.12, 0.2, Z0 - 0.07], [0.38, CAN - 0.12 - 0.2, 0.1], TRIM);
  // a third, shorter arched window carries the hall's back rhythm across the porch wall
  // (same plane as the hall's back windows; its top stays under the porch fascia)
  archWindow(b, '-z', 2.95, Z0, 1.1, 2.0, 0.9);
  // a tall arched window from the porch into the hall
  archWindow(b, '+x', -1.0, X1, 1.1, 2.0, 0.9);

  // a big bookcase across the back of the porch, full of colourful binders
  const BZ = Z0 + 0.14; // back of the bookcase (in front of the porch's back wall)
  const BKD = 0.48; // depth
  const BX0 = PX0 + 0.04, BX1 = COLX - 0.16, BXC = (BX0 + BX1) / 2, BW = BX1 - BX0;
  const BH = 3.1;
  b.box([BXC, DECK, BZ + 0.05], [BW, BH, 0.1], P.woodDark); // back panel
  for (const x of [BX0 + 0.05, BX1 - 0.05]) b.box([x, DECK, BZ + BKD / 2], [0.1, BH, BKD], P.woodDark); // sides
  b.box([BXC, DECK + BH, BZ + BKD / 2], [BW + 0.12, 0.12, BKD + 0.06], P.woodDark); // top
  const SHELVES = [DECK, DECK + 0.76, DECK + 1.52, DECK + 2.28];
  for (const y of SHELVES) b.box([BXC, y, BZ + 0.1 + (BKD - 0.1) / 2], [BW - 0.2, 0.07, BKD - 0.1], P.wood); // start in front of the back panel
  // books: [width, height] per shelf, coloured from the palette
  const rows = [
    [[0.3, 0.56], [0.22, 0.62], [0.36, 0.5], [0.26, 0.6], [0.4, 0.54], [0.24, 0.62]],
    [[0.34, 0.58], [0.26, 0.5], [0.3, 0.62], [0.42, 0.54], [0.22, 0.6], [0.3, 0.52]],
    [[0.24, 0.6], [0.4, 0.52], [0.28, 0.62], [0.32, 0.56], [0.36, 0.5], [0.24, 0.6]],
    [[0.36, 0.54], [0.24, 0.62], [0.3, 0.5], [0.26, 0.58], [0.38, 0.6], [0.28, 0.52]],
  ];
  let ci = 3;
  rows.forEach((row, r) => {
    let x = BX0 + 0.13;
    for (const [w, h] of row) {
      if (x + w > BX1 - 0.1) break;
      b.box([x + w / 2, SHELVES[r] + 0.07, BZ + 0.1 + 0.18], [w - 0.03, h, 0.34], BOOKS[ci++ % BOOKS.length]);
      x += w;
    }
    ci += 3;
  });

  // reading table with a green library lamp + two stools
  const TX = 2.95, TZ = -1.25;
  b.cyl([TX, DECK, TZ], [0.18, 0.72, 0.18], P.woodDark, { seg: 8 });
  b.box([TX, DECK + 0.72, TZ], [1.3, 0.08, 0.85], P.wood);
  b.box([TX + 0.25, DECK + 0.8, TZ + 0.1], [0.5, 0.05, 0.38], CARD); // open book
  b.cyl([TX - 0.35, DECK + 0.8, TZ - 0.15], [0.06, 0.32, 0.06], BRASS, { seg: 6 });
  b.cyl([TX - 0.35, DECK + 1.12, TZ - 0.15], [0.4, 0.12, 0.22], '#3f8a5a', { seg: 12 });
  b.box([TX - 0.35, DECK + 1.06, TZ - 0.15], [0.32, 0.05, 0.14], P.warmLight, { mat: 'lit' });
  for (const x of [TX - 0.95, TX + 0.95]) b.cyl([x, DECK, TZ], [0.42, 0.48, 0.42], P.woodDark, { seg: 10 });

  // a pendant lamp hanging in the porch
  b.cyl([TX, CAN - 0.75, TZ], [0.04, 0.63, 0.04], P.charcoal, { seg: 6 });
  b.sphere([TX, CAN - 1.0, TZ], [0.32, 0.3, 0.32], P.warmLight, { mat: 'lit' });

  // ---- front-right: lamp post, bench and a little tree -------------------------------------
  b.box([1.45, G, 3.1], [1.8, 0.4, 0.55], P.wood); // bench facing the road
  b.box([1.45, G + 0.4, 2.87], [1.8, 0.45, 0.1], P.wood);
  const LX = 3.05, LZ = 3.45;
  b.cyl([LX, G, LZ], [0.3, 0.14, 0.3], P.charcoal, { seg: 8 });
  b.cyl([LX, G, LZ], [0.1, 2.6, 0.1], P.charcoal, { seg: 6 });
  b.sphere([LX, G + 2.55, LZ], [0.42, 0.42, 0.42], P.warmLight, { mat: 'lit' });
  b.cone([LX, G + 2.88, LZ], [0.3, 0.18, 0.3], P.charcoal, { seg: 8 });
  b.cyl([3.85, G, 2.35], [0.18, 1.3, 0.18], P.trunk, { seg: 6 });
  b.sphere([3.85, G + 1.0, 2.35], [1.3, 1.25, 1.3], P.leaf, { mat: 'leaf' });

  // ---- the hero: a giant magnifying glass leaning on giant index cards ---------------------
  b.group({ at: [-2.9, 0, 2.6], ry: 0.15 }, (b) => {
    const cards = [
      [0.0, 0.08], [0.06, -0.06], [-0.05, 0.12], [0.04, -0.1], [-0.03, 0.05], [0.05, -0.04], [0.0, 0.1], [-0.04, -0.06],
    ];
    let y = G;
    cards.forEach(([dx, ry], i) => {
      b.box([dx, y, 0], [1.9, 0.15, 1.25], i % 2 ? '#f1ebdf' : CARD, { rot: [0, ry, 0] });
      y += 0.16;
    });
    const STACK_TOP = y;
    // coloured company tabs poking out of the stack
    const tabs = [[1, 0.55, '#e0473c'], [2, -0.4, '#2753cf'], [4, 0.2, '#f2c12e'], [5, -0.6, '#5e8e3e'], [6, 0.6, '#635bff']];
    for (const [i, dx, c] of tabs) b.box([dx, G + i * 0.16 + 0.015, 0.7], [0.36, 0.13, 0.22], c);
    // a "screenshot" on the top card: header bar + content lines
    b.box([-0.25, STACK_TOP, -0.3], [1.1, 0.03, 0.2], '#2753cf');
    b.box([-0.35, STACK_TOP, 0.04], [0.9, 0.03, 0.09], P.concrete);
    b.box([-0.45, STACK_TOP, 0.26], [0.7, 0.03, 0.09], P.concrete);

    // The magnifier in its own plane (z = 0): the ring rests on the stack, the handle runs
    // down-right to the plaza.
    const R = 1.6; // ring outer radius
    const L = 2.15 + R - 0.05; // handle end -> ring centre
    const ringC = [0.05, STACK_TOP + R * 0.9];
    const A = Math.acos((ringC[1] - G - 0.02) / L); // rounded handle end rests on the paving
    const end = [ringC[0] + L * Math.sin(A), ringC[1] - L * Math.cos(A)];
    const along = (t) => [end[0] - t * Math.sin(A), end[1] + t * Math.cos(A)];
    const rz = [0, 0, A];
    const c = along(0.95);
    b.capsule([c[0], c[1], 0], [0.4, 1.9, 0.4], P.woodDark, { rot: rz, center: true });
    const k = along(2.0);
    b.cyl([k[0], k[1], 0], [0.52, 0.4, 0.52], BRASS, { rot: rz, center: true, mat: 'shiny' });
    b.torus([ringC[0], ringC[1], 0], [2 * R, 2 * R, 0.46], BRASS, { center: true, mat: 'shiny' });
    b.cyl([ringC[0], ringC[1], 0], [2 * R * 0.66, 0.14, 2 * R * 0.66], LENS, { rot: [Math.PI / 2, 0, 0], center: true, mat: 'shiny' });
    // a glint on the glass
    b.box([ringC[0] - 0.38, ringC[1] + 0.33, 0.09], [0.2, 0.9, 0.03], '#fffbe8', { rot: [0, 0, 0.7], center: true, mat: 'lit' });
    b.box([ringC[0] - 0.15, ringC[1] + 0.52, 0.09], [0.12, 0.4, 0.03], '#fffbe8', { rot: [0, 0, 0.7], center: true, mat: 'lit' });
  });
  // two spilled cards on the plaza
  b.box([-0.95, G, 3.25], [1.1, 0.05, 0.75], CARD, { rot: [0, -0.45, 0] });
  b.box([-0.8, G + 0.05, 3.42], [0.3, 0.04, 0.12], '#e0473c', { rot: [0, -0.45, 0] });
  // (the front-left corner is now filled by the stack, so this one lies in front of it, clear of it)
  b.box([-2.6, G, 3.56], [0.8, 0.05, 0.56], '#f1ebdf', { rot: [0, 0.1, 0] });
}
