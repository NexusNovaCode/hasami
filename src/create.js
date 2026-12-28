// A video from words alone: script, voice, pictures. No footage needed.
import fs from 'node:fs';
import path from 'node:path';
import { notesBlock } from './agent.js';
import { chooseMusic, coldRead, planFilm, planScenes, planScript } from './agent-create.js';
import { probe } from './ffmpeg.js';
import {
  checkFilm,
  FILM_CREDITS,
  filmScenes,
  filmStatus,
  keepLooks,
  lookFilm,
  prepareFilm,
  renderFilm,
  unchangedShots,
} from './film.js';
import { placeAir, placeSounds } from './foley.js';
import { musicFor } from './music.js';
import { addPictures } from './pictures.js';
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
import { spellAs } from './spell.js';
import { transcribe, transcriberStatus } from './transcribe.js';
import { estimateWords, scriptSeconds, speak, spokenText, voiceStatus } from './tts.js';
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
  const own = Boolean(name);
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
    if (words?.length && !own) {
      words = spellAs(words, spokenText(script));
      Object.assign(tr, { words, text: words.map((x) => x.w).join(' ') });
    }
    if (words?.length) saveTranscript(projectDir, name, tr);
  }
  if (!words?.length) {
    words = estimateWords(spokenText(script), media[name].duration);
    saveTranscript(projectDir, name, { engine: 'estimate', words, text: spokenText(script) });
  }
  return { name, words, duration: media[name].duration };
}

const lengthOf = (narration, format) => Math.round((narration.duration + 0.7) * format.fps) / format.fps;

/** Whether this style's stories are filmed on this computer (hasami film setup). */
const films = (ctx) => ctx.style.values.film === true && filmStatus().ready;

/**
 * Direct a film: a plan, built and photographed, then repaired by whoever sees the pictures, up to `rounds` times.
 * Returns { film, reply } or null when no plan could be built: the story is then drawn in the built-in 3D room.
 */
async function directFilm(projectDir, ctx, narration, extra, emit, opts, rounds = 4) {
  const format = ctx.style.values.format;
  const duration = lengthOf(narration, format);
  if (extra.current) {
    emit({ step: 'film', state: 'working', text: 'Looking at the film as it is now' });
    await keepLooks(projectDir, extra.current, {
      words: narration.words,
      duration,
      media: ctx.media,
      format,
      signal: opts.signal,
      onWait: () => emit({ step: 'film', state: 'working', text: 'Waiting for another video to finish first' }),
    });
  }
  const ask = { ...ctx, ...extra, words: narration.words, duration: narration.duration, format };
  const provider = opts.provider;
  let reply = (await planFilm(ask, { provider, signal: opts.signal })).data;
  if (reply.new_script && String(reply.new_script).trim()) return { film: null, reply };
  let best = null; // the last plan that could be built, with how much was wrong with it
  let broken = 0; // plans that could not be built are mended first, and do not use up a look at the pictures
  for (let n = 1; n <= rounds; n++) {
    const film = { places: reply.places };
    // the real things the director asked for by name
    const real = await realThings(projectDir, reply.pictures, ask.media, emit, opts);
    if (real.media) ask.media = real.media;
    let errors = checkFilm(film, narration.words, duration).join('\n');
    let seen = null;
    if (!errors) {
      emit({
        step: 'film',
        state: 'working',
        text: n + broken === 1 ? 'Building the places and looking at every shot' : 'Looking again',
      });
      const dir = prepareFilm(projectDir, film, { words: narration.words, duration, media: ask.media });
      seen = await lookFilm(dir, {
        format,
        signal: opts.signal,
        onWait: () => emit({ step: 'film', state: 'working', text: 'Waiting for another video to finish first' }),
      });
      if (seen.error) errors = seen.error;
      else if (!best || seen.fix.length <= best.faults) best = { film, reply, faults: seen.fix.length };
    }
    if (errors && ++broken <= 3) n--;
    else if (n === rounds) break;
    emit({
      step: 'film',
      state: 'working',
      text: errors ? 'Repairing the plan of the film' : 'The director is looking at the shots',
    });
    const report =
      seen && !errors
        ? [...seen.fix.map((x) => `MUST FIX ${x}`), ...real.lost, ...seen.look].slice(0, 40).join('\n')
        : '';
    let next;
    try {
      const answer = await planFilm(
        { ...ask, current: film, errors, review: errors ? '' : report || 'nothing found by measuring' },
        {
          provider,
          signal: opts.signal,
          images: (seen?.pictures || []).slice(0, 8).map((file, i) => ({
            file,
            name: `shots-${i + 1}.jpg`,
            what: 'six moments of each shot of your film, one shot a row, in order, with names and frame numbers',
          })),
        }
      );
      next = answer.data;
    } catch (e) {
      // the AI stopped answering (a used-up plan, no internet): a film that could be built is not thrown away
      if (!best || opts.signal?.aborted) throw e;
      emit({ step: 'film', state: 'working', text: `The last repair was left out: ${e.message.split('\n')[0]}` });
      break;
    }
    if (next.good === true && !Array.isArray(next.places)) break;
    if (Array.isArray(next.places) && next.places.length) reply = { ...reply, ...next };
    else break;
  }
  return best ? { film: best.film, reply: best.reply } : null;
}

/** Fetch what a video names and the project lacks. Returns { media, lost }: the media again if any came in. */
async function realThings(projectDir, wanted, media, emit, opts) {
  if (!Array.isArray(wanted) || !wanted.length) return { media: null, lost: [] };
  const { added, lost } = await addPictures(projectDir, wanted, media, { signal: opts.signal });
  if (added.length)
    emit({
      step: 'film',
      state: 'done',
      text: `Real pictures: ${added.map((p) => `${p.title} (${p.licence})`).join('; ')}`,
    });
  return {
    media: added.length ? await loadMedia(projectDir) : null,
    lost: lost.map(
      (x) =>
        `There is no picture of "${x.name}": ${x.why}. Do not show a stand-in for it: keep it out of sight, and ask the person for a file in "asks".`
    ),
  };
}

async function drawAndFinish(
  projectDir,
  { scenes, film, emphasis, narration, script, title, spine },
  meta,
  emit,
  opts
) {
  const ctx = await context(projectDir, noop);
  const format = ctx.style.values.format;
  const duration = lengthOf(narration, format);
  const clean = film
    ? { scenes: filmScenes(film, narration.words || [], duration), findings: [] }
    : validateScenes(scenes, duration, ctx.media, ctx.style.values);
  const file = opts.reuseScenes || nextName(projectDir, 'scenes', 'mp4');
  emit({
    step: 'scenes',
    state: 'working',
    text: film ? `Filming ${clean.scenes.length} shots` : `Drawing ${clean.scenes.length} scenes`,
    progress: 0,
  });
  const waiting = () =>
    emit({ step: 'scenes', state: 'working', text: 'Waiting for another video to finish: one is drawn at a time' });
  let started = 0;
  let last = 0;
  const onProgress = (p) => {
    started ||= Date.now();
    if (p - last >= 0.04 || p === 1) {
      last = p;
      emit({ step: 'scenes', state: 'working', progress: p });
    }
  };
  // a change to a film keeps the shots that still look the same
  const before = film && opts.was?.film && !opts.final ? opts.was : null;
  const keep = before ? await unchangedShots(projectDir, before.film, film) : [];
  if (keep.length)
    emit({
      step: 'scenes',
      state: 'working',
      text: `${keep.length} of ${clean.scenes.length} shots did not change: filming the other ${clean.scenes.length - keep.length}`,
      progress: 0,
    });
  if (film)
    await renderFilm(
      prepareFilm(projectDir, film, { words: narration.words, duration, media: ctx.media }),
      path.join(projectDir, 'media', file),
      {
        quality: opts.final ? 'standard' : 'fast',
        format,
        duration,
        signal: opts.signal,
        onProgress,
        onWait: waiting,
        keep,
        from: before && path.join(projectDir, 'media', before.scenes_file),
      }
    );
  else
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
        onProgress,
      }
    );
  if (started && !film) learnTiming('scene_x', (Date.now() - started) / 1000 / duration);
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
  const airs = clean.scenes.map((s) => s.airs).filter(Boolean);
  if (airs.length && sfxStyle.enabled !== false) {
    emit({ step: 'sound', state: 'working', text: 'Finding the air of each place' });
    cues.push(...(await placeAir(projectDir, airs, { signal: opts.signal, onWait: waiting })));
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
  // The turn: the longest rest the narrator takes, not in the opening. The music stops for it and lands after it.
  const turn = reveals
    .filter((r) => r.start > duration * 0.2 && r.end < duration - 2)
    .reduce((a, b) => (!a || b.end - b.start > a.end - a.start ? b : a), null);
  // Music for this story: found, made, or shipped, starting where a strong beat lands on the moment that matters most.
  emit({ step: 'music', state: 'working', text: 'Choosing the music' });
  const provider = await activeProvider();
  const bed = await musicFor(projectDir, {
    style: ctx.style.values,
    asked: spine?.music,
    duration,
    moment: turn?.end ?? null,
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
    ...(music
      ? {
          music: {
            src: music,
            in: bed?.in || 0,
            ...(turn && musicStyle.hush !== false ? { hush: [turn.start, turn.end] } : {}),
          },
        }
      : {}),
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
      ...(film ? { film, credits: FILM_CREDITS } : {}),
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
  // The length that was asked for, measured and not trusted: writers run long.
  const wpm = ctx.style.values.pace?.words_per_minute || 160;
  const goal = Number(s.seconds);
  if (goal >= 5 && !ownNarration(ctx.media) && scriptSeconds(script, wpm) > goal * 1.15) {
    emit({ step: 'script', state: 'working', text: `Cutting the script to about ${Math.round(goal)} seconds` });
    const shorter = await planScript(
      {
        ...ctx,
        previous: script,
        too_long: `It takes about ${Math.round(scriptSeconds(script, wpm))} seconds to read and should take ${Math.round(goal)}: about ${Math.round((goal * wpm) / 60)} words with the pauses counted in.`,
      },
      { provider, signal: opts.signal }
    ).catch((err) => {
      if (opts.signal?.aborted) throw err;
      return null; // a long script is still a script
    });
    const cut = String(shorter?.data.script || '').trim();
    if (cut && scriptSeconds(cut, wpm) < scriptSeconds(script, wpm)) script = cut;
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
  await realThings(projectDir, s.pictures, ctx.media, emit, opts);
  emit({ step: 'plan', state: 'working', text: `${provider.name} is designing the scenes` });
  const media = await loadMedia(projectDir);
  const shot = films(ctx)
    ? await directFilm(projectDir, { ...ctx, media }, narration, { spine: s.spine }, emit, { ...opts, provider })
    : null;
  if (films(ctx) && !shot)
    emit({ step: 'film', state: 'done', text: 'This story could not be filmed: drawing it in the 3D room instead' });
  const p = shot
    ? shot.reply
    : (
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
    { scenes: p.scenes, film: shot?.film, emphasis: p.emphasis, narration, script, title: s.title, spine: s.spine },
    { by: provider.id, kind: 'first', say: s.say || '' },
    emit,
    opts
  );
  const others = (Array.isArray(s.titles) ? s.titles : []).filter((t) => t && t !== s.title).slice(0, 4);
  const say = [
    s.title ? `Title: "${s.title}".${others.length ? ` Others: ${others.map((t) => `"${t}"`).join(', ')}.` : ''}` : '',
    s.say,
    p.say,
  ]
    .filter(Boolean)
    .join(' ');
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

/**
 * A film plan written by hand or by the person's own agent (knowledge/film.md), for a video that is already filmed.
 * `look` only builds it and takes the small pictures. Otherwise it becomes the next version, and only the shots that
 * changed are filmed.
 */
export async function applyFilm(projectDir, plan, { look = false, ...opts } = {}, emit = noop) {
  const ctx = await context(projectDir, noop);
  const version = loadVersion(projectDir, opts.version);
  if (!version.film) throw new Error('The last version of this project is not a filmed story.');
  const words = ctx.transcripts[version.narration]?.words || [];
  const narration = {
    name: version.narration,
    words,
    duration: ctx.media[version.narration]?.duration || version.edit.duration,
  };
  const format = ctx.style.values.format;
  const duration = lengthOf(narration, format);
  const film = { places: plan.places };
  const real = await realThings(projectDir, plan.pictures, ctx.media, emit, opts);
  const media = real.media || ctx.media;
  const wrong = checkFilm(film, words, duration);
  if (wrong.length) throw new Error(wrong.join('\n'));
  const build = { words, duration, media, format, signal: opts.signal };
  await keepLooks(projectDir, version.film, build);
  const seen = await lookFilm(prepareFilm(projectDir, film, build), build);
  if (seen.error) throw new Error(seen.error);
  if (look) return { ...seen, lost: real.lost };
  const out = await drawAndFinish(
    projectDir,
    {
      film,
      emphasis: plan.emphasis || version.edit.captions?.emphasis,
      narration,
      script: version.script || '',
      title: version.edit.title,
      spine: version.spine,
    },
    { by: 'you', kind: 'revision', from: version.id, say: '' },
    emit,
    { ...opts, was: version }
  );
  return { ...out, fix: seen.fix };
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
  let shot = version.film
    ? await directFilm(
        projectDir,
        ctx,
        narration,
        { spine: version.spine, current: version.film, notes: said },
        emit,
        { ...opts, provider },
        3
      )
    : null;
  if (version.film && !shot) throw new Error('The changed film could not be built. The last version is still there.');
  let p =
    shot?.reply ||
    (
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
    shot = version.film
      ? await directFilm(projectDir, { ...ctx, media }, narration, { spine: version.spine, notes: said }, emit, {
          ...opts,
          provider,
        })
      : null;
    if (version.film && !shot?.film)
      throw new Error('The new film could not be built. The last version is still there.');
    p = {
      ...(shot?.reply ||
        (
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
        ).data),
      say: p.say,
    };
  }
  const out = await drawAndFinish(
    projectDir,
    {
      scenes: p.scenes,
      film: shot?.film,
      emphasis: p.emphasis,
      narration,
      script,
      title: version.edit.title,
      spine: version.spine,
    },
    { by: provider.id, kind: 'revision', from: version.id, say: p.say || '', notes: notes.map((n) => n.id), lessons },
    emit,
    { ...opts, was: narration.name === version.narration ? version : null }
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
  if (version.film) {
    const words = loadTranscripts(projectDir, media)[version.narration]?.words || [];
    const duration = version.edit.duration;
    await renderFilm(prepareFilm(projectDir, version.film, { words, duration, media }), tmp, {
      quality: 'standard',
      format: style.format,
      duration,
      signal: opts.signal,
      onWait: () => emit({ step: 'scenes', state: 'working', text: 'Waiting for another video to finish first' }),
      onProgress: (p) => emit({ step: 'scenes', state: 'working', progress: p }),
    });
  } else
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
