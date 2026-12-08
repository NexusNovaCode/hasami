import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { registry, setupPrompt } from '../src/capabilities.js';
import { exportEdl } from '../src/edl.js';
import { mergeStyle, outputWords, validateEdit } from '../src/plan.js';
import { SCENE_TYPES, validateScenes } from '../src/scenes.js';
import { eventsFromScenes, placeSfx, SFX_NAMES, sfxFile, writeKit } from '../src/sfx.js';
import { estimateWords, LOCAL_MODEL, splitPauses, spokenText, voiceOptions } from '../src/tts.js';

const media = {
  'scenes-1.mp4': {
    kind: 'video',
    duration: 20,
    width: 1080,
    height: 1920,
    hasAudio: false,
    rel: 'media/scenes-1.mp4',
  },
  'narration-1.wav': { kind: 'audio', duration: 20, width: 0, height: 0, hasAudio: true, rel: 'media/narration-1.wav' },
  'logo.png': { kind: 'image', duration: 0, width: 400, height: 400, hasAudio: false, rel: 'media/logo.png' },
};

test('validateScenes fills the whole length with no gaps', () => {
  const { scenes } = validateScenes(
    [
      { type: 'statement', at: 6, text: 'Second' },
      { type: 'title', at: 1, text: 'First' },
      { type: 'globe', at: 12 },
    ],
    20,
    media
  );
  assert.equal(scenes[0].at, 0);
  assert.deepEqual(
    scenes.map((s) => s.type),
    ['title', 'statement', 'globe']
  );
  for (let i = 0; i < scenes.length - 1; i++)
    assert.equal(Math.round((scenes[i].at + scenes[i].dur) * 100), Math.round(scenes[i + 1].at * 100));
  const last = scenes.at(-1);
  assert.equal(Math.round((last.at + last.dur) * 100), 2000);
});

test('validateScenes never trusts an unknown type or a missing picture', () => {
  const { scenes, findings } = validateScenes(
    [
      { type: 'hologram', at: 0, text: 'x' },
      { type: 'image', at: 5, src: 'nope.png', label: 'A thing' },
      { type: 'image', at: 10, src: 'logo.png' },
    ],
    20,
    media
  );
  assert.ok(scenes.every((s) => SCENE_TYPES.includes(s.type)));
  assert.equal(scenes[0].type, 'statement');
  assert.equal(scenes[1].type, 'statement');
  assert.equal(scenes[2].type, 'image');
  assert.ok(findings.some((f) => f.code === 'unknown_scene'));
  assert.ok(findings.some((f) => f.code === 'scene_image'));
});

test('validateScenes gives an empty plan something to show and flags walls of text', () => {
  assert.equal(validateScenes([], 10).scenes.length, 1);
  const long = Array.from({ length: 40 }, (_, i) => `word${i}`).join(' ');
  assert.ok(
    validateScenes([{ type: 'statement', at: 0, text: long }], 10).findings.some((f) => f.code === 'too_much_text')
  );
});

test('estimateWords spreads the words over the narration in order', () => {
  const words = estimateWords('Hello there. This is a test, of timing!', 8);
  assert.equal(words.length, 8);
  assert.equal(words[0].s, 0);
  for (let i = 1; i < words.length; i++) assert.ok(words[i].s >= words[i - 1].e - 0.001);
  assert.ok(words.at(-1).e <= 8.001);
  // A full stop leaves a longer gap than a plain word.
  assert.ok(words[2].s - words[1].e > words[4].s - words[3].e);
});

test('a narration track is validated and its words become the captions', () => {
  const style = mergeStyle({});
  const { edit, findings } = validateEdit(
    { clips: [{ src: 'scenes-1.mp4', in: 0, out: 20 }], voice: { src: 'narration-1.wav' } },
    media,
    style
  );
  assert.equal(findings.filter((f) => f.level === 'error').length, 0);
  assert.deepEqual(edit.voice, { src: 'narration-1.wav', at: 0, gain_db: 0 });
  const words = outputWords(edit, { 'narration-1.wav': { words: [{ w: 'Hi', s: 1, e: 1.4 }] } });
  assert.equal(words.length, 1);
  assert.equal(words[0].s, 1);
  const bad = validateEdit(
    { clips: [{ src: 'scenes-1.mp4', in: 0, out: 20 }], voice: { src: 'missing.wav' } },
    media,
    style
  );
  assert.ok(bad.findings.some((f) => f.code === 'voice_source'));
});

test('exportEdl writes one event per footage clip with matching lengths', () => {
  const m = {
    'talk.mp4': { kind: 'video', duration: 30, width: 1920, height: 1080, hasAudio: true, rel: 'media/talk.mp4' },
  };
  const { edit } = validateEdit(
    {
      clips: [
        { src: 'talk.mp4', in: 2, out: 4 },
        { src: 'talk.mp4', in: 10, out: 13, note: 'payoff' },
      ],
    },
    m,
    mergeStyle({})
  );
  const edl = exportEdl(edit, m, 'Test');
  assert.match(edl, /^TITLE: Test/);
  const events = edl.split('\n').filter((l) => /^\d{3} /.test(l));
  assert.equal(events.length, 2);
  assert.match(events[0], /00:00:02:00 00:00:04:00 00:00:00:00 00:00:02:00$/);
  assert.match(events[1], /00:00:10:00 00:00:13:00 00:00:02:00 00:00:05:00$/);
  assert.match(edl, /\* COMMENT: payoff/);
});

test('every tool in the registry is complete, and its setup request holds no secret', () => {
  const items = registry();
  assert.ok(items.length > 10);
  const ids = new Set();
  for (const x of items) {
    for (const k of ['id', 'group', 'name', 'gives', 'tip']) assert.ok(x[k], `${x.id || '?'} is missing ${k}`);
    assert.ok(!ids.has(x.id), `duplicate id ${x.id}`);
    ids.add(x.id);
    const prompt = setupPrompt(x);
    assert.ok(prompt.includes(x.name));
    assert.ok(!/sk-[A-Za-z0-9]{10,}/.test(prompt));
  }
});

test('pause marks in a script become held silences and never reach the voice or the captions', () => {
  const parts = splitPauses('It does not know. [pause 0.7] It guesses. [pause 9] [pause 0.2] Very well.');
  assert.deepEqual(
    parts.map((p) => p.text),
    ['It does not know.', 'It guesses.', 'Very well.']
  );
  assert.equal(parts[0].pause, 0.7);
  assert.equal(parts[1].pause, 6.2); // a long pause is capped at 6 s; a second mark right after adds to it
  assert.equal(parts[2].pause, 0);
  assert.equal(spokenText('One. [pause 0.5] Two.'), 'One. Two.');
  assert.deepEqual(splitPauses('  '), []);
});

test('every voice says what it costs, and the local model is pinned by checksum', () => {
  const opts = voiceOptions();
  assert.ok(opts.some((o) => o.id === 'local') && opts.some((o) => o.id === 'system'));
  for (const o of opts) assert.ok(o.name && o.cost && o.quality, o.id);
  for (const o of opts.filter((x) => x.key)) assert.ok(o.where, `${o.id} says where to get its key`);
  for (const f of LOCAL_MODEL.files) {
    assert.match(f.sha256, /^[0-9a-f]{64}$/);
    assert.match(f.url, /^https:\/\/github\.com\//);
    assert.ok(f.bytes > 1e6);
  }
});

test('sound effects follow what happens on screen, the stronger event wins, and nothing gets crowded', () => {
  const scenes = [
    { type: 'title', at: 0, dur: 2 },
    { type: 'object', at: 2, dur: 3, callouts: ['a', 'b'], times: [2.05, 3.4] },
    { type: 'bars', at: 5, dur: 3, items: [1, 2, 3] },
    { type: 'statement', at: 8, dur: 3 },
  ];
  const cues = placeSfx(eventsFromScenes(scenes, 11));
  const kinds = cues.map((c) => c.kind);
  assert.equal(kinds[0], 'open');
  assert.ok(kinds.includes('payoff'));
  assert.equal(kinds.filter((k) => k === 'item').length, 3);
  // The label at 2.05 s collides with the object arriving at 2.0 s and loses; the one at 3.4 s stays.
  assert.equal(kinds.filter((k) => k === 'label').length, 1);
  for (const c of cues) {
    assert.ok(c.at >= 0 && c.gain_db < -10);
    assert.match(c.src, /^sfx-[a-z-]+\.wav$/);
  }
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].at >= cues[i - 1].at);
  const busy = Array.from({ length: 40 }, (_, i) => ({ kind: 'item', at: i * 0.2 }));
  assert.ok(placeSfx(busy, { density: 6 }).length <= 12);
});

test('the sound kit is written as real sound files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-sfx-'));
  try {
    const files = writeKit(dir);
    assert.equal(files.length, SFX_NAMES.length);
    for (const f of files) {
      const buf = fs.readFileSync(path.join(dir, f));
      assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
      assert.ok(buf.length > 3000);
    }
    assert.equal(sfxFile('whoosh_long'), 'sfx-whoosh-long.wav');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
