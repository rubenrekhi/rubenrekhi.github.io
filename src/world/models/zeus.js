// Zeus — Ruben's open-source, task-agnostic agent harness (Aug 2026).
// A little Greek temple of warm marble: a three-step stylobate, a full peristyle of columns,
// a cella with a glowing doorway, an entablature with a thin gold band and a triangular
// pediment. The hero: a big golden lightning bolt striking the roof ridge. Out front, a
// fire altar and two tripod torches; cypresses stand guard at the back corners.
import { P } from './palette.js';

export const meta = { footprint: [10, 8], height: 9, title: 'Zeus' };

const MARBLE = '#f1ece1';
const MARBLE_2 = '#e7e0d1'; // slightly deeper marble for steps / cella
const TYMPANUM = '#9fb6c9'; // painted blue-grey tympanum, as the Greeks did
const BOLT = '#ffd23f';
const BOLT_CORE = '#fff1a8';
const FLAME = '#ff9a3c';
const FLAME_CORE = '#ffd45a';
const BRONZE = '#b07a3e';

/** A thin box from point a to point b in the XY plane (at depth z), with thickness t. */
function strut(b, a, c, z, t, d, color, opts = {}) {
  const dx = c[0] - a[0];
  const dy = c[1] - a[1];
  const len = Math.hypot(dx, dy) + (opts.extend ?? t * 0.5);
  const ang = Math.atan2(-dx, dy);
  b.box([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, z], [t, len, d], color, { ...opts, rot: [0, 0, ang], center: true });
}

export function build(b) {
  // ---- plinth + front walk -----------------------------------------------------------------
  b.box([0, 0, 0], [10, 0.2, 8], P.stone);
  b.box([0, 0.2, 3.35], [2.6, 0.04, 1.3], P.cream, { mat: 'road' });

  // ---- stylobate: three marble steps -------------------------------------------------------
  const ZC = -0.55; // temple centre (z)
  b.box([0, 0.2, ZC], [8.6, 0.25, 6.7], MARBLE_2);
  b.box([0, 0.45, ZC], [8.0, 0.25, 6.1], MARBLE);
  b.box([0, 0.7, ZC], [7.4, 0.25, 5.5], MARBLE_2);
  const FL = 0.95; // floor of the temple

  const CAP = 3.95; // top of the column capitals

  // ---- cella (inner room) with a glowing doorway -------------------------------------------
  const CZ1 = 1.2; // cella front wall
  b.box([0, FL, -0.6], [4.6, CAP - FL, 3.6], P.cream);
  b.box([0, FL, CZ1 + 0.03], [1.7, 2.4, 0.08], P.gold, { mat: 'shiny' }); // gold door frame
  // lamp-lit interior seen through the open doorway (always glowing, never half-dark)
  b.box([0, FL, CZ1 + 0.1], [1.26, 2.2, 0.06], '#ffcf72', { mat: 'lit' });
  // two bronze door leaves swung wide open, hinged at the jambs (kept clear of the columns)
  for (const s of [-1, 1]) {
    const phi = 0.19;
    b.box([s * (0.66 + 0.3 * Math.cos(phi)), FL + 0.02 + 1.1, CZ1 + 0.1 + 0.3 * Math.sin(phi)], [0.6, 2.2, 0.06], BRONZE, {
      rot: [0, -s * phi, 0], center: true, mat: 'shiny',
    });
  }
  b.box([0, FL + 2.4, CZ1 + 0.03], [2.0, 0.2, 0.14], MARBLE); // lintel

  // ---- the peristyle -----------------------------------------------------------------------
  const column = (x, z) => {
    b.cyl([x, FL, z], [0.78, 0.14, 0.78], MARBLE, { seg: 12 });
    b.cyl([x, FL + 0.14, z], [0.6, CAP - FL - 0.34, 0.6], MARBLE, { seg: 12 });
    b.box([x, CAP - 0.2, z], [0.82, 0.2, 0.82], MARBLE);
  };
  const XS = [-3.25, -1.95, -0.65, 0.65, 1.95, 3.25];
  const ZF = 1.75;
  const ZB = -2.85;
  for (const x of XS) column(x, ZF); // front six
  for (const z of [0.6, -0.55, -1.7, ZB]) {
    column(-3.25, z);
    column(3.25, z);
  }
  for (const x of [-1.95, -0.65, 0.65, 1.95]) column(x, ZB); // back

  // ---- entablature -------------------------------------------------------------------------
  const EZ = (ZF + ZB) / 2; // -0.55
  b.box([0, CAP, EZ], [7.3, 0.36, 5.4], MARBLE); // architrave
  b.box([0, CAP + 0.31, EZ], [7.36, 0.1, 5.46], P.gold, { mat: 'shiny' }); // thin gold band
  b.box([0, CAP + 0.41, EZ], [7.3, 0.3, 5.4], MARBLE_2); // frieze
  b.box([0, CAP + 0.71, EZ], [7.7, 0.16, 5.8], MARBLE); // cornice
  const PB = CAP + 0.87; // pediment base

  // ---- pediment + roof (ridge along z, gables face front/back) ----------------------------
  const PH = 1.15;
  const PW = 7.7;
  const PD = 5.8;
  b.roof([0, PB + PH / 2, EZ], [PD, PH, PW], MARBLE, { rot: [0, Math.PI / 2, 0], center: true });
  const APEX = PB + PH;
  const ZG = EZ + PD / 2; // front gable plane (2.35)
  // painted tympanum inset, front and back
  const TH = 0.86;
  const TB = PB + 0.12;
  const TW = (TH / PH) * PW;
  for (const s of [1, -1]) {
    b.roof([0, TB + TH / 2, EZ + s * (PD / 2 + 0.035)], [0.07, TH, TW], TYMPANUM, { rot: [0, Math.PI / 2, 0], center: true });
  }
  // a small golden zig-zag relief in the tympanum, echoing the hero bolt
  {
    const rz = ZG + 0.07 + 0.03; // on the tympanum face (z 2.42), 0.06 deep
    const o = (p) => [p[0], TB + p[1]];
    strut(b, o([0.2, 0.68]), o([-0.1, 0.38]), rz, 0.13, 0.06, BOLT, { mat: 'lit', extend: 0.06 });
    strut(b, o([-0.18, 0.38]), o([0.2, 0.38]), rz, 0.1, 0.06, BOLT, { mat: 'lit', extend: 0 });
    strut(b, o([0.12, 0.38]), o([-0.12, 0.06]), rz, 0.11, 0.06, BOLT, { mat: 'lit', extend: 0.04 });
  }
  // gold ridge line
  b.box([0, APEX - 0.06, EZ], [0.14, 0.12, PD - 0.1], P.gold, { mat: 'shiny' });
  // gold acroteria on the corners
  for (const x of [-PW / 2 + 0.2, PW / 2 - 0.2]) {
    for (const z of [ZG - 0.15, EZ - PD / 2 + 0.15]) b.cone([x, PB, z], [0.32, 0.42, 0.32], P.gold, { seg: 8, mat: 'shiny' });
  }

  // ---- the lightning bolt ------------------------------------------------------------------
  // Drawn as a classic zig-zag icon (tip at the origin, pointing down), tilted a little so it
  // comes in from the upper right, and planted on the roof ridge.
  const BZ = 1.0; // plane of the bolt, over the ridge
  const TILT = -0.14;
  const S = 1.05;
  const tx = (p) => [
    S * (p[0] * Math.cos(TILT) - p[1] * Math.sin(TILT)),
    APEX + 0.02 + S * (p[0] * Math.sin(TILT) + p[1] * Math.cos(TILT)),
  ];
  const BD = 0.5; // bolt depth
  // upper stroke
  strut(b, tx([0.62, 2.72]), tx([-0.2, 1.32]), BZ, 0.8, BD, BOLT, { mat: 'lit', extend: 0.04 });
  // the jog
  strut(b, tx([-0.5, 1.36]), tx([0.82, 1.36]), BZ, 0.52, BD, BOLT, { mat: 'lit', extend: 0 });
  // lower stroke tapers to the tip (a flattened pyramid pointing down)
  {
    const a = tx([0.62, 1.5]);
    const c = tx([0, 0]);
    const dx = c[0] - a[0];
    const dy = c[1] - a[1];
    b.pyramid([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, BZ], [0.85, Math.hypot(dx, dy), BD], BOLT, {
      mat: 'lit', center: true, rot: [0, 0, Math.atan2(-dx, dy)],
    });
  }
  // bright core on the upper stroke
  strut(b, tx([0.56, 2.5]), tx([-0.08, 1.5]), BZ + BD / 2 + 0.02, 0.18, 0.12, BOLT_CORE, { mat: 'lit', extend: 0 });
  // sparks where it strikes
  const tip = tx([0, 0]);
  for (const [dx, dy] of [[-0.75, 0.2], [0.75, 0.28], [-0.45, 0.6], [0.5, 0.65]]) {
    strut(b, [tip[0], tip[1] + 0.06], [tip[0] + 0.7 * dx, tip[1] + 0.7 * dy], BZ + 0.2, 0.14, 0.14, BOLT, { mat: 'lit', extend: 0 });
  }
  // a bright flash where it strikes the ridge
  b.sphere([tip[0], APEX - 0.08, BZ], [0.5, 0.3, 0.5], BOLT_CORE, { mat: 'lit' });

  // ---- fire altar out front ----------------------------------------------------------------
  const AZ = 3.35;
  b.box([0, 0.24, AZ], [1.5, 0.62, 0.8], MARBLE);
  b.box([0, 0.58, AZ], [1.56, 0.08, 0.86], P.gold, { mat: 'shiny' });
  b.box([0, 0.86, AZ], [1.7, 0.12, 0.96], MARBLE_2);
  b.frustum([0, 0.98 + 0.17, AZ], [0.9, 0.34, 0.9], BRONZE, { rot: [Math.PI, 0, 0], center: true, mat: 'shiny', seg: 12 });
  b.cone([0, 1.12, AZ], [0.62, 0.8, 0.62], FLAME, { mat: 'lit', seg: 8 });
  b.cone([0.02, 1.12, AZ + 0.05], [0.36, 1.0, 0.36], FLAME_CORE, { mat: 'lit', seg: 8 });

  // ---- amphorae flanking the altar ----------------------------------------------------------
  for (const [x, r] of [[-1.55, 0.2], [1.6, -0.3]]) {
    b.cyl([x, 0.2, AZ], [0.3, 0.14, 0.3], P.terracotta, { seg: 10 });
    b.sphere([x, 0.3, AZ], [0.56, 0.66, 0.56], P.terracotta, { rot: [0, r, 0] });
    b.cyl([x, 0.6, AZ], [0.6, 0.1, 0.6], P.ink, { seg: 12 }); // black-figure band
    b.cyl([x, 0.9, AZ], [0.2, 0.26, 0.2], P.terracotta, { seg: 10 });
    b.cyl([x, 1.14, AZ], [0.32, 0.07, 0.32], P.terracotta, { seg: 10 });
  }

  // ---- tripod torches at the front corners --------------------------------------------------
  for (const x of [-4.4, 4.4]) {
    b.cyl([x, 0.2, AZ], [0.5, 0.12, 0.5], MARBLE_2, { seg: 8 });
    b.cyl([x, 0.32, AZ], [0.12, 1.5, 0.12], BRONZE, { seg: 6, mat: 'shiny' });
    // three splayed bronze legs at 120 degrees: feet on the plinth, tops under the bowl
    const LT = 0.2, LL = 1.66;
    const rc = 0.13 + (LL / 2) * Math.sin(LT); // radius of the leg's centre
    for (let k = 0; k < 3; k++) {
      const a = Math.PI / 2 + (k * 2 * Math.PI) / 3;
      b.box([x + rc * Math.cos(a), 0.2 + (LL / 2) * Math.cos(LT), AZ - rc * Math.sin(a)], [0.06, LL, 0.06], BRONZE, {
        rot: [0, a, LT], center: true, mat: 'shiny',
      });
    }
    b.frustum([x, 1.82 + 0.16, AZ], [0.6, 0.32, 0.6], BRONZE, { rot: [Math.PI, 0, 0], center: true, mat: 'shiny', seg: 10 });
    b.cone([x, 1.96, AZ], [0.42, 0.78, 0.42], FLAME, { mat: 'lit', seg: 8 });
  }

  // ---- cypresses at the back corners -------------------------------------------------------
  for (const x of [-4.62, 4.62]) {
    b.cyl([x, 0.2, -3.55], [0.14, 0.4, 0.14], P.trunk, { seg: 6 });
    b.capsule([x, 0.45, -3.55], [0.66, 1.8, 0.66], P.pine, { mat: 'conifer' });
    b.cone([x, 1.65, -3.55], [0.62, 1.5, 0.62], P.pine, { mat: 'conifer', seg: 10 }); // tapering tip
  }
}
