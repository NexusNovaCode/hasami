# Style: explainer

A starter style for videos made from words alone. You give a topic; the editor writes the script, records a voice, and draws the scenes. Add your own narration, pictures, logo or music and it uses them.

- **Format:** vertical 1080 × 1920, 30 fps, 30 to 60 seconds. Change `format` in `style.json` for wide video.
- **Order of work:** script first. There is no footage.
- **Feeling:** "oh, that's how it works". One question, answered clearly.

## What every style declares

1. **First frame and line:** the question, large, already moving, said in the first second.
2. **By second 10:** the viewer knows the question, why it matters to them, and that an answer is coming.
3. **Loops:** one main question opened in the hook; each answer opens a smaller "but" or "so".
4. **Payoff:** the answer in one plain sentence, on its own scene, held to the end.
5. **Pace:** about 150 words a minute. A new scene every 3 to 6 seconds, never longer than 9.

## The look

| Part | Rule |
| --- | --- |
| Script | One idea. Facts the editor is sure of, or it asks. Written for the ear. |
| Scenes | The thing itself first: the object the line is about, built from its parts and standing where it lives (a kitchen counter, a desk), the case coming off to show the inside, the named part lighting up, dots running along what flows. A magnified cell for what the stuff inside does. Diagrams and numbers for the rest. Never the spoken sentence as text. |
| Camera | One move per shot, for a reason: push in on a discovery, pull back to reveal, arc round, track along a flow. Every move starts already moving and settles on the line's key word. Two shots of one thing differ by a size or 30 degrees. |
| Labels | One to three words on a pill, a leader to the part; the key part on the accent pill. A model says "Simplified model", a magnified view "Magnified". |
| Variety | Never the same scene type twice in a row. Plain text scenes are under a third of the video. |
| Captions | On, three words at a time, at the top on a dark band, clear of the platform's buttons at the bottom. Key words take the accent. |
| Voice | Your own recording if you add one (name it `narration`). Otherwise a connected voice, otherwise the computer's own voice. |
| Sound | Your music if you add a file named `music`; otherwise a bed made in code (a slow minor progression and a soft pulse) that swells into each pause the narrator takes. A low hit marks each pause; a whoosh only when the picture changes world. -14 LUFS. |

## Colours

`scenes.theme` in `style.json`: `bg`, `bg2`, `fg`, `muted`, `accent`, `accent2`. Tell the editor "make it green like our brand" and it changes them.

## Where the numbers come from

They are starting values, not measurements of anyone's channel: about 25 to 40 seconds, 175 words a minute, a voice that starts on the first frame, almost no dead air, and a new picture every two to three seconds. The methods behind them are in `knowledge/` (RETENTION.md, VOICE.md, SOUND.md, MOTION.md, CAPTIONS.md). Add a reference you like and the editor measures it and aims for its numbers instead; every note you give becomes a lesson in `LESSONS.md`, and lessons outrank all of this.

What the style aims for beyond the numbers:

- **One world.** Every scene is shot in the same lit place with the same two colours, so the video feels like one film and not a slide deck.
- **Real things over words.** A chip, a phone, a stack, a receipt, a photo in a window: the thing being talked about is on screen as an object, and text is a label on it.
- **Motion with weight.** Things arrive with a small overshoot and settle, one after another, and the camera makes one move per scene.

## House look: Brain Sized

Out of the box this style aims at the finish of Brain Sized, a channel made with Studio-Core (`look.jpg` shows frames of a finished episode). It is a starting bar, not a rule: your references and notes replace it.

- **World:** one dark, real place at real size (a kitchen at night, a workbench), warm charcoal, never pure black. Things sit on surfaces and cast shadows. Nothing looks miniature, nothing looks like cheap 3D.
- **Colour:** one warm orange for heat and light, one cyan for charge and cold. Everything else is neutral.
- **Camera:** always moving, never still for more than about 2.5 s; one move per shot, never the same move three times running; eye height, not a drone. The subject is always sharp; only what is behind it softens.
- **Story:** the hook is the twist the usual explainer leaves out, said in the first 5 seconds. Then the path, one step per shot, chained with "but" and "so", a second surprise, and a payoff the viewer can feel (a number on something they own). No call to action.
- **Captions:** one beat at a time in the top fifth of the frame, one key word in orange, on a dark card. The bottom quarter stays clear for the app's buttons.
- **Sound:** a quiet bed, soft pops on what lands, a swish on some cuts, one swell under the reveal.
- **Space and big places:** for a planet, a mountain or a city, the bar is Way Out There (`look-space.jpg`): a flight that never stops travelling, a warp on the first frame, real relief skimmed low, measured labels (a height, a width, a distance), one colour family. Hasami's scene kit has no planet maps yet, so a space topic gets this camera and these labels, not the textures.
- **Rejected on the real channel:** a blurred subject, disclaimer tags, repeated camera moves, labels that repeat the narration.
