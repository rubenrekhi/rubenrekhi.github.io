// Cars: parked along the curbs, driving the ring and the timeline road, and drivable by the player.
//
// Contract:
//   new Vehicles(scene, { parking, streets, heightAt, colliders, small })
//   update(dt, time, { player: { x, z } | null, night: 0..1 }) -> events [{ type, x, z, speed, kmh, car }]
//       type: 'crash' (hard hit, speed = impact m/s) | 'splash' (drove into deep water) | 'fell' (off the edge)
//             | 'land' (hard landing after air time, speed = vertical m/s) | 'boost' (boost just kicked in)
//       events are only for the car the player drives (those raised inside drive() surface on the next update())
//   nearest(x, z, maxDist = 4) -> car | null        a car the player can get into
//   enter(car) -> bool                                player takes the wheel (AI stops for that car)
//   exit() -> { x, z, ry }                            leaves the car; where to put the player (beside the driver's
//                                                     door, clear of colliders and cars; ry faces away from the car)
//   drive(input, dt)                                  input: { throttle: -1..1, steer: -1..1 (+1 = right), brake: bool (handbrake), boost: bool }
//   driven -> car | null                              the car the player is driving
//   collideCircle(x, z, r) -> { x, z, hit }           keep a walking player out of cars
//   horn()
//   cars -> [{ group, x, y, z, heading, speed, kind }] heading = atan2(dx, dz) of the forward direction (forward = (sin h, cos h));
//                                                     speed = signed forward m/s
//
// Handling: a raycast-style car without a physics library. Each wheel is a spring-damper probing the
// ground (terrain.surfaceAt: asphalt, kerbs, sidewalks, bridges, grass), so the body heaves, pitches
// under throttle and brakes, rolls in corners and hops off kerbs. The tyres are a two-axle grip model
// (slip-based lateral force limited by load), steering is speed-sensitive, the handbrake drops rear
// grip so the tail slides and the slide holds while you power through it, boost surges, and walls
// bounce the car off with a little spin. Juice: skid marks, tyre smoke / dust / spray, exhaust puffs,
// sparks on scrapes, brake + reversing lights, headlight pools at night (real SpotLights only on
// the car you drive), a WebAudio horn and tyre squeal.
//
// Extras: car.kmh (scale-corrected km/h), car.boost (0..1 charge), car.boosting, car.drift (0..1 slide amount),
//   car.air (true while airborne), car.state, car.role, vehicles.secret (the hidden sports car itself; has x, z),
//   vehicles.muted, vehicles.engineSound (default false:
//   the game has its own engine), vehicles.playsSound (horn handled here), vehicles.recover(), vehicles.group.
import {
  Group,
  Object3D,
  InstancedMesh,
  InstancedBufferAttribute,
  MeshPhysicalMaterial,
  MeshBasicMaterial,
  ShaderMaterial,
  PlaneGeometry,
  IcosahedronGeometry,
  BufferGeometry,
  BufferAttribute,
  CanvasTexture,
  Matrix4,
  Vector2,
  Vector3,
  LatheGeometry,
  Quaternion,
  Euler,
  Color,
  SpotLight,
  DynamicDrawUsage,
  AdditiveBlending,
  NormalBlending,
  DoubleSide,
  SRGBColorSpace,
} from 'three';
import { buildCarType, wheelGeometry, loadCarModels, KINDS, PAINTS } from './car-models.js';
import { U } from './materials.js';
import { surfaceAt, WATER_Y } from './terrain.js';
import { HW, HD, SPREAD, laneOffset, rng, clampPlay } from './layout.js';

/** World m/s → km/h-equivalent for the speedometer (the world is ~1.5× human scale). */
const KMH = 3.6 / 1.5;

// Driving feel per kind. vmax in world m/s (29 ≈ 70 km/h-equivalent). mu: tyre grip (× gravity).
// boost: every car has a short boost; the sports car's is the big one, and never runs out.
const SPECS = {
  sedan: { vmax: 29, accel: 14.4, brake: 20, rev: 9, steer: 0.62, mu: 1.55, mass: 1, cruise: 10.5 },
  hatchback: { vmax: 27, accel: 15, brake: 20, rev: 9, steer: 0.64, mu: 1.6, mass: 0.85, cruise: 10 },
  cab: { vmax: 30, accel: 15, brake: 20, rev: 9, steer: 0.62, mu: 1.55, mass: 1, cruise: 11.5 },
  van: { vmax: 24, accel: 10.4, brake: 16, rev: 8, steer: 0.56, mu: 1.35, mass: 1.5, cruise: 9 },
  pickup: { vmax: 27, accel: 12.8, brake: 17, rev: 8, steer: 0.58, mu: 1.45, mass: 1.3, cruise: 10 },
  bus: { vmax: 17, accel: 5.4, brake: 10, rev: 5, steer: 0.5, mu: 1.2, mass: 4, cruise: 7.5 },
  sports: { vmax: 38, accel: 22, brake: 26, rev: 11, steer: 0.64, mu: 1.75, mass: 0.9, cruise: 12, boostVmax: 50, boostAccel: 34, boostTime: Infinity },
};
for (const s of Object.values(SPECS)) {
  s.boostVmax ??= s.vmax * 1.22;
  s.boostAccel ??= s.accel * 1.6;
  s.boostTime ??= 2.4;
  s.boostRecharge ??= 6;
}

// suspension + chassis (per unit mass)
const G = 14; // gravity (the world is ~1.5× scale)
const X_EQ = 0.11; // static spring compression
const KS = G / (4 * X_EQ); // spring rate per wheel
const CS = 1.9; // damper per wheel (≈ 0.33 of critical: a little bouncy)
const TRAVEL = 0.2; // compression past static before the bump stop
const H_PITCH = 1.0; // exaggerated centre-of-mass heights for pitch / roll (arcade)
const H_ROLL = 0.5;
const REAR_DRIVE = 1.28; // engine push the tyres can take, × the grip on the rear axle (sets how hard a launch is)
const LIFT_MAX = 0.4; // most of the front axle's static load that power can take off it (keeps the nose down and steering)
const KA_F = 0.15; // tyre slip (tan of slip angle) at ~76 % of peak grip, front / rear
const KA_R = 0.12;
const EPS = 0.55; // low-speed lateral smoothing (m/s)
const STEP = 1 / 120;

const TRAFFIC_MIX = [
  ['sedan', 0.3],
  ['hatchback', 0.2],
  ['cab', 0.2],
  ['van', 0.15],
  ['pickup', 0.15],
];
const PARKED_MIX = [
  ['sedan', 0.34],
  ['hatchback', 0.26],
  ['van', 0.12],
  ['pickup', 0.16],
  ['cab', 0.12],
];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (k, dt) => 1 - Math.exp(-k * dt);

// The kit cars are stubby (sedan wheelbase 2.4 m). Below this the yaw gets twitchy, so the tyre and yaw
// dynamics use a longer virtual chassis (wheelbase and yaw inertia stretched together). The suspension, ground
// probes and pitch keep the real wheel positions (av, bv, wbv).
const WB_DYN = 2.9;

/** Rigid-body constants for one car type, from its wheel layout and box. */
function physOf(def) {
  const W = def.wheels;
  const box = def.handling || def; // a body may keep other proportions for its handling than it shows
  const av = box.axle ?? W[0].z; // CoM → front axle
  const bv = box.axle ?? -W[2].z; // CoM → rear axle
  const f = Math.max(1, WB_DYN / (av + bv));
  const a = av * f;
  const b = bv * f;
  const L = box.len * f;
  return {
    a,
    b,
    wb: a + b,
    av,
    bv,
    wbv: av + bv,
    tx: box.track ?? W[0].x,
    k2: (L * L + box.wid * box.wid) / 12, // yaw radius of gyration²
    kp2: (box.len * box.len + box.hgt * box.hgt) / 12,
    kr2: (box.wid * box.wid + box.hgt * box.hgt) / 12,
    nf: (G * b) / (a + b), // static axle loads
    nr: (G * a) / (a + b),
  };
}
const ZERO = new Matrix4().makeScale(0, 0, 0);

const _m = new Matrix4();
const _m2 = new Matrix4();
const _q = new Quaternion();
const _e = new Euler(0, 0, 0, 'YXZ');
const _v = new Vector3();
const _s = new Vector3();
const _p = new Vector3();
const _t = new Vector3();
const _c = new Color();
const _res = { x: 0, z: 0, hit: false, nx: 0, nz: 0, obstacle: null };

// ---------------------------------------------------------------- materials + textures

/**
 * One physically based material for every car body and wheel. The `mark` vertex attribute picks the
 * surface (see car-models.js): clearcoat paint in the per-car colour, dark glass, chrome, rubber,
 * satin trim, alloy rims, and lenses that glow (iLight: x head, y tail/brake, z warm glow, w neon;
 * iPaint.w reversing lights). Snow settles on up-facing paint.
 */
function carMaterial() {
  const m = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = U.uSnow;
    sh.uniforms.uSnowColor = U.uSnowColor;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float mark;\nattribute vec4 iPaint;\nattribute vec4 iLight;\nvarying float vMark;\nvarying vec4 vLight;\nvarying float vRev;',
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vMark = mark;
        vLight = iLight;
        vRev = iPaint.w;
        #ifdef USE_COLOR
          if ( abs( mark - 1.0 ) < 0.5 || abs( mark - 11.0 ) < 0.5 ) vColor.rgb = iPaint.rgb * vColor.rgb; // vertex colour = baked shade (white on procedural cars)
        #endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uSnow;
        uniform vec3 uSnowColor;
        varying float vMark;
        varying vec4 vLight;
        varying float vRev;
        float isM( float k ) { return 1.0 - step( 0.5, abs( vMark - k ) ); }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 wn = inverseTransformDirection( normal, viewMatrix );
          float up = smoothstep( 0.6, 0.92, wn.y ) * ( isM( 0.0 ) + isM( 1.0 ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, uSnowColor, up * uSnow * 0.9 );
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        {
          float r = roughnessFactor;
          r = mix( r, 0.32, isM( 1.0 ) );
          r = mix( r, 0.1, isM( 2.0 ) + isM( 3.0 ) + isM( 10.0 ) );
          r = mix( r, 0.35, isM( 4.0 ) );
          r = mix( r, 0.42, isM( 5.0 ) );
          r = mix( r, 0.05, isM( 6.0 ) + isM( 9.0 ) );
          r = mix( r, 0.13, isM( 7.0 ) );
          r = mix( r, 0.86, isM( 8.0 ) );
          r = mix( r, 0.3, isM( 11.0 ) );
          roughnessFactor = r;
        }`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = isM( 7.0 ) + isM( 11.0 ) * 0.85 + isM( 1.0 ) * 0.12;`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat = isM( 1.0 ) + ( isM( 6.0 ) + isM( 9.0 ) + isM( 2.0 ) + isM( 3.0 ) + isM( 10.0 ) ) * 0.8 + isM( 4.0 ) * 0.5;
        #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3( 1.0, 0.93, 0.8 ) * vLight.x * isM( 2.0 );
        totalEmissiveRadiance += vec3( 1.0, 0.07, 0.04 ) * vLight.y * isM( 3.0 );
        totalEmissiveRadiance += vec3( 0.42, 0.07, 1.0 ) * vLight.w * isM( 4.0 );
        totalEmissiveRadiance += vec3( 1.0, 0.78, 0.45 ) * vLight.z * isM( 5.0 );
        totalEmissiveRadiance += vec3( 1.0, 0.7, 0.36 ) * vLight.z * 0.6 * isM( 9.0 );
        totalEmissiveRadiance += vec3( 1.0 ) * vRev * isM( 10.0 );`,
      );
  };
  m.customProgramCacheKey = () => 'vehicle-pbr-2';
  return m;
}

const OUT_CHUNKS = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';

/** Camera-facing soft puffs (smoke, dust, exhaust, spray) or additive sparks. */
function puffMaterial(additive) {
  return new ShaderMaterial({
    uniforms: { uLight: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 iP; // x alpha, y spin, z stretch along velocity
      attribute vec3 iC;
      varying vec2 vUv;
      varying float vA;
      varying vec3 vC;
      void main() {
        vec4 mv = modelViewMatrix * vec4( instanceMatrix[3].xyz, 1.0 );
        float s = length( instanceMatrix[0].xyz );
        float c = cos( iP.y );
        float sn = sin( iP.y );
        vec2 p = position.xy;
        p.y *= 1.0 + iP.z;
        mv.xy += mat2( c, sn, -sn, c ) * p * s;
        gl_Position = projectionMatrix * mv;
        vUv = uv;
        vA = iP.x;
        vC = iC;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uLight;
      varying vec2 vUv;
      varying float vA;
      varying vec3 vC;
      void main() {
        vec2 p = vUv - 0.5;
        float d = length( p ) * 2.0;
        ${additive ? 'float a = pow( max( 0.0, 1.0 - d ), 2.0 ) * vA;' : 'float a = smoothstep( 1.0, 0.15, d ) * ( 0.82 + 0.18 * sin( atan( p.y, p.x ) * 5.0 + vA * 9.0 ) ) * vA;'}
        if ( a < 0.003 ) discard;
        gl_FragColor = ${additive ? 'vec4( vC * a, 1.0 )' : 'vec4( vC * uLight, a )'};
        ${OUT_CHUNKS}
      }`,
    transparent: true,
    depthWrite: false,
    blending: additive ? AdditiveBlending : NormalBlending,
  });
}

/** A flame along −z, 1 m long, from a round pipe mouth: swells, then tapers to a point. uv.y runs nozzle to tip. */
function jetGeometry() {
  const prof = Array.from({ length: 15 }, (_, i) => {
    const t = i / 14;
    return new Vector2(0.09 * (1 - t) + 0.2 * Math.sin(Math.PI * Math.pow(t, 0.62)) * (1 - t * 0.35) + 0.001, t);
  });
  return new LatheGeometry(prof, 14).rotateX(-Math.PI / 2);
}

/** Boost fire: violet-white at the pipe, bright purple, then torn deep violet tongues. */
function jetMaterial() {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying float vT;
      varying float vA;
      varying float vFace;
      varying float vSeed;
      void main() {
        vec3 p = position;
        vT = uv.y;
        vA = uv.x * 6.2832;
        vSeed = float( gl_InstanceID ) * 2.7;
        // the tail whips about, the root stays on the pipe
        p.x += sin( uTime * 31.0 + vT * 7.0 + vSeed ) * 0.09 * vT * vT;
        p.y += ( sin( uTime * 26.0 + vT * 6.0 + vSeed * 2.0 ) * 0.07 + 0.12 ) * vT * vT;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4( p, 1.0 );
        vec3 n = normalize( mat3( modelViewMatrix ) * mat3( instanceMatrix ) * vec3( normal.xy, 0.0 ) );
        vFace = abs( dot( n, normalize( mv.xyz ) ) );
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vT;
      varying float vA;
      varying float vFace;
      varying float vSeed;
      void main() {
        float n = sin( vA * 3.0 + vT * 9.0 - uTime * 42.0 + vSeed ) * 0.5 + sin( vA * 5.0 - vT * 17.0 + uTime * 57.0 ) * 0.3 + sin( vA * 2.0 + vT * 31.0 - uTime * 73.0 ) * 0.2;
        float a = smoothstep( 1.0, 0.45, vT + n * 0.28 * vT );
        a *= mix( 0.35, 1.0, smoothstep( 0.0, 0.7, vFace ) );
        if ( a < 0.01 ) discard;
        vec3 c = mix( vec3( 0.6, 0.5, 2.4 ), vec3( 0.55, 0.16, 1.8 ), smoothstep( 0.04, 0.22, vT ) );
        c = mix( c, vec3( 0.27, 0.03, 1.4 ), smoothstep( 0.2, 0.5, vT + n * 0.1 ) );
        c = mix( c, vec3( 0.12, 0.005, 0.8 ), smoothstep( 0.55, 1.0, vT ) );
        gl_FragColor = vec4( c, a * 0.8 );
        ${OUT_CHUNKS}
      }`,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
}

/** Skid-mark ribbon: dark, soft-edged, fades out over uLife seconds. */
function skidMaterial() {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLife: { value: 16 } },
    vertexShader: /* glsl */ `
      attribute float aT;
      attribute float aI;
      uniform float uTime;
      uniform float uLife;
      varying float vA;
      varying float vU;
      void main() {
        float age = uTime - aT;
        vA = aI * ( 1.0 - smoothstep( uLife * 0.45, uLife, age ) ) * step( 0.0, age );
        vU = uv.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      varying float vU;
      void main() {
        float e = smoothstep( 0.0, 0.3, vU ) * smoothstep( 1.0, 0.7, vU );
        float a = vA * e * 0.55;
        if ( a < 0.003 ) discard;
        gl_FragColor = vec4( 0.035, 0.035, 0.04, a );
        ${OUT_CHUNKS}
      }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
}

function canvasTex(w, h, fn) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = fn((x + 0.5) / w, (y + 0.5) / h);
      const i = (y * w + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

// soft rounded-rectangle blob (car shadow)
const blobTexture = () =>
  canvasTex(32, 64, (u, v) => {
    const dx = Math.max(0, Math.abs(u - 0.5) * 2 - 0.45) / 0.55;
    const dy = Math.max(0, Math.abs(v - 0.5) * 2 - 0.62) / 0.38;
    const d = Math.min(1, Math.hypot(dx, dy));
    const a = Math.pow(1 - d, 1.6);
    return [0, 0, 0, Math.round(a * 255)];
  });

// headlight pool: a soft cone, bright near the car (v = 0) and fading out (v = 1)
const poolTexture = () =>
  canvasTex(64, 128, (u, v) => {
    const spread = 0.28 + v * 0.62;
    const x = Math.abs(u - 0.5) * 2;
    const side = clamp(1 - x / spread, 0, 1);
    const along = Math.pow(1 - v, 1.4) * clamp(v * 6, 0, 1);
    const a = side * side * along;
    const c = Math.round(255 * a);
    return [c, c, c, 255];
  });

// neon underglow: at its brightest from under the sills out, then fading over GLOW_PAD metres of road
const GLOW_PAD = 2.1;
const glowTexture = (wid, len) => {
  const W = wid / 2 + GLOW_PAD;
  const H = len / 2 + GLOW_PAD;
  return canvasTex(64, 96, (u, v) => {
    const dx = Math.max(0, Math.abs(u - 0.5) * 2 * W - (wid / 2 - 0.35));
    const dy = Math.max(0, Math.abs(v - 0.5) * 2 * H - (len / 2 - 0.35));
    const d = Math.min(1, Math.hypot(dx, dy) / (GLOW_PAD + 0.3));
    const c = Math.round(255 * Math.pow(1 - d, 1.7));
    return [c, c, c, 255];
  });
};

// ---------------------------------------------------------------- audio (WebAudio, no files)

class CarAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engine = null;
    this._muted = false;
    this._autoSuspended = false;
    this._onVis = () => {
      if (!this.ctx) return;
      if (document.hidden && this.ctx.state === 'running') {
        this._autoSuspended = true;
        this.ctx.suspend();
      } else if (!document.hidden && this._autoSuspended) {
        this._autoSuspended = false;
        this.ctx.resume();
      }
    };
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  set muted(v) {
    this._muted = !!v;
    if (this.master) this.master.gain.setTargetAtTime(this._muted ? 0 : 1, this.ctx.currentTime, 0.02);
  }

  get muted() {
    return this._muted;
  }

  /** Create / resume the context. Call from a user gesture (key press, tap). */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this._muted ? 0 : 1;
        this.master.connect(this.ctx.destination);
        document.addEventListener('visibilitychange', this._onVis);
      }
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  horn(kind = 'sedan', vol = 1) {
    const ctx = this.ctx;
    if (!ctx || vol <= 0.01) return;
    const t0 = ctx.currentTime + 0.01;
    const notes = {
      bus: { f: [196, 247], dur: 0.55, beeps: 1, type: 'sawtooth' },
      sports: { f: [587, 740], dur: 0.11, beeps: 2, type: 'square' },
      cab: { f: [415, 523], dur: 0.3, beeps: 1, type: 'square' },
      van: { f: [330, 415], dur: 0.38, beeps: 1, type: 'sawtooth' },
    }[kind] || { f: [392, 494], dur: 0.36, beeps: 1, type: 'square' };
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2000;
    lp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.value = 0;
    lp.connect(g);
    g.connect(this.master);
    const peak = 0.11 * vol;
    let end = t0;
    for (let i = 0; i < notes.beeps; i++) {
      const a = t0 + i * (notes.dur + 0.07);
      end = a + notes.dur;
      g.gain.setValueAtTime(0, a);
      g.gain.linearRampToValueAtTime(peak, a + 0.012);
      g.gain.setValueAtTime(peak, end - 0.04);
      g.gain.linearRampToValueAtTime(0, end);
    }
    for (const f of notes.f) {
      const o = ctx.createOscillator();
      o.type = notes.type;
      o.frequency.value = f;
      o.connect(lp);
      o.start(t0);
      o.stop(end + 0.05);
    }
    setTimeout(() => {
      try {
        g.disconnect();
      } catch {
        /* already gone */
      }
    }, (end - ctx.currentTime + 0.3) * 1000);
  }

  engineStart(kind) {
    const ctx = this.ctx;
    if (!ctx || this.engine) return;
    const base = kind === 'bus' ? 32 : kind === 'sports' ? 58 : kind === 'van' || kind === 'pickup' ? 40 : 46;
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    const o2 = ctx.createOscillator();
    o2.type = 'square';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    lp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.value = 0;
    const g2 = ctx.createGain();
    g2.gain.value = 0.45;
    o1.connect(lp);
    o2.connect(g2);
    g2.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    o1.frequency.value = base;
    o2.frequency.value = base / 2;
    o1.start();
    o2.start();
    g.gain.setTargetAtTime(0.03, ctx.currentTime, 0.15);
    this.engine = { o1, o2, lp, g, base, kind };
  }

  engineUpdate(speedRatio, throttle) {
    const e = this.engine;
    if (!e) return;
    const r = clamp(Math.abs(speedRatio), 0, 1.4);
    const gears = e.kind === 'bus' ? 3 : 4;
    const x = r * gears;
    const gear = Math.min(gears - 1, Math.floor(x));
    const rpm = gear === 0 ? x : 0.35 + 0.65 * (x - gear);
    const f = e.base * (1 + rpm * 1.25 + gear * 0.12);
    const t = this.ctx.currentTime;
    e.o1.frequency.setTargetAtTime(f, t, 0.06);
    e.o2.frequency.setTargetAtTime(f / 2, t, 0.06);
    e.lp.frequency.setTargetAtTime(260 + 700 * Math.abs(throttle) + 300 * r, t, 0.08);
    e.g.gain.setTargetAtTime(0.022 + 0.022 * Math.abs(throttle) + 0.01 * r, t, 0.1);
  }

  engineStop() {
    const e = this.engine;
    if (!e) return;
    this.engine = null;
    const t = this.ctx.currentTime;
    e.g.gain.setTargetAtTime(0, t, 0.08);
    e.o1.stop(t + 0.5);
    e.o2.stop(t + 0.5);
    setTimeout(() => {
      try {
        e.g.disconnect();
      } catch {
        /* already gone */
      }
    }, 700);
  }

  /** Tyre squeal: filtered noise, level 0..1 (0 = silent). */
  skid(level) {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.squeal) {
      if (level < 0.02) return;
      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 7;
      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.value = 1700;
      bp2.Q.value = 9;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(bp);
      src.connect(bp2);
      bp.connect(g);
      bp2.connect(g);
      g.connect(this.master);
      src.start();
      this.squeal = { src, bp, bp2, g };
    }
    const s = this.squeal;
    const t = ctx.currentTime;
    s.g.gain.setTargetAtTime(clamp(level, 0, 1) * 0.07, t, level > 0.02 ? 0.05 : 0.12);
    s.bp.frequency.setTargetAtTime(950 + level * 350, t, 0.1);
  }

  dispose() {
    this.engineStop();
    if (this.squeal) {
      this.squeal.src.stop();
      this.squeal = null;
    }
    document.removeEventListener('visibilitychange', this._onVis);
    this.ctx?.close();
    this.ctx = null;
  }
}

// ---------------------------------------------------------------- effects

/** Skid marks: one ring buffer of quads, written as continuous ribbons per wheel track. */
class Skids {
  constructor(parent, max) {
    this.max = max;
    this.i = 0;
    this.tracks = new Map();
    const g = new BufferGeometry();
    this.pos = new BufferAttribute(new Float32Array(max * 12), 3);
    this.born = new BufferAttribute(new Float32Array(max * 4).fill(-1e6), 1);
    this.amt = new BufferAttribute(new Float32Array(max * 4), 1);
    const uv = new Float32Array(max * 8);
    const idx = new Uint32Array(max * 6);
    for (let q = 0; q < max; q++) {
      uv.set([0, 0, 1, 0, 0, 1, 1, 1], q * 8);
      const b = q * 4;
      idx.set([b, b + 2, b + 1, b + 1, b + 2, b + 3], q * 6);
    }
    for (const a of [this.pos, this.born, this.amt]) a.setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setAttribute('aT', this.born);
    g.setAttribute('aI', this.amt);
    g.setIndex(new BufferAttribute(idx, 1));
    this.mat = skidMaterial();
    this.mesh = new InstancedMesh(g, this.mat, 1); // plain mesh would do; instanced keeps it out of raycasts cheaply
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.setMatrixAt(0, new Matrix4());
    this.mesh.name = 'skid-marks';
    parent.add(this.mesh);
    this.dirty = false;
  }

  /** Extend the track `key` to (x, y, z); (lx, lz) = unit vector across the track; w = width; k = darkness 0..1. */
  mark(key, x, y, z, lx, lz, w, k, time) {
    let t = this.tracks.get(key);
    if (!t) this.tracks.set(key, (t = { x, y, z, lx, lz, w, k, live: false }));
    if (!t.live) {
      Object.assign(t, { x, y, z, lx, lz, w, k, live: true });
      return;
    }
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < 0.32) return;
    if (d > 4) {
      Object.assign(t, { x, y, z, lx, lz, w, k });
      return;
    }
    const q = this.i;
    this.i = (this.i + 1) % this.max;
    const p = this.pos.array;
    const o = q * 12;
    const a = t.w / 2;
    const b = w / 2;
    p[o] = t.x - t.lx * a;
    p[o + 1] = t.y;
    p[o + 2] = t.z - t.lz * a;
    p[o + 3] = t.x + t.lx * a;
    p[o + 4] = t.y;
    p[o + 5] = t.z + t.lz * a;
    p[o + 6] = x - lx * b;
    p[o + 7] = y;
    p[o + 8] = z - lz * b;
    p[o + 9] = x + lx * b;
    p[o + 10] = y;
    p[o + 11] = z + lz * b;
    this.born.array.fill(time, q * 4, q * 4 + 4);
    this.amt.array[q * 4] = this.amt.array[q * 4 + 1] = t.k;
    this.amt.array[q * 4 + 2] = this.amt.array[q * 4 + 3] = k;
    Object.assign(t, { x, y, z, lx, lz, w, k });
    this.dirty = true;
  }

  lift(key) {
    const t = this.tracks.get(key);
    if (t) t.live = false;
  }

  update(time) {
    this.mat.uniforms.uTime.value = time;
    if (!this.dirty) return;
    this.dirty = false;
    this.pos.needsUpdate = true;
    this.born.needsUpdate = true;
    this.amt.needsUpdate = true;
  }
}

/** Soft particles (smoke, dust, exhaust, spray) or sparks: CPU-simulated, one instanced draw. */
class Puffs {
  constructor(parent, max, additive) {
    this.max = max;
    this.list = [];
    this.free = [];
    const geo = new PlaneGeometry(1, 1);
    this.iP = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.iC = new InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.iP.setUsage(DynamicDrawUsage);
    this.iC.setUsage(DynamicDrawUsage);
    geo.setAttribute('iP', this.iP);
    geo.setAttribute('iC', this.iC);
    this.mat = puffMaterial(additive);
    this.mesh = new InstancedMesh(geo, this.mat, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = additive ? 6 : 5;
    parent.add(this.mesh);
  }

  /** o: { size0, size1, life, alpha, color (Color), drag, grav, rise, stretch } */
  emit(x, y, z, vx, vy, vz, o) {
    if (this.list.length >= this.max) return;
    const p = this.free.pop() || {};
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.life = o.life * (0.8 + Math.random() * 0.4);
    p.s0 = o.size0;
    p.s1 = o.size1;
    p.a = o.alpha;
    p.r = o.color.r;
    p.g = o.color.g;
    p.b = o.color.b;
    p.drag = o.drag ?? 1.5;
    p.grav = o.grav ?? 0;
    p.rise = o.rise ?? 0;
    p.stretch = o.stretch ?? 0;
    p.spin = Math.random() * 6.28;
    p.spinV = (Math.random() - 0.5) * 1.5;
    this.list.push(p);
  }

  update(dt) {
    const L = this.list;
    let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.free.push(p);
        continue;
      }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vz *= k;
      p.vy = p.vy * k - p.grav * dt + p.rise * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.spin += p.spinV * dt;
      const t = p.age / p.life;
      const s = p.s0 + (p.s1 - p.s0) * (1 - (1 - t) * (1 - t));
      _m.makeScale(s, s, s).setPosition(p.x, p.y, p.z);
      this.mesh.setMatrixAt(n, _m);
      const fade = Math.min(1, t * 8) * (1 - t) * (1 - t);
      this.iP.setXYZW(n, p.a * fade, p.spin, p.stretch ? Math.min(3, Math.hypot(p.vx, p.vy, p.vz) * p.stretch) : 0, 0);
      this.iC.setXYZ(n, p.r, p.g, p.b);
      L[n++] = p;
    }
    L.length = n;
    this.mesh.count = n;
    if (n) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.iP.needsUpdate = true;
      this.iC.needsUpdate = true;
    }
  }
}

const FX = {
  smoke: { size0: 0.7, size1: 3.2, life: 1.5, alpha: 0.32, color: new Color('#e9e7e2'), drag: 1.6, rise: 0.9 },
  dust: { size0: 0.8, size1: 3.0, life: 1.2, alpha: 0.36, color: new Color('#b89d76'), drag: 2.0, rise: 0.5 },
  snow: { size0: 0.6, size1: 2.4, life: 1.0, alpha: 0.5, color: new Color('#f4f7fb'), drag: 2.2, rise: 0.2 },
  spray: { size0: 0.4, size1: 1.6, life: 0.7, alpha: 0.42, color: new Color('#e6f2fa'), drag: 1.0, grav: 9 },
  exhaust: { size0: 0.22, size1: 0.9, life: 0.7, alpha: 0.2, color: new Color('#7d8088'), drag: 2.5, rise: 0.6 },
  boost: { size0: 0.3, size1: 1.2, life: 0.35, alpha: 0.5, color: new Color('#b6c4d4'), drag: 3, rise: 0.2 },
  ember: { size0: 0.12, size1: 0.05, life: 0.6, alpha: 1, color: new Color(1.8, 0.4, 6), drag: 1.5, rise: 2 },
  spark: { size0: 0.16, size1: 0.06, life: 0.38, alpha: 1, color: new Color(3.2, 1.6, 0.45), drag: 0.6, grav: 12, stretch: 0.06 },
};

// ---------------------------------------------------------------- vehicles

export class Vehicles {
  constructor(scene, { parking = [], streets = [], heightAt = () => 0, colliders = null, small = false } = {}) {
    this.scene = scene;
    this.streets = streets;
    this.heightAt = heightAt;
    this.colliders = colliders;
    this.small = small;
    this.cars = [];
    this.driven = null;
    this.secret = null;
    this.night = 0;
    this.audio = new CarAudio();
    this.rand = rng(20261204);
    this._events = [];
    this._crashCool = 0;
    this._player = null;
    this._input = { throttle: 0, steer: 0, brake: false, boost: false };
    this.time = 0;
    this.engineSound = false; // the game plays its own engine; set true for the built-in hum
    this._castShadows = true;
    this._exhaustT = 0;
    this._lastThrottle = 0;

    this.group = new Group();
    this.group.name = 'vehicles';
    scene.add(this.group);
    this.anchors = new Group(); // one empty Object3D per car (car.group), so callers can follow a car
    this.group.add(this.anchors);

    this.types = {};
    for (const kind of KINDS) {
      const def = buildCarType(kind);
      def.phys = physOf(def);
      this.types[kind] = { def, cars: [] };
    }

    this._streetInfo();
    this._junctions();
    this._spawn(parking);
    this._buildMeshes();
    for (const car of this.cars) this._write(car);
    this._flush();

    // the open-source car models (public/assets/cars) stream in after start-up and replace the built-in bodies
    this.modelsLoaded = false;
    this.modelsReady =
      typeof window === 'undefined'
        ? Promise.resolve(false)
        : loadCarModels()
            .then((m) => this._applyModels(m))
            .catch((e) => {
              console.warn('vehicles: car models unavailable, keeping the built-in cars', e);
              return false;
            });
  }

  /** Cars cast real shadows (needs the shadow map refreshed every frame while cars move, or shadows go stale). */
  get castShadows() {
    return this._castShadows;
  }

  set castShadows(on) {
    this._castShadows = !!on;
    for (const kind of KINDS) if (this.types[kind].mesh) this.types[kind].mesh.castShadow = this._castShadows;
    if (this.wheels) this.wheels.castShadow = this._castShadows;
  }

  /** Swap every type's body, wheel and dimensions for the loaded models; the physics, AI and API carry on. */
  _applyModels({ types, wheel }) {
    if (this._disposed) return false;
    for (const kind of KINDS) {
      const T = this.types[kind];
      const nd = types[kind];
      if (!nd || !nd.geometry) continue;
      const def = T.def;
      const old = def.geometry;
      Object.assign(def, nd);
      def.phys = physOf(def);
      if (T.mesh) {
        def.geometry.setAttribute('iPaint', T.paint);
        def.geometry.setAttribute('iLight', T.light);
        T.mesh.geometry = def.geometry;
      }
      old.dispose();
    }
    if (wheel && this.wheels) {
      const g = this.wheels.geometry;
      wheel.setAttribute('iPaint', g.attributes.iPaint);
      wheel.setAttribute('iLight', g.attributes.iLight);
      this.wheels.geometry = wheel;
      g.dispose();
    }
    for (const car of this.cars) {
      car.hl = car.def.hl;
      car.hw = car.def.hw;
      if (car.state === 'parked') this._settle(car);
      this._write(car);
    }
    this._flush();
    this.modelsLoaded = true;
    return true;
  }

  // ---------------------------------------------------------------- setup

  _streetInfo() {
    this.ring = this.streets.find((s) => s.kind === 'ring') || null;
    this.timeline = this.streets.find((s) => s.kind === 'timeline') || null;
    for (const st of this.streets) {
      st._lane = laneOffset(st.width); // where traffic drives, right of the centreline
      st._j = [];
    }
  }

  /** Junctions: wherever an open street's end touches another street's centreline. */
  _junctions() {
    for (const st of this.streets) {
      if (st.closed) continue;
      for (const end of [0, st.path.length]) {
        const p = st.path.pointAt(end, new Vector3());
        for (const o of this.streets) {
          if (o === st) continue;
          const pr = o.path.project(p.x, p.z);
          if (pr.dist > 1.2) continue;
          const arriveDir = end === 0 ? -1 : 1;
          // arriving at st's end: must turn onto o (either way)
          st._j.push({
            s: end,
            dir: arriveDir,
            must: true,
            lead: o.width / 2 + 0.4,
            options: [1, -1].map((d) => ({ st: o, s: pr.s + d * (st.width / 2 + 1.6), dir: d })),
          });
          // driving along o past st's end: may turn into st
          o._j.push({
            s: pr.s,
            dir: 0, // either travel direction
            must: false,
            lead: st.width / 2 + 0.4,
            options: [{ st, s: end === 0 ? o.width / 2 + 1.6 : st.path.length - (o.width / 2 + 1.6), dir: end === 0 ? 1 : -1 }],
          });
        }
      }
    }
  }

  /** Drivable arc-length range of a street (the main road stops short of the graduation gate). */
  _range(st) {
    if (st.closed) return [-Infinity, Infinity];
    if (st.kind === 'timeline') return [7, st.path.length - 8];
    return [0, st.path.length];
  }

  _validOption(o, depth = 0) {
    if (o.st.closed) return true;
    const [a, b] = this._range(o.st);
    if (!(o.s > a + 2 && o.s < b - 2)) return false;
    // don't turn into a street that only dead-ends (e.g. a connector meeting the unbuilt part of the timeline)
    if (o.st.kind === 'street' && depth < 2) {
      const far = o.st._j.find((j) => j.must && j.dir === o.dir);
      if (far && !far.options.some((x) => this._validOption(x, depth + 1))) return false;
    }
    return true;
  }

  _nearestStreet(x, z) {
    let best = null;
    for (const st of this.streets) {
      const p = st.path.project(x, z);
      if (!best || p.dist - st.width / 2 < best.edge) best = { st, s: p.s, dist: p.dist, edge: p.dist - st.width / 2 };
    }
    return best;
  }

  _onStreet(x, z) {
    const n = this._nearestStreet(x, z);
    return !!n && n.edge < 0.4;
  }

  /**
   * Height of the drivable surface at (x, z): asphalt, kerbs and sidewalks, bridge decks, grass
   * (terrain.surfaceAt, bilinear between its 0.5 m samples so slopes are smooth and kerbs become
   * short ramps). Frozen water is solid. Off the island there is nothing (-50).
   */
  _ground(x, z) {
    if (x < -HW || x > HW || z < -HD || z > HD) return -50;
    const fx = (x + HW) / 0.5;
    const fz = (z + HD) / 0.5;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const x0 = -HW + i * 0.5;
    const z0 = -HD + j * 0.5;
    const a = surfaceAt(x0, z0);
    const b = surfaceAt(x0 + 0.5, z0);
    const c = surfaceAt(x0, z0 + 0.5);
    const d = surfaceAt(x0 + 0.5, z0 + 0.5);
    let h = (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
    if (U.uFreeze.value > 0.5 && h < WATER_Y) h = WATER_Y + 0.02;
    return h;
  }

  /** Static pose for a car standing still: body height, pitch and roll from the ground under its wheels. */
  _settle(car) {
    const ph = car.def.phys;
    const sh = Math.sin(car.heading);
    const ch = Math.cos(car.heading);
    const g = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const wx = i % 2 ? -ph.tx : ph.tx;
      const wz = i < 2 ? ph.av : -ph.bv;
      g[i] = this._ground(car.x + sh * wz + ch * wx, car.z + ch * wz - sh * wx);
    }
    car.y = (g[0] + g[1] + g[2] + g[3]) / 4;
    car.pitch = clamp((g[2] + g[3] - g[0] - g[1]) / (2 * ph.wbv), -0.3, 0.3);
    car.roll = clamp((g[0] + g[2] - g[1] - g[3]) / (4 * ph.tx), -0.3, 0.3);
    car.vy = car.pitchV = car.rollV = 0;
    for (let i = 0; i < 4; i++) {
      car.cmp[i] = X_EQ;
      car.wy[i] = 0;
    }
  }

  _pick(mix) {
    let r = this.rand();
    for (const [k, w] of mix) {
      if ((r -= w) <= 0) return k;
    }
    return mix[0][0];
  }

  _newCar(kind, role) {
    const T = this.types[kind];
    const def = T.def;
    const paints = PAINTS[kind];
    const group = new Object3D();
    group.rotation.order = 'YXZ';
    group.matrixAutoUpdate = false;
    this.anchors.add(group);
    const car = {
      id: this.cars.length,
      kind,
      role,
      state: 'parked',
      group,
      def,
      spec: SPECS[kind],
      paint: new Color(paints[Math.floor(this.rand() * paints.length)]),
      x: 0,
      z: 0,
      y: 0,
      heading: 0,
      speed: 0,
      kmh: 0,
      vx: 0,
      vz: 0,
      vy: 0,
      yawV: 0,
      steer: 0,
      steerSm: 0,
      spin: 0,
      pitch: 0,
      roll: 0,
      pitchV: 0,
      rollV: 0,
      tumble: 0,
      braking: false,
      boost: 1,
      boosting: false,
      cmp: [X_EQ, X_EQ, X_EQ, X_EQ], // spring compression per wheel
      wy: [0, 0, 0, 0], // wheel travel (visual)
      load: [0, 0, 0, 0],
      slip: [0, 0, 0, 0], // sliding speed per wheel (m/s), for marks / smoke / squeal
      rearGrip: 1,
      hitT: 0,
      drift: 0,
      air: false,
      airT: 0,
      onRoad: true,
      surf: 'road',
      rev: 0,
      spinR: 0,
      g4: [0, 0, 0, 0],
      uyF: 0,
      uyR: 0,
      satF: 0,
      satR: 0,
      lockAll: false,
      spinning: false,
      fxAcc: 0,
      grip: 1,
      hl: def.hl,
      hw: def.hw,
      home: null,
      ai: null,
      restT: 0,
      goneT: 0,
      blockedT: 0,
      honkT: 0,
      slot: T.cars.length,
      wheel0: 0,
    };
    T.cars.push(car);
    this.cars.push(car);
    return car;
  }

  _place(car, x, z, heading) {
    car.x = x;
    car.z = z;
    car.heading = heading;
    car.vx = car.vz = car.vy = car.speed = car.yawV = 0;
    car.pitch = car.roll = car.pitchV = car.rollV = car.tumble = 0;
    car.rearGrip = 1;
    car.drift = 0;
    car.air = false;
    car.airT = 0;
    this._settle(car);
  }

  /** Is a car-sized footprint at (x, z, heading) clear of static obstacles and other cars? */
  _clear(x, z, heading, def, pad = 0.3, skip = null) {
    const sh = Math.sin(heading);
    const ch = Math.cos(heading);
    if (this.colliders) {
      for (const c of def.circles) {
        const cx = x + sh * c.o;
        const cz = z + ch * c.o;
        this.colliders.resolve(cx, cz, c.r + pad, _res);
        if (_res.hit && Math.hypot(_res.x - cx, _res.z - cz) > 0.02) return false;
      }
    }
    for (const o of this.cars) {
      if (o === skip || o.state === 'gone') continue;
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < o.hl + def.hl + pad) {
        // finer: any circle pair overlapping
        if (this._overlap(o, x, z, heading, def, pad)) return false;
      }
    }
    return true;
  }

  _overlap(o, x, z, heading, def, pad) {
    const sa = Math.sin(heading);
    const ca = Math.cos(heading);
    const sb = Math.sin(o.heading);
    const cb = Math.cos(o.heading);
    for (const a of def.circles) {
      const ax = x + sa * a.o;
      const az = z + ca * a.o;
      for (const b of o.def.circles) {
        const bx = o.x + sb * b.o;
        const bz = o.z + cb * b.o;
        if (Math.hypot(ax - bx, az - bz) < a.r + b.r + pad) return true;
      }
    }
    return false;
  }

  _dry(x, z, def, heading) {
    const sh = Math.sin(heading);
    const ch = Math.cos(heading);
    for (const o of [-def.hl, 0, def.hl]) {
      const px = x + sh * o;
      const pz = z + ch * o;
      if (Math.abs(px) > HW - 2 || Math.abs(pz) > HD - 2) return false;
      if (this.heightAt(px, pz) < -0.15 && !this._onStreet(px, pz)) return false;
    }
    return true;
  }

  /** Curbside fallback spots generated from the streets (used when city.js gives none). */
  _fallbackParking() {
    const spots = [];
    const p = new Vector3();
    const t = new Vector3();
    for (const st of this.streets) {
      const [a, b] = this._range(st);
      const s0 = st.closed ? 0 : Math.max(a, 0) + 8;
      const s1 = st.closed ? st.path.length : Math.min(b, st.path.length) - 8;
      for (let s = s0; s < s1; s += 9 + this.rand() * 9) {
        // keep clear of junctions
        if (st._j.some((j) => Math.abs(j.s - s) < 12)) continue;
        st.path.pointAt(s, p);
        st.path.tangentAt(s, t);
        for (const side of [1, -1]) {
          if (this.rand() < 0.45) continue;
          // right of the tangent is (−t.z, t.x)
          const off = st.width / 2 + 1.5;
          const x = p.x - t.z * off * side;
          const z = p.z + t.x * off * side;
          const heading = Math.atan2(t.x * side, t.z * side); // parked facing the traffic on that side
          spots.push({ x, z, ry: heading });
        }
      }
    }
    return spots;
  }

  _spawn(parking) {
    const small = this.small;
    const nParked = small ? 10 : 36;
    const nTraffic = small ? 10 : 34;
    const nBus = small ? 1 : 3;

    // ---- the secret car first, so nothing else takes its corner
    this._spawnSecret();

    // ---- parked
    let spots = (parking || []).filter((s) => s && Number.isFinite(s.x) && Number.isFinite(s.z));
    const fromCity = spots.length > 0;
    if (!fromCity) spots = this._fallbackParking();
    // deterministic shuffle
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    let parked = 0;
    for (let sp of spots) {
      if (parked >= nParked) break;
      const kind = this._pick(PARKED_MIX);
      const def = this.types[kind].def;
      const ry = sp.ry ?? 0;
      // a spot out on the carriageway would block a traffic lane: move it to the kerb on the same side
      const ns = this._nearestStreet(sp.x, sp.z);
      if (ns && ns.dist < ns.st.width / 2 + 1.2) {
        ns.st.path.pointAt(ns.s, _p);
        ns.st.path.tangentAt(ns.s, _t);
        const side = (sp.x - _p.x) * -_t.z + (sp.z - _p.z) * _t.x >= 0 ? 1 : -1; // + = right of the tangent
        const off = ns.st.width / 2 + 1.5;
        sp = { x: _p.x - _t.z * off * side, z: _p.z + _t.x * off * side, ry };
      }
      if (!this._dry(sp.x, sp.z, def, ry)) continue;
      if (!fromCity && this._nearestStreet(sp.x, sp.z).edge < 0.6) continue; // crossing another road
      if (!this._clear(sp.x, sp.z, ry, def, fromCity ? 0.05 : 0.35)) continue;
      const car = this._newCar(kind, 'parked');
      this._place(car, sp.x, sp.z, ry);
      car.home = { x: sp.x, z: sp.z, ry };
      parked++;
    }

    // ---- traffic
    const kinds = [];
    for (let i = 0; i < nBus; i++) kinds.push('bus');
    while (kinds.length < nTraffic) kinds.push(this._pick(TRAFFIC_MIX));
    for (const kind of kinds) {
      const car = this._newCar(kind, 'traffic');
      if (!this._toTraffic(car, null, kind === 'bus' ? this.ring : null)) {
        // no room: drop it again
        this.cars.pop();
        this.types[kind].cars.pop();
        this.anchors.remove(car.group);
      }
    }
  }

  _spawnSecret() {
    // Tucked into an island corner outside the ring, round the back where the overview camera doesn't look.
    const def = this.types.sports.def;
    const cands = [
      [-87, -62],
      [-84, -64],
      [87, -62],
      [84, -64],
      [-88, -58],
      [88, -58],
      [-86, 62],
      [86, 62],
    ];
    for (const [px, pz] of cands) {
      const cx = px * SPREAD;
      const cz = pz * SPREAD;
      for (let k = 0; k < 6; k++) {
        const x = cx + (k % 3) * Math.sign(cx) * -1.5;
        const z = cz + Math.floor(k / 3) * Math.sign(cz) * -1.5;
        const heading = Math.atan2(-x, -z) + (cx < 0 ? 0.6 : -0.6); // nose roughly towards the middle
        if (!this._dry(x, z, def, heading)) continue;
        if (this._nearestStreet(x, z).edge < 2) continue;
        if (!this._clear(x, z, heading, def, 0.6)) continue;
        const car = this._newCar('sports', 'secret');
        car.secret = true;
        this._place(car, x, z, heading);
        car.home = { x, z, ry: heading };
        this.secret = car;
        return car;
      }
    }
    // no clear corner: park it at the end of a connector instead
    const car = this._newCar('sports', 'secret');
    car.secret = true;
    const x = -90 * SPREAD;
    const z = -40 * SPREAD;
    this._place(car, x, z, Math.PI / 2);
    car.home = { x, z, ry: Math.PI / 2 };
    this.secret = car;
    return car;
  }

  /** Put a car into traffic at a free spot (far from `avoid` if given). */
  _toTraffic(car, avoid, onlyStreet = null) {
    const streets = this.streets.filter((st) => {
      const [a, b] = this._range(st);
      return b - a > 30;
    });
    const total = streets.reduce((n, st) => n + Math.min(st.path.length, this._range(st)[1] - Math.max(0, this._range(st)[0])), 0);
    for (let tries = 0; tries < 60; tries++) {
      let st = onlyStreet;
      if (!st) {
        let r = this.rand() * total;
        for (const s of streets) {
          const [a, b] = this._range(s);
          r -= Math.min(s.path.length, b - Math.max(0, a));
          if (r <= 0) {
            st = s;
            break;
          }
        }
        st = st || streets[0];
      }
      const [a, b] = this._range(st);
      const lo = st.closed ? 0 : Math.max(0, a) + 10;
      const hi = st.closed ? st.path.length : Math.min(st.path.length, b) - 10;
      if (hi <= lo) continue;
      const s = lo + this.rand() * (hi - lo);
      if (st._j.some((j) => Math.abs(j.s - s) < 10)) continue;
      const dir = this.rand() < 0.5 ? 1 : -1;
      st.path.pointAt(s, _p);
      st.path.tangentAt(s, _t).multiplyScalar(dir);
      const x = _p.x - _t.z * st._lane;
      const z = _p.z + _t.x * st._lane;
      if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < 45) continue;
      let near = false;
      const heading = Math.atan2(_t.x, _t.z);
      for (const o of this.cars) {
        if (o === car || o.state === 'gone') continue;
        const d = Math.hypot(o.x - x, o.z - z);
        // keep moving cars well spaced; anything else just must not overlap
        if ((o.state === 'traffic' || o.state === 'driven') && d < 10 + o.hl + car.hl) near = true;
        else if (d < o.hl + car.hl + 1 && this._overlap(o, x, z, heading, car.def, 0.6)) near = true;
        if (near) break;
      }
      if (near) continue;
      this._place(car, x, z, Math.atan2(_t.x, _t.z));
      car.state = 'traffic';
      car.ai = {
        st,
        s,
        dir,
        mode: 'lane',
        link: null,
        pending: null,
        lastJ: null,
        offset: 0,
        cruise: car.spec.cruise * (0.88 + this.rand() * 0.22),
        ghost: 0,
        stuck: 0,
        holdT: 0,
      };
      car.speed = car.ai.cruise * 0.6;
      return true;
    }
    return false;
  }

  _buildMeshes() {
    const mat = carMaterial();
    this.material = mat;
    for (const kind of KINDS) {
      const T = this.types[kind];
      const n = T.cars.length;
      if (!n) continue;
      const geo = T.def.geometry;
      const paint = new InstancedBufferAttribute(new Float32Array(n * 4), 4);
      const light = new InstancedBufferAttribute(new Float32Array(n * 4), 4);
      paint.setUsage(DynamicDrawUsage);
      light.setUsage(DynamicDrawUsage);
      geo.setAttribute('iPaint', paint);
      geo.setAttribute('iLight', light);
      for (const car of T.cars) paint.setXYZW(car.slot, car.paint.r, car.paint.g, car.paint.b, 0);
      const mesh = new InstancedMesh(geo, mat, n);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.castShadow = this._castShadows;
      mesh.name = `cars-${kind}`;
      this.group.add(mesh);
      T.mesh = mesh;
      T.light = light;
      T.paint = paint;
    }

    // wheels: one instanced mesh for every wheel of every car (iPaint = rim colour)
    let nw = 0;
    for (const car of this.cars) {
      car.wheel0 = nw;
      nw += car.def.wheels.length;
    }
    const wgeo = wheelGeometry();
    const rim = new InstancedBufferAttribute(new Float32Array(nw * 4), 4);
    for (const car of this.cars) {
      _c.set(car.def.rim);
      for (let i = 0; i < car.def.wheels.length; i++) rim.setXYZW(car.wheel0 + i, _c.r, _c.g, _c.b, 0);
    }
    wgeo.setAttribute('iPaint', rim);
    wgeo.setAttribute('iLight', new InstancedBufferAttribute(new Float32Array(nw * 4), 4));
    this.wheels = new InstancedMesh(wgeo, mat, nw);
    this.wheels.instanceMatrix.setUsage(DynamicDrawUsage);
    this.wheels.frustumCulled = false;
    this.wheels.receiveShadow = true;
    this.wheels.castShadow = this._castShadows;
    this.wheels.name = 'car-wheels';
    this.group.add(this.wheels);

    // blob shadows (the sun's shadow map is static, so moving cars get a soft contact shadow instead)
    const flat = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shadows = new InstancedMesh(
      flat,
      new MeshBasicMaterial({
        map: blobTexture(),
        color: '#1b2330',
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
      this.cars.length,
    );
    this.shadows.instanceMatrix.setUsage(DynamicDrawUsage);
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 2;
    this.group.add(this.shadows);

    // headlight pools on the road at night
    const poolGeo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    const poolMat = new MeshBasicMaterial({
      map: poolTexture(),
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
      toneMapped: false,
    });
    this.pools = new InstancedMesh(poolGeo, poolMat, this.cars.length);
    this.pools.instanceMatrix.setUsage(DynamicDrawUsage);
    this.pools.frustumCulled = false;
    this.pools.renderOrder = 3;
    this.pools.setColorAt(0, _c.set(0, 0, 0));
    this.group.add(this.pools);

    const glowMat = poolMat.clone();
    glowMat.map = glowTexture(this.types.sports.def.wid, this.types.sports.def.len);
    this.glow = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glowMat, 1);
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 3;
    this.glow.setColorAt(0, _c.set(0, 0, 0));
    this.group.add(this.glow);

    // splash droplets
    this.drops = [];
    this.dropMesh = new InstancedMesh(
      new IcosahedronGeometry(0.22, 0),
      new MeshPhysicalMaterial({ color: '#e3f3ff', roughness: 0.1, transmission: 0, clearcoat: 1, flatShading: true, transparent: true, opacity: 0.85 }),
      64,
    );
    this.dropMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.dropMesh.frustumCulled = false;
    this.dropMesh.count = 0;
    this.group.add(this.dropMesh);

    // skid marks, smoke / dust / exhaust, sparks
    this.skids = new Skids(this.group, this.small ? 360 : 900);
    this.puffs = new Puffs(this.group, this.small ? 140 : 280, false);
    this.sparks = new Puffs(this.group, this.small ? 50 : 100, true);
    // the hidden car's boost fire: one jet per tailpipe
    this.jets = new InstancedMesh(jetGeometry(), jetMaterial(), 2);
    this.jets.instanceMatrix.setUsage(DynamicDrawUsage);
    this.jets.frustumCulled = false;
    this.jets.renderOrder = 6;
    this.jets.setMatrixAt(0, ZERO);
    this.jets.setMatrixAt(1, ZERO);
    this.group.add(this.jets);
    this._jet = 0; // 0 out .. 1 full
  }

  // ---------------------------------------------------------------- per-frame

  update(dt, time, { player = null, night = 0 } = {}) {
    dt = Math.min(Math.max(dt || 0, 0), 0.05);
    this.time += dt;
    this.night = night;
    this._player = player && Number.isFinite(player.x) ? player : null;
    this._crashCool = Math.max(0, this._crashCool - dt);
    const events = this._events;
    this._events = [];

    for (const car of this.cars) {
      switch (car.state) {
        case 'traffic':
          this._ai(car, dt);
          break;
        case 'free':
        case 'falling':
        case 'sinking': {
          if (car.state === 'free') this._surface(car);
          const n = Math.ceil(dt / STEP);
          const st = car.state;
          for (let i = 0; i < n && car.state === st; i++) this._body(car, dt / n, null, events);
          if (car.state === 'free') this._tyreFx(car, dt, null);
          break;
        }
        case 'driven':
          // drive() moves it; if nobody calls drive() it just sits
          break;
        default:
          break;
      }
      this._respawn(car, dt);
    }

    this._splashes(dt);
    for (const car of this.cars) this._write(car);
    this._headlamps();
    this._flush();
    this.puffs.mat.uniforms.uLight.value = 1 - 0.72 * night;
    this.puffs.update(dt);
    this.sparks.update(dt);
    const jet = this.secret?.boosting && this.secret.state === 'driven' ? 1 : 0;
    this._jet += (jet - this._jet) * damp(jet ? 16 : 9, dt);
    this.jets.material.uniforms.uTime.value = time;
    this.skids.update(this.time);

    if (this.driven && this.engineSound) {
      const c = this.driven;
      this.audio.engineUpdate(c.speed / c.spec.vmax, this._input.throttle);
    }
    return events;
  }

  /** Player input for the driven car. Call once per frame (after update) with the frame's dt. */
  drive(input, dt) {
    const car = this.driven;
    if (!car || !input) return;
    dt = Math.min(Math.max(dt || 0, 0), 0.05);
    const inp = this._input;
    inp.throttle = clamp(+input.throttle || 0, -1, 1);
    inp.steer = clamp(+input.steer || 0, -1, 1);
    inp.brake = !!input.brake;
    inp.boost = !!input.boost;
    if (car.state === 'driven') {
      this._surface(car);
      const n = Math.max(1, Math.ceil(dt / STEP));
      for (let i = 0; i < n && car.state === 'driven'; i++) this._body(car, dt / n, inp, this._events);
      this._tyreFx(car, dt, inp);
      this._exhaust(car, dt, inp);
    } else this.audio.skid(0); // falling / sinking cars are moved by update()
    this._write(car);
    this._headlamps();
    this._flush();
    if (this.engineSound) this.audio.engineUpdate(car.speed / car.spec.vmax, inp.throttle);
  }

  /** What the car is driving on (once per frame): road / grass / snow, and its grip. */
  _surface(car) {
    car.onRoad = this._onStreet(car.x, car.z);
    const snow = U.uSnow.value;
    const ice = U.uFreeze.value > 0.5 && this.heightAt(car.x, car.z) < WATER_Y && !car.onRoad;
    car.surf = ice ? 'ice' : car.onRoad ? (snow > 0.45 ? 'snowroad' : 'road') : snow > 0.45 ? 'snow' : 'grass';
    car.grip = { road: 1, snowroad: 0.8, grass: 0.82, snow: 0.66, ice: 0.32 }[car.surf];
  }

  // ---------------------------------------------------------------- traffic AI

  _lanePose(car, out) {
    const ai = car.ai;
    const st = ai.st;
    st.path.pointAt(ai.s, _p);
    st.path.tangentAt(ai.s, _t).multiplyScalar(ai.dir);
    const off = st._lane + ai.offset;
    out.x = _p.x - _t.z * off;
    out.z = _p.z + _t.x * off;
    out.h = Math.atan2(_t.x, _t.z);
    return out;
  }

  _ai(car, dt) {
    const ai = car.ai;
    const st = ai.st;
    let vt = ai.cruise;

    if (ai.mode === 'lane') {
      // corners: look ahead and slow for the bend
      const L = st.path.length;
      const ahead = clamp(car.speed * 1.4 + 6, 6, 22);
      const s2 = st.closed ? ai.s + ai.dir * ahead : clamp(ai.s + ai.dir * ahead, 0, L);
      st.path.tangentAt(ai.s, _t);
      st.path.tangentAt(s2, _v);
      const turn = Math.acos(clamp(_t.dot(_v), -1, 1));
      if (turn > 0.05) vt = Math.min(vt, Math.sqrt(3.2 / (turn / ahead)));
      vt = Math.min(vt, this._plan(car, dt));
    } else {
      vt = Math.min(vt, ai.link.vmax);
    }

    // keep distance: cars, the player
    const gap = this._gapAhead(car);
    if (gap.d < Infinity) {
      const safe = gap.d - 1.4;
      vt = Math.min(vt, safe <= 0 ? 0 : Math.sqrt(2 * 5 * safe) * 0.9);
    }
    // stuck behind something that isn't moving: steer around it (lane mode only)
    ai.avoidCool = Math.max(0, (ai.avoidCool || 0) - dt);
    if (ai.avoid && gap.headOn) {
      // swung out round an obstacle and met oncoming traffic: back into the lane, try again later
      ai.avoid = null;
      ai.avoidCool = 3;
    }
    if (gap.static && ai.mode === 'lane' && car.speed < 1 && ai.avoidCool <= 0) {
      ai.stuck += dt;
      if (ai.stuck > 1.2 && gap.car) {
        const need = gap.lat - (car.hw + gap.ext + 0.5); // shift left by this much (lat > 0: obstacle to the right)
        const target = clamp(ai.offset + Math.min(0, need), -st._lane * 2 - 0.4, 0);
        ai.avoid = { car: gap.car, offset: target };
      }
    } else ai.stuck = 0;
    if (ai.avoid) {
      const o = ai.avoid.car;
      const dx = o.x - car.x;
      const dz = o.z - car.z;
      const along = dx * Math.sin(car.heading) + dz * Math.cos(car.heading);
      if (along < -(car.hl + o.hl + 1) || ai.mode !== 'lane' || o.state === 'gone') ai.avoid = null;
    }
    const offTarget = ai.avoid ? ai.avoid.offset : 0;
    ai.offset += clamp(offTarget - ai.offset, -1.6 * dt, 1.6 * dt);

    // deadlock breaker
    const queued = gap.car && gap.car.state === 'traffic' && gap.car.ai.holdT > 0; // it has its own timeout
    if (car.speed < 0.15 && gap.d < 3 && !gap.player && !queued) {
      ai.wait = (ai.wait || 0) + dt;
      if (ai.wait > 8) {
        ai.ghost = 2.5;
        ai.wait = 0;
      }
    } else ai.wait = 0;
    ai.ghost = Math.max(0, ai.ghost - dt);

    // honk at a player who stands in the way
    car.honkT = Math.max(0, car.honkT - dt);
    if (gap.player && car.speed < 0.5) {
      car.blockedT += dt;
      if (car.blockedT > 2.2 && car.honkT <= 0 && this.audio.ready) {
        const p = this._playerPos();
        const d = p ? Math.hypot(p.x - car.x, p.z - car.z) : 99;
        this.audio.horn(car.kind, clamp(1 - d / 40, 0, 1) * 0.6);
        car.honkT = 4 + this.rand() * 3;
      }
    } else car.blockedT = 0;

    // speed
    const prev = car.speed;
    if (vt > car.speed) car.speed = Math.min(vt, car.speed + 3.2 * dt);
    else car.speed = Math.max(vt, car.speed - 9 * dt);
    const acc = (car.speed - prev) / Math.max(dt, 1e-4);
    car.braking = acc < -0.8 || (car.speed < 0.3 && vt < 0.3);

    // advance
    const step = car.speed * dt;
    const prevH = car.heading;
    const pose = this._pose || (this._pose = { x: 0, z: 0, h: 0 });
    if (ai.mode === 'lane') {
      ai.s += ai.dir * step;
      if (st.closed) ai.s = ((ai.s % st.path.length) + st.path.length) % st.path.length;
      else ai.s = clamp(ai.s, 0, st.path.length);
      this._lanePose(car, pose);
    } else {
      const lk = ai.link;
      lk.u += step;
      if (lk.u >= lk.len) {
        ai.mode = 'lane';
        ai.st = lk.next.st;
        ai.s = lk.next.s;
        ai.dir = lk.next.dir;
        ai.link = null;
        ai.offset = 0;
        ai.lastJ = null;
        this._lanePose(car, pose);
      } else {
        let i = 1;
        while (i < lk.cum.length - 1 && lk.cum[i] < lk.u) i++;
        const k = (lk.u - lk.cum[i - 1]) / (lk.cum[i] - lk.cum[i - 1] || 1);
        const ax = lk.pts[(i - 1) * 2];
        const az = lk.pts[(i - 1) * 2 + 1];
        const bx = lk.pts[i * 2];
        const bz = lk.pts[i * 2 + 1];
        pose.x = ax + (bx - ax) * k;
        pose.z = az + (bz - az) * k;
        pose.h = Math.atan2(bx - ax, bz - az);
      }
    }
    car.x = pose.x;
    car.z = pose.z;
    clampPlay(car, null, 2.4);
    car.heading = wrapAngle(prevH + wrapAngle(pose.h - prevH) * damp(12, dt));
    const sh = Math.sin(car.heading);
    const ch = Math.cos(car.heading);
    car.vx = sh * car.speed;
    car.vz = ch * car.speed;
    const yawRate = wrapAngle(car.heading - prevH) / Math.max(dt, 1e-4);
    car.steer += (clamp((yawRate * car.def.phys.wbv) / Math.max(car.speed, 1.5), -0.55, 0.55) - car.steer) * damp(8, dt);
    car.spin += (car.speed / car.def.wheels[0].r) * dt;
    {
      const ph = car.def.phys;
      const gf = this._ground(car.x + sh * ph.av, car.z + ch * ph.av);
      const gr = this._ground(car.x - sh * ph.bv, car.z - ch * ph.bv);
      car.y = (gf + gr) / 2;
      car.slope = clamp((gr - gf) / ph.wbv, -0.3, 0.3);
    }
    car.kmh = Math.abs(car.speed) * KMH;
    this._suspension(car, acc, -car.speed * yawRate, dt);
  }

  /** Junction / dead-end planning. Returns a speed limit for the approach. */
  _plan(car, dt) {
    const ai = car.ai;
    const st = ai.st;
    const L = st.path.length;
    const dist = (s) => {
      let d = (s - ai.s) * ai.dir;
      if (st.closed) d = ((d % L) + L) % L;
      return d;
    };
    const brakeTo = (d, v) => Math.sqrt(v * v + 2 * 3.2 * Math.max(0, d));

    if (!ai.pending) {
      // the next junction ahead
      for (const j of st._j) {
        if (j === ai.lastJ) continue;
        if (j.dir && j.dir !== ai.dir) continue;
        const d = dist(j.s);
        if (d < 0 || d > j.lead + car.hl + 16) continue;
        if (!st.closed && d > (ai.dir > 0 ? L - ai.s : ai.s) + 0.01) continue;
        ai.lastJ = j;
        const opts = j.options.filter((o) => this._validOption(o));
        if (j.must || (opts.length && this.rand() < 0.38)) {
          ai.pending = opts.length ? { j, opt: opts[Math.floor(this.rand() * opts.length)] } : { j, uturn: true };
        }
        break;
      }
      // dead end on an open street (the timeline beyond "now", Waterloo's end)
      if (!ai.pending && !st.closed) {
        const [a, b] = this._range(st);
        const end = ai.dir > 0 ? b : a;
        const d = (end - ai.s) * ai.dir;
        if (d < 16) ai.pending = { end, uturn: true, lead: 0 };
      }
    }
    if (!ai.pending) return Infinity;

    const pd = ai.pending;
    const at = pd.j ? pd.j.s : pd.end;
    const lead = pd.j ? pd.j.lead + car.hl : 0;
    const d = dist(at) - lead;
    const due = d <= 0.6 || (st.closed && d > L - 30);
    const vLink = pd.uturn ? 3.5 : 5.5;
    if (!due && d > 10) return brakeTo(d, vLink);
    // nearly there: is the turn clear? (cars crossing it, traffic about to drive through it)
    const link = pd.uturn ? this._makeUturn(car) : this._makeLink(car, pd.opt.st, pd.opt.s, pd.opt.dir);
    const clear = this._canEnter(car, link) || ai.holdT > 6;
    if (!clear) {
      if (due) {
        ai.holdT += dt;
        return 0;
      }
      return Math.max(0.8, Math.sqrt(2 * 3.2 * Math.max(0, d - 0.6))); // creep up to the stop line
    }
    if (due) {
      ai.pending = null;
      ai.holdT = 0;
      this._commit(car, link);
      return link.vmax;
    }
    return brakeTo(d, vLink);
  }

  /** Is a planned turn free of other cars, and of traffic that will reach it within ~3 s? */
  _canEnter(car, link) {
    const P = link.pts;
    const N = link.cum.length;
    const q = this._q3 || (this._q3 = { along: 0, lat: 0, sx: 0, sz: 0, ext: 0 });
    for (const o of this.cars) {
      if (o === car || o.state === 'gone' || o.state === 'falling' || o.state === 'sinking') continue;
      if (Math.abs(o.x - car.x) > 45 || Math.abs(o.z - car.z) > 45) continue;
      const so = Math.sin(o.heading);
      const co = Math.cos(o.heading);
      // something standing on the turn
      for (let i = 2; i < N; i += 2) {
        const px = P[i * 2];
        const pz = P[i * 2 + 1];
        for (const c of o.def.circles) {
          if (Math.hypot(o.x + so * c.o - px, o.z + co * c.o - pz) < c.r + car.hw + 0.25) return false;
        }
      }
      if (o.state === 'traffic' && o.ai.cor && o.ai.cor.n > 1 && (o.speed > 0.5 || o.ai.mode === 'link')) {
        // a car already queued behind us will wait for us anyway
        if (this._inPath(o, car, o.ai.cor, o.ai.cor.look, q) < Infinity) continue;
        const horizon = o.speed * 3.2 + o.hl + 4;
        for (let i = 1; i < N; i += 2) {
          if (!this._project(o.ai.cor, P[i * 2], P[i * 2 + 1], q)) continue;
          if (q.along > 0 && q.along < horizon && Math.abs(q.lat) < o.hw + car.hw + 0.4) return false;
        }
      } else if (o === this.driven) {
        const v = Math.hypot(o.vx, o.vz);
        if (v < 1) continue;
        const ux = o.vx / v;
        const uz = o.vz / v;
        for (let i = 1; i < N; i += 2) {
          const rx = P[i * 2] - o.x;
          const rz = P[i * 2 + 1] - o.z;
          const along = rx * ux + rz * uz;
          if (along > 0 && along < v * 2.5 + o.hl + 3 && Math.abs(rx * uz - rz * ux) < o.hw + car.hw + 0.6) return false;
        }
      }
    }
    return true;
  }

  _bezier(p0x, p0z, f0x, f0z, p3x, p3z, f3x, f3z, k0, k3, next, vmax) {
    const p1x = p0x + f0x * k0;
    const p1z = p0z + f0z * k0;
    const p2x = p3x - f3x * k3;
    const p2z = p3z - f3z * k3;
    const N = 18;
    const pts = new Float32Array((N + 1) * 2);
    const cum = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const u = 1 - t;
      const a = u * u * u;
      const b = 3 * u * u * t;
      const c = 3 * u * t * t;
      const d = t * t * t;
      pts[i * 2] = a * p0x + b * p1x + c * p2x + d * p3x;
      pts[i * 2 + 1] = a * p0z + b * p1z + c * p2z + d * p3z;
      if (i) cum[i] = cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
    }
    return { pts, cum, len: cum[N], u: 0, next, vmax };
  }

  _commit(car, link) {
    const ai = car.ai;
    ai.mode = 'link';
    ai.offset = 0;
    ai.avoid = null;
    ai.link = link;
  }

  _makeLink(car, st, s, dir) {
    if (st.closed) s = ((s % st.path.length) + st.path.length) % st.path.length;
    st.path.pointAt(s, _p);
    st.path.tangentAt(s, _t).multiplyScalar(dir);
    const x3 = _p.x - _t.z * st._lane;
    const z3 = _p.z + _t.x * st._lane;
    const f0x = Math.sin(car.heading);
    const f0z = Math.cos(car.heading);
    const chord = Math.hypot(x3 - car.x, z3 - car.z);
    const ang = Math.acos(clamp(f0x * _t.x + f0z * _t.z, -1, 1));
    const k = chord * (ang > 1.2 ? 0.55 : 0.4);
    return this._bezier(car.x, car.z, f0x, f0z, x3, z3, _t.x, _t.z, k, k, { st, s, dir }, ang > 1.2 ? 5.5 : 8);
  }

  _makeUturn(car) {
    const ai = car.ai;
    const st = ai.st;
    const f0x = Math.sin(car.heading);
    const f0z = Math.cos(car.heading);
    st.path.pointAt(ai.s, _p);
    st.path.tangentAt(ai.s, _t).multiplyScalar(-ai.dir);
    const x3 = _p.x - _t.z * st._lane;
    const z3 = _p.z + _t.x * st._lane;
    const reach = st.width * 0.75 + car.hl * 0.3;
    return this._bezier(car.x, car.z, f0x, f0z, x3, z3, _t.x, _t.z, reach, reach, { st, s: ai.s, dir: -ai.dir }, car.kind === 'bus' ? 2.6 : 3.5);
  }

  _playerPos() {
    if (this.driven) return this.driven;
    return this._player;
  }

  /** The path this car follows over the next `look` metres (its lane, or its turn + the next lane), as a polyline. */
  _corridor(car, look) {
    const ai = car.ai;
    const cor = ai.cor || (ai.cor = { pts: new Float32Array(48), cum: new Float32Array(24), n: 0, look: 0 });
    const P = cor.pts;
    const C = cor.cum;
    let n = 0;
    const push = (x, z) => {
      if (n >= 24) return false;
      if (n) {
        const d = Math.hypot(x - P[n * 2 - 2], z - P[n * 2 - 1]);
        if (d < 0.05) return true;
        C[n] = C[n - 1] + d;
      } else C[0] = 0;
      P[n * 2] = x;
      P[n * 2 + 1] = z;
      n++;
      return C[n - 1] < look;
    };
    push(car.x, car.z);
    let st = ai.st;
    let s = ai.s;
    let dir = ai.dir;
    let off = st._lane + ai.offset;
    let ok = true;
    if (ai.mode === 'link') {
      const lk = ai.link;
      let i = 1;
      while (i < lk.cum.length && lk.cum[i] <= lk.u) i++;
      for (; i < lk.cum.length && ok; i += 2) ok = push(lk.pts[i * 2], lk.pts[i * 2 + 1]);
      if (ok) {
        const last = lk.cum.length - 1;
        ok = push(lk.pts[last * 2], lk.pts[last * 2 + 1]);
      }
      st = lk.next.st;
      s = lk.next.s;
      dir = lk.next.dir;
      off = st._lane;
    }
    if (ok) {
      const L = st.path.length;
      for (let k = 1; k < 24; k++) {
        let s2 = s + dir * k * 2.5;
        if (st.closed) s2 = ((s2 % L) + L) % L;
        else if (s2 < 0 || s2 > L) break;
        st.path.pointAt(s2, _p);
        st.path.tangentAt(s2, _t).multiplyScalar(dir);
        if (!push(_p.x - _t.z * off, _p.z + _t.x * off)) break;
      }
    }
    if (n < 2) push(car.x + Math.sin(car.heading) * look, car.z + Math.cos(car.heading) * look);
    cor.n = n;
    cor.look = look;
    return cor;
  }

  /** Where a point sits along a corridor: q.along (from the car's centre), q.lat (signed, + = right), q.sx/sz (direction there). */
  _project(cor, x, z, q) {
    const P = cor.pts;
    let best = Infinity;
    for (let i = 0; i < cor.n - 1; i++) {
      const ax = P[i * 2];
      const az = P[i * 2 + 1];
      const vx = P[i * 2 + 2] - ax;
      const vz = P[i * 2 + 3] - az;
      const L2 = vx * vx + vz * vz;
      if (L2 < 1e-6) continue;
      let t = ((x - ax) * vx + (z - az) * vz) / L2;
      t = Math.min(1, i === 0 ? t : Math.max(0, t));
      const px = ax + vx * t;
      const pz = az + vz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < best) {
        best = d;
        const len = Math.sqrt(L2);
        q.along = cor.cum[i] + t * len;
        q.sx = vx / len;
        q.sz = vz / len;
        // right of travel is (−sz, sx)
        q.lat = (x - px) * -q.sz + (z - pz) * q.sx >= 0 ? d : -d;
      }
    }
    return best < Infinity;
  }

  /** Does `o` sit in car `a`'s path? Returns the gap to it, or Infinity. Fills q with the details. */
  _inPath(a, o, cor, look, q) {
    if (!this._project(cor, o.x, o.z, q)) return Infinity;
    if (q.along <= 0 || q.along > look + a.hl + o.hl) return Infinity;
    const c = Math.abs(Math.sin(o.heading) * q.sx + Math.cos(o.heading) * q.sz);
    const s = Math.sqrt(Math.max(0, 1 - c * c));
    q.ext = s * o.hl + c * o.hw;
    if (Math.abs(q.lat) > a.hw + q.ext + 0.25) return Infinity;
    return q.along - a.hl - (c * o.hl + s * o.hw);
  }

  /** Nearest thing in this car's path: other cars, the walking player. */
  _gapAhead(car) {
    const out = this._gap || (this._gap = { d: Infinity, car: null, player: false, static: false, headOn: false, lat: 0, ext: 0 });
    out.d = Infinity;
    out.car = null;
    out.player = false;
    out.static = false;
    out.headOn = false;
    const look = 10 + car.speed * 1.7;
    const cor = this._corridor(car, look + car.hl + 6);
    const ghost = car.ai.ghost > 0;
    const q = this._q || (this._q = { along: 0, lat: 0, sx: 0, sz: 0, ext: 0 });
    const q2 = this._q2 || (this._q2 = { along: 0, lat: 0, sx: 0, sz: 0, ext: 0 });
    for (const o of this.cars) {
      if (o === car || o.state === 'gone' || o.state === 'falling') continue;
      if (ghost && o !== this.driven) continue; // deadlock breaker: only the player still blocks
      const dx = o.x - car.x;
      const dz = o.z - car.z;
      if (Math.abs(dx) > 45 || Math.abs(dz) > 45) continue;
      const gap = this._inPath(car, o, cor, look, q);
      if (gap === Infinity) continue;
      let headOn = false;
      if (o.state === 'traffic' && o.ai.cor && o.ai.cor.n > 1) {
        // two traffic cars in each other's path: crossing → the lower id goes first; head-on → both wait
        if (this._inPath(o, car, o.ai.cor, o.ai.cor.look, q2) < Infinity) {
          const aLink = car.ai.mode === 'link';
          const bLink = o.ai.mode === 'link';
          headOn = !aLink && !bLink && Math.cos(o.heading - car.heading) < -0.6;
          if (!headOn && (aLink !== bLink ? aLink : car.id < o.id)) continue;
        }
      }
      if (gap < out.d) {
        out.d = gap;
        out.car = o;
        out.player = o === this.driven;
        out.static = o.state !== 'traffic' && Math.hypot(o.vx, o.vz) < 0.3;
        out.headOn = headOn;
        out.lat = q.lat;
        out.ext = q.ext;
      }
    }
    const p = this._player;
    if (p && !this.driven && this._project(cor, p.x, p.z, q)) {
      if (q.along > 0 && q.along < car.hl + 9 && Math.abs(q.lat) < car.hw + 0.9) {
        const gap = q.along - car.hl - 0.6;
        if (gap < out.d) {
          out.d = gap;
          out.car = null;
          out.player = true;
          out.static = false;
          out.headOn = false;
        }
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- physics (driven + driverless)

  /**
   * One physics step for a car that isn't on rails (the driven car, shoved / knocked-loose cars).
   * Raycast-style: four spring-damper wheels on the ground give heave, pitch, roll and the load on
   * each axle; a two-axle tyre model turns slip into grip-limited lateral force.
   */
  _body(car, dt, input, events) {
    if (car.state === 'gone' || car.state === 'parked' || car.state === 'traffic') return;
    if (car.state === 'falling') {
      car.vy -= G * dt;
      car.x += car.vx * dt;
      car.z += car.vz * dt;
      car.y += car.vy * dt;
      car.tumble += dt;
      car.pitch += (0.9 + Math.abs(car.speed) * 0.04) * dt;
      car.roll += car.yawV * 0.2 * dt;
      car.heading += car.yawV * dt;
      car.spin += 8 * dt;
      car.spinR += 8 * dt;
      if (car.y < -60) this._gone(car);
      return;
    }
    if (car.state === 'sinking') {
      const k = Math.exp(-2.5 * dt);
      car.vx *= k;
      car.vz *= k;
      car.x += car.vx * dt;
      car.z += car.vz * dt;
      car.y -= (0.35 + Math.max(0, car.y + 1) * 0.6) * dt;
      car.pitch += (0.16 - car.pitch) * damp(1.2, dt);
      car.roll += (0.08 - car.roll) * damp(1, dt);
      car.speed = Math.hypot(car.vx, car.vz);
      car.kmh = 0;
      if (car.y < -3.8) this._gone(car);
      return;
    }

    const sp = car.spec;
    const ph = car.def.phys;
    const W = car.def.wheels;
    let sh = Math.sin(car.heading);
    let ch = Math.cos(car.heading);
    const vF = car.vx * sh + car.vz * ch; // forward
    const vL = car.vx * ch - car.vz * sh; // to the left
    let r = car.yawV; // yaw rate, + = turning left
    const vy0 = car.vy;

    // ---- suspension: each wheel probes the ground under it
    const sinP = Math.sin(car.pitch);
    const sinR = Math.sin(car.roll);
    const g = car.g4;
    let Fsum = 0;
    let Mp = 0;
    let Mr = 0;
    let Nf = 0;
    let Nr = 0;
    let cf = 0;
    let cr = 0;
    for (let i = 0; i < 4; i++) {
      const wx = i % 2 ? -ph.tx : ph.tx;
      const wz = i < 2 ? ph.av : -ph.bv;
      const gy = this._ground(car.x + sh * wz + ch * wx, car.z + ch * wz - sh * wx);
      g[i] = gy;
      const x = gy + X_EQ - (car.y - wz * sinP + wx * sinR); // spring compression
      const xd = clamp((x - car.cmp[i]) / dt, -3, 3);
      car.cmp[i] = x;
      let F = 0;
      if (x > 0) {
        F = KS * x + CS * xd;
        if (x > X_EQ + TRAVEL) F += KS * 8 * (x - X_EQ - TRAVEL); // bump stop
        F = clamp(F, 0, G * 3);
        if (i < 2) cf++;
        else cr++;
      }
      car.load[i] = F;
      car.wy[i] = clamp(x - X_EQ, -0.24, 0.1);
      Fsum += F;
      Mp -= wz * F;
      Mr += wx * F;
      if (i < 2) Nf += F;
      else Nr += F;
    }
    const contact = cf + cr;
    // axle loads for grip: half measured (so bumps and weight transfer matter), half static (stable)
    const NfU = 0.5 * Nf + 0.25 * ph.nf * cf;
    const NrU = 0.5 * Nr + 0.25 * ph.nr * cr;

    // ---- driver
    car.hitT = Math.max(0, car.hitT - dt);
    const mu = sp.mu * (car.grip ?? 1);
    let Fx = 0;
    let drive = 0;
    let braking = false;
    let hb = false;
    let thr = 0;
    if (input) {
      thr = input.throttle;
      hb = input.brake;
      const boost = input.boost && thr > 0.1 && car.boost > 0.02;
      if (boost && !car.boosting && car.boost > 0.25) {
        // the surge: a shove forward and the nose lifts
        if (contact) {
          car.vx += sh * 2.4;
          car.vz += ch * 2.4;
        }
        car.pitchV -= 0.35;
        if (car === this.driven) this._emit(events, 'boost', car, Math.abs(vF));
      }
      car.boosting = boost && (car.boosting || car.boost > 0.25);
      car.boost = car.boosting ? Math.max(0, car.boost - dt / sp.boostTime) : Math.min(1, car.boost + dt / sp.boostRecharge);
      const vmax = (car.boosting ? sp.boostVmax : sp.vmax) * (car.onRoad ? 1 : 0.8);
      const acc = car.boosting ? sp.boostAccel : sp.accel;
      if (thr > 0.01) {
        if (vF < -0.6 && car.hitT > 0) Fx = 0; // let a bounce off a wall play out before the brakes catch it
        else if (vF < -0.6) {
          Fx = sp.brake * thr;
          braking = true;
        } else if (vF > vmax) Fx = -Math.min(4, (vF - vmax) * 2);
        else Fx = drive = acc * thr * Math.max(0, 1 - Math.pow(Math.max(0, vF) / vmax, 3));
      } else if (thr < -0.01) {
        if (vF > 0.6 && car.hitT > 0) Fx = 0;
        else if (vF > 0.6) {
          Fx = sp.brake * thr;
          braking = true;
        } else Fx = drive = acc * 0.6 * thr * Math.max(0, 1 - (vF / sp.rev) * (vF / sp.rev));
      }
    } else car.boosting = false;
    const cap = mu * (NfU + NrU); // the tyres can only push so hard
    Fx = clamp(Fx, -cap, cap);
    if (drive > 0) Fx = drive = Math.min(drive, mu * NrU * REAR_DRIVE); // the launch comes from the back wheels
    drive = clamp(drive, -cap, cap);
    car.lockAll = braking && Math.abs(Fx) > cap * 0.92 && Math.abs(vF) > 5;
    car.spinning = drive > mu * NrU * 1.25 && Math.abs(vF) < 6 && thr > 0.85;
    // rolling resistance, engine braking, drag (never reverses the car)
    const coast = input ? (Math.abs(thr) > 0.01 ? 0.3 : 1.4) : car.role === 'traffic' ? 2.5 : 6;
    const res = (coast + (car.onRoad ? 0 : 1.4) + 0.0025 * vF * vF) * (contact ? 1 : 0.08);
    let Fres = -Math.sign(vF) * Math.min(res, Math.abs(vF) / dt);
    if (hb && contact) {
      braking = true;
      Fres -= Math.sign(vF) * Math.min(Math.abs(vF) / dt - Math.abs(Fres), mu * NrU * 0.55);
    }

    // ---- handbrake: rear grip drops at once, comes back over ~0.5 s (longer while you power the slide)
    // holding the wheel into the turn on throttle keeps the tail loose; centre or counter the wheel and it bites again
    const sliding = Math.abs(car.uyR) > 2.5;
    const into = sliding && thr > 0.3 && car.steerSm * r < -0.05;
    const gT = hb ? 0.3 : 1;
    const rate = hb ? 5 : into ? 0.4 : sliding ? 1.6 : 1.9;
    car.rearGrip += clamp(gT - car.rearGrip, -rate * dt, rate * dt);

    // ---- steering: less lock the faster you go
    car.steerSm += ((input ? input.steer : 0) - car.steerSm) * damp(input ? 10 : 4, dt);
    const delta = (-car.steerSm * sp.steer) / (1 + Math.pow(Math.abs(vF) / 11, 1.4)); // + = left
    const cd = Math.cos(delta);
    const sd = Math.sin(delta);

    // ---- tyres
    const vyf = vL + ph.a * r;
    const vyr = vL - ph.b * r;
    const uxf = vF * cd + vyf * sd;
    const uyf = -vF * sd + vyf * cd;
    const argF = uyf / (Math.abs(uxf) * KA_F + EPS);
    const Ff = -mu * NfU * Math.tanh(argF);
    const ratio = Math.abs(drive) / (mu * NrU * 2.6 + 1e-3); // drive eats into rear side grip (power oversteer)
    const capR = mu * NrU * car.rearGrip * Math.sqrt(Math.max(0.25, 1 - ratio * ratio));
    const argR = vyr / (Math.abs(vF) * KA_R + EPS);
    const Fr = -capR * Math.tanh(argR);
    car.uyF = uyf;
    car.uyR = vyr;
    car.satF = Math.abs(argF);
    car.satR = Math.abs(argR) / Math.max(0.3, car.rearGrip);

    // ---- integrate
    const FX = Fx + Fres - Ff * sd;
    const FY = Ff * cd + Fr;
    const slopeF = contact ? clamp((g[0] + g[1] - g[2] - g[3]) / (2 * ph.wbv), -0.5, 0.5) : 0; // uphill ahead > 0
    const slopeL = contact ? clamp((g[0] + g[2] - g[1] - g[3]) / (4 * ph.tx), -0.5, 0.5) : 0;
    const ax = FX - G * slopeF * 0.75;
    const ay = FY - G * slopeL * 0.75;
    car.vx += (ax * sh + ay * ch) * dt;
    car.vz += (ax * ch - ay * sh) * dt;
    r += ((ph.a * Ff * cd - ph.b * Fr) / ph.k2) * dt;
    if (hb && contact && Math.abs(vF) > 4) r -= car.steerSm * 3.5 * Math.min(1, Math.abs(vF) / 12) * Math.sign(vF) * dt; // flick
    if (contact && Math.abs(r) > 2.6) r -= (r - Math.sign(r) * 2.6) * damp(6, dt); // keep spins catchable
    // arcade assists: past ~45° of slip the nose is pulled back towards the direction of travel (no accidental
    // spin-outs), and a powered slide keeps most of its speed instead of scrubbing it all off sideways
    const vAbs = Math.hypot(vF, vL);
    if (contact && vAbs > 4 && vF > -1) {
      const beta = Math.atan2(vL, Math.abs(vF)); // + = sliding to the left
      const lim = hb ? 1.15 : 0.8;
      if (Math.abs(beta) > lim) r += (beta - Math.sign(beta) * lim) * 9 * dt;
      // wheel centred or countered: settle the yaw back onto the line the front wheels ask for
      if (!hb && !into && Math.abs(beta) > 0.2) r += ((vF * Math.tan(delta)) / ph.wb - r) * damp(2.4, dt);
      if (thr > 0.2 && Math.abs(beta) > 0.12) {
        const turn = -clamp(beta, -1, 1) * 0.9 * thr * dt; // swing the velocity towards the nose, |v| unchanged
        const c = Math.cos(turn), s2 = Math.sin(turn);
        const vx = car.vx, vz = car.vz;
        car.vx = vx * c + vz * s2;
        car.vz = -vx * s2 + vz * c;
      }
    }
    car.yawV = r;
    car.heading = wrapAngle(car.heading + r * dt);
    car.x += car.vx * dt;
    car.z += car.vz * dt;
    clampPlay(car, car, 2.4);
    if (braking && !hb) {
      // brakes stop the car, they don't reverse it
      const nF = car.vx * sh + car.vz * ch;
      if (vF !== 0 && Math.sign(nF) !== Math.sign(vF)) {
        car.vx -= nF * sh;
        car.vz -= nF * ch;
      }
    }
    // body: heave, pitch (nose dips under braking, lifts under power), roll (leans out of corners)
    car.vy += (Fsum - G) * dt;
    car.y += car.vy * dt;
    // power squats the car but never wheelies it: the lift levels off well before the front wheels go light
    const liftMax = LIFT_MAX * ph.nf * ph.wbv;
    const lift = FX > 0 ? liftMax * Math.tanh((FX * H_PITCH) / liftMax) : FX * H_PITCH;
    car.pitchV += ((Mp - lift * (contact ? 1 : 0)) / ph.kp2) * dt;
    car.rollV += ((Mr + FY * H_ROLL * (contact ? 1 : 0)) / ph.kr2) * dt;
    const ad = Math.exp(-(contact ? 2.2 : 0.8) * dt); // a touch of extra body damping
    car.pitchV *= ad;
    car.rollV *= ad;
    car.pitch = clamp(car.pitch + car.pitchV * dt, -0.6, 0.6);
    car.roll = clamp(car.roll + car.rollV * dt, -0.6, 0.6);
    // standing still: hold (no creeping down slopes)
    if (contact >= 3 && Math.abs(thr) < 0.01 && Math.hypot(car.vx, car.vz) < 0.25 && Math.abs(r) < 0.05) {
      car.vx = car.vz = car.yawV = 0;
    }
    car.steer = delta;
    car.braking = braking;

    // air time / landing
    if (!contact) car.airT += dt;
    else {
      if (car.airT > 0.25 && vy0 < -3.5) {
        if (car === this.driven) this._emit(events, 'land', car, -vy0);
        this._dustRing(car, Math.min(14, 4 + Math.round(-vy0)));
      }
      car.airT = 0;
    }
    car.air = car.airT > 0.12;

    // the world
    this._collideStatic(car, events);
    this._collideCars(car, events);

    sh = Math.sin(car.heading);
    ch = Math.cos(car.heading);
    const nF = car.vx * sh + car.vz * ch;
    car.speed = nF;
    car.kmh = Math.abs(nF) * KMH;
    car.spin += (nF / W[0].r) * dt;
    if (!(hb && contact)) car.spinR += (nF / W[2].r + (car.spinning ? 22 : 0)) * dt;
    car.rev = input && thr < -0.01 && nF < 0.5 ? 1 : 0;
    const side = Math.abs(car.vx * ch - car.vz * sh);
    car.drift += (clamp((side - 1.5) / 6, 0, 1) - car.drift) * damp(6, dt);

    // off the edge?
    if (Math.abs(car.x) > HW || Math.abs(car.z) > HD) {
      car.state = 'falling';
      car.vy = Math.min(car.vy, 0);
      car.yawV = (this.rand() - 0.5) * 1.5;
      if (car === this.driven) this._emit(events, 'fell', car, Math.hypot(car.vx, car.vz));
      return;
    }
    // deep water (not on a street, bridge or ice)?
    const h = this._ground(car.x, car.z);
    if (h < -0.45) {
      car.state = 'sinking';
      this._splash(car.x, car.z, Math.hypot(car.vx, car.vz));
      if (car === this.driven) this._emit(events, 'splash', car, Math.hypot(car.vx, car.vz));
      return;
    }

    if (!input) {
      // put driverless cars to sleep once they stop
      const still = Math.hypot(car.vx, car.vz) < 0.1 && Math.abs(car.yawV) < 0.05 && Math.abs(car.vy) < 0.05 && Math.abs(car.pitchV) + Math.abs(car.rollV) < 0.05;
      if (still && contact === 4) {
        car.restT += dt;
        if (car.restT > 0.4 && car.state === 'free') {
          car.state = 'parked';
          car.vx = car.vz = car.speed = car.yawV = 0;
          car.braking = false;
          car.drift = 0;
        }
      } else car.restT = 0;
    } else if (contact && (car.onRoad || h > -0.1)) car.safe = { x: car.x, z: car.z, heading: car.heading };
  }

  /** Body pitch / roll from acceleration for traffic on rails (nose dips under braking, leans out of corners). */
  _suspension(car, accF, accRight, dt) {
    const pitchT = clamp(-accF * 0.0055, -0.06, 0.06) + (car.slope || 0);
    const rollT = clamp(-accRight * 0.0075, -0.085, 0.085);
    car.pitchV += ((pitchT - car.pitch) * 140 - car.pitchV * 15) * dt;
    car.rollV += ((rollT - car.roll) * 120 - car.rollV * 13) * dt;
    car.pitch += car.pitchV * dt;
    car.roll += car.rollV * dt;
  }

  /** A car that was on rails (traffic) starts simulating: wheels at rest under it. */
  _wake(car) {
    for (let i = 0; i < 4; i++) {
      car.cmp[i] = X_EQ;
      car.wy[i] = 0;
    }
    car.vy = 0;
    car.rearGrip = 1;
    car.spinR = car.spin;
    car.airT = 0;
    this._surface(car);
  }

  _emit(events, type, car, speed) {
    events.push({ type, x: car.x, z: car.z, speed, kmh: speed * KMH, car });
  }

  _gone(car) {
    car.state = 'gone';
    car.goneT = 0;
    car.vx = car.vz = car.vy = car.speed = 0;
    if (car === this.driven) {
      this.audio.engineStop(); // stays `driven` until exit()
      this.audio.skid(0);
    }
  }

  /** Walls, trees, posts: push out, then bounce off with restitution, wall friction and spin. */
  _collideStatic(car, events) {
    if (!this.colliders) return;
    let nx = 0;
    let nz = 0;
    let px = 0;
    let pz = 0;
    let wsum = 0;
    let post = null; // a thin round obstacle (lamp post, bollard, trunk) in the contact
    for (let pass = 0; pass < 2; pass++) {
      const sh = Math.sin(car.heading);
      const ch = Math.cos(car.heading);
      for (const c of car.def.circles) {
        const cx = car.x + sh * c.o;
        const cz = car.z + ch * c.o;
        this.colliders.resolve(cx, cz, c.r, _res, 0.3); // low things (kerbs, planters' lips) are driven over
        if (!_res.hit) continue;
        const ob = _res.obstacle;
        if (ob && ob.type === 'circle' && ob.r < 0.8) post = ob;
        const dx = _res.x - cx;
        const dz = _res.z - cz;
        const d = Math.hypot(dx, dz);
        if (d < 1e-5) continue;
        car.x += dx;
        car.z += dz;
        nx += dx;
        nz += dz;
        px += (_res.x - (dx / d) * c.r) * d;
        pz += (_res.z - (dz / d) * c.r) * d;
        wsum += d;
      }
    }
    if (!wsum) return;
    const n = Math.hypot(nx, nz);
    nx /= n;
    nz /= n;
    px /= wsum;
    pz /= wsum;
    const k2 = car.def.phys.k2;
    const tx = pz - car.z; // contact point velocity per unit yaw rate
    const tz = -(px - car.x);
    const vpx = car.vx + car.yawV * tx;
    const vpz = car.vz + car.yawV * tz;
    const vn = vpx * nx + vpz * nz;
    if (vn >= 0) return;
    const e = post ? 0.12 : vn < -3 ? 0.42 : 0.05;
    const nt = nx * tx + nz * tz;
    const j = (-(1 + e) * vn) / (1 + (nt * nt) / k2);
    car.vx += j * nx;
    car.vz += j * nz;
    car.yawV += (j * nt) / k2;
    // scrape along the wall
    const ex = -nz;
    const ez = nx;
    const vt = vpx * ex + vpz * ez;
    const et = ex * tx + ez * tz;
    const mu2 = post ? 0.06 : 0.22; // posts barely grab; walls scrape
    const jt = clamp(-vt / (1 + (et * et) / k2), -mu2 * j, mu2 * j);
    car.vx += jt * ex;
    car.vz += jt * ez;
    car.yawV = clamp(car.yawV + (jt * et) / k2, -4, 4);
    const hard = -vn;
    if (post && hard > 2) {
      // a post is a pivot, not a wall: the car glances off it with ~70% of its speed and a yaw kick
      const v0 = Math.hypot(vpx, vpz);
      const sideX = car.x - post.x;
      const sideZ = car.z - post.z;
      const sh0 = Math.sin(car.heading);
      const ch0 = Math.cos(car.heading);
      const lat = sideX * ch0 - sideZ * sh0; // + = post is to the car's right
      const s = lat >= 0 ? 1 : -1; // swing away from the post
      let vx = car.vx;
      let vz = car.vz;
      const sp = Math.hypot(vx, vz);
      if (sp < 0.7 * v0) {
        // dead centre: send it past the post on the open side
        const ex2 = -nz * s;
        const ez2 = nx * s;
        const want = 0.7 * v0;
        const tdot = vx * ex2 + vz * ez2;
        const add = Math.sqrt(Math.max(0, want * want - (vx * vx + vz * vz) + tdot * tdot)) - tdot;
        vx += ex2 * add;
        vz += ez2 * add;
      }
      car.vx = vx;
      car.vz = vz;
      car.yawV = clamp(car.yawV + s * Math.min(1.0, v0 * 0.05), -4, 4);
      car.hitT = 0.3;
    } else if (hard > 5) {
      car.hitT = 0.35;
      // square hits get a little spin too, so nothing ever just stops dead
      const natural = Math.abs((j * nt) / k2);
      if (natural < 0.5) car.yawV += (nt * j > 0 || (nt === 0 && car.id & 1) ? 1 : -1) * Math.min(0.9, hard * 0.05) * (1 - natural * 2);
    }
    // the body rocks with the hit
    const sh = Math.sin(car.heading);
    const ch = Math.cos(car.heading);
    car.pitchV -= (nx * sh + nz * ch) * j * 0.05;
    car.rollV += (nx * ch - nz * sh) * j * 0.035;
    if (hard > 3.5 || Math.abs(vt) > 8) this._sparksAt(px, car.y + 0.6, pz, nx, nz, Math.min(16, Math.round(2 + hard * 0.8 + Math.abs(vt) * 0.25)), Math.abs(vt));
    if (hard > 6) this._puffAt(px, car.y + 0.5, pz, 'dust', Math.min(5, Math.round(hard / 4)), 1.5);
    if (car === this.driven) this._impact(events, car, post ? hard * 0.6 : hard);
  }

  /** How far the headlight pool can reach before it would climb a wall (re-probed a few times a second). */
  _beamReach(car, L) {
    if (!this.colliders) return L;
    if (car !== this.driven && this.time < (car.beamT || 0)) return car.beamL || L;
    car.beamT = this.time + 0.2 + (car.id % 5) * 0.02;
    const sh = Math.sin(car.heading);
    const ch = Math.cos(car.heading);
    const x0 = car.x + sh * (car.hl - 0.2);
    const z0 = car.z + ch * (car.hl - 0.2);
    let reach = L;
    for (let d = 0.6; d < L; d += 0.7) {
      this.colliders.resolve(x0 + sh * d, z0 + ch * d, 0.3, _res, 0.3);
      if (_res.hit) {
        reach = Math.max(0.8, d - 0.2);
        break;
      }
    }
    car.beamL = reach;
    return reach;
  }

  _impact(events, car, speed) {
    if (speed > 6.5 && this._crashCool <= 0) {
      this._crashCool = 0.45;
      this._emit(events, 'crash', car, speed);
    }
  }

  _dynamic(c) {
    return c.state === 'driven' || c.state === 'free';
  }

  /** Car against car: circle pairs, mass-weighted push-out and impulses with spin on both. */
  _collideCars(car, events) {
    const sa = Math.sin(car.heading);
    const ca = Math.cos(car.heading);
    for (const o of this.cars) {
      if (o === car || o.state === 'gone' || o.state === 'falling' || o.state === 'sinking') continue;
      if (this._dynamic(o) && o.id < car.id && o !== this.driven && car !== this.driven) continue; // pair handled from the other side
      const dx0 = o.x - car.x;
      const dz0 = o.z - car.z;
      const reach = car.hl + o.hl;
      if (dx0 * dx0 + dz0 * dz0 > reach * reach) continue;
      if (Math.abs(car.y - o.y) > 2.2) continue; // flying over it
      const sb = Math.sin(o.heading);
      const cb = Math.cos(o.heading);
      for (const a of car.def.circles) {
        const ax = car.x + sa * a.o;
        const az = car.z + ca * a.o;
        for (const b of o.def.circles) {
          const bx = o.x + sb * b.o;
          const bz = o.z + cb * b.o;
          let nx = bx - ax;
          let nz = bz - az;
          const d = Math.hypot(nx, nz);
          const pen = a.r + b.r - d;
          if (pen <= 0) continue;
          nx = d > 1e-5 ? nx / d : 1;
          nz = d > 1e-5 ? nz / d : 0;
          const cx = ax + nx * (a.r - pen / 2);
          const cz = az + nz * (a.r - pen / 2);
          const tax = cz - car.z;
          const taz = -(cx - car.x);
          const tbx = cz - o.z;
          const tbz = -(cx - o.x);
          const rail = o.state === 'traffic';
          const ovx = rail ? sb * o.speed : o.vx;
          const ovz = rail ? cb * o.speed : o.vz;
          const oyaw = rail ? 0 : o.yawV;
          const vrel = (car.vx + car.yawV * tax - ovx - oyaw * tbx) * nx + (car.vz + car.yawV * taz - ovz - oyaw * tbz) * nz;
          if (rail && vrel > 5) this._knock(o); // traffic rides its rails unless hit hard
          if (o.state === 'parked') {
            o.state = 'free';
            o.restT = 0;
            this._wake(o);
          }
          const ma = car.spec.mass;
          const mb = o.state === 'traffic' ? Infinity : o.spec.mass;
          const wa = mb === Infinity ? 1 : mb / (ma + mb);
          car.x -= nx * pen * wa;
          car.z -= nz * pen * wa;
          if (wa < 1) {
            o.x += nx * pen * (1 - wa);
            o.z += nz * pen * (1 - wa);
          }
          if (vrel > 0) {
            const e = vrel > 3 ? 0.32 : 0.08;
            const Ia = ma * car.def.phys.k2;
            const na = nx * tax + nz * taz;
            let inv = 1 / ma + (na * na) / Ia;
            let nb = 0;
            let Ib = Infinity;
            if (mb !== Infinity) {
              Ib = mb * o.def.phys.k2;
              nb = nx * tbx + nz * tbz;
              inv += 1 / mb + (nb * nb) / Ib;
            }
            const j = ((1 + e) * vrel) / inv;
            car.vx -= (j / ma) * nx;
            car.vz -= (j / ma) * nz;
            car.yawV = clamp(car.yawV - (j * na) / Ia, -4, 4);
            if (mb !== Infinity) {
              o.vx += (j / mb) * nx;
              o.vz += (j / mb) * nz;
              o.yawV = clamp(o.yawV + (j * nb) / Ib, -4, 4);
            }
            if (vrel > 4) this._sparksAt(cx, (car.y + o.y) / 2 + 0.7, cz, -nx, -nz, Math.min(12, Math.round(vrel)), vrel * 0.5);
            if (car === this.driven) this._impact(events, car, vrel);
          }
        }
      }
    }
  }

  /** A traffic car hit hard enough leaves its lane and becomes a loose body. */
  _knock(car) {
    car.state = 'free';
    car.vx = Math.sin(car.heading) * car.speed;
    car.vz = Math.cos(car.heading) * car.speed;
    car.restT = 0;
    car.braking = false;
    this._wake(car);
  }

  // ---------------------------------------------------------------- tyre effects

  /** Skid marks, smoke / dust / spray and squeal from how hard each tyre is sliding (once per frame). */
  _tyreFx(car, dt, input) {
    const W = car.def.wheels;
    const sh = Math.sin(car.heading);
    const ch = Math.cos(car.heading);
    const v = Math.hypot(car.vx, car.vz);
    const hb = !!(input && input.brake);
    const surf = car.surf;
    const soft = surf === 'grass' || surf === 'snow';
    const kind = surf === 'grass' ? 'dust' : surf === 'snow' || surf === 'snowroad' || surf === 'ice' ? 'snow' : 'smoke';
    let squeal = 0;
    for (let i = 0; i < 4; i++) {
      const w = W[i];
      const front = i < 2;
      const key = car.id * 4 + i;
      const wx = car.x + sh * w.z + ch * w.x;
      const wz = car.z + ch * w.z - sh * w.x;
      const gy = car.g4[i];
      const grounded = car.load[i] > 0.3;
      let k = 0;
      const sat = front ? car.satF : car.satR;
      if (sat > 1.5) k = clamp((sat - 1.5) / 2.5, 0.25, 1);
      if (!front && hb && Math.abs(car.speed) > 2) k = Math.max(k, 0.85);
      if (car.lockAll) k = Math.max(k, 0.55);
      if (!front && car.spinning) k = Math.max(k, 0.9);
      const slipV = Math.max(Math.abs(front ? car.uyF : car.uyR), !front && hb ? Math.abs(car.speed) : 0, car.lockAll ? Math.abs(car.speed) * 0.5 : 0, !front && car.spinning ? 7 : 0);
      if (k > 0 && slipV > 1.2 && grounded && (v > 1.2 || car.spinning)) {
        this.skids.mark(key, wx, gy + 0.03, wz, ch, -sh, w.w * 0.85, k * (soft ? 0.6 : 1), this.time);
        if (!soft) squeal = Math.max(squeal, k * clamp((slipV - 1.5) / 6, 0, 1));
        const amt = k * clamp((slipV - 2.2) / 7, 0, 1);
        car.fxAcc += amt * (soft ? 26 : 34) * dt;
        while (car.fxAcc >= 1) {
          car.fxAcc -= 1;
          this.puffs.emit(wx, gy + 0.35, wz, car.vx * 0.25 + (Math.random() - 0.5) * 1.6, 0.5 + Math.random() * 0.8, car.vz * 0.25 + (Math.random() - 0.5) * 1.6, FX[kind]);
        }
      } else this.skids.lift(key);
      if (!grounded) continue;
      // dust / powder thrown up off-road
      if (soft && !front && v > 7) {
        car.fxAcc += (v - 7) * 0.5 * dt;
        if (car.fxAcc >= 1) {
          car.fxAcc -= 1;
          this.puffs.emit(wx - sh * 0.3, gy + 0.3, wz - ch * 0.3, -sh * 1.5 + car.vx * 0.15, 0.6, -ch * 1.5 + car.vz * 0.15, FX[kind]);
        }
      }
      // spray through shallow water
      if (gy < WATER_Y - 0.03 && U.uFreeze.value < 0.5 && v > 2.5) {
        car.sprayAcc = (car.sprayAcc || 0) + v * 1.2 * dt;
        while (car.sprayAcc >= 1) {
          car.sprayAcc -= 1;
          this.puffs.emit(wx, WATER_Y + 0.15, wz, car.vx * 0.3 + (Math.random() - 0.5) * 3 + ch * w.x, 2 + Math.random() * 3, car.vz * 0.3 + (Math.random() - 0.5) * 3 - sh * w.x, FX.spray);
        }
      }
    }
    if (car === this.driven) this.audio.skid(squeal);
  }

  /** Embers thrown out of the hidden car's tailpipes while it boosts (the fire itself is the jets, see _write). */
  _embers(car, dt) {
    const [ex, ey, ez] = car.def.exhaust;
    const sh = Math.sin(car.heading);
    const ch = Math.cos(car.heading);
    this._exhaustT += dt * 45;
    while (this._exhaustT >= 1) {
      this._exhaustT -= 1;
      const s = Math.random() < 0.5 ? 1 : -1;
      const back = 6 + Math.random() * 9;
      this.sparks.emit(
        car.x + sh * (ez - 0.6) + ch * ex * s,
        car.y + ey,
        car.z + ch * (ez - 0.6) - sh * ex * s,
        car.vx - sh * back + (Math.random() - 0.5) * 4,
        Math.random() * 3,
        car.vz - ch * back + (Math.random() - 0.5) * 4,
        FX.ember,
      );
    }
  }

  /** Exhaust puffs from the driven car: a trickle at idle, more on throttle, a burst on blips and boost. */
  _exhaust(car, dt, input) {
    const thr = input.throttle;
    const blip = thr > 0.3 && this._lastThrottle <= 0.3;
    this._lastThrottle = thr;
    if (car.secret && car.boosting) return this._embers(car, dt);
    const rate = car.boosting ? 34 : 2.5 + Math.max(0, thr) * 9 * (1 - Math.min(1, Math.abs(car.speed) / 25));
    this._exhaustT += rate * dt + (blip ? 3 : 0);
    if (this._exhaustT < 1) return;
    const [ex, ey, ez] = car.def.exhaust;
    const sh = Math.sin(car.heading);
    const ch = Math.cos(car.heading);
    const fx = FX[car.boosting ? 'boost' : 'exhaust'];
    while (this._exhaustT >= 1) {
      this._exhaustT -= 1;
      const back = 1.5 + Math.random() * 1.5 + (car.boosting ? 4 : 0);
      this.puffs.emit(
        car.x + sh * ez + ch * ex,
        car.y + ey,
        car.z + ch * ez - sh * ex,
        car.vx * 0.7 - sh * back + (Math.random() - 0.5) * 0.4,
        0.25 + Math.random() * 0.3,
        car.vz * 0.7 - ch * back + (Math.random() - 0.5) * 0.4,
        fx,
      );
    }
  }

  _sparksAt(x, y, z, nx, nz, n, along) {
    for (let i = 0; i < n; i++) {
      const s = 2 + Math.random() * 4;
      const t = (Math.random() - 0.5) * (2 + along * 0.5);
      this.sparks.emit(x, y, z, nx * s - nz * t, 1.5 + Math.random() * 4, nz * s + nx * t, FX.spark);
    }
  }

  _puffAt(x, y, z, kind, n, spread) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      this.puffs.emit(x, y, z, Math.cos(a) * spread, 0.6 + Math.random(), Math.sin(a) * spread, FX[kind]);
    }
  }

  /** Dust kicked out all round the car (hard landing). */
  _dustRing(car, n) {
    const kind = car.surf === 'grass' ? 'dust' : car.surf === 'road' ? 'smoke' : 'snow';
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = car.hw + 0.4;
      const x = car.x + Math.cos(a) * r;
      const z = car.z + Math.sin(a) * r;
      this.puffs.emit(x, this._ground(x, z) + 0.3, z, Math.cos(a) * 3 + car.vx * 0.3, 0.4, Math.sin(a) * 3 + car.vz * 0.3, FX[kind]);
    }
  }

  _respawn(car, dt) {
    const p = this._playerPos();
    const far = (x, z, d) => !p || Math.hypot(p.x - x, p.z - z) > d;
    if (car === this.driven) return;
    if (car.state === 'gone') {
      car.goneT += dt;
      if (car.goneT < 6) return;
      if (car.role === 'traffic') {
        car.goneT = this._toTraffic(car, p) ? 0 : 3; // no room yet: try again in a few seconds
      } else if (car.home && far(car.home.x, car.home.z, 25) && this._clear(car.home.x, car.home.z, car.home.ry, car.def, 0.1, car)) {
        this._place(car, car.home.x, car.home.z, car.home.ry);
        car.state = 'parked';
      }
      return;
    }
    if (car.state !== 'parked' || car === this.driven) return;
    // loose traffic cars rejoin traffic once nobody is looking; the secret car goes home
    car.restT += dt;
    if (car.role === 'traffic' && car.restT > 8 && far(car.x, car.z, 50)) {
      car.restT = this._toTraffic(car, p) ? 0 : 4;
    } else if (car.role === 'secret' && car.restT > 25 && car.home && Math.hypot(car.x - car.home.x, car.z - car.home.z) > 3) {
      if (far(car.x, car.z, 60) && far(car.home.x, car.home.z, 40) && this._clear(car.home.x, car.home.z, car.home.ry, car.def, 0.1, car)) {
        this._place(car, car.home.x, car.home.z, car.home.ry);
        car.restT = 0;
      }
    }
  }

  // ---------------------------------------------------------------- splash particles

  _splash(x, z, speed) {
    const n = Math.min(26, 12 + Math.round(speed));
    for (let i = 0; i < n; i++) {
      if (this.drops.length >= 64) this.drops.shift();
      const a = this.rand() * Math.PI * 2;
      const r = 1 + this.rand() * 3;
      this.drops.push({
        x: x + Math.cos(a) * r * 0.5,
        y: -0.2,
        z: z + Math.sin(a) * r * 0.5,
        vx: Math.cos(a) * r,
        vy: 4 + this.rand() * 5 + speed * 0.12,
        vz: Math.sin(a) * r,
        life: 1,
        s: 0.6 + this.rand() * 0.9,
      });
    }
  }

  _splashes(dt) {
    const d = this.drops;
    if (!d.length && !this.dropMesh.count) return;
    for (let i = d.length - 1; i >= 0; i--) {
      const p = d[i];
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.life -= dt * 0.9;
      if (p.life <= 0 || p.y < -0.6) d.splice(i, 1);
    }
    for (let i = 0; i < d.length; i++) {
      const p = d[i];
      _m.compose(_v.set(p.x, p.y, p.z), _q.identity(), _s.setScalar(p.s * Math.min(1, p.life * 1.6)));
      this.dropMesh.setMatrixAt(i, _m);
    }
    this.dropMesh.count = d.length;
    this.dropMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- rendering

  _write(car) {
    const T = this.types[car.kind];
    const g = car.group;
    const hidden = car.state === 'gone';
    g.position.set(car.x, car.y, car.z);
    g.rotation.set(car.pitch, car.heading, car.roll);
    g.updateMatrix();
    g.matrixWorld.copy(g.matrix);
    T.mesh.setMatrixAt(car.slot, hidden ? ZERO : g.matrix);

    // lights: x head, y tail/brake, z warm glow, w neon; reversing lights in iPaint.w
    const n = this.night;
    const lit = car.state === 'traffic' || car.state === 'driven';
    const head = lit ? 0.25 + n * 2.6 : 0;
    const tail = car.braking && (lit || car.state === 'free') ? 2.6 : lit ? 0.15 + n * 0.9 : 0;
    const glow = lit ? n * 1.15 : 0;
    const neon = car.kind === 'sports' ? (1.5 + n * 1.3) * (car.boosting ? 1.8 : 1) : 0;
    T.light.setXYZW(car.slot, head, tail, glow, neon);
    T.paint.setW(car.slot, car.rev ? 1.6 : 0);

    // wheels: spin, steer and suspension travel; right-hand wheels are turned round so the rim faces out
    const W = car.def.wheels;
    const onRails = car.state === 'traffic';
    for (let i = 0; i < W.length; i++) {
      const w = W[i];
      if (hidden) {
        this.wheels.setMatrixAt(car.wheel0 + i, ZERO);
        continue;
      }
      const spin = w.front || onRails ? car.spin : car.spinR;
      const yaw = w.front ? car.steer : 0;
      if (w.x > 0) _e.set(spin, yaw, 0);
      else _e.set(-spin, yaw + Math.PI, 0);
      _m.compose(_v.set(w.x, w.y + (onRails ? 0 : car.wy[i]), w.z), _q.setFromEuler(_e), _s.set(w.w, w.r, w.r));
      _m2.multiplyMatrices(g.matrix, _m);
      this.wheels.setMatrixAt(car.wheel0 + i, _m2);
    }

    // contact shadow: stays on the ground and shrinks while the car is in the air
    const air = car.state === 'falling' || car.state === 'sinking' || hidden;
    if (air) this.shadows.setMatrixAt(car.id, ZERO);
    else {
      const gy = car.air ? this._ground(car.x, car.z) : car.y;
      const k = 1 - clamp((car.y - gy) / 5, 0, 0.6);
      _q.setFromAxisAngle(_t.set(0, 1, 0), car.heading);
      _m.compose(_v.set(car.x, gy + 0.04, car.z), _q, _s.set((car.def.wid + 1.0) * k, 1, (car.def.len + 1.1) * k));
      this.shadows.setMatrixAt(car.id, _m);
    }

    // headlight pool on the road (not for the car you drive: that one has real lights)
    const sh = Math.sin(car.heading);
    const ch = Math.cos(car.heading);
    // lamp light only lands on the ground: the pool sits on the road under the car, and nothing is drawn while airborne
    const gyL = car.air ? this._ground(car.x, car.z) : car.y;
    const beams = n > 0.04 && lit && !air && car.y - gyL < 0.6;
    if (beams) {
      _q.setFromAxisAngle(_t.set(0, 1, 0), car.heading);
      const L = this._beamReach(car, car === this.driven ? 13 : 10);
      _m.compose(_v.set(car.x + sh * (car.hl - 0.2), gyL + 0.06, car.z + ch * (car.hl - 0.2)), _q, _s.set(car.def.wid * 1.8, 1, L));
      this.pools.setMatrixAt(car.id, _m);
      this.pools.setColorAt(car.id, _c.setRGB(1.0, 0.82, 0.55).multiplyScalar(0.34 * n));
    } else this.pools.setMatrixAt(car.id, ZERO);
    if (car.kind === 'sports' && car.secret) {
      const [ex, ey, ez] = car.def.exhaust;
      const L = this._jet * (2.3 + 0.35 * Math.sin(this.time * 47) + 0.25 * Math.sin(this.time * 83));
      for (let i = 0; i < 2; i++) {
        if (hidden || this._jet < 0.03) this.jets.setMatrixAt(i, ZERO);
        else {
          _m.makeScale(0.5 + 0.5 * this._jet, 0.5 + 0.5 * this._jet, L * (i ? 1 : 0.92)).setPosition(i ? -ex : ex, ey, ez + 0.02);
          this.jets.setMatrixAt(i, _m2.multiplyMatrices(g.matrix, _m));
        }
      }
      if (air || car.y - gyL > 0.6) this.glow.setMatrixAt(0, ZERO);
      else {
        _q.setFromAxisAngle(_t.set(0, 1, 0), car.heading);
        _m.compose(_v.set(car.x, gyL + 0.07, car.z), _q, _s.set(car.def.wid + GLOW_PAD * 2, 1, car.def.len + GLOW_PAD * 2));
        this.glow.setMatrixAt(0, _m);
        this.glow.setColorAt(0, _c.setRGB(0.4, 0.05, 1.0).multiplyScalar((1.1 + 0.7 * n) * (car.boosting ? 1.5 : 1)));
      }
    }
  }

  _flush() {
    for (const kind of KINDS) {
      const T = this.types[kind];
      if (!T.mesh) continue;
      T.mesh.instanceMatrix.needsUpdate = true;
      T.light.needsUpdate = true;
      T.paint.needsUpdate = true;
    }
    this.wheels.instanceMatrix.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
    this.pools.instanceMatrix.needsUpdate = true;
    if (this.pools.instanceColor) this.pools.instanceColor.needsUpdate = true;
    this.jets.instanceMatrix.needsUpdate = true;
    this.glow.instanceMatrix.needsUpdate = true;
    if (this.glow.instanceColor) this.glow.instanceColor.needsUpdate = true;
  }

  /** Real spot lights, only for the car the player drives and only at night (created on first use). */
  _headlamps() {
    const car = this.driven;
    const on = !!car && this.night > 0.04 && car.state === 'driven';
    if (!on && !this.lamps) return;
    if (!this.lamps) {
      this.lamps = [0, 1].map(() => {
        const l = new SpotLight('#ffe2b0', 0, 46, 0.52, 0.65, 1.3);
        l.castShadow = false;
        this.group.add(l, l.target);
        return l;
      });
    }
    if (!on) {
      for (const l of this.lamps) l.intensity = 0;
      return;
    }
    const g = car.group;
    const [hx, hy, hz] = car.def.head;
    for (let i = 0; i < 2; i++) {
      const l = this.lamps[i];
      const sx = i ? -hx : hx;
      l.position.set(sx, hy, hz + 0.1).applyMatrix4(g.matrix);
      l.target.position.set(sx * 1.6, -1.5, hz + 16).applyMatrix4(g.matrix);
      l.target.updateMatrixWorld();
      l.intensity = 52 * this.night;
    }
  }

  // ---------------------------------------------------------------- API

  /** The closest enterable car to (x, z): distance from the point to the car's centre line. */
  nearest(x, z, maxDist = 4) {
    let best = null;
    let bd = maxDist;
    for (const car of this.cars) {
      if (car === this.driven || car.state === 'gone' || car.state === 'falling' || car.state === 'sinking') continue;
      const sh = Math.sin(car.heading);
      const ch = Math.cos(car.heading);
      const dx = x - car.x;
      const dz = z - car.z;
      const half = Math.max(0, car.hl - car.hw);
      const along = clamp(dx * sh + dz * ch, -half, half);
      const d = Math.hypot(dx - sh * along, dz - ch * along);
      if (d < bd) {
        bd = d;
        best = car;
      }
    }
    return best;
  }

  enter(car) {
    if (!car || car.state === 'gone' || car.state === 'falling' || car.state === 'sinking') return false;
    if (this.driven && this.driven !== car) this.exit();
    if (car.state === 'traffic') {
      car.vx = Math.sin(car.heading) * car.speed;
      car.vz = Math.cos(car.heading) * car.speed;
    }
    if (car.state !== 'free') this._wake(car);
    car.state = 'driven';
    car.ai = car.role === 'traffic' ? car.ai : null;
    car.restT = 0;
    car.steerSm = 0;
    car.safe = { x: car.x, z: car.z, heading: car.heading };
    this.driven = car;
    this._input.throttle = 0;
    // a key press / tap got us here, so audio may start now
    if (this.audio.unlock() && this.engineSound) this.audio.engineStart(car.kind);
    return true;
  }

  exit() {
    const car = this.driven;
    if (!car) return null;
    this.driven = null;
    this.audio.engineStop();
    this.audio.skid(0);
    if (this.lamps) for (const l of this.lamps) l.intensity = 0;
    for (let i = 0; i < 4; i++) this.skids.lift(car.id * 4 + i);
    car.rev = 0;
    const stranded = car.state === 'falling' || car.state === 'sinking' || car.state === 'gone';
    if (!stranded) {
      const moving = Math.hypot(car.vx, car.vz) > 0.3 || car.air || Math.abs(car.vy) > 0.3;
      car.state = moving ? 'free' : 'parked';
      car.braking = false;
      car.boosting = false;
      car.restT = 0;
    }
    // where to stand: the driver's door (left side), else the other side, the back, the front
    const ref = stranded && car.safe ? car.safe : { x: car.x, z: car.z, heading: car.heading };
    const sh = Math.sin(ref.heading);
    const ch = Math.cos(ref.heading);
    const lx = ch; // left = (f.z, −f.x)
    const lz = -sh;
    const side = car.hw + 1.0;
    const cands = [
      [lx * side + sh * 0.5, lz * side + ch * 0.5, lx, lz],
      [-lx * side + sh * 0.5, -lz * side + ch * 0.5, -lx, -lz],
      [-sh * (car.hl + 1.1), -ch * (car.hl + 1.1), -sh, -ch],
      [sh * (car.hl + 1.1), ch * (car.hl + 1.1), sh, ch],
      [lx * (side + 1.5), lz * (side + 1.5), lx, lz],
      [-lx * (side + 1.5), -lz * (side + 1.5), -lx, -lz],
    ];
    let first = null;
    for (const [ox, oz, fx, fz] of cands) {
      let x = ref.x + ox;
      let z = ref.z + oz;
      const spot = { x, z, ry: Math.atan2(fx, fz) };
      if (!first) first = spot;
      if (Math.abs(x) > HW - 1 || Math.abs(z) > HD - 1) continue;
      if (this.heightAt(x, z) < -0.3 && !this._onStreet(x, z)) continue;
      if (this.colliders) {
        this.colliders.resolve(x, z, 0.5, _res);
        if (_res.hit && Math.hypot(_res.x - x, _res.z - z) > 0.05) continue;
      }
      const c = this.collideCircle(x, z, 0.5);
      if (c.hit) continue;
      return spot;
    }
    // nothing clean: push the door spot out of whatever is there
    let { x, z } = first;
    if (this.colliders) {
      this.colliders.resolve(x, z, 0.5, _res);
      x = _res.x;
      z = _res.z;
    }
    const c = this.collideCircle(x, z, 0.5);
    return { x: c.x, z: c.z, ry: first.ry };
  }

  /** Keep a circle (the walking player) out of every car. */
  /**
   * Blow up every car the circle (x, z, r) touches (not the driven car or the hidden one): they
   * vanish and come back later like any car that left the map. Returns what was wrecked:
   * [{ x, y, z, heading, hl, hw, paint (hex), kind }].
   */
  wreck(x, z, r) {
    const out = [];
    for (const car of this.cars) {
      if (car.state === 'gone' || car.state === 'falling' || car.state === 'sinking' || car === this.driven || car.role === 'secret') continue;
      const dx = x - car.x;
      const dz = z - car.z;
      if (dx * dx + dz * dz > (car.hl + r) ** 2) continue;
      const sh = Math.sin(car.heading);
      const ch = Math.cos(car.heading);
      const lz = dx * sh + dz * ch;
      const lx = dx * ch - dz * sh;
      if (Math.hypot(lx - clamp(lx, -car.hw, car.hw), lz - clamp(lz, -car.hl, car.hl)) > r) continue;
      out.push({ x: car.x, y: car.y, z: car.z, heading: car.heading, hl: car.hl, hw: car.hw, paint: '#' + car.paint.getHexString(), kind: car.kind });
      car.state = 'gone';
      car.goneT = -14; // gone for ~20 s before it can come back
      car.speed = car.vx = car.vz = car.vy = 0;
      car.braking = false;
      for (let i = 0; i < 4; i++) this.skids.lift(car.id * 4 + i);
    }
    return out;
  }

  collideCircle(x, z, r) {
    let hit = false;
    for (let pass = 0; pass < 2; pass++) {
      for (const car of this.cars) {
        if (car.state === 'gone' || car.state === 'falling' || car === this.driven) continue;
        const dx = x - car.x;
        const dz = z - car.z;
        const R = car.hl + r;
        if (dx * dx + dz * dz > R * R) continue;
        const sh = Math.sin(car.heading);
        const ch = Math.cos(car.heading);
        // car-local: lz along the car, lx to its left
        const lz = dx * sh + dz * ch;
        const lx = dx * ch - dz * sh;
        const cx = clamp(lx, -car.hw, car.hw);
        const cz = clamp(lz, -car.hl, car.hl);
        let ex = lx - cx;
        let ez = lz - cz;
        let d = Math.hypot(ex, ez);
        let push;
        if (d > 1e-6) {
          push = r - d;
          if (push <= 0) continue;
          ex /= d;
          ez /= d;
        } else {
          const fx = car.hw - Math.abs(lx);
          const fz = car.hl - Math.abs(lz);
          if (fx < fz) {
            ex = Math.sign(lx) || 1;
            ez = 0;
            push = fx + r;
          } else {
            ex = 0;
            ez = Math.sign(lz) || 1;
            push = fz + r;
          }
        }
        // back to world: local x axis = (ch, −sh), local z axis = (sh, ch)
        x += (ex * ch + ez * sh) * push;
        z += (-ex * sh + ez * ch) * push;
        hit = true;
      }
    }
    return { x, z, hit };
  }

  horn() {
    if (!this.audio.unlock()) return;
    this.audio.horn(this.driven ? this.driven.kind : 'sedan', 1);
    // cars in front of the player hear it and give a little room
    const p = this._playerPos();
    if (!p) return;
    for (const car of this.cars) {
      if (car.state !== 'traffic' || Math.hypot(car.x - p.x, car.z - p.z) > 14) continue;
      car.ai.cruise = Math.min(car.ai.cruise * 1.08, car.spec.cruise * 1.3);
    }
  }

  /** Put the driven car back on the nearest drivable road, pointing along it (unstick / flip back). */
  recover() {
    const car = this.driven;
    if (!car) return false;
    const n = this._nearestStreet(car.x, car.z);
    if (!n) return false;
    const st = n.st;
    const [a, b] = this._range(st);
    const s = st.closed ? n.s : clamp(n.s, Math.max(a, 2), Math.min(b, st.path.length - 2));
    st.path.pointAt(s, _p);
    st.path.tangentAt(s, _t);
    const fwd = _t.x * Math.sin(car.heading) + _t.z * Math.cos(car.heading) >= 0 ? 1 : -1;
    _t.multiplyScalar(fwd);
    this._place(car, _p.x - _t.z * st._lane, _p.z + _t.x * st._lane, Math.atan2(_t.x, _t.z));
    car.state = 'driven';
    this._write(car);
    this._flush();
    return true;
  }

  get muted() {
    return this.audio.muted;
  }

  set muted(v) {
    this.audio.muted = v;
  }

  /** True once horn() can make sound itself (the game can skip its own horn then). */
  get playsSound() {
    return !!this.audio.ctx;
  }

  dispose() {
    this._disposed = true;
    this.audio.dispose();
    this.scene.remove(this.group);
  }
}
