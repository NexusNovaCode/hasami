// A story filmed for real: the narration acted out by people in 3D places, by Blender (film/, MIT, see film/LICENSE).
// The model writes a plan as data; film/direct.py turns it into a film and calls nothing outside its own lists. It is on
// once the person ran "hasami film setup": then the people, movements, models and surfaces a story needs are fetched from
// Microsoft Rocketbox (MIT) and Poly Haven (CC0) when it first needs them. Without it a story uses the built-in 3D room.
import fs from 'node:fs';
import path from 'node:path';
import { oneAtATime } from './busy.js';
import { getConfig } from './config.js';
import { ffmpeg, probe, requireFfmpeg } from './ffmpeg.js';
import { cleanSounds } from './foley.js';
import { ensureDir, exists, home, IS_WIN, inside, ROOT, readJson, run, which, writeJson } from './util.js';

const KIT = path.join(ROOT, 'film');
const FPS = 30;
const FAST = 720; // the short side of a frame filmed at 'fast' (film/render.py)

/** Blender on this computer, or null: the one in the settings, the one on the PATH, or the newest installed one. */
export function findBlender() {
  const set = getConfig().film?.blender || process.env.HASAMI_BLENDER;
  if (set) return exists(set) ? set : null;
  const onPath = which('blender');
  if (onPath) return onPath;
  const mac = '/Applications/Blender.app/Contents/MacOS/Blender';
  if (exists(mac)) return mac;
  if (!IS_WIN) return null;
  const found = [];
  for (const base of [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Blender Foundation'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Blender'),
  ])
    if (exists(base))
      for (const d of fs.readdirSync(base)) {
        const exe = path.join(base, d, 'blender.exe');
        if (exists(exe)) found.push({ exe, v: Number.parseFloat(d.replace(/^\D+/, '')) || 0 });
      }
  return found.sort((a, b) => b.v - a.v)[0]?.exe || null;
}

export const filmLibrary = () => getConfig().film?.library || path.join(home(), 'film-library');

export function filmStatus() {
  const blender = findBlender();
  const c = getConfig().film || {};
  return {
    blender,
    on: Boolean(c.on),
    fetch: c.fetch !== false,
    ready: Boolean(blender && c.on),
    library: filmLibrary(),
  };
}

/** The size of a model on this computer, in metres: [wide, deep, high]. */
function gltfSize(file) {
  const g = readJson(file, null);
  if (!g?.meshes) return null;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const m of g.meshes)
    for (const p of m.primitives) {
      const a = g.accessors[p.attributes.POSITION];
      if (!a?.min) continue;
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], a.min[i]);
        hi[i] = Math.max(hi[i], a.max[i]);
      }
    }
  const [x, y, z] = hi.map((v, i) => v - lo[i]);
  return x > 0 ? [x, z, y] : null;
}

async function polyhaven(type) {
  const file = path.join(filmLibrary(), `list ${type}.json`);
  if (exists(file) && Date.now() - fs.statSync(file).mtimeMs < 14 * 864e5) return readJson(file, {});
  try {
    const res = await fetch(`https://api.polyhaven.com/assets?type=${type}`, {
      headers: { 'User-Agent': 'hasami' },
      signal: AbortSignal.timeout(20000),
    });
    const all = await res.json();
    writeJson(file, all);
    return all;
  } catch {
    return readJson(file, {});
  }
}

/** The names a plan may use, as text for the model: people, movements, models, surfaces and skies. */
export async function libraryText() {
  const { fetch: may } = filmStatus();
  const dir = ensureDir(filmLibrary());
  const here = fs.readdirSync(dir);
  const has = (n) => here.includes(n);
  const book = readJson(path.join(KIT, 'rocketbox.json'));
  const people = Object.entries(book.people).filter(([n]) => may || has(`${n}.glb`));
  const moves = Object.keys(book.movements).filter((n) => may || has(`${n}.fbx`));
  const size = (d) => (d ? ` ${d.map((v) => v.toFixed(2)).join('x')}` : '');
  const models = may
    ? Object.entries(await polyhaven('models')).map(([n, d]) => n + size(d.dimensions?.map((v) => v / 1000)))
    : here
        .filter((n) => exists(path.join(dir, n, `${n}.gltf`)))
        .map((n) => n + size(gltfSize(path.join(dir, n, `${n}.gltf`))));
  const sub = (n) => (exists(path.join(dir, n)) ? fs.readdirSync(path.join(dir, n)) : []);
  const surfaces = may ? Object.keys(await polyhaven('textures')) : sub('surfaces');
  const skies = may ? Object.keys(await polyhaven('hdris')) : sub('skies').map((n) => n.replace(/\.\w+$/, ''));
  return `# The names you may use
Only these, spelled exactly like this. Build anything else from the calls and shapes above.

## People (actor)
${people.map(([n, p]) => `- ${n}: ${p[2]}`).join('\n')}

## Movements (play), with their length in seconds
${moves.map((n) => `${n} ${Math.round(book.takes[n]?.[0] || 0)}`).join(', ')}

## Models (model), with width x depth x height in metres
${models.join(', ')}

## Surfaces (surface)
${surfaces.join(', ')}

## Skies (skyphoto)
${skies.join(', ') || 'none: use sky()'}`;
}

/** The film's folder in a project, with the voice's timing and the project's pictures in it. */
export function prepareFilm(projectDir, plan, { words, duration, media }) {
  const dir = ensureDir(path.join(projectDir, 'film'));
  ensureDir(path.join(dir, 'voice'));
  writeJson(path.join(dir, 'voice', 'words.json'), {
    words: words.map((w) => ({
      word: String(w.w ?? w.text ?? w.word).trim(),
      start: w.s ?? w.start,
      end: w.e ?? w.end,
    })),
    frames: Math.round(duration * FPS),
    seconds: duration,
  });
  writeJson(path.join(dir, 'film.json'), { title: '', quality: 'fast' });
  const files = {}; // by file name, and by the plain name the director may use
  for (const [n, m] of Object.entries(media || {}))
    if (m.kind === 'image' || (m.kind === 'video' && !/^\.|^scenes-\d+\.mp4$/.test(n))) {
      const p = path.join(projectDir, 'media', n);
      if (inside(path.join(projectDir, 'media'), p)) files[n] = files[n.replace(/\.\w+$/, '')] = p;
    }
  writeJson(path.join(dir, 'media.json'), files);
  const text = JSON.stringify(plan);
  fs.writeFileSync(path.join(dir, 'plan.json'), text);
  // the kit runs a scene file and draws again when it changed, so the plan's length and sum are written into it
  let sum = 7;
  for (let i = 0; i < text.length; i++) sum = (Math.imul(sum, 31) + text.charCodeAt(i)) >>> 0;
  fs.writeFileSync(path.join(dir, 'scene.py'), `import direct\nPLAN = '${text.length}-${sum}'\ndirect.film(ROOT)\n`);
  return dir;
}

async function blender(dir, command, args, { format, signal, onLine, timeout = 6 * 3600 * 1000, onWait } = {}) {
  const st = filmStatus();
  let rest = '';
  const hear = (chunk) => {
    const lines = (rest + chunk).split(/\r?\n/);
    rest = lines.pop();
    for (const l of lines) onLine?.(l);
  };
  return oneAtATime(
    () =>
      run(
        st.blender,
        [
          '-b',
          '-q',
          '--factory-startup',
          '--python-exit-code',
          '1',
          '-P',
          path.join(KIT, 'film.py'),
          '--',
          command,
          dir,
          ...args,
        ],
        {
          signal,
          timeout,
          onStdout: hear,
          env: {
            ...process.env,
            STORY_LIBRARY: ensureDir(st.library),
            FILM_FETCH: st.fetch ? '1' : '0',
            FILM_SIZE: `${format.width}x${format.height}`,
            PYTHONIOENCODING: 'utf-8',
          },
        }
      ),
    { signal, onWait }
  );
}

/** Build the plan and take quick pictures of every shot: { error, fix, look, pictures, minutes }. */
export async function lookFilm(dir, opts) {
  const res = await blender(dir, 'look', opts.full ? ['--full'] : [], opts);
  if (opts.signal?.aborted) throw new Error('Stopped.');
  const lines = res.out.split(/\r?\n/);
  const pick = (tag) => lines.filter((l) => l.startsWith(tag)).map((l) => l.slice(tag.length).trim());
  const stop = pick('STOPPED:')[0];
  const pictures = pick('PICTURE').map((l) => l.replace(/ \([^)]*\)$/, '').trim());
  // which plan the small pictures in work/look are of: compareFilms needs them later
  if (!stop && pictures.length && !opts.full)
    fs.copyFileSync(path.join(dir, 'plan.json'), path.join(dir, 'work', 'look', 'plan.json'));
  return {
    error:
      stop ||
      (res.code !== 0 && !pictures.length ? (res.err || res.out).trim().split('\n').slice(-6).join('\n') : null),
    fix: pick('FIX'),
    look: pick('LOOK'),
    shots: pick('SHOT'),
    pictures: pictures.filter(exists),
    minutes: Number(res.out.match(/about (\d+) to/)?.[1]) || null,
  };
}

const LOOKS = (dir) => path.join(dir, 'work', 'look');
const looksOf = (folder, plan) =>
  readJson(path.join(folder, 'plan.json'), null) &&
  fs.readFileSync(path.join(folder, 'plan.json'), 'utf8') === JSON.stringify(plan);

/**
 * Before a film is changed: keep the small pictures of how it is now. They are taken again when they are not there,
 * which costs a minute and saves filming every shot anew.
 */
export async function keepLooks(projectDir, plan, { words, duration, media, format, signal, onWait } = {}) {
  const dir = path.join(projectDir, 'film');
  const to = `${LOOKS(dir)}-before`;
  fs.rmSync(to, { recursive: true, force: true });
  if (!looksOf(LOOKS(dir), plan) && words)
    await lookFilm(prepareFilm(projectDir, plan, { words, duration, media }), { format, signal, onWait });
  if (looksOf(LOOKS(dir), plan)) fs.cpSync(LOOKS(dir), to, { recursive: true });
}

/** How different two small pictures are where they differ most, 0 to 1. */
async function difference(a, b) {
  const { ffmpeg: bin } = requireFfmpeg();
  const raw = async (file) => {
    const tmp = `${file}.raw`;
    await run(bin, [
      '-v',
      'error',
      '-y',
      '-i',
      file,
      '-vf',
      'scale=36:36:flags=area,format=rgb24',
      '-f',
      'rawvideo',
      tmp,
    ]);
    const data = fs.readFileSync(tmp);
    fs.rmSync(tmp, { force: true });
    return data;
  };
  const [x, y] = await Promise.all([raw(a), raw(b)]);
  if (x.length !== y.length) return 1;
  let most = 0;
  for (let i = 0; i < x.length; i++) most = Math.max(most, Math.abs(x[i] - y[i]));
  return most / 255;
}

const SAME = 0.05; // two pictures of an unchanged shot differ by less than this
/**
 * The shots of a changed film that look the way they did, so they need not be filmed again: [{ name, start, stop }].
 * Empty when that cannot be known.
 */
export async function unchangedShots(projectDir, was, now) {
  const dir = path.join(projectDir, 'film');
  const after = LOOKS(dir);
  const before = `${after}-before`;
  if (!exists(before) || !exists(after) || !looksOf(before, was) || !looksOf(after, now)) return [];
  const shots = {};
  for (const n of fs.readdirSync(after)) {
    const [, name, frame] = n.match(/^(.+) (\d{4})\.png$/) || [];
    if (name) (shots[name] ||= []).push({ n, frame: Number(frame) });
  }
  const same = await Promise.all(
    Object.entries(shots).map(async ([name, list]) => {
      if (list.length < 2 || !list.every((x) => exists(path.join(before, x.n)))) return null;
      const apart = await Promise.all(list.map((x) => difference(path.join(before, x.n), path.join(after, x.n))));
      const at = list.map((x) => x.frame);
      return Math.max(...apart) < SAME ? { name, start: Math.min(...at), stop: Math.max(...at) } : null;
    })
  );
  return same.filter(Boolean);
}

/** Film it. The frames become one silent clip; an interrupted render carries on where it stopped. */
export async function renderFilm(
  dir,
  out,
  { quality = 'fast', format, duration, signal, onProgress, onWait, keep = [], from = null }
) {
  const frames = Math.round(duration * FPS);
  const folder = path.join(dir, 'frames');
  // shots that did not change are taken from the clip that has them, and only the others are filmed
  let only = [];
  const was = keep.length && from && exists(from) ? await probe(from) : null;
  // a clip that was drawn again for the final is larger than the frames filmed now, and the two cannot be mixed
  const alike = was && quality === 'fast' && Math.min(was.width, was.height) === FAST;
  if (alike && format.fps === FPS) {
    const all = [
      ...new Set(
        fs
          .readdirSync(LOOKS(dir))
          .map((n) => n.match(/^(.+) \d{4}\.png$/)?.[1])
          .filter(Boolean)
      ),
    ];
    only = all.filter((n) => !keep.some((k) => k.name === n));
    fs.rmSync(folder, { recursive: true, force: true });
    ensureDir(folder);
    await ffmpeg(['-i', from, '-start_number', '1', '-vf', 'format=rgb24', path.join(folder, '%04d.png')], { signal });
    for (const n of fs.readdirSync(folder)) {
      const f = Number.parseInt(n, 10);
      if (!keep.some((k) => f >= k.start && f <= k.stop)) fs.rmSync(path.join(folder, n));
    }
  }
  const count = () => (exists(folder) ? fs.readdirSync(folder).filter((n) => /^\d{4}\.png$/.test(n)).length : 0);
  const timer = setInterval(() => onProgress?.(Math.min(0.99, count() / frames)), 3000);
  let res;
  try {
    // what a look still calls a fault was shown to the director and kept: the film is made all the same
    res = await blender(
      dir,
      'render',
      ['--quality', quality, '--anyway', ...(only.length ? ['--shots', only.join(',')] : [])],
      { format, signal, onWait }
    );
  } finally {
    clearInterval(timer);
  }
  if (signal?.aborted) throw new Error('Stopped.');
  const missing = Array.from({ length: frames }, (_, i) => i + 1).filter(
    (n) => !exists(path.join(folder, `${String(n).padStart(4, '0')}.png`))
  );
  if (missing.length) {
    const why =
      res.out.split(/\r?\n/).find((l) => l.startsWith('STOPPED:')) || (res.err || '').trim().split('\n').pop();
    throw new Error(`The film stopped with ${missing.length} of ${frames} pictures left. ${why || ''}`.trim());
  }
  const size = quality === 'fast' ? '' : `scale=${format.width}:${format.height}:flags=lanczos,`;
  const tmp = `${out}.part.mp4`;
  await ffmpeg(
    ['-framerate', String(FPS), '-i', path.join(folder, '%04d.png'), '-frames:v', String(frames), '-vf']
      .concat(`${size}fps=${format.fps},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`)
      .concat([
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '13',
        '-colorspace',
        'bt709',
        '-color_range',
        'tv',
        tmp,
      ]),
    { signal }
  );
  fs.renameSync(tmp, out);
  fs.rmSync(folder, { recursive: true, force: true }); // gigabytes, and the clip holds them all
  onProgress?.(1);
}

const plain = (t) =>
  String(t)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** The second a cue of a plan falls on, or null: "start", words the narrator says, { when } or { sec }. */
export function cueTime(on, words) {
  if (on === undefined || on === null || on === 'start') return 0;
  if (typeof on === 'object' && Number.isFinite(Number(on.sec))) return Number(on.sec);
  const say = typeof on === 'string' ? on : on?.when;
  const want = String(say || '')
    .split(/\s+/)
    .map(plain)
    .filter(Boolean);
  if (!want.length) return null;
  const said = words.map((w) => plain(w.w ?? w.text ?? w.word));
  let nth = Math.max(1, Number(on.nth) || 1);
  for (let i = 0; i + want.length <= said.length; i++)
    if (want.every((x, j) => said[i + j] === x) && --nth === 0) {
      const w = on.end ? words[i + want.length - 1] : words[i];
      return Math.max(0, (on.end ? (w.e ?? w.end) : (w.s ?? w.start)) + (Number(on.plus) || 0));
    }
  return null;
}

/** The film as scenes for the rest of Hasami (the timeline, the sounds, the look at every cut): one for each shot. */
export function filmScenes(plan, words, duration) {
  const shots = [];
  const sounds = [];
  for (const p of plan.places || []) {
    for (const s of p.shots || []) {
      const at = cueTime(s.on, words);
      if (at !== null && at < duration)
        shots.push({
          type: 'film',
          at: Math.round(at * 1000) / 1000,
          name: String(s.name || 'shot'),
          place: String(p.place),
          air: p.air,
        });
    }
    for (const s of p.sounds || []) {
      const at = cueTime(s.on, words);
      if (at !== null) sounds.push({ ...s, at });
    }
  }
  shots.sort((a, b) => a.at - b.at);
  if (shots.length) shots[0].at = 0;
  for (const s of cleanSounds(sounds, duration, 8)) {
    const home = [...shots].reverse().find((x) => x.at <= s.at + 0.02);
    if (home) (home.sounds ||= []).push(s);
  }
  // the air of a place lasts for as long as we stay in it
  shots.forEach((s, i) => {
    if (!s.air || shots[i - 1]?.place === s.place) return;
    const next = shots.slice(i + 1).find((x) => x.place !== s.place);
    s.airs = { at: s.at, seconds: Math.round(((next?.at ?? duration) - s.at) * 100) / 100, find: String(s.air) };
  });
  return shots;
}

/** What a plan must have before Blender is started for it. Returns the problems, in words the model can act on. */
export function checkFilm(plan, words, duration) {
  const bad = [];
  if (!Array.isArray(plan?.places) || !plan.places.length) return ['There is no "places" list.'];
  const at = [];
  for (const p of plan.places) {
    if (!p?.place) bad.push('A place has no "place" name.');
    for (const s of p.shots || []) {
      const t = cueTime(s.on, words);
      if (t === null) bad.push(`Shot "${s.name}": the narrator never says ${JSON.stringify(s.on)}.`);
      else at.push({ t, name: s.name });
      if (!s.aim && !(Array.isArray(s.at) && s.look)) bad.push(`Shot "${s.name}" needs "at" and "look", or "aim".`);
    }
  }
  if (!at.length) bad.push('There are no shots.');
  at.sort((a, b) => a.t - b.t);
  if (at.length && at[0].t > 0.05) bad.push(`The first shot starts at ${at[0].t.toFixed(1)} s. Give it "on": "start".`);
  at.forEach((s, i) => {
    const len = (at[i + 1]?.t ?? duration) - s.t;
    if (len < 1.4) bad.push(`Shot "${s.name}" lasts ${len.toFixed(1)} s. Give it 2 seconds or drop it.`);
    if (len > 9) bad.push(`Shot "${s.name}" lasts ${len.toFixed(1)} s. Cut to something new inside it.`);
  });
  const walk = (v) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    if (typeof v.when === 'string' && cueTime(v, words) === null)
      bad.push(`The narrator never says "${v.when}"${v.nth > 1 ? ` ${v.nth} times` : ''}.`);
    Object.values(v).forEach(walk);
  };
  for (const p of plan.places) walk(p.make);
  return [...new Set(bad)].slice(0, 20);
}

export const FILM_CREDITS =
  'People: Microsoft Rocketbox (MIT). Models and surfaces: Poly Haven (CC0). Film kit: 3d-documentary by It’s Renzo (MIT).';
