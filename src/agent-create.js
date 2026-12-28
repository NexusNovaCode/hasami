// What the model reads when a video is made from words alone: first the script, then the pictures.
import path from 'node:path';
import { askJson, methodsBlock, recentBlock, referenceBlock, styleBlock } from './agent.js';
import { libraryText } from './film.js';
import { modelsText } from './models.js';
import { phrases } from './plan.js';
import { ask } from './providers.js';
import { extractJson, ROOT, readText } from './util.js';

const knowledge = (name) => readText(path.join(ROOT, 'knowledge', name));

/** Step 1: the script. */
export async function planScript(ctx, opts = {}) {
  const tells = ctx.style.values?.film === true; // a style that tells stories (knowledge/STORY.md)
  const prompt = [
    '# Task: write the narration for a video made from words alone',
    'There is no footage. A voice will read what you write, and designed scenes will be drawn to it. Write the script only.',
    `# What the person asked for\n${ctx.brief}`,
    `# How to write it\n${knowledge('SCRIPTING.md')}`,
    methodsBlock([...(tells ? ['STORY.md'] : []), 'DIRECTING.md', 'RETENTION.md', 'VOICE.md', 'AUTHENTIC.md']),
    recentBlock(ctx.recent),
    `# The style\n${styleBlock(ctx.style)}`,
    referenceBlock(ctx.references),
    ctx.notes ? `# Notes from the person on the previous version. Follow them.\n${ctx.notes}` : '',
    ctx.previous ? `# The previous script\n${ctx.previous}` : '',
    ctx.stumbles
      ? `# A first-time listener heard the previous script once\nThey knew nothing about the subject. This is where it lost them:\n${ctx.stumbles}\nRepair those lines and leave the others word for word. Say the thing in words the listener already has; a few more words are often the fix. Keep the angle, the facts, the length and the [pause] marks. Where the listener is wrong, or the person's request gives those exact words, keep the line.`
      : '',
    ctx.too_long
      ? `# The previous script is too long\n${ctx.too_long}\nCut whole sentences until it fits: keep the hook, the turn and the last line, and keep the other sentences word for word where you can.`
      : '',
    `# Before you write: direct it
${
  tells
    ? `- This is a story, not an explainer and not a list of facts. Follow STORY.md: find the person or the place, the strangest true fact and the turn before you write a word. Never explain how something works for more than one sentence.
- Every line is a moment that can be filmed with people, rooms, streets and objects. Four places at most.
`
    : ''
}- Think of three angles a good channel could take on this (a question the viewer has, a surprising fact, a small story or "what if"). Pick the one with the strongest hook and a payoff the viewer can use or repeat. Name it in "say".
- Choose the signature: ONE visual idea that carries the whole video, an object, a place or a metaphor the pictures keep returning to and changing (one microwave opened up, a calendar that fills, a city seen from above). Not a new gimmick in every scene. One strong idea beats ten decorations.
- Choose this video's colours from its subject, so it does not look like every other video made in this style: the brand colour of the company it is about, the real colour of the thing (copper, rust, ocean), or the feeling (a warning, a calm fix). One accent for the key thing, one second colour for its opposite. Both must read on a dark scene. Skip it only if the person asked for the style's own colours.

# Rules for this script
- Length: aim for the middle of the style's target length at the style's words a minute (pace.words_per_minute, else about 160), unless the request says otherwise. Count the words before you answer.
- "pictures" lists the real things the story shows that a viewer knows by sight: a painting, a famous photograph, a map, a poster, a document. Hasami finds a public domain picture of each, so the real one is on screen and never a stand-in. Empty when there is none. Never a private person.
- State only what you are sure is true. If the topic needs facts you cannot verify, say so in "asks" and write around them. Never invent a number, a quote or a source.
- It will be read by a voice, so write for the ear: short sentences, no brackets, no lists, no headings, numbers written the way they are said.
- The first sentence is the hook. The last sentence pays it off.
- Pace it like a person. Where a beat should land (before a reveal, after a number, before the payoff) write [pause 0.6] on its own between two sentences; the number is seconds, 0.3 to 2. Two to four in a short script, none inside a sentence. It is the one mark the voice understands; write no other stage directions.

# Reply
One JSON object:
{
  "titles": ["eight titles, each a different shape"],
  "title": "the best of them: three to ten words, one concrete thing, one thing left open, true",
  "why_title": "why a stranger would stop for it, in one sentence",
  "spine": { "for": "", "takeaway": "", "hook": "", "payoff": "", "feeling": "", "signature": "the one visual idea, in a sentence", "music": { "feel": "the music in one sentence: instruments, mood, how it changes", "search": ["three to six plain words for it: tense, heist, piano, dark, hopeful"], "bpm": 90 }, "palette": { "accent": "#rrggbb", "accent2": "#rrggbb", "why": "where the colours come from" } },
  "pictures": [ { "name": "short-name", "find": "words that find it, as its Wikipedia article is called" } ],
  "seconds": the length in seconds this video should have (the one the person asked for, else the middle of the style's target),
  "script": "the narration as plain text, one sentence per line",
  "say": "two sentences to the person: the angle you chose and why",
  "asks": ["facts to confirm, or anything you need. Empty if nothing."]
}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return askJson(prompt, opts);
}

const STUMBLES = {
  lost: 'did not understand',
  bored: 'would have swiped away',
  talked_at: 'sounded like an advert or a machine',
  misled: 'believed something untrue',
};

/**
 * The cold read: a fresh ask, given the script and nothing else, hears it once as someone who knows nothing about it.
 * Whoever wrote the script knows the subject by then and cannot hear what is missing.
 * Returns { clear, notes } or null when there was no usable answer: it is a hint for one rewrite, never a gate.
 */
export async function coldRead(script, opts = {}) {
  const lines = script
    .replace(/\[pause[^\]]*\]/gi, '\n')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const prompt = `You are an ordinary person scrolling on your phone with the sound on. You are not an editor and you know nothing about this subject. A video starts and you hear each line once, at speed, with no rewind.

${lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}

Notice what happened in your head on each line, then reply with one JSON object only:
{
  "stay": true or false: would you have kept watching after line 1,
  "retell": "what it was about, told to a friend from memory in two sentences",
  "stumbles": [ { "line": 1, "kind": "lost", "why": "what you did not know or thought instead" } ]
}
"kind" is one of: "lost" (a word, name, step or number you did not follow), "bored" (you would swipe here), "talked_at" (it sounded like an advert, a lesson or a machine), "misled" (you believed something that turned out untrue).
Name only lines an ordinary person would really trip on. An empty list is a good answer when it is true. Do not suggest rewrites.`;
  let heard;
  try {
    heard = extractJson(
      await ask(opts.provider.id, prompt, { signal: opts.signal, timeout: 4 * 60 * 1000, json: true })
    );
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    return null;
  }
  if (typeof heard.stay !== 'boolean' || !Array.isArray(heard.stumbles)) return null;
  const found = heard.stumbles.filter((s) => STUMBLES[s?.kind] && lines[s.line - 1]).slice(0, 6);
  const notes = [
    heard.stay ? '' : `- The first line did not hold them: "${lines[0]}"`,
    ...found.map((s) => `- "${lines[s.line - 1]}" (${STUMBLES[s.kind]}): ${String(s.why || '').slice(0, 300)}`),
    heard.retell ? `- What they took from it: ${String(heard.retell).slice(0, 400)}` : '',
  ].filter(Boolean);
  return { clear: heard.stay && !found.length, notes: notes.join('\n') };
}

/** Step 2: the pictures, timed to the recorded voice. */
export async function planScenes(ctx, opts = {}) {
  const lines = phrases({ words: ctx.words })
    .map((p) => `P${p.n} [${p.s.toFixed(2)}-${p.e.toFixed(2)}] ${p.text}`)
    .join('\n');
  const pictures = Object.entries(ctx.media)
    .filter(([, m]) => m.kind === 'image')
    .map(([n]) => `- ${n}`)
    .join('\n');
  const prompt = [
    '# Task: design the pictures for a narrated video',
    `The narration is recorded (${ctx.duration.toFixed(1)} s). Choose what is on screen at every moment. The picture shows what the voice is saying at that moment; it does not repeat the sentence as text.`,
    `# The narration, with the time each phrase is spoken\n${lines}`,
    `# The scene kit\n${knowledge('scenes.md')}`,
    modelsText(),
    ctx.style.values?.sfx?.enabled !== false
      ? `# Real sounds
A scene may carry the real sound of what it shows: "sounds": [{ "at": 9.2, "say": "a fridge motor starting with a thunk, then a low hum", "find": "fridge motor", "seconds": 2.5, "level": -16 }]. "find" is two plain words to search a free sound library with. Three to six in the whole video, only where the picture shows the thing that makes it, on the word that names it. Say one sound with its shape ("one firm click", "three short beeps"). Never write soft, quiet or faint: the sound comes back empty; "level" makes it quiet. "level" is dB against the voice: about -12 for a click or a clunk in a pause, -22 to -26 for a hum under words.`
      : '',
    methodsBlock(['DIRECTING.md', 'MOTION.md']),
    `# Frame\n${ctx.format.width}x${ctx.format.height}. Captions of the narration are burned in under the scenes by the renderer, so a scene never needs to repeat the spoken sentence.`,
    `# Pictures in the project you may use in "image" scenes\n${pictures || '(none)'}`,
    `# The style\n${styleBlock(ctx.style)}`,
    ctx.brief ? `# The original request\n${ctx.brief}` : '',
    ctx.spine?.signature
      ? `# The signature idea\n${ctx.spine.signature}\nCarry it: the first and last scenes show it, and most scenes return to it, each time changed (opened, filled, lit, moved). Cutaways (a number, a magnified view) sit between its shots.`
      : '',
    ctx.current ? `# The current scenes (change only what the notes ask)\n${JSON.stringify(ctx.current)}` : '',
    ctx.notes ? `# Notes from the person. Handle every one.\n${ctx.notes}` : '',
    ctx.errors ? `# Problems with your previous scenes. Fix them.\n${ctx.errors}` : '',
    `# Reply
One JSON object:
{
  "scenes": [ { "type": "...", "at": 0, "...": "..." } ],
  "emphasis": ["key words for the captions' accent colour"],
  "new_script": null,
  "lessons": [ { "said": "", "rule": "", "check": "" } ],
  "style_patch": {},
  "say": "two sentences: what the viewer sees, and any choice the person should check",
  "asks": []
}
"new_script" is null unless a note asks to change what is SAID (the words, the length, the angle). Then put the full new narration there and leave "scenes" empty: the voice is recorded again and you are asked for scenes afterwards.
"lessons" and "style_patch" follow the same rule as always: only for notes about the person's taste in general.`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return askJson(prompt, opts);
}

/** Which of the found tracks fit this script, best first: indexes into `list`, or null when there was no answer. */
export async function chooseMusic(script, asked, list, opts = {}) {
  if (list.length < 2) return null;
  const prompt = `Pick background music for a narrated video. You cannot hear the tracks: judge by title, composer, shelf and what you know of them.

# The narration
${script}

# The music it wants
${asked?.feel || 'whatever serves this story'}

# The tracks: composed music, public domain
${list.map((t, i) => `${i}. ${t.title} (${t.creator}; ${t.mood}; ${t.seconds}s)`).join('\n')}

Leave out what would fight the voice or the feeling: singing, comedy, horror for a story that is not horror, sound effects, bare noise.
Reply with one JSON object: { "order": [numbers of up to five that fit, best first] }`;
  try {
    const got = extractJson(
      await ask(opts.provider.id, prompt, { signal: opts.signal, timeout: 2 * 60 * 1000, json: true })
    );
    return Array.isArray(got.order) ? got.order.filter((n) => Number.isInteger(n) && list[n]) : null;
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    return null;
  }
}

/**
 * The film: places, people and shots for a narrated story, timed to the recorded voice (knowledge/film.md).
 * With `current`, the director has seen the pictures of its own plan and returns it repaired, or says it is good.
 */
export async function planFilm(ctx, opts = {}) {
  const lines = phrases({ words: ctx.words })
    .map((p) => `P${p.n} [${p.s.toFixed(2)}-${p.e.toFixed(2)}] ${p.text}`)
    .join('\n');
  const pictures = Object.entries(ctx.media)
    .filter(([n, m]) => m.kind === 'image' || (m.kind === 'video' && !/^scenes-\d+\.mp4$/.test(n)))
    .map(([n, m]) => `- ${n} (${m.kind === 'video' ? 'a clip, ' : ''}${m.width}x${m.height})`)
    .join('\n');
  const prompt = [
    '# Task: film a narrated story',
    `The narration is recorded (${ctx.duration.toFixed(1)} s). You are the director: decide what the camera sees at every moment, with people acting it out in real places. Your reply is data that Hasami builds and films in Blender.`,
    `# The narration, with the time each phrase is spoken\n${lines}`,
    `# How to write a film\n${knowledge('film.md')}`,
    await libraryText(),
    methodsBlock(['DIRECTING.md']),
    `# Frame\n${ctx.format.width}x${ctx.format.height}. Captions of the narration are burned in low in the picture.`,
    `# Real pictures and clips in the project\n${pictures || '(none)'}`,
    `# The style\n${styleBlock(ctx.style)}`,
    ctx.brief ? `# The original request\n${ctx.brief}` : '',
    ctx.spine?.signature ? `# The signature idea\n${ctx.spine.signature}` : '',
    ctx.current ? `# Your current plan\n${JSON.stringify(ctx.current)}` : '',
    ctx.notes
      ? `# Notes from the person. Handle every one.\n${ctx.notes}\n\nThis film exists and the person has seen it. Change only what the notes ask for and copy every other call and shot exactly as it is: a shot that does not change is kept, a shot that does is filmed again and costs minutes.`
      : '',
    ctx.errors ? `# What went wrong when it was built. Fix all of it.\n${ctx.errors}` : '',
    ctx.review
      ? `# You are looking at your own film
The pictures attached show every shot as a row of six moments, from its first frame to its last, in order, each with its shot's name and frame. Read a row like a strip of film. The camera report says:
${ctx.review}

${ctx.notes ? 'Judge only the shots the notes are about, and leave the rest alone. ' : ''}Look at every shot as a strict director of photography. For each, ask: can I tell in one second who and what this is? Does it show what the line says? Is the subject in frame, big enough, lit, and clear of the captions' band? Is a person sunk in furniture, facing the wrong way, cut off, or doing nothing? Is the place believable, or an empty box?
Then follow each person along the row. What do they do between the first moment and the last? If all six moments are the same, nothing happens: give them the act. Could a real body do it? Do the hands reach the thing, does the thing move only after the hand is on it, does anybody stand inside a table, a wall or another person, does anything float, jump or vanish? Does the picture show what your board promised for that line?
Write "seen" first: one short line for every shot, what a stranger would say happens in it, and what is wrong. Be hard: the person who asked for this film sees it once and will not ask for a second version. Then return the whole plan with those faults repaired. Reply { "good": true } only when nothing in it would embarrass you.`
      : '',
    `# Reply
One JSON object:
{${ctx.review ? '\n  "seen": [ "hook: he checks both ways, then steps up. Good", "the door: his back hides the handle. Move the camera to his right" ],' : ''}
  "board": [ { "line": "words of the narration", "shows": "what the camera sees somebody do, and from where", "why": "why this picture and not the plain one", "how": "only for an act that is hard to get right: its moments in order, what touches what, what carries the weight, what moves because of it, and what you leave to a cut" } ],
  "places": [ ... as described above ... ],
  "pictures": [ { "name": "mona-lisa", "find": "Mona Lisa Leonardo da Vinci" } ],
  "emphasis": ["key words for the captions' accent colour"],
  "new_script": null,
  "lessons": [ { "said": "", "rule": "", "check": "" } ],
  "style_patch": {},
  "say": "two sentences: what the viewer sees, and any choice the person should check",
  "asks": []
}
Return the whole plan every time, never a part of it.
"board" comes first: one entry for every shot, in order, decided before you build anything (Finding the picture). When you repair a film, keep what works.
"pictures": real things a viewer knows by sight that the film shows and the project does not have yet. Empty if none. Hasami finds a public domain picture of each and you use it by its name.
"new_script" is null unless a note asks to change what is SAID. Then put the full new narration there and leave "places" empty.
"lessons" and "style_patch" only for notes about the person's taste in general.`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return askJson(prompt, { timeout: 20 * 60 * 1000, ...opts });
}
