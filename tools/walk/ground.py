"""Mends the ground of the model, once, and lets one walk all around the monastery.

    python tools/walk/ground.py MODEL     needs bpy; before gaze.py, indoors.py and pieces.py

The hill by the door of the south transept comes down to its sill, little by little; the
scraps with which the export filled two bays of the church's timber floor are taken out;
and the floor outdoors goes on past the low walls of the apses, around the apiary and
behind the gate, wherever there is ground and nothing in the way; what lies by the church under
the open sky is no longer of the church. Changes m.bin and floor.u16.
"""
import bpy, json, math, sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

S = sys.argv[1] + '/'
model, data = json.load(open(S + 'm.json')), np.fromfile(S + 'm.bin', np.uint8)
if model.get('ground'):
    sys.exit('ya estaba')
SILL = (51., 54.42, 57.44)
BAYS = [(28., 53.4), (32.55, 56.15), (34.05, 53.4)], [(42.9, 53.4), (45.45, 54.85), (46.35, 53.4)]


def down(x, y, z):
    """Level with the sill by the door, and back to the hill little by little."""
    d = np.hypot(np.maximum(x - SILL[0], 0), np.maximum(np.maximum(SILL[1] - 1.2 - y, y - SILL[2] - 1.2), 0))
    t = np.clip((d - 2.2) / 9, 0, 1)
    return z + (np.minimum(z, .055 + .012 * np.maximum(x - SILL[0], 0)) - z) * (1 - t * t * (3 - 2 * t))


earth, rest = [], []
for p in model['parts']:
    V = data[p['p']:p['p'] + p['n'] * 12].view('<f4').reshape(-1, 3)
    I = data[p['i']:p['i'] + p['t'] * 4].view('<u4').reshape(-1, 3)
    if p['m'] == 'terrain':
        k = (V[:, 0] > 50.9) & (V[:, 0] < 64) & (V[:, 1] > 40) & (V[:, 1] < 72) & (V[:, 2] > -.1)
        V[k, 2] = down(V[k, 0], V[k, 1], V[k, 2])
    if p['m'] == 'deck':
        c = V[I].mean(1)
        k = (abs(V[I][:, :, 2] - .0975) < .002).all(1)
        k &= (c[:, 1] > 53.4) & (c[:, 1] < 56.4) & ((c[:, 0] > 28) & (c[:, 0] < 34.3) | (c[:, 0] > 43) & (c[:, 0] < 46.5)) | (c[:, 0] > 49.8) & (c[:, 1] > 54.3) & (c[:, 1] < 57.6)
        I[k] = I[k][:, :1]
    if p['m'] in ('leaf', 'trunk', 'glass', 'film', 'shaft'):
        continue
    T = V[I]
    T = T[(T[:, :, 0].max(1) > -55) & (T[:, :, 0].min(1) < 112) & (T[:, :, 1].max(1) > -40) & (T[:, :, 1].min(1) < 98) & (T[:, :, 2].min(1) < 14)]
    (earth if p['m'] in ('terrain', 'lawn', 'road', 'grass') else rest).append(T.copy())
f, q = json.load(open(S + 'floor.json')), np.fromfile(S + 'floor.u16', '<u2').reshape(-1, 4)
x, y, z = f['x'] + (q[:, 0] + .5) * f['d'], f['y'] + (q[:, 1] + .5) * f['d'], q[:, 2] / 1000 - 20
n = z.copy()
k = (x > 51) & (x < 64) & (y > 40) & (y < 72) & (z > -.1) & (z < 2)
n[k] = down(x[k], y[k], z[k])
n[(x > 49.8) & (x <= 51.4) & (y > 54.3) & (y < 57.6) & (abs(z) < .3)] = .1
for a, b, c in BAYS:  # stone again
    side = lambda p, r: (r[0] - p[0]) * (y - p[1]) - (r[1] - p[1]) * (x - p[0])
    k = np.stack([side(a, b), side(b, c), side(c, a)])
    n[((k > 0).all(0) | (k < 0).all(0)) & (abs(z - .1) < .02)] = 0
q[:, 2] = np.round((n + 20) * 1000)

tree = lambda T: BVHTree.FromPolygons([Vector(v) for v in np.concatenate(T).reshape(-1, 3).tolist()], [(i, i + 1, i + 2) for i in range(0, sum(map(len, T)) * 3, 3)])
earth, rest = tree(earth), tree(rest)
have, names = {}, [r['id'] for r in json.load(open(S + 'rooms.json'))]
for a, b, h, r in q.tolist():
    have.setdefault((a, b), []).append((h / 1000 - 20, r))
around = [Vector((math.cos(a * math.pi / 4), math.sin(a * math.pi / 4), 0)) for a in range(8)]
memo = {}


def spot(i, j):
    """The ground there, if one can stand on it."""
    if (i, j) not in memo:
        x, y, memo[i, j] = f['x'] + (i + .5) * f['d'], f['y'] + (j + .5) * f['d'], None
        if -14 < x < 104 and 70 < y < 87.5 or 55 < x < 104 and 31 < y < 87.5 or 12 < x < 57 and -31 < y < -17:
            h = earth.ray_cast(Vector((x, y, 30)), Vector((0, 0, -1)))[0]
            if h is not None and not any(rest.ray_cast(Vector((x, y, h.z + up)), d, .34)[0] is not None for up in (.45, .95, 1.55) for d in around) \
                    and rest.ray_cast(Vector((x, y, h.z - .02)), Vector((0, 0, 1)), 1.95)[0] is None:
                memo[i, j] = h.z
    return memo[i, j]


new, out = {}, {names.index(k) for k in ('sur', 'norte', 'oeste')}
todo = [(*c, h) for c, l in have.items() for h, r in l if r in out]
while todo:
    a, b, h = todo.pop()
    for c in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
        if c in new or any(abs(z - h) < .62 for z, _ in have.get(c, ())):
            continue
        z = spot(*c)
        if z is not None and abs(z - h) <= .36 and not any(abs(z - e) < 1.9 for e, _ in have.get(c, ())):
            new[c] = z
            todo.append((*c, z))
for _ in range(3):  # no lonely cells
    for c in [c for c in new if sum((c[0] + u, c[1] + v) in new or (c[0] + u, c[1] + v) in have for u in (-1, 0, 1) for v in (-1, 0, 1)) < 6]:
        del new[c]
rows = [(a, b, round((z + 20) * 1000), names.index('norte' if f['y'] + (b + .5) * f['d'] > 58.5 else 'oeste' if f['x'] + (a + .5) * f['d'] < -9.9 else 'sur')) for (a, b), z in new.items()]
q = np.r_[q.astype(int), np.array(rows)]
# Beside the apses and along the east wall there was ground taken for the church's: under the open sky it is not.
x, y, z, church = f['x'] + (q[:, 0] + .5) * f['d'], f['y'] + (q[:, 1] + .5) * f['d'], q[:, 2] / 1000 - 20, q[:, 3] == names.index('iglesia')
bare = np.array([i for i in np.where(church)[0] if all(t.ray_cast(Vector((x[i], y[i], z[i] + .8)), Vector((0, 0, 1)))[0] is None for t in (rest, earth))])
at, todo = {(a, b): i for i, (a, b) in enumerate(q[:, :2].tolist()) if church[i]}, bare.tolist()
set_ = set(todo)
main, stack = set(), [i for i in np.where(church)[0] if np.hypot(x[i] - 36, y[i] - 50) < 1 and i not in set_]
while stack:  # what is left of the church, joined to its middle
    i = stack.pop()
    if i not in main:
        main.add(i)
        stack += [o for u, v in ((1, 0), (-1, 0), (0, 1), (0, -1)) if (o := at.get((q[i, 0] + u, q[i, 1] + v))) is not None and o not in main and o not in set_]
lost = np.array([i for i in np.where(church)[0] if i not in main], int)
q[lost, 3] = np.where(y[lost] > 58.5, names.index('norte'), names.index('sur'))
print('eran de fuera', len(lost), 'de la iglesia quedan', len(main))
q[np.lexsort((q[:, 2], q[:, 1], q[:, 0]))].astype('<u2').tofile(S + 'floor.u16')
data.tofile(S + 'm.bin')
f['n'], model['ground'] = len(q), 1
json.dump(f, open(S + 'floor.json', 'w'))
json.dump(model, open(S + 'm.json', 'w'))
print('casillas nuevas', len(rows), 'de', len(q))
