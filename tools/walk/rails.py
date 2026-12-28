"""Where the hanging carts of the barrel room may go: the rails, read from the model.

    python tools/walk/rails.py MODEL     needs numpy, shapely and scipy

One long straight track that opens into three. Follows both rails of each branch from the
rack where it ends, and leaves in MODEL/rails.json the way of each cart, a point every
quarter of a metre (x, y and its turn) with where it hangs in the drawings. No two of them
can ever touch, wherever each one is, and none comes near a wall or a rack: it is checked here.
"""
import json, math, sys
import numpy as np
import shapely
from scipy.ndimage import gaussian_filter1d
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

S = sys.argv[1] + '/'
model, raw = json.load(open(S + 'm.json')), np.fromfile(S + 'm.bin', np.uint8)
carts = json.load(open(S + 'carts.json'))
strips, solid = [], []
for p in model['parts']:
    if p['m'] in ('leaf', 'trunk', 'lawn', 'terrain'):
        continue
    V = raw[p['p']:p['p'] + p['n'] * 12].view(np.float32).reshape(-1, 3)
    T = V[raw[p['i']:p['i'] + p['t'] * 4].view(np.uint32).reshape(-1, 3)]
    c, n = T.mean(1), np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    here = (c[:, 0] > -11) & (c[:, 0] < -2) & (c[:, 1] > -12) & (c[:, 1] < 30)
    level = abs(n[:, 2]) > .9 * np.linalg.norm(n, axis=1)
    if p['m'] == 'arch':
        strips += [Polygon(t[:, :2]).buffer(.002) for t in T[here & level & (T[:, :, 2] > .94).all(1) & (T[:, :, 2] < 1.16).all(1)]]
        continue
    # all that stands between the foot of a cart and its rail
    for t in T[here & (T[:, :, 2].min(1) < .95) & (T[:, :, 2].max(1) > -.9)]:
        if not any(((t > np.array(q['box'][:3]) - .3) & (t < np.array(q['box'][3:]) + .3)).all() for q in carts):
            solid.append(LineString(t[[0, 1, 2, 0], :2]))
rails, solid = unary_union(strips), shapely.STRtree(solid)
clear = lambda p: float(solid.query_nearest(body(p), return_distance=True)[1].min())


def follow(x, y=-3.0, step=.05, end=7.5):
    """One rail, upwards from its rack: always the strip that goes on straightest."""
    at, d, P = np.array([x, y]), np.array([0, 1.]), [(x, y)]
    while at[1] < end:
        to, side = at + d * step, np.array([d[1], -d[0]])
        cut = rails.intersection(LineString([to - side * .2, to + side * .2]))
        own = [np.mean([(np.array(q) - to) @ side for q in g.coords]) for g in getattr(cut, 'geoms', [cut]) if g.geom_type == 'LineString' and not g.is_empty and .13 < g.length < .175]
        off = min(own, key=abs, default=0)  # (where two of them cross it goes straight on)
        to = to + side * (off if abs(off) < .05 else 0)
        new = (to - at) / np.linalg.norm(to - at)
        d = d * .8 + new * .2
        d /= np.linalg.norm(d)
        at = to
        P.append(tuple(at))
    return np.array(P)


def track(a, b):
    a, b = follow(a), follow(b)
    near = np.array([b[np.linalg.norm(b - q, axis=1).argmin()] for q in a])
    mid = (a + near) / 2
    mid = gaussian_filter1d(mid, 5, axis=0, mode='nearest')
    mid = mid[mid[:, 1] < 6.4]
    line = np.r_[mid, np.c_[np.full(430, -7.472), 6.5 + .05 * np.arange(430)]]
    line[:, 0] = gaussian_filter1d(line[:, 0], 7, mode='nearest')
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    even = np.arange(0, s[-1], .05)
    line = np.c_[np.interp(even, s, line[:, 0]), np.interp(even, s, line[:, 1])]
    way = np.unwrap(np.arctan2(*np.gradient(line, axis=0).T[::-1]))
    return np.c_[line, gaussian_filter1d(way, 5, mode='nearest')]


ends = [(-9.24, -8.45), (-6.81, -6.02), (-4.0, -3.21)]
tracks = [track(*e) for e in ends]
left, middle, right = tracks
# cart, its track, and how far along it (as y): the two of the branches stay in them
PLAN = [(0, right, -1.05, 1.15), (1, left, -1.35, .75), (2, middle, 2.45, 8.0), (3, middle, 9.6, 27.4)]
HALF, DEEP = .60, .44


def body(p, more=0):
    c, s = math.cos(p[2] - math.pi / 2), math.sin(p[2] - math.pi / 2)
    a, b = HALF + more, DEEP + more
    return Polygon([(p[0] + c * x - s * y, p[1] + s * x + c * y) for x, y in ((-a, -b), (a, -b), (a, b), (-a, b))])


out, ways = [], []
for k, line, y0, y1 in PLAN:
    x, y, _, _, turn = carts[k]['barrel']
    w = line[(line[:, 1] >= y0) & (line[:, 1] <= y1)][::5]
    d = np.linalg.norm(w[:, :2] - [x, y], axis=1)
    at = int(d.argmin())
    off = (turn - (w[at, 2] - math.pi / 2) + math.pi / 2) % math.pi - math.pi / 2
    print('carro', k, 'de', w[0, :2].round(2), 'a', w[-1, :2].round(2), 'dibujado a', round(float(d[at]), 3), 'm de la via, giro', round(math.degrees(off), 1), 'libre', round(min(map(clear, w)), 3))
    ways.append(w)
    out.append(dict(shape=int(k > 1), z=carts[k]['barrel'][2], rest=at, way=[[round(float(v), 4) for v in (p[0], p[1], p[2] - math.pi / 2)] for p in w]))
for i in range(4):
    for j in range(i):
        print('carros', j, i, 'nunca a menos de', round(min(body(a).distance(body(b)) for a in ways[i] for b in ways[j]), 3))
json.dump(out, open(S + 'rails.json', 'w'))
