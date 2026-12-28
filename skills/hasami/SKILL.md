---
name: hasami
description: Edit video by notes with the Hasami CLI. Use when the user wants a video cut, shortened, captioned, reframed (vertical or wide), turned into a short, revised from feedback, or wants their editing style learned and reused. You are the editor: you read the transcript, write the edit plan, and Hasami renders and checks it.
---

# Hasami: you are the editor

Hasami is a video engine with no AI of its own. You do the thinking; it does the cutting. You write a small JSON plan, `hasami apply` validates it, renders a draft and runs a finish check. The user watches and gives notes; you write the next plan.

If the `hasami` command is not found, install it from the repository: `git clone https://github.com/NexusNovaCode/hasami.git`, then `npm link` inside it (or run `node bin/hasami.js` from the clone). It needs ffmpeg (on macOS, `brew install ffmpeg-full`) and, to hear speech, `pip install faster-whisper`. `hasami doctor --json` shows what is missing.

Some platforms and tools are wired but not yet proven: see `docs/SUPPORT.md` in the repository. That is not a reason to stop. Fix what `hasami doctor` reports, try one small run, and tell the user what you did.

## What Hasami gives you

You could edit video without Hasami. What it adds is knowledge: what makes people watch (`knowledge/`), what each platform shows, rewards and forbids (`knowledge/PLATFORMS.md`, dated: re-check the pages it lists before relying on a rule that matters, platforms change), what must change from one video to the next so a channel never looks templated (`knowledge/AUTHENTIC.md`), which tool fits which job (`hasami tools`), and a starting taste in its styles. The starting taste is a base, not the goal: the user's references, notes and past edits replace it, and the style keeps growing with them.

No footage at all: `hasami new "<name>" --brief "<the story, or just a subject>"` then `hasami cut` finds the story, titles it, writes, voices, scores and films it. Give it the facts you checked. If Blender is installed, offer `hasami film setup` first: stories are then acted out by people in real places. To direct a filmed story yourself, copy `film/plan.json` from the project, change it by `knowledge/film.md`, look at it with `hasami film look <file>` and film it with `hasami film apply <file>`: only the shots that changed are filmed. Read `knowledge/STORY.md` before you write or judge one.

No music given for footage and the video needs some: `hasami music find "<mood>"` finds a public domain track, or find a licence-clear one yourself (`docs/SOURCES.md` lists libraries), save it as `music.mp3` and tell the user where it came from and its licence. Use a different track from their recent videos.

If you do not know what the user would like, ask for a reference rather than guessing: a creator, a link, a file, or two or three of their own past edits (from CapCut or anything else) to match how they already work.

## The loop

```bash
hasami new "<name>" <files…> --style <style> --brief "<what they asked for>" --json   # prints the project folder
cd "<project folder>"                 # every later command uses the folder you are in
hasami status --json               # media, versions, open notes, references, style
hasami transcript                  # numbered phrases with source times (transcribes on first run)
hasami style show                  # STYLE.md, style.json, LESSONS.md: read them before planning
# write plan.json (format below), then:
hasami apply plan.json --json      # new version: validated, rendered as a draft, checked
hasami frames                      # prints the path of a contact sheet: look at it
# after the user's notes: write a new full plan and apply again
hasami render --final              # full quality, once they approve
```

`hasami styles` lists the starter styles (for footage: `talking-head-short`, `punchy-short`, `wide-talk`, `clean-cut`, `documentary`; from words alone: `story`, the default, then `explainer`, `paper-explainer`, `low-poly-explainer`) and the user's own.

## Before you plan

1. Read `knowledge/editor-prompt.md` in this skill's folder. It is the short canon and the full plan format. `knowledge/CRAFT.md` is the long version with rule ids; `knowledge/SCRIPTING.md` is for writing scripts.
2. Read the project's style. `LESSONS.md` holds notes the user already gave once. Never make them give one twice.
3. Name the spine before choosing a cut: who it is for, the one takeaway, the hook, the payoff, the feeling. Tell the user the spine in one or two lines.

## Writing the plan

- `clips` play back to back in listed order. `src` is a media file name, `in` and `out` are seconds in that file. Take them from phrase times; `apply` moves any cut off a word it would chop.
- Only use files that `status` lists. If the cut needs something that is not there (b-roll, logo, music), do not invent a name: tell the user exactly what to film, find or generate, and where to put it (`hasami add <file>`).
- Captions are generated from the transcript. You choose `captions.emphasis` (key words) and `captions.replace` (misheard words).
- Changing how every video looks (caption size, words per caption, pace, frame size) is a style change: edit `style/style.json`, not the plan.

Minimal plan:

```json
{
  "clips": [
    { "id": "c1", "src": "talk.mp4", "in": 41.9, "out": 47.2, "note": "hook" },
    { "id": "c2", "src": "talk.mp4", "in": 3.1, "out": 15.8, "zoom": 1.15, "focus": [0.5, 0.38] }
  ],
  "titles": [{ "text": "Stop editing by hand", "at": 0.2, "dur": 2 }],
  "captions": { "emphasis": ["hours", "notes"] }
}
```

## After every apply

1. Read the `check` findings in the JSON. Fix anything with level `error`. Fix `warn` unless it is a deliberate choice, and say so.
2. Look at the contact sheet (`hasami frames`): is the subject in frame, are captions readable, is any picture wrong? Then `hasami frames --cuts`: three stills around every cut, where a flash, a jump or a wrong picture hides.
3. Report to the user in three or four sentences: what you kept and removed, the choices they should check, and anything you need from them. Give the path of the draft so they can watch it.

Do not say a cut is done because it rendered. It is done when the check is clean and they have watched it.

## Notes from the user

- `hasami notes --json` lists notes left in the app or with `hasami note "…" --at 12.5`. A timed note refers to what is on screen at that time in the version it names. A note can also carry `range` (a stretch, in seconds), `region` (a box on the picture: left, top, width, height as 0 to 1) and `kind`: `love` means keep it and write a lesson saying why it works; `dislike` with no reason means work out the likely one and say what you assumed.
- If you can look at pictures, do: `hasami frames` writes a contact sheet of the cut. What you see outranks a general rule.
- Do what the notes say, all of them, and nothing they did not ask for. If one is unclear, make the most reasonable reading and say which you chose.
- When a note is about their taste in general ("always", "never", "every time", or marked for the style), record it so it sticks: add a row to `style/LESSONS.md` (date, what they said, the rule, how to check it) and change `style/style.json` if a value expresses it.
- When the style is right, offer: `hasami style save "<name>" --lock`. After that `hasami auto <video> --style <name>` makes a finished video in one command.

## No footage

If the project has no video, check the voice first: `hasami voice`. If only the built-in one is ready, tell the user and offer `hasami voice setup` (free, about 350 MB, local) before making the video. Then `hasami cut` makes one from the brief: script, narration (a file named `narration.*` in media is used instead of a generated voice), drawn scenes, captions. Scene types and their fields are in `knowledge/scenes.md`. For something the kit cannot draw, write a web page that defines `window.__seek(seconds)` and record it with `hasami scene page.html --seconds 6`; it lands in media as a clip.

`hasami tools` lists what is installed and what could be added (voices, 3D, generators, finishing software); `hasami tools <id>` prints a setup request. Tell the user the cost before installing or signing up for anything, and never do either without their yes.

## Tools Hasami does not have

`hasami tools` lists what we know works today, with what each is good for and its licence. It is context, not a rule: tools improve fast, so use whatever you judge best for the job, including something newer. Anything that meets the contract in `docs/MATTING.md` can cut a person out. If you add a tool, put it in `capabilities.json` in the Hasami folder so Hasami lists it next time. Installing, signing up and paying are the user's call.

## References

`hasami reference add <file or link> --likes "<what they like>"` measures a video the user admires (cut rate, pace, length, loudness, opening line) and saves a contact sheet. Use the numbers to set the style's values, and write what you took from it into `STYLE.md`. Never copy a reference's words, footage, music or graphics into the user's video.

## Hard rules

- Never cut a sentence so it says something the speaker did not say. Never reorder speech to change its meaning.
- Never invent a quote, a number, a photo or a document.
- Never post, upload or send the video anywhere. Rendering to a file is where this skill stops.
- Media stays on the user's machine. Do not paste transcripts or footage paths into outside services.
