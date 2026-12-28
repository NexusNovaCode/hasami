// The "editor's brain": whichever AI the user already has. A subscription CLI, a local model, or an API key.
// Every provider does one job here: take a prompt, return text. The engine does the rest.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getConfig, getSecret } from './config.js';
import { deadline, readJson, run, which } from './util.js';

// How hard the model thinks. Claude Code takes --effort, Codex a config value; Antigravity's model names carry it already.
export const EFFORTS = {
  claude: ['low', 'medium', 'high', 'xhigh', 'max'],
  codex: ['low', 'medium', 'high', 'xhigh', 'max'],
  anthropic: ['low', 'medium', 'high', 'xhigh', 'max'],
};

const MIN = 60 * 1000;

export const PROVIDERS = [
  {
    id: 'claude',
    name: 'Claude Code',
    kind: 'cli',
    bin: 'claude',
    uses: 'your Claude subscription or API login',
    signIn: 'Run "claude" once in a terminal and sign in.',
    install: 'npm install -g @anthropic-ai/claude-code',
  },
  {
    id: 'codex',
    name: 'Codex CLI',
    kind: 'cli',
    bin: 'codex',
    uses: 'your ChatGPT subscription or API login',
    signIn: 'Run "codex login".',
    install: 'npm install -g @openai/codex',
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    kind: 'cli',
    bin: 'gemini',
    uses: 'a Gemini API key or a work account; Google moved personal accounts to Antigravity',
    signIn: 'Run "gemini" once in a terminal and sign in. With a personal Google account, use Antigravity instead.',
    install: 'npm install -g @google/gemini-cli',
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    kind: 'cli',
    bin: 'opencode',
    uses: 'whichever provider OpenCode is signed in to',
    signIn: 'Run "opencode auth login".',
    install: 'npm install -g opencode-ai',
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    kind: 'cli',
    bin: 'agy',
    uses: 'your Google Antigravity login',
    signIn: 'Run "agy" once in a terminal and sign in.',
    install: 'Install Antigravity; it adds the "agy" command.',
  },
  {
    id: 'ollama',
    name: 'Ollama (local model)',
    kind: 'local',
    uses: 'a model running on this computer, free and private',
    signIn: 'Start Ollama and pull a model, for example: ollama pull qwen3',
    install: 'https://ollama.com',
  },
  {
    id: 'custom',
    name: 'Custom command',
    kind: 'custom',
    uses: 'any program that reads a prompt and prints an answer: a local model runner, your own script',
  },
  {
    id: 'anthropic',
    name: 'Anthropic API key',
    kind: 'api',
    key: 'ANTHROPIC_API_KEY',
    uses: 'pay per use',
    defaultModel: 'claude-sonnet-5-6',
  },
  {
    id: 'openai',
    name: 'OpenAI API key (or any compatible endpoint)',
    kind: 'api',
    key: 'OPENAI_API_KEY',
    uses: 'pay per use; set OPENAI_BASE_URL for OpenRouter, Groq, LM Studio and others',
    defaultModel: 'gpt-5',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter API key',
    kind: 'api',
    key: 'OPENROUTER_API_KEY',
    uses: 'pay per use, many models',
    defaultModel: 'anthropic/claude-sonnet-5.6',
  },
];

async function ollamaModels() {
  try {
    const res = await fetch((process.env.OLLAMA_HOST || 'http://127.0.0.1:11434') + '/api/tags', {
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    return ((await res.json()).models || []).map((m) => m.name);
  } catch {
    return null;
  }
}

/** What is installed and usable on this machine, without starting anything or spending anything. */
export async function detectProviders() {
  const chosen = getConfig().provider || null;
  const out = [];
  for (const p of PROVIDERS) {
    const row = {
      id: p.id,
      name: p.name,
      kind: p.kind,
      uses: p.uses,
      experimental: Boolean(p.experimental),
      available: false,
      detail: '',
      hint: '',
    };
    if (p.kind === 'cli') {
      const bin = which(p.bin);
      row.available = Boolean(bin);
      row.detail = bin ? 'installed' : 'not installed';
      row.hint = bin ? p.signIn : p.install;
    } else if (p.kind === 'local') {
      const models = await ollamaModels();
      row.available = Boolean(models?.length);
      row.models = models || [];
      row.detail =
        models === null
          ? which('ollama')
            ? 'installed, not running'
            : 'not installed'
          : models.length
            ? `${models.length} model${models.length > 1 ? 's' : ''}`
            : 'running, no model pulled';
      row.hint = row.available ? '' : p.signIn;
    } else if (p.kind === 'custom') {
      const cmd = getConfig().custom?.command || '';
      row.available = Boolean(cmd);
      row.detail = cmd ? cmd.split(' ')[0] : 'not set';
      row.command = cmd;
      row.hint =
        'Give the command that should answer, for example: ollama run qwen3   The prompt is sent on standard input; write {file} in the command to get a file path instead.';
    } else {
      row.available = Boolean(getSecret(p.key));
      row.detail = row.available ? 'key set' : 'no key';
      row.hint = row.available ? '' : `Set ${p.key} in your environment, or run: hasami connect ${p.id}`;
    }
    row.selected = chosen === p.id;
    row.model = getConfig().models?.[p.id] || '';
    row.effort = getConfig().efforts?.[p.id] || '';
    row.efforts = EFFORTS[p.id] || [];
    out.push(row);
  }
  return out;
}

// Models each AI can switch to from the chat bar. '' always means "the AI's own default".
const KNOWN_MODELS = {
  claude: [
    ['opus', 'Opus'],
    ['sonnet', 'Sonnet'],
    ['haiku', 'Haiku'],
  ],
  anthropic: [
    ['claude-opus-5-6', 'Claude Opus 5.6'],
    ['claude-sonnet-5-6', 'Claude Sonnet 5.6'],
    ['claude-haiku-5-5', 'Claude Haiku 5.5'],
  ],
};
const modelCache = new Map();
const LEVEL = /-(minimal|low|medium|high|xhigh|max)$/;

/**
 * Antigravity lists one model per effort ("gemini-4-neon-medium", "Gemini 4 Neon (Medium)").
 * Fold them into one model with its effort levels, so model and effort are two separate choices.
 */
export function groupLevels(rows) {
  const out = [];
  for (const r of rows) {
    const m = r.id.match(LEVEL);
    if (!m) {
      out.push({ id: r.id, label: r.label, efforts: [] });
      continue;
    }
    const id = r.id.replace(LEVEL, '');
    let g = out.find((x) => x.id === id);
    if (!g) out.push((g = { id, label: r.label.replace(/\s*\([^)]*\)\s*$/, ''), efforts: [], joined: true }));
    g.efforts.push(m[1]);
  }
  const order = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
  for (const g of out) g.efforts.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return out;
}

/** The exact model name to hand the program: a folded model gets its effort back on the end. */
function modelArg(providerId, model, effort) {
  const g = modelCache.get(providerId)?.models.find((x) => x.id === model);
  if (!g?.joined) return model;
  const lv = g.efforts.includes(effort) ? effort : g.efforts.includes('medium') ? 'medium' : g.efforts[0];
  return `${model}-${lv}`;
}

/** The models an AI offers, as [{ id, label }]. Asks the AI's own program when it can list them. */
export async function listModels(providerId) {
  const hit = modelCache.get(providerId);
  if (hit && Date.now() - hit.at < 30 * MIN) return hit.models;
  const p = PROVIDERS.find((x) => x.id === providerId);
  if (!p) throw new Error(`Unknown provider "${providerId}".`);
  let models = (KNOWN_MODELS[providerId] || []).map(([id, label]) => ({ id, label }));
  if (providerId === 'codex') {
    // Codex keeps the models this account may use, with the effort levels each allows, in its own cache.
    const cache = readJson(
      path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'models_cache.json'),
      {}
    );
    models = (cache.models || [])
      .filter((m) => m.slug && m.visibility !== 'hide')
      .map((m) => ({
        id: m.slug,
        label: m.display_name || m.slug,
        efforts: (m.supported_reasoning_levels || []).map((r) => r.effort).filter(Boolean),
      }));
  } else if (providerId === 'antigravity' && which('agy')) {
    const res = await run(which('agy'), ['models'], { timeout: 90 * 1000 });
    models = groupLevels(
      res.out
        .split(/\r?\n/)
        .map((l) => l.split('\t'))
        .filter((c) => c.length >= 2 && /^[\w.-]+$/.test(c[0].trim()))
        .map(([id, label]) => ({ id: id.trim(), label: label.trim() }))
    );
  } else if (providerId === 'ollama') {
    models = ((await ollamaModels()) || []).map((id) => ({ id, label: id }));
  } else if (p.defaultModel && !models.length) {
    models = [{ id: p.defaultModel, label: p.defaultModel }];
  }
  modelCache.set(providerId, { at: Date.now(), models });
  return models;
}

/** The provider to use: the one the user picked, else the first one that is ready. */
export async function activeProvider() {
  const list = await detectProviders();
  const chosen = list.find((p) => p.selected && p.available);
  return chosen || list.find((p) => p.available && !p.experimental) || null;
}

function tmpFile(name, content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hasami-ask-'));
  const file = path.join(dir, name);
  fs.writeFileSync(file, content);
  return { dir, file };
}

async function cli(bin, args, opts) {
  const file = which(bin);
  if (!file) throw new Error(`${bin} is not installed.`);
  // A neutral folder: the model plans from the prompt alone and never touches the user's files.
  const res = await run(file, args, {
    cwd: opts.cwd,
    input: opts.input,
    timeout: opts.timeout || 15 * MIN,
    signal: opts.signal,
  });
  if (res.code !== 0) {
    const lines = `${res.err}\n${res.out}`.split('\n').filter((l) => l.trim());
    const errors = [...new Set(lines.filter((l) => /error|not supported|no longer|unauthori[sz]ed|denied/i.test(l)))];
    const tail = (errors.length ? errors : lines).slice(-4).join('\n').slice(0, 900);
    // a used-up plan often comes with a note about signing in, and signing in would not help
    const spent = lines.find((l) => /hit your .*limit|usage limit|limit reached|quota|rate.?limit|resets /i.test(l));
    if (spent) throw new Error(`${bin} has reached its usage limit. ${spent.trim().slice(0, 200)}`);
    throw new Error(
      `${bin} did not answer${res.killed ? ' in time' : ` (exit ${res.code})`}. ${/log ?in|auth|sign ?in|credential|api key/i.test(tail) ? 'It looks signed out: open it once in a terminal and sign in. ' : ''}\n${tail}`
    );
  }
  return res.out;
}

async function http(url, headers, body, opts) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: deadline(opts.signal, opts.timeout || 15 * MIN),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`The API answered ${res.status}: ${text.slice(0, 400)}`);
  return JSON.parse(text);
}

/**
 * One message from the Claude API, streamed: a long plan can take minutes, and a plain request would time out waiting.
 * A reply that was cut short or declined is an error with the reason, never half a plan.
 */
async function claudeApi(body, opts) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': getSecret('ANTHROPIC_API_KEY'),
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({ ...body, stream: true }),
    signal: deadline(opts.signal, opts.timeout || 15 * MIN),
  });
  if (!res.ok) throw new Error(`The API answered ${res.status}: ${(await res.text()).slice(0, 400)}`);
  let text = '';
  let stop = null;
  let rest = '';
  const read = (line) => {
    if (!line.startsWith('data:')) return;
    const e = JSON.parse(line.slice(5));
    if (e.type === 'error') throw new Error(`The API stopped: ${e.error?.message || e.error?.type || 'unknown error'}`);
    if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') text += e.delta.text;
    if (e.type === 'message_delta') stop = e.delta?.stop_reason || stop;
  };
  const decoder = new TextDecoder();
  for await (const chunk of res.body) {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split(/\r?\n/);
    rest = lines.pop();
    lines.forEach(read);
  }
  if (rest) read(rest);
  if (stop === 'refusal') throw new Error('Claude declined this request. Reword the brief, or pick another model.');
  if (stop === 'max_tokens')
    throw new Error('The answer was cut off before it finished. Try a lower effort, or a shorter video.');
  if (!stop) throw new Error('The connection to the API ended before the answer was complete. Try again.');
  return text;
}

/** The agent programs that can open a still picture placed in their working folder. */
const SEES_FILES = new Set(['claude', 'codex', 'opencode', 'antigravity']);

/**
 * Ask the provider. Returns the reply text.
 * opts: system (instructions), signal, timeout, model, effort, images
 */

export async function ask(providerId, prompt, opts = {}) {
  const cfg = getConfig();
  // Model names become command-line arguments, so only plain names pass: letters, digits and . _ : / @ -
  const asked = opts.model || cfg.models?.[providerId] || process.env.HASAMI_MODEL || '';
  const model = /^[\w.:/@-]{1,120}$/.test(asked) ? asked : '';
  const effort = /^[a-z]+$/.test(opts.effort || cfg.efforts?.[providerId] || '')
    ? opts.effort || cfg.efforts[providerId]
    : '';
  const system = opts.system || '';
  const full = system ? `${system}\n\n---\n\n${prompt}` : prompt;
  const work = tmpFile('prompt.md', full);
  // Pictures the model may look at are copied beside the prompt, so it never needs access to the project.
  // Only for the programs that can open them; an API call or Ollama gets the text alone.
  const images = [];
  for (const img of SEES_FILES.has(providerId) ? opts.images || [] : []) {
    if (!fs.existsSync(img.file)) continue;
    const name = img.name || path.basename(img.file);
    fs.copyFileSync(img.file, path.join(work.dir, name));
    images.push({ ...img, name, path: path.join(work.dir, name) });
  }
  const eyes = images.length
    ? `\n\n# What you can look at\nThese files are in your working folder. Open and look at them before you decide:\n${images.map((i) => `- ${i.name}: ${i.what}`).join('\n')}`
    : '';
  const seen = full + eyes;
  try {
    switch (providerId) {
      case 'claude':
        // --tools "" : planning needs no tools. The prompt goes in on stdin, so it can be long.
        // With pictures, the model gets a read-only tool so it can open them; otherwise no tools at all.
        return await cli(
          'claude',
          [
            '-p',
            '--output-format',
            'text',
            '--tools',
            images.length ? 'Read' : '',
            '--no-session-persistence',
            '--disable-slash-commands',
            ...(model ? ['--model', model] : []),
            ...(effort ? ['--effort', effort] : []),
          ],
          { ...opts, cwd: work.dir, input: seen }
        );
      case 'codex': {
        const outFile = path.join(work.dir, 'reply.txt');
        await cli(
          'codex',
          [
            'exec',
            '--skip-git-repo-check',
            '--ephemeral',
            '-s',
            'read-only',
            '-o',
            outFile,
            ...(model ? ['-m', model] : []),
            ...(effort ? ['-c', `model_reasoning_effort="${effort}"`] : []),
            ...images.filter((i) => /\.(jpe?g|png)$/i.test(i.name)).flatMap((i) => ['-i', i.path]),
            '-',
          ],
          { ...opts, cwd: work.dir, input: seen }
        );
        return fs.readFileSync(outFile, 'utf8');
      }
      case 'gemini':
        return await cli(
          'gemini',
          [
            '-p',
            'Follow the instructions given on standard input exactly.',
            '-o',
            'text',
            '--approval-mode',
            'plan',
            '--skip-trust',
            ...(model ? ['-m', model] : []),
          ],
          { ...opts, cwd: work.dir, input: seen }
        );
      case 'opencode':
        fs.writeFileSync(work.file, seen);
        return await cli(
          'opencode',
          [
            'run',
            '-f',
            work.file,
            ...images.flatMap((i) => ['-f', i.path]),
            ...(model ? ['-m', model] : []),
            'Follow the instructions in the attached file exactly and reply with only what it asks for.',
          ],
          { ...opts, cwd: work.dir }
        );
      case 'antigravity': {
        fs.writeFileSync(work.file, seen);
        // A model chosen without its level ("gemini-4-neon") gets the chosen effort back ("gemini-4-neon-medium").
        if (model && !LEVEL.test(model)) await listModels('antigravity').catch(() => []);
        const full = model ? modelArg('antigravity', model, effort) : '';
        // agy reads no prompt from standard input. Handing it the text itself saves a whole model turn
        // (opening prompt.md) and about 5 seconds; only a prompt too long for a command line goes by file.
        // Never through a Windows .cmd shim: cmd.exe would read the prompt's own quotes and % signs.
        const inline =
          !images.length && seen.length < 24000 && !opts.viaFile && !/\.(cmd|bat)$/i.test(which('agy') || '');
        const said = inline
          ? seen
          : 'Read prompt.md in this folder and follow it exactly. Reply with only what it asks for.';
        return await cli(
          'agy',
          ['-p', said, '--output-format', 'text', '--mode', 'plan', ...(full ? ['--model', full] : [])],
          { ...opts, cwd: work.dir }
        );
      }
      case 'custom': {
        const command = cfg.custom?.command;
        if (!command)
          throw new Error('No custom command is set. Run: hasami connect custom --command "<your command>"');
        fs.writeFileSync(work.file, seen);
        const useFile = command.includes('{file}');
        const res = await run(command.replace('{file}', `"${work.file}"`), [], {
          cwd: work.dir,
          input: useFile ? undefined : seen,
          timeout: opts.timeout || 20 * MIN,
          signal: opts.signal,
          shell: true,
        });
        if (res.code !== 0)
          throw new Error(
            `Your command did not answer (exit ${res.code}).\n${(res.err || res.out).trim().split('\n').slice(-4).join('\n')}`
          );
        return res.out;
      }
      case 'ollama': {
        const models = (await ollamaModels()) || [];
        const use = model || models[0];
        if (!use) throw new Error('Ollama has no model. Pull one first, for example: ollama pull qwen3');
        const data = await http(
          (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434') + '/api/chat',
          {},
          {
            model: use,
            stream: false,
            format: opts.json ? 'json' : undefined,
            messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }],
            options: { num_ctx: 16384 },
          },
          opts
        );
        return data.message?.content || '';
      }
      case 'anthropic':
        return await claudeApi(
          {
            model: model || PROVIDERS.find((p) => p.id === providerId).defaultModel,
            max_tokens: 64000,
            ...(system ? { system } : {}),
            ...(effort ? { output_config: { effort } } : {}),
            messages: [{ role: 'user', content: prompt }],
          },
          opts
        );
      case 'openai':
      case 'openrouter': {
        const or = providerId === 'openrouter';
        const base = or ? 'https://openrouter.ai/api/v1' : process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
        const key = getSecret(or ? 'OPENROUTER_API_KEY' : 'OPENAI_API_KEY');
        const data = await http(
          base + '/chat/completions',
          { authorization: `Bearer ${key}` },
          {
            model: model || PROVIDERS.find((p) => p.id === providerId).defaultModel,
            messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }],
          },
          opts
        );
        return data.choices?.[0]?.message?.content || '';
      }
      default:
        throw new Error(`Unknown provider "${providerId}".`);
    }
  } finally {
    fs.rmSync(work.dir, { recursive: true, force: true });
  }
}

/** One tiny round trip, to prove the provider is signed in and answering. */
export async function testProvider(providerId) {
  const started = Date.now();
  const reply = await ask(providerId, 'Reply with the single word: ready', { timeout: 3 * MIN });
  return { ok: /ready/i.test(reply), reply: reply.trim().slice(0, 80), ms: Date.now() - started };
}
