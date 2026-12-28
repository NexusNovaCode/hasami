// A voice for videos made from words.
// Best first: your own recording, then a natural voice (a free one that runs on this computer, or a service
// you add a key for), then the computer's built-in voice as the last resort.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getConfig, getSecret, setConfig } from './config.js';
import { ffmpeg } from './ffmpeg.js';
import { deadline, ensureDir, exists, home, IS_WIN, ROOT, run, which } from './util.js';

const SPEAK = path.join(ROOT, 'scripts', 'speak.py');
const SPEAK_QWEN = path.join(ROOT, 'scripts', 'speak_qwen.py');

/** The voice Qwen makes when nobody described one. */
export const DEFAULT_DESCRIPTION =
  'A bright, curious woman in her late twenties with a natural American accent, explaining something cool to a friend. Warm, lively and conversational, a quick pace with real changes in pitch, a small smile in the voice. Close studio microphone, clean and dry.';

// The open model behind the local voice. Files come from the kokoro-onnx project's release page and are checked.
export const LOCAL_MODEL = {
  name: 'Kokoro',
  licence: 'Apache 2.0',
  files: [
    {
      name: 'kokoro-v1.0.onnx',
      bytes: 325532387,
      sha256: '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5',
      url: 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx',
    },
    {
      name: 'voices-v1.0.bin',
      bytes: 28214398,
      sha256: 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d',
      url: 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin',
    },
  ],
};
// A short list worth offering; the model has more (python scripts/speak.py lists them on a wrong name).
export const LOCAL_VOICES = [
  { id: 'af_heart', label: 'Heart: warm, American, female' },
  { id: 'af_bella', label: 'Bella: bright, American, female' },
  { id: 'am_michael', label: 'Michael: calm, American, male' },
  { id: 'am_fenrir', label: 'Fenrir: deep, American, male' },
  { id: 'bf_emma', label: 'Emma: British, female' },
  { id: 'bm_george', label: 'George: British, male' },
  { id: 'ef_dora', label: 'Dora: Spanish, female' },
  { id: 'em_alex', label: 'Alex: Spanish, male' },
];

export const voiceDir = () => path.join(home(), 'voice');
export function localPython() {
  const dir = voiceDir();
  const cfg = getConfig().voice?.python;
  return (
    [cfg, path.join(dir, 'venv', 'Scripts', 'python.exe'), path.join(dir, 'venv', 'bin', 'python')]
      .filter(Boolean)
      .find(exists) || null
  );
}
export function localReady() {
  return Boolean(localPython()) && LOCAL_MODEL.files.every((f) => exists(path.join(voiceDir(), f.name)));
}

const ENGINES = [
  {
    id: 'local',
    name: 'Kokoro, on this computer',
    quality: 'natural',
    cost: 'Free. About 350 MB once. Nothing leaves this computer.',
    ready: () => localReady(),
  },
  {
    id: 'qwen',
    name: 'Qwen, on this computer',
    quality: 'natural',
    cost: 'Free, more lively than Kokoro. Needs an NVIDIA graphics card and about 9 GB.',
    local: true,
    ready: () => exists(getConfig().voice?.qwen_python || ''),
  },
  {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    quality: 'natural',
    cost: 'Paid service with a small free allowance. Your key.',
    key: 'ELEVENLABS_API_KEY',
    untested: true,
    where: 'elevenlabs.io, Developers, API keys',
    extra: 'ELEVENLABS_VOICE_ID picks the voice.',
  },
  {
    id: 'fish',
    name: 'Fish Audio',
    quality: 'natural',
    cost: 'Free developer tier with limits, then paid. Your key.',
    key: 'FISH_API_KEY',
    untested: true,
    where: 'fish.audio, Developers, API keys',
    extra: 'FISH_VOICE_ID picks a voice from their library; FISH_MODEL the model (default s3-pro-free).',
  },
  {
    id: 'google',
    name: 'Google Cloud voices',
    quality: 'natural',
    cost: 'Paid per character after a free monthly allowance. Your key.',
    key: 'GOOGLE_TTS_API_KEY',
    untested: true,
    where: 'console.cloud.google.com: enable Text-to-Speech, then create an API key',
    extra: 'GOOGLE_TTS_VOICE and GOOGLE_TTS_LANG pick the voice.',
  },
  {
    id: 'gemini',
    name: 'Gemini voices (Google AI Studio)',
    quality: 'natural',
    cost: 'A small free daily allowance, then paid per use. Your key.',
    key: 'GEMINI_API_KEY',
    where: 'aistudio.google.com: create an API key',
    extra:
      'GEMINI_TTS_VOICE picks one of its 30 voices (Charon, Schedar, Autonoe, Aoede, ...), GEMINI_TTS_STYLE a tone note ("bright and quick, like telling a friend"), GEMINI_TTS_MODEL the model. Chosen only when you pick it: "hasami voice use gemini".',
  },
  {
    id: 'openai',
    name: 'OpenAI voice',
    quality: 'natural',
    cost: 'Paid per use. Your key.',
    key: 'OPENAI_API_KEY',
    untested: true,
    where: 'platform.openai.com, API keys',
    extra: 'OPENAI_TTS_VOICE picks the voice.',
  },
  {
    id: 'system',
    name: IS_WIN ? 'Windows voice' : process.platform === 'darwin' ? 'macOS voice' : 'espeak',
    quality: 'basic',
    cost: 'Built in. Plain.',
    ready: () =>
      IS_WIN || Boolean(process.platform === 'darwin' ? which('say') : which('espeak-ng') || which('espeak')),
  },
];

/** Every voice Hasami can use, with whether it is ready and which one is in use. */
export function voiceOptions() {
  const current = voiceStatus().kind;
  return ENGINES.map(({ ready, ...e }) => ({
    ...e,
    ready: e.key ? Boolean(getSecret(e.key)) : ready(),
    current: e.id === current,
  }));
}

/** The voice that will speak: the one you chose if it is ready, else the best one that is. */
export function voiceStatus() {
  const cfg = getConfig().voice || {};
  const isReady = (e) => (e.key ? Boolean(getSecret(e.key)) : e.ready());
  // Without a choice: a voice service you set up on purpose, then the free local voice, then the built-in one.
  // Gemini is never picked on its own: a Gemini key is often there for chat, not for a voice.
  const order = ['elevenlabs', 'fish', 'google', 'local', 'qwen', 'openai', 'system'];
  const pick =
    ENGINES.find((e) => e.id === cfg.engine && isReady(e)) ||
    order.map((id) => ENGINES.find((e) => e.id === id)).find(isReady);
  if (!pick)
    return {
      kind: 'none',
      label: 'none',
      quality: 'none',
      hint: 'Run "hasami voice setup" for a free natural voice, or record the narration yourself and add it to the project.',
    };
  return {
    kind: pick.id,
    label: pick.id === 'local' ? `Kokoro (${cfg.name || 'af_heart'})` : pick.name,
    quality: pick.quality,
    name: cfg.name || null,
    speed: Number(cfg.speed) || 1,
    describe: cfg.describe || null,
  };
}

export function chooseVoice({ engine, name, speed, describe, python }) {
  const cur = getConfig().voice || {};
  if (engine && !ENGINES.some((e) => e.id === engine))
    throw new Error(`Unknown voice "${engine}". One of: ${ENGINES.map((e) => e.id).join(', ')}`);
  if (python && !exists(python)) throw new Error(`There is no Python at ${python}`);
  setConfig({
    voice: {
      ...cur,
      ...(python ? { qwen_python: path.resolve(python) } : {}),
      ...(describe ? { describe: String(describe).slice(0, 600) } : {}),
      ...(engine ? { engine } : {}),
      ...(name ? { name: String(name).slice(0, 60) } : {}),
      ...(speed ? { speed: Math.min(1.4, Math.max(0.7, Number(speed) || 1)) } : {}),
    },
  });
  return voiceStatus();
}

// ---------- engines ----------

async function systemVoice(text, wav, signal) {
  const dir = path.dirname(wav);
  const txt = wav + '.txt';
  fs.writeFileSync(txt, text);
  if (IS_WIN) {
    const ps = path.join(dir, 'say.ps1');
    fs.writeFileSync(
      ps,
      [
        'param($In, $Out)',
        'Add-Type -AssemblyName System.Speech',
        '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
        '$s.Rate = 1',
        '$s.SetOutputToWaveFile($Out)',
        '$s.Speak([IO.File]::ReadAllText($In))',
        '$s.Dispose()',
      ].join('\r\n')
    );
    const res = await run(
      which('powershell') || 'powershell',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps, txt, wav],
      { timeout: 10 * 60 * 1000, signal }
    );
    if (res.code !== 0) throw new Error('The Windows voice failed: ' + res.err.trim().split('\n').slice(-2).join(' '));
  } else if (process.platform === 'darwin') {
    const aiff = wav + '.aiff';
    const res = await run(which('say'), ['-f', txt, '-o', aiff], { signal });
    if (res.code !== 0) throw new Error('The macOS voice failed.');
    await ffmpeg(['-i', aiff, wav]);
  } else {
    const res = await run(which('espeak-ng') || which('espeak'), ['-f', txt, '-w', wav, '-s', '155'], { signal });
    if (res.code !== 0) throw new Error('espeak failed.');
  }
}

/** One voice per description, kept as a recording, so every video has the same narrator. */
export const describedVoice = (describe) =>
  path.join(voiceDir(), 'described', createHash('sha256').update(describe).digest('hex').slice(0, 12) + '.wav');

async function qwenVoice(pieces, dir, status, signal) {
  const describe = status.describe || DEFAULT_DESCRIPTION;
  const batch = path.join(dir, 'batch.json');
  fs.writeFileSync(
    batch,
    JSON.stringify({
      describe,
      ref: describedVoice(describe),
      items: pieces.map((p) => ({ text: p.text, out: p.file })),
    })
  );
  speakReply(
    await run(getConfig().voice.qwen_python, [SPEAK_QWEN, '--batch', batch], { timeout: 60 * 60 * 1000, signal })
  );
}

async function localVoice(pieces, dir, status, signal) {
  const batch = path.join(dir, 'batch.json');
  fs.writeFileSync(
    batch,
    JSON.stringify({
      voice: status.name || 'af_heart',
      speed: status.speed || 1,
      items: pieces.map((p) => ({ text: p.text, out: p.file })),
    })
  );
  const res = await run(localPython(), [SPEAK, '--batch', batch, '--dir', voiceDir()], {
    timeout: 30 * 60 * 1000,
    signal,
  });
  speakReply(res);
}

/** The scripts answer with one line of JSON. Anything else is an error, with what they printed. */
function speakReply(res) {
  let reply = {};
  try {
    reply = JSON.parse(res.out.trim().split('\n').at(-1));
  } catch {
    /* not JSON: report what it printed */
  }
  if (res.code !== 0 || !reply.ok)
    throw new Error(
      'The local voice failed: ' +
        (reply.error || res.err.trim().split('\n').slice(-2).join(' ')) +
        (reply.voices ? `. Voices: ${reply.voices.join(', ')}` : '')
    );
}

/** The first base64 audio payload anywhere in a JSON reply, with its type. */
function findAudio(node) {
  if (Array.isArray(node)) {
    for (const v of node) {
      const f = findAudio(v);
      if (f) return f;
    }
  } else if (node && typeof node === 'object') {
    const mime = String(node.mime_type || node.mimeType || node.type || '');
    if (typeof node.data === 'string' && (/audio/.test(mime) || node.data.length > 2000))
      return { data: node.data, mime };
    for (const v of Object.values(node)) {
      const f = findAudio(v);
      if (f) return f;
    }
  }
  return null;
}

/** A mono 16-bit WAV around raw PCM samples. */
function wavFromPcm(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

async function apiVoice(kind, text, out, status, signal) {
  const limit = deadline(signal, 5 * 60 * 1000);
  let res;
  if (kind === 'elevenlabs') {
    const voice = process.env.ELEVENLABS_VOICE_ID || status.name || 'JBFqnCBsd6RMkjVDRZzb';
    res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}`, {
      method: 'POST',
      signal: limit,
      headers: { 'xi-api-key': getSecret('ELEVENLABS_API_KEY'), 'content-type': 'application/json' },
      body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2' }),
    });
  } else if (kind === 'fish') {
    const ref = process.env.FISH_VOICE_ID || status.name;
    res = await fetch('https://api.fish.audio/v1/tts', {
      method: 'POST',
      signal: limit,
      headers: {
        authorization: `Bearer ${getSecret('FISH_API_KEY')}`,
        'content-type': 'application/json',
        model: process.env.FISH_MODEL || 's3-pro-free',
      },
      body: JSON.stringify({ text, format: 'mp3', ...(ref ? { reference_id: ref } : {}) }),
    });
  } else if (kind === 'gemini') {
    // The request Studio-Core uses (tested there): the text, a tone note beside it, one fixed voice.
    const part = { type: 'text', text };
    const style = process.env.GEMINI_TTS_STYLE || '';
    if (style) part.annotations = [{ type: 'speech_metadata', style }];
    res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      signal: limit,
      headers: { 'x-goog-api-key': getSecret('GEMINI_API_KEY'), 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts',
        input: [{ type: 'user_input', content: [part] }],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice: process.env.GEMINI_TTS_VOICE || status.name || 'Charon' }] },
      }),
    });
    if (res.ok) {
      const found = findAudio(await res.json());
      if (!found) throw new Error('The Gemini voice answered without audio.');
      const raw = Buffer.from(found.data, 'base64');
      // Raw 16-bit PCM (audio/L16 or audio/pcm) gets a WAV header so ffmpeg can read it; anything else is a file already.
      const rate = Number(/rate=(\d+)/.exec(found.mime)?.[1]) || 24000;
      return fs.writeFileSync(out, /l16|pcm/i.test(found.mime) ? wavFromPcm(raw, rate) : raw);
    }
  } else if (kind === 'google') {
    const lang = process.env.GOOGLE_TTS_LANG || 'en-US';
    const name = process.env.GOOGLE_TTS_VOICE || status.name;
    res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
      method: 'POST',
      signal: limit,
      headers: { 'x-goog-api-key': getSecret('GOOGLE_TTS_API_KEY'), 'content-type': 'application/json' },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: lang, ...(name ? { name } : {}) },
        audioConfig: { audioEncoding: 'MP3' },
      }),
    });
    if (res.ok) return fs.writeFileSync(out, Buffer.from((await res.json()).audioContent, 'base64'));
  } else {
    res = await fetch((process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1') + '/audio/speech', {
      method: 'POST',
      signal: limit,
      headers: { authorization: `Bearer ${getSecret('OPENAI_API_KEY')}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts',
        voice: process.env.OPENAI_TTS_VOICE || status.name || 'alloy',
        input: text,
      }),
    });
  }
  if (!res.ok) throw new Error(`The voice service answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
}

// ---------- the script's marks ----------

/** "[pause 0.8]" in a script is a held silence. Returns the spoken pieces and the silence after each. */
export function splitPauses(script) {
  const out = [];
  let last = 0;
  const re = /\[pause\s+(\d+(?:\.\d+)?)\s*s?\]/gi;
  let m;
  const push = (text, pause) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean) out.push({ text: clean, pause });
    else if (out.length && pause) out.at(-1).pause += pause;
  };
  while ((m = re.exec(script))) {
    push(script.slice(last, m.index), Math.min(6, Math.max(0.15, Number(m[1]))));
    last = m.index + m[0].length;
  }
  push(script.slice(last), 0);
  return out;
}
/** About how long a script takes to read, its pauses included. */
export const scriptSeconds = (script, wpm = 160) =>
  splitPauses(String(script)).reduce((t, p) => t + (p.text.split(/\s+/).length / wpm) * 60 + p.pause, 0);
/** The script as it is read and captioned: without the marks. */
export const spokenText = (script) =>
  String(script)
    .replace(/\[pause\s+[\d.]+\s*s?\]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// A light finish every generated voice gets: rumble out, a little less box, a little presence, gentle levelling.
// A style can replace it ("voice": { "finish": "<ffmpeg audio filters>" }) or switch it off ("finish": false).
const FINISH =
  'highpass=f=70,equalizer=f=280:t=q:w=1.2:g=-2,equalizer=f=3200:t=q:w=1:g=1.5,acompressor=threshold=-21dB:ratio=2.5:attack=10:release=140:makeup=2';
const TRIM =
  'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.12,areverse';

/** Speak a script into a sound file. opts: { name, speed, finish } from the style, and signal. Returns { file, voice }. */
export async function speak(script, outFile, opts = {}) {
  const base = voiceStatus();
  if (base.kind === 'none') throw new Error('No voice is available. ' + base.hint);
  const status = { ...base, name: opts.name || base.name, speed: opts.speed || base.speed };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-voice-'));
  try {
    const pieces = splitPauses(script).map((p, i) => ({
      ...p,
      file: path.join(tmp, `p${i}.${['local', 'qwen', 'system'].includes(status.kind) ? 'wav' : 'mp3'}`),
    }));
    if (!pieces.length) throw new Error('There is nothing to say: the script is empty.');
    if (status.kind === 'local') await localVoice(pieces, tmp, status, opts.signal);
    else if (status.kind === 'qwen') await qwenVoice(pieces, tmp, status, opts.signal);
    else
      for (const p of pieces)
        status.kind === 'system'
          ? await systemVoice(p.text, p.file, opts.signal)
          : await apiVoice(status.kind, p.text, p.file, status, opts.signal);
    // Each piece trimmed, the held silences put back exactly, then one finish over the whole take.
    const args = [];
    const chain = [];
    pieces.forEach((p, i) => {
      args.push('-i', p.file);
      chain.push(
        `[${i}:a]aresample=48000,aformat=channel_layouts=mono,${TRIM}${p.pause ? `,apad=pad_dur=${p.pause}` : ''}[a${i}]`
      );
    });
    // Kokoro takes the speed itself; Qwen's take is sped up here, at the same pitch.
    const tempo = status.kind === 'qwen' && status.speed !== 1 ? `,atempo=${status.speed}` : '';
    const finish =
      opts.finish === false || status.kind === 'system'
        ? ''
        : typeof opts.finish === 'string' && /^[\w=:.,\-+ ]+$/.test(opts.finish)
          ? opts.finish
          : FINISH;
    chain.push(
      `${pieces.map((_, i) => `[a${i}]`).join('')}concat=n=${pieces.length}:v=0:a=1${tempo}${finish ? ',' + finish : ''}[out]`
    );
    await ffmpeg([...args, '-filter_complex', chain.join(';'), '-map', '[out]', '-ar', '48000', '-ac', '1', outFile]);
    return { file: outFile, voice: status };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---------- installing the local voice ----------

async function findPython() {
  const candidates = [];
  if (process.env.HASAMI_PYTHON) candidates.push([process.env.HASAMI_PYTHON, []]);
  if (IS_WIN && which('py')) for (const v of ['-3.12', '-3.11', '-3.13', '-3.10']) candidates.push([which('py'), [v]]);
  for (const name of ['python3.12', 'python3.11', 'python3.13', 'python3.10', 'python3', 'python'])
    if (which(name)) candidates.push([which(name), []]);
  for (const [cmd, pre] of candidates) {
    const res = await run(cmd, [...pre, '-c', 'import sys; print(sys.version_info[0], sys.version_info[1])'], {
      timeout: 30000,
    }).catch(() => null);
    const [major, minor] = (res?.out || '').trim().split(' ').map(Number);
    if (res?.code === 0 && major === 3 && minor >= 10 && minor <= 13) return { cmd, pre };
  }
  return null;
}

function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    fs.createReadStream(file)
      .on('data', (d) => hash.update(d))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject);
  });
}

async function download(f, dir, onProgress, signal) {
  const target = path.join(dir, f.name);
  if (exists(target) && fs.statSync(target).size === f.bytes && (await sha256(target)) === f.sha256) return;
  const part = target + '.part';
  const res = await fetch(f.url, { signal, redirect: 'follow' });
  if (!res.ok || !res.body)
    throw new Error(`Could not download ${f.name} (${res.status}). Check your connection and run the setup again.`);
  const file = fs.createWriteStream(part);
  let got = 0;
  for await (const chunk of res.body) {
    got += chunk.length;
    if (!file.write(chunk)) await new Promise((r) => file.once('drain', r));
    onProgress(got);
  }
  await new Promise((r) => file.end(r));
  if ((await sha256(part)) !== f.sha256) {
    fs.rmSync(part, { force: true });
    throw new Error(
      `${f.name} did not arrive intact (its checksum is wrong). Nothing was installed from it; run the setup again.`
    );
  }
  fs.renameSync(part, target);
}

/** Install the free local voice into your Hasami folder: its own Python environment, two packages, two model files. */
export async function installLocalVoice({ emit = () => {}, signal } = {}) {
  const dir = ensureDir(voiceDir());
  emit({ step: 'python', text: 'Looking for Python' });
  const py = await findPython();
  if (!py)
    throw new Error(
      'The local voice needs Python 3.10 to 3.13. Install it from python.org (Windows: winget install Python.Python.3.12), then run "hasami voice setup" again. Or use a voice service instead: "hasami voice".'
    );
  if (!localPython()) {
    emit({ step: 'venv', text: 'Making a private Python environment' });
    const res = await run(py.cmd, [...py.pre, '-m', 'venv', path.join(dir, 'venv')], { timeout: 5 * 60 * 1000 });
    if (res.code !== 0)
      throw new Error('Could not create the Python environment: ' + res.err.trim().split('\n').slice(-2).join(' '));
  }
  emit({ step: 'packages', text: 'Installing the voice packages (kokoro-onnx, soundfile)' });
  const pip = await run(
    localPython(),
    ['-m', 'pip', 'install', '--disable-pip-version-check', '--quiet', 'kokoro-onnx', 'soundfile'],
    { timeout: 20 * 60 * 1000 }
  );
  if (pip.code !== 0)
    throw new Error('Installing the voice packages failed: ' + pip.err.trim().split('\n').slice(-3).join(' '));
  const total = LOCAL_MODEL.files.reduce((s, f) => s + f.bytes, 0);
  let before = 0;
  for (const f of LOCAL_MODEL.files) {
    emit({
      step: 'model',
      text: `Downloading the voice model (${Math.round(total / 1e6)} MB)`,
      progress: before / total,
    });
    await download(f, dir, (got) => emit({ step: 'model', progress: (before + got) / total }), signal);
    before += f.bytes;
  }
  emit({ step: 'test', text: 'Saying a first sentence' });
  const check = await run(localPython(), [SPEAK, '--check', '--dir', dir], { timeout: 5 * 60 * 1000 });
  if (check.code !== 0)
    throw new Error(
      'The voice was installed but does not start: ' + (check.out || check.err).trim().split('\n').slice(-2).join(' ')
    );
  if (!getConfig().voice?.engine) chooseVoice({ engine: 'local' });
  const sample = await voiceSample();
  emit({ step: 'done', text: 'The voice is ready' });
  return { dir, sample };
}

/** A short sample in the current voice, for "hear it" buttons. */
export async function voiceSample(text = 'This is the voice your videos will use. If you like it, you are set.') {
  const file = path.join(ensureDir(voiceDir()), 'sample.wav');
  fs.rmSync(file, { force: true });
  await speak(text, file);
  return file;
}

/** Word times when no transcriber is installed: spread the script over the sound by length, with rests at punctuation. */
export function estimateWords(text, duration) {
  const tokens = String(text).split(/\s+/).filter(Boolean);
  const weight = (w) => w.replace(/[^\p{L}\p{N}]/gu, '').length + 2 + (/[.!?]$/.test(w) ? 7 : /[,;:]$/.test(w) ? 3 : 0);
  const total = tokens.reduce((s, w) => s + weight(w), 0) || 1;
  let t = 0;
  return tokens.map((w) => {
    const span = (weight(w) / total) * duration;
    const spoken = span * ((w.replace(/[^\p{L}\p{N}]/gu, '').length + 2) / weight(w));
    const word = { w, s: Math.round(t * 1000) / 1000, e: Math.round((t + spoken) * 1000) / 1000 };
    t += span;
    return word;
  });
}
