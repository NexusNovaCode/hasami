// The edit plan: one small JSON file a person or a model can read and change.
// Everything after the plan is code, so the same plan always renders the same video.
import { clamp, round } from './util.js';

export const EDIT_VERSION = 1;

export const DEFAULT_STYLE = {
  name: 'default',
  feeling: '',
  format: { width: 1080, height: 1920, fps: 30 },
  cut: { tightness: 'medium', max_pause: 0.45, pad: 0.07, fillers: ['um', 'uh', 'erm', 'uhm', 'mm', 'hmm'] },
  pace: { max_still: 3.0, target_seconds: [15, 90] },
  zoom: { punch: 1.15 },
  captions: {
    enabled: true,
    max_words: 4,
    max_seconds: 2.8,
    font: '',
    size: 0.05,
    y: 0.7,
    color: '#FFFFFF',
    accent: '#FFD84D',
    outline: '#000000',
    outline_width: 0.0035,
    shadow: 0.002,
    uppercase: false,
    bold: true,
    pop: true,
  },
  titles: { font: '', size: 0.062, y: 0.15, color: '#FFFFFF', outline: '#000000' },
  music: { under: 10, duck: true },
  audio: { target_lufs: -14, true_peak: -1.5 },
};

export function mergeStyle(style = {}) {
  const out = structuredClone(DEFAULT_STYLE);
  for (const [k, v] of Object.entries(style || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = { ...out[k], ...v };
    } else if (v !== undefined && v !== null) {
      out[k] = v;
    }
  }
  return out;
}

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

function normZoom(z) {
  if (z && typeof z === 'object') {
    const from = clamp(num(z.from, 1), 1, 3);
    const to = clamp(num(z.to, from), 1, 3);
    return from === to ? from : { from, to };
  }
  return clamp(num(z, 1), 1, 3);
}

/**
 * Check a plan against the media it names and return a clean copy.
 * sources: { key: { path, kind, duration, width, height, hasAudio } }
 * Findings with level "error" mean the plan cannot be rendered.
 */
export function validateEdit(input, sources, style = DEFAULT_STYLE) {
  // No prototype, so a model naming a source "constructor" or "toString" finds nothing.
  sources = Object.assign(Object.create(null), sources);
  const findings = [];
  const add = (level, code, message) => findings.push({ level, code, message });
  const edit = {
    version: EDIT_VERSION,
    title: String(input?.title || '').slice(0, 200),
    format: {
      width: Math.round(num(input?.format?.width, style.format.width) / 2) * 2,
      height: Math.round(num(input?.format?.height, style.format.height) / 2) * 2,
      fps: clamp(num(input?.format?.fps, style.format.fps), 12, 60),
    },
    sources: {},
    clips: [],
    overlays: [],
    titles: [],
    backdrop: [],
    background: { blur: 0 },
    sfx: [],
    voice: null,
    captions: {
      enabled: input?.captions?.enabled ?? style.captions.enabled,
      emphasis: Array.isArray(input?.captions?.emphasis) ? input.captions.emphasis.map(String).slice(0, 200) : [],
      replace: input?.captions?.replace && typeof input.captions.replace === 'object' ? input.captions.replace : {},
    },
    music: null,
  };
  if (edit.format.width < 160 || edit.format.height < 160 || edit.format.width > 4096 || edit.format.height > 4096) {
    add('error', 'bad_format', 'Frame size must be between 160 and 4096 pixels each way.');
  }
  const fps = edit.format.fps;
  const frame = 1 / fps;
  const q = (t) => Math.round(t * fps) / fps;

  (Array.isArray(input?.clips) ? input.clips : []).forEach((c, i) => {
    const src = sources[c?.src];
    const label = `clip ${i + 1}`;
    if (!src)
      return add(
        'error',
        'clip_source',
        `${label}: unknown source "${c?.src}". Use a file name from the project's media.`
      );
    edit.sources[c.src] = src.rel;
    if (src.kind === 'audio')
      return add('error', 'clip_source', `${label}: "${c.src}" has no picture. Use it as music or a sound instead.`);
    const isImage = src.kind === 'image';
    let a = num(c.in, 0);
    let b = num(c.out, isImage ? a + 3 : src.duration);
    if (!isImage) {
      a = clamp(a, 0, Math.max(0, src.duration - frame));
      b = clamp(b, 0, src.duration);
    }
    if (b - a < 0.2)
      return add('warn', 'clip_too_short', `${label}: under 0.2 s after clamping to the source, dropped.`);
    const clip = {
      id: String(c.id || `c${i + 1}`),
      src: c.src,
      in: round(a),
      out: round(b),
      zoom: normZoom(c.zoom),
      focus: [clamp(num(c.focus?.[0], 0.5), 0, 1), clamp(num(c.focus?.[1], 0.5), 0, 1)],
      fit: c.fit === 'blur' ? 'blur' : 'cover',
      volume: clamp(num(c.volume, 1), 0, 4),
    };
    if (c.note) clip.note = String(c.note).slice(0, 300);
    edit.clips.push(clip);
  });
  if (!edit.clips.length) add('error', 'no_clips', 'The plan keeps no footage. It needs at least one clip.');

  // Output timeline: clips play back to back, each a whole number of frames.
  let t = 0;
  for (const clip of edit.clips) {
    const dur = Math.max(frame * 6, q(clip.out - clip.in));
    clip.out = round(clip.in + dur);
    clip.t0 = round(t);
    t += dur;
    clip.t1 = round(t);
  }
  const total = round(t);

  (Array.isArray(input?.overlays) ? input.overlays : []).forEach((o, i) => {
    const src = sources[o?.src];
    const label = `overlay ${i + 1}`;
    const key = o?.src;
    if (!src)
      return add(
        'warn',
        'overlay_source',
        `${label}: "${key}" is not in the project's media, left out. Ask for the file or add it.`
      );
    if (src.kind === 'audio') return add('warn', 'overlay_source', `${label}: "${key}" is audio only, left out.`);
    const at = clamp(q(num(o.at, 0)), 0, Math.max(0, total - 0.3));
    let dur = q(num(o.dur, 2.5));
    const from = Math.max(0, num(o.in, 0));
    if (src.kind === 'video') dur = Math.min(dur, Math.max(0.3, src.duration - from));
    dur = Math.min(dur, total - at);
    if (dur < 0.3) return add('warn', 'overlay_too_short', `${label}: under 0.3 s, left out.`);
    edit.sources[key] = edit.sources[key] || src.rel;
    edit.overlays.push({
      id: String(o.id || `o${i + 1}`),
      src: key,
      at: round(at),
      dur: round(dur),
      in: round(from),
      layout: ['full', 'top', 'bottom', 'pip'].includes(o.layout) ? o.layout : 'full',
      focus: [clamp(num(o.focus?.[0], 0.5), 0, 1), clamp(num(o.focus?.[1], 0.5), 0, 1)],
      hideCaptions: Boolean(o.hide_captions ?? o.hideCaptions),
      ...(o.depth === 'behind' ? { depth: 'behind' } : {}),
      ...(o.note ? { note: String(o.note).slice(0, 300) } : {}),
    });
  });
  edit.overlays.sort((x, y) => x.at - y.at);

  (Array.isArray(input?.titles) ? input.titles : []).forEach((ti, i) => {
    const text = String(ti?.text || '').trim();
    if (!text) return;
    const at = clamp(num(ti.at, 0), 0, Math.max(0, total - 0.4));
    const dur = clamp(num(ti.dur, 2), 0.4, total - at);
    edit.titles.push({
      id: String(ti.id || `t${i + 1}`),
      text: text.slice(0, 120),
      at: round(at),
      dur: round(dur),
      pos: ['top', 'center', 'bottom'].includes(ti.pos) ? ti.pos : 'top',
    });
  });

  // Big words behind the speaker (they need a matte; without one the render leaves them out and says so).
  (Array.isArray(input?.backdrop) ? input.backdrop : []).slice(0, 40).forEach((b, i) => {
    const text = String(b?.text || '').trim();
    if (!text) return;
    if (text.split(/\s+/).length > 3)
      add(
        'warn',
        'backdrop_long',
        `backdrop ${i + 1}: "${text}" is more than three words; a backdrop word is one key word.`
      );
    const at = clamp(num(b.at, 0), 0, Math.max(0, total - 0.4));
    edit.backdrop.push({
      text: text.split(/\s+/).slice(0, 3).join(' ').slice(0, 40),
      at: round(at),
      dur: round(clamp(num(b.dur, 1.6), 0.4, total - at)),
      ...(/^#[0-9a-f]{6}$/i.test(b.color || '') ? { color: b.color } : {}),
      ...(Number.isFinite(Number(b.y)) ? { y: clamp(Number(b.y), 0.05, 0.6) } : {}),
    });
  });
  edit.background = { blur: clamp(num(input?.background?.blur, 0), 0, 1) };

  (Array.isArray(input?.sfx) ? input.sfx : []).forEach((s, i) => {
    const src = sources[s?.src];
    if (!src?.hasAudio)
      return add('warn', 'sfx_source', `sound ${i + 1}: "${s?.src}" is missing or has no audio, left out.`);
    edit.sources[s.src] = edit.sources[s.src] || src.rel;
    edit.sfx.push({ src: s.src, at: round(clamp(num(s.at, 0), 0, total)), gain_db: clamp(num(s.gain_db, -8), -40, 6) });
  });

  if (input?.music?.src) {
    const src = sources[input.music.src];
    if (!src?.hasAudio) add('warn', 'music_source', `Music "${input.music.src}" is missing or has no audio, left out.`);
    else {
      edit.sources[input.music.src] = edit.sources[input.music.src] || src.rel;
      edit.music = {
        src: input.music.src,
        // how far under the voice it sits, in dB, measured when the video is made (render.js)
        under: clamp(num(input.music.under, num(style.music.under, 10)), 3, 30),
        duck: input.music.duck ?? style.music.duck,
        in: Math.max(0, num(input.music.in, 0)),
      };
      // [from, to]: the music holds its breath there, up to two seconds, and lands again at `to`
      const [a, b] = Array.isArray(input.music.hush) ? input.music.hush.map(Number) : [];
      if (a >= 0 && b - a >= 0.25 && b - a <= 2.5 && b < total) edit.music.hush = [round(a), round(b)];
    }
  }
  // A narration track: the voice of a video made from words. It plays over the clips from the start.
  if (input?.voice?.src) {
    const src = sources[input.voice.src];
    if (!src?.hasAudio) add('error', 'voice_source', `The narration "${input.voice.src}" is missing or has no sound.`);
    else {
      edit.sources[input.voice.src] = src.rel;
      edit.voice = {
        src: input.voice.src,
        at: round(clamp(num(input.voice.at, 0), 0, total)),
        gain_db: clamp(num(input.voice.gain_db, 0), -20, 12),
      };
    }
  }
  if (input?.notes_for_user) edit.notes_for_user = String(input.notes_for_user).slice(0, 2000);
  edit.duration = total;
  return { edit, findings };
}

/** Move every cut that lands inside a word to the nearest gap, with a little padding (no chopped words). */
export function snapToWords(edit, transcripts, pad = 0.07) {
  let moved = 0;
  // Two clips that meet at one source time are a change of framing inside a stretch, not a cut.
  // They must keep meeting at one time, or a word plays twice (or goes missing).
  const joined = edit.clips.map((c, i) => {
    const next = edit.clips[i + 1];
    return Boolean(next && next.src === c.src && Math.abs(next.in - c.out) < 0.12);
  });
  edit.clips.forEach((clip, i) => {
    const words = transcripts[clip.src]?.words;
    if (!words?.length) return;
    const start = joined[i - 1] ? edit.clips[i - 1].out : snapEdge(words, clip.in, 'in', pad);
    let end = snapEdge(words, clip.out, 'out', pad);
    if (joined[i]) {
      // Put the change between two words: the gap nearest to where it was asked for.
      const t = clip.out;
      const inside = words.find((w) => t > w.s && t < w.e);
      end = inside ? (t - inside.s < inside.e - t ? inside.s : inside.e) : t;
    }
    if (end - start >= 0.2) {
      if (Math.abs(start - clip.in) > 0.005 || Math.abs(end - clip.out) > 0.005) moved++;
      clip.in = round(Math.max(0, start));
      clip.out = round(end);
    } else if (joined[i]) {
      // Too short to stand alone: let the next clip start where this one would have.
      edit.clips[i + 1].in = clip.in;
      clip.out = clip.in;
    }
  });
  edit.clips = edit.clips.filter((c) => c.out - c.in >= 0.2);
  return moved;
}

function snapEdge(words, t, side, pad) {
  // Find the word this time falls inside, if any.
  const i = words.findIndex((w) => t > w.s + 0.01 && t < w.e - 0.01);
  if (i === -1) {
    // In a gap: just keep clear of the neighbours.
    const next = words.find((w) => w.s >= t - 0.01);
    const prev = [...words].reverse().find((w) => w.e <= t + 0.01);
    if (side === 'in' && next) return Math.max(prev ? prev.e + 0.01 : 0, Math.min(t, next.s - pad));
    if (side === 'out' && prev) return Math.min(next ? next.s - 0.01 : Infinity, Math.max(t, prev.e + pad));
    return t;
  }
  const w = words[i];
  const firstHalf = t - w.s < (w.e - w.s) / 2;
  if (side === 'in') {
    // Start before this word (keep it) or before the next one (drop it).
    const target = firstHalf ? w : words[i + 1];
    if (!target) return w.e;
    const prev = words[words.indexOf(target) - 1];
    return Math.max(prev ? (prev.e + target.s) / 2 : 0, target.s - pad);
  }
  const target = firstHalf ? words[i - 1] : w;
  if (!target) return w.s;
  const next = words[words.indexOf(target) + 1];
  return Math.min(next ? (target.e + next.s) / 2 : Infinity, target.e + pad);
}

/** The words the viewer will hear, placed on the output timeline. */
export function outputWords(edit, transcripts) {
  const out = [];
  if (edit.voice) {
    for (const w of transcripts[edit.voice.src]?.words || []) {
      const s = w.s + edit.voice.at;
      if (s < edit.duration)
        out.push({ w: w.w, s: round(s), e: round(Math.min(edit.duration, w.e + edit.voice.at)), clip: 'voice' });
    }
    return out;
  }
  for (const clip of edit.clips) {
    const words = transcripts[clip.src]?.words;
    if (!words) continue;
    for (const w of words) {
      const mid = (w.s + w.e) / 2;
      if (mid < clip.in || mid > clip.out) continue;
      const s = clamp(clip.t0 + (w.s - clip.in), clip.t0, clip.t1);
      const e = clamp(clip.t0 + (w.e - clip.in), s + 0.04, clip.t1);
      out.push({ w: w.w, s: round(s), e: round(e), clip: clip.id });
    }
  }
  return out;
}

const SMALL = new Set([
  'a',
  'an',
  'the',
  'to',
  'of',
  'for',
  'and',
  'or',
  'but',
  'that',
  'in',
  'on',
  'at',
  'is',
  'my',
  'your',
  'with',
]);

/** Split the heard words into caption beats: a few words, ending at punctuation or a pause. */
export function buildCaptions(words, edit, style) {
  const caps = style.captions;
  if (!edit.captions.enabled || !words.length) return [];
  const maxWords = Math.max(1, caps.max_words || 4);
  const maxSec = caps.max_seconds || 2.8;
  const replace = Object.fromEntries(
    Object.entries(edit.captions.replace || {}).map(([k, v]) => [k.toLowerCase(), String(v)])
  );
  const emph = new Set((edit.captions.emphasis || []).map((w) => bare(w)));
  const covered = (t) =>
    edit.overlays.some((o) => o.layout === 'full' && o.hideCaptions && t >= o.at && t < o.at + o.dur);
  const beats = [];
  let cur = [];
  const flush = () => {
    if (cur.length) beats.push(cur);
    cur = [];
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = cur[cur.length - 1];
    if (prev && (w.s - prev.e > 0.45 || (w.clip !== prev.clip && w.s - prev.e > 0.2) || w.e - cur[0].s > maxSec))
      flush();
    cur.push(w);
    const text = w.w.trim();
    const sentenceEnd = /[.!?]["')\]]?$/.test(text);
    const comma = /[,;:]$/.test(text);
    const next = words[i + 1];
    if (sentenceEnd || (comma && cur.length >= 3)) flush();
    else if (cur.length >= maxWords) {
      // Do not strand a small word at the end of a beat when the next word could carry it.
      if (maxWords >= 3 && SMALL.has(bare(text)) && next && cur.length > 1) {
        cur.pop();
        flush();
        cur.push(w);
      } else flush();
    }
  }
  flush();
  // A beat that would only flash by joins the one after it.
  for (let i = 0; i < beats.length - 1; i++) {
    const b = beats[i];
    const nx = beats[i + 1];
    const shown = nx[0].s - b[0].s;
    const ends = /[.!?]["')\]]?$/.test(b[b.length - 1].w.trim());
    if (shown < 0.3 && !ends && nx[0].s - b[b.length - 1].e < 0.3 && b.length + nx.length <= maxWords + 1) {
      beats.splice(i, 2, [...b, ...nx]);
      i--;
    }
  }
  const events = [];
  beats.forEach((beat, i) => {
    const start = beat[0].s;
    const nextStart = beats[i + 1]?.[0].s ?? Infinity;
    const end = Math.min(nextStart, beat[beat.length - 1].e + 0.35, edit.duration);
    if (end - start < 0.12 || covered(start)) return;
    const parts = beat.map((w) => {
      let text = w.w.trim();
      const key = bare(text);
      if (replace[key]) text = text.replace(new RegExp(escapeRe(stripPunct(text)), 'i'), replace[key]);
      return { text: caps.uppercase ? text.toUpperCase() : text, emph: emph.has(key) || emph.has(bare(text)) };
    });
    events.push({ at: round(start), dur: round(end - start), parts });
  });
  return events;
}

function stripPunct(s) {
  return s.replace(/^[^\p{L}\p{N}$€£%]+|[^\p{L}\p{N}%]+$/gu, '');
}
function bare(s) {
  return stripPunct(String(s)).toLowerCase();
}
function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * A first cut with no model: keep speech, drop long pauses and filler sounds.
 * It is the fine cut only (dead air). Deciding what content earns its place needs a reader.
 */
export function autoCut(transcript, source, style, srcKey = 'a') {
  const words = transcript?.words || [];
  const cut = style.cut;
  if (!words.length) return [{ id: 'c1', src: srcKey, in: 0, out: source.duration }];
  const fillers = new Set(cut.fillers || []);
  const kept = words.filter((w) => !fillers.has(bare(w.w)));
  const maxPause =
    cut.tightness === 'none' ? Infinity : cut.tightness === 'tight' ? Math.min(cut.max_pause, 0.3) : cut.max_pause;
  const pad = cut.pad ?? 0.07;
  const runs = [];
  let run = null;
  for (const w of kept) {
    if (run && w.s - run.e <= maxPause) run.e = w.e;
    else {
      if (run) runs.push(run);
      run = { s: w.s, e: w.e };
    }
  }
  if (run) runs.push(run);
  const clips = [];
  runs.forEach((r, i) => {
    const prevEnd = runs[i - 1]?.e ?? 0;
    const nextStart = runs[i + 1]?.s ?? source.duration;
    // Keep a breath before and a slightly longer tail after: a cut right on the word feels abrupt.
    const a = Math.max((prevEnd + r.s) / 2, r.s - pad);
    const b = Math.min((r.e + nextStart) / 2, r.e + pad * 2);
    if (b - a >= 0.25)
      clips.push({
        id: `c${clips.length + 1}`,
        src: srcKey,
        in: round(Math.max(0, a)),
        out: round(Math.min(source.duration, b)),
      });
  });
  return clips.length ? clips : [{ id: 'c1', src: srcKey, in: 0, out: source.duration }];
}

/** A plain-text view of a transcript the model can cut by: numbered phrases with times. */
export function phrases(transcript) {
  const words = transcript?.words || [];
  const out = [];
  let cur = [];
  const flush = () => {
    if (!cur.length) return;
    out.push({
      n: out.length + 1,
      s: round(cur[0].s, 2),
      e: round(cur[cur.length - 1].e, 2),
      text: cur.map((w) => w.w.trim()).join(' '),
    });
    cur = [];
  };
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (prev && w.s - prev.e > 0.6) flush();
    cur.push(w);
    if (/[.!?]["')\]]?$/.test(w.w.trim()) || cur.length >= 22) flush();
  }
  flush();
  return out;
}
