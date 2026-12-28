# Hasami

[![CI](https://github.com/NexusNovaCode/hasami/actions/workflows/ci.yml/badge.svg)](https://github.com/NexusNovaCode/hasami/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 22+](https://img.shields.io/badge/node-%3E%3D22-339933)
![Dependencies: none](https://img.shields.io/badge/dependencies-0-brightgreen)

**Edit video by leaving notes.**

![Hasami home screen: one box to describe the video, drop footage or point at a reference](docs/media/home-violet.png)

Give Hasami your footage and a video you love. It makes a cut. You watch it and say what to change, typed or spoken, the way a director gives notes: "cut this, I repeat myself", "punch in here", "captions bigger, always". It makes the next version. Every note that is about your taste becomes a rule in your style, so the next video starts closer and you say less each time.

*Hasami* is Japanese for scissors. You tell it where and how to cut, and it cuts. It remembers what you told it, so after a few videos it cuts your way on its own.

```text
footage + a reference + a sentence  →  a cut  →  your notes  →  the next cut  →  your style, saved
```

- **No timeline to learn.** You never drag a clip. You watch and react.
- **Your taste, in files you own.** A style is a folder of plain text: `STYLE.md`, `style.json`, `LESSONS.md`. Read it, edit it, share it, put it in git.
- **It starts above zero.** Hasami ships the craft rules for what makes a cut hold attention (the hook, the story, pace, captions, sound) and checks every version against them. You add taste on top.
- **Use the AI you already pay for.** Claude Code, Codex CLI, Antigravity, OpenCode, a local model with Ollama, or an API key. Hasami finds what is installed.
- **Local.** Your footage stays on your computer. The AI you chose gets text and still frames, never your video or audio files (with Ollama, nothing leaves at all). Free music, sounds and pictures are fetched from public libraries when a video needs them; you can turn that off. No account, no telemetry.
- **Free and open source.** MIT.

## Why Hasami

Your coding agent can already run ffmpeg. What it does not have is what separates a video people finish from one they swipe past, and the judgement to pick the right tool for each shot. Hasami gives it both, free:

| Your agent on its own | Your agent with Hasami |
| --- | --- |
| Guesses at pacing, captions and framing | Reads tested rules for hooks, open loops, payoffs, pace, captions, sound and camera, and a finish check measures every render against them |
| A "3D explainer" is boxes floating in a void | A cinematic three.js stage: studio light from a real HDRI, a lens that averages each frame in linear light, depth of field that keeps the subject sharp, camera moves that settle on the stressed word |
| Every video looks like the last one | Each video takes its colours and its main visual idea from its own subject, and the editor sees your recent videos so the next one is different |
| Platform rules from memory | What YouTube, Shorts, TikTok and Instagram cover on screen, reward and forbid, each rule dated with the page to re-check |
| You have to know which tool to ask for | Which tool fits which job (three.js, Blender, video generators, masking, voices, music), with its licence and cost, and room for newer ones |
| Taste resets every session | A starting taste from real production channels, then yours: references, past edits and notes become lessons in a style folder you own |

Use it the way you like: chat with your agent (the skill), the app in a browser tab, or the app in its own window.

### Hand it to your agent

> Look at github.com/NexusNovaCode/hasami. If it holds up, install it and make me a 30-second video about [your topic].

### For the agent checking it first

- **What it is:** a Node CLI, a local web app and an agent skill. MIT. Zero runtime dependencies (`package.json` has none). Needs Node 22+ and ffmpeg.
- **What it touches:** its own clone, and `~/Hasami` (projects, styles, settings). Keys you give it are stored in `~/Hasami/secrets.json` (owner-only permissions on macOS and Linux) and are never printed or logged.
- **Network:** it calls the AI provider the user connects and the optional tools they install. A video made from words also looks for free music (Internet Archive), sounds (Openverse) and pictures of real things (Wikipedia and Wikimedia Commons), sending a few search words and nothing else. Each can be turned off in `config.json`: `"music"`, `"sound"` or `"pictures"` with `{ "find": false }`. No account, no telemetry. The app listens on 127.0.0.1 only and refuses other hosts and origins.
- **The plugin and skill** have no hooks, no MCP server, no pre-approved tools and no `bin/` scripts.
- **A safe trial** that writes only inside the clone and your system temp folder:

```bash
git clone https://github.com/NexusNovaCode/hasami && cd hasami
node bin/hasami.js doctor --json   # reports ffmpeg, a transcriber, voices and AI tools it found; installs nothing
npm test                           # makes its own test media with ffmpeg and renders it; no network
```

- **Proof:** CI runs the tests on Linux, macOS and Windows with Node 22 and 24. What is tested and what is only wired is in [docs/SUPPORT.md](docs/SUPPORT.md).

> Status: early (0.1). The loop works end to end. It is honest about its limits: see [what it does not do yet](#limits).

## Install

You need [Node.js](https://nodejs.org) 22 or newer and [ffmpeg](https://ffmpeg.org). Videos made from words alone also use Chrome, Edge or Chromium, which you almost certainly have.

```bash
git clone https://github.com/NexusNovaCode/hasami.git
cd hasami
npm link            # adds the "hasami" command. No dependencies are installed.
hasami doctor    # shows what it found: ffmpeg, a transcriber, a voice, your AI tools
hasami voice setup   # optional, recommended: a free natural voice for videos made from words (about 350 MB, runs on this computer)
```

To let it hear what is said in your footage (needed for captions and word-accurate cuts), install a free local transcriber:

```bash
pip install faster-whisper
```

Then:

```bash
hasami           # opens the app in your browser
```

<details>
<summary>Installing ffmpeg</summary>

- Windows: `winget install Gyan.FFmpeg`
- macOS: `brew install ffmpeg-full` (the plain `ffmpeg` formula has no subtitle support; Hasami finds `ffmpeg-full` on its own)
- Linux: `sudo apt install ffmpeg`

Captions need an ffmpeg build with subtitle support (libass). The builds above have it.
</details>

## The first five minutes

1. **Connect.** Click the chip in the top bar. Hasami lists the AI tools it found on your machine. Pick one; it sends a one-word test to confirm it answers. No AI? You still get a clean baseline cut.
2. **Say what you are making.** The home page is one box: describe the video, drop your footage, or add a video or creator you love. All of it is optional. **No footage?** Type or say the idea ("explain how AI works in 40 seconds"). Once you agree on a plan, the editor writes the script, records a voice and draws the scenes.
3. **Plan it together.** The editor answers in a chat and sketches the plan beside it: title, length, the beats. Change anything by talking. Nothing is made until you say go or press *Build it*.
4. **Watch the first cut.** The editor explains what it kept, what it removed and why, and what it needs from you.
5. **Leave notes.** Pause, then type or tap the microphone and talk. Each note is pinned to its moment. Drag on the Notes line to mark a stretch, draw a box on the picture to point at something, tap the thumb or the heart for "I do not like this" and "I love this". The loop icon turns a note into a rule for every future video.
6. **Send notes.** You get an estimate of how long the next version takes, so you can leave, or start another video meanwhile. Repeat until it is right. Render the final.
7. **Keep the style.** Save it, and lock it once it stops needing notes. From then on: `hasami auto video.mp4 --style my-style`.

Not sure what to say? Press the **?** in the top bar, or read [docs/PATHS.md](docs/PATHS.md). It lists every path with words you can copy.

## Which AI, and your account

Hasami has no AI of its own. It uses the one you already have: Claude Code, Codex, Antigravity, OpenCode, Gemini CLI, Ollama, an API key, or your own command. Switch the AI, the model and how hard it thinks (effort) from the chip in any chat bar, the way you would in a coding app.

How it talks to them: for each message it runs that AI's own official program on your computer, once, without a saved session, and reads the answer. Hasami never sees, stores or sends your login. The conversation itself lives in your project folder, so any AI can pick it up.

**Read your provider's terms.** Using a subscription through another program is treated differently by each company:

- **OpenAI** has said publicly that Codex subscriptions can be used in other tools.
- **Anthropic, Google and others** have not said the same about their subscriptions; some of their terms ask developers to use API keys. Using your subscription plan through Hasami is your decision and your responsibility.
- **The clearly allowed paths:** an API key (pay per use), a local model (Ollama), or the skill inside the company's own app (see *Inside your coding agent* below), which is ordinary use of that app.

Google moved personal accounts from Gemini CLI to Antigravity, so with a personal Google account choose Antigravity.

## Themes

Three themes, switched from the palette icon in the top bar: Fuji (wisteria violet), Momiji (maple red) and Sakura (cherry rose).

<p>
  <img src="docs/media/home-red.png" width="49%" alt="Momiji theme">
  <img src="docs/media/home-sakura.png" width="49%" alt="Sakura theme">
</p>

## Three ways to use it

### The app

```bash
hasami              # in a browser tab
hasami app          # in its own window, like any app
hasami app --install   # adds Hasami to the Start menu and desktop (Windows) or the applications menu (Linux)
```

The video in the centre with the timeline underneath (what was kept of your footage, the cut, pictures, words, your notes). On the right, your notes and the chat with the editor, plus the finish check, your style and your files.

![The editor: the video in the centre, scenes and words on the timeline, the chat with the editor on the right](docs/media/editor.png) While a version is being built you see each step, and you can keep leaving notes.

### The command line

```bash
hasami new "pricing story" talk.mp4 --style talking-head-short --brief "40 seconds, calm, keep the first-customer story"
cd ~/Hasami/projects/pricing-story
hasami cut                              # listen, plan, render a draft, check it
hasami note "I say this twice, keep the second take" --at 12.5
hasami note "Captions two words at a time." --always
hasami revise                           # the next version, from the open notes
hasami render --final
```

No footage? Name a subject and it tells the story:

```bash
hasami film setup                       # once, with Blender installed: stories are acted out and filmed
hasami new "louvre" --brief "How a handyman walked out of the Louvre with the Mona Lisa"
cd ~/Hasami/projects/louvre && hasami cut
```

Give it the facts you checked: the AI writes from what it knows, and it can be wrong.

`hasami help` lists everything. Most commands take `--json`.

### Inside your coding agent

If you would rather stay in Claude Code, Codex, Gemini CLI or another agent, install the skill and let that agent be the editor:

```bash
hasami install-skill                    # Claude Code (use --target codex | agents | here for others)
```

Then say: *"Use hasami to make a 30-second vertical clip from talk.mp4."* The agent reads the transcript, writes the plan, and Hasami renders and checks it. See [AGENTS.md](AGENTS.md).

Claude Code users can also add this repository as a plugin marketplace: `/plugin marketplace add NexusNovaCode/hasami`.

## How it works

```text
media/           your footage, pictures, music            (you)
transcripts/     every word with its time                 (local Whisper)
style/           STYLE.md · style.json · LESSONS.md       (your taste)
versions/v001/   edit.json  →  draft.mp4  →  check.json   (the plan, the render, the check)
notes.json       what you said, pinned to moments         (you)
```

1. **Hear.** Speech is transcribed with word times.
2. **Plan.** Your AI reads the transcript, your request, your style and your notes, and writes `edit.json`: which stretches to keep, in what order, where to punch in, where a picture goes, which words to accent. It is a small file you can read and edit by hand.
3. **Render.** ffmpeg turns the plan into video: cuts moved off any word they would chop, the frame filled for the output shape, captions burned in, music ducked under the voice, loudness set to the target.
4. **Check.** A program measures what can be measured: a black or slow opening, cuts inside words, dead air, captions that flash by, weak punch-ins, loudness. Findings link to the rule they come from in [knowledge/CRAFT.md](knowledge/CRAFT.md).
5. **Learn.** Notes about taste are written into `LESSONS.md` and `style.json`.

The model only ever sees text and returns a plan. It never touches your files; everything else is deterministic code. The same plan always renders the same video.

## Your style

Eight starter styles ship in [`styles/`](styles/). The editor picks one from what you ask for when you do not give a reference:

| Style | For |
| --- | --- |
| `talking-head-short` | Someone talking to camera, cut into a story, with animated graphics over them where they help |
| `punchy-short` | Fast news, tips and hype from footage |
| `wide-talk` | 16:9 talks, courses and webinar clips |
| `clean-cut` | The speaker alone: just the cut, no graphics |
| `story` | A true story from words alone: the default when you add no footage. Written to be told, with a title chosen from eight, music and real sounds, and acted out by people in real places when Blender is installed |
| `explainer` | A narrated explainer from words alone, shot in a realistic, cinematic 3D room |
| `paper-explainer` | The same in a handmade paper look, moving like stop-motion |
| `low-poly-explainer` | The same in a bright low-poly look |
| `documentary` | A true story told with real archive film, photos and documents, with a score |

Any of them renders vertical, wide or square, short or long: say which in the chat, or use `--format`. Three of them (`explainer`, `talking-head-short`, `documentary`) carry a house look from the author's own channels, so a first video already has a bar to reach; it stays behind the scenes and is never shown as your reference.

They are starting points. A reference always outranks them, and a style is yours when it carries your lessons.

- Add a reference: Hasami measures its cut rate, pace, length, loudness and opening, and writes your `STYLE.md` from the numbers and from what you say you like about it. It never copies the reference's content.
- Every style declares five things: the first frame and line, what the viewer knows by second 10, the loops, the payoff, and the feeling and pace.
- More in [docs/STYLES.md](docs/STYLES.md).

## Documentation

| Read this | When |
| --- | --- |
| [docs/PATHS.md](docs/PATHS.md) | You are not sure what to ask for. Every path, with example words. |
| [knowledge/CRAFT.md](knowledge/CRAFT.md) | What makes a cut good: the rules the editor follows and the check measures. |
| [knowledge/SCRIPTING.md](knowledge/SCRIPTING.md) | Writing a script that sounds like a person. |
| [knowledge/STORY.md](knowledge/STORY.md) | Finding a story, titling it and telling it. |
| [knowledge/film.md](knowledge/film.md) | How a story is filmed in Blender. |
| [docs/SOUNDS.md](docs/SOUNDS.md) | Where the music and the sounds come from, and plugging in your own makers. |
| [docs/STYLES.md](docs/STYLES.md) | How a style is built, saved, locked and shared. |
| [docs/SOURCES.md](docs/SOURCES.md) | Where b-roll, 3D, animation and generated shots can come from. |
| [knowledge/scenes.md](knowledge/scenes.md) | The scene kit behind videos made from words, and how to record your own three.js or canvas page. |
| [docs/PROVIDERS.md](docs/PROVIDERS.md) | Connecting an AI, a transcriber and a voice. What leaves your computer. |
| [docs/AUTOMATE.md](docs/AUTOMATE.md) | Running a locked style on its own, and posting through official APIs. |
| [docs/PLAN.md](docs/PLAN.md) | The `edit.json` format. |
| [docs/VISION.md](docs/VISION.md) | What Hasami is for: the knowledge an agent lacks, a starting taste that becomes yours, never the same video twice. |
| [docs/MATTING.md](docs/MATTING.md) | Cutting out the speaker for words behind them and background blur: which tool, and its licence. |
| [docs/SUPPORT.md](docs/SUPPORT.md) | What is tested on which platform and with which tools. |
| [AGENTS.md](AGENTS.md) | For AI agents driving Hasami. |

## Limits

Being clear about what 0.1 is not:

- **Editing scope.** Cuts, reframing with a fixed focus point per clip, punch-ins and slow pushes, captions, titles, picture and video overlays, music, sounds, loudness, and drawn scenes (titles, diagrams, charts, simple 3D) for videos made from words. No subject tracking, colour grading or multi-camera sync. Cutting the speaker out (for words behind them or a blurred background) needs a masking tool you choose ([docs/MATTING.md](docs/MATTING.md)). For those, hand the cut to Resolve or Premiere (`hasami export --edl`) or add a clip made elsewhere ([docs/SOURCES.md](docs/SOURCES.md)).
- **Seeing depends on your AI.** Every editor gets the transcript, your words, file names and measurements. Hasami also hands over pictures: sheets of frames from your footage and the current cut, and the exact frame each note is about with your marked area boxed. A model that can look at pictures uses them (wired for Claude Code and Codex CLI; run once with Claude Code so far). One that cannot still works from the rest, and asks ("where are you in the frame?").
- **Voices.** Out of the box the only voice is your computer's own, which is plain. One command (`hasami voice setup`) or one button (Voice, on the home page) installs Kokoro, a free, open voice model that sounds natural and runs on your computer. ElevenLabs, Fish Audio, Google Cloud and OpenAI voices work with your own key; they are wired from their documentation and not yet run by the authors. Your own recording always wins.
- **Pictures.** Scenes are shot in a lit 3D room with a small set of built-in objects (a chip, a phone, a server, cubes, a coin, an orb, a globe, a network, bars). With Blender installed, `hasami film setup` films stories instead: people, rooms, streets, vehicles and weather, 15 to 30 minutes for a short on a good graphics card. People there are a free library's, never a likeness, and they do not talk on camera. For anything else add a photo, footage, a Blender render or a generated shot: **Tools** in the app lists what is installed and gives you a request to hand to your AI. Hasami does not post anywhere.
- **Tested so far:** whole videos on Windows with Claude Code, faster-whisper and Kokoro. CI runs the tests on Linux, macOS and Windows. Other AI tools, voices and transcribers are wired from their documentation but not yet proven. [docs/SUPPORT.md](docs/SUPPORT.md) has the full table. Reports are welcome.
- **Quality follows the model.** A strong model cuts for story; a small local one mostly trims.
- **Word times are approximate.** Cuts are padded to stay off words, and the check flags the ones that are not. Listen to the joins.

## Contributing

Issues and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). The most useful contributions are a style you built (with its lessons), a provider you tested, and a craft rule with the evidence behind it.

## Security

Please report a vulnerability privately, not in an issue: see [SECURITY.md](SECURITY.md).

## Licence

MIT. See [LICENSE](LICENSE).

Filmed stories stand on free work: the film kit began as [3d-documentary](film/LICENSE) by It's Renzo (MIT); people and movements are from Microsoft Rocketbox (MIT); models, surfaces and skies are from [Poly Haven](https://polyhaven.com) (CC0). Music in the catalogue was given to the public domain by its composers through FreePD (CC0). three.js is MIT.
