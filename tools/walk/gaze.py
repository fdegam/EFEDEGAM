"""A second look, by rays, for what see.cjs did not catch: the eye's own pictures miss
a strip of floor or a splinter of wall that is small from every place it was asked from.

    python tools/walk/gaze.py MODEL ROOM [MILLIONS]     needs bpy

Adds what it finds to vis/, and says how much that was. Goes before pieces.py.
"""
import bpy, json, sys
import numpy as np
from collections import Counter
from mathutils import Vector
from mathutils.bvhtree import BVHTree

S, ROOM, N = sys.argv[1] + '/', sys.argv[2], float(sys.argv[3] if len(sys.argv) > 3 else 1.5)
OUT = ['sur', 'norte', 'oeste', 'mirador']
model, data, rooms = json.load(open(S + 'm.json')), np.fromfile(S + 'm.bin', np.uint8), json.load(open(S + 'rooms.json'))
names = [r['id'] for r in rooms]
at, room = names.index(ROOM), rooms[names.index(ROOM)]
C, K = [], []
for p in model['parts']:
    P = data[p['p']:p['p'] + p['n'] * 12].view(np.float32).reshape(-1, 3)
    C.append(P[data[p['i']:p['i'] + p['t'] * 4].view(np.uint32).reshape(-1, 3)])
    K += [p['m']] * (p['t'] // 3)
C, K = np.concatenate(C), np.array(K)
seen = np.fromfile(S + f'vis/room_{at}.u8', np.uint8)
f, g = np.fromfile(S + 'floor.u16', np.uint16).reshape(-1, 4), json.load(open(S + 'floor.json'))
eyes = np.c_[g['x'] + (f[:, 0] + .5) * g['d'], g['y'] + (f[:, 1] + .5) * g['d'], f[:, 2] / 1000 - 20 + 1.62][f[:, 3] == at]
if ROOM in OUT:
    lo, hi = eyes.min(0) - 45, eyes.max(0) + 45
else:
    box = np.array(room['solid'])
    lo, hi = box[:, :3].min(0) - .6, box[:, 3:].max(0) + .6
near = ((C.max(1) > lo) & (C.min(1) < hi)).all(1)
some = np.where(near & ~np.isin(K, ['glass', 'film', 'shaft', 'lawn', 'grass', 'leaf', 'trunk', 'barrel']) & (np.fromfile(S + 'inner.u8', np.uint8) == 0 if ROOM in OUT else True))[0]
# what stands indoors still stops the eye outdoors
all_ = np.where(near & ~np.isin(K, ['glass', 'film', 'shaft', 'lawn', 'grass', 'leaf', 'trunk']))[0]
tree = BVHTree.FromPolygons([Vector(v) for v in C[all_].reshape(-1, 3).tolist()], [(i, i + 1, i + 2) for i in range(0, len(all_) * 3, 3)])
r, hits = np.random.default_rng(at), np.zeros(len(all_), np.uint8)
n = int(N * 1e6)
for part in range(0, n, 100000):
    e = eyes[r.integers(len(eyes), size=100000)] + r.uniform(-.1, .1, (100000, 3))
    d = r.normal(size=(100000, 3))
    d[::2, 2] *= .25  # along the ground and the walls more than up and down
    for a, b in zip(e.tolist(), d.tolist()):
        h = tree.ray_cast(Vector(a), Vector(b).normalized())
        if h[0] is not None and h[3] > .3:
            hits[h[2]] = 1
found = np.intersect1d(all_[hits > 0], some)
new = found[seen[found] == 0]
area = np.linalg.norm(np.cross(C[new][:, 1] - C[new][:, 0], C[new][:, 2] - C[new][:, 0]), axis=1) / 2
m2 = Counter()
for k, a in zip(K[new], area):
    m2[str(k)] += float(a)
print(ROOM, 'puntos', len(eyes), 'alcanzados', len(found), 'nuevos', len(new), 'de', int(seen.sum()), {k: round(v, 1) for k, v in m2.most_common(8)}, flush=True)
if '--dry' not in sys.argv:
    seen[new] = 1
    seen.tofile(S + f'vis/room_{at}.u8')
