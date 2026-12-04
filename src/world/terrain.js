// The island: a cut-away plinth with soil strata, a heightfield meadow with a creek and pond
// carved into it, water that freezes, a waterfall over the front edge, and the road — which is
// paved up to the current date and drawn as a blueprint beyond it.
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
} from 'three';
import { U, makeWater } from './materials.js';
import { ISLAND, ROAD_W, CREEK, CREEK2, CREEK_W, POND, road, S_NOW } from './layout.js';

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
        '#include <common>\nuniform vec3 uGrass;\nuniform float uSnow;\nuniform vec3 uSnowColor;\nvarying float vBank;\nvarying float vTone;\nvarying vec3 vWP2;',
      )
      .replace(
        '#include <color_fragment>',
        `vec3 sand = vec3(0.80, 0.72, 0.52);
         vec3 g = uGrass * (1.0 + vTone * 0.07);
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

/**
 * Road ribbon. Vertices carry their arc length so the shader can pave up to uPaved and show
 * a blueprint ahead of it. Gravel (future) starts at S_NOW.
 */
function buildRoad() {
  const pos = [];
  const sAttr = [];
  const sideAttr = [];
  const idx = [];
  const N = Math.ceil(road.length / 0.6);
  const hw = ROAD_W / 2;
  for (let i = 0; i <= N; i++) {
    const s = (i / N) * road.length;
    const c = road.pointAt(s);
    const t = road.tangentAt(s);
    const nx = -t.z;
    const nz = t.x;
    for (const k of [-1, -0.82, 0.82, 1]) {
      const x = c.x + nx * hw * k;
      const z = c.z + nz * hw * k;
      const ground = Math.max(heightAt(x, z), -0.05);
      pos.push(x, Math.max(0.05, ground + 0.05), z);
      sAttr.push(s);
      sideAttr.push(k);
    }
  }
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < 3; j++) {
      const a = i * 4 + j;
      const b = a + 1;
      const c = a + 4;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('arc', new Float32BufferAttribute(sAttr, 1));
  g.setAttribute('side', new Float32BufferAttribute(sideAttr, 1));
  g.setIndex(idx);
  g.computeVertexNormals();

  const uPaved = { value: 0 };
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPaved = uPaved;
    shader.uniforms.uNow = { value: S_NOW };
    shader.uniforms.uSnow = U.uSnow;
    shader.uniforms.uSnowColor = U.uSnowColor;
    shader.uniforms.uTime = U.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float arc;\nattribute float side;\nvarying float vArc;\nvarying float vSide;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvArc = arc; vSide = side;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uPaved;\nuniform float uNow;\nuniform float uSnow;\nuniform vec3 uSnowColor;\nvarying float vArc;\nvarying float vSide;',
      )
      .replace(
        '#include <color_fragment>',
        `if (vArc > uPaved + 0.02) discard;
         float edge = step(0.86, abs(vSide));
         vec3 paved = vec3(0.72, 0.69, 0.64);
         // flagstone joints
         float joint = step(0.92, fract(vArc * 0.55)) * (1.0 - edge);
         paved *= 1.0 - joint * 0.06;
         vec3 curb = vec3(0.86, 0.83, 0.77);
         vec3 gravel = vec3(0.70, 0.64, 0.55) + 0.05 * sin(vArc * 7.0 + vSide * 9.0);
         vec3 c = vArc > uNow ? gravel : mix(paved, curb, edge);
         // the paved road is kept clear; snow banks up on the curbs
         float snow = uSnow * (vArc > uNow ? 0.85 : 0.12 + edge * 0.7);
         c = mix(c, uSnowColor, snow);
         // the freshly paved edge glows briefly
         float fresh = smoothstep(uPaved - 3.0, uPaved, vArc);
         c += vec3(0.10, 0.12, 0.16) * fresh;
         diffuseColor.rgb = c;`,
      );
  };
  m.customProgramCacheKey = () => 'roadribbon';
  const mesh = new Mesh(g, m);
  mesh.receiveShadow = true;

  // Blueprint outline of the road ahead of the paving: dashed edge lines.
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
  return { mesh, lines, uPaved };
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

  const r = buildRoad();
  group.add(r.mesh, r.lines);
  scene.add(group);
  return { group, terrainMat, road: r, water };
}
