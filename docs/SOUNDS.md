# Music and real sounds

## Music

Every video made from words gets music. Hasami takes the first of these it can have:

1. **Your own file**, named `music.mp3` (or `.wav`), in the project.
2. **A track made for this video**, by a music maker you set up (below).
3. **A free track that fits the story.** Hasami knows a catalogue of about 200 composed tracks from [FreePD](https://archive.org/details/freepd), music its composers gave to the public domain. Your AI reads the script and picks from it, Hasami fetches the likeliest three from the Internet Archive, listens to them for holes and for a beat, and keeps the best. Nothing about your video is sent. Turn it off with `"music": { "find": false }` in `config.json`.
4. **One of four tracks that ship with Hasami.**

It never uses a track your recent videos used. It starts the track where a strong beat lands on the story's turn, and puts it about 10 dB under the voice, measured. Where a track came from is kept in `project.json`. Public domain music needs no credit, but platforms sometimes flag it by mistake, because others have used the same track: say it is CC0 and name the composer.

Look for one yourself: `hasami music find "tense heist"`.

**A music maker.** Any program that turns words into music can be plugged in. Put its command in `config.json`: `{ "music": { "command": "python C:/path/make.py {list}" } }`. `{list}` is a JSON file like `[{ "out": "C:/…/music-made.wav", "prompt": "slow tense strings…, instrumental, no vocals", "seconds": 47, "bpm": 80, "seed": 11 }]`. [ACE-Step 1.5](https://github.com/ACE-Music/ACE-Step-1.5) is open (MIT) and runs on your own graphics card; its files are about 10 GB. We have not run it with Hasami yet.

## Real sounds

Hasami already places whooshes, clicks and hits. A scene can also ask for the real sound of what it shows: a motor starting, a switch clicking off, a door closing. And in a story every place has its air: an echoing hall, a street.

Without anything installed, Hasami looks for a public domain recording of each on [Openverse](https://openverse.org), and leaves out what it cannot find. Only two or three plain words are sent. It allows ten new searches a day, about two videos; what was found is kept and used again. With a **sound maker**, a program that turns words into sound, each one is made for the scene. Hasami ships none: you (or your agent) install it and tell Hasami how to run it.

### The sound maker we use

[MOSS-SoundEffect](https://github.com/OpenMOSS/MOSS-TTS) v2: free, open (Apache 2.0), runs on your own computer. It needs an NVIDIA graphics card. On an RTX 3090 one take is about 12 seconds of work, and Hasami makes two takes of each sound and keeps the cleaner one. Check the licence at its source before you rely on it. The model alone is about 10 GB, so close games and other programs that use the graphics card first: when its memory is full, the work slows down a lot and the computer can freeze. Hasami itself makes one thing at a time.

1. Install it in its own Python environment, as its page says, and download the model.
2. Put this in `config.json` in your Hasami folder:

```json
{
  "sound": {
    "command": "C:/path/moss/python.exe {hasami}/scripts/sounds_moss.py C:/path/moss/model {list}"
  }
}
```

### Any other maker

Hasami runs your command once with `{list}`, a file like this, and the command writes each `out` as a sound file:

```json
[{ "out": "C:/temp/0-0.wav", "prompt": "a fridge motor starting with a soft thunk, close recording, dry", "seconds": 2, "seed": 11 }]
```

`{hasami}` is this repository's folder.

### What Hasami does with them

- It cuts each sound to where it starts, sets its level against the voice, and fades the end.
- It keeps every sound in the `sounds` folder of your Hasami folder. The same words are never made twice.
- Words can miss. Listen before you post: a made sound can be close but not right. Change the words in a note and make it again.
