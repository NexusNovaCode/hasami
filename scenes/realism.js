// Ported from Studio-Core (MIT, same author): principles/explainer_3d/web/realism.js.
// The stage's realism layer (REALISM.md, "Engine gaps"): what a real camera adds to a frame. Every piece is a
// style setting in look3d, and a style that sets none of them renders exactly as before (one plain render).
//
//   samples, shutter  sub-frame accumulation: the frame is drawn `samples` times at times spread over the open
//                     shutter (a share of one frame: 0.5 is a film camera's 180 degrees), each a fraction of a
//                     pixel apart, and averaged. Moving things blur along their path; edges come out clean.
//   dof               depth of field inside the same loop: each sample's camera sits at a point of the lens
//                     (an aperture disc) and is sheared so the focus plane stays put; the rest goes soft.
//                     {on, aperture, focus}: aperture is the blur radius of something infinitely far, as a share
//                     of the frame height (scale-free: a 3-unit fridge and a 60 000 km ring blur alike).
//   env               real image-based light: {id, intensity, rotation} names a CC0 HDRI (realism.py fetches it
//                     into STUDIO_DATA once; render.py copies it into the project). Unset: the generated room.
//   tone              neutral (graphic palettes keep their colours), agx or aces (filmic, for realistic looks).
//   tone_saturation   filmic curves pull colour toward grey (a warm orange drifts to beige): this gives it back
//                     after the curve (1: the curve as it is; about 1.3 keeps a designed palette's colours).
//   mist              a diffusion filter (a Black Pro-Mist): the frame's highlights spread a soft, warm glow over
//                     what is round them, gently, after the lens; shadows and mid-tones are untouched.
//                     {amount, threshold, radius, tint}: how strong, how bright a pixel must be to glow (0..1),
//                     how far the glow spreads (a share of the frame height) and its colour. Unset: no glow.
//
// Haze and layered materials are kit.js (they are materials, not the camera). Everything here is a pure function
// of (t, sample index): the same frame always comes out the same, in any order.
import * as THREE from 'three';

export const REALISM_DEFAULTS = Object.freeze({
  samples: 1,
  shutter: 0.5,
  fps: 30,
  dof: Object.freeze({ on: false, aperture: 0.006, focus: null }),
  env: null,
  tone: 'neutral',
  tone_saturation: 1,
  mist: null,
});

const TONES = { neutral: THREE.NeutralToneMapping, agx: THREE.AgXToneMapping, aces: THREE.ACESFilmicToneMapping };

/** The look's realism settings, with defaults and in range. A look without them gets the defaults (all off). */
export function realism(look = {}) {
  const n = Math.round(Number(look.samples) || 1);
  const dof = look.dof && typeof look.dof === 'object' ? look.dof : {};
  const env = look.env && typeof look.env === 'object' && look.env.id && look.env.id !== 'none' ? look.env : null;
  return {
    samples: Math.min(64, Math.max(1, n)),
    shutter: Math.min(1, Math.max(0, Number(look.shutter ?? REALISM_DEFAULTS.shutter))),
    fps: Number(look.fps) > 0 ? Number(look.fps) : REALISM_DEFAULTS.fps,
    dof: {
      on: !!dof.on,
      aperture: Math.max(0, Number(dof.aperture ?? REALISM_DEFAULTS.dof.aperture)),
      focus: dof.focus ?? null,
    },
    env: env && {
      id: String(env.id),
      url: env.url || null,
      intensity: Number(env.intensity ?? 1),
      rotation: Number(env.rotation ?? 0),
    },
    tone: TONES[look.tone] !== undefined ? look.tone : 'neutral',
    tone_saturation: Math.min(2, Math.max(0.5, Number(look.tone_saturation ?? 1) || 1)),
    mist: mistSettings(look.mist),
  };
}

/** The diffusion filter's settings in range, or null when the look sets none (or `on: false`, or no amount). */
export function mistSettings(m) {
  if (!m || typeof m !== 'object' || m.on === false) return null;
  const amount = Math.min(1, Math.max(0, Number(m.amount ?? 0.25) || 0));
  if (amount <= 0) return null;
  return {
    amount,
    threshold: Math.min(0.95, Math.max(0, Number(m.threshold ?? 0.62))),
    radius: Math.min(0.06, Math.max(0.002, Number(m.radius ?? 0.018))),
    tint: typeof m.tint === 'string' ? m.tint : '#ffffff',
  };
}

const CUSTOM_STUB = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
let toneChunk = null;
/** The renderer's tone mapping for the settings: the named curve, or (a filmic curve with tone_saturation) three's
 *  custom slot holding that curve with the colour given back. The chunk is the page's (one look per reel). */
export function toneMapping(real) {
  const name = typeof real === 'string' ? real : real.tone;
  const sat = typeof real === 'string' ? 1 : real.tone_saturation;
  if (name === 'neutral' || !TONES[name] || Math.abs(sat - 1) < 1e-3) return TONES[name] ?? THREE.NeutralToneMapping;
  if (toneChunk === null) toneChunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  const curve = name === 'agx' ? 'AgXToneMapping' : 'ACESFilmicToneMapping';
  THREE.ShaderChunk.tonemapping_pars_fragment = toneChunk.replace(
    CUSTOM_STUB,
    `vec3 CustomToneMapping( vec3 color ) { vec3 c = ${curve}( color ); float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); return clamp( mix( vec3( l ), c, ${sat.toFixed(4)} ), 0.0, 1.0 ); }`
  );
  return THREE.CustomToneMapping;
}

/** The radical inverse in base b: a low-discrepancy sequence, so a few samples already cover the range evenly. */
export function halton(i, b) {
  let f = 1,
    r = 0;
  for (; i > 0; i = Math.floor(i / b)) {
    f /= b;
    r += f * (i % b);
  }
  return r;
}

/** Where each of n samples sits: `dt` seconds from the frame's time (centred on it, spread evenly over the open
 *  shutter), `jx`/`jy` a sub-pixel offset (-0.5..0.5 px) and `ax`/`ay` a point on the unit lens disc. Fixed for a
 *  given n, so the render is deterministic. One sample is the plain render: no offset at all. */
export function samplePlan(n, shutter, fps) {
  if (n <= 1) return [{ dt: 0, jx: 0, jy: 0, ax: 0, ay: 0 }];
  const open = shutter / fps;
  return Array.from({ length: n }, (_, i) => {
    const r = Math.sqrt(halton(i + 1, 5)),
      a = 2 * Math.PI * halton(i + 1, 7); // uniform on the disc, not tied to time
    return {
      dt: ((i + 0.5) / n - 0.5) * open,
      jx: halton(i + 1, 2) - 0.5,
      jy: halton(i + 1, 3) - 0.5,
      ax: r * Math.cos(a),
      ay: r * Math.sin(a),
    };
  });
}

/** The projection shear (added to elements 8 and 9 of a perspective matrix) that keeps the plane at distance
 *  `d` in place when the camera moves (ox, oy) in its own right/up axes, plus a sub-pixel shift (jx, jy px). */
export function lensShear(P00, P11, ox, oy, d, jx = 0, jy = 0, W = 1, H = 1) {
  return [(-P00 * ox) / d + (2 * jx) / W, (-P11 * oy) / d + (2 * jy) / H];
}

/** The lens radius in world units for a focus distance d: `aperture` is the blur radius of a point at infinity as
 *  a share of the frame height, which is P11 * radius / d in NDC (the frame height is 2). */
export const lensRadius = (aperture, d, P11) => (aperture * 2 * d) / Math.max(1e-6, P11);

/** The blur radius in pixels of a point at depth z (along the view) when the lens focuses at d: the lens above makes a
 *  point at infinity blur by `aperture` of the frame height, and a point at z by that times |d / z - 1|. */
export const blurPx = (aperture, H, d, z) => aperture * H * Math.abs(d / Math.max(1e-6, z) - 1);

/** The subject is never blurred (the owner, 6 Dec 2026: depth of field blurs the background only). For a subject whose
 *  depth along the view runs from zNear to zFar: the focus that blurs both ends alike (their harmonic mean) unless the
 *  shot names one (`focus`), and the widest aperture up to `aperture` that keeps every point of the subject within
 *  `limit` pixels. Whatever the shot asks, the subject's blur never passes the limit; what lies behind it still blurs. */
export function subjectFocus(zNear, zFar, aperture, H, limit, focus = null) {
  const zn = Math.max(1e-3, Math.min(zNear, zFar)),
    zf = Math.max(zn, Math.max(zNear, zFar));
  const d = focus ?? 2 / (1 / zn + 1 / zf);
  const worst = Math.max(Math.abs(d / zn - 1), Math.abs(d / zf - 1));
  return { d, aperture: worst > 0 ? Math.min(aperture, limit / (H * worst)) : aperture };
}

/** The sharpest the subject must be: its blur radius as a share of the frame height (2.3 px on a 1920 frame). */
export const SUBJECT_SHARP = 0.0012;

const QUAD_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const SRGB = `
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }`;

/** Averages frames drawn on the canvas: each one is copied off the canvas (premultiplied sRGB, 8 bits), turned to
 *  linear light and added into a half-float target; resolve() writes the mean back onto the canvas. Averaging in
 *  linear light is what a sensor does: a bright light dragged across the frame stays bright. */
export class Accumulator {
  constructor(renderer, W, H) {
    this.renderer = renderer;
    this.copy = new THREE.FramebufferTexture(W, H);
    this.sum = new THREE.WebGLRenderTarget(W, H, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = (mat) => {
      const s = new THREE.Scene();
      s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
      return s;
    };
    this.addMat = new THREE.ShaderMaterial({
      uniforms: { src: { value: this.copy }, w: { value: 1 } },
      vertexShader: QUAD_VERT,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneFactor,
      fragmentShader: `uniform sampler2D src; uniform float w; varying vec2 vUv; ${SRGB}
        void main() { vec4 c = texture2D(src, vUv); vec3 lin = c.a > 0.0 ? toLinear(clamp(c.rgb / c.a, 0.0, 1.0)) * c.a : vec3(0.0);
          gl_FragColor = vec4(lin, c.a) * w; }`,
    });
    this.outMat = new THREE.ShaderMaterial({
      uniforms: { src: { value: this.sum.texture } },
      vertexShader: QUAD_VERT,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      fragmentShader: `uniform sampler2D src; varying vec2 vUv; ${SRGB}
        void main() { vec4 c = texture2D(src, vUv); float a = clamp(c.a, 0.0, 1.0);
          gl_FragColor = a > 0.0 ? vec4(toSrgb(clamp(c.rgb / c.a, 0.0, 1.0)) * a, a) : vec4(0.0); }`,
    });
    this.addScene = quad(this.addMat);
    this.outScene = quad(this.outMat);
  }

  /** Add what is on the canvas now, weighted w (1/n); `first` clears the sum. */
  add(w, first) {
    const r = this.renderer,
      ac = r.autoClear;
    r.copyFramebufferToTexture(this.copy);
    r.setRenderTarget(this.sum);
    if (first) {
      r.setClearColor(0x000000, 0);
      r.clear(true, false, false);
    }
    this.addMat.uniforms.w.value = w;
    r.autoClear = false;
    r.render(this.addScene, this.cam);
    r.autoClear = ac;
    r.setRenderTarget(null);
  }

  /** The mean, onto the canvas. */
  resolve() {
    const r = this.renderer,
      ac = r.autoClear;
    r.setRenderTarget(null);
    r.autoClear = false;
    r.render(this.outScene, this.cam);
    r.autoClear = ac;
  }
}

/** The diffusion filter (look3d.mist): the finished frame's highlights, bright-passed at a quarter size, blurred
 *  twice (across, then down) and added back over the canvas, tinted. Linear light throughout, so a bright gold
 *  edge glows gold and a mid grey never lifts. The canvas is premultiplied: the glow adds its own alpha, so it also
 *  shows over a transparent ground (a window's 3D layered on the flow). */
export class Mist {
  constructor(renderer, W, H, mist) {
    this.renderer = renderer;
    this.copy = new THREE.FramebufferTexture(W, H);
    const w = Math.max(8, Math.round(W / 4)),
      h = Math.max(8, Math.round(H / 4));
    const rt = () =>
      new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        depthBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
    this.a = rt();
    this.b = rt();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = (mat) => {
      const s = new THREE.Scene();
      s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
      return s;
    };
    const px = [1 / W, 1 / H];
    this.bright = quad(
      new THREE.ShaderMaterial({
        uniforms: { src: { value: this.copy }, px: { value: new THREE.Vector2(...px) }, th: { value: mist.threshold } },
        vertexShader: QUAD_VERT,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
        fragmentShader: `uniform sampler2D src; uniform vec2 px; uniform float th; varying vec2 vUv; ${SRGB}
        vec3 lin(vec2 o) { vec4 c = texture2D(src, vUv + o * px); return c.a > 0.0 ? toLinear(clamp(c.rgb / c.a, 0.0, 1.0)) * c.a : vec3(0.0); }
        void main() { vec3 c = 0.25 * (lin(vec2(-1.0, -1.0)) + lin(vec2(1.0, -1.0)) + lin(vec2(-1.0, 1.0)) + lin(vec2(1.0, 1.0)));
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), t = toLinear(vec3(th)).r;
          gl_FragColor = vec4(c * smoothstep(t, t + 0.5 * (1.0 - t), l), 1.0); }`,
      })
    );
    const blur = (src, dir) =>
      quad(
        new THREE.ShaderMaterial({
          uniforms: {
            src: { value: src },
            step: { value: new THREE.Vector2(dir[0] / w, dir[1] / h).multiplyScalar((mist.radius * h) / 6) },
          },
          vertexShader: QUAD_VERT,
          depthTest: false,
          depthWrite: false,
          blending: THREE.NoBlending,
          fragmentShader: `uniform sampler2D src; uniform vec2 step; varying vec2 vUv;
        void main() { vec3 s = vec3(0.0); float n = 0.0;
          for (int i = -6; i <= 6; i++) { float k = exp(-float(i * i) / 18.0); s += texture2D(src, vUv + step * float(i)).rgb * k; n += k; }
          gl_FragColor = vec4(s / n, 1.0); }`,
        })
      );
    this.across = blur(this.a.texture, [1, 0]);
    this.down = blur(this.b.texture, [0, 1]);
    const tint = new THREE.Color(mist.tint); // three keeps colours linear: the tint is in linear light already
    this.add = quad(
      new THREE.ShaderMaterial({
        uniforms: {
          src: { value: this.a.texture },
          amount: { value: mist.amount },
          tint: { value: new THREE.Vector3(tint.r, tint.g, tint.b) },
        },
        vertexShader: QUAD_VERT,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneFactor,
        fragmentShader: `uniform sampler2D src; uniform float amount; uniform vec3 tint; varying vec2 vUv; ${SRGB}
        void main() { vec3 g = texture2D(src, vUv).rgb * tint * amount; vec3 e = toSrgb(clamp(g, 0.0, 1.0));
          gl_FragColor = vec4(e, max(e.r, max(e.g, e.b))); }`,
      })
    );
  }

  /** Spread the canvas's highlights over it (call after the frame is drawn, before 2D labels). */
  apply() {
    const r = this.renderer,
      ac = r.autoClear;
    r.setRenderTarget(null);
    r.copyFramebufferToTexture(this.copy);
    r.autoClear = false;
    for (const [scene, target] of [
      [this.bright, this.a],
      [this.across, this.b],
      [this.down, this.a],
    ]) {
      r.setRenderTarget(target);
      r.render(scene, this.cam);
    }
    r.setRenderTarget(null);
    r.render(this.add, this.cam);
    r.autoClear = ac;
  }
}

/** A Radiance (.hdr) environment from `url`, prefiltered for image-based light. Resolves to the texture, or to null
 *  when it can't load (the stage keeps its generated room: a missing file never stops a render). */
export async function loadEnv(renderer, url) {
  try {
    const { RGBELoader } = await import('./vendor/addons/RGBELoader.js');
    const hdr = await new RGBELoader().loadAsync(url);
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const tex = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
    pmrem.dispose();
    return tex;
  } catch (e) {
    console.warn(`environment ${url} did not load: ${e?.message || e}`);
    return null;
  }
}
