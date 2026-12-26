// Unit primitive geometries. Every geometry is normalised to fit the unit cube centred on the
// origin, so a primitive's size is exactly its scale and its base sits at -0.5 * height.
import {
  BoxGeometry,
  CylinderGeometry,
  ConeGeometry,
  IcosahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  CapsuleGeometry,
  BufferGeometry,
  Float32BufferAttribute,
} from 'three';

function normalise(g) {
  g.computeBoundingBox();
  const b = g.boundingBox;
  const sx = b.max.x - b.min.x || 1;
  const sy = b.max.y - b.min.y || 1;
  const sz = b.max.z - b.min.z || 1;
  g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
  g.scale(1 / sx, 1 / sy, 1 / sz);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function prism(verts, tris) {
  // Build a flat-shaded (non-indexed) geometry from vertex list + triangle index list.
  const pos = [];
  for (const t of tris) for (const i of t) pos.push(...verts[i]);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// Gable roof: ridge runs along X at the top, slopes face +Z and -Z, gables at ±X.
function roofGeometry() {
  const v = [
    [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5],
    [-0.5, 0.5, 0], [0.5, 0.5, 0],
  ];
  const t = [
    [0, 1, 5], [0, 5, 4], // front slope
    [2, 3, 4], [2, 4, 5], // back slope
    [3, 0, 4], // left gable
    [1, 2, 5], // right gable
    [0, 3, 2], [0, 2, 1], // bottom
  ];
  return prism(v, t);
}

// Wedge / ramp: full base, top edge along X at the back (-Z), slope faces +Z.
function wedgeGeometry() {
  const v = [
    [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5],
    [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5],
  ];
  const t = [
    [0, 1, 5], [0, 5, 4], // slope
    [3, 4, 5], [3, 5, 2], // back
    [3, 0, 4], // left
    [1, 2, 5], // right
    [0, 3, 2], [0, 2, 1], // bottom
  ];
  return prism(v, t);
}

// Corner of a box cut off by a slope: a right-angled tetrahedron with its square corner at
// (-x, -y, -z) and the slope facing (+x, +y, +z).
function cornerGeometry() {
  const v = [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, -0.5]];
  const t = [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]];
  return prism(v, t);
}

// Hip / pyramid roof (4 sides to a point).
function pyramidGeometry() {
  const v = [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [0, 0.5, 0]];
  const t = [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [0, 3, 2], [0, 2, 1]];
  return prism(v, t);
}

// A row of n window panes along X (thin boxes with no back face) filling the unit cube, so one
// instance glazes a whole storey of a facade: size [facadeWidth, windowHeight, depth].
// gap: space between panes relative to pane width (small = ribbon glazing, ~1 = punched windows).
function panesGeometry(n = 4, gap = 0.15) {
  const pw = 1 / (n + gap * (n - 1));
  const pos = [];
  const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  const y0 = -0.5;
  const y1 = 0.5;
  const z0 = -0.5;
  const z1 = 0.5;
  for (let i = 0; i < n; i++) {
    const x0 = -0.5 + i * pw * (1 + gap);
    const x1 = x0 + pw;
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); // front
    quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); // top
    quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); // bottom
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); // left
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); // right
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// A window surround, front +z, back (wall side) at z = -0.5: two jambs and a head that stand
// half the depth proud of the wall, and a sill across the full width and depth. The opening is
// x ±0.36, y -0.44..0.44, so glass of size [w, h] needs a frame of [w / 0.72, h / 0.88, depth].
function frameGeometry() {
  const pos = [];
  const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  // a box without its back face
  const part = (x0, x1, y0, y1, z0, z1) => {
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); // front
    quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); // top
    quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); // bottom
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); // left
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); // right
  };
  part(-0.5, 0.5, -0.5, -0.44, -0.5, 0.5); // sill
  part(-0.44, -0.36, -0.44, 0.5, -0.5, 0.0); // left jamb
  part(0.36, 0.44, -0.44, 0.5, -0.5, 0.0); // right jamb
  part(-0.36, 0.36, 0.42, 0.5, -0.5, 0.0); // head
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// A hollow cylinder (basin wall, planter rim, kerb ring): outer radius 0.5, inner radius
// 0.5 * k, y -0.5..0.5, with smooth walls and a flat top; open at the bottom and in the middle.
function ringGeometry(k = 0.85, seg = 24) {
  const pos = [];
  const nor = [];
  const ri = 0.5 * k;
  const ro = 0.5;
  const v = (r, a, y) => [r * Math.cos(a), y, r * Math.sin(a)];
  const tri = (p, n) => { for (let i = 0; i < 3; i++) { pos.push(...p[i]); nor.push(...n[i]); } };
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2;
    const a1 = ((i + 1) / seg) * Math.PI * 2;
    const n0 = [Math.cos(a0), 0, Math.sin(a0)];
    const n1 = [Math.cos(a1), 0, Math.sin(a1)];
    const m0 = n0.map((c) => -c);
    const m1 = n1.map((c) => -c);
    const up = [0, 1, 0];
    // outer wall (faces out)
    tri([v(ro, a0, -0.5), v(ro, a0, 0.5), v(ro, a1, 0.5)], [n0, n0, n1]);
    tri([v(ro, a0, -0.5), v(ro, a1, 0.5), v(ro, a1, -0.5)], [n0, n1, n1]);
    // inner wall (faces in)
    tri([v(ri, a0, -0.5), v(ri, a1, 0.5), v(ri, a0, 0.5)], [m0, m1, m0]);
    tri([v(ri, a0, -0.5), v(ri, a1, -0.5), v(ri, a1, 0.5)], [m0, m1, m1]);
    // top annulus
    tri([v(ri, a0, 0.5), v(ro, a1, 0.5), v(ro, a0, 0.5)], [up, up, up]);
    tri([v(ri, a0, 0.5), v(ri, a1, 0.5), v(ro, a1, 0.5)], [up, up, up]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

const makers = {
  box: () => new BoxGeometry(1, 1, 1),
  cyl: (s = 16) => new CylinderGeometry(0.5, 0.5, 1, s, 1),
  cone: (s = 16) => new ConeGeometry(0.5, 1, s, 1),
  // Truncated cone: top radius is 50% of the bottom.
  frustum: (s = 16) => new CylinderGeometry(0.25, 0.5, 1, s, 1),
  sphere: (d = 1) => new IcosahedronGeometry(0.5, d),
  dome: (s = 16) => new SphereGeometry(0.5, s, Math.max(4, s / 2), 0, Math.PI * 2, 0, Math.PI / 2),
  torus: (s = 24) => new TorusGeometry(0.4, 0.1, 8, s),
  arch: (s = 16) => new TorusGeometry(0.42, 0.08, 6, s, Math.PI),
  capsule: () => new CapsuleGeometry(0.5, 1, 4, 12),
  roof: () => roofGeometry(),
  wedge: () => wedgeGeometry(),
  corner: () => cornerGeometry(),
  pyramid: () => pyramidGeometry(),
  // panes:N → N ribbon panes; panes:1NN → NN punched windows (wide gaps).
  frame: () => frameGeometry(),
  ring: (a = 85) => ringGeometry(a / 100),
  panes: (a = 4) => panesGeometry(a % 100 || 4, a >= 100 ? 0.9 : 0.15),
};

const cache = new Map();

/** key like "box", "cyl", "cyl:8", "sphere:2" */
export function geometry(key) {
  let g = cache.get(key);
  if (g) return g;
  const [name, arg] = key.split(':');
  const make = makers[name];
  if (!make) throw new Error(`Unknown primitive "${name}"`);
  g = normalise(arg !== undefined ? make(Number(arg)) : make());
  cache.set(key, g);
  return g;
}

export const PRIMITIVES = Object.keys(makers);
