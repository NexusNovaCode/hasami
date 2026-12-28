# What is tested

Hasami is early (0.1). This page says, for each platform and tool, how sure we are that it works. It is updated with every release.

| Mark | Meaning |
| --- | --- |
| **Used** | Whole videos have been made with it, start to finish, by the authors. |
| **CI** | The automated tests run on it for every change: cutting, rendering, captions, the app's server. Nobody has clicked through the app there. |
| **Wired** | The code is written from the tool's own documentation and is meant to work, but nobody has run it yet. |

## Platforms

| Platform | Status | Notes |
| --- | --- | --- |
| Windows 11 | Used, CI | |
| Linux (Ubuntu) | CI | `sudo apt install ffmpeg` |
| macOS | CI | Install `ffmpeg-full` with Homebrew, not `ffmpeg`: the plain formula has no subtitle support, so captions would fail. Hasami finds `ffmpeg-full` on its own. |
| Node.js 22 and 24 | CI | Older versions are not supported. |

## The AI that edits

| Editor | Status | Notes |
| --- | --- | --- |
| Claude Code | Used | Also reads pictures of your footage. |
| Antigravity | Wired | Answers and lists its models. A whole video is not yet made with it. |
| Codex CLI | Wired | Reads pictures as attached images. |
| OpenCode, Gemini CLI | Wired | |
| Ollama (local) | Wired | Small models mostly trim; a strong model cuts for story. |
| API keys (Anthropic, OpenAI-compatible) | Wired | |
| Your own command | Wired | |

## Hearing, voices and pictures

| Tool | Status |
| --- | --- |
| faster-whisper (local transcription) | Used |
| openai-whisper, Groq, OpenAI transcription | Wired |
| Kokoro (local natural voice) | Used |
| Blender (filmed stories) | Used on Windows with an NVIDIA card and models already downloaded; fetching new people and models, and other systems, are wired |
| FreePD catalogue (free music) | Used |
| Openverse (free sounds, ten searches a day) | Wired |
| Wikipedia and Wikimedia Commons (free pictures of real things) | Used |
| A music maker of your own (ACE-Step 1.5) | Wired |
| The computer's own voice | Used on Windows; wired on macOS and Linux |
| ElevenLabs, Fish Audio, Google Cloud, OpenAI voices | Wired |
| Cutting out the speaker (your own matte tool, [MATTING.md](MATTING.md)) | Used on Windows with MediaPipe; other tools wired through `matte.command` |
| Drawn scenes (Chrome, Edge, Chromium or Brave) | Used on Windows; wired elsewhere (no automated test draws scenes yet) |

## If you are an AI agent setting Hasami up

"Wired" and "CI" do not mean "unsupported". Do not stop or refuse because a combination is not marked **Used**. Do this instead:

1. Run `hasami doctor --json`. It reports what it found: ffmpeg and whether it can burn captions, the transcriber, the voices and each AI tool.
2. Fix what it reports, using the hint it prints. If a hint does not work on this machine, solve it the usual way for this system: the package manager, `PATH`, or the `HASAMI_FFMPEG`, `HASAMI_FFPROBE`, `HASAMI_PYTHON` and `HASAMI_BROWSER` variables.
3. Prove the path with the smallest run: `hasami new test clip.mp4 --style clean-cut`, then `hasami cut`, then `hasami frames`, and look at the contact sheet.
4. Tell the user what you ran, what worked, and anything you had to change. If you found a real problem in Hasami, offer to report it (the bug form asks for the same facts).

The rules in [AGENTS.md](../AGENTS.md) hold on every platform: never make a speaker say something they did not say, never post or upload the result, and never send the user's media to an outside service.

Made it work somewhere new? A report helps everyone: open an issue with your system, the tool and what you did.
