// Dev-only model preview: renders a single model on a grass tile so it can be screenshotted.
//   /preview.html?m=shopify&season=summer&tod=day&yaw=35&pitch=28&zoom=1&grid=1
// Seasons: spring | summer | autumn | winter. tod: day | dusk | night.
import {
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  Group,
  Vector3,
  NeutralToneMapping,
  PCFShadowMap,
  SRGBColorSpace,
  Mesh,
  BoxGeometry,
  GridHelper,
} from 'three';
import { Environment, seasonAt } from './world/environment.js';
import { PrimSystem } from './world/prims.js';
import { makeStd, U } from './world/materials.js';
import { MODELS } from './world/models/index.js';
import { ICONS, scaled, fitScale } from './world/icons.js';
import { ensureCityMaterials } from './world/decor.js';

const q = new URLSearchParams(location.search);
const id = q.get('m') || Object.keys(MODELS)[0];
const SEASON_T = { winter: 2026.05, spring: 2026.35, summer: 2026.55, autumn: 2026.8 };
const season = q.get('season') || 'summer';
const tod = q.get('tod') || 'day';
const yaw = (Number(q.get('yaw') ?? 35) * Math.PI) / 180;
const pitch = (Number(q.get('pitch') ?? 26) * Math.PI) / 180;
const zoom = Number(q.get('zoom') ?? 1);

const canvas = document.querySelector('canvas');
const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = NeutralToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;

const scene = new Scene();
const env = new Environment(scene, renderer, { shadowSize: 2048, extent: 24 });
env.setTimeOfDay(tod, true);
const s = seasonAt(SEASON_T[season] ?? 2026.55);
const grassColor = env.setSeason(s);

const ground = new Mesh(new BoxGeometry(80, 0.6, 80), makeStd({ color: grassColor }));
ground.material.color.copy(grassColor);
ground.position.y = -0.3;
ground.receiveShadow = true;
scene.add(ground);
if (q.get('grid') === '1') {
  const grid = new GridHelper(40, 40, 0x335533, 0x557755);
  grid.position.y = 0.01;
  grid.material.transparent = true;
  grid.material.opacity = 0.25;
  scene.add(grid);
}

const root = new Group();
scene.add(root);
const prims = new PrimSystem(root);
ensureCityMaterials();
// ?icon=empire previews a real-skyscraper icon on a 15 × 15 m lot
const iconId = q.get('icon');
const def = iconId ? { build: (b) => ICONS[iconId].build(scaled(b, fitScale(ICONS[iconId], 15, 15, 100))) } : MODELS[id];
if (!def) {
  document.body.insertAdjacentHTML('beforeend', `<pre class="info">Unknown model "${id}". Known: ${Object.keys(MODELS).join(', ')}</pre>`);
  throw new Error('unknown model');
}
const obj = prims.add({ id, build: def.build, x: 0, z: 0, ry: 0 });
prims.finalize();

const box = obj.box;
const center = box.getCenter(new Vector3());
const size = box.getSize(new Vector3());
const radius = Math.max(size.x, size.y * 1.2, size.z) * 0.75 + 2;

const camera = new PerspectiveCamera(30, innerWidth / innerHeight, 0.5, 2000);
const dist = (radius / Math.tan((camera.fov * Math.PI) / 360)) * 1.05 / zoom;
const target = new Vector3(center.x, size.y * 0.42, center.z);
camera.position.set(
  target.x + Math.sin(yaw) * Math.cos(pitch) * dist,
  target.y + Math.sin(pitch) * dist,
  target.z + Math.cos(yaw) * Math.cos(pitch) * dist,
);
camera.lookAt(target);

const solid = obj.prims.length;
const rigPrims = obj.rigs.reduce((a, r) => a + r.prims.length, 0);
const info = document.createElement('pre');
info.className = 'info';
info.textContent = `${id}  ·  ${season}  ·  ${tod}
prims: ${solid}, ${rigPrims} in ${obj.rigs.length} rig(s)
bounds: x ${box.min.x.toFixed(1)}..${box.max.x.toFixed(1)}  z ${box.min.z.toFixed(1)}..${box.max.z.toFixed(1)}  height ${box.max.y.toFixed(1)}
footprint: ${size.x.toFixed(1)} × ${size.z.toFixed(1)} m (w × d)`;
if (q.get('info') !== '0') document.body.appendChild(info);
window.__info = { id, solid, rigPrims, rigs: obj.rigs.length, box: { min: box.min.toArray(), max: box.max.toArray() } };

let frames = 0;
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  U.uTime.value = now / 1000;
  env.update(dt, now / 1000);
  prims.spin(dt);
  renderer.render(scene, camera);
  if (++frames === 4) window.__ready = true;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});
