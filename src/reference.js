// References: a video the person likes, measured. We keep numbers and a contact sheet, never the video's content in an output.
import fs from 'node:fs';
import path from 'node:path';
import { ffmpeg, ffmpegLog, probe } from './ffmpeg.js';
import { transcribe } from './transcribe.js';
import { ensureDir, exists, nowIso, readJson, round, run, safeName, slug, which, writeJson } from './util.js';

export function listReferences(projectDir) {
  const dir = path.join(projectDir, 'references');
  if (!exists(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && exists(path.join(dir, d.name, 'reference.json')))
    .map((d) => ({
      id: d.name,
      dir: path.join(dir, d.name),
      ...readJson(path.join(dir, d.name, 'reference.json'), {}),
    }));
}

/** Fetch a video the person linked, with their own yt-dlp. Optional: a local file always works. */
async function download(url, dir) {
  const ytdlp = process.env.HASAMI_YTDLP || which('yt-dlp');
  if (!ytdlp)
    throw new Error(
      'To add a reference by link, install yt-dlp (pip install yt-dlp), or download the video yourself and add the file.'
    );
  const out = path.join(dir, 'source.%(ext)s');
  // Only the first three minutes are needed to measure pace, cut rate and sound.
  const res = await run(
    ytdlp,
    [
      '--no-playlist',
      '--download-sections',
      '*0-180',
      '-f',
      'bv*[protocol^=m3u8][height<=720]+ba[protocol^=m3u8]/bv*[height<=720]+ba/b[height<=720]/b',
      '--merge-output-format',
      'mp4',
      '-o',
      out,
      url,
    ],
    { timeout: 15 * 60 * 1000 }
  );
  const file = fs.readdirSync(dir).find((n) => n.startsWith('source.'));
  if (res.code !== 0 || !file)
    throw new Error('Could not download that link:\n' + res.err.trim().split('\n').slice(-3).join('\n'));
  return path.join(dir, file);
}

/** Measure one video: length, shape, cut rate, loudness, silence, speaking pace, opening line. */
export async function analyse(file, opts = {}) {
  const info = await probe(file);
  const a = {
    duration: round(info.duration, 2),
    width: info.width,
    height: info.height,
    fps: info.fps,
    aspect: info.width && info.height ? round(info.width / info.height, 3) : null,
  };
  // Shot changes: frames whose picture differs sharply from the one before.
  const log = await ffmpegLog(
    [
      '-i',
      file,
      '-vf',
      "scale=320:-2,select='gt(scene,0.32)',showinfo",
      '-af',
      'ebur128,silencedetect=n=-38dB:d=0.4',
      '-f',
      'null',
      '-',
    ],
    { timeout: 20 * 60 * 1000 }
  );
  const cuts = [...log.matchAll(/pts_time:([\d.]+)/g)]
    .map((m) => Number(m[1]))
    .filter((t, i, arr) => i === 0 || t - arr[i - 1] > 0.2);
  a.cuts = cuts.length;
  a.cuts_per_minute = info.duration ? round((cuts.length / info.duration) * 60, 1) : 0;
  a.average_shot = round(info.duration / (cuts.length + 1), 2);
  a.first_cut = cuts[0] ?? null;
  const sum = log.slice(log.lastIndexOf('Summary:'));
  const lufs = sum.match(/I:\s*(-?[\d.]+) LUFS/);
  a.lufs = lufs ? Number(lufs[1]) : null;
  const silences = [...log.matchAll(/silence_duration:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  a.silence_share = info.duration ? round(silences.reduce((s, x) => s + x, 0) / info.duration, 3) : 0;
  a.longest_silence = silences.length ? round(Math.max(...silences), 2) : 0;
  if (opts.transcribe !== false && info.hasAudio) {
    try {
      const tr = await transcribe(file);
      if (tr?.words?.length) {
        const spoken = tr.words.at(-1).e - tr.words[0].s;
        a.words = tr.words.length;
        a.words_per_minute = Math.round((tr.words.length / Math.max(1, spoken)) * 60);
        a.first_word_at = tr.words[0].s;
        a.opening = tr.words
          .slice(0, 16)
          .map((w) => w.w)
          .join(' ');
        const gaps = tr.words
          .slice(1)
          .map((w, i) => w.s - tr.words[i].e)
          .filter((g) => g > 0.25);
        a.typical_pause = gaps.length ? round(gaps.sort((x, y) => x - y)[Math.floor(gaps.length / 2)], 2) : 0;
      }
    } catch (err) {
      a.transcript_error = String(err.message).split('\n')[0];
    }
  }
  return a;
}

/** A grid of stills so a person, or a model that can see, can look at the whole video at once. */
export async function contactSheet(file, out, duration) {
  const n = 16;
  const every = Math.max(0.25, duration / n);
  await ffmpeg([
    '-i',
    file,
    '-vf',
    `fps=1/${every.toFixed(3)},scale=270:-2,tile=4x4:padding=6:color=0x111111`,
    '-frames:v',
    '1',
    '-q:v',
    '3',
    out,
  ]);
  return out;
}

/**
 * Three stills for every cut (the last frame before it, its first frame, and two frames later), so a flash, a jump or a
 * wrong picture shows. An even grid of the whole video almost never lands on one.
 * Returns the pages: [{ file, cuts: [seconds] }], up to 18 cuts each, two cuts to a row.
 */
export async function cutSheets(file, outDir, cuts) {
  const { fps } = await probe(file);
  const pages = [];
  for (let i = 0; i < cuts.length; i += 18) {
    const page = cuts.slice(i, i + 18);
    const frames = page.flatMap((t) => {
      const n = Math.round(t * fps);
      return [n - 1, n, n + 2];
    });
    const out = path.join(outDir, `cuts-${pages.length + 1}.jpg`);
    await ffmpeg([
      '-i',
      file,
      '-vf',
      `select='${frames.map((n) => `eq(n,${n})`).join('+')}',scale=200:-2,tile=6x${Math.ceil(page.length / 2)}:padding=6:color=0x111111`,
      '-fps_mode',
      'passthrough',
      '-frames:v',
      '1',
      '-q:v',
      '3',
      out,
    ]);
    pages.push({ file: out, cuts: page });
  }
  return pages;
}

/** How a reference is meant: "match" (follow its style closely) or "inspire" (take only what they like). */
export const REFERENCE_USES = ['match', 'inspire'];

/** Record how the person wants their references used: every reference in the project, or the one named by id. */
export function setReferenceUse(projectDir, use, id = null) {
  if (!REFERENCE_USES.includes(use)) throw new Error(`A reference is used to "match" or to "inspire", not "${use}".`);
  for (const r of listReferences(projectDir)) {
    if (id && r.id !== id) continue;
    const { id: _id, dir, ...stored } = r;
    writeJson(path.join(dir, 'reference.json'), { ...stored, use });
  }
}

export async function addReference(projectDir, source, { likes = '', name = '', use = null } = {}) {
  // A creator's name instead of a link or a file: study their most relevant video.
  if (!/^https?:\/\//i.test(source) && !exists(source) && !/[\\/]/.test(source)) source = `ytsearch1:${source}`;
  const isUrl = /^(https?:\/\/|ytsearch\d*:)/i.test(source);
  const base = isUrl
    ? slug(
        (source.startsWith('ytsearch')
          ? source.split(':').slice(1).join(' ')
          : new URL(source).hostname.replace(/^www\./, '')) +
          '-' +
          Date.now().toString(36)
      )
    : slug(path.parse(name || source).name, 'reference');
  let dir = path.join(projectDir, 'references', base);
  for (let n = 2; exists(dir); n++) dir = path.join(projectDir, 'references', `${base}-${n}`);
  ensureDir(dir);
  try {
    let file;
    if (isUrl) file = await download(source, dir);
    else {
      if (!exists(source)) throw new Error(`File not found: ${source}`);
      file = path.join(dir, 'source' + path.extname(source).toLowerCase());
      fs.copyFileSync(source, file);
    }
    const analysis = await analyse(file);
    let sheet = null;
    try {
      sheet = path.basename(await contactSheet(file, path.join(dir, 'sheet.jpg'), analysis.duration));
    } catch {
      /* a sheet is nice to have */
    }
    const ref = {
      name: isUrl ? source.replace(/^ytsearch\d*:/, '') : safeName(name || path.basename(source)),
      added: nowIso(),
      likes: String(likes || '').slice(0, 1000),
      use: REFERENCE_USES.includes(use) ? use : null,
      file: path.basename(file),
      sheet,
      analysis,
    };
    writeJson(path.join(dir, 'reference.json'), ref);
    return { id: path.basename(dir), dir, ...ref };
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw err;
  }
}
