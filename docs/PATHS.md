# What you can ask for

The hard part of editing by chat is knowing what to say. This page lists every path through Hasami, with words you can copy. You never need the right term: say what you see and what you want instead.

## 1. Where you can start

| You have | Do this | You can say |
| --- | --- | --- |
| A recording of you talking | New video, drop the file | "A 40-second vertical clip about the pricing story. Calm, no hype." |
| A long video (podcast, talk, stream) | New video, drop the file | "Find the strongest 45 seconds and make one short from it." |
| Several clips | Drop them all | "Open with the drone shot, then the interview. Use the product shots where she describes it." |
| A video you love, nothing else | Add it as a reference | "I want my videos to feel like this: the pace and the captions." |
| Only an idea | Describe it and press "Make it from my words" | "Explain how AI works for beginners, 40 seconds." The editor writes the script, records a voice and draws the scenes: titles, diagrams, charts, simple 3D. Add your own narration (name it `narration.m4a`), pictures or logo and it uses them. |
| An idea that needs real footage | Describe it | "A 30-second ad for a detailing shop. I have no footage yet." The editor makes what it can and lists exactly what to film, find or generate. |
| A creator whose videos you like | Type their name, or paste a link, as the reference | "The pace and the captions." It measures one of their videos; nothing of it is copied. Needs yt-dlp (see Tools). |
| A finished style | `hasami auto video.mp4 --style my-style` | Nothing. It makes the video. |

Nothing is required. With no reference you start from a starter style. With no AI connected you still get a clean baseline cut (pauses and filler sounds out, captions on).

## 2. Notes you can leave on a cut

Pause where something is off, type the note or tap the microphone and say it, press Enter. The icons under the box say what the note is about:

| Icon | What it does |
| --- | --- |
| Clock | On: the note is about this moment. Off: the whole video. |
| Brackets | A stretch of time. Click at the start, play or scrub, click at the end. Or drag on the Notes line under the video. |
| Corners | A part of the picture. Draw a box over the thing you mean. An AI that can see gets that frame with your box on it. |
| Loop | A rule for every future video, saved in your style. |
| Thumb down | "I do not like this", in one tap. Add words if you want; without them the editor works out the likely reason and tells you what it assumed. |
| Heart | "I love this." It is kept, and becomes a lesson so future videos do more of it. |

When you are done, press **Send notes** (or Ctrl+Enter). You see how long the next version should take; you can leave the page or start another video, and you are notified when it is ready.

### The cut

- "Cut this part." "Cut from here until I say 'anyway'."
- "I repeat myself here. Keep the second take."
- "Bring back the line about the first customer."
- "This is too long. Get it under 30 seconds and keep the ending."
- "Start with the line at 0:42. That is the hook."
- "The ending is weak. End on the question instead."
- "Too choppy. Leave more room between sentences." / "Tighter. Remove every pause."
- "Don't cut my laugh. Keep the personality."

### The picture

- "Punch in here." "Slow push in on this whole sentence."
- "Show the screenshot while I describe the dashboard."
- "Cover this cut with b-roll, it jumps."
- "I'm off-centre. Keep my face in the middle." (the editor moves the focus point)
- "Make it vertical." / "Make a wide version for YouTube too."
- "Don't crop it. Show the whole frame with a blurred background."
- "Put the logo in the corner for the whole video."

### Words on screen

- "Captions bigger." "Two words at a time." "All caps." "No captions."
- "Highlight the numbers in yellow."
- "It heard 'Clawed', the word is 'Claude'." (fixes the caption everywhere)
- "Add a title in the first two seconds: 'Stop editing by hand'."
- "Move the captions up, they sit on the app's buttons."

### Sound

- "Music is too loud." "No music under the first line." "Add music.mp3 quietly."
- "My voice is quiet in the second half."
- "Put the whoosh on the title."

### Feeling and pace

- "It feels flat. More energy in the first ten seconds."
- "Slow down when I explain the mechanism. Speed up the list."
- "It should feel like a friend explaining, not an ad."

## 3. Teaching it your taste

| You want | Do this |
| --- | --- |
| A note to apply to every future video | Tap the loop icon before adding the note, or just say "always" or "never" in the note. |
| Your colours and logo | "Your style" tab, Brand: pick the accent colour (it then replaces each video's own colours) and a logo, which is drawn in the scenes and graphics. To have the logo on top of your footage the whole time, tell the editor ("logo top-right all video"). Fonts and anything else: tell the editor. |
| To see what it has learned | The "Your style" tab lists every lesson. They are plain text in `style/LESSONS.md`; edit or delete any. |
| A style from a video you love | Add the video as a reference and press "Rewrite the style from my references". It measures cut rate, pace, length and loudness, and writes your `STYLE.md` from them. |
| Several styles (shorts, long form, ads) | Save each under its own name. Pick one when you start a video. |
| To share a style | A style is a folder: `STYLE.md`, `style.json`, `LESSONS.md`. Zip it, commit it, send it. |
| To stop reviewing every video | Lock the style. See section 5. |

What a reference gives the editor: numbers (cuts a minute, average shot length, words a minute, silence, loudness, frame shape, the opening line) and what you said you like. It does not copy the reference's words, footage, music or graphics.

## 4. Ways to run it

| Way | For whom | How |
| --- | --- | --- |
| The app | You want to watch and leave notes | `hasami` |
| The command line | You like a terminal, or you script things | `hasami help` |
| A skill inside your coding agent | You already live in Claude Code, Codex, Gemini CLI, OpenCode or Antigravity | `hasami install-skill`, then say "use hasami to edit talk.mp4" |
| Fully automatic | The style is locked | `hasami auto talk.mp4 --style my-style --out out.mp4` |

And who does the thinking:

| Brain | Cost | Notes |
| --- | --- | --- |
| Claude Code, Codex CLI, Gemini CLI, OpenCode | Your existing subscription | Detected automatically if installed and signed in. |
| Antigravity | Your existing login | Experimental. |
| Ollama | Free, private, on your computer | Needs a capable model; small models make weaker cuts. |
| API key (Anthropic, OpenAI or compatible, OpenRouter) | Pay per use | For servers and automation. |
| None | Free | Baseline cut only. |

Details: [PROVIDERS.md](PROVIDERS.md).

## 5. When the style is right: automate

Once a style is locked, the loop becomes one command. Hasami does not post for you or run a schedule; it gives you the pieces and tells you how to connect them. See [AUTOMATE.md](AUTOMATE.md).

## 6. When you need footage or graphics you do not have

The editor asks instead of inventing. Its "Needs you" box says exactly what is missing.

Open **Tools** (the wrench in the top bar, or `hasami tools`). It lists what the engine runs on and everything you can add: better voices, three.js, HyperFrames, Remotion, Blender, Higgsfield and other generators, stock footage, and finishing in DaVinci Resolve or Premiere. Each one shows whether it is in use, installed or not set up. You do not set anything up yourself: press copy and paste the request into your AI. It checks what you have, finds the official guide, tells you the cost, and adds the result to your project. Your AI can also add tools that are not on the list.

How each source fits a shot is in [SOURCES.md](SOURCES.md).

## 7. Things worth knowing to ask

- "What did you cut and why?" The editor answers from its plan.
- "Give me three different hooks from this footage." Then pick one.
- "Make a 15, a 30 and a 60 second version."
- "What is the weakest ten seconds?"
- "Check this against the craft rules." Or open the Check tab: it measures the opening, cuts inside words, dead air, caption speed and loudness on every version.
- "What would you need from me to make this better?" A shot list comes back.
- "Rewrite the script so it opens with the number." For a video made from words, a new script means a new voice take and new scenes.
- "Use a British male voice." / "Slow the voice down a little." / "Hold a beat before the last line." The voice is part of the style.
- "Show the chip, and label the part that gets hot." Built-in objects: a chip, a phone, a server, a stack of cubes, a coin, an orb.
- "Hand this to Resolve." `hasami export --edl` writes the cut as a timeline for Resolve or Premiere.
- "Write the script first." See [SCRIPTING.md](../knowledge/SCRIPTING.md): how to get a script that sounds like a person.

## 8. What it does not do (yet)

- Whether the editor can see depends on your AI. Hasami hands over frames of your footage, the cut, and the frame each note is about. A model that cannot look at pictures works from the transcript, file names and measurements, so tell it what a picture shows and where you are in the frame.
- It does not track a moving subject. You or the editor set one focus point per clip.
- By itself it draws scenes, makes a simple music score and sound effects, and speaks with your computer's voice (or a free natural voice after `hasami voice setup`). Generated footage, real music and other voices come from tools you connect (see Tools).
- It does not post to platforms.
- It does not do colour grading or multi-camera sync. Cutting the speaker out needs a masking tool you choose (docs/MATTING.md).
- Motion graphics are captions, titles, pictures, punch-ins and the scene kit (see [scenes.md](../knowledge/scenes.md)). For anything more designed, your AI writes a page and `hasami scene` records it, or you render a clip elsewhere and add it.

The plan format is open (`versions/v001/edit.json`), so any of these can be added by a tool that writes a clip into `media/`.
