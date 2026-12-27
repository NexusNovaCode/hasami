// The local app: a small web server on this computer only. No account, no upload, no cloud.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { findBrowser } from './browser.js';
import { capabilities, registry, setupPrompt } from './capabilities.js';
import { getConfig, setConfig, setSecret } from './config.js';
import { ffmpegPath, ffmpegVersion, mediaKind } from './ffmpeg.js';
import { appendChat, estimate, firstCut, learnStyle, rerender, revise } from './pipeline.js';
import { buildCaptions, outputWords } from './plan.js';
import {
  addNote,
  createProject,
  importMedia,
  isProject,
  listProjects,
  listStyles,
  listVersions,
  loadMedia,
  loadNotes,
  loadStyle,
  loadTranscripts,
  mediaTarget,
  projectsDir,
  saveStyleAs,
  saveStyleValues,
  summary,
  touch,
  updateNotes,
} from './project.js';
import { activeProvider, detectProviders, listModels, PROVIDERS, testProvider } from './providers.js';
import { addReference, listReferences } from './reference.js';
import { loadTalk, talk } from './talk.js';
import { transcriberStatus } from './transcribe.js';
import { chooseVoice, installLocalVoice, LOCAL_VOICES, voiceOptions, voiceSample, voiceStatus } from './tts.js';
import { clearWhichCache, exists, home, IS_WIN, inside, ROOT, readJson, readText, safeName } from './util.js';

const UI = path.join(ROOT, 'ui');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
};
// The app's own pages may load only the app's own scripts and files.
const UI_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');
// A file from a project is data, never a page: nothing in it may run.
const FILE_CSP = "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox";
// Project files the app shows inline. Anything else is sent as a download.
const INLINE_MEDIA = new Set([
  '.mp4',
  '.mov',
  '.webm',
  '.mkv',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.mp3',
  '.wav',
  '.m4a',
]);

// One job at a time per project. Events are kept so a page that opens mid-job can catch up.
const jobs = new Map();
// Installing the local voice is one job for the whole app, not per project.
const voiceJob = { running: false, text: '', progress: null, error: null };
const listeners = new Map();

function emitTo(id, event) {
  const job = jobs.get(id);
  const e = { ...event, at: Date.now() };
  if (job) {
    if (e.step === 'render' && e.state === 'working' && !e.text)
      job.events = job.events.filter((x) => !(x.step === 'render' && x.state === 'working' && !x.text));
    job.events.push(e);
  }
  for (const res of listeners.get(id) || []) res.write(`data: ${JSON.stringify(e)}\n\n`);
}

function startJob(id, dir, action, body) {
  if (jobs.get(id)?.running) {
    const err = new Error('The editor is already working on this project.');
    err.status = 409;
    throw err;
  }
  const controller = new AbortController();
  const job = { action, running: true, events: [], controller, started: Date.now() };
  jobs.set(id, job);
  const emit = (e) => emitTo(id, e);
  const opts = { signal: controller.signal, version: body.version };
  // Tell the person how long this is likely to take, so they can leave and come back.
  try {
    const versions = listVersions(dir);
    const last = versions.at(-1);
    const lastEdit = last ? readJson(path.join(last.dir, 'edit.json'), {}) : {};
    const meta = readJson(path.join(dir, 'project.json'), {});
    const fromWords =
      Boolean(last?.scenes) ||
      meta.made === 'from-words' ||
      !fs.existsSync(path.join(dir, 'media')) ||
      !fs.readdirSync(path.join(dir, 'media')).some((n) => mediaKind(n) === 'video' && !/^scenes-\d+\.mp4$/.test(n));
    const seconds = lastEdit.duration || 45;
    const kind =
      action === 'final'
        ? 'final'
        : action === 'revise'
          ? 'revise'
          : !last && fromWords
            ? 'words'
            : action === 'render'
              ? 'final'
              : 'cut';
    job.eta = action === 'style' ? 60 : estimate(kind, seconds, fromWords);
  } catch {
    job.eta = null;
  }
  emit({
    step: 'start',
    state: 'working',
    action,
    eta: job.eta,
    text:
      {
        cut: 'Starting the first cut',
        revise: 'Starting the next version',
        render: 'Rendering',
        final: 'Rendering the final',
        style: 'Writing your style',
        setup: 'Setting up',
      }[action] || action,
  });
  const work = async () => {
    if (action === 'setup') {
      // First run of a project: build the style from references if there are any, then cut.
      if (listReferences(dir).length && (await activeProvider())) await learnStyle(dir, emit, opts);
      return firstCut(dir, emit, opts);
    }
    if (action === 'cut')
      return firstCut(dir, emit, { ...opts, brief: body.brief, model: body.ai === false ? false : undefined });
    if (action === 'revise') return revise(dir, emit, { ...opts, message: body.message });
    if (action === 'render') return rerender(dir, emit, opts);
    if (action === 'final') return rerender(dir, emit, { ...opts, final: true });
    if (action === 'style') return learnStyle(dir, emit, { ...opts, brief: body.brief });
    throw new Error(`Unknown action "${action}".`);
  };
  work()
    .catch((err) => {
      const stopped = controller.signal.aborted;
      const text = stopped
        ? 'Stopped.'
        : String(err.message || err)
            .split('\n')
            .slice(0, 6)
            .join('\n');
      if (!stopped) appendChat(dir, { role: 'editor', text: `That did not work: ${text}`, error: true });
      emit({ step: 'error', state: 'error', text });
    })
    .finally(() => {
      job.running = false;
      emit({ step: 'end', state: 'done' });
    });
}

function send(res, status, data, headers = {}) {
  const body = typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data);
  res.writeHead(status, {
    'content-type': typeof data === 'string' ? 'text/plain; charset=utf-8' : 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-security-policy': FILE_CSP,
    ...headers,
  });
  res.end(body);
}

function readBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (d) => {
      size += d.length;
      if (size > limit) {
        reject(Object.assign(new Error('Request too large.'), { status: 413 }));
        req.destroy();
      } else chunks.push(d);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(Object.assign(new Error('Bad JSON.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

async function saveStream(req, file) {
  // Written to a .part file and renamed when complete, so a broken upload never looks like media.
  const tmp = `${file}.part`;
  try {
    await pipeline(req, fs.createWriteStream(tmp));
    fs.renameSync(tmp, file);
    return file;
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw req.aborted || err.code === 'ERR_STREAM_PREMATURE_CLOSE' ? new Error('Upload interrupted.') : err;
  }
}

// `ui` marks the app's own files. Everything else (project files, the voice sample) is data:
// shown inline only when it is media the app plays or shows, otherwise sent as a download.
function serveFile(req, res, file, { ui = false } = {}) {
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    return send(res, 404, { error: 'Not found' });
  }
  if (!st.isFile()) return send(res, 404, { error: 'Not found' });
  const ext = path.extname(file).toLowerCase();
  const inline = ui || INLINE_MEDIA.has(ext);
  const type = (inline && MIME[ext]) || 'application/octet-stream';
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
  const base = {
    'content-type': type,
    'accept-ranges': 'bytes',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'content-security-policy': ui ? UI_CSP : FILE_CSP,
    ...(inline ? {} : { 'content-disposition': 'attachment' }),
  };
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
    if (start > end || start >= st.size) return send(res, 416, '', { 'content-range': `bytes */${st.size}` });
    res.writeHead(206, {
      ...base,
      'content-range': `bytes ${start}-${end}/${st.size}`,
      'content-length': end - start + 1,
    });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...base, 'content-length': st.size });
  fs.createReadStream(file).pipe(res);
}

async function appState() {
  const [providers, transcriber] = await Promise.all([detectProviders(), transcriberStatus()]);
  const active = await activeProvider();
  return {
    version: readJson(path.join(ROOT, 'package.json')).version,
    home: home(),
    ffmpeg: ffmpegPath() ? await ffmpegVersion() : null,
    transcriber,
    providers,
    active: active?.id || null,
    chosen: getConfig().provider || null,
    voice: voiceStatus(),
    styles: listStyles().map(({ dir, ...s }) => s),
    projects: listProjects().map(({ dir, ...p }) => p),
  };
}

async function projectState(id, dir) {
  const media = await loadMedia(dir);
  const transcripts = loadTranscripts(dir, media);
  const style = loadStyle(dir);
  const versions = listVersions(dir).map((v) => {
    const edit = readJson(path.join(v.dir, 'edit.json'));
    const words = outputWords(edit, transcripts);
    const { dir: _d, ...meta } = v;
    return {
      ...meta,
      edit,
      check: readJson(path.join(v.dir, 'check.json'), null),
      captions: buildCaptions(words, edit, style.values),
    };
  });
  const job = jobs.get(id);
  const { dir: _dir, ...meta } = summary(dir);
  return {
    ...meta,
    id,
    media: Object.fromEntries(
      Object.entries(media).map(([k, m]) => [
        k,
        {
          kind: m.kind,
          duration: m.duration,
          width: m.width,
          height: m.height,
          hasAudio: m.hasAudio,
          size: m.size,
          transcript: Boolean(transcripts[k]),
          words: transcripts[k]?.words?.length || 0,
          error: m.error,
        },
      ])
    ),
    versions,
    notes: loadNotes(dir),
    chat: readJson(path.join(dir, 'chat.json'), []),
    style: { doc: style.doc, raw: style.raw, values: style.values, lessons: style.lessons },
    references: listReferences(dir).map(({ dir: _r, ...r }) => r),
    job: job
      ? { running: job.running, action: job.action, events: job.events, eta: job.eta, started: job.started }
      : null,
  };
}

function projectDirOf(id) {
  const dir = path.join(projectsDir(), safeName(id));
  if (!isProject(dir)) throw Object.assign(new Error('No such project.'), { status: 404 });
  return dir;
}

async function route(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const method = req.method;

  if (parts[0] !== 'api') {
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = path.join(UI, rel);
    if (!inside(UI, file)) return send(res, 403, { error: 'Forbidden' });
    return serveFile(req, res, exists(file) ? file : path.join(UI, 'index.html'), { ui: true });
  }

  if (parts[1] === 'state' && method === 'GET') return send(res, 200, await appState());

  if (parts[1] === 'provider' && parts[2] === 'models' && method === 'GET') {
    try {
      return send(res, 200, { models: await listModels(url.searchParams.get('id') || '') });
    } catch (err) {
      return send(res, 200, { models: [], error: String(err.message).split(/\r?\n/)[0] });
    }
  }

  if (parts[1] === 'provider' && method === 'POST') {
    const body = await readBody(req);
    const p = PROVIDERS.find((x) => x.id === body.id);
    if (!p) return send(res, 400, { error: 'Unknown provider.' });
    if (parts[2] === 'test') {
      try {
        return send(res, 200, await testProvider(p.id));
      } catch (err) {
        return send(res, 200, { ok: false, error: String(err.message).split('\n').slice(0, 4).join(' ') });
      }
    }
    if (p.kind === 'api' && body.key) setSecret(p.key, String(body.key).trim());
    if (p.kind === 'custom' && typeof body.command === 'string')
      setConfig({ custom: { command: body.command.trim().slice(0, 500) } });
    if (body.model !== undefined)
      setConfig({ models: { ...(getConfig().models || {}), [p.id]: String(body.model).trim().slice(0, 120) } });
    if (body.effort !== undefined)
      setConfig({
        efforts: {
          ...(getConfig().efforts || {}),
          [p.id]: /^[a-z]{0,12}$/.test(String(body.effort)) ? String(body.effort) : '',
        },
      });
    setConfig({ provider: p.id });
    clearWhichCache();
    return send(res, 200, await appState());
  }

  if (parts[1] === 'voice') {
    const state = () => ({
      current: voiceStatus(),
      options: voiceOptions(),
      voices: LOCAL_VOICES,
      install: { running: voiceJob.running, text: voiceJob.text, progress: voiceJob.progress, error: voiceJob.error },
    });
    if (method === 'GET' && parts[2] === 'sample.wav') {
      const file = path.join(home(), 'voice', 'sample.wav');
      return exists(file) ? serveFile(req, res, file) : send(res, 404, { error: 'Not found' });
    }
    if (method === 'GET') return send(res, 200, state());
    if (method === 'POST') {
      const body = await readBody(req);
      const opt = voiceOptions().find((o) => o.id === body.engine);
      if (body.engine && !opt) return send(res, 400, { error: 'Unknown voice.' });
      if (opt?.key && typeof body.key === 'string' && body.key.trim()) setSecret(opt.key, body.key.trim());
      if (body.action === 'install') {
        if (!voiceJob.running) {
          Object.assign(voiceJob, { running: true, text: 'Starting', progress: null, error: null });
          installLocalVoice({
            emit: (e) =>
              Object.assign(voiceJob, e.text ? { text: e.text } : {}, {
                progress: e.progress ?? (e.text ? null : voiceJob.progress),
              }),
          })
            .then(() => Object.assign(voiceJob, { running: false, text: 'The voice is ready', progress: 1 }))
            .catch((err) =>
              Object.assign(voiceJob, {
                running: false,
                error: String(err.message || err)
                  .split('\n')
                  .slice(0, 3)
                  .join(' '),
              })
            );
        }
        return send(res, 200, state());
      }
      if (body.engine || body.name || body.speed)
        chooseVoice({ engine: body.engine, name: body.name, speed: body.speed });
      if (body.action === 'sample') {
        try {
          await voiceSample();
        } catch (err) {
          return send(res, 200, {
            ...state(),
            sampleError: String(err.message || err)
              .split('\n')
              .slice(0, 3)
              .join(' '),
          });
        }
        return send(res, 200, { ...state(), sample: true });
      }
      return send(res, 200, state());
    }
  }

  if (parts[1] === 'capabilities' && method === 'GET') return send(res, 200, await capabilities());
  if (parts[1] === 'capabilities' && parts[2] && method === 'POST') {
    const item = registry().find((x) => x.id === parts[2]);
    return item ? send(res, 200, { prompt: setupPrompt(item) }) : send(res, 404, { error: 'Not found' });
  }

  if (parts[1] === 'knowledge' && method === 'GET') {
    const name = safeName(parts[2] || 'CRAFT.md');
    const file = [path.join(ROOT, 'knowledge', name), path.join(ROOT, 'docs', name)].find(exists);
    return file ? send(res, 200, readText(file)) : send(res, 404, { error: 'Not found' });
  }

  if (parts[1] === 'projects' && parts.length === 2) {
    if (method === 'GET')
      return send(
        res,
        200,
        listProjects().map(({ dir, ...p }) => p)
      );
    if (method === 'POST') {
      const body = await readBody(req);
      const dir = createProject({
        name: String(body.name || 'Untitled').slice(0, 80),
        style: body.style || 'talking-head-short',
        brief: String(body.brief || '').slice(0, 4000),
      });
      return send(res, 200, { id: path.basename(dir) });
    }
  }

  if (parts[1] === 'projects' && parts[2]) {
    const id = parts[2];
    const dir = projectDirOf(id);
    const sub = parts[3];

    if (!sub && method === 'GET') return send(res, 200, await projectState(id, dir));

    if (sub === 'events' && method === 'GET') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      res.write('retry: 2000\n\n');
      if (!listeners.has(id)) listeners.set(id, new Set());
      listeners.get(id).add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 20000);
      req.on('close', () => {
        clearInterval(ping);
        listeners.get(id)?.delete(res);
      });
      return;
    }

    if (sub === 'file' && method === 'GET') {
      const file = path.join(dir, ...parts.slice(4));
      if (!inside(dir, file) || parts.slice(4).some((p) => p.startsWith('.') || p === 'secrets.json'))
        return send(res, 403, { error: 'Forbidden' });
      return serveFile(req, res, file);
    }

    if (sub === 'media') {
      if (method === 'PUT') {
        const name = url.searchParams.get('name') || 'upload';
        if (mediaKind(name) === 'other')
          return send(res, 400, { error: `"${name}" is not a video, picture or sound file Hasami can use.` });
        const file = await saveStream(req, mediaTarget(dir, name));
        touch(dir);
        return send(res, 200, { name: path.basename(file) });
      }
      if (method === 'POST') {
        const body = await readBody(req);
        const added = [];
        for (const p of [].concat(body.paths || body.path || []))
          added.push(path.basename(importMedia(dir, String(p).replace(/^"|"$/g, ''))));
        touch(dir);
        return send(res, 200, { added });
      }
      if (method === 'DELETE' && parts[4]) {
        const file = path.join(dir, 'media', safeName(parts[4]));
        if (inside(path.join(dir, 'media'), file)) fs.rmSync(file, { force: true });
        return send(res, 200, { ok: true });
      }
    }

    if (sub === 'references') {
      if (method === 'PUT') {
        const name = safeName(url.searchParams.get('name') || 'reference.mp4');
        const tmp = path.join(dir, 'references', `.upload-${Date.now()}-${name}`);
        await saveStream(req, tmp);
        try {
          const ref = await addReference(dir, tmp, { likes: url.searchParams.get('likes') || '', name });
          return send(res, 200, { id: ref.id, analysis: ref.analysis });
        } finally {
          fs.rmSync(tmp, { force: true });
        }
      }
      if (method === 'POST') {
        const body = await readBody(req);
        const ref = await addReference(dir, String(body.url || body.path || ''), { likes: body.likes || '' });
        return send(res, 200, { id: ref.id, analysis: ref.analysis });
      }
      if (method === 'DELETE' && parts[4]) {
        const target = path.join(dir, 'references', safeName(parts[4]));
        if (inside(path.join(dir, 'references'), target)) fs.rmSync(target, { recursive: true, force: true });
        return send(res, 200, { ok: true });
      }
    }

    if (sub === 'notes') {
      if (method === 'POST') return send(res, 200, addNote(dir, await readBody(req)));
      if (method === 'DELETE' && parts[4]) {
        updateNotes(dir, (n) => (n.id === parts[4] ? null : n));
        return send(res, 200, { ok: true });
      }
      if (method === 'PATCH' && parts[4]) {
        const body = await readBody(req);
        updateNotes(dir, (n) =>
          n.id === parts[4]
            ? {
                ...n,
                ...(body.text ? { text: String(body.text).slice(0, 2000) } : {}),
                ...(body.scope ? { scope: body.scope === 'style' ? 'style' : 'video' } : {}),
                ...(body.status ? { status: body.status === 'open' ? 'open' : 'applied' } : {}),
              }
            : n
        );
        return send(res, 200, { ok: true });
      }
    }

    if (sub === 'talk') {
      if (method === 'GET') return send(res, 200, loadTalk(dir));
      if (method === 'POST') {
        const body = await readBody(req);
        const busy = () => Boolean(jobs.get(id)?.running);
        if (busy())
          return send(res, 409, { error: 'The editor is building your video. Send this as a note when it is done.' });
        try {
          return send(res, 200, await talk(dir, body.message, { busy }));
        } catch (err) {
          return send(res, 200, {
            error: String(err.message || err)
              .split(/\r?\n/)
              .slice(0, 4)
              .join(' '),
            ...loadTalk(dir),
          });
        }
      }
    }

    if (sub === 'brief' && method === 'POST') {
      const body = await readBody(req);
      touch(dir, { brief: String(body.brief || '').slice(0, 4000) });
      return send(res, 200, { ok: true });
    }

    if (sub === 'run' && method === 'POST') {
      const body = await readBody(req);
      startJob(id, dir, String(body.action), body);
      return send(res, 200, { ok: true });
    }

    if (sub === 'cancel' && method === 'POST') {
      jobs.get(id)?.controller.abort();
      return send(res, 200, { ok: true });
    }

    if (sub === 'style') {
      if (method === 'PUT') {
        const body = await readBody(req);
        if (typeof body.doc === 'string') fs.writeFileSync(path.join(dir, 'style', 'STYLE.md'), body.doc);
        if (typeof body.lessons === 'string') fs.writeFileSync(path.join(dir, 'style', 'LESSONS.md'), body.lessons);
        if (body.raw && typeof body.raw === 'object') saveStyleValues(dir, body.raw);
        return send(res, 200, { ok: true });
      }
      if (method === 'POST' && parts[4] === 'save') {
        const body = await readBody(req);
        const styleId = saveStyleAs(dir, String(body.name || 'My style').slice(0, 60), { lock: Boolean(body.lock) });
        return send(res, 200, { id: styleId });
      }
    }

    if (sub === 'reveal' && method === 'POST') {
      // Open the project folder in the file manager.
      const cmd = IS_WIN ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open';
      const ok = await new Promise((resolve) => {
        const child = spawn(cmd, [dir], { detached: true, stdio: 'ignore' });
        child.once('error', () => resolve(false));
        child.once('spawn', () => resolve(true));
        child.unref();
      });
      return ok
        ? send(res, 200, { ok: true })
        : send(res, 500, { error: `Could not open the folder. It is here: ${dir}` });
    }
  }
  return send(res, 404, { error: 'Not found' });
}

export async function startServer({ port, open = true, window: ownWindow = false } = {}) {
  let bound = port || Number(process.env.HASAMI_PORT) || 4747;
  const server = http.createServer(async (req, res) => {
    try {
      const host = String(req.headers.host || '');
      // Only this computer may talk to the app (the Host check also stops DNS rebinding),
      // and only pages the app itself served may change anything: a browser sends their exact origin,
      // and the x-hasami header below makes any other page's request fail its preflight.
      if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return send(res, 403, { error: 'Forbidden' });
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) return send(res, 403, { error: 'Forbidden' });
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-hasami'] !== '1')
        return send(res, 403, { error: 'Forbidden' });
      await route(req, res, new URL(req.url, `http://${host}`));
    } catch (err) {
      if (!res.headersSent)
        send(res, err.status || 500, {
          error: String(err.message || err)
            .split('\n')
            .slice(0, 5)
            .join('\n'),
        });
      else res.end();
    }
  });
  await new Promise((resolve, reject) => {
    const tryListen = (attempt) => {
      server.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && !port && attempt < 20) {
          bound++;
          tryListen(attempt + 1);
        } else reject(err);
      });
      server.listen(bound, '127.0.0.1', resolve);
    };
    tryListen(0);
  });
  const address = `http://localhost:${bound}`;
  console.log(`Hasami is running at ${address}\nYour projects and styles: ${home()}\nPress Ctrl+C to stop.`);
  // `hasami app`: its own window (Chrome or Edge in app mode: no tabs, no address bar), so it feels like an app.
  const appBrowser = open && ownWindow && !process.env.HASAMI_NO_OPEN ? findBrowser() : null;
  if (appBrowser) {
    try {
      const profile = path.join(home(), '.app-window');
      spawn(appBrowser, [`--app=${address}`, `--user-data-dir=${profile}`, '--window-size=1440,900'], {
        detached: true,
        stdio: 'ignore',
      })
        .on('error', () => {})
        .unref();
      return { server, address, port: bound };
    } catch {
      /* fall back to the default browser below */
    }
  }
  if (open && !process.env.HASAMI_NO_OPEN) {
    const cmd = IS_WIN
      ? ['cmd', ['/c', 'start', '', address]]
      : process.platform === 'darwin'
        ? ['open', [address]]
        : ['xdg-open', [address]];
    try {
      spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore', windowsHide: true })
        .on('error', () => {}) // no browser opener here: the address is printed above
        .unref();
    } catch {
      /* the address is printed above */
    }
  }
  return { server, address, port: bound };
}
