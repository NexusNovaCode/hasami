// A video from words alone: script, voice, pictures. No footage needed.
import fs from 'node:fs';
import path from 'node:path';
import { notesBlock } from './agent.js';
import { chooseMusic, coldRead, planScenes, planScript } from './agent-create.js';
import { probe } from './ffmpeg.js';
import { placeSounds } from './foley.js';
import { musicFor } from './music.js';
import { appendChat, context, deepMerge, eyes, finish, learnTiming } from './pipeline.js';
import {
  addLesson,
  applyPalette,
  loadMedia,
  loadNotes,
  loadStyle,
  loadTranscripts,
  loadVersion,
  saveStyleValues,
  saveTranscript,
  touch,
  updateNotes,
} from './project.js';
import { activeProvider } from './providers.js';
import { renderScenes, validateScenes } from './scenes.js';
import { findReveals, makeScore, writeStereoWav } from './score.js';
import { eventsFromScenes, placeSfx, writeKit } from './sfx.js';
import { transcribe, transcriberStatus } from './transcribe.js';
import { estimateWords, speak, spokenText, voiceStatus } from './tts.js';
import { exists } from './util.js';

const noop = () => {};

function nextName(projectDir, stem, ext) {
  for (let n = 1; ; n++) {
    const name = `${stem}-${n}.${ext}`;
    if (!exists(path.join(projectDir, 'media', name))) return name;
  }
}

/** A narration the person recorded themselves, if they added one. */
function ownNarration(media) {
  return (
    Object.keys(media).find(
      (n) => /^(narration|voice|voiceover|vo)\b/i.test(n) && media[n].hasAudio && !/^narration-\d+\.wav$/.test(n)
    ) || null
  );
}

async function recordVoice(projectDir, script, emit, voiceOpts = {}, signal = undefined) {
  let media = await loadMedia(projectDir);
  let name = ownNarration(media);
  if (name) emit({ step: 'voice', state: 'done', text: `Using your recording: ${name}` });
  else {
    const voice = voiceStatus();
    emit({ step: 'voice', state: 'working', text: `Recording the narration (${voice.label})` });
    name = nextName(projectDir, 'narration', 'wav');
    await speak(script, path.join(projectDir, 'media', name), { ...voiceOpts, signal });
    emit({
      step: 'voice',
      state: 'done',
      text:
        voice.quality === 'natural'
          ? `Narration recorded (${voice.label})`
          : `Narration recorded with the ${voice.label}, which is basic. For a natural one, free: open Voice on the home page, or run "hasami voice setup".`,
    });
  }
  media = await loadMedia(projectDir);
  let words;
  if ((await transcriberStatus()).ready) {
    emit({ step: 'hear', state: 'working', text: 'Timing every word' });
    const tr = await transcribe(path.join(projectDir, 'media', name), { signal });
    words = tr?.words;
    if (words?.length) saveTranscript(projectDir, name, tr);
  }
  if (!words?.length) {
    words = estimateWords(spokenText(script), media[name].duration);
    saveTranscript(projectDir, name, { engine: 'estimate', words, text: spokenText(script) });
  }
  return { name, words, duration: media[name].duration };
}

async function drawAndFinish(projectDir, { scenes, emphasis, narration, script, title, spine }, meta, emit, opts) {
  const ctx = await context(projectDir, noop);
  const format = ctx.style.values.format;
  const duration = Math.round((narration.duration + 0.7) * format.fps) / format.fps;
  const clean = validateScenes(scenes, duration, ctx.media, ctx.style.values);
  const file = opts.reuseScenes || nextName(projectDir, 'scenes', 'mp4');
  emit({ step: 'scenes', state: 'working', text: `Drawing ${clean.scenes.length} scenes`, progress: 0 });
  const waiting = () =>
    emit({ step: 'scenes', state: 'working', text: 'Waiting for another video to finish: one is drawn at a time' });
  let started = 0;
  let last = 0;
  await renderScenes(
    clean.scenes,
    {
      projectDir,
      media: ctx.media,
      style: ctx.style.values,
      format,
      duration,
      out: path.join(projectDir, 'media', file),
      draft: !opts.final,
    },
    {
      signal: opts.signal,
      onWait: waiting,
      onProgress: (p) => {
        started ||= Date.now();
        if (p - last >= 0.04 || p === 1) {
          last = p;
          emit({ step: 'scenes', state: 'working', progress: p });
        }
      },
    }
  );
  if (started) learnTiming('scene_x', (Date.now() - started) / 1000 / duration);
  emit({ step: 'scenes', state: 'done', text: `${clean.scenes.length} scenes drawn` });
  // Sound design: what happens on screen decides where a sound goes. A style can turn it off ("sfx": { "enabled": false }).
  const sfxStyle = ctx.style.values.sfx || {};
  // The narrator's pauses are the reveals: the score swells into them and a low hit marks each one.
  const musicStyle = ctx.style.values.music || {};
  const reveals = findReveals(narration.words || [], { gap: Number(musicStyle.reveal_gap) || 0.5, duration });
  // Which of the shipped sound variants this project uses: fixed per project, different between projects.
  const soundVariant = [...path.basename(projectDir)].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 997;
  let cues =
    sfxStyle.enabled === false
      ? []
      : placeSfx(
          eventsFromScenes(clean.scenes, duration, sfxStyle.reveals === false ? [] : reveals, { cuts: sfxStyle.cuts }),
          {
            density: sfxStyle.density,
            gain_db: Number(sfxStyle.gain_db) || 0,
            seed: clean.scenes.length,
            variant: soundVariant,
          }
        );
  // The real sounds the scenes ask for (a motor, a switch), when a sound maker is set up.
  const asks = sfxStyle.enabled === false ? 0 : clean.scenes.reduce((n, s) => n + (s.sounds?.length || 0), 0);
  if (asks) {
    emit({ step: 'sound', state: 'working', text: 'Making the sounds of what is on screen' });
    const made = await placeSounds(projectDir, clean.scenes, duration, {
      signal: opts.signal,
      onWait: () => emit({ step: 'sound', state: 'working', text: 'Waiting for another video to finish first' }),
    });
    // a real sound stands alone: no click or whoosh on top of it
    cues = cues.filter((c) => !made.cues.some((m) => Math.abs(m.at - c.at) < 0.35));
    cues.push(...made.cues);
    for (const message of made.notes) clean.findings.push({ level: 'warn', code: 'sound_left_out', message });
    emit({ step: 'sound', state: 'done', text: `${made.cues.length} of ${asks} sounds made` });
  }
  if (cues.length)
    writeKit(
      path.join(projectDir, 'media'),
      cues.filter((c) => c.name).map((c) => c.name),
      soundVariant
    );
  let fresh = { ...ctx, media: await loadMedia(projectDir) };
  let music = Object.keys(fresh.media).find(
    (n) => /^(music|bed|track|song)\b/i.test(n) && fresh.media[n].kind === 'audio'
  );
  // No music of the person's own: a score made here, to the narration's length and pauses (a style asks for it with
  // "music": { "score": true }; a file named music.* always wins).
  let scored = null;
  // Music for this story: found, made, or shipped, starting where a strong beat lands on the moment that matters most.
  emit({ step: 'music', state: 'working', text: 'Choosing the music' });
  const provider = await activeProvider();
  const bed = await musicFor(projectDir, {
    style: ctx.style.values,
    asked: spine?.music,
    duration,
    moment: reveals.length ? reveals.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a)).end : null,
    recent: ctx.recent,
    choose:
      provider && script ? (list) => chooseMusic(script, spine?.music, list, { provider, signal: opts.signal }) : null,
    signal: opts.signal,
    onWait: () => emit({ step: 'music', state: 'working', text: 'Waiting for another video to finish first' }),
    say: (text) => emit({ step: 'music', state: 'working', text }),
  });
  if (bed) {
    music = bed.src;
    fresh = { ...ctx, media: await loadMedia(projectDir) };
  }
  emit({ step: 'music', state: 'done', text: bed?.title ? `Music: ${bed.title}` : music ? 'Music added' : 'No music' });
  if (!music && musicStyle.score) {
    const o = typeof musicStyle.score === 'object' ? musicStyle.score : {};
    const made = makeScore({
      duration,
      words: narration.words || [],
      seed: clean.scenes.length,
      bpm: Number(o.bpm) || 96,
      mood: o.mood,
      transpose: Number(o.transpose) || 0,
      reveal_gap: Number(musicStyle.reveal_gap) || 0.5,
    });
    music = nextName(projectDir, 'score', 'wav');
    writeStereoWav(path.join(projectDir, 'media', music), made.left, made.right);
    scored = { file: music, bpm: made.bpm, reveals: made.reveals.length };
    fresh = { ...ctx, media: await loadMedia(projectDir) };
  }
  fresh.transcripts = loadTranscripts(projectDir, fresh.media);
  const input = {
    title,
    clips: [{ id: 'scenes', src: file, in: 0, out: duration }],
    voice: { src: narration.name },
    captions: { emphasis: emphasis || [] },
    ...(music ? { music: { src: music, in: bed?.in || 0 } } : {}),
    sfx: cues.map(({ src, at, gain_db }) => ({ src, at, gain_db })),
  };
  return finish(
    projectDir,
    input,
    fresh,
    {
      ...meta,
      made: 'from-words',
      scenes: clean.scenes,
      scenes_file: file,
      narration: narration.name,
      script,
      spine: spine || null,
      scene_findings: clean.findings,
      score: scored,
      music: bed || null,
    },
    emit,
    opts
  );
}

/** First version of a video made from a prompt. */
export async function createFromWords(projectDir, emit = noop, opts = {}) {
  let ctx = await context(projectDir, noop);
  if (!ctx.brief.trim()) throw new Error('Say what the video is about, or add footage.');
  const provider = await activeProvider();
  if (!provider) throw new Error('Making a video from words needs an AI to write it. Connect one first.');
  emit({ step: 'script', state: 'working', text: `${provider.name} is writing the script` });
  const writing = Date.now();
  const s = (await planScript({ ...ctx }, { provider, signal: opts.signal, images: await eyes(projectDir, ctx, null) }))
    .data;
  let script = String(s.script || '').trim();
  if (!script) throw new Error('The model returned no script.');
  // Heard once by someone who knows nothing, then one rewrite of the lines that lost them. Not when the person recorded
  // the words themselves, and a style can turn it off ("cold_read": false).
  if (ctx.style.values.cold_read !== false && !ownNarration(ctx.media)) {
    emit({ step: 'script', state: 'working', text: 'Reading the script as a first-time viewer' });
    const heard = await coldRead(script, { provider, signal: opts.signal });
    if (heard && !heard.clear) {
      emit({ step: 'script', state: 'working', text: 'Fixing the lines that lost them' });
      const again = await planScript(
        { ...ctx, previous: script, stumbles: heard.notes },
        { provider, signal: opts.signal }
      ).catch((err) => {
        if (opts.signal?.aborted) throw err;
        return null; // the first script stands
      });
      script = String(again?.data.script || '').trim() || script;
    }
  }
  learnTiming('script_s', (Date.now() - writing) / 1000);
  if (applyPalette(projectDir, s.spine?.palette)) ctx = await context(projectDir, noop);
  emit({
    step: 'script',
    state: 'done',
    text: `Script: ${script.split(/\s+/).length} words`,
    sample: script.slice(0, 200),
  });
  touch(projectDir, { made: 'from-words' });
  const narration = await recordVoice(projectDir, script, emit, ctx.style.values.voice || {}, opts.signal);
  emit({ step: 'plan', state: 'working', text: `${provider.name} is designing the scenes` });
  const media = await loadMedia(projectDir);
  const p = (
    await planScenes(
      {
        ...ctx,
        media,
        words: narration.words,
        duration: narration.duration,
        format: ctx.style.values.format,
        spine: s.spine,
      },
      { provider, signal: opts.signal, images: await eyes(projectDir, ctx, null) }
    )
  ).data;
  const out = await drawAndFinish(
    projectDir,
    { scenes: p.scenes, emphasis: p.emphasis, narration, script, title: s.title, spine: s.spine },
    { by: provider.id, kind: 'first', say: s.say || '' },
    emit,
    opts
  );
  const say = [s.say, p.say].filter(Boolean).join(' ');
  const asks = [...(s.asks || []), ...(p.asks || [])];
  appendChat(projectDir, {
    role: 'editor',
    text: say || 'First version is ready.',
    asks,
    version: out.version,
    spine: s.spine || null,
  });
  emit({ step: 'done', state: 'done', version: out.version, say, asks });
  return { ...out, say, asks };
}

/** The next version of a video made from words: new pictures, and a new script when a note asks for one. */
export async function reviseFromWords(projectDir, emit = noop, opts = {}) {
  const ctx = await context(projectDir, noop);
  const version = loadVersion(projectDir, opts.version);
  const notes = loadNotes(projectDir).filter((n) => n.status === 'open');
  const message = (opts.message || '').trim();
  if (message) appendChat(projectDir, { role: 'you', text: message, version: version.id });
  if (!notes.length && !message) throw new Error('There are no open notes. Leave a note or say what to change.');
  const provider = await activeProvider();
  if (!provider) throw new Error('Acting on notes needs an AI. Connect one first.');
  const said = [message ? `- (message) ${message}` : '', notes.length ? notesBlock(notes) : '']
    .filter(Boolean)
    .join('\n');
  const format = ctx.style.values.format;
  let script = version.script || '';
  let narration = {
    name: version.narration,
    words: ctx.transcripts[version.narration]?.words || [],
    duration: ctx.media[version.narration]?.duration || version.edit.duration,
  };
  emit({
    step: 'plan',
    state: 'working',
    text: `${provider.name} is reading ${notes.length} note${notes.length === 1 ? '' : 's'}${message ? ' and your message' : ''}`,
  });
  let p = (
    await planScenes(
      {
        ...ctx,
        words: narration.words,
        duration: narration.duration,
        format,
        current: version.scenes,
        notes: said,
        spine: version.spine,
      },
      { provider, signal: opts.signal, images: await eyes(projectDir, ctx, null) }
    )
  ).data;
  const lessons = Array.isArray(p.lessons) ? p.lessons.filter((l) => l?.rule) : [];
  for (const l of lessons) addLesson(projectDir, l);
  if (p.style_patch && Object.keys(p.style_patch).length)
    saveStyleValues(projectDir, deepMerge(loadStyle(projectDir).raw, p.style_patch));
  if (lessons.length)
    emit({
      step: 'learn',
      state: 'done',
      text: `Learned ${lessons.length} rule${lessons.length === 1 ? '' : 's'} for your style`,
      lessons,
    });
  if (p.new_script && String(p.new_script).trim()) {
    script = String(p.new_script).trim();
    emit({ step: 'script', state: 'done', text: `New script: ${script.split(/\s+/).length} words` });
    narration = await recordVoice(projectDir, script, emit, ctx.style.values.voice || {}, opts.signal);
    emit({ step: 'plan', state: 'working', text: `${provider.name} is designing the scenes for the new script` });
    const media = await loadMedia(projectDir);
    p = {
      ...(
        await planScenes(
          {
            ...ctx,
            media,
            words: narration.words,
            duration: narration.duration,
            format,
            notes: said,
            spine: version.spine,
          },
          { provider, signal: opts.signal, images: await eyes(projectDir, ctx, null) }
        )
      ).data,
      say: p.say,
    };
  }
  const out = await drawAndFinish(
    projectDir,
    { scenes: p.scenes, emphasis: p.emphasis, narration, script, title: version.edit.title, spine: version.spine },
    { by: provider.id, kind: 'revision', from: version.id, say: p.say || '', notes: notes.map((n) => n.id), lessons },
    emit,
    opts
  );
  // Only the notes this revision read: one left while it ran stays open for the next.
  const read = new Set(notes.map((n) => n.id));
  updateNotes(projectDir, (n) =>
    n.status === 'open' && read.has(n.id) ? { ...n, status: 'applied', applied_in: out.version } : n
  );
  appendChat(projectDir, {
    role: 'editor',
    text: p.say || `${out.version} is ready.`,
    asks: p.asks || [],
    version: out.version,
    lessons,
  });
  emit({ step: 'done', state: 'done', version: out.version, say: p.say || '', asks: p.asks || [], changed: true });
  return { ...out, changed: true, say: p.say, lessons, asks: p.asks || [] };
}

/** For the final: draw the scenes again at full size, into the same file, so the plan does not change. */
export async function redrawScenesForFinal(projectDir, version, emit = noop, opts = {}) {
  const file = path.join(projectDir, 'media', version.scenes_file);
  const style = loadStyle(projectDir).values;
  const info = exists(file) ? await probe(file) : null;
  if (info && info.width >= style.format.width) return;
  const media = await loadMedia(projectDir);
  emit({ step: 'scenes', state: 'working', text: 'Drawing the scenes at full size', progress: 0 });
  // A hidden name, so the half-drawn file is never listed as media.
  const tmp = path.join(path.dirname(file), `.${version.scenes_file}.full.mp4`);
  await renderScenes(
    version.scenes,
    { projectDir, media, style, format: style.format, duration: version.edit.duration, out: tmp, draft: false },
    {
      signal: opts.signal,
      onWait: () => emit({ step: 'scenes', state: 'working', text: 'Waiting for another video to finish first' }),
      onProgress: (p) => emit({ step: 'scenes', state: 'working', progress: p }),
    }
  );
  fs.renameSync(tmp, file); // the media cache is keyed on size and time, so the new file is probed again
  emit({ step: 'scenes', state: 'done', text: 'Scenes drawn at full size' });
}
