"""Where there is soil to plant: the entrance and the apiary, as the courtyard of the cloister.

    python tools/walk/beds.py MODEL     needs bpy; before pack.mjs

Adds to MODEL/patio.json, that has the cloister's, a grid of bits for each garden: soil, clear of
boards, columns and walls. What grows there is grown in the browser (walk-plants.js).
"""
import bpy, base64, json, math, sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

S, D = sys.argv[1] + '/', .2
model, data = json.load(open(S + 'm.json')), np.fromfile(S + 'm.bin', np.uint8)
lawn, rest = [], []
for p in model['parts']:
    if p['m'] in ('leaf', 'trunk', 'cloth', 'terrain'):
        continue
    T = data[p['p']:p['p'] + p['n'] * 12].view(np.float32).reshape(-1, 3)[data[p['i']:p['i'] + p['t'] * 4].view(np.uint32).reshape(-1, 3)]
    T = T[(T[:, :, 0].max(1) > 8) & (T[:, :, 0].min(1) < 33) & (T[:, :, 1].max(1) > 13) & (T[:, :, 1].min(1) < 39) & (T[:, :, 2].min(1) < 1)]
    (lawn if p['m'] in ('lawn', 'grass') else rest).append(T)
tree = lambda T: BVHTree.FromPolygons([Vector(v) for v in np.concatenate(T).reshape(-1, 3).tolist()], [(i, i + 1, i + 2) for i in range(0, sum(map(len, T)) * 3, 3)])
lawn, rest = tree(lawn), tree(rest)
around = [Vector((math.cos(a * math.pi / 4), math.sin(a * math.pi / 4), 0)) for a in range(8)]
heights = []


def entrance(x, y):
    if x < 25.36 and y > 20.05:
        return False
    a, b = (t.ray_cast(Vector((x, y, -1.)), Vector((0, 0, -1)), 1.)[0] for t in (lawn, rest))
    if a is None or b is not None and b.z > a.z - .005 or any(rest.ray_cast(Vector((x, y, -1.35)), d, .13)[0] is not None for d in around):
        return False
    heights.append(a.z)
    return True


G = json.load(open(S + 'arrive.json'))['G']
apiary = lambda x, y: any(a < x < c and b < y < d for a, b, c, d in G['beds']) and all(math.hypot(x - a, y - b) > r for a, b, r in G['keep'])


def plot(name, soil, x0, y0, x1, y1, **more):
    wide, deep = round((x1 - x0) / D), round((y1 - y0) / D)
    bits = np.array([[soil(x0 + (i + .5) * D, y0 + (j + .5) * D) for i in range(wide)] for j in range(deep)])
    print(name, round(bits.sum() * D * D), 'm2')
    return dict(id=name, x=x0, y=y0, d=D, wide=wide, deep=deep, free=base64.b64encode(np.packbits(bits.ravel()).tobytes()).decode(), **more)


was = json.load(open(S + 'patio.json'))
court = was[0] if isinstance(was, list) else dict(id='claustro', **was, seed=23, trees=[6, 1.2, 4.6, 1.])
hall = plot('zaguan', entrance, 11., 15.6, 30.6, 36.8, seed=31, trees=[5, .55, 2.6, .8])
hall['z'] = round(float(np.median(heights)), 3)
json.dump([court, hall, plot('apiario', apiary, 81.1, 48.7, 98.3, 61.5, z=G['z'], seed=57, trees=[10, .9, 3., 1.])], open(S + 'patio.json', 'w'))
