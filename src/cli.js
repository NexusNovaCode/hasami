// The command line. Every command works on a project folder, so a person or an agent can drive it.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { capabilities, registry, setupPrompt } from './capabilities.js';
import { check, newestRender } from './check.js';
import { getConfig, maskSecret, setConfig, setSecret } from './config.js';
import { exportEdl } from './edl.js';
import { ffmpeg, ffmpegPath, ffmpegVersion } from './ffmpeg.js';
import { filmStatus } from './film.js';
import { addModel, listModels } from './models.js';
import { findMusic } from './music.js';
import { context, finish, firstCut, hear, learnStyle, rerender, revise } from './pipeline.js';
import { phrases } from './plan.js';
import {
  addNote,
  createProject,
  importMedia,
  listProjects,
  listStyles,
  listVersions,
  loadMedia,
  loadNotes,
  loadStyle,
  loadTranscripts,
  loadVersion,
  resolveProject,
  SHAPES,
  saveStyleAs,
  setFormat,
  summary,
} from './project.js';
import { activeProvider, detectProviders, PROVIDERS, testProvider } from './providers.js';
import { addReference, contactSheet, cutSheets, listReferences } from './reference.js';
import { renderPage } from './scenes.js';
import { transcriberStatus } from './transcribe.js';
import { chooseVoice, installLocalVoice, LOCAL_MODEL, LOCAL_VOICES, speak, voiceOptions, voiceStatus } from './tts.js';
import { copyDir, ensureDir, exists, fmtTime, home, IS_WIN, ROOT, readJson, readText, run } from './util.js';

const VERSION = readJson(path.join(ROOT, 'package.json')).version;

export function parse(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const k = eq < 0 ? a.slice(2) : a.slice(2, eq);
      const inline = eq < 0 ? undefined : a.slice(eq + 1);
      if (inline !== undefined) flags[k] = inline;
      else if (k.startsWith('no-')) flags[k.slice(3)] = false;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') && !BOOL.has(k)) flags[k] = argv[++i];
      else flags[k] = true;
    } else rest.push(a);
  }
  return { flags, rest };
}
const BOOL = new Set(['json', 'final', 'lock', 'always', 'open', 'help', 'force', 'test', 'words', 'edl', 'cuts']);

const c =
  process.stdout.isTTY && !process.env.NO_COLOR
    ? {
        dim: (s) => `\x1b[2m${s}\x1b[0m`,
        bold: (s) => `\x1b[1m${s}\x1b[0m`,
        green: (s) => `\x1b[32m${s}\x1b[0m`,
        yellow: (s) => `\x1b[33m${s}\x1b[0m`,
        red: (s) => `\x1b[31m${s}\x1b[0m`,
        cyan: (s) => `\x1b[36m${s}\x1b[0m`,
      }
    : { dim: (s) => s, bold: (s) => s, green: (s) => s, yellow: (s) => s, red: (s) => s, cyan: (s) => s };

function printer(json) {
  let lastProgress = -1;
  return (e) => {
    if (json) return;
    if (e.step === 'render' && e.state === 'working' && e.progress !== undefined && !e.text) {
      const pct = Math.round(e.progress * 100);
      if (process.stdout.isTTY && pct !== lastProgress)
        process.stdout.write(`\r  rendering ${String(pct).padStart(3)}%`);
      lastProgress = pct;
      return;
    }
    if (e.step === 'done') return;
    if (lastProgress >= 0 && process.stdout.isTTY) process.stdout.write('\r' + ' '.repeat(24) + '\r');
    lastProgress = -1;
    if (e.text)
      console.log(
        `${e.state === 'done' ? c.green('✓') : e.state === 'skipped' ? c.yellow('–') : c.cyan('…')} ${e.text}`
      );
  };
}

function printFindings(result) {
  if (!result) return;
  const m = result.measured;
  if (m) console.log(c.dim(`  ${m.duration} s, ${m.width}x${m.height}${m.lufs !== null ? `, ${m.lufs} LUFS` : ''}`));
  if (!result.findings.length) return console.log(c.green('  Check: nothing found.'));
  for (const f of result.findings) {
    const mark = f.level === 'error' ? c.red('✗') : f.level === 'warn' ? c.yellow('!') : c.dim('·');
    console.log(
      `  ${mark} ${f.t !== undefined ? c.dim(fmtTime(f.t) + ' ') : ''}${f.message} ${c.dim(`[${f.rule} ${f.code}]`)}`
    );
  }
}

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      const write = rl._writeToOutput.bind(rl);
      rl._writeToOutput = (s) => (s.includes(question) ? write(s) : undefined);
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

/**
 * `hasami app --install`: a shortcut that opens Hasami in its own window, like any installed app.
 * Windows: Start menu and desktop. Linux: the applications menu. macOS: printed steps (untested here).
 */
async function installShortcut() {
  const bin = path.join(ROOT, 'bin', 'hasami.js');
  if (IS_WIN) {
    const ps = [
      '$s = New-Object -ComObject WScript.Shell',
      'foreach ($dir in @([Environment]::GetFolderPath("Programs"), [Environment]::GetFolderPath("Desktop"))) {',
      '  $l = $s.CreateShortcut((Join-Path $dir "Hasami.lnk"))',
      '  $l.TargetPath = $env:HASAMI_NODE',
      `  $l.Arguments = '"' + $env:HASAMI_BIN + '" app'`,
      '  $l.WorkingDirectory = $env:USERPROFILE',
      '  $l.WindowStyle = 7',
      '  $l.Description = "Edit video by leaving notes"',
      '  $l.IconLocation = $env:HASAMI_ICON + ",0"',
      '  $l.Save()',
      '}',
    ].join('; ');
    const res = await run('powershell', ['-NoProfile', '-Command', ps], {
      env: {
        ...process.env,
        HASAMI_NODE: process.execPath,
        HASAMI_BIN: bin,
        HASAMI_ICON: path.join(ROOT, 'assets', 'hasami.ico'),
      },
    });
    if (res.code !== 0) throw new Error(`Could not make the shortcut: ${res.err.trim().split(/\r?\n/).pop()}`);
    console.log('Hasami is in your Start menu and on your desktop. Open it like any app.');
    return;
  }
  if (process.platform === 'linux') {
    const dir = ensureDir(path.join(process.env.HOME || '', '.local', 'share', 'applications'));
    fs.writeFileSync(
      path.join(dir, 'hasami.desktop'),
      `[Desktop Entry]
Type=Application
Name=Hasami
Comment=Edit video by leaving notes
Exec="${process.execPath}" "${bin}" app
Icon=${path.join(ROOT, 'ui', 'icon-512.png')}
Terminal=false
Categories=AudioVideo;Video;
`
    );
    console.log('Hasami is in your applications menu.');
    return;
  }
  console.log(
    `On a Mac, run "hasami app" to open Hasami in its own window. To keep it in the Dock: open it, right-click its icon, Options, Keep in Dock.`
  );
}

async function cmdDoctor(flags) {
  const report = {
    version: VERSION,
    home: home(),
    ffmpeg: null,
    transcriber: await transcriberStatus(),
    providers: await detectProviders(),
    active: null,
  };
  if (ffmpegPath()) report.ffmpeg = await ffmpegVersion();
  const active = await activeProvider();
  report.active = active?.id || null;
  if (flags.json) return console.log(JSON.stringify(report, null, 2));
  console.log(c.bold(`Hasami ${VERSION}`) + c.dim(`   projects and styles: ${report.home}`));
  console.log(
    `\n${report.ffmpeg ? c.green('✓') : c.red('✗')} ffmpeg ${report.ffmpeg ? report.ffmpeg.raw + (report.ffmpeg.ass ? '' : c.yellow('  (no subtitle support: captions will not burn in)')) : 'not found. Windows: winget install Gyan.FFmpeg · macOS: brew install ffmpeg-full · Linux: sudo apt install ffmpeg'}`
  );
  console.log(
    `${report.transcriber.ready ? c.green('✓') : c.yellow('–')} transcriber: ${report.transcriber.label}${report.transcriber.hint ? c.dim('  ' + report.transcriber.hint) : ''}`
  );
  const voice = voiceStatus();
  console.log(
    `${voice.quality === 'natural' ? c.green('✓') : c.yellow('–')} voice for videos made from words: ${voice.label}${voice.quality === 'natural' ? '' : c.dim('  basic. For a natural one, free: hasami voice setup')}`
  );
  console.log('\nAI you can edit with:');
  for (const p of report.providers) {
    console.log(
      `  ${p.available ? c.green('✓') : c.dim('·')} ${p.name.padEnd(44)} ${c.dim(p.detail)}${p.id === report.active ? c.cyan('  ← in use') : ''}${p.experimental ? c.dim('  (experimental)') : ''}`
    );
  }
  if (!report.active)
    console.log(
      c.yellow(
        '\nNo AI is ready. You can still make the baseline cut (pauses and fillers out). Run "hasami connect" to pick one.'
      )
    );
}

async function cmdConnect(rest, flags) {
  const list = await detectProviders();
  let id = rest[0];
  if (!id) {
    console.log(
      c.bold('Pick the AI that edits for you.') +
        ' Use a subscription you already pay for, a local model, or an API key.\n'
    );
    list.forEach((p, i) =>
      console.log(
        `  ${String(i + 1).padStart(2)}. ${p.name.padEnd(44)} ${p.available ? c.green('ready') : c.dim(p.detail)}  ${c.dim(p.uses)}`
      )
    );
    const answer = await ask('\nNumber (Enter to keep the first one that is ready): ');
    id = answer ? list[Number(answer) - 1]?.id : (await activeProvider())?.id;
    if (!id) return console.log('Nothing chosen.');
  }
  const p = PROVIDERS.find((x) => x.id === id);
  const row = list.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown provider "${id}". Choose one of: ${PROVIDERS.map((x) => x.id).join(', ')}`);
  if (p.kind === 'custom') {
    const command =
      typeof flags.command === 'string'
        ? flags.command
        : await ask(
            'The command that should answer (the prompt arrives on standard input; write {file} to get a file path instead): '
          );
    if (!command) return console.log('No command entered.');
    setConfig({ custom: { command } });
  } else if (p.kind === 'api' && (!row.available || flags.key)) {
    const key =
      typeof flags.key === 'string'
        ? flags.key
        : await ask(`Paste your ${p.key} (it is saved in ${path.join(home(), 'secrets.json')}, never shown): `, {
            hidden: true,
          });
    if (!key) return console.log('No key entered.');
    setSecret(p.key, key);
    console.log(`${p.key}: ${maskSecret(p.key)}`);
  } else if (!row.available) {
    return console.log(`${p.name} is not ready: ${row.detail}.\n${row.hint}`);
  }
  if (flags.model) setConfig({ models: { ...(getConfig().models || {}), [id]: flags.model } });
  setConfig({ provider: id });
  console.log(c.green(`✓ ${p.name} selected.`));
  if (flags.test !== false) {
    process.stdout.write('  Checking that it answers… ');
    try {
      const t = await testProvider(id);
      console.log(
        t.ok
          ? c.green(`yes (${(t.ms / 1000).toFixed(1)} s)`)
          : c.yellow(`it answered, but not as expected: "${t.reply}"`)
      );
    } catch (err) {
      console.log(c.red('no.') + '\n  ' + String(err.message).split('\n').join('\n  '));
    }
  }
}

async function cmdStatus(flags) {
  const dir = resolveProject(flags.project);
  const media = await loadMedia(dir);
  const transcripts = loadTranscripts(dir, media);
  const versions = listVersions(dir);
  const notes = loadNotes(dir);
  const style = loadStyle(dir);
  const out = {
    ...summary(dir),
    media: Object.fromEntries(
      Object.entries(media).map(([k, m]) => [
        k,
        { kind: m.kind, duration: m.duration, width: m.width, height: m.height, transcript: Boolean(transcripts[k]) },
      ])
    ),
    versions: versions.map((v) => ({ id: v.id, by: v.by, kind: v.kind, draft: v.draft, final: v.final, say: v.say })),
    open_notes: notes.filter((n) => n.status === 'open'),
    references: listReferences(dir).map((r) => ({ id: r.id, name: r.name, likes: r.likes, analysis: r.analysis })),
    style: { name: style.raw.name, title: style.raw.title, format: style.values.format },
  };
  if (flags.json) return console.log(JSON.stringify(out, null, 2));
  console.log(c.bold(out.name) + c.dim(`  ${dir}`));
  console.log(`Style: ${out.style.title || out.style.name}  ${out.style.format.width}x${out.style.format.height}`);
  console.log('Media:');
  for (const [k, m] of Object.entries(out.media))
    console.log(
      `  ${k}  ${c.dim(`${m.kind}${m.duration ? ' ' + m.duration.toFixed(1) + ' s' : ''}${m.transcript ? ', transcribed' : ''}`)}`
    );
  console.log(`Versions: ${out.versions.map((v) => v.id + (v.final ? ' (final)' : '')).join(', ') || 'none yet'}`);
  console.log(`Open notes: ${out.open_notes.length}`);
  for (const n of out.open_notes) console.log(`  ${n.t !== null ? fmtTime(n.t) : 'whole'}  ${n.text}`);
}

async function cmdApply(rest, flags) {
  const dir = resolveProject(flags.project);
  const file = rest[0];
  if (!file) throw new Error('Usage: hasami apply <plan.json> [--final]');
  const input = readJson(path.resolve(file));
  const emit = printer(flags.json);
  // The same path as the app: graphics drawn, mattes made, snapped to words, rendered, checked.
  const ctx = await context(dir, emit);
  let res;
  try {
    res = await finish(
      dir,
      input.edit || input,
      ctx,
      { by: flags.by || 'agent', kind: 'applied', say: input.say || '' },
      emit,
      {
        final: Boolean(flags.final),
        render: flags.render !== false,
      }
    );
  } catch (err) {
    if (!err.planErrors) throw err;
    const errors = err.planErrors.split('\n').map((m) => ({ level: 'error', message: m.replace(/^- /, '') }));
    if (flags.json) console.log(JSON.stringify({ ok: false, errors }, null, 2));
    else for (const e of errors) console.log(c.red('✗ ') + e.message);
    process.exitCode = 2;
    return;
  }
  const v = path.join(dir, 'versions', res.version);
  const result =
    res.check ||
    (await check(res.edit, { style: ctx.style.values, transcripts: ctx.transcripts, sources: ctx.media }, v));
  if (flags.json)
    console.log(
      JSON.stringify({ ok: true, version: res.version, dir: v, warnings: res.findings, check: result }, null, 2)
    );
  else {
    for (const f of res.findings.filter((x) => x.level !== 'error')) console.log(c.yellow('! ') + f.message);
    printFindings(result);
  }
}

async function cmdFrames(flags) {
  const dir = resolveProject(flags.project);
  const v = loadVersion(dir, flags.version);
  const file = newestRender(v.dir);
  if (!file) throw new Error(`${v.id} has not been rendered yet. Run "hasami render".`);
  if (flags.cuts) {
    const cuts = (v.scenes ? v.scenes.map((s) => s.at) : v.edit.clips.map((x) => x.t0)).slice(1);
    if (!cuts.length) return console.log('This version has no cuts.');
    for (const p of await cutSheets(file, v.dir, cuts))
      console.log(`${p.file}\n  cuts at ${p.cuts.map((t) => t.toFixed(2)).join(', ')} s`);
    return;
  }
  const out = await contactSheet(file, path.join(v.dir, 'sheet.jpg'), v.edit.duration);
  console.log(out);
}

async function cmdAuto(rest, flags) {
  const files = rest.filter((f) => exists(f));
  if (flags.format && !SHAPES[flags.format]) throw new Error('--format is vertical, wide or square.');
  if (!files.length)
    throw new Error('Usage: hasami auto <video> [more files] --style <name> [--brief "..."] [--out file.mp4]');
  const dir = createProject({
    name: flags.name || path.parse(files[0]).name,
    style: flags.style || 'talking-head-short',
    brief: flags.brief || '',
  });
  if (flags.format) setFormat(dir, flags.format);
  for (const f of files) importMedia(dir, f);
  const emit = printer(flags.json);
  const res = await firstCut(dir, emit, { final: true, model: flags.ai === false ? false : undefined });
  const final = path.join(dir, 'versions', res.version, 'final.mp4');
  let out = final;
  if (flags.out) {
    out = path.resolve(flags.out);
    ensureDir(path.dirname(out));
    fs.copyFileSync(final, out);
  }
  if (flags.json)
    return console.log(
      JSON.stringify(
        { project: dir, version: res.version, file: out, check: res.check, say: res.say, asks: res.asks },
        null,
        2
      )
    );
  if (res.say) console.log('\n' + res.say);
  printFindings(res.check);
  console.log(`\n${c.bold(out)}\n${c.dim('Project: ' + dir)}`);
}

function installSkill(flags) {
  const src = path.join(ROOT, 'skills', 'hasami');
  const targets = {
    claude: path.join(process.env.HOME || process.env.USERPROFILE, '.claude', 'skills', 'hasami'),
    codex: path.join(process.env.HOME || process.env.USERPROFILE, '.codex', 'skills', 'hasami'),
    agents: path.join(process.env.HOME || process.env.USERPROFILE, '.agents', 'skills', 'hasami'),
  };
  const which = flags.target || 'claude';
  const dst = which === 'here' ? path.join(process.cwd(), '.claude', 'skills', 'hasami') : targets[which];
  if (!dst) throw new Error('Choose --target claude, codex, agents or here.');
  fs.rmSync(dst, { recursive: true, force: true });
  copyDir(src, dst);
  // The skill is self-contained: it carries the craft notes it points at.
  copyDir(path.join(ROOT, 'knowledge'), path.join(dst, 'knowledge'));
  console.log(`Skill installed: ${dst}\nIn your agent, say: "use hasami to edit <your video>".`);
}

const HELP = `hasami ${VERSION} — edit video by leaving notes

  hasami                      open the app in your browser
  hasami app [--install]     open it in its own window; --install adds it to the Start menu and desktop
  hasami connect [provider]   pick the AI that edits for you (subscription CLI, local model or API key)
  hasami doctor               check ffmpeg, the transcriber and your AI

Make a video
  hasami new <name> [files…] [--style <style>] [--format vertical|wide|square] [--brief "what you want"]
  hasami add <files…>         add footage, pictures or music to the project
  hasami cut [--brief "…"]    first cut: listen, plan, render a draft, check it
  hasami note "text" [--at 12.5] [--always]  leave a note (pinned to a time; --always makes it a rule for your style)
  hasami revise ["message"]   act on the open notes, make the next version
  hasami render [--final] [--version v002]
  hasami export [--out file.mp4]   (--edl hands the cut to Resolve or Premiere)
  hasami new <name> --brief "the story, or just a subject"   then cut: a video from words alone (--style explainer explains how something works)
  hasami music find "<mood>"   find a free, public domain track and listen to its beat
  hasami film [setup|off]     film stories with real people and places, in Blender
  hasami film look|apply <film-plan.json>  see a film plan of your own as small pictures, or film it
  hasami voice                the voice for videos made from words; "hasami voice setup" installs a free natural one
  hasami models               your 3D models a scene can show; add <file.glb> to add one
  hasami tools                what the engine uses, and what you can add (voices, 3D, generators)
  hasami scene <page.html> --seconds 6   record any web page that draws by time into the project

Your taste
  hasami styles               list starter styles and your own
  hasami reference add <file or link> [--likes "what you like about it"] [--use match|inspire]
  hasami style learn          write this project's style from its references
  hasami style save <name> [--lock]   keep the style for the next project
  hasami auto <video> --style <name> [--out file.mp4]   one command, footage to finished video

For agents and scripts (add --json to most commands)
  hasami status               the project: media, versions, open notes, references
  hasami transcript           numbered phrases with times
  hasami apply <plan.json>    validate a plan you wrote, render it, check it
  hasami check                run the finish check on the latest version
  hasami frames [--cuts]      a contact sheet of the latest render; --cuts: the frames around every cut
  hasami install-skill [--target claude|codex|agents|here]

Most commands take --project <folder or name>; without it they use the folder you are in.
Docs: docs/ in the repository. Start with docs/PATHS.md if you are not sure what to ask for.`;

export async function main(argv) {
  const { flags, rest } = parse(argv);
  if (typeof flags.home === 'string') process.env.HASAMI_HOME = path.resolve(flags.home);
  const cmd = rest.shift() || (flags.help ? 'help' : flags.version ? 'version' : 'ui');
  const emit = printer(flags.json);
  switch (cmd) {
    case 'help':
      return console.log(HELP);
    case 'version':
      return console.log(VERSION);
    case 'ui':
    case 'app': {
      if (cmd === 'app' && flags.install) return installShortcut();
      const { startServer } = await import('./server.js');
      return startServer({
        port: flags.port ? Number(flags.port) : undefined,
        open: flags.open !== false,
        window: cmd === 'app',
      });
    }
    case 'doctor':
      return cmdDoctor(flags);
    case 'connect':
    case 'setup':
      return cmdConnect(rest, flags);
    case 'styles': {
      const list = listStyles();
      if (flags.json) return console.log(JSON.stringify(list, null, 2));
      for (const s of list)
        console.log(
          `${c.bold(s.id.padEnd(24))} ${c.dim(s.origin === 'yours' ? 'yours' + (s.locked ? ', locked' : '') : 'starter')}  ${s.summary}`
        );
      return;
    }
    case 'projects': {
      const list = listProjects();
      if (flags.json) return console.log(JSON.stringify(list, null, 2));
      for (const p of list)
        console.log(
          `${c.bold(p.id.padEnd(28))} ${c.dim(`${p.versions} version${p.versions === 1 ? '' : 's'}, ${p.style}`)}`
        );
      return;
    }
    case 'new': {
      const name = rest.shift();
      if (!name) throw new Error('Usage: hasami new <name> [files…] [--style <style>] [--brief "…"]');
      if (flags.format && !SHAPES[flags.format]) throw new Error('--format is vertical, wide or square.');
      const dir = createProject({
        name,
        style: flags.style || (flags.brief && !rest.length ? 'story' : 'talking-head-short'),
        brief: flags.brief || '',
        dir: flags.dir,
      });
      if (flags.format) setFormat(dir, flags.format);
      for (const f of rest) importMedia(dir, f);
      if (flags.json) return console.log(JSON.stringify({ project: dir }));
      console.log(
        `Project created: ${c.bold(dir)}\nNext: ${rest.length ? '' : `hasami add <your footage> --project "${dir}"  then  `}hasami cut --project "${dir}"`
      );
      return;
    }
    case 'add': {
      const dir = resolveProject(flags.project);
      if (!rest.length) throw new Error('Usage: hasami add <files…>');
      for (const f of rest) console.log('added ' + path.basename(importMedia(dir, f)));
      return;
    }
    case 'status':
      return cmdStatus(flags);
    case 'transcript': {
      const dir = resolveProject(flags.project);
      const { media, transcripts } = await hear(dir, emit);
      const out = {};
      for (const [name, tr] of Object.entries(transcripts))
        if (!flags.file || flags.file === name) out[name] = flags.words ? tr.words : phrases(tr);
      if (flags.json) return console.log(JSON.stringify(out, null, 2));
      for (const [name, ps] of Object.entries(out)) {
        console.log(c.bold(`\n${name}`) + c.dim(` (${media[name].duration.toFixed(1)} s)`));
        for (const p of ps)
          console.log(
            flags.words
              ? `${p.s.toFixed(2)}-${p.e.toFixed(2)} ${p.w}`
              : `P${p.n} [${p.s.toFixed(2)}-${p.e.toFixed(2)}] ${p.text}`
          );
      }
      return;
    }
    case 'cut': {
      const dir = resolveProject(flags.project);
      const res = await firstCut(dir, emit, {
        brief: typeof flags.brief === 'string' ? flags.brief : undefined,
        model: flags.ai === false ? false : undefined,
        final: Boolean(flags.final),
        render: flags.render,
      });
      if (flags.json) return console.log(JSON.stringify(res, null, 2));
      if (res.say) console.log('\n' + res.say);
      for (const a of res.asks || []) console.log(c.yellow('Needs you: ') + a);
      printFindings(res.check);
      console.log(`\n${c.bold(path.join(dir, 'versions', res.version, flags.final ? 'final.mp4' : 'draft.mp4'))}`);
      return;
    }
    case 'note': {
      const dir = resolveProject(flags.project);
      const text = rest.join(' ');
      const latest = listVersions(dir).at(-1)?.id || null;
      const note = addNote(dir, {
        text,
        t: flags.at ?? null,
        version: flags.version || latest,
        scope: flags.always ? 'style' : 'video',
      });
      if (flags.json) return console.log(JSON.stringify(note));
      console.log(
        `Noted${note.t !== null ? ' at ' + fmtTime(note.t) : ''}${note.scope === 'style' ? ' (for your style)' : ''}. Run "hasami revise" to act on it.`
      );
      return;
    }
    case 'notes': {
      const dir = resolveProject(flags.project);
      const notes = loadNotes(dir);
      if (flags.json) return console.log(JSON.stringify(notes, null, 2));
      for (const n of notes)
        console.log(
          `${n.status === 'open' ? c.yellow('open   ') : c.dim('applied')} ${n.t !== null ? fmtTime(n.t) : 'whole'}  ${n.text}`
        );
      return;
    }
    case 'revise': {
      const dir = resolveProject(flags.project);
      const res = await revise(dir, emit, {
        message: rest.join(' '),
        final: Boolean(flags.final),
        version: flags.version,
      });
      if (flags.json) return console.log(JSON.stringify(res, null, 2));
      if (res.say) console.log('\n' + res.say);
      for (const l of res.lessons || []) console.log(c.cyan('Learned: ') + l.rule);
      for (const a of res.asks || []) console.log(c.yellow('Needs you: ') + a);
      if (res.changed) {
        printFindings(res.check);
        console.log(`\n${c.bold(path.join(dir, 'versions', res.version, flags.final ? 'final.mp4' : 'draft.mp4'))}`);
      }
      return;
    }
    case 'render': {
      const dir = resolveProject(flags.project);
      const res = await rerender(dir, emit, { final: Boolean(flags.final), version: flags.version });
      if (flags.json) return console.log(JSON.stringify(res, null, 2));
      printFindings(res.check);
      console.log(`\n${c.bold(res.file)}`);
      return;
    }
    case 'check': {
      const dir = resolveProject(flags.project);
      const v = loadVersion(dir, flags.version);
      const media = await loadMedia(dir);
      const result = await check(
        v.edit,
        { style: loadStyle(dir).values, transcripts: loadTranscripts(dir, media), sources: media },
        v.dir
      );
      if (flags.json) return console.log(JSON.stringify(result, null, 2));
      console.log(c.bold(v.id));
      printFindings(result);
      if (!result.ready) process.exitCode = 2;
      return;
    }
    case 'apply':
      return cmdApply(rest, flags);
    case 'frames':
      return cmdFrames(flags);
    case 'music': {
      if (rest[0] !== 'find' || !rest[1])
        throw new Error('Usage: hasami music find "tense heist" [--seconds 45]   finds a free, public domain track');
      const t = await findMusic({ search: rest.slice(1), duration: Number(flags.seconds) || 40 });
      if (!t)
        return console.log(
          'Nothing fitting was found. Is there a connection? Or try other words: a mood, a kind of scene.'
        );
      const file = path.join(home(), 'music', t.file);
      if (flags.json) return console.log(JSON.stringify({ ...t, file }, null, 2));
      return console.log(
        `${c.green('✓')} ${t.title}, by ${t.creator} (${t.licence})\n${file}\n${c.dim(`${t.seconds} s${t.bpm ? `, about ${t.bpm} beats a minute` : ''}. Source: ${t.page}`)}\nUse it: hasami add "${file}"`
      );
    }
    case 'film': {
      const st = filmStatus();
      if (rest[0] === 'setup') {
        if (!st.blender)
          throw new Error(
            'Blender is not on this computer. It is free: https://www.blender.org/download/ (5.0 or newer). Install it, then run "hasami film setup" again.'
          );
        setConfig({ film: { ...(getConfig().film || {}), on: true } });
        return console.log(
          `${c.green('✓')} Stories are now filmed, with ${st.blender}\nWhat a story needs is downloaded the first time it is used, into ${st.library}: people and movements from Microsoft Rocketbox (MIT), models and surfaces from Poly Haven (CC0). Expect a few hundred MB over time.\nFilming takes about 1 second a picture on a good graphics card: 15 to 30 minutes for a short. Turn it off with "hasami film off".`
        );
      }
      if (rest[0] === 'look' || rest[0] === 'apply') {
        if (!rest[1]) throw new Error(`Usage: hasami film ${rest[0]} <film-plan.json>   (knowledge/film.md)`);
        const { applyFilm } = await import('./create.js');
        const plan = JSON.parse(fs.readFileSync(path.resolve(rest[1]), 'utf8'));
        const out = await applyFilm(
          resolveProject(flags.project),
          plan,
          { look: rest[0] === 'look' },
          printer(flags.json)
        );
        if (flags.json) return console.log(JSON.stringify(out, null, 2));
        for (const x of [...(out.lost || []), ...(out.fix || [])]) console.log(`${c.yellow('fix')}  ${x}`);
        for (const x of out.look || []) console.log(c.dim(`look ${x}`));
        return console.log((out.pictures || [`${c.green('✓')} ${out.version}`]).join('\n'));
      }
      if (rest[0] === 'off') {
        setConfig({ film: { ...(getConfig().film || {}), on: false } });
        return console.log('Stories are drawn in the built-in 3D room.');
      }
      if (flags.json) return console.log(JSON.stringify(st, null, 2));
      return console.log(
        st.ready
          ? `Stories are filmed, with ${st.blender}\nLibrary: ${st.library}`
          : `Stories are drawn in the built-in 3D room. ${st.blender ? 'Blender is here: "hasami film setup" films them with real people and places.' : 'With Blender (free) installed, "hasami film setup" films them with real people and places.'}`
      );
    }
    case 'voice': {
      const sub = rest[0];
      if (sub === 'setup' || sub === 'install') {
        console.log(
          `Installing ${LOCAL_MODEL.name} (${LOCAL_MODEL.licence}), a natural voice that runs on this computer.\nIt goes into ${path.join(home(), 'voice')}: a private Python environment, two packages and about ${Math.round(LOCAL_MODEL.files.reduce((s, f) => s + f.bytes, 0) / 1e6)} MB of model files. Nothing else on your system changes.\n`
        );
        let shown = -1;
        const res = await installLocalVoice({
          emit: (e) => {
            if (e.text) console.log('  ' + e.text);
            else if (e.progress !== undefined && Math.floor(e.progress * 10) > shown)
              console.log(c.dim(`    ${(shown = Math.floor(e.progress * 10)) * 10}%`));
          },
        });
        return console.log(
          `\n${c.green('✓')} Ready. Hear it: ${res.sample}\nOther voices: hasami voice use local --name am_michael   (${LOCAL_VOICES.map((v) => v.id).join(', ')})`
        );
      }
      if (sub === 'use') {
        const opt = voiceOptions().find((o) => o.id === rest[1]);
        if (!opt)
          throw new Error(
            `Usage: hasami voice use <${voiceOptions()
              .map((o) => o.id)
              .join('|')}> [--name <voice>] [--speed 1.0] [--key]`
          );
        if (opt.key && (!opt.ready || flags.key)) {
          const key =
            typeof flags.key === 'string'
              ? flags.key
              : await ask(
                  `Paste your ${opt.key} (${opt.where}). It is saved in ${path.join(home(), 'secrets.json')} and not shown again: `,
                  { hidden: true }
                );
          if (!key) return console.log('No key entered.');
          setSecret(opt.key, key);
        } else if (opt.id === 'local' && !opt.ready)
          return console.log('The local voice is not installed yet. Run: hasami voice setup');
        else if (opt.id === 'qwen' && !opt.ready && typeof flags.python !== 'string')
          return console.log(
            'Install it once in its own Python environment (docs/PROVIDERS.md has the steps), then:\nhasami voice use qwen --python <that environment\'s python> --describe "A calm man in his forties..."'
          );
        const now = chooseVoice({
          engine: opt.id,
          name: typeof flags.name === 'string' ? flags.name : undefined,
          speed: flags.speed,
          describe: typeof flags.describe === 'string' ? flags.describe : undefined,
          python: typeof flags.python === 'string' ? flags.python : undefined,
        });
        return console.log(
          `Voice: ${now.label}${opt.untested ? c.dim('  (wired from its documentation; not yet run by the authors)') : ''}`
        );
      }
      if (sub === 'say') {
        const out = path.resolve(typeof flags.out === 'string' ? flags.out : 'voice-test.wav');
        await speak(rest.slice(1).join(' ') || 'This is the voice your videos will use.', out);
        return console.log(out);
      }
      const opts = voiceOptions();
      if (flags.json) return console.log(JSON.stringify({ current: voiceStatus(), options: opts }, null, 2));
      console.log(
        c.bold('The voice for videos made from words') +
          c.dim('   (a file named narration.* in a project always wins: your own recording)\n')
      );
      for (const o of opts)
        console.log(
          `  ${o.ready ? c.green('✓') : c.dim('·')} ${o.id.padEnd(11)} ${o.name.padEnd(28)} ${c.dim(o.cost)}${o.current ? c.cyan('  ← in use') : ''}`
        );
      console.log(
        c.dim(
          '\nhasami voice setup            install the free local voice\nhasami voice use <id> [--key] choose one; --key asks for that service\'s key\nhasami voice say "Hello"      hear the current voice'
        )
      );
      return;
    }
    case 'models': {
      if (rest[0] === 'add') {
        if (!rest[1]) throw new Error('Usage: hasami models add <file.glb> [--name <name>]');
        const m = addModel(path.resolve(rest[1]), {
          name: typeof flags.name === 'string' ? flags.name : undefined,
          replace: flags.replace === true,
        });
        console.log(flags.json ? JSON.stringify(m, null, 2) : `Added "${m.name}": ${Object.keys(m.pieces).join(', ')}`);
        return;
      }
      const list = listModels();
      if (flags.json) return console.log(JSON.stringify(list, null, 2));
      if (!list.length) console.log('No 3D models yet.');
      for (const m of list) console.log(`  ${m.name.padEnd(20)} ${c.dim(Object.keys(m.pieces).join(', '))}`);
      console.log(c.dim('\nhasami models add <file.glb>   add a real 3D object scenes can show'));
      return;
    }
    case 'tools':
    case 'capabilities': {
      const caps = await capabilities();
      if (rest[0]) {
        const item = registry().find((x) => x.id === rest[0]);
        if (!item) throw new Error(`Unknown tool "${rest[0]}".`);
        return console.log(setupPrompt(item));
      }
      if (flags.json) return console.log(JSON.stringify(caps, null, 2));
      let group = '';
      for (const x of caps) {
        if (x.group !== group) console.log('\n' + c.bold((group = x.group)));
        const mark = x.state === 'ready' ? c.green('✓') : x.state === 'found' ? c.cyan('○') : c.dim('·');
        console.log(
          `  ${mark} ${x.name.padEnd(46)} ${c.dim(x.state === 'ready' ? 'in use' : x.state === 'found' ? 'installed: your AI can use it' : 'not set up')}`
        );
        if (x.state === 'missing') console.log(c.dim(`      ${x.tip}`));
      }
      console.log(c.dim('\nhasami tools <id> prints a prompt you can hand to your AI to set that tool up.'));
      return;
    }
    case 'scene': {
      const dir = resolveProject(flags.project);
      const page = rest[0];
      if (!page)
        throw new Error(
          'Usage: hasami scene <page.html> --seconds 6 [--out name.mp4]   The page must define window.__seek(seconds).'
        );
      const style = loadStyle(dir).values;
      const name = (typeof flags.out === 'string' ? flags.out : path.parse(page).name + '.mp4').replace(
        /[^\w.\- ]+/g,
        '_'
      );
      const out = path.join(dir, 'media', name);
      await renderPage(page, {
        width: Number(flags.width) || style.format.width,
        height: Number(flags.height) || style.format.height,
        fps: style.format.fps,
        duration: Number(flags.seconds) || 5,
        out,
        onProgress: (p) => emit({ step: 'render', state: 'working', progress: p }),
      });
      emit({ state: 'done', text: `Recorded ${out}` });
      return;
    }
    case 'export': {
      const dir = resolveProject(flags.project);
      const v = loadVersion(dir, flags.version);
      if (flags.edl) {
        const media = await loadMedia(dir);
        const out = path.resolve(typeof flags.out === 'string' ? flags.out : `${path.basename(dir)}-${v.id}.edl`);
        fs.writeFileSync(out, exportEdl(v.edit, media, path.basename(dir)));
        return console.log(
          `${out}\nImport it as a timeline in Resolve or Premiere and relink to: ${path.join(dir, 'media')}`
        );
      }
      if (!v.final) await rerender(dir, emit, { final: true, version: v.id });
      const src = path.join(v.dir, 'final.mp4');
      const out = path.resolve(flags.out || `${path.basename(dir)}-${v.id}.mp4`);
      ensureDir(path.dirname(out));
      fs.copyFileSync(src, out);
      console.log(out);
      return;
    }
    case 'reference': {
      const dir = resolveProject(flags.project);
      const sub = rest.shift();
      if (sub === 'add') {
        if (!rest[0]) throw new Error('Usage: hasami reference add <file or link> [--likes "…"] [--use match|inspire]');
        if (flags.use !== undefined && !['match', 'inspire'].includes(flags.use))
          throw new Error('--use is "match" (follow it closely) or "inspire" (take what you like).');
        console.log(c.cyan('… ') + 'Measuring the reference (cut rate, pace, loudness)');
        const ref = await addReference(dir, rest[0], {
          likes: typeof flags.likes === 'string' ? flags.likes : '',
          use: flags.use || null,
        });
        if (flags.json) return console.log(JSON.stringify(ref, null, 2));
        const a = ref.analysis;
        console.log(
          `${c.green('✓')} ${ref.name}: ${a.width}x${a.height}, ${a.duration} s, ${a.cuts_per_minute} cuts a minute${a.words_per_minute ? `, ${a.words_per_minute} words a minute` : ''}${a.lufs !== null ? `, ${a.lufs} LUFS` : ''}`
        );
        console.log('Next: hasami style learn');
        return;
      }
      const refs = listReferences(dir);
      if (flags.json) return console.log(JSON.stringify(refs, null, 2));
      for (const r of refs)
        console.log(
          `${r.id}  ${c.dim(`${r.analysis.duration} s, ${r.analysis.cuts_per_minute} cuts/min`)}  ${r.likes}`
        );
      return;
    }
    case 'style': {
      const dir = resolveProject(flags.project);
      const sub = rest.shift() || 'show';
      if (sub === 'learn') {
        const res = await learnStyle(dir, emit, { brief: typeof flags.brief === 'string' ? flags.brief : undefined });
        if (flags.json) console.log(JSON.stringify(res, null, 2));
        return;
      }
      if (sub === 'save') {
        const name = rest.join(' ');
        if (!name) throw new Error('Usage: hasami style save <name> [--lock]');
        const id = saveStyleAs(dir, name, { lock: Boolean(flags.lock) });
        console.log(
          `Saved as "${id}"${flags.lock ? ' and locked' : ''}. Use it with: hasami new <name> --style ${id}   or   hasami auto <video> --style ${id}`
        );
        return;
      }
      const s = loadStyle(dir);
      if (flags.json) return console.log(JSON.stringify({ values: s.values, doc: s.doc, lessons: s.lessons }, null, 2));
      console.log(
        s.doc +
          '\n' +
          c.dim('--- style.json ---') +
          '\n' +
          JSON.stringify(s.raw, null, 2) +
          '\n' +
          c.dim('--- LESSONS.md ---') +
          '\n' +
          s.lessons
      );
      return;
    }
    case 'auto':
      return cmdAuto(rest, flags);
    case 'install-skill':
      return installSkill(flags);
    case 'craft':
      return console.log(readText(path.join(ROOT, 'knowledge', 'CRAFT.md')));
    default:
      throw new Error(`Unknown command "${cmd}". Run "hasami help".`);
  }
}

export { ffmpeg };
