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
