"""Checks a room modelled by pieces.py against the model it stands for.

    python tools/walk/normals.py MODEL ROOM     needs bpy

How much surface takes the light as if it looked elsewhere, how many triangles are
nothing, and how far the new surface is from the old one, both ways.
"""
import bpy, json, sys
import numpy as np
from collections import defaultdict
from mathutils import Vector
from mathutils.bvhtree import BVHTree

S, ROOM = sys.argv[1] + '/', sys.argv[2]
model, data = json.load(open(S + 'm.json')), np.fromfile(S + 'm.bin', np.uint8)
at = [r['id'] for r in json.load(open(S + 'rooms.json'))].index(ROOM)
gone, seen = (np.fromfile(S + f, np.uint8) > 0 for f in (ROOM + '.gone.u8', f'vis/room_{at}.u8'))
q = np.load(S + ROOM + '.pieces.npz')
first, old = 0, defaultdict(list)
for p in model['parts']:
    n = p['t'] // 3
    g, s = gone[first:first + n], seen[first:first + n]
    first += n
    if g.any():
        P = data[p['p']:p['p'] + p['n'] * 12].view(np.float32).reshape(-1, 3)
        N = data[p['N']:p['N'] + p['n'] * 4].view(np.int8).reshape(-1, 4)[:, :3] / 127.
        I = data[p['i']:p['i'] + p['t'] * 4].view(np.uint32).reshape(-1, 3)
        old[p['m']].append((P[I[g]], N[I[g]], s[g]))


def light(c, n, s=slice(None)):
    f = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    a = np.linalg.norm(f, axis=1) / 2
    k = a > 1e-9
    d = abs((f[k, None] * n[k]).sum(-1)) / (2 * a[k, None] * np.maximum(np.linalg.norm(n[k], axis=-1), 1e-9))
    e = np.linalg.norm(c - np.roll(c, 1, 1), axis=-1).max(1)
    return a[k].sum(), a[k][(d < .8).any(1)].sum(), int((a < 1e-8).sum()), int((a / np.maximum(e, 1e-9) < 1e-4).sum())


def spots(c, k, seed=1):
    r = np.random.default_rng(seed)
    a = np.linalg.norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1)
    i = r.choice(len(c), k, p=a / a.sum())
    u, v = r.random((2, k))
    u, v = np.where(u + v > 1, 1 - u, u), np.where(u + v > 1, 1 - v, v)
    return c[i, 0] + (c[i, 1] - c[i, 0]) * u[:, None] + (c[i, 2] - c[i, 0]) * v[:, None]


tree = lambda c: BVHTree.FromPolygons([Vector(x) for x in c.reshape(-1, 3)], [(i, i + 1, i + 2) for i in range(0, len(c) * 3, 3)])
off = lambda t, p: np.array([t.find_nearest(Vector(x))[3] or 0 for x in p])
far = {}
print('material      m2 | mal orientado antes -> ahora | nulas antes -> ahora | agujas | antes a >1 cm de lo nuevo, max | nuevo a >1 cm de lo de antes, max')
tot = np.zeros(4)
for i, m in enumerate(q['names']):
    c0, n0, s0 = (np.concatenate(x) for x in zip(*(old[str(m)] or sum(old.values(), []))))  # what had no such material is held against it all
    F = q['F'][q['kind'] == i]
    c1, n1 = q['V'][F], q['N'][F]
    a, b = light(c0, n0), light(c1, n1)
    p, r = spots(c0[s0] if s0.any() else c0, 4000), spots(c1, 4000)
    x, y = off(tree(c1), p), off(tree(c0), r)
    far[str(m)] = (p[x > .01], r[y > .01])
    tot += a[0], a[1], b[0], b[1]
    print(f'{m:9s} {b[0]:7.1f} | {a[1] / a[0]:6.1%} -> {b[1] / b[0]:6.2%} | {a[2]:6d} -> {b[2]:4d} | {a[3]:6d} -> {b[3]:5d} | {(x > .01).mean():6.2%} {x.max():.3f} | {(y > .01).mean():6.2%} {y.max():.3f}')
print(f'todo: {tot[1] / tot[0]:.1%} -> {tot[3] / tot[2]:.2%}')
np.savez(S + ROOM + '.far.npz', **{f'{k}_{j}': v[j] for k, v in far.items() for j in (0, 1)})
