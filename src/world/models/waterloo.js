// University of Waterloo — where the road (Ruben's timeline) begins. A modern / brutalist
// campus: a long three-storey concrete-and-glass academic hall raised on pilotis with ribbon
// windows and a gold trim band, a taller library tower of stacked, slightly cantilevered floors
// with window bands (a nod to a 1970s campus library), black-and-gold banners on poles, and a
// quad lawn with paths, benches, trees and the campus's famous residents: Canada geese.
import { P } from './palette.js';

export const meta = { footprint: [18, 13], height: 16, title: 'University of Waterloo' };

const GOOSE_BODY = '#9b8d79';
const GOOSE_BREAST = '#c4b8a4';
const GOOSE_WING = '#857766';

/** A Canada goose facing +x (local), sitting on y = 0. pose: 'up' (alert) or 'graze'. */
function goose(b, at, ry, pose, s = 1.6) {
  b.group({ at, ry }, (g) => {
    const K = P.ink;
    for (const z of [-0.1, 0.1]) g.box([0.05 * s, 0, z * s], [0.06 * s, 0.22 * s, 0.06 * s], '#3a332d'); // legs
    g.sphere([0, 0.17 * s, 0], [1.0 * s, 0.58 * s, 0.56 * s], GOOSE_BODY); // body
    g.sphere([0.26 * s, 0.19 * s, 0], [0.5 * s, 0.44 * s, 0.48 * s], GOOSE_BREAST); // pale breast
    g.sphere([-0.1 * s, 0.37 * s, 0], [0.78 * s, 0.42 * s, 0.6 * s], GOOSE_WING); // folded wings
    g.box([-0.52 * s, 0.44 * s, 0], [0.18 * s, 0.1 * s, 0.24 * s], K, { rot: [0, 0, 0.3] }); // tail
    if (pose === 'up') {
      g.cyl([0.36 * s, 0.5 * s, 0], [0.18 * s, 0.62 * s, 0.18 * s], K, { seg: 8, rot: [0, 0, -0.12] }); // neck
      g.sphere([0.44 * s, 1.06 * s, 0], [0.32 * s, 0.24 * s, 0.24 * s], K); // head
      g.box([0.41 * s, 1.07 * s, 0], [0.14 * s, 0.13 * s, 0.28 * s], P.paper); // white chinstrap, pokes out of both cheeks
      g.box([0.64 * s, 1.13 * s, 0], [0.14 * s, 0.06 * s, 0.08 * s], K); // beak
    } else {
      // grazing: neck reaching forward and down to the grass
      g.cyl([0.62 * s, 0.38 * s, 0], [0.18 * s, 0.6 * s, 0.18 * s], K, { seg: 8, rot: [0, 0, -2.05], center: true });
      g.sphere([0.9 * s, 0.04 * s, 0], [0.32 * s, 0.24 * s, 0.24 * s], K); // head
      g.box([0.87 * s, 0.07 * s, 0], [0.14 * s, 0.13 * s, 0.28 * s], P.paper); // white chinstrap, pokes out of both cheeks
      g.box([1.09 * s, 0.07 * s, 0], [0.14 * s, 0.06 * s, 0.08 * s], K); // beak
    }
  });
}

export function build(b) {
  const G0 = 0.2; // plinth top
  const concrete = P.concrete;
  const concreteLight = '#cdc7bc';
  const gold = P.waterlooGold;
  const black = P.ink;
  const lawn = '#86b35c';

  // ---- plinth, quad lawn, paths, plaza ------------------------------------------------------
  b.box([0, 0, 0], [17.8, G0, 12.8], P.stone);
  b.box([-3.3, G0, 2.3], [10.4, 0.06, 7.6], lawn); // the quad
  b.box([-3.3, G0, 2.3], [1.5, 0.1, 7.6], P.cream, { mat: 'road' }); // path to the hall
  b.box([-3.3, G0, 2.0], [10.4, 0.1, 1.2], P.cream, { mat: 'road' }); // cross path
  b.box([5.4, G0, 3.2], [6.6, 0.1, 6.2], P.cream, { mat: 'road' }); // library forecourt

  // ---- the long academic hall (back-left) ---------------------------------------------------
  const HX = -3.6; // hall centre x
  const HZ = -4.1; // hall centre z
  const HW = 10.2; // hall length
  const HD = 4.0; // hall depth
  const GF = 2.8; // ground storey height
  const HF = HZ + HD / 2; // front face of the upper floors
  // recessed glazed ground floor
  b.box([HX, G0, HZ - 0.3], [HW - 0.6, GF, HD - 0.6], concreteLight);
  b.windows({ at: [HX, G0 + 0.15, HF - 0.6], face: '+z', cols: 5, rows: 1, w: 1.45, h: 2.3, gapX: 0.4, color: P.warmLight });
  // the back and the -x end of the ground floor are glazed too (no dead walls from behind)
  b.windows({ at: [HX, G0 + 0.15, HZ - 0.3 - (HD - 0.6) / 2], face: '-z', cols: 5, rows: 1, w: 1.45, h: 2.3, gapX: 0.4, color: P.warmLight });
  b.windows({ at: [HX - (HW - 0.6) / 2, G0 + 0.15, HZ - 0.3], face: '-x', cols: 2, rows: 1, w: 1.2, h: 2.3, gapX: 0.4, color: P.warmLight });
  // pilotis carrying the upper floors
  for (let i = 0; i < 6; i++) b.box([HX - 4.6 + i * 1.84, G0, HF - 0.25], [0.4, GF, 0.4], concrete);
  // upper floors: concrete box with ribbon windows and vertical fins
  const UB = G0 + GF; // underside of the upper floors
  b.box([HX, UB, HZ], [HW, 5.6, HD], concrete);
  for (const y of [UB + 0.7, UB + 3.5]) {
    b.box([HX, y, HF], [HW - 0.8, 1.5, 0.12], P.warmLight, { mat: 'win' });
    b.box([HX, y, HZ - HD / 2], [HW - 0.8, 1.5, 0.12], P.warmLight, { mat: 'win' });
    b.box([HX - HW / 2, y, HZ], [0.12, 1.5, HD - 1.0], P.warmLight, { mat: 'win' });
    b.box([HX + HW / 2, y, HZ], [0.12, 1.5, HD - 1.0], P.warmLight, { mat: 'win' });
  }
  // vertical fins pass right through the block so they show on the front and the back
  for (let i = 0; i < 8; i++) b.box([HX - 4.2 + i * 1.2, UB + 0.45, HZ], [0.24, 4.75, HD + 0.36], concreteLight);
  b.box([HX, UB + 0.45, HZ], [HW + 0.36, 4.75, 0.24], concreteLight); // one fin on each end
  // gold trim band and parapet
  b.box([HX, UB + 5.6, HZ], [HW + 0.08, 0.3, HD + 0.08], gold);
  b.box([HX, UB + 5.9, HZ], [HW + 0.2, 0.3, HD + 0.2], concreteLight);
  // rooftop: mechanical box and a skylight
  b.box([HX - 2.6, UB + 6.2, HZ - 0.4], [2.6, 1.0, 2.0], concrete);
  b.box([HX + 2.0, UB + 6.2, HZ], [3.0, 0.4, 1.2], P.coolLight, { mat: 'win' });
  // entrance canopy over the path
  b.box([HX, UB - 0.24, HF + 0.45], [2.6, 0.24, 1.5], concreteLight);

  // ---- the library tower (back-right): stacked, cantilevered floors --------------------------
  const LX = 5.3;
  const LZ = -2.9;
  b.box([LX, G0, LZ], [4.0, 2.6, 4.0], P.warmLight, { mat: 'win' }); // glazed ground floor
  b.box([LX, G0, LZ], [0.3, 2.6, 4.1], concrete); // mullions through the glazing
  b.box([LX, G0, LZ], [4.1, 2.6, 0.3], concrete);
  for (const dx of [-1.9, 1.9]) for (const dz of [-1.9, 1.9]) b.box([LX + dx, G0, LZ + dz], [0.45, 2.6, 0.45], concrete);
  b.box([LX, G0 + 2.25, LZ + 2.6], [2.4, 0.2, 1.2], concreteLight); // entrance canopy
  let y = G0 + 2.6;
  for (let k = 0; k < 5; k++) {
    const S = 4.6 + 0.3 * k; // each floor cantilevers a little past the one below
    b.box([LX, y, LZ], [S, 0.65, S], concreteLight); // thick floor slab / spandrel
    const g = S - 0.7; // recessed window band
    b.box([LX, y + 0.65, LZ], [g, 1.55, g], P.warmLight, { mat: 'win' });
    for (const o of [-g / 6, g / 6]) {
      b.box([LX + o, y + 0.65, LZ], [0.24, 1.55, g + 0.5], concrete); // fins on the +-z faces
      b.box([LX, y + 0.65, LZ + o], [g + 0.5, 1.55, 0.24], concrete); // fins on the +-x faces
    }
    y += 2.2;
  }
  const SC = 4.6 + 0.3 * 5;
  b.box([LX, y, LZ], [SC, 0.6, SC], concreteLight); // crown slab
  b.box([LX, y + 0.15, LZ], [SC + 0.08, 0.28, SC + 0.08], gold); // gold trim
  b.box([LX, y + 0.6, LZ - 0.3], [2.6, 1.0, 2.2], concrete); // penthouse

  // planters flanking the library entrance
  for (const x of [LX - 1.9, LX + 1.9]) {
    b.box([x, G0 + 0.1, 1.0], [1.0, 0.5, 1.0], concrete);
    b.sphere([x, G0 + 0.5, 1.0], [1.0, 0.85, 1.0], P.pine, { mat: 'conifer' });
  }

  // glazed bridge from the hall to the library
  b.box([(HX + HW / 2 + LX - 2.4) / 2, UB + 0.2, LZ - 0.6], [LX - 2.4 - (HX + HW / 2) + 0.2, 2.0, 1.6], P.warmLight, { mat: 'win' });
  b.box([(HX + HW / 2 + LX - 2.4) / 2, UB + 2.2, LZ - 0.6], [LX - 2.4 - (HX + HW / 2) + 0.3, 0.25, 1.8], concreteLight);

  // ---- black & gold banners on poles along the front --------------------------------------------
  for (const [x, z, c1, c2] of [
    [3.0, 5.7, gold, black],
    [5.4, 5.7, black, gold],
    [7.8, 5.7, gold, black],
  ]) {
    b.cyl([x, G0 + 0.1, z], [0.14, 5.2, 0.14], P.steel, { seg: 8 });
    b.sphere([x, G0 + 5.3, z], [0.24, 0.24, 0.24], gold, { detail: 0 });
    b.box([x + 0.45, G0 + 4.95, z], [0.9, 0.08, 0.08], P.steel); // arm
    b.box([x + 0.47, G0 + 2.6, z], [0.78, 2.35, 0.06], c1); // banner
    b.box([x + 0.47, G0 + 3.3, z], [0.84, 0.45, 0.12], c2); // stripe
  }

  // ---- trees, benches, lamps on the quad --------------------------------------------------------
  // two deciduous trees: tall trunks with a pair of forked branches hidden in the crown, so they
  // still read as trees when the leaves are gone in winter
  for (const [x, z, r] of [
    [-7.4, -0.3, 2.3],
    [1.0, -0.6, 1.9],
  ]) {
    b.cyl([x, G0 + 0.06, z], [0.3, 2.4, 0.3], P.trunk, { seg: 6 });
    for (const s of [-1, 1]) {
      b.cyl([x + s * 0.32, G0 + 2.0, z], [0.12, 1.2, 0.12], P.trunk, { seg: 5, rot: [0, 0, -s * 0.5], center: true });
    }
    b.sphere([x, G0 + 1.3, z], [r, r * 0.95, r], P.leaf, { mat: 'leaf' });
    b.sphere([x + 0.35, G0 + 1.4 + r * 0.6, z - 0.2], [r * 0.6, r * 0.55, r * 0.6], P.leafDark, { mat: 'leaf' });
  }
  // an evergreen at the front corner keeps the quad's shape in winter
  b.cyl([-7.6, G0 + 0.06, 3.3], [0.3, 0.8, 0.3], P.trunk, { seg: 6 });
  b.cone([-7.6, G0 + 0.6, 3.3], [2.0, 2.2, 2.0], P.pine, { mat: 'conifer', seg: 8 });
  b.cone([-7.6, G0 + 1.9, 3.3], [1.4, 1.8, 1.4], P.pine, { mat: 'conifer', seg: 8 });
  for (const x of [-6.0, -0.6]) {
    b.box([x, G0 + 0.06, 0.95], [1.8, 0.4, 0.5], concrete);
    b.box([x, G0 + 0.46, 0.95], [1.9, 0.1, 0.62], P.wood);
    b.box([x, G0 + 0.56, 0.67], [1.9, 0.42, 0.08], P.wood);
  }
  for (const [x, z] of [
    [-2.15, 5.8],
    [-2.1, -0.9],
  ]) {
    b.cyl([x, G0 + 0.03, z], [0.12, 3.0, 0.12], P.charcoal, { seg: 6 });
    b.box([x, G0 + 3.03, z], [0.34, 0.34, 0.34], P.warmLight, { mat: 'lit' });
  }

  // ---- the geese ---------------------------------------------------------------------------------
  // one stands guard on the cross path facing the road (dark goose on the cream path reads best),
  // the other grazes out in the open lawn
  goose(b, [-1.4, G0 + 0.1, 2.1], -Math.PI / 2 - 0.45, 'up'); // turned to show its profile to the camera
  goose(b, [0.2, G0 + 0.06, 4.4], 0.35, 'graze');

  // ---- campus sign on the corner of the quad: a low concrete wall with a gold shield -------------
  b.box([-6.3, G0 + 0.06, 5.6], [3.2, 0.95, 0.5], concreteLight);
  b.box([-6.3, G0 + 1.01, 5.6], [3.26, 0.1, 0.56], gold);
  b.box([-6.3, G0 + 0.3, 5.87], [2.5, 0.5, 0.06], black);
  b.box([-7.05, G0 + 0.45, 5.92], [0.36, 0.26, 0.06], gold, {}); // shield
  b.box([-7.05, G0 + 0.45, 5.92], [0.26, 0.26, 0.06], gold, { rot: [0, 0, Math.PI / 4], center: true });

  // ---- milestone: where the road begins -----------------------------------------------------------
  b.box([8.2, G0, 5.9], [0.6, 0.7, 0.4], P.stone);
  b.box([8.2, G0 + 0.7, 5.9], [0.66, 0.12, 0.46], gold);
}
