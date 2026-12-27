# Sound: effects, music and loudness

Sound is half of how a video feels, and the half people notice only when it is wrong. These are methods with starting values; a style's `sfx` and `music` settings, the references and the lessons override them.

## Sound effects: from what happens on screen

**The method.** Every visual event is a candidate sound: a scene arrives, an object lands, a part lights up, a label appears, a number counts, a word pops in. Rank them, keep the strongest, and space them out. Nobody places a cue by hand; the plan says what happens and the sound follows.

| Event | Typical sound | Lands |
| --- | --- | --- |
| The picture changes world (words to a real thing, one place to another) | a whoosh | its peak on the cut |
| Something lands or arrives | a pop, a soft thud | on the frame it lands |
| A label or a small mark appears | a tick or a tap | on its frame |
| A number counts or a level rises | a riser | peaking where it stops |
| A reveal, a pause before it | a low hit | as the silence starts |
| The payoff | a chime, a swell, or the music dropping out | on the payoff line |

Rules that keep it from sounding like a slideshow (`measured` unless noted):

- **On the exact frame.** A file starts early by its own sync point so its peak or click lands on the event.
- **Not on every cut.** A whoosh on every cut is the most common way sound design goes wrong: it sounds repetitive. Cuts between two text cards can stay quiet; save whooshes for real changes of world. (Hasami's `sfx.cuts`: `world`, the default; `every`; `none`.)
- **Stronger wins.** When two events fall within about 0.15 s, keep the stronger; keep about 0.45 s between two big ones.
- **Density.** Starting value: at most 7 to 9 sounds in any 10 seconds (`sfx.density`). Calm styles fewer, energetic styles more.
- **Workhorses and characters.** Whooshes, pops and taps may repeat if rotated (vary the file or its pitch). A character sound (a boing, a ding, a meme sound) appears once or twice in a whole video, never twice the same.
- **Under the voice.** An effect over speech sits well under the voice (starting value: 10 dB or more) and is short (under about 2.5 s). In a pause it may come up.
- Break it when: a meme edit or a kids' video wants sound on everything; a sensitive or serious story wants almost none (`"sfx": { "enabled": false }`).

## Music

**A bed that serves the voice.**

- **Level.** The voice is always the loudest thing. Starting value: the music bed about 10 dB under the voice while words are spoken (9 to 11, never more than 12.5: further down and it stops carrying the feeling), coming up to 6 to 8 dB under in a pause. Hasami measures the voice and the track and puts the bed `music.under` dB below, dipping under every word (`music.duck`). Never set it by a fixed gain: tracks differ by 20 dB, and half of them would not be heard.
- **Ride, don't pump.** If a track gets louder in its last bars, the bed must come down with it so it never climbs over a quiet closing line. Fast attack, slower release, no audible pumping.
- **Build to the reveal.** Music marks structure: it builds before the payoff and peaks with it, or drops out for the payoff line and comes back on the next beat. A flat bed for 60 seconds holds nobody. `measured`
- **Moves, sparingly.** Starting value: at most about four strong music moves a minute, about 8 s apart. The moves that work under narration:
  - *drop*: the bed stops for the key line and punches back on the next beat;
  - *riser*: a build into the payoff;
  - *lift*: the bed a little fuller for a few bars after the release;
  - *filter*: the bed muffled under the problem, opening at the turn;
  - *hit*: a low hit in the breath before an emphasised word.
- **Tempo and mood follow the talk.** Calm, slow music under a fast, energetic narration (or the reverse) feels wrong. Pick by the chosen feeling, then by pace.
- **No music** is a real choice for some styles: interviews, sensitive stories, ASMR.

**Made in code.** When a video from words has no music file and the style asks for it (`"music": { "score": true }` or settings: `bpm`, `mood` minor or major, `transpose`) and no track could be found, Hasami makes a bed: a slow chord progression, a low drone, a faint high shimmer and a soft pulse. The pulse drops out in each pause the narrator takes and returns on the next downbeat, and the pad swells into the pause. It is plain synthesis: a real track the person adds (named `music.*`) always replaces it.

### Choosing the music

Pick by what the video makes the viewer feel, not by genre. Starting points:

| The video | Music | Tempo |
| --- | --- | --- |
| How something works, a curious explainer | Warm, light, a little playful (soft keys, plucks, lo-fi) | 85 to 100 BPM |
| News, a launch, tips, a product | Upbeat, bright, forward | 105 to 125 BPM |
| A true story, a documentary | Calm piano or strings; tension under the mystery | 60 to 80 BPM, or no pulse |
| Space, scale, wonder | Cinematic: slow pads, a swell at the reveal | slow, no strong beat |
| Someone talking about themselves | Barely there, warm, never competing with the voice | any, low |

- Hasami ships four CC0 beds (`music/library.json`): warm, upbeat, calm piano, dark ambience. A style names the moods it wants (`"music": { "bed": { "moods": [...] } }`) and Hasami picks one the person's recent videos did not use. A file named `music.*` in the project always wins.
- They are a starting point. When none fits, an agent may find a licence-clear track that does (docs/SOURCES.md), and record where it came from.
- **With a reference, follow its music**: its feeling, its tempo, how loud it sits and where it drops out. Never its actual track: find a licence-clear one that does the same job.
- The music changes with the story: it drops out for the line that matters most and comes back under the payoff.

## Ambience

A quiet room tone, wind, a city, a hum under a space scene: well under the music (starting value: about 15 to 20 dB under the bed), looped with long fades, ducked with the music under speech. It makes a place feel real without anyone noticing it.

## Loudness

- Deliver short-form video at **-14 LUFS integrated, true peak at or under -1.5 dBTP** (the level most platforms normalise to; measured per ITU-R BS.1770). Aim the encode at -2 dBTP so the compressed audio does not tip over. `platform`
- Long form and broadcast may need -16 or -23 LUFS (EBU R 128): the style's `audio.target_lufs` sets it.
- Measure the finished file, not the parts.

## When to throw this out

A music video or a beat edit: place sounds on the beat, not on events, and let the track lead. A reference with a distinctive sound (silence between lines, one signature sound) beats everything above: match it.
