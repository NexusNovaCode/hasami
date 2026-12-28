import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spellAs } from '../src/spell.js';

const heard = (text) => text.split(' ').map((w, i) => ({ w, s: i, e: i + 0.8 }));
const words = (l) => l.map((x) => x.w).join(' ');

test('names are spelled as written, at the time they were heard', () => {
  const out = spellAs(
    heard('the handman Vincenzo Parugia tries to sell her'),
    'The handyman, Vincenzo Peruggia, tries to sell her.'
  );
  assert.equal(words(out), 'The handyman, Vincenzo Peruggia, tries to sell her.');
  assert.deepEqual([out[3].s, out[3].e], [3, 3.8]);
});

test('words split, joined, missed or invented by the transcriber keep their order and never overlap', () => {
  const text = 'So he unscrews the doorknob in 1911. The door still will not open for him.';
  const out = spellAs(heard('so he unscrews the door knob in nineteen eleven the door will not uh open for him'), text);
  assert.equal(words(out), text);
  for (let i = 1; i < out.length; i++) assert.ok(out[i].s >= out[i - 1].e - 1e-6 && out[i].e > out[i].s, words(out));
  assert.equal(
    words(spellAs(heard('closed the Louvre is closed'), 'Today, the Louvre is closed')),
    'Today, the Louvre is closed'
  );
});

test('a transcript of something else is left alone', () => {
  const h = heard('one two three four five');
  assert.equal(spellAs(h, 'nothing here is the same at all'), h);
});
