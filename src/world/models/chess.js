// ChessGame in C++ (2024) — a public plaza with a giant chessboard set into the ground and
// giant ivory / walnut pieces caught mid-game. A raised stone curb, evergreen hedges, a bench
// to watch from, a giant chess clock and a captured pawn lying on the paving.
import { P } from './palette.js';

export const meta = { footprint: [10, 10], height: 4, title: 'ChessGame (C++)' };

const LIGHT = '#e6d9bd';
const DARK = '#554d46'; // warm charcoal
const IVORY = '#f5ecda';
const WALNUT = '#6e4528';
const WALNUT_D = '#3f2717';
const CURB = '#cfc5b3';

const BZ = -0.55; // board centre z
const sq = (c, r) => [-3.5 + c, BZ + 3.5 - r];
const isDark = (c, r) => (c + r) % 2 === 0;
const topY = (c, r) => (isDark(c, r) ? 0.33 : 0.3);

// --- pieces: each builder takes (b, x, y0, z, col) -------------------------------------------
function pawn(b, x, y, z, col) {
  b.cyl([x, y, z], [0.78, 0.15, 0.78], col);
  b.frustum([x, y + 0.15, z], [0.66, 0.62, 0.66], col);
  b.cyl([x, y + 0.72, z], [0.46, 0.08, 0.46], col);
  b.sphere([x, y + 1.0, z], [0.5, 0.5, 0.5], col, { center: true });
}

function rook(b, x, y, z, col) {
  b.cyl([x, y, z], [0.84, 0.16, 0.84], col);
  b.frustum([x, y + 0.16, z], [0.78, 0.35, 0.78], col);
  b.cyl([x, y + 0.3, z], [0.56, 0.85, 0.56], col);
  b.cyl([x, y + 1.1, z], [0.76, 0.3, 0.76], col);
  for (const [dx, dz, w, d] of [[0.27, 0, 0.2, 0.26], [-0.27, 0, 0.2, 0.26], [0, 0.27, 0.26, 0.2], [0, -0.27, 0.26, 0.2]]) {
    b.box([x + dx, y + 1.38, z + dz], [w, 0.22, d], col);
  }
}

function bishop(b, x, y, z, col, slit) {
  b.cyl([x, y, z], [0.8, 0.15, 0.8], col);
  b.frustum([x, y + 0.15, z], [0.64, 0.88, 0.64], col);
  b.cyl([x, y + 0.98, z], [0.48, 0.08, 0.48], col);
  b.sphere([x, y + 1.36, z], [0.46, 0.66, 0.46], col, { center: true, detail: 2 });
  b.box([x, y + 1.42, z], [0.05, 0.34, 0.5], slit, { center: true, rot: [0, 0, 0.7] });
  b.sphere([x, y + 1.74, z], [0.16, 0.16, 0.16], col, { center: true });
}

// Knight facing -x (profile reads from the front camera).
function knight(b, x, y, z, col, dark) {
  b.cyl([x, y, z], [0.84, 0.16, 0.84], col);
  b.cyl([x, y + 0.16, z], [0.64, 0.24, 0.64], col);
  b.box([x + 0.06, y + 0.72, z], [0.56, 0.8, 0.46], col, { center: true, rot: [0, 0, 0.3] }); // neck
  b.box([x - 0.08, y + 0.62, z], [0.5, 0.42, 0.44], col, { center: true, rot: [0, 0, -0.35] }); // chest
  b.box([x - 0.2, y + 1.2, z], [0.95, 0.42, 0.42], col, { center: true, rot: [0, 0, 0.45] }); // head
  b.box([x - 0.62, y + 0.96, z], [0.38, 0.32, 0.4], col, { center: true, rot: [0, 0, 0.45] }); // muzzle
  b.box([x + 0.27, y + 0.96, z], [0.14, 0.8, 0.2], dark, { center: true, rot: [0, 0, 0.32] }); // mane
  for (const dz of [-0.1, 0.1]) b.pyramid([x + 0.12, y + 1.42, z + dz], [0.13, 0.26, 0.1], col, { rot: [0, 0, 0.25] });
  b.box([x - 0.22, y + 1.3, z], [0.07, 0.07, 0.46], dark, { center: true }); // eyes
}

function queen(b, x, y, z, col) {
  b.cyl([x, y, z], [0.86, 0.17, 0.86], col);
  b.frustum([x, y + 0.17, z], [0.68, 1.05, 0.68], col);
  b.cyl([x, y + 1.17, z], [0.52, 0.08, 0.52], col);
  b.frustum([x, y + 1.25, z], [0.6, 0.42, 0.6], col, { rot: [Math.PI, 0, 0] });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.cone([x + Math.cos(a) * 0.25, y + 1.64, z + Math.sin(a) * 0.25], [0.12, 0.2, 0.12], col, { seg: 6 });
  }
  b.sphere([x, y + 1.72, z], [0.24, 0.24, 0.24], col, { center: true });
}

function king(b, x, y, z, col) {
  b.cyl([x, y, z], [0.88, 0.17, 0.88], col);
  b.frustum([x, y + 0.17, z], [0.7, 1.15, 0.7], col);
  b.cyl([x, y + 1.27, z], [0.54, 0.08, 0.54], col);
  b.frustum([x, y + 1.35, z], [0.62, 0.42, 0.62], col, { rot: [Math.PI, 0, 0] });
  b.dome([x, y + 1.76, z], [0.54, 0.2, 0.54], col);
  b.box([x, y + 1.93, z], [0.12, 0.42, 0.12], col);
  b.box([x, y + 2.17, z], [0.36, 0.12, 0.12], col);
}

export function build(b) {
  // ---- plaza + board ------------------------------------------------------------------------
  b.box([0, 0, 0], [10, 0.2, 10], P.stone);
  b.box([0, 0.2, 4.35], [10, 0.04, 1.3], P.cream, { mat: 'road' }); // front walk
  b.box([0, 0.2, BZ], [8, 0.1, 8], LIGHT, { mat: 'road' });
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    if (!isDark(c, r)) continue;
    const [x, z] = sq(c, r);
    b.box([x, 0.28, z], [1, 0.05, 1], DARK, { mat: 'road' });
  }
  // raised curb
  const cw = 0.25;
  b.box([0, 0.2, BZ + 4 + cw / 2], [8 + 2 * cw, 0.22, cw], CURB);
  b.box([0, 0.2, BZ - 4 - cw / 2], [8 + 2 * cw, 0.22, cw], CURB);
  b.box([4 + cw / 2, 0.2, BZ], [cw, 0.22, 8], CURB);
  b.box([-4 - cw / 2, 0.2, BZ], [cw, 0.22, 8], CURB);

  // evergreen hedges in stone planters along the sides
  for (const x of [-4.62, 4.62]) {
    b.box([x, 0.2, BZ], [0.6, 0.3, 8.5], CURB);
    b.box([x, 0.5, BZ], [0.48, 0.45, 8.3], P.leafDark, { mat: 'conifer' });
    for (const z of [-3.6, -0.55, 2.5]) b.sphere([x, 0.9, z], [0.7, 0.7, 0.7], P.pine, { mat: 'conifer' }); // topiary
  }

  // ---- the game, mid-play -------------------------------------------------------------------
  const at = (c, r) => { const [x, z] = sq(c, r); return [x, topY(c, r), z]; };
  // white (ivory), near side
  king(b, ...at(6, 0), IVORY);
  rook(b, ...at(5, 0), IVORY);
  knight(b, ...at(2, 2), IVORY, '#bfa77f');
  for (const [c, r] of [[0, 1], [3, 3], [6, 1], [7, 2]]) pawn(b, ...at(c, r), IVORY);
  // black (walnut), far side
  king(b, ...at(4, 7), WALNUT);
  queen(b, ...at(5, 4), WALNUT);
  bishop(b, ...at(2, 5), WALNUT, WALNUT_D);
  for (const [c, r] of [[4, 4], [1, 6], [6, 6], [7, 5]]) pawn(b, ...at(c, r), WALNUT);

  // ---- front walk: bench, captured pawn, giant chess clock, lamps ---------------------------
  // bench (faces the board)
  for (const x of [-3.1, -1.5]) b.box([x, 0.24, 4.4], [0.14, 0.4, 0.5], P.charcoal);
  b.box([-2.3, 0.64, 4.4], [2.0, 0.1, 0.62], P.wood);
  b.box([-2.3, 0.74, 4.66], [2.0, 0.48, 0.08], P.wood);

  // a captured walnut pawn lying on its side
  {
    const al = 0.17;
    const ux = -Math.cos(al), uy = -Math.sin(al);
    const x0 = 0.9, y0 = 0.24 + 0.36 * Math.cos(al) - 0.02, z0 = 4.35;
    const rot = [0, 0, Math.PI / 2 + al];
    const p = (s) => [x0 + ux * s, y0 + uy * s, z0];
    b.cyl(p(0.07), [0.72, 0.14, 0.72], WALNUT, { rot, center: true });
    b.frustum(p(0.44), [0.58, 0.6, 0.58], WALNUT, { rot, center: true });
    b.cyl(p(0.735), [0.42, 0.07, 0.42], WALNUT, { rot, center: true });
    b.sphere(p(0.95), [0.44, 0.44, 0.44], WALNUT, { center: true });
  }

  // giant chess clock
  b.box([2.6, 0.24, 4.35], [1.6, 0.75, 0.6], WALNUT);
  for (const x of [2.2, 3.0]) b.cyl([x, 0.62, 4.68], [0.56, 0.06, 0.56], IVORY, { rot: [Math.PI / 2, 0, 0], center: true });
  b.cyl([2.2, 0.99, 4.35], [0.2, 0.16, 0.2], P.gold, { seg: 10 });
  b.cyl([3.0, 0.99, 4.35], [0.2, 0.06, 0.2], P.gold, { seg: 10 });
  b.box([2.2, 0.52, 4.72], [0.05, 0.22, 0.03], DARK);
  b.box([3.0, 0.62, 4.72], [0.2, 0.05, 0.03], DARK);

  // lamps
  for (const x of [-4.55, 4.55]) {
    b.cyl([x, 0.24, 4.5], [0.36, 0.2, 0.36], P.charcoal, { seg: 8 }); // base collar
    b.cyl([x, 0.24, 4.5], [0.2, 2.6, 0.2], P.charcoal, { seg: 8 });
    b.box([x, 2.8, 4.5], [0.3, 0.42, 0.3], P.warmLight, { mat: 'lit' });
    b.pyramid([x, 3.2, 4.5], [0.46, 0.26, 0.46], P.charcoal);
  }
  // warm puck lights on the front curb corners, framing the board after dark
  for (const x of [-4.1, 4.1]) b.cyl([x, 0.42, BZ + 4 + cw / 2], [0.3, 0.07, 0.3], P.warmLight, { mat: 'lit', seg: 12 });
}
