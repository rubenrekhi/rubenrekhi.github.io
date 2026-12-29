// Toy cars for the maquette city: chunky die-cast models built from bevelled side-profile
// extrusions (wheel arches cut into the profile), a glass cabin framed by painted pillars and roof,
// rounded bumpers, chrome trim and lathe-turned tyres on alloy rims. Smooth-shaded (creased
// normals) so the clearcoat paint picks up the environment map.
//
// Each car type is ONE merged geometry with per-vertex colours and a `mark` attribute that the car
// material (vehicles.js) turns into a surface:
//   0 trim (vertex colour, satin plastic)    1 paint (per-car colour, clearcoat)
//   2 headlight lens    3 tail / brake lens   4 neon accent    5 sign (cab roof sign, bus destination)
//   6 glass    7 chrome    8 tyre rubber    9 bus window glass (lit at night)    10 reversing light
//   11 alloy (per-instance rim colour, metallic)
// Local frame: +z is the front, +y up, ground at y = 0. The car's left side is +x (right = −x).
import { BufferGeometry, Shape, ExtrudeGeometry, LatheGeometry, CylinderGeometry, TorusGeometry, BoxGeometry, Vector2, Vector3, Matrix4, Float32BufferAttribute, Color, SRGBColorSpace } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { P } from './models/palette.js';

export const MARK = { trim: 0, paint: 1, head: 2, tail: 3, neon: 4, sign: 5, glass: 6, chrome: 7, tyre: 8, cabin: 9, rev: 10, alloy: 11 };

const C = {
  trim: '#2a2d33',
  under: '#17181c',
  well: '#141518',
  glass: '#18222c',
  chrome: '#e2e5ea',
  head: '#f6f3ea',
  tail: '#b3241d',
  rev: '#f2f2f2',
  neon: '#8a2bff',
  sign: '#ffe7a3',
  plate: '#f2efe6',
  white: '#ffffff',
};

const _c = new Color();

// ---------------------------------------------------------------- geometry kit

/**
 * Closed side profile in the (z, y) plane. pts: [[z, y, filletRadius], ...] counter-clockwise,
 * starting at the rear-bottom corner, so the edge 0 → 1 is the (flat) bottom. arches: wheel arches
 * cut into that bottom edge, [{ z, y, r }] (circle centre and radius).
 */
function profileShape(pts, arches = []) {
  const n = pts.length;
  const fil = pts.map(([z, y, r = 0], i) => {
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    const la = Math.hypot(a[0] - z, a[1] - y);
    const lb = Math.hypot(b[0] - z, b[1] - y);
    const t = Math.min(r, la * 0.48, lb * 0.48);
    return {
      z,
      y,
      t,
      a: [z + ((a[0] - z) / la) * t, y + ((a[1] - y) / la) * t],
      b: [z + ((b[0] - z) / lb) * t, y + ((b[1] - y) / lb) * t],
    };
  });
  const s = new Shape();
  const corner = (f) => {
    if (f.t > 1e-4) {
      s.lineTo(f.a[0], f.a[1]);
      s.quadraticCurveTo(f.z, f.y, f.b[0], f.b[1]);
    } else s.lineTo(f.z, f.y);
  };
  // start at corner 0's fillet so the outline never repeats its first point
  const f0 = fil[0];
  if (f0.t > 1e-4) {
    s.moveTo(f0.a[0], f0.a[1]);
    s.quadraticCurveTo(f0.z, f0.y, f0.b[0], f0.b[1]);
  } else s.moveTo(f0.z, f0.y);
  const by = pts[0][1];
  for (const ar of [...arches].sort((p, q) => p.z - q.z)) {
    const dy = by - ar.y;
    const dx = Math.sqrt(Math.max(0, ar.r * ar.r - dy * dy));
    s.lineTo(ar.z - dx, by);
    s.absarc(ar.z, ar.y, ar.r, Math.atan2(dy, -dx), Math.atan2(dy, dx), true);
  }
  for (let i = 1; i < n; i++) corner(fil[i]);
  return s; // closes back to corner 0 by itself
}

class Kit {
  constructor() {
    this.parts = [];
  }

  /** Add any geometry with a colour and a mark; normals are smoothed below the crease angle (radians). */
  add(geo, color, mark = MARK.trim, crease = 0.8) {
    geo.clearGroups();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position') geo.deleteAttribute(k);
    const g = toCreasedNormals(geo.index ? geo.toNonIndexed() : geo, crease);
    const n = g.attributes.position.count;
    _c.set(color);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = _c.r;
      col[i * 3 + 1] = _c.g;
      col[i * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    g.setAttribute('mark', new Float32BufferAttribute(new Float32Array(n).fill(mark), 1));
    this.parts.push(g);
    return g;
  }

  /** Rounded box centred at (x, y, z), size (w, h, d), optional rotation about x (pitch). */
  rbox(x, y, z, w, h, d, r, color, mark = MARK.trim, { rx = 0, ry = 0, seg = 1 } = {}) {
    r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    const g = r > 0.006 ? new RoundedBoxGeometry(w, h, d, seg, r) : new BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    return this.add(g, color, mark, 1.0);
  }

  /** The same part at +x and −x. */
  pair(x, fn) {
    fn(x);
    fn(-x);
  }

  /** Bevelled side-profile extrusion across the car (see profileShape), `width` overall. */
  side(pts, { width, bevel = 0.2, size = 0.1, segs = 3, curve = 6, arches = [], x = 0, color = C.white, mark = MARK.paint, crease = 0.8 }) {
    const depth = Math.max(0.01, width - 2 * bevel);
    const g = new ExtrudeGeometry(profileShape(pts, arches), {
      depth,
      steps: 1,
      curveSegments: curve,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: size,
      bevelSegments: segs,
    });
    g.rotateY(-Math.PI / 2); // shape x → car z, extrusion → car −x
    g.translate(x + depth / 2, 0, 0);
    return this.add(g, color, mark, crease);
  }

  /**
   * Faceted hull through mirrored cross-sections. stations: [[z, [x, y], ...]], front to back, each half
   * outline running from the belly to the centreline (x = 0); the belly and both ends are closed.
   */
  loft(stations, color, mark) {
    const rings = stations.map(([z, ...half]) => {
      const left = half.map(([x, y]) => [x, y, z]);
      const right = half.slice(0, -1).reverse().map(([x, y]) => [-x, y, z]);
      return [...left, ...right]; // belly left, up over the top, down to belly right
    });
    const pos = [];
    const tri = (a, b, c) => pos.push(...a, ...b, ...c);
    const n = rings[0].length;
    for (let i = 0; i < rings.length - 1; i++) {
      const a = rings[i];
      const b = rings[i + 1];
      for (let q = 0; q < n; q++) {
        const r = (q + 1) % n;
        tri(a[q], b[q], b[r]);
        tri(a[q], b[r], a[r]);
      }
    }
    const f = rings[0];
    const e = rings[rings.length - 1];
    for (let q = 1; q < n - 1; q++) {
      tri(f[0], f[q], f[q + 1]);
      tri(e[0], e[q + 1], e[q]);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    return this.add(g, color, mark, 0.35);
  }

  /** Straight bar from a to b ([x, y, z]), `w` wide and `h` high across its length. */
  bar(a, b, w, h, color, mark) {
    const d = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const g = new BoxGeometry(w, h, d.length());
    g.applyMatrix4(new Matrix4().lookAt(d, new Vector3(), new Vector3(0, 1, 0)));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return this.add(g, color, mark, 0.3);
  }

  /** Flat (unbevelled) profile slab across the car: side windows, stripes, seams (both sides at once). */
  flat(pts, width, color, mark = MARK.trim, x = 0) {
    const g = new ExtrudeGeometry(new Shape(pts.map(([z, y]) => new Vector2(z, y))), { depth: width, bevelEnabled: false, curveSegments: 1 });
    g.rotateY(-Math.PI / 2);
    g.translate(x + width / 2, 0, 0);
    return this.add(g, color, mark, 0.3);
  }

  /** Thin panel lying on a sloped face from (z0, y0) to (z1, y1), given in profile order (outward normal (dy, −dz)). */
  slope(z0, y0, z1, y1, { x = 0, w, t = 0.05, inset = 0.06, out = 0, r = 0.025, color, mark }) {
    const dz = z1 - z0;
    const dy = y1 - y0;
    const L = Math.hypot(dz, dy);
    const uz = dz / L;
    const uy = dy / L;
    const len = Math.max(0.05, L - 2 * inset);
    r = Math.min(r, t / 2 - 1e-3, w / 2 - 1e-3);
    const g = r > 0.006 ? new RoundedBoxGeometry(w, len, t, 1, r) : new BoxGeometry(w, len, t);
    g.rotateX(Math.atan2(uz, uy)); // local y along the slope, local z along the outward normal
    g.translate(x, (y0 + y1) / 2 - uz * out, (z0 + z1) / 2 + uy * out);
    return this.add(g, color, mark, 1.0);
  }

  /** Dark liners in the wheel arches (so you can't see through the car above the wheels). */
  wells(arches, by, width, size, x = 0) {
    for (const ar of arches) {
      const R = ar.r - size - 0.015;
      const dy = by - ar.y;
      const dx = Math.sqrt(Math.max(0, R * R - dy * dy));
      const s = new Shape();
      s.moveTo(ar.z + dx, by);
      s.absarc(ar.z, ar.y, R, Math.atan2(dy, dx), Math.atan2(dy, -dx), false);
      const g = new ExtrudeGeometry(s, { depth: width, bevelEnabled: false, curveSegments: 8 });
      g.rotateY(-Math.PI / 2);
      g.translate(x + width / 2, 0, 0);
      this.add(g, C.well, MARK.trim, 0.6);
    }
  }

  cylZ(x, y, z, r, len, color, mark) {
    return this.add(new CylinderGeometry(r, r, len, 10).rotateX(Math.PI / 2).translate(x, y, z), color, mark, 0.9);
  }

  geometry() {
    const g = mergeGeometries(this.parts, false);
    g.computeBoundingSphere();
    return g;
  }
}

/** Wheels: front pair first (left +x, right −x), then the rear pair. */
function wheelSet(zf, zr, tx, r, w) {
  const out = [];
  for (const [z, front] of [
    [zf, true],
    [zr, false],
  ]) {
    for (const s of [1, -1]) out.push({ x: tx * s, y: r, z, r, w, front });
  }
  return out;
}

// ---------------------------------------------------------------- shared details

/** Glass cabin with painted roof and pillars. g: [[z, y, r] x4] rear-base, front-base, roof-front, roof-rear. */
function cabin(k, g, { width, roofT = 0.12, bz = null, aW = 0.16, cW = 0.18, bevel = 0.1, size = 0.06 }) {
  k.side(g, { width, bevel, size, segs: 2, curve: 5, color: C.glass, mark: MARK.glass });
  const [rb, fb, rf, rr] = g;
  const top = rf[1];
  const roofLen = rf[0] - rr[0] + 0.32;
  k.rbox(0, top + size, (rf[0] + rr[0]) / 2, width + 0.06, roofT, roofLen, 0.05, C.white, MARK.paint, { seg: 2 });
  const px = width / 2 - 0.05;
  const out = size + 0.025;
  k.pair(px, (x) => {
    k.slope(fb[0], fb[1], rf[0], rf[1], { x, w: aW, t: 0.08, inset: 0, out, color: C.white, mark: MARK.paint });
    k.slope(rr[0], rr[1], rb[0], rb[1], { x, w: cW, t: 0.08, inset: 0, out, color: C.white, mark: MARK.paint });
  });
  if (bz !== null) k.rbox(0, (fb[1] + top) / 2 + 0.03, bz, width + 0.05, top - fb[1] + 0.02, 0.17, 0.04, C.white, MARK.paint);
}

function lightsFront(k, x, y, z, w = 0.5, h = 0.2, d = 0.16) {
  k.pair(x, (xx) => k.rbox(xx, y, z, w, h, d, 0.07, C.head, MARK.head));
}

function lightsRear(k, x, y, z, w = 0.5, h = 0.2, d = 0.14, rev = null) {
  k.pair(x, (xx) => k.rbox(xx, y, z, w, h, d, 0.06, C.tail, MARK.tail));
  if (rev) k.pair(rev[0], (xx) => k.rbox(xx, rev[1], z - 0.005, 0.18, 0.13, d, 0.04, C.rev, MARK.rev));
}

function bumper(k, z, y, w, h = 0.34, d = 0.36, color = C.trim, mark = MARK.trim) {
  k.rbox(0, y, z, w, h, d, 0.13, color, mark, { seg: 2 });
}

function plate(k, z, y) {
  k.rbox(0, y, z, 0.64, 0.2, 0.04, 0.012, C.plate, MARK.trim);
}

function grille(k, z, y, w, h, chromeFrame = true) {
  if (chromeFrame) k.rbox(0, y, z - 0.01, w + 0.1, h + 0.08, 0.1, 0.045, C.chrome, MARK.chrome);
  k.rbox(0, y, z, w, h, 0.12, 0.04, C.under, MARK.trim);
}

function mirrors(k, x, y, z, color = C.white, mark = MARK.paint, size = [0.26, 0.17, 0.22]) {
  k.pair(x, (xx) => k.rbox(xx, y, z, size[0], size[1], size[2], 0.05, color, mark));
}

function handles(k, x, y, zs) {
  for (const z of zs) k.pair(x, (xx) => k.rbox(xx, y, z, 0.05, 0.05, 0.22, 0.018, C.chrome, MARK.chrome));
}

/** Door shut lines on both flanks: [z, y0, y1] each. */
function seams(k, width, list) {
  for (const [z, y0, y1] of list) k.flat([[z - 0.011, y0], [z + 0.011, y0], [z + 0.011, y1], [z - 0.011, y1]], width + 0.012, C.under);
}

// ---------------------------------------------------------------- car types

function sedan({ cab = false } = {}) {
  const k = new Kit();
  const W = 2.6;
  const S = 0.12;
  const ar = [
    { z: 1.8, y: 0.5, r: 0.84 },
    { z: -1.8, y: 0.5, r: 0.84 },
  ];
  const body = [
    [-2.8, 0.42, 0.12],
    [2.8, 0.42, 0.12],
    [2.9, 0.95, 0.34],
    [2.64, 1.32, 0.3],
    [1.08, 1.47, 0.16],
    [-1.74, 1.49, 0.16],
    [-2.76, 1.43, 0.3],
    [-2.9, 0.9, 0.34],
  ];
  k.side(body, { width: W, bevel: 0.22, size: S, arches: ar });
  k.wells(ar, 0.42, 2.06, S);
  cabin(
    k,
    [
      [-1.9, 1.38, 0],
      [1.16, 1.38, 0],
      [0.18, 2.16, 0.2],
      [-1.16, 2.16, 0.2],
    ],
    { width: 2.2, bz: -0.42, cW: 0.3 },
  );
  bumper(k, 2.86, 0.6, 2.7);
  bumper(k, -2.86, 0.6, 2.7);
  k.rbox(0, 0.69, 3.04, 2.1, 0.05, 0.05, 0.02, C.chrome, MARK.chrome);
  grille(k, 2.97, 0.98, 1.06, 0.26);
  lightsFront(k, 0.84, 1.12, 2.92);
  lightsRear(k, 0.86, 1.2, -2.91, 0.5, 0.2, 0.14, [0.5, 1.2]);
  plate(k, 3.05, 0.6);
  plate(k, -3.03, 0.9);
  mirrors(k, 1.3, 1.62, 0.92);
  handles(k, 1.31, 1.3, [0.3, -1.0]);
  seams(k, W, [
    [0.96, 0.72, 1.42],
    [-0.42, 0.5, 1.42],
    [-1.0, 0.72, 1.42],
  ]);
  k.pair(1.22, (x) => k.rbox(x, 0.47, 0, 0.14, 0.14, 1.84, 0.05, C.trim));
  k.cylZ(-0.62, 0.38, -2.95, 0.07, 0.3, C.chrome, MARK.chrome);
  if (cab) {
    k.rbox(0, 2.3, -0.5, 0.8, 0.1, 0.3, 0.03, P.ink);
    k.rbox(0, 2.48, -0.5, 1.0, 0.32, 0.44, 0.08, C.sign, MARK.sign, { seg: 2 });
    for (let i = 0; i < 8; i++) {
      const z0 = -0.92 + i * 0.23;
      for (let row = 0; row < 2; row++) {
        const y0 = 1.06 + row * 0.09;
        k.flat([[z0, y0], [z0 + 0.23, y0], [z0 + 0.23, y0 + 0.09], [z0, y0 + 0.09]], W + 0.008, (i + row) % 2 ? P.paper : P.ink);
      }
    }
  }
  return { len: 6.0, wid: W, hgt: cab ? 2.64 : 2.28, wheels: wheelSet(1.8, -1.8, 1.04, 0.6, 0.5), head: [0.84, 1.12, 3.0], exhaust: [-0.62, 0.38, -3.12], geometry: k.geometry() };
}

function hatchback() {
  const k = new Kit();
  const W = 2.6;
  const S = 0.12;
  const ar = [
    { z: 1.45, y: 0.48, r: 0.8 },
    { z: -1.45, y: 0.48, r: 0.8 },
  ];
  k.side(
    [
      [-2.4, 0.42, 0.12],
      [2.4, 0.42, 0.12],
      [2.5, 0.94, 0.32],
      [2.24, 1.3, 0.28],
      [0.9, 1.46, 0.16],
      [-2.36, 1.5, 0.22],
      [-2.5, 0.92, 0.3],
    ],
    { width: W, bevel: 0.22, size: S, arches: ar },
  );
  k.wells(ar, 0.42, 2.06, S);
  cabin(
    k,
    [
      [-2.34, 1.38, 0],
      [1.0, 1.38, 0],
      [0.06, 2.26, 0.2],
      [-2.18, 2.28, 0.2],
    ],
    { width: 2.2, bz: -0.75, cW: 0.24 },
  );
  k.rbox(0, 2.4, -2.26, 1.9, 0.07, 0.36, 0.03, C.trim, MARK.trim, { rx: 0.18 });
  bumper(k, 2.42, 0.6, 2.7);
  bumper(k, -2.42, 0.6, 2.7);
  grille(k, 2.5, 0.96, 0.9, 0.22);
  lightsFront(k, 0.82, 1.1, 2.44);
  k.pair(0.98, (x) => k.rbox(x, 1.34, -2.47, 0.3, 0.42, 0.12, 0.06, C.tail, MARK.tail));
  k.pair(0.98, (x) => k.rbox(x, 1.02, -2.48, 0.22, 0.12, 0.1, 0.03, C.rev, MARK.rev));
  plate(k, 2.6, 0.6);
  plate(k, -2.6, 0.96);
  mirrors(k, 1.3, 1.6, 0.76);
  handles(k, 1.31, 1.3, [0.1]);
  seams(k, W, [
    [0.62, 0.62, 1.44],
    [-0.75, 0.5, 1.44],
  ]);
  k.pair(1.22, (x) => k.rbox(x, 0.47, 0, 0.14, 0.14, 1.2, 0.05, C.trim));
  k.cylZ(-0.6, 0.38, -2.5, 0.07, 0.28, C.chrome, MARK.chrome);
  return { len: 5.2, wid: W, hgt: 2.4, wheels: wheelSet(1.45, -1.45, 1.04, 0.58, 0.5), head: [0.82, 1.1, 2.52], exhaust: [-0.6, 0.38, -2.66], geometry: k.geometry() };
}

function van() {
  const k = new Kit();
  const W = 2.7;
  const S = 0.14;
  const ar = [
    { z: 2.0, y: 0.52, r: 0.86 },
    { z: -2.0, y: 0.52, r: 0.86 },
  ];
  k.side(
    [
      [-3.04, 0.44, 0.12],
      [3.04, 0.44, 0.12],
      [3.06, 1.0, 0.3],
      [2.86, 1.52, 0.3],
      [2.24, 1.66, 0.12],
      [1.3, 2.82, 0.38],
      [-2.98, 2.86, 0.32],
      [-3.08, 0.9, 0.2],
    ],
    { width: W, bevel: 0.24, size: S, arches: ar },
  );
  k.wells(ar, 0.44, 2.1, S);
  k.slope(2.24, 1.66, 1.3, 2.82, { w: 2.3, t: 0.05, inset: 0.1, out: S + 0.012, color: C.glass, mark: MARK.glass });
  k.flat(
    [
      [0.42, 1.74],
      [1.98, 1.74],
      [1.26, 2.62],
      [0.42, 2.62],
    ],
    W + 0.016,
    C.glass,
    MARK.glass,
  );
  // livery
  k.flat([[-2.86, 1.5], [0.2, 1.5], [0.2, 1.68], [-2.86, 1.68]], W + 0.01, P.copper);
  k.flat([[-2.86, 1.76], [0.2, 1.76], [0.2, 1.84], [-2.86, 1.84]], W + 0.01, P.terracotta);
  seams(k, W, [
    [0.3, 0.62, 2.66],
    [-1.02, 1.42, 2.66],
  ]);
  k.rbox(0, 1.78, -3.22, 0.024, 1.8, 0.03, 0.008, C.under);
  bumper(k, 3.02, 0.6, 2.76, 0.36, 0.4);
  bumper(k, -3.02, 0.6, 2.76, 0.36, 0.4);
  grille(k, 3.12, 1.12, 1.24, 0.3);
  lightsFront(k, 0.94, 1.2, 3.08, 0.5, 0.26);
  k.pair(1.18, (x) => k.rbox(x, 1.34, -3.16, 0.22, 0.6, 0.12, 0.06, C.tail, MARK.tail));
  k.pair(1.18, (x) => k.rbox(x, 0.96, -3.17, 0.2, 0.14, 0.1, 0.03, C.rev, MARK.rev));
  plate(k, 3.24, 0.6);
  plate(k, -3.24, 0.62);
  mirrors(k, 1.46, 2.06, 2.06, C.trim, MARK.trim, [0.1, 0.36, 0.2]);
  handles(k, 1.36, 1.38, [0.6, 0.14]);
  k.pair(1.24, (x) => k.rbox(x, 0.5, 0, 0.14, 0.14, 2.1, 0.05, C.trim));
  k.cylZ(-0.72, 0.4, -3.06, 0.075, 0.3, C.chrome, MARK.chrome);
  return { len: 6.4, wid: W, hgt: 3.0, wheels: wheelSet(2.0, -2.0, 1.06, 0.64, 0.54), head: [0.94, 1.2, 3.14], exhaust: [-0.72, 0.4, -3.24], geometry: k.geometry() };
}

function pickup() {
  const k = new Kit();
  const W = 2.66;
  const S = 0.12;
  const ar = [
    { z: 1.9, y: 0.52, r: 0.96 },
    { z: -1.85, y: 0.52, r: 0.96 },
  ];
  k.side(
    [
      [-3.0, 0.5, 0.12],
      [3.0, 0.5, 0.12],
      [3.06, 1.06, 0.3],
      [2.86, 1.5, 0.28],
      [0.98, 1.6, 0.1],
      [-2.96, 1.58, 0.14],
      [-3.06, 1.0, 0.24],
    ],
    { width: W, bevel: 0.22, size: S, arches: ar },
  );
  k.wells(ar, 0.5, 2.1, S);
  cabin(
    k,
    [
      [-0.82, 1.5, 0],
      [1.08, 1.5, 0],
      [0.3, 2.38, 0.16],
      [-0.74, 2.4, 0.14],
    ],
    { width: 2.24, cW: 0.22 },
  );
  // bed
  k.pair(1.2, (x) => k.rbox(x, 1.9, -1.9, 0.2, 0.46, 2.12, 0.05, C.white, MARK.paint));
  k.rbox(0, 1.9, -0.88, 2.4, 0.46, 0.12, 0.04, C.white, MARK.paint);
  k.rbox(0, 1.88, -2.97, 2.6, 0.5, 0.16, 0.06, C.white, MARK.paint);
  k.rbox(0, 1.715, -1.9, 2.2, 0.03, 2.04, 0.01, P.woodDark);
  k.rbox(-0.4, 2.0, -2.2, 0.9, 0.56, 0.8, 0.04, P.wood);
  k.rbox(0.52, 1.92, -1.4, 0.62, 0.4, 0.56, 0.04, P.cream);
  k.rbox(0, 2.54, 0.12, 1.3, 0.1, 0.16, 0.04, C.trim);
  bumper(k, 3.0, 0.7, 2.76, 0.38, 0.4, C.chrome, MARK.chrome);
  bumper(k, -3.0, 0.7, 2.76, 0.38, 0.4, C.chrome, MARK.chrome);
  grille(k, 3.08, 1.14, 1.3, 0.34);
  lightsFront(k, 0.92, 1.2, 3.04, 0.46, 0.28);
  k.pair(1.2, (x) => k.rbox(x, 1.32, -3.06, 0.22, 0.5, 0.12, 0.06, C.tail, MARK.tail));
  k.pair(1.2, (x) => k.rbox(x, 0.98, -3.07, 0.2, 0.13, 0.1, 0.03, C.rev, MARK.rev));
  plate(k, 3.21, 0.7);
  plate(k, -3.21, 0.7);
  mirrors(k, 1.4, 1.84, 0.98, C.chrome, MARK.chrome, [0.12, 0.3, 0.22]);
  handles(k, 1.33, 1.42, [0.4]);
  seams(k, W, [
    [0.86, 0.9, 1.56],
    [-0.8, 0.9, 1.56],
  ]);
  k.pair(1.24, (x) => k.rbox(x, 0.56, 0, 0.16, 0.14, 1.6, 0.05, C.trim));
  k.cylZ(-0.8, 0.46, -2.98, 0.08, 0.3, C.chrome, MARK.chrome);
  return { len: 6.3, wid: W, hgt: 2.6, wheels: wheelSet(1.9, -1.85, 1.06, 0.66, 0.56), head: [0.92, 1.2, 3.1], exhaust: [-0.8, 0.46, -3.16], geometry: k.geometry() };
}

function bus() {
  const k = new Kit();
  const W = 2.9;
  const S = 0.16;
  const ar = [
    { z: 3.6, y: 0.6, r: 0.94 },
    { z: -3.4, y: 0.6, r: 0.94 },
  ];
  k.side(
    [
      [-5.3, 0.5, 0.1],
      [5.3, 0.5, 0.1],
      [5.36, 1.3, 0.2],
      [5.26, 3.16, 0.45],
      [-5.26, 3.18, 0.45],
      [-5.36, 1.2, 0.2],
    ],
    { width: W, bevel: 0.26, size: S, arches: ar },
  );
  k.wells(ar, 0.5, 2.3, S);
  // window band (lit at night), pillars are the paint between the panes
  const pillars = [-4.95, -3.35, -1.75, -0.15, 1.45, 3.05, 4.65];
  for (let i = 0; i < pillars.length - 1; i++) {
    const z0 = pillars[i] + 0.12;
    const z1 = pillars[i + 1] - 0.12;
    k.flat([[z0, 1.84], [z1, 1.84], [z1, 2.86], [z0, 2.86]], W + 0.016, C.glass, MARK.cabin);
  }
  k.rbox(-1.452, 1.62, 0.85, 0.02, 2.0, 0.94, 0.008, C.glass, MARK.cabin); // door (curb side)
  k.flat([[-5.1, 1.6], [5.1, 1.6], [5.1, 1.7], [-5.1, 1.7]], W + 0.012, P.cream);
  k.slope(5.36, 1.3, 5.26, 3.16, { w: 2.5, t: 0.05, inset: 0.3, out: S + 0.012, color: C.glass, mark: MARK.cabin });
  k.slope(-5.26, 3.18, -5.36, 1.2, { w: 2.3, t: 0.05, inset: 0.2, out: S + 0.012, color: C.glass, mark: MARK.glass });
  k.rbox(0, 3.0, 5.42, 1.8, 0.26, 0.1, 0.03, C.sign, MARK.sign);
  k.rbox(0, 3.44, -0.8, 1.7, 0.3, 2.6, 0.1, P.stone, MARK.trim, { seg: 2 });
  bumper(k, 5.42, 0.68, 2.96, 0.4, 0.34);
  bumper(k, -5.42, 0.68, 2.96, 0.4, 0.34);
  grille(k, 5.52, 1.0, 1.1, 0.22, false);
  lightsFront(k, 1.0, 1.15, 5.48, 0.5, 0.24);
  k.pair(1.12, (x) => k.rbox(x, 1.36, -5.5, 0.24, 0.6, 0.12, 0.06, C.tail, MARK.tail));
  k.pair(1.12, (x) => k.rbox(x, 0.96, -5.51, 0.2, 0.14, 0.1, 0.03, C.rev, MARK.rev));
  plate(k, -5.6, 0.68);
  mirrors(k, 1.6, 2.42, 5.2, C.trim, MARK.trim, [0.12, 0.44, 0.2]);
  k.cylZ(-0.9, 0.5, -5.4, 0.08, 0.3, C.chrome, MARK.chrome);
  return { len: 11.0, wid: W, hgt: 3.6, wheels: wheelSet(3.6, -3.4, 1.14, 0.72, 0.6), head: [1.0, 1.15, 5.56], exhaust: [-0.9, 0.5, -5.56], geometry: k.geometry() };
}

/**
 * The hidden car: a low, wedge-nosed hypercar in violet with carbon trim and neon light lines.
 * Four wide arches (side-profile extrusions) stand around a narrower lofted hull and a teardrop canopy.
 */
function sports() {
  const k = new Kit();
  const ZF = 1.66;
  const ZR = -1.66;
  const TX = 1.01;
  const RF = 0.54;
  const RR = 0.6;
  const NEON = [C.neon, MARK.neon];

  // ---- hull: nose, hood, waist and tail in one faceted loft
  // each station: z, then the half outline from the belly up to the centreline
  k.loft(
    [
      [2.86, [0.5, 0.3], [0.62, 0.36], [0.5, 0.44], [0, 0.47]],
      [2.5, [0.7, 0.24], [0.82, 0.42], [0.62, 0.58], [0, 0.62]],
      [1.66, [0.74, 0.24], [0.8, 0.6], [0.6, 0.78], [0, 0.8]],
      [0.95, [0.9, 0.24], [0.96, 0.66], [0.8, 0.92], [0, 0.96]],
      [0.1, [1.0, 0.24], [1.1, 0.72], [0.92, 0.98], [0, 1.0]],
      [-0.75, [0.98, 0.24], [1.12, 0.78], [0.94, 1.06], [0, 1.08]],
      [-1.66, [0.74, 0.26], [0.86, 0.8], [0.8, 1.1], [0, 1.14]],
      [-2.5, [0.8, 0.4], [1.0, 0.74], [0.86, 1.08], [0, 1.12]],
      [-2.7, [0.76, 0.52], [0.94, 0.76], [0.82, 1.0], [0, 1.03]],
    ],
    C.white,
    MARK.paint,
  );

  // ---- arches
  const front = [{ z: ZF, y: RF, r: 0.7 }];
  const rear = [{ z: ZR, y: RR, r: 0.77 }];
  k.pair(1.0, (x) => {
    k.side(
      [
        [0.78, 0.26, 0.04],
        [2.68, 0.26, 0.05],
        [2.8, 0.44, 0.08],
        [2.2, 0.98, 0.3],
        [1.62, 1.2, 0.3],
        [0.62, 0.92, 0.1],
      ],
      { width: 0.58, bevel: 0.1, size: 0.06, segs: 2, arches: front, x },
    );
    k.side(
      [
        [-2.6, 0.42, 0.06],
        [-0.86, 0.26, 0.04],
        [-0.5, 0.86, 0.1],
        [-1.4, 1.36, 0.36],
        [-2.1, 1.38, 0.3],
        [-2.76, 1.06, 0.06],
      ],
      { width: 0.66, bevel: 0.12, size: 0.06, segs: 2, arches: rear, x },
    );
  });
  k.pair(0.98, (x) => {
    k.wells(front, 0.3, 0.44, 0.03, x);
    k.wells(rear, 0.34, 0.5, 0.03, x);
  });

  // ---- canopy: a glass teardrop with a carbon spine
  const dome = [
    [1.12, [0.5, 0.9], [0.4, 0.92], [0, 0.94]],
    [0.55, [0.76, 0.94], [0.6, 1.2], [0, 1.26]],
    [-0.05, [0.82, 0.98], [0.6, 1.46], [0, 1.52]],
    [-0.6, [0.8, 1.02], [0.56, 1.5], [0, 1.57]],
    [-1.3, [0.66, 1.06], [0.44, 1.38], [0, 1.44]],
    [-2.2, [0.4, 1.08], [0.22, 1.14], [0, 1.16]],
  ];
  k.loft(dome, C.glass, MARK.glass);
  // painted roof rails over the glass, front to back
  for (let i = 0; i < dome.length - 1; i++) {
    const [z0, , a] = dome[i];
    const [z1, , b] = dome[i + 1];
    k.bar([a[0], a[1], z0], [b[0], b[1], z1], 0.1, 0.05, C.white, MARK.paint);
    k.bar([-a[0], a[1], z0], [-b[0], b[1], z1], 0.1, 0.05, C.white, MARK.paint);
  }
  // roof scoop running into a shark fin
  k.rbox(0, 1.6, -0.62, 0.34, 0.12, 0.62, 0.04, C.trim);
  k.rbox(0, 1.6, -0.3, 0.24, 0.06, 0.03, 0, C.under);
  k.flat([[-0.9, 1.5], [-2.5, 1.12], [-2.62, 1.56], [-2.3, 1.58]], 0.05, C.trim);
  k.bar([0, 1.655, -0.9], [0, 1.6, -2.3], 0.04, 0.03, ...NEON);

  // ---- nose: blade lights, light line, splitter
  k.pair(1, (s) => {
    k.bar([0.6 * s, 0.6, 2.66], [1.2 * s, 0.76, 2.46], 0.07, 0.12, C.head, MARK.head);
    k.bar([0.52 * s, 0.5, 2.82], [1.24 * s, 0.5, 2.76], 0.04, 0.08, ...NEON);
    k.bar([1.24 * s, 0.5, 2.76], [1.26 * s, 0.86, 2.44], 0.04, 0.05, ...NEON);
    k.rbox(0.92 * s, 0.35, 2.76, 0.6, 0.17, 0.14, 0.03, C.under); // intakes
    k.bar([0.16 * s, 0.655, 2.44], [0.44 * s, 0.93, 1.16], 0.05, 0.035, ...NEON); // hood lines
  });
  k.rbox(0, 0.2, 2.72, 2.5, 0.05, 0.62, 0.02, C.trim);
  k.rbox(0, 0.2, 3.03, 2.44, 0.035, 0.03, 0, ...NEON);

  // ---- flanks: carbon sill, side intake, light line
  k.pair(1, (s) => {
    k.rbox(1.12 * s, 0.24, 0, 0.3, 0.1, 1.9, 0.03, C.trim);
    k.rbox(1.275 * s, 0.25, 0, 0.03, 0.045, 1.86, 0, ...NEON);
    k.bar([1.07 * s, 0.6, -0.12], [1.16 * s, 0.8, -0.72], 0.08, 0.34, C.under, MARK.trim);
    k.bar([1.05 * s, 0.9, 0.62], [1.12 * s, 0.86, -0.6], 0.035, 0.035, ...NEON);
    k.bar([0.8 * s, 1.0, 0.52], [1.2 * s, 1.16, 0.44], 0.05, 0.05, C.trim, MARK.trim); // mirrors
    k.rbox(1.24 * s, 1.2, 0.44, 0.26, 0.13, 0.2, 0.04, C.white, MARK.paint);
  });

  // ---- engine deck: louvres with light between them
  k.pair(0.42, (x) => {
    for (let i = 0; i < 4; i++) {
      k.rbox(x, 1.17 - i * 0.012, -1.62 - i * 0.24, 0.5, 0.035, 0.16, 0.012, C.trim, MARK.trim, { rx: 0.22 });
      if (i < 3) k.rbox(x, 1.13, -1.74 - i * 0.24, 0.44, 0.04, 0.03, 0, ...NEON);
    }
  });

  // ---- tail: full-width lamps, neon frame, diffuser, exhausts
  k.rbox(0, 0.8, -2.72, 2.2, 0.36, 0.12, 0.04, C.under);
  k.rbox(0, 0.9, -2.8, 2.36, 0.07, 0.06, 0.02, C.tail, MARK.tail);
  k.pair(1, (s) => {
    k.bar([1.16 * s, 0.9, -2.8], [0.86 * s, 0.68, -2.8], 0.06, 0.07, C.tail, MARK.tail);
    k.rbox(0.62 * s, 0.7, -2.79, 0.22, 0.06, 0.04, 0.01, C.rev, MARK.rev);
    k.cylZ(0.17 * s, 0.68, -2.78, 0.12, 0.2, C.chrome, MARK.chrome);
    k.cylZ(0.17 * s, 0.68, -2.8, 0.085, 0.2, ...NEON);
  });
  k.rbox(0, 0.36, -2.6, 2.3, 0.1, 0.5, 0.03, C.trim);
  for (const x of [-0.9, -0.54, -0.18, 0.18, 0.54, 0.9]) k.rbox(x, 0.32, -2.76, 0.04, 0.26, 0.44, 0, C.trim);
  k.rbox(0, 0.44, -2.86, 2.24, 0.035, 0.03, 0, ...NEON);

  // ---- wing on swan-neck struts
  k.pair(0.62, (x) => k.flat([[-2.1, 1.1], [-2.34, 1.1], [-2.86, 1.72], [-2.6, 1.72]], 0.06, C.trim, MARK.trim, x));
  k.rbox(0, 1.72, -2.76, 2.62, 0.05, 0.5, 0.02, C.trim, MARK.trim, { rx: 0.1 });
  k.rbox(0, 1.755, -3.02, 2.6, 0.045, 0.04, 0, ...NEON);
  k.pair(1.32, (x) => k.rbox(x, 1.68, -2.78, 0.05, 0.32, 0.62, 0.02, C.white, MARK.paint));

  return {
    len: 5.9,
    wid: 2.64,
    hgt: 1.8,
    wheels: [
      { x: TX, y: RF, z: ZF, r: RF, w: 0.46, front: true },
      { x: -TX, y: RF, z: ZF, r: RF, w: 0.46, front: true },
      { x: TX, y: RR, z: ZR, r: RR, w: 0.56, front: false },
      { x: -TX, y: RR, z: ZR, r: RR, w: 0.56, front: false },
    ],
    head: [0.9, 0.68, 2.62],
    exhaust: [0.17, 0.68, -2.92],
    // Ruben likes how this car drives, so its handling keeps the compact proportions it was tuned with,
    // whatever the body looks like (see physOf in vehicles.js)
    handling: { len: 4.68, wid: 2.34, hgt: 1.98, axle: 1.188, track: 0.765 },
    geometry: k.geometry(),
  };
}

const BUILDERS = {
  sedan: () => sedan(),
  hatchback: () => hatchback(),
  cab: () => sedan({ cab: true }),
  van: () => van(),
  pickup: () => pickup(),
  bus: () => bus(),
  sports: () => sports(),
};

export const KINDS = Object.keys(BUILDERS);

/** Paint colours per kind (palette-consistent; the clearcoat does the shine). */
export const PAINTS = {
  sedan: [P.roofRed, P.slate, P.copper, P.white, '#3f6f9e', P.steel, P.terracotta, P.charcoal, '#6f8f5c', '#9e3b34'],
  hatchback: [P.leaf, P.terracotta, '#8fc0de', P.cream, P.roofRed, '#e2b23a', '#7d64a0', '#e07a4f'],
  cab: [P.waterlooGold],
  van: [P.white, P.cream, P.paper],
  pickup: [P.leafDark, P.woodDark, P.roofSlate, P.brick, '#3f6f9e', '#c9572f'],
  bus: [P.copper, P.terracotta],
  sports: ['#6a1bc4'],
};

/** Rim colour per kind (alloy mark). */
export const RIMS = {
  sedan: '#c9ccd2',
  hatchback: '#d4d6da',
  cab: '#b9bcc2',
  van: '#e4e2dc',
  pickup: '#3a3d44',
  bus: '#c3c6cc',
  sports: '#c3a6ff',
};

/**
 * Build one car type: { geometry, len, wid, hgt, hl, hw, wheels, head, exhaust, circles }.
 * circles: [{ o, r }] along the car's length, used for collisions with the world.
 */
export function buildCarType(kind) {
  const info = BUILDERS[kind]();
  const hl = info.len / 2;
  const hw = info.wid / 2;
  const n = Math.max(3, Math.ceil((2 * (hl - hw)) / (hw * 1.3)) + 1);
  const circles = [];
  for (let i = 0; i < n; i++) circles.push({ o: -(hl - hw) + ((2 * (hl - hw)) * i) / (n - 1), r: hw });
  return { kind, ...info, hl, hw, circles, rim: RIMS[kind] };
}

/** One wheel, radius 1, width 1, axle along x, outer face towards +x: tyre, dished 5-spoke rim, chrome cap. */
export function wheelGeometry() {
  const k = new Kit();
  const prof = [
    [0.62, -0.5],
    [0.84, -0.5],
    [0.95, -0.45],
    [1.0, -0.32],
    [1.0, 0.32],
    [0.95, 0.45],
    [0.84, 0.5],
    [0.62, 0.5],
  ].map(([r, y]) => new Vector2(r, y));
  k.add(new LatheGeometry(prof, 18).rotateZ(-Math.PI / 2), '#1d1f23', MARK.tyre, 0.7);
  k.add(new CylinderGeometry(0.64, 0.64, 0.08, 18).rotateZ(-Math.PI / 2).translate(0.1, 0, 0), C.well, MARK.trim, 0.6);
  k.add(new TorusGeometry(0.62, 0.05, 4, 18).rotateY(Math.PI / 2).translate(0.34, 0, 0), C.white, MARK.alloy, 1.2);
  for (let i = 0; i < 5; i++) {
    const g = new BoxGeometry(0.1, 0.56, 0.17).translate(0, 0.32, 0).rotateX((i / 5) * Math.PI * 2).translate(0.28, 0, 0);
    k.add(g, C.white, MARK.alloy, 0.5);
  }
  k.add(new CylinderGeometry(0.15, 0.19, 0.12, 12).rotateZ(-Math.PI / 2).translate(0.36, 0, 0), C.chrome, MARK.chrome, 0.9);
  return k.geometry();
}

// ---------------------------------------------------------------- Kenney Car Kit models

/**
 * Open-source car bodies (Kenney Car Kit 3.1, CC0; see public/assets/cars/CREDITS.md), loaded lazily.
 * Each kit model is a palette-textured body plus four separately named wheel nodes. At load time, every face
 * is sorted into the same surface marks as the procedural cars by reading its palette colour, so the
 * vehicles.js material (clearcoat paint, glass, emissive lights) and per-car paint keep working:
 *   - the body's main saturated swatch → paint, with the palette's gradient kept as a shade;
 *   - light blue → glass; yellow facing forward → headlights; red facing back → tail lights;
 *   - light grey → chrome; everything else → trim in its own palette colour.
 * Wheels become one unit wheel (radius 1, width 1, axle along x, outer face +x): dark → tyre, light → alloy.
 * Returns { types: { kind: def }, wheel: BufferGeometry }; each def has the same fields as buildCarType().
 */
const KIT_BASE = `${import.meta.env?.BASE_URL ?? '/'}assets/cars/`;
// (the hidden sports car is not a kit model: sports() above builds it)
const KIT_FILES = {
  sedan: 'sedan',
  hatchback: 'hatchback-sports',
  cab: 'taxi',
  van: 'van',
  pickup: 'truck',
  bus: 'delivery', // the kit has no bus: the big ring-road vehicle is a box truck
};
/** World units per kit unit: the city is ~1.5× human scale, so a kit sedan comes out ≈ 4.6 × 2.7 × 2.3 m. */
const KIT_SCALE = 1.8;

export async function loadCarModels(base = KIT_BASE) {
  const [{ GLTFLoader }, pal] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), loadPalette(`${base}Textures/colormap.png`)]);
  const loader = new GLTFLoader();
  const types = {};
  let wheel = null;
  await Promise.all(
    Object.entries(KIT_FILES).map(async ([kind, file]) => {
      const gltf = await loader.loadAsync(`${base}${file}.glb`);
      const built = kitCar(kind, gltf.scene, pal);
      types[kind] = built.def;
      if (kind === 'sedan') wheel = built.wheel;
      gltf.scene.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          o.material.map?.dispose();
          o.material.dispose();
        }
      });
    }),
  );
  return { types, wheel };
}

async function loadPalette(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`palette ${res.status}`);
  const bmp = await createImageBitmap(await res.blob());
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(bmp, 0, 0);
  const data = cx.getImageData(0, 0, bmp.width, bmp.height).data;
  bmp.close?.();
  return { w: cv.width, h: cv.height, data };
}

function texel(pal, u, v) {
  const x = Math.min(pal.w - 1, Math.max(0, Math.floor(u * pal.w)));
  const y = Math.min(pal.h - 1, Math.max(0, Math.floor(v * pal.h)));
  const o = (y * pal.w + x) * 4;
  return [pal.data[o], pal.data[o + 1], pal.data[o + 2]];
}

const lum = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const sat = ([r, g, b]) => {
  const mx = Math.max(r, g, b);
  return mx ? (mx - Math.min(r, g, b)) / mx : 0;
};

/** Per-face palette lookups for one mesh (already non-indexed and in car space). */
function faceInfo(geo, pal) {
  const P = geo.attributes.position.array;
  const N = geo.attributes.normal.array;
  const UV = geo.attributes.uv.array;
  const out = [];
  for (let f = 0; f < P.length / 9; f++) {
    const i = f * 9;
    const j = f * 6;
    const u = (UV[j] + UV[j + 2] + UV[j + 4]) / 3;
    const v = (UV[j + 1] + UV[j + 3] + UV[j + 5]) / 3;
    const ax = P[i + 3] - P[i];
    const ay = P[i + 4] - P[i + 1];
    const az = P[i + 5] - P[i + 2];
    const bx = P[i + 6] - P[i];
    const by = P[i + 7] - P[i + 1];
    const bz = P[i + 8] - P[i + 2];
    const area = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / 2;
    out.push({
      rgb: texel(pal, u, v),
      key: Math.floor(u * 16) + 16 * Math.floor(v * 4), // palette swatch (16 × 4 grid)
      area,
      x: (P[i] + P[i + 3] + P[i + 6]) / 3,
      y: (P[i + 1] + P[i + 4] + P[i + 7]) / 3,
      z: (P[i + 2] + P[i + 5] + P[i + 8]) / 3,
      nz: (N[i + 2] + N[i + 5] + N[i + 8]) / 3,
    });
  }
  return out;
}

/** Bake `color` + `mark` per face, drop the attributes the car material doesn't use. */
function bake(geo, faces, classify) {
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3);
  const mark = new Float32Array(n);
  faces.forEach((f, k) => {
    const [m, rgb, shade] = classify(f);
    if (shade !== undefined) _c.setRGB(shade, shade, shade);
    else _c.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, SRGBColorSpace);
    for (let q = 0; q < 3; q++) {
      const v = k * 3 + q;
      col[v * 3] = _c.r;
      col[v * 3 + 1] = _c.g;
      col[v * 3 + 2] = _c.b;
      mark[v] = m;
    }
  });
  for (const a of Object.keys(geo.attributes)) if (a !== 'position' && a !== 'normal') geo.deleteAttribute(a);
  geo.setAttribute('color', new Float32BufferAttribute(col, 3));
  geo.setAttribute('mark', new Float32BufferAttribute(mark, 1));
  return geo;
}

function kitCar(kind, scene, pal) {
  scene.updateMatrixWorld(true);
  const S = new Matrix4().makeScale(KIT_SCALE, KIT_SCALE, KIT_SCALE);
  const bodies = [];
  const wheelMeshes = {};
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const name = (o.name || o.parent?.name || '').toLowerCase();
    if (/^wheel-(front|back)-(left|right)/.test(name)) wheelMeshes[name.match(/^wheel-(front|back)-(left|right)/)[0]] = o;
    else if (!name.startsWith('wheel')) bodies.push(o); // (a spare wheel on a tailgate would be 'wheel-back')
  });

  // ---- body: car space, non-indexed, one face list for classification
  const parts = bodies.map((o) => {
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(new Matrix4().multiplyMatrices(S, o.matrixWorld));
    return { g, faces: faceInfo(g, pal) };
  });
  let zMin = Infinity;
  let zMax = -Infinity;
  for (const p of parts) for (const f of p.faces) (zMin = Math.min(zMin, f.z)), (zMax = Math.max(zMax, f.z));
  // the paint is the body's biggest clearly coloured swatch (not a lamp colour)
  const areaBy = new Map();
  for (const p of parts)
    for (const f of p.faces) {
      if (sat(f.rgb) < 0.3 || lum(f.rgb) < 0.12) continue;
      areaBy.set(f.key, (areaBy.get(f.key) || 0) + f.area);
    }
  let paintKey = -1;
  let best = 0;
  for (const [k, a] of areaBy) if (a > best) (best = a), (paintKey = k);
  let ref = 0;
  let refA = 0;
  for (const p of parts) for (const f of p.faces) if (f.key === paintKey) (ref += lum(f.rgb) * f.area), (refA += f.area);
  ref = refA ? ref / refA : 1;

  const front = zMax - (zMax - zMin) * 0.12;
  const rear = zMin + (zMax - zMin) * 0.12;
  let roofY = 0;
  for (const p of parts) for (const f of p.faces) if (f.key === paintKey) roofY = Math.max(roofY, f.y);
  const headPts = [];
  const geos = parts.map(({ g, faces }) =>
    bake(g, faces, (f) => {
      const [r, gg, b] = f.rgb;
      const L = lum(f.rgb);
      if (f.key === paintKey) {
        return [MARK.paint, f.rgb, Math.min(1.15, Math.max(0.55, L / ref))];
      }
      if (r > 200 && gg > 140 && b < 130 && f.nz > 0.3 && f.z > front) {
        headPts.push(f);
        return [MARK.head, [255, 246, 226]];
      }
      if (r > 170 && gg < 120 && b < 120 && f.nz < -0.3 && f.z < rear) return [MARK.tail, [200, 40, 34]];
      if (b - r >= 18 && L > 0.78) return [MARK.glass, [62, 80, 98]];
      if (kind === 'cab' && L > 0.75 && f.y > roofY - 0.02 && sat(f.rgb) < 0.2) return [MARK.sign, [255, 236, 180]];
      if (L > 0.78 && sat(f.rgb) < 0.12) return [MARK.chrome, f.rgb];
      return [MARK.trim, f.rgb];
    }),
  );
  const geometry = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const bb = geometry.boundingBox;
  // centre the car on its wheelbase midpoint so the physics frame (CoM between the axles) matches
  const wl = ['front-left', 'front-right', 'back-left', 'back-right'].map((k) => wheelMeshes[`wheel-${k}`]);
  const wInfo = wl.map((o) => {
    o.geometry.computeBoundingBox();
    const box = o.geometry.boundingBox.clone().applyMatrix4(new Matrix4().multiplyMatrices(S, o.matrixWorld));
    const c = box.getCenter(new Vector3());
    const s = box.getSize(new Vector3());
    return { x: c.x, y: c.y, z: c.z, r: (s.y + s.z) / 4, w: s.x };
  });
  const zc = (wInfo[0].z + wInfo[2].z) / 2;
  geometry.translate(0, 0, -zc);
  const wheels = wInfo.map((w, i) => ({ x: w.x, y: w.r, z: w.z - zc, r: w.r, w: w.w, front: i < 2 }));
  const len = bb.max.z - bb.min.z;
  const wid = bb.max.x - bb.min.x;
  const hgt = bb.max.y;
  // the kit's bodies sit centred on their axles' midpoint only roughly: keep the box symmetric about the CoM
  const hl = Math.max(bb.max.z - zc, zc - bb.min.z);
  const hw = wid / 2;
  const n = Math.max(3, Math.ceil((2 * (hl - hw)) / (hw * 1.3)) + 1);
  const circles = [];
  for (let i = 0; i < n; i++) circles.push({ o: -(hl - hw) + ((2 * (hl - hw)) * i) / (n - 1), r: hw });
  let head = [hw * 0.62, hgt * 0.42, bb.max.z - zc - 0.05];
  if (headPts.length) {
    let hx = 0;
    let hy = 0;
    let hz = -Infinity;
    for (const f of headPts) (hx += Math.abs(f.x)), (hy += f.y), (hz = Math.max(hz, f.z));
    head = [hx / headPts.length, hy / headPts.length, hz - zc];
  }
  const exhaust = [-hw * 0.45, wheels[2].r * 0.55, bb.min.z - zc + 0.05];

  // ---- the unit wheel (front-left, outer face +x)
  const fl = wheelMeshes['wheel-front-left'];
  let wheel = null;
  if (fl) {
    const g = fl.geometry.index ? fl.geometry.toNonIndexed() : fl.geometry.clone();
    g.computeBoundingBox();
    const c = g.boundingBox.getCenter(new Vector3());
    const s = g.boundingBox.getSize(new Vector3());
    g.translate(-c.x, -c.y, -c.z).scale(1 / s.x, 2 / s.y, 2 / s.z);
    const faces = faceInfo(g, pal);
    wheel = bake(g, faces, (f) => (lum(f.rgb) < 0.3 ? [MARK.tyre, f.rgb] : [MARK.alloy, f.rgb, Math.min(1.1, Math.max(0.5, lum(f.rgb) / 0.85))]));
    wheel.computeBoundingSphere();
  }
  return {
    def: { kind, geometry, len: hl * 2, wid, hgt, hl, hw, wheels, head, exhaust, circles, rim: RIMS[kind], model: KIT_FILES[kind] },
    wheel,
  };
}
