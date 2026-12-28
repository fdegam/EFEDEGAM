"""Models a room of the walk again, piece by piece, from what the export left of it.

    python tools/walk/pieces.py MODEL ROOM     needs bpy, shapely and scipy

Every loose piece of the room is read (its planes, its axis, its radius) and drawn
anew with the same measures: flat pieces as whole faces with their arris taken off,
round ones turned on their axis, and the stone cut into ashlars, with quoins at the
corners and voussoirs around the arches. Each corner carries where it is in its own
piece, so that the grain runs along a beam and a joint falls where a stone ends.
Writes MODEL/ROOM.pieces.npz and MODEL/ROOM.gone.u8, the triangles it stands for.
"""
import bpy, bmesh, json, math, os, sys, time
import numpy as np
import shapely
from collections import defaultdict
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

S, ROOM, T0 = sys.argv[1] + '/', sys.argv[2], time.time()
say = lambda *a: print(f'{time.time() - T0:5.1f}', *a, flush=True)
model = json.load(open(S + 'm.json'))
data = np.fromfile(S + 'm.bin', np.uint8)
rooms = json.load(open(S + 'rooms.json'))
at = [r['id'] for r in rooms].index(ROOM)
seen_ = np.fromfile(S + f'vis/room_{at}.u8', np.uint8)
own = np.array(rooms[at]['solid'][0])
lo, hi = own[:3] - 2.4, own[3:] + 2.4
OUT = ROOM in ('sur', 'norte', 'oeste', 'mirador')  # outdoors: all that is seen, whatever it belongs to
AROUND = [np.array(q) for q in rooms[at]['solid']] if OUT or ROOM in ('zaguan', 'sacristia') else [own]
if OUT or ROOM == 'claustro':
    if OUT:
        seen_ = seen_ * (np.fromfile(S + 'inner.u8', np.uint8) == 0)  # what is indoors, the walk writes as code
    # but the frame behind the wavy front is guessed through it, wherever that front is seen
    through, wavy, base = np.fromfile(S + 'through.u8', np.uint8) > 0, [], 0
    mid_ = []
    for p in model['parts']:
        n = p['t'] // 3
        P = data[p['p']:p['p'] + p['n'] * 12].view(np.float32).reshape(-1, 3)
        c = P[data[p['i']:p['i'] + p['t'] * 4].view(np.uint32).reshape(-1, 3)]
        if p['m'] == 'kalwall':
            q = c[seen_[base:base + n] > 0]
            wavy += [(q * np.array([i / 12, j / 12, 1 - (i + j) / 12])[None, :, None]).sum(1) for i in range(13) for j in range(13 - i)]
        c = c.mean(1)
        k = np.where(through[base:base + n])[0]
        mid_.append(np.c_[c[k], base + k])
        base += n
    mid_, wavy = np.concatenate(mid_), np.concatenate(wavy)
    if len(wavy) and len(mid_):
        seen_[mid_[cKDTree(wavy).query(mid_[:, :3], distance_upper_bound=4.6)[0] < 4.6, 3].astype(int)] = 1
    within = np.fromfile(S + 'inner.u8', np.uint8) > 0
if ROOM == 'cilla':  # the wavy sheet by its side, that a blind board used to hide: whole
    base = 0
    for p in model['parts']:
        n = p['t'] // 3
        if p['m'] == 'kalwall':
            P = data[p['p']:p['p'] + p['n'] * 12].view(np.float32).reshape(-1, 3)
            c = P[data[p['i']:p['i'] + p['t'] * 4].view(np.uint32).reshape(-1, 3)].mean(1)
            seen_[base:base + n][((c > [-4.84, 15, -2]) & (c < [-4.69, 20.4, 7.5])).all(1)] = 1
        base += n
if len(AROUND) > 1:
    lo, hi = np.min([q[:3] for q in AROUND], 0) - 2.4, np.max([q[3:] for q in AROUND], 0) + 2.4
    own = np.r_[lo + 2.4, hi - 2.4]
eyes = cKDTree(np.array(rooms[at]['eyes']) + [0, 0, 1.6])
KEEP = {'barrel', 'leaf', 'trunk', 'lawn', 'terrain', 'grass', 'road', 'earth', 'film', 'shaft', 'glass'} | ({'glow', 'thing', 'cloth'} if OUT else set())  # those last, from afar and through a window: as they were
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
hash_ = lambda *k: (math.sin(sum(a * b for a, b in zip(k, (12.9898, 78.233, 37.719, 94.673)))) * 43758.5453) % 1

# ------------------------------------------------------------------ what there is
pieces, gone, first = [], np.zeros(sum(p['t'] for p in model['parts']) // 3, np.uint8), 0
for p in model['parts']:
    n = p['t'] // 3
    s, base = seen_[first:first + n] > 0, first
    first += n
    if p['m'] in KEEP:
        continue
    P = data[p['p']:p['p'] + p['n'] * 12].view(np.float32).reshape(-1, 3)
    I = data[p['i']:p['i'] + p['t'] * 4].view(np.uint32).reshape(-1, 3)
    c = P[I]
    near = np.any([((c.mean(1) > q[:3] - 2.4) & (c.mean(1) < q[3:] + 2.4)).all(1) for q in AROUND], 0)
    if OUT:
        # only what is seen, and what touches it: pack.mjs draws that too
        w = np.unique((P * 1000).round().astype(np.int64), axis=0, return_inverse=True)[1].ravel()[I]
        used = np.zeros(w.max() + 1, bool)
        used[w[s]] = True
        s = used[w].any(1) & ~within[base:base + n]
        near &= s
    if not (s & near).any():
        continue
    t = np.where(((c.min(1) > lo - 9) & (c.max(1) < hi + 9)).all(1) | near)[0]
    u, k = np.unique((P[I[t].ravel()] * 1000).round().astype(np.int64), axis=0, return_inverse=True)
    k = k.ravel().reshape(-1, 3)
    q, l = connected_components(coo_matrix((np.ones(len(k) * 2), (np.r_[k[:, 0], k[:, 0]], np.r_[k[:, 1], k[:, 2]])), (len(u),) * 2), False)
    l = l[k[:, 0]]
    ink = data[p['a']:p['a'] + p['n'] * 4].reshape(-1, 4)[I[t, 0], 3] if p['m'] == 'thing' else np.zeros(len(t), int)
    l = l * 32 + ink  # what touches but is of another stuff is another piece
    for j in np.unique(l[(s & near)[t]]):
        w = np.where(l == j)[0]
        a, f = np.unique(k[w], return_inverse=True)
        pieces.append(dict(m=p['m'], v=u[a] / 1000., f=f.reshape(-1, 3), near=near[t[w]], see=(s & near)[t[w]], id=base + t[w], ink=int(ink[w[0]])))
# The posts and ties of the lift are timber, and so are the floor and the steps of the terrace, under its awnings.
LIFT = np.array([[1.9, 55.2], [4.4, 57.75]])
for q in pieces:
    v = q['v']
    if q['m'] == 'steel' and (v[:, :2] > LIFT[0]).all() and (v[:, :2] < LIFT[1]).all():
        q['m'] = 'beam'
    elif q['m'] == 'canopy' and 10 < v[:, 2].min() and v[:, 2].max() < 12.6 and np.ptp(v[:, 1]) > 3:
        c = v[q['f']]
        n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
        a = np.linalg.norm(n, axis=1)
        if a[(abs(n[:, 2]) > .99 * a) | (abs(n[:, 2]) < .02 * a)].sum() > .9 * a.sum():
            q.update(m='deck', terrace=True)
# The arches over the boards of the entrance are of the same dark timber as the towers beside them.
for q in pieces:
    v = q['v']
    if q['m'] == 'cloth' and v[:, 0].max() - v[:, 0].min() < .7 and v[:, 2].max() < 4.3 and v[:, 0].min() > 18 and v[:, 0].max() < 25.8 and v[:, 1].max() < 20.2:
        q['m'] = 'dark'
say(len(pieces), 'piezas')

# ------------------------------------------------------------------ what is drawn
out = []  # (material, corners, normals, in the piece, height of the stone, its number, triangles)
number = iter(range(10 ** 9))


def add(m, V, N, L, F, high=0., ident=None):
    V, F = np.asarray(V, float), np.asarray(F, int).reshape(-1, 3)
    F = F[np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) > 2e-8]  # nothing that is nothing
    if not len(F):
        return
    used, F = np.unique(F, return_inverse=True)
    F = F.reshape(-1, 3)
    V, N, L = V[used], np.asarray(N, float)[used], np.asarray(L, float)[used]
    high = high if np.isscalar(high) else np.asarray(high)[used]
    ident = ident if ident is None or np.isscalar(ident) else np.asarray(ident)[used]
    ident = int(hash_(next(number), 3) * 255) if ident is None else ident
    out.append((m, np.asarray(V, float), unit(np.asarray(N, float)), np.asarray(L, float), np.full(len(V), high) if np.isscalar(high) else np.asarray(high), np.full(len(V), ident) if np.isscalar(ident) else np.asarray(ident), np.asarray(F, int)))


def smooth(V, F, crease):
    """Normals of each triangle's corners: soft where it bends, crisp at an arris. Big faces weigh more."""
    c = V[F]
    n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    area = np.linalg.norm(n, axis=1)
    n = unit(n)
    e = [c[:, (j + 1) % 3] - c[:, j] for j in range(3)]
    ang = np.stack([np.arccos(np.clip(-(unit(e[j]) * unit(e[j - 1])).sum(1), -1, 1)) for j in range(3)], 1)
    around = [[] for _ in V]
    for t, f in enumerate(F):
        for j in range(3):
            around[f[j]].append((t, j))
    N, lim = np.zeros((len(F), 3, 3)), math.cos(math.radians(crease))
    for l in around:
        ts = [t for t, _ in l]
        dot = n[ts] @ n[ts].T
        w = np.array([area[t] * ang[t, j] for t, j in l])
        for i, (t, j) in enumerate(l):
            k = dot[i] > lim
            N[t, j] = (n[ts][k] * w[k][:, None]).sum(0)
    return unit(N)


def loose(m, V, F, loc, crease=35, idents=None):
    """Adds triangles, sharing the corners that are the same in everything."""
    N = smooth(V, F, crease)
    row = np.concatenate([V[F].reshape(-1, 3), N.reshape(-1, 3), loc.reshape(-1, 3), (np.zeros(len(F) * 3) if idents is None else np.repeat(idents, 3))[:, None]], 1)
    _, a, b = np.unique((row * 2000).round().astype(np.int64), axis=0, return_index=True, return_inverse=True)
    r = row[a]
    add(m, r[:, :3], r[:, 3:6], r[:, 6:9], b.ravel().reshape(-1, 3), 0., None if idents is None else r[:, 9])


def limbs(bm):
    """The sticks a wooden piece is made of: a point, a direction and a number for each."""
    E = [(e.verts[0].co, e.verts[1].co) for e in bm.edges if len(e.link_faces) and e.calc_length() > .02]
    L = np.array([(b - a).length for a, b in E])
    k = L > .42 * L.max()
    D = unit(np.array([(b - a)[:] for a, b in E])[k])
    M = np.array([((a + b) / 2)[:] for a, b in E])[k]
    L, res = L[k], []
    while len(D):
        i = L.argmax()
        same = abs(D @ D[i]) > .985
        d = unit((D[same] * np.sign(D[same] @ D[i])[:, None] * L[same][:, None]).sum(0))
        res.append((np.average(M[same], axis=0, weights=L[same]), d))
        D, M, L = D[~same], M[~same], L[~same]
        if len(res) > 6:
            break
    return res


def bolts(bm):
    """Bolts and their plates: as round as they are looked at. Says which edges are theirs."""
    theirs = set()
    todo = set(bm.verts)
    while todo:
        isle, new = set(), [todo.pop()]
        while new:
            v = new.pop()
            isle.add(v)
            for e in v.link_edges:
                w = e.other_vert(v)
                if w in todo:
                    todo.discard(w)
                    new.append(w)
        p = np.array([v.co[:] for v in isle])
        wide = (p.max(0) - p.min(0)).max()
        if wide < .13:
            theirs |= {e for v in isle for e in v.link_edges}
            bmesh.ops.remove_doubles(bm, verts=list(isle), dist=.0065 if wide < .04 else .009)
    few = [e for e in theirs if e.is_valid]
    if few:
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(8), verts=list({v for e in few for v in e.verts}), edges=few, use_dissolve_boundaries=False)
    return {e for e in few if e.is_valid}


def flat(q, bevel, weld=.0015, wood=True, crease=30):
    """A piece of flat faces: whole again, and with its arris taken off if it is seen from near."""
    bm = bmesh.new()
    V = [bm.verts.new(p) for p in q['v']]
    for t in q['f']:
        try:
            bm.faces.new([V[i] for i in t])
        except ValueError:
            pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=weld)
    bmesh.ops.dissolve_degenerate(bm, dist=.0008, edges=bm.edges[:])
    small = bolts(bm) if q['m'] == 'steel' else ()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1), verts=bm.verts[:], edges=bm.edges[:], use_dissolve_boundaries=False)
    if not bm.faces:
        return
    axes = limbs(bm) if wood and np.ptp(q['v'], axis=0).max() > .05 else [(np.array(q['v']).mean(0), np.array([0., 0., 1.]))]
    if bevel and eyes.query(q['v'])[0].min() < (5 if q['m'] in ('node', 'steel') else 6):
        edge = [e for e in bm.edges if e not in small and len(e.link_faces) == 2 and e.is_convex and e.calc_face_angle(0) > .5 and min(f.calc_area() for f in e.link_faces) > 2e-5]
        if edge:
            bmesh.ops.bevel(bm, geom=edge, offset=bevel, offset_type='OFFSET', segments=1, profile=.5, affect='EDGES', clamp_overlap=True)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.dissolve_degenerate(bm, dist=.0002, edges=bm.edges[:])
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.verts.index_update()
    V = np.array([v.co[:] for v in bm.verts])
    F = np.array([[v.index for v in f.verts] for f in bm.faces])
    bm.free()
    mid = V[F].mean(1)
    far = np.stack([np.linalg.norm(np.cross(mid - p, d), axis=1) for p, d in axes])
    which, loc, ids = far.argmin(0), np.zeros((len(F), 3, 3)), np.zeros(len(F))
    for k, (p, d) in enumerate(axes):
        r = int(hash_(next(number), 1) * 255)
        s = unit(np.cross(d, [0, 0, 1.] if abs(d[2]) < .9 else [1., 0, 0]))
        t = np.cross(d, s)
        a, o = r * 2.399, .07 + .10 * hash_(r, 2)  # how far from the heart of the tree it was cut
        w = which == k
        x = V[F[w]] - p
        loc[w] = np.stack([x @ d + 3 * hash_(r, 5), x @ s + o * math.cos(a), x @ t + o * math.sin(a)], -1)
        ids[w] = r
    loose(q['m'], V, F, loc, crease, ids)


def ring(c, r, z, k, wave=0):
    a = np.arange(k) / k * 2 * math.pi
    return np.c_[c[0] + r * np.cos(a), c[1] + r * np.sin(a), np.full(k, z)]


def turned(m, frame, profile, k, turn=2 * math.pi):
    """Turns a profile [(radius, height, (normal out, normal up))] on an axis."""
    o, X, Y, Z = frame
    a = np.linspace(0, turn, k + 1)
    V, N, L, F = [], [], [], []
    along = 0
    for i, (r, z, (nr, nz)) in enumerate(profile):
        if i:
            along += math.hypot(r - profile[i - 1][0], z - profile[i - 1][1])
        for t in a:
            d = X * math.cos(t) + Y * math.sin(t)
            V.append(o + d * r + Z * z)
            N.append(d * nr + Z * nz)
            L.append([t * max(p[0] for p in profile), z, r])
    for i in range(len(profile) - 1):
        if profile[i][:2] == profile[i + 1][:2]:
            continue
        for j in range(k):
            p, q_ = i * (k + 1) + j, (i + 1) * (k + 1) + j
            if profile[i][0] > 1e-6:
                F.append((p, p + 1, q_))
            if profile[i + 1][0] > 1e-6:
                F.append((p + 1, q_ + 1, q_))
    add(m, V, N, L, F)


def fillet(r, z, e, up, k=4):
    """A rounded rim, from the side to the lid (up) or from the base to the side."""
    s = [(math.cos(t), math.sin(t)) for t in np.linspace(0, math.pi / 2, k + 1)]
    f = [(r - e + e * c, z - up * e + up * e * h, (c, up * h)) for c, h in s]
    return f if up > 0 else f[::-1]


def frame(o, z):
    z = unit(np.array(z, float))
    x = unit(np.cross(z, [0, 0, 1.] if abs(z[2]) < .9 else [1., 0, 0]))
    return np.array(o, float), x, np.cross(z, x), z


def rod(m, a, b, r, k, e=.0015):
    a, b = np.array(a, float), np.array(b, float)
    h = np.linalg.norm(b - a)
    side = [*fillet(r, 0, e, -1, 1), *fillet(r, h, e, 1, 1)] if e else [(r, 0, (1, 0)), (r, h, (1, 0))]
    turned(m, frame(a, b - a), [(0, 0, (0, -1)), (r - e, 0, (0, -1)), *side, (r - e, h, (0, 1)), (0, h, (0, 1))], k)


def fit_rod(q):
    c = q['v'].mean(0)
    w, U = np.linalg.eigh(np.cov((q['v'] - c).T))
    d = U[:, 2]
    for _ in range(3):  # the axis goes through the middle of both ends
        t = (q['v'] - c) @ d
        a, b = q['v'][t < t.min() + .05 * np.ptp(t)], q['v'][t > t.max() - .05 * np.ptp(t)]
        a, b = (a.max(0) + a.min(0)) / 2, (b.max(0) + b.min(0)) / 2
        c, d = (a + b) / 2, unit(b - a)
    t = (q['v'] - c) @ d
    r = np.linalg.norm(np.cross(q['v'] - c, d), axis=1)
    return c + d * t.min(), c + d * t.max(), float(np.percentile(r, 60))


def slim(q):
    c = q['v'] - q['v'].mean(0)
    e = np.ptp(c @ np.linalg.eigh(np.cov(c.T))[1], axis=0)
    return e[2] > 12 * e[1] and e[1] < 1.5 * e[0] and e[1] < .06


# ------------------------------------------------------------------ the stone
def courses(seed=3., low=-9., high=32.):
    z, l = low, []
    while z < high:
        l.append(z)
        z += .335 + .085 * hash_(seed, len(l))
    return np.array(l)


COURSE = courses()


def planes(v, f, tol=.004):
    c = v[f]
    n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    a = np.linalg.norm(n, axis=1) / 2
    n = unit(n)
    left, res = a > 1e-8, []
    alike = cKDTree(n)
    order = np.argsort(-a)
    for i in order:
        if not left[i]:
            continue
        d = c[i, 0] @ n[i]
        k = np.array(alike.query_ball_point(n[i], .0316))
        k = np.sort(k[left[k]])
        k = k[(abs(c[k] @ n[i] - d) < tol).all(1)]
        left[k] = False
        res.append((n[i], d, k, a[k].sum()))
    return res


def rounds(p):
    """The arcs in an outline: centre, radius, from where to where."""
    res = []
    for r in [p.exterior, *p.interiors]:
        q = np.array(r.coords)[:-1]
        e = np.roll(q, -1, 0) - q
        l = np.linalg.norm(e, axis=1)
        a = np.arctan2(e[:, 1], e[:, 0])
        turn = (np.diff(np.r_[a, a[0]]) + math.pi) % (2 * math.pi) - math.pi
        bend = (abs(turn) > .015) & (abs(turn) < .5) & (l < .6) & (np.roll(l, -1) < .6)
        k = 0
        while k < len(q):
            j = k
            while j < len(q) and bend[j] and bend[k] and turn[j] * turn[k] > 0:
                j += 1
            if j - k >= 5 and abs(turn[k:j].sum()) > .7:
                w = q[k:j + 2] if j + 2 <= len(q) else np.r_[q[k:], q[:j + 2 - len(q)]]
                A = np.c_[w * 2, np.ones(len(w))]
                s = np.linalg.lstsq(A, (w ** 2).sum(1), rcond=None)[0]
                R = math.sqrt(max(s[2] + s[0] ** 2 + s[1] ** 2, 0))
                if .3 < R < 6 and abs(np.linalg.norm(w - s[:2], axis=1) - R).max() < .06:
                    t = np.unwrap(np.arctan2(w[:, 1] - s[1], w[:, 0] - s[0]))
                    res.append((s[:2], R, t.min(), t.max()))
            k = max(j, k + 1)
    return res


def stones(p, seed, rows, width=(.50, .95), corner=True):
    """Cuts a face into its stones: (outline, function that says where one is in it)."""
    res, arcs = [], []
    if corner:
        for c, R, t0, t1 in rounds(p):
            if sum(p.contains(shapely.Point(c + (R + .06) * np.array([math.cos(t), math.sin(t)]))) for t in np.linspace(t0, t1, 9)[1:-1]) < 5:
                continue  # it is the outside of a frame: no arch there
            deep, k = .40, max(3, round((t1 - t0) * (R + .2) / .30) | 1)
            for i in range(k):
                a, b = t0 + (t1 - t0) * i / k, t0 + (t1 - t0) * (i + 1) / k
                s = np.linspace(a, b, 4)
                o = Polygon([*(c + (R - .05) * np.c_[np.cos(s), np.sin(s)]), *(c + (R + deep) * np.c_[np.cos(s), np.sin(s)])[::-1]])
                g = o.intersection(p)
                if g.area < .004:
                    continue
                span = (b - a) * (R + deep / 2)
                arcs.append(o)
                for g in getattr(g, 'geoms', [g]):
                    if g.geom_type == 'Polygon':
                        res.append((g, lambda q, c=c, a=a, b=b, R=R, span=span: (((np.unwrap(np.r_[(a + b) / 2, np.arctan2(q[:, 1] - c[1], q[:, 0] - c[0])])[1:] - a) / (b - a) * span), np.linalg.norm(q - c, axis=1) - R, span, deep)))
        if arcs:
            p = p.difference(unary_union(arcs))
    if p.is_empty:
        return res
    x0, y0, x1, y1 = p.bounds
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        if b < y0 or a > y1:
            continue
        band = p.intersection(box(x0 - 1, a, x1 + 1, b))
        for g in getattr(band, 'geoms', [band]):
            if g.geom_type != 'Polygon' or g.area < 1e-5:
                continue
            u0, _, u1, _ = g.bounds
            cut, long_ = [u0], i % 2
            if corner and u1 - u0 > 1.7:  # quoins: header and stretcher by turns
                l, r = (.36, .74) if long_ else (.74, .36)
                cut += [u0 + l + .06 * hash_(seed, i, 1)]
                end = u1 - r - .06 * hash_(seed, i, 2)
            else:
                end = u1
                if not corner:
                    cut += [u0 + width[1] * hash_(seed, i, 7)] if u1 - u0 > width[1] else []
            gap = end - cut[-1]
            k = max(1, round(gap / (sum(width) / 2 * (.85 + .3 * hash_(seed, i, 3)))))
            w = np.array([1 + .55 * (hash_(seed, i, 10 + j) - .5) for j in range(k)])
            cut += list(cut[-1] + np.cumsum(w / w.sum() * gap))
            if end < u1:
                cut.append(u1)
            for c, d in zip(cut, cut[1:]):
                s = g.intersection(box(c, a - 1, d, b + 1)) if len(cut) > 2 else g
                for s in getattr(s, 'geoms', [s]):
                    if s.geom_type == 'Polygon' and s.area > 1e-6:
                        q0, q1, q2, q3 = s.bounds
                        res.append((s, lambda q, q0=q0, q1=q1, q2=q2, q3=q3: (q[:, 0] - q0, q[:, 1] - q1, q2 - q0, q3 - q1)))
    return res


RIMS, LOST = [], []  # where each face of a wall ends, and what was left without a stone


def lay(g, n, d, X, Y, m, rows, tall, **how):
    """One face, an outline on the plane n·p = d, cut into its stones."""
    wall = abs(n[2]) < .8
    seed = round(d, 2) * 3.7 + n[0] * 5 + n[1] * 11 + n[2] * 2
    r = rows if wall == tall else np.arange(math.floor(g.bounds[1]) - 1, g.bounds[3] + 1, .55)
    if wall and tall and abs(n[2]) > .02:  # leaning: its own courses, for up along it is not up
        r = np.arange(math.floor(g.bounds[1] / .37) * .37, g.bounds[3] + .4, .37)
    if wall and not tall:  # the edge of the paving: as tall as the slab
        r = np.array([g.bounds[1] - .001, g.bounds[3] + .001])
    if tall and wall:
        w_ = np.array(shapely.geometry.polygon.orient(g).exterior.coords)
        w_ = np.outer(w_[:, 0], X) + np.outer(w_[:, 1], Y) + n * d
        RIMS.append((w_, n, np.sign(np.cross(X, Y) @ n)))
    L = stones(g, seed, r, corner=tall and wall, **({} if tall else how))
    # one mesh for the whole face, with every joint in it: no stone leaves a crack beside another
    P, E = [], []
    for s, _ in L:
        for h in [s.exterior, *s.interiors]:
            w = np.array(h.coords)[:-1]
            o = len(P)
            P += [Vector(x) for x in w]
            E += [(o + i, o + (i + 1) % len(w)) for i in range(len(w))]
    if not P:
        LOST.append((round(g.area, 3), m, n.round(2).tolist(), round(d, 2)))
        return
    V, _, F, *_ = delaunay_2d_cdt(P, E, [], 0, 1e-3, False)
    V = np.array([x[:] for x in V])
    F = np.array(F)
    mid = V[F].mean(1)
    tree = shapely.STRtree([s for s, _ in L])
    a_, b_ = tree.query(shapely.points(mid), predicate='within')
    _, one = np.unique(a_, return_index=True)  # each triangle belongs to one stone only
    a_, b_ = a_[one], b_[one]
    e = V[F[a_]]
    laid = abs((e[:, 1, 0] - e[:, 0, 0]) * (e[:, 2, 1] - e[:, 0, 1]) - (e[:, 1, 1] - e[:, 0, 1]) * (e[:, 2, 0] - e[:, 0, 0])).sum() / 2
    if g.area - laid > .004:
        LOST.append((round(g.area - laid, 3), m, n.round(2).tolist(), round(d, 2)))
        # what the cutting left bare is closed with the whole face, a hair behind
        P_, E_ = [], []
        for h in [g.exterior, *g.interiors]:
            w = np.array(h.coords)[:-1]
            E_ += [(len(P_) + i, len(P_) + (i + 1) % len(w)) for i in range(len(w))]
            P_ += [Vector(x) for x in w]
        W_, _, G_, *_ = delaunay_2d_cdt(P_, E_, [], 0, 1e-4, False)
        W_ = np.array([x[:] for x in W_])
        G_ = [t for t in G_ if g.contains(shapely.Point(W_[list(t)].mean(0)))]
        add(m, np.outer(W_[:, 0], X) + np.outer(W_[:, 1], Y) + n * (d - .004), np.tile(n, (len(W_), 1)), np.zeros((len(W_), 3)), G_)
    for i in np.unique(b_):
        t = F[a_[b_ == i]]
        e = V[t]
        ok = abs((e[:, 1, 0] - e[:, 0, 0]) * (e[:, 2, 1] - e[:, 0, 1]) - (e[:, 1, 1] - e[:, 0, 1]) * (e[:, 2, 0] - e[:, 0, 0])) > 1e-7
        if not ok.any():
            continue
        u, F_ = np.unique(t[ok], return_inverse=True)
        w = V[u]
        x, y, wide, high = L[i][1](w)
        W = np.outer(w[:, 0], X) + np.outer(w[:, 1], Y) + n * d
        add(m, W, np.tile(n, (len(u), 1)), np.c_[x, y, np.full(len(u), wide)], F_.reshape(-1, 3), high)


def rubble_wall(g, n, d, X, Y):
    """An outer wall as Monsalud builds them: rubble, with ashlars only at its ends and round its openings."""
    zone = []
    for ring, in_, long_, short in [(g.exterior, True, .66, .40)] + [(h, False, .42, .25) for h in g.interiors]:
        w = np.array(ring.coords)
        o = Polygon(ring)
        if o.area < .06:
            continue
        for a, b in zip(w, w[1:]):
            if abs(a[0] - b[0]) > .03 or abs(a[1] - b[1]) < (.9 if in_ else .3):
                continue
            z0, z1, u = min(a[1], b[1]), max(a[1], b[1]), (a[0] + b[0]) / 2
            side = 1 if g.contains(shapely.Point(u + .05, (z0 + z1) / 2)) else -1
            for i in range(np.searchsorted(COURSE, z0) - 1, np.searchsorted(COURSE, z1)):
                l = long_ if i % 2 else short
                e = box(min(u, u + side * l), COURSE[i], max(u, u + side * l), COURSE[i + 1])
                zone.append(e if in_ else e.intersection(box(-1e3, z0, 1e3, z1)))
        if not in_:
            x0, y0, x1, y1 = o.bounds
            if o.area > .9 * (x1 - x0) * (y1 - y0):
                zone += [box(x0 - .26, y1, x1 + .26, y1 + .34), box(x0 - .20, y0 - .20, x1 + .20, y0)]
            else:
                zone.append(o.buffer(.34))
    hard = unary_union(zone).buffer(.001, join_style='mitre').intersection(g) if zone else Polygon()
    for i in getattr(hard, 'geoms', [hard]):
        if i.geom_type == 'Polygon' and i.area > .003:
            lay(i.simplify(.001), n, d, X, Y, 'stone', COURSE, True)
    rest = g.difference(hard)
    for i in getattr(rest, 'geoms', [rest]):
        if i.geom_type == 'Polygon' and i.area > .003:
            i = i.buffer(.003, join_style='mitre')
            for j in getattr(i, 'geoms', [i]):
                masonry(j, n, d, X, Y, [0, 0])


def coarse(n, g, c):
    """Whether that wall is one of rubble: the wings are, the church and the front of the gatehouse are of ashlar."""
    x, y, z = (c.min((0, 1)) + c.max((0, 1))) / 2
    if not OUT or abs(n[2]) > .1 or g.area < 1.2 or z > 24:
        return False
    church = x > 31.6 and y > 36 or x > 24.2 and 37 < y and z > 9
    front = n[0] > .9 and abs(c[:, :, 0].mean() - 30.98) < .6 and -19.5 < y < -10.7
    return not church and not front


def beside(V, F):
    """Which triangles touch, and where: by an edge they share, or by one that rests on another's, as the export cut them."""
    _, w = np.unique((V * 400).round().astype(np.int64), axis=0, return_inverse=True)
    w = w.ravel()[F]
    e = np.sort(np.concatenate([w[:, [0, 1]], w[:, [1, 2]], w[:, [2, 0]]]), axis=1)
    c = V[F]
    ends = np.concatenate([c[:, [0, 1]], c[:, [1, 2]], c[:, [2, 0]]])
    t = np.tile(np.arange(len(F)), 3)
    o = np.lexsort((e[:, 1], e[:, 0]))
    e, t, ends = e[o], t[o], ends[o]
    k = (e[1:] == e[:-1]).all(1) & (e[1:, 0] != e[1:, 1])
    a, b, p = t[1:][k], t[:-1][k], ends[1:][k].mean(1)
    alone = np.ones(len(e), bool)
    alone[1:][k] = alone[:-1][k] = False
    alone &= np.linalg.norm(ends[:, 1] - ends[:, 0], axis=1) > .02
    if alone.any():
        tree = BVHTree.FromPolygons([Vector(x) for x in V.tolist()], F.tolist())
        seen, A, B, P = set(), [], [], []
        for i, (p0, p1) in zip(t[alone].tolist(), ends[alone]):
            for u in np.linspace(.08, .92, max(2, min(24, int(np.linalg.norm(p1 - p0) / .15)))):
                x = p0 + (p1 - p0) * u
                for h in tree.find_nearest_range(Vector(x), .005):
                    if h[2] != i and (i, h[2]) not in seen:
                        seen.add((i, h[2]))
                        A.append(i)
                        B.append(h[2])
                        P.append(x)
        if A:
            a, b, p = np.r_[a, A].astype(int), np.r_[b, B].astype(int), np.concatenate([p, np.array(P)])
    return a, b, p


def bends(v, f, groups, touch):
    """Which of those planes are but the facets of a shaft, an apse or an arch: narrow, and turning little by little into the next."""
    c = v[f]
    n = np.zeros((len(f), 3))
    lab, wide = np.full(len(f), -1), np.zeros(len(groups))
    for i, (n_, d, k, a) in enumerate(groups):
        n[k], lab[k] = n_, i
        # as wide as it is, square to its longest side
        e = np.concatenate([c[k][:, (j + 1) % 3] - c[k][:, j] for j in range(3)])
        e = e[np.argsort(-np.linalg.norm(e, axis=1))[:6]]
        wide[i] = min(np.ptp(c[k].reshape(-1, 3) @ np.cross(n_, unit(x))) for x in e)
    a, b = touch
    ok = (lab[a] >= 0) & (lab[b] >= 0)
    a, b = a[ok], b[ok]
    cos = abs((n[a] * n[b]).sum(1))  # the export turned some of them round
    k = (cos < math.cos(math.radians(2.5))) & (cos > math.cos(math.radians(35))) 
    # (a vault has them as wide as it likes: what leans against what leans)
    lean = (abs(n[:, 2]) > .03) & (abs(n[:, 2]) < .9995)
    k &= np.maximum(wide[lab[a]], wide[lab[b]]) < np.where(lean[a] | lean[b], 4, .75)
    bent = np.zeros(len(groups), bool)
    bent[lab[a[k]]] = bent[lab[b[k]]] = True
    # and those that hardly turn, between others that do
    k = (cos > math.cos(math.radians(35))) & (np.maximum(wide[lab[a]], wide[lab[b]]) < np.where(lean[a] | lean[b], 4, .75)) & (lab[a] != lab[b])
    a, b = lab[a[k]], lab[b[k]]
    for _ in range(60):
        more = bent.copy()
        more[a] |= bent[b]
        more[b] |= bent[a]
        if (more == bent).all():
            break
        bent = more
    return bent


def cut_faces(q, m, rows, tall, least=.02, **how):
    """Faces of stone or paving, cut into pieces; gives back the triangles that lie in no plane."""
    f = q['f'][q['near']]
    see = q['see'][q['near']]
    rest, area = [], 0
    flats = planes(q['v'], f)
    bent = np.zeros(len(flats), bool)
    if m == 'stone':
        # what lies in one plane by chance, far apart, is not one face
        touch = beside(q['v'], f)[:2]
        of = np.full(len(f), -1)
        for i, (_, _, k, _) in enumerate(flats):
            of[k] = i
        same = of[touch[0]] == of[touch[1]]
        apart = connected_components(coo_matrix((np.ones(same.sum()), (touch[0][same], touch[1][same])), (len(f),) * 2), False)[1]
        c = q['v'][f]
        big = np.linalg.norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1) / 2
        flats = [(n, d, k[w], big[k[w]].sum()) for n, d, k, _ in flats for w in (np.where(apart[k] == j)[0] for j in np.unique(apart[k]))]
        bent = bends(q['v'], f, flats, touch)
        whole = defaultdict(list)  # those that do lie flat are laid together, as before
        for i in np.where(~bent)[0]:
            whole[of[flats[i][2][0]]].append(i)
        whole = [(flats[j[0]][0], flats[j[0]][1], np.sort(np.concatenate([flats[i][2] for i in j])), sum(flats[i][3] for i in j)) for j in whole.values()]
        flats = [flats[i] for i in np.where(bent)[0]] + whole
        bent = np.arange(len(flats)) < bent.sum()
    for (n, d, k, a), round_ in zip(flats, bent):
        if not see[k].any() and not ((q['v'][f[k]] > own[:3] - .3) & (q['v'][f[k]] < own[3:] + .3)).all(-1).any():
            continue  # neither seen nor of this room
        if round_ or a < least or (tall and abs(n[2]) > .2) != (not tall and abs(n[2]) < .8) and a < .25:
            rest.append(k)
            continue
        n = np.where(abs(n) > .9999, np.sign(n), np.where(abs(n) < 2e-3, 0, n))
        n = unit(n)
        d = float((q['v'][f[k]] @ n).mean())
        if abs(n[2]) < .8:  # a wall: along, and up
            X = unit(np.array([-n[1], n[0], 0]))
            X = X if (X[0] + X[1]) > 0 else -X
            Y = np.cross(n, X)
            Y = Y if Y[2] > 0 else -Y
        else:
            X = unit(np.array([1., 0, 0]) - n * n[0])
            Y = np.cross(n, X) * np.sign(n[2])
        c = q['v'][f[k]]
        t = np.stack([c @ X, c @ Y], -1)
        g = [Polygon(x) for x in t]
        g = unary_union([x if x.is_valid else x.buffer(0) for x in g if x.area > 1e-9]).buffer(.0025, join_style='mitre').buffer(-.0025, join_style='mitre')
        for g in getattr(g, 'geoms', [g]):
            if g.geom_type != 'Polygon' or g.area < .002:
                continue
            g = Polygon(g.exterior, [h for h in g.interiors if Polygon(h).area > .004]).simplify(.001).buffer(.003, join_style='mitre')  # a hair over its neighbours: no light comes through
            if g.geom_type != 'Polygon':
                continue
            if m == 'stone' and coarse(n, g, c):
                rubble_wall(g, n, d, X, Y)
            else:
                lay(g, n, d, X, Y, m, rows, tall, **how)
            area += g.area
    say(m, 'aparejo', round(area, 1), 'm2')
    return f[np.concatenate(rest)] if rest else f[:0]


def rough(q, m, F, crease=40):
    """What is moulded or bent: the same surface, welded and with its light mended."""
    if not len(F):
        return
    bm = bmesh.new()
    V = [bm.verts.new(p) for p in q['v']]
    for t in F:
        try:
            bm.faces.new([V[i] for i in t])
        except ValueError:
            pass
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.003)
    bmesh.ops.dissolve_degenerate(bm, dist=.002, edges=bm.edges[:])
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(3), verts=bm.verts[:], edges=bm.edges[:], use_dissolve_boundaries=False)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.verts.index_update()
    V = np.array([v.co[:] for v in bm.verts])
    F = np.array([[v.index for v in f.verts] for f in bm.faces])
    bm.free()
    if not len(F):
        return
    loc, ids = V[F], None
    if m == 'stone':
        loc, ids = coursed(V, F, crease)
    loose(m, V, F, loc, crease, ids)


def coursed(V, F, crease):
    """Where one is on a bent wall or a vault, so that its courses follow the curve: along, up along it, and -1 for a sign (-2 where each course is a single drum)."""
    c = V[F]
    n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    area = np.linalg.norm(n, axis=1) / 2
    n = unit(n)
    a, b, at_ = beside(V, F)
    wall = abs(n[:, 2]) < .03
    k = (abs((n[a] * n[b]).sum(1)) > math.cos(math.radians(crease))) & (wall[a] == wall[b])
    lab = connected_components(coo_matrix((np.ones(k.sum()), (a[k], b[k])), (len(F),) * 2), False)[1]
    loc, ids, big = c.copy(), np.zeros(len(F)), 0
    rise = lambda z: z - 3.7  # even courses, and straight across a tall facet; from half way up, as pack.mjs has room for 16 m each way
    near_ = [[] for _ in F]
    for i, j, p in zip(a[k].tolist(), b[k].tolist(), at_[k]):
        near_[i].append((j, p))
        near_[j].append((i, p))
    for i, total in enumerate(np.bincount(lab, area)):
        w = np.where(lab == i)[0]
        if wall[w[0]] and total > .02:
            # upright: unrolled, each facet where the one before it ends
            side = np.stack([-n[w, 1], n[w, 0], np.zeros(len(w))], 1)
            s = (c[w] * side[:, None]).sum(-1)
            off, here = np.full(len(F), np.nan), np.zeros(len(F), int)
            here[w] = np.arange(len(w))
            off[w[0]], turn = -s[0].mean(), [w[0]]
            for t_ in turn:
                for j, p in near_[t_]:
                    if np.isnan(off[j]):
                        off[j] = off[t_] + p @ side[here[t_]] - p @ side[here[j]]
                        turn.append(j)
            s = s + off[w][:, None]
            loc[w] = np.stack([s - (s.min() + s.max()) / 2, rise(c[w][:, :, 2]), np.full((len(w), 3), -1. if np.ptp(s) > 1.7 else -2.)], -1)
            ids[w] = int(hash_(next(number), 9) * 255)
            big += total
            continue
        if total < .03:
            continue
        # how much of the surface there is between one height and another: that is how fast one climbs along it
        slope = np.sqrt(np.maximum(1 - n[w, 2] ** 2, .0036))
        z = c[w].mean(1)[:, 2]
        g = np.linspace(c[w][:, :, 2].min(), c[w][:, :, 2].max() + 1e-6, 60)
        j = np.clip(np.searchsorted(g, z) - 1, 0, 58)
        s_ = np.bincount(j, area[w], 59) / np.maximum(np.bincount(j, area[w] * slope, 59), 1e-9)
        s_ = np.interp(np.arange(59), np.where(s_ > 0)[0], s_[s_ > 0])
        up = np.r_[0, np.cumsum(np.convolve(np.r_[s_[0], s_, s_[-1]], (.25, .5, .25), 'valid') * np.diff(g))]
        up += rise(g[0])
        up -= round((up[0] + up[-1]) / 2 / .37) * .37 if up[-1] > 15.5 else 0
        # level, along: one direction for all that bends around the same axis
        level = np.arctan2(n[w, 0], -n[w, 1]) % math.pi
        flat_ = abs(n[w, 2]) > .985
        turn = np.round(level / (math.pi / 12)) % 12
        if flat_.any() and (~flat_).any():
            turn[flat_] = np.bincount(turn[~flat_].astype(int), area[w][~flat_]).argmax()
        mid = c[w].reshape(-1, 3).mean(0)
        x = np.stack([np.cos(turn * math.pi / 12), np.sin(turn * math.pi / 12), np.zeros(len(w))], 1)
        loc[w] = np.stack([((c[w] - mid) * x[:, None]).sum(-1), np.interp(c[w][:, :, 2], g, up), np.full((len(w), 3), -1.)], -1)
        ids[w] = int(hash_(next(number), 9) * 255)
        big += total
    say('piedra curva', round(area.sum(), 1), 'm2, con hiladas', round(big, 1))
    return loc, ids


# ------------------------------------------------------------------ one by one
BEVEL = dict(beam=.007, ply=.003, node=.004, steel=.002, rail=.004, deck=.004, canopy=.004, dais=.004, tank=.003, kalwall=0)
count = {}


def thing(q):
    """A small object: welded, round where it is round, and with the number of what it is made of."""
    ink, v, f = q['ink'], q['v'], q['f']
    c = v[f]
    n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]).sum(0)
    if ink == 8 and np.linalg.norm(n) / 2 > .03:  # a screen: where each corner is in its picture
        n = unit(n)
        up = unit(np.array([0, 0, 1.]) - n * n[2])
        side = np.cross(up, n)
        g = np.c_[v @ side, v @ up]
        g = (g - g.min(0)) / np.ptp(g, axis=0)
        add('thing', v, np.tile(n, (len(v), 1)), np.c_[g, np.zeros(len(v))], f, 1., 8)
        return
    bm = bmesh.new()
    V = [bm.verts.new(p) for p in v]
    for t in f:
        try:
            bm.faces.new([V[i] for i in t])
        except ValueError:
            pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.0004)
    bmesh.ops.dissolve_degenerate(bm, dist=.0003, edges=bm.edges[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.verts.index_update()
    V = np.array([x.co[:] for x in bm.verts])
    F = np.array([[x.index for x in f.verts] for f in bm.faces]).reshape(-1, 3)
    bm.free()
    if len(F):
        loose('thing', V, F, V[F] - V.min(0), 40, np.full(len(F), ink))


def lamp(q):
    """A lamp that winds through the room: its section, half a reed with the light sunk in below, swept along it."""
    from scipy.interpolate import splev, splprep
    v = q['v']
    low, high = v[:, 2].min(), np.ptp(v[:, 2])
    left = v[v[:, 2] > low + high * .95][:, :2]  # its ridge, in order
    p = left[((left - left.mean(0)) ** 2).sum(1).argmax()]
    line = []
    while len(left):
        d = np.hypot(*(left - p).T)
        if d.min() > 2.5:
            break
        p = left[d < max(.09, d.min() + .001)].mean(0)
        line.append(p)
        left = left[d >= max(.09, d.min() + .001)]
    line = np.array(line)
    line = line[np.r_[True, np.hypot(*np.diff(line, axis=0).T) > .03]]
    ends = v[:, :2]
    shut = bool(np.linalg.norm(line[0] - line[-1]) < .6)
    if shut:
        line = np.r_[line, line[:1]]
    else:  # the ridge ends a little before the lamp does
        for i, j in ((0, 1), (-1, -2)):
            t = unit(line[i] - line[j * 3 if i else 3])
            near_ = ends[np.hypot(*(ends - line[i]).T) < .3]
            line = np.r_[[line[0] + t * max(0, ((near_ - line[0]) @ t).max())], line] if i == 0 else np.r_[line, [line[-1] + t * max(0, ((near_ - line[-1]) @ t).max())]]
    run = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
    tck, u = splprep(line.T, u=run, s=len(line) * .022 ** 2, per=int(shut))
    t = [0.]
    while t[-1] < run[-1]:  # shorter steps where it turns
        d1, d2 = np.array(splev(t[-1], tck, 1)), np.array(splev(t[-1], tck, 2))
        bend = abs(d1[0] * d2[1] - d1[1] * d2[0]) / max(np.hypot(*d1) ** 3, 1e-9)
        t.append(t[-1] + min(.45, max(.05, math.sqrt(8 * .0015 / max(bend, 1e-3)))))
    t = np.array(t) * run[-1] / t[-1]
    o, d = np.array(splev(t, tck)).T, unit(np.array(splev(t, tck, 1)).T)
    side = np.c_[-d[:, 1], d[:, 0]]
    if high < .08:  # half a reed, solid
        arc = [(.06 * math.cos(a), .06 * math.sin(a)) for a in np.linspace(0, math.pi, 9)]
        rim = [(a, True) for a in arc]
        shape = [arc, [(-.06, 0), (.06, 0)]]
    else:
        shape = [[(.062, 0), (.062, .046), (.057, .068), (.044, .086), (.024, .098), (-.024, .098), (-.044, .086), (-.057, .068), (-.062, .046), (-.062, 0)], [(-.062, 0), (-.050, 0)], [(-.050, 0), (-.042, .018), (-.026, .032)], [(-.026, .032), (.026, .032)], [(.026, .032), (.042, .018), (.050, 0)], [(.050, 0), (.062, 0)]]
    ident = int(hash_(next(number), 3) * 255)
    for strip in shape:
        w = np.array(strip) * [1, high / .098 if high > .08 else high / .06]
        e = np.diff(w, axis=0)
        n = unit(np.c_[e[:, 1], -e[:, 0]])  # it goes round to the left: outwards is to the right
        n = unit(np.r_[n[:1], n[:-1] + n[1:], n[-1:]])
        V = np.array([[*(o[i] + side[i] * a), low + b] for i in range(len(o)) for a, b in w])
        N = np.array([[*(side[i] * a), b] for i in range(len(o)) for a, b in n])
        L = np.array([[t[i], a, b] for i in range(len(o)) for a, b in w])
        k = len(w)
        add(q['m'], V, N, L, [x for i in range(len(o) - 1) for j in range(k - 1) for x in ((i * k + j, i * k + j + 1, i * k + k + j), (i * k + j + 1, i * k + k + j + 1, i * k + k + j))], 0, ident)
    for i, s_ in ((0, -1), (-1, 1)):
        if not shut:
            w = [x for strip in shape for x in strip[:-1]]
            V = np.array([[*(o[i] + side[i] * a), low + b * (high / .098 if high > .08 else high / .06)] for a, b in w])
            T = delaunay_2d_cdt([Vector(x) for x in w], [(j, (j + 1) % len(w)) for j in range(len(w))], [], 1, 1e-5, False)
            if len(T[0]) == len(w):
                add(q['m'], V, np.tile([*(d[i] * s_), 0], (len(w), 1)), np.zeros((len(w), 3)), [x for x in T[2] if len(x) == 3], 0, ident)
    print('  lampara', q['m'], len(o), 'secciones, se aparta', round(float(np.hypot(*(np.array(splev(run, tck)).T - line).T).max()), 3), 'm,', round(run[-1], 1), 'm', 'cerrada' if shut else '')


# The office chairs: too broken in what was exported, they are taken from the piece of the model they came from.
CHAIRS = []
if ROOM in ('primera', 'laboratorio'):
    ch = np.load(S + 'chairs.npz')
    ch = dict(V=ch['V'], N=ch['N'], at=ch['at'])
    box_ = []
    for p in ch['at'].tolist() + [(x, y, 4.95, a) for x, y, a in json.load(open(S + 'seats.json'))]:
        if ((np.array(p[:3]) > lo) & (np.array(p[:3]) < hi)).all():
            CHAIRS.append(p)
    row = np.round(np.c_[ch['V'], ch['N']] * 20000).astype(np.int64)
    _, i_, b_ = np.unique(row, axis=0, return_index=True, return_inverse=True)
    for x, y, z, a in CHAIRS:  # here they only give their shade: they are drawn as one chair, repeated
        c, s_ = math.cos(a), math.sin(a)
        R_ = np.array([[c, s_, 0], [-s_, c, 0], [0, 0, 1]])
        add('chair', (ch['V'] @ R_ + [x, y, z])[i_], (ch['N'] @ R_)[i_], np.zeros((len(i_), 3)), b_.ravel().reshape(-1, 3))
    one = np.zeros((len(i_), 13), np.float32)
    one[:, :3], one[:, 3:6] = ch['V'][i_], ch['N'][i_]
    json.dump(dict(m='chair', n=len(i_), t=len(b_.ravel())), open(S + 'chair.one.json', 'w'))
    open(S + 'chair.one.bin', 'wb').write(one.tobytes() + b_.ravel().astype(np.uint32).tobytes())
    json.dump([[round(float(v_), 3) for v_ in p] for p in CHAIRS], open(S + ROOM + '.chairs.json', 'w'))
    say('sillas', len(CHAIRS))
sat = lambda v: any(np.hypot(*(v[:, :2] - p[:2]).T).max() < .47 and v[:, 2].min() > p[2] - .03 and v[:, 2].max() < p[2] + 1.12 for p in CHAIRS)


CHAPTER = None
if ROOM == 'capitular':
    sys.path.insert(0, __file__.rsplit('/', 1)[0])
    import monsalud
    CHAPTER = x0, y0, x1, y1 = 5.10, 50.23, 14.97, 57.46


def masonry(g, n, d, X, Y, base):
    """A face of rubble: whole, with its stones drawn on it."""
    r = np.array(shapely.geometry.polygon.orient(g).exterior.coords)
    RIMS.append((np.outer(r[:, 0], X) + np.outer(r[:, 1], Y) + n * d, n, np.sign(np.cross(X, Y) @ n)))
    V, F = sheet(g)
    add('rubble', np.outer(V[:, 0], X) + np.outer(V[:, 1], Y) + n * d, np.tile(n, (len(V), 1)), np.c_[V - base, np.zeros(len(V))], F, 1., 0)


def sheet(g):
    """A flat outline, holes and all, in triangles."""
    P, E = [], []
    for h in [g.exterior, *g.interiors]:
        w, b = np.array(h.coords)[:-1], len(P)
        P += [Vector(x) for x in w]
        E += [(b + j, b + (j + 1) % len(w)) for j in range(len(w))]
    V, _, F, *_ = delaunay_2d_cdt(P, E, [], 0, 1e-4, False)
    V = np.array([x[:] for x in V])
    return V, [t for t in F if g.contains(shapely.Point(V[list(t)].mean(0)))]


def chapter(q):
    """The walls of the chapter house, whole up to its new vaults; gives back the rest of the stone."""
    f = q['f'][q['near']]
    c = q['v'][f]
    mid = c.mean(1)
    n = unit(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]))
    done = ((c > [x0 - .03, y0 - .03, 1.78]) & (c < [x1 + .03, y1 + .03, 4.7])).all((1, 2))
    X_, Y_, base = [5.185, 8.555, 11.675, 14.975], [50.325, 53.88, 57.45], -1.75
    for axis, at_, look in ((0, x0, 1), (0, x1, -1), (1, y0, 1), (1, y1, -1)):
        k = (abs(c[:, :, axis] - at_) < .012).all(1) & (abs(n[:, axis]) > .99)
        done |= k
        o = 1 - axis
        g = [Polygon(np.c_[x[:, o], x[:, 2]]) for x in c[k]]
        a, b = (y0, y1) if axis == 0 else (x0, x1)
        fill = [box(a - .02, 2.42, b + .02, 4.32)] + [box(x - .5, base, x + .5, 2.6) for x in (Y_ if axis == 0 else X_)]
        g = unary_union([x if x.is_valid else x.buffer(0) for x in g if x.area > 1e-9] + fill).intersection(box(a - .02, base, b + .02, 4.32))
        g = g.buffer(.004, join_style='mitre').buffer(-.004, join_style='mitre').simplify(.0015)
        n_ = np.eye(3)[axis] * look
        X, Y = np.eye(3)[o], np.eye(3)[2]
        # rubble below, as the walls of Monsalud have it, and ashlar on top
        line = COURSE[np.searchsorted(COURSE, 1.35 if axis == 0 else -.5 if look < 0 else -9)]
        for h in getattr(g, 'geoms', [g]):
            if h.geom_type != 'Polygon' or h.area < .01:
                continue
            low = h.intersection(box(-99, -9, 99, line))
            for part_, stuff in ((low, 'rubble'), (h.difference(box(-99, -9, 99, line)), 'stone')):
                for i in getattr(part_, 'geoms', [part_]):
                    if i.geom_type == 'Polygon' and i.area > .002:
                        i = i.buffer(.003, join_style='mitre')
                        i = i.intersection(box(-99, -9, 99, line)) if stuff == 'rubble' else i.difference(box(-99, -9, 99, line))
                        if stuff == 'stone':
                            lay(i, n_, at_ * look, X, Y, 'stone', COURSE, True)
                        else:
                            masonry(i, n_, at_ * look, X, Y, [a, base])
    monsalud.chapter(add, loose, hash_, X_, Y_, CHAPTER, -1.62, -1.45, 1.84, 4.0)
    keep = np.where(q['near'])[0][~done]
    left = np.zeros(len(q['f']), bool)
    left[keep] = True
    return dict(q, near=left)


# ------------------------------------------------------------------ the cloister
X0, X1, X2, X3 = -3.631, .804, 20.346, 24.387  # west wall and piers, east piers and wall
Y0, Y1, Y2, Y3 = 21.153, 25.431, 48.756, 49.107  # south wall and piers, where the walks end to the north
BARE = [(-4.05, 20.99, 2.6, X1, 48.775, 4.62), (-4.05, 20.99, 2.6, 24.80, Y1, 4.62), (X2, 20.99, 2.6, 24.80, 49.125, 4.62)]


def outside(c, b):
    """The triangles c without what of them is in the box b."""
    done = []
    hit = (c.max(1) > np.add(b[:3], 1e-4)).all(1) & (c.min(1) < np.subtract(b[3:], 1e-4)).all(1)
    for t in c[hit]:
        poly = list(t)
        for j in range(6):
            a, way = j % 3, 1 if j < 3 else -1
            h = [(p[a] - b[j]) * way for p in poly]
            cut = lambda keep: [x for i in range(len(poly)) for x in (([poly[i]] if keep * h[i] >= 0 else []) + ([poly[i] + (poly[(i + 1) % len(poly)] - poly[i]) * h[i] / (h[i] - h[(i + 1) % len(poly)])] if h[i] * h[(i + 1) % len(poly)] < 0 else []))]
            o, i_ = cut(-1), cut(1)
            done += [(o[0], o[k], o[k + 1]) for k in range(1, len(o) - 1)]
            poly = i_
            if len(poly) < 3:
                break
    done = np.array(done).reshape(-1, 3, 3)
    done = done[np.linalg.norm(np.cross(done[:, 1] - done[:, 0], done[:, 2] - done[:, 0]), axis=1) > 1e-6]
    return np.concatenate([c[~hit], done])


DONE = []


def fronts(q):
    """The carved stone of the two fronts, where this room sees them; what stood there plainly goes."""
    f = q['f'][q['near']]
    c = q['v'][f]
    n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    n = unit(n)
    flat_ = (n[:, 0] > .999) & (abs(c[:, :, 0] - 30.98) < .012).all(1) & (c[:, :, 1].min(1) > -19.3) & (c[:, :, 1].max(1) < -10.85)
    gone_ = ((c > [30.6, -16.12, 3.28]) & (c < [31.45, -14.25, 6.1])).all((1, 2)) & ~flat_
    for y in (-18.645, -17.445, -12.925, -11.725):
        gone_ |= ((c > [30.6, y - .43, -3.9]) & (c < [31.45, y + .43, 2.6])).all((1, 2)) & (np.hypot(c[:, :, 0] - 30.975, c[:, :, 1] - y) > .3).all(1) & (abs(n[:, 0]) < .9995)
    if 'portería' not in DONE:
        gone_[:] = False
    elif flat_.sum() > 30:  # the wall is whole again, but for the new niche
        t = np.linspace(0, math.pi, 25)
        hole = Polygon([(-15.185 - .36, 3.72), *[(-15.185 - .36 * math.cos(a), 4.62 + .36 * math.sin(a)) for a in t], (-15.185 + .36, 3.72)])
        g = unary_union([Polygon(x[:, 1:]).buffer(.002) for x in c[flat_]] + [box(-16.1, 3.35, -14.3, 5.8)]).difference(hole)
        lay(max(getattr(g, 'geoms', [g]), key=lambda x: x.area).simplify(.0015), np.array([1., 0, 0]), 30.98, np.array([0, 1., 0]), np.array([0, 0, 1.]), 'stone', COURSE, True)
        gone_ |= flat_
    if not gone_.any():
        return q
    c = c[~gone_]
    for y in (-18.049, -12.329):  # behind the small niches between the columns, which are turned anew
        c = outside(c, [30.5, y - .31, -1.72, 30.975, y + .31, -.55])
    for y in (-18.645, -17.445, -12.925, -11.725):  # and what is left of the old shafts
        c = outside(c, [30.995, y - .45, -5.8, 31.5, y + .45, 2.585])
    return dict(q, v=c.reshape(-1, 3), f=np.arange(len(c) * 3).reshape(-1, 3), near=np.ones(len(c), bool), see=np.ones(len(c), bool))


def carve():
    sys.path.insert(0, __file__.rsplit('/', 1)[0])
    import monsalud
    c = np.concatenate([q['v'][q['f'][q['see']]] for q in pieces if q['m'] == 'stone'])
    m = monsalud.Mason(add, loose, hash_)
    for name, a, b, make in (('portería', [30.9, -19.3, -4], [31.6, -10.8, 7.6], lambda: monsalud.gatehouse(m, lay, Polygon)), ('iglesia', [32, 37.9, -1], [39.7, 38.6, 14.6], lambda: monsalud.church_front(m))):
        k = ((c > a) & (c < b)).all((1, 2)).sum()
        print('  se ve', name, k)
        if k > 60:
            DONE.append(name)
            make()


if OUT:
    carve()


def walks(q):
    """The stone of the cloister without the plain vault the model had over its walks."""
    f = q['f'][q['near']]
    c = q['v'][f]
    b = np.array(BARE)
    if not any(((c.max(1) > x[:3]) & (c.min(1) < x[3:])).all(1).any() for x in b):
        return q
    for x in b:
        c = outside(c, x)
    if ROOM == 'claustro':
        c = cloister_walls(c)
    return dict(q, v=c.reshape(-1, 3), f=np.arange(len(c) * 3).reshape(-1, 3), near=np.ones(len(c), bool), see=np.ones(len(c), bool))


def cloister_walls(c):
    """The walls behind the vaults, up to the walk above; the outer ones of rubble over a moulding."""
    sys.path.insert(0, __file__.rsplit('/', 1)[0])
    import monsalud
    n = unit(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]))
    done = np.zeros(len(c), bool)
    low, top, line = 2.58, 4.645, 1.86
    was = np.concatenate([p['v'][p['f']] for p in pieces if p['m'] == 'stone' and len(p['f']) > 2000])
    old = BVHTree.FromPolygons([Vector(p) for p in was.reshape(-1, 3)], np.arange(len(was) * 3).reshape(-1, 3).tolist())

    def mouths(axis, u0, u1, deep):
        """The arches of the arcade as they are: what is under their soffit."""
        res, run = [], []
        for u in np.arange(u0, u1, .05):
            o = np.array([deep, u, 1.2]) if axis == 0 else np.array([u, deep, 1.2])
            h = old.ray_cast(Vector(o), Vector((0, 0, 1)), 9)[0]
            if h is not None and h.z < 4.5:
                run.append((u, h.z))
            elif len(run) > 3:
                res.append(run)
                run = []
            else:
                run = []
        l = []
        for r in res:
            # the jambs, to the millimetre
            e = [old.ray_cast(Vector((deep, r[len(r) // 2][0], 1.2) if axis == 0 else (r[len(r) // 2][0], deep, 1.2)), Vector((0, s, 0) if axis == 0 else (s, 0, 0)), 4)[0][1 if axis == 0 else 0] for s in (-1, 1)]
            z = lambda u: old.ray_cast(Vector((deep, u, 1.2) if axis == 0 else (u, deep, 1.2)), Vector((0, 0, 1)), 9)[0].z
            us = np.linspace(e[0] + .004, e[1] - .004, 41)
            l.append((e, Polygon([(e[0], low - .5), *[(e[0] if i == 0 else e[1] if i == 40 else u, z(u)) for i, u in enumerate(us)], (e[1], low - .5)])))
        return l
    west, east, south = mouths(0, Y1 + .1, 45., 1.2), mouths(0, Y1 + .1, 45., 20.), mouths(1, X1 + .1, X2 - .1, 25.75)
    print('  arcos', [np.round(e, 2).tolist() for w in (west, south, east) for e, _ in w])
    t_ = np.linspace(math.pi, 0, 41)
    door = Polygon([(4.565, -3), *[(6.553 + 1.988 * math.cos(t), 2.35 + 1.75 * math.sin(t)) for t in t_], (8.541, -3)])
    m = monsalud.Mason(add, loose, hash_)
    S_ = monsalud.Stars(m, 1.95, 2.55, 3.0)
    ys = [Y1, 29.218, 33.245, 37.19, 41.08, 44.9]
    xs = [X1, 4.35, 8.76, 12.56, 16.42, X2]
    free = lambda a, b, u: S_.high(min(u - a, b - u))
    spandrel = lambda a, b: Polygon([(a, top), *[(u, free(a, b, u) - .03) for u in np.linspace(a, b, 41)], (b, top)])
    faces = [  # axis, where, looks, from, to, what is open, rubble
        (0, X0, 1, Y0, Y2, None, True), (0, X3, -1, Y0, Y3, None, True), (1, Y0, 1, X0, X3, [door], True),
        (1, Y2, -1, X0, X1, None, False), (1, Y3, -1, X2, X3, None, False),
        (0, X1, -1, Y1, 45.037, [g for _, g in west], False), (0, X2, 1, Y1, 45.037, [g for _, g in east], False), (1, Y1, -1, X1, X2, [g for _, g in south], False)]
    for axis, at_, look, a, b, holes, coarse in faces:
        k = ~done & (abs(c[:, :, axis] - at_) < .012).all(1) & (n[:, axis] * look > .99)
        done |= k
        o = 1 - axis
        g = [Polygon(np.c_[x[:, o], x[:, 2]]) for x in c[k]]
        band = box(a - .02, low, b + .02, top)
        for h in holes or []:
            band = band.difference(h)
        g = unary_union([x if x.is_valid else x.buffer(0) for x in g if x.area > 1e-9] + [band])
        g = g.buffer(.004, join_style='mitre').buffer(-.004, join_style='mitre').simplify(.0015)
        n_, X, Y = np.eye(3)[axis] * look, np.eye(3)[o], np.eye(3)[2]
        up = box(a - .02, line, b + .02, top) if coarse else Polygon()
        for part_, stuff in ((g.intersection(up), 'rubble'), (g.difference(up), 'stone')):
            for i in getattr(part_, 'geoms', [part_]):
                if i.geom_type == 'Polygon' and i.area > .002:
                    if stuff == 'rubble':
                        masonry(i, n_, at_ * look, X, Y, [a, -1.6])
                    else:
                        i = i.buffer(.003, join_style='mitre')
                        for j in getattr(i, 'geoms', [i]):
                            lay(j, n_, at_ * look, X, Y, 'stone', COURSE, True)
    # over the arches that are open on both sides
    for axis, at_, look, a, b in ((0, X1 + .10, 1, ys[-1], Y2), (0, X2 - .10, -1, ys[-1], Y3), (1, 20.996, -1, None, None)):
        g = spandrel(a, b) if a else box(4.3, 2.30, 8.8, top).difference(door)
        n_, X, Y = np.eye(3)[axis] * look, np.eye(3)[1 - axis], np.eye(3)[2]
        lay(g.buffer(.003, join_style='mitre'), n_, at_ * look, X, Y, 'stone', COURSE, True)
    V = np.array([[6.553 + 1.988 * math.cos(t), y, 2.35 + 1.75 * math.sin(t)] for t in t_ for y in (20.98, Y0 + .002)])
    F = np.array([x for i in range(40) for x in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))])
    N = np.array([[-math.cos(t), 0, -math.sin(t)] for t in t_ for _ in (0, 1)])
    for i in range(0, 40, 4):
        w = slice(2 * i, 2 * i + 10)
        along = np.repeat(np.arange(5) * .098 * 1.88, 2)
        add('stone', V[w], N[w], np.c_[along, 1 + np.tile([0, .16], 5), np.full(10, .74)], [x for j in range(4) for x in ((2 * j, 2 * j + 1, 2 * j + 3), (2 * j, 2 * j + 3, 2 * j + 2))], 3., i * 6)
    # the vaults
    bays = [(X0, Y0, X1, Y1, True, 'WS'), (X2, Y0, X3, Y1, True, 'ES')]
    for i, (a, b) in enumerate(zip(ys, ys[1:] + [None])):
        bays += [(X0, a, X1, b or Y2, False, 'WE' if b else 'WN'), (X2, a, X3, b or Y3, False, 'WE' if b else 'EN')]
    bays += [(a, Y0, b, Y1, False, 'SN') for a, b in zip(xs, xs[1:])]
    for b in bays:
        S_.bay(*b)
    cross = [((X0, y), (X1, y)) for y in ys] + [((X2, y), (X3, y)) for y in ys] + [((x, Y0), (x, Y1)) for x in xs]
    cross += [((X1, ys[-1]), (X1, Y2)), ((X2, ys[-1]), (X2, Y3))]
    for p, r in cross:
        p, r = np.array(p), np.array(r)
        for a, b in ((p, r), (r, p)):
            S_.rib(S_.ray(a, (a + b) / 2), .125, .20, stone=.50)
        c_ = (p + r) / 2
        z_ = S_.high(np.linalg.norm(r - p) / 2)
        monsalud.boss(m, c_, .15, z_ - .215, z_ - .02, 4, 8)
    for p in {x for b in bays for x in ((b[0], b[1]), (b[2], b[1]), (b[0], b[3]), (b[2], b[3]))}:
        S_.corbel(p)
    # the moulding the corbels stand on, along the outer walls
    line_ = [(.0, 1.765), (.022, 1.775), (.030, 1.815), (.050, 1.85), (.078, 1.885), (.078, 1.945), (.0, 1.96)]
    for w in ([(X0, Y2), (X0, Y0), (4.565, Y0)], [(8.541, Y0), (X3, Y0), (X3, Y3)]):
        monsalud.course(m, w, line_, seed=w[0][0])
    # the piers: what the arches spring from, and a sunken panel on every jamb
    cap = [(.0, 2.47), (.018, 2.475), (.018, 2.50), (.030, 2.545), (.062, 2.60), (.075, 2.61), (.075, 2.675), (.062, 2.685), (.0, 2.715)]
    for l, axis, near_, far_, look in ((west, 0, X1, 1.457, 1), (east, 0, X2, 19.662, -1), (south, 1, Y1, 26.097, 1)):
        for e, _ in l:
            for u, s in ((e[0], 1), (e[1], -1)):  # s: towards the opening
                go = np.eye(3)[axis] * look
                n_ = np.eye(3)[1 - axis] * s
                o = np.zeros(3)
                o[axis], o[1 - axis], o[2] = near_ + look * .03, u, -.42
                panel_z = 2.86
                monsalud.panel(m, o, go, np.eye(3)[2], n_, abs(far_ - near_) - .06, panel_z)
                back = u - s * .22
                pts = [(near_, u - s * .36), (near_, u), (far_, u), (far_, back)]
                pts = [p if axis == 0 else p[::-1] for p in pts]
                a = np.array(pts[1]) - pts[0]
                out_ = np.array([-a[1], a[0]])
                want = np.array([-look, 0]) if axis == 0 else np.array([0, -look])
                pts = pts if out_ @ want > 0 else pts[::-1]
                monsalud.course(m, pts, cap, seed=u)
    say('claustro', len(bays), 'tramos')
    return c[~done]


def leans(q):
    """Is it a piece of a vault: most of it neither upright nor level."""
    v = q['v'][q['f'][q['near']]]
    n = np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0])
    a = np.linalg.norm(n, axis=1)
    return a[(abs(n[:, 2]) > .05 * a) & (abs(n[:, 2]) < .998 * a)].sum() > .5 * a.sum() > 0


joined = None
if not OUT and not CHAPTER:
    # the export has some vaults in a hundred scraps: their courses run through them all
    k = [i for i, q in enumerate(pieces) if q['m'] == 'stone' and len(q['f']) < 2000 and leans(q)]
    if len(k) > 1:
        q, at_ = [pieces[i] for i in k], np.cumsum([0] + [len(pieces[i]['v']) for i in k])
        pieces = [p for i, p in enumerate(pieces) if i not in set(k)] + [dict(q[0], v=np.concatenate([p['v'] for p in q]), f=np.concatenate([p['f'] + a for p, a in zip(q, at_)]), **{w: np.concatenate([p[w] for p in q]) for w in ('near', 'see', 'id')})]
        joined = pieces[-1]
        say('bovedas en trozos', len(k), 'en una,', len(pieces[-1]['f']), 'triangulos')


for q in pieces:
    m, v = q['m'], q['v']
    size, t = np.ptp(v, axis=0), len(q['f'])
    if m == 'kalwall' and t < 200 and size[0] < .2 and -4.9 < v[:, 0].min() < -4.8 and 15 < v[:, 1].min() and v[:, 1].max() < 20.5 and size[2] > 5:
        # the blind board behind a wavy sheet: only its rim, so that the sheet is seen from both rooms
        gone[q['id']] = 1
        a, b, e = v.min(0), v.max(0), .06
        for x in ((a[2], a[2] + .1), (b[2] - .1, b[2])):
            w = np.array([[i, j, k] for i in (a[0] + .01, b[0]) for j in (a[1], b[1]) for k in x])
            flat(dict(m='kalwall', v=w, f=np.array([(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)])), .003, wood=False)
        continue
    part = m in ('stone', 'floor') or 'terrace' in q or t > 400 and m in ('kalwall', 'canopy') or max(size) > 16 and t > 12 and m not in ('deck', 'pipe')
    if m == 'canopy':  # the terrace has the look of its awnings, but it is no cloth: floor, steps and posts stand upright or lie level
        n = np.cross(v[q['f'][:, 1]] - v[q['f'][:, 0]], v[q['f'][:, 2]] - v[q['f'][:, 0]])
        a = np.linalg.norm(n, axis=1)
        if a[(abs(n[:, 2]) > .99 * a) | (abs(n[:, 2]) < .02 * a)].sum() > .55 * a.sum():
            m = q['m'] = 'dais'
    gone[q['id'][q['near']] if part else q['id']] = 1
    kind = 'plana'
    if CHAPTER and m == 'stone' and max(size) < 4:
        continue  # its columns: drawn anew
    if m == 'steel' and sat(v):
        continue  # a scrap of a chair
    if m == 'glow' and t > 400:
        kind = 'barrida'
        lamp(q)
    elif m == 'thing':
        kind = 'objeto'
        thing(q)
    elif m == 'stone':
        kind = 'sillares'
        if CHAPTER:
            q = chapter(q)
        elif t > 2000 and q is not joined:
            q = walks(q)
        if OUT:
            q = fronts(q)
        rough(q, m, cut_faces(q, m, COURSE, True))
    elif m == 'floor':
        kind = 'losas'
        walk = size[1] < 1  # the footbridge: slabs from side to side
        rows = np.array([v[:, 1].min() - .001, v[:, 1].max() + .001]) if walk else 40 + .62 * np.arange(math.floor((lo[1] - 50) / .62), math.ceil((hi[1] - 30) / .62))
        rough(q, m, cut_faces(q, m, rows, False, width=(1.0, 1.3) if walk else (.9, 1.4)))
    elif m == 'tank' and t > 400:
        kind = 'torneada'
        c, r = (v.max(0) + v.min(0)) / 2, .75
        low = v[:, 2].min() + .10
        high = v[:, 2].max()
        turned(m, frame([c[0], c[1], 0], [0, 0, 1]), [(0, low, (0, -1)), (r - .03, low, (0, -1)), *fillet(r, low, .03, -1, 3), *fillet(r, high, .022, 1, 3), (r - .022, high, (0, 1)), (0, high, (0, 1))], 48)
        foot = v[v[:, 2] < low - .05]
        near_ = connected_components(coo_matrix(np.linalg.norm(foot[:, None] - foot[None], axis=-1) < .25), False)[1] if len(foot) else np.zeros(0)
        for g in (foot[near_ == i] for i in np.unique(near_)):
            a, b = g.min(0), g.max(0)
            b[2] = low + .001
            w = np.array([[x, y, z] for x in (a[0], b[0]) for y in (a[1], b[1]) for z in (a[2], b[2])])
            flat(dict(m='tank', v=w, f=np.array([(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)])), 0, wood=False)
    elif m == 'pipe':
        kind = 'torneada'
        y, r, low, high = (v[:, 1].max() + v[:, 1].min()) / 2, .1, v[:, 2].min(), v[:, 2].max()
        x0, x1, z = v[:, 0].min() + r, v[:, 0].max() - r, .97
        base = v[abs(v[:, 2] - low) < .01][:, 0]
        base = np.sort(base)
        up = [g.mean() if len(g) < 3 else (g.max() + g.min()) / 2 for g in np.split(base, np.where(np.diff(base) > .5)[0] + 1)]
        bend = v[(v[:, 0] < x0 + .3) & (v[:, 2] > .7)]
        miss = lambda R: np.abs(np.hypot(np.hypot(np.minimum(bend[:, 0] - x0 - R, 0), np.maximum(bend[:, 2] - z + R, 0)) - R, bend[:, 1] - y) - r).mean()
        R = min(np.arange(.10, .30, .005), key=miss)
        K, path = 24, [([x0, y, low], [0, 0, 1])]
        path += [([x0 + R - R * math.cos(a), y, z - R + R * math.sin(a)], [math.sin(a), 0, math.cos(a)]) for a in np.linspace(0, math.pi / 2, 9)]
        path += [([x, y, z], [1, 0, 0]) for x in np.linspace(x0 + R, x1 - R, 8)[1:-1]]
        path += [([x1 - R + R * math.sin(a), y, z - R + R * math.cos(a)], [math.cos(a), 0, -math.sin(a)]) for a in np.linspace(0, math.pi / 2, 9)] + [([x1, y, low], [0, 0, -1])]
        V, N, L, F, run = [], [], [], [], 0
        for i, (o, d) in enumerate(path):
            run += np.linalg.norm(np.subtract(o, path[i - 1][0])) if i else 0
            s = np.cross([0, 1., 0], d)
            for j in range(K + 1):
                a = j / K * 2 * math.pi
                e = np.array([0, 1., 0]) * math.cos(a) + s * math.sin(a)
                V.append(np.array(o) + e * r)
                N.append(e)
                L.append([a * r, run, r])
        F = [t_ for i in range(len(path) - 1) for j in range(K) for t_ in ((i * (K + 1) + j, i * (K + 1) + j + 1, (i + 1) * (K + 1) + j), (i * (K + 1) + j + 1, (i + 1) * (K + 1) + j + 1, (i + 1) * (K + 1) + j))]
        add(m, V, N, L, F)
        for x in up:
            if x0 + .5 < x < x1 - .5:
                turned(m, frame([x, y, 0], [0, 0, 1]), [(r + .003, low, (1, 0)), (r + .003, high - .02, (1, 0)), *fillet(r + .006, high, .006, 1, 2), (0, high, (0, 1))], K)
        print('  bajantes', len(up), np.round(up, 2), 'codo', round(R, 3))
    elif m in ('steel', 'node') and t in range(30, 80) and slim(q):
        kind = 'torneada'
        a, b, r = fit_rod(q)
        rod(m, a, b, r, 8 if m == 'steel' else 6, 0)
    elif m == 'node' and t in range(30, 40) and max(size) < .13:
        kind = 'torneada'
        a, b, r = fit_rod(q) if len(v) else 0
        # a stub as long as it is wide: its axis is the direction of its two whole faces
        c = v[q['f']]
        n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
        g = max(((sum(np.linalg.norm(x) for x in n if abs(unit(x) @ unit(y)) > .999), i) for i, y in enumerate(n)))[1]
        d = unit(n[g])
        o = (v.max(0) + v.min(0)) / 2
        h = (v - o) @ d
        r = float(np.percentile(np.linalg.norm(np.cross(v - o, d), axis=1), 70))
        rod(m, o + d * h.min(), o + d * h.max(), r, 14, .004)
    elif m == 'kalwall' and t in range(380, 410):
        kind = 'ondulada'
        rough(q, m, q['f'], 50)
    elif m == 'ply' and t > 200:
        kind = 'casetón'
        for n, d, k, a in planes(v, q['f'], .006):
            if a < .0015:
                continue
            c = v[q['f'][k]]
            e = np.concatenate([c[:, (j + 1) % 3] - c[:, j] for j in range(3)])
            # the longest side says how the board runs
            X = unit(e[np.linalg.norm(e, axis=1).argmax()] - n * (e[np.linalg.norm(e, axis=1).argmax()] @ n))
            Y = np.cross(n, X)
            g = unary_union([Polygon(np.c_[x @ X, x @ Y]).buffer(.002, join_style='mitre') for x in c]).buffer(-.002, join_style='mitre')
            g = max(getattr(g, 'geoms', [g]), key=lambda x: x.area)
            if g.area < .0015:
                continue
            # a triangle missing from a whole face is a flaw of the export; the mouth of the coffer is not
            hull = g.convex_hull
            mouth = [h for h in g.interiors if Polygon(h).area > .35 * hull.area]
            g = hull if g.area > .72 * hull.area and not mouth else Polygon(g.exterior, mouth)
            g = g.simplify(.003)
            P, E = [], []
            for h in [g.exterior, *g.interiors]:
                w, b_ = np.array(h.coords)[:-1], len(P)
                P += [Vector(x) for x in w]
                E += [(b_ + i, b_ + (i + 1) % len(w)) for i in range(len(w))]
            V, _, F, *_ = delaunay_2d_cdt(P, E, [], 0, 1e-4, False)
            V = np.array([x[:] for x in V])
            F = [t_ for t_ in F if g.contains(shapely.Point(V[list(t_)].mean(0)))]
            if len(F):
                x0 = V.min(0)
                add(m, np.outer(V[:, 0], X) + np.outer(V[:, 1], Y) + n * d, np.tile(n, (len(V), 1)), np.c_[V - x0, np.zeros(len(V))], F, 1.)
    elif m in ('kalwall', 'canopy', 'dais') and t > 400 or 'terrace' in q:
        kind = 'tarima' if 'terrace' in q else 'repasada'
        rough(q, m, q['f'][q['near']], 35)
    else:
        flat(dict(q, f=q['f'][q['near']]) if part else q, BEVEL.get(m, 0), wood=m not in ('steel', 'tank', 'node', 'kalwall', 'canopy', 'dais'))
    count[(m, kind)] = count.get((m, kind), 0) + 1
# the hanging carts, as they were drawn: apart from the room, since they move (rails.py says where)
if ROOM == 'barricas' and os.path.exists(S + 'carts.json'):
    first = 0
    boxes = [np.array(q['box']) for q in json.load(open(S + 'carts.json'))]
    out = [x if x[0] != 'arch' else (*x[:6], x[6][~np.any([((x[1][x[6]] > b[:3]) & (x[1][x[6]] < b[3:])).all((1, 2)) for b in boxes], axis=0)]) for x in out]
    out = [x for x in out if len(x[6])]
    heads, blob_ = [], b''
    for q, r_ in list(zip(json.load(open(S + 'carts.json')), json.load(open(S + 'rails.json'))))[1:3]:  # one that hangs low, one that hangs high
        V, a = np.array(q['v']) - q['barrel'][:3], r_['way'][r_['rest']][2]
        V = V @ np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
        F, keep_ = np.array(q['f']), len(out)
        loose('steel', V, F, V[F] - V.mean(0))
        new_, out = out[keep_:], out[:keep_]
        one, T_, base_ = [], [], 0
        for x in new_:
            w = np.zeros((len(x[1]), 13), np.float32)
            w[:, :3], w[:, 3:6] = x[1], x[2]
            one.append(w)
            T_.append(np.array(x[6]) + base_)
            base_ += len(w)
        one, T_ = np.concatenate(one), np.concatenate(T_).astype(np.uint32)
        heads.append(dict(m='cart', n=len(one), t=T_.size, v=len(blob_), i=len(blob_) + one.nbytes))
        blob_ += one.tobytes() + T_.tobytes()
    json.dump(heads, open(S + 'cart.one.json', 'w'))
    open(S + 'cart.one.bin', 'wb').write(blob_)
    count[('carros', 'originales')] = len(boxes)
# the cabin of the lift, at rest between the offices and the laboratory: timber and glass, hung from four cables
def cabin():
    x0, x1, y0, y1, z0, z1 = 2.31, 3.97, 55.62, 57.30, 6.56, 8.92

    def bar(m, *q, e=.004):
        w = np.array([[x, y, z] for x in q[0:4:3] for y in q[1:5:3] for z in q[2:6:3]])
        w = w[[0, 1, 2, 3, 4, 5, 6, 7]]
        flat(dict(m=m, v=w, f=np.array([(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)])), e, wood=m == 'beam')
    p, h = .075, .11  # its posts, and the rims below and above
    for a, b in ((z0, z0 + h), (z1 - h, z1)):
        for y in (y0, y1 - p):
            bar('beam', x0, y, a, x1, y + p, b)
        for x in (x0, x1 - p):
            bar('beam', x, y0 + p, a, x + p, y1 - p, b)
        bar('deck', x0 + p, y0 + p, a + .02, x1 - p, y1 - p, b - .012, e=0)
    for x in (x0, x1 - p):
        for y in (y0, y1 - p):
            bar('beam', x, y, z0 + h, x + p, y + p, z1 - h)
    # three sides of glass, with a rail at the height of the hand; the fourth, of boards
    low, top, mid = z0 + h, z1 - h, z0 + h + .92
    for x in (x0 + .015, x1 - .060):
        bar('beam', x, y0 + p, mid, x + .045, y1 - p, mid + .06)
    n = 9
    wide = (x1 - x0 - 2 * p) / n
    for i in range(n):
        bar('beam', x0 + p + i * wide + .002, y1 - .055, low, x0 + p + (i + 1) * wide - .002, y1 - .030, top, e=.002)
    middle = (x0 + x1) / 2
    for a, b in ((x0 + p, middle - .003), (middle + .003, x1 - p)):  # the two leaves of the door
        for x in (a, b - .045):
            bar('beam', x, y0 + .015, low + .004, x + .045, y0 + .055, top - .004, e=.003)
        for z in (low + .004, top - .064):
            bar('beam', a + .045, y0 + .015, z, b - .045, y0 + .055, z + .06, e=.003)
    rod('rail', [x0 + .16, y1 - .13, mid + .03], [x1 - .16, y1 - .13, mid + .03], .019, 14)
    for x in (x0 + .32, x1 - .32):
        rod('steel', [x, y1 - .13, mid + .03], [x, y1 - .05, mid + .03], .008, 8, 0)
    # what it hangs from
    for x in (x0, x1 - .10):
        bar('beam', x, (y0 + y1) / 2 - .06, z1, x + .10, (y0 + y1) / 2 + .06, z1 + .10)
    bar('beam', x0, (y0 + y1) / 2 - .06, z1 + .10, x1, (y0 + y1) / 2 + .06, z1 + .22)
    for x in (middle - .12, middle - .04, middle + .04, middle + .12):
        rod('steel', [x, (y0 + y1) / 2, z1 + .22], [x, (y0 + y1) / 2, 14.5], .007, 6, 0)
    panes = [[x, y0 + p, a, x + .012, y1 - p, b] for x in (x0 + .031, x1 - .043) for a, b in ((low, mid), (mid + .06, top))]
    panes += [[a + .045, y0 + .029, low + .064, b - .045, y0 + .041, top - .064] for a, b in ((x0 + p, middle - .003), (middle + .003, x1 - p))]
    json.dump([[round(float(v), 4) for v in q] for q in panes], open(S + 'lift.json', 'w'))
    count[('cabina', 'del ascensor')] = 1


if ROOM in ('escalera', 'primera', 'laboratorio'):
    cabin()
if ROOM in ('iglesia', 'sur', 'norte'):  # the sill of the transept's door: the timber floor goes through it, whole
    w = np.array([[x, y, z] for x in (49.82, 51.02) for y in (54.36, 57.5) for z in (0., .1)])
    flat(dict(m='deck', v=w, f=np.array([(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)])), .004, wood=False)
if ROOM in ('cilla', 'zaguan'):  # a batten behind each joint of the wavy sheet, where one saw through
    # the joint is open on the flank of a wave: from the store it is closed there, from the entrance, before it
    for low, high in ((16.326, 16.338), (17.316, 17.328), (18.306, 18.339), (19.319, 19.329)):
        deep, along = ((-4.771, -4.738), (low, high)) if ROOM == 'cilla' else ((-4.768, -4.762), (low - .009, high + .007))
        w = np.array([[x, y, z] for x in deep for y in along for z in (-1.55, 7.4)])
        flat(dict(m='kalwall', v=w, f=np.array([(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)])), .001, wood=False)
# the lamps of the renders: a can on the wall, a glass in the ground, a bulb in its ring
for k_, x, y, z, *way, watts in json.load(open(S + 'lamps.json')) if os.path.exists(S + 'lamps.json') else []:
    o = np.array([x, y, z])
    if k_ == 'none' or not any(((o > q[:3]) & (o < q[3:])).all() for q in AROUND):
        continue
    if k_ == 'ring':  # an iron ring held by four bows, its lantern in the middle, on a chain
        e = np.eye(3)
        turned('iron', frame(o - [0, 0, .10], e[2]), [(.315, -.025, (-1, 0)), (.315, -.025, (0, -1)), (.337, -.025, (0, -1)), (.337, -.025, (1, 0)), (.337, .025, (1, 0)), (.337, .025, (0, 1)), (.315, .025, (0, 1)), (.315, .025, (-1, 0)), (.315, -.025, (-1, 0))], 40)
        for a in range(4):
            u = e[0] * math.cos(a * math.pi / 2 + .4) + e[1] * math.sin(a * math.pi / 2 + .4)
            bow = [o + [0, 0, -.10] + u * (.326 * math.cos(t)) + e[2] * (.42 * math.sin(t)) for t in np.linspace(0, math.pi / 2 - .06, 9)]
            for p, r_ in zip(bow, bow[1:]):
                rod('iron', p, r_, .0085, 7, 0)
        turned('iron', frame(o + [0, 0, .31], e[2]), [(0, -.03, (0, -1)), (.035, -.03, (0, -1)), (.035, -.03, (1, 0)), (.022, .035, (1, .3)), (0, .05, (0, 1))], 14)
        rod('iron', o + [0, 0, .06], o + [0, 0, .30], .006, 6, 0)
        rod('iron', o + [0, 0, .34], o + np.array(way), .0065, 6, 0)
        turned('iron', frame(o + [0, 0, .06], e[2]), [(.045, -.03, (1, 0)), (.03, .03, (1, .5)), (0, .035, (0, 1))], 14)
        a = np.linspace(-math.pi / 2, math.pi / 2, 11)
        turned('glow', frame(o, e[2]), [(.058 * math.cos(t) + 1e-7, .068 * math.sin(t), (math.cos(t), math.sin(t))) for t in a], 16)
    elif k_ == 'bulb':
        a = np.linspace(-math.pi / 2, math.pi / 2, 9)
        turned('glow', frame(o, [0, 0, 1]), [(.036 * math.cos(t) + 1e-7, .045 * math.sin(t), (math.cos(t), math.sin(t))) for t in a], 12)
    else:
        f_ = frame(o, unit(np.array(way)))
        flush = z < 2  # in the ground there is only its rim
        turned('inox', f_, [(.047, -.13 if not flush else -.01, (1, 0)), (.047, .004, (1, 0)), (.047, .004, (0, 1)), (.037, .004, (0, 1)), (.037, .004, (-1, 0)), (.037, -.012, (-1, 0))] if flush else
               [(0, -.13, (0, -1)), (.047, -.13, (0, -1)), (.047, -.13, (1, 0)), (.047, .004, (1, 0)), (.047, .004, (0, 1)), (.037, .004, (0, 1)), (.037, .004, (-1, 0)), (.037, -.012, (-1, 0))], 14)
        turned('glow', f_, [(.0375, -.011, (0, 1)), (0, -.011, (0, 1))], 14)
    out[-1] = (*out[-1][:4], np.ones(len(out[-1][1])), *out[-1][5:])
    count[('foco', k_)] = count.get(('foco', k_), 0) + 1
# where that look was laid over the timber itself, the timber stays
wood = [(x[1], x[6]) for x in out if x[0] == 'beam']
if wood and any(x[0] == 'dais' for x in out):
    o_ = np.cumsum([0] + [len(x[0]) for x in wood])
    tree = BVHTree.FromPolygons([Vector(x) for x in np.concatenate([x[0] for x in wood])], np.concatenate([x[1] + b_ for x, b_ in zip(wood, o_)]).tolist())
    less = [0, 0]
    for i, x in enumerate(out):
        if x[0] != 'dais':
            continue
        c = x[1][x[6]]
        n = unit(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]))
        same = np.zeros((len(c), 7), bool)
        for j, w in enumerate(((1, 1, 1), (8, 1, 1), (1, 8, 1), (1, 1, 8), (4, 4, 1), (1, 4, 4), (4, 1, 4))):
            for k, p in enumerate((c * (np.array(w) / sum(w))[None, :, None]).sum(1)):
                h = tree.find_nearest(Vector(p), .008)
                same[k, j] = h[0] is not None and abs(h[1].dot(Vector(n[k]))) > .99
        over, some = same.all(1), same.any(1)
        less[0] += over.sum()
        less[1] += (some & ~over).sum()
        k = np.where(~over)[0]
        f = x[6][k].ravel()
        back = np.repeat(n[k] * (some[k] * .009)[:, None], 3, 0)
        out[i] = (x[0], x[1][f] - back, x[2][f], x[3][f], x[4][f], x[5][f], np.arange(len(f)).reshape(-1, 3))
    out = [x for x in out if len(x[6])]
    print('  sobre la madera', less)
for k, c in sorted(count.items()):
    print('  ', *k, c)
print('  sin cubrir', len(LOST), sorted(LOST)[::-1][:6])
# A wall that ends behind a moulding goes on a little under it: the export left hairlines there, open to nothing.
wall, strips = [(x[1], x[6]) for x in out if x[0] == 'stone'], 0
if wall:
    o_ = np.cumsum([0] + [len(x[0]) for x in wall])
    tree = BVHTree.FromPolygons([Vector(x) for x in np.concatenate([x[0] for x in wall])], np.concatenate([x[1] + b_ for x, b_ in zip(wall, o_)]).tolist())
    under = lambda x, n: tree.ray_cast(Vector(x + n * .001), Vector(n), .4)[0] is not None

    def open_(p0, p1, away, n):
        """Whether light really comes through along that edge."""
        for u in np.linspace(.03, .97, max(3, min(9, int(np.linalg.norm(p1 - p0) / .12)))):
            for g in (-.0035, -.002, -.0008, .0004, .0016, .003, .005):
                h = tree.ray_cast(Vector(p0 + (p1 - p0) * u + away * g + n * .012), Vector(-n), .5)[3]
                if h is None or h > .05:
                    return True
        return False
    V, F, N = [], [], []
    for w, n, turn_ in RIMS:
        for a, b in zip(w, w[1:]):
            l = np.linalg.norm(b - a)
            if l < .004:
                continue
            away = unit(np.cross(b - a, n)) * turn_
            k = max(1, round(l / .25))
            cut = [a + (b - a) * i / k for i in range(k + 1)]
            hid = [all(under(x + away * g, n) for x in (p0 * .95 + p1 * .05, (p0 + p1) / 2, p0 * .05 + p1 * .95) for g in (.006, .035)) for p0, p1 in zip(cut, cut[1:])]
            i = 0
            while i < k:
                j = i
                while j < k and hid[j]:
                    j += 1
                if j > i and open_(cut[i], cut[j], away, n):
                    p0, p1 = cut[i], cut[j]
                    o = len(V)
                    V += [p0 - away * .004, p1 - away * .004, p1 + away * .1, p0 + away * .1]
                    N += [n] * 4
                    F += [(o, o + 1, o + 2), (o, o + 2, o + 3)]
                i = max(j, i + 1)
    if V:
        add('stone', V, N, np.zeros((len(V), 3)), F)
        strips = len(F)
    say('tiras bajo las molduras', len(F) // 2)
    # And one last look, face by face, for any slit still open: what a flat ray goes through gets a patch behind.
    wall = [(x[1], x[6]) for x in out if x[0] == 'stone']
    o_ = np.cumsum([0] + [len(x[0]) for x in wall])
    tree = BVHTree.FromPolygons([Vector(x) for x in np.concatenate([x[0] for x in wall])], np.concatenate([x[1] + b_ for x, b_ in zip(wall, o_)]).tolist())
    V, F, N, done = [], [], [], set()
    for w, n, _ in RIMS:
        if abs(n[2]) > .05:
            continue
        side, d = unit(np.array([-n[1], n[0], 0])), (w @ n).mean()
        for p, q_ in zip(w, w[1:]):  # only where a face ends level: that is where they open
            if abs(p[2] - q_[2]) > .004 or np.linalg.norm(p - q_) < .05 or not own[2] - .5 < p[2] < own[5] + 1:
                continue
            zs = np.arange(p[2] - .024, p[2] + .024, .0007)
            for u in np.arange(math.floor(min(p @ side, q_ @ side) / .04), math.ceil(max(p @ side, q_ @ side) / .04) + 1):
                key = (round(n[0], 1), round(n[1], 1), round(d, 2), u, round(p[2], 1))
                if key in done:
                    continue
                done.add(key)
                o_ = side * u * .04 + n * (d + .3)
                deep = np.array([tree.ray_cast(Vector((o_[0], o_[1], z)), Vector(-n), 6)[3] or 99 for z in zs])
                i = 1
                while i < len(zs) - 1:
                    if deep[i] < deep[i - 1] + .1:
                        i += 1
                        continue
                    j = i
                    while j < len(zs) - 1 and deep[j] > deep[i - 1] + .1:
                        j += 1
                    if j - i < 40 and abs(deep[j] - deep[i - 1]) < .3:
                        y = o_ - n * (max(deep[j], deep[i - 1]) + .012)
                        o = len(V)
                        V += [[*(y + side * a)[:2], z] for a, z in ((-.05, zs[i] - .03), (.05, zs[i] - .03), (.05, zs[j] + .03), (-.05, zs[j] + .03))]
                        N += [n] * 4
                        F += [(o, o + 1, o + 2), (o, o + 2, o + 3)]
                    i = j + 1
    if V:
        add('stone', np.array(V), np.array(N, float), np.zeros((len(V), 3)), np.array(F))
        strips += len(F)
    say('parches en rendijas', len(F) // 2)
M = sorted({o[0] for o in out})
o = np.cumsum([0] + [len(x[1]) for x in out])
F = np.concatenate([x[6] + b for x, b in zip(out, o)])
kind = np.concatenate([np.full(len(x[6]), M.index(x[0])) for x in out])
V, N, L = (np.concatenate([x[k] for x in out]) for k in (1, 2, 3))
high, ident = (np.concatenate([x[k] for x in out]) for k in (4, 5))
# every triangle looks where its normals look
g = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
back = (g * N[F].sum(1)).sum(1) < 0
F[back] = F[back][:, ::-1]
np.savez(S + ROOM + '.pieces.npz', names=np.array(M), V=V, N=N, L=L, high=high, ident=ident, F=F, kind=kind, strips=strips)
gone.tofile(S + ROOM + '.gone.u8')
say('triangulos', len(F), {m: int((kind == i).sum()) for i, m in enumerate(M)}, 'en lugar de', int(gone.sum()))
