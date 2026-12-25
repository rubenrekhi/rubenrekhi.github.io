// Open-source models for the city (see public/assets/city/CREDITS.md), drawn with one
// InstancedMesh per mesh part (geometry + material), so a model placed 300 times costs the same
// draw calls as one.
//
//   placeModel(name, x, y, z, ry = 0, scale = 1, opts)   queue an instance (scale: number or [sx, sy, sz])
//   placeMatrix(name, matrix4, opts)                       queue an instance with a full transform
//   placeTree(x, z, { y, kind, height, seed })             a tree (broadleaf | pine | auto); returns { name, height, trunk }
//   placeLamp(x, z, ry, y)                                  a cast-iron street lamp, light at ~5.4 m
//   buildCityAssets(root) -> Promise                        load the GLBs and add meshes for everything queued
//                                                           since the last call (safe to call more than once)
//   cityAssetsReady() -> Promise                            resolves when every build so far has finished
//
// Names (unit: world metres, the world is ~1.5× human scale; props are pre-scaled by WORLD):
//   props:  lamp, hydrant, bin, bench, utility, planter, aircon
//   trees:  oak_a, oak_b, ash_a, ash_b, pine_a, pine_b   (base at the origin, heights 11–14 m)
//   facade: bay_* / wall_* / base_* / cornice_* / crown_* (Poly Haven modular facade, 3 m modules
//           spanning x −3..0, wall plane z = 0, facing +z; city.js scales them ×1.5)
// opts: { tint: '#rrggbb' } multiplies the colour of the model's wall parts (material names with
// plaster / brick / bark) — the rest stays as authored.
//
// Placement is plain math and works anywhere (the node smoke test builds the city); loading only
// happens in a browser.
import { InstancedMesh, Matrix4, Vector3, Quaternion, Euler, Color, Group, BufferGeometry, BufferAttribute, FrontSide } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from './materials.js';

const BASE = `${import.meta.env?.BASE_URL ?? '/'}assets/city/`;
const FILE_OF = {
  lamp: 'props', hydrant: 'props', bin: 'props', bench: 'props', utility: 'props', planter: 'props', aircon: 'props',
  oak_a: 'trees', oak_b: 'trees', ash_a: 'trees', ash_b: 'trees', pine_a: 'trees', pine_b: 'trees',
};
const fileFor = (name) => FILE_OF[name] || 'facade';
/** Props are authored at human scale; the world is about 1.5× that. */
export const WORLD = 1.5;
/** Footprint (length, depth) of a bench placed at WORLD * 0.85, for its collider. */
export const BENCH = [3.1, 0.85];
const TINTABLE = /plaster|brick|bark/i;

const pending = [];
const builds = [];
const meshes = []; // every instanced mesh built so far (smashProps hides instances in them)
const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3();

const placed = {};
/** Every lamp placed so far, [x, groundY, z] (for the light pools under them). */
export const lampSpots = [];
export function placeMatrix(name, matrix, opts = {}) {
  placed[name] = (placed[name] || 0) + 1;
  if (name === 'lamp') lampSpots.push([matrix.elements[12], matrix.elements[13], matrix.elements[14]]);
  pending.push({ name, m: matrix.clone(), tint: opts.tint ? new Color(opts.tint) : null });
}

export function placeModel(name, x, y, z, ry = 0, scale = 1, opts = {}) {
  const s = Array.isArray(scale) ? scale : [scale, scale, scale];
  _q.setFromEuler(_e.set(opts.rx || 0, ry, opts.rz || 0, 'YXZ'));
  _m.compose(_p.set(x, y, z), _q, _s.set(s[0], s[1], s[2]));
  placeMatrix(name, _m, opts);
}

/** Deterministic little hash → [0, 1). */
function hash(x, z, k = 0) {
  const h = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

const TREE_H = { oak_a: 12.5, oak_b: 11, ash_a: 13.5, ash_b: 12, pine_a: 14, pine_b: 11.5 };
/**
 * A tree at (x, z) standing on y. kind: 'broadleaf' | 'oak' | 'ash' | 'pine' | 'auto' (mostly broadleaf).
 * height: wanted height in world metres (default: the variant's own, ±12%).
 */
export function placeTree(x, z, { y = 0, kind = 'auto', height = 0, seed = 0 } = {}) {
  const h0 = hash(x, z, seed);
  const h1 = hash(z, x, seed + 1);
  let k = kind;
  if (k === 'auto') k = h0 < 0.18 ? 'pine' : 'broadleaf';
  if (k === 'broadleaf') k = h0 < 0.55 ? 'oak' : 'ash';
  const name = `${k}_${h1 < 0.5 ? 'a' : 'b'}`;
  const base = TREE_H[name] || 12;
  const s = (height || base * (0.88 + 0.24 * hash(x, z, seed + 2))) / base;
  placeModel(name, x, y - 0.05, z, h1 * Math.PI * 2, s);
  return { name, height: base * s, trunk: 0.32 * s };
}

/** A cast-iron street lamp (lantern at ~5.4 m). */
export function placeLamp(x, z, ry = 0, y = 0) {
  placeModel('lamp', x, y, z, ry, WORLD);
}

// ---- loading -------------------------------------------------------------------------------

const files = new Map();
function loadFile(file) {
  if (!files.has(file)) {
    files.set(file, (async () => {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
        import('three/addons/loaders/GLTFLoader.js'),
        import('three/addons/libs/meshopt_decoder.module.js'),
      ]);
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(`${BASE}${file}.glb`);
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (o.isMesh) tuneMaterial(o.material);
      });
      return gltf.scene;
    })());
  }
  return files.get(file);
}

/** Line-of-sight fade for tree crowns: the game points focus at the player and turns it on. */
export const TREE_FADE = { focus: { value: new Vector3() }, on: { value: 0 } };

const tuned = new WeakSet();
function tuneMaterial(m) {
  if (tuned.has(m)) return;
  tuned.add(m);
  const n = m.name || '';
  if (/glass/i.test(n)) {
    // the kit's glass is a thin transparent sheet; as an opaque coated pane it mirrors the sky
    m.transparent = false;
    m.opacity = 1;
    m.color.set('#8d9aa3');
    m.roughness = 0.05;
    m.metalness = 1;
    m.metalnessMap = null;
    m.roughnessMap = null;
    m.envMapIntensity = 1.2;
    m.depthWrite = true;
    // each lantern pane is two sheets back to back in the same plane: drawn double-sided they
    // fight for every pixel (a flickering dot grid), so draw only the one facing the camera
    if (/lamp/i.test(n)) m.side = FrontSide;
  }
  if (/leaves/i.test(n)) {
    m.alphaTest = 0.5;
    m.transparent = false;
    m.side = 2; // DoubleSide
    // a light breeze: the crown sways, more towards the top, each tree on its own phase
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = U.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float swayPh = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
          #else
            float swayPh = 0.0;
          #endif
          float swayK = smoothstep(2.0, 12.0, position.y);
          transformed.x += sin(uTime * 1.6 + swayPh + position.y * 0.35) * 0.07 * swayK;
          transformed.z += cos(uTime * 1.25 + swayPh * 1.3 + position.x * 0.5) * 0.06 * swayK;`,
        )
        .replace('#include <common>', '#include <common>\nvarying float vCamD;\nvarying vec3 vWPos;')
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vCamD = -mvPosition.z;
          vec4 wpF = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wpF = instanceMatrix * wpF;
          #endif
          vWPos = (modelMatrix * wpF).xyz;`,
        );
      shader.uniforms.uFadeFocus = TREE_FADE.focus;
      shader.uniforms.uFadeOn = TREE_FADE.on;
      // leaves right in front of the camera dissolve (screen-door dither), so a chase camera that
      // swings through a crown sees the player instead of a wall of foliage
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vCamD;\nvarying vec3 vWPos;\nuniform vec3 uFadeFocus;\nuniform float uFadeOn;')
        .replace(
          '#include <alphatest_fragment>',
          `#include <alphatest_fragment>
          float camK = smoothstep(2.5, 7.0, vCamD);
          // and leaves in a tube along the line of sight to the player (the game sets the focus)
          vec3 toF = uFadeFocus - cameraPosition;
          float fL = length(toF);
          vec3 fDir = toF / max(fL, 1e-3);
          vec3 toP = vWPos - cameraPosition;
          float fT = dot(toP, fDir);
          float tubeK = 1.0;
          if (uFadeOn > 0.5 && fT > 0.0 && fT < fL - 0.6) tubeK = smoothstep(2.0, 4.2, length(toP - fDir * fT));
          camK = min(camK, tubeK);
          if (camK < 1.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > camK) discard;`,
        );
    };
    m.customProgramCacheKey = () => 'city-leaves-sway-fade';
  }
  if (m.map) m.map.anisotropy = 4;
}

/** Mesh parts of a named model: [{ geometry, material, rel }] with rel = model-space matrix. */
const partsCache = new Map();
/** Bake each part's transform into a float copy of its geometry and merge them (null if they can't be). */
function mergeParts(list) {
  const names = Object.keys(list[0].geometry.attributes).sort().join();
  if (list.some((r) => Object.keys(r.geometry.attributes).sort().join() !== names || !!r.geometry.index !== !!list[0].geometry.index)) return null;
  const geos = list.map((r) => {
    const g = new BufferGeometry();
    for (const [n, a] of Object.entries(r.geometry.attributes)) {
      // dequantize (the GLBs use KHR_mesh_quantization) so transforms and merging are exact
      const out = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
      g.setAttribute(n, new BufferAttribute(out, a.itemSize));
    }
    if (r.geometry.index) g.setIndex(r.geometry.index.clone());
    g.applyMatrix4(r.rel);
    return g;
  });
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  return merged;
}

function partsOf(scene, name) {
  const key = `${scene.uuid}|${name}`;
  if (partsCache.has(key)) return partsCache.get(key);
  const node = scene.getObjectByName(name);
  const parts = [];
  if (node) {
    // relative to the node's parent: the node's own transform can carry the mesh's dequantization
    const inv = new Matrix4().copy(node.parent ? node.parent.matrixWorld : node.matrixWorld).invert();
    const raw = [];
    node.traverse((o) => {
      if (!o.isMesh) return;
      raw.push({ geometry: o.geometry, material: o.material, rel: new Matrix4().multiplyMatrices(inv, o.matrixWorld) });
    });
    // pieces of one model that share a material become one geometry: each part is a draw call
    // per cell (the hydrant alone was ~10 parts), so this cuts calls in every pass
    const byMat = new Map();
    for (const r of raw) {
      if (!byMat.has(r.material)) byMat.set(r.material, []);
      byMat.get(r.material).push(r);
    }
    for (const [material, list] of byMat) {
      const merged = list.length > 1 ? mergeParts(list) : null;
      if (merged) parts.push({ geometry: merged, material, rel: new Matrix4() });
      else parts.push(...list);
    }
  } else console.warn(`[city-assets] no model "${name}"`);
  partsCache.set(key, parts);
  return parts;
}

export function buildCityAssets(root, { warm } = {}) {
  const batch = pending.splice(0);
  if (typeof window === 'undefined' || !batch.length) return Promise.resolve(null);
  const p = (async () => {
    const byFile = new Map();
    for (const it of batch) {
      const f = fileFor(it.name);
      if (!byFile.has(f)) byFile.set(f, []);
      byFile.get(f).push(it);
    }
    const group = new Group();
    group.name = 'city-assets';
    chunked.name = 'city-assets-cells';
    chunked.visible = false;
    root.add(chunked);
    for (const [file, items] of byFile) {
      let scene;
      try {
        scene = await loadFile(file);
      } catch (err) {
        console.warn(`[city-assets] ${file}.glb failed to load`, err);
        continue;
      }
      // gather instances per part (geometry + material)
      const buckets = new Map();
      for (const it of items) {
        for (const part of partsOf(scene, it.name)) {
          const k = `${part.geometry.uuid}|${part.material.uuid}`;
          let bk = buckets.get(k);
          if (!bk) buckets.set(k, (bk = { part, list: [] }));
          bk.list.push(it);
        }
      }
      const white = new Color(1, 1, 1);
      const mk = (part, list, target, cell) => {
        const mesh = new InstancedMesh(part.geometry, part.material, list.length);
        const tint = TINTABLE.test(part.material.name || '') && list.some((it) => it.tint);
        for (let i = 0; i < list.length; i++) {
          mesh.setMatrixAt(i, _m.multiplyMatrices(list[i].m, part.rel));
          if (tint) mesh.setColorAt(i, list[i].tint || white);
        }
        mesh.userData.items = list;
        mesh.userData.part = part;
        meshes.push(mesh);
        mesh.name = `${file}:${part.material.name}`;
        mesh.castShadow = !(lowShadow && DETAIL.test(mesh.name));
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        if (cell) {
          mesh.userData.cell = cell;
          mesh.userData.cullDist = cullDistFor(mesh.name);
          cellMeshes.push(mesh);
        }
        target.add(mesh);
      };
      for (const { part, list } of buckets.values()) {
        // whole-city meshes for the overview (fewest draw calls) ...
        mk(part, list, group);
        // ... and a copy split into ~90 m cells for the game view, where each cell has its own
        // bounding sphere so the camera and the shadow box cull everything that isn't near
        const cells = new Map();
        for (const it of list) {
          const e = it.m.elements;
          const cx = Math.floor(e[12] / CHUNK);
          const cz = Math.floor(e[14] / CHUNK);
          const k = `${cx},${cz}`;
          if (!cells.has(k)) cells.set(k, { x: (cx + 0.5) * CHUNK, z: (cz + 0.5) * CHUNK, list: [] });
          cells.get(k).list.push(it);
        }
        for (const c of cells.values()) mk(part, c.list, chunked, c);
      }
    }
    // compile the new materials before the models appear (the game-view cells too)
    if (warm) await Promise.all([warm(group), warm(chunked)]);
    whole = group;
    group.visible = !chunked.visible;
    root.add(group);
    return group;
  })();
  builds.push(p);
  return p;
}

export function cityAssetsReady() {
  return Promise.all(builds);
}

/** Instances placed so far, by model name (debug / perf checks). */
export function placedCounts() {
  return { ...placed };
}

/** Small details that don't need to cast shadows on phones (each costs a draw call in the shadow pass). */
const CHUNK = 90;
const chunked = new Group();
let whole = null;
const cellMeshes = []; // the per-cell copies, for cullCityCells
const CELL_R = CHUNK * Math.SQRT1_2; // centre-to-corner of a cell
// Phones: how far away (m) each kind of model is still drawn in the game view. Small props are
// a lot of draw calls for a few pixels, so they go first; trees and lamps hold out longer. The
// test is against the nearest corner of a 90 m cell, so things often stay drawn well past this.
const CULL = [
  [/^props:(street_lamp)/, 120],
  [/^props:/, 60],
  [/^trees:/, 140],
  [/facade_objects|trim/, 100],
];
const cullDistFor = (name) => CULL.find(([re]) => re.test(name))?.[1] ?? Infinity;
/**
 * Hide the per-cell meshes whose cell is farther from (x, z) than their kind's draw distance,
 * or than maxDist (where the fog is total). For phones; the desktop draws everything.
 */
export function cullCityCells(x, z, maxDist = Infinity, scale = 1) {
  for (const m of cellMeshes) {
    const c = m.userData.cell;
    const d = Math.hypot(c.x - x, c.z - z) - CELL_R;
    m.visible = d < Math.min(m.userData.cullDist * scale, maxDist);
  }
}
/** Undo cullCityCells (every cell drawn again). */
export function uncullCityCells() {
  for (const m of cellMeshes) m.visible = true;
}
/** Game view: draw the per-cell copy (culls); overview: the whole-city meshes (fewer calls). */
export function setCityChunked(on) {
  chunked.visible = on;
  if (whole) whole.visible = !on;
}
const DETAIL = /street_lamp|trim|facade_objects|bench|bin|hydrant|bollard|bark|leaves/;
let lowShadow = false;
export function setLowShadowDetail(on) {
  lowShadow = !!on;
  for (const m of meshes) m.castShadow = !(lowShadow && DETAIL.test(m.name));
}
const ZERO = new Matrix4().makeScale(0, 0, 0);
/** Props whose instances can be smashed (hidden) when their collider breaks. */
const SMASHABLE = new Set(['lamp', 'bench', 'bin', 'hydrant', 'oak_a', 'oak_b', 'ash_a', 'ash_b', 'pine_a', 'pine_b']);

/**
 * Hide the smashable instances within r of (x, z) by zeroing their matrices. Returns a handle
 * { count, names, restore() } (count 0 when nothing instanced was there, e.g. a prop that isn't a
 * model, or models that haven't loaded yet).
 */
export function smashProps(x, z, r) {
  const hidden = [];
  const names = new Set();
  const items_ = new Set(); // distinct props hidden (an item appears once per copy)
  for (const mesh of meshes) {
    const items = mesh.userData.items;
    const part = mesh.userData.part;
    let touched = false;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      // `gone` is tracked per mesh: the whole-city mesh and its per-cell copy share the same items
      if (mesh.userData.gone?.has(i) || !SMASHABLE.has(it.name)) continue;
      const e = it.m.elements;
      if (Math.hypot(e[12] - x, e[14] - z) > r) continue;
      mesh.setMatrixAt(i, ZERO);
      touched = true;
      hidden.push({ mesh, i, it, part });
      (mesh.userData.gone ||= new Set()).add(i);
      items_.add(it);
      names.add(it.name);
    }
    if (touched) mesh.instanceMatrix.needsUpdate = true;
  }
  return {
    count: items_.size,
    names,
    restore() {
      for (const h of hidden) {
        h.mesh.setMatrixAt(h.i, _m.multiplyMatrices(h.it.m, h.part.rel));
        h.mesh.instanceMatrix.needsUpdate = true;
        h.mesh.userData.gone.delete(h.i);
      }
    },
  };
}
