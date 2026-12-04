// AI 3D Design Studio — "Cursor for 3D" (Aug–Nov 2026): an agent writes Blender Python, runs it
// in a sandbox and streams back a playable 3D scene. A white sawtooth-roofed (north-light)
// workshop with a big open garage door revealing a glowing video wall (code pane + a live
// viewport), a little orange gantry crane lowering a low-poly icosphere onto a work table of
// primitives, and out front a GIANT porcelain Utah teapot on a pedestal with a wireframe-blue
// ring, next to a red/green/blue axis gizmo.
import { P } from './palette.js';

export const meta = { footprint: [10, 9], height: 9, title: 'AI 3D Design Studio' };

const WALL = P.brick;
const TRIM = '#efe9de';
const ROOF = P.roofSlate;
const ORANGE = '#ee8a2c'; // a nod to Blender
const PORCELAIN = '#f7f5f0';
const WIRE = '#3f7cf0';

// Orient a y-axis primitive (box / cyl / frustum / cone) from p0 to p1; d = [thickX, thickZ].
function along(b, kind, p0, p1, d, color, opts = {}) {
  const v = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const L = Math.hypot(v[0], v[1], v[2]);
  const u = v.map((x) => x / L);
  const rot = [Math.atan2(u[2], u[1]), 0, -Math.asin(u[0])];
  const c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
  return b[kind](c, [d[0], L, d[1]], color, { ...opts, rot, center: true });
}

export function build(b) {
  const G = 0.25;
  // ---- plinth + yard --------------------------------------------------------------------------------
  b.box([0, 0, 0], [10, 0.19, 9], P.stone);
  b.box([0, 0.19, 0], [9.8, 0.06, 8.8], P.cream, { mat: 'road' });

  // ---- the sawtooth workshop ------------------------------------------------------------------------
  const X0 = -4.75, X1 = 2.95, Z0 = -4.35, Z1 = -0.45;
  const XC = (X0 + X1) / 2, W = X1 - X0, ZC = (Z0 + Z1) / 2, Dp = Z1 - Z0;
  const WH = 4.5; // wall top
  const T = 0.3; // wall thickness
  const DX0 = -0.5, DX1 = 2.5, DH = 4.05; // garage opening (tall, so the screen wall shows from the road)
  // back + side walls
  b.box([XC, G, Z0 + T / 2], [W, WH - G, T], WALL);
  b.box([X0 + T / 2, G, ZC], [T, WH - G, Dp], WALL);
  b.box([X1 - T / 2, G, ZC], [T, WH - G, Dp], WALL);
  // front wall around the big door
  b.box([(X0 + DX0) / 2, G, Z1 - T / 2], [DX0 - X0, WH - G, T], WALL);
  b.box([(DX1 + X1) / 2, G, Z1 - T / 2], [X1 - DX1, WH - G, T], WALL);
  b.box([(DX0 + DX1) / 2, DH, Z1 - T / 2], [DX1 - DX0, WH - DH, T], WALL);
  b.box([XC, WH - 0.3, ZC], [W - 0.1, 0.3, Dp - 0.1], P.stone); // ceiling slab
  b.box([XC, G, ZC], [W - 0.2, 0.04, Dp - 0.2], P.concrete); // workshop floor
  // orange door frame + half-raised roller door
  b.box([DX0 - 0.1, G, Z1 + 0.04], [0.2, DH - G + 0.1, 0.12], TRIM);
  b.box([DX1 + 0.1, G, Z1 + 0.04], [0.2, DH - G + 0.1, 0.12], TRIM);
  b.box([(DX0 + DX1) / 2, DH, Z1 + 0.04], [DX1 - DX0 + 0.4, 0.2, 0.12], TRIM);
  // the roller door is fully rolled up into a slim drum under the head
  b.cyl([(DX0 + DX1) / 2, DH - 0.15, Z1 - 0.2], [0.3, DX1 - DX0, 0.3], P.steel, { rot: [0, 0, Math.PI / 2], center: true, seg: 12 });

  // the glowing video wall: a free-standing screen wall 1.45 m behind the door line, nudged left so
  // the road camera (yaw ~35) sees the whole live viewport through the opening, with the code pane
  // beside it (it is all in view from straight ahead)
  const SZ = -1.9; // bezel centre plane (front face at SZ + 0.04)
  const SX = 0.8;
  const PZ = SZ + 0.05; // panes: front face 0.03 proud of the bezel
  const LZ = SZ + 0.09; // details on the panes: front face 0.045 proud of the panes
  b.box([SX, G, SZ], [2.6, 0.2, 0.6], P.charcoal); // stand
  b.box([SX, 0.45, SZ], [3.2, 2.5, 0.08], P.ink); // bezel, y 0.45..2.95
  b.box([SX - 0.75, 1.5, PZ], [1.5, 1.35, 0.04], '#9fdcff', { mat: 'lit' }); // viewport sky
  b.box([SX - 0.75, 1.5, LZ], [1.5, 0.4, 0.05], '#7ccf6a', { mat: 'lit' }); // ground
  b.box([SX - 1.05, 1.9, LZ], [0.3, 0.3, 0.05], ORANGE, { mat: 'lit' }); // a player cube
  b.box([SX - 0.75, 0.55, PZ], [1.5, 0.85, 0.04], P.screen, { mat: 'lit' }); // timeline / stream
  b.box([SX + 0.8, 0.55, PZ], [1.4, 2.3, 0.04], '#24324a', { mat: 'lit' }); // code pane
  const code = [[0.9, '#7fd7ff'], [1.1, '#ffd27a'], [0.6, '#ff8ab0'], [1.0, '#9be37a'], [0.7, '#7fd7ff'], [1.15, '#ffd27a']];
  code.forEach(([w, c], i) => b.box([SX + 0.2 + w / 2, 2.6 - i * 0.32, LZ], [w, 0.09, 0.05], c, { mat: 'lit' }));

  // painted lintel band at the top of the brick walls
  b.box([XC, WH - 0.28, Z1 + 0.04], [W + 0.08, 0.28, 0.08], TRIM);
  b.box([XC, WH - 0.28, Z0 - 0.04], [W + 0.08, 0.28, 0.08], TRIM);
  b.box([X0 - 0.04, WH - 0.28, ZC], [0.08, 0.28, Dp], TRIM);
  b.box([X1 + 0.04, WH - 0.28, ZC], [0.08, 0.28, Dp], TRIM);
  // tall studio windows with pale frames
  const WX = (X0 + DX0) / 2 - 0.1;
  for (const dx of [-0.875, 0.875]) b.box([WX + dx, 0.75, Z1 + 0.03], [1.4, 3.2, 0.06], TRIM);
  b.windows({ at: [WX, 0.9, Z1 + 0.06], face: '+z', cols: 2, rows: 1, w: 1.15, h: 2.9, gapX: 0.6, color: P.warmLight });
  b.windows({ at: [X0, 1.1, ZC], face: '-x', cols: 2, rows: 1, w: 1.1, h: 2.4, gapX: 0.6, color: P.warmLight });
  b.box([X1 + 0.03, 0.95, ZC - 0.6], [0.06, 2.7, 1.45], TRIM);
  b.windows({ at: [X1 + 0.06, 1.1, ZC - 0.6], face: '+x', cols: 1, rows: 1, w: 1.2, h: 2.4, color: P.warmLight });
  b.box([X1 + 0.05, G, ZC + 1.15], [0.1, 2.3, 1.0], ORANGE); // side door
  // back: a window in each of the first two roof bays, a white-framed back door in the third,
  // downpipes under the sawtooth valleys
  const TWb = W / 3;
  b.windows({ at: [X0 + TWb, 1.4, Z0], face: '-z', cols: 2, rows: 1, w: 1.2, h: 1.8, gapX: TWb - 1.2, color: P.warmLight });
  const BDX = X0 + 2.5 * TWb;
  b.box([BDX, G, Z0 - 0.03], [1.4, 2.6, 0.06], TRIM); // door frame
  b.box([BDX, G, Z0 - 0.07], [1.05, 2.4, 0.06], P.slate); // door
  b.box([BDX, G + 2.75, Z0 - 0.06], [0.3, 0.14, 0.12], P.warmLight, { mat: 'lit' }); // lamp (on the wall)
  for (const x of [X0 + TWb, X0 + 2 * TWb]) b.box([x, G, Z0 - 0.06], [0.13, WH - G, 0.12], P.slate);

  // sawtooth roof: three teeth, ridges running front-to-back, glazing facing +x (north light)
  const N = 3, TW = W / N, TH = 2.4;
  const ang = Math.atan2(TH, TW), L = Math.hypot(TW, TH);
  for (let i = 0; i < N; i++) {
    const x0 = X0 + i * TW;
    b.wedge([x0 + TW / 2, WH, ZC], [Dp, TH, TW], WALL, { rot: [0, -Math.PI / 2, 0] });
    // roof sheet resting on the slope
    const off = 0.07;
    b.box([x0 + TW / 2 - Math.sin(ang) * off, WH + TH / 2 + Math.cos(ang) * off, ZC], [L + 0.12, 0.1, Dp + 0.3], ROOF, { rot: [0, 0, ang], center: true });
    // glazed north-light strip on the vertical face
    b.box([x0 + TW + 0.04, WH + 0.12, ZC], [0.08, TH - 0.35, Dp - 0.5], P.warmLight, { mat: 'win' });
  }

  // ---- the giant Utah teapot -------------------------------------------------------------------------
  const TX = -2.3, TZ = 2.6;
  b.cyl([TX, G, TZ], [3.4, 0.12, 3.4], P.concrete, { seg: 28 });
  b.cyl([TX, G + 0.12, TZ], [3.1, 0.58, 3.1], P.white, { seg: 28 });
  b.cyl([TX, G + 0.5, TZ], [3.16, 0.07, 3.16], WIRE, { seg: 28 });
  const TY = G + 0.7;
  b.cyl([TX, TY, TZ], [2.1, 0.22, 2.1], PORCELAIN, { seg: 24 }); // foot
  const BY = TY + 1.25; // body centre
  b.sphere([TX, BY, TZ], [3.6, 2.4, 3.6], PORCELAIN, { center: true, detail: 3, mat: 'shiny' });
  b.cyl([TX, BY - 0.08, TZ], [3.7, 0.16, 3.7], WIRE, { seg: 32, mat: 'lit' }); // the wireframe-blue ring
  b.cyl([TX, BY + 0.97, TZ], [2.05, 0.1, 2.05], PORCELAIN, { seg: 24 }); // lid rim
  b.dome([TX, BY + 1.02, TZ], [1.9, 0.58, 1.9], PORCELAIN, { mat: 'shiny' });
  b.cyl([TX, BY + 1.55, TZ], [0.17, 0.18, 0.17], PORCELAIN, { seg: 10 });
  b.sphere([TX, BY + 1.68, TZ], [0.42, 0.34, 0.42], PORCELAIN, { mat: 'shiny' }); // knob
  // spout: a tapered S rising to the right
  const s0 = [TX + 1.2, BY - 0.55, TZ], s1 = [TX + 2.4, BY + 0.35, TZ], s2 = [TX + 2.9, BY + 1.2, TZ];
  along(b, 'frustum', s0, s1, [1.0, 1.0], PORCELAIN, { seg: 16 });
  along(b, 'cyl', [s1[0] - 0.08, s1[1] - 0.1, TZ], s2, [0.46, 0.46], PORCELAIN, { seg: 14 });
  along(b, 'cyl', [s2[0] - 0.03, s2[1] - 0.05, TZ], [s2[0] + 0.07, s2[1] + 0.1, TZ], [0.58, 0.58], PORCELAIN, { seg: 14 });
  // handle
  b.torus([TX - 1.95, BY + 0.1, TZ], [1.45, 1.6, 0.34], PORCELAIN, { center: true });

  // axis gizmo (x red, y green, z blue)
  const g0 = [0.45, G, 2.85];
  b.sphere([g0[0], G, g0[2]], [0.32, 0.32, 0.32], P.white);
  b.cyl([g0[0], G + 0.15, g0[2]], [0.09, 1.0, 0.09], '#6cc04a', { seg: 8 });
  b.cone([g0[0], G + 1.15, g0[2]], [0.26, 0.36, 0.26], '#6cc04a', { seg: 8 });
  b.cyl([g0[0] + 0.6, G + 0.16, g0[2]], [0.09, 1.0, 0.09], '#e0473c', { rot: [0, 0, -Math.PI / 2], center: true, seg: 8 });
  b.cone([g0[0] + 1.28, G + 0.16, g0[2]], [0.26, 0.36, 0.26], '#e0473c', { rot: [0, 0, -Math.PI / 2], center: true, seg: 8 });
  b.cyl([g0[0], G + 0.16, g0[2] + 0.6], [0.09, 1.0, 0.09], WIRE, { rot: [Math.PI / 2, 0, 0], center: true, seg: 8 });
  b.cone([g0[0], G + 0.16, g0[2] + 1.28], [0.26, 0.36, 0.26], WIRE, { rot: [Math.PI / 2, 0, 0], center: true, seg: 8 });

  // ---- side yard: gantry crane over a work table of primitives -----------------------------------------
  const GX = 4.05, GZa = -3.3, GZb = 0.9, GT = 4.3;
  for (const z of [GZa, GZb]) {
    along(b, 'box', [GX - 0.75, G, z], [GX, GT, z], [0.16, 0.16], ORANGE);
    along(b, 'box', [GX + 0.75, G, z], [GX, GT, z], [0.16, 0.16], ORANGE);
    b.box([GX, G + 1.2, z], [1.1, 0.12, 0.12], ORANGE);
  }
  b.box([GX, GT - 0.1, (GZa + GZb) / 2], [0.3, 0.32, GZb - GZa + 0.5], ORANGE); // beam
  const TRZ = -1.0;
  b.box([GX, GT - 0.45, TRZ], [0.5, 0.36, 0.6], P.charcoal); // trolley
  b.box([GX, 2.55, TRZ], [0.04, GT - 0.45 - 2.55, 0.04], P.ink); // cable
  b.box([GX, 2.43, TRZ], [0.18, 0.12, 0.18], P.charcoal); // hook block
  b.sphere([GX, 1.95, TRZ], [0.95, 0.95, 0.95], '#9fd0ff', { center: true, detail: 0 }); // low-poly icosphere
  // the work table with a few primitives
  b.box([GX, G, -1.0], [1.3, 0.85, 2.6], P.wood);
  b.box([GX, G + 0.85, -1.0], [1.4, 0.08, 2.7], P.woodDark);
  const TT = G + 0.93;
  b.box([GX - 0.2, TT, -2.0], [0.42, 0.42, 0.42], P.white, { rot: [0, 0.4, 0] }); // the default cube
  b.cone([GX + 0.25, TT, -0.05], [0.4, 0.5, 0.4], ORANGE, { seg: 10 });
  b.cyl([GX - 0.25, TT, 0.0], [0.34, 0.36, 0.34], WIRE, { seg: 12 });

  // ---- yard details -----------------------------------------------------------------------------------
  b.box([SX, G, 1.9], [3.0, 0.03, 2.6], P.paper, { mat: 'road' }); // apron in front of the door
  for (const [x, z] of [[-4.45, -0.05], [4.4, 3.8]]) {
    b.box([x, G, z], [0.8, 0.5, 0.8], P.stone);
    b.sphere([x, G + 0.5, z], [0.95, 0.85, 0.95], P.leaf, { mat: 'leaf' });
  }
  b.box([2.9, G, 4.0], [1.8, 0.42, 0.55], P.wood); // bench
}
