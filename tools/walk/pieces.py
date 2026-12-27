"""Models a room of the walk again, piece by piece, from what the export left of it.

    python tools/walk/pieces.py MODEL ROOM     needs bpy, shapely and scipy

Every loose piece of the room is read (its planes, its axis, its radius) and drawn
anew with the same measures: flat pieces as whole faces with their arris taken off,
round ones turned on their axis, and the stone cut into ashlars, with quoins at the
corners and voussoirs around the arches. Each corner carries where it is in its own
piece, so that the grain runs along a beam and a joint falls where a stone ends.
Writes MODEL/ROOM.pieces.npz and MODEL/ROOM.gone.u8, the triangles it stands for.
"""
import bpy, bmesh, json, math, sys, time
import numpy as np
import shapely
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
eyes = cKDTree(np.array(rooms[at]['eyes']) + [0, 0, 1.6])
KEEP = {'barrel', 'leaf', 'trunk', 'lawn', 'terrain', 'grass', 'road', 'earth', 'film', 'shaft', 'glass'}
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
    near = ((c.mean(1) > lo) & (c.mean(1) < hi)).all(1)
    if not (s & near).any():
        continue
    t = np.where(((c.min(1) > lo - 9) & (c.max(1) < hi + 9)).all(1) | near)[0]
    u, k = np.unique((P[I[t].ravel()] * 1000).round().astype(np.int64), axis=0, return_inverse=True)
    k = k.ravel().reshape(-1, 3)
    q, l = connected_components(coo_matrix((np.ones(len(k) * 2), (np.r_[k[:, 0], k[:, 0]], np.r_[k[:, 1], k[:, 2]])), (len(u),) * 2), False)
    l = l[k[:, 0]]
    for j in np.unique(l[(s & near)[t]]):
        w = np.where(l == j)[0]
        a, f = np.unique(k[w], return_inverse=True)
        pieces.append(dict(m=p['m'], v=u[a] / 1000., f=f.reshape(-1, 3), near=near[t[w]], see=(s & near)[t[w]], id=base + t[w]))
say(len(pieces), 'piezas')

# ------------------------------------------------------------------ what is drawn
out = []  # (material, corners, normals, in the piece, height of the stone, its number, triangles)
number = iter(range(10 ** 9))


def add(m, V, N, L, F, high=0., ident=None):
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
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1), verts=bm.verts[:], edges=bm.edges[:], use_dissolve_boundaries=False)
    if not bm.faces:
        return
    axes = limbs(bm) if wood else [(np.array(q['v']).mean(0), np.array([0., 0., 1.]))]
    if bevel and eyes.query(q['v'])[0].min() < (5 if q['m'] in ('node', 'steel') else 6):
        edge = [e for e in bm.edges if len(e.link_faces) == 2 and e.is_convex and e.calc_face_angle(0) > .5 and min(f.calc_area() for f in e.link_faces) > 2e-5]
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
    order = np.argsort(-a)
    for i in order:
        if not left[i]:
            continue
        d = c[i, 0] @ n[i]
        k = left & (n @ n[i] > .9995) & (abs(c @ n[i] - d) < tol).all(1)
        left[k] = False
        res.append((n[i], d, np.where(k)[0], a[k].sum()))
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


RIMS = []  # where each face of a wall ends


def cut_faces(q, m, rows, tall, least=.02, **how):
    """Faces of stone or paving, cut into pieces; gives back the triangles that lie in no plane."""
    f = q['f'][q['near']]
    see = q['see'][q['near']]
    rest, area = [], 0
    for n, d, k, a in planes(q['v'], f):
        if not see[k].any():
            continue
        if a < least or (tall and abs(n[2]) > .2) != (not tall and abs(n[2]) < .8) and a < .25:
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
            wall = abs(n[2]) < .8
            seed = round(d, 2) * 3.7 + n[0] * 5 + n[1] * 11 + n[2] * 2
            r = rows if wall == tall else np.arange(math.floor(g.bounds[1]) - 1, g.bounds[3] + 1, .55)
            if wall and not tall:  # the edge of the paving: as tall as the slab
                r = np.array([g.bounds[1] - .001, g.bounds[3] + .001])
            if tall and wall:
                w_ = np.array(shapely.geometry.polygon.orient(g).exterior.coords)
                w_ = np.outer(w_[:, 0], X) + np.outer(w_[:, 1], Y) + n * d
                RIMS.append((w_, n, np.sign(np.cross(X, Y) @ n)))
            L = stones(g, seed, r, corner=tall and wall, **({} if tall else how))
            area += g.area
            # one mesh for the whole face, with every joint in it: no stone leaves a crack beside another
            P, E = [], []
            for s, _ in L:
                for h in [s.exterior, *s.interiors]:
                    w = np.array(h.coords)[:-1]
                    o = len(P)
                    P += [Vector(x) for x in w]
                    E += [(o + i, o + (i + 1) % len(w)) for i in range(len(w))]
            if not P:
                continue
            V, _, F, *_ = delaunay_2d_cdt(P, E, [], 0, 1e-3, False)
            V = np.array([x[:] for x in V])
            F = np.array(F)
            mid = V[F].mean(1)
            tree = shapely.STRtree([s for s, _ in L])
            a_, b_ = tree.query(shapely.points(mid), predicate='within')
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
    loose(m, V, F, V[F], crease)


# ------------------------------------------------------------------ one by one
BEVEL = dict(beam=.007, ply=.003, node=.004, steel=.002, rail=.004, deck=.004, canopy=.004, tank=.003, kalwall=0)
count = {}
for q in pieces:
    m, v = q['m'], q['v']
    size, t = np.ptp(v, axis=0), len(q['f'])
    part = m in ('stone', 'floor') or t > 400 and m in ('kalwall', 'canopy') or max(size) > 16 and t > 12 and m not in ('deck', 'pipe')
    gone[q['id'][q['near']] if part else q['id']] = 1
    kind = 'plana'
    if m == 'stone':
        kind = 'sillares'
        rough(q, m, cut_faces(q, m, COURSE, True))
    elif m == 'floor':
        kind = 'losas'
        walk = size[1] < 1  # the footbridge: slabs from side to side
        rows = np.array([v[:, 1].min() - .001, v[:, 1].max() + .001]) if walk else np.arange(40, 70, .62)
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
    elif m in ('kalwall', 'canopy') and t > 400:
        kind = 'repasada'
        rough(q, m, q['f'][q['near']], 35)
    else:
        flat(dict(q, f=q['f'][q['near']]) if part else q, BEVEL.get(m, 0), wood=m not in ('steel', 'tank', 'node', 'kalwall', 'canopy'))
    count[(m, kind)] = count.get((m, kind), 0) + 1
for k, c in sorted(count.items()):
    print('  ', *k, c)
# A wall that ends behind a moulding goes on a little under it: the export left hairlines there, open to nothing.
wall, strips = [(x[1], x[6]) for x in out if x[0] == 'stone'], 0
if wall:
    o_ = np.cumsum([0] + [len(x[0]) for x in wall])
    tree = BVHTree.FromPolygons([Vector(x) for x in np.concatenate([x[0] for x in wall])], np.concatenate([x[1] + b_ for x, b_ in zip(wall, o_)]).tolist())
    under = lambda x, n: tree.ray_cast(Vector(x + n * .001), Vector(n), .4)[0] is not None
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
                if j > i:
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
    zs = np.arange(1.3, 2.1, .0007)
    V, F, N, done = [], [], [], set()
    for w, n, _ in RIMS:
        if w[:, 2].max() < zs[0] or w[:, 2].min() > zs[-1] or abs(n[2]) > .05:
            continue
        side, d = unit(np.array([-n[1], n[0], 0])), (w @ n).mean()
        for u in np.arange(math.floor((w @ side).min() / .04), math.ceil((w @ side).max() / .04) + 1):
            key = (round(n[0], 1), round(n[1], 1), round(d, 2), u)
            if key in done:
                continue
            done.add(key)
            q = side * u * .04 + n * (d + .3)
            deep = np.array([tree.ray_cast(Vector((q[0], q[1], z)), Vector(-n), 6)[3] or 99 for z in zs])
            i = 1
            while i < len(zs) - 1:
                if deep[i] < deep[i - 1] + .1:
                    i += 1
                    continue
                j = i
                while j < len(zs) - 1 and deep[j] > deep[i - 1] + .1:
                    j += 1
                if j - i < 60 and abs(deep[j] - deep[i - 1]) < .3:
                    y = q - n * (max(deep[j], deep[i - 1]) + .012)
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
