# Cutting out the speaker (mattes)

Words behind the speaker, pictures behind them and a blurred background all need a **matte**: a grey video, the same size and length as the footage, white where the speaker is and black elsewhere.

**Hasami ships no matting model.** You (or your agent) install the tool you choose, and tell Hasami how to run it. Each tool below says its licence. Read it before you use a tool on paid or client work: that choice is yours.

## Which tool

| Tool | Licence | Free for commercial work? | Good at | Cost |
| --- | --- | --- | --- | --- |
| [MediaPipe](https://ai.google.dev/edge/mediapipe) image segmenter | Apache-2.0 | Yes | Fast on any CPU. Soft edges, fine for words behind someone. | A few seconds per minute of video |
| [SAM 2](https://github.com/facebookresearch/sam2) (Meta) | Apache-2.0 | Yes | Clean edges, follows the person through a shot | A recent GPU helps; PyTorch, a large model |
| [BiRefNet](https://github.com/ZhengPeng7/BiRefNet), alone or through [rembg](https://github.com/danielgatis/rembg) | MIT | Yes | Sharp edges on single frames | Slower; frames can flicker on video |
| [Robust Video Matting](https://github.com/PeterL1n/RobustVideoMatting) | GPL-3.0 | Use is allowed; shipping it inside a product has GPL duties | Hair and motion, made for video | GPU helps |
| DaVinci Resolve Studio Magic Mask | Paid software | Yes, with a licence | The hardest footage: hats, curls, dim rooms | A few clicks in Resolve per clip |
| [MatAnyone](https://github.com/pq-yang/MatAnyone) | S-Lab 1.0 | **No: non-commercial only** | The best edges on hair and fabric | GPU, PyTorch |

Check a tool's licence at its source before you rely on it: licences change, and model weights can have their own.

What the authors saw on their own footage (one machine, a handful of clips): MediaPipe is the quickest to set up and good enough for big words behind a person; SAM 2 gives clean edges on plain backgrounds; MatAnyone and Resolve's Magic Mask did best on hats, curls and dark clothing in a dim room.

## Telling Hasami how to run it

Set `matte.command` in your Hasami `config.json` (in your Hasami folder). Hasami fills in:

| Placeholder | Becomes |
| --- | --- |
| `{in}` | The video to cut out |
| `{out}` | Where to write the matte (an `.mp4`) |
| `{ffmpeg}`, `{ffprobe}` | The ffmpeg Hasami uses |
| `{hasami}` | This repository's folder |

The command must write a grey video the same size, frame rate and length as `{in}`, white where the subject is.

### Example: MediaPipe with the script in this repository

1. Make a Python environment and install the package: `python -m venv matte-venv`, then `matte-venv/Scripts/pip install mediapipe numpy` (on macOS and Linux, `matte-venv/bin/pip`).
2. Download a MediaPipe person model from [MediaPipe's model page](https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter#models) (the selfie segmenter), or use a pose landmarker model.
3. Set the command:

```json
{
  "matte": {
    "command": "C:/path/matte-venv/Scripts/python.exe {hasami}/scripts/matte.py --in {in} --out {out} --model C:/path/selfie_segmenter.tflite --ffmpeg {ffmpeg} --ffprobe {ffprobe}"
  }
}
```

For any other tool, write a small script that reads `{in}` and writes `{out}` in the same shape, and point `matte.command` at it. An agent can do this for you: give it this page.

### By hand

Any matte you make elsewhere (Resolve, After Effects, another tool) works too: save it as `media/.mattes/<video file name>.matte.mp4` in the project, for example `media/.mattes/talk.mp4.matte.mp4`.

## What Hasami does with it

- A matte is made once per video and reused until the video changes.
- The matte follows every cut, zoom and crop of the footage, so the cut-out always fits.
- If a video in the cut has no matte, the effects that need one are left out of that render and the check says so. Nothing is ever drawn across a face by mistake.
