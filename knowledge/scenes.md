# The scene kit

Scenes are the picture track of a video made from words. Each scene starts at `at` (seconds) and lasts until the next one starts, so the list always covers the whole video.

The whole video is shot in one lit 3D world, filmed through a lens: what is off the focus plane goes soft, and what moves blurs along its path. `object`, `globe`, `network`, `bars` and `particles` are real things standing in it. The other scenes are words and diagrams set in the same room. Captions of the narration are drawn in a band above the picture; never repeat the spoken sentence on screen.

## Before you write a scene, answer these

1. **The one idea** the viewer gets in the first second of this scene.
2. **What a camera would point at.** If the line is about a thing (an appliance, a device, a part, a material), show that thing. Build it from parts (`object` with `kind: "build"`) rather than writing its name.
3. **The one change inside the scene**: a part arrives, lights up, opens, a case comes off, dots start to flow, molecules heat up. A camera move alone does not renew attention.
4. **When it happens**: the second the word is spoken. Take it from the narration's phrase times.
5. **Is it true and honest?** A model is labelled "Simplified model" and a magnified view "Magnified" (both automatic). Every number and label matches what is said.

## Choosing a scene

| The line is… | Use | Because |
| --- | --- | --- |
| about an everyday thing, how it is built, a part of it | `object`, `kind: "build"`, in its `place` | The thing itself, made for this video, in a real setting. The strongest picture in the kit. |
| about what the stuff inside does: molecules, heat, a material | `object`, `kind: "cell"` | A magnified glass cell of molecules that jostle, turn or boil on the cue. |
| the hook, or the sentence the video exists for | the thing (`build`) or `title` | Open on the thing when there is one. Otherwise one idea, large, five to nine words. |
| a number | `number` | The number is the picture. It counts up. |
| amounts being compared | `bars` | Bars rise in the room. Length shows the difference faster than words. |
| something changing over time | `line` | The line draws as the voice explains. |
| a chain of steps with no object to show | `flow` | Steps arrive one at a time, with the voice. |
| two things set against each other | `compare` | Side by side. |
| how a system is built: a model, a network, layers | `network` | A 3D network with signals moving through it. |
| scale, the world, "everywhere" | `globe` | A turning globe. |
| a quotation | `quote` | Serif, italic, attributed. |
| code, a command, a formula | `code` | Typed out line by line. |
| a common device the kit already has | `object` with `chip`, `phone`, `server`, `stack`, `coin` or `orb` | Ready-made, with callouts. |
| a real thing the project has a picture of | `image` | The picture, with a slow move and a short label. |
| a breath before the payoff | `particles` | Motion with at most a few words. |

## Rules

- **Things before words.** At least half the video is a real thing in the world (`object`, `globe`, `network`, `bars`, `particles`). Plain `statement` scenes fill at most a third.
- **One visual idea per line.** Start a new scene when the explanation moves on, every 2 to 4 seconds in a short. Do not show the same parts list again: the next line gets a new picture (go inside, cut to the macro, a part lights up, a number).
- **One world.** Shots of the same object keep the same parts in the same places (copy the parts list and change only what happens). A cutaway (a `cell`, a number, a chart) can sit between them.
- **Show the mechanism happening.** If the line says something flows, runs, bounces or travels, give the object `flows`. If it says something heats, give the part a `glow` or cut to a `cell` with `heat`. If it says we look inside, the case `hide`s on that word: a case that holds other parts turns to clear glass and stays, so the parts still belong to something.
- **Time everything to the words.** `show`, `hide`, `glow`, `label_at`, `heat` and `flows[].at` are seconds in the video: the moment the word is spoken.
- **Aim at what can be seen.** A part inside something needs its door open or its case hidden by the time the camera lands, and an angle on the open side: a door hinged on the right swings right, so look from the left. The camera moves to a clear angle by itself when a target is blocked, but the angle you choose is the better shot.
- **Few words on screen.** Labels are one to three words, with an optional `sub` of up to five. At most about twelve words in a scene, five in a title.
- **Open and close.** The first scene is on screen at 0 and is already moving. The last lands the payoff and holds to the end.
- **True.** Never draw a chart or a number that is not in the script.
- `emphasis` (on most text scenes) is a list of one or two words that take the accent colour.

## The camera

You do not need to direct the camera: the engine does it as a film crew would. Each real thing gets a shot size (wide, medium, close, insert), an angle, and one motivated move chosen from the scene's beat: it pushes in on a discovery, pulls back for a reveal or the ending, trucks along what moves, tilts to follow what rises, arcs round to show another side. Every move starts already moving and settles on the line's stress, two shots of the same thing differ by a size or 30 degrees, and the same move never runs three times in a row.

Tell it the beat when it is not obvious, with `"role"`: `hook`, `introduce`, `inside`, `detail`, `flow`, `macro`, `measure`, `explain`, `twist`, `payoff`. To frame one part, set `"view": { "target": "<part id>", "size": "close" }`. To land the move on a word, `"view": { "land": <second the stress word is spoken> }`. Anything else in `view` (`size`, `move`, `az` degrees round, `el` degrees up, `pace`: quick, normal, slow, calm) overrides the engine; only use it to answer a note.

## Building an object from parts

```json
{ "type": "object", "kind": "build", "at": 0, "place": "counter", "role": "hook",
  "parts": [
    { "id": "body", "shape": "rbox", "size": [2.4, 1.4, 1.7], "at": [0, 0.7, 0], "mat": "metal", "color": "#d6d9dd", "hide": 6.2 },
    { "id": "cavity", "shape": "shell", "size": [1.6, 1.12, 1.5], "at": [-0.32, 0.72, 0.02], "mat": "clay", "color": "#ece9e2" },
    { "id": "door", "shape": "box", "size": [1.74, 1.22, 0.05], "at": [-0.3, 0.7, 0.88], "mat": "glass", "color": "#1c1f24", "hide": 6.2 },
    { "id": "plate", "shape": "disc", "size": [0.58], "at": [-0.32, 0.2, 0.05], "mat": "glass", "spin": 40 },
    { "id": "magnetron", "shape": "box", "size": [0.42, 0.42, 0.5], "at": [0.82, 1.0, 0], "mat": "metal", "glow": 7.1, "label": "Magnetron", "sub": "makes the waves", "key": true }
  ],
  "flows": [ { "path": [[0.62, 1.0, 0], [-0.2, 1.15, 0.2], [-1.0, 0.9, 0.4], [-0.3, 0.5, 0.05]], "at": 7.6, "wave": true } ] }
```

- **Units:** the whole object about 2 to 3 units wide; y is up and things stand on y = 0; +z faces the camera. `at` is a part's centre. Or add `"units": "m"` to the scene and write every size and place in real metres (a fridge is 1.7 tall): the surest way to get proportions right, and required beside a real 3D model.
- `shape`: `box` `[w, h, d]`, `rbox` (rounded box), `cyl` `[radius, height]`, `cone` `[radius, height]`, `sphere` `[radius]`, `torus` `[radius, thickness]`, `disc` `[radius]` (a flat plate), `shell` `[w, h, d]` (a hollow case open at the front: what an opened door or a cut-away wall shows), `tube` (`"points": [[x,y,z], ...]`, `size`: `[radius]`: a pipe or a wire). `rot` `[x, y, z]` in degrees.
- More shapes for real detail: `lathe` (a turned shape: `"points": [[radius, height], ...]` from the bottom up: a motor's dome, a knob, a bottle), `plate` (a cut sheet: `"points"` is its outline as `[x, y]`, `size`: `[thickness]`, `"holes": [[x, y, radius]]`), `coil` `[radius, height, wire radius]` with `"turns"`, `gear` `[radius, thickness]` with `"teeth"`, `screw` `[radius]` (faces +z), `print` `[w, h]` with `"text"` (words printed on a surface; put it 0.001 in front). A `tube` with `"bend": r` runs straight with round corners, as pipes do.
- `"repeat": { "n": 12, "step": [x, y, z] }` makes a row; add `"n2"` and `"step2"` for rows of rows, or `"ring": r` for a circle. Vents, fins, screws, teeth, keys and wires come from one part each this way.
- `mat`: name what it is made of: `steel` (brushed), `chrome`, `copper`, `brass`, `cast` (rough metal), `enamel` (glossy paint), `plastic`, `rubber`, `wood`, `board` (a circuit board), `glass` (see-through), `glow` (a light, something hot), `screen`. Also `metal`, `satin` (painted), `clay` (matte), `dark`. `color` is a hex colour; keep near-black parts above `#2a2d31` or they vanish.
- **What makes an object look real:** the parts a real one has. Give the thing the line is about 25 to 80 parts: a case with its seams, edges and feet; then what is fixed to it (screws, brackets, clips, pipes, cables, vents, a printed plate). Two or three materials that differ, not one colour. Every part touches something: a pipe ends in the thing it feeds. A few plain boxes read as a toy. Repeat the same object, part for part, in every shot that shows it.
- What happens, in video seconds: `show` (the part drops in), `hide` (it fades away: the case comes off), `glow` (it lights up and keeps breathing), `move` `{ "to": [x, y, z], "at": s }` (it slides: an exploded view, a lid lifting), `turn` `{ "to": [x, y, z] degrees, "pivot": [x, y, z], "at": s }` (it swings on a hinge: a door, a lid), `"on": "<part id>"` (fixed to that part, so it moves with it: a handle on a door), `spin` (degrees a second round its upright axis).
- Labels: `label` (one to three words), `sub` (up to five), `key: true` for the one that matters (the accent pill), `label_at` (when it appears; else its `glow` or `show` time), `anchor` `[x, y, z]` (where the leader points, in the part's own frame; else the top of its front face). Two to four labels in a scene.
- `flows`: dots running along a `path` of points from `at`: a current, a fluid, heat leaving, a wave bouncing (`"wave": true`). `color`: `"hot"`, `"cold"`, `"accent"` or a hex. Heat is always hot, cold always cold.
- `place`: `counter` (a kitchen worktop: a kettle, a microwave), `kitchen` (the same kitchen's floor, in a gap between the cupboards: a fridge, a washer, an oven; at real size, so use metres), `desk`, `workbench`, `home`, `bedroom`, `bathroom`, `garage`, `lab` (a small thing on a table, with that room soft and dark behind it: a watch, a mouse, a lock, a detector; the most real look in the kit, so choose it for anything you could hold), or leave it out for the studio (a dark floor in haze). Put an everyday object where it lives.

### A real 3D model

When the list of 3D models on this computer has the thing, use it instead of building the case: `{ "id": "door", "shape": "model", "model": "fridge", "piece": "door", "at": [0, 0, 0] }`. One part for each piece you want to move, hide, light or label; leave out `piece` for the whole thing. `at` is where the model's own base centre goes, so every piece of one model has the same `at`. Write the scene in metres. Then build what the line explains round it from parts, using the piece's box to place them. A door opens with `turn`, its pivot on the door's hinge edge. Use only names on the list.

A tiny thing (a watch, a chip) can take `"scale"`, or let the camera come close.

## The other fields

```json
{ "type": "object", "kind": "cell", "at": 9, "mode": "spin", "heat": 10.4, "count": 160 }
{ "type": "title",     "at": 0,  "text": "How does AI actually work?", "sub": "optional second line", "kicker": "optional small label", "emphasis": ["AI"] }
{ "type": "statement", "at": 3,  "text": "It predicts. It does not know.", "emphasis": ["predicts"] }
{ "type": "quote",     "at": 6,  "text": "Autocomplete, taken very seriously.", "by": "the short version" }
{ "type": "number",    "at": 9,  "value": 175, "suffix": " billion", "prefix": "", "decimals": 0, "from": 0, "label": "numbers inside one large model", "kicker": "scale" }
{ "type": "bars",      "at": 12, "title": "Parameters by model size", "items": [{ "label": "Small", "value": 7 }, { "label": "Large", "value": 175 }], "unit": "B", "highlight": "Large" }
{ "type": "line",      "at": 16, "title": "Error falls as it trains", "points": [9, 6, 4, 2.4, 1.8], "labels": ["start", "one million steps"], "unit": "" }
{ "type": "flow",      "at": 20, "title": "Training in three steps", "steps": ["Guess", "Measure the error", "Adjust"], "times": [20.4, 22.1, 23.8] }
{ "type": "compare",   "at": 25, "left": { "title": "A database", "items": ["Stores facts"] }, "right": { "title": "A model", "items": ["Stores patterns"] } }
{ "type": "bullets",   "at": 30, "title": "What it cannot do", "items": ["Look things up", "Know it is wrong"], "times": [30.8, 32.5] }
{ "type": "network",   "at": 35, "title": "A network of numbers", "caption": "Signals flow forward", "layers": [4, 6, 6, 3] }
{ "type": "globe",     "at": 40, "text": "Trained on text from everywhere" }
{ "type": "code",      "at": 44, "title": "the whole trick", "lines": ["guess = model(words)", "error = loss(guess, truth)"] }
{ "type": "image",     "at": 48, "src": "file-name-from-the-project.jpg", "label": "short label" }
{ "type": "particles", "at": 52, "text": "optional few words" }
{ "type": "object",    "at": 55, "kind": "chip", "title": "optional small label", "callouts": ["Billions of switches", "Runs hot"], "times": [55.8, 57.1] }
```

`cell`: `mode` is `jostle` (molecules shake harder and turn from cold blue to hot orange from `heat`), `spin` (each molecule turns with a field that flips above the cell, faster and hotter from `heat`), or `boil` (from `heat` they warm, then rise and spread like a gas). `count` 20 to 400.

Ready-made `object` kinds: `chip` (a processor on its board), `phone`, `server` (a rack), `stack` (cubes dropping into a block; `"count"` 2 to 64), `coin`, `orb` (a polished sphere with a ring: an abstract "it"). Up to four `callouts`; `times` is the second each is spoken.

Any scene also takes `"bright"` (1 is normal; 1.4 brighter, 0.7 dimmer), `"color"` (a hex colour that replaces the cool colour in that scene only) and `"tag"` (a small honesty label; `false` for none). Use them when a note is about one scene so the others stay as they are.

## Going past the kit

The kit is a floor, not a ceiling. Anything a browser can draw can be a scene: write a page that defines `window.__seek(seconds)` and draws that exact moment (three.js, SVG, canvas, CSS), then record it into the project:

```bash
hasami scene page.html --seconds 6 --out hero.mp4
```

The clip lands in `media/` and can be used like any footage, as a clip or an overlay. A scene made this way must be deterministic: the same time always draws the same frame, with no timers and no randomness without a seed.

For shots a browser cannot draw (a filmed product, a rendered 3D film, a generated clip), see `docs/SOURCES.md`.
