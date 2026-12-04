// Enova Power — electric utility in Waterloo, intern Jan–Apr 2024.
// A small brick-and-concrete utility office with an orange accent and solar panels, next to a
// fenced substation (transformers with radiator fins, insulator stacks, a bus bar and a gantry
// fed by a lattice pylon), and the tall landmark: a slim wind turbine whose rotor spins.
import { P } from './palette.js';

export const meta = { footprint: [14, 12], height: 16, title: 'Enova Power' };

const ORANGE = '#e8772e';
const TGREEN = '#5f8a6c';
const TGREEN_D = '#4d7359';
const PORC = '#8a5442';
const WIRE = '#3a3d44';
const PANEL = '#3d5079';

// A thin box from p0 to p1 (struts, wires, slanted legs).
function beam(b, p0, p1, t, color, opts = {}) {
  const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  const u = d.map((v) => v / L);
  const rot = [Math.atan2(u[2], u[1]), 0, -Math.asin(u[0])];
  const c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
  return b.box(c, [t, L, t], color, { ...opts, rot, center: true });
}

export function build(b) {
  // ---- ground ------------------------------------------------------------------------------
  b.box([0, 0, 0], [14, 0.2, 12], P.stone);
  b.box([-3.85, 0.2, 5.05], [6.2, 0.05, 1.8], P.cream, { mat: 'road' }); // office forecourt
  b.box([3.5, 0.2, 5.2], [6.0, 0.05, 1.5], P.concrete, { mat: 'road' }); // service drive

  // ---- utility office (brick + concrete, 2 storeys) ------------------------------------------
  const OX = -3.9, OZ = 1.6, OW = 5.6, OD = 5.0;
  const of = OZ + OD / 2; // front face z = 4.1
  b.box([OX, 0.2, OZ], [OW + 0.1, 0.6, OD + 0.1], P.concrete); // base
  b.box([OX, 0.2, OZ], [OW, 6.0, OD], P.brick);
  b.box([OX, 3.1, OZ], [OW + 0.1, 0.3, OD + 0.1], P.concrete); // floor band
  b.box([OX, 6.0, OZ], [OW + 0.3, 0.45, OD + 0.3], P.concrete); // cornice
  b.box([OX, 6.1, OZ], [OW + 0.4, 0.16, OD + 0.4], ORANGE); // orange stripe
  // front: entrance bay + windows
  b.box([OX, 0.2, of + 0.12], [1.9, 2.95, 0.3], P.concrete);
  b.box([OX, 0.3, of + 0.3], [1.2, 2.3, 0.1], P.warmLight, { mat: 'win' }); // door glass
  b.box([OX, 2.85, of + 0.75], [2.4, 0.2, 1.3], ORANGE); // canopy
  b.windows({ at: [OX - 1.85, 1.05, of], face: '+z', cols: 2, rows: 1, w: 0.6, h: 1.6, gapX: 0.25, color: P.warmLight });
  b.windows({ at: [OX + 1.85, 1.05, of], face: '+z', cols: 2, rows: 1, w: 0.6, h: 1.6, gapX: 0.25, color: P.warmLight });
  b.windows({ at: [OX, 3.85, of], face: '+z', cols: 4, rows: 1, w: 0.85, h: 1.55, gapX: 0.45, color: P.warmLight });
  // sides + back
  b.windows({ at: [OX - OW / 2, 1.05, OZ], face: '-x', cols: 3, rows: 2, w: 0.8, h: 1.55, gapX: 0.6, gapY: 1.25, color: P.warmLight });
  b.windows({ at: [OX + OW / 2, 1.05, OZ], face: '+x', cols: 3, rows: 2, w: 0.8, h: 1.55, gapX: 0.6, gapY: 1.25, color: P.warmLight });
  b.windows({ at: [OX, 1.05, OZ - OD / 2], face: '-z', cols: 3, rows: 2, w: 0.8, h: 1.55, gapX: 0.8, gapY: 1.25, color: P.warmLight });
  // roof: solar panels + a small plant box
  for (const x of [-5.6, -3.9, -2.2]) b.wedge([x, 6.45, 1.0], [1.45, 0.55, 1.5], PANEL, { mat: 'shiny' });
  b.box([-4.9, 6.45, 3.0], [1.4, 0.6, 1.0], P.warmGray);

  // ---- wind turbine (the tall landmark) -----------------------------------------------------
  // hub at y 11.5; the rotor (tip radius 4.3) sweeps y 7.2..15.8, x -6.95..1.65 in the plane z -2.5
  const TX = -2.65, TZ = -3.8, HY = 11.5;
  b.cyl([TX, 0.2, TZ], [1.9, 0.3, 1.9], P.concrete, { seg: 12 });
  b.frustum([TX, 0.5, TZ], [1.1, 10.8, 1.1], P.paper, { seg: 12 }); // y 0.5..11.3
  b.capsule([TX, HY, TZ + 0.2], [1.05, 2.5, 1.05], P.paper, { rot: [Math.PI / 2, 0, 0], center: true }); // nacelle
  b.sphere([TX, HY + 0.65, TZ - 0.4], [0.3, 0.3, 0.3], P.red, { mat: 'blink', center: true }); // aviation light
  b.rig({ pivot: [TX, HY, TZ + 1.3], spin: 'z', speed: 0.8 }, (r) => {
    r.sphere([0, 0, 0], [0.75, 0.75, 0.75], P.paper, { center: true });
    r.cone([0, 0, 0.38], [0.6, 0.6, 0.6], ORANGE, { rot: [Math.PI / 2, 0, 0], center: true });
    for (let i = 0; i < 3; i++) {
      const t = (i * 2 * Math.PI) / 3 + 0.3;
      const dx = -Math.sin(t), dy = Math.cos(t);
      r.box([dx * 0.6, dy * 0.6, 0], [0.5, 0.7, 0.18], P.paper, { rot: [0, 0, t], center: true });
      r.pyramid([dx * 2.6, dy * 2.6, 0], [0.62, 3.4, 0.14], P.paper, { rot: [0, 0, t], center: true });
    }
  });

  // ---- substation yard ------------------------------------------------------------------------
  const X0 = 0.3, X1 = 6.7, Z0 = -2.6, Z1 = 4.4;
  b.box([(X0 + X1) / 2, 0.2, (Z0 + Z1) / 2], [X1 - X0, 0.04, Z1 - Z0], '#c9c1b2');

  // transformers
  for (const x of [2.0, 5.0]) {
    const z = -0.4;
    b.box([x, 0.24, z], [2.3, 0.16, 2.0], P.concrete);
    b.box([x, 0.4, z], [2.0, 1.9, 1.4], TGREEN); // body, top at 2.3
    for (let i = 0; i < 4; i++) b.box([x - 0.66 + i * 0.44, 0.55, z + 0.88], [0.1, 1.5, 0.4], TGREEN_D); // radiator fins
    for (const o of [-0.55, 0, 0.55]) b.frustum([x + o, 2.28, z + 0.2], [0.3, 0.64, 0.3], PORC, { seg: 8 });
    b.cyl([x, 2.5, z - 0.38], [0.46, 1.5, 0.46], TGREEN, { rot: [0, 0, Math.PI / 2], center: true, seg: 12 }); // conservator
  }

  // row of insulator posts carrying a bus bar
  for (const x of [1.9, 3.5, 5.1]) {
    const z = 2.3;
    b.box([x, 0.24, z], [0.3, 1.3, 0.3], P.steel);
    b.cyl([x, 1.54, z], [0.13, 0.95, 0.13], PORC, { seg: 8 });
    for (let k = 0; k < 3; k++) b.cyl([x, 1.66 + k * 0.27, z], [0.4, 0.07, 0.4], PORC, { seg: 10 });
  }
  b.cyl([3.5, 2.56, 2.3], [0.16, 3.9, 0.16], P.steel, { rot: [0, 0, Math.PI / 2], center: true, seg: 8 });

  // gantry at the back of the yard, with droppers to the transformers
  for (const x of [0.9, 6.1]) b.box([x, 0.24, -2.0], [0.26, 5.0, 0.26], P.steel);
  b.box([3.5, 5.0, -2.0], [5.5, 0.3, 0.3], P.steel);
  for (const x of [2.0, 5.0]) {
    b.cyl([x, 4.3, -2.0], [0.12, 0.72, 0.12], PORC, { seg: 8 });
    b.cyl([x, 4.42, -2.0], [0.34, 0.07, 0.34], PORC, { seg: 10 });
    b.cyl([x, 4.7, -2.0], [0.34, 0.07, 0.34], PORC, { seg: 10 });
    beam(b, [x, 4.32, -2.0], [x, 2.92, -0.2], 0.06, WIRE);
  }

  // chain-link fence: posts + rails
  const posts = [
    [X0, Z0], [2.43, Z0], [4.57, Z0], [X1, Z0],
    [X0, Z1], [2.43, Z1], [4.57, Z1], [X1, Z1],
    [X0, -0.27], [X0, 2.07], [X1, -0.27], [X1, 2.07],
  ];
  for (const [x, z] of posts) b.box([x, 0.2, z], [0.1, 1.9, 0.1], P.steel);
  for (const [y, t] of [[1.0, 0.06], [1.95, 0.08]]) {
    b.box([(X0 + X1) / 2, y, Z1], [X1 - X0, t, t], P.steel);
    b.box([(X0 + X1) / 2, y, Z0], [X1 - X0, t, t], P.steel);
    b.box([X0, y, (Z0 + Z1) / 2], [t, t, Z1 - Z0], P.steel);
    b.box([X1, y, (Z0 + Z1) / 2], [t, t, Z1 - Z0], P.steel);
  }
  b.box([1.4, 0.9, Z1 + 0.045], [0.55, 0.55, 0.04], P.waterlooGold); // danger plate hung on the lower rail (left of the van, so it shows)

  // ---- lattice pylon, back-right, with two lines into the gantry -------------------------------
  const PX = 5.6, PZ = -4.75, PT = 8.0;
  const hw = (y) => 0.8 - (0.8 - 0.24) * ((y - 0.2) / (PT - 0.2));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    beam(b, [PX + sx * 0.8, 0.2, PZ + sz * 0.8], [PX + sx * 0.24, PT, PZ + sz * 0.24], 0.13, P.steel);
  }
  // X bracing on every face (lower panel), zig-zag above
  const yA = 0.2, yB = 4.2, yC = 7.0;
  for (const [ax, az] of [[1, 0], [0, 1]]) {
    for (const s of [-1, 1]) {
      // face whose normal is (ax*s, az*s); along-face axis is the other one
      const n = (y) => [PX + ax * s * hw(y), PZ + az * s * hw(y)];
      const along = (y, k) => [az * k * hw(y), ax * k * hw(y)];
      const p = (y, k) => {
        const [nx, nz] = n(y);
        const [dx, dz] = along(y, k);
        return [nx + dx, y, nz + dz];
      };
      beam(b, p(yA, -1), p(yB, 1), 0.07, P.steel);
      beam(b, p(yA, 1), p(yB, -1), 0.07, P.steel);
      beam(b, p(yB, s), p(yC, -s), 0.07, P.steel);
    }
  }
  b.box([PX, 7.0, PZ], [2.7, 0.16, 0.16], P.steel); // lower cross-arm
  b.box([PX, PT - 0.1, PZ], [1.7, 0.16, 0.16], P.steel); // upper cross-arm
  b.pyramid([PX, PT - 0.05, PZ], [0.5, 1.1, 0.5], P.steel);
  b.sphere([PX, PT + 1.1, PZ], [0.26, 0.26, 0.26], P.red, { mat: 'blink', center: true }); // tip light
  for (const x of [PX - 1.2, PX + 1.2]) {
    b.cyl([x, 6.45, PZ], [0.12, 0.55, 0.12], PORC, { seg: 8 });
    b.cyl([x, 6.55, PZ], [0.3, 0.06, 0.3], PORC, { seg: 10 });
  }
  beam(b, [PX - 1.2, 6.47, PZ], [2.0, 5.3, -2.0], 0.06, WIRE);
  beam(b, [PX + 1.2, 6.47, PZ], [5.0, 5.3, -2.0], 0.06, WIRE);

  // ---- utility van on the service drive ------------------------------------------------------
  const VX = 4.3, VZ = 5.25;
  b.box([VX - 0.35, 0.5, VZ], [2.0, 1.6, 1.35], P.paper);
  b.box([VX + 1.0, 0.5, VZ], [0.85, 1.2, 1.35], P.paper);
  b.box([VX + 0.04, 0.95, VZ], [2.86, 0.22, 1.39], ORANGE);
  b.box([VX + 1.44, 1.2, VZ], [0.06, 0.42, 1.15], P.coolLight, { mat: 'win' });
  b.box([VX + 1.0, 1.2, VZ + 0.69], [0.6, 0.4, 0.06], P.coolLight, { mat: 'win' });
  for (const x of [VX - 0.75, VX + 0.95]) b.cyl([x, 0.57, VZ], [0.62, 1.45, 0.62], P.charcoal, { rot: [Math.PI / 2, 0, 0], center: true, seg: 12 });
  b.box([VX - 0.35, 2.1, VZ], [1.8, 0.08, 0.45], P.steel); // ladder
  b.cyl([VX + 1.0, 1.7, VZ], [0.2, 0.15, 0.2], ORANGE, { mat: 'blink', seg: 8 });

  // ---- greenery ---------------------------------------------------------------------------------
  for (const x of [-6.2, -1.6]) b.sphere([x, 0.2, 5.1], [0.9, 0.8, 0.9], P.leafDark, { mat: 'leaf' });
  for (const [x, z, h] of [[-6.2, -2.6, 3.2], [-6.0, -5.1, 2.6]]) {
    b.cyl([x, 0.2, z], [0.22, 0.6, 0.22], P.trunk, { seg: 6 });
    b.cone([x, 0.6, z], [1.5, h, 1.5], P.pine, { mat: 'conifer', seg: 8 });
  }
}
