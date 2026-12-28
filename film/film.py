"""Shoots a film. Runs inside Blender; src/film.js starts it.

    blender -b -q --factory-startup -P film.py -- <command> <film folder> [options]

look    quick pictures of every shot and a list of mistakes   --plan from above, in seconds   --shots a,b   --full
render  the real frames. Carries on where it left off   --quality fast|standard|best   --shots a,b
check   flicker, black frames, jumps, timing

From 3d-documentary by It's Renzo (its-renzo), MIT (LICENSE), changed: any frame shape, 30 fps, one library shared by
every film, films made from a plan (direct.py), and no narrator, captions or mix of its own."""
import bpy, sys, os, json, time, math, shutil, hashlib, traceback
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
FPS = 30
BEGAN = time.time()
LEFT = 3      # the exit code of a render that stopped at its time and has frames left
SLOWER = .85, 1.2      # what two whole films really took, against this estimate, with room on both sides
def say(*a): print(*a, flush=True)
def stop(msg): say('STOPPED:', msg); sys.stdout.flush(); os._exit(1)
def opt(a, name, default=None):
    if name not in a: return default
    i = a.index(name); return a[i + 1] if i + 1 < len(a) and not a[i + 1].startswith('--') else True
def film_json(root):
    p = os.path.join(root, 'film.json')
    if not os.path.isfile(p): stop('There is no film.json in ' + root)
    try: return json.load(open(p, encoding='utf-8'))
    except ValueError as e: stop('film.json is not valid JSON: %s' % e)


# ------------------------------------------------------------------ the film
def get_(root, a):
    """Find or fetch models, surfaces, skies, people and movements."""
    import fetch; q = [x for i, x in enumerate(a) if not x.startswith('--') and (i == 0 or a[i - 1] != '--size')]; kind = {'models': 'model', 'surfaces': 'surface', 'texture': 'surface', 'textures': 'surface', 'skies': 'sky', 'hdri': 'sky', 'people': 'person', 'persons': 'person', 'movements': 'movement', 'motion': 'movement'}.get(q[0], q[0]) if q else ''
    if kind in ('person', 'movement') and len(q) > 1: return people_(root, kind, q, a)
    if kind not in fetch.KINDS or len(q) < 2: stop('Say what: get "<film folder>" model find "wooden chair", or get "<film folder>" model ArmChair_01. The kinds are model, surface, sky, person and movement.')
    try:
        if q[1] == 'find':
            R = fetch.find(root, kind, ' '.join(q[2:])); [say('%-44s %-26s %s' % (k, z, t)) for k, t, z, _ in R]; R and not R[0][3] and say('Nothing there is called "%s". These only mention it, so most of them are something else.' % ' '.join(q[2:])); say('%d found at polyhaven.com. Fetch with: get "<film folder>" %s <name>' % (len(R), kind) if R else 'Nothing like that at Poly Haven. Try other words, or build it from the shapes in the kit.'); return
        names = [n for x in q[1:] for n in x.split(',') if n]
        for n, mb, d in fetch.get(root, kind, names, opt(a, '--size') or '2k'): say('GOT  %-40s %s%s' % (n, '%.1f MB' % mb if mb else 'was here already', '   real size %s m' % ' x '.join('%.2f' % (x / 1000) for x in d) if d else ''))
        if kind == 'model': import models, kit; kit.FILM['root'] = root; [say('     %s holds: %s' % (n, ', '.join(sorted(models._unpack(n)['pieces']))[:900])) for n in names if len(models._unpack(n)['pieces']) > 1]
    except (ValueError, ConnectionError) as e: stop(str(e))
def people_(root, kind, q, a):
    import rocketbox as R
    try:
        if q[1] == 'find':
            L, more = R.find(kind, ' '.join(q[2:])); U = R.unknown(kind, ' '.join(q[2:])); [say('%-34s %s' % x) for x in L]; L and U and say('%s in the library is called "%s". These come nearest.' % ('Nobody' if kind == 'person' else 'Nothing', ' '.join(U))); say('%d found in Microsoft Rocketbox%s. Fetch with: get "<film folder>" %s <name>' % (len(L), ', and %d more: add a word' % more if more else '', kind) if L else 'Nobody like that. Try other words: a profession, what they wear, man or woman' if kind == 'person' else 'No movement like that. Try one plain word: walk, run, sit, stand up, talk, listen, knock, door, newspaper, documents, work, wait, turn, crouch, phone, wave'); kind == 'movement' and set(' '.join(q[2:]).lower().replace(',', ' ').split()) & set('give gives giving hand hands handing pass passes take takes taking pick picks fall falls falling jump jumps jumping carry carries carrying point points pointing climb climbs climbing lie lies lying hold holds holding throw throws write writes writing sign signs signing pull pulls push pushes leap leaps dive dives tumble tumbles tumbling float floats floating fly flies swim swims swimming'.split()) and say('Nobody in the library gives, takes, carries, points, climbs or falls. Play a standing, sitting or walking one and add it: touch(), carry(), grip(), bend(), stand_on(), leap(). How: references/models.md, "Things people do that no movement has"'); return
        for n in [n for x in q[1:] for n in x.split(',') if n]: mb = getattr(R, kind)(root, n, **({'res': 1024 if opt(a, '--size') == '1k' else 2048} if opt(a, '--size') and kind == 'person' else {})); say('GOT  %-34s %s' % (n, '%.1f MB' % mb if mb else 'was here already'))
    except (ValueError, ConnectionError) as e: stop(str(e))
def build(root, silent=False):
    """Run scene.py."""
    bpy.ops.wm.read_factory_settings(use_empty=True); w = os.path.join(root, 'voice', 'words.json'); s = os.path.join(root, 'scene.py')
    if not os.path.isfile(w) and not silent: stop('No voice timing in ' + root + ': run prepare first')
    if not os.path.isfile(s): stop('There is no scene.py in ' + root)
    d = json.load(open(w)) if os.path.isfile(w) else dict(words=[], frames=240); d['words'] or say('NOTE  there is no narration yet, so this is ten silent seconds: good for trying a place, a model or a movement'); import kit, people, props, outside, models; models.forget(); kit.FILM.update(words=d['words'], frames=d['frames'], root=root, shots=[], sounds=[], notes=[], moves=[], meant=[], stage=None, col=None); people.CAST.clear(); people.HELD.clear(); props._M.clear(); outside._TREE.clear(); t = time.time(); src = open(s, encoding='utf-8').read(); cwd = os.getcwd(); os.chdir(root)
    try: exec(compile(src, s, 'exec'), {'__name__': 'scene', '__file__': s, 'ROOT': root})
    except Exception as e:
        tb = [q for q in traceback.extract_tb(e.__traceback__)]; mine = [q for q in tb if q.filename == s]; ln = mine[-1].lineno if mine else getattr(e, 'lineno', 0); lines = src.split('\n'); os.chdir(cwd); deep = tb[-1]; stop('scene.py line %s: %s: %s\n    %s%s' % (ln, type(e).__name__, e, lines[ln - 1].strip()[:300] if ln else '', '' if deep.filename == s else '\n    (inside %s line %d)' % (os.path.basename(deep.filename), deep.lineno)))
    os.chdir(cwd)
    try: kit.lay_out()
    except ValueError as e: stop(str(e))
    import render; json.dump(render.plan(), open(os.path.join(work(root), 'plan.json'), 'w')); say('BUILT in %.0f seconds: %d places, %d people, %d shots, %.1f seconds of film' % (time.time() - t, len({x.stage for x in kit.FILM['shots']}), len(people.CAST) + len(models.STAGED), len(kit.FILM['shots']), d['frames'] / FPS)); return kit.FILM
def work(root): p = os.path.join(root, 'work'); os.makedirs(p, exist_ok=True); return p
def pick(S, names):
    if not names or names is True: return S
    n = [x.strip() for x in names.split(',')]; bad = [x for x in n if x not in [s.name for s in S]]
    if bad: stop('No shot called %s. There are: %s' % (', '.join(bad), ', '.join(s.name for s in S)))
    return [s for s in S if s.name in n]
def detail(a):
    """How crisp the crispest edges of a picture are: 0 for a blur, about .07 for a bare wall in focus, .15 and up for a normal shot."""
    import render; np = render.np; k = 180 / min(a.shape[:2]); g = render.shrink(a, max(1, round(a.shape[1] * k)), max(1, round(a.shape[0] * k))).mean(2); d = abs(np.diff(g, axis=0))[:, :-1] + abs(np.diff(g, axis=1))[:-1]; return float(np.percentile(d, 99.5))
def look(root, a):
    F = build(root, True); import render; S = F['shots']
    for s in S: say("SHOT %-12s frames %d-%d  (%.1f to %.1f s)  %s" % (s.name, s.start, s.stop, (s.start - 1) / FPS, s.stop / FPS, '"' + render.said(s) + '"' if render.said(s) else 'no words'))
    bad, eye = render.inspect(); [say('FIX  ', x) for x in bad]; [say('LOOK ', x) for x in eye]
    if opt(a, '--plan'): import above; say('PICTURE', above.plans(pick(S, opt(a, '--shots')), root), '(from straight above: red is the camera and what it sees, blue is people and the way they face)'); say('%d to fix, %d to look at' % (len(bad), len(eye))); return
    out = os.path.join(root, 'check'); os.makedirs(out, exist_ok=True); [os.remove(os.path.join(out, x)) for x in os.listdir(out) if x.startswith('look') and x.endswith('.jpg')]; tmp = os.path.join(work(root), 'look'); shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp); P = []; N = []; at = opt(a, '--at'); full = bool(opt(a, '--full')); big = bool(opt(a, '--big')) or full; mine = pick(S, opt(a, '--shots'))
    todo = [(next(s for s in S if s.start <= int(f) <= s.stop), int(f)) for f in at.split(',')] if at else [(s, (s.start + s.stop) // 2) for s in mine] if full else [(s, f) for s in mine for f in ([round(s.start + (s.stop - s.start) * i / 11) for i in range(12)] if opt(a, '--steps') else [round(s.start + (s.stop - s.start) * i / 5) for i in range(6)])]
    took = {}
    for s, f in todo: P.append(os.path.join(tmp, '%s %04d.png' % (s.name, f))); N.append('%s %d' % (s.name, f))
    for st in dict.fromkeys(s.stage for s, _ in todo):      # one place at a time, so only one is ever in memory
        render.expose([s for s in S if s.stage == st and any(s is q for q, _ in todo)], tmp)
        for (s, f), p in zip(todo, P):
            if s.stage == st: t = time.time(); render.still(s, f, p, 'standard' if full else 'draft', render.sized(720) if big and not full else None, 40 if big and not full else None); took[s.name] = min(time.time() - t, took.get(s.name, 1e9))
        render.let_go(st)
    if not at:
        for s in mine:
            sharp = max(detail(render.read(p)) for (q, _), p in zip(todo, P) if q is s)
            if sharp < .06: bad.append("Shot '%s' is out of focus or shows almost nothing. Look at its pictures: is the camera inside or behind something, or is what it is about not there at that moment?" % s.name); say('FIX  ', bad[-1])
    if big: 
        for p, n in zip(P, N): q = os.path.join(out, 'frame %s.jpg' % n.split()[-1]); render.save(q, render.read(p)); say('PICTURE', q)
    else:
        k = 12 if opt(a, '--steps') else 18
        for i in range(0, len(P), k): q = os.path.join(out, 'look%s.jpg' % ('' if i == 0 else ' %d' % (i // k + 1))); render.contact(P[i:i + k], q, 6, 360 if k == 12 else 300, N[i:i + k]); say('PICTURE', q, '' if at else '(one shot in twelve steps)' if opt(a, '--steps') else '(six moments of each shot, one shot a row)')
    if len(took) == len(S) and not at and not full and not opt(a, '--steps') and F['words']:      # time real frames of the quickest, the middle and the slowest shot, and place the others between them by their small pictures
        O = sorted(S, key=lambda x: took[x.name]); three = [O[i] for i in dict.fromkeys((0, len(O) // 2, len(O) - 1))]; real = [render.pace(s, tmp) for s in three]
        m = sum((x.stop - x.start + 1) * float(render.np.interp(took[x.name], [took[s.name] for s in three], real)) for x in S) / 60
        say('Rendering this film here takes about %s minutes at standard, or %s at fast' % tuple('%d to %d' % tuple(max(1, round(m * h * k)) for k in SLOWER) for h in (1, .5)))
    say('%d to fix, %d to look at' % (len(bad), len(eye)))
def picture(src):
    """The scene without comments, sounds and music: changing those must not mean rendering again."""
    import ast
    def quiet(v): return quiet(v.elt) if isinstance(v, ast.ListComp) else all(map(quiet, v.elts)) if isinstance(v, (ast.List, ast.Tuple)) and v.elts else isinstance(v, ast.Call) and getattr(v.func, 'id', '') in ('sound', 'music', 'place_sound')
    t = ast.parse(src)
    for n in ast.walk(t):
        for k in ('body', 'orelse', 'finalbody'):
            b = getattr(n, k, None)
            if isinstance(b, list) and b: setattr(n, k, [x for x in b if not (isinstance(x, ast.Expr) and quiet(x.value))] or [ast.Pass()])
    return ast.dump(t).encode()
def signature(root):
    h = hashlib.sha256(picture(open(os.path.join(root, 'scene.py'), encoding='utf-8').read()))
    for p in [os.path.join(root, 'voice', 'words.json')] + [os.path.join(HERE, f) for f in sorted(os.listdir(HERE)) if f.endswith('.py') and f not in ('film.py', 'above.py', 'fetch.py', 'rocketbox.py')]: h.update(open(p, 'rb').read())
    return h.hexdigest()[:16]
def awake():
    """Stop the computer falling asleep until this render ends. Closing the lid still stops it."""
    try:
        if sys.platform == 'darwin': import subprocess; subprocess.Popen(['caffeinate', '-i', '-w', str(os.getpid())], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        elif sys.platform == 'win32': import ctypes; ctypes.windll.kernel32.SetThreadExecutionState(0x80000001)
    except Exception: pass
def render_(root, a):
    F = build(root); import render; f = film_json(root); Q = opt(a, '--quality') or f.get('quality') or 'standard'; bad, eye = render.inspect(); [say('FIX  ', x) for x in bad]
    if bad and not opt(a, '--anyway'): stop('%d things to fix before rendering. Use look to see them.' % len(bad))
    only = opt(a, '--shots'); only = [s.name for s in pick(F['shots'], only)] if only else None; awake(); left = render.shoot(root, Q, only, signature(root), bool(opt(a, '--fresh')), BEGAN + 60 * float(opt(a, '--minutes')) if opt(a, '--minutes') else None); return LEFT if left else 0
def check(root, a, quiet=False):
    """Read back what was rendered."""
    import render; w = work(root); pl = os.path.join(w, 'plan.json'); made = [os.path.join(root, 'scene.py'), os.path.join(root, 'voice', 'words.json')]
    if not os.path.isfile(pl) or any(os.path.getmtime(p) > os.path.getmtime(pl) for p in made if os.path.isfile(p)): build(root)      # the sounds or the lettering may have changed
    P = json.load(open(pl)); st = os.path.join(w, 'stats.json'); ST = {int(k): v for k, v in json.load(open(st)).items()} if os.path.isfile(st) else {}; F = P['frames']; bad = []; miss = [f for f in range(1, F + 1) if not os.path.isfile(os.path.join(root, 'frames', '%04d.png' % f))]
    for f in range(1, F + 1):      # frames whose numbers were lost when a render was interrupted
        if f not in ST and f not in miss: L = render.read(os.path.join(root, 'frames', '%04d.png' % f)) @ render.np.float32([.2126, .7152, .0722]); ST[f] = dict(mean=float(L.mean()), low=float(render.np.percentile(L, 50)), high=float(render.np.percentile(L, 98)), dark=float((L < .012).mean()))
    if miss: bad.append('%d frames are not rendered yet: %s' % (len(miss), render.spans(miss)))
    bk = os.path.join(w, 'frames.json'); B = json.load(open(bk)) if os.path.isfile(bk) else {}; sig = signature(root); old = [n for (a_, b_, _, _), n in zip(P['shots'], P['names']) if not str(B.get('%s|%d-%d' % (n, a_, b_)) or '').startswith(sig)]
    if old and not miss: bad.append('The scene changed after these shots were rendered: %s. Run render again. If only some of them changed, render --shots with their names keeps the others.' % ', '.join(old))
    for (a_, b_, _, _), n, busy in zip(P['shots'], P['names'], P['busy']):
        q = {f: ST[f] for f in range(a_, b_ + 1) if f in ST}
        if not q: continue
        r = sorted(v['restless'] for v in q.values() if 'restless' in v); m = r[len(r) // 2] if r else 0; raw = sorted(v.get('raw_restless', 0) for v in q.values()); say("SHOT %-12s brightness %.3f  flicker %.2f (was %.2f before steadying)" % (n, sum(v['mean'] for v in q.values()) / len(q), m, raw[len(raw) // 2])); lim = 6.0 if busy else .85
        if m > lim: bad.append("Shot '%s' flickers (%.2f, should be under %.1f). %s" % (n, m, lim, 'Part of that is the rain, snow or smoke itself. Use less of it, or keep it further from the camera.' if busy else 'Render it again with --quality best, or make its light bigger and softer.'))
        d = [f for f, v in q.items() if v['high'] < .10]; d = [f for f in d if 14 < f < F - 16]
        if len(d) > 6: bad.append("Shot '%s' is nearly black at frames %s." % (n, render.spans(d)))
        j = [f for f, v in q.items() if f > a_ and f - 1 in q and abs(v['mean'] - q[f - 1]['mean']) > .035]
        if j: say("LOOK  shot '%s' jumps in brightness at frame %s. Fine if a light goes on or off there." % (n, render.spans(j)))
        z = [f for f, v in q.items() if v.get('moved', 9) < .02]
        if len(z) > 20: bad.append("Shot '%s' is frozen for %d frames." % (n, len(z)))
    pics = [f for f in [round(1 + (F - 1) * i / 23) for i in range(24)] if f not in miss]
    if pics: q = os.path.join(root, 'check', 'film.jpg'); os.makedirs(os.path.dirname(q), exist_ok=True); render.contact([os.path.join(root, 'frames', '%04d.png' % f) for f in pics], q, 4, 480, pics); say('PICTURE', q, '(24 frames across the whole film)')
    [say('FIX  ', x) for x in bad]; json.dump(dict(problems=bad, when=time.strftime('%Y-%m-%d %H:%M')), open(os.path.join(w, 'check.json'), 'w')); say('CHECK PASSED' if not bad else 'CHECK FAILED: %d to fix' % len(bad)); return bad
if __name__ == '__main__':
    for q in (sys.stdout, sys.stderr):      # names like Gdańsk must not stop a Windows console
        try: q.reconfigure(encoding='utf-8', errors='replace')
        except Exception: pass
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []; C = dict(get=get_, look=look, render=render_, check=check)
    if not a or a[0] not in C: say(__doc__); os._exit(1)
    try:
        if len(a) < 2: stop('Say which film folder.')
        r = C[a[0]](os.path.abspath(os.path.expanduser(a[1])), a[2:]); os._exit(1 if r else 0) if a[0] == 'check' else os._exit(r or 0) if a[0] == 'render' else None
    except SystemExit as e:
        if e.code not in (None, 0): say('STOPPED:', e.code)
        sys.stdout.flush(); os._exit(0 if e.code in (None, 0) else 1)
    except Exception: say('STOPPED: ' + traceback.format_exc()[-1800:]); os._exit(1)
    sys.stdout.flush(); os._exit(0)
