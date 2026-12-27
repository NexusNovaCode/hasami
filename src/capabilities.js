// What this machine can do: the tools the engine uses, and the ones you (or your AI) can add.
import fs from 'node:fs';
import path from 'node:path';
import { findBrowser } from './browser.js';
import { getSecret } from './config.js';
import { ffmpegPath } from './ffmpeg.js';
import { soundMaker } from './foley.js';
import { matteTool } from './matte.js';
import { activeProvider } from './providers.js';
import { findLocalTranscriber, transcriberStatus } from './transcribe.js';
import { localReady, voiceOptions, voiceStatus } from './tts.js';
import { exists, home, ROOT, readJson, run, which } from './util.js';

function expand(p) {
  return p.replace(/%(\w+)%/g, (_, k) => process.env[k] || process.env[k.replace('(X86)', '')] || '');
}

function globExists(pattern) {
  const full = expand(pattern);
  const dir = path.dirname(full);
  const head = path.basename(full).replace(/\*$/, '');
  try {
    return fs.readdirSync(dir).some((n) => n.startsWith(head));
  } catch {
    return false;
  }
}

async function hasModule(name) {
  const local = await findLocalTranscriber().catch(() => null);
  const py = local
    ? [local.cmd, local.args]
    : which('python3')
      ? [which('python3'), []]
      : which('python')
        ? [which('python'), []]
        : null;
  if (!py) return false;
  try {
    return (await run(py[0], [...py[1], '-c', `import ${name}`], { timeout: 15000 })).code === 0;
  } catch {
    return false;
  }
}

export function registry() {
  const base = readJson(path.join(ROOT, 'capabilities', 'registry.json')).items;
  const mine = readJson(path.join(home(), 'capabilities.json'), { items: [] }).items || [];
  const out = [...base];
  for (const item of mine) {
    const i = out.findIndex((x) => x.id === item.id);
    if (i === -1) out.push({ ...item, yours: true });
    else out[i] = { ...out[i], ...item, yours: true };
  }
  return out;
}

/** Every capability with whether it is ready here. */
export async function capabilities() {
  const out = [];
  for (const item of registry()) {
    const d = item.detect || {};
    let ready = false;
    let detail = '';
    if (d.always) ready = true;
    else if (d.special === 'ffmpeg') ready = Boolean(ffmpegPath());
    else if (d.special === 'browser') ready = Boolean(findBrowser());
    else if (d.special === 'transcriber') {
      const s = await transcriberStatus();
      ready = s.ready;
      detail = s.ready ? s.label : '';
    } else if (d.special === 'ai') {
      const p = await activeProvider();
      ready = Boolean(p);
      detail = p?.name || '';
    } else if (d.special === 'local-voice') {
      ready = localReady();
      detail = ready && voiceStatus().kind === 'local' ? 'in use' : '';
    } else if (d.special === 'qwen-voice') {
      ready = voiceOptions().some((o) => o.id === 'qwen' && o.ready);
      detail = ready && voiceStatus().kind === 'qwen' ? 'in use' : '';
    } else if (d.special === 'system-voice') {
      const v = voiceStatus();
      ready = v.kind !== 'none';
      detail = v.kind === 'system' ? v.label : '';
    } else if (d.config === 'sound.command') {
      ready = Boolean(soundMaker());
      detail = ready ? 'set as sound.command' : '';
    } else if (d.config === 'matte.command') {
      // A masking tool is ready when the person's matte.command runs it (docs/MATTING.md).
      const cmd = matteTool()?.command || '';
      ready = Boolean(cmd) && (!d.match || new RegExp(d.match, 'i').test(cmd));
      detail = ready ? 'set as matte.command' : '';
    } else {
      if (d.bin?.some((b) => which(b))) ready = true;
      if (!ready && d.env && getSecret(d.env)) ready = true;
      if (!ready && d.paths?.some((p) => exists(expand(p)))) ready = true;
      if (!ready && d.glob?.some(globExists)) ready = true;
      if (!ready && d.module && (await hasModule(d.module))) ready = true;
    }
    const { detect, ...rest } = item;
    out.push({
      ...rest,
      never: Boolean(d.never),
      ready,
      detail,
      state: ready ? (item.wired ? 'ready' : 'found') : 'missing',
    });
  }
  return out;
}

/** A prompt the person can hand to their own coding agent to add a missing tool. */
export function setupPrompt(item) {
  return [
    `Set up ${item.name} so I can use it with Hasami (a local video editor that edits from notes).`,
    `What it gives: ${item.gives}`,
    item.when ? `Best for: ${item.when}` : '',
    item.licence ? `Licence: ${item.licence}${item.commercial === false ? ' (NOT free for commercial work)' : ''}` : '',
    item.tip ? `Known tip: ${item.tip}` : '',
    item.url ? `Official site: ${item.url}` : '',
    '',
    'Please:',
    '0. This is what Hasami knows today. If you know something newer or better for this job, use your judgement and say why. Tell me whether it is free for commercial use.',
    '1. Check whether it is already installed on this computer. If not, tell me exactly what you will install and what it costs, and wait for my yes before installing or signing up for anything.',
    '2. Look for an official skill, plugin or guide for it and follow that rather than guessing.',
    item.wired
      ? '3. Confirm it works, then run "hasami doctor" and tell me what changed.'
      : "3. Make one short test clip or file with it, put it in my Hasami project's media folder, and tell me its file name so I can tell the editor to use it.",
    '4. If there is a free or local alternative that would give me nearly the same result, say so first.',
    '5. When it works, add it to capabilities.json in my Hasami folder (same shape as capabilities/registry.json in the repository, with when, licence, commercial and tested), so Hasami knows it next time.',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/** A short list for the model: what it can count on, and what it could ask the person to add. */
export async function toolsBlock() {
  const caps = await capabilities();
  const have = caps
    .filter((c) => c.ready && c.group !== 'Engine')
    .map(
      (c) =>
        `${c.name}${c.when ? ` (best for: ${c.when})` : ''}${c.wired ? '' : ' (the person or their agent makes a file with it)'}${c.commercial === false ? ' (not for commercial work)' : ''}`
    );
  const could = caps.filter((c) => !c.ready && !c.never).map((c) => c.name);
  return `# Tools on this machine\nAvailable: ${have.join('; ') || 'only the built-in engine'}.\nNot set up: ${could.join('; ') || 'nothing'}.\nWhen the video needs a shot or a sound the project does not have, name the best available tool for it in "asks". If the best tool is not set up, say what it would add in one line; the person decides. Never assume a tool that is not listed as available.`;
}
