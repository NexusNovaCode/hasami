import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ffmpeg } from '../src/ffmpeg.js';
import { keepLooks, prepareFilm, unchangedShots } from '../src/film.js';
import { addPictures, findPicture, free, pictureNamed } from '../src/pictures.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-pictures-'));
process.env.HASAMI_HOME = path.join(tmp, 'home');

const page = (o = {}, licence = 'Public domain') => ({
  title: 'File:Mona Lisa.jpg',
  imageinfo: [
    {
      mime: 'image/jpeg',
      width: 1600,
      height: 2400,
      thumburl: 'https://upload.wikimedia.org/m.jpg',
      extmetadata: { LicenseShortName: { value: licence }, Artist: { value: '<a href="x">Leonardo</a>' } },
      ...o,
    },
  ],
});

test('only a public domain picture that is large enough and comes from the library is used', () => {
  assert.equal(free(page()).creator, 'Leonardo');
  assert.ok(free(page({}, 'CC0')));
  assert.equal(free(page({}, 'CC BY-SA 4.0')), null);
  assert.equal(free(page({}, 'Fair use')), null);
  assert.equal(free(page({ width: 200 })), null);
  assert.equal(free(page({ mime: 'image/svg+xml' })), null);
  assert.equal(free(page({ thumburl: 'https://example.com/m.jpg' })), null);
});

test('a real thing is put in the project once, with its credit, and the person’s own file wins', async () => {
  const project = path.join(tmp, 'p');
  fs.mkdirSync(path.join(project, 'media'), { recursive: true });
  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (u) => {
    const url = String(u);
    asked.push(url);
    if (url.includes('upload.'))
      return new Response(Buffer.from('jpeg'), { headers: { 'content-type': 'image/jpeg' } });
    if (url.includes('en.wikipedia')) {
      const found = url.includes('Mona') ? { 1: { index: 1, pageimage: 'Mona Lisa.jpg' } } : {};
      return Response.json({ query: { pages: found } });
    }
    return Response.json({ query: { pages: url.includes('titles=') ? { 1: page() } : {} } });
  };
  try {
    const wanted = [
      { name: 'Mona Lisa', find: 'Mona Lisa' },
      { name: 'nothing', find: 'zzz' },
      { name: 'map', find: 'map of Paris' },
    ];
    const r = await addPictures(project, wanted, { 'map.png': { kind: 'image' } });
    assert.deepEqual(
      r.lost.map((x) => x.name),
      ['nothing']
    );
    assert.equal(r.added[0].file, 'mona-lisa.jpg');
    assert.ok(fs.existsSync(path.join(project, 'media', 'mona-lisa.jpg')));
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(project, 'project.json'), 'utf8')).pictures[0].licence,
      'Public domain'
    );
    assert.ok(!asked.some((u) => u.includes('Paris')));
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(pictureNamed({ 'Mona Lisa.jpg': { kind: 'image' } }, 'mona-lisa'), 'Mona Lisa.jpg');
});

test('a library that is asked too often is asked again, and is never taken for an empty one', async () => {
  const real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = async (u) => {
    if (++n === 1) return new Response('slow down', { status: 429 });
    if (n > 3) return new Response('slow down', { status: 429 });
    const pages = String(u).includes('titles=') ? { 1: page() } : { 1: { index: 1, pageimage: 'Mona Lisa.jpg' } };
    return Response.json({ query: { pages } });
  };
  try {
    assert.equal((await findPicture('Mona Lisa', { wait: 1 })).licence, 'Public domain');
    await assert.rejects(findPicture('Mona Lisa', { wait: 1 }), /429/);
  } finally {
    globalThis.fetch = real;
  }
});

test('pictures and clips reach the film by file name and by plain name, the film’s own clips do not', () => {
  const project = path.join(tmp, 'q');
  const media = {
    'mona-lisa.jpg': { kind: 'image' },
    'march.mp4': { kind: 'video' },
    'scenes-1.mp4': { kind: 'video' },
  };
  const dir = prepareFilm(project, { places: [] }, { words: [], duration: 1, media });
  const files = JSON.parse(fs.readFileSync(path.join(dir, 'media.json'), 'utf8'));
  assert.deepEqual(Object.keys(files).sort(), ['march', 'march.mp4', 'mona-lisa', 'mona-lisa.jpg']);
});

test('after a change, only the shots that look different are filmed again', async () => {
  const project = path.join(tmp, 'r');
  const looks = path.join(project, 'film', 'work', 'look');
  fs.mkdirSync(looks, { recursive: true });
  const was = { places: ['a'] };
  const now = { places: ['b'] };
  const draw = async (extra = '') => {
    for (const [shot, box] of [
      ['wall', extra],
      ['door', ''],
    ])
      for (const f of ['0001', '0040'])
        await ffmpeg([
          '-y',
          '-f',
          'lavfi',
          '-i',
          `color=gray:s=90x160:d=0.1${box}`,
          '-frames:v',
          '1',
          path.join(looks, `${shot} ${f}.png`),
        ]);
  };
  await draw();
  fs.writeFileSync(path.join(looks, 'plan.json'), JSON.stringify(was));
  await keepLooks(project, was);
  await draw(',drawbox=x=30:y=60:w=20:h=30:c=yellow:t=fill');
  assert.deepEqual(await unchangedShots(project, was, now), []); // pictures of another plan prove nothing
  fs.writeFileSync(path.join(looks, 'plan.json'), JSON.stringify(now));
  assert.deepEqual(await unchangedShots(project, was, now), [{ name: 'door', start: 1, stop: 40 }]);
});
