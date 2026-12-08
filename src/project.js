// A project is a plain folder: media in, versions out, notes and style beside them.
import fs from 'node:fs';
import path from 'node:path';
import { probe } from './ffmpeg.js';
import { mergeStyle } from './plan.js';
import {
  copyDir,
  ensureDir,
  exists,
  home,
  inside,
  nowIso,
  ROOT,
  readJson,
  readText,
  safeName,
  slug,
  writeJson,
} from './util.js';

export const projectsDir = () => ensureDir(path.join(home(), 'projects'));
export const userStylesDir = () => ensureDir(path.join(home(), 'styles'));
export const starterStylesDir = () => path.join(ROOT, 'styles');

export function isProject(dir) {
  return exists(path.join(dir, 'project.json'));
}

/** Find the project a command should work on: an explicit path or id, or the folder we are in. */
export function resolveProject(ref) {
  const tries = [];
  if (ref) tries.push(path.resolve(ref), path.join(projectsDir(), ref));
  else tries.push(process.cwd());
  for (const dir of tries) if (isProject(dir)) return dir;
  throw new Error(
    ref
      ? `No project found at "${ref}".`
      : 'This folder is not a Hasami project. Pass --project <folder or name>, or run "hasami new <name>".'
  );
}

export function listProjects() {
  const root = projectsDir();
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && isProject(path.join(root, d.name)))
    .map((d) => summary(path.join(root, d.name)))
    .sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
}

/**
 * The person's most recent other videos, newest first: what each opened with, its colours, its signature idea and how
 * it ended. The editor reads them so the next video does not repeat them (knowledge/AUTHENTIC.md).
 */
export function recentVideos(projectDir, n = 6) {
  const self = projectDir ? path.resolve(projectDir) : null;
  const out = [];
  for (const p of listProjects()) {
    if (out.length >= n) break;
    if (self && path.resolve(p.dir) === self) continue;
    const v = listVersions(p.dir).at(-1);
    if (!v) continue;
    const sp = v.spine || {};
    const st = readJson(path.join(p.dir, 'style', 'style.json'), {});
    out.push({
      title: p.name || p.id,
      style: p.style || '',
      hook: sp.hook || String(v.script || '').split(/(?<=[.!?])\s+/)[0] || '',
      payoff: sp.payoff || '',
      signature: sp.signature || '',
      accent: sp.palette?.accent || st.scenes?.theme?.accent || st.captions?.accent || '',
      music: p.music_bed || '',
      when: (p.updated || '').slice(0, 10),
    });
  }
  return out;
}

export function summary(dir) {
  const meta = readJson(path.join(dir, 'project.json'));
  const versions = listVersions(dir);
  return { id: path.basename(dir), dir, ...meta, versions: versions.length, latest: versions.at(-1)?.id || null };
}

// ---------- styles ----------

export function listStyles() {
  const out = [];
  for (const [root, origin] of [
    [userStylesDir(), 'yours'],
    [starterStylesDir(), 'starter'],
  ]) {
    if (!exists(root)) continue;
    for (const d of fs.readdirSync(root, { withFileTypes: true })) {
      if (!d.isDirectory() || !exists(path.join(root, d.name, 'style.json'))) continue;
      if (out.some((s) => s.id === d.name)) continue;
      const json = readJson(path.join(root, d.name, 'style.json'), {});
      out.push({
        id: d.name,
        origin,
        dir: path.join(root, d.name),
        title: json.title || d.name,
        summary: json.summary || '',
        format: json.format || null,
        locked: Boolean(json.locked),
      });
    }
  }
  return out;
}

export function findStyle(id) {
  return listStyles().find((s) => s.id === id) || null;
}

export function loadStyle(projectDir) {
  const dir = path.join(projectDir, 'style');
  const raw = readJson(path.join(dir, 'style.json'), {});
  return {
    values: mergeStyle(raw),
    raw,
    doc: readText(path.join(dir, 'STYLE.md')),
    lessons: readText(path.join(dir, 'LESSONS.md')),
  };
}

export function saveStyleValues(projectDir, raw) {
  writeJson(path.join(projectDir, 'style', 'style.json'), raw);
}

/** Lift a colour until it reads on a dark scene (relative luminance at least 0.18), keeping its hue and saturation. */
function readable(hex) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lum = (c) =>
    c
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  if (lum(rgb) >= 0.18) return hex.toLowerCase();
  const max = Math.max(...rgb);
  const min = Math.min(...rgb);
  const l = (max + min) / 2;
  const d = max - min;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) {
    if (max === rgb[0]) h = ((rgb[1] - rgb[2]) / d + 6) % 6;
    else if (max === rgb[1]) h = (rgb[2] - rgb[0]) / d + 2;
    else h = (rgb[0] - rgb[1]) / d + 4;
  }
  const fromHsl = (L) => {
    const c = (1 - Math.abs(2 * L - 1)) * sat;
    const x = c * (1 - Math.abs((h % 2) - 1));
    const m = L - c / 2;
    const [r, g, b] = [
      [c, x, 0],
      [x, c, 0],
      [0, c, x],
      [0, x, c],
      [x, 0, c],
      [c, 0, x],
    ][Math.floor(h) % 6];
    return [r + m, g + m, b + m];
  };
  let out = rgb;
  for (let L = l; L <= 0.9 && lum(out) < 0.18; L += 0.02) out = fromHsl(L);
  return `#${out
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}

/**
 * This video's own colours, chosen by the director from its subject (spine.palette), so two videos in one style never
 * look the same. Written into the project's copy of the style: scenes, captions, the final and later revisions all use
 * them, and the person's saved style is untouched. A locked style (a brand) keeps its colours.
 */
export function applyPalette(projectDir, palette) {
  const hex = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? readable(String(v)) : null);
  const accent = hex(palette?.accent);
  if (!accent) return false;
  const accent2 = hex(palette.accent2);
  const { raw } = loadStyle(projectDir);
  if (raw.locked || raw.brand?.accent) return false; // a brand colour the person chose always wins
  const theme = { ...(raw.scenes?.theme || {}), accent, ...(accent2 ? { accent2 } : {}) };
  saveStyleValues(projectDir, {
    ...raw,
    scenes: { ...(raw.scenes || {}), theme },
    captions: { ...(raw.captions || {}), accent },
  });
  return true;
}

/** Record a note as a rule so it is never given twice. */
export function addLesson(projectDir, { said, rule, check }) {
  const file = path.join(projectDir, 'style', 'LESSONS.md');
  let text = readText(file);
  if (!text.trim()) {
    text =
      '# Lessons\n\nEvery note becomes a rule, so it is never given twice.\n\n| Date | What was said | The rule | How to check it |\n| --- | --- | --- | --- |\n';
  }
  const cell = (s) =>
    String(s || '')
      .replace(/\|/g, '/')
      .replace(/\s+/g, ' ')
      .trim();
  text = text.trimEnd() + `\n| ${nowIso().slice(0, 10)} | ${cell(said)} | ${cell(rule)} | ${cell(check)} |\n`;
  fs.writeFileSync(file, text);
}

/** Copy this project's style into your own styles so the next project can start from it. */
export function saveStyleAs(projectDir, name, { lock = false } = {}) {
  const id = slug(name, 'my-style');
  const dst = path.join(userStylesDir(), id);
  fs.rmSync(dst, { recursive: true, force: true });
  copyDir(path.join(projectDir, 'style'), dst);
  const json = readJson(path.join(dst, 'style.json'), {});
  json.title = name;
  json.name = id;
  if (lock) json.locked = nowIso();
  writeJson(path.join(dst, 'style.json'), json);
  return id;
}

// ---------- create ----------

export function createProject({ name, style = 'talking-head-short', brief = '', dir = null }) {
  const id = slug(name, 'project');
  let target = dir ? path.resolve(dir) : path.join(projectsDir(), id);
  if (!dir) for (let n = 2; exists(target); n++) target = path.join(projectsDir(), `${id}-${n}`);
  if (isProject(target)) throw new Error(`A project already exists at ${target}.`);
  const src = findStyle(style);
  if (!src) throw new Error(`Unknown style "${style}". See "hasami styles".`);
  for (const sub of ['media', 'transcripts', 'versions', 'references']) ensureDir(path.join(target, sub));
  copyDir(src.dir, path.join(target, 'style'));
  writeJson(path.join(target, 'project.json'), {
    name: name || id,
    created: nowIso(),
    updated: nowIso(),
    style,
    brief,
  });
  writeJson(path.join(target, 'notes.json'), []);
  writeJson(path.join(target, 'chat.json'), []);
  return target;
}

/** Start a project over from another style. Only for a project with nothing made yet: its lessons would be lost. */
export function setStyle(projectDir, styleId) {
  const src = findStyle(styleId);
  if (!src) throw new Error(`Unknown style "${styleId}".`);
  const dst = path.join(projectDir, 'style');
  fs.rmSync(dst, { recursive: true, force: true });
  copyDir(src.dir, dst);
  touch(projectDir, { style: styleId });
}

/** The frame shapes a person can ask for, whatever the style was made for. */
export const SHAPES = { vertical: [1080, 1920], wide: [1920, 1080], square: [1080, 1080] };

/** Make this project's copy of its style render at a shape: vertical, wide or square. Unknown shapes change nothing. */
export function setFormat(projectDir, shape) {
  const size = SHAPES[shape];
  if (!size) return false;
  const file = path.join(projectDir, 'style', 'style.json');
  const st = readJson(file);
  if (st.format?.width === size[0] && st.format?.height === size[1]) return false;
  writeJson(file, { ...st, format: { ...(st.format || {}), width: size[0], height: size[1] } });
  return true;
}

export function touch(projectDir, patch = {}) {
  const file = path.join(projectDir, 'project.json');
  writeJson(file, { ...readJson(file), ...patch, updated: nowIso() });
}

// ---------- media ----------

/** Where an uploaded or imported file should be written inside the project. */
export function mediaTarget(projectDir, name) {
  const dir = ensureDir(path.join(projectDir, 'media'));
  let file = path.join(dir, safeName(name));
  const ext = path.extname(file);
  const stem = file.slice(0, file.length - ext.length);
  for (let n = 2; exists(file); n++) file = `${stem}-${n}${ext}`;
  return file;
}

export function importMedia(projectDir, srcPath) {
  const src = path.resolve(srcPath);
  if (!exists(src)) throw new Error(`File not found: ${srcPath}`);
  if (inside(path.join(projectDir, 'media'), src)) return src;
  const target = mediaTarget(projectDir, path.basename(src));
  fs.copyFileSync(src, target);
  return target;
}

/** Every file in media/, probed once and cached. Keys are file names: that is what a plan uses as "src". */
export async function loadMedia(projectDir) {
  const dir = path.join(projectDir, 'media');
  const cacheFile = path.join(projectDir, 'media.json');
  const cache = readJson(cacheFile, {});
  const out = {};
  let dirty = false;
  if (!exists(dir)) return out;
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name);
    const st = fs.statSync(file);
    if (!st.isFile() || name.startsWith('.')) continue;
    const stamp = `${st.size}:${Math.round(st.mtimeMs)}`;
    if (cache[name]?.stamp !== stamp) {
      try {
        cache[name] = { stamp, ...(await probe(file)) };
      } catch (err) {
        cache[name] = { stamp, kind: 'other', error: String(err.message).split('\n')[0] };
      }
      dirty = true;
    }
    out[name] = { ...cache[name], rel: `media/${name}`, size: st.size };
  }
  for (const k of Object.keys(cache))
    if (!out[k]) {
      delete cache[k];
      dirty = true;
    }
  if (dirty) writeJson(cacheFile, cache);
  return out;
}

export function loadTranscripts(projectDir, media) {
  const out = {};
  for (const name of Object.keys(media)) {
    const file = path.join(projectDir, 'transcripts', `${name}.json`);
    if (exists(file)) out[name] = readJson(file, null);
  }
  return out;
}

export function saveTranscript(projectDir, name, transcript) {
  writeJson(path.join(projectDir, 'transcripts', `${name}.json`), transcript);
}

// ---------- versions ----------

export function listVersions(projectDir) {
  const dir = path.join(projectDir, 'versions');
  if (!exists(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => /^v\d{3}$/.test(n) && exists(path.join(dir, n, 'edit.json')))
    .sort()
    .map((id) => {
      const vdir = path.join(dir, id);
      const meta = readJson(path.join(vdir, 'meta.json'), {});
      return {
        id,
        dir: vdir,
        ...meta,
        draft: exists(path.join(vdir, 'draft.mp4')),
        final: exists(path.join(vdir, 'final.mp4')),
        checked: exists(path.join(vdir, 'check.json')),
      };
    });
}

export function newVersion(projectDir, edit, meta = {}) {
  const versions = listVersions(projectDir);
  const n = versions.length ? Number(versions.at(-1).id.slice(1)) + 1 : 1;
  const id = `v${String(n).padStart(3, '0')}`;
  const dir = ensureDir(path.join(projectDir, 'versions', id));
  writeJson(path.join(dir, 'edit.json'), edit);
  writeJson(path.join(dir, 'meta.json'), { created: nowIso(), ...meta });
  touch(projectDir);
  return { id, dir };
}

export function loadVersion(projectDir, id) {
  const versions = listVersions(projectDir);
  const v = id ? versions.find((x) => x.id === id) : versions.at(-1);
  if (!v)
    throw new Error(id ? `No version ${id} in this project.` : 'This project has no cut yet. Run "hasami cut" first.');
  return { ...v, edit: readJson(path.join(v.dir, 'edit.json')), check: readJson(path.join(v.dir, 'check.json'), null) };
}

// ---------- notes ----------

export function loadNotes(projectDir) {
  return readJson(path.join(projectDir, 'notes.json'), []);
}

export function addNote(
  projectDir,
  { text, t = null, version = null, scope = 'video', range = null, region = null, kind = 'note' }
) {
  const notes = loadNotes(projectDir);
  const note = {
    id: `n${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`,
    text:
      String(text || '')
        .trim()
        .slice(0, 2000) ||
      (kind === 'love'
        ? 'I love this. Keep it, and do more like it.'
        : kind === 'dislike'
          ? 'I do not like this.'
          : ''),
    kind: ['love', 'dislike'].includes(kind) ? kind : 'note',
    range:
      Array.isArray(range) && range.length === 2 && Number(range[1]) > Number(range[0])
        ? [Math.max(0, Number(range[0])), Number(range[1])]
        : null,
    region:
      Array.isArray(region) && region.length === 4 && region.every((n) => Number.isFinite(Number(n)))
        ? region.map((n) => Math.min(1, Math.max(0, Number(n))))
        : null,
    t: t === null || t === undefined || t === '' ? null : Math.max(0, Number(t) || 0),
    version,
    scope: scope === 'style' ? 'style' : 'video',
    status: 'open',
    at: nowIso(),
  };
  if (!note.text) throw new Error('A note needs some text.');
  notes.push(note);
  writeJson(path.join(projectDir, 'notes.json'), notes);
  return note;
}

export function updateNotes(projectDir, fn) {
  const notes = loadNotes(projectDir).map(fn).filter(Boolean);
  writeJson(path.join(projectDir, 'notes.json'), notes);
  return notes;
}
