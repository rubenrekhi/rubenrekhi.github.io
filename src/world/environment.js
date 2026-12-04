// Sky, sun, seasons and weather. Time of day comes from the visitor's clock (or the toggle);
// the season comes from the timeline date, so scrubbing through the years cycles the weather.
import {
  Color,
  Vector3,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Points,
  BufferGeometry,
  Float32BufferAttribute,
  AdditiveBlending,
  NormalBlending,
} from 'three';
import { U } from './materials.js';

export const TOD = {
  day: {
    sky: ['#7fb6e6', '#cfe3f3', '#f3ede2'],
    sun: '#fff1db',
    sunI: 2.7,
    dir: [0.5, 0.85, 0.45],
    hemiSky: '#dbe8ff',
    hemiGround: '#bfae90',
    hemiI: 1.2,
    night: 0,
    stars: 0,
    glass: '#5d6f84',
    ghost: '#2f7fe0',
  },
  dusk: {
    sky: ['#34406e', '#c9798a', '#f6b98a'],
    sun: '#ffc08c',
    sunI: 2.75,
    dir: [-0.75, 0.52, 0.42],
    hemiSky: '#c6c4ee',
    hemiGround: '#a88a7a',
    hemiI: 1.3,
    night: 0.7,
    stars: 0.15,
    glass: '#4a5168',
    ghost: '#62b6ff',
  },
  night: {
    sky: ['#081022', '#13203f', '#26395f'],
    sun: '#b7c7ff',
    sunI: 1.05,
    dir: [0.35, 0.75, -0.45],
    hemiSky: '#6075b0',
    hemiGround: '#262837',
    hemiI: 0.95,
    night: 1,
    stars: 1,
    glass: '#20283a',
    ghost: '#6cc4ff',
  },
};

export function todFromClock(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 7 && h < 16.5) return 'day';
  if ((h >= 16.5 && h < 19.5) || (h >= 5.5 && h < 7)) return 'dusk';
  return 'night';
}

// Piecewise-linear curve over month 0..12 (0 = Jan 1).
function curve(points, m) {
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x0, y0] = points[i - 1];
    if (m <= x1) return y0 + ((y1 - y0) * (m - x0)) / (x1 - x0 || 1);
  }
  return points[points.length - 1][1];
}

/** Season parameters at a decimal year (e.g. 2026.92). */
export function seasonAt(t) {
  const m = (((t % 1) + 1) % 1) * 12;
  return {
    month: m,
    snow: curve([[0, 1], [2.1, 1], [3.0, 0.45], [3.6, 0], [10.6, 0], [11.15, 0.7], [11.6, 1], [12, 1]], m),
    leaves: curve([[0, 0], [3.2, 0], [4.1, 0.55], [4.8, 1], [9.9, 1], [10.7, 0.3], [11.2, 0], [12, 0]], m),
    autumn: curve([[0, 0], [7.9, 0], [8.8, 0.55], [9.6, 1], [11, 1], [12, 1]], m),
    bloom: curve([[0, 0], [3.4, 0], [4.2, 1], [5.1, 0], [12, 0]], m),
    freeze: curve([[0, 1], [2.3, 1], [3.1, 0], [11.2, 0], [11.8, 0.85], [12, 1]], m),
  };
}

const GRASS = {
  spring: new Color('#9dcb6f'),
  summer: new Color('#86b85e'),
  autumn: new Color('#a6a95f'),
};

export class Environment {
  constructor(scene, renderer, { shadowSize = 2048, extent = 52 } = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.todName = 'day';
    this.cur = this._clonePreset(TOD.day);
    this.from = this._clonePreset(TOD.day);
    this.to = TOD.day;
    this.blend = 1;

    this.hemi = new HemisphereLight('#ffffff', '#888888', 1);
    scene.add(this.hemi);

    const sun = (this.sun = new DirectionalLight('#ffffff', 2));
    sun.castShadow = true;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    const cam = sun.shadow.camera;
    cam.left = -extent;
    cam.right = extent;
    cam.top = extent;
    cam.bottom = -extent;
    cam.near = 1;
    cam.far = 260;
    scene.add(sun, sun.target);

    // Sky: a full-screen gradient drawn behind everything.
    this.skyU = {
      top: { value: new Color() },
      mid: { value: new Color() },
      bot: { value: new Color() },
    };
    const sky = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: this.skyU,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
        fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec2 vUv;
          void main(){
            float y = vUv.y;
            vec3 c = y > 0.55 ? mix(mid, top, smoothstep(0.55, 1.0, y)) : mix(bot, mid, smoothstep(0.0, 0.55, y));
            float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233))) * 43758.5453);
            gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
            #include <colorspace_fragment>
          }`,
        depthWrite: false,
        depthTest: false,
      }),
    );
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);

    this.stars = makeStars();
    scene.add(this.stars);
    this.snowfall = makeSnowfall(extent);
    scene.add(this.snowfall);

    this.grass = new Color();
    this.season = seasonAt(2026.92);
    this.setTimeOfDay('day', true);
  }

  _clonePreset(p) {
    return {
      sky: p.sky.map((c) => new Color(c)),
      sun: new Color(p.sun),
      sunI: p.sunI,
      dir: new Vector3(...p.dir).normalize(),
      hemiSky: new Color(p.hemiSky),
      hemiGround: new Color(p.hemiGround),
      hemiI: p.hemiI,
      night: p.night,
      stars: p.stars,
      glass: new Color(p.glass),
      ghost: new Color(p.ghost),
    };
  }

  setTimeOfDay(name, immediate = false) {
    this.todName = name;
    this.from = this._clonePreset({
      sky: this.cur.sky.map((c) => '#' + c.getHexString()),
      sun: '#' + this.cur.sun.getHexString(),
      sunI: this.cur.sunI,
      dir: this.cur.dir.toArray(),
      hemiSky: '#' + this.cur.hemiSky.getHexString(),
      hemiGround: '#' + this.cur.hemiGround.getHexString(),
      hemiI: this.cur.hemiI,
      night: this.cur.night,
      stars: this.cur.stars,
      glass: '#' + this.cur.glass.getHexString(),
      ghost: '#' + this.cur.ghost.getHexString(),
    });
    this.to = this._clonePreset(TOD[name]);
    this.blend = immediate ? 1 : 0;
    this._apply(immediate ? 1 : 0);
  }

  _apply(k) {
    const a = this.from;
    const b = this.to;
    const c = this.cur;
    const e = k * k * (3 - 2 * k);
    for (let i = 0; i < 3; i++) c.sky[i].copy(a.sky[i]).lerp(b.sky[i], e);
    c.sun.copy(a.sun).lerp(b.sun, e);
    c.sunI = a.sunI + (b.sunI - a.sunI) * e;
    c.dir.copy(a.dir).lerp(b.dir, e).normalize();
    c.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, e);
    c.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, e);
    c.hemiI = a.hemiI + (b.hemiI - a.hemiI) * e;
    c.night = a.night + (b.night - a.night) * e;
    c.stars = a.stars + (b.stars - a.stars) * e;
    c.glass.copy(a.glass).lerp(b.glass, e);
    c.ghost.copy(a.ghost).lerp(b.ghost, e);

    this.skyU.top.value.copy(c.sky[0]);
    this.skyU.mid.value.copy(c.sky[1]);
    this.skyU.bot.value.copy(c.sky[2]);
    this.sun.color.copy(c.sun);
    this.sun.intensity = c.sunI;
    this.sun.position.copy(c.dir).multiplyScalar(120);
    this.sun.target.position.set(0, 0, 0);
    this.hemi.color.copy(c.hemiSky);
    this.hemi.groundColor.copy(c.hemiGround);
    this.hemi.intensity = c.hemiI;
    U.uNight.value = c.night;
    U.uGlass.value.copy(c.glass);
    U.uGhost.value.copy(c.ghost);
    this.stars.material.uniforms.uOpacity.value = c.stars;
    this.stars.visible = c.stars > 0.01;
  }

  /** Returns true while a time-of-day transition is running (shadows need refreshing). */
  update(dt, time) {
    let moving = false;
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 1.6);
      this._apply(this.blend);
      moving = true;
    }
    const s = this.season;
    this.snowfall.material.uniforms.uTime.value = time;
    const fall = Math.max(0, s.snow - 0.15) * (s.month > 10.5 || s.month < 3.2 ? 1 : 0);
    this.snowfall.material.uniforms.uOpacity.value += (fall - this.snowfall.material.uniforms.uOpacity.value) * Math.min(1, dt * 3);
    this.snowfall.visible = this.snowfall.material.uniforms.uOpacity.value > 0.02;
    this.stars.material.uniforms.uTime.value = time;
    return moving;
  }

  /** Apply season params (from seasonAt) to global uniforms and grass colour. */
  setSeason(s) {
    this.season = s;
    U.uSnow.value = s.snow;
    U.uLeaves.value = s.leaves;
    U.uAutumn.value = s.autumn;
    U.uBloom.value = s.bloom;
    U.uFreeze.value = s.freeze;
    const m = s.month;
    // grass: spring fresh -> summer -> autumn straw
    const g = this.grass;
    if (m < 6) g.copy(GRASS.spring).lerp(GRASS.summer, Math.max(0, (m - 4) / 2));
    else g.copy(GRASS.summer).lerp(GRASS.autumn, Math.min(1, Math.max(0, (m - 7.5) / 2.5)));
    return g;
  }

  get isNight() {
    return this.cur.night > 0.5;
  }
}

function makeStars() {
  const n = 900;
  const pos = new Float32Array(n * 3);
  const size = new Float32Array(n);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1;
    const th = rnd() * Math.PI * 2;
    const y = Math.abs(u) * 0.9 + 0.1;
    const r = Math.sqrt(1 - y * y);
    pos[i * 3] = Math.cos(th) * r * 400;
    pos[i * 3 + 1] = y * 400 - 40;
    pos[i * 3 + 2] = Math.sin(th) * r * 400;
    size[i] = 1 + rnd() * 2.2;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('size', new Float32BufferAttribute(size, 1));
  const m = new ShaderMaterial({
    uniforms: { uOpacity: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `attribute float size; varying float vTw; uniform float uTime;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
        vTw = 0.6 + 0.4 * sin(uTime * 1.7 + position.x * 0.13 + position.z * 0.07);
        gl_PointSize = size; }`,
    fragmentShader: `uniform float uOpacity; varying float vTw;
      void main(){ vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(d));
        gl_FragColor = vec4(vec3(1.0, 0.97, 0.9), a * uOpacity * vTw); }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const p = new Points(g, m);
  p.frustumCulled = false;
  p.renderOrder = -5;
  return p;
}

function makeSnowfall(extent) {
  const n = 2400;
  const pos = new Float32Array(n * 3);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (rnd() * 2 - 1) * extent * 1.1;
    pos[i * 3 + 1] = rnd() * 40;
    pos[i * 3 + 2] = (rnd() * 2 - 1) * extent * 0.8;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  const m = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uScale: { value: 1 } },
    vertexShader: `uniform float uTime; uniform float uScale; varying float vA;
      void main(){
        vec3 p = position;
        float sp = 1.3 + fract(p.x * 0.37) * 1.2;
        p.y = mod(p.y - uTime * sp, 40.0) - 2.0;
        p.x += sin(uTime * 0.7 + p.y * 0.3 + p.z) * 0.8;
        p.z += cos(uTime * 0.5 + p.y * 0.2 + p.x) * 0.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uScale * 90.0 / -mv.z, 1.0, 6.0);
        vA = smoothstep(-2.0, 2.0, p.y) * smoothstep(38.0, 30.0, p.y);
      }`,
    fragmentShader: `uniform float uOpacity; varying float vA;
      void main(){ float a = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(1.0, 1.0, 1.0, a * uOpacity * vA * 0.9); }`,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
  });
  const p = new Points(g, m);
  p.frustumCulled = false;
  p.visible = false;
  p.renderOrder = 5;
  return p;
}
