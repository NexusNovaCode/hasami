// The 3D stage behind Hasami's scenes: one lit place the whole video is shot in.
//
// The rules it follows (they are written out in knowledge/scenes.md):
//   - a dark scene is a lit dark: a tinted backdrop, haze, a floor that gives contact, never flat black;
//   - a thing stands in a real place when the line is about an everyday object (a kitchen counter, a desk);
//   - one motivated key light, a rim to separate the subject, a little fill;
//   - a lens, not a diagram: every frame is drawn several times across an open shutter and an aperture,
//     so moving things blur along their path and whatever is off the focus plane goes soft;
//   - the camera works like a crew's: a shot size, an angle, one motivated move that starts already moving and
//     settles on the line's stress, then breathes (src/direct.js chooses them; `view` on a scene);
//   - the world moves, not only the camera: parts arrive, light up, open, spin; dots run along what flows.
// Everything is a function of time: the same second always gives the same frame.
import * as THREE from 'three';
import { haze, layered, PRESET_LAYERS } from './kit.js';
import {
  Accumulator,
  halton,
  lensRadius,
  lensShear,
  loadEnv,
  Mist,
  SUBJECT_SHARP,
  samplePlan,
  subjectFocus,
} from './realism.js';
import { RoomEnvironment } from './vendor/addons/RoomEnvironment.js';
import { RoundedBoxGeometry } from './vendor/addons/RoundedBoxGeometry.js';

const kit = window.__kit;
const { D, T, S, W, H } = kit;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (p) => 1 - (1 - clamp(p)) ** 3;
const inOut = (p) => {
  p = clamp(p);
  return p * p * p * (p * (p * 6 - 15) + 10);
};
const land = (p) => {
  p = clamp(p);
  const c = 1.4;
  return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2;
};
// A move that is already travelling on its first frame and settles: a cut on motion.
const glide = (p) => 1 - (1 - clamp(p)) ** 2.2;
// The same, held back over its first 12 %, for the video's very first frame (it must be sharp).
const ramp = (p) => {
  p = clamp(p);
  const k = Math.min(1, p / 0.12);
  return glide(p) * (1 - (1 - k) * (1 - k));
};
const lerp = (a, b, p) => a + (b - a) * p;
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const col = (hex) => new THREE.Color(hex);
const mixc = (a, b, p) => col(a).lerp(col(b), p);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DEG = Math.PI / 180;
const HOT = T.hot || '#ff7a3d',
  COLD = T.cold || '#5ab8ff';

const SUBJECTS = new Set(['globe', 'network', 'bars', 'particles', 'object']);
const draft = (D.samples || 12) < 8;
// A style's look: "flat_shading" shows every face of a shape as one flat colour, the low-poly look.
const FLAT = D.look?.flat_shading === true;
// The default look is Studio-Core's realistic one (scenes/realism.js): real studio light, a neutral haze, a lens that
// averages in linear light, a soft glow on highlights only. A style turns it off with "realism": false (or flat shading).
const REAL = !FLAT && D.look?.realism !== false;
// Real size in the realistic look (Studio-Core sets.js). Things here are drawn about K times life size (a microwave
// is 2.4 units wide, about 0.5 m), so the room round them is drawn K times life size too, in metres times K. The
// worktop's top is y = 0; a person's eye is EYE - WORK metres above it.
const K = 4.8;
const WORK = 0.91; // a worktop's top above the floor (a standard 900 mm run)
const EYE = 1.6; // a person standing
/** A camera brought down to eye height `eyeY` round what it looks at: it keeps its distance and its bearing, so the
 *  framing holds and only the angle drops to a person's (sets.js toEye; the rig calls it every frame). */
function toEye(pos, tg, eyeY) {
  if (pos.y <= eyeY) return pos;
  const d = pos.distanceTo(tg),
    dy = eyeY - tg.y;
  const flat = new THREE.Vector3(pos.x - tg.x, 0, pos.z - tg.z);
  const h = Math.sqrt(Math.max(0, d * d - dy * dy));
  if (flat.lengthSq() < 1e-9) flat.set(0, 0, 1);
  flat.setLength(h);
  return new THREE.Vector3(tg.x + flat.x, eyeY, tg.z + flat.z);
}

/** The models this video shows, loaded once: { name: the model's root }. One that does not load is left out. */
const MODELS = {};
async function loadModels(urls) {
  const names = Object.keys(urls || {});
  if (!names.length) return;
  const { GLTFLoader } = await import('./vendor/addons/loaders/GLTFLoader.js');
  await Promise.all(
    names.map(async (n) => {
      try {
        MODELS[n] = (await new GLTFLoader().loadAsync(urls[n])).scene;
      } catch (err) {
        console.warn(`The model "${n}" did not load:`, err.message);
      }
    })
  );
}

/** The wood a real desk and floor are made of; without it they fall back to plain colour. */
const WOOD = {};
async function loadWood() {
  if (!REAL || !(D.scenes || []).some((s) => s.place && s.place !== 'studio')) return;
  try {
    const maps = await Promise.all(
      ['color', 'normal', 'roughness'].map((n) =>
        new THREE.TextureLoader().loadAsync(new URL(`./surfaces/wood-dark-${n}.jpg`, import.meta.url).href)
      )
    );
    maps[0].colorSpace = THREE.SRGBColorSpace;
    [WOOD.color, WOOD.normal, WOOD.roughness] = maps;
  } catch {
    /* plain colour */
  }
}

// ---------- a table in a real room (Studio-Core places.json and film_blender.py): the small thing's place ----------
// A scanned surface at its real size under the thing, soft cards of light round it, and a photograph of a real room far
// behind, dim and out of focus. `look`: where across the photograph the lens faces; `tile`: the surface's width, metres.
const BENCH = {
  workbench: { surface: 'wood-dark', tile: 0.42, shade: [0.95, 0.74, 0.6], contrast: 1.25, look: 0.5, mat: true },
  desk: { surface: 'wood-dark', tile: 0.42, shade: [0.95, 0.74, 0.6], contrast: 1.25, look: 0.09 },
  home: { surface: 'wood-dark', tile: 0.42, shade: [0.95, 0.74, 0.6], contrast: 1.25, look: 0.13 },
  bedroom: { surface: 'wood-dark', tile: 0.42, shade: [0.95, 0.74, 0.6], contrast: 1.25, look: 0.72 },
  bathroom: { surface: 'marble', tile: 0.9, shade: [0.64, 0.64, 0.67], contrast: 1.2, look: 0.12 },
  garage: { surface: 'concrete', tile: 1.2, shade: [0.35, 0.35, 0.38], contrast: 1.4, look: 0.55, mat: true },
  lab: { surface: 'steel', tile: 0.8, shade: [0.48, 0.5, 0.54], contrast: 1.2, look: 0.15 },
};
/** The cards: where, facing where, half sizes, colour and strength; the thing is about 2 across at the middle. */
const CARDS = [
  [[-4.2, 5.6, 3.2], [0, 0.8, 0], 1.7, 1.2, [9.5, 8.7, 7.6]], // the warm key
  [[4.6, 3.4, -3.4], [0, 1, 0], 0.35, 2.3, [9, 10.4, 12.6]], // a cool strip that draws the edges
  [[1.6, 7.2, -1.2], [0, 0.5, 0], 2.4, 0.55, [3.6, 3.8, 4.2]],
  [[4.8, 1.8, 4.4], [0, 0.8, 0], 0.5, 1.1, [1.5, 1.3, 1.1]],
  [[-4.8, 5.2, -5.6], [0, 1, 0], 3.4, 1.5, [1.15, 1.2, 1.32]], // a dim one the shiny faces look into
];
const BENCH_MAPS = {};
async function loadBenches() {
  if (!REAL) return;
  const places = [...new Set((D.scenes || []).map((s) => s.place))];
  const names = places.filter((p) => BENCH[p]);
  const get = async (path) => {
    try {
      return await new THREE.TextureLoader().loadAsync(new URL(path, import.meta.url).href);
    } catch {
      return null; // plain colour, or a dark room
    }
  };
  await Promise.all(
    names.map(async (n) => {
      const b = BENCH[n];
      const [room, color, normal, roughness] = await Promise.all([
        get(`./backdrops/${n}.jpg`),
        ...['color', 'normal', 'roughness'].map((k) => get(`./surfaces/${b.surface}-${k}.jpg`)),
      ]);
      if (color) color.colorSpace = THREE.SRGBColorSpace;
      for (const t of [color, normal, roughness]) {
        if (!t) continue;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
      }
      BENCH_MAPS[n] = { room, color, normal, roughness };
    })
  );
  if (places.some((p) => p === 'kitchen' || p === 'counter'))
    for (const n of ['marble', 'concrete']) {
      const [color, normal, roughness] = await Promise.all(
        ['color', 'normal', 'roughness'].map((k) => get(`./surfaces/${n}-${k}.jpg`))
      );
      if (color) color.colorSpace = THREE.SRGBColorSpace;
      BENCH_MAPS[n] = { color, normal, roughness };
    }
}
// The film's curve (ACES as Narkowicz fitted it): deep blacks, highlights that roll off instead of clipping.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    vec3 x = max(color * toneMappingExposure, 0.0);
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }`
);

async function build() {
  await Promise.all([loadModels(D.models), loadWood(), loadBenches()]);
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const hazeColor = REAL ? mixc(T.bg2, '#2c2d33', 0.5) : mixc(T.bg2, T.accent2, 0.16);
  scene.background = hazeColor;
  // The realistic look's air (Studio-Core kit.js haze): it lifts what is far toward a dark neutral, never darkens it.
  // It is patched into every material once the scene is built (air.apply below).
  const air = REAL ? haze(scene, { colour: '#2c2d33', far: 14 * K, amount: 0.12, floor: 0, falloff: 3 * K }) : null;
  if (!REAL) scene.fog = new THREE.FogExp2(hazeColor, 0.021);
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(180, 32, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { lo: { value: hazeColor }, hi: { value: mixc(T.bg, '#000000', 0.35) } },
      vertexShader:
        'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader:
        'uniform vec3 lo; uniform vec3 hi; varying float h; void main(){ gl_FragColor = vec4(mix(lo, hi, smoothstep(0.0, 0.42, h)), 1.0); }',
    })
  );
  scene.add(sky);
  const hdri = REAL
    ? await loadEnv(renderer, new URL('./vendor/hdri/studio_small_09_1k.hdr', import.meta.url).href)
    : null;
  scene.environment = hdri || new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = !REAL ? 0.28 : hdri ? 0.6 : 0.45;
  if (hdri) scene.environmentRotation.y = 40 * (Math.PI / 180);

  // The place: a floor that takes shadows and reflections, and a far wall of light the haze sits in.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({
      flatShading: FLAT,
      color: mixc(T.bg, '#000000', 0.25),
      roughness: REAL ? 0.6 : 0.34,
      metalness: REAL ? 0.1 : 0.55,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d'),
      gr = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 50),
    new THREE.MeshBasicMaterial({
      map: glowTex,
      color: mixc(T.bg2, T.accent2, 0.42),
      transparent: true,
      opacity: 0.55,
      fog: false,
      depthWrite: false,
    })
  );
  wall.position.set(0, 6, -38);
  scene.add(wall);
  // A pool of warm light on the floor where the subject stands.
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 13),
    new THREE.MeshBasicMaterial({
      map: glowTex,
      color: mixc('#ffe2b8', T.accent2, 0.25),
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.012;
  scene.add(pool);

  const key = new THREE.DirectionalLight(REAL ? '#fff4e6' : '#fff0dc', REAL ? 2.4 : 2.7);
  key.position.set(-5, 8, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(draft ? 1024 : 2048, draft ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  key.shadow.radius = 5;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  const rim = new THREE.DirectionalLight(REAL ? '#dfe8ff' : col(T.accent2), REAL ? 1.7 : 2.4);
  rim.position.set(5, 3.5, -7);
  const hemi = REAL
    ? new THREE.HemisphereLight(mixc(T.bg, '#ffffff', 0.85), col(T.bg), 1.1)
    : new THREE.HemisphereLight(mixc(T.accent2, '#ffffff', 0.5), col(T.bg), 0.32);
  scene.add(key, key.target, rim, hemi);
  // The light of a whole room, not of one lamp (the realistic look): each of a frame's samples lights the scene from
  // another point of the dome overhead, with its shadow, and the frame averages them. What is open is lit from
  // everywhere; a gap, a seam or the foot of a thing is reached by few of them and goes softly dark.
  const dome = REAL ? new THREE.DirectionalLight('#eef2ff', 1.5) : null;
  if (dome) {
    dome.castShadow = true;
    dome.shadow.mapSize.set(1024, 1024);
    dome.shadow.radius = draft ? 7 : 4;
    dome.shadow.bias = -0.0006;
    dome.shadow.normalBias = 0.025;
    scene.add(dome, dome.target);
  }

  // Practical lights far back: thin bars of colour the lens turns soft. They give every text scene depth.
  const bars = new THREE.Group();
  const barGeo = new THREE.BoxGeometry(1, 1, 1);
  const r0 = rng(11);
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(
      barGeo,
      new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? col(T.accent) : mixc(T.accent2, '#ffffff', 0.2), fog: true })
    );
    m.scale.set(0.05, 1.6 + r0() * 3.4, 0.05);
    m.position.set((i - 4) * 2.6 + (r0() - 0.5) * 1.4, m.scale.y / 2 + 0.02, -12 - r0() * 12);
    bars.add(m);
  }
  scene.add(bars);

  // Dust in the air: it catches the light, drifts, and shows the depth of field.
  const DUST = draft ? 180 : 320;
  const dustGeo = new THREE.BufferGeometry();
  const dustBase = [];
  const r1 = rng(5);
  for (let i = 0; i < DUST; i++)
    dustBase.push([(r1() - 0.5) * 16, r1() * 6.5, (r1() - 0.5) * 22 - 2, r1() * 6.28, 0.2 + r1() * 0.5]);
  dustGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST * 3), 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: mixc(T.fg, T.accent2, 0.3),
      size: 0.045,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      map: glowTex,
    })
  );
  scene.add(dust);
  function moveDust(t) {
    const a = dustGeo.attributes.position.array;
    for (let i = 0; i < DUST; i++) {
      const b = dustBase[i];
      a[i * 3] = b[0] + Math.sin(t * 0.13 * b[4] + b[3]) * 0.6;
      a[i * 3 + 1] = (b[1] + t * 0.05 * b[4]) % 6.5;
      a[i * 3 + 2] = b[2] + Math.cos(t * 0.1 * b[4] + b[3]) * 0.6;
    }
    dustGeo.attributes.position.needsUpdate = true;
  }

  const camera = new THREE.PerspectiveCamera(30, W / H, 0.05, 300);
  const tanV = Math.tan((15 * Math.PI) / 180),
    tanH = tanV * (W / H);
  const boxW = 1 - 2 * S.side,
    boxH = 1 - S.top - S.bottom;
  // How far back the camera stands so a subject of this half-size fills the safe area.
  const fit = (R, fill = 0.9) => Math.max(R / (tanH * boxW * fill), R / (tanV * boxH * fill));
  // The optical centre sits at the middle of the safe area, clear of the captions and the platform's buttons.
  const cy = (S.top + boxH / 2) * H;
  camera.setViewOffset(W, H, 0, Math.round(H / 2 - cy), W, H);

  // In the realistic look satin, metal and clay are layered (kit.js): the same colour and roughness on average, with
  // the variation a real surface has, its large features about 0.3 m across at real size.
  const surf = (m, kind) => (REAL ? layered(m, { ...PRESET_LAYERS[kind], scale: 0.3 * K }) : m);
  const mats = {
    satin: (c, o = {}) =>
      surf(
        new THREE.MeshStandardMaterial({ flatShading: FLAT, color: col(c), roughness: 0.42, metalness: 0.15, ...o }),
        'satin'
      ),
    metal: (c, o = {}) =>
      surf(
        new THREE.MeshStandardMaterial({ flatShading: FLAT, color: col(c), roughness: 0.36, metalness: 0.95, ...o }),
        'metal'
      ),
    glow: (c, k = 1.6) =>
      new THREE.MeshStandardMaterial({
        flatShading: FLAT,
        color: col(c),
        emissive: col(c),
        emissiveIntensity: k,
        roughness: 0.5,
      }),
    clay: (c, o = {}) =>
      surf(
        new THREE.MeshStandardMaterial({ flatShading: FLAT, color: col(c), roughness: 0.82, metalness: 0, ...o }),
        'clay'
      ),
    glass: (c, o = {}) =>
      new THREE.MeshPhysicalMaterial({
        color: col(c),
        roughness: 0.06,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: THREE.DoubleSide,
        envMapIntensity: 1.4,
        ...o,
      }),
  };
  const shadow = (m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  // ---------- places: a real setting for an everyday thing (knowledge/scenes.md, "place") ----------
  // Things stand on the surface at y = 0. The room is built once per place and shared by every shot in it, so two
  // shots in one kitchen keep the same kitchen.
  const PLACES = {};
  function woodTex() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const x = c.getContext('2d'),
      r = rng(77);
    x.fillStyle = '#6b4a33';
    x.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 70; i++) {
      x.strokeStyle = `rgba(${40 + r() * 40},${24 + r() * 22},${14 + r() * 14},${0.25 + r() * 0.35})`;
      x.lineWidth = 1 + r() * 3;
      x.beginPath();
      const y = r() * 128;
      x.moveTo(0, y);
      for (let k = 0; k <= 8; k++) x.lineTo(k * 64, y + Math.sin(k * 0.9 + i) * (2 + r() * 5));
      x.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 1);
    return t;
  }
  /** Real dark wood (ambientCG, CC0: docs/SOURCES.md) on a material, repeated rx by ry times. */
  function boards(m, rx, ry, light = 1.1) {
    if (!WOOD.color) return m;
    m.color.setRGB(light, light * 0.94, light * 0.9);
    const put = (t) => {
      const c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rx, ry);
      c.anisotropy = 8;
      c.needsUpdate = true;
      return c;
    };
    m.map = put(WOOD.color);
    m.normalMap = put(WOOD.normal);
    m.roughnessMap = put(WOOD.roughness);
    m.roughness = Math.min(1, m.roughness * 1.6);
    return m;
  }
  /** A scanned surface on a material, `rx` by `ry` repeats of it, its colour multiplied by `shade`. */
  function scanned(m, maps, rx, ry, shade) {
    if (!maps?.color) return m;
    const put = (t) => {
      if (!t) return null;
      const c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rx, ry);
      c.anisotropy = 8;
      c.needsUpdate = true;
      return c;
    };
    m.color.setRGB(...shade);
    m.map = put(maps.color);
    m.normalMap = put(maps.normal);
    m.roughnessMap = put(maps.roughness);
    m.roughness = 1;
    return m;
  }
  function tileTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#d9d4cb';
    x.fillRect(0, 0, 256, 256);
    x.strokeStyle = 'rgba(120,112,100,0.55)';
    x.lineWidth = 3;
    for (let k = 0; k <= 256; k += 64) {
      x.beginPath();
      x.moveTo(0, k);
      x.lineTo(256, k);
      x.stroke();
    }
    for (let row = 0; row < 4; row++)
      for (let k = (row % 2) * 32; k <= 256; k += 64) {
        x.beginPath();
        x.moveTo(k, row * 64);
        x.lineTo(k, row * 64 + 64);
        x.stroke();
      }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(5, 2);
    return t;
  }
  function makePlace(name) {
    if (PLACES[name]) return PLACES[name];
    const g = new THREE.Group(),
      lamps = [];
    if (REAL && name === 'counter') {
      // the realistic kitchen is built once every shot in it is known (dressKitchen below): its wall stands just
      // behind the deepest thing on the worktop, and its props keep clear of the widest
      g.visible = false;
      scene.add(g);
      return (PLACES[name] = { group: g, lamps, kitchen: true, eyeY: (EYE - WORK) * K });
    }
    if (REAL && name === 'kitchen') {
      // the same kitchen for a thing that stands on its floor, in a gap in the run: a fridge, a washer, an oven
      g.visible = false;
      scene.add(g);
      return (PLACES[name] = { group: g, lamps, kitchen: true, onFloor: true, eyeY: EYE * K });
    }
    if (REAL && BENCH[name]) {
      g.visible = false;
      scene.add(g);
      // a table is about 0.74 m high; the eye is that of a person standing over it
      return (PLACES[name] = { group: g, lamps, bench: BENCH[name], maps: BENCH_MAPS[name], eyeY: (EYE - 0.74) * K });
    }
    if (name === 'counter') {
      const top = shadow(
        new THREE.Mesh(
          new THREE.BoxGeometry(16, 0.14, 4.4),
          new THREE.MeshStandardMaterial({
            flatShading: FLAT,
            color: mixc('#2b2a29', T.bg2, 0.25),
            roughness: REAL ? 0.5 : 0.22,
            metalness: 0.12,
          })
        )
      );
      top.position.set(0, -0.07, -0.2);
      const body = shadow(
        new THREE.Mesh(
          new THREE.BoxGeometry(16, 3.2, 4.0),
          new THREE.MeshStandardMaterial({ flatShading: FLAT, color: '#1d1f24', roughness: 0.6 })
        )
      );
      body.position.set(0, -1.74, -0.35);
      g.add(top, body);
      for (let k = -3; k <= 3; k++) {
        const seam = new THREE.Mesh(
          new THREE.BoxGeometry(0.03, 3.0, 0.02),
          new THREE.MeshStandardMaterial({ flatShading: FLAT, color: '#0d0e10', roughness: 0.9 })
        );
        seam.position.set(k * 2.3 + 1.15, -1.78, 1.66);
        g.add(seam);
        const handle = new THREE.Mesh(
          new RoundedBoxGeometry(0.9, 0.06, 0.07, 2, 0.02),
          mats.metal('#b9bec6', { roughness: 0.3 })
        );
        handle.position.set(k * 2.3 + 0.5, -0.55, 1.7);
        g.add(handle);
      }
      const back = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 7),
        new THREE.MeshStandardMaterial({
          flatShading: FLAT,
          map: tileTex(),
          roughness: 0.4,
          metalness: 0.05,
          color: mixc('#ffffff', T.bg2, REAL ? 0.86 : 0.35),
        })
      );
      back.position.set(0, 3.2, -2.4);
      back.receiveShadow = true;
      const upper = shadow(
        new THREE.Mesh(
          new THREE.BoxGeometry(16, 1.9, 1.0),
          new THREE.MeshStandardMaterial({ flatShading: FLAT, color: '#23262c', roughness: 0.55 })
        )
      );
      upper.position.set(0, 4.15, -1.9);
      g.add(back, upper);
      // A strip of warm light under the wall cupboards, with the pools it throws on the worktop.
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(15, 0.04, 0.08),
        new THREE.MeshBasicMaterial({ color: '#ffe7c4' })
      );
      strip.position.set(0, 3.18, -1.5);
      g.add(strip);
      for (const x of [-4.5, 0.5, 5.5]) {
        const L = new THREE.SpotLight('#ffd9a8', REAL ? 4 : 9, 9, 0.95, 0.75, 1.6);
        L.position.set(x, 3.1, -1.6);
        L.target.position.set(x, 0, -0.6);
        g.add(L, L.target);
        lamps.push(L);
      }
    } else {
      const top = shadow(
        new THREE.Mesh(
          new THREE.BoxGeometry(14, 0.16, 4.2),
          REAL
            ? boards(
                new THREE.MeshPhysicalMaterial({
                  color: '#4a2f22',
                  roughness: 0.42,
                  envMapIntensity: 0.4,
                  specularIntensity: 0.6,
                }),
                6,
                1.8
              )
            : new THREE.MeshStandardMaterial({ flatShading: FLAT, map: woodTex(), roughness: 0.48, metalness: 0.02 })
        )
      );
      top.position.set(0, -0.08, -0.3);
      const back = new THREE.Mesh(
        new THREE.PlaneGeometry(20, 8),
        new THREE.MeshStandardMaterial({ flatShading: FLAT, color: mixc('#3a3d44', T.bg2, 0.4), roughness: 0.9 })
      );
      back.position.set(0, 3, -2.6);
      back.receiveShadow = true;
      // A window off to the side: the soft daylight that motivates the key.
      const win = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 4.2),
        new THREE.MeshBasicMaterial({ map: glowTex, color: '#dfeaff', transparent: true, opacity: 0.85, fog: false })
      );
      win.position.set(-4.6, 3.4, -2.55);
      const shelf = shadow(
        new THREE.Mesh(
          new THREE.BoxGeometry(5, 0.1, 0.8),
          new THREE.MeshStandardMaterial({ flatShading: FLAT, color: '#2a2c31', roughness: 0.6 })
        )
      );
      shelf.position.set(3.6, 3.6, -2.2);
      g.add(top, back, win, shelf);
      const r = rng(19);
      for (let k = 0; k < 7; k++) {
        const b = shadow(
          new THREE.Mesh(
            new THREE.BoxGeometry(0.22, 0.7 + r() * 0.4, 0.6),
            mats.satin(['#8a4b3a', '#3d5a73', '#c9b98f', '#4f6b4a'][k % 4], { roughness: 0.7 })
          )
        );
        b.position.set(1.8 + k * 0.32, 3.65 + b.geometry.parameters.height / 2, -2.2);
        g.add(b);
      }
      const L = new THREE.SpotLight('#e6efff', 6, 14, 0.7, 0.9, 1.4);
      L.position.set(-5, 5, 1);
      L.target.position.set(0, 0, 0);
      g.add(L, L.target);
      lamps.push(L);
    }
    g.visible = false;
    scene.add(g);
    // a desk stands about 0.74 m high; the eye of a person standing over it
    return (PLACES[name] = { group: g, lamps, eyeY: REAL && name === 'desk' ? (EYE - 0.74) * K : null });
  }

  /** The table and the room behind it, once every thing shown on it is known. */
  function dressBench(place, boxes) {
    const { bench: b, maps, group: grp } = place;
    let half = 0.3; // how far the largest thing shown here reaches from the middle
    for (const x of boxes) half = Math.max(half, -x.min.x, x.max.x, -x.min.z, x.max.z);
    // the cards stand close, so their light falls away over the table: what is far from the thing goes dark
    const pool = (sh, repX, repY) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <opaque_fragment>',
        `vec2 fromThing = (vMapUv / vec2(${repX.toFixed(4)}, ${repY.toFixed(4)}) - 0.5) * vec2(30.0, 16.0) + vec2(0.0, 2.0);
        outgoingLight *= 0.12 + 0.88 / pow(1.0 + dot(fromThing, fromThing) / ${(half * half * 14).toFixed(4)}, 1.5);
        #include <opaque_fragment>`
      );
    };
    const m = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 1 });
    m.color.setRGB(...(maps?.color ? b.shade : [0.03, 0.02, 0.016]));
    if (maps) {
      const w = 30,
        d = 16,
        put = (t) => {
          if (!t) return null;
          const c = t.clone();
          c.repeat.set(w / (b.tile * K), d / (b.tile * K));
          c.needsUpdate = true;
          return c;
        };
      m.map = put(maps.color);
      m.normalMap = put(maps.normal);
      m.roughnessMap = put(maps.roughness);
      if (m.map)
        m.onBeforeCompile = (sh) => {
          sh.fragmentShader = sh.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            diffuseColor.rgb = diffuse * pow(max(diffuseColor.rgb / max(diffuse, vec3(1e-4)), 0.0), vec3(${b.contrast.toFixed(3)}));`
          );
          pool(sh, 30 / (b.tile * K), 16 / (b.tile * K));
        };
    }
    const top = new THREE.Mesh(new RoundedBoxGeometry(30, 0.5, 16, 2, 0.02), m);
    // the box's own top face carries the pattern; the thing stands on y = 0
    top.position.set(0, -0.252, -2);
    top.receiveShadow = true;
    grp.add(top);
    place.floor = top;
    if (b.mat) {
      const mat = new THREE.Mesh(
        new RoundedBoxGeometry(half * 3.9, 0.02, half * 3.2, 2, 0.008),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(0.02, 0.023, 0.03),
          roughness: 0.7,
          envMapIntensity: 0.45,
        })
      );
      mat.position.set(0, -0.0105, 0);
      top.position.y -= 0.016;
      mat.receiveShadow = true;
      mat.userData.under = true;
      grp.add(mat);
    }
    if (maps?.room) {
      const far = new THREE.Mesh(
        new THREE.SphereGeometry(150, 48, 32),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: false,
          uniforms: { room: { value: maps.room }, look: { value: b.look } },
          vertexShader:
            'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
          // the photograph is kept as (light / 0.8) ^ 0.4, so its lamps stay brighter than its walls
          fragmentShader: `uniform sampler2D room; uniform float look; varying vec3 d;
            void main(){ vec3 n = normalize(d);
              float u = fract(look + atan(n.x, -n.z) / 6.2831853);
              // a camera looking down at a table would see the photograph's floor: the room is lowered into view
              float v = min(0.98, 0.58 + asin(clamp(n.y, -1.0, 1.0)) / 3.14159265);
              gl_FragColor = vec4(0.8 * pow(textureLod(room, vec2(u, v), 0.0).rgb, vec3(2.5)), 1.0);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }`,
        })
      );
      far.userData.room = true;
      place.far = far;
      grp.add(far);
    }
    place.env = cardLight();
  }
  /** What shiny things on the table mirror: the cards, in a dark room. */
  let cardsTex = null;
  function cardLight() {
    if (cardsTex) return cardsTex;
    const s = new THREE.Scene();
    s.background = new THREE.Color(0.03, 0.033, 0.042);
    for (const [at, to, u, v, e] of CARDS) {
      const card = new THREE.Mesh(
        new THREE.PlaneGeometry(2 * u, 2 * v),
        new THREE.ShaderMaterial({
          side: THREE.DoubleSide,
          uniforms: { e: { value: V(...e) } },
          vertexShader:
            'varying vec2 p; void main(){ p = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
          // bright in the middle and falling off, as a lamp behind cloth
          fragmentShader:
            'uniform vec3 e; varying vec2 p; void main(){ gl_FragColor = vec4(e * mix(1.9, 0.12, smoothstep(0.0, 0.62, length(p - 0.5))), 1.0); }',
        })
      );
      card.position.set(...at);
      card.lookAt(...to);
      s.add(card);
    }
    cardsTex = new THREE.PMREMGenerator(renderer).fromScene(s, 0.01, 0.1, 100, { position: V(0, 0.6, 0) }).texture;
    return cardsTex;
  }

  // ---------- the realistic kitchen (Studio-Core sets.js, the "counter" stand) ----------
  // Dark and cool-neutral: graphite fronts, a dark stone worktop, a charcoal wall, a near-black floor. The style's
  // signal colours (heat, charge) stay the only strong colours on screen.
  const KITCHEN = {
    colours: {
      front: '#2d3138',
      carcass: '#191b1f',
      top: '#1e1f22',
      wall: '#33353a',
      tile: '#3b3e44',
      floor: '#121315',
      metal: '#7d8086',
      hall: '#0f1012',
      prop: '#3c3e42',
      prop2: '#2b3138',
      wood: '#2c2826',
      socket: '#3a3b3e',
      sink: '#55585e',
    },
    strip: { colour: '#ffe3c2', power: 1.9 }, // a soft warm white under the wall cabinets, against the cool of the room
    hall: { colour: '#e9e4dc', power: 0.9 },
    bulb: { colour: '#ffdcb0', power: 0.6 }, // the pendants: a near-neutral warm white, small
    aperture: 0.025, // a real room is softened, not melted (0.06 read as tilt-shift, a miniature)
  };
  /** The pieces of a kitchen run (metres, the room's frame: x along the wall, 0 = the thing's centre; y up from the
   *  floor; z out from the wall's face). Each piece: [kind, size, centre, colour key]. A thing on the worktop stands
   *  in the middle of the run; the props keep `halfGap` clear of it. */
  function kitchenPieces(halfGap, onFloor = false) {
    const P = [];
    const beside = (x) => (onFloor ? halfGap + x : x); // round a gap, everything stands on the run to its right
    const run = (x0, x1) => {
      // base cabinets with a door every 0.6 m and a drawer above it, wall cabinets with a light under them
      for (let x = x0; x < x1 - 0.05; x += 0.6) {
        const w = Math.min(0.6, x1 - x),
          cx = x + w / 2;
        P.push(['box', [w - 0.004, 0.72, 0.02], [cx, 0.1 + 0.36 + 0.05, 0.6], 'front']);
        P.push(['box', [w - 0.004, 0.13, 0.02], [cx, 0.82, 0.6], 'front']);
        P.push(['box', [Math.min(0.32, w * 0.5), 0.012, 0.022], [cx, 0.82, 0.62], 'metal']);
        P.push(['box', [w - 0.004, 0.72, 0.34], [cx, 1.47 + 0.36, 0.18], 'front']);
        P.push(['box', [0.012, 0.18, 0.02], [cx + w / 2 - 0.06, 1.55, 0.36], 'metal']);
      }
      const w = x1 - x0,
        cx = (x0 + x1) / 2;
      P.push(['box', [w, 0.1, 0.52], [cx, 0.05, 0.27], 'carcass']); // the plinth, set back
      P.push(['box', [w, 0.78, 0.58], [cx, 0.49, 0.3], 'carcass']);
      P.push(['box', [w + 0.02, 0.04, 0.64], [cx, WORK - 0.02, 0.32], 'top']);
      P.push(['strip', [w - 0.1, 0.012, 0.02], [cx, 1.455, 0.3], 'strip']);
      P.push(['box', [w, 0.53, 0.01], [cx, WORK + 0.265, 0.005], 'tile']); // the backsplash: dark matte, no drawn tiles
    };
    // a doorway to a dim hall past the end of the run: depth for the background to fall away into
    if (onFloor) {
      run(halfGap + 0.02, halfGap + 3.6);
      P.push(['box', [0.62, 2.2, 0.6], [-halfGap - 0.33, 1.1, 0.3], 'front']); // a tall pantry beside the gap
      P.push(['box', [0.012, 0.5, 0.02], [-halfGap - 0.08, 1.1, 0.61], 'metal']);
      P.push(['hall', [1.0, 2.1, 3.0], [-halfGap - 1.4, 1.05, -1.5], 'hall']);
    } else {
      run(-3.6, 3.0);
      P.push(['hall', [1.0, 2.1, 3.0], [3.75, 1.05, -1.5], 'hall']);
    }
    // two pendants over the far end of the run: small warm practicals that fall to soft points of light
    for (const x of [2.1, 2.9]) P.push(['lamp', [0.05, 0.75], [beside(x), 2.0, 0.75], 'bulb']);
    // ordinary things at their real sizes, away from the thing itself: they tell the eye how big the room is
    const items = [
      ['cyl', [0.07, 0.24], 0.85, 0.22, 'prop'], // canisters
      ['cyl', [0.05, 0.16], 1.0, 0.18, 'prop'],
      ['box', [0.4, 0.28, 0.02], 1.6, 0.06, 'wood'], // a board against the backsplash
      ['cyl', [0.085, 0.2], 2.35, 0.3, 'metal'], // a kettle
      ['cyl', [0.042, 0.095], 2.6, 0.42, 'prop2'], // a mug
    ];
    for (const [kind, size, x, z, c] of items) {
      if (!onFloor && Math.abs(x) < halfGap + 0.15) continue;
      P.push([kind, size, [beside(x), WORK + size[1] / 2, z], c]);
    }
    const sx = onFloor ? halfGap + 3.05 : -2.2; // the sink: a steel basin rim in the worktop, a tap behind it
    P.push(['box', [0.62, 0.006, 0.44], [sx, WORK + 0.003, 0.32], 'sink']);
    P.push(['box', [0.54, 0.004, 0.36], [sx, WORK + 0.005, 0.32], 'carcass']);
    P.push(['cyl', [0.014, 0.3], [sx, WORK + 0.15, 0.07], 'metal']);
    P.push(['box', [0.024, 0.024, 0.2], [sx, WORK + 0.29, 0.16], 'metal']);
    if (onFloor) P.push(['box', [0.15, 0.085, 0.012], [halfGap + 0.45, WORK + 0.2, 0.016], 'socket']);
    else if (halfGap + 0.15 < 1.3) P.push(['box', [0.15, 0.085, 0.012], [1.3, WORK + 0.2, 0.016], 'socket']); // a socket
    return P;
  }
  /** Build the kitchen into a place round the things that stand in it (Box3s in the stage's units). */
  function dressKitchen(place, boxes) {
    const C = KITCHEN.colours,
      grp = place.group;
    let minZ = -0.6,
      halfW = 0.2;
    for (const b of boxes) {
      minZ = Math.min(minZ, b.min.z);
      halfW = Math.max(halfW, Math.abs(b.min.x), Math.abs(b.max.x));
    }
    const wallZ = minZ - 0.05 * K;
    const stand = place.onFloor ? 0 : WORK; // the height in the room of the surface things stand on
    const at = (x, y, z) => V(x * K, (y - stand) * K, wallZ + z * K);
    const sz = (a) => a.map((v) => v * K);
    const lamp = (colour, power, reach) => new THREE.PointLight(colour, power * K * K, reach * K, 2);
    const mat = {};
    // each piece's own roughness: the room is matte, only the steel shines a little
    const M = (key) =>
      mat[key] ||
      (mat[key] =
        key === 'metal' || key === 'sink'
          ? new THREE.MeshStandardMaterial({ color: col(C[key]), metalness: 1, roughness: key === 'sink' ? 0.3 : 0.35 })
          : new THREE.MeshStandardMaterial({
              color: col(C[key]),
              roughness: { top: 0.6, tile: 0.5, front: 0.55, prop: 0.45 }[key] ?? 0.8,
            }));
    const pieces = kitchenPieces(halfW / K + 0.02, place.onFloor);
    let hall = null;
    for (const [kind, size, c, key] of pieces) {
      let m;
      if (kind === 'cyl')
        m = new THREE.Mesh(new THREE.CylinderGeometry(size[0] * K, size[0] * K, size[1] * K, 32), M(key));
      else if (kind === 'strip') {
        m = new THREE.Mesh(
          new THREE.BoxGeometry(...sz(size)),
          new THREE.MeshStandardMaterial({ color: '#000000', emissive: KITCHEN.strip.colour, emissiveIntensity: 2.5 })
        );
        for (const f of [-0.35, 0, 0.35]) {
          // the strip lights the backsplash and the worktop below it (no shadows)
          const l = lamp(KITCHEN.strip.colour, KITCHEN.strip.power, 2.2);
          l.position.copy(at(c[0] + f * size[0], c[1] - 0.04, c[2] + 0.02));
          grp.add(l);
          place.lamps.push(l);
        }
      } else if (kind === 'lamp') {
        // a pendant: a warm bulb on its cord, lighting a little round it
        const [r, cord] = size;
        m = new THREE.Mesh(
          new THREE.SphereGeometry(r * K, 24, 16),
          new THREE.MeshStandardMaterial({ color: '#000000', emissive: KITCHEN.bulb.colour, emissiveIntensity: 4 })
        );
        const line = new THREE.Mesh(new THREE.BoxGeometry(0.006 * K, cord * K, 0.006 * K), M('carcass'));
        line.position.copy(at(c[0], c[1] + r + cord / 2, c[2]));
        grp.add(line);
        const l = lamp(KITCHEN.bulb.colour, KITCHEN.bulb.power, 2.5);
        l.position.copy(at(c[0], c[1] - r * 2, c[2]));
        grp.add(l);
        place.lamps.push(l);
      } else if (kind === 'hall') {
        // a doorway: a dark opening with a lamp far down the hall beyond it
        const [w, h, d] = size;
        hall = { w, h, x: c[0] };
        const back = new THREE.Mesh(new THREE.PlaneGeometry(w * 3 * K, h * 1.2 * K), M('hall'));
        back.position.copy(at(c[0], c[1], c[2] - d / 2));
        grp.add(back);
        const l = lamp(KITCHEN.hall.colour, KITCHEN.hall.power, 4);
        l.position.copy(at(c[0] + 0.2, 1.9, c[2] - d * 0.35));
        grp.add(l);
        place.lamps.push(l);
        continue;
      } else {
        // edges softly rounded: a knife edge catches no light and reads as computer graphics
        const b = sz(size);
        m = new THREE.Mesh(new RoundedBoxGeometry(...b, 2, Math.min(0.004 * K, Math.min(...b) * 0.45)), M(key));
      }
      m.position.copy(at(...c));
      m.castShadow = kind !== 'strip' && kind !== 'lamp';
      m.receiveShadow = true;
      grp.add(m);
    }
    if (place.onFloor) {
      // the other side of the same kitchen, facing back: what stands behind the thing when it is seen from behind
      const depth = 3.4;
      for (const [kind, size, c, key] of kitchenPieces(0.3)) {
        if (kind === 'hall' || kind === 'lamp') continue;
        const b = sz(size);
        const m = new THREE.Mesh(
          kind === 'cyl'
            ? new THREE.CylinderGeometry(b[0], b[0], b[1], 32)
            : new RoundedBoxGeometry(...b, 2, Math.min(0.004 * K, Math.min(...b) * 0.45)),
          kind === 'strip'
            ? new THREE.MeshStandardMaterial({
                color: '#000000',
                emissive: KITCHEN.strip.colour,
                emissiveIntensity: 2.5,
              })
            : M(key)
        );
        m.position.copy(at(-c[0], c[1], depth - c[2]));
        m.receiveShadow = true;
        m.userData.far = true;
        grp.add(m);
      }
      const far = new THREE.Mesh(new THREE.PlaneGeometry(14 * K, 3.6 * K), M('wall'));
      far.position.copy(at(0, 1.8, depth));
      far.rotation.y = Math.PI;
      far.userData.far = true;
      grp.add(far);
    }
    // the wall, with the doorway cut out of it
    const wallH = 7, // past the top of an upright frame, so no black void above the cupboards
      wallMat = M('wall');
    const left = new THREE.Mesh(new THREE.PlaneGeometry(12 * K, wallH * K), wallMat);
    left.position.copy(at(hall.x - hall.w / 2 - 6, wallH / 2, 0));
    const right = new THREE.Mesh(new THREE.PlaneGeometry(6 * K, wallH * K), wallMat);
    right.position.copy(at(hall.x + hall.w / 2 + 3, wallH / 2, 0));
    const lintel = new THREE.Mesh(new THREE.PlaneGeometry(hall.w * K, (wallH - hall.h) * K), wallMat);
    lintel.position.copy(at(hall.x, hall.h + (wallH - hall.h) / 2, 0));
    // the room's two ends, for a camera that looks along the run
    const ends = [-1, 1].map((side) => {
      const end = new THREE.Mesh(new THREE.PlaneGeometry(20 * K, wallH * K), wallMat);
      end.position.copy(at(side * (halfW / K + (side < 0 ? 3.2 : 5)), wallH / 2, 4));
      end.rotation.y = -side * (Math.PI / 2);
      end.userData.end = true; // seen from the front and from behind
      return end;
    });
    for (const x of [left, right, lintel, ...ends]) {
      x.receiveShadow = true;
      grp.add(x);
    }
    // a sealed floor: dark; a soft reflection grounds what stands on it, but it takes little of the studio light
    const floorMat = new THREE.MeshPhysicalMaterial({ color: M('floor').color, specularIntensity: 0.12 });
    floorMat.roughness = 0.75;
    floorMat.envMapIntensity = 0.08;
    M('top').envMapIntensity = 0.06; // the worktop too: a glossy top mirrored the studio, not this dark room
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(16 * K, 20 * K), floorMat);
    // stone, at its real size: a wood scan stretched to floor size gave grain as wide as a hand
    if (BENCH_MAPS.concrete?.color) scanned(floorMat, BENCH_MAPS.concrete, 16 / 1.4, 20 / 1.4, [0.09, 0.09, 0.1]);
    else boards(floorMat, 16 / 0.6, 20 / 0.6, 0.42);
    scanned(M('top'), BENCH_MAPS.marble, 4, 0.7, [0.2, 0.2, 0.22]);
    fl.rotation.x = -Math.PI / 2;
    fl.position.copy(at(0, -0.001, 2));
    fl.receiveShadow = true;
    grp.add(fl);
    place.floor = fl;
  }

  /** Solid or see-through is built into a material's program when it is first drawn: without a rebuild, a piece that
   *  an earlier scene drew solid stays solid whatever its opacity. */
  function seeThrough(m, on) {
    if (m.transparent === on) return;
    m.transparent = on;
    m.needsUpdate = true;
  }

  /** The room never stands between the lens and the thing (sets.js room.clear): each piece but the floor fades as the
   *  line from the lens to what it looks at comes near it, and is back whole once the line has passed. A pure
   *  function of the camera, so every frame is deterministic. */
  function roomClear(place) {
    place.group.updateMatrixWorld(true);
    const pieces = [];
    place.group.traverse((o) => {
      if (!o.isMesh || o === place.floor || o.userData.room || o.userData.under) return;
      o.material = o.material.clone();
      pieces.push({ o, box: new THREE.Box3().setFromObject(o), base: o.material.opacity, tr: o.material.transparent });
    });
    const margin = 0.12 * K,
      p = V(),
      hit = V(),
      ray = new THREE.Ray();
    place.clear = (eye, aims) => {
      // seen from behind, the run the thing stands in would hide it: the other side of the room shows instead
      const behind = place.onFloor && eye.z < aims[0].z;
      for (const pc of pieces) {
        if (place.onFloor && !pc.o.userData.end && Boolean(pc.o.userData.far) !== behind) {
          pc.o.visible = false;
          continue;
        }
        let d = Number.POSITIVE_INFINITY;
        // what the thing stands on is under it, never in front of it: it stays whole however small the thing is
        const under = pc.box.max.y < 0.004 * K && eye.y > pc.box.max.y;
        for (const aim of under ? [] : aims) {
          // crossed exactly (a thin wall between two samples is still crossed), else the nearest the line comes
          ray.origin.copy(eye);
          ray.direction.copy(aim).sub(eye);
          const len = ray.direction.length();
          ray.direction.normalize();
          if (ray.intersectBox(pc.box, hit) && hit.distanceTo(eye) <= len) {
            d = 0;
            break;
          }
          for (let i = 0; i <= 16; i++) d = Math.min(d, pc.box.distanceToPoint(p.copy(eye).lerp(aim, i / 16)));
        }
        const a = d >= margin ? 1 : d <= 0 ? 0 : d / margin;
        const m = pc.o.material;
        seeThrough(m, pc.tr || a < 1);
        m.opacity = pc.base * a;
        m.depthWrite = a >= 1;
        pc.o.visible = a > 0.01;
      }
    };
  }

  /** A soft contact under a footprint (sets.js contact): the occlusion pad, scaled to the thing's height, and the
   *  tight dark line right at its base. o, half: the footprint's centre and half-size (x, z); round: a disc of
   *  radius half.x instead of a box; y: the surface it stands on. */
  function contact(y, o, half, round, height) {
    // short, and never wider than the thing is: a wide dark skirt reads as a hole the thing floats over
    const foot = Math.min(half.x, half.y);
    const reach = Math.min(foot * 0.35, Math.max(0.02 * K, Math.min(0.3 * K, height * 0.07)));
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(half.x * 2 + reach * 4, half.y * 2 + reach * 4),
      new THREE.ShaderMaterial({
        uniforms: {
          o: { value: o },
          h: { value: half },
          r: { value: reach },
          tl: { value: Math.min(0.02 * K, foot * 0.1) },
        },
        defines: round ? { ROUND: 1 } : {},
        transparent: true,
        depthWrite: false,
        vertexShader:
          'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform vec2 o, h; uniform float r, tl; varying vec3 vW;
          void main(){
          #ifdef ROUND
            float sd = length(vW.xz - o) - h.x;
          #else
            vec2 q = abs(vW.xz - o) - h; float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
          #endif
            float tight = 1.0 - smoothstep(0.0, tl, sd);
            float pad = 1.0 - smoothstep(-r * 0.3, r, sd);
            gl_FragColor = vec4(0.0, 0.0, 0.0, max(tight * 0.6, pad * pad * 0.35)); }`,
      })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(o.x, y + Math.min(0.004, foot * 0.01), o.y);
    m.renderOrder = -1;
    m.visible = false;
    scene.add(m);
    return m;
  }
  /** The contacts of what a group stands on the surface with: one under each opaque mesh whose base touches y = 0
   *  (see-through parts cast no contact: a dark square showed through a glass dome). A round part (a ball, a can)
   *  gets a disc: under a ball only the patch near its foot, the rest of its box is open floor. */
  function contacts(group) {
    group.updateMatrixWorld(true);
    const out = [],
      b = new THREE.Box3();
    group.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry || o.userData.model) return; // a model's foot has its own shape
      const mt = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!mt || mt.isShaderMaterial || mt.opacity < 1) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      if (b.min.y > 0.015 * K || b.max.y < 0.01) return;
      const type = o.geometry.type,
        ball = type === 'SphereGeometry',
        round = ball || type === 'CylinderGeometry' || type === 'ConeGeometry';
      const hx = (b.max.x - b.min.x) / 2,
        hz = (b.max.z - b.min.z) / 2;
      const half = round ? new THREE.Vector2(Math.min(hx, hz) * (ball ? 0.35 : 1), 0) : new THREE.Vector2(hx, hz);
      if (round) half.y = half.x;
      const o2 = new THREE.Vector2((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2);
      out.push({ pad: contact(0, o2, half, round, b.max.y), src: o });
    });
    return out;
  }
  /** Whether a mesh is shown now inside its group (every holder up to the group visible and not shrunk away). */
  const shownIn = (o, root) => {
    for (let x = o; x && x !== root; x = x.parent) if (!x.visible || x.scale.x < 0.05) return false;
    const mt = Array.isArray(o.material) ? o.material[0] : o.material;
    return !mt || mt.opacity > 0.5;
  };

  /** What of a group is shown now, as a box (hidden parts and zero-scaled instances left out). */
  function visibleBox(group, out = new THREE.Box3()) {
    out.makeEmpty();
    group.updateMatrixWorld(true);
    const b = new THREE.Box3();
    const walk = (o) => {
      if (!o.visible) return;
      if (o.isMesh && !o.isInstancedMesh && o.geometry) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        out.union(b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
      }
      for (const c of o.children) walk(c);
    };
    for (const c of group.children) walk(c); // the group itself may be hidden between its shots
    return out;
  }

  // ---------- the camera rig: sizes and moves as a crew would use them ----------
  const SIZE = { wide: 1.12, medium: 0.92, close: 0.6, insert: 0.42 };
  // In a real room the place is part of the story: a wide shows the room round the thing, as Brain Sized opens.
  // a tall thing is framed by its own height and width, so a fridge fills an upright frame
  const TALL_SIZE = { wide: 1.12, medium: 0.95, close: 0.6, insert: 0.42 };
  const ROOM_SIZE = { wide: 2.0, medium: 1.35, close: 0.72, insert: 0.45 };
  const PACE = { quick: [0.7, 1.15], normal: [0.85, 1], slow: [1, 0.75], calm: [0.6, 0.6] };
  const sph = (az, el) =>
    V(Math.sin(az * DEG) * Math.cos(el * DEG), Math.sin(el * DEG), Math.cos(az * DEG) * Math.cos(el * DEG));
  /** A camera for one shot. F: { centre, radius, byId? } of what the shot is about. Returns cam(lt) and its target. */
  function rig(s, F, fallbackSide, inRoom = false) {
    const vw =
      s.view && typeof s.view === 'object' ? s.view : { size: 'medium', move: 'arc', az: fallbackSide * 20, el: 12 };
    const size = SIZE[vw.size] ? vw.size : 'medium';
    const part = typeof vw.target === 'string' && F.byId ? F.byId[vw.target] : null;
    const tight = size === 'close' || size === 'insert';
    const target = part?.centre.clone() || F.centre.clone();
    let dist =
      tight && part
        ? Math.max(
            fit(part.radius) * (size === 'insert' ? 1.25 : 1.7),
            fit(F.radius) * (F.fit ? 0.12 : (size === 'insert' ? 0.34 : 0.48) * (inRoom ? 0.55 : 1))
          )
        : (F.fit || fit(F.radius)) * (F.fit ? TALL_SIZE : inRoom ? ROOM_SIZE : SIZE)[size];
    dist *= Number(vw.dist) > 0 ? clamp(Number(vw.dist), 0.4, 2.5) : 1;
    const dur = s.dur;
    const [share, far] = PACE[vw.pace] || PACE.normal;
    const landAt = Number.isFinite(Number(vw.land))
      ? clamp(Number(vw.land) - s.at, 0.6, dur)
      : Math.max(0.6, dur * share);
    const az0 = Number.isFinite(Number(vw.az)) ? Number(vw.az) : fallbackSide * 20,
      el0 = Number.isFinite(Number(vw.el)) ? Number(vw.el) : 12;
    const dir = az0 < 0 ? 1 : -1; // turn toward the front, never away past the side
    const move = vw.move || 'arc';
    const curve = s.at < 0.05 ? ramp : glide;
    // how far a move travels: on a close-up, by what is in the frame and not by the size of the whole thing
    const R = tight && part ? Math.min(F.radius, dist * 0.3) : F.radius;
    return {
      target,
      landAt,
      az: az0,
      el: el0,
      cam(lt) {
        const p = curve(lt / landAt),
          after = Math.max(0, lt - landAt);
        let az = az0,
          el = el0,
          d = dist,
          shift = 0,
          tg = target.clone();
        switch (move) {
          case 'hold':
            az = az0 + 3 * dir * p + 0.8 * dir * after;
            d = dist * (1 - 0.03 * p);
            break;
          case 'push':
            d = dist * lerp(1 + 0.34 * far, 0.9, p) * (1 - 0.01 * after);
            break;
          case 'pull':
            d = dist * lerp(0.86, 1 + 0.3 * far, p) * (1 + 0.01 * after);
            el = el0 + 6 * p;
            break;
          case 'arc':
            az = az0 + 46 * far * dir * p + 1.5 * dir * after;
            d = dist * (1 - 0.04 * p);
            break;
          case 'truck':
            shift = lerp(-1, 1, p) * 0.32 * far * R;
            d = dist * (1 - 0.06 * p);
            break;
          case 'crane':
            el = lerp(el0 - 8, el0 + 16 * far, p);
            d = dist * lerp(0.95, 1.08, p);
            break;
          case 'drop':
            el = lerp(el0 + 30 * far, el0, p);
            d = dist * lerp(1.15, 0.95, p);
            break;
          case 'tilt': {
            const from = target.clone().add(V(0, -0.5 * R, 0)),
              to = target.clone().add(V(0, 0.5 * R, 0));
            tg = vw.dir === 'down' ? to.lerp(from, p) : from.lerp(to, p);
            const off = sph(az0, el0);
            return {
              pos: target
                .clone()
                .addScaledVector(off, d * 1.05)
                .toArray(),
              look: tg.toArray(),
            };
          }
          default:
            az = az0 + 20 * dir * inOut(lt / dur);
            d = dist * (1 - 0.1 * inOut(lt / dur));
        }
        const off = sph(az, el);
        if (shift) tg.addScaledVector(V(0, 1, 0).cross(off).normalize(), shift);
        const pos = tg.clone().addScaledVector(off, d);
        pos.y = Math.max(pos.y, 0.15);
        return { pos: pos.toArray(), look: tg.toArray() };
      },
    };
  }

  /** Can the lens see what the shot is about? A plan names an angle without seeing the thing, so an open door or a
   *  wall can stand in front of the part it names. Rays run from the lens to points of the part, at the moment the
   *  camera lands and later on; when most are stopped, the nearest angle that sees it is taken instead, and when
   *  none does (the part is closed in), what stands in front of it turns to clear glass for this shot. */
  function seeTarget(shot) {
    const s = shot.s,
      part = shot.frame?.byId?.[s.view?.target];
    if (!part || !shot.rigged) return;
    const own = new Set();
    part.it.holder.traverse((o) => own.add(o));
    const caster = new THREE.Raycaster(),
      eyeY = REAL ? shot.place?.eyeY : null;
    const solid = (o) => {
      for (let x = o; x; x = x.parent) if (x !== shot.group && x !== shot.place?.group && !x.visible) return false;
      return [].concat(o.material).some((m) => m && m.opacity > 0.5 && !m.isShaderMaterial);
    };
    const things = [];
    shot.group.traverse((o) => {
      if (o.isMesh && !o.isInstancedMesh && !own.has(o)) things.push(o);
    });
    const room = [];
    shot.place?.group.traverse((o) => {
      if (o.isMesh && o !== shot.place.floor && !o.userData.room) room.push(o);
    });
    const lands = shot.rigged.landAt,
      times = [lands, lerp(lands, s.dur, 0.8)];
    const score = (r) => {
      let open = 0,
        all = 0;
      const stops = new Map();
      for (const lt of times) {
        shot.update(lt, s.at + lt, s.dur);
        shot.group.scale.setScalar(1);
        shot.group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(part.it.holder),
          c = box.getCenter(V()),
          half = box.getSize(V()).multiplyScalar(0.4);
        const cam = r.cam(lt);
        let eye = V(...cam.pos);
        if (eyeY != null) eye = toEye(eye, V(...cam.look), eyeY);
        shot.place?.clear?.(eye, [V(...cam.look), shot.frame.centre]);
        const seen = [...things, ...room].filter(solid);
        for (const q of [
          [0, 0, 0],
          [1, 1, 1],
          [-1, 1, 1],
          [1, -1, 1],
          [-1, -1, 1],
          [1, 1, -1],
          [-1, 1, -1],
        ]) {
          const p = c.clone().add(V(q[0] * half.x, q[1] * half.y, q[2] * half.z));
          const way = p.clone().sub(eye),
            len = way.length();
          way.normalize();
          caster.near = 0;
          caster.far = Math.max(0.01, len - 0.02);
          // both ways: from inside a wall, only the ray that comes back meets its outer face
          caster.set(eye, way);
          let hit = caster.intersectObjects(seen, false)[0];
          if (!hit) {
            caster.near = 0.02;
            caster.far = len;
            caster.set(p, way.negate());
            hit = caster.intersectObjects(seen, false)[0];
          }
          all++;
          if (hit) stops.set(hit.object, (stops.get(hit.object) || 0) + 1);
          else open++;
        }
      }
      return { open: open / all, stops };
    };
    const NEED = 0.6;
    const asked = score(shot.rigged);
    if (asked.open >= NEED) return;
    let best = { r: shot.rigged, open: asked.open };
    const angles = [];
    for (let da = 0; da <= 180; da += 15)
      for (const sg of da && da < 180 ? [1, -1] : [1])
        for (const de of [0, -10, 12, 25]) angles.push([sg * da, de, da + Math.abs(de) * 1.5]);
    angles.sort((a, b) => a[2] - b[2]);
    for (const [da, de] of angles) {
      const view = { ...s.view, az: shot.rigged.az + da, el: clamp(shot.rigged.el + de, 0, 60) };
      const r = rig({ ...s, view }, shot.frame, 1, REAL && Boolean(shot.place));
      const { open } = score(r);
      if (open > best.open + 0.01) best = { r, open };
      if (open >= NEED) break;
    }
    if (best.open >= NEED) {
      shot.rigged = best.r;
      return;
    }
    // closed in from every side: keep the angle that was asked for and look through what is in the way
    for (let k = 0; k < 4; k++) {
      const now = score(shot.rigged);
      if (now.open >= NEED || !now.stops.size) break;
      let any = false;
      for (const it of shot.items || [])
        if (it.p.id !== s.view.target && !it.clear && [...now.stops.keys()].some((o) => within(o, it.holder))) {
          it.clear = true;
          any = true;
        }
      if (!any) break;
    }
  }
  const within = (o, root) => {
    for (let x = o; x; x = x.parent) if (x === root) return true;
    return false;
  };

  // ---------- subjects ----------
  const BUILD = {
    // A place with nothing in it: the words are the subject. Each one gets its own angle on the room.
    ambient(s, i) {
      const r = rng(100 + i * 7),
        side = s.view?.side || (r() < 0.5 ? -1 : 1),
        h = 1.3 + r() * 0.9,
        turn = (8 + r() * 8) * side;
      return {
        group: new THREE.Group(),
        aperture: 0.02,
        cam(lt) {
          const p = lt / s.dur,
            a = (turn * (inOut(p) - 0.5) * Math.PI) / 180,
            d = 11 - 0.9 * inOut(p);
          return { pos: [Math.sin(a) * d, h, Math.cos(a) * d], look: [0, 1.9, -6] };
        },
        update() {},
      };
    },

    globe(s, _i) {
      const g = new THREE.Group(),
        R = 1.25,
        y = R + 0.55,
        cool = s.color || T.accent2;
      const body = shadow(
        new THREE.Mesh(
          new THREE.SphereGeometry(R, 96, 64),
          new THREE.MeshStandardMaterial({
            flatShading: FLAT,
            color: mixc(T.bg2, cool, 0.3),
            roughness: 0.5,
            metalness: 0.2,
          })
        )
      );
      const spin = new THREE.Group();
      spin.add(body);
      // Points of light over the surface, denser in clusters, like a planet seen at night.
      const N = draft ? 700 : 1500,
        r = rng(21),
        dots = new THREE.InstancedMesh(
          new THREE.SphereGeometry(0.0085, 6, 5),
          new THREE.MeshBasicMaterial({ color: '#ffffff' }),
          N
        );
      const hubs = Array.from({ length: 9 }, () =>
        new THREE.Vector3().setFromSphericalCoords(1, Math.acos(lerp(-0.75, 0.75, r())), r() * 6.283)
      );
      const m4 = new THREE.Matrix4(),
        v = new THREE.Vector3();
      for (let k = 0; k < N; k++) {
        if (r() < 0.75)
          v.copy(hubs[Math.floor(r() * hubs.length)])
            .add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.55 * r()))
            .normalize();
        else v.setFromSphericalCoords(1, Math.acos(lerp(-1, 1, r())), r() * 6.283);
        const sc = 0.6 + r() * 1.6;
        m4.makeScale(sc, sc, sc).setPosition(v.x * R * 1.002, v.y * R * 1.002, v.z * R * 1.002);
        dots.setMatrixAt(k, m4);
        dots.setColorAt(k, r() < 0.18 ? col(T.accent) : mixc(cool, '#ffffff', 0.35 + r() * 0.4));
      }
      spin.add(dots);
      // Lines travelling between the clusters.
      const arcs = [];
      for (let k = 0; k < 7; k++) {
        const a = hubs[k % hubs.length],
          b = hubs[(k * 3 + 2) % hubs.length],
          pts = [];
        for (let u = 0; u <= 24; u++)
          pts.push(
            a
              .clone()
              .lerp(b, u / 24)
              .normalize()
              .multiplyScalar(R * (1.01 + 0.22 * Math.sin((Math.PI * u) / 24)))
          );
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.006, 5),
          new THREE.MeshBasicMaterial({ color: k % 2 ? col(T.accent) : mixc(cool, '#ffffff', 0.4) })
        );
        arcs.push({ tube, total: tube.geometry.index.count, at: 0.5 + k * 0.28 });
        spin.add(tube);
      }
      // Air around the limb: brightest where you look through the most of it.
      const air = new THREE.Mesh(
        new THREE.SphereGeometry(R * 1.09, 64, 48),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
          uniforms: { c: { value: col(cool) } },
          vertexShader:
            'varying vec3 n; varying vec3 e; void main(){ vec4 p = modelViewMatrix * vec4(position,1.0); n = normalize(normalMatrix * normal); e = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
          fragmentShader:
            'uniform vec3 c; varying vec3 n; varying vec3 e; void main(){ float f = pow(clamp(1.0 + dot(n, e), 0.0, 1.0), 2.6); gl_FragColor = vec4(c * f * 1.5, f); }',
        })
      );
      spin.rotation.z = 0.35;
      g.add(spin, air);
      g.position.y = y;
      air.position.y = 0;
      return {
        group: g,
        aperture: 0.012,
        frame: { centre: V(0, y, 0), radius: R * 1.12 * (s.text ? 1.2 : 1) },
        update(lt, t) {
          spin.rotation.y = t * 0.22;
          const grow = land(lt / 0.9);
          g.scale.setScalar(0.85 + 0.15 * grow);
          for (const a of arcs)
            a.tube.geometry.setDrawRange(0, Math.floor((a.total * ease((lt - a.at) / 1.1)) / 3) * 3);
        },
      };
    },

    network(s, i) {
      const g = new THREE.Group(),
        layers = (Array.isArray(s.layers) && s.layers.length ? s.layers : [4, 6, 6, 3])
          .slice(0, 7)
          .map((n) => clamp(Math.round(n), 1, 9));
      const y0 = 2.0,
        span = 4.6,
        cool = s.color || T.accent2;
      const nodes = [];
      layers.forEach((n, li) => {
        for (let k = 0; k < n; k++)
          nodes.push({
            li,
            p: new THREE.Vector3(
              lerp(-span / 2, span / 2, layers.length === 1 ? 0.5 : li / (layers.length - 1)),
              y0 + (k - (n - 1) / 2) * (2.9 / Math.max(n, 4)),
              (k % 2 ? 0.5 : -0.5) * (li % 2 ? 1 : -1) + ((k % 3) - 1) * 0.25
            ),
          });
      });
      const balls = nodes.map((n) => {
        const m = shadow(
          new THREE.Mesh(
            new THREE.SphereGeometry(0.15, 28, 18),
            new THREE.MeshStandardMaterial({
              flatShading: FLAT,
              color: mixc(cool, '#ffffff', 0.35),
              roughness: 0.3,
              metalness: 0.25,
              emissive: col(cool),
              emissiveIntensity: 0.25,
            })
          )
        );
        m.position.copy(n.p);
        g.add(m);
        return m;
      });
      const edges = [],
        pos = [];
      nodes.forEach((a, ai) =>
        nodes.forEach((b, bi) => {
          if (b.li === a.li + 1) {
            edges.push([ai, bi]);
            pos.push(a.p.x, a.p.y, a.p.z, b.p.x, b.p.y, b.p.z);
          }
        })
      );
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const lines = new THREE.LineSegments(
        lg,
        new THREE.LineBasicMaterial({ color: mixc(cool, '#ffffff', 0.45), transparent: true, opacity: 0.3 })
      );
      g.add(lines);
      // Signals: small lights running forward along the wires, layer after layer.
      const P = Math.min(edges.length, draft ? 40 : 90),
        pulses = new THREE.InstancedMesh(
          new THREE.SphereGeometry(0.05, 10, 8),
          new THREE.MeshBasicMaterial({ color: mixc(T.accent, '#ffffff', 0.3) }),
          P
        );
      const r = rng(31 + i),
        pick = Array.from({ length: P }, () => ({ e: Math.floor(r() * edges.length), off: r() }));
      g.add(pulses);
      const m4 = new THREE.Matrix4(),
        v = new THREE.Vector3();
      return {
        group: g,
        aperture: 0.016,
        frame: { centre: V(0, y0, 0), radius: span / 2 + 0.3 },
        update(lt, t) {
          const period = 1.6,
            L = layers.length - 1 || 1;
          balls.forEach((b, k) => {
            const n = nodes[k],
              inn = land((lt - 0.12 * n.li - 0.03 * k) / 0.55);
            b.scale.setScalar(Math.max(0.001, inn));
            const wave = ((t / period) * L) % L,
              near = Math.max(0, 1 - Math.abs(wave - n.li) * 1.6);
            b.material.emissiveIntensity = 0.3 + 1.9 * near * near;
          });
          lines.material.opacity = 0.34 * ease((lt - 0.4) / 0.8);
          pick.forEach((q, k) => {
            const [a, b] = edges[q.e],
              u = ((t / period) * L - nodes[a].li + q.off * 0.35) % L;
            const on = u >= 0 && u <= 1 && lt > 0.9;
            v.copy(nodes[a].p).lerp(nodes[b].p, clamp(u));
            m4.makeScale(on ? 1 : 0.0001, on ? 1 : 0.0001, on ? 1 : 0.0001).setPosition(v);
            pulses.setMatrixAt(k, m4);
          });
          pulses.instanceMatrix.needsUpdate = true;
        },
      };
    },

    // Data made physical: bars standing on the floor, with weight and shadows.
    bars(s, _i) {
      const g = new THREE.Group(),
        items = (s.items || []).slice(0, 6),
        max = Math.max(...items.map((x) => Number(x.value) || 0), 1e-6);
      const n = Math.max(items.length, 1),
        gap = n > 4 ? 0.92 : 1.15,
        w = gap * 0.6,
        maxH = 3.1,
        anchors = [];
      const meshes = items.map((it, k) => {
        const hi = String(s.highlight || '') === String(it.label),
          hgt = Math.max(0.08, ((Number(it.value) || 0) / max) * maxH);
        const m = shadow(
          new THREE.Mesh(
            new RoundedBoxGeometry(w, 1, w, 4, 0.045),
            hi
              ? new THREE.MeshStandardMaterial({
                  flatShading: FLAT,
                  color: col(T.accent),
                  roughness: 0.4,
                  metalness: 0.2,
                  emissive: col(T.accent),
                  emissiveIntensity: 0.22,
                })
              : mats.satin(mixc(T.fg, T.bg2, 0.35))
          )
        );
        m.position.x = (k - (n - 1) / 2) * gap;
        g.add(m);
        anchors.push({ x: m.position.x, h: hgt });
        return m;
      });
      const half = ((n - 1) / 2) * gap + w,
        yMid = maxH * (s.title ? 0.62 : 0.5);
      return {
        group: g,
        aperture: 0.009,
        frame: { centre: V(0, yMid, 0), radius: Math.max(half, maxH * 0.52) * (s.title ? 1.25 : 1.05) },
        update(lt) {
          meshes.forEach((m, k) => {
            const p = land((lt - 0.35 - k * 0.16) / 0.8),
              hgt = Math.max(0.02, anchors[k].h * p);
            m.scale.y = hgt;
            m.position.y = hgt / 2;
            anchors[k].now = hgt;
          });
        },
        anchors: () => anchors.map((a) => ({ top: [a.x, (a.now ?? a.h) + 0.22, 0], base: [a.x, 0, w * 0.9] })),
      };
    },

    particles(s, i) {
      const g = new THREE.Group(),
        N = draft ? 500 : 1300,
        r = rng(41 + i),
        y = 2.1;
      const inst = new THREE.InstancedMesh(
          new THREE.SphereGeometry(0.03, 8, 6),
          new THREE.MeshBasicMaterial({ color: '#ffffff' }),
          N
        ),
        seeds = [];
      for (let k = 0; k < N; k++) {
        seeds.push([r() * 6.283, r(), (r() - 0.5) * 0.9, 0.5 + r()]);
        inst.setColorAt(k, r() < 0.2 ? col(T.accent) : mixc(s.color || T.accent2, '#ffffff', r() * 0.6));
      }
      g.add(inst);
      const m4 = new THREE.Matrix4();
      return {
        group: g,
        aperture: 0.03,
        frame: { centre: V(0, y, 0), radius: 2.2 },
        update(lt, t) {
          for (let k = 0; k < N; k++) {
            const q = seeds[k],
              a = q[0] + t * 0.18 * q[3],
              rad = 0.5 + q[1] * 2.6,
              sc = (0.4 + q[1]) * ease((lt - q[1] * 0.6) / 0.8);
            m4.makeScale(sc, sc, sc).setPosition(
              Math.cos(a) * rad,
              y + Math.sin(a * 2 + q[0]) * 0.5 + q[2],
              Math.sin(a) * rad * 1.6
            );
            inst.setMatrixAt(k, m4);
          }
          inst.instanceMatrix.needsUpdate = true;
        },
      };
    },

    // One real thing standing in the room, turned slowly, with labels that point at it.
    object(s, i) {
      if (s.kind === 'build') return buildObject(s, i);
      if (s.kind === 'cell') return cellObject(s, i);
      const g = new THREE.Group(),
        turn = new THREE.Group(),
        kind = OBJECTS[s.kind] ? s.kind : 'chip';
      const made = OBJECTS[kind](s);
      turn.add(made.mesh);
      g.add(turn);
      const R = made.radius,
        y = made.height / 2;
      return {
        group: g,
        aperture: 0.014,
        frame: { centre: V(0, y, 0), radius: R * (s.callouts?.length ? 1.25 : 1) },
        update(lt, t, dur) {
          turn.rotation.y = made.yaw + (lt - dur / 2) * 0.14;
          turn.position.y = 0;
          g.scale.setScalar(0.9 + 0.1 * land(lt / 0.8));
          made.update?.(lt, t);
        },
        anchors: () =>
          (made.points || []).map((p) => {
            const v = new THREE.Vector3(...p).applyMatrix4(turn.matrixWorld);
            return [v.x, v.y, v.z];
          }),
      };
    },
  };

  // ---------- an object built from parts: the thing the line is about, made for this video ----------
  function partGeometry(p) {
    const [a, b, c] = p.size;
    switch (p.shape) {
      case 'rbox':
        return new RoundedBoxGeometry(a, b, c, 4, Math.min(a, b, c) * 0.12);
      case 'cyl':
        return new THREE.CylinderGeometry(a, a, b, 64);
      case 'sphere':
        return new THREE.SphereGeometry(a, 48, 32);
      case 'cone':
        return new THREE.ConeGeometry(a, b, 48);
      case 'torus':
        return new THREE.TorusGeometry(a, Math.max(0.005, b), 16, 96);
      case 'disc': {
        const geo = new THREE.CylinderGeometry(a, a, Math.max(0.01, b * 0.05 || 0.02), 64);
        return geo;
      }
      case 'tube':
        if (p.bend) {
          // a bent pipe: straight runs with round corners
          const pts = p.points.map((q) => V(...q)),
            path = new THREE.CurvePath();
          let from = pts[0];
          for (let k = 1; k < pts.length; k++) {
            const next = pts[k + 1],
              cut = next ? Math.min(p.bend, pts[k].distanceTo(pts[k - 1]) * 0.49, pts[k].distanceTo(next) * 0.49) : 0;
            const into = pts[k].clone().lerp(pts[k - 1], cut / Math.max(1e-6, pts[k].distanceTo(pts[k - 1])));
            path.add(new THREE.LineCurve3(from, into));
            if (!next) break;
            from = pts[k].clone().lerp(next, cut / Math.max(1e-6, pts[k].distanceTo(next)));
            path.add(new THREE.QuadraticBezierCurve3(into, pts[k], from));
          }
          return new THREE.TubeGeometry(path, Math.min(900, pts.length * 30), a, 12);
        }
        return new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(
            p.points.map((q) => V(...q)),
            false,
            'centripetal'
          ),
          Math.max(80, p.points.length * 24),
          a,
          14
        );
      case 'lathe':
        return new THREE.LatheGeometry(
          p.points.map((q) => new THREE.Vector2(...q)),
          96
        );
      case 'plate': {
        const outline = new THREE.Shape(p.points.map((q) => new THREE.Vector2(...q)));
        for (const [x, y, r] of p.holes || []) {
          const hole = new THREE.Path();
          hole.absarc(x, y, Math.abs(r), 0, Math.PI * 2, true);
          outline.holes.push(hole);
        }
        const edge = Math.min(a * 0.2, 0.012);
        const geo = new THREE.ExtrudeGeometry(outline, {
          depth: Math.max(0.001, a - 2 * edge),
          bevelEnabled: true,
          bevelThickness: edge,
          bevelSize: edge,
          bevelOffset: -edge,
          bevelSegments: 2,
          curveSegments: 32,
        });
        return geo.translate(0, 0, -a / 2 + edge);
      }
      case 'coil': {
        // wire wound round an upright core: [radius, height, wire radius]
        const n = Math.ceil(p.turns * 18);
        const pts = Array.from({ length: n + 1 }, (_, k) => {
          const u = k / n,
            w = u * p.turns * Math.PI * 2;
          return V(Math.cos(w) * a, (u - 0.5) * b, Math.sin(w) * a);
        });
        return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, Math.min(c, a * 0.5), 10);
      }
      case 'gear': {
        // [radius, thickness], lying flat like a disc
        const outline = new THREE.Shape(),
          deep = Math.min(a * 0.16, (Math.PI * a) / p.teeth);
        for (let k = 0; k < p.teeth; k++)
          [
            [0, a - deep],
            [0.28, a - deep],
            [0.4, a],
            [0.62, a],
            [0.74, a - deep],
          ].forEach(([u, r], j) => {
            const w = ((k + u) / p.teeth) * Math.PI * 2;
            outline[k || j ? 'lineTo' : 'moveTo'](Math.cos(w) * r, Math.sin(w) * r);
          });
        const hole = new THREE.Path();
        hole.absarc(0, 0, a * 0.12, 0, Math.PI * 2, true);
        outline.holes.push(hole);
        const edge = Math.min(b * 0.12, 0.008);
        return new THREE.ExtrudeGeometry(outline, {
          depth: Math.max(0.001, b - 2 * edge),
          bevelThickness: edge,
          bevelSize: edge,
          bevelOffset: -edge,
          bevelSegments: 2,
          curveSegments: 24,
        })
          .translate(0, 0, -b / 2 + edge)
          .rotateX(Math.PI / 2);
      }
      case 'screw': {
        // a domed head seen from the front (+z) with a cross cut: [radius]
        const head = new THREE.LatheGeometry(
          [
            [0, 0.42],
            [0.3, 0.4],
            [0.62, 0.32],
            [0.88, 0.16],
            [1, 0],
            [1, -0.2],
          ].map(([r, y]) => new THREE.Vector2(r * a, y * a)),
          32
        );
        return head.rotateX(Math.PI / 2);
      }
      case 'print':
        return new THREE.PlaneGeometry(a, b);
      default:
        // the realistic look rounds every box a little: a real case, door or panel has no knife edges
        return REAL ? new RoundedBoxGeometry(a, b, c, 2, Math.min(a, b, c) * 0.3) : new THREE.BoxGeometry(a, b, c);
    }
  }
  // Words printed on a thing (a brand plate, a part number, a dial's marks): ink on nothing, lit like the rest.
  function printMaterial(p) {
    const k = document.createElement('canvas'),
      x = k.getContext('2d'),
      ratio = clamp(p.size[0] / p.size[1], 0.2, 12);
    k.height = 128;
    k.width = Math.round(128 * ratio);
    let px = 104;
    const font = () => {
      x.font = `600 ${px}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
    };
    font();
    while (px > 12 && x.measureText(p.text).width > k.width * 0.94) {
      px -= 4;
      font();
    }
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#ffffff';
    x.fillText(p.text, k.width / 2, 68);
    const map = new THREE.CanvasTexture(k);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return new THREE.MeshStandardMaterial({
      map,
      color: col(p.color || '#2a2d33'),
      transparent: true,
      roughness: 0.6,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
  }
  // Materials named for what a thing is made of: its own shine, its own grain, its own handling marks.
  const surface = (o, layers) =>
    REAL
      ? layered(new THREE.MeshPhysicalMaterial(o), { scale: 0.5, ...layers })
      : new THREE.MeshStandardMaterial({
          flatShading: FLAT,
          color: o.color,
          roughness: o.roughness,
          metalness: (o.metalness ?? 0) * 0.35, // the drawn looks have no room for a full metal to mirror: it went black
        });
  const MADE_OF = {
    steel: (c) =>
      surface(
        { color: col(c || '#b9bcc0'), metalness: 1, roughness: 0.34 },
        { color: 0.03, rough: 0.4, bump: 0.05, fine: 0.9, cavity: 0.2, stretch: [1, 26, 26] }
      ),
    chrome: (c) =>
      surface(
        { color: col(c || '#d6d8db'), metalness: 1, roughness: 0.09 },
        { color: 0.01, rough: 0.5, bump: 0.01, cavity: 0.15 }
      ),
    copper: (c) =>
      surface(
        { color: col(c || '#b87455'), metalness: 1, roughness: 0.27 },
        { color: 0.12, rough: 0.45, bump: 0.05, cavity: 0.4 }
      ),
    brass: (c) =>
      surface(
        { color: col(c || '#c9a04e'), metalness: 1, roughness: 0.25 },
        { color: 0.08, rough: 0.4, bump: 0.04, cavity: 0.35 }
      ),
    cast: (c) =>
      surface(
        { color: col(c || '#7d8186'), metalness: 0.85, roughness: 0.6 },
        { scale: 0.12, color: 0.1, rough: 0.25, bump: 0.55, fine: 1, cavity: 0.5 }
      ),
    rubber: (c) =>
      surface(
        { color: col(c || '#1b1c1e'), roughness: 0.78, sheen: 0.4, sheenRoughness: 0.6 },
        { scale: 0.2, color: 0.12, rough: 0.12, bump: 0.3, fine: 0.8, cavity: 0.35 }
      ),
    plastic: (c) =>
      surface(
        { color: col(c || '#d8d9d6'), roughness: 0.46, clearcoat: 0.15, clearcoatRoughness: 0.5 },
        { scale: 0.09, color: 0.03, rough: 0.2, bump: 0.16, fine: 1, cavity: 0.3 }
      ),
    enamel: (c) =>
      surface(
        { color: col(c || '#eceae4'), roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.14 },
        { color: 0.025, rough: 0.25, bump: 0.05, fine: 0.4, cavity: 0.3 }
      ),
    board: (c) =>
      surface(
        { color: col(c || '#14532f'), roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.25 },
        { scale: 0.1, color: 0.16, rough: 0.3, bump: 0.1, fine: 1, cavity: 0.3 }
      ),
    wood: (c) =>
      surface(
        { color: col(c || '#7a4f30'), roughness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.4 },
        { scale: 0.7, color: 0.42, rough: 0.25, bump: 0.12, fine: 1, cavity: 0.2, stretch: [1, 14, 14] }
      ),
  };
  function partMaterial(p) {
    const c = p.color;
    if (p.shape === 'print') return printMaterial(p);
    if (MADE_OF[p.mat]) return MADE_OF[p.mat](c);
    switch (p.mat) {
      case 'metal':
        return mats.metal(c || '#b8bdc5', { roughness: 0.38 });
      case 'clay':
        return mats.clay(c || '#e9e3d8');
      case 'glass':
        return mats.glass(c || '#cfe3ee');
      case 'dark':
        return mats.satin(c || '#202329', { roughness: 0.5 });
      case 'glow':
        return mats.glow(c || T.accent, 1.2);
      case 'screen':
        return new THREE.MeshStandardMaterial({
          flatShading: FLAT,
          color: col(c || '#0e1116'),
          emissive: col(c ? mixc(c, '#ffffff', 0.15) : mixc('#0e1116', T.accent2, 0.35)),
          emissiveIntensity: 0.25,
          roughness: 0.12,
          metalness: 0.3,
        });
      default:
        return mats.satin(c || '#d9dce1');
    }
  }
  // A hollow case open at the front: what an opened door or a cut-away wall reveals.
  function shellMesh(p, mat) {
    const [w, h, d] = p.size,
      t = Math.max(0.03, Math.min(w, h, d) * 0.05),
      grp = new THREE.Group();
    if (REAL) {
      // rounded walls and a liner seen from inside, faintly lit, so the inside reads as a lit space and not a
      // black hole (Studio-Core shots/brain.js "shell"); the liner's front face is culled: the case stays open
      const wall = (sw, sh, sd, x, y, z) => {
        const m = shadow(new THREE.Mesh(new RoundedBoxGeometry(sw, sh, sd, 2, Math.min(sw, sh, sd) * 0.45), mat));
        m.position.set(x, y, z);
        grp.add(m);
      };
      wall(w, h, t, 0, 0, -d / 2 + t / 2);
      wall(w, t, d, 0, h / 2 - t / 2, 0);
      wall(w, t, d, 0, -h / 2 + t / 2, 0);
      wall(t, h, d, -w / 2 + t / 2, 0, 0);
      wall(t, h, d, w / 2 - t / 2, 0, 0);
      const linerMat = new THREE.MeshStandardMaterial({
        color: mat.color.clone().multiplyScalar(0.7),
        side: THREE.BackSide,
        roughness: 0.85,
        emissive: mat.color.clone(),
        emissiveIntensity: 0.06,
      });
      const liner = new THREE.Mesh(
        new THREE.BoxGeometry(w - 2 * t - 0.004, h - 2 * t - 0.004, d - t - 0.004),
        linerMat
      );
      liner.position.z = t / 2;
      liner.receiveShadow = true;
      grp.add(liner);
      grp.userData.liner = linerMat;
      return grp;
    }
    const add = (sx, sy, sz, x, y, z) => {
      const m = shadow(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat));
      m.position.set(x, y, z);
      grp.add(m);
    };
    add(w, h, t, 0, 0, -d / 2 + t / 2);
    add(w, t, d, 0, h / 2 - t / 2, 0);
    add(w, t, d, 0, -h / 2 + t / 2, 0);
    add(t, h, d, -w / 2 + t / 2, 0, 0);
    add(t, h, d, w / 2 - t / 2, 0, 0);
    return grp;
  }

  const CLEAR = 0.14; // how much of a case is left when it is looked through

  // ---------- a real 3D model from the library (Studio-Core models.js): one piece of it, or all of it ----------
  function modelMesh(p) {
    const root = MODELS[p.model];
    const node = p.piece ? root.getObjectByName(p.piece) : root;
    const grp = new THREE.Group();
    const own = [];
    const piece = (node || root).clone(true);
    piece.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.model = true;
      shadow(o);
      const list = [].concat(o.material).map((m) => {
        const c = m.clone();
        c.userData = { solid: c.opacity, rest: c.emissive?.clone(), power: c.emissiveIntensity ?? 0 };
        if (c.transparent || c.opacity < 1) {
          c.transparent = true;
          c.depthWrite = false;
          o.castShadow = false; // a glass shelf does not black out what is under it
        }
        own.push(c);
        return c;
      });
      o.material = list.length === 1 ? list[0] : list;
    });
    grp.add(piece);
    grp.scale.setScalar(K * p.scale);
    grp.userData.mats = own;
    return grp;
  }

  function buildObject(s, _i) {
    const g = new THREE.Group(),
      byId = {},
      items = [];
    for (const p of s.parts || []) {
      if (p.shape === 'model') {
        if (!MODELS[p.model]) continue;
        const mesh = modelMesh(p),
          holder = new THREE.Group();
        holder.add(mesh);
        holder.position.set(...p.at);
        holder.rotation.set(p.rot[0] * DEG, p.rot[1] * DEG, p.rot[2] * DEG);
        g.add(holder);
        items.push({
          p,
          holder,
          mesh,
          mat: mesh.userData.mats[0],
          mats: mesh.userData.mats,
          home: V(...p.at),
          rest: holder.quaternion.clone(),
        });
        continue;
      }
      const mat = partMaterial(p);
      if (p.hide != null) {
        mat.transparent = true;
      }
      if (p.shape === 'lathe') mat.side = THREE.DoubleSide;
      const mesh = p.shape === 'shell' ? shellMesh(p, mat) : shadow(new THREE.Mesh(partGeometry(p), mat));
      if (p.shape === 'print') mesh.castShadow = false;
      if (p.shape === 'screw') {
        const cut = new THREE.MeshStandardMaterial({ color: '#08090a', roughness: 0.9 });
        for (const w of [0, Math.PI / 2]) {
          const slot = new THREE.Mesh(new THREE.BoxGeometry(p.size[0] * 1.05, p.size[0] * 0.2, p.size[0] * 0.2), cut);
          slot.position.z = p.size[0] * 0.36;
          slot.rotation.z = w + 0.35;
          mesh.add(slot);
        }
      }
      const holder = new THREE.Group();
      holder.add(mesh);
      if (p.repeat) {
        const { n, n2, step, step2, ring } = p.repeat;
        for (let k = 0; k < n * n2; k++) {
          const one = k ? mesh.clone() : mesh,
            i = k % n,
            j = Math.floor(k / n);
          if (ring) {
            const w = (i / n) * Math.PI * 2;
            one.position.set(Math.cos(w) * ring, 0, Math.sin(w) * ring);
            one.rotation.y = -w;
          } else one.position.set(step[0] * i, step[1] * i, step[2] * i);
          one.position.add(V(step2[0] * j, step2[1] * j, step2[2] * j));
          if (k) holder.add(one);
        }
      }
      holder.position.set(...p.at);
      holder.rotation.set(p.rot[0] * DEG, p.rot[1] * DEG, p.rot[2] * DEG);
      g.add(holder);
      items.push({ p, holder, mesh, mat, home: V(...p.at), rest: holder.quaternion.clone() });
    }
    // A part fixed on another one hangs on it, where it stands: a door takes its handle and its seal with it.
    g.updateMatrixWorld(true);
    for (const it of items) {
      const base = it.p.on && items.find((x) => x.p.id === it.p.on);
      if (!base) continue;
      base.holder.attach(it.holder);
      it.home.copy(it.holder.position);
      it.rest.copy(it.holder.quaternion);
      it.hung = true;
    }
    g.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const it of items) {
      const b = new THREE.Box3().setFromObject(it.holder);
      box.union(b);
      const size = b.getSize(V());
      byId[it.p.id] = { centre: b.getCenter(V()), radius: Math.max(0.12, size.length() / 2), it };
    }
    const size = box.getSize(V());
    const centre = box.getCenter(V());
    const radius = Math.max(items.some((it) => it.mats) ? 0.1 : 0.5, Math.max(size.x, size.y, size.z * 0.8) * 0.55);
    const tall =
      REAL && size.y > size.x * 1.25
        ? Math.max((Math.hypot(size.x, size.z) * 0.46) / (tanH * boxW * 0.9), size.y / 2 / (tanV * boxH * 0.9)) +
          size.z / 2
        : 0;
    // The case of a thing holds the rest of it. When it "hides" to show the inside it turns to clear glass and stays:
    // taken away whole, its parts hung in the air and nobody could tell what they belonged to.
    for (const it of items) {
      const b = new THREE.Box3().setFromObject(it.holder).expandByScalar(0.02);
      const held = items.filter((x) => x !== it && x.p.hide == null && !x.hung && b.containsPoint(byId[x.p.id].centre));
      it.cover = it.p.hide != null && held.length >= 2;
    }
    // Dots that run along what flows: a current, a wave bouncing between walls, heat leaving.
    const flows = (s.flows || []).map((f, k) => {
      const curve = new THREE.CatmullRomCurve3(
        f.path.map((q) => V(...q)),
        false,
        'catmullrom',
        0.2
      );
      const n = f.dots;
      const c = f.color === 'hot' ? HOT : f.color === 'cold' ? COLD : f.color === 'accent' ? T.accent : f.color;
      const inst = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.026, 12, 8),
        new THREE.MeshBasicMaterial({ color: col(c), toneMapped: false }),
        n
      );
      inst.frustumCulled = false;
      g.add(inst);
      const line = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 160, 0.006, 6),
        new THREE.MeshBasicMaterial({
          color: col(c),
          transparent: true,
          opacity: 0,
          depthWrite: false,
          toneMapped: false,
        })
      );
      g.add(line);
      return { f, curve, inst, line, len: curve.getLength(), seed: k };
    });
    const m4 = new THREE.Matrix4(),
      swing = new THREE.Quaternion(),
      euler = new THREE.Euler(),
      tmp = V(),
      tan = V(),
      nrm = V();
    // Where a part's label points: its own `anchor` (a point in the part's frame), else high on its front face.
    const anchorPoint = (id) => {
      const it = byId[id]?.it;
      if (!it) return null;
      if (Array.isArray(it.p.anchor)) {
        const v = V(...it.p.anchor.map(Number)).applyMatrix4(it.holder.matrixWorld);
        return [v.x, v.y, v.z];
      }
      const b = new THREE.Box3().setFromObject(it.holder),
        c = b.getCenter(V());
      return [c.x, b.max.y - (b.max.y - c.y) * 0.35, c.z + (b.max.z - c.z) * 0.6];
    };
    const labelled = items.filter((it) => it.p.label);
    /** How much of a part is there, 0 to 1: its material thins, and a thin part throws no shadow. */
    const thin = (it, q) => {
      const p = it.p;
      if (it.mats)
        for (const m of it.mats) {
          seeThrough(m, m.userData.solid < 1 || q < 0.98);
          m.opacity = m.userData.solid * q;
          m.depthWrite = m.userData.solid === 1 && q > 0.98;
        }
      else {
        seeThrough(it.mat, true);
        it.mat.opacity = (p.mat === 'glass' ? 0.32 : 1) * q;
        it.mat.depthWrite = q > 0.98;
      }
      const ln = it.mesh.userData.liner;
      if (ln) {
        seeThrough(ln, true);
        ln.opacity = q;
        ln.depthWrite = q > 0.98;
      }
      it.holder.traverse((o) => {
        if (!o.isMesh) return;
        o.userData.casts ??= o.castShadow;
        o.castShadow = o.userData.casts && q > 0.5;
      });
    };
    return {
      group: g,
      items,
      aperture: 0.012,
      frame: { centre, radius, byId, fit: tall },
      update(lt, t) {
        g.scale.setScalar(0.96 + 0.04 * land(lt / 0.7));
        for (const it of items) {
          const p = it.p;
          // arrive: drop in from a little above and settle with an overshoot
          const a = p.show != null ? land((t - p.show) / 0.55) : 1;
          it.holder.visible = p.show == null || t >= p.show - 0.001;
          const sc = Math.max(0.001, p.show != null ? clamp(a, 0, 1.2) : 1);
          it.holder.scale.setScalar(sc);
          const pos = it.home.clone();
          if (p.show != null) pos.y += (1 - clamp(a)) * 0.6;
          if (p.move) {
            const q = inOut((t - (p.move.at ?? s.at + 0.6)) / 0.9);
            pos.lerp(V(...p.move.to), q);
          }
          // swing about a hinge: a door, a lid, a hand on a dial
          if (p.turn) {
            const q = inOut((t - (p.turn.at ?? s.at + 0.6)) / 1.1);
            swing.setFromEuler(euler.set(p.turn.to[0] * DEG * q, p.turn.to[1] * DEG * q, p.turn.to[2] * DEG * q));
            if (!it.hung)
              pos
                .sub(tmp.set(...p.turn.pivot))
                .applyQuaternion(swing)
                .add(tmp);
            it.holder.quaternion.copy(swing).multiply(it.rest);
          }
          it.holder.position.copy(pos);
          if (p.spin) it.holder.rotation.y = p.rot[1] * DEG + p.spin * DEG * Math.max(0, t - s.at);
          // leave: the case comes off (a cutaway) and the inside shows
          if (p.hide != null) {
            const q = lerp(1, it.cover ? CLEAR : 0, ease((t - p.hide) / 0.5));
            it.holder.visible = it.holder.visible && q > 0.01;
            thin(it, it.clear ? Math.min(q, CLEAR) : q);
          } else if (it.clear) thin(it, CLEAR);
          // light up: the part that does the work glows from its cue and keeps breathing
          if (p.glow != null && it.mats) {
            const q = ease((t - p.glow) / 0.4);
            for (const m of it.mats) {
              if (!m.emissive) continue;
              m.emissive.copy(m.userData.rest).lerp(col(p.color || T.accent), q);
              m.emissiveIntensity = lerp(
                m.userData.power,
                (REAL ? 0.14 : 0.35) * (0.85 + 0.3 * Math.sin((t - p.glow) * 5.5)),
                q
              );
            }
          } else if (p.glow != null && it.mat.emissive) {
            const q = ease((t - p.glow) / 0.4);
            if (q > 0) {
              it.mat.emissive.copy(col(p.mat === 'glow' ? p.color || T.accent : T.accent));
              it.mat.emissiveIntensity =
                q * (p.mat === 'glow' ? 1 : REAL ? 0.16 : 0.55) * (0.85 + 0.3 * Math.sin((t - p.glow) * 5.5));
            } else it.mat.emissiveIntensity = p.mat === 'glow' ? 0.15 : p.mat === 'screen' ? 0.35 : 0;
          }
        }
        for (const fl of flows) {
          const start = fl.f.at ?? s.at + 0.5,
            on = ease((t - start) / 0.5);
          fl.line.material.opacity = 0.35 * on;
          for (let k = 0; k < fl.f.dots; k++) {
            const u = (((t - start) * fl.f.speed) / Math.max(0.3, fl.len) + k / fl.f.dots) % 1;
            const vis = on > 0 && t >= start;
            fl.curve.getPointAt(clamp(u, 0, 1), tmp);
            if (fl.f.wave) {
              fl.curve.getTangentAt(clamp(u, 0, 1), tan);
              nrm.set(-tan.z, 0, tan.x).normalize();
              tmp.y += Math.sin(u * fl.len * 9 - t * 8) * 0.09;
              tmp.addScaledVector(nrm, Math.cos(u * fl.len * 9 - t * 8) * 0.03);
            }
            const sc = vis ? 0.6 + 0.6 * Math.sin(Math.PI * u) : 0.0001;
            m4.makeScale(sc, sc, sc).setPosition(tmp);
            fl.inst.setMatrixAt(k, m4);
          }
          fl.inst.instanceMatrix.needsUpdate = true;
        }
      },
      labels: () =>
        labelled.map((it, k) => ({
          text: it.p.label,
          sub: it.p.sub || '',
          key: Boolean(it.p.key),
          at: it.p.label_at ?? it.p.glow ?? it.p.show ?? s.at + 0.6 + k * 0.8,
          pos: anchorPoint(it.p.id),
          hide: it.p.hide,
        })),
    };
  }

  // ---------- the stuff inside, magnified: molecules in a glass cell ----------
  function cellObject(s, i) {
    const g = new THREE.Group(),
      w = 2.4,
      h = 2.1,
      d = 1.5,
      y0 = 0.16,
      r = rng(61 + i);
    const plinth = shadow(
      new THREE.Mesh(
        new RoundedBoxGeometry(w + 0.35, 0.16, d + 0.35, 3, 0.03),
        mats.satin('#2a2e36', { roughness: 0.4, metalness: 0.4 })
      )
    );
    plinth.position.y = 0.08;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.glass('#cfe3ee', { opacity: 0.14 }));
    glass.position.y = y0 + h / 2;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)),
      new THREE.LineBasicMaterial({ color: mixc('#ffffff', T.accent2, 0.3), transparent: true, opacity: 0.55 })
    );
    edges.position.copy(glass.position);
    g.add(plinth, glass, edges);
    const N = s.count,
      mode = s.mode;
    const body = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.075, 16, 12),
      new THREE.MeshStandardMaterial({ flatShading: FLAT, roughness: 0.35, metalness: 0.05 }),
      N
    );
    const tip = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.042, 12, 8),
      new THREE.MeshStandardMaterial({ flatShading: FLAT, color: '#f4f6fa', roughness: 0.3 }),
      N
    );
    body.frustumCulled = tip.frustumCulled = false;
    body.castShadow = true;
    g.add(body, tip);
    const seeds = Array.from({ length: N }, () => ({
      x: (r() - 0.5) * (w - 0.3),
      y: y0 + 0.1 + r() * (h * 0.42),
      z: (r() - 0.5) * (d - 0.3),
      ph: r() * 6.283,
      sp: 0.7 + r() * 0.6,
      ang: r() * 6.283,
      mix: r(),
      lift: r(),
    }));
    // The field that turns the molecules: a bar above the cell that flips, in the accent colour.
    const field = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 16), mats.glow(T.accent2, 1.1));
    bar.rotation.z = Math.PI / 2;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 16), mats.glow(T.accent2, 1.1));
    head.rotation.z = -Math.PI / 2;
    head.position.x = 0.55;
    field.add(bar, head);
    field.position.set(0, y0 + h + 0.35, 0);
    field.visible = mode === 'spin';
    g.add(field);
    const m4 = new THREE.Matrix4(),
      q4 = new THREE.Quaternion(),
      e3 = new THREE.Euler(),
      cold = col(COLD),
      hot = col(HOT),
      c3 = new THREE.Color();
    return {
      group: g,
      aperture: 0.01,
      frame: { centre: V(0, y0 + h * 0.48, 0), radius: Math.max(w, h) * 0.62 },
      update(lt, t) {
        const hz = s.heat != null ? ease((t - s.heat) / 1.4) : 0;
        const flip = mode === 'spin' ? Math.sign(Math.sin(t * (2.2 + 7 * hz))) || 1 : 1;
        const fieldAng = flip > 0 ? 0 : Math.PI;
        field.rotation.z = fieldAng;
        for (let k = 0; k < N; k++) {
          const q = seeds[k];
          const amp = 0.025 + 0.11 * hz,
            f = (2 + 9 * hz) * q.sp;
          let x = q.x + Math.sin(t * f + q.ph) * amp,
            y = q.y + Math.sin(t * f * 1.3 + q.ph * 2) * amp,
            z = q.z + Math.cos(t * f * 0.9 + q.ph) * amp;
          if (mode === 'boil') {
            const b = ease((t - (s.heat ?? 1e9) - 0.6) / 2.2) * q.lift;
            y = lerp(y, y0 + 0.3 + (h - 0.5) * (0.45 + 0.55 * q.mix), b);
            x += Math.sin(t * 1.7 + q.ph) * 0.2 * b;
          }
          x = clamp(x, -w / 2 + 0.1, w / 2 - 0.1);
          y = clamp(y, y0 + 0.08, y0 + h - 0.1);
          z = clamp(z, -d / 2 + 0.1, d / 2 - 0.1);
          // In a field, each molecule turns its plus end with it; the hotter they get, the harder they jostle.
          const turn =
            mode === 'spin'
              ? lerp(q.ang, fieldAng, 0.75) + Math.sin(t * f + q.ph) * 0.35 * (1 - 0.5 * hz)
              : q.ang + t * 0.6 * q.sp;
          m4.makeTranslation(x, y, z);
          body.setMatrixAt(k, m4);
          e3.set(0, 0, turn);
          q4.setFromEuler(e3);
          m4.compose(V(x + Math.cos(turn) * 0.09, y + Math.sin(turn) * 0.09, z), q4, V(1, 1, 1));
          tip.setMatrixAt(k, m4);
          c3.copy(cold).lerp(hot, clamp(hz * (0.75 + 0.5 * q.mix)));
          body.setColorAt(k, c3);
        }
        body.instanceMatrix.needsUpdate = tip.instanceMatrix.needsUpdate = true;
        if (body.instanceColor) body.instanceColor.needsUpdate = true;
        g.scale.setScalar(0.94 + 0.06 * land(lt / 0.7));
      },
      labels: () => [],
    };
  }

  const OBJECTS = {
    chip() {
      const m = new THREE.Group(),
        board = shadow(
          new THREE.Mesh(new RoundedBoxGeometry(3, 0.12, 3, 4, 0.04), mats.satin('#1f6f58', { roughness: 0.55 }))
        );
      board.position.y = 0.06;
      const die = shadow(
        new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.22, 1.6, 5, 0.05), mats.metal('#c3c9d1', { roughness: 0.28 }))
      );
      die.position.y = 0.22;
      const lid = new THREE.Mesh(
        new RoundedBoxGeometry(1.1, 0.02, 1.1, 2, 0.01),
        mats.satin('#3b4452', { roughness: 0.5, metalness: 0.6 })
      );
      lid.position.y = 0.345;
      m.add(board, die, lid);
      const pins = new THREE.InstancedMesh(
          new THREE.BoxGeometry(0.07, 0.05, 0.22),
          mats.metal('#d6b25a', { roughness: 0.28 }),
          44
        ),
        m4 = new THREE.Matrix4();
      let k = 0;
      for (let sd = 0; sd < 4; sd++)
        for (let j = 0; j < 11; j++) {
          m4.makeRotationY((sd * Math.PI) / 2).setPosition(
            ...[
              [(j - 5) * 0.125, 0.15, 0.86],
              [0.86, 0.15, (j - 5) * 0.125],
              [(j - 5) * 0.125, 0.15, -0.86],
              [-0.86, 0.15, (j - 5) * 0.125],
            ][sd]
          );
          pins.setMatrixAt(k++, m4);
        }
      m.add(pins);
      const traces = [],
        r = rng(9);
      for (let j = 0; j < 22; j++) {
        const horiz = j % 2 === 0,
          len = 0.35 + r() * 0.55,
          t = new THREE.Mesh(
            new THREE.BoxGeometry(horiz ? len : 0.022, 0.012, horiz ? 0.022 : len),
            mats.glow(mixc(T.accent2, '#ffffff', 0.3), 1.2)
          ),
          sgn = r() < 0.5 ? -1 : 1;
        t.position.set(
          horiz ? sgn * (0.95 + len / 2) : (r() - 0.5) * 2.4,
          0.127,
          horiz ? (r() - 0.5) * 2.4 : sgn * (0.95 + len / 2)
        );
        traces.push([t, r() * 6.28]);
        m.add(t);
      }
      m.rotation.x = 0.0;
      m.position.y = 0.02;
      const tilt = new THREE.Group();
      tilt.add(m);
      tilt.rotation.x = 0.62;
      tilt.position.y = 1.0;
      return {
        mesh: tilt,
        radius: 2.0,
        height: 2.0,
        yaw: 0.45,
        points: [
          [0, 1.15, 0.3],
          [1.2, 0.95, 0.9],
          [-1.2, 0.8, 0.5],
          [0, 0.6, 1.4],
        ],
        update(_lt, t) {
          for (const [tr, ph] of traces)
            tr.material.emissiveIntensity = 0.8 + 2.4 * Math.max(0, Math.sin(t * 2.2 + ph)) ** 3;
        },
      };
    },
    phone() {
      const m = new THREE.Group(),
        body = shadow(
          new THREE.Mesh(new RoundedBoxGeometry(1.5, 3.1, 0.16, 6, 0.08), mats.metal('#9aa2ad', { roughness: 0.3 }))
        );
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 540;
      const x = c.getContext('2d'),
        gr = x.createLinearGradient(0, 0, 256, 540);
      gr.addColorStop(0, T.bg2);
      gr.addColorStop(1, T.accent2);
      x.fillStyle = gr;
      x.fillRect(0, 0, 256, 540);
      x.fillStyle = 'rgba(255,255,255,0.9)';
      for (let j = 0; j < 4; j++) {
        x.globalAlpha = 0.85 - j * 0.15;
        x.beginPath();
        x.roundRect(28, 70 + j * 104, 200 - (j % 2) * 60, 72, 18);
        x.fill();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(1.36, 2.94),
        new THREE.MeshStandardMaterial({
          flatShading: FLAT,
          map: tex,
          emissive: '#ffffff',
          emissiveMap: tex,
          emissiveIntensity: 0.85,
          roughness: 0.2,
        })
      );
      screen.position.z = 0.082;
      m.add(body, screen);
      m.position.y = 1.75;
      m.rotation.x = -0.12;
      return {
        mesh: m,
        radius: 1.9,
        height: 3.4,
        yaw: -0.35,
        points: [
          [0, 2.8, 0.1],
          [0.7, 1.7, 0.1],
          [-0.7, 1.0, 0.1],
        ],
      };
    },
    server() {
      const m = new THREE.Group(),
        leds = [];
      for (let j = 0; j < 5; j++) {
        const u = shadow(
          new THREE.Mesh(
            new RoundedBoxGeometry(2.4, 0.46, 1.7, 4, 0.03),
            mats.metal(j % 2 ? '#aab1bb' : '#8d95a0', { roughness: 0.38 })
          )
        );
        u.position.y = 0.27 + j * 0.52;
        m.add(u);
        for (let q = 0; q < 6; q++) {
          const l = new THREE.Mesh(
            new THREE.SphereGeometry(0.03, 8, 6),
            mats.glow(q % 4 === 0 ? T.accent : T.accent2, 1.5)
          );
          l.position.set(-0.95 + q * 0.14, u.position.y + 0.08, 0.86);
          leds.push([l, j * 1.7 + q * 0.9]);
          m.add(l);
        }
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, 0.01), mats.satin('#1b1e24', { roughness: 0.7 }));
        slot.position.set(0.55, u.position.y, 0.856);
        m.add(slot);
      }
      return {
        mesh: m,
        radius: 1.9,
        height: 2.9,
        yaw: 0.5,
        points: [
          [0, 2.75, 0.5],
          [1.2, 1.5, 0.86],
          [-1.0, 0.5, 0.86],
        ],
        update(_lt, t) {
          for (const [l, ph] of leds) l.material.emissiveIntensity = Math.sin(t * 3.1 + ph) > 0.2 ? 1.8 : 0.15;
        },
      };
    },
    // Many small things becoming one: a count you can see.
    stack(s) {
      const m = new THREE.Group(),
        n = clamp(Math.round(s.count || 27), 2, 64),
        side = Math.ceil(Math.cbrt(n)),
        cubes = [],
        gap = 0.56;
      for (let k = 0; k < n; k++) {
        const xi = k % side,
          zi = Math.floor(k / side) % side,
          yi = Math.floor(k / (side * side));
        const c = shadow(
          new THREE.Mesh(
            new RoundedBoxGeometry(0.5, 0.5, 0.5, 3, 0.05),
            k === n - 1 ? mats.glow(T.accent, 0.5) : mats.satin(mixc(T.fg, T.bg2, 0.3 + (k % 3) * 0.08))
          )
        );
        cubes.push([c, [(xi - (side - 1) / 2) * gap, 0.25 + yi * gap, (zi - (side - 1) / 2) * gap], k]);
        m.add(c);
      }
      const hgt = Math.ceil(n / (side * side)) * gap;
      return {
        mesh: m,
        radius: side * gap * 0.95,
        height: hgt + 0.3,
        yaw: 0.7,
        points: [[0, hgt + 0.1, 0]],
        update(lt) {
          for (const [c, p, k] of cubes) {
            const q = land((lt - 0.2 - k * (1.6 / n)) / 0.5);
            c.position.set(p[0], p[1] + (1 - q) * 3.5, p[2]);
            c.scale.setScalar(Math.max(0.001, clamp(q * 1.2)));
          }
        },
      };
    },
    coin() {
      const m = new THREE.Group(),
        gold = mats.metal('#e2b64f', { roughness: 0.26 });
      const disc = shadow(new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.16, 96), gold)),
        edge = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.06, 16, 96), gold);
      edge.rotation.x = Math.PI / 2;
      edge.position.y = 0.08;
      const edge2 = edge.clone();
      edge2.position.y = -0.08;
      const inner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, 0.2, 6),
        mats.metal('#c9993a', { roughness: 0.4 })
      );
      m.add(disc, edge, edge2, inner);
      m.rotation.x = Math.PI / 2 - 0.15;
      m.position.y = 1.35;
      return {
        mesh: m,
        radius: 1.5,
        height: 2.7,
        yaw: 0.9,
        points: [
          [0, 2.6, 0],
          [1.1, 1.3, 0.2],
        ],
      };
    },
    orb(s) {
      const m = new THREE.Group(),
        ball = shadow(
          new THREE.Mesh(
            new THREE.SphereGeometry(1.15, 96, 64),
            mats.metal(mixc(T.accent2, '#ffffff', 0.4), { roughness: 0.14 })
          )
        );
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.02, 12, 160), mats.glow(s.color || T.accent, 1.4));
      ring.rotation.x = 1.25;
      m.add(ball, ring);
      m.position.y = 1.45;
      return {
        mesh: m,
        radius: 1.75,
        height: 2.9,
        yaw: 0,
        points: [
          [0, 2.75, 0],
          [1.3, 1.45, 0.6],
        ],
        update(_lt, t) {
          ring.rotation.z = t * 0.5;
        },
      };
    },
  };

  // ---------- the film ----------
  const shots = (D.scenes || []).map((s, i) => {
    const def = (SUBJECTS.has(s.type) ? BUILD[s.type] : BUILD.ambient)(s, i);
    def.group.visible = false;
    scene.add(def.group);
    const subject = SUBJECTS.has(s.type);
    const place = subject && s.place && s.place !== 'studio' ? makePlace(s.place) : null;
    const cam = subject && def.frame ? rig(s, def.frame, i % 2 ? 1 : -1, REAL && Boolean(place)) : null;
    return { s, ...def, subject, place, rigged: cam, focus: cam ? cam.target.toArray() : null };
  });
  if (REAL) {
    // the realistic look: each thing standing on a surface gets its contact, each kitchen is dressed round the
    // things shown in it, every room clears the line to the subject, and the air reaches every material
    const inKitchen = new Map();
    for (const sh of shots) {
      if (sh.s.type !== 'object' || !sh.frame) continue;
      const b = visibleBox(sh.group);
      if (b.isEmpty()) continue;
      sh.box = b;
      sh.pads = contacts(sh.group);
      if (sh.place?.kitchen || sh.place?.bench) {
        if (!inKitchen.has(sh.place)) inKitchen.set(sh.place, []);
        inKitchen.get(sh.place).push(b);
      }
    }
    for (const p of Object.values(PLACES)) {
      if (p.kitchen) dressKitchen(p, inKitchen.get(p) || []);
      if (p.bench) dressBench(p, inKitchen.get(p) || []);
      roomClear(p);
    }
    air.apply(scene);
  }
  for (const sh of shots) seeTarget(sh);
  const at = (t) => shots.find((x) => t >= x.s.at && t < x.s.at + x.s.dur) || shots.at(-1);
  const up = new THREE.Vector3(),
    right = new THREE.Vector3(),
    look = new THREE.Vector3(),
    base = new THREE.Vector3();
  const N = Math.max(1, D.samples || 12),
    fps = D.fps || 30,
    shutter = D.shutter ?? 0.5;
  const GOLD = 2.399963;
  const KEY_DIR = V(-4, 7, 5).normalize(),
    KEY_FRONT = KEY_DIR.clone(),
    KEY_STUDIO = KEY_DIR.clone(),
    KEY_CARD = V(-4.2, 5.2, 3.2).normalize();
  const HEMI = hemi.color.clone(),
    NIGHT = col('#b9cbe6');
  const ENV = { tex: scene.environment, power: scene.environmentIntensity, turn: scene.environmentRotation.y };

  function pose(shot, t, k) {
    const lt = t - shot.s.at;
    for (const x of shots) x.group.visible = x === shot;
    for (const p of Object.values(PLACES)) p.group.visible = shot.place === p;
    const inPlace = Boolean(shot.place);
    floor.position.y = inPlace ? -3.4 : 0;
    if (REAL) {
      // the kitchen has its own floor, at its real depth below the worktop; behind a table is a photograph of its room
      floor.visible = !shot.place?.kitchen && !shot.place?.bench;
      for (const x of shots) if (x.pads) for (const c of x.pads) c.pad.visible = false;
    }
    // The realistic look has no glow cards, coloured bars or dust: real light only (Studio-Core REALISM.md).
    pool.visible = !REAL && !inPlace;
    wall.visible = !REAL && !inPlace;
    bars.visible = !REAL && !inPlace && (!shot.subject || shot.s.type === 'particles');
    dust.visible = !REAL;
    hemi.intensity = REAL ? (inPlace ? 0.5 : 0.35) : inPlace ? 0.55 : 0.32;
    if (REAL) {
      // on a table: the cards light the thing and nearly nothing else does; in any other place, the studio's light
      const bench = shot.place?.bench;
      scene.environment = bench ? shot.place.env : ENV.tex;
      scene.environmentIntensity = bench ? 0.62 : ENV.power;
      sky.visible = !shot.place?.far; // the room's own photograph is what is behind a table
      scene.environmentRotation.y = bench ? 0 : ENV.turn;
      const kitchen = shot.place?.kitchen;
      renderer.toneMapping = bench || kitchen ? THREE.CustomToneMapping : THREE.NeutralToneMapping;
      // a dark room is dark by its light, never black: the cool of the night fills it, the lamps in it are warm
      hemi.intensity = bench ? 0.06 : kitchen ? 1.15 : hemi.intensity;
      hemi.color.copy(kitchen ? NIGHT : HEMI);
      key.intensity = bench ? 2.1 : 2.4;
      rim.intensity = bench ? 1.3 : kitchen ? 0.9 : 1.7;
      dome.intensity = bench ? 0.35 : 1.5;
      KEY_FRONT.copy(bench ? KEY_CARD : KEY_STUDIO);
    }
    shot.update(lt, t, shot.s.dur);
    if (REAL && shot.pads) for (const c of shot.pads) c.pad.visible = shownIn(c.src, shot.group);
    moveDust(t);
    const c = shot.rigged ? shot.rigged.cam(lt) : shot.cam(lt);
    base.set(...c.pos);
    look.set(...c.look);
    // in a room the camera never rises above a person's eye: a high camera pitched down made a tabletop miniature
    if (REAL && shot.place?.eyeY != null) base.copy(toEye(base, look, shot.place.eyeY));
    camera.position.copy(base);
    camera.lookAt(look);
    if (shot.place?.far) shot.place.far.position.copy(base);
    if (REAL && shot.place?.clear) shot.place.clear(base, shot.frame ? [look, shot.frame.centre] : [look]);
    if (REAL) {
      // the lamps stand with the camera: a thing seen from behind is lit from behind too, for the whole shot
      if (shot.back === undefined) shot.back = Boolean(shot.frame) && base.z < look.z - 0.2 * base.distanceTo(look);
      const f = shot.back ? -1 : 1;
      KEY_DIR.set(KEY_FRONT.x * f, KEY_FRONT.y, KEY_FRONT.z * f);
      rim.position.set(5 * f, 3.5, -7 * f);
    }
    const focus = shot.subject ? new THREE.Vector3(...(shot.focus || c.look)) : look;
    if (!REAL && k !== null && N > 1) {
      // A point on the lens. The focus point stays where it is, so only what is off its plane spreads.
      camera.updateMatrixWorld();
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      const dist = base.distanceTo(focus),
        rad = (shot.aperture || 0.012) * (inPlace ? 1.6 : 1) * 2 * tanV * dist * Math.sqrt((k + 0.5) / N),
        ang = k * GOLD;
      const shift = right
        .clone()
        .multiplyScalar(Math.cos(ang) * rad)
        .add(up.clone().multiplyScalar(Math.sin(ang) * rad));
      const aim = look.clone().add(shift.clone().multiplyScalar(1 - base.distanceTo(look) / dist));
      camera.position.add(shift);
      camera.lookAt(aim);
    }
    renderer.toneMappingExposure = (REAL ? 0.95 : 1.05) * clamp(Number(shot.s.bright) || 1, 0.4, 2.2);
    if (REAL) {
      // the key's shadow fitted to the subject (Studio-Core stage.js shadowBox): a tight box keeps its shadow crisp
      const c0 = shot.frame?.centre || look,
        r = shot.frame ? shot.frame.radius * 1.6 : 6,
        sc = key.shadow.camera;
      key.target.position.copy(c0);
      key.position.copy(c0).addScaledVector(KEY_DIR, r * 6);
      // the shadow's offsets fit the thing: at a watch's size the usual ones are half the watch
      const fine = Math.min(1, r / 2);
      key.shadow.normalBias = 0.02 * fine;
      dome.shadow.normalBias = 0.025 * fine;
      sc.left = -r;
      sc.right = r;
      sc.top = r;
      sc.bottom = -r;
      sc.near = 0.01;
      sc.far = r * 14;
      sc.updateProjectionMatrix();
    } else {
      key.target.position.copy(look);
      key.position.copy(look).add(V(-5, 8, 6));
    }
    camera.updateMatrixWorld();
  }

  const grain = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d'),
      im = x.createImageData(256, 256),
      r = rng(3);
    for (let i = 0; i < im.data.length; i += 4) {
      const v = 128 + (r() - 0.5) * 150;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
      im.data[i + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    return c;
  })();
  const soft = document.createElement('canvas');
  soft.width = Math.round(W / 6);
  soft.height = Math.round(H / 6);
  const sx = soft.getContext('2d');
  const v2 = new THREE.Vector3();

  // The realistic exposure (Studio-Core's lens loop): N samples spread over the open shutter, each a fraction of a
  // pixel apart and seen from a point of the lens, averaged in linear light; the subject always stays sharp.
  const plan = samplePlan(N, shutter, fps);
  const acc = REAL && N > 1 ? new Accumulator(renderer, W, H) : null;
  const mist = REAL ? new Mist(renderer, W, H, { amount: 0.2, threshold: 0.95, radius: 0.014, tint: '#ffffff' }) : null;
  function lens(shot, sp) {
    const e = camera.projectionMatrix.elements;
    const P00 = e[0],
      P11 = e[5];
    let d = 0,
      ap = 0;
    if (shot.frame && (shot.aperture || 0) > 0) {
      // in a room the lens opens up (sets.js): the thing stays sharp, the room behind it falls soft by its distance
      const ap0 = shot.place ? Math.max(shot.aperture, KITCHEN.aperture) : shot.aperture;
      // the subject's depth along the view, from what of it is shown now (not a sphere round it)
      let zN = Number.POSITIVE_INFINITY,
        zF = 0;
      const b = shot.nowBox;
      if (b && !b.isEmpty()) {
        camera.getWorldDirection(fwd);
        for (let k = 0; k < 8; k++) {
          corner.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z);
          const z = corner.sub(camera.position).dot(fwd);
          zN = Math.min(zN, z);
          zF = Math.max(zF, z);
        }
      } else {
        const R = shot.frame.radius || 1,
          dc = camera.position.distanceTo(shot.frame.centre);
        zN = dc - R;
        zF = dc + R;
      }
      const sf = subjectFocus(Math.max(0.05, zN), Math.max(0.1, zF), ap0, H, SUBJECT_SHARP * H);
      d = sf.d;
      ap = sf.aperture;
    }
    let ox = 0,
      oy = 0;
    if (ap > 0 && d > 0) {
      const rad = lensRadius(ap, d, P11);
      ox = sp.ax * rad;
      oy = sp.ay * rad;
      camera.updateMatrixWorld();
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      camera.position.addScaledVector(right, ox).addScaledVector(up, oy);
      camera.updateMatrixWorld();
    }
    const [s8, s9] = lensShear(P00, P11, ox, oy, Math.max(d, 1e-3), sp.jx, sp.jy, W, H);
    e[8] += s8;
    e[9] += s9;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  /** Move the two shadow lights to where sample k has them: the key over the face of a soft box, the dome light to its
   *  own point of the sky. The same for every frame, so nothing flickers. */
  function lightSample(shot, k, n) {
    const c0 = shot.frame?.centre || look,
      r = shot.frame ? shot.frame.radius * 1.6 : 6;
    const a = 2 * Math.PI * halton(k + 1, 3),
      u = halton(k + 1, 2);
    const side = V(0, 1, 0).cross(KEY_DIR).normalize(),
      rise = KEY_DIR.clone().cross(side);
    const wide = n > 1 ? 0.2 * Math.sqrt(u) : 0;
    key.position
      .copy(KEY_DIR)
      .addScaledVector(side, Math.cos(a) * wide)
      .addScaledVector(rise, Math.sin(a) * wide)
      .normalize()
      .multiplyScalar(r * 6)
      .add(c0);
    const up1 = n > 1 ? Math.sqrt(1 - 0.92 * ((k + 0.5) / n)) : 0.9, // even over the dome, weighted to the top
      b = k * GOLD + 0.7,
      flat = Math.sqrt(1 - up1 * up1);
    dome.target.position.copy(c0);
    dome.position
      .set(Math.cos(b) * flat, up1, Math.sin(b) * flat)
      .multiplyScalar(r * 6)
      .add(c0);
    const from = key.shadow.camera,
      sc = dome.shadow.camera;
    for (const e of ['left', 'right', 'top', 'bottom', 'near', 'far']) sc[e] = from[e];
    sc.updateProjectionMatrix();
  }
  const fwd = V(),
    corner = V();
  function realFrame(shot, t) {
    for (let k = 0; k < plan.length; k++) {
      pose(shot, t + plan[k].dt, null);
      if (k === 0 && shot.subject && shot.frame) shot.nowBox = visibleBox(shot.group, shot.nowBox);
      if (acc) lens(shot, plan[k]);
      lightSample(shot, k, plan.length);
      renderer.render(scene, camera);
      camera.updateProjectionMatrix();
      if (acc) acc.add(1 / plan.length, k === 0);
    }
    if (acc) acc.resolve();
    if (mist) mist.apply();
  }
  // A light vignette and a fine grain: the last touch of a lens and a sensor.
  function finish(g, t, vig, gr) {
    const vg = g.createRadialGradient(W / 2, cy, Math.min(W, H) * 0.34, W / 2, H / 2, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${vig})`);
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'overlay';
    g.globalAlpha = gr;
    const f = Math.round(t * fps),
      ox = (f * 73) % 256,
      oy = (f * 151) % 256;
    for (let y = -oy; y < H; y += 256) for (let x = -ox; x < W; x += 256) g.drawImage(grain, x, y);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  return {
    subject: (type) => SUBJECTS.has(type),
    /** Draw second t onto the 2D context: the averaged exposure, then the lens finish. */
    render(t, g) {
      const shot = at(t);
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (REAL) {
        realFrame(shot, t);
        g.drawImage(canvas, 0, 0);
        finish(g, t, shot.place?.bench || shot.place?.kitchen ? 0.4 : 0.25, 0.03);
        g.restore();
        pose(shot, t, null);
        return shot;
      }
      for (let k = 0; k < N; k++) {
        pose(shot, t + ((k + 0.5) / N - 0.5) * (shutter / fps), k);
        renderer.render(scene, camera);
        g.globalAlpha = 1 / (k + 1);
        g.drawImage(canvas, 0, 0);
      }
      g.globalAlpha = 1;
      // Bright things bleed a little into the air around them.
      sx.filter = `blur(${Math.max(2, Math.round(W / 220))}px)`;
      sx.drawImage(g.canvas, 0, 0, soft.width, soft.height);
      g.globalCompositeOperation = 'screen';
      g.globalAlpha = 0.22;
      g.drawImage(soft, 0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      const vg = g.createRadialGradient(W / 2, cy, Math.min(W, H) * 0.34, W / 2, H / 2, Math.max(W, H) * 0.78);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.5)');
      g.fillStyle = vg;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'overlay';
      g.globalAlpha = 0.085;
      const f = Math.round(t * fps),
        ox = (f * 73) % 256,
        oy = (f * 151) % 256;
      for (let y = -oy; y < H; y += 256) for (let x = -ox; x < W; x += 256) g.drawImage(grain, x, y);
      g.restore();
      // Leave the camera where the frame's own time puts it, so labels can be pinned to things.
      pose(shot, t, null);
      return shot;
    },
    /** Where a point in the world lands in the frame, in pixels. */
    project(p) {
      v2.set(...p).project(camera);
      return [(v2.x * 0.5 + 0.5) * W, (-v2.y * 0.5 + 0.5) * H, v2.z < 1];
    },
    anchors: (shot) => (shot.anchors ? shot.anchors() : []),
    labels: (shot) => (shot.labels ? shot.labels() : []),
  };
}

build()
  .then((st) => window.__setStage(st))
  .catch((err) => {
    console.warn('3D stage unavailable, drawing flat:', err.message);
    window.__setStage(null);
  });
