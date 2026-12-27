// A music bed made from arithmetic, for a video from words that has no music file. Nothing to download, no licence
// to check, the same notes every time for the same narration.
//
// What it is (borrowed from how a film score is built under narration):
//   - a pad: a slow minor progression (i, VI, III, VII), soft detuned saw voices through a low-pass filter, wide;
//   - a drone: the chord's root two octaves down, and a faint fifth high up that breathes;
//   - a pulse: soft plucked chord tones on the eighth note, so the bed moves forward. It drops out in every pause
//     the narrator takes and comes back on the next downbeat: the pause lands, and the return lifts the next line;
//   - reveals: every pause in the voice (a silence of `reveal_gap` seconds or more) gets a swell into it.
// The voice always wins: the renderer ducks the bed under every word and the whole mix is levelled afterwards.
import fs from 'node:fs';

const RATE = 48000;
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
// i VI III VII in A minor (tension, wonder), or I V vi IV in C major (warm, upbeat), voiced close; `bass` is the root
// two octaves down. A style picks with "music": { "score": { "mood": "major" } }.
const PROGRESSIONS = {
  minor: [
    { notes: [57, 60, 64], bass: 33 },
    { notes: [57, 60, 65], bass: 29 },
    { notes: [55, 60, 64], bass: 36 },
    { notes: [55, 59, 62], bass: 31 },
  ],
  major: [
    { notes: [55, 60, 64], bass: 36 },
    { notes: [55, 59, 62], bass: 31 },
    { notes: [57, 60, 64], bass: 33 },
    { notes: [57, 60, 65], bass: 29 },
  ],
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The reveals in a narration: its longest silences of at least `gap` seconds, after the first second. A slow voice rests
 * after every sentence, so only the longest count: about one in ten seconds, four seconds or more apart.
 */
export function findReveals(words = [], { gap = 0.5, duration = Infinity } = {}) {
  const out = [];
  for (let i = 1; i < words.length; i++) {
    const a = Number(words[i - 1].e ?? words[i - 1].end),
      b = Number(words[i].s ?? words[i].start);
    if (Number.isFinite(a) && Number.isFinite(b) && b - a >= gap && a > 1 && b < duration)
      out.push({ start: a, end: b });
  }
  const end = Number(words.at(-1)?.e ?? words.at(-1)?.end) || 0;
  const kept = [];
  for (const r of [...out].sort((x, y) => y.end - y.start - (x.end - x.start)))
    if (kept.length < Math.max(1, Math.round(end / 10)) && kept.every((k) => Math.abs(k.start - r.start) >= 4))
      kept.push(r);
  return kept.sort((x, y) => x.start - y.start);
}

/**
 * The bed as stereo samples. opts: { duration, words, seed, bpm, transpose, reveal_gap }.
 * Returns { left, right, reveals, bpm }.
 */
export function makeScore({
  duration,
  words = [],
  seed = 1,
  bpm = 96,
  mood = 'minor',
  transpose = 0,
  reveal_gap = 0.5,
} = {}) {
  const PROGRESSION = PROGRESSIONS[mood] || PROGRESSIONS.minor;
  bpm = Math.min(160, Math.max(50, Number(bpm) || 96));
  const n = Math.max(1, Math.round(duration * RATE));
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const reveals = findReveals(words, { gap: reveal_gap, duration });
  const beat = 60 / bpm;
  const chordSec = beat * 8; // two bars of 4/4 per chord
  const r = rng(seed);
  const tr = Math.round(transpose);

  // How much the bed swells, and where the pulse is silent, at time t.
  const swell = (t) => {
    let g = 1;
    for (const v of reveals) {
      if (t > v.start - 1.6 && t <= v.start) g = Math.max(g, 1 + 0.6 * ((t - (v.start - 1.6)) / 1.6) ** 2);
      else if (t > v.start && t < v.end) g = Math.max(g, 1.6);
      else if (t >= v.end && t < v.end + 0.8) g = Math.max(g, 1.6 - 0.6 * ((t - v.end) / 0.8));
    }
    return g;
  };
  // Silent until the hook has landed, and through each pause until the first downbeat after the voice returns.
  const pulseOff = (t) =>
    t < Math.min(2.2, duration * 0.08) || reveals.some((v) => t > v.start - 0.05 && t < Math.ceil(v.end / beat) * beat);

  // Pad and drone, chord by chord, each faded in and out across its neighbours.
  const chords = Math.ceil(duration / chordSec) + 1;
  for (let c = 0; c < chords; c++) {
    const ch = PROGRESSION[c % PROGRESSION.length];
    const t0 = c * chordSec - 1.2,
      t1 = (c + 1) * chordSec + 1.2;
    const i0 = Math.max(0, Math.floor(t0 * RATE)),
      i1 = Math.min(n, Math.ceil(t1 * RATE));
    const voices = [];
    for (const note of ch.notes)
      for (const cents of [-7, 6])
        voices.push({ f: midi(note + tr) * 2 ** (cents / 1200), ph: r(), pan: cents < 0 ? 0.3 : 0.7, k: 0.06 });
    const bass = { f: midi(ch.bass + tr), ph: 0 };
    const air = { f: midi(ch.notes[0] + tr + 31), ph: 0 };
    let lpL = 0,
      lpL2 = 0,
      lpR = 0,
      lpR2 = 0;
    for (let i = i0; i < i1; i++) {
      const t = i / RATE;
      const env = Math.min(1, (t - t0) / 1.2, (t1 - t) / 1.2);
      if (env <= 0) continue;
      const e = env * env * (3 - 2 * env);
      let sl = 0,
        sr = 0;
      for (const v of voices) {
        v.ph += v.f / RATE;
        v.ph -= Math.floor(v.ph);
        const saw = 2 * v.ph - 1;
        sl += saw * v.k * (1 - v.pan);
        sr += saw * v.k * v.pan;
      }
      // A two-pole low-pass whose cutoff breathes slowly: the pad opens a little and closes again.
      const cut = 650 + 380 * (0.5 + 0.5 * Math.sin((2 * Math.PI * t) / (chordSec * 2))) + 300 * (swell(t) - 1);
      const k = 2 * Math.sin((Math.PI * cut) / RATE);
      lpL += k * (sl - lpL);
      lpL2 += k * (lpL - lpL2);
      lpR += k * (sr - lpR);
      lpR2 += k * (lpR - lpR2);
      bass.ph += bass.f / RATE;
      air.ph += air.f / RATE;
      const low = Math.sin(2 * Math.PI * bass.ph) * 0.16 + Math.sin(4 * Math.PI * bass.ph) * 0.03;
      const hi = Math.sin(2 * Math.PI * air.ph) * 0.012 * (0.5 + 0.5 * Math.sin((2 * Math.PI * t) / 5.3));
      const g = e * swell(t);
      L[i] += (lpL2 + low + hi) * g;
      R[i] += (lpR2 + low + hi * 0.8) * g;
    }
  }

  // The pulse: one soft plucked chord tone per eighth note, walking up and down the chord.
  const eighth = beat / 2;
  const pattern = [0, 1, 2, 1, 0, 2, 1, 2];
  for (let k = 0; k * eighth < duration; k++) {
    const t0 = k * eighth;
    if (pulseOff(t0)) continue;
    const ch = PROGRESSION[Math.floor(t0 / chordSec) % PROGRESSION.length];
    const f = midi(ch.notes[pattern[k % 8]] + tr + 12);
    const accent = k % 8 === 0 ? 1 : k % 2 === 0 ? 0.75 : 0.55;
    const pan = 0.35 + (0.3 * ((k * 3) % 5)) / 4;
    const i0 = Math.floor(t0 * RATE),
      len = Math.min(n - i0, Math.round(0.42 * RATE));
    let ph = 0;
    for (let j = 0; j < len; j++) {
      const t = j / RATE;
      ph += f / RATE;
      const v =
        (Math.sin(2 * Math.PI * ph) + 0.25 * Math.sin(4 * Math.PI * ph)) *
        Math.exp(-t * 9) *
        Math.min(1, j / 90) *
        0.07 *
        accent;
      L[i0 + j] += v * (1 - pan);
      R[i0 + j] += v * pan;
    }
  }

  // The last two seconds settle on the first chord's root and fade away.
  const fade = Math.min(2, duration * 0.2);
  for (let i = Math.floor((duration - fade) * RATE); i < n; i++) {
    const g = Math.max(0, (duration - i / RATE) / fade);
    L[i] *= g * g;
    R[i] *= g * g;
  }
  return { left: L, right: R, reveals, bpm };
}

/** Write stereo samples as a 16-bit WAV, the peak at -1 dBFS. */
export function writeStereoWav(file, left, right, { level = true } = {}) {
  let peak = 0;
  for (let i = 0; i < left.length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const k = level && peak > 0 ? 0.891 / peak : 1;
  const n = left.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, left[i] * k)) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, right[i] * k)) * 32767), 46 + i * 4);
  }
  fs.writeFileSync(file, buf);
  return file;
}
