// Sky, sun, seasons and weather. Time of day comes from the visitor's clock (or the toggle);
// the season comes from the timeline date, so scrubbing through the years cycles the weather.
//
// Lighting is physically based: the procedural sky (gradient, sun glow, drifting clouds, and the
// lit ground below the horizon) is baked into a PMREM environment map whenever the light changes,
// so every standard material gets matching ambient light and reflections from scene.environment.
// The sun is the one shadow-casting light; ACES filmic tone mapping with a per-time-of-day
// exposure turns the HDR result into display colour (AgX, with a punchy look, is available via
// setToneMapping; on this colourful city it reads washed out).
//
// The visible sky is drawn per pixel along the view ray (with the sun / moon disc and a
// procedural star field on top). Distance fog takes the sky's colour in the view direction, so
// far things melt into it (aerial perspective); it stays faint in the overview and thickens at
// street level. The sun's shadow camera fits the whole island, or a tight box that follows the
// player in the game view (followShadow), re-rendered every frame so moving things cast shadows.
import {
  Color,
  Vector2,
  Vector3,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PlaneGeometry,
  BoxGeometry,
  ShaderMaterial,
  ShaderChunk,
  Points,
  BufferGeometry,
  Float32BufferAttribute,
  NormalBlending,
  BackSide,
  Fog,
  Matrix4,
  Scene,
  PMREMGenerator,
  AgXToneMapping,
  ACESFilmicToneMapping,
  NeutralToneMapping,
  ShaderLib,
  DataTexture,
  DataUtils,
  HalfFloatType,
  RGBAFormat,
  LinearFilter,
  RepeatWrapping,
  ClampToEdgeWrapping,
} from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { U, RENDER_STATE, updateLampPools, setLampPools } from './materials.js';

// sky: [zenith, upper sky, horizon, below-horizon haze] (display colours; scaled by skyI)
export const TOD = {
  day: {
    sky: ['#3a80cf', '#7fb0e2', '#bdd3e6', '#f2ebdf'],
    skyI: 1.0,
    glow: '#fff0cf',
    glowI: 0.45,
    sun: '#fff0d6',
    sunI: 3.6,
    dir: [0.5, 0.8, 0.45],
    disc: '#fffaf0',
    discI: 40,
    discSize: 0.9, // degrees
    hemiSky: '#d6e6ff',
    hemiGround: '#b8a888',
    hemiI: 0,
    envI: 0.72,
    exposure: 0.82,
    clouds: 0.5,
    night: 0,
    stars: 0,
    glass: '#3c4a5a',
    shadowI: 1,
    hdri: 0,
  },
  // golden hour, the hero look: a low warm sun (20° up) raking long shadows across the city, a
  // blue sky overhead warming to peach at the horizon, lamps and windows coming on
  dusk: {
    sky: ['#30589c', '#7d9cc9', '#f4bd8e', '#e8b493'],
    skyI: 1.05,
    glow: '#ffae68',
    glowI: 1.05,
    sun: '#ffbf80',
    sunI: 3.2,
    dir: [-0.837, 0.309, 0.451], // 18° up, as in the HDRI
    disc: '#ffe2b8',
    discI: 26,
    discSize: 1.1,
    hemiSky: '#bccbec',
    hemiGround: '#a08a74',
    hemiI: 0.12,
    envI: 0.8,
    exposure: 0.95,
    clouds: 0.5,
    night: 0.6,
    stars: 0,
    glass: '#343a4e',
    shadowI: 0.95,
    hdri: 1,
  },
  night: {
    sky: ['#040917', '#0b1631', '#1f3256', '#162644'],
    skyI: 1.3,
    glow: '#7b93d6',
    glowI: 0.25,
    sun: '#a9bcff',
    sunI: 0.42,
    dir: [0.35, 0.75, -0.45],
    disc: '#e8eeff',
    discI: 5,
    discSize: 1.6,
    hemiSky: '#5a70ad',
    hemiGround: '#262837',
    hemiI: 0.22,
    envI: 2.6,
    exposure: 1.15,
    clouds: 0.38,
    night: 1,
    stars: 1,
    glass: '#141a28',
    shadowI: 0.85,
    hdri: 0,
  },
};

// Golden hour lights the city with a real sky: a CC0 HDRI (Poly Haven, "Syferfontein 18d Clear
// (Pure Sky)", sun 18° up) blended into the environment-map bake, rotated so its sun sits where
// ours is, with the sun disc clipped (the directional light is the sun) and its brightness matched
// to the procedural sky. The visible sky stays procedural.
export const HDRI_URL = `${import.meta.env.BASE_URL}assets/env/syferfontein_18d_clear_puresky_1k.hdr`;
/** Half-size copy (512×256) for phones: a quarter of the download and of the load-time sun search. */
export const HDRI_URL_SMALL = `${import.meta.env.BASE_URL}assets/env/syferfontein_18d_clear_puresky_512.hdr`;

const COLOR_KEYS = ['glow', 'sun', 'disc', 'hemiSky', 'hemiGround', 'glass'];
const NUM_KEYS = ['skyI', 'glowI', 'sunI', 'discI', 'discSize', 'hemiI', 'envI', 'exposure', 'clouds', 'night', 'stars', 'shadowI', 'hdri'];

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

const TONE = { agx: AgXToneMapping, aces: ACESFilmicToneMapping, neutral: NeutralToneMapping };

// AgX with a "punchy" look (as Blender / Filament offer it, a little softer): more contrast and
// colour than the base AgX curve, which reads washed out on a sunlit city. Patched into three's
// tone-mapping chunk once, so the direct and post-processed paths match.
const AGX_LOOK = /* glsl */ `// Apply AgX look (punchy)
	color = pow( max( color, vec3( 0.0 ) ), vec3( 1.3 ) );
	float agxLuma = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
	color = agxLuma + 1.32 * ( color - agxLuma );`;
function patchToneMapping() {
  const src = ShaderChunk.tonemapping_pars_fragment;
  if (src.includes('AgX look (punchy)')) return;
  ShaderChunk.tonemapping_pars_fragment = src.replace(/\/\/ Apply AgX look\s*\n\s*\/\/ v = agxLook\(v, look\);/, AGX_LOOK);
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// the fog curve used by FOG_FRAGMENT: f(x) = x (2 - x); x at which it reaches f
const fogX = (f) => 1 - Math.sqrt(1 - Math.min(0.98, f));

// Per-pixel fog colour for lit materials: the sky model (gradient + sun glow) along each pixel's
// own view ray, so fog brightens and warms towards the sun (in-scattering) and distant geometry
// melts into exactly the sky behind it. fogSky = [zenith, mid, horizon, under, glow, sunDir], the
// first five already scaled by the sky intensity; shared by every material (see FOG_SKY below).
const FOG_PARS = /* glsl */ `
#if defined( USE_FOG ) && ( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) || defined( TOON ) || defined( MATCAP ) )
  #define MQ_FOG_SKY
  uniform vec3 fogSky[ 6 ];
  vec3 mqFogSky( vec3 d ) {
    float y = d.y;
    vec3 up = mix( fogSky[ 2 ], fogSky[ 1 ], smoothstep( 0.0, 0.25, y ) );
    up = mix( up, fogSky[ 0 ], smoothstep( 0.2, 0.9, y ) );
    vec3 dn = mix( fogSky[ 2 ], mix( fogSky[ 2 ], fogSky[ 1 ], 0.55 ), 1.0 - smoothstep( -0.25, 0.0, y ) );
    dn = mix( dn, fogSky[ 3 ], 1.0 - smoothstep( -0.85, -0.3, y ) );
    vec3 c = y >= 0.0 ? up : dn;
    float sd = max( dot( d, fogSky[ 5 ] ), 0.0 );
    float hz = 1.0 - smoothstep( 0.0, 0.7, abs( y ) );
    return c + fogSky[ 4 ] * ( pow( sd, 5.0 ) * ( 0.25 + 0.75 * hz ) + pow( sd, 40.0 ) * 0.8 );
  }
#endif
`;
const FOG_SKY = new Float32Array(18);
function patchFog() {
  if (!ShaderChunk.fog_fragment.includes('fogOut')) ShaderChunk.fog_fragment = FOG_FRAGMENT;
  if (!ShaderChunk.fog_pars_fragment.includes('fogSky')) {
    ShaderChunk.fog_pars_fragment += FOG_PARS;
    // three clones built-in uniforms per material, but passes typed arrays by reference
    for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon', 'matcap']) {
      const u = ShaderLib[k]?.uniforms;
      if (u) u.fogSky = { value: FOG_SKY };
    }
  }
}

// Fog mixes towards the sky colour in the same space the fragment is in (three applies fog
// after tone mapping and sRGB encoding), so fully fogged geometry matches the sky exactly both
// when rendering straight to the screen and through the post-processing chain. The curve eases
// in (x (2 - x)) between fogNear and fogFar.
const FOG_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogX = clamp( ( vFogDepth - fogNear ) / max( fogFar - fogNear, 1e-3 ), 0.0, 1.0 );
    float fogFactor = fogX * ( 2.0 - fogX );
  #endif
  vec3 fogOut = fogColor;
  #ifdef MQ_FOG_SKY
    if ( dot( fogSky[ 5 ], fogSky[ 5 ] ) > 0.5 ) fogOut = mqFogSky( normalize( ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz ) );
  #endif
  #ifdef TONE_MAPPING
    fogOut = toneMapping( fogOut );
  #endif
  fogOut = linearToOutputTexel( vec4( fogOut, 1.0 ) ).rgb;
  if ( linearToOutputTexel( vec4( 0.5 ) ).r == 0.5 ) {
    // linear output (the HDR post chain): blend in sRGB, as the direct path does
    vec3 fa = sRGBTransferOETF( vec4( max( gl_FragColor.rgb, 0.0 ), 1.0 ) ).rgb;
    vec3 fb = sRGBTransferOETF( vec4( fogOut, 1.0 ) ).rgb;
    gl_FragColor.rgb = sRGBTransferEOTF( vec4( mix( fa, fb, fogFactor ), 1.0 ) ).rgb;
  } else {
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogOut, fogFactor );
  }
#endif
`;

// One sky shader, two uses: the visible sky (full-screen, view ray from the camera matrices) and
// the environment-map bake (ENV_BAKE: a cube around the origin, linear HDR out, lit ground below
// the horizon instead of the floating-island haze, no disc / stars).
const SKY_FRAG = /* glsl */ `
uniform vec3 uZenith; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uUnder;
uniform float uSkyI;
uniform vec3 uGlow; uniform float uGlowI;
uniform vec3 uDisc; uniform float uDiscI; uniform float uDiscCos;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uStars; uniform float uTime;
uniform float uCloud; uniform float uNightK;
#ifdef ENV_BAKE
  uniform vec3 uGroundRad;
  uniform sampler2D uHdri; uniform float uHdriK; uniform vec3 uHdriXf; // cos yaw, sin yaw, scale
  varying vec3 vDir;
  vec3 hdriAt(vec3 d){
    vec3 r = vec3(d.x * uHdriXf.x + d.z * uHdriXf.y, d.y, d.z * uHdriXf.x - d.x * uHdriXf.y);
    vec2 uv = vec2(atan(r.z, r.x) * 0.15915494 + 0.5, asin(clamp(r.y, -1.0, 1.0)) * 0.31830989 + 0.5);
    return texture2D(uHdri, uv).rgb * uHdriXf.z;
  }
#else
  uniform mat4 uInvProj; uniform mat4 uCamWorld;
  varying vec2 vNdc;
#endif

float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 hash33(vec3 p){
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float vnoise3(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float n000 = hash33(i).x, n100 = hash33(i + vec3(1,0,0)).x, n010 = hash33(i + vec3(0,1,0)).x, n110 = hash33(i + vec3(1,1,0)).x;
  float n001 = hash33(i + vec3(0,0,1)).x, n101 = hash33(i + vec3(1,0,1)).x, n011 = hash33(i + vec3(0,1,1)).x, n111 = hash33(i + vec3(1,1,1)).x;
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float vnoise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < CLOUD_OCT; i++) { s += a * vnoise(p); p = r * p * 2.03 + 17.1; a *= 0.5; }
  return s;
}

// keep in step with Environment._skyAt (fog colour)
vec3 skyBase(vec3 d){
  float y = d.y;
  vec3 up = mix(uHorizon, uMid, smoothstep(0.0, 0.25, y));
  up = mix(up, uZenith, smoothstep(0.2, 0.9, y));
  // below the horizon (the island floats): pale blue haze, warming towards the nadir
  vec3 dn = mix(uHorizon, mix(uHorizon, uMid, 0.55), smoothstep(0.0, -0.25, y));
  dn = mix(dn, uUnder, smoothstep(-0.3, -0.85, y));
  vec3 c = y >= 0.0 ? up : dn;
  float sd = max(dot(d, uSunDir), 0.0);
  float hz = 1.0 - smoothstep(0.0, 0.7, abs(y));
  c += uGlow * uGlowI * (pow(sd, 5.0) * (0.25 + 0.75 * hz) + pow(sd, 40.0) * 0.8);
  return c * uSkyI;
}

// A drifting cloud deck (a plane high above), lit from the sun side with a silver lining.
vec4 cloudLayer(vec3 d){
  if (d.y < 0.01 || uCloud < 0.01) return vec4(0.0);
  vec2 p = d.xz / (d.y + 0.1) * 0.55 + vec2(uTime * 0.0045, uTime * 0.0018);
  float n = fbm(p);
  float lo = 0.66 - uCloud * 0.3;
  float dens = smoothstep(lo, lo + 0.28, n);
  if (dens < 0.002) return vec4(0.0);
  // self-shadowing: denser towards the sun means a darker underside here
  vec2 sp = normalize(uSunDir.xz + vec2(1e-4)) * 0.06;
  float n2 = fbm(p + sp);
  float shade = clamp(0.5 + (n - n2) * 4.0, 0.0, 1.0);
  float sd = max(dot(d, uSunDir), 0.0);
  vec3 lit = uSunCol * 0.32 + uMid * uSkyI * 0.55;
  vec3 dark = mix(uHorizon, uMid, 0.5) * uSkyI * 0.62;
  vec3 c = mix(dark, lit, shade * (1.0 - 0.35 * dens));
  c += uSunCol * pow(sd, 10.0) * (1.0 - dens) * 0.5; // silver lining near the sun
  c = mix(c, uHorizon * uSkyI, 1.0 - smoothstep(0.02, 0.32, d.y)); // fade into the horizon haze
  float a = dens * smoothstep(0.01, 0.12, d.y) * mix(0.92, 0.75, uNightK);
  return vec4(c, a);
}

void main(){
  #ifdef ENV_BAKE
    vec3 d = normalize(vDir);
  #else
    vec4 v = uInvProj * vec4(vNdc, 1.0, 1.0);
    vec3 d = normalize(mat3(uCamWorld) * (v.xyz / v.w));
  #endif
  vec3 c = skyBase(d);
  #ifdef ENV_BAKE
    if (uHdriK > 0.001) c = mix(c, hdriAt(d), uHdriK);
  #endif

  #ifndef ENV_BAKE
  // sun / moon disc (anti-aliased with the pixel footprint), with a little limb darkening
  float sd = dot(d, uSunDir);
  float fw = fwidth(sd) * 1.2 + 1e-6;
  float disc = smoothstep(uDiscCos - fw, uDiscCos + fw, sd);
  float limb = clamp((sd - uDiscCos) / max(1.0 - uDiscCos, 1e-5), 0.0, 1.0);
  c = mix(c, uDisc * uDiscI * (0.65 + 0.35 * sqrt(limb)), disc);

  if (uStars > 0.002) {
    vec3 p = d * 170.0;
    vec3 id = floor(p);
    vec3 h = hash33(id);
    vec3 sp = id + 0.25 + 0.5 * h;
    float dist = length(p - sp);
    float pw = length(fwidth(p)) * 0.75;
    float sz = 0.05 + 0.11 * h.z * h.z;
    float r = max(sz, pw);
    float s = smoothstep(r, 0.0, dist) * (sz * sz) / (r * r);
    float on = step(0.84, fract(h.x * 7.31 + h.y * 3.17));
    float tw = 0.65 + 0.35 * sin(uTime * (1.0 + 2.5 * h.x) + h.y * 40.0);
    vec3 sc = mix(vec3(1.0, 0.85, 0.68), vec3(0.74, 0.84, 1.0), h.y);
    float haze = 1.0 - 0.75 * exp(-abs(d.y) * 7.0);
    float below = mix(0.55, 1.0, smoothstep(-0.6, 0.05, d.y));
    c += sc * s * on * tw * uStars * 3.2 * haze * below * (1.0 - disc);
    // a faint milky band
    vec3 bn = normalize(vec3(0.32, 0.45, -0.83));
    float bd = dot(d, bn);
    float band = exp(-bd * bd * 14.0) * (0.35 + 0.65 * vnoise3(d * 9.0)) * (0.6 + 0.4 * vnoise3(d * 23.0));
    c += vec3(0.42, 0.48, 0.72) * band * uStars * 0.045 * haze;
  }
  #endif

  vec4 cl = cloudLayer(d);
  c = mix(c, cl.rgb, cl.a);

  #ifdef ENV_BAKE
    // the lit city below the horizon (bounce light), blending into the horizon haze
    c = mix(c, uGroundRad, smoothstep(0.0, -0.08, d.y));
    gl_FragColor = vec4(c, 1.0);
  #else
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb += (hash21(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  #endif
}
`;

const _v = new Vector3();
const _x = new Vector3();
const _y = new Vector3();
const _up = new Vector3(0, 1, 0);
const _c = new Color();
const _g = new Color();

export class Environment {
  constructor(scene, renderer, { shadowSize = 2048, extent = 52, hdri = true } = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.extent = extent;
    this.shadowSize = shadowSize;
    // the game's tight follow box needs fewer texels (24 m at 2048 = 2.3 cm) and is re-rendered
    // every frame, so it uses a smaller map: 2048, or 1024 where the overview gets 2048 (phones)
    this.followSize = shadowSize >= 4096 ? 2048 : 1024;
    this._mapSize = shadowSize;
    this.lowQuality = shadowSize < 4096; // world.js gives phones / small screens a 2048 map
    this.todName = 'day';
    this.cur = this._clonePreset(TOD.day);
    this.from = this._clonePreset(TOD.day);
    this.to = this.cur;
    this.blend = 1;
    this.clock = 0;

    // filmic tone mapping; exposure follows the time of day (see _apply)
    patchToneMapping();
    renderer.toneMapping = ACESFilmicToneMapping;

    // fog towards the sky colour (see FOG_FRAGMENT); patched once for every material
    patchFog();
    this.fog = new Fog('#e4eef4', 200, 2000);
    scene.fog = this.fog;
    this.viewDist = 300;
    this.autoView = true;
    this.haze = 1;

    // a little extra fill at night only; the environment map is the ambient light
    this.hemi = new HemisphereLight('#ffffff', '#888888', 0);
    scene.add(this.hemi);

    const sun = (this.sun = new DirectionalLight('#ffffff', 2));
    sun.castShadow = true;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    const cam = sun.shadow.camera;
    cam.near = 1;
    cam.far = 300;
    scene.add(sun, sun.target);
    this.shadowCenter = new Vector3();
    this.shadowExtent = extent;
    this.following = false;
    this._followT = 0;
    this._camFwd = new Vector2(0, -1);
    this._camH = 10;
    this._fitShadow();

    // Sky: a full-screen triangle pair drawn behind everything, shaded along the view ray.
    this.skyU = {
      uZenith: { value: new Color() },
      uMid: { value: new Color() },
      uHorizon: { value: new Color() },
      uUnder: { value: new Color() },
      uSkyI: { value: 1 },
      uGlow: { value: new Color() },
      uGlowI: { value: 0 },
      uDisc: { value: new Color() },
      uDiscI: { value: 1 },
      uDiscCos: { value: 0.9998 },
      uSunDir: U.uSunDir,
      uSunCol: { value: new Color() },
      uStars: { value: 0 },
      uCloud: { value: 0.5 },
      uNightK: U.uNight,
      uTime: { value: 0 },
      uInvProj: { value: new Matrix4() },
      uCamWorld: { value: new Matrix4() },
    };
    const sky = (this.sky = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: this.skyU,
        vertexShader: 'varying vec2 vNdc; void main(){ vNdc = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }',
        fragmentShader: SKY_FRAG,
        defines: { CLOUD_OCT: this.lowQuality ? 3 : 5 },
        depthWrite: false,
        depthTest: false,
      }),
    ));
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    // per camera: the view ray, and the fog colour for where that camera is looking
    sky.onBeforeRender = (_r, _s, camera) => {
      this.skyU.uInvProj.value.copy(camera.projectionMatrixInverse);
      this.skyU.uCamWorld.value.copy(camera.matrixWorld);
      if (RENDER_STATE.reflecting) return; // a mirrored view (water): keep the main view's fog
      camera.getWorldDirection(_v);
      this._camH = camera.position.y;
      this._skyAt(_v, this.fog.color);
      const hl = Math.hypot(_v.x, _v.z);
      if (hl > 1e-3) this._camFwd.set(_v.x / hl, _v.z / hl);
      // until the world reports a view distance, estimate it from the camera height and view ray
      if (this.autoView) {
        const h = Math.max(1, camera.position.y);
        const d = Math.min(h * 3 + 4, _v.y < -0.04 ? h / -_v.y : 3000);
        if (Math.abs(d - this.viewDist) > this.viewDist * 0.01) this._setFog(d);
      }
    };
    scene.add(sky);

    // Environment map: the same sky (plus the lit ground) baked into a PMREM cube map.
    this.pmrem = new PMREMGenerator(renderer);
    this.envScene = new Scene();
    this._hdriTex = new DataTexture(new Uint16Array(4), 1, 1, RGBAFormat, HalfFloatType);
    this._hdriTex.needsUpdate = true;
    this._hdriReady = false;
    this.envU = {
      ...this.skyU,
      uGroundRad: { value: new Color() },
      uHdri: { value: this._hdriTex },
      uHdriK: { value: 0 },
      uHdriXf: { value: new Vector3(1, 0, 1) },
    };
    this.envScene.add(
      new Mesh(
        new BoxGeometry(10, 10, 10),
        new ShaderMaterial({
          defines: { ENV_BAKE: '', CLOUD_OCT: this.lowQuality ? 3 : 5 },
          uniforms: this.envU,
          vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: SKY_FRAG,
          side: BackSide,
          depthWrite: false,
          depthTest: false,
        }),
      ),
    );
    this.envRT = null;
    this._envDirty = true;
    this._envT = -1;
    this._envKey = '';

    this.snowfall = makeSnowfall(extent);
    scene.add(this.snowfall);

    this.grass = new Color();
    this.season = seasonAt(2026.92);
    this.setTimeOfDay('day', true);
    this._setFog(this.viewDist);
    this._bakeEnv();
    if (hdri) this.loadHDRI(typeof hdri === 'string' ? hdri : HDRI_URL);
  }

  /**
   * Load an equirectangular .hdr sky for the golden-hour environment light (see HDRI_URL). The sun
   * is found (brightest pixel), clipped out and aligned with the 'dusk' sun; the sky is scaled to
   * the procedural sky's brightness so the exposure tuning holds. Falls back silently to the
   * procedural sky if it cannot load.
   */
  loadHDRI(url) {
    new HDRLoader().setDataType(HalfFloatType).load(
      url,
      (tex, data) => {
        try {
          this._prepareHDRI(data.data, data.width, data.height);
        } catch (e) {
          console.warn('environment: HDRI unusable', e);
          return;
        }
        const old = this._hdriTex;
        tex.minFilter = tex.magFilter = LinearFilter;
        tex.generateMipmaps = false;
        tex.wrapS = RepeatWrapping;
        tex.wrapT = ClampToEdgeWrapping;
        tex.needsUpdate = true;
        this._hdriTex = tex;
        this.envU.uHdri.value = tex;
        old.dispose();
        this._hdriReady = true;
        this._apply(this.blend);
      },
      undefined,
      (e) => console.warn('environment: HDRI failed to load, using the procedural sky', e?.message || e),
    );
  }

  _prepareHDRI(px, W, H) {
    const f = DataUtils.fromHalfFloat;
    const lum = (i) => 0.2126 * f(px[i]) + 0.7152 * f(px[i + 1]) + 0.0722 * f(px[i + 2]);
    // the sun: brightest pixel in the upper half (row 0 is the top of the sky)
    let best = -1;
    let bi = 0;
    for (let y = 0; y < H / 2; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const l = lum(i);
        if (l > best) {
          best = l;
          bi = y * W + x;
        }
      }
    }
    const sx = bi % W;
    const sy = Math.floor(bi / W);
    const az = ((sx + 0.5) / W - 0.5) * Math.PI * 2; // atan2(z, x) of the sun
    // solid-angle weighted mean of the upper sky away from the sun (robust brightness)
    const sun = new Vector3(Math.cos(az), 0, Math.sin(az));
    let sum = 0;
    let wsum = 0;
    const dir = new Vector3();
    for (let y = 0; y < H / 2; y += 2) {
      const el = (0.5 - (y + 0.5) / H) * Math.PI;
      const ce = Math.cos(el);
      for (let x = 0; x < W; x += 2) {
        const a = ((x + 0.5) / W - 0.5) * Math.PI * 2;
        dir.set(ce * Math.cos(a), Math.sin(el), ce * Math.sin(a));
        if (dir.dot(sun) > 0.97 && el < 0.6) continue;
        sum += lum((y * W + x) * 4) * ce;
        wsum += ce;
      }
    }
    const mean = sum / Math.max(1e-6, wsum);
    // clip the sun disc (and its hot core): the directional light carries the sun
    const cap = DataUtils.toHalfFloat(mean * 14);
    for (let i = 0; i < px.length; i += 4) {
      if (px[i] > cap) px[i] = cap;
      if (px[i + 1] > cap) px[i + 1] = cap;
      if (px[i + 2] > cap) px[i + 2] = cap;
    }
    // the procedural golden-hour sky's mean over the same directions, for the brightness match
    const keep = this.cur;
    this.cur = this._clonePreset(TOD.dusk);
    let ps = 0;
    let pw = 0;
    for (let el = 0.02; el < Math.PI / 2; el += 0.08) {
      for (let a = 0; a < Math.PI * 2; a += 0.08) {
        dir.set(Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a));
        this._skyAt(dir, _c);
        ps += (0.2126 * _c.r + 0.7152 * _c.g + 0.0722 * _c.b) * Math.cos(el);
        pw += Math.cos(el);
      }
    }
    const want = this.cur.dir;
    const yaw = Math.atan2(want.z, want.x) - az;
    this.cur = keep;
    this._hdriXf = new Vector3(Math.cos(yaw), Math.sin(yaw), ps / pw / Math.max(1e-6, mean));
    this.envU.uHdriXf.value.copy(this._hdriXf);
    this.hdriInfo = { sunElevation: +(((0.5 - (sy + 0.5) / H) * 180)).toFixed(1), scale: +this._hdriXf.z.toFixed(4), mean };
  }

  _clonePreset(p) {
    const o = {
      sky: p.sky.map((c) => new Color(c)),
      dir: p.dir.isVector3 ? p.dir.clone() : new Vector3(...p.dir).normalize(),
    };
    for (const k of COLOR_KEYS) o[k] = new Color(p[k]);
    for (const k of NUM_KEYS) o[k] = p[k];
    return o;
  }

  setTimeOfDay(name, immediate = false) {
    if (!TOD[name]) return;
    this.todName = name;
    this.from = this._clonePreset(this.cur);
    this.to = this._clonePreset(TOD[name]);
    this.blend = immediate ? 1 : 0;
    this._apply(immediate ? 1 : 0);
    if (immediate) this._bakeEnv();
  }

  /** 'aces' (default) | 'agx' (punchy look) | 'neutral'; exposures are tuned for ACES */
  setToneMapping(name) {
    const t = TONE[name];
    if (t != null) this.renderer.toneMapping = t;
  }

  _apply(k) {
    const a = this.from;
    const b = this.to;
    const c = this.cur;
    const e = k * k * (3 - 2 * k);
    for (let i = 0; i < 4; i++) c.sky[i].copy(a.sky[i]).lerp(b.sky[i], e);
    for (const key of COLOR_KEYS) c[key].copy(a[key]).lerp(b[key], e);
    for (const key of NUM_KEYS) c[key] = a[key] + (b[key] - a[key]) * e;
    // swing the light around rather than through the zenith-less shortcut
    c.dir.copy(a.dir).lerp(b.dir, e);
    if (c.dir.lengthSq() < 1e-4) c.dir.set(0, 1, 0);
    c.dir.normalize();

    const s = this.skyU;
    s.uZenith.value.copy(c.sky[0]);
    s.uMid.value.copy(c.sky[1]);
    s.uHorizon.value.copy(c.sky[2]);
    s.uUnder.value.copy(c.sky[3]);
    s.uSkyI.value = c.skyI;
    s.uGlow.value.copy(c.glow);
    s.uGlowI.value = c.glowI;
    s.uDisc.value.copy(c.disc);
    s.uDiscI.value = c.discI;
    s.uDiscCos.value = Math.cos((c.discSize * Math.PI) / 180);
    s.uStars.value = c.stars;
    s.uCloud.value = c.clouds;
    s.uSunCol.value.copy(c.sun).multiplyScalar(c.sunI * Math.max(0.15, Math.min(1, c.dir.y * 2.5)));

    this.sun.color.copy(c.sun);
    this.sun.intensity = c.sunI;
    this.sun.shadow.intensity = c.shadowI;
    this.hemi.color.copy(c.hemiSky);
    this.hemi.groundColor.copy(c.hemiGround);
    this.hemi.intensity = c.hemiI;
    this.scene.environmentIntensity = c.envI;
    this.renderer.toneMappingExposure = c.exposure;
    U.uNight.value = c.night;
    U.uGlass.value.copy(c.glass);
    U.uSunDir.value.copy(c.dir);
    U.uSunColor.value.copy(c.sun).multiplyScalar(c.sunI / 3);
    U.uSkyTop.value.copy(c.sky[1]).lerp(c.sky[0], 0.35).multiplyScalar(c.skyI);
    U.uSkyHorizon.value.copy(c.sky[2]).multiplyScalar(c.skyI);
    const F = FOG_SKY;
    for (let i = 0; i < 4; i++) c.sky[i].toArray(F, i * 3);
    _c.copy(c.glow).multiplyScalar(c.glowI).toArray(F, 12);
    for (let i = 0; i < 15; i++) F[i] *= c.skyI;
    c.dir.toArray(F, 15);
    updateLampPools(c.night);
    if (this.envU) this.envU.uHdriK.value = this._hdriReady ? c.hdri : 0;
    this._placeSun();
    this._envDirty = true;
  }

  /**
   * Re-render the environment map from the current sky and ground light. Cheap (a 256² cube
   * and its prefiltered mips), done when the light changes, a few times a second during a
   * time-of-day transition.
   */
  _bakeEnv() {
    const c = this.cur;
    // radiance of the ground seen from above: albedo × (sun + sky light) / π, snow brightens it
    const snow = U.uSnow.value;
    _g.setRGB(0.2, 0.21, 0.17).lerp(_c.setRGB(0.62, 0.66, 0.72), snow * 0.75);
    const sunE = c.sunI * Math.max(0, c.dir.y) * 0.75 / Math.PI;
    _c.copy(c.sky[1]).lerp(c.sky[2], 0.5).multiplyScalar(c.skyI * 0.9);
    const gr = this.envU.uGroundRad.value;
    gr.setRGB(_g.r * (c.sun.r * sunE + _c.r), _g.g * (c.sun.g * sunE + _c.g), _g.b * (c.sun.b * sunE + _c.b));

    const prev = this.envRT;
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { size: 256 });
    this.scene.environment = this.envRT.texture;
    prev?.dispose();
    this._envDirty = false;
    this._envT = this.clock;
    this._envKey = `${snow.toFixed(2)}`;
  }

  /** Sky colour along a world direction (same model as the sky shader, minus disc, stars, clouds). */
  _skyAt(d, out) {
    const c = this.cur;
    const y = d.y;
    if (y >= 0) {
      out.copy(c.sky[2]).lerp(c.sky[1], smooth(0, 0.25, y));
      out.lerp(c.sky[0], smooth(0.2, 0.9, y));
    } else {
      out.copy(c.sky[2]).lerp(_c.copy(c.sky[2]).lerp(c.sky[1], 0.55), smooth(0, -0.25, y));
      out.lerp(c.sky[3], smooth(-0.3, -0.85, y));
    }
    const sd = Math.max(0, d.dot(c.dir));
    const hz = 1 - smooth(0, 0.7, Math.abs(y));
    const g = c.glowI * (Math.pow(sd, 5) * (0.25 + 0.75 * hz) + Math.pow(sd, 40) * 0.8);
    out.r += c.glow.r * g;
    out.g += c.glow.g * g;
    out.b += c.glow.b * g;
    return out.multiplyScalar(c.skyI);
  }

  /**
   * Distance from the camera to what it is looking at (orbit radius, or the chase distance).
   * Fog stays faint over the whole island in the overview and closes in at street level.
   * setViewDistance(null) (the default) estimates it from the camera height and view ray.
   */
  setViewDistance(d) {
    this.autoView = d == null;
    if (d != null) this._setFog(d);
  }

  _setFog(d) {
    d = Math.max(1, d || 1);
    this.viewDist = d;
    const t = smooth(Math.log(14), Math.log(150), Math.log(d));
    const haze = this.haze;
    // street level: starts ~two dozen metres out, ~35% at 150 m (aerial perspective)
    const nearS = 14 + d * 0.6;
    const farS = nearS + Math.max(40, 150 - nearS) / fogX(0.35 * haze);
    // overview: clear in front, ≤ ~16% at the island's far edge
    const nearO = Math.max(1, d - 70);
    const farO = nearO + (d + 110 - nearO) / fogX(0.16 * haze);
    this.fog.near = nearS + (nearO - nearS) * t;
    this.fog.far = farS + (farO - farS) * t;
  }

  /**
   * Game view: fit the sun's shadow camera to a tight box (half-size `extent` metres) around the
   * player, pushed ahead along the camera's view so most of the box is in front of the camera.
   * Call every frame; the shadow map is then re-rendered every frame (moving cars and people cast
   * shadows) and the box is snapped to whole shadow-map texels so the edges never shimmer.
   * followShadow(null), or simply not calling it for a few frames, restores the whole-island fit.
   * Returns true when the shadow camera moved.
   */
  followShadow(x, z, extent = 36) {
    if (x == null || !Number.isFinite(x)) {
      if (!this.following) return false;
      this.following = false;
      this.shadowCenter.set(0, 0, 0);
      this.shadowExtent = this.extent;
      this._setMapSize(this.shadowSize);
      this._fitShadow();
      return true;
    }
    // a high camera (the game's intro descent) sees more ground: grow the box with its height,
    // in 4 m steps so it is not refitted every frame
    const lift = Math.min(this.extent, Math.ceil(((this._camH - 8) * 1.4) / 4) * 4);
    const e = Math.max(4, extent, lift);
    this._followT = performance.now();
    const ahead = e * 0.42;
    const cx = x + this._camFwd.x * ahead;
    const cz = z + this._camFwd.y * ahead;
    const refit = !this.following || Math.abs(e - this.shadowExtent) > 0.01;
    if (!this.following) this._setMapSize(this.followSize);
    this.following = true;
    this.shadowExtent = e;
    this.shadowCenter.set(cx, 0, cz);
    if (refit) this._fitShadow();
    else this._placeSun();
    this.renderer.shadowMap.needsUpdate = true;
    return true;
  }

  _setMapSize(n) {
    if (n === this._mapSize) return;
    this._mapSize = n;
    const sh = this.sun.shadow;
    sh.mapSize.set(n, n);
    sh.map?.dispose();
    sh.map = null; // re-created at the new size on the next shadow render
    this.renderer.shadowMap.needsUpdate = true;
  }

  _fitShadow() {
    const e = this.shadowExtent;
    const cam = this.sun.shadow.camera;
    cam.left = -e;
    cam.right = e;
    cam.top = e;
    cam.bottom = -e;
    cam.far = this.following ? 220 : 300;
    cam.updateProjectionMatrix();
    const texel = (2 * e) / this._mapSize;
    // penumbra ≈ 5 cm (soft contact edges), within what the 5 rotated PCF taps can blur cleanly
    this.sun.shadow.radius = Math.min(3, Math.max(1.2, 0.05 / texel));
    this.sun.shadow.normalBias = Math.max(0.012, texel * 0.9);
    this.sun.shadow.bias = -(texel * 0.6 + 0.004) / (cam.far - cam.near);
    this._placeSun();
  }

  _placeSun() {
    const dir = this.cur.dir;
    const c = this.shadowCenter;
    // snap the box centre to whole shadow-map texels in the light's view plane
    const texel = (2 * this.shadowExtent) / this._mapSize;
    _x.crossVectors(_up, dir);
    if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0);
    _x.normalize();
    _y.crossVectors(dir, _x).normalize();
    const px = Math.round(c.dot(_x) / texel) * texel;
    const py = Math.round(c.dot(_y) / texel) * texel;
    const pz = c.dot(dir);
    _v.copy(_x).multiplyScalar(px).addScaledVector(_y, py).addScaledVector(dir, pz);
    this.sun.target.position.copy(_v);
    this.sun.position.copy(_v).addScaledVector(dir, this.following ? 110 : 140);
    this.sun.target.updateMatrixWorld();
    this.sun.updateMatrixWorld();
    // snowfall follows the shadow box (denser around the player in the game view)
    const su = this.snowfall?.material.uniforms;
    if (su) {
      su.uCenter.value.set(this.following ? c.x : 0, this.following ? c.z : 0);
      if (this.following) su.uHalf.value.set(this.shadowExtent, this.shadowExtent);
      else su.uHalf.value.set(this.extent * 1.1, this.extent * 0.8);
    }
  }

  /** Returns true when the shadow map needs re-rendering (light moved, or the game view ended). */
  update(dt, time) {
    this.clock += dt;
    let moving = false;
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 1.6);
      this._apply(this.blend);
      moving = true;
    }
    // the game stopped calling followShadow: back to the whole island
    if (this.following && performance.now() - this._followT > 400) {
      this.followShadow(null);
      moving = true;
    }
    const s = this.season;
    if (this._envKey !== `${U.uSnow.value.toFixed(2)}`) this._envDirty = true;
    if (this._envDirty && (this.blend >= 1 || this.clock - this._envT > 0.12)) this._bakeEnv();
    const su = this.snowfall.material.uniforms;
    su.uTime.value = time;
    const fall = Math.max(0, s.snow - 0.15) * (s.month > 10.5 || s.month < 3.2 ? 1 : 0);
    su.uOpacity.value += (fall - su.uOpacity.value) * Math.min(1, dt * 3);
    su.uScale.value = this.renderer.getPixelRatio();
    this.snowfall.visible = su.uOpacity.value > 0.02;
    this.skyU.uTime.value = time;
    // winter air is hazier
    const haze = 1 + 0.35 * s.snow;
    if (Math.abs(haze - this.haze) > 1e-3) {
      this.haze = haze;
      this._setFog(this.viewDist);
    }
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

  /** Street-lamp light pools (see materials.js setLampPools): lamp head positions, [x, z] or [x, y, z]. */
  setLampPools(points, opts) {
    setLampPools(points, opts);
  }

  /** The time-of-day presets (tweak a value, then setTimeOfDay(name, true) to see it). */
  get presets() {
    return TOD;
  }

  get isNight() {
    return this.cur.night > 0.5;
  }

  dispose() {
    this.envRT?.dispose();
    this.pmrem.dispose();
  }
}

function makeSnowfall(extent) {
  const n = 2600;
  const pos = new Float32Array(n * 3);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = rnd() * 2 - 1;
    pos[i * 3 + 1] = rnd() * 40;
    pos[i * 3 + 2] = rnd() * 2 - 1;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  const m = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uScale: { value: 1 },
      uCenter: { value: new Vector2(0, 0) },
      uHalf: { value: new Vector2(extent * 1.1, extent * 0.8) },
    },
    // positions are unit-box coordinates, spread over the current snow box
    vertexShader: `uniform float uTime; uniform float uScale; uniform vec2 uCenter; uniform vec2 uHalf; varying float vA;
      void main(){
        vec3 p = vec3(uCenter.x + position.x * uHalf.x, position.y, uCenter.y + position.z * uHalf.y);
        float sp = 1.3 + fract(position.x * 37.0) * 1.2;
        p.y = mod(p.y - uTime * sp, 40.0) - 2.0;
        p.x += sin(uTime * 0.7 + p.y * 0.3 + position.z * 9.0) * 0.8;
        p.z += cos(uTime * 0.5 + p.y * 0.2 + position.x * 9.0) * 0.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uScale * 90.0 / -mv.z, 1.0, 7.0);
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
