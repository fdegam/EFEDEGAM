"""The electric light of the final renders: where each lamp is and where it points.

    python3 tools/walk/lights.py MODEL     needs numpy

The wall behind the wavy front, washed from half way up and from the ground; the terrace,
lit from its posts up to the awnings; the foot of the apiary's skin; the door of the tower;
the small lights in the boards of the entrance;
and the iron rings that hang in the barrel room. Writes MODEL/lamps.json, which pieces.py
draws and light.py lights: [kind, x, y, z, towards x, y, z, watts].
"""
import json, sys
import numpy as np

S = sys.argv[1] + '/'
model, data = json.load(open(S + 'm.json')), np.fromfile(S + 'm.bin', np.uint8)
part = lambda *names: np.concatenate([data[p['p']:p['p'] + p['n'] * 12].view(np.float32).reshape(-1, 3)[data[p['i']:p['i'] + p['t'] * 4].view(np.uint32).reshape(-1, 3)] for p in model['parts'] if p['m'] in names]).astype(float)
ground = part('floor', 'terrain', 'road', 'earth', 'lawn', 'deck')
res = []


def floor(x, y, top):
    """How high the ground is there, under `top`."""
    a, b, c = ground[:, 0], ground[:, 1], ground[:, 2]
    d = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
    d = np.where(abs(d) < 1e-9, np.inf, d)
    u = ((x - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (y - a[:, 1])) / d
    v = ((b[:, 0] - a[:, 0]) * (y - a[:, 1]) - (x - a[:, 0]) * (b[:, 1] - a[:, 1])) / d
    z = a[:, 2] + u * (b[:, 2] - a[:, 2]) + v * (c[:, 2] - a[:, 2])
    z = z[(u >= -.001) & (v >= -.001) & (u + v <= 1.001) & np.isfinite(d) & (z < top)]
    return float(z.max()) if len(z) else None


WALL = 59.15
for i in range(9):
    res.append(['down', -32.6 + 4.7 * i, WALL + .09, 4.1, 0, -.10, -1, 70])
for x in (-30.2, -25.6, -20.8, -16.1, -11.5, -4.6, 2.6, 8.7):
    z = floor(x, WALL + .5, 1)
    res.append(['up', x, WALL + .5, z + .012, 0, -.20, 1, 90])
for x in (-10.55, -5.46, -.32, 4.82, 9.96, 15.1):
    for y, s in ((51.67, -1), (55.19, 1)):
        res.append(['up', x, y + s * .06, 13.1, 0, s * .22, 1, 26])
for x in np.linspace(82.6, 97.8, 6):
    for y, s in ((61.55, 1), (48.75, -1)):
        res.append(['up', x, y, 4.95, 0, s * .16, 1, 30])
for y in np.linspace(50.6, 59.7, 4):
    res.append(['up', 81.75, y, 4.95, -.16, 0, 1, 30])
res.append(['none', 15.9, 73., .9, 0, 0, 1, 60])
# The iron ring of the render of the barrels, over the ramp: three in a row, clear of the carts
for y in (3.3, 8.4, 12.3):
    res.append(['ring', -6.42, y, 1.75, 0, 0, 3.7, 120])
# The boards of the entrance, as in its render: a small light sunk in them every two steps, along both edges
for k in range(7):
    for y in (17.13, 18.78):
        res.append(['step', 12.1 + 2.15 * k, y, -1.578, 0, 0, 1, 7])
    for x in (26.14, 27.79):
        res.append(['step', x, 20.1 + 2.15 * k, -1.578, 0, 0, 1, 7])
json.dump([[k, *(round(float(v), 3) for v in q)] for k, *q in res], open(S + 'lamps.json', 'w'))
print(len(res), 'luces', [q for q in res if q[0] == 'ring'][:4], [round(q[3], 2) for q in res[9:17]])
