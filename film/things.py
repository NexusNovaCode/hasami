"""Everyday things the free libraries do not have, and real footage playing inside the world."""
import os

from kit import *
from surfaces import Nodes


def footage(name, path, start, stop=None, glow=1.0, rough=.35):
    """A clip playing on a surface from a film frame on.
    glow: 1 shows it as bright as it was filmed, 0 is print (a poster, a newspaper)."""
    im = bpy.data.images.load(os.path.abspath(path)); im.name = name; im.source = 'MOVIE'
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); n = Nodes(t)
    tex = t.nodes.new('ShaderNodeTexImage'); tex.image = im; tex.extension = 'EXTEND'
    u = tex.image_user; u.frame_start = int(start); u.frame_duration = max(1, im.frame_duration); u.use_auto_refresh = True; u.use_cyclic = True
    t.links.new(n('UVMap', uv_map='face'), tex.inputs['Vector'])
    b = n.node('BsdfPrincipled', Base_Color=(0, 0, 0, 1), Roughness=rough) if glow else n.node('BsdfPrincipled', Base_Color=tex.outputs['Color'], Roughness=rough)
    if glow:
        t.links.new(tex.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = glow; m['screen'] = glow      # render.develop keeps it there whatever the room's exposure
    n.node('OutputMaterial', Surface=b.outputs[0])
    return m


def television(at, turn, screen, w=.62):
    """A set from around 1990: a deep dark case, a slightly bowed screen that lights the room. turn is where it faces."""
    x, y, z = at; h = w * .80; sw, sh = w * .84, w * .63; case = M('plastic', '#1a1a1c', rough=.38, wear=.15, dirt=.2)
    p = [box((w, w * .30, h), P(at, turn, 0, w * .15, .035), case, turn, .018), box((w * .74, w * .42, h * .74), P(at, turn, 0, w * .48, .07), case, turn, .05),
         box((w * .8, w * .4, .035), P(at, turn, 0, w * .25, 0), case, turn, .008)]
    p.append(sheet(sw + .035, sh + .035, P(at, turn, 0, -.0015, .035 + h * .56 - (sh + .035) / 2), M('plastic', '#050506', rough=.2), turn))
    face = sheet(sw, sh, P(at, turn, 0, -.004, .035 + h * .56 - sh / 2), screen, turn, bend=.012); p.append(face)
    p += [rod(P(at, turn, w * (.30 + .05 * i), 0, .035 + h * .085), P(at, turn, w * (.30 + .05 * i), -.01, .035 + h * .085), .011, M('chrome')) for i in range(3)]
    return whole('television', p, at, turn)


def P(at, turn, x, y, z):
    """A point beside something: x to its left as you face it... out along its own right, y behind its face, z up."""
    a = rad(turn); f = V(math.sin(a), math.cos(a), 0); r = V(-math.cos(a), math.sin(a), 0)
    return tuple(V(at) + r * x - f * y + V(0, 0, z))


def washing_machine(at, turn=180., glow_dial=None):
    """A white front loader. Returns {all, drum}: spin the drum, shake the whole thing."""
    X = lambda x, y, z: P(at, turn, x, y, z); white = mat('washer enamel', 'paint', '#d9d9d4', rough=.18, wear=.12, dirt=.2, coat=.8); dark = M('plastic', '#17181a', rough=.3); ch = M('chrome')
    ps = [box((.60, .56, .80), X(0, .28, .05), white, turn, .014), box((.56, .52, .05), X(0, .28, 0), dark, turn, .004), box((.60, .02, .115), X(0, -.008, .725), M('plastic', '#bfc0bc', rough=.35), turn, .006), box((.17, .012, .075), X(.195, -.022, .745), M('plastic', '#a9aaa6', rough=.4), turn, .008)]
    face = lambda prof, x, z, m, n=56: lathe(prof, X(x, 0, z), m, n, tilt=(-90, 0), turn=turn)      # the profile rises out of the front, towards the viewer
    # dark and solid: mirror glass on a machine that shakes flashes with every new reflection
    pane = mat('washer window', 'plastic', '#101418', rough=.22); drum = M('plastic', '#2a2f33', rough=.5)
    ps += [face([(.215, .003), (.215, .022), (.200, .036), (.172, .040), (.160, .030), (.160, .012)], 0, .42, M('plastic', '#9b9da0', rough=.38)),
           face([(.162, .012), (.156, .022), (.110, .036), (.05, .043), (0, .045)], 0, .42, pane), face([(.112, .0375), (.106, .0395), (.100, .0385)], 0, .42, drum)]
    ps += [face([(.030, .015), (.030, .034), (.026, .040), (0, .041)], -.20, .783, dark, 36), face([(.021, .015), (.021, .030), (0, .032)], -.11, .783, ch, 30)] + [box((.028, .012, .016), X(-.02 + .045 * i, -.022, .775), dark, turn, .003) for i in range(3)]
    ps.append(box((.030, .03, .09), X(-.215, -.040, .375), ch, turn, .008)); lamp_ = M('plastic', '#5a1510', rough=.2) if glow_dial is None else glow_dial; ps.append(ball(X(.075, -.020, .783), .006, lamp_))
    return dict(all=whole('washer', ps, at, turn))


def service_van(at, turn=0., color='#a3121a', sign=None):
    """A firm's van: cab windows, mirrors and door seams on the kit's van, its sign on both sides. Drive it with roll()."""
    c = car(at, turn, 'van', color); X = lambda x, y, z: R(at, turn, x, y, z); gl = M('plastic', '#07090b', rough=.05); k = M('plastic', '#141517', rough=.5); ps = []
    for s in (1, -1):
        ps += [box((.02, .74, .50), X(s * .962, 1.02, 1.28), gl, turn, .05), box((.10, .05, .22), X(s * 1.07, 1.50, 1.22), k, turn, .02), box((.008, .012, 1.45), X(s * .966, .56, .42), k, turn, .001), box((.03, .16, .03), X(s * .972, .74, 1.08), k, turn, .008), box((.02, 4.2, .09), X(s * .965, -.2, .52), k, turn, .01)]
        if sign: ps.append(sheet(1.7, .72, X(s * .985, -.95, 1.02), sign, turn - 90 * s))
    for o in ps: attach(o, c['all'])
    return c


def papers_block(at, size=(.23, .32), high=.12, turn=0., seed=1, m=None):
    """A stack of paper, edges uneven: forms, files, bills."""
    g = random.Random(seed); m = m or M('paper', '#d9d2bf'); n = max(3, int(high / .012)); ps = []
    for i in range(n):
        ps.append(box((size[0] + g.uniform(-.006, .006), size[1] + g.uniform(-.006, .006), high / n), P(at, turn, g.uniform(-.006, .006), g.uniform(-.006, .006), i * high / n), m, turn + g.uniform(-2.5, 2.5), .0015))
    return whole('stack', ps, at, turn)


def suitcase(at, turn=0., color='#4a3222'):
    """A leather case with its handle at `at`, so a hand can carry it."""
    m = mat('case ' + color, 'leather', color, wear=.4); b = M('brass'); X = lambda x, y, z: P(at, turn, x, y, z - .445)
    return whole('suitcase', [box((.58, .19, .40), X(0, 0, 0), m, turn, .028), pipe([X(-.07, 0, .40), X(-.06, 0, .445), X(.06, 0, .445), X(.07, 0, .40)], .009, m)] + [box((.03, .196, .404), X(s * .2, 0, -.001), mat('straps', 'leather', '#2a1a10', wear=.3), turn, .01) for s in (1, -1)] + [box((.045, .012, .03), X(s * .2, -.10, .27), b, turn, .003) for s in (1, -1)], at, turn)


def artwork(m, at, high, turn=180., edge=.07, frame=None):
    """A real picture at its own proportions: a painting, a photograph, a poster. m is the picture, at the middle of its lower edge,
    against the wall. edge is how wide the frame is, 0 for none. Its back is bare wood, so it can be taken down, turned round and carried."""
    im = next(n.image for n in m.node_tree.nodes if n.type == 'TEX_IMAGE'); w = high * im.size[0] / max(1, im.size[1]); X = lambda x, y=0., z=0.: P(at, turn, x, y, z); W, H = w + 2 * edge, high + 2 * edge
    ps = [sheet(w, high, X(0, -.026, edge), m, turn), box((w + edge, .012, high + edge), X(0, -.008, edge / 2), M('planks', '#8a6a45'), turn, 0)]
    if edge:
        k = frame or mat('gilt', 'brass', '#a8813a', wear=.35)
        ps += [box((edge, .045, H), X(q * (W - edge) / 2, -.024), k, turn, .008) for q in (1, -1)] + [box((w, .045, edge), X(0, -.024, q), k, turn, .008) for q in (0, H - edge)]
    return whole('artwork', ps, at, turn)
