import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAss } from '../src/captions.js';
import { checkPlan } from '../src/check.js';
import { autoCut, buildCaptions, mergeStyle, outputWords, phrases, snapToWords, validateEdit } from '../src/plan.js';
import { extractJson, inside, safeName, slug } from '../src/util.js';

const media = {
  'talk.mp4': { kind: 'video', duration: 30, width: 1920, height: 1080, hasAudio: true, rel: 'media/talk.mp4' },
  'pic.png': { kind: 'image', duration: 0, width: 1600, height: 900, hasAudio: false, rel: 'media/pic.png' },
  'song.mp3': { kind: 'audio', duration: 60, width: 0, height: 0, hasAudio: true, rel: 'media/song.mp3' },
};
const style = mergeStyle({});
// "Hello there world." 0-1.5, pause, "Um" 3.0, "this is the second line." 4-6
const words = [
  { w: 'Hello', s: 0.2, e: 0.6 },
  { w: 'there', s: 0.6, e: 1.0 },
  { w: 'world.', s: 1.0, e: 1.5 },
  { w: 'Um', s: 3.0, e: 3.3 },
  { w: 'this', s: 4.0, e: 4.3 },
  { w: 'is', s: 4.3, e: 4.5 },
  { w: 'the', s: 4.5, e: 4.7 },
  { w: 'second', s: 4.7, e: 5.2 },
  { w: 'line.', s: 5.2, e: 5.8 },
];
const transcripts = { 'talk.mp4': { words } };

test('validateEdit builds a back-to-back timeline in whole frames', () => {
  const { edit, findings } = validateEdit(
    {
      clips: [
        { src: 'talk.mp4', in: 0, out: 1.5 },
        { src: 'talk.mp4', in: 4, out: 6, zoom: 1.2 },
      ],
    },
    media,
    style
  );
  assert.equal(findings.filter((f) => f.level === 'error').length, 0);
  assert.equal(edit.clips.length, 2);
  assert.equal(edit.clips[0].t0, 0);
  assert.equal(edit.clips[1].t0, edit.clips[0].t1);
  assert.equal(edit.duration, edit.clips[1].t1);
  assert.equal(Math.round(edit.duration * 30), edit.duration * 30);
  assert.deepEqual(edit.format, { width: 1080, height: 1920, fps: 30 });
});

test('validateEdit rejects unknown sources and an empty plan', () => {
  const a = validateEdit({ clips: [{ src: 'nope.mp4', in: 0, out: 2 }] }, media, style);
  assert.ok(a.findings.some((f) => f.code === 'clip_source' && f.level === 'error'));
  assert.ok(a.findings.some((f) => f.code === 'no_clips'));
  const b = validateEdit({ clips: [{ src: 'song.mp3', in: 0, out: 2 }] }, media, style);
  assert.ok(b.findings.some((f) => f.level === 'error'));
});

test('validateEdit clamps to the source and drops what cannot be used', () => {
  const { edit, findings } = validateEdit(
    {
      clips: [{ src: 'talk.mp4', in: 28, out: 99 }],
      overlays: [
        { src: 'missing.jpg', at: 0, dur: 1 },
        { src: 'pic.png', at: 0.5, dur: 50 },
      ],
      music: { src: 'song.mp3' },
      titles: [{ text: '  ' }, { text: 'Hi', at: 0 }],
    },
    media,
    style
  );
  assert.equal(edit.clips[0].out, 30);
  assert.equal(edit.overlays.length, 1);
  assert.ok(edit.overlays[0].at + edit.overlays[0].dur <= edit.duration + 1e-6);
  assert.ok(findings.some((f) => f.code === 'overlay_source'));
  assert.equal(edit.music.src, 'song.mp3');
  assert.equal(edit.titles.length, 1);
});

test('a plan survives a round trip through validateEdit unchanged', () => {
  const first = validateEdit(
    {
      clips: [
        { src: 'talk.mp4', in: 0.1, out: 1.6, zoom: { from: 1, to: 1.2 } },
        { src: 'pic.png', in: 0, out: 2 },
      ],
      overlays: [{ src: 'pic.png', at: 0.3, dur: 1, layout: 'pip' }],
    },
    media,
    style
  ).edit;
  const second = validateEdit(first, media, style).edit;
  assert.deepEqual(second, first);
});

test('snapToWords moves a cut out of a word', () => {
  const { edit } = validateEdit({ clips: [{ src: 'talk.mp4', in: 0.75, out: 5.0 }] }, media, style);
  snapToWords(edit, transcripts, 0.07);
  const c = edit.clips[0];
  for (const w of words) {
    assert.ok(!(c.in > w.s + 0.01 && c.in < w.e - 0.01), `in ${c.in} is inside "${w.w}"`);
    assert.ok(!(c.out > w.s + 0.01 && c.out < w.e - 0.01), `out ${c.out} is inside "${w.w}"`);
  }
});

test('autoCut removes the long pause and the filler', () => {
  const clips = autoCut(transcripts['talk.mp4'], media['talk.mp4'], style, 'talk.mp4');
  assert.equal(clips.length, 2);
  assert.ok(clips[0].out < 2);
  assert.ok(clips[1].in > 3.3, 'the "Um" is gone');
  const kept = clips.reduce((s, c) => s + c.out - c.in, 0);
  assert.ok(kept < 4);
});

test('autoCut keeps everything when there is no transcript', () => {
  assert.deepEqual(autoCut(null, media['talk.mp4'], style, 'talk.mp4'), [
    { id: 'c1', src: 'talk.mp4', in: 0, out: 30 },
  ]);
});

test('captions follow the cut, break at sentences and carry emphasis and fixes', () => {
  const { edit } = validateEdit(
    {
      clips: [
        { src: 'talk.mp4', in: 0.1, out: 1.6 },
        { src: 'talk.mp4', in: 3.9, out: 5.9 },
      ],
      captions: { emphasis: ['second'], replace: { world: 'World' } },
    },
    media,
    style
  );
  const heard = outputWords(edit, transcripts);
  assert.equal(heard.length, 8, 'the filler outside the kept ranges is not heard');
  const caps = buildCaptions(heard, edit, style);
  assert.equal(caps[0].parts.map((p) => p.text).join(' '), 'Hello there World.');
  assert.ok(caps.every((c) => c.parts.length <= style.captions.max_words + 1));
  assert.ok(caps.some((c) => c.parts.some((p) => p.emph && p.text === 'second')));
  for (let i = 1; i < caps.length; i++)
    assert.ok(caps[i].at >= caps[i - 1].at + caps[i - 1].dur - 1e-6, 'captions do not overlap');
});

test('two-word captions do not leave one-word flashes', () => {
  const two = mergeStyle({ captions: { max_words: 2 } });
  const { edit } = validateEdit({ clips: [{ src: 'talk.mp4', in: 3.9, out: 5.9 }] }, media, two);
  const caps = buildCaptions(outputWords(edit, transcripts), edit, two);
  assert.ok(
    caps.every((c) => c.dur >= 0.25),
    JSON.stringify(caps.map((c) => [c.parts.map((p) => p.text).join(' '), c.dur]))
  );
});

test('captions can be switched off', () => {
  const { edit } = validateEdit(
    { clips: [{ src: 'talk.mp4', in: 0, out: 2 }], captions: { enabled: false } },
    media,
    style
  );
  assert.deepEqual(buildCaptions(outputWords(edit, transcripts), edit, style), []);
});

test('the ASS file escapes braces and positions titles', () => {
  const ass = buildAss({
    width: 1080,
    height: 1920,
    captions: [{ at: 0, dur: 1, parts: [{ text: 'a{\\b1}b', emph: true }] }],
    titles: [{ at: 0, dur: 1, text: 'Title', pos: 'center' }],
    style,
  });
  assert.ok(ass.includes('PlayResX: 1080'));
  assert.ok(!ass.includes('{\\b1}'), 'override tags in text are stripped');
  assert.ok(ass.includes('\\an5'));
});

test('checkPlan flags a slow start, a weak punch-in and a long hold', () => {
  const { edit } = validateEdit(
    {
      clips: [
        { src: 'talk.mp4', in: 3.2, out: 12, zoom: 1 },
        { src: 'talk.mp4', in: 12, out: 14, zoom: 1.06 },
      ],
    },
    media,
    style
  );
  const { findings } = checkPlan(edit, {
    style: mergeStyle({ pace: { max_still: 2 } }),
    transcripts: { 'talk.mp4': { words: words.filter((w) => w.s >= 4) } },
    sources: media,
  });
  const codes = findings.map((f) => f.code);
  assert.ok(codes.includes('slow_start'));
  assert.ok(codes.includes('weak_punch'));
  assert.ok(codes.includes('nothing_changes'));
});

test('phrases number the transcript for the model', () => {
  const p = phrases(transcripts['talk.mp4']);
  assert.equal(p[0].text, 'Hello there world.');
  assert.equal(p[0].n, 1);
  assert.ok(p.length >= 3);
});

test('extractJson reads a plan out of a chatty reply', () => {
  assert.deepEqual(extractJson('Here you go:\n```json\n{"edit": {"clips": []}, "say": "a } brace"}\n```\nDone.'), {
    edit: { clips: [] },
    say: 'a } brace',
  });
  assert.deepEqual(extractJson('{"a": 1} trailing words'), { a: 1 });
  assert.throws(() => extractJson('no json here'));
});

test('path helpers keep files inside their folder', () => {
  assert.equal(safeName('../../etc/passwd'), 'passwd');
  assert.equal(safeName('a b?.mp4'), 'a b_.mp4');
  assert.ok(inside('/a/b', '/a/b/c.txt'));
  assert.ok(!inside('/a/b', '/a/c.txt'));
  assert.equal(slug('My Video!! (final)'), 'my-video-final');
});

test('a change of framing inside a sentence never repeats or drops a word', () => {
  // The model splits one stretch at 4.6 s, which is inside the word "the" (4.5 to 4.7).
  const { edit } = validateEdit(
    {
      clips: [
        { src: 'talk.mp4', in: 3.9, out: 4.6, zoom: 1 },
        { src: 'talk.mp4', in: 4.6, out: 5.9, zoom: 1.2 },
      ],
    },
    media,
    style
  );
  snapToWords(edit, transcripts, 0.07);
  assert.equal(edit.clips.length, 2);
  assert.equal(edit.clips[0].out, edit.clips[1].in, 'the two framings still meet at one source time');
  const heard = outputWords(validateEdit(edit, media, style).edit, transcripts).map((w) => w.w);
  assert.deepEqual(heard, ['this', 'is', 'the', 'second', 'line.']);
});
