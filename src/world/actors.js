// Things that move: Ruben (the timeline's playhead, walking the road), the Waterloo geese in
// the pond, and clouds drifting over the island.
import {
  Group,
  Mesh,
  MeshStandardMaterial,
  MeshBasicMaterial,
  BoxGeometry,
  SphereGeometry,
  CylinderGeometry,
  ConeGeometry,
  CircleGeometry,
  OctahedronGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Vector3,
  Quaternion,
  Euler,
  DynamicDrawUsage,
  AnimationMixer,
  Box3,
  LoopOnce,
  Color,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { road, POND, ISLAND, ROAD_W, SIDEWALK } from './layout.js';
import { WATER_Y } from './terrain.js';
import { U } from './materials.js';

const mat = (color, extra = {}) => new MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...extra });

function part(geo, material, x, y, z) {
  const m = new Mesh(geo, material);
  m.position.set(x, y, z);
  return m;
}

export class Ruben {
  constructor(scene) {
    const g = (this.group = new Group());
    const scale = 1.5;
    const body = (this.body = new Group());
    body.scale.setScalar(scale);
    g.add(body);

    const jeans = mat('#2e3546');
    const hoodie = mat('#2753cf');
    const skin = mat('#d6a47d');
    const hair = mat('#2b211c');
    const shoe = mat('#f2efe8');

    const legGeo = new BoxGeometry(0.26, 0.82, 0.3);
    legGeo.translate(0, -0.41, 0);
    this.legL = part(legGeo, jeans, -0.15, 0.86, 0);
    this.legR = part(legGeo, jeans, 0.15, 0.86, 0);
    const shoeGeo = new BoxGeometry(0.28, 0.14, 0.42);
    shoeGeo.translate(0, -0.82, 0.06);
    this.legL.add(new Mesh(shoeGeo, shoe));
    this.legR.add(new Mesh(shoeGeo, shoe));
    body.add(this.legL, this.legR);

    const torso = part(new BoxGeometry(0.7, 0.86, 0.42), hoodie, 0, 1.28, 0);
    body.add(torso);
    const hood = part(new BoxGeometry(0.5, 0.18, 0.2), hoodie, 0, 1.68, -0.16);
    body.add(hood);
    const armGeo = new BoxGeometry(0.19, 0.74, 0.22);
    armGeo.translate(0, -0.37, 0);
    this.armL = part(armGeo, hoodie, -0.46, 1.66, 0);
    this.armR = part(armGeo, hoodie, 0.46, 1.66, 0);
    const handGeo = new BoxGeometry(0.17, 0.16, 0.18);
    handGeo.translate(0, -0.8, 0);
    this.armL.add(new Mesh(handGeo, skin));
    this.armR.add(new Mesh(handGeo, skin));
    body.add(this.armL, this.armR);

    const head = part(new IcosahedronGeometry(0.27, 1), skin, 0, 1.98, 0);
    body.add(head);
    const hairM = part(new SphereGeometry(0.29, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), hair, 0, 2.02, -0.02);
    body.add(hairM);
    // winter: beanie + scarf
    this.beanie = part(new SphereGeometry(0.31, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#d9453a'), 0, 2.06, 0);
    this.beanie.add(part(new IcosahedronGeometry(0.09, 0), mat('#f4f1ea'), 0, 0.3, 0));
    this.scarf = part(new BoxGeometry(0.62, 0.14, 0.48), mat('#f2c12e'), 0, 1.72, 0.02);
    body.add(this.beanie, this.scarf);

    // soft blob shadow
    const blob = new Mesh(
      new CircleGeometry(0.75, 20),
      new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false }),
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.09;
    g.add(blob);
    this.blob = blob;

    // floating "you are here" marker
    const marker = (this.marker = new Mesh(new OctahedronGeometry(0.42, 0), new MeshBasicMaterial({ color: '#4f86ff' })));
    marker.scale.set(1, 1.5, 1);
    marker.position.y = 4.6;
    g.add(marker);

    g.traverse((o) => {
      if (o.isMesh && o !== blob && o !== marker) o.castShadow = false;
    });
    scene.add(g);

    this.s = 0;
    this.v = 0;
    this.phase = 0;
    this.facing = 0;
    this.manual = false; // the game drives him (pose) instead of the timeline (update)
    this.wave = 0;
    this.pos = new Vector3();
    this.tan = new Vector3();
  }

  /** Move toward road position sTarget; returns current s. */
  update(dt, sTarget, time, winter) {
    // critically damped follow so big jumps become a brisk walk/run
    const k = 9;
    const a = k * k * (sTarget - this.s) - 2 * k * this.v;
    this.v += a * dt;
    this.s += this.v * dt;
    if (Math.abs(sTarget - this.s) < 0.002 && Math.abs(this.v) < 0.01) {
      this.s = sTarget;
      this.v = 0;
    }
    road.pointAt(this.s, this.pos);
    road.tangentAt(this.s, this.tan);
    const speed = Math.abs(this.v);
    const dir = this.v >= 0 ? 1 : -1;
    const want = Math.atan2(this.tan.x * dir, this.tan.z * dir);
    let d = want - this.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (speed > 0.05) this.facing += d * Math.min(1, dt * 10);
    // walk on the right-hand sidewalk, like a pedestrian
    const side = (ROAD_W / 2 + SIDEWALK * 0.5) * dir;
    this.group.position.set(this.pos.x + this.tan.z * side, 0.05, this.pos.z - this.tan.x * side);
    this.group.rotation.y = this.facing;

    const stride = Math.min(1, speed / 4);
    this.phase += dt * (4 + Math.min(10, speed * 0.9));
    const sw = Math.sin(this.phase) * 0.7 * stride;
    this.legL.rotation.x = sw;
    this.legR.rotation.x = -sw;
    this.armL.rotation.x = -sw * 0.9;
    this.armR.rotation.x = sw * 0.9;
    this.body.position.y = Math.abs(Math.cos(this.phase)) * 0.08 * stride;
    this.marker.position.y = 4.7 + Math.sin(time * 2.2) * 0.18;
    this.marker.rotation.y = time * 1.4;
    this.beanie.visible = this.scarf.visible = winter;
    return this.s;
  }

  /** Hand Ruben to the game (true) or back to the timeline road (false). Game scale is life-size. */
  setManual(on) {
    this.manual = on;
    this.marker.visible = !on;
    this.body.scale.setScalar(on ? 0.82 : 1.5);
    this.body.rotation.set(0, 0, 0);
    this.blob.scale.setScalar(on ? 0.55 : 1);
    this.group.visible = true;
    this.wave = 0;
    this.armR.rotation.z = 0;
  }

  /** Manual control: put Ruben at (x, y, z) facing `facing`, animated for `speed` m/s. */
  pose(dt, x, y, z, facing, speed, time, { air = false, winter = false, wade = false, ground = y, squash = 0, lean = 0, tilt = 0, flip = 0 } = {}) {
    this.group.position.set(x, y + 0.05, z);
    // squash on landing, stretch while rising; lean into turns and forward with speed
    const base = 0.82;
    this.body.scale.set(base * (1 + squash * 0.45), base * (1 - squash), base * (1 + squash * 0.45));
    this.body.rotation.z = lean;
    this.body.rotation.x = tilt;
    this.blob.position.y = ground - y + 0.04; // the shadow stays on the ground while jumping
    this.blob.visible = !wade;
    let d = facing - this.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.facing += d * Math.min(1, dt * 14);
    this.group.rotation.y = this.facing;
    const stride = air ? 0 : Math.min(1, speed / 4.5);
    const before = Math.floor(this.phase / Math.PI);
    this.phase += dt * (3 + Math.min(13, speed * 1.5));
    const step = !air && stride > 0.3 && Math.floor(this.phase / Math.PI) !== before;
    const sw = Math.sin(this.phase) * 0.8 * stride;
    if (air) {
      this.legL.rotation.x = 0.55;
      this.legR.rotation.x = -0.35;
      this.armL.rotation.x = -0.9;
      this.armR.rotation.x = -0.9;
    } else {
      this.legL.rotation.x = sw;
      this.legR.rotation.x = -sw;
      this.armL.rotation.x = -sw * 0.9;
      this.armR.rotation.x = sw * 0.9;
    }
    if (this.wave > 0) {
      this.wave -= dt;
      this.armR.rotation.x = 0;
      this.armR.rotation.z = 2.7 + Math.sin(time * 14) * 0.35;
    } else this.armR.rotation.z = 0;
    this.body.position.y = air ? 0 : Math.abs(Math.cos(this.phase)) * 0.09 * stride;
    this.body.position.z = 0;
    if (flip > 0) {
      // a forward flip about the hips (double jump)
      const th = flip * Math.PI * 2;
      const h = 0.85;
      this.body.rotation.x = tilt + th;
      this.body.position.y += h - h * Math.cos(th);
      this.body.position.z = -h * Math.sin(th);
    }
    this.beanie.visible = this.scarf.visible = winter;
    return step; // a foot just landed (footstep sound)
  }
}

export class Geese {
  constructor(scene) {
    this.group = new Group();
    const body = mat('#8b8076');
    const black = mat('#24262b');
    const white = mat('#f3f1ec');
    const beak = mat('#2b2b2b');
    this.birds = [];
    for (let i = 0; i < 3; i++) {
      const g = new Group();
      const b = part(new IcosahedronGeometry(0.5, 1), body, 0, 0.34, 0);
      b.scale.set(0.75, 0.55, 1.15);
      g.add(b);
      const tail = part(new ConeGeometry(0.22, 0.4, 5), black, 0, 0.45, -0.62);
      tail.rotation.x = -Math.PI / 2.6;
      g.add(tail);
      const neck = part(new CylinderGeometry(0.075, 0.1, 0.62, 6), black, 0, 0.78, 0.42);
      neck.rotation.x = 0.25;
      g.add(neck);
      const head = part(new IcosahedronGeometry(0.14, 0), black, 0, 1.1, 0.52);
      head.scale.set(0.9, 0.9, 1.3);
      g.add(head);
      const chin = part(new BoxGeometry(0.2, 0.08, 0.14), white, 0, 1.06, 0.5);
      g.add(chin);
      const bk = part(new ConeGeometry(0.06, 0.2, 5), beak, 0, 1.08, 0.72);
      bk.rotation.x = Math.PI / 2;
      g.add(bk);
      g.scale.setScalar(1.25);
      this.group.add(g);
      this.birds.push({ g, r: 2.2 + i * 1.6, w: 0.11 + i * 0.035, ph: i * 2.1, a: i * 2.1 });
    }
    this.scared = 0;
    scene.add(this.group);
  }

  /** Startle the geese: they paddle off fast and wide for a few seconds. */
  scatter(s = 4) {
    this.scared = Math.max(this.scared, s);
  }

  update(dt, time) {
    const ice = U.uFreeze.value > 0.5;
    const fright = Math.min(1, this.scared);
    this.scared = Math.max(0, this.scared - dt);
    for (const b of this.birds) {
      b.a += dt * b.w * (ice ? 0.6 : 1) * (1 + fright * 9);
      const a = b.a;
      const rr = b.r * (1 + fright * 0.45);
      const x = POND.x + Math.cos(a) * rr;
      const z = POND.z + Math.sin(a) * rr * 0.8;
      b.g.position.set(x, WATER_Y - 0.1 + (ice ? 0.12 : Math.sin(time * 2 + b.ph) * 0.03), z);
      b.g.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a) * 0.8) + Math.PI;
    }
  }
}

export class Clouds {
  constructor(scene) {
    const puffs = [];
    let seed = 99;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    this.clouds = [];
    // clouds drift behind and beside the island so they frame the city without hiding it
    for (let c = 0; c < 6; c++) {
      const cx = (r() * 2 - 1) * ISLAND.w * 0.9;
      const cz = -ISLAND.d * (0.66 + r() * 0.5);
      const cy = 12 + r() * 14;
      const n = 3 + Math.floor(r() * 3);
      const cloud = { x: cx, z: cz, y: cy, speed: 0.8 + r() * 0.9, puffs: [] };
      for (let i = 0; i < n; i++) {
        cloud.puffs.push({ dx: (i - n / 2) * 2.4 + r() * 1.2, dy: r() * 1.4, dz: (r() - 0.5) * 2.5, s: 2.6 + r() * 2.4 });
      }
      this.clouds.push(cloud);
      puffs.push(...cloud.puffs);
    }
    this.mesh = new InstancedMesh(
      new IcosahedronGeometry(1, 1),
      new MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true, transparent: true, opacity: 0.94 }),
      puffs.length,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    scene.add(this.mesh);
    this.m = new Matrix4();
    this.q = new Quaternion();
    this.v = new Vector3();
    this.sc = new Vector3();
  }

  update(dt) {
    let k = 0;
    const W = ISLAND.w * 0.95;
    for (const c of this.clouds) {
      c.x += c.speed * dt;
      if (c.x > W) c.x = -W;
      for (const p of c.puffs) {
        this.v.set(c.x + p.dx, c.y + p.dy, c.z + p.dz);
        this.sc.set(p.s, p.s * 0.72, p.s);
        this.m.compose(this.v, this.q, this.sc);
        this.mesh.setMatrixAt(k++, this.m);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  setOpacity(o) {
    this.mesh.material.opacity = o;
    this.mesh.visible = o > 0.02;
  }
}

/**
 * Townsfolk strolling up and down the finished part of the road. Each is a clone of the player's
 * rigged Quaternius character (shared skeleton + clips), dressed in its own colours; until the
 * model loads (or if it fails) they are simple instanced boxes. Far-away people skip animation.
 * They can be punched: `hit()` staggers one back and returns where it was.
 */
const FOLK_H = 2.35;
const HOODIES = ['#c8553d', '#2f6f8f', '#e0b04a', '#5b8c5a', '#8a6bd6', '#d98aa0', '#4a5568', '#b07a4e', '#3f9fb0', '#e07a5f'];
const PANTS = ['#2b3245', '#3a3e49', '#4a4036', '#1f2a44', '#5a5f6b', '#6b5b45'];
const SHOES = ['#eeeae2', '#2a2a2e', '#b8442f', '#e0d6a8'];
const SKINS = ['#f1c7a5', '#e0ac85', '#b97d57', '#8a5a3c', '#f5d3b8'];
const HAIRS = ['#2a1d14', '#4a3222', '#16130f', '#9a6b3a', '#c9a45c', '#6b6b70'];
const FOLK_RECOLOR = { Purple: HOODIES, LightBlue: PANTS, White: SHOES, Skin: SKINS, Hair: HAIRS };
const LOD_ANIM = 70; // beyond this distance from the player, no animation
const LOD_HIDE = 150;

export class Townsfolk {
  constructor(scene, { count = 16, sMax = 150 } = {}) {
    this.scene = scene;
    const k = 1.25;
    this.k = k;
    const geoBody = new BoxGeometry(0.46 * k, 0.74 * k, 0.3 * k);
    const geoLeg = new BoxGeometry(0.17 * k, 0.84 * k, 0.2 * k);
    geoLeg.translate(0, -0.42 * k, 0); // pivot at the hip
    const geoHead = new IcosahedronGeometry(0.21 * k, 1);
    const m = new MeshStandardMaterial({ roughness: 0.85, flatShading: true });
    this.body = new InstancedMesh(geoBody, m, count);
    this.head = new InstancedMesh(geoHead, m, count);
    this.legs = new InstancedMesh(geoLeg, mat('#3a3e49'), count * 2);
    for (const im of [this.body, this.head, this.legs]) {
      im.instanceMatrix.setUsage(DynamicDrawUsage);
      im.frustumCulled = false;
      scene.add(im);
    }
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const tmp = new Color();
    this.people = [];
    for (let i = 0; i < count; i++) {
      const range = 4 + r() * 7;
      const slot = (sMax - 24) / count;
      const p = {
        s0: 12 + slot * (i + 0.5 + (r() - 0.5) * 0.6),
        range,
        v: 0.9 + r() * 0.6,
        ph: r() * Math.PI * 2,
        side: r() < 0.5 ? -1 : 1,
        walk: r() * 6,
        shown: 0,
        x: 0,
        z: 0,
        look: Math.floor(r() * 1000),
        hitT: 0, // seconds left of the stagger
        kx: 0, // knock-back offset (decays)
        kz: 0,
        actor: null,
      };
      this.people.push(p);
      this.body.setColorAt(i, tmp.set(HOODIES[i % HOODIES.length]));
      this.head.setColorAt(i, tmp.set(SKINS[Math.floor(r() * SKINS.length)]));
    }
    this.m = new Matrix4();
    this.m2 = new Matrix4();
    this.q = new Quaternion();
    this.e = new Euler();
    this.v = new Vector3();
    this.sc = new Vector3();
    this.pos = new Vector3();
    this.tan = new Vector3();
    this.zero = new Matrix4().makeScale(0, 0, 0);
    this.rigged = false;
  }

  /** Load the rigged character and swap the boxes for clones of it. */
  async load(url) {
    const gltf = await new GLTFLoader().loadAsync(url);
    const clips = {};
    for (const c of gltf.animations) clips[c.name.split('|').pop()] = c;
    const pick = (...n) => n.map((x) => clips[x]).find(Boolean);
    const clipSet = { idle: pick('Idle_Neutral', 'Idle'), walk: pick('Walk'), hit: pick('HitRecieve', 'HitRecieve_2') };
    const box = new Box3().setFromObject(gltf.scene, true);
    const sc = FOLK_H / Math.max(0.01, box.max.y - box.min.y);
    const matCache = new Map();
    for (const p of this.people) {
      const model = skeletonClone(gltf.scene);
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.frustumCulled = false;
        o.castShadow = true;
        const src = o.material;
        const pal = FOLK_RECOLOR[src.name];
        const idx = pal ? (p.look * 7 + src.name.length * 3) % pal.length : 0;
        const key = src.name + ':' + (pal ? idx : '');
        if (!matCache.has(key)) {
          const m = src.clone();
          if (pal) m.color.set(pal[idx]);
          m.roughness = 0.8;
          m.metalness = 0;
          m.emissive?.set('#000000');
          matCache.set(key, m);
        }
        o.material = matCache.get(key);
      });
      const inner = new Group();
      model.scale.setScalar(sc);
      model.position.y = -box.min.y * sc;
      inner.add(model);
      const group = new Group();
      group.add(inner);
      group.visible = false;
      this.scene.add(group);
      const mixer = new AnimationMixer(model);
      const act = {};
      for (const [n, c] of Object.entries(clipSet)) if (c) act[n] = mixer.clipAction(c);
      act.idle?.play();
      act.walk?.play();
      act.walk?.setEffectiveWeight(1);
      act.idle?.setEffectiveWeight(0);
      if (act.walk) act.walk.time = Math.random() * act.walk.getClip().duration;
      if (act.hit) act.hit.setLoop(LoopOnce, 1);
      p.actor = { group, inner, mixer, act };
    }
    this.rigged = true;
    for (const im of [this.body, this.head, this.legs]) im.visible = false;
  }

  /**
   * Punch whoever is within `reach` of (x, z) in front of `facing`. Returns { x, y, z, i } of the
   * person hit (the word pops out of there), or null.
   */
  hit(x, z, facing, reach = 2.6) {
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    let best = null;
    let bd = reach;
    this.people.forEach((p, i) => {
      if (p.shown < 0.95 || p.hitT > 0.35) return;
      const dx = p.x - x;
      const dz = p.z - z;
      const d = Math.hypot(dx, dz);
      if (d > bd || d > 0.01 && (dx * fx + dz * fz) / d < 0.2) return;
      bd = d;
      best = { p, i, dx, dz, d };
    });
    if (!best) return null;
    const { p, i, dx, dz, d } = best;
    p.hitT = 1.1;
    const n = d > 0.01 ? 1 / d : 0;
    p.kx = (d > 0.01 ? dx * n : fx) * 1.6;
    p.kz = (d > 0.01 ? dz * n : fz) * 1.6;
    const a = p.actor?.act.hit;
    if (a) {
      a.reset();
      a.setEffectiveWeight(1);
      a.fadeIn(0.05).play();
    }
    return { x: p.x, y: FOLK_H * 0.8, z: p.z, i };
  }

  update(dt, time, paved, player = null) {
    const { k, m, m2, q, e, v, sc, pos, tan } = this;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      // appear (grow) once the whole stretch they walk is paved
      const want = paved > p.s0 + p.range + 2 ? 1 : 0;
      p.shown += Math.sign(want - p.shown) * Math.min(Math.abs(want - p.shown), dt * 1.5);
      if (p.shown <= 0.001) {
        if (p.actor) p.actor.group.visible = false;
        else {
          this.body.setMatrixAt(i, this.zero);
          this.head.setMatrixAt(i, this.zero);
          this.legs.setMatrixAt(i * 2, this.zero);
          this.legs.setMatrixAt(i * 2 + 1, this.zero);
        }
        continue;
      }
      p.hitT = Math.max(0, p.hitT - dt);
      const dec = Math.exp(-dt * 4);
      p.kx *= dec;
      p.kz *= dec;
      const staggering = p.hitT > 0.55; // stands still while reeling, then walks on
      if (!staggering) p.t = (p.t ?? 0) + dt;
      const a = p.ph + ((p.t ?? 0) * p.v) / p.range;
      const s = p.s0 + p.range * Math.sin(a);
      const vel = staggering ? 0 : Math.cos(a) * p.v;
      const dir = Math.cos(a) * p.v >= 0 ? 1 : -1;
      const speed = Math.abs(vel);
      p.walk += dt * (3 + speed * 5);
      road.pointAt(s, pos);
      road.tangentAt(s, tan);
      const lat = (ROAD_W / 2 + SIDEWALK * (0.3 + 0.4 * ((i * 0.37) % 1))) * p.side;
      const x = pos.x + tan.z * lat + p.kx;
      const z = pos.z - tan.x * lat + p.kz;
      p.x = x;
      p.z = z;
      const heading = Math.atan2(tan.x * dir, tan.z * dir);
      const g = p.shown;
      const A = p.actor;
      if (A) {
        const dist = player ? Math.hypot(player.x - x, player.z - z) : 0;
        A.group.visible = dist < LOD_HIDE;
        if (!A.group.visible) continue;
        A.group.position.set(x, 0.04, z);
        // turn to face away from the blow's origin while reeling? keep walking heading, smoothed
        let dh = heading - A.group.rotation.y;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        A.group.rotation.y += dh * Math.min(1, dt * 8);
        A.group.scale.setScalar(g);
        const fall = p.hitT > 0 ? Math.sin(Math.min(1, p.hitT / 0.8) * Math.PI) * 0.35 : 0;
        A.inner.rotation.x = -fall * (dir > 0 ? 1 : 1); // lean back while knocked
        if (dist < LOD_ANIM) {
          const w = Math.min(1, speed / 0.5);
          A.act.walk?.setEffectiveWeight(w);
          A.act.idle?.setEffectiveWeight(1 - w);
          if (A.act.walk) A.act.walk.timeScale = Math.max(0.5, speed / 1.0);
          A.mixer.update(dt);
        }
        continue;
      }
      const stride = Math.min(1, speed / 0.8);
      const sw = Math.sin(p.walk) * 0.55 * stride;
      const bob = Math.abs(Math.cos(p.walk)) * 0.05 * stride;
      q.setFromEuler(e.set(0, heading, 0));
      sc.set(g, g, g);
      const hip = 0.06 + 0.84 * k * g + bob;
      m.compose(v.set(x, hip + 0.37 * k * g, z), q, sc);
      this.body.setMatrixAt(i, m);
      m.compose(v.set(x, hip + (0.74 + 0.2) * k * g, z), q, sc);
      this.head.setMatrixAt(i, m);
      for (const [j, side] of [[0, -1], [1, 1]]) {
        const lx = Math.cos(heading) * 0.12 * k * side * g;
        const lz = -Math.sin(heading) * 0.12 * k * side * g;
        m.compose(v.set(x + lx, hip, z + lz), q, sc);
        m.multiply(m2.makeRotationX(side < 0 ? sw : -sw));
        this.legs.setMatrixAt(i * 2 + j, m);
      }
    }
    if (!this.rigged) {
      this.body.instanceMatrix.needsUpdate = true;
      this.head.instanceMatrix.needsUpdate = true;
      this.legs.instanceMatrix.needsUpdate = true;
    }
  }
}
