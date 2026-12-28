# Where footage and graphics can come from

Hasami cuts, frames, captions and mixes what is in a project's `media/` folder. It does not make pictures. This page lists the realistic sources for a shot the editor asks for, what each is good at, and how to hand the result back.

The handoff is always the same: **put a video, image or sound file in `media/`**, then tell the editor it is there ("the b-roll is in, use it where I describe the dashboard"). Any tool that can export an `.mp4`, `.png` or `.wav` fits.

## Pick by what the shot is

| The shot | Best source | Why |
| --- | --- | --- |
| You, your product, your place, your customer | Your own camera or phone | Real beats generated. Viewers can tell, and trust follows. |
| A screen: an app, a site, a dashboard | A screen recording | It is the real thing. Record at the output's shape if you can. |
| A generic action or place ("hands typing", "city at night") | Licensed stock (Pexels, Pixabay, a paid library) | Search for an action or emotion, not a noun. Keep the licence. |
| A number, a chart, a diagram, kinetic type | Code-rendered video: Remotion or HyperFrames | Exact, repeatable, on brand. |
| A product in 3D, an exploded view, a globe, a camera move through a space | Blender (rendered) or three.js (rendered from a browser) | Full control of light and camera. |
| Something that cannot be filmed and does not need to be exact | An AI video or image generator | Fast. Check every frame: hands, text and logos break. |
| A voice-over | Your own voice, or a text-to-speech tool you have the rights to | Record in a quiet room; the editor levels it. |
| Music | A library you have a licence for | Never a commercial track without a licence. |

## Notes on each source

### Your own footage

- Film a few seconds of stillness before and after each take: it gives the cut room.
- Film wider than you think. A vertical crop needs your face away from the edges.
- When the editor asks for a shot, it describes the action, the framing and the length. Film that, drop it in.

### Stock

- Search for a verb or a feeling: "woman jumping with joy", not "woman".
- Save where each file came from and its licence next to it (a `SOURCES.txt` in `media/` is enough). You will be asked one day.

### Code-rendered graphics (Remotion, HyperFrames)

Both turn code into video, so a chart or title can be regenerated when the numbers change.

- **Remotion** (React). Render a composition to `.mp4`, or to a transparent `.mov`/`.webm` for an overlay. Its documentation and agent skills cover the rest.
- **HyperFrames** (HTML and GSAP). Same idea from plain HTML.

Ask your coding agent: "Make a 4-second 1080×1920 animation of the number going from 0 to 12,000 in the style colours, render it to `media/count.mp4`." Then tell the editor where to use it.

Match the frame size and frame rate in the project's `style.json`, and keep text inside the safe area (clear of the top 14 percent and the bottom 35 percent on vertical video).

### 3D (Blender, three.js)

- **Blender**: render a frame sequence or a video, headless if you like (`blender -b scene.blend -a`). Good for product shots, exploded views, anything with real light.
- **three.js**: render from a browser to frames, then to video with ffmpeg. Good for interactive-looking scenes, data in space, globes.
- Use them for what a camera cannot do. A 3D shot that looks like a cheap render is worse than no shot.

### AI video and image generators (Higgsfield, Kling, Veo, Runway, Sora and others)

We have less first-hand experience here than with the sources above, so this is general guidance, and each tool's own guide is the authority on how to prompt it.

- Write the prompt like a shot list line: subject, action, framing, lens, light, camera move, length. "Make it cinematic" is not a direction.
- Generate the still first, then animate it. It is cheaper to fix a picture than a clip.
- Keep generated clips short (2 to 5 seconds) and use them where the voice describes, not where it claims.
- Watch every frame of the range you use. Reject warped hands, melted text, wrong logos and flicker.
- Never generate a photo, a document or a quote of a real person and present it as real. If the thing does not exist, say so on screen or use a clearly illustrative picture.
- Check the tool's terms for commercial use before you post.

## Sound effects and music

**Built in, nothing to download.** Videos made from words get sound design on their own. The whooshes, swishes, pops and ticks are recorded-quality sounds from [earshot](https://github.com/Leonxlnx/earshot) (made by code, MIT, in `sounds/`), and each video draws its own variant so two videos do not sound the same. The riser, the low hit and the chime are made from arithmetic. There is no service to call. A second part decides where they go: a scene change gets a whoosh whose peak lands on the cut, an object arriving gets the long one, each bar or list item gets a pop on its moment, a label gets a tick, the opening gets the low hit and the payoff the chime. When two events collide the stronger one wins, and no ten seconds gets crowded. They sit well under the voice.

Change it with a note: "no sound effects", "quieter effects", "fewer whooshes". In `style.json` that is `"sfx": { "enabled": false }`, `"gain_db": -4` or `"density": 5`.

**Your own sounds.** Add any sound file to the project and tell the editor where it goes ("put impact.wav on the word 'gone'"). Free places to get them without an API. Check the licence shown on each file before you publish; the notes below are a guide, not a guarantee:

| Where | What it has | Licence to look for |
| --- | --- | --- |
| [Freesound](https://freesound.org) | A huge community library of recorded sounds. Free account to download. | Filter by "Creative Commons 0" for sounds with no conditions. Others need credit or forbid commercial use. |
| [Pixabay](https://pixabay.com/sound-effects/) | Sound effects and music | Its own licence: free to use, no credit required. |
| [Mixkit](https://mixkit.co/free-sound-effects/) | A curated set of effects and music | Its own free licence; read the item's licence type. |
| [Kenney](https://kenney.nl/assets) | Interface and game sound packs | CC0. |
| [YouTube Audio Library](https://studio.youtube.com) | Music and effects, inside YouTube Studio | Free for YouTube videos; some tracks need credit. |
| [earshot](https://github.com/Leonxlnx/earshot) | Sounds made by code, like the built-in kit but many more | MIT. Your AI can render the ones you want into the project. |

**Music.** Hasami ships four music beds (warm, upbeat, calm piano, dark ambience), all CC0 from Freesound (`music/CREDITS.md`). It also knows about 200 public domain tracks from FreePD and fetches the one that fits when a video made from words has no music of its own ([SOUNDS.md](SOUNDS.md)); without a connection it uses one of the four. The bed is laid about 10 dB under the voice, measured, and is never one your recent videos used. For anything better, add a file named `music.mp3` (or `bed`, `track`, `song`) and it is laid under the voice and ducked. The sources above have music too; AI music tools work the same way: your AI saves the file into the project.

**Pictures of real things.** When a story made from words shows something people know by sight, such as a famous painting, an old photograph or a map, the real one is in the scene. Your own file comes first: add it to the project with a plain name (`mona-lisa.jpg`) and say where it should be seen. If there is none, Hasami looks at the picture of its Wikipedia article and then on Wikimedia Commons, and uses it only if it is marked public domain or CC0. Only the search words are sent. Where each picture came from is kept in `project.json`. In a filmed story it hangs in a frame, can be carried, or lies on a table; a clip you add can play on a screen. The mark comes from the library, and rules differ between countries, so look at the source before you use a video for business. To turn it off, put `"pictures": { "find": false }` in `config.json`.

**Your AI can choose it.** If you did not give music and the video needs it, your agent does not have to ask: it can find a track that fits the video's mood, tempo and length in a library whose licence allows it (the table above), save it as `music.mp3`, and write where it came from and its licence in the project's chat. It picks a different track from your recent videos (knowledge/AUTHENTIC.md). If you want to choose yourself, say so once and it becomes a lesson.

## When something better comes out

The tools above are what we know works today. They will not be the best for long. Before you set one up, ask your AI to look for anything newer for the same job and to compare quality, cost and licence (free for commercial work or not). If it finds something better, use that, then add it to `capabilities.json` in your Hasami folder so `hasami tools` shows it next time.

### Notes from what we tried

- **Blender** renders exact 3D: products, rooms, camera moves. Run it headless (`blender -b --python make.py`) so your AI can drive it without the window. Hasami adds the clip as footage.
- **A 3D model of a real thing** (a `.glb` file) can stand in Hasami's own 3D scenes: `hasami models add fridge.glb`. The AI then sees its name and its pieces, and can open its door, light a part or build round it. Hasami ships no models. Make one in Blender (name each piece that moves, export as one .glb) or get one with a licence that fits, such as [Poly Haven](https://polyhaven.com/models) (CC0). Keep it under 60 MB.
- **The surfaces in the built-in places** are from [ambientCG](https://ambientcg.com) (CC0): Wood066, Marble016, Concrete034 and Metal009, made smaller.
- **The rooms behind a table** are photographs from [Poly Haven](https://polyhaven.com) (CC0), made small and soft: carpentry_shop_02, poly_haven_studio, lythwood_lounge, relax_inn_seaview_suite, modern_bathroom, autoshop_01 and vintage_measuring_lab.
- **three.js** is already inside Hasami (the 3D room behind scenes). It is the fastest way to a clean 3D explainer shot, and it never drifts between frames.
- **AI video generators** (Higgsfield, Kling, Veo, Runway and others) drift: faces, hands and logos change from shot to shot. Untested by us; what helps, from their own guides: keep shots to 3 to 6 seconds, reuse one reference image of the person or product for every shot, describe the camera in plain words ("slow push in"), make two or three takes and keep the best, and check every frame before it goes in the edit.

## Telling the editor what you added

- "broll-dashboard.mp4 is in. Use it from where I say 'open the dashboard' until 'that's it'."
- "logo.png is in. Put it top-right for the whole video." (`pip` layout)
- "music.mp3 is in. Quiet, and drop it out for the last line."

Or just add the files and say "use what I added where it fits". The editor reads the file names, so name them for what they show.
