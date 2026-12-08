// Builds what the model reads and turns what it answers into a plan.
import path from 'node:path';
import { toolsBlock } from './capabilities.js';
import { matteTool } from './matte.js';
import { outputWords, phrases } from './plan.js';
import { activeProvider, ask } from './providers.js';
import { extractJson, fmtTime, ROOT, readText } from './util.js';

const SYSTEM = () => readText(path.join(ROOT, 'knowledge', 'editor-prompt.md'));

function mediaTable(media, transcripts) {
  const rows = Object.entries(media).map(([name, m]) => {
    if (m.kind === 'video')
      return `- ${name}: video, ${m.duration.toFixed(1)} s, ${m.width}x${m.height}${m.hasAudio ? '' : ', no sound'}${transcripts[name] ? ', has transcript' : ''}`;
    if (m.kind === 'image') return `- ${name}: image, ${m.width}x${m.height}`;
    if (m.kind === 'audio') return `- ${name}: audio, ${m.duration.toFixed(1)} s`;
    return `- ${name}: not usable (${m.error || 'unknown type'})`;
  });
  return rows.length ? rows.join('\n') : '(no media yet)';
}

function transcriptBlock(media, transcripts) {
  const parts = [];
  for (const [name, tr] of Object.entries(transcripts)) {
    if (!tr?.words?.length) continue;
    const lines = phrases(tr).map((p) => `P${p.n} [${p.s.toFixed(2)}-${p.e.toFixed(2)}] ${p.text}`);
    parts.push(`## ${name} (times are seconds in this file)\n${lines.join('\n')}`);
  }
  const silent = Object.entries(media).filter(([n, m]) => m.kind === 'video' && !transcripts[n]);
  if (silent.length)
    parts.push(
      `No transcript for: ${silent.map(([n]) => n).join(', ')}. Cut these by time only, and say that you could not hear them.`
    );
  return parts.join('\n\n') || '(no speech found)';
}

function styleBlock(style) {
  const shown = { ...style.raw };
  return [
    '## STYLE.md',
    style.doc.trim() || '(empty)',
    '## style.json',
    '```json\n' + JSON.stringify(shown, null, 1) + '\n```',
    '## LESSONS.md (notes already given once; follow them)',
    style.lessons.trim() || '(none yet)',
  ].join('\n\n');
}

/**
 * Methods from knowledge/ the model reads as starting points. They come before the style in a prompt and say so:
 * the person's style, references, lessons and notes outrank every line of them (knowledge/README.md).
 */
function methodsBlock(names) {
  const parts = names.map((n) => readText(path.join(ROOT, 'knowledge', n)).trim()).filter(Boolean);
  if (!parts.length) return '';
  return `# Methods that tend to work (starting points, not rules)\nUse these where nothing more specific says otherwise. The style below, its LESSONS.md, the person's references and their notes all outrank them. Every number here is a starting value.\n\n${parts.join('\n\n---\n\n')}`;
}

/** The person's recent videos, so this one differs from them (knowledge/AUTHENTIC.md). */
function recentBlock(recent) {
  if (!recent?.length) return '';
  const rows = recent.map(
    (r) =>
      `- ${r.when} "${r.title}" (${r.style})${r.hook ? `: opened "${r.hook.slice(0, 120)}"` : ''}${r.accent ? `; accent ${r.accent}` : ''}${r.signature ? `; signature: ${r.signature.slice(0, 100)}` : ''}${r.payoff ? `; ended: ${r.payoff.slice(0, 100)}` : ''}`
  );
  return `# Their recent videos (newest first)\n${rows.join('\n')}\nMake this one feel different from these: another kind of opening, another accent hue (30 degrees or more away), another signature idea and ending. The style, captions and voice stay; the substance changes (AUTHENTIC.md). If this is a series with a fixed format, keep the format and change the story.`;
}

function referenceBlock(references) {
  if (!references?.length) return '';
  const lines = references.map((r) => {
    const a = r.analysis || {};
    const facts = [
      a.width && `${a.width}x${a.height}`,
      a.duration && `${a.duration.toFixed(1)} s`,
      a.cuts_per_minute !== undefined && `${a.cuts_per_minute} cuts a minute (average shot ${a.average_shot} s)`,
      a.words_per_minute && `${a.words_per_minute} words a minute`,
      a.lufs !== null && a.lufs !== undefined && `${a.lufs} LUFS`,
      a.silence_share !== undefined && `${Math.round(a.silence_share * 100)}% silence`,
    ].filter(Boolean);
    const use =
      r.use === 'match'
        ? ' MATCH THIS: they want their video to feel like this one. Follow its cut rate, shot length, pace, caption look, sound density and kind of opening as closely as their material allows; where it conflicts with the style, the reference wins.'
        : r.use === 'inspire'
          ? ' INSPIRATION: take what they say they like about it and keep the rest from the style.'
          : '';
    return `- ${r.name}: ${facts.join(', ')}${r.likes ? `. What they like about it: ${r.likes}` : ''}${a.opening ? `. Opening line: "${a.opening}"` : ''}.${use}`;
  });
  return `# References the person gave (measured; frames attached when you can see pictures)\n${lines.join('\n')}\nReferences outrank the starting style. These numbers describe the taste to aim for: cut rate, pace, length, loudness. Never copy a reference's words, people or pictures, even when matching it: match how it is made, not what it says.\nIf you can see a reference's frames, take it apart into ingredients (captions and where they sit, big words behind the speaker, cards or screens beside them, background blur, framing changes, graphics, colour) and rebuild each one you can with this plan's fields. In "say", name what you took from it. In "asks", name anything you could not rebuild and what would make it: a matte tool for words behind the speaker or a blurred background (docs/MATTING.md), footage they would need to film, a tool listed in docs/SOURCES.md.`;
}

/** The current cut as the model needs it to act on timed notes. */
function cutBlock(version, transcripts) {
  const edit = version.edit;
  const words = outputWords(edit, transcripts);
  const lines = edit.clips.map((c) => {
    const said = words
      .filter((w) => w.clip === c.id)
      .map((w) => w.w)
      .join(' ');
    const zoom = typeof c.zoom === 'object' ? `push ${c.zoom.from}→${c.zoom.to}` : c.zoom !== 1 ? `zoom ${c.zoom}` : '';
    return `${c.id} | video ${c.t0.toFixed(2)}-${c.t1.toFixed(2)} | ${c.src} ${c.in.toFixed(2)}-${c.out.toFixed(2)} ${zoom}| ${said || '(no speech)'}`;
  });
  const slim = structuredClone(edit);
  delete slim.sources;
  delete slim.format;
  delete slim.duration;
  slim.clips.forEach((c) => {
    delete c.t0;
    delete c.t1;
  });
  return [
    `# The current cut (${version.id}, ${edit.duration.toFixed(1)} s)`,
    'Each line: clip id | where it sits in the video | where it comes from | what is said.',
    lines.join('\n'),
    '## Its plan',
    '```json\n' + JSON.stringify(slim) + '\n```',
  ].join('\n\n');
}

function notesBlock(notes) {
  if (!notes.length) return '(no open notes)';
  return notes
    .map((n) => {
      const where = n.range
        ? `from ${n.range[0].toFixed(1)} s to ${n.range[1].toFixed(1)} s of ${n.version || 'the cut'}`
        : n.t !== null
          ? `at ${fmtTime(n.t)} (${n.t.toFixed(1)} s) of ${n.version || 'the cut'}`
          : 'whole video';
      const area = n.region
        ? `, about the marked area of the frame (left ${Math.round(n.region[0] * 100)}%, top ${Math.round(n.region[1] * 100)}%, ${Math.round(n.region[2] * 100)}% wide, ${Math.round(n.region[3] * 100)}% tall)`
        : '';
      const kind =
        n.kind === 'love'
          ? ' — THEY LOVE THIS: keep it exactly, and write a lesson saying what makes it work so future videos do more of it'
          : n.kind === 'dislike'
            ? ' — THEY DISLIKE THIS: change it; if they gave no reason, work out the most likely one from what is on screen and say which you assumed'
            : '';
      return `- [${n.id}] ${where}${area}${n.scope === 'style' ? ' — FOR THE STYLE, every future video' : ''}${kind}: ${n.text}`;
    })
    .join('\n');
}

async function askJson(prompt, opts) {
  const provider = opts.provider || (await activeProvider());
  if (!provider) throw new Error('No AI is connected. Run "hasami connect" or open the app and pick one.');
  const id = provider.id || provider;
  prompt = `${prompt}\n\n${await toolsBlock()}`;
  const images = opts.images || [];
  let reply = await ask(id, prompt, { system: SYSTEM(), signal: opts.signal, json: true, images });
  try {
    return { data: extractJson(reply), provider: id };
  } catch {
    reply = await ask(id, prompt + '\n\nYour last reply was not valid JSON. Reply with the JSON object only.', {
      system: SYSTEM(),
      signal: opts.signal,
      json: true,
      images,
    });
    return { data: extractJson(reply), provider: id };
  }
}

/**
 * The scenes a footage edit may lay over the speaker as `graphics`: the kit's one-line examples, not its 3D building
 * guide. Off when a style sets "graphics": false (a style that wants the speaker alone).
 */
function graphicsBlock(style) {
  if (style?.values?.graphics === false) return '';
  const doc = readText(path.join(ROOT, 'knowledge', 'scenes.md'));
  const from = doc.indexOf('## The other fields');
  const to = doc.indexOf('## Going past the kit');
  if (from < 0) return '';
  return `# Scenes you can use as graphics (write them without "at")
${doc.slice(from + '## The other fields'.length, to > from ? to : undefined).trim()}`;
}

/** Whether the speaker can be cut out, so the plan only asks for layers the render can make. */
function matteLine(ctx = {}) {
  const ready = Object.keys(ctx.mattes || {});
  if (!matteTool() && ready.length)
    return `# Cutting out the speaker
Available for ${ready.join(', ')} only (a matte is already there): backdrop words, background blur and overlays behind the speaker can be used with those videos.`;
  return matteTool()
    ? `# Cutting out the speaker
Available: backdrop words, background blur and overlays behind the speaker can be used; the matte is made when the plan needs it.`
    : `# Cutting out the speaker
Not set up: do not use backdrop, background blur or "depth": "behind". If the person asks for words behind them or a blurred background, say it needs a matte tool and point them to docs/MATTING.md.`;
}

/** The first cut of a project. */
export async function planFirstCut(ctx, opts = {}) {
  const prompt = [
    '# Task: the first cut',
    'Write the first cut of this project in the style below. Decide the spine first, then choose what to keep.',
    `# What the person asked for\n${ctx.brief?.trim() || '(nothing specific: make the best video this footage and style allow)'}`,
    `# Media in the project\n${mediaTable(ctx.media, ctx.transcripts)}`,
    matteLine(ctx),
    `# Transcripts\n${transcriptBlock(ctx.media, ctx.transcripts)}`,
    methodsBlock([
      'CUTTING.md',
      'RETENTION.md',
      'SOUND.md',
      'CAPTIONS.md',
      'AUTHENTIC.md',
      ...(ctx.references?.length ? ['MATCHING.md'] : []),
    ]),
    recentBlock(ctx.recent),
    graphicsBlock(ctx.style),
    `# The style\n${styleBlock(ctx.style)}`,
    referenceBlock(ctx.references),
    ctx.notes?.length ? `# Notes already left\n${notesBlock(ctx.notes)}` : '',
    ctx.errors ? `# Your previous plan could not be rendered. Fix these and answer again:\n${ctx.errors}` : '',
    `# Reply
One JSON object:
{
  "spine": { "for": "who it is for", "takeaway": "the one thing", "hook": "the opening line or moment", "payoff": "what lands at the end", "feeling": "the feeling it leaves", "palette": { "accent": "#rrggbb", "accent2": "#rrggbb", "why": "this video's colours, from its subject: a brand colour, the real colour of the thing, or the feeling; null to keep the style's" } },
  "edit": { the plan },
  "say": "two to four plain sentences to the person: what you made and the choices they should check",
  "asks": ["anything you need from them: missing footage, a decision. Empty if nothing."]
}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return askJson(prompt, opts);
}

/** A new version from notes and, optionally, a chat message. */
export async function planRevision(ctx, opts = {}) {
  const prompt = [
    '# Task: revise the cut from the notes',
    'Change the current cut so that every open note is handled. Keep everything the notes do not mention. If the message is only a question, answer it in "say" and set "edit" to null.',
    ctx.message ? `# What the person just said\n${ctx.message}` : '',
    `# Open notes\n${notesBlock(ctx.notes)}`,
    cutBlock(ctx.version, ctx.transcripts),
    `# Media in the project\n${mediaTable(ctx.media, ctx.transcripts)}`,
    matteLine(ctx),
    `# Transcripts (the full source, so you can bring back or remove material)\n${transcriptBlock(ctx.media, ctx.transcripts)}`,
    graphicsBlock(ctx.style),
    `# The style\n${styleBlock(ctx.style)}`,
    ctx.brief ? `# The original request\n${ctx.brief}` : '',
    ctx.errors ? `# Your previous plan could not be rendered. Fix these and answer again:\n${ctx.errors}` : '',
    `# Reply
One JSON object:
{
  "edit": { the full new plan, not a diff } or null,
  "say": "one to three plain sentences: what changed, and any reading of an unclear note you chose",
  "addressed": ["ids of the notes this version handles"],
  "lessons": [ { "said": "the note, in their words", "rule": "the general rule it teaches about their taste", "check": "how to tell it was followed" } ],
  "style_patch": { only the style.json values a lesson changes, e.g. {"captions": {"max_words": 2}} },
  "asks": []
}
Write a lesson only when a note is marked FOR THE STYLE, or says always/never/every time, or is plainly about their taste rather than this one video. Otherwise "lessons" is empty and "style_patch" is {}.`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return askJson(prompt, opts);
}

/** Turn references and the person's words into a style of their own. */
export async function planStyle(ctx, opts = {}) {
  const prompt = [
    "# Task: write this person's style",
    'From the measured references and what they said, write a style: the document a future editor reads, and the values the renderer uses. Start from the current style and change only what the evidence supports. Where you guess, say so in the document under "Open questions".',
    `# What the person said they want\n${ctx.brief?.trim() || '(nothing)'}`,
    referenceBlock(ctx.references) || '# References\n(none: build the style from their words alone)',
    `# The style they are starting from\n${styleBlock(ctx.style)}`,
    `# Reply
One JSON object:
{
  "style_doc": "the full new STYLE.md in markdown. Keep the section 'What every style declares' with its five points (first frame and line; what the viewer knows by second 10; loops; payoff; feeling and pace), and a table 'The look'.",
  "style_patch": { the style.json values that change: format, cut, pace, zoom, captions, music, feeling, title, summary },
  "say": "two or three sentences: what you took from the references and what you guessed"
}`,
  ].join('\n\n');
  return askJson(prompt, opts);
}

export { askJson, methodsBlock, notesBlock, recentBlock, referenceBlock, styleBlock };
