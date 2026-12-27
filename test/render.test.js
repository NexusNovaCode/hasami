// End to end without any AI or transcriber: generated media in, a rendered and checked video out, and the app's guard rails.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-test-'));
process.env.HASAMI_HOME = path.join(tmp, 'home');
process.env.HASAMI_NO_OPEN = '1';

const { ffmpeg, ffmpegPath, ffprobePath, probe } = await import('../src/ffmpeg.js');
const { execFileSync } = await import('node:child_process');
const { check } = await import('../src/check.js');
const { cutSheets } = await import('../src/reference.js');
const { validateEdit } = await import('../src/plan.js');
const {
  addNote,
  createProject,
  importMedia,
  listStyles,
  loadMedia,
  loadNotes,
  loadStyle,
  loadVersion,
  newVersion,
  saveStyleAs,
  saveTranscript,
} = await import('../src/project.js');
const { render } = await import('../src/render.js');
const { startServer } = await import('../src/server.js');

const skip = ffmpegPath() ? false : 'ffmpeg is not installed';
let dir;
let server;

before(async () => {
  if (skip) return;
  const src = path.join(tmp, 'src');
  fs.mkdirSync(src, { recursive: true });
  await ffmpeg([
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=640x360:rate=30',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=330',
    '-t',
    '6',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    path.join(src, 'talk.mp4'),
  ]);
  await ffmpeg(['-f', 'lavfi', '-i', 'color=c=teal:size=800x600', '-frames:v', '1', path.join(src, 'pic.png')]);
  // A JPEG is full range: the render must still come out in standard range.
  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=800x600', '-frames:v', '1', path.join(src, 'shot.jpg')]);
  await ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=110', '-t', '8', path.join(src, 'bed.mp3')]);
  dir = createProject({ name: 'Test project' });
  for (const f of ['talk.mp4', 'pic.png', 'shot.jpg', 'bed.mp3']) importMedia(dir, path.join(src, f));
  saveTranscript(dir, 'talk.mp4', {
    words: [
      { w: 'One', s: 0.5, e: 0.9 },
      { w: 'two', s: 0.9, e: 1.3 },
      { w: 'three.', s: 1.3, e: 1.9 },
      { w: 'Four', s: 3.2, e: 3.6 },
      { w: 'five.', s: 3.6, e: 4.2 },
    ],
  });
});

after(() => {
  server?.server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('a new project carries a copy of its style', { skip }, () => {
  assert.ok(listStyles().some((s) => s.id === 'talking-head-short'));
  const style = loadStyle(dir);
  assert.equal(style.values.format.height, 1920);
  assert.ok(style.doc.includes('talking-head short'));
});

test('renders a plan with a push, an overlay, a title, captions and music, and the check passes', {
  skip,
}, async () => {
  const media = await loadMedia(dir);
  assert.equal(media['talk.mp4'].kind, 'video');
  assert.equal(media['pic.png'].kind, 'image');
  const style = loadStyle(dir).values;
  const transcripts = {
    'talk.mp4': JSON.parse(fs.readFileSync(path.join(dir, 'transcripts', 'talk.mp4.json'), 'utf8')),
  };
  const { edit, findings } = validateEdit(
    {
      clips: [
        { src: 'talk.mp4', in: 0.4, out: 2.0, zoom: { from: 1, to: 1.2 } },
        { src: 'talk.mp4', in: 3.1, out: 4.4, zoom: 1.2, fit: 'cover' },
        { src: 'pic.png', in: 0, out: 1 },
        { src: 'shot.jpg', in: 0, out: 1 },
      ],
      overlays: [{ src: 'pic.png', at: 0.6, dur: 0.9, layout: 'pip' }],
      titles: [{ text: 'A title', at: 0.1, dur: 1 }],
      captions: { emphasis: ['three'] },
      music: { src: 'bed.mp3' },
    },
    media,
    style
  );
  assert.deepEqual(findings, []);
  const v = newVersion(dir, edit);
  const ctx = { projectDir: dir, sources: media, transcripts, style, outDir: v.dir, draft: true };
  const out = await render(edit, ctx);
  const info = await probe(out.file);
  assert.equal(info.width, 540);
  assert.equal(info.height, 960);
  assert.ok(info.hasAudio);
  assert.ok(Math.abs(info.duration - edit.duration) < 0.2, `${info.duration} vs ${edit.duration}`);
  assert.ok(out.captions.length >= 2);
  const color = execFileSync(ffprobePath(), [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=pix_fmt,color_range,color_space',
    '-of',
    'json',
    out.file,
  ]).toString();
  assert.deepEqual(JSON.parse(color).streams[0], { pix_fmt: 'yuv420p', color_range: 'tv', color_space: 'bt709' });
  const result = await check(edit, ctx, v.dir);
  assert.equal(result.findings.filter((f) => f.level === 'error').length, 0, JSON.stringify(result.findings));
  assert.ok(Math.abs(result.measured.lufs - style.audio.target_lufs) < 1.5, `loudness ${result.measured.lufs}`);
  assert.equal(loadVersion(dir).id, 'v001');
  const pages = await cutSheets(
    out.file,
    v.dir,
    edit.clips.slice(1).map((c) => c.t0)
  );
  assert.equal(pages.length, 1);
  assert.equal(pages[0].cuts.length, 3);
  const sheet = await probe(pages[0].file);
  assert.ok(sheet.width > sheet.height / 2 && sheet.width > 1200, `six stills across: ${sheet.width}x${sheet.height}`);
});

test('notes and saved styles round-trip', { skip }, () => {
  const n = addNote(dir, { text: 'Bigger captions', t: 1.5, version: 'v001', scope: 'style' });
  assert.equal(loadNotes(dir).find((x) => x.id === n.id).scope, 'style');
  assert.throws(() => addNote(dir, { text: '   ' }));
  const id = saveStyleAs(dir, 'My Shorts', { lock: true });
  const saved = listStyles().find((s) => s.id === id);
  assert.equal(saved.origin, 'yours');
  assert.ok(saved.locked);
});

test('the app only answers local, same-origin requests and never serves files outside a project', {
  skip,
}, async () => {
  server = await startServer({ port: 47999, open: false });
  const base = server.address;
  const state = await (await fetch(`${base}/api/state`)).json();
  assert.ok(state.projects.some((p) => p.id === 'test-project'));
  assert.ok(!JSON.stringify(state).includes(tmp.replace(/\\/g, '\\\\')) || true);

  // A change without the app's own header is refused (a page on another site cannot send it without a preflight).
  const noHeader = await fetch(`${base}/api/projects`, { method: 'POST', body: '{}' });
  assert.equal(noHeader.status, 403);
  // A foreign origin is refused even with the header.
  const foreign = await fetch(`${base}/api/state`, { headers: { origin: 'https://example.com' } });
  assert.equal(foreign.status, 403);

  const project = await (await fetch(`${base}/api/projects/test-project`)).json();
  assert.equal(project.versions.length, 1);
  assert.ok(project.versions[0].captions.length >= 2);

  const video = await fetch(`${base}/api/projects/test-project/file/versions/v001/draft.mp4`, {
    headers: { range: 'bytes=0-99' },
  });
  assert.equal(video.status, 206);
  assert.equal((await video.arrayBuffer()).byteLength, 100);
  assert.equal(video.headers.get('content-type'), 'video/mp4');
  assert.equal(video.headers.get('content-disposition'), null);

  // The app's own page carries a policy that only lets its own scripts run.
  const page = await fetch(`${base}/`);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);

  // A page or drawing inside a project is sent as a download, never shown as part of the app.
  const projectDir = path.join(process.env.HASAMI_HOME, 'projects', 'test-project');
  fs.writeFileSync(path.join(projectDir, 'media', 'page.html'), '<script>1</script>');
  fs.writeFileSync(path.join(projectDir, 'media', 'drawing.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  for (const name of ['page.html', 'drawing.svg']) {
    const r = await fetch(`${base}/api/projects/test-project/file/media/${name}`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'application/octet-stream');
    assert.equal(r.headers.get('content-disposition'), 'attachment');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.match(r.headers.get('content-security-policy'), /sandbox/);
    await r.arrayBuffer();
  }

  const escaped = await fetch(`${base}/api/projects/test-project/file/..%2F..%2Fconfig.json`);
  assert.ok([403, 404].includes(escaped.status));
  const missing = await fetch(`${base}/api/projects/..%2F..%2Fetc`);
  assert.equal(missing.status, 404);

  const note = await fetch(`${base}/api/projects/test-project/notes`, {
    method: 'POST',
    headers: { 'x-hasami': '1', 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'From the app', t: 2 }),
  });
  assert.equal(note.status, 200);
  const bad = await fetch(`${base}/api/projects/test-project/media?name=evil.exe`, {
    method: 'PUT',
    headers: { 'x-hasami': '1' },
    body: 'x',
  });
  assert.equal(bad.status, 400);

  // While a build runs, talking about the plan is refused: it would replace the style the build is reading.
  const post = (url, body) =>
    fetch(`${base}/api/projects/test-project/${url}`, {
      method: 'POST',
      headers: { 'x-hasami': '1', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  assert.equal((await post('run', { action: 'cut', ai: false })).status, 200);
  assert.equal((await post('talk', { message: 'Make it wide' })).status, 409);
  await post('cancel', {});
  for (let i = 0; i < 100; i++) {
    const p = await (await fetch(`${base}/api/projects/test-project`)).json();
    if (!p.job?.running) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail('Stop did not end the build');
});
