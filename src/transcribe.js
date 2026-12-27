// Word-level transcripts. Local first (free, private), an API as the fallback, none as a valid answer.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getSecret } from './config.js';
import { ffmpeg } from './ffmpeg.js';
import { deadline, IS_WIN, ROOT, run, which } from './util.js';

const SCRIPT = path.join(ROOT, 'scripts', 'transcribe.py');

let localCache;
/** Find a Python that has a Whisper package. Returns { cmd, args, engine } or null. */
export async function findLocalTranscriber() {
  if (localCache !== undefined) return localCache;
  const candidates = [];
  if (process.env.HASAMI_PYTHON) candidates.push([process.env.HASAMI_PYTHON, []]);
  for (const name of ['python3', 'python']) if (which(name)) candidates.push([which(name), []]);
  if (IS_WIN && which('py')) for (const v of ['-3.12', '-3.11', '-3.13', '-3']) candidates.push([which('py'), [v]]);
  for (const [cmd, pre] of candidates) {
    try {
      const res = await run(cmd, [...pre, SCRIPT, 'x', '--check'], { timeout: 60000 });
      if (res.code === 0) {
        const engine = JSON.parse(res.out.trim()).engine;
        localCache = { cmd, args: pre, engine };
        return localCache;
      }
    } catch {
      /* try the next one */
    }
  }
  localCache = null;
  return null;
}

export async function transcriberStatus() {
  const local = await findLocalTranscriber();
  if (local) return { ready: true, kind: 'local', label: `${local.engine} (on this computer)` };
  // Cloud transcription uploads audio, so it is never chosen just because a key exists (that key may be for chat).
  const cloud = String(process.env.HASAMI_TRANSCRIBER || '').toLowerCase();
  if (cloud === 'groq' && getSecret('GROQ_API_KEY')) return { ready: true, kind: 'groq', label: 'Groq Whisper API' };
  if (cloud === 'openai' && getSecret('OPENAI_API_KEY'))
    return { ready: true, kind: 'openai', label: 'OpenAI Whisper API' };
  return {
    ready: false,
    kind: 'none',
    label: 'none',
    hint: 'Install a free local one with: pip install faster-whisper   (or, to upload audio to a cloud service, set HASAMI_TRANSCRIBER=groq or openai with its key)',
  };
}

async function extractAudio(mediaFile, format) {
  const out = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-')),
    format === 'mp3' ? 'audio.mp3' : 'audio.wav'
  );
  const codec = format === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', '48k'] : ['-c:a', 'pcm_s16le'];
  await ffmpeg(['-i', mediaFile, '-vn', '-ac', '1', '-ar', '16000', ...codec, out]);
  return out;
}

async function viaApi(kind, audioFile, language, signal) {
  const cfg =
    kind === 'groq'
      ? {
          url: 'https://api.groq.com/openai/v1/audio/transcriptions',
          key: getSecret('GROQ_API_KEY'),
          model: 'whisper-large-v3',
        }
      : {
          url: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1') + '/audio/transcriptions',
          key: getSecret('OPENAI_API_KEY'),
          model: 'whisper-1',
        };
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(audioFile)]), 'audio.mp3');
  form.append('model', cfg.model);
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'word');
  if (language) form.append('language', language);
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.key}` },
    body: form,
    signal: deadline(signal, 15 * 60 * 1000),
  });
  if (!res.ok) throw new Error(`Transcription API answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const words = (data.words || []).map((w) => ({
    w: String(w.word).trim(),
    s: Math.round(w.start * 1000) / 1000,
    e: Math.round(w.end * 1000) / 1000,
  }));
  return { engine: `${kind}:${cfg.model}`, language: data.language, words };
}

/**
 * Transcribe one media file. Returns { engine, language, words, text } or null when no transcriber exists.
 * opts: language, signal
 */
export async function transcribe(mediaFile, opts = {}) {
  const status = await transcriberStatus();
  if (!status.ready) return null;
  const language = opts.language || process.env.HASAMI_LANGUAGE || undefined;
  let result;
  const audio = await extractAudio(mediaFile, status.kind === 'local' ? 'wav' : 'mp3');
  try {
    if (status.kind === 'local') {
      const local = await findLocalTranscriber();
      const model = process.env.HASAMI_WHISPER_MODEL || 'small';
      const args = [...local.args, SCRIPT, audio, '--model', model, ...(language ? ['--language', language] : [])];
      const res = await run(local.cmd, args, {
        timeout: 60 * 60 * 1000,
        signal: opts.signal,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      });
      if (res.code !== 0) throw new Error('Transcription failed:\n' + res.err.trim().split('\n').slice(-6).join('\n'));
      result = JSON.parse(res.out.slice(res.out.indexOf('{')));
    } else {
      result = await viaApi(status.kind, audio, language, opts.signal);
    }
  } finally {
    fs.rmSync(path.dirname(audio), { recursive: true, force: true });
  }
  result.words = (result.words || []).filter((w) => w.w && w.e > w.s);
  result.text = result.words.map((w) => w.w).join(' ');
  return result;
}
