// The music beds that ship with Hasami (music/library.json, all CC0) and how one is chosen for a video: by the style's
// moods, never a bed the person's recent videos used (knowledge/AUTHENTIC.md), and never over their own music file.
import fs from 'node:fs';
import path from 'node:path';
import { exists, ROOT, readJson } from './util.js';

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
