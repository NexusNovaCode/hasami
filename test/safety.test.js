import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { test } from 'node:test';
import { parse } from '../src/cli.js';
import { validateEdit } from '../src/plan.js';
import { run } from '../src/util.js';

const sleeper = ['-e', 'setTimeout(() => {}, 30000)'];

test('a run started after Stop is stopped at once', async () => {
  const ctl = new AbortController();
  ctl.abort();
  const started = Date.now();
  const r = await run(process.execPath, sleeper, { signal: ctl.signal });
  assert.equal(r.killed, true);
  assert.ok(Date.now() - started < 10000);
});

test('a finished run leaves no Stop listener behind', async () => {
  const ctl = new AbortController();
  for (let i = 0; i < 3; i++) await run(process.execPath, ['-e', '0'], { signal: ctl.signal });
  assert.equal(getEventListeners(ctl.signal, 'abort').length, 0);
});

test('Stop during a run kills it', async () => {
  const ctl = new AbortController();
  setTimeout(() => ctl.abort(), 300);
  const r = await run(process.execPath, sleeper, { signal: ctl.signal });
  assert.equal(r.killed, true);
});

test('flags keep everything after the first =', () => {
  const { flags } = parse(['--brief=a = b', '--at', '12.5', '--json', 'file.mp4']);
  assert.equal(flags.brief, 'a = b');
  assert.equal(flags.at, '12.5');
  assert.equal(flags.json, true);
});

test('a plan naming a built-in property as its source is refused, not crashed on', () => {
  const media = {
    'talk.mp4': { kind: 'video', duration: 30, width: 1920, height: 1080, hasAudio: true, rel: 'media/talk.mp4' },
  };
  for (const src of ['constructor', 'toString', '__proto__']) {
    assert.doesNotThrow(() => validateEdit({ clips: [{ src, in: 0, out: 5 }] }, media));
  }
});

test('a reference can be marked to match or to inspire, and the editor is told which', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { setReferenceUse, listReferences } = await import('../src/reference.js');
  const { referenceBlock } = await import('../src/agent.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-ref-'));
  const refDir = path.join(dir, 'references', 'a');
  fs.mkdirSync(refDir, { recursive: true });
  fs.writeFileSync(path.join(refDir, 'reference.json'), JSON.stringify({ name: 'a.mp4', analysis: { duration: 30 } }));
  assert.throws(() => setReferenceUse(dir, 'copy'));
  setReferenceUse(dir, 'match');
  const refs = listReferences(dir);
  assert.equal(refs[0].use, 'match');
  assert.match(referenceBlock(refs), /MATCH THIS/);
  setReferenceUse(dir, 'inspire');
  assert.match(referenceBlock(listReferences(dir)), /INSPIRATION/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('backdrop words are written as real ASS override tags', async () => {
  const { buildBackdropAss } = await import('../src/captions.js');
  const ass = buildBackdropAss({
    width: 1080,
    height: 1920,
    items: [{ text: 'more', at: 1, dur: 2 }],
    style: { captions: { accent: '#FFD84D' } },
  });
  const line = ass.split('\n').find((l) => l.startsWith('Dialogue:'));
  assert.match(line, /\{\\fs\d+\\c&H/);
  assert.match(line, /\\fad\(140,220\)/);
  assert.match(line, /\\t\(0,260,/);
  assert.match(line, /MORE$/);
  assert.doesNotMatch(ass, /[\f\t]/);
});

test('captions step to the seam while a half-screen panel is up, and stay put otherwise', async () => {
  const { seamMargin } = await import('../src/captions.js');
  const o = { height: 1000, capSize: 50, capMarginV: 300 }; // words end at 700, in the lower half
  const cap = { at: 2, dur: 1 };
  assert.equal(seamMargin(cap, [], o), 0);
  assert.equal(seamMargin(cap, [{ at: 5, dur: 2, layout: 'bottom' }], o), 0); // not at the same time
  assert.equal(seamMargin(cap, [{ at: 1, dur: 3, layout: 'full' }], o), 0); // full-screen b-roll: no seam
  assert.equal(seamMargin(cap, [{ at: 2.5, dur: 3, layout: 'bottom' }], o), 520); // just above the panel
  assert.equal(seamMargin(cap, [{ at: 1, dur: 3, layout: 'top' }], o), 0); // already clear of a top panel
});

test('each video takes its own colours, readable on dark, unless the style is locked', async () => {
  const { applyPalette } = await import('../src/project.js');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-pal-'));
  fs.mkdirSync(path.join(dir, 'style'));
  const file = path.join(dir, 'style', 'style.json');
  fs.writeFileSync(file, JSON.stringify({ scenes: { theme: { bg: '#1f1e23', accent: '#ff6a2b' } } }));
  assert.equal(applyPalette(dir, { accent: '#d97757', accent2: '#38c6ff' }), true);
  let st = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(st.scenes.theme.accent, '#d97757');
  assert.equal(st.captions.accent, '#d97757');
  assert.equal(st.scenes.theme.bg, '#1f1e23');
  applyPalette(dir, { accent: '#000080' }); // too dark to read: lifted, still blue
  st = JSON.parse(fs.readFileSync(file, 'utf8'));
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(st.captions.accent.slice(i, i + 2), 16));
  assert.ok(b > r && b > g && b > 120, st.captions.accent);
  assert.equal(applyPalette(dir, { accent: 'red' }), false);
  assert.equal(applyPalette(dir, null), false);
  fs.writeFileSync(file, JSON.stringify({ locked: '2026-12-08' }));
  assert.equal(applyPalette(dir, { accent: '#ff0000' }), false);
});

test('a music bed fits the style, rotates away from recent videos, and never replaces their own music', async () => {
  const { pickBed, addBed } = await import('../src/music.js');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const st = { music: { bed: { moods: ['warm'] } } };
  const first = pickBed(st, [], 'p');
  assert.ok(first?.file);
  assert.notEqual(pickBed(st, [{ music: first.file }], 'p').file, first.file);
  assert.equal(pickBed({ music: {} }, [], 'p'), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-bed-'));
  fs.writeFileSync(path.join(dir, 'project.json'), '{}');
  fs.mkdirSync(path.join(dir, 'media'));
  fs.writeFileSync(path.join(dir, 'media', 'music.mp3'), 'mine');
  assert.equal(addBed(dir, st, []), null);
  fs.rmSync(path.join(dir, 'media', 'music.mp3'));
  const name = addBed(dir, st, []);
  assert.ok(name && fs.existsSync(path.join(dir, 'media', name)));
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).music_bed);
});

test('shipped sound effects: each project draws its own variant, and the file lands in media', async () => {
  const { recorded, writeKit, placeSfx } = await import('../src/sfx.js');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  assert.equal(recorded('whoosh', null), null);
  assert.equal(recorded('thud', 1), null);
  const a = recorded('whoosh', 0);
  const b = recorded('whoosh', 1);
  assert.ok(a && b && a.file !== b.file && fs.existsSync(a.path));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-sfx-'));
  writeKit(dir, ['whoosh', 'thud'], 0);
  assert.equal(fs.readFileSync(path.join(dir, 'sfx-whoosh.wav')).length, fs.statSync(a.path).size);
  assert.ok(fs.existsSync(path.join(dir, 'sfx-thud.wav')));
  const [cue] = placeSfx([{ at: 5, kind: 'cut' }], { variant: 0 });
  assert.equal(cue.name, 'whoosh');
  assert.equal(cue.at, Math.round((5 - a.anchor) * 1000) / 1000);
});

test('a restarted line is named once, and an ordinary echo is not', async () => {
  const { saidTwice } = await import('../src/check.js');
  const words = (text) => text.split(' ').map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.25 }));
  const hits = saidTwice(words('So the best way to the best way to learn is to teach.'));
  assert.deepEqual(
    hits.map((h) => h.text),
    ['the best way to']
  );
  assert.equal(saidTwice(words('You can do it here and you can do that there as well my friend.')).length, 0);
});

test('Stop reaches a call to a voice or AI service', async () => {
  const { deadline } = await import('../src/util.js');
  const c = new AbortController();
  const s = deadline(c.signal, 60000);
  assert.equal(s.aborted, false);
  c.abort();
  assert.equal(s.aborted, true);
});
