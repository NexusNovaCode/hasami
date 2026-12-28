// The real sound of what is on screen, made from words: a motor starting, a switch clicking, a door closing. A scene
// says it ("sounds"), the person's own sound maker makes it (config "sound.command", docs/SOUNDS.md), and it is kept in
// the Hasami folder so the same words are never made twice. Hasami ships no sound model. Without one, or when a take
// comes back empty, the sound is left out and the report says so: a video never fails for a sound effect.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { oneAtATime } from './busy.js';
import { getConfig } from './config.js';
import { requireFfmpeg } from './ffmpeg.js';
import { writeStereoWav } from './score.js';
import { clamp, deadline, ensureDir, exists, home, ROOT, readJson, round, run, writeJson } from './util.js';

const RATE = 48000;
const TAKES = 2;
const SILENT_DB = -45; // a take whose loudest moment is under this came back empty
const SHORTEST = 2.5; // a maker asked for under a second often returns nothing
const LEVEL = -20; // every kept sound's loudest moment, so a level in a plan means the same for all of them
const CLOSE = ', close recording, dry, realistic, clean, no music, no voice';
const MAX_PER_VIDEO = 10;
const LIMIT_MIN = 20; // the longest a sound maker may take, from when its turn comes

/** The person's sound maker, or null. The command gets {list}: a JSON file of [{ out, prompt, seconds, seed }]. */
export function soundMaker() {
  const cmd = getConfig().sound?.command;
  return typeof cmd === 'string' && cmd.includes('{list}') ? { command: cmd } : null;
}

/** The sounds scenes ask for, checked. `at` is a second of the video; a sound may not outlast it. */
export function cleanSounds(sounds, duration, most = 3) {
  return (Array.isArray(sounds) ? sounds : [])
    .filter((x) => x && typeof x.say === 'string' && x.say.trim() && Number.isFinite(Number(x.at)))
    .slice(0, most)
    .map((x) => {
      const at = round(clamp(Number(x.at), 0, Math.max(0, duration - 0.3)));
      return {
        at,
        say: x.say.trim().replace(/\s+/g, ' ').slice(0, 160),
        ...(typeof x.find === 'string' && x.find.trim() ? { find: x.find.trim().slice(0, 40) } : {}),
        seconds: round(clamp(Number(x.seconds) || 2, 0.5, Math.min(10, Math.max(0.5, duration - at)))),
        level: clamp(Number.isFinite(Number(x.level)) ? Number(x.level) : -16, -36, -6),
      };
    });
}

/** The same sound, asked for at full strength. "A soft thunk" or "a quiet hum" comes back nearly silent from a sound
 *  maker (measured: 28 dB under the same words without "soft"); how loud it is in the video is `level`'s job. */
export const aloud = (say) =>
  say
    .replace(/\bin an? (quiet|silent|still|hushed)\b/gi, 'in a')
    .replace(/\b(very |almost )?(soft|quiet|silent|faint|gentle|subtle|hushed|muted|distant)(ly)?\b,?\s*/gi, '')
    .replace(/\ba (?=[aeiou])/gi, 'an ')
    .replace(/\ban (?=[^aeiou\s])/gi, 'a ')
    .replace(/\s+/g, ' ')
    .trim();

/** The name a sound is kept under: its words and its length. */
export function soundName({ say, seconds }) {
  const key = crypto.createHash('sha1').update(`${say.toLowerCase()}|${seconds}`).digest('hex').slice(0, 8);
  const words = (say.toLowerCase().match(/[a-z0-9]+/g) || []).slice(0, 5).join('-');
  return `sfx-made-${words}-${key}.wav`;
}

/** The level (dB) of every 5 ms, over windows this long. */
function envelope(l, r, seconds) {
  const size = Math.max(1, Math.round(seconds * RATE)),
    hop = Math.round(0.005 * RATE),
    sum = new Float64Array(l.length + 1);
  for (let i = 0; i < l.length; i++) sum[i + 1] = sum[i] + ((l[i] + r[i]) / 2) ** 2;
  const out = [];
  for (let i = 0; i < Math.max(1, l.length - size); i += hop) {
    const to = Math.min(l.length, i + size);
    out.push(10 * Math.log10(Math.max((sum[to] - sum[i]) / size, 1e-12)));
  }
  return out;
}
const top = (a) => a.reduce((m, v) => Math.max(m, v), -Infinity);

/** The take that stands furthest out of its own background, or null when all came back empty. */
export function cleanest(takes) {
  let best = null,
    score = -Infinity;
  for (const t of takes) {
    const env = envelope(t.left, t.right, 0.03),
      loud = top(env);
    if (!(loud > SILENT_DB)) continue;
    const s = loud - [...env].sort((a, b) => a - b)[Math.floor(env.length * 0.15)];
    if (s > score) [best, score] = [t, s];
  }
  return best;
}

/** Cut a take to where it starts, set its level, and fade both ends. */
export function finishTake({ left, right }, seconds) {
  const env = envelope(left, right, 0.01),
    loud = top(env);
  const first = env.findIndex((v) => v > loud - 30);
  const from = Math.max(0, Math.round((first * 0.005 - 0.012) * RATE));
  let live = env.length - 1;
  while (live > 0 && env[live] <= loud - 42) live--;
  const to = Math.min(left.length, from + Math.round(seconds * RATE), Math.round((live * 0.005 + 0.09) * RATE));
  const l = left.slice(from, to),
    r = right.slice(from, to);
  const body = top(envelope(l, r, Math.min(0.4, (l.length / RATE) * 0.9)));
  let peak = 1e-9;
  for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
  const k = 10 ** (Math.min(LEVEL - body, -1 - 20 * Math.log10(peak)) / 20);
  const fin = Math.min(l.length, Math.round(0.004 * RATE)),
    fout = Math.min(l.length, Math.round(Math.min(0.35, (l.length / RATE) * 0.3) * RATE));
  for (let i = 0; i < l.length; i++) {
    const e = Math.min(1, i / Math.max(1, fin), ((l.length - i) / Math.max(1, fout)) ** 2) * k;
    l[i] *= e;
    r[i] *= e;
  }
  return { left: l, right: r };
}

async function decode(file) {
  const { ffmpeg } = requireFfmpeg();
  const raw = `${file}.f32`;
  const res = await run(ffmpeg, ['-v', 'error', '-y', '-i', file, '-f', 'f32le', '-ac', '2', '-ar', String(RATE), raw]);
  if (res.code !== 0) throw new Error((res.err || '').trim().split('\n').pop());
  const b = fs.readFileSync(raw);
  const n = Math.floor(b.length / 8),
    left = new Float32Array(n),
    right = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    left[i] = b.readFloatLE(i * 8);
    right[i] = b.readFloatLE(i * 8 + 4);
  }
  return { left, right };
}

const NOT_A_SOUND = /\b(music|song|melody|loop|beat|voice|speech|vocal|talking|cartoon|8.?bit|game|synth|remix)\b/i;

/** Public domain recordings for a few plain words, the likeliest first. Only those words leave the computer. */
async function recordings(words, { min, max, signal }) {
  const q = words
    .toLowerCase()
    .replace(/[^a-z ]+/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .join(' ');
  if (!q || getConfig().sound?.find === false) return [];
  // the library allows ten searches a day without an account: answers are kept, and a "no" is believed until tomorrow
  const file = path.join(home(), 'sounds', 'searches.json');
  const kept = readJson(file, {});
  if (kept[q]) return pickRecordings(kept[q], q, min, max);
  if (kept.closed_until > Date.now()) return [];
  const res = await fetch(
    `https://api.openverse.org/v1/audio/?${new URLSearchParams({ q, license: 'cc0,pdm', page_size: '20' })}`,
    { signal: deadline(signal, 12000), headers: { 'User-Agent': 'hasami' } }
  );
  if (res.status === 429)
    writeJson(file, {
      ...readJson(file, {}),
      closed_until: Date.now() + 1000 * (Number(res.headers.get('retry-after')) || 3600),
    });
  if (!res.ok) return [];
  const found = ((await res.json()).results || []).map((r) => ({
    title: r.title,
    creator: r.creator,
    license: r.license,
    url: r.url,
    duration: r.duration,
    foreign_landing_url: r.foreign_landing_url,
    tags: (r.tags || []).slice(0, 15).map((t) => ({ name: t.name })),
  }));
  writeJson(file, { ...readJson(file, {}), [q]: found });
  return pickRecordings(found, q, min, max);
}

/** The usable ones, best first: public domain, the right length, called what was asked, and not music or a voice. */
export function pickRecordings(found, q, min, max) {
  const want = q.split(' ');
  return found
    .filter((r) => {
      const s = Number(r.duration) / 1000;
      return ['cc0', 'pdm'].includes(r.license) && /^https:/.test(r.url || '') && s >= min && s <= max;
    })
    .map((r, i) => {
      const title = String(r.title || '').toLowerCase();
      const tags = (r.tags || []).map((t) => String(t.name).toLowerCase()).join(' ');
      const hit = want.reduce((n, w) => n + (title.includes(w) ? 2 : tags.includes(w) ? 1 : 0), 0);
      return { r, score: hit - i * 0.1 - (NOT_A_SOUND.test(`${title} ${tags}`) ? 4 : 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.r);
}

async function download(r, to, signal) {
  const res = await fetch(r.url, { signal: deadline(signal, 20000), headers: { 'User-Agent': 'hasami' } });
  if (!res.ok || Number(res.headers.get('content-length')) > 30e6) throw new Error('no file');
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length > 30e6) throw new Error('too large');
  fs.writeFileSync(to, data);
}

function remember(r, file) {
  const book = path.join(home(), 'sounds', 'found.json');
  const all = readJson(book, {});
  all[path.basename(file)] = {
    title: String(r.title || '').slice(0, 120),
    creator: String(r.creator || 'unknown').slice(0, 80),
    licence: r.license === 'cc0' ? 'CC0 1.0' : 'Public Domain Mark',
    page: r.foreign_landing_url || r.url,
  };
  writeJson(book, all);
}

/** Find a free recording of a sound, cut it to its moment and keep it. True when there is one. */
async function findSound(a, out, { signal }) {
  const words =
    a.find ||
    aloud(a.say)
      .split(/\s+/)
      .filter((w) => !/^(an?|the|of|on|off|in|to|and|then|with|its)$/i.test(w))
      .slice(0, 3)
      .join(' ');
  for (const r of (await recordings(words, { min: 0.3, max: 25, signal })).slice(0, 3)) {
    const tmp = path.join(os.tmpdir(), `hasami-found-${process.pid}-${crypto.randomUUID()}`);
    try {
      await download(r, tmp, signal);
      const take = cleanest([await decode(tmp)]);
      if (!take) continue;
      const done = finishTake(take, a.seconds);
      writeStereoWav(out, done.left, done.right, { level: false });
      remember(r, out);
      return true;
    } catch (err) {
      if (signal?.aborted) throw err;
    } finally {
      fs.rmSync(tmp, { force: true });
      fs.rmSync(`${tmp}.f32`, { force: true });
    }
  }
  return false;
}

const airFile = (shelf, find) =>
  path.join(shelf, `air-${crypto.createHash('sha1').update(find.toLowerCase()).digest('hex').slice(0, 8)}.wav`);
const EVEN = 'highpass=f=60,loudnorm=I=-22:TP=-4:LRA=7'; // every air is kept at one loudness

/** With a sound maker, the air of each place is made, once. */
async function makeAir(shelf, airs, { signal, onWait }) {
  const maker = soundMaker();
  const want = [...new Set(airs.map((a) => a.find))].filter((f) => !exists(airFile(shelf, f)));
  if (!maker || !want.length) return;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-air-'));
  try {
    const list = path.join(tmp, 'list.json');
    const jobs = want.map((f, i) => ({
      out: path.join(tmp, `${i}.wav`),
      prompt: `${f}, steady background ambience, realistic field recording, no music, no voice close by`,
      seconds: 10,
      seed: 11,
    }));
    fs.writeFileSync(list, JSON.stringify(jobs));
    const fill = { list, hasami: ROOT };
    const [cmd, ...args] = split(maker.command).map((p) => p.replace(/\{(list|hasami)\}/g, (_, k) => fill[k]));
    await oneAtATime(() => run(cmd, args, { signal, timeout: LIMIT_MIN * 60 * 1000 }), { signal, onWait });
    if (signal?.aborted) throw new Error('Stopped.');
    const { ffmpeg } = requireFfmpeg();
    for (const [i, f] of want.entries())
      if (exists(jobs[i].out))
        await run(
          ffmpeg,
          ['-v', 'error', '-y', '-i', jobs[i].out, '-af', EVEN, '-ac', '2', '-ar', String(RATE), airFile(shelf, f)],
          { signal }
        );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * The air of each place (a hall, a street, wind), found free and looped for as long as the story stays there.
 * `airs` is [{ at, seconds, find }]. Returns plan entries. A place without one is simply quieter.
 */
export async function placeAir(projectDir, airs, { level = -13, signal, onWait } = {}) {
  const shelf = ensureDir(path.join(home(), 'sounds'));
  await makeAir(shelf, airs, { signal, onWait });
  const cues = await Promise.all(
    airs.slice(0, 8).map(async (a) => {
      const key = crypto.createHash('sha1').update(a.find.toLowerCase()).digest('hex').slice(0, 8);
      const kept = airFile(shelf, a.find);
      if (!exists(kept) && !soundMaker()) {
        for (const r of (await recordings(a.find, { min: 12, max: 900, signal }).catch(() => [])).slice(0, 2)) {
          const tmp = path.join(os.tmpdir(), `hasami-air-${process.pid}-${crypto.randomUUID()}`);
          try {
            await download(r, tmp, signal);
            const { ffmpeg } = requireFfmpeg();
            const res = await run(
              ffmpeg,
              ['-v', 'error', '-y', '-i', tmp, '-t', '40', '-af', EVEN, '-ac', '2', '-ar', String(RATE), kept],
              { signal }
            );
            if (res.code !== 0) throw new Error('unreadable');
            remember(r, kept);
            break;
          } catch (err) {
            fs.rmSync(kept, { force: true });
            if (signal?.aborted) throw err;
          } finally {
            fs.rmSync(tmp, { force: true });
          }
        }
      }
      if (!exists(kept)) return null;
      const src = `air-${key}-${Math.round(a.at * 100)}.wav`;
      const { ffmpeg } = requireFfmpeg();
      const out = Math.min(0.5, a.seconds / 3);
      const res = await run(
        ffmpeg,
        [
          '-v',
          'error',
          '-y',
          '-stream_loop',
          '-1',
          '-i',
          kept,
          '-t',
          String(a.seconds),
          '-af',
          `afade=t=in:d=0.25,afade=t=out:st=${(a.seconds - out).toFixed(2)}:d=${out}`,
          path.join(projectDir, 'media', src),
        ],
        { signal }
      );
      return res.code === 0 ? { src, at: a.at, gain_db: level, kind: 'air', say: a.find } : null;
    })
  );
  return cues.filter(Boolean);
}

/** The last thing a program said that is not a progress bar. */
const lastLine = (text) =>
  (text || '')
    .split(/[\r\n]+/)
    .map((x) => x.trim())
    .filter((x) => x && !/\d+%\|/.test(x))
    .pop()
    ?.slice(0, 200) || '';

const split = (line) => (line.match(/"[^"]*"|\S+/g) || []).map((p) => p.replace(/^"|"$/g, ''));

/**
 * Make what scenes ask for and put it in the project. Returns { cues, notes }: the sounds that are there, as plan
 * entries, and in plain words what was left out.
 */
export async function placeSounds(projectDir, scenes, duration, { signal, onWait } = {}) {
  const asked = scenes.flatMap((s) => cleanSounds(s.sounds, duration, 8)).slice(0, MAX_PER_VIDEO);
  const notes = [];
  if (!asked.length) return { cues: [], notes };
  const shelf = ensureDir(path.join(home(), 'sounds'));
  const want = new Map(asked.map((a) => [soundName(a), a]));
  const missing = [...want].filter(([n]) => !exists(path.join(shelf, n)));
  const maker = soundMaker();
  if (missing.length && !maker) {
    // nobody to make them: look for a public domain recording of each
    const got = await Promise.all(
      missing.map(([n, a]) => findSound(a, path.join(shelf, n), { signal }).catch(() => null))
    );
    if (signal?.aborted) throw new Error('Stopped.');
    missing.forEach(([, a], i) => {
      if (!got[i]) notes.push(`"${a.say}" left out: no free recording of it was found and no sound maker is set up.`);
    });
  } else if (missing.length) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-sound-'));
    try {
      const jobs = missing.flatMap(([n, a], i) =>
        Array.from({ length: TAKES }, (_, k) => ({
          name: n,
          out: path.join(tmp, `${i}-${k}.wav`),
          prompt: aloud(a.say) + CLOSE,
          seconds: Math.max(SHORTEST, a.seconds), // finishTake cuts it to what was asked
          seed: 11 + 7 * k,
        }))
      );
      const list = path.join(tmp, 'list.json');
      fs.writeFileSync(list, JSON.stringify(jobs.map(({ name, ...j }) => j)));
      const fill = { list, hasami: ROOT };
      const [cmd, ...args] = split(maker.command).map((p) => p.replace(/\{(list|hasami)\}/g, (_, k) => fill[k]));
      const res = await oneAtATime(() => run(cmd, args, { signal, timeout: LIMIT_MIN * 60 * 1000 }), {
        signal,
        onWait,
      });
      if (signal?.aborted) throw new Error('Stopped.');
      if (res.killed) notes.push(`The sound maker was stopped: it took longer than ${LIMIT_MIN} minutes.`);
      else if (res.code !== 0)
        notes.push(`The sound maker stopped: ${lastLine(res.err) || lastLine(res.out) || `exit ${res.code}`}`);
      for (const [n, a] of missing) {
        const takes = [];
        for (const j of jobs) if (j.name === n && exists(j.out)) takes.push(await decode(j.out).catch(() => null));
        const best = cleanest(takes.filter(Boolean));
        if (!best) {
          notes.push(`"${a.say}" left out: no take had a sound in it.`);
          continue;
        }
        const done = finishTake(best, a.seconds);
        writeStereoWav(path.join(shelf, n), done.left, done.right, { level: false });
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
  const cues = [];
  for (const a of asked) {
    const n = soundName(a);
    if (!exists(path.join(shelf, n))) continue;
    fs.copyFileSync(path.join(shelf, n), path.join(ensureDir(path.join(projectDir, 'media')), n));
    // `level` is against the voice, which the mix brings to about the level sounds are kept at
    cues.push({ src: n, at: a.at, gain_db: round(a.level), kind: 'made', say: a.say });
  }
  return { cues, notes };
}
