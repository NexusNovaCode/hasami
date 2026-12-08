# Motion: camera, animation, light

How designed scenes, 3D shots and motion graphics move and look. Methods with starting values; the style's `scenes` settings, the references and the lessons override them.

## Before a shot: questions to answer

1. **The one idea** the viewer gets in the shot's first second.
2. **The subject**, and whether a real model or picture of it exists. Never build a hero person, animal or hand from simple shapes: use a supplied model or picture, or a treatment that hides the gap (a silhouette, a statue).
3. **The hero moment**: the one frame that would work as a still. Check it first.
4. **Where it is**: what is behind and around the subject, so it never floats in a void.
5. **The light**: where it comes from, and its colour.
6. **The one camera move, and why**, as numbers ("push in a quarter closer", "arc 30 degrees"). "Slow" cannot be checked.
7. **The words**, and the spoken word each one appears on.
8. **Does it make sense in the world?** For every element in the frame (a label, a screen, a picture): where is it, what puts it there, what lights it. An element with no answer does not go in.

## The camera, as a crew uses it

| Practice | Why | Starting value |
| --- | --- | --- |
| **Coverage in sizes**: wide (where), medium (what), close (which part), insert (the detail) | Each size answers a different question; the cut between sizes keeps attention | hook: medium or close; introduce: wide; a named part: close or insert; payoff: wide |
| **The 30-degree rule** | Two shots of the same subject less than 30 degrees apart and the same size read as a jump cut | change the size by a step or turn 30 degrees or more `craft` |
| **The 180-degree rule (the line)** | Screen direction flips if the camera crosses the subject's line between cuts | stay on one side; cross only on screen, by moving round the subject `craft` |
| **Motivated moves only** | A move without a reason is decoration | push in on a discovery; pull back for a reveal or an ending; truck (track) along what moves; tilt to follow what rises or falls; arc round an edge to show what is behind; crane up for geography |
| **One move per shot, never the same move three times running** | Repeated moves read as one long shot | the next shot takes the next move its beat allows |
| **Cut on motion** | A cut from a dead stop to a dead stop is the one you notice | every move is already moving on its first frame and settles on the line's stress word, then keeps breathing slightly; it never freezes |
| **Pace follows the line** | The picture moves at the speed of the explanation | quick (a setup, a list): settles at 70 % of the shot; normal: 85 %; slow (a mechanism built step by step): the whole shot; calm (the payoff): settles at 60 % and holds |
| **Match cuts** | A jump in place feels inevitable when shape, colour or motion carries across | plan them: the end of one shot rhymes with the start of the next |

Hasami's director applies these on its own for the built-in 3D scenes (`src/direct.js`). A scene's `view` overrides it; a style's `"scenes": { "camera": false }` turns it off, and `"camera": { "min_turn": 45, "roles": { ... } }` changes its choices.

## Animation

The principles of animation (Thomas and Johnston, *The Illusion of Life*) as they apply to graphics. `craft`

- **Ease every move.** Nothing starts or stops at full speed. Ease out for what arrives and settles; ease in and out for what travels; ease in for what leaves. Linear motion reads as a machine.
- **Overshoot and settle.** What lands goes a little past and comes back (a small overshoot, not a bounce).
- **Anticipation.** A small wind-up before a big move tells the eye where to look.
- **Stagger, never all at once.** Elements arrive one after another, each on its word. Starting value: 60 to 160 ms apart.
- **Exits are shorter than entrances.** Starting value: an entrance 0.35 to 0.6 s, an exit 0.2 to 0.3 s.
- **Never frozen.** Every scene drifts slowly; a finished scene that stops dead reads as a glitch.
- **One clear change per shot.** A part lights up, a case comes off, a line draws. A camera move alone holds the eye but does not renew attention.
- **Check the middle.** Look at a moving line or arrow halfway through its move, not only at the end.

## Look

| Rule | Why |
| --- | --- |
| **A dark scene is a lit dark**: a tinted backdrop, haze, a floor that gives contact, one clear light direction | A flat black void gives no depth cues; the object reads as a model, not a thing in a place |
| **One motivated key light**, a rim to separate the subject, a little fill | The eye goes to the brightest, highest-contrast point: make that the subject |
| **A real place for an everyday thing** | A microwave on a worktop is believable; the same microwave in a void is a diagram |
| **Texture and wear**, slightly rounded edges | Perfectly clean, sharp surfaces are what make computer graphics look fake |
| **No even glow** | A uniform halo looks cheap and flattens the form; bloom only on what is truly bright |
| **Depth of field and motion blur**, but the subject stays sharp | A frame sharp from edge to edge is the biggest CG tell; a blurred subject is a mistake |
| **Honest scale**: a model says "simplified model", a magnified view says "magnified" | The viewer trusts a picture that tells them what it is |
| **Labels are part of the scene**: a dot on the part, a leader, the words on a pill, inside the frame at the shot's start, middle and end | Labels that drift off the edge mid-move, or sit on the wrong object, break the explanation |
| **Readable at phone size** | A subject lost in black is not moody, just missing |

**Fixing a frame that looks wrong**, in this order (the cause is usually earlier than it seems): composition, then light, then materials, then atmosphere, then the finish (bloom, grade, grain). The finish polishes a good frame; it cannot rescue a bad one.

| It looks like | Usual cause | Fix |
| --- | --- | --- |
| a video game or a demo | sharp edges, even light, a black backdrop | rounded edges, one strong key with shadow, a lit backdrop with haze |
| flat, no depth | front light, everything sharp | key from the side or behind, a rim, shallow focus, something near the lens |
| floating objects | no contact | a contact shadow or a reflective floor |
| busy, nowhere to look | everything equally bright | dim all but the subject; remove things |
| unreadable text | small, thin, low contrast | bigger and heavier, a dark plate behind it |
| nothing happens | only the camera moves | add one change in the scene |
| too fast to follow | too many events for the length | cut events; give each its own half second |

## When to throw this out

A deliberately flat, graphic, collage or hand-made style; a reference that uses hard cuts on still frames; a style built on chaos and speed. Match the references: they are the taste.
