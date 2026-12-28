// The whole loop: hear the footage, plan the cut, render it, check it. Every step reports as it happens.
import fs from 'node:fs';
import path from 'node:path';
import { planFirstCut, planRevision, planStyle } from './agent.js';
import { check } from './check.js';
import { getConfig, setConfig } from './config.js';
import { ffmpeg as ffmpegRun } from './ffmpeg.js';
import { drawGraphics } from './graphics.js';
import { existingMattes, makeMatte, matteTool } from './matte.js';
import { addBed } from './music.js';
import { autoCut, snapToWords, validateEdit } from './plan.js';
import {
  addLesson,
  applyPalette,
  loadMedia,
  loadNotes,
  loadStyle,
  loadTranscripts,
  loadVersion,
  newVersion,
  recentVideos,
  saveStyleValues,
  saveTranscript,
  touch,
  updateNotes,
} from './project.js';
import { activeProvider } from './providers.js';
import { contactSheet, listReferences } from './reference.js';
import { render } from './render.js';
import { transcribe, transcriberStatus } from './transcribe.js';
import { nowIso, readJson, writeJson } from './util.js';

const noop = () => {};

/** Pictures a seeing model may look at: the footage, the current cut, and the exact frame each note is about. */
export async function eyes(projectDir, ctx, version, notes = []) {
  const out = [];
  const dir = path.join(projectDir, 'sheets');
  fs.mkdirSync(dir, { recursive: true });
  try {
    for (const [name, m] of Object.entries(ctx.media)
      .filter(([, m]) => m.kind === 'video')
      .slice(0, 3)) {
      const file = path.join(dir, `${name}.jpg`);
      if (!fs.existsSync(file)) await contactSheet(path.join(projectDir, 'media', name), file, m.duration);
      out.push({
        file,
        name: `footage-${out.length + 1}.jpg`,
        what: `16 frames of ${name}, evenly spaced over its ${m.duration.toFixed(0)} s, left to right, top to bottom. Use it to see who and what is in frame and where the subject sits.`,
      });
    }
    // The videos they love, so the editor can take each one apart: captions, words behind the speaker, cards, blur.
    for (const r of (ctx.references || []).slice(0, 2)) {
      if (!r.sheet || !fs.existsSync(path.join(r.dir, r.sheet))) continue;
      out.push({
        file: path.join(r.dir, r.sheet),
        name: `reference-${out.length + 1}.jpg`,
        what: `16 frames of the reference "${r.name}" (${r.use === 'match' ? 'they want to match it' : 'inspiration'}). Take it apart: how captions look and where they sit, big words behind the speaker, cards or screens beside them, background blur, framing changes, colour. Rebuild what you can.`,
      });
    }
    // With no reference of their own, the style's house look: frames of a finished video made in it, so a first
    // result has a bar to reach. Their references always replace it.
    // look.jpg is the main one; look-<kind>.jpg is the bar for one kind of subject (look-space.jpg for planets and
    // big places).
    const styleDir = path.join(projectDir, 'style');
    const looks = fs.existsSync(styleDir)
      ? fs
          .readdirSync(styleDir)
          .filter((n) => /^look(-[a-z0-9-]+)?\.jpg$/i.test(n))
          .sort()
      : [];
    if (!(ctx.references || []).length)
      for (const n of looks.slice(0, 2))
        out.push({
          file: path.join(styleDir, n),
          name: `house-${n}`,
          what:
            n === 'look.jpg'
              ? 'Frames of a finished video made in this style: the finish to aim for (framing, light, how things share the screen, captions, colour, pace of change). Match how it is made, adapted to this subject; never copy its words or pictures, and do not reuse its colours unless they fit this subject.'
              : `Frames of a finished video in this style for a ${n.slice(5, -4)} subject: the bar when this video is that kind of subject. Match how it is made, never its words or pictures.`,
        });
    for (const [name] of Object.entries(ctx.media)
      .filter(([, m]) => m.kind === 'image')
      .slice(0, 4))
      out.push({
        file: path.join(projectDir, 'media', name),
        name: `picture-${name}`,
        what: `the project picture ${name}`,
      });
    if (version) {
      const render = ['draft.mp4', 'final.mp4'].map((n) => path.join(version.dir, n)).find((f) => fs.existsSync(f));
      if (render) {
        const sheet = path.join(version.dir, 'sheet.jpg');
        await contactSheet(render, sheet, version.edit.duration);
        out.push({
          file: sheet,
          name: 'current-cut.jpg',
          what: `16 frames of the current cut (${version.id}), evenly spaced over its ${version.edit.duration.toFixed(1)} s`,
        });
        for (const n of notes.filter((x) => x.t !== null || x.range).slice(0, 6)) {
          const t = n.range ? (n.range[0] + n.range[1]) / 2 : n.t;
          const file = path.join(version.dir, `note-${n.id}.jpg`);
          const box = n.region
            ? `,drawbox=x=iw*${n.region[0]}:y=ih*${n.region[1]}:w=iw*${n.region[2]}:h=ih*${n.region[3]}:color=red@0.9:t=6`
            : '';
          await ffmpegRun([
            '-ss',
            String(Math.max(0, t)),
            '-i',
            render,
            '-frames:v',
            '1',
            '-vf',
            `scale=540:-2${box}`,
            '-q:v',
            '3',
            file,
          ]);
          out.push({
            file,
            name: `note-${n.id}.jpg`,
            what: `the frame note [${n.id}] is about${n.region ? ', with the area they marked boxed in red' : ''}`,
          });
        }
      }
    }
  } catch {
    /* seeing is a bonus; the edit never depends on it */
  }
  return out;
}

/** Remember how long things take on this machine, to tell the person when to come back. */
export function learnTiming(key, value) {
  if (!Number.isFinite(value) || value <= 0) return;
  const t = getConfig().timing || {};
  setConfig({ timing: { ...t, [key]: t[key] ? t[key] * 0.6 + value * 0.4 : value } });
}

/** A rough number of seconds for a job. kind: cut | revise | words | final */
export function estimate(kind, seconds = 45, scenes = false) {
  const t = {
    plan_s: 50,
    render_x: 0.35,
    final_x: 0.9,
    scene_x: 1.3,
    hear_x: 0.25,
    script_s: 75,
    ...(getConfig().timing || {}),
  };
  const render = seconds * (kind === 'final' ? t.final_x : t.render_x) + 6;
  if (kind === 'final') return Math.round(render + (scenes ? seconds * t.scene_x * 2.2 : 0));
  if (kind === 'words') return Math.round(t.script_s + 15 + t.plan_s + seconds * t.scene_x + render);
  return Math.round(t.plan_s + (kind === 'cut' ? seconds * t.hear_x : 0) + (scenes ? seconds * t.scene_x : 0) + render);
}

export function deepMerge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) {
    out[k] =
      v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' ? deepMerge(a[k], v) : v;
  }
  return out;
}

export function appendChat(projectDir, entry) {
  const file = path.join(projectDir, 'chat.json');
  const chat = readJson(file, []);
  chat.push({ at: nowIso(), ...entry });
  writeJson(file, chat.slice(-400));
}

/** Transcribe every video or audio file in the project that has speech and no transcript yet. */
export async function hear(projectDir, emit = noop, opts = {}) {
  const media = await loadMedia(projectDir);
  const have = loadTranscripts(projectDir, media);
  const todo = Object.entries(media).filter(([name, m]) => m.kind === 'video' && m.hasAudio && !have[name]);
  if (!todo.length) return { media, transcripts: have, heard: 0 };
  const status = await transcriberStatus();
  if (!status.ready) {
    emit({
      step: 'hear',
      state: 'skipped',
      text: `No transcriber found, so the cut is made by time only. ${status.hint}`,
    });
    return { media, transcripts: have, heard: 0 };
  }
  for (const [name] of todo) {
    emit({ step: 'hear', state: 'working', text: `Listening to ${name} (${status.label})` });
    const tr = await transcribe(path.join(projectDir, 'media', name), { signal: opts.signal });
    if (tr) {
      saveTranscript(projectDir, name, tr);
      have[name] = tr;
      emit({ step: 'hear', state: 'done', text: `${name}: ${tr.words.length} words`, sample: tr.text.slice(0, 160) });
    }
  }
  return { media, transcripts: have, heard: todo.length };
}

function mainSource(media, transcripts) {
  const videos = Object.entries(media).filter(([, m]) => m.kind === 'video');
  const spoken = videos.filter(([n]) => transcripts[n]?.words?.length);
  const pick = (spoken.length ? spoken : videos).sort((a, b) => b[1].duration - a[1].duration)[0];
  return pick ? pick[0] : null;
}

/** Plan without a model: dead air and fillers out, captions on. The floor every project starts above. */
function baselinePlan(media, transcripts, style) {
  const name = mainSource(media, transcripts);
  if (!name) throw new Error('Add at least one video to the project first.');
  return { clips: autoCut(transcripts[name], media[name], style, name) };
}

/**
 * The mattes a plan's layered effects need (words or pictures behind the speaker, background blur). Missing ones are
 * made with the person's matte tool when one is set up; otherwise the render leaves those effects out and says so.
 */
async function mattesFor(projectDir, edit, ctx, emit, opts) {
  const wants =
    edit.backdrop?.length > 0 || edit.background?.blur > 0 || edit.overlays.some((o) => o.depth === 'behind');
  if (!wants) return { mattes: {}, findings: [] };
  const videos = [
    ...new Set(edit.clips.filter((c) => ctx.media[c.src]?.kind === 'video' && c.fit !== 'blur').map((c) => c.src)),
  ];
  let mattes = existingMattes(projectDir, videos);
  const missing = videos.filter((n) => !mattes[n]);
  if (missing.length && matteTool()) {
    for (const name of missing) {
      emit({ step: 'matte', state: 'working', text: `Cutting the speaker out of ${name}` });
      await makeMatte(projectDir, name, { signal: opts.signal });
    }
    emit({ step: 'matte', state: 'done', text: 'Speaker cut out' });
    mattes = existingMattes(projectDir, videos);
  }
  const still = videos.filter((n) => !mattes[n]);
  return {
    mattes,
    findings: still.length
      ? [
          {
            level: 'warn',
            code: 'no_matte',
            message: `Words behind the speaker and background blur were left out: ${still.join(', ')} has no matte. Set up a matte tool (docs/MATTING.md) and render again.`,
          },
        ]
      : [],
  };
}

/** Findings found outside the check (a missing matte) go into check.json too, so every screen that shows the check shows them. */
function addToCheck(dir, result, extra) {
  if (!extra?.length) return result;
  result.findings.push(...extra);
  writeJson(path.join(dir, 'check.json'), result);
  return result;
}

export async function finish(projectDir, input, ctx, meta, emit, opts) {
  // Graphics from the scene kit are drawn first, then laid over the cut like any other overlay.
  let drawn = [];
  // A style that draws no graphics ("graphics": false) gets none, whatever a plan asks for.
  if (ctx.style.values.graphics === false && input?.graphics?.length) {
    drawn.push({
      level: 'warn',
      code: 'graphics_off',
      message: 'This style draws no graphics, so the planned ones were left out.',
    });
    input = { ...input, graphics: [] };
  }
  if (Array.isArray(input?.graphics) && input.graphics.length) {
    emit({
      step: 'graphics',
      state: 'working',
      text: `Drawing ${input.graphics.length} graphic${input.graphics.length === 1 ? '' : 's'}`,
    });
    const g = await drawGraphics(projectDir, input.graphics, ctx, { signal: opts.signal });
    drawn = g.findings;
    ctx.media = await loadMedia(projectDir);
    input = { ...input, overlays: [...(input.overlays || []), ...g.overlays] };
    emit({
      step: 'graphics',
      state: 'done',
      text: `${g.overlays.length} graphic${g.overlays.length === 1 ? '' : 's'} drawn`,
    });
  }
  const { edit, findings: planFindings } = validateEdit(input, ctx.media, ctx.style.values);
  const findings = [...drawn, ...planFindings];
  const errors = findings.filter((f) => f.level === 'error');
  if (errors.length) {
    const err = new Error('The plan cannot be rendered: ' + errors.map((e) => e.message).join(' '));
    err.planErrors = errors.map((e) => `- ${e.message}`).join('\n');
    throw err;
  }
  const moved = snapToWords(edit, ctx.transcripts, ctx.style.values.cut.pad);
  // Snapping moves edges, so rebuild the timeline from the snapped clips.
  const clean = validateEdit(edit, ctx.media, ctx.style.values).edit;
  const v = newVersion(projectDir, clean, { ...meta, plan_findings: findings });
  emit({
    step: 'plan',
    state: 'done',
    text: `${v.id}: ${clean.clips.length} clips, ${clean.duration.toFixed(1)} s${moved ? `, ${moved} cuts moved off words` : ''}`,
    version: v.id,
    edit: clean,
  });
  if (opts.render === false) return { version: v.id, edit: clean, findings };
  emit({
    step: 'render',
    state: 'working',
    text: opts.final ? 'Rendering the final' : 'Rendering a draft',
    progress: 0,
    version: v.id,
  });
  const layers = await mattesFor(projectDir, clean, ctx, emit, opts);
  findings.push(...layers.findings);
  let last = 0;
  const renderStarted = Date.now();
  await render(
    clean,
    {
      projectDir,
      mattes: layers.mattes,
      sources: ctx.media,
      transcripts: ctx.transcripts,
      style: ctx.style.values,
      outDir: v.dir,
      draft: !opts.final,
    },
    {
      signal: opts.signal,
      onProgress: (p) => {
        if (p - last >= 0.04 || p === 1) {
          last = p;
          emit({ step: 'render', state: 'working', progress: p, version: v.id });
        }
      },
    }
  );
  learnTiming(opts.final ? 'final_x' : 'render_x', (Date.now() - renderStarted) / 1000 / clean.duration);
  emit({ step: 'render', state: 'done', text: 'Rendered', version: v.id, progress: 1 });
  const result = await check(
    clean,
    { style: ctx.style.values, transcripts: ctx.transcripts, sources: ctx.media },
    v.dir
  );
  // what was left out while the scenes were made belongs in the report the person reads, not only in the version's file
  const leftOut = (meta?.scene_findings || []).filter((f) => f.code === 'sound_left_out');
  addToCheck(v.dir, result, [...layers.findings, ...leftOut]);
  const errs = result.findings.filter((f) => f.level === 'error').length;
  const warns = result.findings.filter((f) => f.level === 'warn').length;
  emit({
    step: 'check',
    state: 'done',
    text: errs || warns ? `Check: ${errs} to fix, ${warns} to look at` : 'Check: nothing found',
    version: v.id,
    check: result,
  });
  return { version: v.id, edit: clean, findings, check: result };
}

export async function context(projectDir, emit, opts = {}) {
  const { media, transcripts } = await hear(projectDir, emit, opts);
  const style = loadStyle(projectDir);
  const meta = readJson(path.join(projectDir, 'project.json'));
  const references = listReferences(projectDir);
  const videos = Object.keys(media).filter((n) => media[n].kind === 'video');
  return {
    media,
    transcripts,
    style,
    brief: meta.brief || '',
    references,
    recent: recentVideos(projectDir),
    mattes: existingMattes(projectDir, videos),
  };
}

/** Make the first cut (or a fresh one). opts: brief, model (false to skip the AI), final, render, signal */
export async function firstCut(projectDir, emit = noop, opts = {}) {
  if (opts.brief !== undefined) touch(projectDir, { brief: opts.brief });
  let ctx = await context(projectDir, emit, opts);
  // the scenes Hasami drew itself are not footage: a second first cut makes the video from the words again
  if (!Object.entries(ctx.media).some(([n, m]) => m.kind === 'video' && !/^scenes-\d+\.mp4$/.test(n))) {
    const { createFromWords } = await import('./create.js');
    return createFromWords(projectDir, emit, opts);
  }
  // Music for footage: a bed that fits the style, unless the project has its own. The editor sees it in the media list.
  if (addBed(projectDir, ctx.style.values, ctx.recent)) ctx = await context(projectDir, emit);
  const provider = opts.model === false ? null : await activeProvider();
  let input;
  let meta = { by: 'baseline', kind: 'first' };
  let reply = null;
  if (!provider) {
    emit({ step: 'plan', state: 'working', text: 'No AI connected: making the baseline cut (pauses and fillers out)' });
    input = baselinePlan(ctx.media, ctx.transcripts, ctx.style.values);
    reply = {
      say: 'This is the baseline cut: pauses and filler sounds are out, captions are on. Connect an AI to cut for story, add pictures and act on your notes.',
    };
  } else {
    emit({ step: 'plan', state: 'working', text: `${provider.name} is reading the footage and planning the cut` });
    const planStarted = Date.now();
    const notes = loadNotes(projectDir).filter((n) => n.status === 'open');
    let res;
    try {
      res = await planFirstCut(
        { ...ctx, notes },
        { provider, signal: opts.signal, images: await eyes(projectDir, ctx, null) }
      );
      input = res.data.edit;
      validateOrThrow(input, ctx);
    } catch (err) {
      if (!err.planErrors) throw err;
      emit({ step: 'plan', state: 'working', text: 'The plan had a problem; asking for a fix' });
      res = await planFirstCut({ ...ctx, notes, errors: err.planErrors }, { provider, signal: opts.signal });
      input = res.data.edit;
    }
    learnTiming('plan_s', (Date.now() - planStarted) / 1000);
    reply = res.data;
    // This video's own colours (graphics and caption accent), so two videos in one style never look alike.
    if (applyPalette(projectDir, reply.spine?.palette)) ctx = await context(projectDir, noop);
    meta = { by: provider.id, kind: 'first', spine: reply.spine || null, say: reply.say || '', asks: reply.asks || [] };
  }
  const out = await finish(projectDir, input, ctx, meta, emit, opts);
  appendChat(projectDir, {
    role: 'editor',
    text: reply.say || 'First cut is ready.',
    asks: reply.asks || [],
    version: out.version,
    spine: reply.spine || null,
  });
  emit({
    step: 'done',
    state: 'done',
    version: out.version,
    say: reply.say || '',
    asks: reply.asks || [],
    spine: reply.spine || null,
  });
  return { ...out, say: reply.say, asks: reply.asks || [], spine: reply.spine || null };
}

function validateOrThrow(input, ctx) {
  const { findings } = validateEdit(input, ctx.media, ctx.style.values);
  const errors = findings.filter((f) => f.level === 'error');
  if (errors.length) {
    const err = new Error('The plan cannot be rendered: ' + errors.map((e) => e.message).join(' '));
    err.planErrors = errors.map((e) => `- ${e.message}`).join('\n');
    throw err;
  }
}

/** Apply the open notes (and an optional message) to make the next version. */
export async function revise(projectDir, emit = noop, opts = {}) {
  const ctx = await context(projectDir, emit, opts);
  const version = loadVersion(projectDir, opts.version);
  if (version.scenes) {
    const { reviseFromWords } = await import('./create.js');
    return reviseFromWords(projectDir, emit, opts);
  }
  const notes = loadNotes(projectDir).filter((n) => n.status === 'open');
  const message = (opts.message || '').trim();
  if (message) appendChat(projectDir, { role: 'you', text: message, version: version.id });
  if (!notes.length && !message) throw new Error('There are no open notes. Leave a note or say what to change.');
  const provider = await activeProvider();
  if (!provider)
    throw new Error(
      'Acting on notes needs an AI. Run "hasami connect", or edit versions/<id>/edit.json by hand and run "hasami render".'
    );
  emit({
    step: 'plan',
    state: 'working',
    text: `${provider.name} is reading ${notes.length} note${notes.length === 1 ? '' : 's'}${message ? ' and your message' : ''}`,
  });
  let res;
  try {
    res = await planRevision(
      { ...ctx, version, notes, message },
      { provider, signal: opts.signal, images: await eyes(projectDir, ctx, version, notes) }
    );
    if (res.data.edit) validateOrThrow(res.data.edit, ctx);
  } catch (err) {
    if (!err.planErrors) throw err;
    emit({ step: 'plan', state: 'working', text: 'The plan had a problem; asking for a fix' });
    res = await planRevision(
      { ...ctx, version, notes, message, errors: err.planErrors },
      { provider, signal: opts.signal }
    );
  }
  const r = res.data;
  // What this teaches about their taste goes into the style, so the note is never needed twice.
  const lessons = Array.isArray(r.lessons) ? r.lessons.filter((l) => l?.rule) : [];
  for (const l of lessons) addLesson(projectDir, l);
  if (r.style_patch && Object.keys(r.style_patch).length) {
    saveStyleValues(projectDir, deepMerge(ctx.style.raw, r.style_patch));
    ctx.style = loadStyle(projectDir);
  }
  if (lessons.length)
    emit({
      step: 'learn',
      state: 'done',
      text: `Learned ${lessons.length} rule${lessons.length === 1 ? '' : 's'} for your style`,
      lessons,
    });
  if (!r.edit) {
    appendChat(projectDir, { role: 'editor', text: r.say || 'No change needed.', asks: r.asks || [] });
    emit({ step: 'done', state: 'done', version: version.id, say: r.say || '', asks: r.asks || [], changed: false });
    return { version: version.id, changed: false, say: r.say, lessons };
  }
  const addressed = new Set(Array.isArray(r.addressed) && r.addressed.length ? r.addressed : notes.map((n) => n.id));
  const out = await finish(
    projectDir,
    r.edit,
    ctx,
    { by: provider.id, kind: 'revision', from: version.id, say: r.say || '', notes: [...addressed], lessons },
    emit,
    opts
  );
  updateNotes(projectDir, (n) =>
    n.status === 'open' && addressed.has(n.id) ? { ...n, status: 'applied', applied_in: out.version } : n
  );
  appendChat(projectDir, {
    role: 'editor',
    text: r.say || `${out.version} is ready.`,
    asks: r.asks || [],
    version: out.version,
    lessons,
  });
  emit({ step: 'done', state: 'done', version: out.version, say: r.say || '', asks: r.asks || [], changed: true });
  return { ...out, changed: true, say: r.say, lessons, asks: r.asks || [] };
}

/** Re-render a version (after a hand edit of its plan, or to make the final). */
export async function rerender(projectDir, emit = noop, opts = {}) {
  let ctx = await context(projectDir, emit, opts);
  const v = loadVersion(projectDir, opts.version);
  if (opts.final && v.scenes) {
    const { redrawScenesForFinal } = await import('./create.js');
    await redrawScenesForFinal(projectDir, v, emit, opts);
    ctx = await context(projectDir, emit);
  }
  const { edit, findings } = validateEdit(v.edit, ctx.media, ctx.style.values);
  const errors = findings.filter((f) => f.level === 'error');
  if (errors.length) throw new Error('The plan cannot be rendered: ' + errors.map((e) => e.message).join(' '));
  writeJson(path.join(v.dir, 'edit.json'), edit);
  emit({
    step: 'render',
    state: 'working',
    text: opts.final ? 'Rendering the final' : 'Rendering a draft',
    progress: 0,
    version: v.id,
  });
  const layers = await mattesFor(projectDir, edit, ctx, emit, opts);
  const out = await render(
    edit,
    {
      projectDir,
      mattes: layers.mattes,
      sources: ctx.media,
      transcripts: ctx.transcripts,
      style: ctx.style.values,
      outDir: v.dir,
      draft: !opts.final,
    },
    { signal: opts.signal, onProgress: (p) => emit({ step: 'render', state: 'working', progress: p, version: v.id }) }
  );
  emit({ step: 'render', state: 'done', text: 'Rendered', version: v.id, progress: 1 });
  const result = await check(
    edit,
    { style: ctx.style.values, transcripts: ctx.transcripts, sources: ctx.media },
    v.dir
  );
  addToCheck(v.dir, result, layers.findings);
  emit({ step: 'check', state: 'done', version: v.id, check: result });
  emit({ step: 'done', state: 'done', version: v.id });
  return { version: v.id, file: out.file, check: result };
}

/** Build the project's style from its references and the person's words. */
export async function learnStyle(projectDir, emit = noop, opts = {}) {
  const ctx = await context(projectDir, noop);
  if (opts.brief) ctx.brief = opts.brief;
  const provider = await activeProvider();
  if (!provider) throw new Error('Writing a style from references needs an AI. Run "hasami connect".');
  emit({
    step: 'style',
    state: 'working',
    text: `${provider.name} is writing your style from ${ctx.references.length} reference${ctx.references.length === 1 ? '' : 's'}`,
  });
  const { data } = await planStyle(ctx, { provider, signal: opts.signal });
  if (data.style_doc)
    fs.writeFileSync(path.join(projectDir, 'style', 'STYLE.md'), String(data.style_doc).trim() + '\n');
  if (data.style_patch) saveStyleValues(projectDir, deepMerge(ctx.style.raw, data.style_patch));
  appendChat(projectDir, { role: 'editor', text: data.say || 'Your style is written.' });
  emit({ step: 'style', state: 'done', text: data.say || 'Style written', say: data.say || '' });
  return data;
}
