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

// Hip / pyramid roof (4 sides to a point).
function pyramidGeometry() {
  const v = [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [0, 0.5, 0]];
  const t = [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [0, 3, 2], [0, 2, 1]];
  return prism(v, t);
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
  pyramid: () => pyramidGeometry(),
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
