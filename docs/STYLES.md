# Styles: how Hasami keeps your taste

A style is a folder of three plain files. There is no hidden model and nothing to train.

| File | What it holds | Who reads it |
| --- | --- | --- |
| `STYLE.md` | The look in words: format, feeling, what the viewer sees first, how it cuts, captions, pictures, sound, when not to use it. | You, and the editor before every plan. |
| `style.json` | The values the renderer uses: frame size, how tight the cut is, pace, caption look, music level, loudness target. | The renderer and the finish check. |
| `LESSONS.md` | Every note you gave that was about your taste, as a rule with a way to check it. | The editor. It outranks the general craft rules. |

Each project gets its own copy in `style/`, so changing a style later never changes a video you already approved.

## The life of a style

1. **Start.** Pick a starter (`hasami styles`) or one of your own.
2. **Shape it from a reference** (optional). `hasami reference add video.mp4 --likes "the pace and the big captions"`, then `hasami style learn`. Hasami measures the reference and your AI rewrites `STYLE.md` and `style.json` from the numbers and your words. Where it guessed, it says so under "Open questions".
3. **Teach it with notes.** A note marked with the loop icon (or one that says "always", "never", "every time") becomes a row in `LESSONS.md`, and a value in `style.json` when a value can express it.
4. **Save it.** `hasami style save "my shorts"` copies the project's style into your own styles (`~/Hasami/styles/my-shorts`). It is then offered for every new video.
5. **Lock it.** `hasami style save "my shorts" --lock` when three videos in a row needed no notes. Locked means: good enough to run without you. See [AUTOMATE.md](AUTOMATE.md).

## What every style declares

These five lines are the difference between a style and a preset. The editor is asked to keep them in every `STYLE.md`:

1. **The first frame and line:** what the viewer sees and hears in second one.
2. **The commitment:** what they know by second 10.
3. **Loops:** how many questions are opened, and where each closes.
4. **The payoff:** what lands at the end, and how picture and sound mark it.
5. **The feeling and the pace:** the feeling the video leaves, and the longest stretch with nothing new on screen.

## What a reference measures

| Number | What it tells the style |
| --- | --- |
| Frame size and length | The format and the target length. |
| Cuts a minute, average shot length, time of the first cut | `pace.max_still` and how often to change the picture. |
| Words a minute, typical pause | `cut.tightness` and `cut.max_pause`. |
| Share of silence, longest silence | Whether pauses are part of the style. |
| Loudness | The mix target. |
| The opening line and when the first word lands | How the reference hooks. |

A contact sheet (`references/<name>/sheet.jpg`) is saved too, so you, or an agent that can see images, can look at the whole reference at once. Colour, type and layout are read from that sheet by a person or a vision model; they are not measured.

A reference teaches rhythm and shape. Its words, footage, music and graphics are never used in your video.

Each reference is used one of two ways, and the editor asks which when it is not clear: **match** (make it feel like this one: its cut rate, shot length, pace, captions and opening, as closely as your material allows) or **inspire** (take what you say you like about it, keep the rest from the style). Set it yourself with `hasami reference add <file> --use match` or `--use inspire`.

## `style.json`

```json
{
  "title": "My shorts",
  "summary": "one line shown when picking a style",
  "feeling": "the feeling every video should leave",
  "format": { "width": 1080, "height": 1920, "fps": 30 },
  "cut": { "tightness": "medium", "max_pause": 0.45, "pad": 0.07, "fillers": ["um", "uh"] },
  "pace": { "max_still": 4.0, "target_seconds": [20, 90] },
  "zoom": { "punch": 1.15 },
  "captions": { "enabled": true, "max_words": 4, "size": 0.05, "y": 0.7, "font": "", "color": "#FFFFFF", "accent": "#FFD84D", "outline": "#000000", "uppercase": false, "pop": true },
  "titles": { "size": 0.062, "y": 0.15, "color": "#FFFFFF" },
  "music": { "gain_db": -20, "duck": true },
  "audio": { "target_lufs": -14, "true_peak": -1.5 }
}
```

- `cut.tightness`: `none`, `medium` or `tight`. `max_pause` is the longest pause the baseline cut keeps, in seconds. `pad` is the breath left around each cut.
- `pace.max_still`: the longest the picture may go without a change before the check warns.
- `captions.size`, `captions.y`: fractions of the frame height. `y` is where the caption's baseline sits, from the top.
- `captions.font`: a font installed on your computer, or a file in the project's `fonts/` folder. Empty uses a system font.
- `graphics`: `false` keeps animated graphics off footage edits (the speaker alone).
- `scenes.theme`: the colours of drawn scenes (`bg`, `bg2`, `fg`, `muted`, `accent`, `accent2`).
- `scenes.look`: `step` (6, 8, 12 or 15) draws motion on that many drawings a second, like hand animation; `grain` (0 to 1) lays a paper texture over the frame; `flat_shading` (true) shows 3D shapes as flat faces, the low-poly look. By default the 3D stage uses the realistic look from Studio-Core: studio light from a real HDRI, a neutral haze, a lens that averages each frame in linear light, and a soft glow on highlights only. `realism` (false) turns it off for drawn looks.
- Anything you leave out takes the default.

## Sharing

A style is just a folder, so it travels: zip it, commit it, or open a pull request adding it to `styles/` in this repository. Include the `LESSONS.md`: the lessons are the valuable part.
