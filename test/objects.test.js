import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { oneAtATime } from '../src/busy.js';
import { setConfig } from '../src/config.js';
import { aloud, cleanest, cleanSounds, finishTake, placeSounds, soundName } from '../src/foley.js';
import { addModel, listModels, modelPieces, modelsText } from '../src/models.js';
import { cleanParts, METRE, validateScenes } from '../src/scenes.js';
import { writeStereoWav } from '../src/score.js';

process.env.HASAMI_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-objects-'));

/** A tiny .glb with one named piece: a box 1 wide, 2 tall, moved up by 1. */
function glb(extra = {}) {
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'door', mesh: 0, translation: [0, 1, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ componentType: 5126, count: 8, type: 'VEC3', min: [-0.5, -1, -0.1], max: [0.5, 1, 0.1] }],
    ...extra,
  };
  let body = Buffer.from(JSON.stringify(json));
  body = Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4, 32)]);
  const head = Buffer.alloc(20);
  head.write('glTF', 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + body.length, 8);
  head.writeUInt32LE(body.length, 12);
  head.write('JSON', 16);
  return Buffer.concat([head, body]);
}

test('a 3D model is added, listed with its pieces, and never replaced silently', () => {
  const src = path.join(process.env.HASAMI_HOME, 'My Fridge.glb');
  fs.writeFileSync(src, glb());
  assert.equal(addModel(src).name, 'my-fridge');
  assert.throws(() => addModel(src), /already a model/);
  assert.deepEqual(listModels()[0].pieces.door, { min: [-0.5, 0, -0.1], max: [0.5, 2, 0.1] });
  assert.match(modelsText(), /my-fridge: door/);
});

test('a file that is not a model, or that reaches for other files, is refused', () => {
  const bad = path.join(process.env.HASAMI_HOME, 'bad.glb');
  fs.writeFileSync(bad, 'not a model at all, just words');
  assert.throws(() => addModel(bad), /not a \.glb/);
  fs.writeFileSync(bad, glb({ images: [{ uri: 'https://example.com/a.png' }] }));
  assert.throws(() => addModel(bad), /needs other files/);
});

test('a turned piece keeps its true box', () => {
  const q = Math.SQRT1_2;
  const p = modelPieces({
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'a', mesh: 0, rotation: [0, 0, q, q] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ min: [0, 0, 0], max: [2, 1, 1] }],
  });
  assert.deepEqual(p.a, { min: [-1, 0, 0], max: [0, 2, 1] });
});

test('a scene may only name a model and a piece that are there', () => {
  const models = [{ name: 'fridge', pieces: { door: {} } }];
  const f = [];
  const parts = cleanParts(
    [
      { shape: 'model', model: 'fridge', piece: 'door' },
      { shape: 'model', model: 'fridge', piece: 'wing' },
      { shape: 'model', model: '../../secret' },
    ],
    10,
    f,
    { models }
  );
  assert.equal(parts.length, 1);
  assert.equal(f.filter((x) => x.code === 'model_missing').length, 2);
});

test('sizes in metres become the scene units once, and stay put when checked again', () => {
  const scene = {
    type: 'object',
    kind: 'build',
    at: 0,
    units: 'm',
    parts: [{ id: 'a', shape: 'box', size: [1, 1, 1], at: [0, 0.5, 0] }],
  };
  const once = validateScenes([scene], 5).scenes;
  assert.equal(once[0].parts[0].size[0], METRE);
  assert.deepEqual(validateScenes(once, 5).scenes[0].parts, once[0].parts);
});

test('repeats are counted, a part hangs one level deep, and it leaves with what it hangs on', () => {
  const many = Array.from({ length: 10 }, (_, i) => ({
    id: `r${i}`,
    shape: 'cyl',
    repeat: { n: 100, step: [0.01, 0, 0] },
  }));
  const n = cleanParts(many, 10).reduce((s, p) => s + p.repeat.n * p.repeat.n2, 0);
  assert.ok(n <= 410, `${n} pieces`);
  const p = cleanParts(
    [
      { id: 'door', hide: 3 },
      { id: 'handle', on: 'door' },
      { id: 'bolt', on: 'handle' },
      { id: 'x', on: 'x' },
    ],
    10
  );
  assert.equal(p[1].on, 'door');
  assert.equal(p[1].hide, 3);
  assert.equal(p[2].on, undefined);
  assert.equal(p[3].on, undefined);
});

const tone = (from, to, seconds, amp, floor = 0) => {
  const a = Float32Array.from(
    { length: seconds * 48000 },
    (_, i) => (i >= from * 48000 && i < to * 48000 ? amp : floor) * Math.sin(i * 0.06)
  );
  return { left: a, right: a.slice() };
};

test('the cleanest take is kept, a silent one never, and it starts where its sound starts', () => {
  const clean = tone(0.5, 1, 2, 0.5),
    noisy = tone(0.5, 1, 2, 0.5, 0.2);
  assert.equal(cleanest([noisy, clean, tone(0, 0, 2, 0)]), clean);
  assert.equal(cleanest([tone(0, 0, 2, 0)]), null);
  const done = finishTake(clean, 2);
  assert.ok(done.left.length < 0.7 * 48000);
  assert.ok(Math.max(...done.left.slice(0, 4800)) > 0.05);
});

test('a piece that fades is rebuilt as see-through, not only given an opacity', () => {
  const src = fs.readFileSync(new URL('../scenes/stage3d.js', import.meta.url), 'utf8');
  const helper = src.match(/function seeThrough\(m, on\) \{[^}]*\}/)?.[0];
  assert.match(helper || '', /needsUpdate = true/);
  // set while drawing: only through the helper (the others are set once, when a material is made)
  const thin = src.slice(src.indexOf('const thin = '), src.indexOf('o.userData.casts ??='));
  const clear = src.slice(src.indexOf('place.clear = '), src.indexOf('pc.o.visible = a > 0.01'));
  for (const part of [thin, clear]) {
    assert.match(part, /seeThrough\(/);
    assert.doesNotMatch(part, /\.transparent = /);
  }
});

test('a sound is asked for at full strength, and its words stay a sentence', () => {
  assert.equal(aloud('a fridge motor starting with a soft thunk'), 'a fridge motor starting with a thunk');
  assert.equal(aloud('a quiet engine idling, low and steady'), 'an engine idling, low and steady');
  assert.equal(aloud('a quiet kitchen at night with one low hum'), 'a kitchen at night with one low hum');
  assert.equal(aloud('software beeping softly'), 'software beeping');
});

test('sounds are checked, and left out with a reason when there is no sound maker', async () => {
  const s = cleanSounds([{ at: 1, say: ' a  click ' }, { at: 'x', say: 'no' }, { at: 2 }], 5);
  assert.deepEqual(s, [{ at: 1, say: 'a click', seconds: 2, level: -16 }]);
  assert.match(soundName(s[0]), /^sfx-made-a-click-[0-9a-f]{8}\.wav$/);
  const real = globalThis.fetch;
  globalThis.fetch = async () => assert.fail('switched off, so nobody is asked');
  setConfig({ sound: { find: false } });
  try {
    const out = await placeSounds(process.env.HASAMI_HOME, [{ sounds: s }], 5);
    assert.equal(out.cues.length, 0);
    assert.match(out.notes[0], /no sound maker/);
  } finally {
    setConfig({ sound: undefined });
    globalThis.fetch = real;
  }
});

test('without a sound maker a free recording is found, credited and kept, and a full library is not asked again', async () => {
  const wav = path.join(process.env.HASAMI_HOME, 'knock.wav');
  const knock = Float32Array.from({ length: 48000 }, (_, i) => Math.sin(i / 20) * Math.exp(-i / 6000) * 0.6);
  writeStereoWav(wav, knock, knock);
  const real = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = async (url) => {
    if (!String(url).includes('openverse')) return new Response(fs.readFileSync(wav));
    asked++;
    if (asked > 1) return new Response('{}', { status: 429, headers: { 'retry-after': '80000' } });
    const one = { title: 'Door knock', creator: 'Someone', license: 'cc0', url: 'https://x.org/k.wav', duration: 1000 };
    return Response.json({ results: [one] });
  };
  try {
    const project = path.join(process.env.HASAMI_HOME, 'found');
    const get = (say) => placeSounds(project, [{ sounds: [{ at: 1, say, seconds: 1 }] }], 5);
    const { cues } = await get('door knock');
    assert.equal(cues.length, 1);
    assert.ok(fs.existsSync(path.join(project, 'media', cues[0].src)));
    const book = JSON.parse(fs.readFileSync(path.join(process.env.HASAMI_HOME, 'sounds', 'found.json'), 'utf8'));
    assert.equal(book[cues[0].src].licence, 'CC0 1.0');
    assert.equal((await get('glass breaking')).cues.length, 0);
    assert.equal((await get('dog barking')).cues.length, 0);
    assert.equal(asked, 2);
  } finally {
    globalThis.fetch = real;
  }
});

test('one heavy job runs at a time, a dead holder is passed over, and a stop ends the wait', async () => {
  process.env.HASAMI_TURN_FILE = path.join(process.env.HASAMI_HOME, 'turn.json');
  const log = [];
  let waited = 0;
  const job = (n) => () =>
    new Promise((r) => {
      log.push(`${n} in`);
      setTimeout(() => r(log.push(`${n} out`)), 60);
    });
  await Promise.all([1, 2, 3].map((n) => oneAtATime(job(n), { onWait: () => waited++ })));
  for (let i = 0; i < log.length; i += 2) assert.equal(log[i].replace('in', 'out'), log[i + 1]);
  assert.equal(log.length, 6);
  assert.equal(waited, 2);
  assert.equal(fs.existsSync(process.env.HASAMI_TURN_FILE), false);

  await assert.rejects(
    oneAtATime(() => Promise.reject(new Error('broke'))),
    /broke/
  );
  assert.equal(fs.existsSync(process.env.HASAMI_TURN_FILE), false);

  const gone = spawnSync(process.execPath, ['-e', '0']).pid;
  fs.writeFileSync(process.env.HASAMI_TURN_FILE, JSON.stringify({ pid: gone, id: 'x' }));
  assert.equal(await oneAtATime(async () => 'ran'), 'ran');

  fs.writeFileSync(process.env.HASAMI_TURN_FILE, JSON.stringify({ pid: process.pid, id: 'x' }));
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 50);
  await assert.rejects(
    oneAtATime(async () => 'never', { signal: stop.signal }),
    /Stopped/
  );
  fs.rmSync(process.env.HASAMI_TURN_FILE);
});

test('a sound maker that fails says why in words, not with its progress bar', async () => {
  const dir = fs.mkdtempSync(path.join(process.env.HASAMI_HOME, 'p-'));
  fs.mkdirSync(path.join(dir, 'media'));
  const maker = path.join(dir, 'maker.mjs');
  fs.writeFileSync(
    maker,
    'process.stderr.write("CUDA out of memory\\r  2%|2  | 1/50 [00:04<04:01]\\r  4%|4 | 2/50"); process.exitCode = 1;'
  );
  setConfig({ sound: { command: `"${process.execPath}" "${maker}" {list}` } });
  const { cues, notes } = await placeSounds(dir, [{ sounds: [{ at: 1, say: 'a bell', seconds: 1 }] }], 10);
  setConfig({ sound: null });
  assert.equal(cues.length, 0);
  assert.equal(notes[0], 'The sound maker stopped: CUDA out of memory');
});
