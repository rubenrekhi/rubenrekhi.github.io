// Shared materials and the global uniforms that drive seasons, time of day and animation.
// Every material that should react to the world (snow, night, autumn) is built here so a
// single uniform update re-skins the whole city at zero cost.
import {
  Color,
  MeshStandardMaterial,
  MeshBasicMaterial,
  LineBasicMaterial,
  AdditiveBlending,
  DoubleSide,
} from 'three';

export const U = {
  uTime: { value: 0 },
  uSnow: { value: 0 }, // 0..1 snow cover on up-facing surfaces
  uAutumn: { value: 0 }, // 0..1 leaf colour shift
  uLeaves: { value: 1 }, // 0..1 leaf volume on deciduous trees
  uBloom: { value: 0 }, // 0..1 spring blossom
  uFreeze: { value: 0 }, // 0..1 ice on water
  uNight: { value: 0 }, // 0..1 window glow
  uGlass: { value: new Color('#5b6a7d') },
  uSnowColor: { value: new Color('#f3f6fa') },
  uGhost: { value: new Color('#5fb4ff') },
};

const HASH = /* glsl */ `
float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;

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

function addUniforms(shader, names) {
  for (const n of names) shader.uniforms[n] = U[n];
}

/**
 * Standard matte material with snow that settles on up-facing surfaces.
 * snowLo/snowHi: world normal.y range over which snow fades in.
 * snowMul: scales snow (roads are plowed, so they get less).
 */
export function makeStd({
  roughness = 0.92,
  metalness = 0,
  snowLo = 0.55,
  snowHi = 0.85,
  snowMul = 1,
  vertexColors = false,
  color = '#ffffff',
  flat = true,
} = {}) {
  const m = new MeshStandardMaterial({ color, roughness, metalness, flatShading: flat, vertexColors });
  m.onBeforeCompile = (shader) => {
    addUniforms(shader, ['uSnow', 'uSnowColor']);
    shader.uniforms.uSnowLo = { value: snowLo };
    shader.uniforms.uSnowHi = { value: snowHi };
    shader.uniforms.uSnowMul = { value: snowMul };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWN;\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + WORLD_NORMAL_VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vWN;\nvarying vec3 vWP;\nuniform float uSnow;\nuniform vec3 uSnowColor;\nuniform float uSnowLo;\nuniform float uSnowHi;\nuniform float uSnowMul;\n' +
          HASH,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float up = smoothstep( uSnowLo, uSnowHi, vWN.y );
          float n = hash21( floor( vWP.xz * 1.7 ) );
          float cover = clamp( uSnow * uSnowMul * 1.25 - n * 0.25 * ( 1.0 - uSnow ), 0.0, 1.0 );
          diffuseColor.rgb = mix( diffuseColor.rgb, uSnowColor, up * cover );
        }`,
      );
  };
  m.customProgramCacheKey = () => `std-${snowLo}-${snowHi}-${snowMul}`;
  return m;
}

/** Windows: tinted glass by day, glowing (instance colour) by night. */
export function makeWindow() {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.25, metalness: 0.1, flatShading: true });
  m.onBeforeCompile = (shader) => {
    addUniforms(shader, ['uNight', 'uGlass']);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSeed;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvSeed = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);\n#else\nvSeed = 0.5;\n#endif',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nuniform vec3 uGlass;\nvarying float vSeed;')
      .replace(
        '#include <color_fragment>',
        `vec3 glowCol = vColor.rgb;
         diffuseColor.rgb = mix( uGlass, uGlass * 0.6, uNight );`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        // A few windows stay dark at night so the city looks lived in.
        `float lit = step( 0.18, vSeed );
         totalEmissiveRadiance = glowCol * uNight * lit * 1.15;`,
      );
  };
  m.customProgramCacheKey = () => 'win';
  return m;
}

/** Always-on emissive (screens, neon, signs). */
export function makeLit() {
  return new MeshBasicMaterial({ color: '#ffffff' });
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
         diffuseColor.rgb *= mix( 0.18, 1.0, step( 0.45, ph ) );`,
      );
  };
  m.customProgramCacheKey = () => 'blink';
  return m;
}

/**
 * Deciduous foliage: summer colour from the instance, autumn palette by instance hash,
 * shrinks to nothing in winter and buds in spring.
 */
export function makeLeaf() {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true });
  m.onBeforeCompile = (shader) => {
    addUniforms(shader, ['uLeaves', 'uAutumn', 'uBloom', 'uSnow', 'uSnowColor']);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uLeaves;\nvarying float vSeed;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vSeed = fract( sin( dot( instanceMatrix[3].xz, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
         #else
           vSeed = 0.5;
         #endif
         float leaf = clamp( uLeaves * 1.35 - vSeed * 0.35, 0.0, 1.0 );
         leaf = leaf * leaf * ( 3.0 - 2.0 * leaf );
         transformed *= leaf;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uAutumn;\nuniform float uBloom;\nvarying float vSeed;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         vec3 fall = mix( vec3( 0.93, 0.55, 0.16 ), vec3( 0.80, 0.24, 0.14 ), smoothstep( 0.35, 0.85, vSeed ) );
         fall = mix( fall, vec3( 0.95, 0.78, 0.25 ), step( 0.82, fract( vSeed * 7.31 ) ) );
         float a = clamp( uAutumn * 1.3 - fract( vSeed * 3.7 ) * 0.3, 0.0, 1.0 );
         diffuseColor.rgb = mix( diffuseColor.rgb, fall, a );
         float b = uBloom * step( 0.62, fract( vSeed * 5.13 ) );
         diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.98, 0.74, 0.82 ), b );`,
      );
  };
  m.customProgramCacheKey = () => 'leaf';
  return m;
}

/** Water that glints in the sun and freezes in winter. */
export function makeWater() {
  const m = new MeshStandardMaterial({
    color: '#5aa7cf',
    roughness: 0.18,
    metalness: 0.05,
    transparent: true,
    opacity: 0.9,
  });
  m.onBeforeCompile = (shader) => {
    addUniforms(shader, ['uTime', 'uFreeze']);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uFreeze;\nvarying vec3 vWP;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float w = sin( vWP.x * 0.9 + uTime * 1.1 ) * sin( vWP.z * 1.3 - uTime * 0.8 );
         diffuseColor.rgb *= 1.0 + w * 0.05 * ( 1.0 - uFreeze );
         vec3 ice = vec3( 0.80, 0.90, 0.96 ) + 0.04 * sin( vWP.x * 2.0 + vWP.z * 3.0 );
         diffuseColor.rgb = mix( diffuseColor.rgb, ice, uFreeze );
         diffuseColor.a = mix( diffuseColor.a, 1.0, uFreeze );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         float t = uTime;
         vec3 ripple = vec3( sin( vWP.x * 1.7 + t * 1.6 ) + sin( vWP.z * 2.3 + t ), 0.0, cos( vWP.z * 1.9 - t * 1.3 ) + cos( vWP.x * 1.1 - t * 0.7 ) );
         normal = normalize( normal + ( viewMatrix * vec4( ripple * 0.035 * ( 1.0 - uFreeze ), 0.0 ) ).xyz );`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.45, uFreeze );',
      );
  };
  m.customProgramCacheKey = () => 'water';
  return m;
}

/** Blueprint (planned, not yet built) — translucent fill. */
export function makeGhostFill() {
  const m = new MeshBasicMaterial({
    color: U.uGhost.value,
    transparent: true,
    opacity: 0.1,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    forceSinglePass: true, // one draw for both faces (no back-then-front split)
  });
  return m;
}

/** Blueprint edges with a slow scan line and a height-based reveal. */
export function makeGhostLine(reveal) {
  const m = new LineBasicMaterial({ color: U.uGhost.value, transparent: true, opacity: 0.85, depthWrite: false });
  m.onBeforeCompile = (shader) => {
    addUniforms(shader, ['uTime']);
    shader.uniforms.uReveal = reveal;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uReveal;\nvarying vec3 vWP;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         if ( vWP.y > uReveal ) discard;
         float scan = smoothstep( 0.9, 1.0, 1.0 - abs( fract( vWP.y * 0.08 - uTime * 0.25 ) - 0.5 ) * 2.0 );
         diffuseColor.rgb += scan * 0.9;
         diffuseColor.a *= 0.55 + scan * 0.45;`,
      );
  };
  m.customProgramCacheKey = () => 'ghostline';
  return m;
}

export function makeGhostReveal(reveal) {
  const m = makeGhostFill();
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uReveal = reveal;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uReveal;\nvarying vec3 vWP;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nif ( vWP.y > uReveal ) discard;');
  };
  m.customProgramCacheKey = () => 'ghostfill';
  return m;
}

/** Material kinds available to model builders. */
let cache = null;
export function materials() {
  if (cache) return cache;
  cache = {
    std: makeStd(),
    conifer: makeStd({ snowLo: 0.12, snowHi: 0.38 }),
    road: makeStd({ snowMul: 0.45, roughness: 0.96 }),
    win: makeWindow(),
    lit: makeLit(),
    blink: makeBlink(),
    leaf: makeLeaf(),
    shiny: makeStd({ roughness: 0.38, metalness: 0.25 }),
  };
  return cache;
}
