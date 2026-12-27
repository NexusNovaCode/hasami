# Real sounds, made from words

Hasami already places whooshes, clicks and hits. A scene can also ask for the real sound of what it shows: a motor starting, a switch clicking off, a door closing. For that you need a **sound maker**, a program that turns words into sound.

**Hasami ships no sound maker.** You (or your agent) install one and tell Hasami how to run it. Without one, those sounds are left out and everything else works the same.

## The one we use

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

## Any other maker

Hasami runs your command once with `{list}`, a file like this, and the command writes each `out` as a sound file:

```json
[{ "out": "C:/temp/0-0.wav", "prompt": "a fridge motor starting with a soft thunk, close recording, dry", "seconds": 2, "seed": 11 }]
```

`{hasami}` is this repository's folder.

## What Hasami does with them

- It cuts each sound to where it starts, sets its level against the voice, and fades the end.
- It keeps every sound in the `sounds` folder of your Hasami folder. The same words are never made twice.
- Words can miss. Listen before you post: a made sound can be close but not right. Change the words in a note and make it again.
