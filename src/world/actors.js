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
} from 'three';
import { road, POND, ISLAND } from './layout.js';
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
    // keep to the right-hand side of the road, like a pedestrian
    const side = 0.9 * dir;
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
      this.birds.push({ g, r: 2.2 + i * 1.6, w: 0.11 + i * 0.035, ph: i * 2.1 });
    }
    scene.add(this.group);
  }

  update(dt, time) {
    const ice = U.uFreeze.value > 0.5;
    for (const b of this.birds) {
      const a = b.ph + time * b.w * (ice ? 0.6 : 1);
      const x = POND.x + Math.cos(a) * b.r;
      const z = POND.z + Math.sin(a) * b.r * 0.8;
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
