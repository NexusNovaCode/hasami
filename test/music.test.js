import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { listen, startFor } from '../src/beat.js';
import { ffmpeg, ffmpegPath, probe } from '../src/ffmpeg.js';
import { pickRecordings } from '../src/foley.js';
import { judge, shortlist } from '../src/music.js';
import { mergeStyle, validateEdit } from '../src/plan.js';
import { measureBed, render } from '../src/render.js';

const skip = ffmpegPath() ? false : 'ffmpeg is not installed';

/** A made-up track: a kick every half second (120 BPM), quiet for the first 10 seconds. */
function track(seconds) {
  const R = 11025,
    x = new Float32Array(seconds * R);
  for (let i = 0; i < x.length; i++) {
    const t = i / R,
      b = t % 0.5;
    x[i] =
      (t < 10 ? 0.02 : 0.5) *
      (Math.sin(2 * Math.PI * 60 * b) * Math.exp(-b * 18) + 0.1 * Math.sin(2 * Math.PI * 220 * t));
  }
  return x;
}

test('the beat is heard, and the music starts so a beat lands on the moment', () => {
  const h = listen(track(60));
  assert.ok(h.steady);
  assert.ok(
    [60, 120].some((b) => Math.abs(h.bpm - b) <= 3),
    `heard ${h.bpm}`
  );
  const at = startFor(h, 20, 7.3);
  assert.ok(at >= 9, `skips the empty start, got ${at}`);
  const off = (at + 7.3) % 0.5;
  assert.ok(Math.min(off, 0.5 - off) < 0.05, `a beat is ${off} s from the moment`);
  assert.equal(startFor(h, 70, 5), 0, 'a track shorter than the video plays from its start');
});

test('the music catalogue holds only known composers, and fits a feeling without an AI', () => {
  const all = shortlist({ duration: 0 });
  assert.ok(all.length > 150);
  assert.ok(all.every((t) => t.creator && /^[0-9a-f]{40}$/.test(t.sha1) && t.seconds >= 50));
  const heist = shortlist({ search: ['tense heist'], moods: ['tense'], duration: 45 });
  assert.equal(heist[0].title, 'Patron Saint of Heists');
  const [first] = shortlist({ moods: ['tense'], duration: 200 });
  assert.ok(first.seconds >= 200);
});

test('only free recordings that are called what was asked are used as a sound', () => {
  const r = { license: 'cc0', url: 'https://x.org/a.mp3', duration: 3000, title: 'Door handle', tags: [] };
  const n = (x) => pickRecordings([{ ...r, ...x }], 'door handle', 0.3, 25).length;
  assert.equal(n({}), 1);
  assert.equal(n({ license: 'by' }), 0);
  assert.equal(n({ duration: 90000 }), 0);
  assert.equal(n({ url: 'http://x.org/a.mp3' }), 0);
  assert.equal(n({ title: 'Kitchen' }), 0);
  assert.equal(n({ title: 'Door handle song' }), 0);
});

test('a track full of holes is judged worse than one that plays', () => {
  const full = listen(track(60));
  const holes = { ...full, level: full.level.map((v, i) => (i % 3 ? v : -80)) };
  assert.ok(judge(full, 30) > judge(holes, 30));
});

test('the music is heard: about 10 dB under the voice, however loud the track is', { skip }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-music-'));
  fs.mkdirSync(path.join(dir, 'media'));
  const m = (n) => path.join(dir, 'media', n);
  try {
    await ffmpeg(['-f', 'lavfi', '-i', 'color=c=gray:s=180x320:r=10:d=8', '-pix_fmt', 'yuv420p', m('pic.mp4')]);
    await ffmpeg([
      '-f',
      'lavfi',
      '-i',
      "aevalsrc='0.25*sin(2*PI*300*t)*(0.6+0.4*sin(2*PI*4*t))':d=8:s=48000",
      m('voice.wav'),
    ]);
    for (const [name, vol] of [
      ['music-loud.wav', 0.8],
      ['music-faint.wav', 0.02],
    ])
      await ffmpeg(['-f', 'lavfi', '-i', `aevalsrc='${vol}*sin(2*PI*2000*t)':d=20:s=48000`, m(name)]);
    const media = {};
    for (const n of fs.readdirSync(path.join(dir, 'media'))) {
      const i = await probe(m(n));
      media[n] = { ...i, kind: n.endsWith('mp4') ? 'video' : 'audio', rel: `media/${n}` };
    }
    const style = mergeStyle({ format: { width: 180, height: 320, fps: 10 }, captions: { enabled: false } });
    for (const name of ['music-loud.wav', 'music-faint.wav']) {
      const { edit } = validateEdit(
        { clips: [{ src: 'pic.mp4', in: 0, out: 8 }], voice: { src: 'voice.wav' }, music: { src: name } },
        media,
        style
      );
      const ctx = {
        projectDir: dir,
        sources: media,
        transcripts: {},
        style,
        outDir: path.join(dir, 'out'),
        draft: false,
      };
      const out = await render(edit, ctx);
      assert.ok(await measureBed(edit, ctx));
      const level = async (filter) => {
        const pass = await ffmpeg([
          '-i',
          out.file,
          '-af',
          `${filter},atrim=1:6,volumedetect`,
          '-vn',
          '-f',
          'null',
          '-',
        ]);
        return Number(pass.err.match(/mean_volume: (-?[\d.]+)/)[1]);
      };
      // the voice is a 300 Hz tone and the music a 2 kHz one, so filters tell them apart
      const gap =
        (await level('lowpass=f=600:p=2,lowpass=f=600:p=2')) - (await level('highpass=f=1200:p=2,highpass=f=1200:p=2'));
      assert.ok(gap > 5 && gap < 16, `${name}: the music is ${gap.toFixed(1)} dB under the voice`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
