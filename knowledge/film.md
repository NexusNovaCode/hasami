# Filming a story

The narration is acted out: real places, people who do what the line says, a camera that moves for a reason. You write a plan as JSON; Hasami builds it in Blender and films it. You never write code.

## Directing

1. **Write each line as a moment a camera could film**: who is where, what do they do, on which word. "Crowds came to see the empty wall" is people standing before four hooks, never a chart.
2. **8 to 15 shots of 2 seconds or more**, in as few places as the story has. A place comes back when the story does: name it again and only add its new shots.
3. **Everything lands on its word**: `{"when": "the handle"}`. Two cues closer than 2 seconds are one shot.
4. **The end returns to the opening place with one thing changed.**
5. **The subject sits in the middle two thirds**, never at an edge, and nothing important in the bottom quarter: captions go there. In a vertical picture a person is best at `lens` 40 to 65; two people stand close together.
6. **One strong colour belongs to the story's object**; everything round it is quieter.
7. **Light comes from something in the place** (a window, a lamp), with a bright side and a dark side. Put one large `soft` near the window side, a weaker one opposite, and a warm small one behind people so they leave the background. A place without lights is black.
8. **Shot sizes change**: wide to place us, medium for the act, close on the hand or the thing for the turn. Two shots of one thing differ by a size or by 30 degrees. The camera moves a little in every shot (`to` a step or less from `at`).
9. **People do something.** The first shot is an act already under way: a hand reaching, somebody checking that nobody is watching, a door giving way. Never somebody standing and looking. In a shot, a person does one thing after another as a real one would: glance round (`look` at one side, then the other), step up (`go`), reach (`touch`), take it (`hold`), leave (`go`). Walk in, crouch, look at the thing, turn to each other. A person only standing looks like a dummy: give them `look`, and a movement that fits. Nobody resembles a real person, whoever the story is about. Cast by the story's time and place; where it does not say, mix the cast as a real street is.
10. **Every number or word on a sign is true and in the script.** Better: none.

## Finding the picture

Do this for every line before you place a wall, and write the winner on the `board`.

Think of three pictures. **The plain one**: the thing itself, being done. **The closer one**: what it does to a hand, a face, one object. **The sideways one**: seen through a doorway, by somebody who should not see it, as what is left behind afterwards, as the thing that is missing. Take the one a viewer would describe to a friend the next day, that can be built from what is listed below. Neighbouring shots never use the same idea, and one shot in the film should be something they have not seen before.

What a line says, and pictures that have worked for it:
- **Time passes**: the same frame twice with one thing changed; the sun crossing the floor (`spin` a sun, `ease` line); a cup that was full; clock hands (`run_clock`).
- **A number**: that many things in the room, laid out, or arriving one after another (`each`). Never a chart.
- **A feeling or a decision**: a small act of the body. They put the pen down. They stop in the doorway and turn round. A hand that nearly takes it.
- **A crowd or a whole country**: one person in front and four behind, seen from among them.
- **Something enormous** (a ship, a storm, a war, a planet): one person at the edge of it for scale, then the thing.
- **Something too small or too hidden to see** (inside a machine, under the ground): bring it out on a table under a lamp, large, with hands round it; or cut the wall away with `hide`.
- **Somebody finds out**: we see their face first, then what they see.
- **An animal, a creature, a battle, a real famous face**: the kit has none, and a stand-in made of boxes looks like a toy. Show what it leaves and does (a door that shakes, a broken fence, people who step back, a shadow, an empty chair), or a real picture in a frame or on a sheet. Say so in "asks" when a clip of theirs would be better.
- **Another century**: clothes are nearly modern, so the time is told by the light (candles, lanterns), the materials, the cars, and by framing hands, backs and silhouettes. Nothing modern in the frame.
- **Something imagined** (the future, a legend, a dream): the same rules. It is a real place with one impossible thing in it, lit as if it were true.

## The things nobody has done here before

A story can ask for anything: she gets into a car, he boards a plane, they row across a lake, a horse cart turns over. There is no list of those and you do not need one. Each is made of the same few laws, and Hasami measures them on every frame.

1. **Touch.** What a hand, a foot or a seat is on, it stays on, also while that thing moves. Give the target as the thing itself (`{"ref": "wheel"}`), not as a point, when the thing moves.
2. **Weight.** Everything rests on something, is held, or falls (`drop`).
3. **Solid.** Nothing goes through anything. There is a way round, or a door that opens first.
4. **No jumps.** Within a shot everything takes time: a hand at least 8 frames, a turn 15, a step half a second.
5. **Cause.** A thing moves because a hand, an engine, wind or gravity moves it, and the picture shows which.
6. **Together.** Whoever is in or on something goes with it: `p.ride(thing)`, once, while it stands at its first place. Everything they do is then given as if it still stood there. Wheels turn by themselves.

For every shot with an act that is not simply walking, standing, sitting, talking or taking, write `how` on the board before you build it: the act cut into its moments in order, and for each what touches what, what carries the weight, and what moves because of it. Getting into a car: she stands beside the door; the hand is on the handle; the door swings out; the hand stays on its edge; she turns her back to the seat; cut; she sits inside, the door shuts.

Then choose what to show. **A cut is the oldest trick there is.** If one of those moments cannot be done well with the calls below, do not fake it: show the moment before and the moment after, a detail (the hand on the handle, a foot that leaves the ground), the shadow, or somebody's face who sees it. Two honest shots beat one that looks wrong. One mistake is all a viewer remembers.

**Unless the story means it.** A ghost walks through the wall, atoms pass through a sheet of gold, a man vanishes, a cup floats in space. Then break the law, and say so: `meant(thing, law, why)`, with law one of solid, jump, weight, cause, together, still, and why in the words of the story: `{"call": "meant", "args": [{"ref": "ghost"}, "solid", "the narrator says she walks through the wall"]}`. It frees that one thing from that one law and nothing else. Only when the script or the person asks for it, never to silence a fault. And make it look meant: everything round it keeps the laws, the light or a face reacts, and the camera gives it time.

Inside a car or a cabin, build only what the camera sees: a seat, a wheel in the hands, a window edge, and let the world outside move past.

## True to the body and to the world

Every one of these has spoiled a film. They cost nothing to get right.
- **A cause comes before its effect.** The hand is on the handle (`touch`) before the door moves, stays on it while it moves, and the door starts shut. The lamp goes on when the finger is on the switch. Somebody turns because there was something to turn to.
- **Weight.** One hand carries what a hand can (a cup, a book, a key). Anything wider than 0.4 m is taken with `hold`. What is let go falls with `drop`; it does not float down with `move`.
- **Nobody is in two places.** Somebody is where their last movement left them, and a run goes on until the next one begins. In a shot people walk (`go`); they are only put somewhere (`play` with `at`) on the frame where a shot begins. At 1.2 metres a second a walk covers two and a half metres in a two second shot: start it before the cut if they must arrive.
- **The camera sees the act.** Before you write a shot, say where the hand is, where the thing is and where the camera is. The hand, the thing and the face, or at least two of the three, are in the frame, and no back or door is between. Stand to the side of a person at a door or a table, not behind them.
- **Everybody has room.** Two people stand 0.7 m apart or more, unless they touch. Nobody walks through a table: give `go` a point to pass on the way round.
- **A phone is small.** In most shots one person fills half the height of the picture or more, and every third shot is closer: a face, a hand, a thing. A wide shot is for arriving somewhere, once.
- **We know who it is about.** The first time the main person is seen, we see their face, nearer and better lit than anybody else. They keep the same clothes.
- **The world goes on.** A road has a verge, fences, trees, houses far off, wheel tracks, somebody else on it; a room has what its owner left lying about. Something close to the lens, the act in the middle, something far. A flat ground under an empty sky looks unfinished.
- **The picture is never left empty.** When somebody walks out of it, cut while they are still in it.
- **Everyone staged is seen, and everyone seen does something.** People in the back shift, look round, step aside. Give them different movements and different starts (`skip`), or they move like one person.
- **Real sizes.** A door 2.04 m, a table 0.75, a chair seat 0.45, a cup 0.09, a letter 0.22 wide.

## The world

Metres. Up is z. From above, north is +y and east is +x. `turn` and `face` are compass degrees: 0 north, 90 east, 180 south, 270 west. Things that stand take the middle of their underside as `at`. A room open to the south (`"open_to": "S"`) is filmed from the south, camera at a negative y looking north, and people who face the camera face 180. Thirty frames a second. A person is about 1.75 high, eyes at 1.62; a camera at eye height is z 1.5.

## The plan

```json
{ "places": [
  { "place": "gallery", "mood": "mid", "grade": ["muted", 0.5], "air": "large museum hall ambience",
    "make": [
      { "call": "room", "as": "rm", "args": [[7, 6, 4.2]], "with": { "walls": {"call": "M", "args": ["paint", "#6b2f2a"]}, "floor": {"call": "M", "args": ["parquet"]}, "open_to": "S", "cornice": true } },
      { "call": "frame", "as": "small", "args": [{"on": ["rm", "N", 3.5, 1.3, -0.01]}, 0.6, 0.8, 180] },
      { "call": "actor", "as": "thief", "args": ["wood_male_01", 1.6, [0.3, 1.4], 0] },
      { "call": "thief.play", "args": ["m_idle_look_around_01", 1] },
      { "call": "thief.look", "args": [[0, 2.9, 1.6], {"when": "one small painting"}] },
      { "call": "appear", "args": [{"ref": "small"}, 1, {"when": "lifts it"}] },
      { "call": "soft", "args": [[-2.6, -1.5, 3.4], [0, 1.5, 1.4], 1.6, "#ffe6c4", 160] },
      { "call": "soft", "args": [[2.8, 1, 3.2], [0, 1.5, 1.2], 1, "#a9c0e0", 45] }
    ],
    "shots": [
      { "name": "hook", "on": "start", "at": [0.5, -2.6, 1.6], "look": [0.1, 2, 1.45], "to": [0.4, -1.9, 1.55], "look_to": [0.1, 2, 1.45], "lens": 42, "f": 4 },
      { "name": "hands", "on": {"when": "lifts it"}, "aim": {"at": {"ref": "thief"}, "part": "bust", "side": 215, "up": 6, "fill": 0.55, "lens": 60}, "f": 2.8 }
    ],
    "sounds": [ { "on": {"when": "lifts it"}, "say": "a wooden frame scraping off a metal hook", "find": "wood scrape", "seconds": 1.2, "level": -12 } ] }
] }
```

A shot lasts until the next one starts, whatever place that is in. The first is `"on": "start"`.

**Values.** A number, text, a list, or one of: `{"when": "words the narrator says", "nth": 1, "plus": -0.3}` (a frame; `plus` in seconds), `{"sec": 3.2}`, `{"last": true}`, `{"ref": "name"}` or `{"ref": "name.part"}` (something made earlier with `"as"`; `{"ref": "dave", "part": "eyes"}` is a spot on a person: eyes, head, chest, hand.R), `{"on": ["rm", "N", along, height, -0.01]}` (a point on a room's wall, `along` from its left end as seen from inside), `{"call": ...}` (made on the spot, such as a material), `{"keys": [[frame, value], ...]}` (over time), `{"picture": "file.png"}` (a real picture as a surface, by its file name or its name in "pictures"), `{"clip": "file.mp4", "from": frame}` (footage playing on a surface: a television, a cinema screen). The words in `when` must be exactly what is said, one to three of them, digits as the timing list shows them.

**Many of a thing**: `{"each": ["x", "t"], "in": [[-1, 170], [0, 185], [1, 178]], "do": [ {"call": "chair", "args": [[{"var": "x"}, 1, 0], {"var": "t"}]} ]}`. **A group to hide**: `{"group": "truck", "do": [...]}`, then `"hide": ["truck"]` in a shot. `hide` also takes names given with `"as"`.

## What can be called

`name(settings=their default)`. Required ones come first, in `args`; the rest go in `with`.

**Places.** room(size, walls, floor, ceiling, doors=[[wall, along, w, h]], windows=[[wall, along, sill, w, h]], skirting, cornice, open_to) · wall(a, b, height=2.8, m, thick, holes) · door(at, turn, w=.86, h=2.04, kind=panel|plain|steel|cell|glass, m, open=0, hand=L|R, knob=true) parts: leaf · window(at, turn, w, h, panes=[2,3], m, pane) · stairs(at, turn, steps=12) · street(length=60, width=7, at, turn, pavement, wet) · building(at, size=[12,8,12], turn, floors, bays, m, lit=.15, shop) · skyline(distance, turn) · land(size, height, m) · hills(distance, height, color) · sea(size, waves) · rails(a, b) · fence(points, h, kind)

**What grows and lies there.** tree(at, h=7, kind=bare|leafy|pine, seed) (never a ball on a stick; another `seed` is another tree) · tufts(n, [x0, y0, x1, y1], h=.22, color) grass near the camera · rock(at, r=.4, seed) · gravel([x0, y0, x1, y1], n=4000)

A window or door in a wall needs both: the hole in `room` and `window(...)` or `door(...)` at `{"on": [rm, wall, along, sill, -0.09]}` with the turn that faces into the room (north wall 180, west wall 90, east wall 270). The hole is measured to its left edge, the door or window to its middle: a hole at 1.55, 0.9 wide, takes a door at 2. A door is shut until it is turned, and it is turned from its own turn, not from 0: a door made with turn 180 opens towards its front with `spin(leaf, [[835, 180], [870, 255]])` and away from it with 105 (the other way round with `hand: "R"`). Seen from the side it faces, `hand` L has the hinge on its left. The knob is 1 m up, 6 cm in from the free edge; make your own and pass `knob: false` when somebody takes it off.

**Furniture and things.** table(at, size=[1.4,.8,.75], turn) · desk(at, turn, size) · chair(at, turn, kind=wood|office|metal|arm) · bed(at, turn) · shelf(at, turn, size, levels, fill=books|boxes|files|bottles) · cabinet(at, turn) · cushion(size, at, m, turn) · cup(at) · bottle(at) · book(at, turn, size, color) · papers(at, n) · papers_block(at, size, high) · document(at, [lines], turn, size, flat, title) · frame(at, w, h, turn, inside, m) · wheel([x, y], r, turn) (attach it to a cart, a pram, a barrow) · bicycle([x, y], turn) · clock(at, turn, time) · run_clock(clock, keys) · telephone(at, turn) · microphone(at, turn, kind) · console(at, turn, w, h, screens) · crate(at, size, turn) · barrel(at) · radiator(at, turn) · suitcase(at, turn, color) (at is its handle) · television(at, turn, screen, w) · washing_machine(at, turn) · torch(at, turn) · car(at, turn, kind=1930|1950|1970|modern|van|truck, color, lights) · service_van(at, turn, color) · train(at, turn, kind) · ship(at, turn, length, kind) · plane(at, turn, kind) · planet(at, r, kind)

**The real thing.** artwork({"picture": "mona-lisa"}, at, high, turn=180, edge=.07) hangs or holds a real picture at its own proportions. `at` is the middle of its LOWER edge, as for a frame: one metre high with its middle at eye level hangs from 1.0, one standing on a table is at the table's top. `turn` is the way its face looks, 180 on a north wall. Use it for a painting (gilt frame), a photograph or a poster (`"edge": 0`). Its back is bare wood. It can be carried, moved and made to appear like any other thing. **A thing the story is about that a viewer knows by sight must be the real one.** Name it in `"pictures"`, hang it with `artwork`, and give it a clear moment, lit and unblocked, before anything happens to it. A dark panel or an empty frame in its place ruins the film. Make it its real size: the Mona Lisa is 0.77 m high, not a wall poster. So do blank frames on the walls of a museum or a home: hang real pictures there too, or none. Paper, screens and posters take a picture too: sheet(w, h, at, {"picture": "map"}). Never put a real person's face on an actor.

**From the libraries** (names below, exactly): model(name, at, turn=180, high, long) · surface(name, look, size, color) (a photographed material, `size` metres across, for walls and floors) · skyphoto(look, power, turn, seen)

**Shapes**, for what nothing else gives: box(size, at, m, turn, bevel) · rod(a, b, r, m) · ball(at, r, m) · lathe([[radius, height], ...], at, m) · pipe(points, r, m) · sheet(w, h, at, m, turn, flat) · slab(outline, thick, at, m) · words(text, at, size, m, turn) · clone(thing, at, turn) · scatter([things], n, [x0, y0, x1, y1]) · attach(child, parent) · drape(w, d, at, m, over=[things])

**Materials.** M(kind, color): plaster, paint, wood, planks, parquet, carpet, cloth, leather, paper, porcelain, plastic, chrome, iron, brass, concrete, brick, tile, glass, rock, corrugated · mat(name, kind, color, wear, dirt, rough) · glow(name, color, power) · glass(name, color) · water(name, color, waves) for a pond, a river or a puddle on a `sheet`

**Light and air.** sun(turn, height, color, power=3, soft) comes from that compass direction · soft(at, look, size, color, power) 20 to 160 indoors · spot(at, look, angle, color, power) · bulb(at, color, power) · lamp(kind=pendant|desk|floor|bulb|tube|wall|street|lantern|candle, at, turn) · sky(kind=black|night|dusk|dawn|day|overcast|storm, power) · haze(density) (slow: only where a beam matters) · far(color, start, depth) · rain(area) · snow(area) · dust(area) · smoke(at, height). `mood`: night, dark, dim, mid, bright. `grade`: muted, warm, cold or none, with an amount.

**Things that happen.** move(thing, keys of places, ease=smooth|line|fall|stop) · spin(thing, keys of degrees, axis) (a door swings from its own `turn`) · grow(thing, keys) · drop(thing, frame, to) · fade(light, keys) · flash(glow material, keys) · appear(thing or [things], frame, gone frame) · roll(car, keys of places). Wheels turn as far as they roll, whatever moves the thing they are on. `move`, `spin` and `appear` on a dict of parts take `.all`: `{"ref": "van.all"}`.

**People.** actor(name, height, [x, y], face). Then, on their name:
- What a person wears is fixed: read their description and pick the one nearest to what the narrator says.
- `play(movement, start, at, face, skip, speed)` a movement from a frame; it goes on until the next. Walks cover their own ground: about 1.2 m a second, straight ahead. `at` and `face` put them somewhere at that frame.
- `go(walk, [x, y] or [[x, y], [x, y]], start, face, speed, then)` they walk there from where they are, turning the way they go, and stand there facing `face` with the movement `then`. This is how people change place in a shot. `play` with `at` puts them somewhere at once: only at a cut, or it looks like sliding.
- `ride(thing)` they are in or on something that moves, and go with it. On a bicycle that is all: `rider.ride` with `{"ref": "bike"}`, then `move` `{"ref": "bike.all"}` with `ease` line, and they sit, hold on and pedal. In a car, a boat or a train: put them on their seat first, then `ride` with `{"ref": "car.all"}`.
- `hold(thing, start, stop, high, turn)` anything too big for one hand (a painting, a box, a tray): they reach for its sides, take it at `start` from where it is, and it stays in front of them, clear of their legs, while they turn and walk. Stand them within 0.55 m of it, facing it. `carry` is for what fits in one hand.
- `look(point or {"ref": "other", "part": "eyes"}, start, stop)` the head turns there
- `touch("R", point, start, stop)` a palm on a spot within reach (0.6 m of the shoulder)
- `carry("R", thing, start, stop, at, turn, hang)` a thing goes with a hand
- `grip("R", "open|relaxed|hold|grip|fist|point|pinch", start)` · `bend("back", start, stop, over, forward, left, round)` · `eyes_shut(start, stop)` · `lie([x, y], head, on, start)`

A sitting movement needs a chair under it: put the person at the seat's middle, facing as the chair does. `m_` movements are for men, `f_` for women.

## Shots

`at`, `look` (where the camera stands and what it looks at), `to`, `look_to` (where they end), `lens` (24 wide, 40 to 50 natural, 85 close), `f` (2 blurs the background, 8 almost nothing), `focus` (a point or a person), `hide`, `roll`, `via`. Or `aim`: `{"at": thing or person, "part": "full|waist|bust|face|hands", "side": compass side the camera stands on, "up": degrees, "fill": 0.1 to 0.9 of the height}` instead of `at` and `look`.

## Sounds

`air` on each place is its background: two to four words. `sounds` are the real sounds of what is seen: `on`, `say` (the sound with its shape), `find` (two plain words to search a free library with), `seconds`, `level` in dB against the voice (-10 to -16 for a hit in a pause, -22 to -26 under words). Three to six in the whole film.
