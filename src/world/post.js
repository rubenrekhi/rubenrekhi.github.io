// Post-processing: ambient occlusion, bloom and anti-aliasing on capable devices.
//
//   createPost(renderer, scene, camera, { quality: 'high' | 'low' }) -> post | null
//     post.render(dt)            draw the frame (instead of renderer.render)
//     post.setSize(w, h, dpr)    called from world.resize()
//     post.setNight(n)           0..1: bloom gets stronger (lower threshold) at night
//     post.setEnabled(on)        false = render straight to the screen (the cheap path)
//     post.setAO(on)             drop just the ambient occlusion (the next step down)
//     post.dispose()
//   Returning null means "render directly".
//
// The scene is drawn once, into a multisampled half-float target (MSAA = the anti-aliasing),
// with its depth resolved to a texture. Everything else works from those two:
//   ambient occlusion  half resolution, from depth only (normals rebuilt from depth), a
//                      scale-aware kernel (≈0.5 m at street level, a few metres in the
//                      overview) with a range falloff so there are no halos, then a separable
//                      depth-aware blur and a depth-aware upsample;
//   bloom              soft threshold + firefly-safe prefilter at half resolution, then a
//                      13-tap downsample / tent upsample chain (5 levels);
//   composite          scene × AO + bloom, then the renderer's own tone mapping and output
//                      colour space (so it matches direct rendering exactly), plus dither.
// 'low' (phones, small screens): no AO and quarter-resolution bloom. It runs by day too: switching
// to direct rendering would rebuild every shader (see compile) each time the city turns to day.
import {
  WebGLRenderTarget,
  HalfFloatType,
  FloatType,
  DepthTexture,
  LinearFilter,
  NearestFilter,
  ShaderMaterial,
  Vector2,
  Matrix4,
  Vector3,
  AdditiveBlending,
  Scene,
  Mesh,
  PlaneGeometry,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U } from './materials.js';

const _sun = new Vector3();

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const IGN = /* glsl */ `float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

// ---- ambient occlusion -------------------------------------------------------------------------
const AO_FRAG = /* glsl */ `
precision highp float;
uniform highp sampler2D tDepth;
uniform mat4 uProj;
uniform mat4 uInvProj;
uniform vec2 uTexel;      // 1 / full-res size
uniform vec2 uFull;       // full-res size in pixels
uniform float uRadius;    // world radius near the camera (m)
uniform float uRadiusK;   // extra radius per metre of depth
uniform float uRadiusMax;
uniform float uIntensity;
uniform float uBias;     // cosine below which a sample does not occlude (flat-ish ground)
varying vec2 vUv;
${IGN}
vec3 viewPos(vec2 uv, float d){ vec4 p = uInvProj * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
// depth is read at exact full-res texel centres (a half-res pixel sits on a texel corner, where
// nearest filtering would pick neighbours inconsistently and corrupt the rebuilt normals)
ivec2 maxPx;
vec3 viewPosPx(ivec2 px){
  px = clamp(px, ivec2(0), maxPx);
  return viewPos((vec2(px) + 0.5) * uTexel, texelFetch(tDepth, px, 0).x);
}
void main(){
  maxPx = ivec2(uFull) - 1;
  ivec2 p0 = ivec2(floor(vUv * uFull));
  float d0 = texelFetch(tDepth, clamp(p0, ivec2(0), maxPx), 0).x;
  if (d0 >= 0.999999) { gl_FragColor = vec4(1.0, 6e4, 0.0, 1.0); return; } // sky: a depth that still fits a half float
  vec3 P = viewPosPx(p0);
  // normal from depth: take the flatter neighbour on each axis so silhouettes stay crisp
  vec3 Pr = viewPosPx(p0 + ivec2(1, 0)), Pl = viewPosPx(p0 - ivec2(1, 0));
  vec3 Pu = viewPosPx(p0 + ivec2(0, 1)), Pd = viewPosPx(p0 - ivec2(0, 1));
  vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? Pr - P : P - Pl;
  vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? Pu - P : P - Pd;
  // no usable normal (the frame's edge, hairline shapes): unoccluded. A NaN here would be spread
  // into a black square by the blur
  vec3 N = cross(dx, dy);
  float nn = dot(N, N);
  if (!(nn > 1e-24)) { gl_FragColor = vec4(1.0, -P.z, 0.0, 1.0); return; }
  N *= inversesqrt(nn);
  float z = -P.z;
  float rad = min(uRadius + z * uRadiusK, uRadiusMax);
  vec2 rPx = vec2(uProj[0][0], uProj[1][1]) * 0.5 * rad / z * uFull;
  rPx *= clamp(rPx.y, 3.0, 110.0) / max(rPx.y, 1e-4);
  float r2 = rad * rad;
  float ang = ign(gl_FragCoord.xy) * 6.2831853;
  float occ = 0.0;
  vec2 c0 = vec2(p0) + 0.5;
  for (int i = 0; i < SAMPLES; i++) {
    float t = (float(i) + 0.5) / float(SAMPLES);
    float a = ang + float(i) * 2.39996323;
    vec3 v = viewPosPx(ivec2(floor(c0 + vec2(cos(a), sin(a)) * t * rPx))) - P;
    float vv = dot(v, v);
    float fall = max(0.0, 1.0 - vv / r2);
    occ += max(0.0, dot(v, N) * inversesqrt(vv + 1e-6) - uBias) * fall;
  }
  float ao = clamp(1.0 - uIntensity * occ / float(SAMPLES), 0.0, 1.0);
  gl_FragColor = vec4(ao, z, 0.0, 1.0);
}`;

const BLUR_FRAG = /* glsl */ `
uniform sampler2D tAO;
uniform vec2 uStep;
varying vec2 vUv;
void main(){
  vec4 c = texture2D(tAO, vUv);
  float z0 = c.y;
  if (z0 > 5e4) { gl_FragColor = c; return; }
  float tol = z0 * 0.035 + 0.04;
  float sum = c.x, ws = 1.0;
  for (int i = -4; i <= 4; i++) {
    if (i == 0) continue;
    vec4 s = texture2D(tAO, vUv + uStep * float(i));
    float w = exp(-float(i * i) * 0.09) * max(0.0, 1.0 - abs(s.y - z0) / tol);
    sum += s.x * w;
    ws += w;
  }
  gl_FragColor = vec4(sum / ws, z0, 0.0, 1.0);
}`;

// ---- bloom ---------------------------------------------------------------------------------------
const PREFILTER_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
uniform float uExposure;
varying vec2 vUv;
vec3 pick(vec2 uv){
  vec3 c = min(texture2D(tSrc, uv).rgb * uExposure, vec3(40.0));
  float br = max(c.r, max(c.g, c.b));
  float rq = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  rq = rq * rq / (4.0 * uKnee + 1e-4);
  return c * max(rq, br - uThreshold) / max(br, 1e-4);
}
float kw(vec3 c){ return 1.0 / (1.0 + max(c.r, max(c.g, c.b))); }
void main(){
  vec3 a = pick(vUv + uTexel * vec2(-1.0, -1.0));
  vec3 b = pick(vUv + uTexel * vec2( 1.0, -1.0));
  vec3 c = pick(vUv + uTexel * vec2(-1.0,  1.0));
  vec3 d = pick(vUv + uTexel * vec2( 1.0,  1.0));
  // Karis average: a single very bright texel (a sun glint) cannot flash the whole bloom
  float wa = kw(a), wb = kw(b), wc = kw(c), wd = kw(d);
  gl_FragColor = vec4((a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd), 1.0);
}`;

const DOWN_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
vec3 s(float x, float y){ return texture2D(tSrc, vUv + uTexel * vec2(x, y)).rgb; }
void main(){
  vec3 c = s(0.0, 0.0) * 0.125;
  c += (s(-2.0, 2.0) + s(2.0, 2.0) + s(-2.0, -2.0) + s(2.0, -2.0)) * 0.03125;
  c += (s(0.0, 2.0) + s(-2.0, 0.0) + s(2.0, 0.0) + s(0.0, -2.0)) * 0.0625;
  c += (s(-1.0, 1.0) + s(1.0, 1.0) + s(-1.0, -1.0) + s(1.0, -1.0)) * 0.125;
  gl_FragColor = vec4(c, 1.0);
}`;

const UP_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uScale;
varying vec2 vUv;
vec3 s(float x, float y){ return texture2D(tSrc, vUv + uTexel * vec2(x, y)).rgb; }
void main(){
  vec3 c = s(0.0, 0.0) * 4.0;
  c += (s(-1.0, 0.0) + s(1.0, 0.0) + s(0.0, -1.0) + s(0.0, 1.0)) * 2.0;
  c += s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0);
  gl_FragColor = vec4(c * (uScale / 16.0), 1.0);
}`;

// ---- composite -----------------------------------------------------------------------------------
const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uDebug;
uniform vec3 uSunUV;      // xy: sun position in uv, z: > 0 when in front of the camera
uniform vec3 uSunCol;     // glare colour × strength (0 = off)
uniform float uAspect;
uniform float uVignette;
uniform float uSat;
uniform float uGrade;
#ifdef USE_AO
  uniform sampler2D tAO;
  uniform highp sampler2D tDepth;
  uniform vec2 uAOSize;
  uniform float uAO;
  uniform float uProtect;
  uniform float uNear;
  uniform float uFar;
#endif
varying vec2 vUv;
${IGN}
void main(){
  vec3 c = texture2D(tScene, vUv).rgb;
  #ifdef USE_AO
  float d = texture2D(tDepth, vUv).x;
  if (d < 0.999999) {
    float z = uNear * uFar / (uFar - d * (uFar - uNear));
    // depth-aware upsample of the half-res AO (no bleeding across silhouettes)
    vec2 hp = vUv * uAOSize - 0.5;
    vec2 f = fract(hp);
    ivec2 b = ivec2(floor(hp));
    ivec2 mx = ivec2(uAOSize) - 1;
    vec4 s00 = texelFetch(tAO, clamp(b, ivec2(0), mx), 0);
    vec4 s10 = texelFetch(tAO, clamp(b + ivec2(1, 0), ivec2(0), mx), 0);
    vec4 s01 = texelFetch(tAO, clamp(b + ivec2(0, 1), ivec2(0), mx), 0);
    vec4 s11 = texelFetch(tAO, clamp(b + ivec2(1, 1), ivec2(0), mx), 0);
    float tol = z * 0.03 + 0.03;
    float w00 = (1.0 - f.x) * (1.0 - f.y) * max(1e-3, 1.0 - abs(s00.y - z) / tol);
    float w10 = f.x * (1.0 - f.y) * max(1e-3, 1.0 - abs(s10.y - z) / tol);
    float w01 = (1.0 - f.x) * f.y * max(1e-3, 1.0 - abs(s01.y - z) / tol);
    float w11 = f.x * f.y * max(1e-3, 1.0 - abs(s11.y - z) / tol);
    float ao = (s00.x * w00 + s10.x * w10 + s01.x * w01 + s11.x * w11) / (w00 + w10 + w01 + w11);
    // lights (lit windows, neon) are not occluded
    float lum = max(c.r, max(c.g, c.b));
    ao = mix(ao, 1.0, smoothstep(0.7, 1.4, lum) * uProtect);
    c *= mix(1.0, ao, uAO);
  }
  #endif
  c += texture2D(tBloom, vUv).rgb * uBloom;
  // sun glare: a soft veil and a few faint ghosts, scaled by how much of the disc is visible
  if (uSunUV.z > 0.0 && dot(uSunCol, uSunCol) > 1e-6) {
    float vis = 0.0;
    for (int i = 0; i < 5; i++) {
      vec2 o = i == 0 ? vec2(0.0) : vec2(i == 1 ? 1.0 : i == 2 ? -1.0 : 0.0, i == 3 ? 1.0 : i == 4 ? -1.0 : 0.0) * 0.006;
      vec2 su = uSunUV.xy + o * vec2(1.0, uAspect);
      float inside = step(0.0, su.x) * step(su.x, 1.0) * step(0.0, su.y) * step(su.y, 1.0);
      vec3 sc = texture2D(tScene, clamp(su, 0.0, 1.0)).rgb;
      vis += inside * smoothstep(3.0, 12.0, max(sc.r, max(sc.g, sc.b))) * 0.2;
    }
    if (vis > 0.0) {
      vec2 d = (vUv - uSunUV.xy) * vec2(uAspect, 1.0);
      float r = length(d);
      vec3 g = uSunCol * vis * (exp(-r * 9.0) * 0.55 + exp(-r * 2.6) * 0.12);
      // ghosts on the line through the centre
      vec2 axis = (vec2(0.5) - uSunUV.xy);
      for (int i = 0; i < 3; i++) {
        float k = i == 0 ? 0.55 : i == 1 ? 1.25 : 1.7;
        float sz = i == 0 ? 0.035 : i == 1 ? 0.06 : 0.022;
        vec2 gp = (uSunUV.xy + axis * k * 2.0 - vUv) * vec2(uAspect, 1.0);
        float gd = length(gp);
        vec3 tint = i == 0 ? vec3(1.0, 0.75, 0.45) : i == 1 ? vec3(0.5, 0.8, 1.0) : vec3(0.9, 0.6, 1.0);
        g += uSunCol * vis * tint * smoothstep(sz, sz * 0.6, gd) * 0.025;
      }
      c += g;
    }
  }
  // lens falloff
  vec2 vq = (vUv - 0.5) * vec2(uAspect, 1.0);
  c *= 1.0 - uVignette * smoothstep(0.25, 1.05, dot(vq, vq) * 1.6);
  #ifdef USE_AO
  if (uDebug > 0.5) c = uDebug < 1.5 ? vec3(texelFetch(tAO, ivec2(vUv * uAOSize), 0).x) : texture2D(tBloom, vUv).rgb * uBloom * 4.0;
  #endif
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  // a light grade on the display-referred colour: cool shadows, warm highlights, a touch more
  // saturation (split toning, balanced so mid-greys stay neutral)
  float gl = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float gLo = 1.0 - smoothstep(0.04, 0.42, gl);
  float gHi = smoothstep(0.38, 0.92, gl);
  gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.955, 0.99, 1.06), gLo * uGrade) * mix(vec3(1.0), vec3(1.045, 1.0, 0.94), gHi * uGrade);
  gl_FragColor.rgb = max(vec3(0.0), mix(vec3(gl), gl_FragColor.rgb, uSat));
  #include <colorspace_fragment>
  gl_FragColor.rgb += (ign(gl_FragCoord.xy) - 0.5) / 255.0;
}`;

const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createPost(renderer, scene, camera, { quality = 'high' } = {}) {
  if (!renderer.capabilities?.isWebGL2) return null;
  const ext = renderer.extensions;
  if (!ext.has('EXT_color_buffer_float') && !ext.has('EXT_color_buffer_half_float')) return null;

  const high = quality !== 'low';
  const LEVELS = high ? 5 : 4;
  const BLOOM_SHIFT = high ? 1 : 2; // first bloom level at 1/2 (high) or 1/4 (low) resolution

  /** Live-tunable parameters (also reachable from the console as world.post.params). */
  const params = {
    aoIntensity: 5,
    aoRadius: 0.8,
    aoRadiusK: 0.014,
    aoRadiusMax: 6,
    aoBias: 0.1,
    aoStrength: 1, // 0..1 mix
    bloomDay: { threshold: 1.2, knee: 0.45, strength: 0.35 },
    bloomNight: { threshold: 0.5, knee: 0.3, strength: 2.2 },
    glare: 1, // sun glare strength (0 = off)
    vignette: 0.15,
    saturation: 1.05,
    grade: 1, // split-tone strength (cool shadows, warm highlights)
    debug: '', // 'ao' | 'bloom': show that buffer
  };

  let enabled = true;
  let aoOn = high;
  let night = 0;
  let broken = false;
  let checked = false;
  const size = new Vector2(1, 1);
  let samples = -1;

  const rtOpts = { type: HalfFloatType, depthBuffer: false, stencilBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false };
  let sceneRT = null;
  function makeSceneRT(w, h) {
    const rt = new WebGLRenderTarget(w, h, { ...rtOpts, depthBuffer: true, samples });
    if (aoOn || high) {
      const dt = new DepthTexture(w, h);
      dt.type = FloatType;
      dt.minFilter = dt.magFilter = NearestFilter;
      rt.depthTexture = dt;
    }
    return rt;
  }
  const aoOpts = { ...rtOpts, minFilter: NearestFilter, magFilter: NearestFilter };
  const aoA = new WebGLRenderTarget(1, 1, aoOpts);
  const aoB = new WebGLRenderTarget(1, 1, aoOpts);
  const mips = [];
  for (let i = 0; i < LEVELS; i++) mips.push(new WebGLRenderTarget(1, 1, rtOpts));

  // ---- materials ----
  const aoMat = new ShaderMaterial({
    defines: { SAMPLES: high ? 12 : 8 },
    uniforms: {
      tDepth: { value: null },
      uProj: { value: new Matrix4() },
      uInvProj: { value: new Matrix4() },
      uTexel: { value: new Vector2() },
      uFull: { value: new Vector2() },
      uRadius: { value: params.aoRadius },
      uRadiusK: { value: params.aoRadiusK },
      uRadiusMax: { value: params.aoRadiusMax },
      uIntensity: { value: params.aoIntensity },
      uBias: { value: 0.1 },
    },
    vertexShader: VERT,
    fragmentShader: AO_FRAG,
    depthTest: false,
    depthWrite: false,
  });
  const blurMat = new ShaderMaterial({
    uniforms: { tAO: { value: null }, uStep: { value: new Vector2() } },
    vertexShader: VERT,
    fragmentShader: BLUR_FRAG,
    depthTest: false,
    depthWrite: false,
  });
  const preMat = new ShaderMaterial({
    uniforms: { tSrc: { value: null }, uTexel: { value: new Vector2() }, uThreshold: { value: 1 }, uKnee: { value: 0.4 }, uExposure: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: PREFILTER_FRAG,
    depthTest: false,
    depthWrite: false,
  });
  const downMat = new ShaderMaterial({
    uniforms: { tSrc: { value: null }, uTexel: { value: new Vector2() } },
    vertexShader: VERT,
    fragmentShader: DOWN_FRAG,
    depthTest: false,
    depthWrite: false,
  });
  const upMat = new ShaderMaterial({
    uniforms: { tSrc: { value: null }, uTexel: { value: new Vector2() }, uScale: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: UP_FRAG,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
    transparent: true,
  });
  const compUniforms = {
    tScene: { value: null },
    tBloom: { value: null },
    uBloom: { value: 0 },
    tAO: { value: null },
    tDepth: { value: null },
    uAOSize: { value: new Vector2() },
    uAO: { value: 1 },
    uProtect: { value: 0 },
    uNear: { value: 0.5 },
    uFar: { value: 2400 },
    uDebug: { value: 0 },
    uSunUV: { value: new Vector3() },
    uSunCol: { value: new Vector3() },
    uAspect: { value: 1 },
    uVignette: { value: 0.16 },
    uSat: { value: 1.05 },
    uGrade: { value: 1 },
  };
  const compMats = {};
  function compMat(withAO) {
    const key = withAO ? 'ao' : 'plain';
    if (!compMats[key]) {
      compMats[key] = new ShaderMaterial({
        defines: withAO ? { USE_AO: '' } : {},
        uniforms: compUniforms,
        vertexShader: VERT,
        fragmentShader: COMPOSITE_FRAG,
        depthTest: false,
        depthWrite: false,
        toneMapped: true, // the renderer adds its tone mapping + output colour space
      });
    }
    return compMats[key];
  }
  const quad = new FullScreenQuad(null);

  function pass(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }

  function setSize() {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, size.x);
    const h = Math.max(1, size.y);
    // 4× MSAA (at 2× the towers' thin mullions break up and shimmer as the camera moves), 2× only
    // when the buffer is so large that 4× would cost too much memory; none on phones
    // ('low'), whose screens are dense
    const want = !high ? 0 : w * h > 7.5e6 ? 2 : 4;
    if (!sceneRT || want !== samples) {
      samples = want;
      sceneRT?.dispose();
      sceneRT = makeSceneRT(w, h);
    } else sceneRT.setSize(w, h);
    const hw = Math.max(1, Math.round(w / 2));
    const hh = Math.max(1, Math.round(h / 2));
    aoA.setSize(hw, hh);
    aoB.setSize(hw, hh);
    for (let i = 0; i < LEVELS; i++) {
      const k = 2 ** (i + BLOOM_SHIFT);
      mips[i].setSize(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k)));
    }
    aoMat.uniforms.uTexel.value.set(1 / w, 1 / h);
    aoMat.uniforms.uFull.value.set(w, h);
    compUniforms.uAOSize.value.set(hw, hh);
  }

  function renderDirect() {
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }

  /** Whether this frame goes through the HDR target (false: straight to the screen). */
  const composited = () => enabled && !broken;

  /**
   * Compile `obj`'s shaders, lit by the scene, for the buffer the scene is really drawn into.
   * three keys programs by the current render target (screen: sRGB + tone mapping; HDR target:
   * linear, none), so compiling with the screen bound would build programs the frame never uses
   * and the first frame would compile them all again.
   */
  function compile(obj, cam) {
    const prev = renderer.getRenderTarget();
    if (composited() && !sceneRT) setSize();
    renderer.setRenderTarget(composited() ? sceneRT : null);
    try {
      return renderer.compileAsync(obj, cam, scene);
    } finally {
      renderer.setRenderTarget(prev);
    }
  }

  /** Compile this chain's own passes up front (resolves when they are ready). */
  function precompile(cam) {
    if (!composited()) return Promise.resolve();
    const geo = new PlaneGeometry(2, 2);
    geo.deleteAttribute('normal'); // like the full-screen quad's (normals are part of the program key)
    const inner = new Scene();
    for (const m of [aoMat, blurMat, preMat, downMat, upMat]) inner.add(new Mesh(geo, m));
    const out = new Scene();
    out.add(new Mesh(geo, compMat(aoOn && !!sceneRT.depthTexture && params.aoStrength > 0.001)));
    const prev = renderer.getRenderTarget();
    const jobs = [];
    try {
      renderer.setRenderTarget(mips[0]); // intermediate passes: linear, no tone mapping
      jobs.push(renderer.compileAsync(inner, cam));
      renderer.setRenderTarget(null); // the composite goes to the screen
      jobs.push(renderer.compileAsync(out, cam));
    } finally {
      renderer.setRenderTarget(prev);
    }
    return Promise.all(jobs).finally(() => geo.dispose());
  }

  function render() {
    const info = renderer.info;
    info.autoReset = false;
    info.reset();
    if (!composited()) return renderDirect();
    if (!sceneRT) setSize();

    // scene → MSAA HDR target (resolved to a texture, depth too)
    renderer.setRenderTarget(sceneRT);
    if (!checked) {
      checked = true;
      const gl = renderer.getContext();
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        broken = true;
        console.warn('post: HDR render target unsupported, rendering directly');
        return renderDirect();
      }
    }
    renderer.render(scene, camera);

    const autoClear = renderer.autoClear;
    const useAO = aoOn && !!sceneRT.depthTexture && params.aoStrength > 0.001;
    if (useAO) {
      const u = aoMat.uniforms;
      u.tDepth.value = sceneRT.depthTexture;
      u.uProj.value.copy(camera.projectionMatrix);
      u.uInvProj.value.copy(camera.projectionMatrixInverse);
      u.uRadius.value = params.aoRadius;
      u.uRadiusK.value = params.aoRadiusK;
      u.uRadiusMax.value = params.aoRadiusMax;
      u.uIntensity.value = params.aoIntensity * lerp(1, 0.75, night);
      u.uBias.value = params.aoBias;
      pass(aoMat, aoA);
      blurMat.uniforms.tAO.value = aoA.texture;
      blurMat.uniforms.uStep.value.set(1 / aoA.width, 0);
      pass(blurMat, aoB);
      blurMat.uniforms.tAO.value = aoB.texture;
      blurMat.uniforms.uStep.value.set(0, 1 / aoA.height);
      pass(blurMat, aoA);
    }

    // bloom
    const bd = params.bloomDay;
    const bn = params.bloomNight;
    const nb = smoothstep(0.35, 1, night);
    const strength = lerp(bd.strength, bn.strength, nb);
    if (strength > 0.001) {
      preMat.uniforms.tSrc.value = sceneRT.texture;
      preMat.uniforms.uTexel.value.set(1 / sceneRT.width, 1 / sceneRT.height);
      preMat.uniforms.uThreshold.value = lerp(bd.threshold, bn.threshold, nb);
      preMat.uniforms.uKnee.value = lerp(bd.knee, bn.knee, nb);
      preMat.uniforms.uExposure.value = renderer.toneMappingExposure;
      pass(preMat, mips[0]);
      for (let i = 1; i < LEVELS; i++) {
        downMat.uniforms.tSrc.value = mips[i - 1].texture;
        downMat.uniforms.uTexel.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height);
        pass(downMat, mips[i]);
      }
      renderer.autoClear = false;
      for (let i = LEVELS - 2; i >= 0; i--) {
        upMat.uniforms.tSrc.value = mips[i + 1].texture;
        upMat.uniforms.uTexel.value.set(1 / mips[i + 1].width, 1 / mips[i + 1].height);
        pass(upMat, mips[i]);
      }
      renderer.autoClear = autoClear;
    }

    // composite → screen (tone mapping + sRGB applied by the renderer for this material)
    compUniforms.tScene.value = sceneRT.texture;
    compUniforms.tBloom.value = mips[0].texture;
    compUniforms.uBloom.value = strength / LEVELS / Math.max(0.05, renderer.toneMappingExposure);
    compUniforms.uDebug.value = params.debug === 'ao' ? 1 : params.debug === 'bloom' ? 2 : 0;
    compUniforms.uAspect.value = sceneRT.width / sceneRT.height;
    compUniforms.uVignette.value = params.vignette;
    compUniforms.uSat.value = params.saturation;
    compUniforms.uGrade.value = params.grade;
    // sun on screen (direction far along the sun ray)
    _sun.copy(U.uSunDir.value).multiplyScalar(1500).add(camera.position).project(camera);
    const front = _sun.z < 1 && U.uSunDir.value.y > -0.02 ? 1 : 0;
    compUniforms.uSunUV.value.set(_sun.x * 0.5 + 0.5, _sun.y * 0.5 + 0.5, front);
    const gk = params.glare * (1 - 0.85 * nb);
    const sc = U.uSunColor.value;
    compUniforms.uSunCol.value.set(sc.r * gk, sc.g * gk, sc.b * gk);
    if (useAO) {
      compUniforms.tAO.value = aoA.texture;
      compUniforms.tDepth.value = sceneRT.depthTexture;
      compUniforms.uAO.value = params.aoStrength;
      compUniforms.uProtect.value = night;
      compUniforms.uNear.value = camera.near;
      compUniforms.uFar.value = camera.far;
    }
    pass(compMat(useAO), null);
  }

  return {
    params,
    render,
    compile,
    precompile,
    setSize,
    setNight(n) {
      night = Math.min(1, Math.max(0, n || 0));
    },
    setEnabled(on) {
      enabled = !!on;
    },
    setAO(on) {
      const want = !!on && high;
      if (want === aoOn) return;
      aoOn = want;
    },
    get enabled() {
      return enabled && !broken;
    },
    get quality() {
      return high ? 'high' : 'low';
    },
    dispose() {
      sceneRT?.dispose();
      sceneRT?.depthTexture?.dispose();
      aoA.dispose();
      aoB.dispose();
      for (const m of mips) m.dispose();
      for (const m of [aoMat, blurMat, preMat, downMat, upMat, ...Object.values(compMats)]) m.dispose();
      quad.dispose();
      renderer.info.autoReset = true;
    },
  };
}
