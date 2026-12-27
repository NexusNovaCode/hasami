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
const SEARCH = 'https://api.openverse.org/v1/audio/';
const KEEP = 60; // tracks kept on this computer
const WRONG =
  /\b(vocals?|voices?|speech|spoken|singing|sing|lyrics|rap|podcast|interview|sfx|sound.?effects?|field.?recording|jingle|ringtone|notification|cow|dogs?|birds?|crowd|metronome|test|glitch\w*|cursed|8.?bit|chip.?tune|hall|cathedral)\b/i;
const MUSICAL =
  /\b(music|soundtrack|cinematic|score|scoring|piano|guitar|strings?|orchestra\w*|synth\w*|background|bgm|instrumental|beat|theme|melody|film|drama\w*)\b/i;

const folder = () => ensureDir(path.join(home(), 'music'));

/** Tracks found before and kept on this computer. */
export function foundTracks() {
  return readJson(path.join(home(), 'music', 'found.json'), { tracks: [] }).tracks.filter((t) =>
    exists(path.join(home(), 'music', t.file))
  );
}

/** What to look for: a few plain words each. Only these words leave the computer. */
export function searchWords(asked = {}, moods = []) {
  const given = (Array.isArray(asked?.search) ? asked.search : [asked?.search])
    .filter((q) => typeof q === 'string')
    .map((q) =>
      q
        .toLowerCase()
        .replace(/[^a-z ]+/g, ' ')
        .trim()
        .split(/\s+/)
        .slice(0, 3)
        .join(' ')
    )
    .filter(Boolean);
  const plain = {
    tense: 'suspense music',
    mystery: 'mystery music',
    calm: 'sad piano',
    reflective: 'emotional piano',
    warm: 'warm music',
    curious: 'curious music',
    upbeat: 'upbeat music',
    hopeful: 'hopeful music',
    epic: 'epic music',
    story: 'cinematic music',
  };
  return [...new Set([...given.slice(0, 3), ...moods.map((m) => plain[m]).filter(Boolean)])].slice(0, 4);
}

/** Is this search result a usable bed? Public domain, long enough, and music rather than a noise or a voice. */
export function usable(r, seconds = 30) {
  const words = [r?.title, ...(r?.tags || []).map((t) => t.name)].join(' , ');
  return (
    ['cc0', 'pdm'].includes(r?.license) &&
    /^https:\/\//.test(r?.url || '') &&
    Number(r.duration) / 1000 >= Math.max(40, seconds * 0.9) &&
    Number(r.duration) / 1000 <= 600 &&
    MUSICAL.test(words) &&
    !WRONG.test(words)
  );
}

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

async function search(words, signal) {
  const res = await fetch(`${SEARCH}?${new URLSearchParams({ q: words, license: 'cc0,pdm', page_size: '20' })}`, {
    signal: deadline(signal, 12000),
    headers: { 'User-Agent': 'hasami' },
  });
  if (!res.ok) return [];
  return (await res.json()).results || [];
}

/**
 * Find a public domain track for a story, fetch the likeliest few, listen to each and keep the best one.
 * Returns the kept record { file, title, creator, licence, page, bpm } or null.
 */
export async function findMusic({
  search: asked,
  moods = [],
  duration = 40,
  avoid = [],
  choose,
  signal,
  fresh = false,
} = {}) {
  const words = searchWords({ search: asked }, moods);
  if (!words.length) return null;
  const known = foundTracks();
  const old = known.filter((t) => !avoid.includes(t.file) && t.words?.includes(words[0]) && t.seconds >= duration);
  if (old.length && !fresh) return old.sort((a, b) => b.score - a.score)[0];
  const lists = await Promise.all(words.map((w) => search(w, signal).catch(() => [])));
  if (signal?.aborted) throw new Error('Stopped.');
  const seen = new Set([...known.map((t) => t.id)]);
  let picks = [];
  // the first words are the closest to the story: take from each list in turn, the first list twice as often
  for (let i = 0; i < 20 && picks.length < 24; i++)
    lists.forEach((list, k) => {
      const good = list.filter((r) => usable(r, duration));
      for (const r of k === 0 ? [good[i * 2], good[i * 2 + 1]] : [good[i]])
        if (r && !seen.has(r.id) && picks.length < 24) {
          seen.add(r.id);
          picks.push({ r, order: picks.length, words: words[k] });
        }
    });
  // someone who has read the script says which of them fit it; without an answer, the search's own order stands
  const order = choose
    ? await choose(
        picks.map(({ r }) => ({
          title: String(r.title || '').slice(0, 90),
          tags: (r.tags || []).slice(0, 14).map((t) => String(t.name).slice(0, 24)),
          seconds: Math.round(r.duration / 1000),
        }))
      )
    : null;
  if (Array.isArray(order)) picks = [...new Set(order)].map((i) => picks[i]).filter(Boolean);
  picks = picks.slice(0, 5).map((p, i) => ({ ...p, order: i }));
  const dir = folder();
  const heard = await Promise.all(
    picks.map(async ({ r, order, words: w }) => {
      const ext = /^[a-z0-9]{2,4}$/.test(r.filetype || '') ? r.filetype : 'mp3';
      const file = `${slug(r.title || 'track').slice(0, 40)}-${crypto.createHash('sha1').update(String(r.id)).digest('hex').slice(0, 6)}.${ext}`;
      const to = path.join(dir, file);
      try {
        const res = await fetch(r.url, { signal: deadline(signal, 20000), headers: { 'User-Agent': 'hasami' } });
        if (!res.ok || Number(res.headers.get('content-length')) > 40e6) return null;
        const data = Buffer.from(await res.arrayBuffer());
        if (data.length > 40e6) return null;
        fs.writeFileSync(to, data);
        const info = await probe(to); // a page or a broken file is thrown out here
        if (!info.hasAudio) throw new Error('no sound');
        const l = listen(await readMono(to, { signal }));
        return {
          file,
          id: r.id,
          title: String(r.title || 'Untitled').slice(0, 120),
          creator: String(r.creator || 'unknown').slice(0, 80),
          licence: r.license === 'cc0' ? 'CC0 1.0' : 'Public Domain Mark',
          page: r.foreign_landing_url || r.url,
          seconds: Math.round(l.seconds),
          bpm: l.bpm,
          words: [w],
          score: Math.round((judge(l, duration) - order * (choose ? 0.7 : 0.35)) * 100) / 100,
        };
      } catch (err) {
        fs.rmSync(to, { force: true });
        if (signal?.aborted) throw err;
        return null;
      }
    })
  );
  const ranked = heard.filter(Boolean).sort((a, b) => b.score - a.score);
  // the runners-up stay for another video; what sounds broken does not
  for (const t of ranked.filter((x) => x.score < 0)) fs.rmSync(path.join(dir, t.file), { force: true });
  const good = ranked.filter((t) => t.score >= 0);
  if (!good.length) return null;
  const all = [...good, ...known].slice(0, KEEP);
  for (const t of known.slice(Math.max(0, KEEP - good.length))) fs.rmSync(path.join(dir, t.file), { force: true });
  writeJson(path.join(dir, 'found.json'), {
    note: 'Public domain music Hasami found. Checked by a program for length, holes and beat, not by a person.',
    tracks: all,
  });
  return good.find((t) => !avoid.includes(t.file)) || null;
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
