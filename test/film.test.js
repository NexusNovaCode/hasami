import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { isFootage } from '../src/ffmpeg.js';
import { checkFilm, cueTime, filmScenes } from '../src/film.js';
import { scriptSeconds } from '../src/tts.js';
import { ROOT } from '../src/util.js';

const words =
  'Monday morning. The Louvre is closed. A man in a white smock stops in front of one small painting. He lifts it off the wall and walks away.'
    .split(' ')
    .map((w, i) => ({ w, s: i * 0.4, e: i * 0.4 + 0.3 }));
const guide = fs.readFileSync(path.join(ROOT, 'knowledge', 'film.md'), 'utf8');
const example = () => JSON.parse(guide.match(/```json\n([\s\S]*?)```/)[1]);

test('the filming guide names everything a plan may call', () => {
  const code = fs.readFileSync(path.join(ROOT, 'film', 'direct.py'), 'utf8');
  const guide = fs.readFileSync(path.join(ROOT, 'knowledge', 'film.md'), 'utf8');
  const lists = code.slice(code.indexOf('HERE = {}'), code.indexOf('DOES = '));
  const names = [...lists.matchAll(/\(\w+, '([^']+)'\)/g)].flatMap((m) => m[1].split(' '));
  assert.ok(names.length > 80);
  const inner = ['glide', 'loft', 'piece']; // for scenes written by hand
  assert.deepEqual(
    names.filter((n) => !inner.includes(n) && !new RegExp(`\\b${n}\\b`).test(guide)),
    []
  );
});

test('the length of a script counts its words and its pauses', () => {
  const s = Array(80).fill('word').join(' ');
  assert.equal(scriptSeconds(`${s} [pause 1.5] ${s}`, 160), 61.5);
});

test('what Hasami made itself is not footage', () => {
  for (const n of ['scenes-1.mp4', 'graphic-593f85d891.mp4', 'narration-1.wav', 'photo.jpg'])
    assert.equal(isFootage(n), false, n);
  for (const n of ['holiday.mp4', 'scenes from home.mov', 'graphic-novel.mp4']) assert.equal(isFootage(n), true, n);
});

test('the example in the filming guide is a plan Hasami accepts', () => {
  assert.deepEqual(checkFilm(example(), words, 11.5), []);
});

test('a cue is found by what is said, whatever its punctuation', () => {
  assert.equal(cueTime('start', words), 0);
  assert.equal(cueTime({ when: 'louvre is closed' }, words), 1.2000000000000002);
  assert.equal(cueTime({ when: 'closed', plus: -0.5 }, words).toFixed(2), '1.50');
  assert.equal(cueTime({ when: 'never said' }, words), null);
  assert.equal(cueTime({ sec: 2 }, words), 2);
});

test('a plan with cues nobody says, or shots too short, is sent back with the reason', () => {
  const p = example();
  p.places[0].shots[1].on = { when: 'the guard' };
  assert.match(checkFilm(p, words, 11.5).join(' '), /never says/);
  p.places[0].shots[1].on = { sec: 0.5 };
  assert.match(checkFilm(p, words, 11.5).join(' '), /lasts 0.5 s/);
  assert.deepEqual(checkFilm({}, words, 11.5), ['There is no "places" list.']);
});

test('a film plan of your own needs a filmed story to change', async () => {
  const { applyFilm } = await import('../src/create.js');
  const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-film-'));
  await assert.rejects(applyFilm(dir, example(), { look: true }));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('shots, sounds and the air of a place land where they belong', () => {
  const p = example();
  p.places.push({
    place: 'street',
    air: 'quiet street',
    shots: [{ name: 'out', on: { when: 'walks away' }, at: [0, 0, 1], look: [0, 1, 1] }],
  });
  const s = filmScenes(p, words, 14);
  assert.deepEqual(
    s.map((x) => x.name),
    ['hook', 'hands', 'out']
  );
  assert.equal(s[1].sounds.length, 1);
  assert.equal(s[0].airs.seconds, s[2].at);
  assert.equal(s[1].airs, undefined);
  assert.equal(s[2].airs.find, 'quiet street');
});

test('the director calls only what is on its lists', () => {
  const code = fs.readFileSync(path.join(ROOT, 'film', 'direct.py'), 'utf8');
  assert.ok(!/\b(eval|exec|__import__|subprocess|os\.system)\b/.test(code));
  // everything the guide offers can be called
  const listed = code.slice(code.indexOf('HERE = {}'), code.indexOf('FETCHED'));
  const offered = guide
    .slice(guide.indexOf('## What can be called'), guide.indexOf('**People.**'))
    .match(/\b[a-z_]+(?=\()/g);
  for (const name of new Set(offered.filter((n) => n !== 'name')))
    assert.match(listed, new RegExp(`\\b${name}\\b`), `${name} is in the guide only`);
});
