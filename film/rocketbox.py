"""Free people with a skeleton, and free movements for them, from Microsoft's Rocketbox library: https://github.com/microsoft/Microsoft-Rocketbox
Copyright (c) 2020 Microsoft, MIT licence: free for anything, also in films that make money. The licence text is saved next to what is fetched.

A person arrives as models/<name>.glb with Mixamo's bone names, rounder than the original, in its own skin and clothes."""
import bpy, os, re, json, shutil, tempfile
import numpy as np
from concurrent.futures import ThreadPoolExecutor
from fetch import library
HERE = os.path.dirname(os.path.abspath(__file__)); BOOK = json.load(open(os.path.join(HERE, 'rocketbox.json'), encoding='utf-8'))
RAW = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/%s/' % BOOK['commit']
SIDE = dict(L='Left', R='Right'); FING = {'0': 'Thumb', '1': 'Index', '2': 'Middle', '3': 'Ring', '4': 'Pinky'}
BONES = {'Pelvis': 'Hips', 'Spine': 'Spine', 'Spine1': 'Spine1', 'Spine2': 'Spine2', 'Neck': 'Neck', 'Head': 'Head'} | {'%s %s' % (q, a): SIDE[q] + b for q in 'LR' for a, b in (('Thigh', 'UpLeg'), ('Calf', 'Leg'), ('Foot', 'Foot'), ('Toe0', 'ToeBase'), ('Clavicle', 'Shoulder'), ('UpperArm', 'Arm'), ('Forearm', 'ForeArm'), ('Hand', 'Hand'))}
BONES |= {'%s Finger%s%s' % (q, i, k): '%sHand%s%d' % (SIDE[q], n, j + 1) for q in 'LR' for i, n in FING.items() for j, k in enumerate(('', '1', '2'))}
LIKE = dict(stewardess='suit blouse', hostess='suit blouse', secretary='suit blouse', waitress='suit blouse', attendant='suit blouse', captain='pilot', pilot='airline', prisoner='prisoner', inmate='prisoner', convict='prisoner', thief='jacket', robber='jacket', burglar='hooded', spy='suit', agent='suit detective', fbi='suit detective', inspector='suit detective', salesman='suit', president='suit', inventor='waistcoat professor', teacher='professor', astronomer='professor', king='robe', monk='robe', miner='worker', mechanic='overalls', sheriff='police', sailor='ship sailor', crew='ship pilot', passenger='man woman', farmer='farmer farmhand', policeman='police', cop='police', officer='police pilot', fireman='firefighter', worker='builder', workman='worker', businessman='suit', banker='suit', lawyer='suit', politician='suit', scientist='laboratory', guard='guard security', gentleman='suit', child='boy girl', kid='child', army='soldier', soldier='soldier', hospital='doctor nurse', engineer='worker',
    talking='talk', speaking='talk', walking='walk', running='run', sitting='sit', standing='idle neutral', stands='idle', waiting='waiting', knocking='knock', reading='newspaper documents', phone='cell_phone', telephone='cell_phone', writing='note work_table', working='work', typing='work_table', clapping='claphands', applause='claphands', waving='wave', laughing='laugh', listening='listen', dancing='dancing', crouching='crouch', kneeling='crouch', turning='turn', drinking='drink', nervous='nervous', limping='injured', limp='injured', drunk='drunk', opening='try_door', open='try_door', photographer='take_picture', camera='take_picture', angry='angry', sad='sad', chair='chair', desk='table', nod='accept', nodding='accept', shaking='deny', thinking='thoughtful', cold='shake_arms', tired='yawn',
    worried='nervous stressed', worry='nervous', scared='nervous', afraid='nervous', frightened='nervous', fear='nervous', panic='nervous stressed', anxious='nervous', stressed='nervous', surprised='excited nervous', shocked='nervous', shock='nervous', happy='laugh cheer', crying='sad', proud='self', confident='self', bored='waiting yawn', impatient='waiting shake_leg', unsteady='drunk', balance='drunk', balancing='drunk', stumbling='drunk', wounded='injured', hurt='injured bruised', radio='cell_phone headphones', headset='headphones', microphone='cell_phone', wind='shake_arms', smoking='drinking', sneaking='walk_slow crouch', creeping='walk_slow crouch', hiding='crouch', bending='crouch', looking='look_around', marching='walk_self', hurrying='walk_fast', fleeing='run_fast', escaping='run_fast', shouting='talk_angry', arguing='talk_angry', explaining='presentation', showing='presentation', speech='presentation', greeting='wave', goodbye='wave', searching='look_around documents_check', watching='look_around', counting='documents', letter='documents newspaper', money='documents', map='documents', briefcase='hold_bag', suitcase='hold_bag', cart='trolley', locked='try_door', driving='sit_table', steering='sit_table', cooking='work_table', cleaning='work_table dust', repairing='work', digging='work_mid', building='work', photo='take_picture', sleeping='chair_breathe', resting='relaxed')
WOMEN = set('stewardess hostess secretary waitress nurse maid actress housewife widow wife mother queen princess lady'.split())
def _forms(w):
    """A word and what it is without its ending: crouches, crouching and crouched are all crouch."""
    out = [w]
    for e in ('s', 'es', 'd', 'ed', 'ing'):
        q = w[:-len(e)]
        if w.endswith(e) and len(q) > 2: out += [q] + ([q + 'e'] + [q[:-1]] * (q[-1] == q[-2] and len(q) > 3) if e == 'ing' else [])
    return out
for w in list(LIKE): [LIKE.setdefault(q, LIKE[w]) for q in _forms(w)[1:]]
def does(k):
    """What somebody does in a movement and for how long. All of them were measured once: "takes" in rocketbox.json."""
    t, far = BOOK['takes'][k]; n = k[2:]; how = 'sits down' if 'sit_down' in n else 'gets up' if 'stand_up' in n or n == 'crouch_out' else 'crouches down' if n == 'crouch_in' else 'crouches' if 'crouch' in n else 'sits' if n.startswith('sit_') else 'runs' if n.startswith('run') else 'walks' if far > 1 or 'walk' in n else 'stands'
    return '%s, %s s%s' % (how, '%.0f' % t if t >= 9.5 else '%.1f' % t, ', %.1f m a second' % (far / t) if far > 1 else '')
def unknown(kind, words):
    """The words nobody and nothing in the library is called. What find gives for them is the nearest it knows."""
    T = ' '.join(k.replace('_', ' ') + ' ' + v[2] for k, v in BOOK['people'].items()).lower() if kind == 'person' else ' '.join(BOOK['movements']).replace('_', ' ')
    return [w for w in re.findall(r'[a-z]+', words.lower()) if len(w) > 2 and w not in ('the', 'with', 'and', 'his', 'her', 'who', 'for', 'she', 'man', 'men', 'woman', 'women', 'person', 'somebody', 'someone', 'old', 'young') and not any(re.search(r'\b' + q, T) for q in _forms(w))]
def find(kind, words, most=40):
    """The best matches for some words, and how many more there are."""
    W = [w for w in re.findall(r'[a-z0-9]+', words.lower()) if w not in ('a', 'an', 'the', 'of', 'with', 'and', 'in', 'on', 'at', 'his', 'her')]; out = []
    if not W: raise ValueError('Say what to look for, for example: get "<film folder>" person find "man in a dark suit"')
    if kind == 'person':
        want = 'w' if set(W) & WOMEN else 'm' if any(w.endswith('man') and not w.endswith('woman') and len(w) > 3 for w in W) else ''
        for k, (f, t, d) in BOOK['people'].items():
            T = (k.replace('_', ' ') + ' ' + d).lower(); hit = lambda q: bool(re.search(r'\b%s(s|es)?\b' % re.escape(q), T)); s = sum(max([2. * hit(v) for v in _forms(w)] + [1.2 * hit(q) for v in _forms(w) for q in LIKE.get(v, '').split()]) for w in W)
            if s: out.append((s + 2. * (want == ('w' if 'female' in k else 'm')), k, d))
    else:
        sex = 'f' if set(W) & {'woman', 'female', 'girl', 'she', 'her'} else 'm' if set(W) & {'man', 'male', 'boy', 'he'} else ''; W = [w for w in W if w not in ('woman', 'female', 'girl', 'she', 'man', 'male', 'boy', 'he')]
        for k in BOOK['movements']:
            if sex and k[0] != sex: continue
            has = lambda q: '_' + q in '_' + k; s = sum(max([2. * has(v) + k[2:].startswith(v) for v in _forms(w)] + [1.5 * has(q) + k[2:].startswith(q) for v in _forms(w) for q in LIKE.get(v, '').split()]) for w in W)
            if s or not W: out.append((s, k, ('a woman ' if k[0] == 'f' else 'a man ') + does(k)))
    out.sort(key=lambda q: (-q[0], q[1] if kind == 'person' else q[1][2:], q[1])); return [(k, d) for s, k, d in out[:most]], max(0, len(out) - most)
def credit(root):
    p = os.path.join(library(root), 'from Microsoft Rocketbox.txt')
    if not os.path.isfile(p):
        from fetch import _get
        os.makedirs(os.path.dirname(p), exist_ok=True); L = _get(RAW + 'LICENSE.md').decode('utf-8', 'replace'); open(p, 'w', encoding='utf-8').write('People and movements in this folder that come from https://github.com/microsoft/Microsoft-Rocketbox\n\n' + L)
def movement(root, name, say=print):
    from fetch import _get
    if name not in BOOK['movements']: raise ValueError('There is no movement "%s". Look with: get "<film folder>" movement find "%s"' % (name, name.replace('_', ' ')))
    to = os.path.join(library(root), name + '.fbx')
    if os.path.isfile(to): return 0
    os.makedirs(os.path.dirname(to), exist_ok=True); _get(RAW + 'Assets/' + BOOK['movements'][name].replace(' ', '%20'), to + '.part'); os.replace(to + '.part', to); credit(root); return os.path.getsize(to) / 1e6
def _tga(p):
    """An uncompressed TGA as an array, bottom row first, red green blue (alpha), 0 to 1."""
    b = open(p, 'rb').read(); w, h, d = b[12] + 256 * b[13], b[14] + 256 * b[15], b[16] // 8
    if b[2] != 2: raise ValueError('unexpected picture')
    a = np.frombuffer(b, np.uint8, w * h * d, 18 + b[0]).reshape(h, w, d); a = a[..., [2, 1, 0, 3][:d]]; return (a[::-1] if b[17] & 32 else a).astype(np.float32) / 255
def _save(a, name, folder, res, kind='JPEG'):
    k = max(1, a.shape[1] // res); a = a[:a.shape[0] // k * k, :a.shape[1] // k * k].reshape(a.shape[0] // k, k, a.shape[1] // k, k, -1).mean((1, 3)) if k > 1 else a; h, w, d = a.shape; im = bpy.data.images.new(name, w, h, alpha=d == 4); q = np.ones((h, w, 4), np.float32); q[..., :d] = a; im.pixels.foreach_set(q.ravel()); im.file_format = kind; p = os.path.join(folder, name + ('.jpg' if kind == 'JPEG' else '.png')); im.filepath_raw = p; im.save(quality=93) if kind == 'JPEG' else im.save(); bpy.data.images.remove(im); return p
def person(root, name, res=None, say=print):
    from fetch import _get
    if name not in BOOK['people']: raise ValueError('There is no person "%s". Look with: get "<film folder>" person find "man in a dark suit"' % name)
    to = os.path.join(library(root), name + '.glb'); note = os.path.join(library(root), 'sizes.json'); had = json.load(open(note, encoding='utf-8')) if os.path.isfile(note) else {}
    if os.path.isfile(to) and (res is None or had.get(name, 2048) == res): return 0
    res = res or 2048; fbx, tex, what = BOOK['people'][name]; base = fbx.rsplit('/', 2)[0]; os.makedirs(os.path.dirname(to), exist_ok=True); tmp = tempfile.mkdtemp(prefix='person ')
    try:
        J = [(RAW + 'Assets/' + fbx, os.path.join(tmp, 'body.fbx'))] + [(RAW + 'Assets/%s/Textures/%s' % (base, t.replace(' ', '%20')), os.path.join(tmp, t)) for t in tex if 'wr' not in t]
        with ThreadPoolExecutor(4) as P: list(P.map(lambda j: _get(j[0], j[1]), J))
        _build(tmp, to, name, res); credit(root); had[name] = res; json.dump(had, open(note, 'w', encoding='utf-8')); return os.path.getsize(to) / 1e6
    finally: shutil.rmtree(tmp, ignore_errors=True)
def _build(tmp, to, name, res):
    from models import _aside
    with _aside() as A:
        bpy.ops.import_scene.fbx(filepath=os.path.join(tmp, 'body.fbx'), use_anim=False); new = A.new(); arm = next(o for o in new if o.type == 'ARMATURE'); body = [o for o in new if o.type == 'MESH']
        for b in arm.data.bones: k = re.sub(r'^Bip\d+ ', '', b.name); b.name = 'mixamorig:' + BONES.get(k, 'x' + k.replace(' ', ''))
        F = {q.lower(): os.path.join(tmp, q) for q in os.listdir(tmp)}
        def pic(m, *words):
            """The file for one material: the one its own node names, or the nearest."""
            L = [os.path.basename(n.image.filepath.replace('\\', '/')).lower() for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image]; L = [q for q in L if any(w in q for w in words)]; q = next((q for q in L if q in F), None)
            if not q: k = m.name.lower().split('.')[0]; q = next((q for q in F if q.startswith(k) and any(w in q for w in words)), None)
            return F.get(q)
        mats = {s.material for o in body for s in o.material_slots if s.material}; col = {m.name: _tga(p) for m in mats if (p := pic(m, 'color'))}
        for m in mats:
            t = m.node_tree; c = col.get(m.name); p = pic(m, 'normal'); t.nodes.clear(); o = t.nodes.new('ShaderNodeOutputMaterial'); b = t.nodes.new('ShaderNodeBsdfPrincipled'); t.links.new(b.outputs[0], o.inputs[0]); b.inputs['Roughness'].default_value = .72; b.inputs['Specular IOR Level'].default_value = .35
            if c is not None:
                clear = c.shape[2] == 4 and c[..., 3].min() < .9; d = c.copy() if clear else c[..., :3].copy()
                i = t.nodes.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(_save(d, name + ' ' + m.name, tmp, res if not clear else min(res, 1024), 'PNG' if clear else 'JPEG')); t.links.new(i.outputs[0], b.inputs['Base Color'])
                if clear: t.links.new(i.outputs[1], b.inputs['Alpha'])
            if p: n = _tga(p)[..., :3]; i = t.nodes.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(_save(n, name + ' ' + m.name + ' bumps', tmp, res)); i.image.colorspace_settings.name = 'Non-Color'; k = t.nodes.new('ShaderNodeNormalMap'); t.links.new(i.outputs[0], k.inputs[1]); t.links.new(k.outputs[0], b.inputs['Normal'])
        for o in body: _rounder(o)
        for o in A.s.objects: o.select_set(o in body or o == arm)
        A.s.view_layers[0].objects.active = arm; bpy.ops.export_scene.gltf(filepath=to, export_format='GLB', use_selection=True, export_animations=False, export_image_format='AUTO', export_yup=True, export_skins=True, export_def_bones=False)
def _rounder(o):
    """Four times the faces, so the outline has no corners."""
    import bmesh; me = o.data; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.join_triangles(bm, faces=bm.faces[:], angle_face_threshold=.7, angle_shape_threshold=.7, cmp_seam=True, cmp_uvs=True, cmp_materials=True); bm.to_mesh(me); bm.free()
    if me.has_custom_normals: me.normals_split_custom_set([(0, 0, 0)] * len(me.loops))
    k = o.modifiers.new('round', 'SUBSURF'); k.levels = k.render_levels = 1; k.boundary_smooth = 'PRESERVE_CORNERS'; o.modifiers.move(o.modifiers.find('round'), 0); arm = [m for m in o.modifiers if m.type == 'ARMATURE']; [setattr(m, 'show_viewport', False) for m in arm]; dg = bpy.context.evaluated_depsgraph_get(); new = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); o.modifiers.remove(o.modifiers['round']); [setattr(m, 'show_viewport', True) for m in arm]; o.data = new; new.polygons.foreach_set('use_smooth', [True] * len(new.polygons))
