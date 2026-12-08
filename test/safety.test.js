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
