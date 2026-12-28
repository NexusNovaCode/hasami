"""A film from a plan. The plan (plan.json) is data: places, people, what they do and the shots. This file is the only
thing that turns it into calls, and it calls nothing that is not on the lists below, so a plan can never run code or
reach a file outside the film. How to write one: knowledge/film.md."""
import json, math, os, re
import kit, surfaces, props, cloth, models, outside, things

HERE = {}
for _m, _names in ((kit, 'box rod ball lathe slab pipe loft sheet words clone scatter attach drape sky sun soft spot bulb haze far move spin grow drop fade flash appear glide meant'),
                   (surfaces, 'mat glow glass water'),
                   (props, 'M wall room door window stairs table desk chair bed cushion shelf cabinet cup bottle book papers document frame clock run_clock telephone microphone console crate barrel radiator fence torch lamp'),
                   (models, 'model piece surface skyphoto actor'),
                   (outside, 'land hills sea rock gravel tree tufts rain snow dust smoke street building skyline planet rails car roll wheel bicycle train ship plane'),
                   (things, 'artwork television papers_block suitcase washing_machine service_van')):
    for _n in _names.split():
        if hasattr(_m, _n): HERE[_n] = getattr(_m, _n)
DOES = set('play go ride hold look touch grip carry bend feel eyes_shut lie shift tip wear shine stand_on no_badges bare_belt'.split())
NAME = re.compile(r'^[A-Za-z_][\w ]{0,40}$'); FILE = re.compile(r'^[\w-]{1,80}$')
FETCHED = dict(model=0, piece=0, surface=1, skyphoto=0, actor=0)      # which argument is the name of something in the library
MOST = 6000      # calls in one film


class Wrong(ValueError): pass
class NotYet(Wrong): pass      # a name nothing has yet: the step waits until something does


class Film:
    def __init__(s, plan, root, media):
        s.plan, s.root, s.media, s.things, s.n, s.where = plan, root, media, {}, 0, ''; s.bad, s.lost, s.doing = [], set(), None

    # ---- values
    def value(s, v, var):
        if v is None or isinstance(v, (bool, int, float, str)): return v
        if isinstance(v, list): return tuple(s.value(x, var) for x in v)
        if not isinstance(v, dict): raise Wrong('a value that is not JSON')
        if 'when' in v: return kit.when(str(v['when']), int(v.get('nth', 1)), bool(v.get('end', False)), float(v.get('plus', 0)))
        if 'sec' in v: return kit.seconds(float(v['sec']))
        if 'last' in v: return kit.last()
        if 'var' in v:
            if v['var'] not in var: raise Wrong('"%s" is not a name of this "each"' % v['var'])
            x = var[v['var']]; return x * v.get('times', 1) + v.get('plus', 0) if isinstance(x, (int, float)) else x
        if 'keys' in v: return {int(round(s.value(f, var))): s.value(x, var) for f, x in v['keys']}
        if 'on' in v: w, *at = v['on']; return s.get(w)['on'](*[s.value(x, var) for x in at])
        if 'ref' in v:
            got = s.get(v['ref']); return (got, v['part']) if v.get('part') else got
        if 'picture' in v: return things.picture('picture ' + str(v['picture'])[:40], s.file(v['picture']), glow=float(v.get('glow', 0)), rough=float(v.get('rough', .6)))
        if 'clip' in v: return things.footage('clip ' + str(v['clip'])[:40], s.file(v['clip']), int(s.value(v.get('from', 1), var)), glow=float(v.get('glow', 1.2)))
        if 'call' in v: return s.call(v, var)
        raise Wrong('a value Hasami does not know: %s' % json.dumps(v)[:120])

    def file(s, name):
        """Only the pictures and clips the project gave this film, by name."""
        p = s.media.get(str(name))
        if not p: raise Wrong('there is no picture or clip called "%s". There are: %s' % (name, ', '.join(s.media) or 'none'))
        return p

    def get(s, name):
        """dave, or lamp.light for one part of a thing that has parts."""
        a, _, b = str(name).partition('.')
        if a not in s.things:
            e = NotYet('nothing is called "%s". Give the thing that name with "as"' % a); e.name = a; raise e
        got = s.things[a]
        if not b: return got
        if isinstance(got, dict) and b in got: return got[b]
        raise Wrong('"%s" has no part "%s"%s' % (a, b, '. It has: ' + ', '.join(got) if isinstance(got, dict) else ''))

    # ---- calls
    def call(s, c, var):
        s.n += 1
        if s.n > MOST: raise Wrong('more than %d things: use "scatter" or fewer' % MOST)
        s.doing = c; what = str(c['call']); who, dot, does = what.partition('.')
        given = list(c.get('args', []))
        if what in ('door', 'window') and given and isinstance(given[0], dict) and 'on' in given[0]: given[0] = {'on': s.middle(given[0]['on'], var)}
        args = [s.value(a, var) for a in given]; kw = {str(k): s.value(a, var) for k, a in (c.get('with') or {}).items()}
        for bad in ('font', 'pin', 'where', 'comb', 'shape', 'top'): kw.pop(bad, None)      # a file or a function in the kit
        if what in FETCHED and len(args) > FETCHED[what] and not FILE.match(str(args[FETCHED[what]])): raise Wrong('"%s" is not a library name' % args[FETCHED[what]])
        s.where = what
        if dot:
            if does not in DOES: raise Wrong('people cannot "%s". They can: %s' % (does, ', '.join(sorted(DOES))))
            p = s.get(who)
            if not isinstance(p, models.Actor): raise Wrong('"%s" is not a person' % who)
            if does in ('play', 'feel', 'go') and (not args or not FILE.match(str(args[0]))): raise Wrong('"%s" is not a movement' % (args[:1],))
            if does == 'go' and kw.get('then') and not FILE.match(str(kw['then'])): raise Wrong('"%s" is not a movement' % kw['then'])
            got = getattr(p, does)(*args, **kw)
        else:
            if what not in HERE: raise Wrong('there is no "%s"' % what)
            if what == 'spin' and len(args) > 1: args[1] = s.ajar(args[0], args[1], kw)
            got = HERE[what](*args, **kw)
        if c.get('as'):
            if not NAME.match(str(c['as'])): raise Wrong('"%s" cannot be a name' % c['as'])
            s.things[str(c['as'])] = got
        return got

    def ajar(s, leaf, keys, kw):
        """A door swings from the way it hangs. Angles that count from 0 are counted from there."""
        if not str(getattr(leaf, 'name', '')).startswith('door leaf') or kw.get('axis', 'z') != 'z' or not isinstance(keys, dict) or not keys: return keys
        rest = -math.degrees(leaf.rotation_euler.z) % 360; first = keys[min(keys)]; off = abs((first - rest + 180) % 360 - 180)
        if off < 3: return keys
        if first == 0: return {f: a + rest for f, a in keys.items()}
        raise Wrong('this door hangs at %.0f degrees, so its first angle is %.0f, not %.0f' % (rest, rest, first))

    def middle(s, on, var):
        """A hole is measured from its edge, a door from its middle. One given where its hole begins stands in the hole."""
        w = s.things.get(on[0]); along = s.value(on[2], var) if len(on) > 2 else None
        for h in (w.get('holes') or {}).get(on[1], []) if isinstance(w, dict) and isinstance(along, (int, float)) else []:
            if abs(h[0] - along) < .1: return [*on[:2], h[0] + h[2] / 2, *on[3:]]
        return on

    def fault(s, e):
        """Note what is wrong and go on, so one look at the plan finds every mistake. What follows from one is not said twice."""
        if getattr(e, 'name', None) in s.lost and isinstance(e, NotYet): return
        s.bad.append('at %s: %s' % (s.where, e if isinstance(e, Wrong) else '%s: %s, in the step %s' % (type(e).__name__, str(e)[:300], json.dumps(s.doing)[:220])))

    def step(s, c, var, last=False):
        """One call. False when it names something that is not there yet and may still come."""
        try: s.call(c, var)
        except NotYet as e:
            if not last: return False
            s.where = str(c.get('call')); s.fault(e); s.lost.add(str(c.get('as')))
        except Exception as e: s.fault(e); s.lost.add(str(c.get('as')))
        return True

    def make(s, L, var, deep=0):
        """Do the steps in order. One that is early (he looks at her before she is there) is done as soon as it can be."""
        wait = s.steps(L, var, deep)
        while wait:
            still = [(c, v) for c, v in wait if not s.step(c, v)]
            if len(still) == len(wait): break
            wait = still
        if deep: return wait
        for c, v in wait: s.step(c, v, last=True)

    def steps(s, L, var, deep):
        wait = []
        for c in L or []:
            if not isinstance(c, dict): raise Wrong('every step is {"call": ...}, {"each": ...} or {"group": ...}')
            if 'each' in c:
                if deep > 2: raise Wrong('"each" inside "each" inside "each"')
                names = c['each'] if isinstance(c['each'], list) else [c['each']]
                for row in c.get('in', []):
                    row = row if isinstance(c['each'], list) else [row]
                    wait += s.make(c.get('do'), {**var, **dict(zip(names, [s.value(x, var) for x in row]))}, deep + 1)
            elif 'group' in c:
                with kit.group(str(c['group'])[:40]): wait += s.make(c.get('do'), var, deep + 1)
            elif not s.step(c, var): wait.append((c, var))
        return wait

    def shoot(s, place):
        for n, h in enumerate(place.get('shots') or []):
            s.where = 'shot "%s"' % h.get('name', n + 1)
            try: s.frame(h)
            except Exception as e: s.fault(e)

    def frame(s, h):
        # one shot: where the camera is, what it looks at, what is hidden
        v = lambda k: s.value(h[k], {})
        start = 1 if h.get('on') in (None, 'start') else int(v('on')) if not isinstance(h['on'], str) else kit.when(h['on'])
        kw = {k: v(k) for k in ('to', 'look_to', 'lens', 'f', 'focus', 'focus_to', 'light', 'roll', 'drift', 'ease', 'via', 'lens_to') if h.get(k) is not None}
        hide = [(s.get(x) if str(x).partition('.')[0] in s.things else str(x)) for x in h.get('hide', [])]
        if h.get('aim'):
            a = {'f': min(start + 12, kit.FILM['frames']), **h['aim']}; t = s.value(a.pop('at'), {}); got = kit.aim(t, **{k: s.value(x, {}) for k, x in a.items() if k in ('side', 'up', 'fill', 'lens', 'part', 'shift', 'f', 'wide')}); at, look = got['at'], got['look']; kw.setdefault('lens', got['lens'])
        else: at, look = v('at'), v('look')
        kit.shot(re.sub(r'[^\w -]', '', str(h.get('name') or 'shot'))[:24].strip() or 'shot', start, at, look, hide=hide, **kw)

    def run(s):
        seen = set()
        for p in s.plan['places']:
            name = str(p['place'])[:40]; s.where = 'place "%s"' % name
            kit.stage(name)
            if name not in seen: kit.mood(p.get('mood', 'mid')); g = p.get('grade') or ['muted', .6]; g = g if isinstance(g, list) else [g]; kit.grade(*g[:2])
            seen.add(name)
            s.make(p.get('make'), {}); s.shoot(p)
        if s.bad: raise Wrong('; '.join(dict.fromkeys(s.bad[:12])))
        S = sorted(kit.FILM['shots'], key=lambda x: x.start)
        if not S: raise Wrong('the plan has no shots')
        kit.FILM['shots'][:] = S; models.cuts(S)
        names = [x.name for x in S]
        for i, x in enumerate(S):
            if names.count(x.name) > 1: x.name = '%s %d' % (x.name[:20], i + 1)


def needs(plan):
    """Everything the plan takes from the libraries: {(kind, name)}."""
    out = set()
    def walk(v):
        if isinstance(v, list): [walk(x) for x in v]
        elif isinstance(v, dict):
            c, a = v.get('call'), v.get('args') or []
            if isinstance(c, str):
                does = c.partition('.')[2]
                kind = dict(model='model', piece='model', surface='surface', skyphoto='sky', actor='person').get(c) or ('movement' if does in ('play', 'feel', 'go') else None); i = 1 if c == 'surface' else 0
                if kind and len(a) > i and isinstance(a[i], str): out.add((kind, a[i]))
                if does == 'go' and isinstance((v.get('with') or {}).get('then'), str): out.add(('movement', v['with']['then']))
            [walk(x) for x in v.values()]
    walk(plan.get('places')); return out


def have(kind, name, root):
    from fetch import library
    d = library(root); p = os.path.join
    return any(os.path.exists(x) for x in dict(model=[p(d, name, name + '.gltf'), p(d, name + '.glb')], surface=[p(d, 'surfaces', name)], sky=[p(d, 'skies', name + '.hdr'), p(d, 'skies', name + '.exr')], person=[p(d, name + '.glb')], movement=[p(d, name + '.fbx')])[kind])


def ready(plan, root):
    """Fetch what is not on this computer yet, when the person allowed that. Returns what could not be had."""
    import fetch, rocketbox; lost = []
    for kind, name in sorted(needs(plan)):
        if not FILE.match(name): lost.append('%s "%s" is not a library name' % (kind, name)); continue
        if have(kind, name, root): continue
        if os.environ.get('FILM_FETCH') != '1': lost.append('%s "%s" is not on this computer' % (kind, name)); continue
        try:
            print('GET', kind, name, flush=True)
            getattr(rocketbox, kind)(root, name) if kind in ('person', 'movement') else fetch.get(root, kind, [name])
        except (ValueError, ConnectionError) as e: lost.append('%s "%s": %s' % (kind, name, str(e).split('.')[0]))
    return lost


def film(root):
    plan = json.load(open(os.path.join(root, 'plan.json'), encoding='utf-8')); lost = ready(plan, root)
    if lost: raise SystemExit('PLAN: ' + '; '.join(lost[:12]))
    f = Film(plan, root, json.load(open(os.path.join(root, 'media.json'), encoding='utf-8')))
    try: f.run()
    except Wrong as e: raise SystemExit('PLAN: ' + (str(e) if f.bad else 'at %s: %s' % (f.where, e)))
    except Exception as e: raise SystemExit('PLAN: at %s: %s: %s' % (f.where, type(e).__name__, str(e)[:300]))
