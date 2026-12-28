"""Turning the scene into pictures: graphics card, exposure, stills, contact sheets and the final frames."""
import bpy, os, sys, time, math, json
import numpy as np
import kit as K
from kit import FILM, FPS, lay_out, aim_camera, bake_camera, point_of, V
import people, models
import steady
from steady import Steady, save
SHAPE = K.SHAPE
def sized(short):
    """A picture in the film's shape whose short side is this long."""
    w, h = SHAPE; k = short / min(w, h); return int(round(w * k / 4)) * 4, int(round(h * k / 4)) * 4
QUALITY = dict(draft=dict(size=sized(360), samples=20, threshold=.08), fast=dict(size=sized(720), samples=40, threshold=.04), standard=dict(size=sized(900), samples=32, threshold=.05), best=dict(size=sized(1080), samples=144, threshold=.015))

def read(path):
    import OpenImageIO as oiio
    i = oiio.ImageInput.open(path); s = i.spec(); a = np.asarray(i.read_image('float')).reshape(s.height, s.width, s.nchannels); i.close(); return a[:, :, :3] if s.nchannels >= 3 else np.repeat(a[:, :, :1], 3, 2)
def shrink(a, w, h):
    """Area average to an exact size."""
    H, W = a.shape[:2]; y = (np.arange(h + 1) * H / h).round().astype(int); x = (np.arange(w + 1) * W / w).round().astype(int); c = np.pad(a.astype(np.float64).cumsum(0).cumsum(1), ((1, 0), (1, 0), (0, 0))); q = c[y][:, x]; n = np.outer(np.diff(y), np.diff(x))[:, :, None]; return ((q[1:, 1:] - q[:-1, 1:] - q[1:, :-1] + q[:-1, :-1]) / n).astype(np.float32)
def contact(paths, out, cols=4, w=480, labels=None):
    """Contact sheet with frame numbers, for looking at many frames at once."""
    h = w * SHAPE[1] // SHAPE[0]; T = []
    for p in paths: a = shrink(read(p), w, h); T.append(a)
    while len(T) % cols: T.append(np.zeros((h, w, 3), np.float32))
    pic = np.vstack([np.hstack([np.pad(t, ((2, 2), (2, 2), (0, 0))) for t in T[i:i + cols]]) for i in range(0, len(T), cols)])
    if labels: number(pic, labels, cols, w + 4, h + 4)
    save(out, pic); return out
FONT = {'0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001001001001', '8': '111101111101111', '9': '111101111001111', 'A': '010101111101101', 'B': '110101110101110', 'C': '011100100100011', 'D': '110101101101110', 'E': '111100110100111', 'F': '111100110100100', 'G': '011100101101011', 'H': '101101111101101', 'I': '111010010010111', 'J': '001001001101010', 'K': '101101110101101', 'L': '100100100100111', 'M': '101111111101101', 'N': '110101101101101', 'O': '010101101101010', 'P': '110101110100100', 'Q': '010101101110011', 'R': '110101110101101', 'S': '011100010001110', 'T': '111010010010010', 'U': '101101101101111', 'V': '101101101101010', 'W': '101101111111101', 'X': '101101010101101', 'Y': '101101010010010', 'Z': '111001010100111', '-': '000000111000000', '.': '000000000000010', ':': '000010000010000', ' ': '0' * 15}
LETTERS = {}
def number(pic, labels, cols, w, h, s=3):
    for k, t in enumerate(labels):
        y, x = (k // cols) * h + 8, (k % cols) * w + 8; t = str(t).upper()[:24]; pic[y - 4:y + 5 * s + 4, x - 4:x + len(t) * 4 * s + 2] = 0
        for c in t:
            b = FONT.get(c, FONT[' '])
            for i in range(15):
                if b[i] == '1': pic[y + i // 3 * s:y + i // 3 * s + s, x + i % 3 * s:x + i % 3 * s + s] = 1
            x += 4 * s

def device():
    """Use the graphics card if there is one."""
    if FILM.get('device'): return FILM['device']
    p = bpy.context.preferences.addons['cycles'].preferences; got = 'CPU'
    for t in ('OPTIX', 'CUDA', 'METAL', 'HIP', 'ONEAPI'):
        try: p.compute_device_type = t
        except TypeError: continue
        p.refresh_devices(); g = [d for d in p.devices if d.type == t]
        if g:
            for d in p.devices: d.use = d.type == t
            got = t; break
    FILM['device'] = got; print('RENDERING ON', got, [d.name for d in p.devices if d.use] if got != 'CPU' else 'processor, this will be slow', flush=True); return got
def settings(s, quality, motion=False):
    q = QUALITY[quality]; r = s.render; r.resolution_x, r.resolution_y = q['size']; r.resolution_percentage = 100; r.fps = FPS; r.use_persistent_data = True; r.film_transparent = False; r.use_stamp = False; r.dither_intensity = .8
    r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'; r.image_settings.color_depth = '8'; r.image_settings.compression = 25; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; c = s.cycles; c.device = 'GPU' if device() != 'CPU' else 'CPU'
    c.samples = q['samples']; c.use_adaptive_sampling = True; c.adaptive_threshold = q['threshold']; c.adaptive_min_samples = 16; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; c.denoising_prefilter = 'ACCURATE'; c.denoising_quality = 'HIGH'; c.denoising_use_gpu = c.device == 'GPU'
    c.max_bounces = 7; c.diffuse_bounces = 3; c.glossy_bounces = 3; c.transmission_bounces = 4; c.transparent_max_bounces = 32; c.volume_bounces = 0; c.caustics_reflective = c.caustics_refractive = False; c.sample_clamp_indirect = 6; c.sample_clamp_direct = 0; c.blur_glossy = 1.; c.use_light_tree = True; c.seed = 7; c.use_animated_seed = True; c.volume_step_rate = 1.; r.use_motion_blur = False; r.threads_mode = 'AUTO'; finish_nodes(s, quality, motion)
def finish_nodes(s, quality, full=False):
    """Lens: a little glow round bright things, darker corners. Distance haze if the stage asked for it."""
    g = bpy.data.node_groups.get('lens ' + s.name)
    if g: bpy.data.node_groups.remove(g)
    g = bpy.data.node_groups.new('lens ' + s.name, 'CompositorNodeTree'); g.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor'); N = g.nodes; L = g.links; rl = N.new('CompositorNodeRLayers'); rl.scene = s; im = rl.outputs['Image']; far = s.get('far'); s.view_layers[0].use_pass_vector = full; s.view_layers[0].use_pass_z = bool(full); s.view_layers[0].use_pass_mist = bool(far)
    if far:
        r, gg, b, st, dp, k = far; w = s.world.mist_settings; w.start = st; w.depth = dp; w.falloff = 'LINEAR'; dn = N.new('CompositorNodeDenoise'); L.new(rl.outputs['Mist'], dn.inputs['Image']); m = N.new('ShaderNodeMapRange'); m.interpolation_type = 'SMOOTHSTEP'; L.new(dn.outputs[0], m.inputs[0]); m.inputs[4].default_value = k;      # the mist pass has soft edges, depth does not, and thin wires need them
        x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; L.new(m.outputs[0], x.inputs[0]); L.new(im, x.inputs[6]); x.inputs[7].default_value = (r, gg, b, 1); im = x.outputs[2]
    if full:
        vb = N.new('CompositorNodeVecBlur'); vb.name = 'blur'; L.new(im, vb.inputs['Image']); L.new(rl.outputs['Vector'], vb.inputs['Speed']); L.new(rl.outputs['Depth'], vb.inputs['Depth']); vb.inputs['Samples'].default_value = 24; vb.inputs['Shutter'].default_value = .4; im = vb.outputs[0]
        fo = N.new('CompositorNodeOutputFile'); fo.name = 'motion'; q = fo.format; q.media_type = 'MULTI_LAYER_IMAGE'; q.file_format = 'OPEN_EXR_MULTILAYER'; q.color_depth = '16'; q.exr_codec = 'ZIPS'; fo.save_as_render = False; fo.file_output_items.new('RGBA', 'motion'); fo.file_output_items.new('FLOAT', 'depth'); L.new(rl.outputs['Vector'], fo.inputs['motion']); L.new(rl.outputs['Depth'], fo.inputs['depth'])
    if s.get('grade'):      # colour, before the film curve: less of it, darks and lights leaning to a tint
        sat, *gr = s['grade']; h = N.new('CompositorNodeHueSat'); L.new(im, h.inputs['Image']); h.inputs['Saturation'].default_value = sat; im = h.outputs['Image']
        for mode, c in (('MULTIPLY', gr[3:6]), ('ADD', gr[0:3])): x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = mode; x.inputs[0].default_value = 1.; L.new(im, x.inputs[6]); x.inputs[7].default_value = (*c, 1); im = x.outputs[2]
    gl = N.new('CompositorNodeGlare'); L.new(im, gl.inputs['Image'])
    for n, v in (('Type', 'Bloom'), ('Quality', 'Medium'), ('Threshold', 1.6), ('Strength', .30), ('Size', .55), ('Smoothness', .4), ('Maximum', 12.)):
        if n in gl.inputs: gl.inputs[n].default_value = v
    im = gl.outputs['Image']; el = N.new('CompositorNodeEllipseMask'); 
    for n, v in (('Size', (1.04, 1.04 * s.render.resolution_y / s.render.resolution_x)), ('Position', (.5, .5))):      # its height counts in widths: a tall picture had a bright circle in its middle
        if n in el.inputs: el.inputs[n].default_value = v
    bl = N.new('CompositorNodeBlur'); L.new(el.outputs[0], bl.inputs['Image'])
    for n, v in (('Size', (s.render.resolution_x * .22, s.render.resolution_x * .22)), ('Type', 'Fast Gaussian'), ('Extend Bounds', False)):
        if n in bl.inputs:
            try: bl.inputs[n].default_value = v
            except Exception as e: print('lens', n, e)
    m = N.new('ShaderNodeMapRange'); L.new(bl.outputs[0], m.inputs[0]); m.inputs[3].default_value = .66; m.inputs[4].default_value = 1.; x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1.; L.new(im, x.inputs[6]); L.new(m.outputs[0], x.inputs[7]); o = N.new('NodeGroupOutput'); L.new(x.outputs[2], o.inputs[0]); s.compositing_node_group = g; s.render.use_compositing = True

def dress_shot(s, on=True):
    """Hide what this shot asked to hide, and put it back afterwards."""
    for h in s.hide:
        L = parts_of(h)
        for x in L:
            if hasattr(x, 'col'): x.col.hide_render = on
            elif isinstance(x, bpy.types.Collection): x.hide_render = on
            elif hasattr(x, 'children_recursive'):
                for y in [x] + list(x.children_recursive): y.hide_render = on
MOOD = dict(dark=.030, night=.022, dim=.045, mid=.090, bright=.16)
def cast_in(st): return [p for p in people.CAST if p.arm.name in st.objects]
def ready(s, f):
    """Everything in place for one frame of one shot."""
    st = s.stage
    if bpy.context.window: bpy.context.window.scene = st
    for p in cast_in(st): p.show(f)
    st.frame_set(f); aim_camera(s, f); st.camera = s.cam
def meter(s, tmp, f=None):
    """Exposure for a shot, found the way a light meter does, so nothing is ever too dark to see or burnt out."""
    if getattr(s, 'ev', None) is not None: return s.ev
    st = s.stage; f = f or (s.start + s.stop) // 2; ready(s, f); settings(st, 'draft'); r = st.render; r.resolution_x, r.resolution_y = sized(108); st.cycles.samples = 24; r.use_motion_blur = False; r.image_settings.file_format = 'OPEN_EXR'; r.use_compositing = False; st.view_settings.exposure = 0; p = os.path.join(tmp, 'meter %s.exr' % s.name); r.filepath = p; dress_shot(s); bpy.ops.render.render(write_still=True, scene=st.name); dress_shot(s, False); a = read(p); os.remove(p); r.image_settings.file_format = 'PNG'; r.use_compositing = True
    L = np.maximum(a @ [.2126, .7152, .0722], 1e-5); y, x = np.mgrid[-1:1:L.shape[0] * 1j, -1:1:L.shape[1] * 1j]; w = np.exp(-(x * x + y * y) * .9); lg = float(np.exp((np.log(L + 2e-4) * w).sum() / w.sum())); av = float((np.minimum(L, np.percentile(L, 98)) * w).sum() / w.sum()); key = lg ** .55 * av ** .45; ev = math.log2(MOOD[st.get('mood', 'dim')] / key); top = float(np.percentile(L, 97)); ev = min(ev, math.log2(5. / max(top, 1e-4))); s.ev = ev + s.light; return s.ev
def still(s, f, out, quality='draft', size=None, samples=None):
    """One frame of one shot."""
    st = s.stage; ev = meter(s, os.path.dirname(out)); ready(s, f); settings(st, quality); r = st.render; develop(st, ev)
    if size: r.resolution_x, r.resolution_y = size
    if samples: st.cycles.samples = samples
    r.use_motion_blur = False; r.filepath = out; dress_shot(s); bpy.ops.render.render(write_still=True, scene=st.name); dress_shot(s, False); return out

def pace(s, tmp):
    """Seconds for one frame of a shot in the middle of a long render, where nothing is hidden or brought back between two frames."""
    st = s.stage; f = max(s.start, min((s.start + s.stop) // 2, s.stop - 2)); meter(s, tmp); ready(s, f); settings(st, 'standard'); develop(st, s.ev); st.render.filepath = os.path.join(tmp, 'pace.png'); dress_shot(s); T = []
    for i in range(3): t = time.time(); ready(s, f + i); bpy.ops.render.render(write_still=True, scene=st.name); T.append(time.time() - t)
    dress_shot(s, False); let_go(st); return min(T[1:])

# ------------------------------------------------------------------ the whole film
def spans(fs, gap=2):
    """[1, 2, 3, 9] as '1-3, 9'."""
    out = []
    for f in sorted(fs):
        if out and f - out[-1][1] <= gap: out[-1][1] = f
        else: out.append([f, f])
    return ', '.join('%d-%d' % tuple(o) if o[0] != o[1] else str(o[0]) for o in out)
def said(s):
    return ' '.join(w['word'] for w in FILM['words'] if s.start <= round((w['start'] + w['end']) / 2 * FPS) + 1 <= s.stop)
AIRY = ('rain', 'snow', 'dust', 'glass', 'pane', 'mesh', 'smoke', 'beam', 'sea', 'water', 'haze', 'air', 'clouds')
def called(o):
    """A name a person can find in the scene: what it is, what it belongs to, what it is made of, where it is."""
    q = o
    while q.parent is not None and q.parent.type == 'EMPTY': q = q.parent
    m = getattr(o, 'active_material', None); w = o.matrix_world @ (sum((V(c) for c in o.bound_box), V(0, 0, 0)) / 8) if o.type == 'MESH' else o.matrix_world.translation
    return "'%s'%s (%sat %.1f, %.1f, %.1f)" % (o.name, " of '%s'" % q.name if q is not o else '', m.name.strip() + ', ' if m else '', *w)
def parts_of(v):
    """The things in a thing: a car is a dict with a list of wheels in it."""
    if isinstance(v, (dict, list, tuple)): return [y for x in (v.values() if isinstance(v, dict) else v) for y in parts_of(x)]
    return [v] if hasattr(v, 'name') or hasattr(v, 'col') else []
def hidden(s):
    """Names of everything this shot leaves out."""
    out = set()
    for h in s.hide:
        for x in parts_of(h): out |= {o.name for o in (x.all_objects if isinstance(x, bpy.types.Collection) else x.col.objects if hasattr(x, 'col') else [x] + list(getattr(x, 'children_recursive', [])))}
    return out
def misplaced(s, f):
    """People under the floor or with furniture through them, at a frame that ready() has set up. Returns (person, what is wrong, must fix)."""
    st = s.stage; dg = K.dg(st); out = []; hid = hidden(s)
    def first(a, v, L, own):
        a = a.copy(); end = L
        for _ in range(14):
            hit, loc, n, i, o, m = st.ray_cast(dg, a, v, distance=max(.001, end))
            if not hit: return None
            if o.name in own or o.hide_render or 'air' in o or 'puff' in o or o.name.startswith(AIRY): end -= (loc - a).length + .003; a = loc + v * .003; continue
            return o, loc
    for p in cast_in(st):
        if p.arm.name in hid or p.pieces[0].hide_render: continue
        own = hid | {o.name for o in p.col.objects} | {o.name for g in people.HELD if g['who'] is p for o in [g['obj']] + list(g['obj'].children_recursive)}; M = p.solve(f); R, o0 = p.root(f); at = lambda b: o0 + R @ (people.go(M[b], p.J[b]) * p.scale); hip, chest, head = at('pelvis'), at('chest'), at('head')
        for a, b in ((hip, chest), (chest, head)):
            h = first(a, (b - a).normalized(), (b - a).length, own)
            if h and (h[0].type == 'MESH' and not h[0].name.startswith(('blanket', 'cloth'))): out.append((p, '%s goes through their body' % called(h[0]), True)); break
        h = first(head + V(0, 0, .16), V(0, 0, 1), 6., own)
        if h and any(k in h[0].name for k in ('floor', 'land', 'street', 'ground')): out.append((p, "is underneath '%s'" % h[0].name, False))
    return out
def limp(o):
    """Paper, cloth and cords bend, so they may touch and cross other things."""
    return o.name.split('.')[0] in ('cord', 'rope', 'cable', 'wire', 'string', 'chain') or (o.type == 'MESH' and len(o.data.materials) > 0 and o.data.materials[0] is not None and o.data.materials[0].name.startswith(('paper', 'card', 'cloth', 'wool', 'cotton')))
def pierced(s, f):
    """Things in people's hands that go through something solid, like a torch through an open door."""
    st = s.stage; dg = K.dg(st); hid = hidden(s); out = []; folk = {o.name for p in list(people.CAST) + models.STAGED for o in p.col.objects}
    for g in [(g['who'].name, g['obj'], g['frm'], g['till']) for g in people.HELD] + [(g['who'].name, g['obj'], g['a'], g['b'] or 1e9) for L in models.CARRIED.values() for g in L]:
        o = g[1]
        if o.name not in st.objects or not g[2] <= f <= g[3] or o.name in hid: continue
        kids = [o] + list(o.children_recursive); own = hid | folk | {x.name for x in kids}; P = [np.array([tuple(x.matrix_world @ v.co) for v in x.data.vertices[::max(1, len(x.data.vertices) // 300)]]) for x in kids if x.type == 'MESH' and len(x.data.vertices) and not limp(x) and not x.hide_render and 'air' not in x and 'puff' not in x and not x.name.startswith(AIRY)]
        if not P: continue
        P = np.vstack(P); c = (P.max(0) + P.min(0)) / 2; _, _, A = np.linalg.svd(P - P.mean(0), full_matrices=False); Q = (P - c) @ A.T; lo, hi = Q.min(0), Q.max(0)
        for i, j in ((0, 1), (0, 2), (1, 0)):
            for off in (0, .3, -.3):
                b = lambda t: V(c + A[i] * t + A[j] * (lo[j] + hi[j]) / 2 + A[j] * off * (hi[j] - lo[j])); a, e = b(lo[i]), b(hi[i]); L = (e - a).length; v = (e - a).normalized() if L > .06 else None; p = a
                for _ in range(8 if v else 0):
                    hit, loc, n, k, x, m = st.ray_cast(dg, p, v, distance=max(.001, L - (p - a).length))
                    if not hit: break
                    if x.name in own or x.hide_render or 'air' in x or 'puff' in x or x.name.startswith(AIRY + ('cloth', 'blanket')) or limp(x): p = loc + v * .002; continue
                    if .015 < (loc - a).length < L - .015: out.append((g, x)); break
                    p = loc + v * .002
                if out and out[-1][0] is g: break
            if out and out[-1][0] is g: break
    return out
def solid(st, dg, a, b, own):
    """The first solid thing on the way from one point to another."""
    v = b - a; end = v.length
    if end < .02: return None
    v.normalize(); a = a.copy()
    for _ in range(14):
        hit, loc, n, i, o, m = st.ray_cast(dg, a, v, distance=max(.001, end))
        if not hit: return None
        if o.name in own or o.hide_render or 'air' in o or 'puff' in o or o.name.startswith(AIRY + ('cloth', 'blanket', 'curtain', 'cushion')) or limp(o): end -= (loc - a).length + .003; a = loc + v * .003; continue
        return o, loc
def in_view(s, f, X, edge=1.02):
    """Which of some points are inside the picture on a frame."""
    p, q, _ = K.camera_at(s, f); v = (q - p).normalized(); r = v.cross(V(0, 0, 1)); r = r.normalized() if r.length > 1e-4 else V(1, 0, 0); u = r.cross(v); X = np.atleast_2d(np.asarray(X, float)) - np.array(p); d = X @ np.array(v); k = (s.lens if s.lens_to is None else min(s.lens, s.lens_to)) / 18. / np.maximum(d, 1e-6); return (d > .05) & (np.abs(X @ np.array(r)) * k < edge * SHAPE[0] / max(SHAPE)) & (np.abs(X @ np.array(u)) * k < edge * SHAPE[1] / max(SHAPE))
def bumps(step=6):
    """People with a skeleton: bodies, arms and legs that go through something, people who walk through things or stand inside each other, hands inside their own body, feet in the air or in the ground. Looks at every sixth frame, not only at the ones in the pictures. Returns (must fix, worth a look)."""
    from models import qr, qi
    S = FILM['shots']; G = {}
    def note(s, who, what, o, f, must=False, size=0., part=None):
        q = o
        while getattr(q, 'parent', None) is not None and q.parent.type == 'EMPTY': q = q.parent      # a chair is one thing, however many parts it has
        g = G.setdefault((s.name, who, what, q.name if q else ''), dict(f=[], must=0, size=0., o=called(o) if o else '', parts=[])); g['f'].append(f); g['must'] += must; g['size'] = max(g['size'], size, key=abs); part in g['parts'] or part is None or g['parts'].append(part)
    for st in dict.fromkeys(s.stage for s in S):
        A = [p for p in models.STAGED if p.stage == st and p.pieces]
        if not A: continue
        if bpy.context.window: bpy.context.window.scene = st
        gone = {x.name for p in A for x in p.col.objects} | {x.name for L in models.CARRIED.values() for g in L for x in [g['obj']] + list(g['obj'].children_recursive)}      # what people wear and carry goes with them
        was = [(o, o.hide_viewport) for p in A for o in p.pieces]; [setattr(o, 'hide_viewport', True) for o, _ in was]
        for s in [s for s in S if s.stage == st]:
            hid = hidden(s); own = gone | hid; F = list(range(s.start, s.stop + 1, step)); F += [s.stop] if s.stop - F[-1] > 2 else []; P = {p: (*p.solve(F), {q: (p.path('foot.' + q, F), p.path('foot.' + q, [f + 2 for f in F]), p.hand(q, F)[0]) for q in 'LR'}) for p in A if p.arm.name not in hid}
            P = {p: (D, X.copy() if p.arm.parent else X, E) for p, (D, X, E) in P.items()}
            for i, f in enumerate(F):
                st.frame_set(f); dg = K.dg(st); new = i > 0
                for p, (D, X, E) in P.items():
                    own = gone | hid | ({x.name for x in p.rides[0].children_recursive} if p.rides and not p.feet else set())      # legs go round a saddle
                    B = p.B['i']; free = not p.arm.parent; own_ = {q: E[q][2][i] - X[i, B['Spine2' if 'Spine2' in B else 'Spine1']] for q in 'LR'}
                    if not free: X[i] = p.world(X[i:i + 1], [f])[0] if p.rides else X[i] @ (M := np.array(p.arm.parent.matrix_world @ p.arm.matrix_parent_inverse))[:3, :3].T + M[:3, 3]      # they ride on something that moves
                    ch = 'Spine2' if 'Spine2' in B else 'Spine1'; at = lambda b, j=i: V(X[j, B[b]]); who = p.name
                    if not in_view(s, f, X[i, [B[b] for b in ('Hips', ch, 'Head', 'LeftHand', 'RightHand', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot')]]).any(): continue
                    for part, L in (('body', ('Hips', ch, 'Head')), ('left arm', ('LeftArm', 'LeftForeArm', 'LeftHand')), ('right arm', ('RightArm', 'RightForeArm', 'RightHand')), ('left leg', ('LeftUpLeg', 'LeftLeg', 'LeftFoot')), ('right leg', ('RightUpLeg', 'RightLeg', 'RightFoot'))):
                        for a, b in zip(L, L[1:]):
                            h = solid(st, dg, at(a), at(b), own) if in_view(s, f, (at(a) + at(b)) / 2)[0] else None
                            if h and part.endswith('arm') and (h[1] - at(L[2])).length < .11 * p.k and any(t['kind'] == 'touch' and t['q'] == part[0].upper() and t['a'] <= f <= (t['b'] or 1e9) for t in p.acts): h = None      # a hand that holds a rail is round it
                            if h: note(s, who, 'through', h[0], f, part == 'body', part=part); break
                    if new and free:
                        knees = [(at('LeftLeg', j) + at('RightLeg', j)) / 2 for j in (i - 1, i)]; W = [solid(st, dg, a, b, own) if (b - a).xy.length > .1 else None for a, b in ((at('Hips', i - 1), at('Hips')), (at(ch, i - 1), at(ch)), knees)]; h = next((h for h in W if h), None)
                        if h: note(s, who, 'moves', h[0], f, bool(W[0] or W[1]))
                    low = min('LR', key=lambda q: E[q][0][i][2]); so, later, _ = E[low]; side = 'Left' if low == 'L' else 'Right'
                    if free and np.linalg.norm(later[i] - so[i]) < .012 and at(side + 'Leg').z - at(side + 'Foot').z > .25 * p.k and in_view(s, f, so[i])[0]:
                        h = solid(st, dg, V(so[i]) + V(0, 0, .22), V(so[i]) - V(0, 0, .6), own); gap = so[i][2] - h[1].z if h else 0
                        if abs(gap) > .05: note(s, who, 'above' if gap > 0 else 'deep in', h[0], f, False, gap)
                    J = p.B['J']; fr, bk = p.B['wear']['chest'][1][1], p.B['wear']['back'][1][1]
                    turn = np.degrees(2 * np.arccos(min(1., abs(float((D[i, B['Head']] * D[i, B[ch]]).sum())))))
                    if turn > 100: note(s, who, 'neck', None, f, False, turn)
                    side_ = dict(L='Left', R='Right')
                    for q in 'LR':
                        c = qr(qi(D[i, B[ch]]), own_[q]) / p.k + J[B[ch]]
                        if abs(c[0]) < abs(J[B['LeftArm']][0]) * .72 and fr + .035 < c[1] < bk - .035 and J[B['Hips']][2] + .06 < c[2] < J[B['LeftArm']][2] and in_view(s, f, at(side_[q] + 'Hand'))[0]: note(s, who, 'self', None, f, part='left' if q == 'L' else 'right')
                L = list(P.items())
                for j, (p, (_, X, _)) in enumerate(L):
                    for q, (_, Y, _) in L[j + 1:]:
                        d = lambda a: np.linalg.norm(X[i, p.B['i'][a]] - Y[i, q.B['i'][a]])
                        if d('Hips') < .27 * min(p.k, q.k) and d('Head') < .34 and in_view(s, f, X[i, p.B['i']['Hips']])[0] | in_view(s, f, X[i, p.B['i']['Head']])[0]: note(s, p.name, ' and %s are inside each other' % q.name, None, f, True)
        for o, v in was: o.hide_viewport = v
    bad, look = [], []
    for (sn, who, what, _), g in G.items():
        parts = ' and '.join(g['parts']); feet = what in ('through', 'moves') and any(k in g['o'] for k in ('stair', 'step', 'ladder', 'ramp', 'gangway'))
        what = {'through': "'s %s %s through %s" % (parts, 'go' if len(g['parts']) > 1 else 'goes', g['o']), 'moves': ' moves through ' + g['o'], 'above': ' stands %.0f cm above %s' % (g['size'] * 100, g['o']), 'deep in': ' stands %.0f cm deep in %s' % (-g['size'] * 100, g['o']), 'self': "'s %s hand is inside their own body" % parts, 'neck': "'s head is turned %.0f degrees against the chest. A neck stops at about 80: turn the body too" % g['size']}.get(what, what)
        (bad if g['must'] > (0 if ' moves through' in what else 1) else look).append("Shot '%s', frame %s: %s%s.%s" % (sn, spans(sorted(set(g['f'])), step + 2), who, what, ' A walk is made for flat ground: give every foot its own step with stand_on().' if feet else ''))
    return bad, look[:24] + (['and %d more like these' % (len(look) - 24)] if len(look) > 24 else [])
BREAKS = dict(solid=r'through|camera is inside|inside each other|inside their own|is underneath|deep in', jump=r' jumps | slides ', weight=r'sits on nothing|stays in the air|nothing under it|floats|cm above|in one hand', cause=r"nobody's hand", together=r'stays behind', still=r'only stands? there')
def on_purpose(bad, look):
    """What the story means to be impossible is not a fault. It is still said, so somebody can see that it looks meant."""
    import re; out = [[], []]
    for i, L in enumerate((bad, look)):
        for x in L:
            m = next((m for m in FILM.get('meant', []) if re.search(BREAKS[m['law']], x) and any(re.search(r"(?<![\w.])%s(?![\w.]*\w)" % re.escape(n), x) for n in m['names'])), None)
            out[1 if m else i].append('On purpose (%s): %s Make sure the picture shows it is meant.' % (m['why'], x) if m else x)
    return out[0], out[1]
ALIVE = ('car', 'train', 'ship', 'plane', 'planet', 'cloud', 'smoke', 'dust', 'sea', 'wave', 'bicycle', 'body', 'curtain', 'cloth', 'flag', 'hand', 'pendulum', 'second', 'snow', 'rain', 'propeller', 'blade', 'wheel', 'crank', 'air', 'star', 'moon', 'sun', 'leaf fall', 'bird')
def laws():
    """What is true of everything, whatever the story is. Nothing jumps. Nothing hangs in the air. Nobody sits on nothing. Whoever is on a thing goes with it. A thing moves because something moves it. Returns (must fix, worth a look)."""
    S = FILM['shots']; bad, look = [], []; folk = {o.name for p in models.STAGED for o in p.col.objects}; mov = FILM.get('moves', [])
    def under(st, dg, a, far, own):
        a = V(a); end = far
        for _ in range(12):
            hit, loc, n, i, x, m = st.ray_cast(dg, a, V(0, 0, -1), distance=max(.001, end))
            if not hit: return None
            if x.name in own or x.hide_render or x.name.startswith(AIRY): end -= (a - loc).length + .003; a = loc - V(0, 0, .003); continue
            return x
    def corners(o, f): return np.array([tuple(K.place(x, f) @ V(c)) for x in [o] + list(o.children_recursive) if x.type == 'MESH' for c in x.bound_box][:400] or [tuple(K.place(o, f).translation)])
    for s in S:
        st = s.stage; hid = hidden(s); F = list(range(s.start, s.stop + 1)); A = [p for p in models.STAGED if p.stage == st and p.arm.name not in hid]; X = {p: p.world(p.solve(F)[1], F) for p in A}
        if len(F) < 5: continue
        for p in A:      # a body has weight: no part of it can be somewhere else a moment later
            b = [p.B['i'][n] for n in ('Hips', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot')]; Y = X[p][:, b]; on = np.array([in_view(s, f, y) for f, y in zip(F, Y)])[1:-1]; a = np.linalg.norm(Y[2:] - 2 * Y[1:-1] + Y[:-2], axis=2) * on
            for j, n in enumerate(('hips', 'head', 'left hand', 'right hand', 'left foot', 'right foot')):
                k = int(a[:, j].argmax())
                if a[k, j] > (.10 if j < 2 else .20): bad.append("Shot '%s', frame %d: the %s of %s jumps %.0f cm from one frame to the next. Start that act earlier, give it a longer over, or put the change at a cut." % (s.name, F[k + 1], n, p.name, a[k, j] * 100))
            r = next((r for r in reversed(p.runs) if r['f'] <= s.start + 3), None)
            if r and 'sit_' in r['name'] and not any(w in r['name'] for w in ('down', 'stand', 'invite')) and not p.tips:
                f = (s.start + s.stop) // 2; st.frame_set(f); h = X[p][f - s.start, p.B['i']['Hips']]
                if in_view(s, f, h)[0] and not under(st, K.dg(st), h + [0, 0, .1], .55, folk | hid): bad.append("Shot '%s': %s sits on nothing. Put a seat under them, or let them stand." % (s.name, p.name))
        for o in {id(m[0]): m[0] for m in mov if m[1] == st and m[0].name not in hid and m[2] <= s.stop and m[3] >= s.start}.values():
            G = [(max(a, s.start), min(b, s.stop)) for q, t, a, b in mov if q is o and a <= s.stop and b >= s.start]; P = np.array([tuple(K.place(o, f).translation) for f in F]); d = np.linalg.norm(np.diff(P, axis=0), axis=1); k = int(d.argmax()); near = np.delete(d[max(0, k - 3):k + 4], min(k, 3))
            if d[k] > .3 and d[k] > 4 * max(near): bad.append("Shot '%s', frame %d: '%s' jumps %.1f m in one frame. Move it over time, or at a cut." % (s.name, F[k + 1], o.name, d[k])); continue
            f0, f1 = min(a for a, _ in G), max(b for _, b in G); C = corners(o, f0); lo, hi = C.min(0), C.max(0); far = np.linalg.norm(P[f1 - s.start] - P[f0 - s.start])
            if far > .5:
                for p in A:
                    if p.arm.parent or p.rides: continue
                    h = X[p][:, p.B['i']['Hips']]; a, b = h[f0 - s.start], h[f1 - s.start]
                    if (a[:2] > lo[:2]).all() and (a[:2] < hi[:2]).all() and lo[2] - .3 < a[2] < hi[2] + 1.3 and np.linalg.norm(b - a) < far / 2: bad.append("Shot '%s': '%s' moves away and %s, who is in or on it, stays behind. Say %s.ride once." % (s.name, o.name, p.name, p.name))
            if f0 > s.start and 'fell' not in o and o.type != 'LIGHT' and not o.name.lower().startswith(ALIVE) and np.linalg.norm(hi - lo) < 4:
                T = [f for f in range(max(s.start, f0 - 4), min(s.stop, f0 + 8) + 1, 3)]; hand = any((np.maximum(np.maximum(c.min(0) - y, y - c.max(0)), 0) ** 2).sum() < .3 ** 2 for f in T for c in [corners(o, f)] for p in A for y in X[p][f - s.start, [p.B['i']['LeftHand'], p.B['i']['RightHand']]])
                if not hand and any(in_view(s, f0, c)[0] for c in C[::4]): look.append("Shot '%s', frame %d: '%s' starts to move and nobody's hand is on it. Somebody touches it first, or the picture shows what moves it." % (s.name, f0, o.name))
        for L in models.CARRIED.values():
            for g in L:
                o, b = g['obj'], g['b']
                if b is None or not s.start <= b < s.stop - 4 or o.name not in st.objects or o.name in hid: continue
                if any(h is not g and h['a'] <= b + 3 and (h['b'] or 1e9) > b for h in L) or any(m[0] is o and m[2] <= b + 4 <= m[3] + 4 for m in mov): continue
                st.frame_set(int(b) + 3); C = corners(o, int(b) + 3); c = C.mean(0); c[2] = C[:, 2].min() + .02
                if in_view(s, int(b) + 3, C).any() and not under(st, K.dg(st), c, .09, {o.name} | {x.name for x in o.children_recursive} | folk | hid): bad.append("Shot '%s', frame %d: %s lets go of '%s' and it stays in the air. Set it down on something, or let it fall with drop." % (s.name, b, g['who'].name, o.name))
    return list(dict.fromkeys(bad)), list(dict.fromkeys(look))[:12]
def framed(S):
    """Is there something to look at? People big enough to read, a picture that is never left empty, and a world behind them."""
    bad, look, small, bare = [], [], [], []; tall = SHAPE[1] / max(SHAPE); wide = SHAPE[0] / max(SHAPE)
    for s in S:
        st = s.stage; hid = hidden(s); F = list(range(s.start, s.stop + 1, 4)); A = [p for p in models.STAGED if p.stage == st and p.arm.name not in hid]; most = 0.; there = np.zeros(len(F), bool)
        for p in A:
            X = p.world(p.solve(F)[1], F)[:, [p.B['i'][b] for b in ('Head', 'Hips', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot')]]
            for i, f in enumerate(F):
                if not in_view(s, f, X[i]).any(): continue
                there[i] = True; a, q, _ = K.camera_at(s, f); d = (V(X[i, 1]) - a).dot((q - a).normalized()); lens = s.lens if s.lens_to is None else max(s.lens, s.lens_to); most = max(most, 1.75 * p.k * lens / 36. / max(d, .1) / tall)
        if there.any():
            if most < .34: small.append((s.name, most))
            for o, t, a, b in FILM.get('moves', []):
                if t != st or o.name in hid: continue
                for i, f in enumerate(F):
                    if a - 6 <= f <= b + 6 and not there[i]: M = [x for x in [o] + list(o.children_recursive) if x.type == 'MESH'][:10]; there[i] = bool(M) and in_view(s, f, [tuple(K.place(x, f).translation) for x in M]).any()
            gone = [f for f, t in zip(F, there) if not t]
            if len(gone) * 4 > 16: bad.append("Shot '%s', frames %s: everybody has left the picture and it shows nothing. Cut earlier, let the camera go with them, or keep them in it." % (s.name, spans(gone, 6)))
        f = (s.start + s.stop) // 2; st.frame_set(f); dg = K.dg(st); a, q, _ = K.camera_at(s, f); v = (q - a).normalized(); r = v.cross(V(0, 0, 1)); r = r.normalized() if r.length > 1e-4 else V(1, 0, 0); u = r.cross(v); lens = s.lens; full = 0; n = 0; what = set()
        for x in np.linspace(-.92, .92, 9):
            for y in np.linspace(-.92, .92, 14):
                w = (v + (r * x * wide + u * y * tall) * 18. / lens).normalized(); b = a.copy(); n += 1
                for _ in range(8):
                    hit, loc, nn, i, o, m = st.ray_cast(dg, b, w, distance=400.)
                    if not hit: break
                    if o.name in hid or o.hide_render or o.name.startswith(AIRY): b = loc + w * .004; continue
                    if not (nn.z > .9 and loc.z < .12): full += 1; what.add(o.name)
                    break
        if full / n < .30 or full / n < .60 and len(what) < 4: bare.append(s.name)
    if small: (bad if len(small) > max(1, len(S) // 4) else look).append("People are tiny in %s: on a phone nobody can read what they do. Come closer or use a longer lens: in most shots somebody fills at least half of the height, and in some only a face or a hand is seen." % ', '.join("'%s'" % a for a, _ in small))
    if bare: (bad if len(bare) > len(S) // 3 else look).append("The world is bare in %s: ground, sky and hardly a thing. Put in what belongs to that place and time (buildings, trees, fences, carts, people, things on the ground), some close to the camera and some far, or choose an angle with something behind them." % ', '.join("'%s'" % a for a in bare))
    return bad, look
def unseen(step=5):
    """What was staged and no camera shows: people who never come into the picture, things done outside it, and shots where nothing happens. Returns (must fix, worth a look)."""
    S = FILM['shots']; bad, look = [], []; seen = set(); still = []
    bones = ('Hips', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot')
    for s in S:
        F = sorted({*range(s.start, s.stop + 1, step), s.stop}); hid = hidden(s); inside = lambda a, b: a <= s.stop - 8 and b >= s.start + 4
        busy = 0.; folk = 0; acts = 0
        for p in models.STAGED:
            if p.stage != s.stage or p.arm.name in hid or (p.arm.parent and not p.rides): continue
            _, X = p.solve(F)[:2]; X = p.world(X, F)[:, [p.B['i'][b] for b in bones]]; on = np.array([in_view(s, f, x) for f, x in zip(F, X)]); here = on.any(1)
            starts = [(r['f'], 'walks') for r in p.runs[1:] if 'way' in r or not (r['stays'] or r.get('ends') or r['loop'])] + [(a['a'], 'reaches for something') for a in p.acts if a['kind'] == 'touch'] + [(g['a'], 'takes something') for g in p.tail.get('carry', [])]
            mine = [(f, w) for f, w in starts if s.start - 12 <= f <= s.stop - 12]
            if not here.any():
                if mine and s.start > 1: bad.append("Shot '%s': %s %s from frame %d, but is not in the picture at any moment. Bring them in front of the camera, start them earlier, or move the camera." % (s.name, p.name, mine[0][1], mine[0][0]))
                continue
            seen.add(p); folk += 1; k = np.where(here)[0]; busy = max(busy, float(np.linalg.norm(np.ptp(X[k], 0), axis=1).max())); acts += sum(s.start - 6 <= a['a'] <= s.stop - 8 for a in p.acts) + len(mine)
            for a in p.acts:
                if a['kind'] != 'touch' or not s.start - 6 <= a['a'] <= s.stop - 12: continue
                g = [f for f in F if a['a'] + a['over'] <= f <= (a['b'] or 1e9)]
                try: T = p.world(p.aboard(a['spot'], models._spots(a['spot'], np.array(g, float)), g), g) if g else []
                except Exception: continue
                if len(g) and not any(in_view(s, f, t)[0] for f, t in zip(g, T)): look.append("Shot '%s': the %s hand of %s reaches for something at frame %d that is outside the picture. Show the hand and the thing, or do without." % (s.name, 'left' if a['q'] == 'L' else 'right', p.name, a['a']))
        shown = 0
        for o, st, a, b in FILM.get('moves', []):
            if st != s.stage or o.name in hid or not inside(a, b): continue
            at = []
            for f in [f for f in F if a <= f <= b] or [max(a, s.start)]:
                st.frame_set(f); m = [x for x in [o] + list(o.children_recursive) if x.type == 'MESH'][:12]; at += [in_view(s, f, [tuple(x.matrix_world @ V(c)) for x in m for c in x.bound_box]).mean() if m else 1.]
            if max(at) > .25: shown += 1
            elif a >= s.start: look.append("Shot '%s': '%s' moves at frames %d-%d and the picture does not show it." % (s.name, o.name, a, b))
        if folk and not shown and busy < .22:
            if s.start == 1: bad.append("The first shot '%s' shows somebody who only stands there. Open on something being done: a hand that reaches, somebody who steps up, takes, opens, looks over their shoulder and goes." % s.name)
            elif not acts: still.append(s.name)
    a, b = framed(S); bad += a; look += b
    for p in models.STAGED:
        if p not in seen and any(s.stage == p.stage for s in S) and not p.arm.parent: (bad if len(p.runs) > 1 or any(a['kind'] == 'touch' for a in p.acts) else look).append('%s is staged, but never in the picture in any shot. Bring them in, or leave them out.' % p.name)
    if still: (bad if len(still) > max(1, len(S) // 4) else look).append("In %s the people only stand there. Give each a small act that belongs to the line: they turn to somebody, step closer, put something down, look at what is being talked about." % ', '.join("'%s'" % n for n in still))
    return bad, list(dict.fromkeys(look))[:16]
STANDS = ('telephone', 'cup', 'bottle', 'book', 'crate', 'barrel', 'chair', 'armchair', 'desk', 'table', 'bed', 'shelf', 'cabinet', 'console', 'microphone', 'desk lamp', 'floor lamp', 'candle lamp', 'lantern lamp')
def floating(st):
    """Things that should stand on something and don't."""
    dg = K.dg(st); out = []; taken = {g['obj'].name for g in people.HELD}
    for o in st.objects:
        if o.type != 'EMPTY' or o.parent is not None or o.animation_data or o.name in taken or o.hide_render or o.name.split('.')[0] not in STANDS: continue
        own = {x.name for x in o.children_recursive}; a = o.matrix_world.translation + V(0, 0, .03); v = V(0, 0, -1); L = 30.; low = None
        for _ in range(12):
            hit, loc, n, i, x, m = st.ray_cast(dg, a, v, distance=L)
            if not hit: break
            if x.name in own or x.name.startswith(AIRY): L -= (a - loc).length + .002; a = loc + v * .002; continue
            low = (x, o.matrix_world.translation.z - loc.z if n.z > 0 else 0.); break      # coming out of its underside means we started inside it
        if low is None: out.append("'%s' at %.1f, %.1f, %.1f has nothing under it." % (o.name, *o.matrix_world.translation))
        elif low[1] > .06: out.append("'%s' at %.1f, %.1f, %.1f floats %.2f m above '%s'." % (o.name, *o.matrix_world.translation, low[1], low[0].name))
    return out
def lollipops(st):
    """A big ball on a pole, meant as a tree."""
    O = [(o, [o.matrix_world @ V(c) for c in o.bound_box]) for o in st.objects if o.type == 'MESH' and not o.hide_render and o.name.split('.')[0] in ('ball', 'rod', 'lathe')]; n = 0
    for o, b in O:
        c = sum(b, V((0, 0, 0))) / 8; r = max(o.dimensions) / 2
        if not o.name.startswith('ball') or r < .7: continue
        for q, e in O:
            t = max(v.z for v in e); m = sum(e, V((0, 0, 0))) / 8
            if not q.name.startswith('ball') and (m.xy - c.xy).length < r * .4 and c.z - r * 1.15 < t < c.z + r and min(v.z for v in e) < c.z - r * 1.2: n += 1; break
    return ["%d big ball%s on a pole: nobody takes that for a tree. Use tree(at, h, kind='leafy'), with another seed for each." % (n, '' if n == 1 else 's, each')] if n else []
def between(s, f):
    """What stands between the camera and the thing the shot looks at, if anything."""
    ready(s, f); p, q, d = K.camera_at(s, f); st = s.stage; dg = K.dg(st); a = p.copy(); v = (q - p).normalized(); L = (q - p).length; hid = hidden(s)
    tgt = s.look[0] if isinstance(s.look, (tuple, list)) and not isinstance(s.look[0], (int, float)) else s.look; mine = {o.name for o in tgt.col.objects} if hasattr(tgt, 'col') else ({tgt.name} | {o.name for o in tgt.children_recursive} if hasattr(tgt, 'matrix_world') else set()); near = None
    for _ in range(12):
        hit, loc, n, i, o, m = st.ray_cast(dg, a, v, distance=max(.001, L - (a - p).length))
        if not hit: break
        if o.name in hid or o.hide_render or 'air' in o or 'puff' in o or o.name.startswith(AIRY): a = loc + v * .002; continue
        if o.name not in mine and not (o.parent and o.parent.name.startswith('planet')) and (loc - p).length < L - .45: near = (o, (loc - p).length)
        break
    tight = [o for k in range(26) for hit, loc, n, i, o, m in [st.ray_cast(dg, p, V(math.cos(k * 2.4) * (1 - (k / 13 - 1) ** 2) ** .5, math.sin(k * 2.4) * (1 - (k / 13 - 1) ** 2) ** .5, k / 13 - 1) if abs(k / 13 - 1) < 1 else V(0, 0, 1), distance=.05)] if hit and o.name not in hid and 'air' not in o]
    return near, tight[0] if tight else None
def inspect():
    """Things a picture can hide. Returns (must fix, worth a look)."""
    bad, look = [], []; S = FILM['shots']; W = {}; H = {}; seen = set()
    if not S: return ['scene.py makes no shots'], []
    for s in S:
        n = (s.stop - s.start + 1) / FPS
        if n < 1.4: bad.append("Shot '%s' lasts %.1f seconds. Give it at least 2, or fold it into its neighbour." % (s.name, n))
        elif n < 2: look.append("Shot '%s' lasts only %.1f seconds." % (s.name, n))
        clear, lost = True, False
        for f in sorted({s.start + 1, *(round(s.start + (s.stop - s.start) * q / 4) for q in (1, 2, 3)), s.stop - 1}):
            o, t = between(s, f)
            for g, x in pierced(s, f): H.setdefault((s.name, g[0], g[1].name), (f, called(x)))
            if clear and t: bad.append("Shot '%s', frame %d: the camera is inside or touching %s." % (s.name, f, called(t))); clear, lost = False, True
            elif clear and o: look.append("Shot '%s', frame %d: %s stands %.1f m in front of the camera, before what the shot looks at." % (s.name, f, called(o[0]), o[1])); clear = False
            for p, what, must in misplaced(s, f): W.setdefault((p.name, what, must), []).append((s.name, f))
        if not lost:      # between those moments the camera or somebody else may have moved into the other
            for f in range(s.start, s.stop + 1, 5):
                o, t = between(s, f); t = t or (o[0] if o and o[1] < .3 else None)
                if t: bad.append("Shot '%s', frame %d: the camera is inside or touching %s. It films from there for a moment, so the picture is lost. Move the camera's path or whatever is in it." % (s.name, f, called(t))); break
        if s.stage.name not in seen: seen.add(s.stage.name); look += floating(s.stage); bad += lollipops(s.stage)
    for (sn, n, o), (f, x) in H.items(): look.append("Shot '%s', frame %d: '%s' in %s's hand goes through %s." % (sn, f, o, n, x))
    for (n, what, must), at in W.items(): (bad if must else look).append("%s: %s, shot '%s' frame %d%s." % (n, what, *at[0], ' and later' if len(at) > 1 else ''))
    if len(S) > max(4, FILM['frames'] / FPS / 2.8): look.append('%d shots in %.0f seconds is a lot. Fewer, longer shots look more like a documentary.' % (len(S), FILM['frames'] / FPS))
    for p in people.CAST:
        for q in 'LR':
            for f, h, _ in p.keys['hand' + q]:
                if f > 1 and h != 'hang' and h[0] == 'world' and any(w.f0 + 4 < f < w.f1 - 5 for w in p.walks): look.append("%s's %s hand reaches for something at frame %d while still walking. Let the walk stop first." % (p.name, 'left' if q == 'L' else 'right', f))
        M = {}
        for s in S:
            if p.arm.name in s.stage.objects:
                for f, n, h, d in p.misses(range(s.start, s.stop + 1, 2)): M.setdefault((s.name, h), []).append((f, d))
        for (sn, h), v in M.items(): bad.append("Shot '%s': %s's %s hand is up to %.0f cm away from what it should touch, frames %s. Bring them closer, or move the target." % (sn, p.name, 'left' if h == 'L' else 'right', max(d for _, d in v) * 100, spans([f for f, _ in v])))
    lost = {}
    for e in FILM['sounds']:
        if not e.get('always') and not any(s.stage == e['stage'] and s.start <= e['frame'] <= s.stop for s in S): lost.setdefault((e['stage'].name, e['kind']), []).append(e['frame'])
    for (st, k), v in lost.items(): look.append("Nobody hears the sound '%s' at frame %s. It was written under stage('%s'), and that place isn't on screen then. Write it under the place where it happens." % (k, spans(sorted(v)), st))
    bad += models.unlikely(S, hidden); 
    for law in (unseen, laws): a, b = law(); bad += a; look += b
    for p in models.STAGED:
        M = {}
        for s in S:
            if s.stage == p.stage and p.arm.name not in hidden(s):
                for f, h, d in p.misses(range(s.start, s.stop + 1, 2)): M.setdefault((s.name, h), []).append((f, d))
        for (sn, h), v in M.items(): bad.append("Shot '%s': the %s of %s is up to %.0f cm away from the spot it was given, frames %s. It's further than they can reach. Bring them closer, or move the spot." % (sn, h, p.name, max(d for _, d in v) * 100, spans([f for f, _ in v])))
    a, b = bumps(); return on_purpose(bad + a, look + b)
def plan():
    """Everything the sound and the captions need, so the film can be finished without opening the scene again."""
    S = FILM['shots']; out = []; on = lambda st, f: next((s for s in S if s.start <= f <= s.stop and s.stage == st), None)
    def heard(s, f, at):
        p, q, d = K.camera_at(s, f); v = V(point_of(at, f)) - p; r = (q - p).normalized().cross(V(0, 0, 1)); return max(-26., min(5., 9 - 20 * math.log10(max(.6, v.length)))) - 0, max(-.8, min(.8, v.normalized().dot(r.normalized()) * .9))
    for e in FILM['sounds']:
        s = on(e['stage'], e['frame']); db = e.get('db', 0.); pan = 0.
        if s is None and not e.get('always'): continue
        if e.get('at') is not None and s: d, pan = heard(s, e['frame'], e['at']); db += d
        out.append((e['frame'], e['kind'], round(db, 1), round(pan, 2), e.get('surface'), e.get('length')))
    for p in people.CAST:
        for w in p.walks:
            for k in range(1, w.N + 1):
                f = round(w.f0 + k / w.rate); s = next((s for s in S if s.start <= f <= s.stop and p.arm.name in s.stage.objects), None)
                if s and not any(p is h for h in s.hide): q, _ = w.mark(k, 'R' if k % 2 else 'L'); d, pan = heard(s, f, (q.x, q.y, 0.)); out.append((f, 'step', round(d - 1.5, 1), round(pan, 2), s.stage.get('surface', 'hard'), None))
    def place(s): L = json.loads(s.stage.get('sounds', '[]')); g = [x for x in L if x[0] <= s.start + 2] or L[:1]; return tuple(g[-1][1:]) if g else ('room', 0.)
    walk = []
    for p in models.STAGED:
        for s in S:
            if s.stage == p.stage and p.arm.name not in hidden(s): walk += [(f, *heard(s, f, at), s.stage.get('surface', 'hard')) for f, at in p.steps(range(s.start, s.stop + 1))]
    for f, d, pan, on_ in walk:      # in a crowd only the nearest feet are heard
        if sum(abs(g - f) < 3 and e > d for g, e, *_ in walk) < 2: out.append((f, 'step', round(d - 1.5, 1), round(pan, 2), on_, None))
    return dict(frames=FILM['frames'], words=FILM['words'], shots=[(s.start, s.stop, *place(s)) for s in S], names=[s.name for s in S], sounds=sorted(out), music=FILM['music'], busy=[bool(s.stage.get('busy')) for s in S])

def develop(st, ev):
    """Set a shot's exposure. A clip on a screen keeps its own brightness: a dark room must not lift it until its colours wash out."""
    st.view_settings.exposure = ev
    for m in bpy.data.materials:
        if 'screen' in m: next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Emission Strength'].default_value = m['screen'] * 2 ** -ev
def expose(S, tmp):
    """Meter every shot, then pull shots of one place towards each other so the light doesn't jump at a cut."""
    for s in S: meter(s, tmp)
    for st in {s.stage for s in S}:
        G = [s for s in FILM['shots'] if s.stage == st]; E = [getattr(s, 'ev', None) if getattr(s, 'ev', None) is not None else meter(s, tmp) for s in G]; m = float(np.median([e - s.light for s, e in zip(G, E)]))
        for s, e in zip(G, E):
            if not getattr(s, 'even', False): s.ev = (e - s.light) * .62 + m * .38 + s.light; s.even = True
def let_go(st, done=False):
    """Give back the memory of a place. Blender holds on to every place it has drawn, several GB each, until this is switched off."""
    st.render.use_persistent_data = False
    if done: people.CAST[:] = [p for p in people.CAST if p.arm.name not in st.objects]; bpy.data.batch_remove([o for o in st.objects if len(o.users_scene) == 1]); bpy.data.orphans_purge(do_recursive=True)
def shoot(root, quality='standard', only=None, sig='', fresh=False, until=None):
    """Render every frame that is missing or out of date. until: the clock time to stop cleanly at; the next run carries on. Returns how many frames are left."""
    late = lambda: bool(until) and time.time() > until
    raw, out = os.path.join(root, 'work', 'raw'), os.path.join(root, 'frames'); [os.makedirs(p, exist_ok=True) for p in (raw, out)]; book = os.path.join(root, 'work', 'frames.json'); B = json.load(open(book)) if os.path.isfile(book) else {}; stats = os.path.join(root, 'work', 'stats.json'); ST = json.load(open(stats)) if os.path.isfile(stats) else {}; S = FILM['shots']; todo = []; reach = steady.REACH
    for s in S:
        k = '%s|%d-%d' % (s.name, s.start, s.stop); s.book = k; fs = list(range(s.start, s.stop + 1)); old = B.get(k) != sig + quality
        if only is not None:
            if s.name not in only: B[k] = sig + quality if B.get(k) else B.get(k); continue
            old = old or fresh
        if old or fresh: [os.remove(p) for f in fs for p in [os.path.join(out, '%04d.png' % f)] if os.path.exists(p)]
        need = [f for f in fs if not os.path.exists(os.path.join(out, '%04d.png' % f))]; B[k] = sig + quality
        if need: todo.append((s, need))
    json.dump({k: v for k, v in B.items() if v and k in {s.book if hasattr(s, 'book') else '' for s in S}}, open(book, 'w')); total = sum(len(n) for _, n in todo)
    if not total: print('Every frame is already rendered.', flush=True); return 0
    [os.remove(os.path.join(raw, p)) for p in os.listdir(raw) if p[:4].isdigit()]      # left by a run that was cut off
    print('RENDERING %d of %d frames at %s (%dx%d)' % (total, FILM['frames'], quality, *QUALITY[quality]['size']), flush=True); W = Steady(raw, out, ST); t0 = time.time(); n = 0; clock = []
    for st in dict.fromkeys(s.stage for s, _ in todo):
        mine = [(s, need) for s, need in todo if s.stage == st]; fr = sorted({f for s, _ in mine for f in range(s.start - 2, s.stop + 3)})
        if bpy.context.window: bpy.context.window.scene = st
        expose([s for s, _ in mine], raw)
        for p in cast_in(st): p.bake(fr)
        for s, need in mine:
            bake_camera(s, range(s.start - 2, s.stop + 3)); settings(st, quality, True); st.camera = s.cam; develop(st, s.ev); r = st.render; r.image_settings.color_depth = '16'; fo = st.compositing_node_group.nodes['motion']; fo.directory = raw; dress_shot(s); want = sorted({q for f in need for q in range(max(s.start, f - reach), min(s.stop, f + reach) + 1)}); W.shot(need, want)
            for f in want:
                if late(): break
                st.frame_set(f); st.compositing_node_group.nodes['blur'].inputs['Shutter'].default_value = 0. if f in (s.start, s.stop) else .4; K.face_puffs(st, s.cam.matrix_basis.to_quaternion()); r.filepath = os.path.join(raw, '%04d.png' % f); fo.file_name = '%04d' % f; bpy.ops.render.render(write_still=True, scene=st.name); e = [p for p in os.listdir(raw) if p.startswith('%04d' % f) and p.endswith('.exr')]
                if e and e[0] != '%04d.exr' % f: os.replace(os.path.join(raw, e[0]), os.path.join(raw, '%04d.exr' % f))
                W.drawn(f); n += 1
                clock.append(time.time()); clock[:] = clock[-60:]
                if n % 12 == 0: json.dump(ST, open(stats, 'w'))
                if n in (12, 24) or n % 48 == 0: q = (clock[-1] - clock[min(4, len(clock) // 2)]) / max(1, len(clock) - 1 - min(4, len(clock) // 2)); left = max(0, total - n) * q; print("FRAME %d of %d  shot '%s'  %.1f s a frame  about %d min left" % (n, total, s.name, q, math.ceil(left / 60)), flush=True)
            W.finish(cut=late()); dress_shot(s, False); json.dump(ST, open(stats, 'w'))
            if late(): left = sum(not os.path.exists(os.path.join(out, '%04d.png' % q)) for _, fs in todo for q in fs); print('RENDERED %d frames in %.1f minutes, %d left' % (n, (time.time() - t0) / 60, left), flush=True); return left
        for p in cast_in(st): p.arm.animation_data_clear()
        let_go(st, True)
    print('RENDERED %d frames in %.1f minutes' % (n, (time.time() - t0) / 60), flush=True); return 0
