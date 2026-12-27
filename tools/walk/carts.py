"""The hanging carts of the barrel room as they were drawn: lightening the model had left them in lumps.

    python tools/walk/carts.py MODEL ORIGINAL.blend     needs bpy

Writes MODEL/carts.json: the box of each lump, the cart without its barrel, and the place
and turn of the barrel, that the walk already has. pieces.py and pack.mjs read it.
"""
import bpy, json, sys
import numpy as np
from collections import defaultdict

S, SCENE = sys.argv[1] + '/', sys.argv[2]
bpy.ops.wm.open_mainfile(filepath=SCENE)
res = []
for o in bpy.data.objects:
    if o.type != 'MESH' or not o.name.startswith('Carrito Barril'):
        continue
    V = np.array([o.matrix_world @ v.co for v in o.data.vertices])
    if V[:, 2].max() < 0:  # two more lie under the ramp
        continue
    o.data.calc_loop_triangles()
    F = np.array([t.vertices for t in o.data.loop_triangles])
    up = np.arange(len(V))

    def find(a):
        while up[a] != a:
            up[a] = up[up[a]]
            a = up[a]
        return a
    for a, b, c in F:
        up[find(a)] = find(b)
        up[find(b)] = find(c)
    part = np.array([find(i) for i in range(len(V))])
    groups = {g: np.where(part == g)[0] for g in np.unique(part)}
    cask = max(groups.values(), key=len)
    lo, hi = V[cask].min(0), V[cask].max(0)
    centre = (lo + hi) / 2
    flat = V[cask][:, :2] - centre[:2]
    w, e = np.linalg.eigh(flat.T @ flat)
    way = e[:, 1]
    keep = [g for g, i in groups.items() if not ((V[i] > lo - .035) & (V[i] < hi + .035)).all()]
    k = np.isin(part[F[:, 0]], keep)
    used, f = np.unique(F[k], return_inverse=True)
    res.append(dict(box=[*(lo - .16).tolist(), *(hi + [.16, .16, .36]).tolist()], v=V[used].round(4).tolist(), f=f.reshape(-1, 3).tolist(),
                    barrel=[*centre.round(3).tolist(), 0, round(float(np.arctan2(way[1], way[0])), 4)]))
    print(o.name, 'triangulos', int(k.sum()), 'barrica', res[-1]['barrel'], 'cunas', len(keep))
json.dump(res, open(S + 'carts.json', 'w'))
