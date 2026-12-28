// The music under a video. In this order: the person's own file, a track made for this video by a music maker they set
// up, a public domain track found for this story, then one of the four that ship with Hasami. Never a track their recent
// videos used (knowledge/AUTHENTIC.md).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { listen, readMono, startFor } from './beat.js';
import { oneAtATime } from './busy.js';
import { getConfig } from './config.js';
import { probe } from './ffmpeg.js';
import { clamp, deadline, ensureDir, exists, home, ROOT, readJson, run, slug, writeJson } from './util.js';

const MUSIC = /^(music|bed|track|song)\b/i;

export function libraryTracks() {
  return readJson(path.join(ROOT, 'music', 'library.json'), { tracks: [] }).tracks || [];
}

/** A short stable number from text, so the same project always gets the same pick. */
function seedOf(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** The bed for a style: one whose moods match, not used by the last two videos, chosen the same way every time. */
export function pickBed(styleValues, recent = [], seed = '') {
  const want = styleValues?.music?.bed;
  if (!want || want === false) return null;
  const moods = Array.isArray(want.moods) ? want.moods : [];
  const all = libraryTracks().filter((t) => exists(path.join(ROOT, 'music', t.file)));
  const fits = all.filter((t) => !moods.length || t.moods.some((m) => moods.includes(m)));
  const used = new Set(
    recent
      .slice(0, 2)
      .map((r) => r.music)
      .filter(Boolean)
  );
  const fresh = fits.filter((t) => !used.has(t.file));
  // Rather a bed of a neighbouring mood than the same one twice in a row.
  const unused = all.filter((t) => !used.has(t.file));
  const pool = fresh.length ? fresh : unused.length ? unused : all;
  return pool.length ? pool[seedOf(seed) % pool.length] : null;
}

/**
 * Put a bed into the project as music-<name>.mp3 when it has no music of its own and the style asks for one.
 * Returns the media name, or null. The choice is recorded in project.json so the next videos can avoid it.
 */
export function addBed(projectDir, styleValues, recent = []) {
  const media = path.join(projectDir, 'media');
  if (exists(media) && fs.readdirSync(media).some((n) => MUSIC.test(n) && !n.startsWith('.'))) return null;
  const pick = pickBed(styleValues, recent, path.basename(projectDir));
  if (!pick) return null;
  fs.mkdirSync(media, { recursive: true });
  const name = `music-${pick.file}`;
  fs.copyFileSync(path.join(ROOT, 'music', pick.file), path.join(media, name));
  const file = path.join(projectDir, 'project.json');
  const meta = readJson(file, {});
  fs.writeFileSync(file, JSON.stringify({ ...meta, music_bed: pick.file }, null, 2));
  return name;
}

// ---------- found for this story ----------
const KEEP = 60; // tracks kept on this computer
const catalogue = () => readJson(path.join(ROOT, 'music', 'freepd.json'), { tracks: [] });
// the style's moods in the catalogue's own words
const SHELVES = {
  tense: ['scoring', 'horror'],
  mystery: ['scoring', 'horror'],
  story: ['scoring', 'epic'],
  calm: ['romantic', 'misc'],
  reflective: ['romantic', 'scoring'],
  warm: ['romantic', 'upbeat'],
  curious: ['scoring', 'comedy'],
  upbeat: ['upbeat', 'electronic'],
  hopeful: ['upbeat', 'romantic'],
  epic: ['epic', 'scoring'],
};
// words a person or a script uses for a feeling, and what such a track tends to be called or shelved under
const NEAR = {
  tense: 'suspense enemy danger night asking hidden find horror scoring',
  suspense: 'tense enemy danger night asking hidden find horror scoring',
  mystery: 'mysterious secret hidden asking lurking dark horror scoring',
  heist: 'heists assassin tactics find secret scoring',
  sad: 'lonely requiem winter waltz piano romantic',
  dramatic: 'drama conflict epic scoring',
  cinematic: 'blockbuster epic scoring drama',
  curious: 'magic slice mischief scoring comedy',
  funny: 'comedy silly mischief',
  hopeful: 'inspiration shining upbeat romantic',
  happy: 'upbeat sunshine funshine',
  piano: 'piano waltz romantic',
  space: 'space alien electronic',
  strings: 'drama scoring epic',
  dark: 'horror night hallway abyss',
};

/** Tracks found before and kept on this computer. */
export function foundTracks() {
  return readJson(path.join(home(), 'music', 'found.json'), { tracks: [] }).tracks.filter((t) =>
    exists(path.join(home(), 'music', t.file))
  );
}

const one = (w) => (w.length > 3 ? w.replace(/s$/, '') : w); // heist and heists are one word

/** The catalogue in the order it fits some words and a style's moods. No AI and no connection needed. */
export function shortlist({ search = [], moods = [], duration = 40, avoid = [] } = {}) {
  const words = [
    ...new Set(
      [search]
        .flat()
        .join(' ')
        .toLowerCase()
        .match(/[a-z]+/g) || []
    ),
  ];
  const near = new Set(words.flatMap((w) => (NEAR[w] || '').split(' ').filter(Boolean)));
  const shelves = moods.flatMap((m) => SHELVES[m] || []);
  return catalogue()
    .tracks.filter((t) => t.seconds >= duration && !avoid.includes(keptName(t)))
    .map((t) => {
      const name = `${t.title} ${t.mood}`.toLowerCase().match(/[a-z]+/g) || [];
      const score =
        name.reduce((n, w) => n + (words.some((x) => one(x) === one(w)) ? 3 : near.has(w) ? 1.2 : 0), 0) +
        (shelves.includes(t.mood) ? 2 - shelves.indexOf(t.mood) * 0.3 : 0);
      return { ...t, score };
    })
    .sort((a, b) => b.score - a.score);
}

const keptName = (t) => `${slug(t.title).slice(0, 40)}-${t.sha1.slice(0, 6)}.mp3`;

/** How well a track carries a video: it plays without holes, it has a pulse, and it is not one flat drone. */
export function judge(heard, duration) {
  const l = heard.level.filter(Number.isFinite);
  if (l.length < 20) return -10;
  const sorted = [...l].sort((a, b) => a - b),
    at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  const holes = l.filter((v) => v < at(0.8) - 25).length / l.length;
  const moves = at(0.9) - at(0.3);
  return (
    (heard.steady ? 2 : 0) +
    Math.min(2, moves / 3) -
    holes * 12 -
    (moves > 16 ? 2 : 0) -
    (heard.seconds < duration ? 1.5 : 0)
  );
}

/** Fetch one track of the catalogue, unless it is here already, and check that it is the file it should be. */
async function fetchTrack(t, signal) {
  const to = path.join(ensureDir(path.join(home(), 'music')), keptName(t));
  if (exists(to)) return to;
  const res = await fetch(catalogue().base + t.file.split('/').map(encodeURIComponent).join('/'), {
    signal: deadline(signal, 60000),
    headers: { 'User-Agent': 'hasami' },
  });
  if (!res.ok) throw new Error(`the library answered ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (crypto.createHash('sha1').update(data).digest('hex') !== t.sha1)
    throw new Error('the file is not the one listed');
  fs.writeFileSync(to, data);
  return to;
}

/**
 * Find a public domain track for a story: whoever read the script picks from the catalogue (`choose`), the likeliest few
 * are fetched and listened to, and the best one is kept. Returns { file, title, creator, licence, page, bpm } or null.
 */
export async function findMusic({ search, moods = [], duration = 40, avoid = [], choose, signal } = {}) {
  const list = shortlist({ search, moods, duration, avoid });
  if (!list.length) return null;
  const order = choose ? await choose(list) : null;
  const picks = (Array.isArray(order) && order.length ? [...new Set(order)].map((i) => list[i]) : list)
    .filter(Boolean)
    .slice(0, 3);
  const { page, licence } = catalogue();
  const heard = await Promise.all(
    picks.map(async (t, i) => {
      try {
        const l = listen(await readMono(await fetchTrack(t, signal), { signal }));
        const score = Math.round((judge(l, duration) - i * 0.8) * 100) / 100;
        return {
          file: keptName(t),
          title: t.title,
          creator: t.creator,
          licence,
          page,
          seconds: t.seconds,
          bpm: l.bpm,
          score,
        };
      } catch (err) {
        if (signal?.aborted) throw err;
        return null;
      }
    })
  );
  const good = heard.filter(Boolean).sort((a, b) => b.score - a.score);
  if (!good.length) return null;
  const dir = path.join(home(), 'music');
  const known = foundTracks().filter((k) => !good.some((g) => g.file === k.file));
  for (const t of known.slice(Math.max(0, KEEP - good.length))) fs.rmSync(path.join(dir, t.file), { force: true });
  writeJson(path.join(dir, 'found.json'), {
    note: 'Public domain music Hasami fetched for videos.',
    tracks: [...good, ...known].slice(0, KEEP),
  });
  return good[0];
}

// ---------- made for this video ----------
/** The person's music maker, or null. The command gets {list}: a JSON file of [{ out, prompt, seconds, bpm, seed }]. */
export function musicMaker() {
  const cmd = getConfig().music?.command;
  return typeof cmd === 'string' && cmd.includes('{list}') ? { command: cmd } : null;
}

async function makeMusic(projectDir, asked, duration, { signal, onWait } = {}) {
  const maker = musicMaker();
  if (!maker) return null;
  const list = path.join(projectDir, `.music-${process.pid}.json`);
  const name = 'music-made.wav';
  const out = path.join(projectDir, 'media', name);
  const prompt = `${String(asked?.feel || 'cinematic underscore for a narrated story').slice(0, 240)}, instrumental, no vocals`;
  writeJson(list, [
    { out, prompt, seconds: Math.ceil(duration + 2), bpm: clamp(Number(asked?.bpm) || 90, 50, 170), seed: 11 },
  ]);
  try {
    const [cmd, ...args] = maker.command
      .match(/"[^"]*"|\S+/g)
      .map((p) => p.replace(/^"|"$/g, '').replace('{list}', list));
    await oneAtATime(() => run(cmd, args, { signal, timeout: 15 * 60 * 1000 }), { signal, onWait });
    const info = exists(out) ? await probe(out) : null;
    if (info?.hasAudio && info.duration > duration * 0.6)
      return { src: name, title: 'Made for this video', licence: "from the person's own music maker" };
  } catch (err) {
    if (signal?.aborted) throw err;
  } finally {
    fs.rmSync(list, { force: true });
  }
  fs.rmSync(out, { force: true });
  return null;
}

/**
 * The music for a video, put into its project: { src, in, bpm, title, creator, licence, page } or null when the style wants none.
 * `asked` is what the script's writer wants ({ feel, search, bpm }); `moment` is the second a strong beat should land on.
 */
export async function musicFor(
  projectDir,
  { style, asked, duration, moment = null, recent = [], choose, signal, onWait, say } = {}
) {
  const media = ensureDir(path.join(projectDir, 'media'));
  const own = fs.readdirSync(media).find((n) => MUSIC.test(n) && !n.startsWith('.'));
  const wants = style?.music || {};
  if (wants.enabled === false) return null;
  const meta = readJson(path.join(projectDir, 'project.json'), {});
  let pick = null;
  if (own) pick = { ...(meta.music?.src === own ? meta.music : {}), src: own };
  if (!pick) pick = await makeMusic(projectDir, asked, duration, { signal, onWait });
  if (!pick && wants.find !== false && getConfig().music?.find !== false) {
    say?.('Looking for music that fits');
    const used = recent.map((r) => r.music).filter(Boolean);
    const t = await findMusic({
      search: asked?.search,
      moods: wants.bed?.moods,
      duration,
      avoid: used,
      choose,
      signal,
    }).catch((err) => {
      if (signal?.aborted) throw err;
      return null; // no connection: the shipped ones are here
    });
    if (t) {
      const src = `music-${t.file}`;
      fs.copyFileSync(path.join(home(), 'music', t.file), path.join(media, src));
      const { title, creator, licence, page } = t;
      pick = { src, bed: t.file, title, creator, licence, page };
    }
  }
  if (!pick) {
    const src = addBed(projectDir, style, recent);
    if (src) {
      const t = libraryTracks().find((x) => `music-${x.file}` === src) || {};
      pick = { src, bed: t.file, title: t.title, creator: t.creator, licence: t.licence, page: t.page };
    }
  }
  if (!pick) return null;
  try {
    const heard = listen(await readMono(path.join(media, pick.src), { signal }));
    pick = { ...pick, in: startFor(heard, duration, moment), bpm: heard.bpm };
  } catch (err) {
    if (signal?.aborted) throw err;
    pick = { ...pick, in: 0 };
  }
  const now = readJson(path.join(projectDir, 'project.json'), {});
  writeJson(path.join(projectDir, 'project.json'), {
    ...now,
    music: pick,
    ...(pick.bed ? { music_bed: pick.bed } : {}),
  });
  return pick;
}
