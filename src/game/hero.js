// Ruben as a rigged character (Quaternius "Hoodie Character", CC0) with blended animations and an
// electric aura shell for the speedster surge. Falls back to the procedural Ruben until loaded.
import { AdditiveBlending, AnimationMixer, Box3, Group, LoopOnce, MeshBasicMaterial, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const HEIGHT = 2.6; // the world is ~1.5× human scale (cars, doors, townsfolk)
const RECOLOR = {
  Purple: { color: '#2753cf', roughness: 0.82 }, // the blue hoodie
  LightBlue: { color: '#2b3245', roughness: 0.9 }, // jeans
  White: { color: '#eeeae2', roughness: 0.7 }, // sneakers
  Skin: { roughness: 0.6 },
  Hair: { roughness: 0.75 },
};

export async function loadHero(url) {
  const gltf = await new GLTFLoader().setMeshoptDecoder((await import('three/addons/libs/meshopt_decoder.module.js')).MeshoptDecoder).loadAsync(url); // ruben.glb is meshopt-compressed
  return new Hero(gltf);
}

export class Hero {
  constructor(gltf) {
    this.group = new Group();
    this.body = new Group(); // lean / tilt / squash pivot
    this.group.add(this.body);
    const model = (this.model = gltf.scene);
    this.body.add(model);

    const mats = new Map();
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = false;
      o.frustumCulled = false;
      const src = o.material;
      if (!mats.has(src)) {
        const m = src.clone();
        const r = RECOLOR[src.name];
        if (r?.color) m.color.set(r.color);
        m.roughness = r?.roughness ?? 0.8;
        m.metalness = 0;
        m.emissive?.set('#000000');
        mats.set(src, m);
      }
      o.material = mats.get(src);
    });
    this.hoodie = [...mats.values()].find((m) => m.name === 'Purple') || null;

    // life-size, feet on the ground
    model.updateMatrixWorld(true);
    const box = new Box3().setFromObject(model, true);
    const s = HEIGHT / Math.max(0.01, box.max.y - box.min.y);
    model.scale.multiplyScalar(s);
    model.position.y = -box.min.y * s;
    model.updateMatrixWorld(true);

    // animations
    this.mixer = new AnimationMixer(model);
    this.clips = {};
    for (const c of gltf.animations) this.clips[c.name.split('|').pop()] = c;
    this.actions = {};
    const want = { idle: ['Idle_Neutral', 'Idle'], walk: ['Walk'], run: ['Run'], roll: ['Roll'], wave: ['Wave'], interact: ['Interact'], punchR: ['Punch_Right'], punchL: ['Punch_Left'] };
    for (const [k, names] of Object.entries(want)) {
      const clip = names.map((n) => this.clips[n]).find(Boolean);
      if (clip) this.actions[k] = this.mixer.clipAction(clip);
    }
    for (const k of ['idle', 'walk', 'run']) {
      const a = this.actions[k];
      if (!a) continue;
      a.play();
      a.setEffectiveWeight(k === 'idle' ? 1 : 0);
    }
    this.w = { idle: 1, walk: 0, run: 0 };
    this.oneShot = null;

    // aura: a skinned shell pushed out along the normals, glowing at the silhouette
    this.uGlow = { value: 0 };
    this.uPush = { value: 0.03 };
    this.shells = [];
    const auraMat = new MeshBasicMaterial({ color: '#86d8ff', transparent: true, blending: AdditiveBlending, depthWrite: false });
    auraMat.onBeforeCompile = (sh) => {
      sh.uniforms.uGlow = this.uGlow;
      sh.uniforms.uPush = this.uPush;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uPush;\nvarying vec3 vN;\nvarying vec3 vV;')
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\ntransformed += normalize(objectNormal) * uPush;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvN = normalize(normalMatrix * objectNormal);\nvV = -mvPosition.xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow;\nvarying vec3 vN;\nvarying vec3 vV;')
        .replace(
          'vec4 diffuseColor = vec4( diffuse, opacity );',
          'float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.7);\nvec4 diffuseColor = vec4( diffuse * (fr * 2.2 + 0.06) * uGlow, 1.0 );',
        );
    };
    const meshes = [];
    model.traverse((o) => o.isSkinnedMesh && meshes.push(o));
    const ws = new Vector3();
    for (const o of meshes) {
      const shell = new SkinnedMesh(o.geometry, auraMat);
      shell.bind(o.skeleton, o.bindMatrix);
      shell.frustumCulled = false;
      shell.renderOrder = 3;
      shell.visible = false;
      o.parent.add(shell);
      o.getWorldScale(ws);
      this.shells.push(shell);
    }
    // the push is in the skinned mesh's local units
    if (meshes[0]) {
      meshes[0].getWorldScale(ws);
      this.uPush.value = 0.035 / Math.max(1e-4, ws.x);
    }
    this.facing = 0;
  }

  /** Throw a punch, alternating fists. */
  punch() {
    this.punchLeft = !this.punchLeft;
    this.play(this.punchLeft ? 'punchL' : 'punchR', { speed: 2.2 });
  }

  /** Play a one-off clip ('roll', 'wave', 'interact') over the locomotion, then blend back. */
  play(name, { speed = 1 } = {}) {
    const a = this.actions[name];
    if (!a) return;
    if (this.oneShot && this.oneShot !== a) this.oneShot.fadeOut(0.12);
    a.reset();
    a.setLoop(LoopOnce, 1);
    a.clampWhenFinished = false;
    a.timeScale = speed;
    a.setEffectiveWeight(1);
    a.fadeIn(0.1).play();
    this.oneShot = a;
    this.oneShotLeft = (a.getClip().duration / speed) * 0.92;
  }

  /**
   * state: { x, y, z, facing, speed, air, squash, lean, tilt, surge, visible }
   */
  update(dt, st) {
    const g = this.group;
    g.visible = st.visible !== false;
    g.position.set(st.x, st.y, st.z);
    this.facing = st.facing; // already smoothed by the controller
    g.rotation.y = this.facing;
    const sq = st.squash || 0;
    this.body.scale.set(1 + sq * 0.45, 1 - sq, 1 + sq * 0.45);
    this.body.rotation.set(st.tilt || 0, 0, st.lean || 0);

    // locomotion blend: idle → walk → run, with the stride rate matched to the ground speed
    const sp = st.speed || 0;
    let tw = { idle: 0, walk: 0, run: 0 };
    if (st.air) tw.run = 1;
    else if (sp < 0.25) tw.idle = 1;
    else if (sp < 4.4) {
      const k = Math.min(1, sp / 1.2);
      tw.idle = 1 - k;
      tw.walk = k;
    } else tw.run = 1;
    const k = 1 - Math.exp(-dt * 10);
    for (const n of ['idle', 'walk', 'run']) {
      this.w[n] += (tw[n] - this.w[n]) * k;
      this.actions[n]?.setEffectiveWeight(this.w[n]);
    }
    if (this.actions.walk) this.actions.walk.timeScale = Math.min(1.6, Math.max(0.6, sp / 2.6));
    if (this.actions.run) this.actions.run.timeScale = st.air ? 0.35 : Math.min(3.2, Math.max(0.75, sp / 6.2));
    if (this.oneShot) {
      this.oneShotLeft -= dt;
      if (this.oneShotLeft <= 0) {
        this.oneShot.fadeOut(0.18);
        this.oneShot = null;
      }
    }
    this.mixer.update(dt);

    // aura + a faint electric tint on the hoodie while surging
    const glow = st.surge || 0;
    this.uGlow.value = glow * (0.75 + Math.random() * 0.5);
    const on = glow > 0.02;
    for (const s of this.shells) s.visible = on;
    if (this.hoodie) this.hoodie.emissive.setRGB(0.05 * glow, 0.22 * glow, 0.45 * glow);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.group.removeFromParent();
  }
}
