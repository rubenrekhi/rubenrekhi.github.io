// Shopify — Applied ML Engineer Intern, May–Aug 2026.
// A storefront shaped like a shopping bag: green body, two handles, a lit shop window and an
// awning, with a little plaza of planters and a bench out front.
import { P } from './palette.js';
import { skyscraper, towerSign } from '../skyscraper.js';

const TOWER = { x: 0, z: -2, w: 13.5, d: 7, h: 70, tiers: 3, crown: 'plant', skin: '#2c3a30', glass: '#e2f0d6', clad: '#1b231e', logo: 'shopify', logoSide: 'shopifyMark' };
export const meta = { footprint: [12, 10], height: 11 , sign: towerSign(TOWER) };

export function build(b) {
  skyscraper(b, TOWER);
  const G = P.shopifyGreen;
  const GD = P.shopifyDark;

  // plinth / plaza
  b.box([0, 0, 0.6], [12, 0.25, 8.8], P.stone);
  b.box([0, 0.25, 3.6], [12, 0.06, 2.6], P.cream, { mat: 'road' });

  // bag body (slightly tapered look via a darker side band)
  b.box([0, 0.25, -0.6], [8, 7.2, 5.2], G);
  b.box([0, 0.25, -0.6], [8.2, 0.5, 5.4], GD); // base band
  b.box([0, 7.45, -0.6], [8.3, 0.35, 5.5], GD); // top rim
  // fold lines on the bag
  b.box([-4.02, 0.75, -0.6], [0.08, 6.7, 3.2], GD);
  b.box([4.02, 0.75, -0.6], [0.08, 6.7, 3.2], GD);

  // handles (arches standing on the rim)
  b.arch([-1.7, 7.8, -0.6], [2.6, 2.4, 0.38], P.white);
  b.arch([1.7, 7.8, -0.6], [2.6, 2.4, 0.38], P.white, { rot: [0, 0, 0] });

  // big shop window + door on the front
  b.box([0, 0.25, 2.0], [6.4, 3.4, 0.12], P.white);
  b.windows({ at: [-1.6, 0.6, 2.06], face: '+z', cols: 2, rows: 1, w: 1.9, h: 2.4, gapX: 0.3, color: P.warmLight });
  b.box([1.95, 0.25, 2.1], [1.3, 2.8, 0.14], P.charcoal); // door
  b.box([1.95, 0.25, 2.15], [1.0, 2.5, 0.1], P.warmLight, { mat: 'win' });
  // awning
  b.wedge([0, 3.55, 2.65], [6.8, 0.7, 1.3], P.white);
  for (let i = 0; i < 4; i++) b.wedge([-2.55 + i * 1.7, 3.56, 2.66], [0.85, 0.7, 1.32], G);

  // upper windows (the "logo" panel stays clean, windows on the sides)
  b.windows({ at: [-4.06, 3.8, -0.6], face: '-x', cols: 2, rows: 2, w: 1.0, h: 1.1, gapX: 0.9, gapY: 0.7, color: P.warmLight });
  b.windows({ at: [4.06, 3.8, -0.6], face: '+x', cols: 2, rows: 2, w: 1.0, h: 1.1, gapX: 0.9, gapY: 0.7, color: P.warmLight });
  // big "S"-ish emblem: a white rounded badge on the front, upper half
  b.cyl([0, 4.4, 2.0], [2.6, 0.16, 2.6], P.white, { rot: [Math.PI / 2, 0, 0], center: true });
  b.box([0, 4.4, 2.12], [1.2, 0.32, 0.1], GD, { center: true });
  b.box([0, 4.95, 2.12], [1.2, 0.3, 0.1], GD, { center: true, rot: [0, 0, 0] });
  b.box([0, 3.85, 2.12], [1.2, 0.3, 0.1], GD, { center: true });

  // planters + bench + a small parcel stack
  for (const x of [-5.2, 5.2]) {
    b.box([x, 0.25, 3.4], [1.2, 0.7, 1.2], P.stone);
    b.sphere([x, 0.9, 3.4], [1.3, 1.2, 1.3], P.leaf, { mat: 'leaf' });
  }
  b.box([-3.2, 0.25, 4.3], [2.2, 0.45, 0.6], P.wood);
  b.box([-3.2, 0.7, 4.55], [2.2, 0.5, 0.12], P.wood);
  b.box([4.6, 0.25, 1.2], [0.9, 0.7, 0.9], P.cream);
  b.box([4.7, 0.95, 1.25], [0.7, 0.5, 0.7], P.wood);
  b.box([4.65, 1.45, 1.2], [0.5, 0.35, 0.5], P.cream);
}
