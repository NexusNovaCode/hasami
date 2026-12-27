// Scenes: the picture track of a video made from words. Drawn by the built-in scene kit, or by any page you bring.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { recordPage } from './browser.js';
import { oneAtATime } from './busy.js';
import { checkShots, direct } from './direct.js';
import { cleanSounds } from './foley.js';
import { listModels } from './models.js';
import { clamp, ensureDir, exists, ROOT, round } from './util.js';

export const SCENE_TYPES = [
  'title',
  'statement',
  'quote',
  'bullets',
  'number',
  'bars',
  'line',
  'flow',
  'compare',
  'network',
  'particles',
  'globe',
  'code',
  'image',
  'object',
];
const RUNTIME = path.join(ROOT, 'scenes', 'runtime.html');
export const OBJECT_KINDS = ['build', 'cell', 'chip', 'phone', 'server', 'stack', 'coin', 'orb'];
export const PART_SHAPES = [
  'box',
  'rbox',
  'cyl',
  'sphere',
  'cone',
  'torus',
  'disc',
  'shell',
  'tube',
  'lathe',
  'plate',
  'coil',
  'gear',
  'screw',
  'print',
  'model',
];
export const PART_MATS = [
  'satin',
  'metal',
  'clay',
  'glass',
  'dark',
  'glow',
  'screen',
  'steel',
  'chrome',
  'copper',
  'brass',
  'rubber',
  'plastic',
  'enamel',
  'board',
  'wood',
  'cast',
];
export const PLACES = [
  'studio',
  'counter',
  'kitchen',
  'desk',
  'workbench',
  'home',
  'bedroom',
  'bathroom',
  'garage',
  'lab',
];
export const METRE = 4.8; // the scene's units in one metre of a real place (K in scenes/stage3d.js)
const MAX_PARTS = 90;
const MAX_COPIES = 400; // pieces in one object once repeats are counted
const nums = (v, n, lo, hi, dflt) => {
  const a = Array.isArray(v) ? v : [v];
  const out = [];
  for (let i = 0; i < n; i++) {
    const x = Number(a[i]);
    out.push(Number.isFinite(x) ? clamp(x, lo, hi) : (dflt[i] ?? dflt[0]));
  }
  return out;
};
const time = (v, duration) => {
  const x = Number(v);
  return v === null || v === undefined || v === '' || !Number.isFinite(x) ? undefined : clamp(x, 0, duration);
};

/** A built object, checked: known shapes and materials, sizes and places in a sane range, times inside the video. */
export function cleanParts(parts, duration, findings = [], { metres = false, models = null } = {}) {
  const u = metres ? METRE : 1; // written in metres, kept in the scene's own units
  const FAR = 12;
  const len = (v, n, dflt) =>
    nums(
      [].concat(v ?? []).map((x) => Number(x) * u),
      n,
      -FAR,
      FAR,
      dflt
    );
  const DEFAULT_SIZE = { coil: [0.3, 0.6, 0.03], gear: [0.3, 0.06, 1], screw: [0.04, 1, 1], print: [0.6, 0.15, 1] };
  const out = [];
  const ids = new Set();
  let pieces = 0;
  for (const raw of (Array.isArray(parts) ? parts : []).slice(0, MAX_PARTS)) {
    if (!raw || typeof raw !== 'object') continue;
    const p = { ...raw };
    if (!PART_SHAPES.includes(p.shape)) {
      if (p.shape !== undefined)
        findings.push({
          level: 'warn',
          code: 'part_shape',
          message: `Part shape "${p.shape}" is not in the kit; drawn as a box.`,
        });
      p.shape = 'box';
    }
    p.id = String(p.id || `part${out.length + 1}`).slice(0, 40);
    if (ids.has(p.id)) p.id = `${p.id}-${out.length + 1}`;
    ids.add(p.id);
    p.size = [].concat(p.size ?? []).map((x) => Number(x) * u);
    p.size =
      p.shape === 'tube'
        ? nums(p.size, 1, 0.002, 0.5, [0.04])
        : nums(p.size, 3, 0.002, FAR, DEFAULT_SIZE[p.shape] || [1, 1, 1]);
    p.at = len(p.at, 3, [0, 0, 0]);
    if (p.shape === 'model') {
      // a real 3D model from the library: named, never a path
      const lib = models || listModels();
      const m = lib.find((x) => x.name === String(p.model));
      const piece = p.piece === undefined ? null : String(p.piece);
      if (!m || (piece && !m.pieces[piece])) {
        findings.push({
          level: 'warn',
          code: 'model_missing',
          message: m
            ? `The model "${m.name}" has no piece "${piece}"; left out. It has: ${Object.keys(m.pieces).join(', ')}.`
            : `There is no 3D model called "${String(p.model).slice(0, 40)}" on this computer; left out.`,
        });
        continue;
      }
      p.model = m.name;
      if (piece) p.piece = piece;
      p.scale = clamp(Number(p.scale) || 1, 0.05, 40);
      delete p.repeat;
    }
    p.rot = nums(p.rot, 3, -360, 360, [0, 0, 0]);
    if (p.shape === 'tube')
      p.points = (Array.isArray(p.points) ? p.points : []).slice(0, 48).map((q) => len(q, 3, [0, 0, 0]));
    if (p.bend !== undefined) p.bend = Number(p.bend) > 0 ? clamp(Number(p.bend) * u, 0.002, 2) : undefined;
    // A turned shape: [radius, height] pairs from the bottom up. A cut plate: its outline as [x, y] pairs, with round holes.
    if (p.shape === 'lathe' || p.shape === 'plate') {
      p.points = (Array.isArray(p.points) ? p.points : []).slice(0, 48).map((q) => len(q, 2, [0, 0]));
      if (p.points.length < (p.shape === 'lathe' ? 2 : 3)) {
        findings.push({
          level: 'warn',
          code: 'part_points',
          message: `Part "${p.id}" needs more points; drawn as a box.`,
        });
        p.shape = 'box';
      }
      if (p.shape === 'plate') p.size = nums(p.size, 1, 0.002, 3, [0.04]);
      p.holes = (Array.isArray(p.holes) ? p.holes : []).slice(0, 40).map((q) => len(q, 3, [0, 0, 0.03]));
    }
    if (p.shape === 'coil') p.turns = clamp(Number(p.turns) || 8, 1, 60);
    if (p.shape === 'gear') p.teeth = clamp(Math.round(Number(p.teeth) || 24), 6, 120);
    if (p.shape === 'print') p.text = String(p.text || '').slice(0, 40);
    // Copies: a row (and rows of rows), or a ring round the part's own place.
    if (p.repeat && typeof p.repeat === 'object') {
      const left = Math.max(1, MAX_COPIES - pieces);
      const n = clamp(Math.round(Number(p.repeat.n) || 1), 1, Math.min(120, left));
      const n2 = clamp(Math.round(Number(p.repeat.n2) || 1), 1, Math.max(1, Math.floor(left / n)));
      const radius = Number(p.repeat.ring);
      p.repeat = {
        n,
        n2,
        step: len(p.repeat.step, 3, [0, 0, 0]),
        step2: len(p.repeat.step2, 3, [0, 0, 0]),
        ...(radius > 0 ? { ring: clamp(radius * u, 0.002, FAR) } : {}),
      };
      pieces += n * n2;
    } else {
      delete p.repeat;
      pieces += 1;
    }
    if (p.shape === 'tube' && p.points.length < 2) {
      p.shape = 'box';
      p.size = [0.1, 0.1, 0.1];
    }
    if (!PART_MATS.includes(p.mat)) p.mat = 'satin';
    if (p.color !== undefined && !/^#[0-9a-f]{6}$/i.test(String(p.color))) delete p.color;
    for (const k of ['show', 'hide', 'glow', 'label_at']) {
      const t = time(p[k], duration);
      if (t === undefined) delete p[k];
      else p[k] = round(t);
    }
    if (p.move) {
      const to = len(p.move.to ?? p.move, 3, p.at);
      const at = time(p.move.at, duration);
      p.move = { to, ...(at === undefined ? {} : { at: round(at) }) };
    }
    if (p.turn && typeof p.turn === 'object') {
      const at = time(p.turn.at, duration);
      p.turn = {
        to: nums(p.turn.to, 3, -360, 360, [0, 0, 0]),
        pivot: p.turn.pivot === undefined ? p.at : len(p.turn.pivot, 3, p.at),
        ...(at === undefined ? {} : { at: round(at) }),
      };
    } else delete p.turn;
    p.spin = Number.isFinite(Number(p.spin)) ? clamp(Number(p.spin), -720, 720) : 0;
    if (p.anchor !== undefined) p.anchor = len(p.anchor, 3, [0, 0, 0]);
    if (p.label !== undefined) p.label = String(p.label).slice(0, 40);
    if (p.sub !== undefined) p.sub = String(p.sub).slice(0, 48);
    out.push(p);
  }
  // A part fixed on another one goes where it goes. One level deep: a part cannot hang on a part that hangs on it.
  const byId = new Map(out.map((p) => [p.id, p]));
  for (const p of out) {
    const base = p.on === undefined ? null : byId.get(String(p.on));
    if (!base || base === p || (base.on !== undefined && byId.has(String(base.on)))) delete p.on;
    else {
      p.on = base.id;
      if (p.hide === undefined && base.hide !== undefined) p.hide = base.hide;
    }
  }
  return out;
}

/** Dots that travel along a path inside a built object: a current, a wave bouncing, heat leaving. */
export function cleanFlows(flows, duration, u = 1) {
  return (Array.isArray(flows) ? flows : [])
    .slice(0, 6)
    .filter((f) => f && Array.isArray(f.path) && f.path.length >= 2)
    .map((f) => ({
      path: f.path.slice(0, 16).map((q) =>
        nums(
          [].concat(q).map((x) => Number(x) * u),
          3,
          -12,
          12,
          [0, 0, 0]
        )
      ),
      ...(time(f.at, duration) === undefined ? {} : { at: round(time(f.at, duration)) }),
      color: /^#[0-9a-f]{6}$/i.test(String(f.color))
        ? f.color
        : f.color === 'hot' || f.color === 'cold'
          ? f.color
          : 'accent',
      dots: clamp(Math.round(Number(f.dots) || 14), 2, 60),
      speed: clamp((Number(f.speed) || 0.5 / u) * u, 0.05, 6),
      wave: f.wave === true,
    }));
}

/**
 * Clean a list of scenes: known types, in order, covering the whole duration with no gap and no overlap.
 * opts: the style's values (style.json). What a style may change here, all optional: scenes.camera (src/direct.js),
 * scenes.tags (false: no "Simplified model" / "Magnified" tags), scenes.max_words (words a scene may write, 28),
 * scenes.max_seconds (longest scene before a warning, 9), scenes.check { statement_share, things_share }.
 */
export function validateScenes(input, duration, media = {}, opts = {}) {
  const sc = opts.scenes || {};
  const maxWords = Number(sc.max_words) > 0 ? Number(sc.max_words) : 28;
  const maxSeconds = Number(sc.max_seconds) > 0 ? Number(sc.max_seconds) : 9;
  const findings = [];
  const scenes = [];
  const list = (Array.isArray(input) ? input : [])
    .filter((s) => s && typeof s === 'object')
    .sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
  for (const raw of list) {
    const s = { ...raw };
    if (!SCENE_TYPES.includes(s.type)) {
      findings.push({
        level: 'warn',
        code: 'unknown_scene',
        message: `Scene type "${s.type}" is not in the kit; drawn as a statement.`,
      });
      s.text = s.text || s.title || '';
      s.type = 'statement';
    }
    if (s.type === 'object') {
      if (!OBJECT_KINDS.includes(s.kind)) s.kind = Array.isArray(s.parts) && s.parts.length ? 'build' : 'chip';
      if (s.kind === 'build') {
        s.parts = cleanParts(s.parts, duration, findings, { metres: s.units === 'm' });
        if (!s.parts.length) {
          s.kind = 'orb';
          findings.push({
            level: 'warn',
            code: 'build_empty',
            message: `The built object at ${s.at}s has no parts; drawn as an orb.`,
          });
        }
        s.flows = cleanFlows(s.flows, duration, s.units === 'm' ? METRE : 1);
        delete s.units; // everything is in the scene's own units from here on
      }
      if (s.kind === 'cell') {
        s.count = clamp(Math.round(Number(s.count) || 160), 20, 400);
        if (!['jostle', 'spin', 'boil'].includes(s.mode)) s.mode = 'jostle';
        const h = time(s.heat, duration);
        if (h === undefined) delete s.heat;
        else s.heat = round(h);
      }
      if (!PLACES.includes(s.place)) delete s.place;
      // A model or a magnified view says so on screen: honest scale (off with "tag": false).
      if (s.tag === undefined && sc.tags !== false && s.kind === 'build') s.tag = 'Simplified model';
      if (s.tag === undefined && sc.tags !== false && s.kind === 'cell') s.tag = 'Magnified';
      if (s.tag !== false && s.tag !== undefined) s.tag = String(s.tag).slice(0, 32);
    }
    if (s.sounds !== undefined) {
      s.sounds = cleanSounds(s.sounds, duration);
      if (!s.sounds.length) delete s.sounds;
    }
    if (s.type === 'image') {
      const m = media[s.src];
      if (m?.kind !== 'image') {
        findings.push({
          level: 'warn',
          code: 'scene_image',
          message: `Scene picture "${s.src}" is not in the project's media; drawn as text.`,
        });
        s.type = 'statement';
        s.text = s.label || s.text || '';
      }
    }
    s.at = clamp(Number(s.at) || 0, 0, Math.max(0, duration - 0.5));
    scenes.push(s);
  }
  if (!scenes.length) scenes.push({ type: 'particles', at: 0 });
  scenes[0].at = 0;
  scenes.forEach((s, i) => {
    const end = i + 1 < scenes.length ? scenes[i + 1].at : duration;
    s.dur = round(Math.max(0.5, end - s.at));
    s.at = round(s.at);
  });
  const text = (s) =>
    [
      s.text,
      s.title,
      s.sub,
      s.caption,
      s.label,
      ...(s.items || []).map((i) => (typeof i === 'string' ? i : i.label)),
      ...(s.steps || []),
    ]
      .filter(Boolean)
      .join(' ');
  for (const s of scenes) {
    const n = text(s).split(/\s+/).filter(Boolean).length;
    if (n > maxWords)
      findings.push({
        level: 'warn',
        code: 'too_much_text',
        message: `The ${s.type} scene at ${s.at}s writes ${n} words. Show it, do not write it.`,
      });
    if (s.dur > maxSeconds)
      findings.push({
        level: 'warn',
        code: 'scene_too_long',
        message: `The ${s.type} scene at ${s.at}s holds for ${s.dur}s. Split it or add a second picture.`,
      });
  }
  // The camera: each real thing gets a framing and one motivated move from its beat (src/direct.js).
  const shots = direct(scenes, sc.camera);
  findings.push(...checkShots(shots, { ...(sc.check || {}), min_turn: sc.camera?.min_turn }));
  return { scenes: shots, findings };
}

/**
 * Where a scene may put its subject and words: clear of the captions, and on a tall frame clear of the platforms'
 * own buttons and description at the bottom. Captions placed high (y under 0.5) take the top band instead.
 */
export function safeArea(format, captions = {}) {
  const tall = format.height > format.width;
  const on = captions?.enabled !== false;
  const y = Number(captions?.y ?? 0.78);
  if (tall && on && y < 0.5) return { top: clamp(y + 0.07, 0.12, 0.4), bottom: 0.24, side: 0.08 };
  if (tall) return { top: 0.12, bottom: on ? 0.36 : 0.16, side: 0.08 };
  return { top: 0.1, bottom: on ? 0.2 : 0.1, side: 0.07 };
}

/** Draw the scenes to one video file. ctx: { projectDir, media, style, format, duration, out, draft } */
export async function renderScenes(scenes, ctx, opts = {}) {
  const scale = ctx.draft ? 0.5 : 1;
  const even = (n) => Math.round((n * scale) / 2) * 2;
  const st = ctx.style || {};
  const data = {
    width: even(ctx.format.width),
    height: even(ctx.format.height),
    duration: ctx.duration,
    fps: ctx.draft ? Math.min(24, ctx.format.fps) : ctx.format.fps,
    // How many times each frame is exposed: more is a smoother blur. A draft needs fewer.
    samples: ctx.samples ?? (ctx.draft ? 8 : 24),
    ...(ctx.shutter === undefined ? {} : { shutter: ctx.shutter }),
    models: Object.fromEntries(
      listModels()
        .filter((m) => scenes.some((s) => s.parts?.some((p) => p.model === m.name)))
        .map((m) => [m.name, pathToFileURL(m.file).href])
    ),
    flat: st.scenes?.flat === true,
    look: st.scenes?.look || {},
    theme: st.scenes?.theme || {},
    // Keep clear of the caption band when captions are on.
    safe: st.scenes?.safe || safeArea(ctx.format, st.captions),
    scenes: scenes.map((s) =>
      s.type === 'image' ? { ...s, url: pathToFileURL(path.resolve(ctx.projectDir, ctx.media[s.src].rel)).href } : s
    ),
  };
  const logo = st.brand?.logo && ctx.media[st.brand.logo];
  if (logo) data.logo = pathToFileURL(path.resolve(ctx.projectDir, logo.rel)).href;
  ensureDir(path.dirname(ctx.out));
  const how = {
    width: data.width,
    height: data.height,
    fps: ctx.draft ? Math.min(24, ctx.format.fps) : ctx.format.fps,
    duration: ctx.duration,
    out: ctx.out,
    data,
    onProgress: opts.onProgress,
    signal: opts.signal,
  };
  return oneAtATime(() => recordPage(RUNTIME, how), { signal: opts.signal, onWait: opts.onWait });
}

/** Record any page that defines window.__seek(seconds): a three.js scene, an SVG animation, anything a browser can draw. */
export async function renderPage(pageFile, { width, height, fps = 30, duration, out, onProgress, signal }) {
  if (!exists(pageFile)) throw new Error(`Page not found: ${pageFile}`);
  const how = { width, height, fps, duration, out, onProgress, signal };
  return oneAtATime(() => recordPage(path.resolve(pageFile), how), { signal });
}
