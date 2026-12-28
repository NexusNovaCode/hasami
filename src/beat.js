// What a piece of music does over time: its loudness, its beat, and where in it a video should start so that a strong
// beat lands on the moment that matters. Plain signal work on a small mono copy; nothing leaves the computer.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ffmpeg } from './ffmpeg.js';

const RATE = 11025;
const HOP = 128; // 11.6 ms a step
const STEP = HOP / RATE;

/** Read up to `max` seconds of a file as mono samples. */
export async function readMono(file, { max = 420, signal } = {}) {
  const raw = path.join(os.tmpdir(), `hasami-beat-${process.pid}-${Math.random().toString(36).slice(2)}.f32`);
  try {
    await ffmpeg(['-i', file, '-t', String(max), '-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', raw], {
      signal,
    });
    const b = fs.readFileSync(raw);
    return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length - (b.length % 4))));
  } finally {
    fs.rmSync(raw, { force: true });
  }
}

/** { seconds, bpm, steady, beats: [s], level: [dB of each second], onset } of mono samples at 11025 Hz. */
export function listen(x) {
  const n = Math.floor(x.length / HOP);
  const low = new Float64Array(n),
    all = new Float64Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    let a = 0,
      b = 0;
    for (let j = i * HOP; j < (i + 1) * HOP; j++) {
      lp += 0.085 * (x[j] - lp); // about 150 Hz: the kick and the bass
      a += lp * lp;
      b += x[j] * x[j];
    }
    low[i] = Math.log10(a / HOP + 1e-7);
    all[i] = Math.log10(b / HOP + 1e-7);
  }
  // how much louder each step is than the moment before it: hits stand up, held notes do not
  const onset = new Float64Array(n);
  for (let i = 4; i < n; i++)
    onset[i] =
      Math.max(0, low[i] - (low[i - 2] + low[i - 4]) / 2) + 0.7 * Math.max(0, all[i] - (all[i - 2] + all[i - 4]) / 2);
  const level = [];
  const per = Math.round(1 / STEP);
  for (let s = 0; (s + 1) * per <= n; s++) {
    let e = 0;
    for (let i = s * per; i < (s + 1) * per; i++) e += 10 ** all[i];
    level.push(10 * Math.log10(e / per + 1e-9));
  }
  const mean = onset.reduce((a, b) => a + b, 0) / Math.max(1, n);
  const o = Float64Array.from(onset, (v) => v - mean);
  const zero = o.reduce((a, v) => a + v * v, 0) || 1;
  let best = { lag: 0, r: 0, weighed: 0 };
  for (let lag = Math.round(60 / 170 / STEP); lag <= Math.round(60 / 55 / STEP); lag++) {
    let r = 0;
    for (let i = lag; i < n; i++) r += o[i] * o[i - lag];
    r /= zero;
    const bpm = 60 / (lag * STEP);
    const weighed = r * Math.exp(-0.5 * (Math.log2(bpm / 100) / 0.9) ** 2); // between a half and a double, the middle one
    if (weighed > best.weighed) best = { lag, r, weighed };
  }
  // the beats: from the best phase, each next one the strongest step near where it is due
  const beats = [];
  const steady = best.r > 0.12;
  if (steady) {
    let phase = 0,
      top = -1;
    for (let p = 0; p < best.lag; p++) {
      let sum = 0;
      for (let i = p; i < n; i += best.lag) sum += onset[i];
      if (sum > top) [phase, top] = [p, sum];
    }
    const slack = Math.max(1, Math.round(best.lag * 0.08));
    for (let at = phase; at < n; ) {
      let hit = at;
      for (let i = Math.max(0, at - slack); i <= Math.min(n - 1, at + slack); i++) if (onset[i] > onset[hit]) hit = i;
      beats.push(hit * STEP);
      at = Math.round(hit * 0.3 + at * 0.7 + best.lag);
    }
  }
  return {
    seconds: x.length / RATE,
    bpm: steady ? Math.round(60 / (best.lag * STEP)) : null,
    steady,
    beats,
    level,
    onset,
  };
}

/**
 * Where to start the music so a strong beat lands on `moment` (a second of the video), in a part of the track that is
 * playing properly for the whole video. A track with no beat only gets the second part.
 */
export function startFor(heard, duration, moment = null) {
  const { level, beats, onset, seconds } = heard;
  if (seconds <= duration + 0.5 || !level.length) return 0;
  const loud = [...level].sort((a, b) => b - a)[Math.floor(level.length * 0.2)];
  const strength = (t) => {
    const c = Math.round(t / STEP);
    let m = 0;
    for (let i = Math.max(0, c - 3); i <= Math.min(onset.length - 1, c + 3); i++) m = Math.max(m, onset[i]);
    return m;
  };
  const strongest = beats.reduce((m, b) => Math.max(m, strength(b)), 1e-9);
  const tries =
    moment != null && beats.length
      ? beats.map((b) => ({ at: b - moment, hit: strength(b) / strongest }))
      : level.map((_, s) => ({ at: s, hit: 0 }));
  let best = { at: 0, score: Number.NEGATIVE_INFINITY };
  for (const { at, hit } of tries) {
    if (at < 0 || at + duration > seconds - 0.3) continue;
    const part = level.slice(Math.floor(at), Math.ceil(at + duration));
    const thin = part.reduce((a, v) => a + Math.max(0, loud - 9 - v), 0) / part.length; // seconds with little in them
    const quietOpen = Math.max(0, loud - 8 - (level[Math.floor(at)] ?? -60)) * 0.25;
    // the video wants music that grows: quieter before the moment than after it
    const cut = Math.max(1, Math.round(moment ?? duration / 2));
    const mean = (a) => (a.length ? a.reduce((x, v) => x + v, 0) / a.length : 0);
    const grows =
      moment != null ? Math.max(-3, Math.min(3, mean(part.slice(cut)) - mean(part.slice(0, cut)))) * 0.3 : 0;
    const score = hit * 3 - thin - quietOpen + grows - at * 0.001;
    if (score > best.score) best = { at, score };
  }
  return Math.round(Math.max(0, best.at) * 1000) / 1000;
}
