# Voice-over: writing for the ear, and delivering it

How a narration sounds decides whether a video made from words feels made by a person. Starting points; the person's own recording, references and lessons win.

## Writing for the ear

(The line rules for scripts are in SCRIPTING.md; these are the parts that are about sound.)

- **One breath, one thought.** A sentence a narrator cannot say in one comfortable breath is too long. Starting value: under about 20 words, most of them under 12.
- **Put the new thing last.** The end of a sentence carries the stress in English. "It heats the water" stresses *water*; write the sentence so the word that matters is the last one.
- **Short sentences are beats.** After one or two longer sentences, a short one (five words or fewer) lands like a cut: a turn, a reveal, a punch. Vary the rhythm; do not alternate mechanically.
- **Numbers the way they are said.** "Two point four billion", not "2.4B". Round when the exact figure adds nothing.
- **No visual punctuation.** Brackets, slashes, lists and headings do not survive being read aloud.
- **Name things before "it".** An unclear "it" or "they" loses a listener for the rest of the sentence.

## Pauses

- A pause is a structure mark, not decoration: just before a reveal, after a number the viewer must take in, before the payoff.
- **Starting values:** 0.3 to 0.8 s, two to four in a 30 to 60 s short, none inside a sentence. In Hasami's scripts a pause is written `[pause 0.6]` on its own between two sentences.
- The picture and the music keep moving through a pause (SOUND.md: the bed swells into it). A pause with a still picture and a flat bed is dead air.
- Break it when: a comedy beat needs a longer hold, or a calm, meditative style wants room. Measure the references' gaps and match them.

## Pace

- **Starting value:** 150 to 185 words a minute for a short explainer; 130 to 160 for long form; slower (110 to 140) for awe, scale and space; faster for news and lists.
- Change speed inside the video: a little slower and lower for the payoff and for anything the viewer must picture, a little faster through a list or a setup.
- The style's `pace.words_per_minute` and the references' measured words a minute override these numbers.

## Stress and tone

- Mark one or two key words per sentence for stress (they usually match the caption emphasis). A narration that stresses everything stresses nothing.
- **Talk to one person.** "You" and "your", contractions, plain words. A narrator who sounds like an announcer gets skipped.
- The tone follows the chosen feeling: curious for "oh, that's how it works", hushed for awe, quick and dry for news, warm for a story.
- Never claim experience the narrator does not have. A generated voice must not say "when I first tried this".

## Choosing a voice

- Your own recording beats any generated voice: it is the most human, and it is yours. Name it `narration` and Hasami uses it.
- A generated voice: pick one whose natural pace and pitch suit the feeling, and keep the same voice across a series so the channel has one sound.
- Only use a voice you have the rights to. Never clone a real person's voice without their recorded consent.

## The finish on a voice

- Clean, close and dry first: no room echo, no music under the raw recording.
- A light finish (gentle compression, a high-pass under about 80 Hz, a touch of presence) makes a voice sit forward. Hasami applies a light one to generated voices.
- The voice is the loudest thing in the mix, always (SOUND.md).

## When to throw this out

A character voice, a poem, an ASMR piece, a deliberately flat or robotic voice as a style choice. If the references do it, the references win.
