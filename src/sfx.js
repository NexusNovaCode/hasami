// Sound effects with nothing to download and no licence to check: every sound is made here, from arithmetic.
// One part makes the sounds (a small kit of whooshes, pops, ticks, risers and hits).
// The other part decides where they go: each thing that happens on screen is a candidate, the stronger
// event wins when two collide, and no stretch of the video gets crowded.
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, exists, ROOT, readJson } from './util.js';

// Recorded-quality versions that ship in sounds/ (earshot, MIT, made by code). Each project draws its own variant,
// so two videos do not share one whoosh. A sound with no match here is made by the arithmetic kit below.
const RECORDED = {
  whoosh: ['e_whoosh_crisp', 'e_whoosh_tight', 'e_whoosh_whip', 'e_whoosh_sleeve'],
  whoosh_long: ['e_whoosh_cape', 'e_whoosh_gust', 'e_whoosh_jet', 'e_whoosh_thump'],
  swish: ['e_swish_soft', 'e_swish_flick', 'e_swish_bright'],
  pop: ['e_pop_0', 'e_pop_2', 'e_pop_4'],
  tick: ['e_tap_soft', 'e_tap_glass'],
};
let bank = null;
/** The shipped sound for a kit name and a project's variant, or null. */
export function recorded(name, variant) {
  if (variant === undefined || variant === null || !RECORDED[name]) return null;
  bank ||= readJson(path.join(ROOT, 'sounds', 'sounds.json'), { sounds: {} }).sounds;
  const id = RECORDED[name][Math.abs(Math.trunc(variant)) % RECORDED[name].length];
  const s = bank[id];
  const file = s && path.join(ROOT, 'sounds', s.file);
  return s && exists(file) ? { ...s, path: file } : null;
}

const RATE = 48000;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Noise through a band that sweeps: the body of every whoosh. f(p) is the centre frequency over the sound's life. */
function sweptNoise(n, f, q, seed) {
  const r = rng(seed);
  const out = new Float32Array(n);
  let low = 0;
  let band = 0;
  for (let i = 0; i < n; i++) {
    const g = 2 * Math.sin((Math.PI * Math.min(f(i / n), RATE / 6.5)) / RATE);
    const high = r() * 2 - 1 - low - q * band;
    band += g * high;
    low += g * band;
    out[i] = band;
  }
  return out;
}
const bell = (p, peak = 0.5, sharp = 2) => Math.sin(Math.PI * p ** (Math.log(0.5) / Math.log(peak))) ** sharp;

// name: { seconds, sync (where its peak is, in seconds), db (level against the voice), make(i, n, p) or buffer }
const KIT = {
  whoosh: {
    seconds: 0.55,
    sync: 0.3,
    db: -17,
    build: (n) => {
      const a = sweptNoise(n, (p) => 250 + 3600 * bell(p, 0.55, 1.4), 0.55, 11);
      return a.map((v, i) => v * bell(i / n, 0.55, 2.2) * 0.9);
    },
  },
  whoosh_long: {
    seconds: 0.95,
    sync: 0.6,
    db: -18,
    build: (n) => {
      const a = sweptNoise(n, (p) => 180 + 2600 * bell(p, 0.63, 1.2), 0.5, 23);
      return a.map((v, i) => v * bell(i / n, 0.63, 2.4) * 0.9);
    },
  },
  swish: {
    seconds: 0.26,
    sync: 0.12,
    db: -19,
    build: (n) => {
      const a = sweptNoise(n, (p) => 900 + 5200 * bell(p, 0.45, 1), 0.7, 37);
      return a.map((v, i) => v * bell(i / n, 0.45, 2.5) * 0.7);
    },
  },
  pop: {
    seconds: 0.14,
    sync: 0.004,
    db: -16,
    build: (n) => {
      let ph = 0;
      return Float32Array.from({ length: n }, (_, i) => {
        const t = i / RATE;
        ph += (2 * Math.PI * (230 + 520 * Math.exp(-t * 60))) / RATE;
        return Math.sin(ph) * Math.exp(-t * 34) * Math.min(1, i / 40) * 0.9;
      });
    },
  },
  tick: {
    seconds: 0.07,
    sync: 0.002,
    db: -20,
    build: (n) => {
      const r = rng(5);
      return Float32Array.from({ length: n }, (_, i) => {
        const t = i / RATE;
        return (
          (Math.sin(2 * Math.PI * 2900 * t) * 0.6 + (r() * 2 - 1) * 0.4 * Math.exp(-t * 900)) *
          Math.exp(-t * 95) *
          Math.min(1, i / 12)
        );
      });
    },
  },
  rise: {
    seconds: 0.9,
    sync: 0.86,
    db: -20,
    build: (n) => {
      const a = sweptNoise(n, (p) => 300 + 5200 * p * p, 0.4, 51);
      let ph = 0;
      return a.map((v, i) => {
        const p = i / n;
        ph += (2 * Math.PI * (160 + 760 * p * p)) / RATE;
        return (v * 0.55 + Math.sin(ph) * 0.3) * p * p * Math.min(1, (n - i) / 900);
      });
    },
  },
  thud: {
    seconds: 0.5,
    sync: 0.012,
    db: -13,
    build: (n) => {
      const r = rng(9);
      let ph = 0;
      let lp = 0;
      return Float32Array.from({ length: n }, (_, i) => {
        const t = i / RATE;
        ph += (2 * Math.PI * (46 + 70 * Math.exp(-t * 22))) / RATE;
        lp += 0.06 * (r() * 2 - 1 - lp);
        return (Math.sin(ph) * Math.exp(-t * 8.5) + lp * 2.2 * Math.exp(-t * 40)) * Math.min(1, i / 60) * 0.95;
      });
    },
  },
  chime: {
    seconds: 0.9,
    sync: 0.005,
    db: -21,
    build: (n) =>
      Float32Array.from({ length: n }, (_, i) => {
        const t = i / RATE;
        return (
          (Math.sin(2 * Math.PI * 1318.5 * t) * 0.5 +
            Math.sin(2 * Math.PI * 1975.5 * t) * 0.28 +
            Math.sin(2 * Math.PI * 2637 * t) * 0.14) *
          Math.exp(-t * 5.5) *
          Math.min(1, i / 90) *
          0.8
        );
      }),
  },
};
export const SFX_NAMES = Object.keys(KIT);
export const sfxFile = (name) => `sfx-${name.replace(/_/g, '-')}.wav`;

function wav(samples) {
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  const k = peak > 0 ? 0.89 / peak : 1;
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++)
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i] * k)) * 32767), 44 + i * 2);
  return buf;
}

/** Write the sounds a plan uses into a project's media folder. Returns the file names. */
export function writeKit(mediaDir, names = SFX_NAMES, variant = null) {
  ensureDir(mediaDir);
  const out = [];
  for (const name of new Set(names)) {
    if (!KIT[name]) continue;
    const file = path.join(mediaDir, sfxFile(name));
    const rec = recorded(name, variant);
    if (fs.existsSync(file)) {
      /* already made for this project */
    } else if (rec) fs.copyFileSync(rec.path, file);
    else fs.writeFileSync(file, wav(KIT[name].build(Math.round(KIT[name].seconds * RATE))));
    out.push(sfxFile(name));
  }
  return out;
}

// What on screen earns a sound, strongest first. "big" events keep more room around them.
const RANK = ['open', 'reveal', 'object', 'cut', 'payoff', 'count', 'heat', 'item', 'label'];
const SOUND = {
  open: 'thud',
  reveal: 'thud',
  object: 'whoosh_long',
  cut: 'whoosh',
  payoff: 'chime',
  count: 'rise',
  heat: 'rise',
  item: 'pop',
  label: 'tick',
};
const BIG = new Set(['open', 'reveal', 'object', 'cut', 'payoff']);
const THINGS = new Set(['object', 'globe', 'network', 'bars', 'particles']);
const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

/**
 * Every moment in a list of scenes that could carry a sound. `reveals` are the narrator's pauses ({start, end}):
 * each one lands with a low hit as the silence starts, the way a score marks a reveal.
 * A whoosh on every cut sounds like a slideshow, so only a cut into another world (words to a real thing, or one
 * thing to another) gets one; the cuts between two text scenes stay quiet.
 */
export function eventsFromScenes(scenes, duration, reveals = [], { cuts = 'world' } = {}) {
  const ev = [];
  scenes.forEach((s, i) => {
    const last = i === scenes.length - 1;
    const prev = scenes[i - 1];
    if (i === 0) ev.push({ kind: 'open', at: 0.05 });
    else if (last && ['statement', 'title', 'quote'].includes(s.type)) ev.push({ kind: 'payoff', at: s.at + 0.15 });
    else if (cuts === 'none') {
      /* the style wants quiet cuts */
    } else if (THINGS.has(s.type) && (!THINGS.has(prev.type) || prev.type !== s.type || prev.kind !== s.kind))
      ev.push({ kind: 'object', at: s.at });
    else if (cuts === 'every' || THINGS.has(s.type) !== THINGS.has(prev.type)) ev.push({ kind: 'cut', at: s.at });
    if (s.type === 'number') ev.push({ kind: 'count', at: s.at + 1.0 });
    if (s.type === 'bars')
      (s.items || []).slice(0, 6).forEach((_, k) => ev.push({ kind: 'item', at: s.at + 0.35 + k * 0.16 + 0.55 }));
    if (s.type === 'bullets' || s.type === 'flow')
      (s.times || []).forEach((t) => Number.isFinite(Number(t)) && ev.push({ kind: 'item', at: Number(t) }));
    if (s.type === 'object') {
      (s.callouts || [])
        .slice(0, 4)
        .forEach((_, k) => ev.push({ kind: 'label', at: Number(s.times?.[k]) || s.at + 0.8 + k * 0.9 }));
      for (const p of (Array.isArray(s.parts) ? s.parts : []).slice(0, 24)) {
        if (!p || typeof p !== 'object') continue;
        if (Number.isFinite(num(p.show)) && num(p.show) > s.at + 0.2) ev.push({ kind: 'item', at: num(p.show) });
        if (Number.isFinite(num(p.glow))) ev.push({ kind: 'item', at: num(p.glow) });
        if (p.label && Number.isFinite(num(p.label_at))) ev.push({ kind: 'label', at: num(p.label_at) });
      }
      if (Number.isFinite(num(s.heat))) ev.push({ kind: 'heat', at: num(s.heat) });
    }
    if (s.type === 'compare') ev.push({ kind: 'item', at: s.at + 0.5 }, { kind: 'item', at: s.at + 1.1 });
  });
  for (const r of reveals) ev.push({ kind: 'reveal', at: r.start + 0.04 });
  return ev.filter((e) => e.at >= 0 && e.at < duration - 0.15);
}

/**
 * Choose the sounds: stronger events win a collision, and no 10 seconds holds more than `density` of them.
 * Returns cues for the plan: [{ src, at, gain_db, kind }]. `at` is where the file starts, so its peak lands on the event.
 */
export function placeSfx(events, { density = 8, gain_db = 0, seed = 1, variant = null } = {}) {
  const r = rng(seed);
  const sorted = [...events].sort((a, b) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind) || a.at - b.at);
  const kept = [];
  for (const e of sorted) {
    const gap = (o) => (BIG.has(e.kind) && BIG.has(o.kind) ? 0.45 : 0.16);
    if (kept.some((o) => Math.abs(o.at - e.at) < gap(o))) continue;
    if (kept.filter((o) => Math.abs(o.at - e.at) < 5).length >= density) continue;
    kept.push(e);
  }
  let whooshes = 0;
  return kept
    .sort((a, b) => a.at - b.at)
    .map((e) => {
      // Cuts alternate between the two short whooshes so the ear does not hear one sound on repeat.
      const name = e.kind === 'cut' ? (whooshes++ % 2 ? 'swish' : 'whoosh') : SOUND[e.kind];
      const k = KIT[name];
      const sync = recorded(name, variant)?.anchor ?? k.sync;
      return {
        src: sfxFile(name),
        name,
        kind: e.kind,
        at: Math.max(0, Math.round((e.at - sync) * 1000) / 1000),
        gain_db: Math.round((k.db + gain_db + (r() - 0.5)) * 10) / 10,
      };
    });
}
