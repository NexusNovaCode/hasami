// The finish check: what a program can measure, so nobody says "done" on a broken file.
// Rule ids (H1, C2, A4 ...) point at knowledge/CRAFT.md.
import fs from 'node:fs';
import path from 'node:path';
import { ffmpegLog, probe } from './ffmpeg.js';
import { buildCaptions, outputWords } from './plan.js';
import { exists, round, writeJson } from './util.js';

function parseLoudness(log) {
  const sum = log.slice(log.lastIndexOf('Summary:'));
  const i = sum.match(/I:\s*(-?[\d.]+) LUFS/);
  const tp = sum.match(/Peak:\s*(-?[\d.]+) dBFS/);
  return { lufs: i ? Number(i[1]) : null, peak: tp ? Number(tp[1]) : null };
}

function parseRanges(log, startKey, endKey) {
  const out = [];
  const re = new RegExp(`${startKey}[:=]\\s*(-?[\\d.]+)[\\s\\S]*?${endKey}[:=]\\s*(-?[\\d.]+)`, 'g');
  let m;
  while ((m = re.exec(log))) out.push({ s: Number(m[1]), e: Number(m[2]) });
  return out;
}

/** Places where the same four or more words come back within twelve words and eight seconds: how a restart sounds. */
export function saidTwice(words) {
  const bare = words.map((w) => w.w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, ''));
  const out = [];
  for (let i = 0; i + 8 <= bare.length; i++) {
    for (let j = i + 4; j <= i + 12 && j + 4 <= bare.length; j++) {
      let n = 0;
      while (i + n < j && j + n < bare.length && bare[i + n] && bare[i + n] === bare[j + n]) n++;
      if (n < 4 || words[j].s - words[i].s > 8) continue;
      const said = words.slice(i, i + n);
      out.push({ text: said.map((w) => w.w).join(' '), first: words[i].s, s: words[j].s });
      i = j - 1; // go on from the second time, so a line said three times is named twice
      break;
    }
  }
  return out;
}

/** Checks on the plan alone (no file needed). */
export function checkPlan(edit, ctx) {
  const findings = [];
  const add = (level, rule, code, message, t = null) =>
    findings.push({ level, rule, code, message, ...(t !== null ? { t: round(t, 2) } : {}) });
  const style = ctx.style;
  const words = outputWords(edit, ctx.transcripts || {});
  const hasSpeech = words.length > 0;

  // Length against what the style says it makes.
  const [lo, hi] = style.pace.target_seconds || [0, Infinity];
  if (edit.duration < lo)
    add(
      'warn',
      'S2',
      'short_for_style',
      `The cut is ${edit.duration.toFixed(1)} s; this style aims for ${lo} to ${hi} s.`
    );
  if (edit.duration > hi)
    add(
      'warn',
      'S2',
      'long_for_style',
      `The cut is ${edit.duration.toFixed(1)} s; this style aims for ${lo} to ${hi} s. One idea per video: what can go?`
    );

  // Hook: the first word lands at once.
  if (hasSpeech && words[0].s > 0.5)
    add(
      'warn',
      'H4',
      'slow_start',
      `The first word lands at ${words[0].s.toFixed(2)} s. Start within half a second.`,
      0
    );
  const firstTitle = edit.titles.find((t) => t.at < 3);
  if (firstTitle && firstTitle.text.split(/\s+/).length > 5)
    add(
      'warn',
      'H3',
      'hook_text_long',
      'The opening text has more than five words. It has to read in a glance.',
      firstTitle.at
    );
  if (edit.overlays[0]?.at === 0 && edit.overlays[0].layout === 'full' && hasSpeech)
    add(
      'info',
      'V1',
      'opens_on_a_picture',
      'The video opens on a picture, not the speaker. Fine for narration; for a talking head, meet the person first.',
      0
    );

  // Cuts that land inside a word.
  for (const clip of edit.clips) {
    const tw = edit.voice ? null : ctx.transcripts?.[clip.src]?.words;
    if (!tw) continue;
    for (const [edge, t] of [
      ['in', clip.in],
      ['out', clip.out],
    ]) {
      const hit = tw.find((w) => t > w.s + 0.03 && t < w.e - 0.03);
      if (hit)
        add(
          'warn',
          'C2',
          'cut_inside_word',
          `Clip ${clip.id} ${edge === 'in' ? 'starts' : 'ends'} inside the word "${hit.w}".`,
          edge === 'in' ? clip.t0 : clip.t1
        );
    }
  }

  // The same stretch of footage played twice in a row.
  for (let i = 1; i < edit.clips.length; i++) {
    const a = edit.clips[i - 1];
    const b = edit.clips[i];
    if (a.src === b.src && b.in >= a.in && b.in < a.out - 0.08)
      add(
        'warn',
        'C0a',
        'repeated_footage',
        `Clips ${a.id} and ${b.id} overlap in the source by ${(a.out - b.in).toFixed(2)} s, so a moment plays twice.`,
        b.t0
      );
  }

  // A line said twice in a row: a false start or a second take the cut kept.
  for (const r of edit.voice ? [] : saidTwice(words))
    add(
      'info',
      'C1',
      'said_twice',
      `"${r.text}" is said twice within a few seconds (${r.first.toFixed(1)} s and ${r.s.toFixed(1)} s). If it is a false start, cut the first one; if it is on purpose, keep it.`,
      r.first
    );

  // Punch-ins: a small change of scale reads as a mistake.
  for (let i = 1; i < edit.clips.length; i++) {
    const a = edit.clips[i - 1];
    const b = edit.clips[i];
    if (a.src !== b.src) continue;
    const za = typeof a.zoom === 'object' ? a.zoom.to : a.zoom;
    const zb = typeof b.zoom === 'object' ? b.zoom.from : b.zoom;
    const change = Math.max(za, zb) / Math.min(za, zb) - 1;
    if (change > 0.02 && change < 0.14)
      add(
        'warn',
        'C6',
        'weak_punch',
        `The framing changes by only ${(change * 100).toFixed(0)} percent between ${a.id} and ${b.id}. Make it 15 percent or more, or keep it the same.`,
        b.t0
      );
  }

  // Something changes on screen often enough.
  const changes = new Set([0, edit.duration]);
  edit.clips.forEach((c, i) => {
    const prev = edit.clips[i - 1];
    const sameFrame =
      prev && prev.src === c.src && JSON.stringify(prev.zoom) === JSON.stringify(c.zoom) && typeof c.zoom !== 'object';
    if (!sameFrame || !ctx.transcripts?.[c.src]) changes.add(c.t0);
    if (typeof c.zoom === 'object') for (let t = c.t0; t < c.t1; t += 1) changes.add(t);
  });
  edit.overlays.forEach((o) => {
    changes.add(o.at);
    changes.add(o.at + o.dur);
    const moving = ctx.sources[o.src]?.kind !== 'video';
    if (moving) for (let t = o.at; t < o.at + o.dur; t += 1) changes.add(t);
  });
  edit.titles.forEach((t) => changes.add(t.at));
  const captions = buildCaptions(words, edit, style);
  captions.forEach((c) => changes.add(c.at));
  const sorted = [...changes].sort((a, b) => a - b);
  const maxStill = style.pace.max_still;
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i] - sorted[i - 1];
    if (gap > maxStill + 0.05)
      add(
        'warn',
        'V6',
        'nothing_changes',
        `Nothing new on screen for ${gap.toFixed(1)} s (this style allows ${maxStill} s). Add a picture, a change of framing, or cut.`,
        sorted[i - 1]
      );
  }

  // Captions people can read.
  for (const c of captions) {
    const text = c.parts.map((p) => p.text).join(' ');
    const cps = text.length / c.dur;
    // Word-by-word captions follow the voice, so judge them by time per word; sentence captions by reading speed.
    const perWord = c.dur / c.parts.length;
    const tooFast = style.captions.max_words <= 5 ? c.dur < 0.25 || perWord < 0.13 : cps > 20 && text.length > 6;
    if (tooFast)
      add(
        'warn',
        'T1',
        'caption_too_fast',
        `"${text}" is on screen for ${c.dur.toFixed(2)} s (${cps.toFixed(0)} characters a second). Too fast to read.`,
        c.at
      );
  }
  if (hasSpeech && !edit.captions.enabled && style.captions.enabled !== false)
    add('info', 'T4', 'no_captions', 'Captions are off. Many people watch muted.');

  // Text on screen is short.
  for (const t of edit.titles)
    if (t.text.split(/\s+/).length > 12)
      add(
        'warn',
        'V4',
        'too_much_text',
        `"${t.text.slice(0, 40)}…" is more than twelve words. Show it, do not write it.`,
        t.at
      );

  // Dead air the cut kept.
  for (let i = 1; i < words.length; i++) {
    const gap = words[i].s - words[i - 1].e;
    if (gap > 1.2 && !edit.overlays.some((o) => o.at <= words[i - 1].e && o.at + o.dur >= words[i].s) && !edit.music) {
      add(
        'info',
        'C1',
        'long_pause',
        `A ${gap.toFixed(1)} s pause with no sound or picture change. Keep it only if it is there on purpose.`,
        words[i - 1].e
      );
    }
  }
  return {
    findings,
    stats: {
      duration: edit.duration,
      clips: edit.clips.length,
      overlays: edit.overlays.length,
      captions: captions.length,
      words: words.length,
      words_per_minute: hasSpeech ? Math.round((words.length / edit.duration) * 60) : 0,
    },
  };
}

/** Checks on a rendered file: black frames, frozen picture, loudness. */
export async function checkFile(file, edit, ctx) {
  const findings = [];
  const add = (level, rule, code, message, t = null) =>
    findings.push({ level, rule, code, message, ...(t !== null ? { t: round(t, 2) } : {}) });
  const info = await probe(file);
  const measured = { duration: round(info.duration, 2), width: info.width, height: info.height };
  if (Math.abs(info.duration - edit.duration) > 0.25)
    add(
      'warn',
      'Q1',
      'length_mismatch',
      `The file is ${info.duration.toFixed(2)} s but the plan is ${edit.duration.toFixed(2)} s.`
    );
  if (!info.hasAudio) add('error', 'A4', 'no_audio', 'The file has no sound track.');

  const log = await ffmpegLog([
    '-i',
    file,
    '-vf',
    `blackdetect=d=0.08:pix_th=0.06,freezedetect=n=-55dB:d=${Math.max(1.5, ctx.style.pace.max_still)}`,
    '-af',
    'ebur128=peak=true',
    '-f',
    'null',
    '-',
  ]);
  for (const b of parseRanges(log, 'black_start', 'black_end')) {
    if (b.s < 0.15)
      add('error', 'H1', 'black_opening', 'The video opens on black. Frame 0 must already show something.', 0);
    else add('error', 'M3', 'black_frame', `Black frames from ${b.s.toFixed(2)} to ${b.e.toFixed(2)} s.`, b.s);
  }
  const freezes = [];
  const fr = /freeze_start:\s*([\d.]+)[\s\S]*?freeze_end:\s*([\d.]+)/g;
  let m;
  while ((m = fr.exec(log))) freezes.push({ s: Number(m[1]), e: Number(m[2]) });
  for (const z of freezes)
    add(
      'warn',
      'V6',
      'frozen_picture',
      `The picture does not move from ${z.s.toFixed(1)} to ${z.e.toFixed(1)} s.`,
      z.s
    );
  const loud = parseLoudness(log);
  measured.lufs = loud.lufs;
  measured.true_peak = loud.peak;
  const target = ctx.style.audio.target_lufs;
  if (loud.lufs !== null && edit.duration >= 3) {
    if (Math.abs(loud.lufs - target) > 1.5)
      add('warn', 'A4', 'loudness_off', `Loudness is ${loud.lufs} LUFS; the target is ${target}.`);
    if (loud.peak !== null && loud.peak > ctx.style.audio.true_peak + 0.6)
      add(
        'warn',
        'A4',
        'peak_high',
        `True peak is ${loud.peak} dBTP; it should stay under ${ctx.style.audio.true_peak}.`
      );
  }
  return { findings, measured };
}

/** The render to judge: whichever of the final and the draft was made last. */
export function newestRender(versionDir) {
  return ['final.mp4', 'draft.mp4']
    .map((n) => path.join(versionDir, n))
    .filter(exists)
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
}

/** Run every check that applies and save check.json beside the version. */
export async function check(edit, ctx, versionDir) {
  const plan = checkPlan(edit, ctx);
  const result = {
    checked: new Date().toISOString(),
    stats: plan.stats,
    findings: [...plan.findings],
    measured: null,
    file: null,
  };
  const file = newestRender(versionDir);
  if (file) {
    const f = await checkFile(file, edit, ctx);
    result.findings.push(...f.findings);
    result.measured = f.measured;
    result.file = path.basename(file);
  }
  const order = { error: 0, warn: 1, info: 2 };
  result.findings.sort((a, b) => order[a.level] - order[b.level] || (a.t ?? 0) - (b.t ?? 0));
  result.ready = !result.findings.some((f) => f.level === 'error');
  writeJson(path.join(versionDir, 'check.json'), result);
  return result;
}
