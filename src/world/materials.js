// Shared materials and the global uniforms that drive seasons, time of day and animation.
// Every material that should react to the world (snow, night, autumn) is built here so a
// single uniform update re-skins the whole city at zero cost.
//
// Physically based: everything is lit by the sun plus the sky environment map (Environment puts
// it on scene.environment), so roughness / metalness / fresnel do the work. Surface detail is
// procedural and mapped in world space from two small tileable textures generated at startup
// (mipmapped, so it never aliases): brick coursing and stone blocks for masonry, poured-concrete
// panel seams, rain streaks, roof grit, asphalt aggregate, with matching roughness variation and
// bump. Glass is a coated dielectric that mirrors the sky and glows from inside at night; water
// has moving normals, depth colour, bank foam and real sky reflections.
import {
  Color,
  Vector3,
  Vector4,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  MeshBasicMaterial,
  DataTexture,
  Texture,
  RedFormat,
  RGBAFormat,
  UnsignedByteType,
  LinearFilter,
  LinearMipmapLinearFilter,
  ClampToEdgeWrapping,
  RepeatWrapping,
  ShaderChunk,
  ShaderLib,
  TextureLoader,
  ImageBitmapLoader,
  SRGBColorSpace,
} from 'three';

/** Shared render flags (set while the water renders its mirrored view). */
export const RENDER_STATE = { reflecting: false };

export const U = {
  uTime: { value: 0 },
  uSnow: { value: 0 }, // 0..1 snow cover on up-facing surfaces
  uAutumn: { value: 0 }, // 0..1 leaf colour shift
  uLeaves: { value: 1 }, // 0..1 leaf volume on deciduous trees
  uBloom: { value: 0 }, // 0..1 spring blossom
  uFreeze: { value: 0 }, // 0..1 ice on water
  uNight: { value: 0 }, // 0..1 window glow
  uGlass: { value: new Color('#3c4a5a') },
  uSnowColor: { value: new Color('#f3f6fa') },
  // sky + sun, kept in step by the Environment
  uSkyTop: { value: new Color('#6fa6dc') },
  uSkyHorizon: { value: new Color('#e3eef5') },
  uSunDir: { value: new Vector3(0.5, 0.85, 0.45).normalize() }, // world, towards the sun (or moon)
  uSunColor: { value: new Color('#fff1db') },
  uGround: { value: 0 }, // world height of the ground plane (contact darkening reference)
  // water bed depth (see setWaterBed); without it the water uses a mid depth everywhere
  uWaterBed: { value: null },
  uWaterBedOn: { value: 0 },
  uWaterBox: { value: new Vector4(-95, -70, 190, 140) }, // minX, minZ, sizeX, sizeZ
  // procedural detail textures (see detailTextures)
  tNoise: { value: null },
  tFacade: { value: null },
};

// ---- street-lamp light pools --------------------------------------------------------------------
// Every lamp's light on the ground is baked from above into one small texture (setLampPools), and
// every lit material (standard, physical, lambert, phong, toon: buildings, roads, terrain, cars,
// people) adds it as diffuse light at its world position: no extra draw calls, one texture fetch.
// The light comes from overhead, so floors get the full pool, walls and people a part of it, and
// things above the lamp heads none. It fades in with the night (updateLampPools).
const LAMP_BOX = new Float32Array([0, 0, 0, 0]); // minX, minZ, 1 / sizeX, 1 / sizeZ
const LAMP_K = new Float32Array([0, 6.3, 1, 0]); // strength now, lamp head height, base strength
const lampTex = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
lampTex.magFilter = LinearFilter;
lampTex.minFilter = LinearMipmapLinearFilter;
lampTex.generateMipmaps = true;
lampTex.wrapS = lampTex.wrapT = ClampToEdgeWrapping;
lampTex.needsUpdate = true;
// three clones built-in material uniforms per program; keep this one texture shared
lampTex.clone = function () {
  return this;
};
const LAMP_PARS = /* glsl */ `
uniform sampler2D mqLampTex;
uniform vec4 mqLampBox;
uniform vec4 mqLampK;
`;
const LAMP_LIGHT = /* glsl */ `
#if !defined( MQ_NO_LAMPS )
if ( mqLampK.x > 0.001 ) {
  vec3 lpW = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
  vec2 lUv = ( lpW.xz - mqLampBox.xy ) * mqLampBox.zw;
  if ( lUv.x > 0.0 && lUv.y > 0.0 && lUv.x < 1.0 && lUv.y < 1.0 ) {
    vec4 lT = texture2D( mqLampTex, lUv );
    float lH = lpW.y - ( lT.a * 40.0 - 10.0 ); // height above the lamps' ground
    float lFade = smoothstep( mqLampK.y + 0.4, mqLampK.y * 0.6, lH ) * smoothstep( -1.5, -0.2, lH );
    vec3 lN = ( vec4( normal, 0.0 ) * viewMatrix ).xyz;
    float lCos = mix( 0.32, 1.0, clamp( lN.y, 0.0, 1.0 ) ) * smoothstep( -0.75, -0.1, lN.y );
    reflectedLight.directDiffuse += lT.rgb * ( 2.0 * mqLampK.x * lFade * lCos ) * BRDF_Lambert( material.diffuseColor );
  }
}
#endif
`;
if (!ShaderChunk.lights_pars_begin.includes('mqLampTex')) {
  ShaderChunk.lights_pars_begin += LAMP_PARS;
  ShaderChunk.lights_fragment_end += LAMP_LIGHT;
  for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon']) {
    const u = ShaderLib[k]?.uniforms;
    if (!u) continue;
    u.mqLampTex = { value: lampTex };
    u.mqLampBox = { value: LAMP_BOX };
    u.mqLampK = { value: LAMP_K };
  }
}

/**
 * Light pools under street lamps. points: [x, z] | [x, y, z] | [x, y, z, strength] | {x, y, z, s},
 * the position of each lamp HEAD over the ground (y = the ground height there, default 0).
 * radius: pool radius in metres; height: lamp head height above the ground (light stops there).
 * Call again whenever the set of lamps changes; [] or null turns the pools off.
 */
export function setLampPools(points, { radius = 6.5, color = '#ffb46b', height = 6.3, strength = 5, texel = 0.3 } = {}) {
  const list = (points || []).map((p) => {
    if (Array.isArray(p)) return p.length === 2 ? [p[0], 0, p[1], 1] : [p[0], p[1] ?? 0, p[2], p[3] ?? 1];
    return [p.x, p.y ?? 0, p.z, p.s ?? 1];
  }).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[2]));
  LAMP_K[1] = height;
  LAMP_K[2] = list.length ? strength : 0;
  if (!list.length) {
    LAMP_K[0] = 0;
    return;
  }
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, , z] of list) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  x0 -= radius + 1; z0 -= radius + 1; x1 += radius + 1; z1 += radius + 1;
  const W = Math.min(1024, Math.max(16, Math.ceil((x1 - x0) / texel)));
  const H = Math.min(1024, Math.max(16, Math.ceil((z1 - z0) / texel)));
  const sx = (x1 - x0) / W;
  const sz = (z1 - z0) / H;
  const acc = new Float32Array(W * H);
  const base = new Float32Array(W * H);
  const wmax = new Float32Array(W * H);
  // pool profile: a bright core under the head (1 / (1 + (d / s)²)) that dies out at the radius
  const s2 = (radius * 0.4) ** 2;
  const r2 = radius * radius;
  for (const [x, y, z, k] of list) {
    const i0 = Math.max(0, Math.floor((x - radius - x0) / sx));
    const i1 = Math.min(W - 1, Math.ceil((x + radius - x0) / sx));
    const j0 = Math.max(0, Math.floor((z - radius - z0) / sz));
    const j1 = Math.min(H - 1, Math.ceil((z + radius - z0) / sz));
    for (let j = j0; j <= j1; j++) {
      const dz = z0 + (j + 0.5) * sz - z;
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + (i + 0.5) * sx - x;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r2) continue;
        const win = (1 - d2 / r2) ** 2;
        const v = (k * win) / (1 + d2 / s2);
        const n = j * W + i;
        acc[n] += v;
        if (v > wmax[n]) {
          wmax[n] = v;
          base[n] = y;
        }
      }
    }
  }
  const c = new Color(color);
  const data = new Uint8Array(W * H * 4);
  for (let n = 0; n < W * H; n++) {
    const v = Math.min(1, acc[n] * 0.5); // stored halved: overlapping pools reach 2×
    data[n * 4] = Math.round(c.r * v * 255);
    data[n * 4 + 1] = Math.round(c.g * v * 255);
    data[n * 4 + 2] = Math.round(c.b * v * 255);
    data[n * 4 + 3] = Math.round(Math.min(1, Math.max(0, (base[n] + 10) / 40)) * 255);
  }
  if (lampTex.image.width !== W || lampTex.image.height !== H) lampTex.dispose();
  lampTex.image = { data, width: W, height: H };
  lampTex.needsUpdate = true;
  LAMP_BOX[0] = x0;
  LAMP_BOX[1] = z0;
  LAMP_BOX[2] = 1 / (x1 - x0);
  LAMP_BOX[3] = 1 / (z1 - z0);
  updateLampPools(U.uNight.value);
}

/** Lamp brightness for a night amount (0 day .. 1 night); the Environment calls this. */
export function updateLampPools(night) {
  const t = Math.min(1, Math.max(0, (night - 0.3) / 0.6));
  LAMP_K[0] = LAMP_K[2] * t * t * (3 - 2 * t);
}

// ---- procedural detail textures -----------------------------------------------------------------
// tNoise (256², tiles every few metres, wraps): R broad blotches, G medium mottling, B fine grain,
// A vertical streaks. tFacade (256² = 1 m × 0.9 m of wall): R brick face mask (0 in the mortar,
// bevelled), G per-brick tone, B stone-block mask, A per-block tone.
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function latticeNoise(n, px, py, seed) {
  // tileable value noise on an n×n image with px×py lattice cells
  const r = rng(seed);
  const lat = new Float32Array(px * py);
  for (let i = 0; i < lat.length; i++) lat[i] = r();
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * py;
    const iy = Math.floor(fy);
    let ty = fy - iy;
    ty = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * px;
      const ix = Math.floor(fx);
      let tx = fx - ix;
      tx = tx * tx * (3 - 2 * tx);
      const x0 = ix % px, x1 = (ix + 1) % px, y0 = iy % py, y1 = (iy + 1) % py;
      const a = lat[y0 * px + x0], b = lat[y0 * px + x1], c = lat[y1 * px + x0], d = lat[y1 * px + x1];
      out[y * n + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
  }
  return out;
}
function fbmTex(n, base, octaves, seed, sx = 1, sy = 1) {
  const out = new Float32Array(n * n);
  let amp = 0.5, tot = 0;
  for (let o = 0; o < octaves; o++) {
    const p = base << o;
    const l = latticeNoise(n, Math.max(1, Math.round(p * sx)), Math.max(1, Math.round(p * sy)), seed + o * 101);
    for (let i = 0; i < out.length; i++) out[i] += l[i] * amp;
    tot += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function toTex(n, chans) {
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    for (let c = 0; c < 4; c++) data[i * 4 + c] = Math.max(0, Math.min(255, Math.round(chans[c][i] * 255)));
  }
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
function stretch(a, lo, hi) {
  // remap fbm (which clusters round 0.5) to fill 0..1
  for (let i = 0; i < a.length; i++) a[i] = Math.min(1, Math.max(0, (a[i] - lo) / (hi - lo)));
  return a;
}
export function detailTextures() {
  if (U.tNoise.value) return { noise: U.tNoise.value, facade: U.tFacade.value };
  const N = 256;
  const broad = stretch(fbmTex(N, 2, 4, 7), 0.25, 0.75);
  const mid = stretch(fbmTex(N, 8, 4, 31), 0.25, 0.75);
  const grain = stretch(fbmTex(N, 64, 2, 57), 0.2, 0.8);
  const streak = stretch(fbmTex(N, 4, 4, 83, 6, 0.5), 0.25, 0.75); // long vertical streaks
  U.tNoise.value = toTex(N, [broad, mid, grain, streak]);

  // masonry: bricks 0.25 × 0.075 m (running bond), blocks 0.5 × 0.3 m, on a 1 m × 0.9 m tile
  const brick = new Float32Array(N * N), btone = new Float32Array(N * N);
  const block = new Float32Array(N * N), ktone = new Float32Array(N * N);
  const r = rng(99);
  const bTone = Array.from({ length: 12 * 4 }, () => r());
  const kTone = Array.from({ length: 3 * 2 }, () => r());
  const bevel = (d, w) => Math.min(1, Math.max(0, d / w));
  for (let y = 0; y < N; y++) {
    const vy = (y / N) * 0.9;
    const row = Math.floor(vy / 0.075);
    const fy = vy - row * 0.075;
    const krow = Math.floor(vy / 0.3);
    const ky = vy - krow * 0.3;
    for (let x = 0; x < N; x++) {
      const ux = x / N;
      const bx = (ux + (row % 2) * 0.125 + 1) % 1;
      const col = Math.floor(bx / 0.25);
      const fx = bx - col * 0.25;
      const de = Math.min(fx, 0.25 - fx, fy, 0.075 - fy); // distance to the brick's edge
      const i = y * N + x;
      brick[i] = bevel(de - 0.0045, 0.004);
      btone[i] = bTone[row * 4 + col];
      const kx = (ux + (krow % 2) * 0.25 + 1) % 1;
      const kcol = Math.floor(kx / 0.5);
      const fkx = kx - kcol * 0.5;
      const dk = Math.min(fkx, 0.5 - fkx, ky, 0.3 - ky);
      block[i] = bevel(dk - 0.004, 0.01);
      ktone[i] = kTone[krow * 2 + kcol];
    }
  }
  U.tFacade.value = toTex(N, [brick, btone, block, ktone]);
  return { noise: U.tNoise.value, facade: U.tFacade.value };
}

const HASH = /* glsl */ `
float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`;

// Bump mapping from a height (metres) defined in screen space: three's perturbNormalArb with the
// height's own derivatives. surfPos and normal in view space.
const BUMP = /* glsl */ `
#ifndef MQ_BUMP_DEF
#define MQ_BUMP_DEF
vec3 mqBump( vec3 surfPos, vec3 n, float h ) {
  vec3 sx = dFdx( surfPos ), sy = dFdy( surfPos );
  vec3 r1 = cross( sy, n ), r2 = cross( n, sx );
  float det = dot( sx, r1 );
  vec2 dh = vec2( dFdx( h ), dFdy( h ) );
  vec3 g = sign( det ) * ( dh.x * r1 + dh.y * r2 );
  return normalize( abs( det ) * n - g );
}
#endif
`;

// The environment map is open sky down to the horizon, but from the street the lower sky is
// hidden by buildings and trees: darken reflections that look near or below the horizon.
const HORIZON_OCCLUSION = (lo) => /* glsl */ `#include <lights_fragment_maps>
  {
    vec3 hoR = ( vec4( reflect( - geometryViewDir, geometryNormal ), 0.0 ) * viewMatrix ).xyz;
    radiance *= mix( ${lo.toFixed(2)}, 1.0, smoothstep( -0.02, 0.32, hoR.y ) );
  }`;

// World-space normal that survives non-uniform instance scale (same trick three uses).
const WORLD_NORMAL_VERT = /* glsl */ `
  vec3 wN = objectNormal;
  #ifdef USE_INSTANCING
    mat3 wIm = mat3( instanceMatrix );
    wN /= vec3( dot( wIm[0], wIm[0] ), dot( wIm[1], wIm[1] ), dot( wIm[2], wIm[2] ) );
    wN = wIm * wN;
  #endif
  mat3 wMm = mat3( modelMatrix );
  wN /= vec3( dot( wMm[0], wMm[0] ), dot( wMm[1], wMm[1] ), dot( wMm[2], wMm[2] ) );
  vWN = normalize( wMm * wN );
  vec4 wP = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    wP = instanceMatrix * wP;
  #endif
  vWP = ( modelMatrix * wP ).xyz;
`;

// Ambient occlusion term (mqAO, computed in color_fragment) applied to the lighting: fully on the
// ambient light, half on direct light, so sunlit walls keep their brightness.
const APPLY_AO = /* glsl */ `#include <aomap_fragment>
  reflectedLight.indirectDiffuse *= mqAO;
  reflectedLight.indirectSpecular *= mqAO;
  reflectedLight.directDiffuse *= mix( 1.0, mqAO, 0.5 );`;

function addUniforms(shader, names) {
  for (const n of names) shader.uniforms[n] = U[n];
}

/**
 * Standard material with snow that settles on up-facing surfaces, plus the procedural surface
 * detail described above (masonry / panels / streaks on building walls, grit on roofs, mottling
 * everywhere).
 * snowLo/snowHi: world normal.y range over which snow fades in.
 * snowMul: scales snow (roads are plowed, so they get less).
 * paving: ground slabs (asphalt when dark, stone flags when light) instead of walls.
 */
export function makeStd({
  roughness = 0.88,
  metalness = 0,
  snowLo = 0.55,
  snowHi = 0.85,
  snowMul = 1,
  vertexColors = false,
  color = '#ffffff',
  flat = false,
  paving = false,
  detail = true,
} = {}) {
  detailTextures();
  const m = new MeshStandardMaterial({ color, roughness, metalness, flatShading: flat, vertexColors });
  // Put the defines on the material itself, not only on the shader in onBeforeCompile: three keys
  // programs by material.defines, and onBeforeCompile writes into that same object, so a key taken
  // before the first compile would miss them and the next key (e.g. after the sky light is
  // re-baked) would differ, recompiling the city's biggest shaders mid-frame.
  if (paving) m.defines.MQ_PAVING = '';
  if (detail) m.defines.MQ_DETAIL = '';
  m.onBeforeCompile = (shader) => {
    addUniforms(shader, ['uSnow', 'uSnowColor', 'uGround']);
    shader.uniforms.mqNoiseTex = U.tNoise;
    shader.uniforms.mqFacadeTex = U.tFacade;
    shader.uniforms.uSnowLo = { value: snowLo };
    shader.uniforms.uSnowHi = { value: snowHi };
    shader.uniforms.uSnowMul = { value: snowMul };
    shader.defines = shader.defines || {};
    if (paving) shader.defines.MQ_PAVING = '';
    if (detail) shader.defines.MQ_DETAIL = '';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWN;\nvarying vec3 vWP;\nvarying float vInstVar;\nvarying float vBig;\nvarying float vInstH;\n' + HASH)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        ${WORLD_NORMAL_VERT}
        #ifdef USE_INSTANCING
          // big masses (building blocks, slabs) get a per-building tint nudge and wall detail;
          // pieces of one building share their centre, so stacked blocks match
          vec3 iS = vec3( length( instanceMatrix[0].xyz ), length( instanceMatrix[1].xyz ), length( instanceMatrix[2].xyz ) );
          float big = smoothstep( 2.0, 7.0, max( iS.x, iS.z ) ) * smoothstep( 1.2, 4.0, iS.y );
          vInstH = hash21( floor( instanceMatrix[3].xz * 0.5 ) + 0.5 );
          vInstVar = ( vInstH - 0.5 ) * big;
          vBig = smoothstep( 1.2, 3.5, max( iS.x, iS.z ) ) * smoothstep( 0.9, 2.5, iS.y );
        #else
          vInstVar = 0.0;
          vInstH = 0.5;
          vBig = 0.0;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWN; varying vec3 vWP; varying float vInstVar; varying float vBig; varying float vInstH;
        uniform float uSnow; uniform vec3 uSnowColor; uniform float uSnowLo; uniform float uSnowHi; uniform float uSnowMul;
        uniform float uGround; uniform sampler2D mqNoiseTex; uniform sampler2D mqFacadeTex;
        float mqAO; float mqRough; float mqBumpH;
        ${HASH}
        ${BUMP}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        mqRough = -1.0;
        mqBumpH = 0.0;
        float mqUp = smoothstep( uSnowLo, uSnowHi, vWN.y );
        float mqSn = hash21( floor( vWP.xz * 1.7 ) );
        float mqCover = clamp( uSnow * uSnowMul * 1.25 - mqSn * 0.25 * ( 1.0 - uSnow ), 0.0, 1.0 ) * mqUp;
        float mqWall = 1.0 - abs( vWN.y );
        float mqH = max( vWP.y - uGround, 0.0 );
        // slow tint drift across the city and a per-building nudge
        vec4 mqNz = texture2D( mqNoiseTex, vWP.xz * 0.012 + 0.31 );
        float mqN = mqNz.r - 0.5;
        float mqVar = ( mqN * 0.08 + vInstVar * 0.1 ) * ( 1.0 - mqCover );
        diffuseColor.rgb *= ( 1.0 + mqVar ) * vec3( 1.0 + mqN * 0.03, 1.0, 1.0 - mqN * 0.03 );
        #ifdef MQ_DETAIL
        {
          vec3 base = diffuseColor.rgb;
          float lum = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) );
          // wall coordinates: along the face horizontally, height up
          float wallW = smoothstep( 0.7, 0.4, abs( vWN.y ) );
          vec2 wuv = vec2( abs( vWN.x ) > abs( vWN.z ) ? vWP.z : vWP.x, vWP.y );
          vec2 fwm = fwidth( wuv );
          float px = max( fwm.x, fwm.y ); // metres per pixel
          #ifndef MQ_PAVING
            // masonry for warm, saturated, not-too-light walls of buildings; concrete panels or
            // stone blocks for half of the light ones; everything else is rendered plaster
            float warm = smoothstep( 1.35, 2.2, base.r / ( base.g + 0.015 ) ) * smoothstep( 0.42, 0.18, lum );
            float brickW = vBig * wallW * warm;
            float lightW = vBig * wallW * ( 1.0 - warm ) * smoothstep( 0.16, 0.36, lum );
            float panelW = lightW * step( 0.45, fract( vInstH * 3.71 ) );
            float stoneW = lightW * ( 1.0 - step( 0.45, fract( vInstH * 3.71 ) ) ) * step( 0.6, fract( vInstH * 7.13 ) );
            vec4 fa = texture2D( mqFacadeTex, wuv / vec2( 1.0, 0.9 ) );
            // bricks: per-brick tone, lighter mortar joints, recessed
            vec3 brickC = base * ( 0.8 + 0.4 * fa.g ) * vec3( 1.0, 0.97 + 0.06 * fa.g, 0.95 );
            brickC = mix( vec3( 0.36, 0.34, 0.31 ) * ( 0.8 + 0.4 * mqNz.g ), brickC, fa.r );
            diffuseColor.rgb = mix( diffuseColor.rgb, brickC, brickW );
            mqBumpH += ( fa.r - 1.0 ) * 0.008 * brickW;
            // stone blocks (ashlar)
            vec4 fb = texture2D( mqFacadeTex, wuv / vec2( 2.0, 1.8 ) );
            vec3 stoneC = base * ( 0.9 + 0.2 * fb.a ) * mix( vec3( 0.82 ), vec3( 1.0 ), fb.b );
            diffuseColor.rgb = mix( diffuseColor.rgb, stoneC, stoneW );
            mqBumpH += ( fb.b - 1.0 ) * 0.012 * stoneW;
            // poured-concrete panels 3 × 1.5 m: seams, per-panel tone, form-tie dots
            vec2 pu = wuv / vec2( 3.0, 1.5 );
            vec2 pc = floor( pu );
            vec2 dm = ( 0.5 - abs( fract( pu ) - 0.5 ) ) * vec2( 3.0, 1.5 );
            float seam = ( 1.0 - smoothstep( 0.006, 0.006 + px * 1.5, min( dm.x, dm.y ) ) ) * ( 1.0 - smoothstep( 0.03, 0.09, px ) );
            vec2 tp = fract( wuv / vec2( 0.75, 0.5 ) ) - 0.5;
            float tie = ( 1.0 - smoothstep( 0.012, 0.012 + px * 1.5, length( tp * vec2( 0.75, 0.5 ) ) ) ) * ( 1.0 - smoothstep( 0.01, 0.03, px ) );
            float ptone = hash21( pc + vInstH * 31.0 ) - 0.5;
            vec3 panelC = base * ( 1.0 + ptone * 0.09 ) * ( 0.94 + 0.12 * mqNz.g );
            panelC *= 1.0 - 0.45 * seam - 0.3 * tie;
            diffuseColor.rgb = mix( diffuseColor.rgb, panelC, panelW );
            mqBumpH -= ( seam * 0.01 + tie * 0.006 ) * panelW;
            // rain streaks and grime on every building wall, heavier near the ground
            float streak = texture2D( mqNoiseTex, vec2( wuv.x * 0.37, wuv.y * 0.045 ) ).a;
            float dirt = smoothstep( 0.45, 0.95, streak ) * 0.16 + ( 1.0 - smoothstep( 0.0, 0.7, mqH ) ) * 0.1;
            diffuseColor.rgb *= 1.0 - dirt * vBig * wallW;
            // plaster / render: fine mottling
            diffuseColor.rgb *= 1.0 + ( mqNz.g - 0.5 ) * 0.07 * wallW;
            mqRough = mix( 0.9, 0.96, 1.0 - fa.r ) * brickW + ( 0.82 + 0.1 * mqNz.g ) * ( 1.0 - brickW );
            mqRough = mix( mqRough, 0.95, seam * panelW );
            // roofs of buildings: grit and patching
            float roofW = vBig * smoothstep( 0.6, 0.9, vWN.y );
            vec4 rg = texture2D( mqNoiseTex, vWP.xz * 0.5 );
            diffuseColor.rgb *= 1.0 + ( ( rg.b - 0.5 ) * 0.22 + ( rg.r - 0.5 ) * 0.12 ) * roofW;
            mqRough = mix( mqRough, 0.96, roofW );
            mqBumpH += ( rg.b - 0.5 ) * 0.004 * roofW;
          #else
            // ground slabs: dark = asphalt (aggregate, patches, a sheen where worn); light =
            // stone flags with joints
            vec4 g1 = texture2D( mqNoiseTex, vWP.xz * 0.9 );
            vec4 g2 = texture2D( mqNoiseTex, vWP.xz * 0.07 + 0.5 );
            float asph = smoothstep( 0.2, 0.08, lum );
            vec3 aC = base * ( 0.78 + 0.44 * g1.b ) * ( 0.88 + 0.24 * g2.r );
            float flagsW = ( 1.0 - asph ) * ( 1.0 - mqCover );
            vec2 fu = vWP.xz / 0.6;
            vec2 fd = ( 0.5 - abs( fract( fu ) - 0.5 ) ) * 0.6;
            float joint = ( 1.0 - smoothstep( 0.004, 0.004 + px * 1.5, min( fd.x, fd.y ) ) ) * ( 1.0 - smoothstep( 0.02, 0.06, px ) );
            vec3 fC = base * ( 0.92 + 0.16 * hash21( floor( fu ) ) ) * ( 0.94 + 0.12 * g2.g ) * ( 1.0 - 0.35 * joint );
            diffuseColor.rgb = mix( fC, aC, asph ) * ( 1.0 - mqCover ) + diffuseColor.rgb * mqCover;
            mqRough = mix( 0.88 + 0.08 * g1.g, 0.86 - 0.18 * smoothstep( 0.55, 0.85, g2.r ) + 0.08 * g1.b, asph );
            mqBumpH += ( ( g1.b - 0.5 ) * 0.003 * asph - joint * 0.004 * flagsW );
          #endif
          // non-building props: gentle mottling only
          diffuseColor.rgb *= 1.0 + ( mqNz.g - 0.5 ) * 0.05 * ( 1.0 - vBig );
        }
        #endif
        diffuseColor.rgb = mix( diffuseColor.rgb, uSnowColor, mqCover );
        if ( mqCover > 0.01 ) mqRough = mix( mqRough < 0.0 ? roughness : mqRough, 0.7, mqCover );
        // facades: a touch darker at street level, catching more sky higher up
        diffuseColor.rgb *= mix( 1.0, mix( 0.94, 1.03, smoothstep( 0.5, 26.0, mqH ) ), mqWall );
        // contact darkening at the foot of walls and under overhangs / eaves
        mqAO = mix( 1.0, mix( 0.5, 1.0, smoothstep( 0.0, 1.3, mqH ) ), mqWall * mqWall );
        mqAO *= 1.0 - 0.32 * smoothstep( 0.3, 0.95, -vWN.y );`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if ( mqRough >= 0.0 ) roughnessFactor = mix( roughnessFactor, mqRough, step( 0.5, roughness ) );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        #ifdef MQ_DETAIL
          normal = mqBump( - vViewPosition, normal, mqBumpH );
        #endif`,
      )
      .replace('#include <aomap_fragment>', APPLY_AO);
  };
  m.customProgramCacheKey = () => `std3-${snowLo}-${snowHi}-${snowMul}-${paving ? 1 : 0}-${detail ? 1 : 0}`;
  return m;
}

// Interior mapping, shared by the window and curtain-wall glass. Each glass prim is cut into
// rooms about ROOM metres wide and a storey tall (5.5 m: the world is ~1.5x human scale, so an
// office floor is about twice the 2.6 m player); for every pixel the view ray is traced into a
// box-shaped room behind the glass (side walls, floor, ceiling, back wall), so offices have real
// depth and parallax instead of a flat colour. Every room gets its own wall tint, desks, blinds
// and light (warm or cool, or switched off), seeded by prim and room. The prim colour tints the
// light; a near-black prim colour keeps that pane dark.
const INTERIOR_VERT_HEAD = /* glsl */ `
varying float vSeed;
varying vec3 vLocal;
varying vec3 vSize;
varying vec3 vRay;
varying vec4 vRooms;`;
const INTERIOR_VERT = (room, storey) => /* glsl */ `
vLocal = position;
#ifdef USE_INSTANCING
  vSeed = fract( sin( float( gl_InstanceID ) * 12.9898 ) * 43758.5453 );
  mat4 iwM = modelMatrix * instanceMatrix;
#else
  vSeed = 0.5;
  mat4 iwM = modelMatrix;
#endif
{
  vec3 ax0 = iwM[0].xyz, ax1 = iwM[1].xyz, ax2 = iwM[2].xyz;
  vSize = vec3( length( ax0 ), length( ax1 ), length( ax2 ) );
  vec3 iwP = ( iwM * vec4( position, 1.0 ) ).xyz - cameraPosition;
  vRay = vec3( dot( iwP, ax0 ) / vSize.x, dot( iwP, ax1 ) / vSize.y, dot( iwP, ax2 ) / vSize.z );
  // rooms along x, storeys, rooms along z, and the prim's own number. Whole numbers + 0.5, so the
  // floor() in the fragment shader cannot land on either side of a step from pixel to pixel
  // (interpolated values carry rounding noise, which switched rooms on and off as dots)
  vRooms = vec4( max( vec3( 1.0 ), floor( vSize / vec3( ${room.toFixed(2)}, ${storey.toFixed(2)}, ${room.toFixed(2)} ) + vec3( 0.5, 0.45, 0.5 ) ) ), floor( vSeed * 977.0 ) ) + 0.5;
}`;
const INTERIOR_FRAG = (room, mullW, storey = 5.5) => /* glsl */ `
uniform float uNight;
uniform vec3 uGlass;
varying float vSeed;
varying vec3 vLocal;
varying vec3 vSize;
varying vec3 vRay;
varying vec4 vRooms;
float rmHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
// how much of a pixel p wide, its centre e from a line's centre, the line (half width w) covers
float rmLine( float e, float w, float p ) { return clamp( ( min( w, e + 0.5 * p ) - max( - w, e - 0.5 * p ) ) / p, 0.0, 1.0 ); }
// a room's overall colour: what it averages to once it is too small on screen to show detail.
// up = how much of it is ceiling (> 0, seen from below) or floor (< 0)
vec3 rmTone( vec3 cell, vec3 tn, float lightable, float up ) {
  float h1 = rmHash( cell + 0.13 ), h2 = rmHash( cell + 7.71 ), h3 = rmHash( cell + 3.37 );
  vec3 alb = mix( vec3( 0.62, 0.58, 0.52 ), vec3( 0.5, 0.54, 0.58 ), h2 ) * ( 0.85 + 0.3 * h3 );
  alb = mix( alb, vec3( up > 0.0 ? 0.82 : 0.25 ), abs( up ) );
  float on = step( 0.4, h1 ) * lightable;
  vec3 lc = mix( vec3( 1.0, 0.8, 0.58 ), vec3( 0.86, 0.94, 1.0 ), step( 0.6, h2 ) ) * mix( vec3( 1.0 ), tn, 0.5 );
  float pan = 0.12 * max( up, 0.0 );
  vec3 night = on > 0.5 ? lc * ( alb * ( 0.55 + 0.6 * h3 ) * 1.05 + pan * 2.6 ) : alb * vec3( 0.025, 0.03, 0.042 );
  vec3 col = mix( alb * ( 0.11 + 0.055 * on ) + lc * pan * on * 0.25, night, uNight );
  // drawn blinds cover part of some rooms (as in interiorRoom)
  float bl = rmHash( cell + 5.19 ) < 0.3 ? 0.2 + 0.65 * rmHash( cell + 9.43 ) : 0.0;
  vec3 bc = vec3( 0.78, 0.74, 0.66 );
  return mix( col, mix( bc * 0.42, on > 0.5 ? bc * lc * ( 0.55 + 0.6 * h3 ) * 0.75 : bc * 0.04, uNight ), bl );
}
// returns the room radiance (rgb) and, in .a, how much of this pixel is frame / mullion
vec4 interiorRoom( vec3 tint ) {
  vec3 px3 = max( fwidth( vLocal ) * vSize, vec3( 1e-4 ) ); // a pixel's size on the glass (m)
  bool zf = abs( vLocal.z ) > 0.499 && vSize.z <= vSize.x * 1.01;
  bool xf = abs( vLocal.x ) > 0.499 && vSize.x < vSize.z;
  if ( !zf && !xf ) return vec4( 0.0, 0.0, 0.0, 1.0 );
  float uW = zf ? vSize.x : vSize.z;
  float vH = vSize.y;
  float uu = ( ( zf ? vLocal.x : vLocal.z ) + 0.5 ) * uW;
  float vv = ( vLocal.y + 0.5 ) * vH;
  float side = zf ? sign( vLocal.z ) : sign( vLocal.x );
  vec3 rd = zf ? vec3( vRay.x, vRay.y, - vRay.z * side ) : vec3( vRay.z, vRay.y, - vRay.x * side );
  rd = normalize( rd );
  rd.z = max( rd.z, 0.02 );
  float nx = floor( zf ? vRooms.x : vRooms.z ), ny = floor( vRooms.y );
  float pu = zf ? px3.x : px3.z, pv = px3.y;
  float w = 1.2 * max( pu, pv ); // softens every edge drawn inside the room
  float cw = uW / nx, ch = vH / ny;
  // clamped: at a silhouette the multisampled pixel centre can lie just outside the pane
  float ci = clamp( floor( uu / cw ), 0.0, nx - 1.0 ), cj = clamp( floor( vv / ch ), 0.0, ny - 1.0 );
  float fu = uu - ci * cw, fv = vv - cj * ch;
  float D = max( cw, ${(storey*0.97).toFixed(2)} ) * 0.95;
  float tx = rd.x > 0.0 ? ( cw - fu ) / max( rd.x, 1e-4 ) : fu / max( - rd.x, 1e-4 );
  float ty = rd.y > 0.0 ? ( ch - fv ) / max( rd.y, 1e-4 ) : fv / max( - rd.y, 1e-4 );
  float tz = D / rd.z;
  float t = min( tz, min( tx, ty ) );
  vec3 hp = vec3( fu, fv, 0.0 ) + rd * t;
  vec3 cell = vec3( ci, cj, floor( vRooms.w ) );
  float h1 = rmHash( cell + 0.13 ), h2 = rmHash( cell + 7.71 ), h3 = rmHash( cell + 3.37 );
  float h4 = rmHash( cell + 5.19 ), h5 = rmHash( cell + 9.43 );
  // surfaces
  vec3 wall = mix( vec3( 0.62, 0.58, 0.52 ), vec3( 0.5, 0.54, 0.58 ), h2 ) * ( 0.85 + 0.3 * h3 );
  vec3 alb; float shade = 1.0; float panel = 0.0;
  if ( t == tz ) {
    alb = wall;
    // a low credenza / desk run along the back wall: a lighter top edge over a mid-tone front
    float desk = ( 1.0 - smoothstep( 1.14 - w, 1.14 + w, hp.y ) ) * step( 0.3, h4 );
    alb = mix( alb, wall * 0.55, desk );
    alb = mix( alb, wall * 1.1, rmLine( abs( hp.y - 1.1 ), 0.045, w ) * step( 0.3, h4 ) );
    // a picture or pinboard on some back walls
    vec2 pic = vec2( abs( hp.x - cw * ( 0.3 + 0.4 * h5 ) ), abs( hp.y - 2.4 ) );
    alb = mix( alb, mix( vec3( 0.55, 0.42, 0.3 ), vec3( 0.3, 0.42, 0.5 ), h3 ), ( 1.0 - smoothstep( 0.7 - w, 0.7 + w, pic.x ) ) * ( 1.0 - smoothstep( 0.45 - w, 0.45 + w, pic.y ) ) * step( 0.55, h2 ) );
  } else if ( t == ty ) {
    if ( rd.y > 0.0 ) {
      alb = vec3( 0.82 );
      // recessed ceiling light panels
      vec2 g = fract( vec2( hp.x / 2.7, hp.z / 2.7 ) + 0.5 * h5 );
      // the ceiling is seen at a slant: a pixel covers more of it in depth than across
      vec2 gw = vec2( w, w * max( 1.0, rd.z / max( rd.y, 0.02 ) ) ) / 2.7;
      panel = rmLine( abs( g.x - 0.5 ), 0.2, gw.x ) * rmLine( abs( g.y - 0.5 ), 0.15, gw.y );
      panel = mix( panel, 0.12, smoothstep( 0.3, 0.8, max( gw.x, gw.y ) ) );
    } else {
      alb = mix( vec3( 0.2, 0.19, 0.18 ), vec3( 0.3, 0.25, 0.2 ), h3 );
    }
  } else {
    alb = wall * 0.9;
  }
  shade = mix( 1.0, 0.55, clamp( hp.z / D, 0.0, 1.0 ) ) * mix( 0.75, 1.0, clamp( hp.y / ch, 0.0, 1.0 ) );
  // light: about 60% of rooms on at night, warm or cool, varied
  float tmax = max( tint.r, max( tint.g, tint.b ) );
  vec3 tn = tint / max( tmax, 1e-3 );
  float lightable = step( 0.16, tmax );
  float on = step( 0.4, h1 ) * lightable;
  vec3 lc = mix( vec3( 1.0, 0.8, 0.58 ), vec3( 0.86, 0.94, 1.0 ), step( 0.6, h2 ) ) * mix( vec3( 1.0 ), tn, 0.5 );
  float I = 0.55 + 0.6 * h3;
  vec3 nightC = on > 0.5 ? alb * lc * I * shade * 1.5 + lc * panel * 2.6 : alb * vec3( 0.035, 0.042, 0.06 ) * shade;
  vec3 dayC = alb * ( 0.16 + 0.08 * on ) * shade + lc * panel * on * 0.25;
  vec3 col = mix( dayC, nightC, uNight );
  // blinds part-drawn in some rooms; lit from behind they glow softly
  float bl = h4 < 0.3 ? 0.2 + 0.65 * h5 : 0.0;
  if ( bl > 0.0 ) {
    vec3 bc = vec3( 0.78, 0.74, 0.66 );
    float edge = ch * ( 1.0 - bl );
    col = mix( col, mix( bc * 0.42, on > 0.5 ? bc * lc * I * 0.75 : bc * 0.04, uNight ), smoothstep( edge - w, edge + w, fv ) );
  }
  // far away: the room's average colour, blended with next door's where a pixel straddles both,
  // and at last the facade's own average. Without this, distant windows flicker as you move
  float far = smoothstep( 0.08, 0.3, max( pu, pv ) );
  float up = clamp( rd.y / rd.z * D / ch * 0.6, - 1.0, 1.0 );
  if ( far > 0.0 ) col = mix( col, rmTone( cell, tn, lightable, up ), far );
  float su = fu < cw * 0.5 ? - 1.0 : 1.0, sv = fv < ch * 0.5 ? - 1.0 : 1.0;
  float eu = min( fu, cw - fu ), ev = min( fv, ch - fv );
  float bu = ci + su < 0.0 || ci + su >= nx ? 0.0 : clamp( 0.5 - eu / pu, 0.0, 0.5 );
  float bv = cj + sv < 0.0 || cj + sv >= ny ? 0.0 : clamp( 0.5 - ev / pv, 0.0, 0.5 );
  if ( bu > 0.0 ) col = mix( col, rmTone( cell + vec3( su, 0.0, 0.0 ), tn, lightable, up ), bu );
  if ( bv > 0.0 ) {
    vec3 above = rmTone( cell + vec3( 0.0, sv, 0.0 ), tn, lightable, up );
    if ( bu > 0.0 ) above = mix( above, rmTone( cell + vec3( su, sv, 0.0 ), tn, lightable, up ), bu );
    col = mix( col, above, bv );
  }
  float mean = smoothstep( 0.5, 1.3, max( pu / cw, pv / ch ) );
  if ( mean > 0.0 ) {
    vec3 all = mix( vec3( 0.08 ), mix( vec3( 1.0 ), tn, 0.5 ) * vec3( 0.95, 0.86, 0.75 ) * 0.32 * lightable, uNight );
    col = mix( col, all, mean );
  }
  // frame at the room edges, a slimmer mullion through the middle of wide rooms; as much of the
  // pixel as they really cover, so they thin out with distance instead of breaking up
  float frame = max( rmLine( eu, ${mullW.toFixed(3)}, pu ), rmLine( ev, ${mullW.toFixed(3)}, pv ) );
  frame = max( frame, rmLine( abs( fu - cw * 0.5 ), ${(mullW * 0.6).toFixed(3)}, pu ) * step( 2.2, cw ) );
  return vec4( col, frame );
}`;

function interiorGlass(m, { room, mullW, occl, key, storey = 5.5 }) {
  m.onBeforeCompile = (shader) => {
    addUniforms(shader, ['uNight', 'uGlass']);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + INTERIOR_VERT_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + INTERIOR_VERT(room, storey));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvec4 rmRoom;' + INTERIOR_FRAG(room, mullW, storey))
      .replace(
        '#include <color_fragment>',
        `rmRoom = interiorRoom( vColor.rgb );
         // the glass itself is near-black: what you see is the room (emissive) plus reflections
         diffuseColor.rgb = mix( vec3( 0.02 ), vec3( 0.14, 0.14, 0.15 ), rmRoom.a );`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         roughnessFactor = mix( roughnessFactor + 0.02 * fract( vSeed * 9.1 ), 0.5, rmRoom.a );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         // each pane sits a fraction of a degree off true, so reflections jump at the joints
         normal = normalize( normal + vec3( fract( vSeed * 17.3 ) - 0.5, fract( vSeed * 29.1 ) - 0.5, 0.0 ) * 0.03 );`,
      )
      .replace('#include <lights_fragment_maps>', HORIZON_OCCLUSION(occl))
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = rmRoom.rgb * ( 1.0 - rmRoom.a );');
  };
  m.customProgramCacheKey = () => key;
  // where a wall or fin shares the glass's plane exactly, the solid piece wins, always
  m.polygonOffset = true;
  m.polygonOffsetFactor = 0;
  m.polygonOffsetUnits = 4;
  return m;
}

/** Punched windows: one room behind each window, with a slim frame. */
export function makeWindow() {
  const m = new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, metalness: 0, ior: 1.9 });
  return interiorGlass(m, { room: 4.5, mullW: 0.05, occl: 0.45, key: 'win8' });
}

/** Square-gridded windows (432 Park): one small room per 1.4 m cell. */
export function makeGridWindow() {
  const m = new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, metalness: 0, ior: 1.9 });
  return interiorGlass(m, { room: 1.4, storey: 1.4, mullW: 0.03, occl: 0.5, key: 'grid4' });
}

/**
 * Curtain-wall glass for office towers: coated, reflective (solar-control glass mirrors the sky),
 * with rooms traced behind it and slim mullions on a 1.5 m module.
 */
export function makeCurtain() {
  const m = new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.04, metalness: 0, ior: 2.1, specularIntensity: 1, specularColor: new Color(1.8, 1.8, 1.8), envMapIntensity: 1.4 });
  return interiorGlass(m, { room: 4.5, mullW: 0.04, occl: 0.7, key: 'curtain5' });
}

/** Always-on emissive (screens, neon, signs); brighter at night so they bloom. */
export function makeLit() {
  const m = new MeshBasicMaterial({ color: '#ffffff' });
  m.onBeforeCompile = (shader) => {
    addUniforms(shader, ['uNight']);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.5 + uNight * 0.9;');
  };
  m.customProgramCacheKey = () => 'lit3';
  return m;
}

/** Blinking emissive (server LEDs, aviation lights). */
export function makeBlink() {
  const m = new MeshBasicMaterial({ color: '#ffffff' });
  m.onBeforeCompile = (shader) => {
    addUniforms(shader, ['uTime']);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSeed;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvSeed = fract(sin(float(gl_InstanceID) * 78.233) * 43758.5453);\n#else\nvSeed = 0.37;\n#endif',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vSeed;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float ph = fract( uTime * ( 0.35 + vSeed * 0.9 ) + vSeed * 7.0 );
         diffuseColor.rgb *= mix( 0.25, 2.0, step( 0.45, ph ) );`,
      );
  };
  m.customProgramCacheKey = () => 'blink2';
  return m;
}

/**
 * Deciduous foliage: summer colour from the instance, autumn palette by instance hash,
 * shrinks to nothing in winter and buds in spring. Canopies are darker underneath, vary in tone
 * from tree to tree, and glow a little when the sun shines through them.
 */
export function makeLeaf() {
  detailTextures();
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 });
  m.onBeforeCompile = (shader) => {
    addUniforms(shader, ['uLeaves', 'uAutumn', 'uBloom', 'uSnow', 'uSnowColor', 'uSunDir', 'uSunColor', 'uNight']);
    shader.uniforms.mqNoiseTex = U.tNoise;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uLeaves;\nvarying float vSeed;\nvarying float vLeafNy;\nvarying vec3 vLeafWP;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vSeed = fract( sin( dot( instanceMatrix[3].xz, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
           vLeafNy = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * objectNormal ).y;
         #else
           vSeed = 0.5;
           vLeafNy = normalize( mat3( modelMatrix ) * objectNormal ).y;
         #endif
         float leaf = clamp( uLeaves * 1.35 - vSeed * 0.35, 0.0, 1.0 );
         leaf = leaf * leaf * ( 3.0 - 2.0 * leaf );
         transformed *= leaf;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         #ifdef USE_INSTANCING
           vLeafWP = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
         #else
           vLeafWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
         #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uAutumn; uniform float uBloom; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uNight;
         uniform sampler2D mqNoiseTex;
         varying float vSeed; varying float vLeafNy; varying vec3 vLeafWP;
         float mqAO;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // tree-to-tree variety: brightness, and some yellower greens; leafy clumps within a crown
         diffuseColor.rgb *= 0.88 + 0.24 * fract( vSeed * 17.3 );
         diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.1, 1.05, 0.8 ), step( 0.7, fract( vSeed * 4.7 ) ) * 0.8 );
         vec4 lz = texture2D( mqNoiseTex, vLeafWP.xz * 0.6 + vLeafWP.y * 0.37 );
         diffuseColor.rgb *= 0.86 + 0.28 * lz.g;
         vec3 fall = mix( vec3( 0.93, 0.55, 0.16 ), vec3( 0.80, 0.24, 0.14 ), smoothstep( 0.35, 0.85, vSeed ) );
         fall = mix( fall, vec3( 0.95, 0.78, 0.25 ), step( 0.82, fract( vSeed * 7.31 ) ) );
         float a = clamp( uAutumn * 1.3 - fract( vSeed * 3.7 ) * 0.3, 0.0, 1.0 );
         diffuseColor.rgb = mix( diffuseColor.rgb, fall, a );
         float b = uBloom * step( 0.62, fract( vSeed * 5.13 ) );
         diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.98, 0.74, 0.82 ), b );
         // self-shadowed underside of the canopy
         mqAO = mix( 0.5, 1.0, smoothstep( -0.85, 0.55, vLeafNy ) );`,
      )
      .replace('#include <aomap_fragment>', APPLY_AO)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         {
           // sun shining through the leaves towards the camera
           vec3 Vw = normalize( vLeafWP - cameraPosition );
           float bl = pow( max( dot( Vw, uSunDir ), 0.0 ), 4.0 );
           totalEmissiveRadiance += diffuseColor.rgb * uSunColor * bl * 0.55 * ( 1.0 - uNight );
         }`,
      );
  };
  m.customProgramCacheKey = () => 'leaf3';
  return m;
}

/**
 * Water: layered moving ripples on a smooth dielectric (so it mirrors the sky environment with
 * real fresnel, and the sun makes glints), deeper colour in the middle of the creek and soft foam
 * along the banks (needs setWaterBed), freezing in winter.
 */
export function makeWater() {
  detailTextures();
  const m = new MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.06,
    metalness: 0,
    ior: 1.333,
    transparent: true,
    opacity: 0.92,
  });
  m.onBeforeCompile = (shader) => {
    addUniforms(shader, ['uTime', 'uFreeze', 'uNight', 'uSunDir', 'uSunColor', 'uWaterBed', 'uWaterBedOn', 'uWaterBox']);
    shader.uniforms.mqNoiseTex = U.tNoise;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime; uniform float uFreeze; uniform float uNight;
        uniform vec3 uSunDir; uniform vec3 uSunColor;
        uniform sampler2D uWaterBed; uniform float uWaterBedOn; uniform vec4 uWaterBox;
        uniform sampler2D mqNoiseTex;
        varying vec3 vWP;
        ${HASH}
        // slope (dh/dx, dh/dz) of a few travelling waves plus fine ripples
        vec2 waveGrad( vec2 p, float t ) {
          vec2 g = vec2( 0.0 );
          vec2 d; float ph;
          d = vec2( 0.80, 0.60 );  ph = dot( p, d ) * 1.3 + t * 1.25; g += 0.040 * 1.3 * cos( ph ) * d;
          d = vec2( -0.45, 0.89 ); ph = dot( p, d ) * 2.1 - t * 1.6;  g += 0.026 * 2.1 * cos( ph ) * d;
          d = vec2( 0.97, -0.24 ); ph = dot( p, d ) * 3.7 + t * 2.3;  g += 0.014 * 3.7 * cos( ph ) * d;
          d = vec2( -0.70, -0.71 ); ph = dot( p, d ) * 6.3 + t * 3.1; g += 0.008 * 6.3 * cos( ph ) * d;
          // fine ripples from the noise texture (two layers drifting apart), with their slope
          vec2 q1 = p * 0.35 + vec2( t * 0.03, -t * 0.021 );
          vec2 q2 = p * 0.47 + vec2( -t * 0.024, t * 0.017 );
          float e = 1.0 / 256.0;
          float a0 = texture2D( mqNoiseTex, q1 ).g, a1 = texture2D( mqNoiseTex, q1 + vec2( e, 0.0 ) ).g, a2 = texture2D( mqNoiseTex, q1 + vec2( 0.0, e ) ).g;
          float b0 = texture2D( mqNoiseTex, q2 ).g, b1 = texture2D( mqNoiseTex, q2 + vec2( e, 0.0 ) ).g, b2 = texture2D( mqNoiseTex, q2 + vec2( 0.0, e ) ).g;
          g += ( vec2( a1 - a0, a2 - a0 ) * 0.35 + vec2( b1 - b0, b2 - b0 ) * 0.47 ) / e * 0.012;
          return g;
        }
        float wDepth;
        float wFoam;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         vec2 bedUV = ( vWP.xz - uWaterBox.xy ) / uWaterBox.zw;
         wDepth = mix( 0.35, texture2D( uWaterBed, bedUV ).r * 2.0, uWaterBedOn );
         // light scattered back from the water body: green-teal over the shallow bed, deep blue
         vec3 shallow = vec3( 0.16, 0.30, 0.26 );
         vec3 deep = vec3( 0.015, 0.06, 0.09 );
         vec3 wc = mix( shallow, deep, smoothstep( 0.03, 0.6, wDepth ) );
         float fn = texture2D( mqNoiseTex, vWP.xz * 0.45 + vec2( uTime * 0.02, -uTime * 0.015 ) ).g;
         float shore = 1.0 - smoothstep( 0.0, 0.13, wDepth );
         float band = 0.5 + 0.5 * sin( wDepth * 70.0 - uTime * 1.7 + fn * 8.0 );
         wFoam = clamp( shore * ( 0.45 + 0.55 * band ) * ( 0.3 + 1.2 * fn ), 0.0, 1.0 ) * uWaterBedOn * ( 1.0 - uFreeze );
         diffuseColor.rgb = mix( wc, vec3( 0.82, 0.88, 0.9 ), wFoam );
         diffuseColor.a = mix( mix( 0.75, 0.95, smoothstep( 0.0, 0.35, wDepth ) ), 1.0, wFoam );
         vec3 ice = vec3( 0.72, 0.84, 0.92 ) + 0.04 * sin( vWP.x * 2.0 + vWP.z * 3.0 );
         diffuseColor.rgb = mix( diffuseColor.rgb, ice, uFreeze );
         diffuseColor.a = mix( diffuseColor.a, 1.0, uFreeze );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         {
           vec2 g = waveGrad( vWP.xz, uTime ) * ( 1.0 - uFreeze ) * ( 1.0 - wFoam * 0.6 );
           g += ( vec2( vnoise( vWP.xz * 1.3 ), vnoise( vWP.zx * 1.3 + 3.1 ) ) - 0.5 ) * 0.05 * uFreeze; // frozen ripples
           normal = normalize( ( viewMatrix * vec4( normalize( vec3( -g.x, 1.0, -g.y ) ), 0.0 ) ).xyz );
         }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix( mix( roughnessFactor, 0.5, wFoam ), 0.35, uFreeze );',
      )
      .replace('#include <lights_fragment_maps>', HORIZON_OCCLUSION(0.35));
  };
  m.customProgramCacheKey = () => 'water4';
  return m;
}

/**
 * Bake the water depth under the (flat) water plane into a small texture so the water can tint
 * deeper channels and foam along the banks. Call once after the terrain exists:
 *   setWaterBed(heightAt, { w: ISLAND.w, d: ISLAND.d, waterY: WATER_Y })
 * heightAt(x, z) -> ground height; the island is centred on the origin.
 */
export function setWaterBed(heightAt, { w, d, waterY, res = 0.6 }) {
  const nx = Math.max(2, Math.ceil(w / res));
  const nz = Math.max(2, Math.ceil(d / res));
  const data = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const z = -d / 2 + ((j + 0.5) / nz) * d;
    for (let i = 0; i < nx; i++) {
      const x = -w / 2 + ((i + 0.5) / nx) * w;
      const depth = waterY - heightAt(x, z); // metres of water (negative on land)
      data[j * nx + i] = Math.max(0, Math.min(255, Math.round((depth / 2) * 255)));
    }
  }
  const prev = U.uWaterBed.value;
  const tex = new DataTexture(data, nx, nz, RedFormat, UnsignedByteType);
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  U.uWaterBed.value = tex;
  U.uWaterBedOn.value = 1;
  U.uWaterBox.value.set(-w / 2, -d / 2, w, d);
  prev?.dispose();
  return tex;
}

// ---- scanned ground textures (CC0, Poly Haven; see public/assets/env/CREDITS.md) ----------------
// Real asphalt, sidewalk slabs, lawn and sand, mapped top-down in world space at their true size,
// with a second rotated lookup blended in by a broad noise so the tiling never shows. The albedo
// is used as detail relative to its own mean colour, so the city's colours (and the seasons)
// still come from the materials. Loaded on first use; until then pbrSurface stays procedural.
const GROUND_SETS = {
  asphalt: { id: 'clean_asphalt', size: 2.1, nrm: 1.0 },
  concrete: { id: 'concrete_pavement_02', size: 1.8, nrm: 1.0 },
  grass: { id: 'leafy_grass', size: 2.0, nrm: 0.8 },
  sand: { id: 'coast_sand_01', size: 6.0, nrm: 1.0 },
};
// pbrSurface kind -> texture set, albedo detail amount, its saturation, roughness-map weight,
// anti-tiling (a second rotated lookup; off for patterned sets like slabs, whose joints must line up)
const KIND_TEX = {
  asphalt: ['asphalt', 1.0, 0.45, 0.8, 1],
  concrete: ['concrete', 1.0, 0.6, 0.7, 0],
  paint: ['asphalt', 0.45, 0.0, 0.3, 1],
  gravel: ['sand', 1.0, 0.7, 0.8, 1],
  grass: ['grass', 0.9, 0.5, 0.6, 1],
};
export const GROUND_TEX_BASE = `${import.meta.env.BASE_URL}assets/env/`;
const groundCache = {};
let groundLite = false;
/** Phones: half-size (512 px) ground colour maps — a quarter of the download and GPU memory. */
export function setGroundTexturesLite(on) {
  groundLite = !!on;
}
/** createImageBitmap with the options used here (not in Safari before 17 or Firefox before 98). */
function bitmapsOK() {
  if (typeof createImageBitmap === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const safari = /^((?!chrome|android).)*safari/i.test(ua) && Number((ua.match(/Version\/(\d+)/) || [])[1] || 0);
  const firefox = Number((ua.match(/Firefox\/(\d+)/) || [])[1] || 0);
  return !(safari !== false && safari < 17) && !(firefox && firefox < 98);
}
function groundSet(name) {
  if (groundCache[name]) return groundCache[name];
  const def = GROUND_SETS[name];
  const set = (groundCache[name] = {
    diff: { value: null },
    nor: { value: null },
    rough: { value: null },
    on: { value: 0 },
    mean: { value: new Color(0.5, 0.5, 0.5) },
    scale: { value: new Vector4(1 / def.size, def.nrm, 0, 0) },
  });
  if (typeof document === 'undefined') return set;
  const loader = new TextureLoader();
  let left = 3;
  const done = () => {
    if (--left === 0) set.on.value = 1;
  };
  const load = (key, srgb, onImage) => {
    const url = `${GROUND_TEX_BASE}${def.id}_${key}${groundLite && key === 'diff' ? '_512' : ''}.jpg`;
    const warn = () => console.warn(`materials: ground texture ${def.id}_${key} failed to load`);
    let t;
    if (bitmapsOK()) {
      // decoded off the main thread (an <img> would be decoded on it, during the upload, while the
      // city is already moving); pre-flipped and unconverted exactly as the <img> upload would be
      t = new Texture();
      t.flipY = false;
      new ImageBitmapLoader()
        .setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: srgb ? 'default' : 'none' })
        .load(
          url,
          (bmp) => {
            t.image = bmp;
            t.needsUpdate = true;
            onImage?.(bmp);
            done();
          },
          undefined,
          warn,
        );
    } else {
      t = loader.load(
        url,
        (tex) => {
          onImage?.(tex.image);
          done();
        },
        undefined,
        warn,
      );
    }
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = SRGBColorSpace;
    return t;
  };
  set.diff.value = load('diff', true, (img) => {
    // mean linear colour, so the texture can act as detail around 1.0
    const cv = document.createElement('canvas');
    cv.width = cv.height = 16;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0, 16, 16);
    const d = cx.getImageData(0, 0, 16, 16).data;
    const lin = (v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) {
      r += lin(d[i]);
      g += lin(d[i + 1]);
      b += lin(d[i + 2]);
    }
    const n = d.length / 4;
    set.mean.value.setRGB(r / n, g / n, b / n);
  });
  set.nor.value = load('nor_gl', false);
  set.rough.value = load('rough', false);
  return set;
}

// terrain.js materials by program cache key prefix -> pbrSurface kind (see applyGroundTextures)
const GROUND_KEYS = [
  ['streets-asphalt', 'asphalt'],
  ['streets-sidewalk', 'concrete'],
  ['streets-marks', 'paint'],
  ['park-paths', 'gravel'],
  ['terrain', 'grass'],
];

/**
 * Give the ground real surfaces in one call: finds the terrain / street materials under `root`
 * (by their program cache keys) and wraps each with pbrSurface: roads → asphalt, sidewalks →
 * concrete slabs, markings → paint, park paths → sand / gravel, terrain → lawn. Idempotent.
 * Returns the number of materials wrapped.
 */
export function applyGroundTextures(root) {
  let n = 0;
  const seen = new Set();
  root.traverse((o) => {
    const list = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of list) {
      if (seen.has(m) || !m.isMeshStandardMaterial || m.userData.mqPbr) continue;
      seen.add(m);
      const key = m.customProgramCacheKey ? String(m.customProgramCacheKey.call(m)) : '';
      const hit = GROUND_KEYS.find(([k]) => key.startsWith(k));
      if (!hit) continue;
      pbrSurface(m, hit[1]);
      n++;
    }
  });
  return n;
}

/**
 * Add physically based surface detail to an existing MeshStandardMaterial (e.g. terrain roads),
 * keeping its own onBeforeCompile. World-space, mipmapped, so it works on any geometry.
 *   kind 'asphalt'   aggregate grain, patching, oil stains, polished wheel paths (lower roughness)
 *        'concrete'  sidewalk concrete: mottling, fine pits
 *        'paint'     road markings: worn, slightly glossy
 *        'gravel'    park paths: coarse grit
 *        'grass'     lawn: clumps and a soft sheen variation
 * Returns the material.
 */
export function pbrSurface(material, kind = 'asphalt') {
  detailTextures();
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  const K = { asphalt: 1, concrete: 2, paint: 3, gravel: 4, grass: 5 }[kind] || 1;
  const kt = KIND_TEX[kind] || KIND_TEX.asphalt;
  const gs = groundSet(kt[0]);
  material.userData.mqPbr = kind;
  material.onBeforeCompile = function (shader, renderer) {
    prev?.call(this, shader, renderer);
    shader.uniforms.mqNoiseTex = U.tNoise;
    shader.uniforms.uPbrSnow = U.uSnow;
    shader.uniforms.mqGDiff = gs.diff;
    shader.uniforms.mqGNor = gs.nor;
    shader.uniforms.mqGRough = gs.rough;
    shader.uniforms.mqGOn = gs.on;
    shader.uniforms.mqGMean = gs.mean;
    shader.uniforms.mqGScale = gs.scale;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPbrWP;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         #ifdef USE_INSTANCING
           vPbrWP = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
         #else
           vPbrWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
         #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vPbrWP; uniform sampler2D mqNoiseTex; uniform float uPbrSnow;
         uniform sampler2D mqGDiff; uniform sampler2D mqGNor; uniform sampler2D mqGRough;
         uniform float mqGOn; uniform vec3 mqGMean; uniform vec4 mqGScale;
         float pbrH; float pbrR; vec2 pbrUv; vec2 pbrUv2; float pbrMix; float pbrUp;
         ${BUMP}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         {
           vec2 p = vPbrWP.xz;
           vec4 n1 = texture2D( mqNoiseTex, p * 0.9 );
           vec4 n2 = texture2D( mqNoiseTex, p * 0.06 + 0.37 );
           vec4 n3 = texture2D( mqNoiseTex, p * 3.1 + 0.11 );
           float snowK = 1.0 - uPbrSnow * 0.7;
           pbrH = 0.0; pbrR = roughnessFactor; pbrUp = 0.0; pbrUv = vec2( 0.0 ); pbrUv2 = vec2( 0.0 ); pbrMix = 0.0;
           vec3 pbrBase = diffuseColor.rgb;
           #if PBR_KIND == 1
             // asphalt: speckled aggregate, darker patches / oil, a smoother sheen in places
             float agg = n3.b * 0.6 + n1.b * 0.4;
             diffuseColor.rgb *= mix( 1.0, ( 0.74 + 0.5 * agg ) * ( 0.86 + 0.28 * n2.r ), snowK );
             float stain = smoothstep( 0.62, 0.85, n2.g );
             diffuseColor.rgb *= 1.0 - 0.22 * stain * snowK;
             pbrR = clamp( 0.9 - 0.25 * smoothstep( 0.5, 0.85, n2.r ) - 0.15 * stain + 0.06 * n3.b, 0.45, 1.0 );
             pbrH = ( agg - 0.5 ) * 0.0035;
           #elif PBR_KIND == 2
             diffuseColor.rgb *= mix( 1.0, ( 0.9 + 0.2 * n1.g ) * ( 0.93 + 0.14 * n2.r ) * ( 0.96 + 0.08 * n3.b ), snowK );
             pbrR = clamp( 0.86 + 0.1 * n1.b, 0.0, 1.0 );
             pbrH = ( n3.b - 0.5 ) * 0.0015;
           #elif PBR_KIND == 3
             float wear = smoothstep( 0.35, 0.75, n1.g * 0.6 + n3.b * 0.4 );
             diffuseColor.rgb *= mix( 1.0, 1.0 - 0.35 * wear, snowK );
             pbrR = 0.55 + 0.35 * wear;
             pbrH = ( n3.b - 0.5 ) * 0.001;
           #elif PBR_KIND == 4
             float grit = n3.b;
             diffuseColor.rgb *= mix( 1.0, ( 0.75 + 0.5 * grit ) * ( 0.9 + 0.2 * n2.r ), snowK );
             pbrR = 0.95;
             pbrH = ( grit - 0.5 ) * 0.006;
           #else
             float clump = n1.g * 0.55 + n3.b * 0.45;
             diffuseColor.rgb *= mix( 1.0, ( 0.82 + 0.36 * clump ) * ( 0.9 + 0.2 * n2.r ), snowK );
             diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.06, 1.03, 0.9 ), smoothstep( 0.6, 0.85, n2.g ) * snowK );
             pbrR = 0.9 + 0.08 * n3.b;
             pbrH = ( clump - 0.5 ) * 0.006;
           #endif
           if ( mqGOn > 0.5 ) {
             // scanned surface: keep a little of the procedural variation (it breaks up tiling)
             diffuseColor.rgb = mix( diffuseColor.rgb, pbrBase * ( 0.9 + 0.2 * n2.r ), 0.65 );
             pbrH *= 0.3;
             vec3 gFN = normalize( cross( dFdx( vPbrWP ), dFdy( vPbrWP ) ) );
             float gUp = abs( gFN.y );
             vec2 gUv = gUp > 0.5 ? vec2( vPbrWP.x, - vPbrWP.z ) : ( abs( gFN.x ) > abs( gFN.z ) ? vec2( vPbrWP.z, vPbrWP.y ) : vec2( vPbrWP.x, vPbrWP.y ) );
             gUv *= mqGScale.x;
             vec2 gUv2 = mat2( 0.8, -0.6, 0.6, 0.8 ) * gUv * 0.71 + vec2( 0.37, 0.71 );
             #if PBR_TEX_ROT
               float gMix = smoothstep( 0.3, 0.7, n2.b );
             #else
               float gMix = 0.0;
             #endif
             vec3 gA = mix( texture2D( mqGDiff, gUv ).rgb, texture2D( mqGDiff, gUv2 ).rgb, gMix );
             vec3 gDet = gA / max( mqGMean, vec3( 1e-3 ) );
             float gL = dot( gDet, vec3( 0.2126, 0.7152, 0.0722 ) );
             gDet = clamp( mix( vec3( gL ), gDet, PBR_TEX_SAT ), 0.0, 3.0 );
             float gK = PBR_TEX_AMT * snowK * mix( 0.35, 1.0, smoothstep( 0.4, 0.7, gUp ) );
             diffuseColor.rgb *= mix( vec3( 1.0 ), gDet, gK );
             float gR = mix( texture2D( mqGRough, gUv ).r, texture2D( mqGRough, gUv2 ).r, gMix );
             pbrR = mix( pbrR, gR, PBR_TEX_ROUGH );
             pbrUv = gUv; pbrUv2 = gUv2; pbrMix = gMix;
             pbrUp = smoothstep( 0.6, 0.9, gUp ) * snowK;
           }
           roughnessFactor = mix( pbrR, roughnessFactor, uPbrSnow * 0.6 );
         }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         normal = mqBump( - vViewPosition, normal, pbrH );
         if ( mqGOn > 0.5 ) {
           // scanned normal map, top-down frame: u = +x, v = -z, n = +y (OpenGL convention)
           vec3 t1 = texture2D( mqGNor, pbrUv ).xyz * 2.0 - 1.0;
           vec3 t2 = texture2D( mqGNor, pbrUv2 ).xyz * 2.0 - 1.0;
           t2.xy = mat2( 0.8, 0.6, -0.6, 0.8 ) * t2.xy; // undo the second lookup's rotation
           vec3 tn = normalize( mix( t1, t2, pbrMix ) );
           tn.xy *= mqGScale.y;
           vec3 vn = normalize( ( viewMatrix * vec4( normalize( vec3( tn.x, tn.z, - tn.y ) ), 0.0 ) ).xyz );
           vec3 upV = ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz;
           normal = normalize( normal + ( vn - upV ) * pbrUp );
         }`,
      );
    shader.defines = shader.defines || {};
    shader.defines.PBR_KIND = K;
    shader.defines.PBR_TEX_AMT = kt[1].toFixed(2);
    shader.defines.PBR_TEX_SAT = kt[2].toFixed(2);
    shader.defines.PBR_TEX_ROUGH = kt[3].toFixed(2);
    shader.defines.PBR_TEX_ROT = kt[4];
  };
  // stable program key from the start (see makeStd)
  material.defines = Object.assign(material.defines || {}, {
    PBR_KIND: K,
    PBR_TEX_AMT: kt[1].toFixed(2),
    PBR_TEX_SAT: kt[2].toFixed(2),
    PBR_TEX_ROUGH: kt[3].toFixed(2),
    PBR_TEX_ROT: kt[4],
  });
  material.customProgramCacheKey = function () {
    return (prevKey ? prevKey.call(this) : '') + `|pbr3-${K}`;
  };
  material.needsUpdate = true;
  return material;
}

/** Material kinds available to model builders. */
let cache = null;
export function materials() {
  if (cache) return cache;
  cache = {
    std: makeStd(),
    conifer: makeStd({ snowLo: 0.12, snowHi: 0.38, roughness: 0.85, detail: false }),
    road: makeStd({ snowMul: 0.45, roughness: 0.9, paving: true }),
    win: makeWindow(),
    curtain: makeCurtain(),
    grid: makeGridWindow(),
    lit: makeLit(),
    blink: makeBlink(),
    leaf: makeLeaf(),
    shiny: makeStd({ roughness: 0.22, metalness: 0.05, detail: false }),
  };
  return cache;
}
