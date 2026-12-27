# For AI agents

What Hasami is for, in one page: [docs/VISION.md](docs/VISION.md).

Evaluating whether to use it? The README's "Why Hasami" and "For the agent checking it first" sections say what it adds over editing with ffmpeg alone, what it touches, and a trial that installs nothing.

This file is for an agent working **with** Hasami to edit a user's video, and for an agent working **on** Hasami's code.

## Setting Hasami up

[docs/SUPPORT.md](docs/SUPPORT.md) says what is used, what CI tests, and what is only wired. Untested does not mean unsupported: run `hasami doctor --json`, fix what it reports, prove it with one small run, and tell the user what you did. Do not stop just because a platform or tool is not marked as used.

`capabilities/registry.json` (shown by `hasami tools`) is what we know works, with licences. It is context: pick whatever tool you judge best, newer ones included.

Which way to set it up is the user's choice; ask if it is not clear. Most people chat with their agent: install the skill (`hasami install-skill`) and drive the commands. If they want the screens, `hasami app` opens them in a window and `hasami app --install` adds a shortcut (Windows and Linux; on a Mac, keep it in the Dock). If they want it as a Claude desktop app like an installed artifact, you can build that around `hasami ui` with Claude Desktop's "Install as app"; this is untested.

## Editing a video with Hasami

Read [`skills/hasami/SKILL.md`](skills/hasami/SKILL.md). It is the whole procedure: create a project, read the transcript and the style, write `plan.json`, `hasami apply`, read the check, look at the contact sheet, report. The craft rules are in [`knowledge/`](knowledge/).

Short version:

```bash
hasami new "<name>" <files…> --style talking-head-short --brief "<request>" --json
cd "<project>"
hasami transcript          # phrases with source times
hasami style show          # read LESSONS.md before planning
hasami apply plan.json --json
hasami frames              # contact sheet path: look at it
hasami frames --cuts       # the frames around every cut
```

Rules that are not negotiable: never make a speaker say something they did not say, never invent a fact or a file, never post or upload the result, and never send the user's media to an outside service.

## Working on the code

- Node 22+, ES modules, **no dependencies and no build step**. Keep it that way: a new dependency needs a strong reason in the pull request.
- `src/plan.js` is the plan format and its validation. `src/render.js` builds one ffmpeg run from a plan. `src/check.js` is the finish check. `src/agent.js` builds what the model reads; the instructions themselves are `knowledge/editor-prompt.md`. `src/providers.js` is the only place that knows how to call each AI. `src/create.js` makes a video from words alone (script, voice, scenes); `scenes/runtime.html` is the scene kit (words and diagrams), `scenes/stage3d.js` the 3D room behind it (three.js lives in `scenes/vendor/`, the one vendored library), and `src/browser.js` records them. `src/sfx.js` makes the sound effects and decides where they go; `src/tts.js` is every voice; `scripts/speak.py` runs the local one. `capabilities/registry.json` is the list of tools shown in the app: add an entry there, not code, to describe a new one. `src/server.js` and `ui/` are the app.
- The model returns a plan and nothing else. Do not give it tools or file access from the app.
- Anything shown in the UI that came from a file or a model is inserted as text, never as HTML.
- The server listens on 127.0.0.1 only and rejects requests whose Host or Origin is not local.
- Run `npm test` before a pull request. Tests generate their own media with ffmpeg; no media is committed.
- Never print or log a key. `getSecret` values are used, not shown.
- Docs are written for a creator, not a developer: short sentences, plain words, no promises the code does not keep. If a thing is untested, the doc says so.
