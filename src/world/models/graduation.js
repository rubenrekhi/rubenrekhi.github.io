// Graduation — University of Waterloo, expected Dec 2027: the END of the road, still in the
// future. The stone footings and a short paved landing lead to the ceremonial gate (two
// pillars, an arched opening under a deep lintel) and the giant mortarboard on top, with its
// tassel hanging off the front corner, stand on top.
import { P } from './palette.js';

const SCALE = 1.7; // drawn at 10 m wide, then scaled to span the road
export const meta = { footprint: [17, 8.5], height: 15.3, title: 'Graduation (Dec 2027)' };

export function build(b) {
  b.group({ scale: SCALE }, gate);
}

function gate(b) {
  const PX = 3.25; // pillar centre (x)
  const FT = 0.55; // top of the footings

  // ---- built: landing + footings --------------------------------------------------------------
  b.box([0, 0, 0], [9.8, 0.15, 4.8], P.stone);
  b.box([0, 0.15, 0.1], [4.6, 0.05, 4.4], P.cream, { mat: 'road' }); // paved walk through the gate
  for (const s of [-1, 1]) {
    b.box([s * PX, 0.15, 0], [2.0, 0.22, 2.0], P.concrete);
    b.box([s * PX, 0.37, 0], [1.76, 0.18, 1.76], P.stone);
  }

  // ---- the gate ------------------------------------------------------------------------
  {
    for (const s of [-1, 1]) {
      const x = s * PX;
      b.box([x, FT, 0], [1.6, 0.35, 1.6], P.white); // base moulding
      b.box([x, FT + 0.35, 0], [1.3, 4.0, 1.3], P.white); // shaft
      b.box([x, FT + 4.35, 0], [1.6, 0.3, 1.6], P.white); // capital
      b.box([x - s * 1.1, FT + 1.75, 0], [0.9, 0.3, 1.0], P.white); // impost for the arch
    }
    const LB = FT + 4.65; // lintel bottom
    // arched opening under the lintel, springing from the imposts
    b.arch([0, FT + 2.05, 0], [5.3, LB - FT - 2.05, 0.9], P.white);
    b.box([0, LB, 0], [8.2, 1.0, 1.7], P.white); // lintel / entablature
    b.box([0, LB + 1.0, 0], [8.7, 0.25, 2.0], P.white); // cornice
    // a laurel wreath on the lintel and two urn finials on the cornice
    b.torus([0, LB + 0.55, 0.93], [0.9, 0.9, 0.22], P.white, { center: true }); // the wreath
    // a ribbon bow tied at the bottom of the wreath, so it reads as laurels and not a porthole
    for (const s of [-1, 1]) {
      b.box([s * 0.17, LB + 0.13, 1.06], [0.34, 0.2, 0.08], P.white, { rot: [0, 0, s * 0.35], center: true }); // loop
      b.box([s * 0.12, LB - 0.06, 1.06], [0.09, 0.4, 0.06], P.white, { rot: [0, 0, s * 0.3], center: true }); // tail
    }
    for (const s of [-1, 1]) {
      b.cyl([s * 3.95, LB + 1.25, 0], [0.5, 0.22, 0.5], P.white, { seg: 8 });
      b.sphere([s * 3.95, LB + 1.47, 0], [0.55, 0.5, 0.55], P.white, { detail: 0 });
    }

    // ---- the giant mortarboard (board turned a little, tassel off the front corner) ----
    const CB = LB + 1.25; // top of the cornice
    b.cyl([0, CB, 0], [3.0, 0.16, 3.0], P.ink, { seg: 16 }); // brim band
    b.cyl([0, CB + 0.16, 0], [2.8, 0.9, 2.8], P.ink, { seg: 16 }); // skull cap
    const BT = CB + 1.06; // board bottom
    const beta = -0.25; // board yaw
    b.box([0, BT, 0], [4.0, 0.28, 4.0], P.ink, { rot: [0, beta, 0] }); // the board
    b.cyl([0, BT + 0.28, 0], [0.4, 0.12, 0.4], P.waterlooGold, { seg: 12 }); // button
    // front corner of the turned board, pulled in a touch
    const k = 1.82;
    const tx = k * (Math.cos(beta) + Math.sin(beta));
    const tz = k * (Math.cos(beta) - Math.sin(beta));
    b.box([tx / 2, BT + 0.31, tz / 2], [0.1, 0.06, Math.hypot(tx, tz)], P.waterlooGold, {
      rot: [0, Math.atan2(tx, tz), 0],
      center: true,
    }); // cord across the board
    b.sphere([tx, BT - 0.05, tz], [0.26, 0.26, 0.26], P.waterlooGold); // knot on the corner
    b.box([tx, BT - 0.9, tz], [0.09, 0.88, 0.09], P.waterlooGold);
    b.frustum([tx, BT - 1.84, tz], [0.55, 1.0, 0.55], P.waterlooGold, { seg: 8 }); // tassel (chunky so it survives at site scale)
  }
}
