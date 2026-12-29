// Trees, lamps, benches, bridges and year markers, all built with the same primitive system as
// the landmarks so they share the instanced draw calls.
//
//   treesDef()              trees over the whole island (park groves, garden and street trees)
//   roadFurniture()         timeline-road lamps, benches, bins, hydrants, street trees and bridges
//   streetFurnitureDefs()   static lamps, street trees, bus shelters, stop signs and bridges on
//                           the ring and connector streets (city.js adds them)
//   occ / OCC               the shared occupancy grid: what is where on the island, so lots,
//                           furniture and trees never overlap streets, water, landmarks or each other
import { P } from './models/palette.js';
import { placeTree, placeLamp, placeModel, WORLD, BENCH } from './city-assets.js';
import { road, ROAD_W, SIDEWALK, ISLAND, HW, HD, PLACES, STREETS, rng, POND, SPREAD, RING_BOX, RING2_BOX } from './layout.js';
import { heightAt, waterDist, JUNCTIONS, mouthHalf, PARK_PATHS, PARK_PLAZAS, CURB_H, PARKING_BAYS, kerbBump, BAY_TAPER, PATH_REACH } from './terrain.js';
import { colliders } from './colliders.js';
import { materials, makeStd } from './materials.js';

// ---------------------------------------------------------------- city materials
//
// Extra material kinds for the prim system, registered into the shared materials() table the
// first time anything city-side is built (before the prim system creates its meshes):
//   brick     running-bond brick courses with mortar joints and per-brick tint
//   concrete  board-formed panels with joints, mottling and rain streaks
//   stone     ashlar blocks on walls, slab paving on top faces
//   cladding  ribbed metal sheeting (warehouses, sheds)
//   metal     bare / painted metal: frames, mullions, posts, rails (low roughness, metallic)
// All are makeStd() materials (snow, contact darkening, tint drift), with a world-space pattern
// mixed into the instance colour. Patterns fade out once a texel gets smaller than a pixel.

const SURF_VERT = /* glsl */ `
  {
    vec3 cN = objectNormal;
    vec4 cP = vec4( transformed, 1.0 );
    #ifdef USE_INSTANCING
      mat3 cIm = mat3( instanceMatrix );
      cN /= vec3( dot( cIm[0], cIm[0] ), dot( cIm[1], cIm[1] ), dot( cIm[2], cIm[2] ) );
      cN = cIm * cN;
      cP = instanceMatrix * cP;
    #endif
    vCN = normalize( mat3( modelMatrix ) * cN );
    vCP = ( modelMatrix * cP ).xyz;
  }`;

const SURF_COMMON = /* glsl */ `
varying vec3 vCP;
varying vec3 vCN;
float cH( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
float cNz( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( cH( i ), cH( i + vec2( 1.0, 0.0 ) ), f.x ), mix( cH( i + vec2( 0.0, 1.0 ) ), cH( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
// u along the wall / v up on walls (wall = 1); the ground plane on tops and undersides (wall = 0)
vec2 cUV( out float wall ) {
  vec3 n = normalize( vCN );
  wall = 1.0 - smoothstep( 0.6, 0.8, abs( n.y ) );
  vec2 t = normalize( vec2( -n.z, n.x ) + vec2( 1e-4, 0.0 ) );
  return wall > 0.5 ? vec2( dot( vCP.xz, t ), vCP.y ) : vCP.xz;
}
// distance (metres) to the nearest joint of a running-bond grid of cell size P, and the cell id
float cBond( vec2 q, vec2 P, out vec2 id ) {
  float row = floor( q.y / P.y );
  vec2 g = vec2( q.x / P.x + 0.5 * mod( row, 2.0 ), q.y / P.y );
  id = floor( g );
  vec2 e = min( fract( g ), 1.0 - fract( g ) ) * P;
  return min( e.x, e.y );
}`;

const PATTERNS = {
  brick: /* glsl */ `{
    float wall; vec2 q = cUV( wall );
    float fw = max( length( fwidth( q ) ), 1e-4 );
    vec2 id;
    float d = cBond( q, vec2( 0.235, 0.077 ), id );
    float mort = 1.0 - smoothstep( 0.0055 - fw * 0.5, 0.0055 + fw * 0.5, d );
    vec3 base = diffuseColor.rgb;
    float h = cH( id );
    vec3 bc = base * ( 0.82 + 0.32 * h );
    bc *= mix( vec3( 1.0 ), vec3( 1.07, 0.94, 0.88 ), step( 0.78, cH( id + 7.1 ) ) );
    bc *= 1.0 - 0.28 * step( 0.955, cH( id + 3.3 ) );
    vec3 mortar = mix( vec3( 0.76, 0.74, 0.70 ), base, 0.22 );
    float k = ( 1.0 - smoothstep( 0.012, 0.034, fw ) ) * wall;
    vec3 c = mix( mix( base, mortar, 0.12 * wall ), mix( bc, mortar, mort ), k );
    c *= 0.93 + 0.12 * cNz( q * vec2( 0.55, 0.22 ) );
    diffuseColor.rgb = c;
  }`,
  concrete: /* glsl */ `{
    float wall; vec2 q = cUV( wall );
    float fw = max( length( fwidth( q ) ), 1e-4 );
    vec2 P = wall > 0.5 ? vec2( 1.8, 0.9 ) : vec2( 2.4, 2.4 );
    vec2 g = q / P;
    vec2 id = floor( g );
    vec2 e = min( fract( g ), 1.0 - fract( g ) ) * P;
    float joint = 1.0 - smoothstep( 0.007 - fw * 0.5, 0.007 + fw * 0.5, min( e.x, e.y ) );
    // tie holes: two per panel
    vec2 th = ( fract( g * vec2( 2.0, 1.0 ) ) - 0.5 ) * P * vec2( 0.5, 1.0 );
    float hole = ( 1.0 - smoothstep( 0.012, 0.012 + fw, length( th ) ) ) * wall;
    float v = 0.95 + 0.07 * cH( id ) + 0.09 * ( cNz( q * 1.6 ) - 0.5 ) + 0.07 * ( cNz( q * 0.28 ) - 0.5 );
    v *= 1.0 - 0.08 * smoothstep( 0.55, 0.95, cNz( vec2( q.x * 2.6, q.y * 0.11 ) ) ) * wall;
    float k = 1.0 - smoothstep( 0.016, 0.05, fw );
    diffuseColor.rgb *= v * ( 1.0 - ( 0.3 * joint + 0.35 * hole ) * k );
  }`,
  stone: /* glsl */ `{
    float wall; vec2 q = cUV( wall );
    float fw = max( length( fwidth( q ) ), 1e-4 );
    vec2 id;
    float d = cBond( q, wall > 0.5 ? vec2( 0.92, 0.42 ) : vec2( 0.6, 0.6 ), id );
    float j = 1.0 - smoothstep( 0.004 - fw * 0.5, 0.004 + fw * 0.5, d );
    float k = 1.0 - smoothstep( 0.014, 0.045, fw );
    vec3 base = diffuseColor.rgb;
    vec3 c = base * ( 0.9 + 0.15 * cH( id ) ) * ( 0.95 + 0.1 * cNz( q * 2.3 ) );
    c = mix( base, c, k );
    c *= 1.0 - 0.22 * j * k;
    diffuseColor.rgb = c;
  }`,
  cladding: /* glsl */ `{
    float wall; vec2 q = cUV( wall );
    float fw = max( length( fwidth( q ) ), 1e-4 );
    float rib = abs( fract( q.x / 0.26 ) - 0.5 ) * 2.0;
    float shade = mix( 0.86, 1.05, smoothstep( 0.15, 0.45, rib ) );
    float k = ( 1.0 - smoothstep( 0.02, 0.06, fw ) ) * wall;
    float seam = 1.0 - smoothstep( 0.01, 0.01 + fw, abs( fract( q.y / 3.0 + 0.5 ) - 0.5 ) * 3.0 );
    diffuseColor.rgb *= mix( 0.96, shade, k ) * ( 1.0 - 0.25 * seam * k ) * ( 0.95 + 0.08 * cNz( q * vec2( 0.4, 0.15 ) ) );
  }`,
};

function patterned(key, frag, opts) {
  const m = makeStd(opts);
  const base = m.onBeforeCompile;
  const baseKey = m.customProgramCacheKey;
  m.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCP;\nvarying vec3 vCN;')
      .replace('#include <project_vertex>', `#include <project_vertex>\n${SURF_VERT}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURF_COMMON}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${frag}`);
  };
  m.customProgramCacheKey = () => `${baseKey ? baseKey() : 'std'}-city-${key}`;
  return m;
}

/** Register the city's material kinds (idempotent; call before the prim system finalises). */
export function ensureCityMaterials() {
  const M = materials();
  if (M.brick) return M;
  M.brick = patterned('brick', PATTERNS.brick, { roughness: 0.9 });
  M.concrete = patterned('concrete', PATTERNS.concrete, { roughness: 0.88 });
  M.stone = patterned('stone', PATTERNS.stone, { roughness: 0.8 });
  M.cladding = patterned('cladding', PATTERNS.cladding, { roughness: 0.55, metalness: 0.35 });
  M.metal = makeStd({ roughness: 0.32, metalness: 0.7 });
  return M;
}

// ---------------------------------------------------------------- occupancy grid

export const OCC = {
  STREET: 1, // asphalt + sidewalks
  STREET_CLEAR: 2, // street + 0.8 m (building setback)
  WATER: 4, // water and its bank
  NEAR_WATER: 8, // within 2.5 m of the water's edge
  LANDMARK: 16, // landmark footprint + 1 m
  LANDMARK_CLEAR: 32, // landmark footprint + 4 m
  BUILDING: 64,
  YARD: 128, // the rest of a lot: gardens, plazas, yards
  PATH: 256, // park paths and plazas
  FURN: 512, // benches, kiosks, lamps, small structures
  TREE: 1024,
  EDGE: 2048, // the last 1.2 m before the island's edge
};

const CELL = 0.5;
const NX = Math.round(ISLAND.w / CELL);
const NZ = Math.round(ISLAND.d / CELL);

class Occupancy {
  constructor() {
    this.g = null;
  }

  get grid() {
    if (!this.g) this._init();
    return this.g;
  }

  _init() {
    const g = (this.g = new Uint16Array(NX * NZ));
    for (let j = 0; j < NZ; j++) {
      const z = -HD + (j + 0.5) * CELL;
      for (let i = 0; i < NX; i++) {
        const x = -HW + (i + 0.5) * CELL;
        let v = 0;
        const wd = waterDist(x, z);
        if (wd < 1.2) v |= OCC.WATER;
        if (wd < 2.5) v |= OCC.NEAR_WATER;
        if (HW - Math.abs(x) < 1.2 || HD - Math.abs(z) < 1.2) v |= OCC.EDGE;
        g[j * NX + i] = v;
      }
    }
    for (const st of STREETS) {
      const half = st.width / 2;
      for (let s = 0; s <= st.path.length; s += 0.4) {
        const p = st.path.pointAt(s);
        this._disc(p.x, p.z, half + SIDEWALK + 0.8, OCC.STREET_CLEAR);
        this._disc(p.x, p.z, half + SIDEWALK, OCC.STREET);
      }
    }
    for (const pl of Object.values(PLACES)) {
      this._rect(pl.x, pl.z, pl.w + 8, pl.d + 8, pl.ry, OCC.LANDMARK_CLEAR, true);
      this._rect(pl.x, pl.z, pl.w + 2, pl.d + 2, pl.ry, OCC.LANDMARK, true);
    }
    // parking lay-bys push the kerb and sidewalk back
    for (const b of PARKING_BAYS) {
      const half = b.st.width / 2;
      for (let s = b.s0; s <= b.s1; s += 0.4) {
        const bump = kerbBump(b.st, b.k, s);
        for (let lat = half; lat <= half + bump + SIDEWALK; lat += 0.4) {
          const a = along(b.st.path, s, b.k * lat);
          this._disc(a.x, a.z, 0.45, OCC.STREET);
          this._disc(a.x, a.z, 1.25, OCC.STREET_CLEAR);
        }
      }
    }
    for (const p of PARK_PATHS) for (const [x, z] of p.pts) this._disc(x, z, p.w / 2 + 0.3, OCC.PATH);
    for (const pl of PARK_PLAZAS) this._disc(pl.x, pl.z, pl.r + 0.3, OCC.PATH);
  }

  _disc(x, z, r, bits, test = false) {
    const g = this.g;
    const i0 = Math.max(0, Math.floor((x - r + HW) / CELL));
    const i1 = Math.min(NX - 1, Math.floor((x + r + HW) / CELL));
    const j0 = Math.max(0, Math.floor((z - r + HD) / CELL));
    const j1 = Math.min(NZ - 1, Math.floor((z + r + HD) / CELL));
    const r2 = r * r;
    for (let j = j0; j <= j1; j++) {
      const dz = -HD + (j + 0.5) * CELL - z;
      for (let i = i0; i <= i1; i++) {
        const dx = -HW + (i + 0.5) * CELL - x;
        if (dx * dx + dz * dz > r2) continue;
        if (test) {
          if (g[j * NX + i] & bits) return true;
        } else g[j * NX + i] |= bits;
      }
    }
    return false;
  }

  _rect(x, z, w, d, ry, bits, mark) {
    const g = this.g;
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const hw = w / 2;
    const hd = d / 2;
    const ex = Math.abs(c) * hw + Math.abs(s) * hd;
    const ez = Math.abs(s) * hw + Math.abs(c) * hd;
    const i0 = Math.max(0, Math.floor((x - ex + HW) / CELL));
    const i1 = Math.min(NX - 1, Math.floor((x + ex + HW) / CELL));
    const j0 = Math.max(0, Math.floor((z - ez + HD) / CELL));
    const j1 = Math.min(NZ - 1, Math.floor((z + ez + HD) / CELL));
    // off the island counts as blocked
    if (!mark && (x - ex < -HW || x + ex > HW || z - ez < -HD || z + ez > HD)) return true;
    for (let j = j0; j <= j1; j++) {
      const dz = -HD + (j + 0.5) * CELL - z;
      for (let i = i0; i <= i1; i++) {
        const dx = -HW + (i + 0.5) * CELL - x;
        const lx = dx * c - dz * s;
        const lz = dx * s + dz * c;
        if (Math.abs(lx) > hw || Math.abs(lz) > hd) continue;
        if (mark) g[j * NX + i] |= bits;
        else if (g[j * NX + i] & bits) return true;
      }
    }
    return false;
  }

  /** Bits at a point. */
  at(x, z) {
    const g = this.grid;
    const i = Math.floor((x + HW) / CELL);
    const j = Math.floor((z + HD) / CELL);
    if (i < 0 || j < 0 || i >= NX || j >= NZ) return OCC.EDGE;
    return g[j * NX + i];
  }

  /** Does the oriented rectangle (w along local x, d along local z, rotated ry) touch any of `mask`? */
  test(x, z, w, d, ry, mask) {
    this.grid;
    return this._rect(x, z, w, d, ry, mask, false);
  }

  mark(x, z, w, d, ry, bits) {
    this.grid;
    this._rect(x, z, w, d, ry, bits, true);
  }

  testCircle(x, z, r, mask) {
    this.grid;
    if (x - r < -HW || x + r > HW || z - r < -HD || z + r > HD) return true;
    return this._disc(x, z, r, mask, true);
  }

  markCircle(x, z, r, bits) {
    this.grid;
    this._disc(x, z, r, bits);
  }
}

/** The one shared occupancy grid (built on first use). */
export const occ = new Occupancy();

// ---------------------------------------------------------------- helpers

/** [x, z] at arc s on a street path, `lat` metres right of its direction of travel. */
function along(path, s, lat) {
  const p = path.pointAt(s);
  const t = path.tangentAt(s);
  return { x: p.x - t.z * lat, z: p.z + t.x * lat, tx: t.x, tz: t.z };
}

function nearJunction(st, s, extra) {
  const L = st.path.length;
  for (const j of JUNCTIONS) {
    if (j.main === st) {
      let d = Math.abs(s - j.sj);
      if (st.closed) d = Math.min(d, L - d);
      if (d < mouthHalf(j) + extra) return true;
    }
    if (j.conn === st) {
      const d = j.end ? L - s : s;
      if (d < j.main.width / 2 + extra + 1) return true;
    }
  }
  return false;
}

/** Arc positions of the timeline road where park paths cross it on zebras. */
const PATH_CROSSINGS = (() => {
  const out = [];
  for (const p of PARK_PATHS) {
    if (p.closed) continue;
    for (const [x, z] of [p.pts[0], p.pts[p.pts.length - 1]]) {
      const pr = road.project(x, z);
      if (pr.dist < PATH_REACH) out.push(pr.s);
    }
  }
  return out;
})();

// ---------------------------------------------------------------- trees

function conifer(b, x, z, k, tone) {
  const pines = [['#2f6644', '#3a7350', '#467f59'], ['#355f45', '#3f6c4e', '#4b7a57'], ['#2c5c40', '#356a4a', '#427653']][tone % 3];
  // a spruce: five tiers, each turned a little so the facets don't line up
  b.cyl([x, 0, z], [0.36 * k, 1.3 * k, 0.36 * k], P.trunk, { seg: 8 });
  const tiers = [[3.3, 0.7, 2.3], [2.8, 1.6, 2.1], [2.3, 2.5, 1.9], [1.75, 3.35, 1.7], [1.15, 4.15, 1.6]];
  tiers.forEach(([w, y, h], i) => {
    b.cone([x, y * k, z], [w * k, h * k, w * k], pines[Math.min(2, i >> 1)], { mat: 'conifer', seg: 8, rot: [0, (tone * 1.7 + i * 0.9) % 6.28, 0] });
  });
}

export function broadleaf(b, x, z, k, tone, r) {
  const leaves = [['#5f9a4c', '#6fa956', '#7db55e'], ['#6aa356', '#78ad5a', '#88b963'], ['#58904a', '#659d50', '#74aa58'], ['#7aa957', '#86b45e', '#93be66']][tone % 4];
  b.cyl([x, 0, z], [0.4 * k, 2.4 * k, 0.4 * k], P.trunk, { seg: 8 });
  // bare branches, visible once the leaves fall
  const a = r() * Math.PI * 2;
  for (let i = 0; i < 3; i++) {
    const t = a + (i * Math.PI * 2) / 3;
    b.box([x + Math.cos(t) * 0.42 * k, 2.5 * k, z + Math.sin(t) * 0.42 * k], [0.13 * k, 1.5 * k, 0.13 * k], P.trunk, {
      center: true,
      rot: [Math.sin(t) * 0.6, 0, -Math.cos(t) * 0.6],
    });
  }
  // a crown of overlapping clumps, lighter where it catches the sky
  b.sphere([x, 1.9 * k, z], [3.3 * k, 2.6 * k, 3.3 * k], leaves[0], { mat: 'leaf' });
  for (let i = 0; i < 3; i++) {
    const t = a + 0.6 + (i * Math.PI * 2) / 3;
    const rr = (0.8 + r() * 0.35) * k;
    const sz = (1.9 + r() * 0.5) * k;
    b.sphere([x + Math.cos(t) * rr, (2.5 + r() * 0.6) * k, z + Math.sin(t) * rr], [sz, sz * 0.88, sz], leaves[1], { mat: 'leaf' });
  }
  b.sphere([x + 0.2 * k, 3.4 * k, z - 0.15 * k], [2.0 * k, 1.6 * k, 2.0 * k], leaves[2], { mat: 'leaf' });
}

/** A slim columnar tree (poplar / cypress): reads well in rows along streets. */
function columnar(b, x, z, k, tone) {
  const leaf = ['#5f9a52', '#6aa356', '#4f8a4a'][tone % 3];
  b.cyl([x, 0, z], [0.34 * k, 1.4 * k, 0.34 * k], P.trunk, { seg: 8 });
  b.sphere([x, 1.0 * k, z], [1.9 * k, 4.6 * k, 1.9 * k], leaf, { mat: 'leaf' });
}

function bush(b, x, z, k, tone) {
  const leaf = ['#6aa356', '#5f9a52', '#7aae5c'][tone % 3];
  b.sphere([x, 0, z], [1.5 * k, 1.1 * k, 1.5 * k], leaf, { mat: 'leaf', detail: 0 });
}

/** Low-frequency value noise in 0..1 (groves vs. open lawns). */
function grove(x, z) {
  const a = Math.sin(x * 0.071 + Math.sin(z * 0.053) * 2.1) * 0.5 + 0.5;
  const b2 = Math.sin(z * 0.083 - x * 0.031 + 1.7) * 0.5 + 0.5;
  return a * 0.6 + b2 * 0.4;
}

// inside the timeline loop (closed by the short gap between its two ends)
const LOOP = (() => {
  const pts = [];
  for (let i = 0; i < road.pts.length; i += 6) pts.push([road.pts[i].x, road.pts[i].z]);
  const e = road.pts[road.pts.length - 1];
  pts.push([e.x, e.z]);
  return pts;
})();

export function insideLoop(x, z) {
  let inside = false;
  for (let i = 0, j = LOOP.length - 1; i < LOOP.length; j = i++) {
    const [xi, zi] = LOOP[i];
    const [xj, zj] = LOOP[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Inside the ring boulevard's centreline (a rounded rectangle). */
export function insideRing(x, z, margin = 0) {
  const ax = RING_BOX.ax - margin;
  const az = RING_BOX.az - margin;
  const r = RING_BOX.r - margin;
  const X = Math.abs(x);
  const Z = Math.abs(z);
  if (X > ax || Z > az) return false;
  if (X > ax - r && Z > az - r) return Math.hypot(X - (ax - r), Z - (az - r)) <= r;
  return true;
}

/** Inside the outer ring boulevard's centreline. */
export function insideRing2(x, z, margin = 0) {
  const ax = RING2_BOX.ax - margin;
  const az = RING2_BOX.az - margin;
  const r = RING2_BOX.r - margin;
  const X = Math.abs(x);
  const Z = Math.abs(z);
  if (X > ax || Z > az) return false;
  if (X > ax - r && Z > az - r) return Math.hypot(X - (ax - r), Z - (az - r)) <= r;
  return true;
}

let treeColliders = false;
const TREE_BLOCK = OCC.STREET | OCC.WATER | OCC.LANDMARK | OCC.BUILDING | OCC.YARD | OCC.PATH | OCC.FURN | OCC.EDGE;

/** Scatter trees over open ground: groves in the park, a green belt round the edge, a few in town. */
export function treesDef() {
  ensureCityMaterials();
  return {
    id: 'trees',
    build(b) {
      const r = rng(4242);
      const pts = [];
      const step = 3.3 * SPREAD; // about as many trees as on the smaller plan, further apart
      // fewer trees on phones: they are the bulk of the vegetation geometry in a world this size
      const treeDensity = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700 ? 0.2 : 1;
      for (let gz = -HD + 2; gz < HD - 2; gz += step) {
        for (let gx = -HW + 2; gx < HW - 2; gx += step) {
          const x = gx + (r() - 0.5) * step * 0.9;
          const z = gz + (r() - 0.5) * step * 0.9;
          const roll = r();
          let p;
          if (insideLoop(x, z)) {
            // groves and open lawns; the pond stays clear
            if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 4) continue;
            p = (grove(x, z) > 0.56 ? 0.85 : 0.1) * (treeDensity < 1 ? 0.6 : 1);
          } else if (!insideRing2(x, z, -6)) {
            p = 0.7 * treeDensity; // the green belt outside the outer ring
          } else if (!insideRing2(x, z, 6)) {
            p = 0.08; // the outer ring's verges
          } else if (!insideRing(x, z, -6)) {
            p = 0.16 * treeDensity; // the new districts: street trees do the work, a few more between lots
          } else if (!insideRing(x, z, 6)) {
            p = 0.08; // the ring's verges
          } else if (z < -33 * SPREAD) p = 0.12 * treeDensity; // downtown
          else if (x > 66 * SPREAD) p = 0.18 * treeDensity; // industrial
          else p = 0.4 * treeDensity;
          if (roll > p) continue;
          if (occ.testCircle(x, z, 1.3, TREE_BLOCK)) continue;
          if (occ.testCircle(x, z, 2.1, OCC.BUILDING | OCC.LANDMARK | OCC.TREE)) continue;
          occ.markCircle(x, z, 1.4, OCC.TREE);
          pts.push([x, z]);
        }
      }
      pts.forEach(([x, z], i) => {
        const k = 0.75 + r() * 0.55;
        const kind = r();
        const outer = !insideRing2(x, z, -6);
        if (kind >= 0.94) {
          bush(b, x, z, k, i);
          return;
        }
        // real trees (EZ-Tree, see city-assets.js): pines in the green belt, oaks and ashes elsewhere
        const t = placeTree(x, z, { kind: kind < (outer ? 0.55 : 0.3) ? 'pine' : 'broadleaf', height: 9.5 * k + 1.5, seed: i });
        // every tree can be smashed by the surge, however tall (the height cap is for crane legs and towers)
        if (!treeColliders) colliders.addCircle(x, z, Math.max(0.3, t.trunk), { h: t.height * 0.6, kind: 'tree', breakable: true });
      });

      // street trees along the ring, between the lamps, in tree pits at the kerb
      const ring = STREETS.find((s) => s.kind === 'ring');
      const half = ring.width / 2;
      let n = 0;
      for (const k of [-1, 1]) {
        for (let s = k > 0 ? 0 : 13 * SPREAD; s < ring.path.length; s += 13 * SPREAD) {
          if (nearJunction(ring, s, 4)) continue;
          const a = along(ring.path, s, k * (half + kerbBump(ring, k, s) + 0.62));
          if (waterDist(a.x, a.z) < 3 || occ.testCircle(a.x, a.z, 0.7, OCC.FURN | OCC.LANDMARK)) continue;
          occ.markCircle(a.x, a.z, 0.7, OCC.FURN);
          pitTree(b, a.x, a.z, n, r, CURB_H);
          if (!treeColliders) colliders.addCircle(a.x, a.z, 0.3, { h: 4, kind: 'tree' });
          n++;
        }
      }
      treeColliders = true;
    },
  };
}

// ---------------------------------------------------------------- lamps, bridges, furniture

/** Heritage post lamp for the timeline road and the park: fluted base, slim post, glass lantern. */
function globeLamp(b, x, z) {
  b.cyl([x, 0, z], [0.42, 0.18, 0.42], P.charcoal, { seg: 12, mat: 'metal' });
  b.frustum([x, 0.18, z], [0.3, 0.75, 0.3], P.charcoal, { seg: 12, mat: 'metal' });
  b.cyl([x, 0.9, z], [0.13, 2.55, 0.13], P.charcoal, { seg: 8, mat: 'metal' });
  b.cyl([x, 3.4, z], [0.26, 0.08, 0.26], P.charcoal, { seg: 8, mat: 'metal' });
  b.cyl([x, 3.47, z], [0.36, 0.56, 0.36], P.warmLight, { seg: 8, mat: 'win' });
  b.cone([x, 4.0, z], [0.56, 0.3, 0.56], P.charcoal, { seg: 8, mat: 'metal' });
  b.sphere([x, 4.27, z], [0.1, 0.1, 0.1], P.charcoal, { mat: 'metal', detail: 0 });
}

/** A street light whose arm reaches out over the road (towards local +z after rotating by ry). */
function armLamp(b, x, z, ry, y0 = 0) {
  b.group({ at: [x, y0, z], ry }, (g) => {
    g.cyl([0, 0, 0], [0.36, 0.55, 0.36], '#4a5057', { seg: 12, mat: 'metal' });
    g.frustum([0, 0.55, 0], [0.26, 6.0, 0.26], '#5b6168', { seg: 12, mat: 'metal' });
    g.box([0, 6.38, 0.62], [0.08, 0.08, 1.36], '#5b6168', { mat: 'metal' });
    g.box([0, 6.25, 0.1], [0.07, 0.3, 0.07], '#5b6168', { mat: 'metal', center: true, rot: [0.7, 0, 0] });
    g.box([0, 6.3, 1.45], [0.3, 0.12, 0.72], '#3d4248', { mat: 'metal' });
    g.box([0, 6.27, 1.45], [0.24, 0.03, 0.6], P.coolLight, { mat: 'win' });
  });
}

function bench(g, x, z, ry) {
  g.group({ at: [x, 0, z], ry }, (h) => {
    for (const sz of [-0.17, 0, 0.17]) h.box([0, 0.42, sz], [1.75, 0.045, 0.14], P.wood);
    h.box([0, 0.55, -0.27], [1.75, 0.12, 0.05], P.wood, { center: true, rot: [-0.18, 0, 0] });
    h.box([0, 0.72, -0.3], [1.75, 0.12, 0.05], P.wood, { center: true, rot: [-0.18, 0, 0] });
    for (const sx of [-0.72, 0.72]) {
      h.box([sx, 0, 0], [0.06, 0.42, 0.5], P.charcoal, { mat: 'metal' });
      h.box([sx, 0.42, -0.27], [0.06, 0.5, 0.06], P.charcoal, { mat: 'metal' });
      h.box([sx, 0.6, 0.06], [0.06, 0.04, 0.44], P.charcoal, { mat: 'metal' });
    }
  });
}

/** Litter bin: a slatted steel drum with a lid on a short post. */
function bin(b, x, z, c = '#2f3b35') {
  b.cyl([x, 0, z], [0.52, 0.86, 0.52], c, { seg: 12, mat: 'metal' });
  b.cyl([x, 0.86, z], [0.56, 0.06, 0.56], P.charcoal, { seg: 12, mat: 'metal' });
  b.dome([x, 0.92, z], [0.5, 0.14, 0.5], c, { mat: 'metal' });
}

/** Fire hydrant. */
function hydrant(b, x, z, ry, c = '#c8302a') {
  b.group({ at: [x, 0, z], ry }, (g) => {
    g.cyl([0, 0, 0], [0.36, 0.08, 0.36], c, { seg: 8, mat: 'shiny' });
    g.cyl([0, 0.08, 0], [0.24, 0.5, 0.24], c, { seg: 8, mat: 'shiny' });
    g.cyl([0, 0.56, 0], [0.32, 0.06, 0.32], c, { seg: 8, mat: 'shiny' });
    g.dome([0, 0.62, 0], [0.26, 0.14, 0.26], c, { mat: 'shiny' });
    g.cyl([0, 0.38, 0], [0.12, 0.5, 0.12], P.steel, { seg: 8, mat: 'metal', center: true, rot: [0, 0, Math.PI / 2] });
    g.cyl([0, 0.38, 0.16], [0.14, 0.14, 0.14], P.steel, { seg: 8, mat: 'metal', center: true, rot: [Math.PI / 2, 0, 0] });
  });
}

/** Steel bollard. */
function bollard(b, x, z, c = '#3a3f45') {
  b.cyl([x, 0, z], [0.2, 0.86, 0.2], c, { seg: 8, mat: 'metal' });
  b.cyl([x, 0.62, z], [0.22, 0.06, 0.22], P.white, { seg: 8 });
  b.dome([x, 0.86, z], [0.2, 0.07, 0.2], c, { mat: 'metal' });
}

/** A street tree in a pit with an iron grate, set into the sidewalk at height y0. */
function pitTree(b, x, z, n, r, y0, worldY = y0) {
  b.box([x, y0 - 0.02, z], [1.15, 0.045, 1.15], '#2c2b28', { mat: 'metal' });
  b.box([x, y0 - 0.01, z], [0.5, 0.05, 0.5], '#4d3b2c');
  // a real tree (city-assets.js); worldY is the pit's height in world space when b is offset
  placeTree(x, z, { y: worldY, kind: n % 3 === 2 ? 'ash' : 'broadleaf', height: 8.6 + (n % 4) * 0.7, seed: n });
}

/** Stretches [s0, s1] of a street that cross water. */
function wetSpans(st, pad = 1.2) {
  const spans = [];
  let start = null;
  const end = st.path.length;
  for (let s = 0; s <= end; s += 0.25) {
    const p = st.path.pointAt(s);
    const wet = heightAt(p.x, p.z) < -0.12;
    if (wet && start === null) start = s;
    if ((!wet || s + 0.25 > end) && start !== null) {
      spans.push([start - pad, s + pad]);
      start = null;
    }
  }
  return spans;
}

/** A road bridge: deck under the road and both sidewalks, parapets with posts at the ends. */
function bridge(b, st, s0, s1) {
  const half = st.width / 2;
  const segs = Math.max(2, Math.ceil((s1 - s0) / 1.0));
  const edge = half + SIDEWALK + 0.18;
  for (let k = 0; k < segs; k++) {
    const sa = s0 + ((s1 - s0) * k) / segs;
    const sb = s0 + ((s1 - s0) * (k + 1)) / segs;
    const a = st.path.pointAt(sa);
    const c = st.path.pointAt(sb);
    const mid = a.clone().add(c).multiplyScalar(0.5);
    const tan = c.clone().sub(a);
    const len = tan.length() + 0.08;
    tan.normalize();
    const ry = Math.atan2(tan.x, tan.z);
    for (const side of [-1, 1]) {
      const nx = -tan.z * side * edge;
      const nz = tan.x * side * edge;
      b.box([mid.x + nx, CURB_H, mid.z + nz], [0.36, 0.72, len], P.stone, { rot: [0, ry, 0] });
      b.box([mid.x + nx, CURB_H + 0.72, mid.z + nz], [0.46, 0.1, len], P.cream, { rot: [0, ry, 0] });
    }
    // deck underside so the bridge has thickness over the water
    b.box([mid.x, -0.62, mid.z], [2 * edge + 0.5, 0.66, len], P.concrete, { rot: [0, ry, 0] });
  }
  for (const ss of [s0, s1]) {
    const a = st.path.pointAt(ss);
    const tn = st.path.tangentAt(ss);
    for (const side of [-1, 1]) {
      const x = a.x - tn.z * side * edge;
      const z = a.z + tn.x * side * edge;
      b.box([x, 0, z], [0.7, CURB_H + 1.05, 0.7], P.stone);
      b.pyramid([x, CURB_H + 1.05, z], [0.78, 0.35, 0.78], P.warmGray);
    }
  }
}

function bridgeColliders(st, s0, s1) {
  const half = st.width / 2;
  const edge = half + SIDEWALK + 0.18;
  for (let s = s0; s <= s1; s += 1) {
    for (const side of [-1, 1]) {
      const a = along(st.path, s, side * edge);
      colliders.addCircle(a.x, a.z, 0.5, { h: 1, kind: 'wall' });
    }
  }
}

/** Lamps, benches, bins, hydrants, street trees, bridges along the timeline road.*/
export function roadFurniture() {
  ensureCityMaterials();
  const defs = [];
  const tl = STREETS.find((s) => s.kind === 'timeline');
  const half = ROAD_W / 2;
  wetSpans(tl).forEach(([s0, s1], i) => {
    defs.push({ id: `bridge-${i}`, build: (b) => bridge(b, tl, s0, s1) });
    bridgeColliders(tl, s0, s1);
  });
  const dry = (a) => heightAt(a.x, a.z) > -0.1 && waterDist(a.x, a.z) > 1.5;
  const free = (s) => !nearJunction(tl, s, 3) && !PATH_CROSSINGS.some((c) => Math.abs(c - s) < 3);

  // Lamps every ~17 m, alternating sides; benches, bins, hydrants and street trees between them.
  let side = 1;
  let n = 0;
  const r = rng(808);
  for (let s = 6; s < road.length - 4; s += 13 * SPREAD) {
    const k = side;
    side = -side;
    if (!free(s)) continue;
    const bump = kerbBump(tl, k, s);
    const a = along(road, s, k * (half + bump + 0.45));
    if (!dry(a)) continue;
    if (occ.testCircle(a.x, a.z, 0.4, OCC.LANDMARK)) continue;
    occ.markCircle(a.x, a.z, 0.5, OCC.FURN);
    const id = `lamp-${n++}`;
    const ry = Math.atan2(a.tz * k, -a.tx * k); // bench faces the road
    const y = CURB_H;
    const items = [];
    // a bench on the back edge of the sidewalk, facing the road, with a bin beside it
    if (n % 3 === 0) {
      const sb = s + 2.2;
      const bp = along(road, sb, k * (half + kerbBump(tl, k, sb) + SIDEWALK - 0.4));
      if (!occ.testCircle(bp.x, bp.z, 0.9, OCC.LANDMARK | OCC.BUILDING | OCC.FURN)) {
        occ.markCircle(bp.x, bp.z, 0.9, OCC.FURN);
        items.push(() => placeModel('bench', bp.x, y, bp.z, ry, WORLD * 0.85));
        colliders.addBox(bp.x, bp.z, ...BENCH, ry, { h: 0.8, kind: 'bench' });
        const sn = s + 4.5; // clear of the bench's end
        const bn = along(road, sn, k * (half + kerbBump(tl, k, sn) + SIDEWALK - 0.4));
        if (!occ.testCircle(bn.x, bn.z, 0.35, OCC.LANDMARK | OCC.BUILDING | OCC.FURN)) {
          occ.markCircle(bn.x, bn.z, 0.35, OCC.FURN);
          items.push(() => placeModel('bin', bn.x, y, bn.z, ry, WORLD));
          colliders.addCircle(bn.x, bn.z, 0.42, { h: 1, kind: 'bin' });
        }
      }
    }
    // a hydrant at the kerb now and then
    if (n % 4 === 1) {
      const sh = s - 3.5;
      const hp = along(road, sh, k * (half + kerbBump(tl, k, sh) + 0.4));
      if (free(sh) && dry(hp) && !occ.testCircle(hp.x, hp.z, 0.4, OCC.LANDMARK | OCC.FURN)) {
        occ.markCircle(hp.x, hp.z, 0.4, OCC.FURN);
        items.push(() => placeModel('hydrant', hp.x, y, hp.z, ry, WORLD));
        colliders.addCircle(hp.x, hp.z, 0.2, { h: 0.8, kind: 'hydrant' });
      }
    }
    // a street tree in a pit half-way to the next lamp on this side
    {
      const st2 = s + 6.5 * SPREAD;
      const tb = kerbBump(tl, k, st2);
      const tp = along(road, st2, k * (half + tb + 0.62));
      if (free(st2) && dry(tp) && waterDist(tp.x, tp.z) > 3 && !occ.testCircle(tp.x, tp.z, 0.7, OCC.LANDMARK | OCC.FURN)) {
        occ.markCircle(tp.x, tp.z, 0.7, OCC.FURN);
        const tn = n;
        items.push((g) => pitTree(g, tp.x, tp.z, tn, r, 0, y));
        colliders.addCircle(tp.x, tp.z, 0.3, { h: 4, kind: 'tree' });
      }
    }
    colliders.addCircle(a.x, a.z, 0.2, { h: 4.3, kind: 'lamp' });
    defs.push({
      id,
      build(b) {
        b.group({ at: [0, y, 0] }, (g) => {
          placeLamp(a.x, a.z, ry, y);
          for (const it of items) it(g);
        });
      },
    });
  }

  return defs;
}

let streetDefsBuilt = null;

/**
 * Static furniture on the ring and connector streets: arm lamps, street trees, bins, hydrants,
 * bollards at the crossings, bus shelters, stop signs and bridges. Always present.
 * Registers colliders and occupancy once.
 */
export function streetFurnitureDefs() {
  ensureCityMaterials();
  if (streetDefsBuilt) return streetDefsBuilt;
  const lamps = [];
  const shelters = [];
  const stops = [];
  const bridges = [];
  const trees = [];
  const bins = [];
  const hydrants = [];
  const bollards = [];
  const r = rng(909);
  const okAt = (a, rad, mask = OCC.LANDMARK | OCC.FURN) => waterDist(a.x, a.z) > 2 && heightAt(a.x, a.z) > -0.1 && !occ.testCircle(a.x, a.z, rad, mask);
  for (const st of STREETS) {
    if (st.kind === 'timeline') continue;
    const half = st.width / 2;
    const L = st.path.length;
    for (const [s0, s1] of wetSpans(st)) {
      bridges.push([st, s0, s1]);
      bridgeColliders(st, s0, s1);
    }
    for (const k of [-1, 1]) {
      const spacing = (st.kind === 'ring' ? 26 : 22) * SPREAD;
      const first = st.closed ? (k > 0 ? spacing / 2 : 0) : k > 0 ? 7 : 7 + spacing / 2;
      let n = 0;
      for (let s = first; s < L - 3; s += spacing) {
        if (nearJunction(st, s, 2.5)) continue;
        const a = along(st.path, s, k * (half + kerbBump(st, k, s) + 0.42));
        if (!okAt(a, 0.4)) continue;
        occ.markCircle(a.x, a.z, 0.5, OCC.FURN);
        // arm reaches towards the road: local +z → (−k·n)
        const nx = -a.tz * k;
        const nz = a.tx * k;
        lamps.push([a.x, a.z, Math.atan2(-nx, -nz)]);
        colliders.addCircle(a.x, a.z, 0.2, { h: 6.5, kind: 'lamp' });
        n++;
        // street trees between the lamps (the ring's are planted with the other trees)
        const sm = s + spacing / 2;
        if (st.kind !== 'ring' && sm < L - 3 && !nearJunction(st, sm, 4)) {
          const t = along(st.path, sm, k * (half + kerbBump(st, k, sm) + 0.62));
          if (okAt(t, 0.7) && waterDist(t.x, t.z) > 3) {
            occ.markCircle(t.x, t.z, 0.7, OCC.FURN);
            trees.push([t.x, t.z, trees.length]);
            colliders.addCircle(t.x, t.z, 0.3, { h: 4, kind: 'tree' });
          }
        }
        // a bin behind every other lamp, a hydrant at the kerb every third
        if (n % 2 === 0) {
          const sb = s + 1.6;
          const bb = along(st.path, sb, k * (half + kerbBump(st, k, sb) + SIDEWALK - 0.4));
          if (okAt(bb, 0.35, OCC.LANDMARK | OCC.FURN | OCC.BUILDING)) {
            occ.markCircle(bb.x, bb.z, 0.35, OCC.FURN);
            bins.push([bb.x, bb.z]);
            colliders.addCircle(bb.x, bb.z, 0.42, { h: 1, kind: 'bin' });
          }
        }
        if (n % 3 === 1) {
          const sh = s - 4;
          if (sh > 3 && !nearJunction(st, sh, 3)) {
            const hp = along(st.path, sh, k * (half + kerbBump(st, k, sh) + 0.4));
            if (okAt(hp, 0.4)) {
              occ.markCircle(hp.x, hp.z, 0.4, OCC.FURN);
              hydrants.push([hp.x, hp.z, Math.atan2(-nx, -nz), r() < 0.7 ? '#c8302a' : '#e0b12a']);
              colliders.addCircle(hp.x, hp.z, 0.2, { h: 0.8, kind: 'hydrant' });
            }
          }
        }
      }
    }
  }
  // bollards guard the corners of every zebra beside a junction
  for (const j of JUNCTIONS) {
    const st = j.main;
    const L = st.path.length;
    let sz = j.sj - mouthHalf(j) - 1.7;
    if (st.closed) sz = (sz + L) % L;
    for (const k of [-1, 1]) {
      for (const ds of [-1.75, 1.75]) {
        const sv = sz + ds;
        const a = along(st.path, sv, k * (st.width / 2 + kerbBump(st, k, sv) + 0.32));
        if (!okAt(a, 0.2)) continue;
        occ.markCircle(a.x, a.z, 0.25, OCC.FURN);
        bollards.push([a.x, a.z]);
        colliders.addCircle(a.x, a.z, 0.12, { h: 0.9, kind: 'bollard' });
      }
    }
  }
  // bus shelters on the ring's outer sidewalk, mid-way along each side
  const ring = STREETS.find((s) => s.kind === 'ring');
  const rh = ring.width / 2;
  for (const frac of [0.04, 0.29, 0.56, 0.79]) {
    let s = ring.path.length * frac;
    for (let tries = 0; tries < 16 && (nearJunction(ring, s, 6) || kerbBump(ring, 1, s - 2) > 0 || kerbBump(ring, 1, s + 2) > 0); tries++) s += 5;
    const a = along(ring.path, s, rh + SIDEWALK - 0.55);
    if (occ.testCircle(a.x, a.z, 1.8, OCC.FURN | OCC.LANDMARK)) continue;
    occ.markCircle(a.x, a.z, 1.9, OCC.FURN);
    // open side faces the road: local +z → inward normal (−n)
    const ry = Math.atan2(a.tz, -a.tx);
    shelters.push([a.x, a.z, ry]);
    colliders.addBox(a.x - Math.sin(ry) * 0.55, a.z - Math.cos(ry) * 0.55, 3.2, 0.25, ry, { h: 2.5, kind: 'wall' });
    const bb = along(ring.path, s + 2.4, rh + SIDEWALK - 0.4);
    bins.push([bb.x, bb.z]);
    colliders.addCircle(bb.x, bb.z, 0.42, { h: 1, kind: 'bin' });
  }
  // stop signs where connectors meet the ring and the paved timeline road
  for (const j of JUNCTIONS) {
    const c = j.conn;
    const half = c.width / 2;
    const L = c.path.length;
    // traffic heading into the junction keeps right; the sign stands on its right-hand curb
    const s = j.end ? L - (j.main.width / 2 + SIDEWALK + 2.6) : j.main.width / 2 + SIDEWALK + 2.6;
    const k = j.end ? 1 : -1;
    const a = along(c.path, s, k * (half + 0.4));
    const ry = j.end ? Math.atan2(-a.tx, -a.tz) : Math.atan2(a.tx, a.tz); // sign faces oncoming traffic
    stops.push([a.x, a.z, ry]);
    occ.markCircle(a.x, a.z, 0.4, OCC.FURN);
    colliders.addCircle(a.x, a.z, 0.12, { h: 2.6, kind: 'post' });
  }

  const defs = [
    {
      id: 'street-furniture',
      build(b) {
        b.group({ at: [0, CURB_H, 0] }, (g) => {
          for (const [x, z, ry] of lamps) placeLamp(x, z, ry, CURB_H);
          for (const [x, z] of bins) placeModel('bin', x, CURB_H, z, (x * 3.1 + z) % 6.28, WORLD);
          for (const [x, z, ry] of hydrants) placeModel('hydrant', x, CURB_H, z, ry, WORLD);
          for (const [x, z] of bollards) bollard(g, x, z);
          for (const [x, z, ry] of shelters) {
            g.group({ at: [x, 0, z], ry }, (h) => {
              h.box([0, 2.35, 0], [3.5, 0.1, 1.55], '#4a5057', { mat: 'metal' });
              h.box([0, 2.45, 0], [3.4, 0.05, 1.45], P.glassBlue, { mat: 'shiny' });
              h.box([0, 0.05, -0.62], [3.1, 2.25, 0.04], '#cfe0e8', { mat: 'shiny' });
              for (const sx of [-1.6, 1.6]) {
                h.box([sx, 0, -0.62], [0.08, 2.35, 0.08], '#4a5057', { mat: 'metal' });
                h.box([sx, 0, 0.55], [0.08, 2.35, 0.08], '#4a5057', { mat: 'metal' });
                h.box([sx, 0.05, -0.05], [0.04, 2.25, 1.1], '#cfe0e8', { mat: 'shiny' });
              }
              h.box([0, 0.45, -0.38], [2.4, 0.06, 0.38], P.wood);
              h.box([0.4, 0, -0.38], [0.06, 0.45, 0.3], P.charcoal, { mat: 'metal' });
              h.box([-0.8, 0, -0.38], [0.06, 0.45, 0.3], P.charcoal, { mat: 'metal' });
              // advertising panel at the end, lit
              h.box([1.62, 0.25, 0], [0.12, 1.75, 1.15], '#4a5057', { mat: 'metal' });
              h.box([1.69, 0.35, 0], [0.02, 1.55, 0.98], P.signs[2], { mat: 'lit' });
              // stop flag on its own post
              h.cyl([-2.2, 0, 0.6], [0.08, 2.6, 0.08], P.steel, { seg: 8, mat: 'metal' });
              h.box([-2.2, 2.35, 0.6], [0.5, 0.5, 0.04], '#2a6ebb', { mat: 'lit' });
            });
          }
          for (const [x, z, ry] of stops) {
            g.group({ at: [x, 0, z], ry }, (h) => {
              h.cyl([0, 0, 0], [0.08, 2.1, 0.08], P.steel, { seg: 8, mat: 'metal' });
              h.cyl([0, 2.3, 0.05], [0.62, 0.04, 0.62], P.red, { seg: 8, center: true, rot: [Math.PI / 2, 0, 0] });
              h.cyl([0, 2.3, 0.075], [0.52, 0.012, 0.52], P.white, { seg: 8, center: true, rot: [Math.PI / 2, 0, 0] });
              h.cyl([0, 2.3, 0.082], [0.46, 0.012, 0.46], P.red, { seg: 8, center: true, rot: [Math.PI / 2, 0, 0] });
            });
          }
          for (const [x, z, i] of trees) pitTree(g, x, z, i, r, 0, CURB_H);
        });
        for (const [st, s0, s1] of bridges) bridge(b, st, s0, s1);
      },
    },
  ];
  streetDefsBuilt = defs;
  return defs;
}

/** Parks and gardens use these too. */
export { conifer, columnar, bush, bench, globeLamp, bin, hydrant, bollard, pitTree };
