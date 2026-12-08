// Surface and air for the realistic look, ported from Studio-Core's explainer kit (principles/explainer_3d/web/kit.js,
// MIT, same author). Two pieces only: layered surfaces (the variation a real surface has, no textures) and haze (a
// light air that lifts what is far, never darkens it). Everything is a pure function of the scene: the same frame
// always gives the same pixels.
import * as THREE from 'three';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// ------------------------------------------------------------------ layered surfaces
/** What a layered surface varies, and by how much. `scale` is the size of its large features in the object's own
 *  units (the noise lives on the object, so a moving part carries its surface with it). */
export const LAYER_DEFAULTS = Object.freeze({
  scale: 0.35,
  color: 0.07,
  rough: 0.18,
  bump: 0.35,
  fine: 0.5,
  cavity: 0.35,
  stretch: [1, 1, 1],
  seed: 7,
});
/** Each preset's own character: clay is soft and dusty, satin a fine even grain, metal brushed in one direction. */
export const PRESET_LAYERS = Object.freeze({
  clay: { color: 0.08, rough: 0.12, bump: 0.45, fine: 0.6, cavity: 0.4 },
  satin: { color: 0.05, rough: 0.2, bump: 0.25, fine: 0.4, cavity: 0.3 },
  metal: { color: 0.02, rough: 0.3, bump: 0.12, fine: 0.7, cavity: 0.25, stretch: [10, 1, 1] },
});

// value noise on the object, seeded (the same frame always gets the same surface), and its fractal sum
const NOISE_GLSL = `
float lyHash(vec3 p) { p = fract(p * 0.3183099 + lySeed); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float lyNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(lyHash(i), lyHash(i + vec3(1,0,0)), f.x), mix(lyHash(i + vec3(0,1,0)), lyHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(lyHash(i + vec3(0,0,1)), lyHash(i + vec3(1,0,1)), f.x), mix(lyHash(i + vec3(0,1,1)), lyHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float lyFbm(vec3 x) { return 0.5 * lyNoise(x) + 0.3 * lyNoise(x * 2.03 + 11.7) + 0.2 * lyNoise(x * 4.11 + 3.1); }
`;

/** A material with the layers a real surface has, on top of its own colour and roughness: colour that wanders a
 *  little (low-frequency noise), darker cavities and creases (from the surface's curvature), a two-scale bump (a
 *  broad wave and a fine grain), the fine grain fading out once it is smaller than a pixel, and roughness varied by
 *  the same noise. Returns the same material, patched at compile time. */
export function layered(material, opts = {}) {
  const o = { ...LAYER_DEFAULTS, ...opts };
  const st = o.stretch || [1, 1, 1];
  const uniforms = {
    lySeed: { value: new THREE.Vector3((o.seed * 0.137) % 1, (o.seed * 0.291) % 1, (o.seed * 0.443) % 1) },
    lyScale: { value: new THREE.Vector3(st[0] / o.scale, st[1] / o.scale, st[2] / o.scale) },
    lyAmt: { value: new THREE.Vector4(o.color, o.rough, o.bump, o.cavity) },
    lyFine: { value: o.fine },
  };
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, r) => {
    if (prev) prev.call(material, shader, r);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 lyObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nlyObj = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 lyObj;
uniform vec3 lySeed; uniform vec3 lyScale; uniform vec4 lyAmt; uniform float lyFine;
${NOISE_GLSL}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 lyP = lyObj * lyScale;
float lyBig = lyFbm(lyP);
// the fine grain fades once one grain is smaller than about a pixel (far away), instead of shimmering
float lyFade = lyFine * (1.0 - smoothstep(0.35, 1.0, length(fwidth(lyP * 9.0))));
float lySmall = lyNoise(lyP * 9.0 + 5.3);
diffuseColor.rgb *= 1.0 + lyAmt.x * (lyBig - 0.5) * 2.0;
// cavities: where the surface curves in (normals converging), it darkens, as dust and shade gather there
vec3 lyV = -vViewPosition;
vec3 lyDx = dFdx(lyV), lyDy = dFdy(lyV);
float lyCav = 0.0;
#ifndef FLAT_SHADED
{ vec3 lyN = normalize(vNormal);
  float lyK = (dot(dFdx(lyN), lyDx) + dot(dFdy(lyN), lyDy)) / max(1e-8, dot(lyDx, lyDx) + dot(lyDy, lyDy));
  lyCav = smoothstep(0.0, 1.0, -lyK * length(1.0 / lyScale) * 0.6) * (0.6 + 0.8 * lyBig); }
#endif
diffuseColor.rgb *= 1.0 - lyAmt.w * clamp(lyCav, 0.0, 1.0);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor * (1.0 + lyAmt.y * ((lyBig - 0.5) * 1.4 + (lySmall - 0.5) * 0.6 * lyFade)), 0.03, 1.0);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{ // two-scale bump from the same noise (derivative bump: no UVs or tangents needed)
  float lyH = (lyBig + 0.35 * lySmall * lyFade) * lyAmt.z * 0.02 * length(1.0 / lyScale);
  vec3 lyR1 = cross(lyDy, normal), lyR2 = cross(normal, lyDx);
  float lyDet = dot(lyDx, lyR1);
  vec3 lyGrad = sign(lyDet) * (dFdx(lyH) * lyR1 + dFdy(lyH) * lyR2);
  normal = normalize(abs(lyDet) * normal - lyGrad);
}`
      );
  };
  const prevKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${prevKey()}|layered`;
  material.userData.layered = o;
  return material;
}

// ------------------------------------------------------------------ haze
/** The air settings, checked: null when off. colour: the haze's colour (a light one: haze lightens, never darkens);
 *  far: the distance (world units) at which it reaches 1 - 1/e of `amount`; amount: the most it covers (0..1);
 *  floor, falloff: it is thickest at y = floor and thins upward over `falloff` (unset: even at every height). */
export function airSettings(air) {
  if (!air || typeof air !== 'object' || air.on === false) return null;
  return {
    colour: air.colour || air.color || '#ffffff',
    far: Math.max(1e-3, Number(air.far) || 20),
    amount: clamp(Number(air.amount ?? 0.6)),
    floor: Number(air.floor ?? 0),
    falloff: Number(air.falloff) > 0 ? Number(air.falloff) : 1e6,
  };
}

/** Set up the haze for a scene: one chunk added to every fogged material at compile time (apply() before the first
 *  render). A material made later falls back to three's own linear fog at about the same distances. */
export function haze(scene, air) {
  const a = airSettings(air);
  if (!a) return null;
  const col = new THREE.Color(a.colour);
  const srgb = col.clone().convertLinearToSRGB(); // fog is mixed after the output transform: the colour as written
  const u = {
    hzColor: { value: new THREE.Vector3(srgb.r, srgb.g, srgb.b) },
    hzFar: { value: a.far },
    hzAmount: { value: a.amount },
    hzFloor: { value: a.floor },
    hzFalloff: { value: a.falloff },
  };
  scene.fog = new THREE.Fog(col, 0, (a.far * 3) / Math.max(0.05, a.amount));
  const done = new WeakSet();
  const patch = (m) => {
    if (!m || done.has(m) || m.fog === false || m.isShaderMaterial || m.isSpriteMaterial || m.isPointsMaterial) return;
    done.add(m);
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (shader, r) => {
      if (prev) prev.call(m, shader, r);
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 hzWorld;')
        .replace(
          '#include <fog_vertex>',
          `#include <fog_vertex>
{ vec4 hzP = vec4(transformed, 1.0);
#ifdef USE_BATCHING
  hzP = batchingMatrix * hzP;
#endif
#ifdef USE_INSTANCING
  hzP = instanceMatrix * hzP;
#endif
  hzWorld = (modelMatrix * hzP).xyz; }`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 hzWorld;\nuniform vec3 hzColor; uniform float hzFar, hzAmount, hzFloor, hzFalloff;'
        )
        .replace(
          '#include <fog_fragment>',
          `{
  float hzK = 1.0 / hzFalloff, hzH0 = max(0.0, cameraPosition.y - hzFloor), hzH1 = max(0.0, hzWorld.y - hzFloor), hzDh = hzH1 - hzH0;
  float hzMean = abs(hzDh) > 1e-4 ? (exp(-hzK * hzH0) - exp(-hzK * hzH1)) / (hzK * hzDh) : exp(-hzK * hzH0);
  float hzF = hzAmount * (1.0 - exp(-length(hzWorld - cameraPosition) / hzFar * hzMean));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, max(gl_FragColor.rgb, hzColor), hzF);
}`
        );
    };
    const prevKey = m.customProgramCacheKey.bind(m);
    m.customProgramCacheKey = () => `${prevKey()}|haze`;
    m.needsUpdate = true;
  };
  return {
    settings: a,
    u,
    apply: (root) =>
      root.traverse((o) => {
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(patch);
      }),
  };
}
