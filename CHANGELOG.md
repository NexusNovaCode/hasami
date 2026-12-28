# Changelog

## 0.1.2 (2026-12-28)

- The real thing in the picture. When a story shows something people know by sight (a painting, a photograph, a map), the real one is on screen, never a stand-in. Add your own file, or Hasami finds a public domain picture through Wikipedia and Wikimedia Commons. In a filmed story it hangs in a frame, is carried or lies on a table, and a clip of yours can play on a screen. Turn the search off with `"pictures": { "find": false }` in `config.json`.
- A note on a filmed story films only the shots that changed, not the whole film again.
- People in filmed stories move more naturally. They walk to a place, set off and stop with weight, turn their whole body the short way, and no longer slide or jump to a new spot in the middle of a shot. Something big, like a painting, is held in two hands and moves with the body instead of passing through the legs. A shot where somebody slides, or carries a big thing in one hand, is sent back for repair before filming.
- The first shot of a filmed story is something happening, not somebody standing there, and famous things have their real size.
- Laws instead of a list of situations. Whatever a story asks for, Hasami now measures the same few things on every frame of a filmed story before it is filmed: nobody and nothing jumps, nothing hangs in the air, nobody sits on nothing or is left behind by what they ride in, people do not stand inside each other, whoever has something to do is in the picture, and the first shot is not somebody standing still. What breaks a law goes back for repair.
- A story can break a law on purpose: a ghost through a wall, atoms through gold. The AI says which thing, which law and why, and only that is let through.
- It also measures whether people are big enough to read on a phone, whether the picture is ever left empty, and whether there is a world behind them.
- Vertical films are brighter. The soft dark corners were made for a wide picture, so a tall one lost almost half its light at the top and the bottom and had a bright dome in the sky.
- For each story the AI first writes down what every line shows and why, and works out the acts that are hard to get right, moment by moment. What cannot be done well is left to a cut.
- The AI now sees six moments of each shot instead of three, so it can judge movement and not only pictures.
- People can ride in and on things that move, and there is a bicycle. Wheels turn as far as they roll; before, a car's wheels stood still.
- A hand, a foot or a head never snaps to a place in the middle of a shot.
- A place on the ground may be given with two numbers, a shot can leave out a whole car, and when a film plan has a mistake the AI is told exactly which step it is in.
- Films with a busy main character can be built. The work doubled with every movement a person made, so somebody with a dozen of them never got ready.
- When the AI stops answering near the end of its repairs, the best film so far is made instead of nothing, and a used-up plan is called that and not "signed out".
- Asking for a first cut again in a project made from words makes a new video from the words. It used to cut up the old one as if it were footage.
- Videos come out much closer to the length you ask for. The script is measured before it is recorded, and cut when it runs long.
- Trees are trees. The AI was never told that Hasami can grow them (and grass, rocks, gravel and water), so it made them from balls.
- The camera is checked all through a shot, so it no longer slips through somebody between two looks.
- Doors stand in their doorways: a door given where its hole in the wall begins is moved to the middle of it.
- `hasami film look` and `hasami film apply` take a film plan written by hand or by your own agent, and film only the shots that changed.
- The README says exactly what Hasami fetches from the internet.

## 0.1.1 (2026-12-27)

- Videos made from words are now stories. The new default style, `story`, finds the person, the place and the strangest true fact in your subject, writes it to be told and not reported, and picks the best of eight titles. `explainer` is still there for "how does it work".
- Stories filmed with real people and places. With Blender (free) installed, `hasami film setup` has a story acted out: people who walk, look and hold things, in rooms and streets with real light. The AI looks at every shot and repairs it before filming. Without Blender, stories are drawn in the 3D room as before.
- Music you can hear. The music was often 20 dB or more under the voice; now both are measured and it sits about 10 dB under.
- Hasami looks for music by itself: a composed, public domain track that fits the story, from a catalogue of about 200, starting where a strong beat lands on the turn, and holding its breath just before it. `hasami music find "tense heist"` does it by hand. Turn it off with `"music": { "find": false }` in `config.json`. A music maker of your own can be plugged in.
- Real sounds without a sound maker: Hasami looks for a free recording of each, and for the air of each place. The library it asks allows ten new searches a day.
- A cold read for videos made from words: before the voice is recorded, a fresh AI that knows nothing about the subject hears the script once and says where it was lost or bored; those lines are rewritten once. It adds up to two short AI calls to a first version. Turn it off in a style with `"cold_read": false`.
- A free, more lively voice for people with an NVIDIA graphics card: describe the narrator in words and Qwen3-TTS makes it, on your computer (`hasami voice use qwen`).
- 3D scenes look much more real. Light comes from everywhere, so gaps and corners go softly dark. Things are made of real materials (brushed steel, copper, enamel, rubber, wood), objects can have up to 90 parts with screws, coils, gears and printed plates, and doors swing on hinges. Worktops, floors and tables are real scanned stone and wood.
- Small things stand on a table in a real room: `desk`, `workbench`, `home`, `bedroom`, `bathroom`, `garage` and `lab`. Soft panels of light shape them, metal shines like metal, and a photograph of the room sits dark and out of focus behind.
- A new place, `kitchen`: a fridge or a washer stands on the floor at its real size.
- Your own 3D models in scenes: `hasami models add <file.glb>`.
- Real sounds of what is on screen (a motor, a switch), made from words by a sound maker you install: docs/SOUNDS.md. Off until you set one up.
- One heavy job at a time: drawing scenes and making sounds wait for each other, also between two Hasami windows. Two at once could fill the graphics card and freeze the computer.
- A close-up shows what it is about. When a door or a wall stands in the way, the camera moves to an angle that sees it, or the wall turns to clear glass. A case that comes off to show the inside stays as clear glass, so its parts no longer hang in the air.
- When a real sound could not be made, the report says so.
- Fewer deep hits: a slow voice that rests after every sentence no longer gets a thud at each rest, only at its longest pauses.
- `hasami frames --cuts` shows the frames around every cut, so a flash or a jump is easy to see.
- The check points out a line said twice in a row (a false start the cut kept).
- Claude Opus 5.6 and Sonnet 5.6 for people using an Anthropic key, with a choice of effort. Long answers no longer time out, and an answer that was cut short says so.
- Stop now also stops transcription, voices and API calls.
- Talking to the editor while a first cut is being made can no longer reset the style.
- The app no longer prints the word "null" in the chat, the Files tab and the build panel. Faint text is easier to read, long style names fit the sidebar, and the top bar fits a narrow window.
- New guidance on how long a picture stays: hold what people would keep watching, move on from what they would not.
- Videos now come out in standard video range (limited, BT.709). Before, a JPEG picture or screenshot in the edit made the whole video full range, and TikTok refused to post it.

## 0.1.0 (2026-12-08)

First version.

- Edit plan format (`edit.json`) and a renderer that turns it into video with ffmpeg: cuts moved off words, reframing to any shape, punch-ins and slow pushes, picture and video overlays, burned-in captions with accent words, titles, music ducked under the voice, sounds, loudness set to the style's target.
- Local transcription with word times (faster-whisper), with cloud transcribers as an option.
- The notes loop: notes pinned to moments, revisions made from them, and taste notes saved as lessons in the style.
- Styles as folders (`STYLE.md`, `style.json`, `LESSONS.md`), five starter styles, references measured for cut rate, pace and loudness.
- A finish check with findings linked to the craft canon.
- Providers: Claude Code, Codex CLI, Gemini CLI, OpenCode, Antigravity, Ollama, and Anthropic, OpenAI-compatible and OpenRouter API keys. A baseline cut when no AI is connected.
- The local app, the command line, and a skill for coding agents.
- Videos from words alone: a script, a voice (the computer's own, your recording, or a voice service), and scenes drawn from a kit of fourteen types and recorded through Chrome or Edge. `hasami scene` records any web page that draws by time.
- Notes about a stretch of time or a marked part of the picture, one-tap "love" and "do not like" reactions, and a time estimate when notes are sent.
- Pictures for models that can see: frames of the footage, the cut, and the frame each note is about.
- A tools list (`hasami tools`, Tools in the app) with a setup request to hand to your own AI; you can add entries of your own.
- A natural voice: `hasami voice setup` installs Kokoro (open, local, free); ElevenLabs, Fish Audio, Google Cloud and OpenAI voices with your own key; held silences in a script; a light finish on every generated voice.
- Scenes are shot in a lit 3D room (three.js, vendored): depth of field, motion blur, haze, shadows, and real objects with labels that point at them. The explainer style's pace is measured from finished videos.
- Sound design for videos made from words: recorded-quality whooshes, swishes, pops and ticks from earshot (MIT, made by code), a different variant for each video, placed from what happens on screen.
- Music out of the box: four CC0 beds picked by the style's mood, never the same as your last two videos, about 10 dB under the voice. Your own music file always wins.
- A realistic look for scenes in a room: real scale, the camera at eye level, a dark dressed kitchen, soft contact shadows, haze and depth of field.
- House looks (cinematic explainer, talking head with animations, documentary), any shape (vertical, wide, square), a palette chosen per video, and knowledge of platforms and of what makes a video feel made by a person.
- Gemini voices as an option, and Hasami as an app with its own icon (`hasami app --install`).
- A new look for the app: a chat-style welcome where you describe the video, drop footage or add a reference; a sidebar with your videos and styles; a Files tab that sorts footage, pictures, sound, references and versions.
- Your own command as the editor, references by link or creator name, a brand colour and logo in the style, and EDL export for Resolve and Premiere.
- Plan first: a new video opens a conversation. The editor proposes a plan (title, length, beats) beside the chat, and builds only when you say go or press Build it. A microphone on the home box and in the chat.
- Pick the AI, the model and the effort from any chat bar. Antigravity and Codex list the models your account has; Claude Code offers Opus, Sonnet and Haiku.
- Pause the video and type: the note box takes focus, Enter pins the note to that moment, Esc plays on.
- Videos from words show the thing itself. The editor builds the object a line is about from simple parts (a microwave, a pump, a phone's insides), stands it where it lives (a kitchen counter, a desk), lifts the case off on the word "inside", lights up the part being named, and runs dots along whatever flows. A magnified cell shows molecules jostling, turning and heating up. Labels sit on pills with a leader to the part, and a model or a magnified view says so on screen.
- The camera works like a film crew's: a shot size and one reasoned move per shot (push in, pull back, arc round, track, tilt), starting already in motion and settling on the line's key word. Two shots of the same thing always differ by a size or 30 degrees, and the same move never runs three times in a row. The check warns when pictures repeat or plain text takes over.
- A music bed made in code when you add no music: a slow minor progression, a drone and a soft pulse that drops out in each pause the narrator takes. Each pause gets a low hit; cuts between two text scenes stay quiet. Captions in the explainer style sit at the top on a dark band, clear of the platform's buttons.
- Built-in methods the editor reads before it plans: hooks, open loops and payoffs (`knowledge/RETENTION.md`), writing and delivering a voice-over (`VOICE.md`), sound effects, music and loudness (`SOUND.md`), camera, animation and look (`MOTION.md`), captions (`CAPTIONS.md`). They are starting points: each says when to break it, every number is a starting value, and your notes, `LESSONS.md`, style and references outrank them (`knowledge/README.md`). A style can change the camera director, which cuts get a whoosh, the pause hits, the score's mood, the honesty tags and the scene checks.
