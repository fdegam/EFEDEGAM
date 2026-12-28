"""The monastery as a cloud of points: python3 tools/walk/cloud.py MODEL [POINTS].

Reads m.json, m.bin and route.json in MODEL and leaves there cloud.u16: x, y, z
and a fourth number with its light (low byte), its kind (two bits) and what it
is made of (three bits). Points lie on the surfaces and, more of them, along
the edges; closer together near the path, and one in four spread all over, for
when the monastery is seen whole from the air. They come in two halves: the first is already the whole monastery.
"""
import json
import os
import sys
import numpy as np

S = sys.argv[1] + '/'
N = int(sys.argv[2]) if len(sys.argv) > 2 else 360000
m = json.load(open(S + 'm.json'))
buf = np.memmap(S + 'm.bin', np.uint8, 'r')
path = np.concatenate([np.array(leg['path'])[::4] for leg in json.load(open(S + 'route.json'))])
rng = np.random.default_rng(3)
WEIGHT = dict(terrain=.10, road=.05, kalwall=.22, glass=0, film=.10, shaft=0, lawn=.12, lamp=2, glow=3, leaf=.3, node=.6, tank=.8, pipe=.8, ply=.5, metal=.7, barrel=.45, cloth=.3, canopy=.5, tile=.5)
MADE = {}
for k, names in enumerate(['stone', 'beam deck ply arch dark rail barrel trunk', 'lawn grass leaf', 'kalwall film cloth canopy white node', 'steel tank metal spiral pipe lamp inox tyre rim iron paint', 'tile', 'terrain road earth floor', 'glow']):
    MADE.update(dict.fromkeys(names.split(), k))
get = lambda p, k, n, t: np.frombuffer(buf[p[k]:p[k] + n * np.dtype(t).itemsize].tobytes(), t)
near = lambda c: np.min(np.stack([np.linalg.norm(c - q, axis=1) for q in path[::6]]), axis=0)
faces, edges = [], []
for p in m['parts']:
    w = WEIGHT.get(p['m'], 1)
    if not w:
        continue
    V = get(p, 'p', p['n'] * 3, np.float32).reshape(-1, 3)
    I = get(p, 'i', p['t'], np.uint32).reshape(-1, 3)
    light = sum((get(p, k, p['n'] * 4, np.uint8).reshape(-1, 4)[:, :3] / 255.) ** 2 * 4 for k in 'ab') * m['col'][p['m']]
    light = light @ [.3, .59, .11]
    T = V[I]
    normal = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    area = np.linalg.norm(normal, axis=1) / 2
    far = near(T.mean(1))
    keep = (area > 1e-9) & (far < 95)
    fall = 1 / (1 + (far / 9) ** 2)
    wide = np.where(far < 60, 1., .15) * (1 + (normal[:, 2] > 0) * 1.5)
    made = MADE.get(p['m'], 0)
    kind = {'terrain': 1, 'grass': 1, 'earth': 1, 'road': 1}.get(p['m'], 0)
    lift = ((T[:, :, :2] > [1.9, 55.2]) & (T[:, :, :2] < [4.4, 57.75])).all((1, 2)) & (p['m'] == 'steel')
    terrace = (T[:, :, 2] > 11.3).all(1) & (T[:, :, 2] < 12.6).all(1) & (normal[:, 2] > .99 * 2 * area) & (p['m'] == 'canopy')
    hall = (p['m'] == 'cloth') & (T[:, :, 2].max(1) < 4.3) & (T[:, :, 0].min(1) > 18) & (T[:, :, 0].max(1) < 25.8) & (T[:, :, 1].max(1) < 20.2)
    made = np.where(lift | terrace | hall, MADE['beam'], made)  # timber, whatever the export says (see pieces.py)
    faces.append((T[keep], light[I][keep], (area * w * fall)[keep], (area * max(w, .25) * wide)[keep], kind, made[keep]))
    if kind or p['m'] in ('kalwall', 'cloth', 'film', 'leaf'):
        continue
    # Edges where the surface turns: they draw the architecture.
    q = np.round(V * 500).astype(np.int64)
    _, same = np.unique(q, axis=0, return_inverse=True)
    J = same.ravel()[I]
    unit = normal / (2 * area[:, None] + 1e-12)
    e = np.concatenate([J[:, [0, 1]], J[:, [1, 2]], J[:, [2, 0]]])
    src = np.concatenate([I[:, [0, 1]], I[:, [1, 2]], I[:, [2, 0]]])
    f = np.tile(np.arange(len(I)), 3)
    key = np.sort(e, axis=1)
    order = np.lexsort((key[:, 1], key[:, 0]))
    key, f, src = key[order], f[order], src[order]
    pair = np.flatnonzero((key[1:] == key[:-1]).all(1))
    sharp = pair[np.abs((unit[f[pair]] * unit[f[pair + 1]]).sum(1)) < .75]
    A = V[src[sharp]]
    long = np.linalg.norm(A[:, 1] - A[:, 0], axis=1)
    keep = (long > .06) & keep[f[sharp]]
    edges.append((A[keep], light[src[sharp]][keep], (long * w * fall[f[sharp]])[keep], (long * w * wide[f[sharp]])[keep], 2, made[f[sharp]][keep]))


def draw(items, n, corners, how):
    w = np.concatenate([i[2 + how] for i in items])
    pick = np.searchsorted(np.cumsum(w) / w.sum(), rng.random(n)).clip(0, len(w) - 1)
    P, L = np.concatenate([i[0] for i in items])[pick], np.concatenate([i[1] for i in items])[pick]
    a = rng.dirichlet(np.ones(corners), n)
    kinds = np.concatenate([i[4] + 4 * i[5] for i in items])[pick]
    return (P * a[:, :, None]).sum(1), (L * a).sum(1), kinds


P, L, K = [np.concatenate(x) for x in zip(*[draw(items, int(N * n), corners, how) for items, n, corners, how in ((faces, .52, 3, 0), (edges, .23, 2, 0), (faces, .15, 3, 1), (edges, .10, 2, 1))])]
N = len(P)
lo, size = P.min(0), (P.max(0) - P.min(0)).max()
Q = np.round((P - lo) / size * 65535).astype(np.uint16)
W = (np.clip(np.sqrt(L), 0, 1) * 255).astype(np.uint16) | (K.astype(np.uint16) << 8)
half = rng.permutation(N) < N // 3
if os.path.exists(S + 'trees.json'):  # and the trees by the gate, which are not in the model
    for kind, x, y, z, tall, wide in json.load(open(S + 'trees.json')):
        n = int(260 * tall)
        h, a = rng.random(n) ** .8, rng.random(n) * 2 * np.pi
        r = wide / 2 * (np.minimum(1, h * 7) * (1 - h) ** .62 * 1.15 if kind == 'cypress' else np.sqrt(np.maximum(0, 1 - (h * 1.6 - .75) ** 2))) * (.7 + .3 * rng.random(n))
        p = np.c_[x + np.cos(a) * r, y + np.sin(a) * r, z + (.05 + .95 * h) * tall]
        Q = np.r_[Q, np.round((p - lo) / size * 65535).astype(np.uint16)]
        W = np.r_[W, (90 + 110 * rng.random(n)).astype(np.uint16) | np.uint16(4 * MADE['leaf'] << 8)]
        half = np.r_[half, rng.random(n) < 1 / 3]


def curve(q):
    z = np.zeros(len(q), np.uint64)
    for b in range(16):
        for k in range(3):
            z |= ((q[:, k].astype(np.uint64) >> np.uint64(b)) & np.uint64(1)) << np.uint64(3 * b + k)
    return np.argsort(z)


out = []
for part in (half, ~half):
    i = np.flatnonzero(part)
    i = i[curve(Q[i])]
    out.append(np.column_stack([Q[i], W[i]]).astype(np.uint16))
np.concatenate(out).tofile(S + 'cloud.u16')
json.dump(dict(lo=[round(float(v), 4) for v in lo], size=float(size), n=[len(o) for o in out]), open(S + 'cloud.json', 'w'))
print(N, 'points', lo, size, [len(o) for o in out], 'edges', sum(len(e[2]) for e in edges))
