# The edit plan (`edit.json`)

Every version of a video is one JSON file: `versions/v001/edit.json`. Your AI writes it, the renderer reads it, and you can edit it by hand and run `hasami render`. The same plan always renders the same video.

Times are seconds. `in` and `out` are times in a source file. `at` and `dur` are times in the finished video.

```json
{
  "title": "working title",
  "format": { "width": 1080, "height": 1920, "fps": 30 },
  "clips": [
    { "id": "c1", "src": "talk.mp4", "in": 12.4, "out": 18.92, "zoom": 1.0, "focus": [0.5, 0.4], "fit": "cover", "volume": 1, "note": "hook" },
    { "id": "c2", "src": "talk.mp4", "in": 31.0, "out": 39.5, "zoom": { "from": 1.0, "to": 1.12 } }
  ],
  "overlays": [
    { "src": "product.jpg", "at": 4.2, "dur": 2.5, "layout": "full", "focus": [0.5, 0.5], "hide_captions": false }
  ],
  "titles": [{ "text": "Five words or fewer", "at": 0.2, "dur": 2.0, "pos": "top" }],
  "captions": { "enabled": true, "emphasis": ["notes", "hours"], "replace": { "clawed": "Claude" } },
  "music": { "src": "music.mp3", "under": 10, "duck": true, "in": 0 },
  "sfx": [{ "src": "whoosh.wav", "at": 4.2, "gain_db": -10 }]
}
```

## Fields

| Field | Meaning |
| --- | --- |
| `format` | Output size and frame rate. Left out, it comes from the style. |
| `clips` | The video, in order. Clips play back to back. |
| `clips[].src` | A file name in `media/`. A still image works too (give it `in: 0, out: <seconds>`). |
| `clips[].in`, `out` | The stretch of the source to keep. Cuts are moved off any word they would chop. |
| `clips[].zoom` | `1` is the full frame. Above 1 is a punch-in. `{from, to}` is a slow push across the clip. |
| `clips[].focus` | Where to look, `[x, y]` from 0 to 1 in the source frame. It decides the crop when the source is wider or taller than the output, and the centre of a zoom. |
| `clips[].fit` | `cover` fills the frame (default). `blur` shows the whole source over a blurred copy of itself. |
| `clips[].volume` | A gain multiplier for that clip's sound. |
| `overlays` | Pictures or video laid over the cut. `layout`: `full`, `top`, `bottom` (half the frame) or `pip` (a small window, top right). Stills drift slowly. Overlay sound is not used. |
| `graphics` | Animated scenes from the scene kit laid over the cut: `{ "at", "dur", "layout": "top" \| "bottom" \| "full", "scene": { "type": "number", ... } }`. Each is drawn at the size of the half or whole frame it covers and becomes an overlay. Turned off by a style with `"graphics": false`. |
| `titles` | Short text. `pos`: `top`, `center` or `bottom`. |
| `captions.emphasis` | Words that take the accent colour. |
| `captions.replace` | Fixes for misheard words, applied wherever the word is shown. |
| `music` | One bed under the whole video, looped if short, faded out at the end. `under` is how far under the voice it sits, in dB: both are measured when the video is made, so a quiet track is brought up and a loud one down. `duck` lowers it a little more while someone speaks. `in` is the second of the track to start from. `hush: [from, to]` makes it hold its breath there and land again. |
| `sfx` | One-shot sounds at a time. |

Fields the renderer adds when it saves a plan: `version`, `sources`, `duration`, and `t0` / `t1` on each clip (where the clip sits in the finished video).

## Applying a plan you wrote

```bash
hasami apply plan.json            # validate, save as a new version, render a draft, check
hasami apply plan.json --final    # the same at full quality
hasami apply plan.json --no-render --json   # validate and save a version, without rendering
```

Errors (an unknown file, no clips) stop the plan. Warnings (an overlay whose file is missing, a clip clamped to its source) are reported and the rest still renders.
