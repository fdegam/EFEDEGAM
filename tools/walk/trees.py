"""The trees by the gate that the model did not have: a tree and a cypress against its wall, and
the row of cypresses before the monastery. Where the owner drew them over two pictures of the walk.

    python tools/walk/trees.py MODEL     needs numpy; before cloud.py and pack.mjs

Leaves in MODEL/trees.json what each one is, its foot, how tall and how wide; they are grown
in the browser (walk-plants.js). Nobody walks through them: pack.mjs takes their feet off the floor.
"""
import json, sys
import numpy as np

S = sys.argv[1] + '/'
f, q = json.load(open(S + 'floor.json')), np.fromfile(S + 'floor.u16', '<u2').reshape(-1, 4).astype(float)
x, y, z = f['x'] + (q[:, 0] + .5) * f['d'], f['y'] + (q[:, 1] + .5) * f['d'], q[:, 2] / 1000 - 20
TREES = [('tree', 33.3, -23.3, 6.8, 4.4), ('cypress', 33.2, -20.5, 9.0, 1.9),
         ('cypress', 12.2, 9.8, 13.6, 2.7), ('cypress', 20.6, 9.8, 14.2, 3.0), ('cypress', 27.2, 9.8, 13.4, 2.8), ('cypress', 33.0, 9.8, 13.9, 2.6)]
out = []
for kind, a, b, tall, wide in TREES:
    d = np.hypot(x - a, y - b)
    foot = float(np.median(z[d < 1])) if (d < 1).any() else float(z[d.argmin()])
    out.append([kind, a, b, round(foot, 2), tall, wide])
    print(kind, a, b, 'pie', round(foot, 2), 'suelo a', round(float(d.min()), 2))
json.dump(out, open(S + 'trees.json', 'w'))
