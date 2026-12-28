"""What is indoors, seen from outdoors: the walk writes it as code and never as stone.

    python3 tools/walk/indoors.py MODEL     needs numpy, scipy and mathutils (Blender's Python has it)

The air outdoors is poured over the model as a ball too big for the windows; from where
it reaches, and from wherever one walks outdoors, it goes on a little, into corners and jambs. A triangle that air does not
touch on either side is indoors. Writes MODEL/inner.u8, one byte for each triangle, and that air in MODEL/air.npz.
"""
import json, sys
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from mathutils import Vector
from mathutils.bvhtree import BVHTree

S, D, BALL, ON = sys.argv[1] + '/', .3, 1.5, 1.5
model = json.load(open(S + 'm.json'))
data = np.fromfile(S + 'm.bin', np.uint8)
P, F, kind, base = [], [], [], 0
for p in model['parts']:
    P.append(data[p['p']:p['p'] + p['n'] * 12].view(np.float32).reshape(-1, 3))
    F.append(data[p['i']:p['i'] + p['t'] * 4].view(np.uint32).reshape(-1, 3).astype(np.int64) + base)
    kind += [p['m']] * (p['t'] // 3)
    base += p['n']
P, F, kind = np.concatenate(P), np.concatenate(F), np.array(kind)
corners = P[F]
ground = np.isin(kind, ['lawn', 'terrain', 'road', 'grass', 'earth'])
build = ~ground & ~np.isin(kind, ['leaf', 'trunk', 'kalwall', 'tile', 'canopy', 'cloth', 'inox', 'tyre', 'rim', 'iron', 'paint'])
build |= (kind == 'cloth') & (corners[:, :, 2].max(1) < 4.3) & (corners[:, :, 0].min(1) > 18) & (corners[:, :, 0].max(1) < 25.8) & (corners[:, :, 1].max(1) < 20.2)  # the arches of the entrance
eyes = np.array([p for r in json.load(open(S + 'rooms.json')) for p in r['eyes']])
lo, hi = eyes.min(0) - [14, 14, 5], eyes.max(0) + [14, 14, 9]  # as far as one walks
size = np.ceil((hi - lo) / D).astype(int)
solid = np.zeros(size, bool)
wall = corners[~np.isin(kind, ['leaf', 'trunk'])]
# Halved until they are smaller than a cell; what falls outside the box is let go.
while len(wall):
    wall = wall[((wall.max(1) > lo) & (wall.min(1) < hi)).all(1)]
    side = np.linalg.norm(wall - np.roll(wall, -1, 1), axis=2)
    k, small = side.argmax(1), side.max(1) < D * .9
    q = ((np.concatenate([wall[small].reshape(-1, 3), wall[small].mean(1)]) - lo) / D).astype(int)
    q = q[((q >= 0) & (q < size)).all(1)]
    solid[q[:, 0], q[:, 1], q[:, 2]] = True
    wall, k = wall[~small], k[~small]
    r = np.arange(len(wall))
    a, b, c = wall[r, k], wall[r, (k + 1) % 3], wall[r, (k + 2) % 3]
    m = (a + b) / 2
    wall = np.concatenate([np.stack([a, m, c], 1), np.stack([m, b, c], 1)])
print('rejilla', size, flush=True)
free = nd.distance_transform_edt(~solid, sampling=D)
label, _ = nd.label(free > BALL)
air = label == label[2, 2, -2]
air = nd.distance_transform_edt(~air, sampling=D) < BALL + D * .5
# Where one walks outdoors there is air too, up to whatever is overhead.
floor = json.load(open(S + 'floor.json'))
names = [r['id'] for r in json.load(open(S + 'rooms.json'))]
cells = np.fromfile(S + 'floor.u16', np.uint16).reshape(-1, 4).astype(int)
cells = cells[[names[r] in ('sur', 'norte', 'oeste', 'mirador') for r in cells[:, 3]]]
at = np.c_[floor['x'] + (cells[:, 0] + .5) * floor['d'], floor['y'] + (cells[:, 1] + .5) * floor['d'], cells[:, 2] / 1000 - 20 + .8]
i, j, k = ((at - lo) / D).astype(int).T
open_ = np.ones(len(i), bool)
for up in range(round(7 / D)):
    h = np.minimum(k + up, size[2] - 1)
    open_ &= ~solid[i, j, h]
    air[i[open_], j[open_], h[open_]] = True
# And wherever there is nothing overhead, however narrow: between two apses, behind a buttress.
sky = ~np.maximum.accumulate(solid[:, :, ::-1], 2)[:, :, ::-1]
air = (air | sky) & ~solid
# The church and the entrance have holes a ball that big goes through; but they are indoors: from
# where one walks up to their vault, and to the sides as far as the walls and the thickness of the doors.
cells = np.fromfile(S + 'floor.u16', np.uint16).reshape(-1, 4).astype(int)
cells = cells[[names[r] in ('iglesia', 'zaguan') for r in cells[:, 3]]]
i, j, k = ((np.c_[floor['x'] + (cells[:, 0] + .5) * floor['d'], floor['y'] + (cells[:, 1] + .5) * floor['d'], cells[:, 2] / 1000 - 20 + .8] - lo) / D).astype(int).T
shut, open_ = np.zeros(size, bool), np.ones(len(i), bool)
for up in range(-2, round(18 / D)):
    h = np.minimum(k + up, size[2] - 1)
    open_ &= ~solid[i, j, h] | (up < 1)
    shut[i[open_], j[open_], h[open_]] = True
core = nd.binary_closing(np.pad(shut.any(2), 20), iterations=4)[20:-20, 20:-20, None]
plan = nd.binary_closing(np.pad(shut.any(2), 20), iterations=10)[20:-20, 20:-20]
plan = nd.binary_dilation(plan, iterations=round(1.2 / D))[:, :, None]  # no further than its own walls
print('aire que no lo es', int((shut & air).sum()), 'de', int(air.sum()), flush=True)
air &= ~shut & ~nd.binary_dilation(shut, iterations=round(2.4 / D), mask=~solid & plan & (~sky | core))
# Into corners and jambs, but not to where one walks indoors.
air = nd.binary_dilation(air, iterations=round(ON / D), mask=~solid & ~shut)
air = nd.binary_dilation(air) & ~shut
# Two places by hand: the slit between the main apse and the next, too narrow for the grid, is
# outdoors; the far end of the nave, seen through the transept's door, is not.
for low, high, out_ in (((42., 67.1, .3), (42.6, 67.8, 11), True), ((22.2, 51., -.5), (28., 61.5, 11), False)):
    a_, b_ = ((np.array(low) - lo) / D).astype(int), ((np.array(high) - lo) / D).astype(int) + 1
    air[a_[0]:b_[0], a_[1]:b_[1], a_[2]:b_[2]] = out_
# Where there is air of outdoors: light.py asks it of what was modelled again.
np.savez_compressed(S + 'air.npz', air=np.packbits(air), size=size, lo=lo, d=D)
A, B, C = corners[:, 0], corners[:, 1], corners[:, 2]
normal = np.cross(B - A, C - A)
normal /= np.linalg.norm(normal, axis=1)[:, None] + 1e-12
out = np.zeros(len(F), bool)
for w in ((1, 1, 1), (4, 1, 1), (1, 4, 1), (1, 1, 4)):
    c = (corners * (np.array(w) / sum(w))[None, :, None]).sum(1)
    for s in (.15, -.15, .4, -.4):
        q = np.clip((c + normal * s - lo) / D, 0, size - 1).astype(int)
        out |= air[q[:, 0], q[:, 1], q[:, 2]]
# The church's gable and what rises over the terrace is out of doors, though the awnings hide it from the air.
centre = corners.mean(1)
out |= (centre[:, 2] > 11.3) & (centre[:, 0] > 18.5) & (centre[:, 0] < 21.6)
inner = build & ~out & ((corners.min(1) > lo) & (corners.max(1) < hi)).all(1)
# Loose patches on a wall or a floor go with the rest of it: whoever has, in the same plane
# and within two metres, more that is out than in, is out.
size_ = np.linalg.norm(np.cross(B - A, C - A), axis=1) / 2
turn = np.where(normal[np.arange(len(F)), abs(normal).argmax(1)] < 0, -1, 1)
line = normal * turn[:, None]
key = np.c_[(line * 12).round(), ((centre * line).sum(1) / .12).round()]
near_ = ((centre > lo) & (centre < hi)).all(1) & build
for _ in range(2):
    odd = np.where(inner)[0]
    same = np.where(near_ & np.isin(np.ascontiguousarray(key).view([('', key.dtype)] * 4).ravel(), np.ascontiguousarray(key[odd]).view([('', key.dtype)] * 4).ravel()))[0]
    _, group = np.unique(key[same], axis=0, return_inverse=True)
    at_ = np.full(len(F), -1)
    at_[same] = np.arange(len(same))
    tree = cKDTree(np.c_[centre[same], group.ravel() * 50.])
    # by area, taking no more than the nearest thirty
    far, who = tree.query(np.c_[centre[odd], group.ravel()[at_[odd]] * 50.], k=32, distance_upper_bound=2.2, workers=4)
    ok = np.isfinite(far)
    who = same[np.minimum(who, len(same) - 1)]
    weight = np.where(ok, size_[who], 0)
    share = (weight * inner[who]).sum(1) / np.maximum(weight.sum(1), 1e-9)
    inner[odd[share < .62]] = False
    print('sueltas', int((share < .62).sum()), flush=True)
# The frame right behind the wavy front shows through it: MODEL/through.u8.
strip = corners[kind == 'kalwall']  # its sheets are tall and narrow: points all over them
front = cKDTree(np.concatenate([(strip * np.array(w)[None, :, None]).sum(1) for i in range(13) for j in range(13 - i) for w in [(i / 12, j / 12, 1 - (i + j) / 12)]]))
frame = np.where(np.isin(kind, ['steel', 'node', 'beam']) & inner)[0]
far = front.query(centre[frame], distance_upper_bound=1.1, workers=4)[0]
through = np.zeros(len(F), bool)
through[frame[np.isfinite(far)]] = True
# and so does the north wall it stands before, as far as it faces it
wall = np.where((kind == 'stone') & inner & (abs(normal[:, 1]) > .95) & (centre[:, 1] > 57) & (centre[:, 1] < 61))[0]
far, who = front.query(centre[wall], distance_upper_bound=4.6, workers=4)
wall, who = wall[np.isfinite(far)], who[np.isfinite(far)]
ahead = front.data[who] - centre[wall]
through[wall[(ahead * normal[wall]).sum(1) > .8 * np.linalg.norm(ahead, axis=1)]] = True
through.astype(np.uint8).tofile(S + 'through.u8')
inner &= ~through
print('tras la fachada', int(through.sum()))
# The ground is of whoever treads on it: what one walks on outdoors, up to the wall, is out.
flat = np.where(inner & (abs(normal[:, 2]) > .97))[0]
far = cKDTree((at - [0, 0, .8]) * [1, 1, 10]).query(centre[flat] * [1, 1, 10], distance_upper_bound=1.2, workers=4)[0]
inner[flat[np.isfinite(far)]] = False
# And a wall is out or in all along its face: a scrap beside those who walk outdoors goes with the rest of it.
up = np.where((kind == 'stone') & (abs(normal[:, 2]) < .05))[0]
near = np.isfinite(cKDTree(at + [0, 0, 1.2]).query(centre[up], distance_upper_bound=3.2, workers=4)[0])
face = np.c_[centre[up], abs(normal[up]) * 60, abs((centre[up] * normal[up]).sum(1))[:, None] * 60]
tree = cKDTree(face)
spread = np.linalg.norm(np.cross(corners[up, 1] - corners[up, 0], corners[up, 2] - corners[up, 0]), axis=1)
for _ in range(4):
    odd = np.where(near & inner[up])[0]
    if not len(odd):
        break
    far, who = tree.query(face[odd], k=48, distance_upper_bound=1.8, workers=4)
    weight = np.where(np.isfinite(far), spread[np.minimum(who, len(up) - 1)], 0)
    out = (weight * ~inner[up][np.minimum(who, len(up) - 1)]).sum(1) > .5 * weight.sum(1)
    inner[up[odd[out]]] = False
    print('muro de fuera', int(out.sum()))
# The same for the scrap that those outdoors have right before their eyes and that carries on a wall of theirs.
rest = np.where(~np.isin(kind, ['film', 'glass', 'shaft', 'kalwall']))[0]
solid = BVHTree.FromPolygons([Vector(v) for v in corners[rest].reshape(-1, 3).tolist()], [(i, i + 1, i + 2) for i in range(0, len(rest) * 3, 3)])
odd = np.where(near & inner[up])[0]
eyes, who = at + [0, 0, .8], None
who = cKDTree(eyes).query(centre[up[odd]], k=24, distance_upper_bound=4.5, workers=4)[1]
beside = tree.query(face[odd], k=24, distance_upper_bound=1.2, workers=4)[1]
bare = 0
for t, ways, by in zip(up[odd], who, beside):
    by = up[by[by < len(up)]]
    if inner[by].all():
        continue
    for e in eyes[ways[ways < len(eyes)]][::3]:
        ray = Vector(centre[t] - e)
        hit = solid.ray_cast(Vector(e), ray)
        if hit[0] is not None and ray.length - hit[3] < .004:
            inner[t] = False
            bare += 1
            break
print('a la vista desde fuera', bare)
# And so is the narrow place on each side of the main apse, that no ball fits in: what those outdoors see there.
looked = sum(np.fromfile(S + f"vis/room_{names.index(r)}.u8", np.uint8).astype(int) for r in ('sur', 'norte'))
for x in (30.8, 39.):
    nook = (looked > 0) & (centre > [x, 65.3, .3]).all(1) & (centre < [x + 2.2, 67.7, 11]).all(1)
    print('junto al ábside', int((inner & nook).sum()))
    inner[nook] = False
inner.astype(np.uint8).tofile(S + 'inner.u8')
print('dentro', int(inner.sum()), 'de', int(build.sum()))
