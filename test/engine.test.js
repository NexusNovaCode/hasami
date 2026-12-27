import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAss } from '../src/captions.js';
import { checkShots, direct, roleOf, SIZES, sameFraming } from '../src/direct.js';
import { mergeStyle } from '../src/plan.js';
import { safeArea, validateScenes } from '../src/scenes.js';
import { findReveals, makeScore } from '../src/score.js';
import { eventsFromScenes, placeSfx } from '../src/sfx.js';

const obj = (at, extra = {}) => ({
  type: 'object',
  kind: 'build',
  at,
  parts: [{ id: 'body', shape: 'box', size: [2, 1, 1], at: [0, 0.5, 0] }],
  ...extra,
});

test('the director gives every real thing a size and a move, and leaves words alone', () => {
  const { scenes } = validateScenes(
    [
      obj(0),
      { type: 'statement', at: 3, text: 'Words' },
      obj(6),
      { type: 'bars', at: 9, items: [{ label: 'A', value: 1 }] },
    ],
    12
  );
  for (const s of scenes.filter((x) => x.type !== 'statement')) {
    assert.ok(SIZES.includes(s.view.size), `size for ${s.type}`);
    assert.ok(typeof s.view.move === 'string');
    assert.ok(Number.isFinite(s.view.az) && Number.isFinite(s.view.el));
  }
  assert.equal(scenes[0].role, 'hook');
  assert.equal(scenes.at(-1).role, 'payoff');
  assert.ok(!scenes[1].view.size, 'a text scene has no rig');
});

test('two shots of one thing in a row never share a framing (the 30-degree rule)', () => {
  const scenes = direct(Array.from({ length: 6 }, (_, i) => ({ ...obj(i * 3), dur: 3, role: 'detail' })));
  for (let i = 1; i < scenes.length; i++) {
    const a = { subject: 'object:build', size: scenes[i - 1].view.size, az: scenes[i - 1].view.az };
    const b = { subject: 'object:build', size: scenes[i].view.size, az: scenes[i].view.az };
    assert.equal(sameFraming(a, b), false, `shots ${i - 1} and ${i}`);
    assert.notEqual(scenes[i].view.move, scenes[i - 1].view.move, 'never the same move twice running');
  }
  assert.deepEqual(
    checkShots(scenes).filter((f) => f.code === 'same_framing' || f.code === 'same_move'),
    []
  );
});

test('what a plan sets in view wins over the director', () => {
  const [s] = direct([{ ...obj(0), dur: 4, view: { size: 'insert', move: 'tilt', az: 40, target: 'body' } }]);
  assert.equal(s.view.size, 'insert');
  assert.equal(s.view.move, 'tilt');
  assert.equal(s.view.az, 40);
  assert.equal(s.view.target, 'body');
});

test('the shot check names repeats and a slideshow of statements', () => {
  const same = [0, 3, 6].map((at) => ({ ...obj(at), dur: 3, view: { size: 'medium', move: 'push', az: 10, el: 10 } }));
  const codes = checkShots(same).map((f) => f.code);
  assert.ok(codes.includes('same_framing'));
  assert.ok(codes.includes('same_move'));
  const words = [0, 3, 6, 9].map((at, i) => ({ type: i % 2 ? 'title' : 'statement', at, dur: 3, text: 'x' }));
  const w = checkShots(words).map((f) => f.code);
  assert.ok(w.includes('too_many_statements'));
  assert.ok(w.includes('few_things'));
});

test('roles follow the beat of the line', () => {
  assert.equal(roleOf({ type: 'object', kind: 'cell' }, 2, 5), 'macro');
  assert.equal(roleOf({ type: 'bars' }, 2, 5), 'measure');
  assert.equal(roleOf({ type: 'object', kind: 'build', parts: [{ label: 'x', hide: 3 }] }, 2, 5), 'inside');
  assert.equal(roleOf({ type: 'globe', role: 'twist' }, 2, 5), 'twist');
});

test('built objects are cleaned: unknown shapes, wild sizes and times outside the video', () => {
  const { scenes, findings } = validateScenes(
    [
      {
        type: 'object',
        at: 0,
        parts: [
          {
            id: 'a',
            shape: 'blob',
            size: [99, -3, 'x'],
            at: [0, 50, 0],
            mat: 'lava',
            color: 'red',
            show: -2,
            glow: 500,
            label: 'A part that has a very long name indeed for a label on screen',
          },
          { id: 'a', shape: 'tube', points: [[0, 0, 0]] },
          'nonsense',
        ],
      },
    ],
    10
  );
  const s = scenes[0];
  assert.equal(s.kind, 'build');
  assert.equal(s.parts.length, 2);
  const [a, b] = s.parts;
  assert.equal(a.shape, 'box');
  assert.deepEqual(a.size, [12, 0.002, 1]);
  assert.equal(a.at[1], 12);
  assert.equal(a.mat, 'satin');
  assert.equal(a.color, undefined);
  assert.equal(a.show, 0);
  assert.equal(a.glow, 10);
  assert.ok(a.label.length <= 40);
  assert.notEqual(b.id, a.id, 'ids are unique');
  assert.equal(b.shape, 'box', 'a tube needs two points');
  assert.equal(s.tag, 'Simplified model');
  assert.ok(findings.some((f) => f.code === 'part_shape'));
});

test('a cell is magnified and says so; a tag can be turned off', () => {
  const { scenes } = validateScenes(
    [
      { type: 'object', kind: 'cell', at: 0, mode: 'melt', count: 9999, heat: 2 },
      { type: 'object', kind: 'build', at: 4, tag: false, parts: [{ id: 'x' }] },
    ],
    8
  );
  assert.equal(scenes[0].mode, 'jostle');
  assert.equal(scenes[0].count, 400);
  assert.equal(scenes[0].tag, 'Magnified');
  assert.equal(scenes[1].tag, false);
});

test('captions placed high move the safe area down, clear of the platform buttons', () => {
  const tall = { width: 1080, height: 1920 };
  const top = safeArea(tall, { enabled: true, y: 0.165 });
  assert.ok(top.top > 0.165 + 0.05);
  assert.ok(top.bottom >= 0.2);
  assert.deepEqual(safeArea(tall, { enabled: true, y: 0.78 }), { top: 0.12, bottom: 0.36, side: 0.08 });
  assert.equal(safeArea({ width: 1920, height: 1080 }, {}).bottom, 0.2);
});

test('captions can sit on a dark band', () => {
  const style = mergeStyle({ captions: { box: '#0e1015', box_alpha: 0.3 } });
  const ass = buildAss({
    width: 1080,
    height: 1920,
    captions: [{ at: 0, dur: 1, parts: [{ text: 'hi', emph: false }] }],
    style,
  });
  const cap = ass.split('\n').find((l) => l.startsWith('Style: Cap'));
  assert.equal(cap.split(',')[15], '3', 'BorderStyle 3 is a box');
  const plain = buildAss({ width: 1080, height: 1920, captions: [], style: mergeStyle({}) })
    .split('\n')
    .find((l) => l.startsWith('Style: Cap'));
  assert.equal(plain.split(',')[15], '1');
});

test("the score finds the narrator's pauses and is the same every time", () => {
  const words = [
    { w: 'a', s: 0, e: 1.2 },
    { w: 'b', s: 1.3, e: 2.0 },
    { w: 'c', s: 2.9, e: 3.5 },
    { w: 'd', s: 3.6, e: 4.4 },
  ];
  assert.deepEqual(findReveals(words, { gap: 0.5 }), [{ start: 2.0, end: 2.9 }]);
  // A voice that rests after every sentence is not a video full of reveals.
  const slow = Array.from({ length: 20 }, (_, i) => ({ w: 'x', s: i * 1.5, e: i * 1.5 + (i === 9 ? 0.4 : 0.9) }));
  const few = findReveals(slow, { gap: 0.5 });
  assert.equal(few.length, 3);
  assert.ok(
    few.some((r) => r.start === 13.9),
    'the longest pause is one of them'
  );
  const a = makeScore({ duration: 5, words, seed: 3 });
  const b = makeScore({ duration: 5, words, seed: 3 });
  assert.equal(a.left.length, 5 * 48000);
  assert.equal(a.reveals.length, 1);
  let diff = 0,
    energy = 0;
  for (let i = 0; i < a.left.length; i += 97) {
    diff += Math.abs(a.left[i] - b.left[i]);
    energy += Math.abs(a.left[i]);
  }
  assert.equal(diff, 0);
  assert.ok(energy > 0, 'it makes sound');
  const end = a.left.slice(-200).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(end < 1e-3, 'it fades out at the end');
});

test('sounds: no whoosh between two text scenes, a hit on each pause, parts pop when they arrive', () => {
  const scenes = [
    { type: 'title', at: 0, dur: 3 },
    { type: 'statement', at: 3, dur: 3 },
    {
      type: 'object',
      kind: 'build',
      at: 6,
      dur: 4,
      parts: [{ id: 'p', show: 7.2, glow: 8.1, label: 'P', label_at: 8.1 }],
    },
    { type: 'statement', at: 10, dur: 3 },
    { type: 'quote', at: 13, dur: 3 },
  ];
  const ev = eventsFromScenes(scenes, 16, [{ start: 4.5, end: 5.2 }]);
  assert.ok(!ev.some((e) => e.at === 3 && (e.kind === 'cut' || e.kind === 'object')), 'words to words stays quiet');
  assert.ok(
    ev.some((e) => e.kind === 'object' && e.at === 6),
    'a whoosh into the thing'
  );
  assert.ok(
    ev.some((e) => e.kind === 'cut' && e.at === 10),
    'and out of it'
  );
  assert.ok(
    ev.some((e) => e.kind === 'payoff' && e.at > 13),
    'the last line lands on a chime'
  );
  assert.ok(ev.some((e) => e.kind === 'reveal'));
  assert.ok(ev.some((e) => e.kind === 'item' && e.at === 7.2));
  const cues = placeSfx(ev, { density: 8 });
  assert.ok(cues.some((c) => c.kind === 'reveal' && c.name === 'thud'));
});

test('a style can change or switch off the camera director', async () => {
  const { cameraOptions } = await import('../src/direct.js');
  const plan = [obj(0), obj(3), obj(6)].map((s) => ({ ...s, dur: 3 }));
  assert.ok(
    direct(plan, false).every((s) => !s.view),
    'off: no views added'
  );
  const opt = cameraOptions({
    min_turn: 60,
    roles: { hook: { sizes: ['wide'], moves: ['hold'] }, payoff: { moves: ['fly'] } },
  });
  assert.equal(opt.minTurn, 60);
  assert.deepEqual(opt.roles.hook.sizes, ['wide']);
  assert.deepEqual(opt.roles.payoff.moves, ['pull', 'arc'], 'an unknown move falls back to the default');
  const [first] = direct(plan, { roles: { hook: { sizes: ['wide'], moves: ['hold'] } } });
  assert.equal(first.view.size, 'wide');
  assert.equal(first.view.move, 'hold');
  const { scenes } = validateScenes(plan, 9, {}, { scenes: { camera: false, tags: false } });
  assert.ok(scenes.every((s) => !s.view && s.tag === undefined));
});

test("a style decides which cuts get a whoosh, and the score's mood", () => {
  const scenes = [
    { type: 'title', at: 0 },
    { type: 'statement', at: 3 },
    { type: 'quote', at: 6 },
    { type: 'object', kind: 'chip', at: 9 },
    { type: 'title', at: 12 },
  ];
  const kinds = (cuts) =>
    eventsFromScenes(scenes, 15, [], { cuts })
      .filter((e) => e.kind === 'cut' || e.kind === 'object')
      .map((e) => e.at);
  assert.deepEqual(kinds('world'), [9]);
  assert.deepEqual(kinds('every'), [3, 6, 9]);
  assert.deepEqual(kinds('none'), []);
  const minor = makeScore({ duration: 2, seed: 1, mood: 'minor' });
  const major = makeScore({ duration: 2, seed: 1, mood: 'major' });
  let d = 0;
  for (let i = 0; i < minor.left.length; i += 101) d += Math.abs(minor.left[i] - major.left[i]);
  assert.ok(d > 0, 'a different progression');
});

test("the editor reads the methods as starting points, under the person's own taste", async () => {
  const { methodsBlock } = await import('../src/agent.js');
  const block = methodsBlock(['RETENTION.md', 'SOUND.md', 'nope.md']);
  assert.match(block, /starting points, not rules/);
  assert.match(block, /LESSONS\.md/);
  assert.match(block, /open loop/i);
  assert.equal(methodsBlock(['nope.md']), '');
});
