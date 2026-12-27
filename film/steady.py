"""Holding surfaces still. Every rendered frame comes with the true movement of each pixel, so the frames either side
can be laid exactly on top of it and averaged. That removes the crawling and flicker a clean single frame hides."""
import json, os, subprocess, sys
import numpy as np

REACH = 3          # how many frames either side are laid over one
GRAIN = .0055
PIECE = 12         # frames one helper cleans
HELPERS = max(1, min(8, (os.cpu_count() or 4) // 4))

def save(path, a, quality=92):
    import OpenImageIO as oiio
    a = np.clip(np.asarray(a, np.float32), 0, 1); s = oiio.ImageSpec(a.shape[1], a.shape[0], 3, 'uint8')
    if path.endswith('.jpg'): s.attribute('CompressionQuality', quality)
    t = path[:-4] + '~' + path[-4:]; o = oiio.ImageOutput.create(t); o.open(t, s); o.write_image((a * 255 + .5).astype(np.uint8)); o.close(); os.replace(t, path)      # so a picture is whole or not there at all

def read_raw(path):
    import OpenImageIO as oiio
    i = oiio.ImageInput.open(path)
    if i is None: raise IOError(oiio.geterror())
    s = i.spec(); a = np.asarray(i.read_image(0, 0, 0, s.nchannels, 'float'), np.float32).reshape(s.height, s.width, s.nchannels); i.close(); return a, list(s.channelnames)
def read_picture(path): return read_raw(path)[0][:, :, :3]
def read_motion(path):
    """(to the previous frame, to the next frame, depth). x runs right, y runs down, in pixels."""
    import OpenImageIO as oiio
    i = oiio.ImageInput.open(path); C = {}; k = 0
    if i is None: raise IOError(oiio.geterror())
    while i.seek_subimage(k, 0):
        s = i.spec(); a = np.asarray(i.read_image(k, 0, 0, s.nchannels, 'float'), np.float32).reshape(s.height, s.width, s.nchannels)
        for j, n in enumerate(s.channelnames): C[n.lower()] = a[:, :, j]
        k += 1
    i.close(); g = lambda *w: next(v for n, v in C.items() if n.endswith(w)); return np.stack([g('motion.r', 'motion.x'), -g('motion.g', 'motion.y')], -1), np.stack([-g('motion.b', 'motion.z'), g('motion.a', 'motion.w')], -1), next(v for n, v in C.items() if 'depth' in n)
def sample(a, x, y):
    """Bilinear lookup. a is (h, w) or (h, w, c)."""
    h, w = a.shape[:2]; x = np.clip(x, 0, w - 1.001); y = np.clip(y, 0, h - 1.001); i = x.astype(np.int32); j = y.astype(np.int32); fx = (x - i).astype(np.float32); fy = (y - j).astype(np.float32); k = j * w + i; b = a.reshape(h * w, -1); fx = fx.reshape(-1, 1); fy = fy.reshape(-1, 1); k = k.ravel(); r = (b[k] * (1 - fx) + b[k + 1] * fx) * (1 - fy) + (b[k + w] * (1 - fx) + b[k + w + 1] * fx) * fy; return r.reshape(a.shape)
def soften(a, r=1):
    """Small box blur, for judging differences over a patch and not a single pixel."""
    p = np.pad(a, ((r + 1, r), (r + 1, r)), 'edge').cumsum(0).cumsum(1); n = 2 * r + 1; return (p[n:, n:] - p[:-n, n:] - p[n:, :-n] + p[:-n, :-n]) / (n * n)
_G = {}
def grid(h, w):
    if (h, w) not in _G: y, x = np.mgrid[0:h, 0:w].astype(np.float32); _G[h, w] = (x, y)
    return _G[h, w]
def corners(x, y, h, w):
    """Where to look up and how much of each of the four neighbours to take. Worked out once, used for every channel."""
    x = np.clip(x, 0, w - 1.001); y = np.clip(y, 0, h - 1.001); i = x.astype(np.int32); j = y.astype(np.int32); fx = (x - i).ravel()[:, None]; fy = (y - j).ravel()[:, None]; k = (j * w + i).ravel(); return k, (1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy
def pull(a, c, h, w):
    b = a.reshape(h * w, -1); k, p, q, r, s = c; o = np.take(b, k, 0); o *= p; t = np.take(b, k + 1, 0); t *= q; o += t; t = np.take(b, k + w, 0); t *= r; o += t; t = np.take(b, k + w + 1, 0); t *= s; o += t; return o.reshape(h, w, -1)
def lay_over(cur, frames, t, reach, lo=.020, hi=.055):
    """Average frame t with its neighbours, following the movement. frames: {f: (picture, back, ahead, depth)}."""
    C, vb, va, Z = frames[t]; h, w = Z.shape; X, Y = grid(h, w); acc = C.copy(); tot = np.ones((h, w), np.float32); tol = .04 * Z + .03
    for d in (-1, 1):
        s = t; m = vb if d < 0 else va; x = X + m[:, :, 0]; y = Y + m[:, :, 1]; ok = np.ones((h, w), np.float32)
        for k in range(1, reach + 1):
            s += d
            if s not in frames: break
            P, b, a, Q = frames[s]; c = corners(x, y, h, w); q = pull(P, c, h, w); z = pull(Q, c, h, w)[:, :, 0]; ok = ok * (np.abs(z - Z) < tol) * (x >= 0) * (x <= w - 1) * (y >= 0) * (y <= h - 1)
            e = soften(np.abs(q - C).max(2), 1); g = ok * np.clip((hi - e) / (hi - lo), 0, 1) * (.92 ** (k - 1)); acc += q * g[:, :, None]; tot += g
            if k < reach: m = pull(b if d < 0 else a, c, h, w); x = x + m[:, :, 0]; y = y + m[:, :, 1]
    return acc / tot[:, :, None]
def restless(cur, prev, nxt, mv, mz, pz, nz):
    """Flicker: how far each spot jumps away from where it was one frame before and one frame after, once real movement is taken away.
    A light that slowly dims or a glow that slides past doesn't count, because it lies between its neighbours. In steps of 255.
    Under 0.5 looks still. Over 1 the eye sees it crawl. Returns (over the whole picture, the worst places)."""
    h, w = mz.shape; X, Y = grid(h, w); back, ahead = mv; ok = np.ones((h, w), bool); tol = .04 * mz + .03; mid = 0.
    for v, P, Q in ((back, prev, pz), (ahead, nxt, nz)): x, y = X + v[:, :, 0], Y + v[:, :, 1]; c = corners(x, y, h, w); mid = mid + pull(P.mean(2), c, h, w)[:, :, 0] * .5; ok &= (np.abs(pull(Q, c, h, w)[:, :, 0] - mz) < tol) & (x > 1) & (x < w - 2) & (y > 1) & (y < h - 2) & (np.hypot(v[:, :, 0], v[:, :, 1]) < 30)
    e = np.abs(soften((cur.mean(2) - mid) * 255, 1))
    if ok.sum() < 500: return 0., 0.
    return float(e[ok].mean()), float(np.percentile(e[ok], 97))


# ------------------------------------------------------------------ keeping up with the graphics card
# Cleaning a frame takes the processor longer than drawing it takes the card, so helpers share the work, each on its own
# piece of the shot. A frame's result depends only on the raw frames round it, never on which helper made it.
def raws(raw, f): return os.path.join(raw, '%04d.png' % f), os.path.join(raw, '%04d.exr' % f)


def clean(raw, out, lo, hi, drawn):
    """Write the steady frames lo to hi. drawn: the raw frames of this shot there are. Returns what `check` wants to know of each."""
    held, laid, stats = {}, {}, {}

    def load(f):
        if f not in held: p, m = raws(raw, f); held[f] = (read_picture(p), *read_motion(m))
        return held[f]

    def lay(f):
        if f not in laid: laid[f] = lay_over(load(f)[0], {q: load(q) for q in range(f - REACH, f + REACH + 1) if q in drawn}, f, REACH)
        return laid[f]
    for f in range(lo, hi + 1):
        x = lay(f); L = x @ np.float32([.2126, .7152, .0722])
        r = stats[f] = dict(mean=float(L.mean()), low=float(np.percentile(L, 50)), high=float(np.percentile(L, 98)), dark=float((L < .012).mean()))
        if f - 1 in drawn:
            r['moved'] = float(np.abs(x - lay(f - 1)).mean() * 255)
            if f + 1 in drawn:
                C, P, N = load(f), load(f - 1), load(f + 1)
                r['restless'], r['worst'] = restless(x, lay(f - 1), lay(f + 1), C[1:3], C[3], P[3], N[3])
                r['raw_restless'] = restless(C[0], P[0], N[0], C[1:3], C[3], P[3], N[3])[0]
        g = np.random.default_rng(f); n = g.standard_normal(L.shape, np.float32); n = (n + np.roll(n, 1, 0) + np.roll(n, 1, 1) + np.roll(n, (1, 1), (0, 1))) * .5
        strength = GRAIN * (.35 + 1.3 * np.sqrt(np.clip(L, 0, 1)) * (1 - np.clip(L, 0, 1)))
        save(os.path.join(out, '%04d.png' % f), x + (n * strength)[:, :, None] + (g.random(x.shape, np.float32) - .5) / 255)
        for q in [q for q in held if q < f - REACH]: held.pop(q)
        for q in [q for q in laid if q < f]: laid.pop(q)
    return stats


def python():
    """Blender's own Python, which has numpy and OpenImageIO. Inside Blender sys.executable can be Blender itself."""
    name = 'python.exe' if os.name == 'nt' else 'python3'
    own = os.path.join(sys.prefix, 'bin', name)
    return own if os.path.isfile(own) else sys.executable


def pieces(need):
    """The frames to clean, in runs of neighbours no longer than PIECE."""
    out = []
    for f in sorted(need):
        if out and f == out[-1][1] + 1 and f - out[-1][0] < PIECE: out[-1][1] = f
        else: out.append([f, f])
    return out


class Steady:
    """Follows the renderer and hands each finished piece of a shot to a helper."""
    def __init__(s, raw, out, stats): s.raw, s.out, s.stats, s.todo, s.busy, s.drawn_, s.gone = raw, out, stats, [], [], set(), set()

    def shot(s, need, want):
        s.want, s.drawn_, s.gone, s.todo = set(want), set(), set(), pieces(need)

    def _reads(s, piece): return {f for f in range(piece[0] - REACH - 1, piece[1] + REACH + 2) if f in s.want}

    def drawn(s, f): s.drawn_.add(f); s.poll()

    def poll(s):
        for job in [j for j in s.busy if j[1].poll() is not None]:
            s.busy.remove(job); said, err = job[1].communicate()
            if job[1].returncode: s.stop(); raise RuntimeError('steadying frames %d to %d failed:\n%s' % (*job[0], err[-1500:]))
            s.stats.update(json.loads(said))
        while s.todo and len(s.busy) < HELPERS and s._reads(s.todo[0]) <= s.drawn_:
            p = s.todo.pop(0)
            s.busy.append((p, subprocess.Popen([python(), os.path.abspath(__file__), s.raw, s.out, str(p[0]), str(p[1]), json.dumps(sorted(s._reads(p)))], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)))
        keep = set().union(*(s._reads(p) for p in s.todo + [j[0] for j in s.busy]))
        for f in s.drawn_ - keep - s.gone:
            s.gone.add(f); [os.remove(p) for p in raws(s.raw, f) if os.path.exists(p)]

    def finish(s, cut=False):
        """Wait for the shot's last pieces. cut: the shot was stopped half way, so pieces without all their raw frames are left for the next run."""
        import time
        if cut: s.todo = [p for p in s.todo if s._reads(p) <= s.drawn_]
        while s.todo or s.busy:
            s.poll()
            if s.todo and not s.busy: raise RuntimeError('frames %s are waiting for raw frames that never came' % s.todo)
            time.sleep(.05)

    def stop(s):
        for _, p in s.busy: p.kill()


if __name__ == '__main__':
    raw, out, lo, hi, there = sys.argv[1:]
    print(json.dumps(clean(raw, out, int(lo), int(hi), set(json.loads(there)))))
