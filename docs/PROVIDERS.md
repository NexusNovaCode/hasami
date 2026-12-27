# Connecting your AI

Hasami has no model of its own and no account. It uses the AI you already have. `hasami connect` lists what it found on your machine; the app shows the same list when you click the chip in the top bar.

## What it looks for

| Provider | How it is detected | How Hasami calls it | What you pay |
| --- | --- | --- | --- |
| Claude Code | `claude` on your PATH | `claude -p` with tools switched off, prompt on standard input | Your Claude subscription or API login |
| Codex CLI | `codex` on your PATH | `codex exec` in read-only mode | Your ChatGPT subscription or API login |
| Gemini CLI | `gemini` on your PATH | `gemini -p` in plan (read-only) mode | Your Google account or API key |
| OpenCode | `opencode` on your PATH | `opencode run` | Whatever OpenCode is signed in to |
| Antigravity | `agy` on your PATH | `agy -p` in plan mode | Your Antigravity login. Marked experimental. |
| Your own command | You type it: `hasami connect custom --command "..."`, or the last row in the app | The prompt arrives on standard input (write `{file}` in the command to get a file path instead); the reply is read from standard output | Whatever that tool costs |
| Ollama | A model answering at `localhost:11434` | Its local HTTP API | Nothing. Runs on your computer. |
| Anthropic API | `ANTHROPIC_API_KEY` | Messages API | Per use |
| OpenAI API or compatible | `OPENAI_API_KEY`, optional `OPENAI_BASE_URL` | Chat Completions | Per use |
| OpenRouter | `OPENROUTER_API_KEY` | Chat Completions | Per use |

A command-line tool that is installed but signed out shows as "installed"; press it and Hasami runs a one-word test to confirm it answers. If the test fails, open that tool once in a terminal and sign in.

What the authors have run so far (December 2026, on Windows):

| Provider | Tested |
| --- | --- |
| Claude Code | The whole loop: first cut, notes, revisions, lessons. |
| OpenCode, Antigravity | They connect and answer. Not yet run through a whole edit. |
| Codex CLI, Gemini CLI | Wired from each tool's documented non-interactive mode. On the test machine both stopped at their own account settings before answering, so they are unproven. |
| Your own command | Run with a small test command that returns a plan. Not yet with a real third-party tool. |
| Ollama, API keys | Wired, not run. |

If one misbehaves, `HASAMI_DEBUG=1` prints the error, and a bug report with that output is very welcome.

## Models that can see

With every request Hasami offers pictures: a sheet of frames from each video, a sheet of the current cut, and the frame each note is about, with the marked area boxed in red. Claude Code gets them through its file reader (the only tool it is given, and only for those pictures), Codex CLI and OpenCode as attached images, and Antigravity as files in its working folder. The instructions tell the model that the craft rules are a floor: when it can look, it should trust what it sees over a general rule and say so. API keys, Ollama and your own command currently get the text only.

## How the AI is used

The model never touches your files. Hasami sends it text (your request, the transcript, the style, your notes, the current plan) and gets back one JSON plan. The command-line tools are started in an empty temporary folder with their tools off or read-only. Rendering, checking and file handling are plain code on your machine.

What leaves your computer: that text and those still frames, to the provider you chose. Your video and audio files never do, unless you turn on a cloud transcriber (below). When a video needs music or a real sound, Hasami also asks two public libraries for it, with a track's name or two or three plain words like "door handle" ([SOUNDS.md](SOUNDS.md)); `"music": { "find": false }` and `"sound": { "find": false }` in `config.json` turn that off. With Ollama nothing leaves at all.

## Choosing a model

Each provider uses its own default. To pin one:

```bash
hasami connect claude --model <model id>
hasami connect openai --model <model id>
```

Or set `HASAMI_MODEL` for one run. Editing for story is a judgement task: the strongest model you have makes visibly better cuts than a small one. The default model ids for API keys are in `src/providers.js`; change them there or with `--model` if your account uses different names.

## Keys

Keys are read from the environment first. `hasami connect anthropic` (or the app) can also save one to `secrets.json` in your Hasami folder. It is never printed, logged or sent anywhere except to that provider. That file is plain text, not encrypted: on macOS and Linux only your user can read it, and on Windows it sits in your own profile folder. Anything running as you can read it, so if that worries you, set the key as an environment variable instead and Hasami saves nothing.

## Hearing your footage (transcription)

| Option | Setup | Notes |
| --- | --- | --- |
| faster-whisper, local | `pip install faster-whisper` | Free and private. The first run downloads a speech model (about 500 MB for the default `small`). Set `HASAMI_WHISPER_MODEL=base` for a faster, rougher one, or `medium` / `large-v3` for accuracy. |
| openai-whisper, local | `pip install openai-whisper` | Used if faster-whisper is not installed. Not tested by the authors. |
| Groq | `GROQ_API_KEY` and `HASAMI_TRANSCRIBER=groq` | Cloud. Your audio is uploaded to Groq. Not tested by the authors. |
| OpenAI | `OPENAI_API_KEY` and `HASAMI_TRANSCRIBER=openai` | Cloud. Your audio is uploaded to OpenAI. Not tested by the authors. |
| None | – | The cut is made by time only: no captions, no word-aware cuts. |

A cloud transcriber is used only when you name it in `HASAMI_TRANSCRIBER`, because it uploads your audio; a key alone never turns it on.

Set `HASAMI_LANGUAGE=es` (or any language code) to skip language detection. Set `HASAMI_PYTHON` to point at a specific Python.

## Settings

| Variable | Meaning |
| --- | --- |
| `HASAMI_HOME` | Where projects, your styles and settings live. Default: `~/Hasami`. |
| `HASAMI_PORT` | Port for the app. Default 4747. |
| `HASAMI_FFMPEG`, `HASAMI_FFPROBE` | Paths, if they are not on your PATH. |
| `HASAMI_MODEL` | Model id for this run. |
| `OLLAMA_HOST` | Where Ollama listens, if not the default. |

## The voice for videos made from words

`hasami voice` lists the choices; the Voice button on the app's home page shows the same list.

| Voice | Cost | How to get it | Tested by the authors |
| --- | --- | --- | --- |
| Your own recording | Free | Add a file named `narration.m4a` (or .wav, .mp3) to the project. It is used instead of any generated voice. | Yes |
| Kokoro, on this computer | Free. Open model (Apache 2.0). About 350 MB once. | `hasami voice setup`, or Install in the app. Needs Python 3.10 to 3.13. It goes into its own folder inside your Hasami folder; the model files are checked against known checksums. Nothing is sent anywhere. | Yes, on Windows |
| Qwen, on this computer | Free. Open model (Apache 2.0). About 9 GB once. | For an NVIDIA graphics card. Steps below. More lively than Kokoro, and slower. The first use downloads the models from Hugging Face; your words are not sent anywhere. | Yes, on Windows with an RTX 3090 |
| ElevenLabs | Paid, small free allowance | `hasami voice use elevenlabs --key` | No |
| Fish Audio | Free developer tier with limits, then paid. A key is needed either way. | `hasami voice use fish --key` | No |
| Google Cloud voices | Paid per character after a free monthly allowance | `hasami voice use google --key` | No |
| OpenAI voice | Paid per use | `hasami voice use openai --key` | No |
| The computer's built-in voice | Free | Nothing. Plain; the last resort. | Yes, on Windows |

With a voice service, the script text is sent to that service and nothing else. Keys are stored in `secrets.json` in your Hasami folder and never shown again.

Kokoro voices: `hasami voice use local --name am_michael` (also `af_heart`, `af_bella`, `am_fenrir`, `bf_emma`, `bm_george`, and Spanish `ef_dora`, `em_alex`; the first letter is the language). A style can set its own: `"voice": { "name": "bm_george", "speed": 1.05 }` in `style.json`.

### The Qwen voice

You describe the narrator in words and Qwen makes that voice. It is kept as a short recording in your Hasami folder (`voice/described`), so every video has the same narrator.

1. Make a Python 3.12 environment, and install [PyTorch](https://pytorch.org/get-started/locally/) for your graphics card in it, then `pip install qwen-tts soundfile`.
2. `hasami voice use qwen --python <that environment's python> --describe "A calm man in his forties, low and warm, talking to one friend"`
3. `hasami voice say "Hello"` to hear it.

To change the narrator, run step 2 with other words. On an RTX 3090, two sentences took about a minute the first time, with the models already downloaded.

Every generated voice gets a light finish (rumble out, a little presence, gentle levelling), and a script can hold a silence with `[pause 0.6]`.

## Speaking your notes

The microphone button uses your browser's own speech recognition. In Chrome and Edge that means the browser sends the audio of your spoken note to its maker (Google or Microsoft) to turn it into text; Hasami itself sends nothing. Your footage is never part of this. If you would rather nothing spoken leaves the computer, type the note, or use your system's dictation (Windows: Win+H, macOS: press the dictation key) in the note box. The button is hidden in browsers that have no speech recognition.
