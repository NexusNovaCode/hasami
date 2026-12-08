# Captions

Most short video is watched muted at least part of the time, so captions are part of the picture, not an extra. Starting values; the style's `captions` settings, the references and the lessons override them.

## Grouping

- **Short groups that follow the voice.** Starting value for short form: one to four words, about 20 characters at most, one line (`captions.max_words`).
- **Break where the speaker breaks.** A new group on a pause over about 0.35 s and at the end of a sentence. Never split a name, a number or a phrase like "two point four billion" across groups.
- **Sentence captions** (long form, interviews, accessibility first): at most two lines of about 42 characters, broken at a natural phrase. `platform` (broadcast subtitle guides)

## Timing

- **Readable.** A group stays at least about 0.5 s; sentence captions no faster than about 17 to 20 characters a second. A group that would flash by joins its neighbour. `platform`
- **On the word.** Word-by-word captions appear as the word is spoken; a few hundredths of a second early is fine, late is not.
- **Every spoken word is shown,** and the video makes sense muted. A misheard name or number never reaches the screen: fix it in the plan (`captions.replace`).

## Emphasis

- One or two key words per group take the accent colour, never more. They usually match the words the voice stresses. (`captions.accent`, and `emphasis` in a plan.)
- Emphasis means something: the number, the name, the turn. Colouring every noun is noise.

## Look and place

- **Contrast first.** White or near-white words with a thin dark outline, or on a dark band (`captions.box`), so they read over any picture. Text against its background at 4.5 to 1 or better (WCAG). `craft`
- **Inside the safe area.** On a tall frame the bottom third holds the platform's buttons, description and progress bar, and the right edge its icons. Starting value: captions either in the upper band (about 12 to 22 % from the top) or just above the bottom third (about 65 to 75 % down, never lower: 75 % is the lowest line every platform leaves clear), 6 % or more from the left and 13 % from the right, where the buttons sit (`captions.y`). See PLATFORMS.md for each platform's zones. The scenes keep their subject clear of whichever band the captions use.
- **One family, heavy weight,** large enough to read on a phone at arm's length (starting value: 4 to 5 % of the frame height).
- **A small pop in** (a slight scale up) draws the eye to each new group; a style that wants calm turns it off (`captions.pop`).
- **Never on a face,** never on the key part of a diagram. A designed scene that already writes its line (a typed chat, a quote card) lets the caption step aside for it.

## When to throw this out

A style with no captions by choice (a music video, a film), sentence captions for accessibility-first or long-form work, or a reference whose captions are part of its identity (a typeface, a position, a motion): match it.
