// The island: a cut-away plinth with soil strata, a heightfield meadow with a creek and pond
// carved into it, water that freezes, a waterfall over the front edge, and the streets.
//
// Streets: every street in STREETS is an asphalt ribbon with lane markings drawn procedurally in
// the shader (edge lines, a dashed centre line, a double yellow line on the ring), raised
// sidewalks with curbs on both sides, zebra crossings and stop lines at the junctions where the
// connectors meet the ring and the timeline road. The timeline road is paved up to uPaved (the
// walker's position) and drawn as a blueprint beyond it; past S_NOW it is a gravel track.
//
// Exports used elsewhere: heightAt, waterDist, WATER_Y, buildTerrain, plus surfaceAt (height of
// the walkable / drivable surface: road, sidewalk, bridge deck or ground), ROAD_Y, CURB_H,
// JUNCTIONS, PARK_PATHS, PARK_PLAZAS, PARK_BRIDGES (city.js and decor.js build on them).
import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  Color,
  PlaneGeometry,
  ShaderMaterial,
  LineSegments,
  LineBasicMaterial,
  DoubleSide,
  Group,
  BoxGeometry,
  Vector3,
  CatmullRomCurve3,
} from 'three';
import { U, makeWater } from './materials.js';
import { ISLAND, ROAD_W, SIDEWALK, STREETS, CREEK, CREEK2, CREEK_W, POND, PLACES, road, rng, S_NOW, S_FUTURE } from './layout.js';

const HW = ISLAND.w / 2;
const HD = ISLAND.d / 2;
const BED = -0.85;
export const WATER_Y = -0.24;

function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz)));
  const dx = ax + vx * t - px;
  const dz = az + vz * t - pz;
  return Math.sqrt(dx * dx + dz * dz);
}

function polyDist(px, pz, poly) {
  let d = Infinity;
  for (let i = 1; i < poly.length; i++) d = Math.min(d, segDist(px, pz, poly[i - 1][0], poly[i - 1][1], poly[i][0], poly[i][1]));
  return d;
}

/** Signed distance to the water's edge (negative inside water). */
export function waterDist(x, z) {
  const c = Math.min(polyDist(x, z, CREEK), polyDist(x, z, CREEK2)) - CREEK_W / 2;
  const p = Math.hypot(x - POND.x, z - POND.z) - POND.r;
  // gentle wobble so banks look hand-made
  const wob = Math.sin(x * 0.9 + z * 0.4) * 0.25 + Math.sin(z * 1.3 - x * 0.2) * 0.2;
  return Math.min(c, p) + wob;
}

export function heightAt(x, z) {
  const d = waterDist(x, z);
  const k = Math.max(0, Math.min(1, (d + 1.1) / 1.9));
  const s = k * k * (3 - 2 * k);
  return BED * (1 - s);
}

function makeTerrainMaterial() {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.97, flatShading: true });
  m.userData.grass = { value: new Color('#86b85e') };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uGrass = m.userData.grass;
    shader.uniforms.uSnow = U.uSnow;
    shader.uniforms.uSnowColor = U.uSnowColor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float bank;\nattribute float tone;\nvarying float vBank;\nvarying float vTone;\nvarying vec3 vWP2;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBank = bank; vTone = tone; vWP2 = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uGrass;\nuniform float uSnow;\nuniform vec3 uSnowColor;\nvarying float vBank;\nvarying float vTone;\nvarying vec3 vWP2;\n' + HASH,
      )
      .replace(
        '#include <color_fragment>',
        `vec3 sand = vec3(0.80, 0.72, 0.52);
         vec3 g = uGrass * (1.0 + vTone * 0.07);
         // a lawn, not a carpet: broad tonal drift, drier patches, clover, blade speckle up close
         float gfw = length(fwidth(vWP2.xz));
         float gfine = 1.0 - smoothstep(0.02, 0.07, gfw);
         g *= 0.9 + 0.17 * tNoise(vWP2.xz * 0.07) + 0.07 * tNoise(vWP2.xz * 0.55);
         g = mix(g, vec3(0.64, 0.63, 0.38), smoothstep(0.6, 0.92, tNoise(vWP2.xz * 0.12 + 3.7)) * 0.4);
         g = mix(g, g * vec3(0.86, 0.98, 0.84), smoothstep(0.55, 0.8, tNoise(vWP2.xz * 1.9 + 9.1)) * 0.5);
         g *= 1.0 + (tHash(floor(vWP2.xz * 22.0)) - 0.5) * 0.16 * gfine;
         vec3 c = mix(g, sand, smoothstep(0.25, 0.85, vBank));
         float under = smoothstep(-0.25, -0.6, vWP2.y);
         c = mix(c, vec3(0.42, 0.38, 0.30), under);
         float snow = uSnow * (1.0 - under * 0.7);
         float snowPatch = 0.5 + 0.5 * sin(vWP2.x * 0.37 + sin(vWP2.z * 0.29) * 2.0);
         snow = clamp(snow * 1.3 - snowPatch * 0.3 * (1.0 - uSnow), 0.0, 1.0);
         c = mix(c, uSnowColor * (0.97 + vTone * 0.03), snow);
         diffuseColor.rgb = c;`,
      );
  };
  m.customProgramCacheKey = () => 'terrain';
  return m;
}

function buildHeightfield(step = 0.5) {
  const nx = Math.round(ISLAND.w / step);
  const nz = Math.round(ISLAND.d / step);
  const pos = [];
  const bank = [];
  const tone = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = -HW + i * step;
      const z = -HD + j * step;
      const y = heightAt(x, z);
      pos.push(x, y, z);
      const d = waterDist(x, z);
      bank.push(1 - Math.max(0, Math.min(1, (d - 0.2) / 1.6)));
      const n = Math.sin(x * 0.31 + Math.sin(z * 0.17) * 3) * 0.5 + Math.sin(z * 0.23 - x * 0.11) * 0.5;
      tone.push(n);
    }
  }
  const idx = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('bank', new Float32BufferAttribute(bank, 1));
  g.setAttribute('tone', new Float32BufferAttribute(tone, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geometry: g, nx, nz, step };
}

// A vertical skirt along one island edge following the terrain profile, plus strata below.
function buildPlinth() {
  const group = new Group();
  const layers = [
    { top: 0, bottom: -1.5, color: '#9d7a59' },
    { top: -1.5, bottom: -3.1, color: '#86664c' },
    { top: -3.1, bottom: -4.6, color: '#6a5a50' },
  ];
  const step = 0.5;
  const sides = [
    { from: [-HW, HD], to: [HW, HD], n: [0, 1] },
    { from: [HW, HD], to: [HW, -HD], n: [1, 0] },
    { from: [HW, -HD], to: [-HW, -HD], n: [0, -1] },
    { from: [-HW, -HD], to: [-HW, HD], n: [-1, 0] },
  ];
  for (const L of layers) {
    const pos = [];
    for (const sd of sides) {
      const len = Math.hypot(sd.to[0] - sd.from[0], sd.to[1] - sd.from[1]);
      const n = Math.round(len / step);
      for (let i = 0; i < n; i++) {
        const t0 = i / n;
        const t1 = (i + 1) / n;
        const x0 = sd.from[0] + (sd.to[0] - sd.from[0]) * t0;
        const z0 = sd.from[1] + (sd.to[1] - sd.from[1]) * t0;
        const x1 = sd.from[0] + (sd.to[0] - sd.from[0]) * t1;
        const z1 = sd.from[1] + (sd.to[1] - sd.from[1]) * t1;
        const top0 = L.top === 0 ? heightAt(x0, z0) : L.top;
        const top1 = L.top === 0 ? heightAt(x1, z1) : L.top;
        // two triangles, outward facing
        pos.push(x0, top0, z0, x0, L.bottom, z0, x1, L.bottom, z1);
        pos.push(x0, top0, z0, x1, L.bottom, z1, x1, top1, z1);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const m = new MeshStandardMaterial({ color: L.color, roughness: 1, flatShading: true });
    const mesh = new Mesh(g, m);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  // underside
  const under = new Mesh(new BoxGeometry(ISLAND.w, 0.2, ISLAND.d), new MeshStandardMaterial({ color: '#4d433d', roughness: 1 }));
  under.position.y = -4.7;
  group.add(under);
  // thin strata lines (darker seams) for the cut-away look
  for (const y of [-1.5, -3.1]) {
    const seam = new Mesh(new BoxGeometry(ISLAND.w + 0.06, 0.07, ISLAND.d + 0.06), new MeshStandardMaterial({ color: '#5b4a3e', roughness: 1 }));
    seam.position.y = y;
    group.add(seam);
  }
  return group;
}

function buildWaterfall(x, width) {
  const g = new PlaneGeometry(width, 9, 1, 1);
  g.translate(0, -4.5, 0);
  const m = new ShaderMaterial({
    uniforms: { uTime: U.uTime, uFreeze: U.uFreeze },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; uniform float uFreeze; varying vec2 vUv;
      float h(float n){ return fract(sin(n) * 43758.5453); }
      void main(){
        float x = vUv.x * 14.0;
        float col = floor(x);
        float sp = 0.6 + h(col) * 0.8;
        float streak = fract(vUv.y * 2.5 + uTime * sp * (1.0 - uFreeze * 0.97) + h(col * 3.1));
        float line = smoothstep(0.0, 0.25, streak) * smoothstep(1.0, 0.55, streak);
        vec3 deep = vec3(0.35, 0.62, 0.80);
        vec3 foam = vec3(0.92, 0.97, 1.0);
        vec3 c = mix(deep, foam, line * 0.55 + smoothstep(0.9, 1.0, vUv.y) * 0.6);
        c = mix(c, vec3(0.86, 0.93, 0.97), uFreeze);
        float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        float fade = smoothstep(0.0, 0.75, vUv.y);
        gl_FragColor = vec4(c, (0.55 + line * 0.35) * edge * fade);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true, // a flat sheet: only one face is ever in view
  });
  const mesh = new Mesh(g, m);
  mesh.position.set(x, WATER_Y, HD + 0.05);
  mesh.renderOrder = 4;
  return mesh;
}


// ---------------------------------------------------------------- streets

export const ROAD_Y = 0.07; // ring + timeline asphalt
const CONN_Y = 0.05; // connector asphalt sits a hair lower, so the main road wins where they overlap
export const CURB_H = 0.16; // sidewalk top
const PATH_Y = 0.035; // park paths
const DECK_Y = 0.24; // footbridge decks over the creeks
const STEP = 0.5;

const TL = STREETS.find((s) => s.kind === 'timeline');
const RINGST = STREETS.find((s) => s.kind === 'ring');
const _P = new Vector3();
const _T = new Vector3();

/** [x, z] at arc s, `lat` metres to the right of the direction of travel. */
function offsetAt(path, s, lat) {
  path.pointAt(s, _P);
  path.tangentAt(s, _T);
  return [_P.x - _T.z * lat, _P.z + _T.x * lat];
}

/**
 * Where the connector streets meet the ring (their start) and the timeline road (their end).
 * main: the street joined; sj: arc on it; side: which side of it (+1 = right of its travel
 * direction); away: unit direction of the connector leaving the main street; sin: |sin| of the
 * junction angle; paved: the junction is on a paved stretch (always, except the 2027 gravel).
 */
export const JUNCTIONS = (() => {
  const out = [];
  for (const c of STREETS) {
    if (c.kind !== 'street') continue;
    for (const end of [0, 1]) {
      const s = end ? c.path.length : 0;
      const P = c.path.pointAt(s);
      const pr = RINGST.path.project(P.x, P.z);
      const pt = TL.path.project(P.x, P.z);
      const main = pr.dist < pt.dist ? RINGST : TL;
      const sj = (main === RINGST ? pr : pt).s;
      const t = c.path.tangentAt(Math.min(c.path.length - 0.05, Math.max(0.05, s)));
      const away = end ? [-t.x, -t.z] : [t.x, t.z];
      const tm = main.path.tangentAt(sj);
      const side = Math.sign(away[0] * -tm.z + away[1] * tm.x) || 1;
      const sin = Math.max(0.45, Math.abs(tm.x * away[1] - tm.z * away[0]));
      out.push({ conn: c, end, main, sj, side, x: P.x, z: P.z, away, sin, paved: main.kind !== 'timeline' || sj < S_NOW });
    }
  }
  return out;
})();

/** Half-length along the main street of a junction's mouth (connector road + its sidewalks). */
export const mouthHalf = (j) => (j.conn.width / 2 + SIDEWALK) / j.sin;

/** Arc distance along a street, wrapping on closed loops. */
function arcGap(st, a, b) {
  const d = Math.abs(a - b);
  return st.closed ? Math.min(d, st.path.length - d) : d;
}

/** Arc on connector c where the point `lat` to its right reaches the main street's curb line. */
function trimArc(c, lat, end, main) {
  const L = c.path.length;
  const mh = main.width / 2;
  const f = (s) => {
    const [x, z] = offsetAt(c.path, s, lat);
    return main.path.project(x, z).dist - mh;
  };
  // lo: inside the main road (f < 0), hi: outside (f > 0)
  let lo = end ? L : 0;
  let hi = end ? Math.max(0, L - 22) : Math.min(L, 22);
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Arcs on connector c where its road / sidewalk edges meet the ring (start) and timeline road (end). */
const TRIM = new Map();
export function connectorTrim(c, lat) {
  const k = `${c.id}|${lat.toFixed(2)}`;
  let v = TRIM.get(k);
  if (!v) {
    const js = JUNCTIONS.filter((j) => j.conn === c);
    v = [trimArc(c, lat, 0, js.find((j) => j.end === 0).main), trimArc(c, lat, 1, js.find((j) => j.end === 1).main)];
    TRIM.set(k, v);
  }
  return v;
}

/** Vertex accumulator: positions + named float attributes + index. */
class Acc {
  constructor(attrs) {
    this.pos = [];
    this.idx = [];
    this.attrs = Object.fromEntries(Object.entries(attrs).map(([k, n]) => [k, { n, v: [] }]));
    this.count = 0;
  }
  vert(x, y, z, vals) {
    this.pos.push(x, y, z);
    for (const [k, a] of Object.entries(this.attrs)) {
      const v = vals[k];
      if (a.n === 1) a.v.push(v ?? 0);
      else for (let i = 0; i < a.n; i++) a.v.push(v ? v[i] : 0);
    }
    return this.count++;
  }
  /** Stitch two rows of vertices into a strip whose faces point along `want` ([x, y, z]). */
  stitch(A, B, want) {
    const p = this.pos;
    const m = Math.max(0, Math.floor((A.length - 1) / 2));
    const a = A[m] * 3;
    const b = B[m] * 3;
    const c = A[Math.min(A.length - 1, m + 1)] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const flip = nx * want[0] + ny * want[1] + nz * want[2] < 0;
    for (let i = 0; i < A.length - 1; i++) {
      if (!flip) this.idx.push(A[i], B[i], A[i + 1], B[i], B[i + 1], A[i + 1]);
      else this.idx.push(A[i], A[i + 1], B[i], B[i], A[i + 1], B[i + 1]);
    }
  }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    for (const [k, a] of Object.entries(this.attrs)) g.setAttribute(k, new Float32BufferAttribute(a.v, a.n));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

const KIND = { timeline: 0, ring: 1, street: 2 }; // 3: parking lay-by

/** Edge-line mute flags [left, right] at arc s of a main street (open mouths of junctions). */
function muteAt(st, s) {
  const m = [0, 0];
  for (const j of JUNCTIONS) {
    if (j.main !== st) continue;
    if (arcGap(st, s, j.sj) < (j.conn.width / 2 + 0.6) / j.sin) m[j.side > 0 ? 1 : 0] = 1;
  }
  return m;
}

/** Asphalt strip; edge A (left, lat −half) runs over [a0, a1], edge B (right) over [b0, b1]. */
function roadStrip(acc, st, a0, a1, b0, b1, y) {
  const half = st.width / 2;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(a1 - a0), Math.abs(b1 - b0)) / STEP));
  const A = [];
  const B = [];
  const kind = KIND[st.kind];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    for (const [lat, s, row] of [[-half, a0 + (a1 - a0) * u, A], [half, b0 + (b1 - b0) * u, B]]) {
      const [x, z] = offsetAt(st.path, s, lat);
      const pave = st.kind === 'timeline' ? s : -1;
      const mute = st.kind === 'street' ? [0, 0] : muteAt(st, s);
      row.push(acc.vert(x, y, z, { arc: s, lat, halfw: half, kind, pave, mute }));
    }
  }
  acc.stitch(A, B, [0, 1, 0]);
}

/**
 * One side of a raised sidewalk. k: +1 right / −1 left of travel. Inner (curb) edge at lat
 * k·half runs over arcs [i0, i1], outer edge at k·(half + SIDEWALK) over [o0, o1].
 */
function sidewalkBand(acc, path, k, half, i0, i1, o0, o1, { pave = false, roadY = ROAD_Y, caps = true, bump = null } = {}) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(i1 - i0), Math.abs(o1 - o0)) / STEP));
  const top = [[], []];
  const curb = [[], []];
  const outer = [[], []];
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const si = i0 + (i1 - i0) * u;
    const so = o0 + (o1 - o0) * u;
    const bi = bump ? bump(si) : 0;
    const bo = bump ? bump(so) : 0;
    const [xi, zi] = offsetAt(path, si, k * (half + bi));
    const [xo, zo] = offsetAt(path, so, k * (half + SIDEWALK + bo));
    const pi = pave ? si : -1;
    const po = pave ? so : -1;
    top[0].push(acc.vert(xi, CURB_H, zi, { arc: si, u: 0, part: 0, pave: pi }));
    top[1].push(acc.vert(xo, CURB_H, zo, { arc: so, u: 1, part: 0, pave: po }));
    curb[0].push(acc.vert(xi, roadY - 0.012, zi, { arc: si, u: 0, part: 1, pave: pi }));
    curb[1].push(acc.vert(xi, CURB_H, zi, { arc: si, u: 0, part: 1, pave: pi }));
    outer[0].push(acc.vert(xo, CURB_H, zo, { arc: so, u: 1, part: 2, pave: po }));
    outer[1].push(acc.vert(xo, -0.04, zo, { arc: so, u: 1, part: 2, pave: po }));
    rows.push([xi, zi, xo, zo, si, so]);
  }
  const m = rows[Math.floor(n / 2)];
  const nx = m[2] - m[0];
  const nz = m[3] - m[1]; // points from the curb outwards
  acc.stitch(top[0], top[1], [0, 1, 0]);
  acc.stitch(curb[0], curb[1], [-nx, 0, -nz]);
  acc.stitch(outer[0], outer[1], [nx, 0, nz]);
  if (!caps) return;
  for (const [r, dir] of [[rows[0], -1], [rows[n], 1]]) {
    const [xi, zi, xo, zo, si, so] = r;
    path.tangentAt((si + so) / 2, _T);
    const pi = pave ? si : -1;
    const a = acc.vert(xi, roadY - 0.012, zi, { arc: si, part: 1, pave: pi });
    const b = acc.vert(xi, CURB_H, zi, { arc: si, part: 1, pave: pi });
    const c = acc.vert(xo, CURB_H, zo, { arc: so, part: 1, pave: pi });
    const d = acc.vert(xo, -0.04, zo, { arc: so, part: 1, pave: pi });
    acc.stitch([a, b], [d, c], [_T.x * dir, 0, _T.z * dir]);
  }
}

/** Arc intervals [s0, s1] along a main street where its sidewalk on `side` exists. */
function sidewalkPieces(st, side) {
  const L = st.path.length;
  const cuts = JUNCTIONS.filter((j) => j.main === st && j.side === side)
    .map((j) => [j.sj - mouthHalf(j) - 0.02, j.sj + mouthHalf(j) + 0.02])
    .sort((a, b) => a[0] - b[0]);
  if (st.closed) {
    if (!cuts.length) return [[0, L]];
    const out = [];
    for (let i = 0; i < cuts.length; i++) {
      const a = cuts[i][1];
      let b = cuts[(i + 1) % cuts.length][0];
      if (b <= a) b += L;
      out.push([a, b]);
    }
    return out;
  }
  const end = st.kind === 'timeline' ? S_FUTURE : L;
  const out = [];
  let a = 0;
  for (const [c0, c1] of cuts) {
    if (c0 > a) out.push([a, Math.min(c0, end)]);
    a = Math.max(a, c1);
  }
  if (a < end) out.push([a, end]);
  return out.filter(([x, y]) => y - x > 0.3);
}

/** Flat quad on a street: arc range [s0, s1], lateral range [l0, l1]. */
function markQuad(acc, path, s0, s1, l0, l1, y, pave) {
  const q = [
    offsetAt(path, s0, l0),
    offsetAt(path, s0, l1),
    offsetAt(path, s1, l0),
    offsetAt(path, s1, l1),
  ].map(([x, z]) => acc.vert(x, y, z, { pave }));
  acc.stitch([q[0], q[2]], [q[1], q[3]], [0, 1, 0]);
}

/** Zebra crossing across a street centred at arc s (stripes run along the street). */
function zebra(acc, st, s, y, pave, len = 2.6) {
  const half = st.width / 2 - 0.35;
  for (let l = -half; l < half - 0.2; l += 0.9) markQuad(acc, st.path, s - len / 2, s + len / 2, l, Math.min(half, l + 0.5), y, pave);
}

// ---------------------------------------------------------------- park paths

const circle = (cx, cz, r, n, a0 = 0) => Array.from({ length: n }, (_, i) => [cx + Math.cos(a0 + (i / n) * Math.PI * 2) * r, cz + Math.sin(a0 + (i / n) * Math.PI * 2) * r]);
const LOOP_R = POND.r + 5.5;
const onLoop = (deg) => [POND.x + Math.cos((deg * Math.PI) / 180) * LOOP_R, POND.z + Math.sin((deg * Math.PI) / 180) * LOOP_R];

/** Central Park paths: a loop round the pond and spokes out to the timeline road's sidewalks. */
export const PARK_PATHS = [
  { id: 'pond-loop', w: 2.4, closed: true, ctrl: circle(POND.x, POND.z, LOOP_R, 24) },
  { id: 'west', w: 2.2, ctrl: [onLoop(180), [-24, 4.5], [-38, 3], [-50, 0.5], [-61, -0.8]] },
  { id: 'west-lawn', w: 1.8, ctrl: [[-38, 3], [-40.5, 14], [-37.5, 25], [-31, 36]] },
  { id: 'south-west', w: 2.0, ctrl: [onLoop(128), [-6.5, 24], [-5.5, 30], [-5.2, 37]] },
  { id: 'south-east', w: 2.0, ctrl: [onLoop(58), [18, 26], [20.5, 31], [21.2, 37.5]] },
  { id: 'east', w: 2.2, ctrl: [onLoop(-12), [34, -3.5], [46, -7.2], [62, -9.6]] },
  { id: 'north', w: 2.0, ctrl: [onLoop(-112), [-10, -13], [-14, -18.5], [-15.4, -29]] },
  { id: 'north-east', w: 1.8, ctrl: [onLoop(-58), [17.5, -18], [18.6, -24], [19.4, -29.5]] },
  { id: 'pavilion', w: 1.8, ctrl: [[-25, 4.5], [-26, 7.5]] },
  { id: 'cafe', w: 1.6, ctrl: [[18, 26], [13.5, 26.5]] },
  { id: 'playground', w: 1.6, ctrl: [[34, -3.5], [36, 1]] },
].map((p) => {
  const curve = new CatmullRomCurve3(p.ctrl.map(([x, z]) => new Vector3(x, 0, z)), !!p.closed, 'centripetal');
  const n = Math.max(4, Math.ceil(curve.getLength() / 0.6));
  return { ...p, pts: curve.getSpacedPoints(n).map((v) => [v.x, v.z]) };
});

/** Paved plazas in the park (fountain, bandstand, café terrace, playground). */
export const PARK_PLAZAS = [
  { id: 'fountain', x: onLoop(180)[0], z: onLoop(180)[1], r: 3.6 },
  { id: 'pavilion', x: -26.5, z: 11.5, r: 5.4 },
  { id: 'cafe', x: 11, z: 27, r: 4.2 },
  { id: 'playground', x: 36.5, z: 6, r: 6 },
];

/** Stretches where a park path crosses water: footbridges (built in city.js). */
export const PARK_BRIDGES = (() => {
  const out = [];
  for (const p of PARK_PATHS) {
    let start = null;
    for (let i = 0; i < p.pts.length; i++) {
      const [x, z] = p.pts[i];
      const wet = waterDist(x, z) < 0.9;
      if (wet && start === null) start = i;
      if ((!wet || i === p.pts.length - 1) && start !== null) {
        const a = p.pts[Math.max(0, start - 2)];
        const b = p.pts[Math.min(p.pts.length - 1, i + 1)];
        out.push({ path: p.id, x0: a[0], z0: a[1], x1: b[0], z1: b[1], w: p.w + 0.4 });
        start = null;
      }
    }
  }
  return out;
})();

// ---------------------------------------------------------------- parking lay-bys
//
// Kerbside parking: short lay-bys where the kerb and sidewalk step back BAY_D metres so parked cars
// sit clear of the traffic lane. Each bay holds n cars (BAY_SLOT each) between two tapered ends.
// The sidewalk follows the bay (kerbBump), the bay itself is block-paved asphalt with slot marks.

export const BAY_D = 2.5;
export const BAY_SLOT = 6.2;
export const BAY_TAPER = 2.6;
/** Lateral offset of a parked car's centre from the street centreline, beyond the half width. */
export const BAY_CAR = 1.25;

function bayProfile(b, s) {
  const e = Math.min(s - b.s0, b.s1 - s);
  if (e <= 0) return 0;
  if (e >= BAY_TAPER) return BAY_D;
  const t = e / BAY_TAPER;
  return BAY_D * t * t * (3 - 2 * t);
}

export const PARKING_BAYS = (() => {
  // which streets' corridors (road + sidewalks + 0.6 m) cover each 0.5 m cell
  const C = 0.5;
  const nx = Math.round(ISLAND.w / C);
  const nz = Math.round(ISLAND.d / C);
  const grid = new Uint16Array(nx * nz);
  STREETS.forEach((st, i) => {
    const r = st.width / 2 + SIDEWALK + 0.6;
    for (let s = 0; s <= st.path.length; s += 0.5) {
      const p = st.path.pointAt(s);
      const i0 = Math.max(0, Math.floor((p.x - r + HW) / C));
      const i1 = Math.min(nx - 1, Math.floor((p.x + r + HW) / C));
      const j0 = Math.max(0, Math.floor((p.z - r + HD) / C));
      const j1 = Math.min(nz - 1, Math.floor((p.z + r + HD) / C));
      for (let j = j0; j <= j1; j++) {
        for (let ii = i0; ii <= i1; ii++) {
          const dx = -HW + (ii + 0.5) * C - p.x;
          const dz = -HD + (j + 0.5) * C - p.z;
          if (dx * dx + dz * dz <= r * r) grid[j * nx + ii] |= 1 << i;
        }
      }
    }
  });
  const otherStreet = (bit, x, z) => {
    const ii = Math.floor((x + HW) / C);
    const j = Math.floor((z + HD) / C);
    if (ii < 0 || j < 0 || ii >= nx || j >= nz) return true;
    return (grid[j * nx + ii] & ~bit) !== 0;
  };
  const places = Object.values(PLACES);
  const landmarkHit = (x, z) =>
    places.some((pl) => {
      const c = Math.cos(pl.ry || 0);
      const sn = Math.sin(pl.ry || 0);
      const dx = x - pl.x;
      const dz = z - pl.z;
      return Math.abs(dx * c - dz * sn) < pl.w / 2 + 2.5 && Math.abs(dx * sn + dz * c) < pl.d / 2 + 2.5;
    });
  const plazaHit = (x, z) => PARK_PLAZAS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 1.5);
  const pathHit = (x, z) =>
    PARK_PATHS.some((p) => {
      const rr = p.w / 2 + 1.0;
      for (const [px, pz] of p.pts) if (Math.abs(px - x) < rr && Math.abs(pz - z) < rr && Math.hypot(px - x, pz - z) < rr) return true;
      return false;
    });
  const nearJ = (st, s0, s1) =>
    JUNCTIONS.some((j) => {
      if (j.main === st) return arcGap(st, (s0 + s1) / 2, j.sj) < (s1 - s0) / 2 + mouthHalf(j) + 4.5;
      if (j.conn === st) {
        const keep = j.main.width / 2 + SIDEWALK + 9;
        return j.end ? s1 > st.path.length - keep : s0 < keep;
      }
      return false;
    });
  const fits = (st, i, k, s0, s1) => {
    const half = st.width / 2;
    const t0 = st.path.tangentAt(s0);
    const t1 = st.path.tangentAt(s1);
    if (t0.x * t1.x + t0.z * t1.z < Math.cos(0.75)) return false;
    if (nearJ(st, s0, s1)) return false;
    for (let s = s0; s <= s1 + 1e-6; s += 1) {
      for (const lat of [half + 0.5, half + BAY_D, half + BAY_D + SIDEWALK, half + BAY_D + SIDEWALK + 0.8]) {
        const [x, z] = offsetAt(st.path, s, k * lat);
        if (Math.abs(x) > HW - 1.6 || Math.abs(z) > HD - 1.6) return false;
        if (waterDist(x, z) < 2.4) return false;
        if (lat > half + 1 && otherStreet(1 << i, x, z)) return false;
        if (landmarkHit(x, z) || plazaHit(x, z) || pathHit(x, z)) return false;
      }
    }
    return true;
  };
  const r = rng(5150);
  const out = [];
  STREETS.forEach((st, i) => {
    const L = st.path.length;
    const sMax = st.kind === 'timeline' ? S_NOW - 6 : st.closed ? L - 4 : L;
    for (const k of [1, -1]) {
      let s = 4 + r() * 12;
      while (s < sMax) {
        const n = r() < 0.55 ? 2 : 3;
        const len = n * BAY_SLOT + 2 * BAY_TAPER;
        if (s + len > sMax) break;
        // the ring's inner side is the city's frontage: fewer bays there, so lots keep their depth
        const frontage = st.kind === 'ring' && k < 0;
        if (r() < (frontage ? 0.6 : 0.12)) {
          s += frontage ? 30 : 2;
          continue;
        }
        if (!fits(st, i, k, s, s + len)) {
          s += 2;
          continue;
        }
        out.push({ st, k, s0: s, s1: s + len, n });
        s += len + 9 + r() * 14;
      }
    }
  });
  return out;
})();

/** How far the kerb on side k (+1 right of travel) of street st steps back at arc s: a lay-by, else 0. */
export function kerbBump(st, k, s) {
  if (st.closed) {
    const L = st.path.length;
    s = ((s % L) + L) % L;
  }
  let m = 0;
  for (const b of PARKING_BAYS) if (b.st === st && b.k === k && s > b.s0 && s < b.s1) m = Math.max(m, bayProfile(b, s));
  return m;
}

/** Parking spots in the lay-bys: { x, z, ry } with ry the heading of traffic on that side. */
export function bayParking() {
  const out = [];
  for (const b of PARKING_BAYS) {
    const half = b.st.width / 2;
    for (let i = 0; i < b.n; i++) {
      const s = b.s0 + BAY_TAPER + (i + 0.5) * BAY_SLOT;
      const [x, z] = offsetAt(b.st.path, s, b.k * (half + BAY_CAR));
      const t = b.st.path.tangentAt(s);
      out.push({ x, z, ry: Math.atan2(t.x * b.k, t.z * b.k) });
    }
  }
  return out;
}

function pathY(x, z) {
  const d = waterDist(x, z);
  return PATH_Y + (DECK_Y - PATH_Y) * Math.max(0, Math.min(1, (1.6 - d) / 1.4));
}

// ---------------------------------------------------------------- walkable surface

const SURF_STEP = 0.5;
let SURF = null;
function buildSurface() {
  const nx = Math.round(ISLAND.w / SURF_STEP);
  const nz = Math.round(ISLAND.d / SURF_STEP);
  const g = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) g[j * (nx + 1) + i] = heightAt(-HW + i * SURF_STEP, -HD + j * SURF_STEP);
  const disc = (x, z, r, y, onlyIf = null) => {
    const i0 = Math.max(0, Math.floor((x - r + HW) / SURF_STEP));
    const i1 = Math.min(nx, Math.ceil((x + r + HW) / SURF_STEP));
    const j0 = Math.max(0, Math.floor((z - r + HD) / SURF_STEP));
    const j1 = Math.min(nz, Math.ceil((z + r + HD) / SURF_STEP));
    for (let j = j0; j <= j1; j++) {
      const dz = -HD + j * SURF_STEP - z;
      for (let i = i0; i <= i1; i++) {
        const dx = -HW + i * SURF_STEP - x;
        if (dx * dx + dz * dz > r * r) continue;
        const k = j * (nx + 1) + i;
        if (!onlyIf || onlyIf(g[k])) g[k] = y;
      }
    }
  };
  // park paths (decks over the creek)
  for (const p of PARK_PATHS) for (const [x, z] of p.pts) disc(x, z, p.w / 2, pathY(x, z), (h) => h < PATH_Y);
  // sidewalks, then roads on top
  for (const st of STREETS) {
    const end = st.kind === 'timeline' ? S_FUTURE : st.path.length;
    for (let s = 0; s <= end; s += 0.4) {
      const p = st.path.pointAt(s);
      disc(p.x, p.z, st.width / 2 + SIDEWALK, CURB_H);
    }
  }
  for (const st of STREETS) {
    const y = st.kind === 'street' ? CONN_Y : ROAD_Y;
    for (let s = 0; s <= st.path.length; s += 0.4) {
      const p = st.path.pointAt(s);
      disc(p.x, p.z, st.width / 2, y);
    }
  }
  // lay-bys: asphalt out to the stepped-back kerb, then the sidewalk behind it
  for (const b of PARKING_BAYS) {
    const half = b.st.width / 2;
    const y = b.st.kind === 'street' ? CONN_Y : ROAD_Y;
    for (let s = b.s0; s <= b.s1; s += 0.3) {
      const bump = bayProfile(b, s);
      for (let lat = half; lat <= half + bump + SIDEWALK; lat += 0.3) {
        const [x, z] = offsetAt(b.st.path, s, b.k * lat);
        disc(x, z, 0.3, lat < half + bump ? y : CURB_H);
      }
    }
  }
  return { g, nx, nz };
}

/**
 * Height of what you stand or drive on at (x, z): asphalt, a raised sidewalk, a bridge deck, a
 * park footbridge, or the ground (heightAt). Cheap: a lookup in a 0.5 m grid built on first use.
 */
export function surfaceAt(x, z) {
  if (!SURF) SURF = buildSurface();
  const i = Math.max(0, Math.min(SURF.nx, Math.round((x + HW) / SURF_STEP)));
  const j = Math.max(0, Math.min(SURF.nz, Math.round((z + HD) / SURF_STEP)));
  return SURF.g[j * (SURF.nx + 1) + i];
}

// ---------------------------------------------------------------- materials

const HASH = /* glsl */ `
float tHash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float tNoise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tHash(i), tHash(i + vec2(1.0, 0.0)), f.x), mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

function glslType(v) {
  if (typeof v === 'number') return 'float';
  if (v && v.isColor) return 'vec3';
  throw new Error('unsupported uniform');
}

/** MeshStandardMaterial whose colour comes from a custom fragment snippet over custom attributes. */
function shaded(m, { attrs, uniforms, frag, key }) {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const types = (n) => (n === 1 ? 'float' : `vec${n}`);
    const vdecl = Object.entries(attrs).map(([k, n]) => `attribute ${types(n)} ${k};\nvarying ${types(n)} v_${k};`).join('\n');
    const fdecl = Object.entries(attrs).map(([k, n]) => `varying ${types(n)} v_${k};`).join('\n');
    const copy = Object.keys(attrs).map((k) => `v_${k} = ${k};`).join('\n');
    const udecl = Object.entries(uniforms).map(([k, u]) => `uniform ${glslType(u.value)} ${k};`).join('\n');
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vdecl}\nvarying vec3 vWPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${copy}\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fdecl}\n${udecl}\nvarying vec3 vWPos;\n${HASH}`)
      .replace('#include <color_fragment>', frag);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

const FRESH = /* glsl */ `if (v_pave > -0.5) c += vec3(0.10, 0.12, 0.16) * smoothstep(uPaved - 3.0, uPaved, v_pave);`;

function roadMaterial(uPaved) {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return shaded(m, {
    key: 'streets-asphalt-2',
    attrs: { arc: 1, lat: 1, halfw: 1, kind: 1, pave: 1, mute: 2 },
    uniforms: { uPaved, uNow: { value: S_NOW }, uSnow: U.uSnow, uSnowColor: U.uSnowColor },
    frag: /* glsl */ `
      if (v_pave > uPaved + 0.02) discard;
      float aLat = abs(v_lat);
      float aa = max(fwidth(v_lat), 0.004);
      float fw = max(fwidth(v_arc), 0.002);
      float fine = 1.0 - smoothstep(0.01, 0.04, fw); // close enough for small detail
      // asphalt: aggregate speckle, mottling, worn wheel tracks, the odd repair patch
      float n1 = tNoise(vWPos.xz * 0.35);
      float n2 = tNoise(vWPos.xz * 2.3);
      float sp = tHash(floor(vWPos.xz * 28.0));
      vec3 c = vec3(0.35, 0.35, 0.355) * (0.93 + 0.08 * n1 + 0.04 * n2);
      c *= 1.0 + (sp - 0.5) * 0.12 * fine;
      float lane = abs(aLat - v_halfw * 0.5);
      c *= 1.0 + 0.05 * (1.0 - smoothstep(0.3, 0.75, abs(lane - 0.85))) * step(v_kind, 2.5);
      vec2 pid = vec2(floor(v_arc / 5.5), sign(v_lat));
      float repair = step(0.9, tHash(pid + 11.0)) * step(0.35, aLat) * step(aLat, v_halfw - 0.45) * step(v_kind, 2.5);
      c = mix(c, vec3(0.27, 0.28, 0.30) * (0.95 + 0.05 * n2), repair);
      float mute = v_lat < 0.0 ? v_mute.x : v_mute.y;
      float e0 = v_halfw - 0.46;
      float e1 = v_halfw - 0.31;
      float edge = (smoothstep(e0 - aa, e0 + aa, aLat) - smoothstep(e1 - aa, e1 + aa, aLat)) * (1.0 - mute);
      float centre;
      vec3 cc = vec3(0.94, 0.93, 0.89);
      if (v_kind > 0.5 && v_kind < 1.5) {
        centre = (smoothstep(0.06 - aa, 0.06 + aa, aLat) - smoothstep(0.21 - aa, 0.21 + aa, aLat))
               - (smoothstep(0.115 - aa, 0.115 + aa, aLat) - smoothstep(0.155 - aa, 0.155 + aa, aLat));
        cc = vec3(0.93, 0.74, 0.27);
      } else {
        float dash = step(fract(v_arc / 6.0), 0.5);
        centre = (1.0 - smoothstep(0.075 - aa, 0.075 + aa, aLat)) * dash;
      }
      if (v_kind > 2.5) { edge = 0.0; centre = 0.0; }
      // paint is a little worn: grain and scuffs show through
      float wear = 0.82 + 0.18 * tNoise(vec2(v_arc * 1.7, v_lat * 6.0));
      c = mix(c, vec3(0.92, 0.91, 0.87), clamp(edge, 0.0, 1.0) * 0.9 * wear);
      c = mix(c, cc, clamp(centre, 0.0, 1.0) * 0.9 * wear);
      // concrete gutter along the kerb, with joints
      float gut = smoothstep(v_halfw - 0.3 - aa, v_halfw - 0.3 + aa, aLat) * step(v_kind, 2.5);
      float gj = 1.0 - smoothstep(0.015, 0.015 + fw, abs(fract(v_arc / 2.0 + 0.5) - 0.5) * 2.0);
      c = mix(c, vec3(0.6, 0.59, 0.56) * (0.95 + 0.06 * n2) * (1.0 - 0.25 * gj * fine), gut);
      // drain grates in the gutter every 24 m
      float ga = abs(mod(v_arc + 7.0, 24.0) - 12.0);
      float grate = step(ga, 0.4) * step(v_halfw - 0.5, aLat) * step(v_kind, 2.5);
      float slot = step(0.5, fract(v_arc * 10.0));
      c = mix(c, mix(vec3(0.12), vec3(0.2), slot * fine), grate);
      // manhole covers in the lane centres every 37 m
      float ma = mod(v_arc + 17.0 * step(v_lat, 0.0), 37.0) - 18.5;
      float md = length(vec2(ma, aLat - v_halfw * 0.5 + 0.2));
      float hole = 1.0 - smoothstep(0.34 - aa, 0.34 + aa, md);
      float ringC = smoothstep(0.28 - aa, 0.28 + aa, md);
      float hatch = step(0.5, fract((ma + v_lat) * 6.0)) * fine;
      c = mix(c, vec3(0.2, 0.2, 0.21) * (0.9 + 0.2 * hatch) * (1.0 + 0.3 * ringC), hole * step(v_kind, 2.5));
      // lay-bys: grey concrete block paving
      if (v_kind > 2.5) {
        vec2 q = vec2(v_arc / 0.2, (aLat - v_halfw) / 0.1);
        q.x += 0.5 * mod(floor(q.y), 2.0);
        vec2 e = min(fract(q), 1.0 - fract(q)) * vec2(0.2, 0.1);
        float jt = 1.0 - smoothstep(0.004, 0.004 + fw, min(e.x, e.y));
        c = vec3(0.47, 0.46, 0.45) * (0.9 + 0.12 * tHash(floor(q))) * (1.0 - 0.3 * jt * fine) * (0.94 + 0.08 * n1);
      }
      bool gravel = v_kind < 0.5 && v_arc > uNow;
      if (gravel) c = vec3(0.70, 0.64, 0.55) + 0.05 * sin(v_arc * 7.0 + v_lat * 3.0) + 0.05 * (n2 - 0.5);
      float snow = uSnow * (gravel ? 0.85 : 0.1 + 0.75 * smoothstep(v_halfw - 1.1, v_halfw - 0.1, aLat));
      c = mix(c, uSnowColor, snow);
      ${FRESH}
      diffuseColor.rgb = c;`,
  });
}

function sidewalkMaterial(uPaved) {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 });
  return shaded(m, {
    key: 'streets-sidewalk-2',
    attrs: { arc: 1, u: 1, part: 1, pave: 1 },
    uniforms: { uPaved, uSnow: U.uSnow, uSnowColor: U.uSnowColor },
    frag: /* glsl */ `
      if (v_pave > uPaved + 0.02) discard;
      float fw = max(fwidth(v_arc), 0.002);
      float fine = 1.0 - smoothstep(0.012, 0.045, fw);
      // flagstones ~0.8 m square in two rows, a granite kerb along the road
      float w = ${SIDEWALK.toFixed(2)};
      float x = v_u * w;
      float kerb = step(x, 0.24);
      float row = x < 1.02 ? 0.0 : 1.0;
      float ss = v_arc / 0.8 + 0.5 * row;
      vec2 id = vec2(floor(ss), row);
      float jd = min(abs(fract(ss + 0.5) - 0.5) * 0.8, min(abs(x - 1.02), abs(x - 0.24)));
      float joint = 1.0 - smoothstep(0.006, 0.006 + fw, jd);
      vec3 slab = vec3(0.77, 0.75, 0.71) * (0.93 + 0.08 * tHash(id) + 0.05 * (tNoise(vWPos.xz * 1.3) - 0.5));
      slab *= 1.0 - 0.03 * step(0.85, tHash(id + 5.0));
      vec3 c = slab * (1.0 - 0.22 * joint * fine);
      float kj = 1.0 - smoothstep(0.004, 0.004 + fw, abs(fract(v_arc / 1.2 + 0.5) - 0.5) * 1.2);
      vec3 granite = vec3(0.68, 0.67, 0.65) * (0.92 + 0.1 * tHash(floor(vWPos.xz * 40.0)) * fine) * (1.0 - 0.25 * kj * fine);
      c = mix(c, granite, kerb);
      if (v_part > 0.5) c = v_part > 1.5 ? slab * 0.8 : granite;
      c = mix(c, uSnowColor, uSnow * (v_part > 0.5 ? 0.35 : 0.92));
      ${FRESH}
      diffuseColor.rgb = c;`,
  });
}

function markMaterial(uPaved) {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  return shaded(m, {
    key: 'streets-marks',
    attrs: { pave: 1 },
    uniforms: { uPaved, uSnow: U.uSnow, uSnowColor: U.uSnowColor },
    frag: /* glsl */ `
      if (v_pave > uPaved + 0.02) discard;
      vec3 c = vec3(0.95, 0.94, 0.90);
      c = mix(c, uSnowColor, uSnow * 0.6);
      diffuseColor.rgb = c;`,
  });
}

function pathMaterial() {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.98, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  return shaded(m, {
    key: 'park-paths',
    attrs: { edge: 1 },
    uniforms: { uSnow: U.uSnow, uSnowColor: U.uSnowColor },
    frag: /* glsl */ `
      float n1 = tHash(floor(vWPos.xz * 3.2));
      float n2 = tHash(floor(vWPos.xz * 0.6));
      vec3 c = vec3(0.86, 0.79, 0.64) * (0.94 + 0.05 * n1 + 0.04 * n2);
      c = mix(c, uSnowColor, uSnow * 0.92);
      diffuseColor.rgb = c;`,
  });
}

// ---------------------------------------------------------------- build

function buildStreets() {
  const uPaved = { value: 0 };
  const asphalt = new Acc({ arc: 1, lat: 1, halfw: 1, kind: 1, pave: 1, mute: 2 });
  const walks = new Acc({ arc: 1, u: 1, part: 1, pave: 1 });
  const marks = new Acc({ pave: 1 });

  for (const st of STREETS) {
    const L = st.path.length;
    const half = st.width / 2;
    if (st.kind === 'street') {
      // trimmed so its asphalt ends on the main streets' edges (a little overlap hides seams)
      const [a0, a1] = connectorTrim(st, -half);
      const [b0, b1] = connectorTrim(st, half);
      roadStrip(asphalt, st, a0 - 0.15, a1 + 0.15, b0 - 0.15, b1 + 0.15, CONN_Y);
      for (const k of [-1, 1]) {
        const [i0, i1] = connectorTrim(st, k * half);
        const [o0, o1] = connectorTrim(st, k * (half + SIDEWALK));
        sidewalkBand(walks, st.path, k, half, i0, i1, o0, o1, { roadY: CONN_Y, bump: (sv) => kerbBump(st, k, sv) });
      }
      // crossings and stop lines at both ends
      const [c0, c1] = connectorTrim(st, 0);
      const js = JUNCTIONS.filter((j) => j.conn === st);
      for (const j of js) {
        if (!j.paved) continue;
        const dir = j.end ? -1 : 1; // into the connector
        const sEdge = j.end ? c1 : c0;
        zebra(marks, st, sEdge + dir * (SIDEWALK / 2 + 0.6), CONN_Y + 0.006, -1, 2.4);
        // stop line across the lane that runs towards the junction (right-hand traffic)
        const sStop = sEdge + dir * (SIDEWALK + 2.4);
        const lane = j.end ? [0.12, half - 0.3] : [-half + 0.3, -0.12];
        markQuad(marks, st.path, sStop - 0.2, sStop + 0.2, lane[0], lane[1], CONN_Y + 0.006, -1);
      }
      continue;
    }
    roadStrip(asphalt, st, 0, L, 0, L, ROAD_Y);
    for (const k of [-1, 1]) {
      for (const [s0, s1] of sidewalkPieces(st, k)) {
        sidewalkBand(walks, st.path, k, half, s0, s1, s0, s1, { pave: st.kind === 'timeline', caps: !st.closed || s1 - s0 < L - 1, bump: (sv) => kerbBump(st, k, sv) });
      }
    }
    // a zebra across the main street beside each junction
    for (const j of JUNCTIONS) {
      if (j.main !== st || !j.paved) continue;
      let s = j.sj - mouthHalf(j) - 1.7;
      if (st.closed) s = (s + L) % L;
      zebra(marks, st, s, ROAD_Y + 0.006, st.kind === 'timeline' ? s : -1);
    }
  }
  // parking lay-bys: block-paved asphalt out to the stepped-back kerb, white slot marks
  for (const b of PARKING_BAYS) {
    const st = b.st;
    const half = st.width / 2;
    const y = st.kind === 'street' ? CONN_Y : ROAD_Y;
    const n = Math.max(2, Math.ceil((b.s1 - b.s0) / STEP));
    const A = [];
    const B = [];
    for (let i = 0; i <= n; i++) {
      const sv = b.s0 + ((b.s1 - b.s0) * i) / n;
      const pave = st.kind === 'timeline' ? sv : -1;
      for (const [lat, row] of [[b.k * (half - 0.05), A], [b.k * (half + bayProfile(b, sv) + 0.02), B]]) {
        const [x, z] = offsetAt(st.path, sv, lat);
        row.push(asphalt.vert(x, y - 0.001, z, { arc: sv, lat, halfw: half, kind: 3, pave, mute: [0, 0] }));
      }
    }
    asphalt.stitch(A, B, [0, 1, 0]);
    for (let i = 0; i <= b.n; i++) {
      const sv = b.s0 + BAY_TAPER + i * BAY_SLOT;
      const l0 = b.k * (half + 0.12);
      const l1 = b.k * (half + BAY_D - 0.15);
      markQuad(marks, st.path, sv - 0.06, sv + 0.06, Math.min(l0, l1), Math.max(l0, l1), y + 0.006, st.kind === 'timeline' ? sv : -1);
    }
  }
  // zebras where park paths meet the paved timeline road
  for (const p of PARK_PATHS) {
    if (p.closed) continue;
    for (const [x, z] of [p.pts[0], p.pts[p.pts.length - 1]]) {
      const pr = TL.path.project(x, z);
      if (pr.dist > 6.5 || pr.s > S_NOW - 2) continue;
      if (JUNCTIONS.some((j) => j.main === TL && Math.abs(j.sj - pr.s) < mouthHalf(j) + 4)) continue;
      zebra(marks, TL, pr.s, ROAD_Y + 0.006, pr.s, Math.max(2.2, p.w + 0.4));
    }
  }

  const roadMat = roadMaterial(uPaved);
  const mesh = new Mesh(asphalt.geometry(), roadMat);
  mesh.receiveShadow = true;
  const walkMesh = new Mesh(walks.geometry(), sidewalkMaterial(uPaved));
  walkMesh.receiveShadow = true;
  walkMesh.castShadow = false;
  const markMesh = new Mesh(marks.geometry(), markMaterial(uPaved));
  markMesh.receiveShadow = true;
  markMesh.renderOrder = 1;

  // Blueprint outline of the timeline road ahead of the paving: dashed edge lines.
  const hw = ROAD_W / 2;
  const lp = [];
  const la = [];
  const dash = 1.2;
  for (let s = 0; s < road.length - dash; s += dash * 2) {
    for (const k of [-1, 1]) {
      const a = road.pointAt(s);
      const b = road.pointAt(s + dash);
      const ta = road.tangentAt(s);
      const tb = road.tangentAt(s + dash);
      lp.push(a.x - ta.z * hw * k, 0.12, a.z + ta.x * hw * k, b.x - tb.z * hw * k, 0.12, b.z + tb.x * hw * k);
      la.push(s, s + dash);
    }
  }
  const lg = new BufferGeometry();
  lg.setAttribute('position', new Float32BufferAttribute(lp, 3));
  lg.setAttribute('arc', new Float32BufferAttribute(la, 1));
  const lm = new LineBasicMaterial({ color: U.uGhost.value, transparent: true, opacity: 0.9, depthWrite: false });
  lm.onBeforeCompile = (shader) => {
    shader.uniforms.uPaved = uPaved;
    shader.uniforms.uTime = U.uTime;
    shader.uniforms.uGhostC = U.uGhost;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float arc;\nvarying float vArc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvArc = arc;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPaved;\nuniform float uTime;\nuniform vec3 uGhostC;\nvarying float vArc;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         if (vArc < uPaved) discard;
         diffuseColor.rgb = uGhostC;
         float pulse = 0.55 + 0.45 * sin(vArc * 0.5 - uTime * 2.5);
         diffuseColor.a *= pulse * smoothstep(uPaved, uPaved + 4.0, vArc);`,
      );
  };
  lm.customProgramCacheKey = () => 'roadplan';
  const lines = new LineSegments(lg, lm);
  lines.frustumCulled = false;
  lines.renderOrder = 3;
  return { mesh, walkMesh, markMesh, lines, uPaved };
}

function buildParkPaths() {
  const acc = new Acc({ edge: 1 });
  PARK_PATHS.forEach((p) => {
    const A = [];
    const B = [];
    const n = p.pts.length;
    for (let i = 0; i < n; i++) {
      const [x, z] = p.pts[i];
      const a = p.pts[Math.max(0, i - 1)];
      const b = p.pts[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0];
      let tz = b[1] - a[1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      const y = pathY(x, z);
      const h = p.w / 2;
      A.push(acc.vert(x + tz * h, y, z - tx * h, { edge: 0 }));
      B.push(acc.vert(x - tz * h, y, z + tx * h, { edge: 1 }));
    }
    if (p.closed) {
      A.push(A[0]);
      B.push(B[0]);
    }
    acc.stitch(A, B, [0, 1, 0]);
  });
  for (const pl of PARK_PLAZAS) {
    const c = acc.vert(pl.x, PATH_Y + 0.004, pl.z, { edge: 0 });
    const ring = [];
    const n = 28;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      ring.push(acc.vert(pl.x + Math.cos(a) * pl.r, PATH_Y + 0.004, pl.z + Math.sin(a) * pl.r, { edge: 1 }));
    }
    acc.stitch(ring.map(() => c), ring, [0, 1, 0]);
  }
  const mesh = new Mesh(acc.geometry(), pathMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

export function buildTerrain(scene, { lowDetail = false } = {}) {
  const group = new Group();
  const hf = buildHeightfield(lowDetail ? 0.7 : 0.5);
  const terrainMat = makeTerrainMaterial();
  const land = new Mesh(hf.geometry, terrainMat);
  land.receiveShadow = true;
  group.add(land);
  group.add(buildPlinth());

  const water = new Mesh(new PlaneGeometry(ISLAND.w - 0.02, ISLAND.d - 0.02), makeWater());
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_Y;
  water.receiveShadow = true;
  water.renderOrder = 1;
  group.add(water);

  // Water seen in cross-section where the creek meets the island edges.
  const front = CREEK2[CREEK2.length - 1];
  const back = CREEK[0];
  const fall = buildWaterfall(front[0], CREEK_W + 0.6);
  group.add(fall);
  const backFace = new Mesh(new PlaneGeometry(CREEK_W + 1.2, -WATER_Y + BED * -1 + 0.01), new MeshStandardMaterial({ color: '#4f93bb', roughness: 0.3 }));
  backFace.position.set(back[0], (WATER_Y + BED) / 2, -HD - 0.03);
  backFace.rotation.y = Math.PI;
  group.add(backFace);

  const r = buildStreets();
  group.add(r.mesh, r.walkMesh, r.markMesh, r.lines, buildParkPaths());
  scene.add(group);
  return { group, terrainMat, road: { mesh: r.mesh, lines: r.lines, uPaved: r.uPaved, sidewalks: r.walkMesh, marks: r.markMesh }, water };
}
