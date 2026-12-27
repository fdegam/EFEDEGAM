"""The vaults of the church, as they are at Monsalud: blender -b -P vaults.py -- IN.blend OUT.blend

The model had one smooth barrel from end to end. Here it is replaced, on the
same piers and walls, by what the church has: eight ribs over the crossing,
pointed barrels over the arms, crossed ribs over the nave, the aisles and the
presbytery, and an apse whose ribs rise between the windows to a key.
Seen in the photographs of the Junta de Castilla-La Mancha.
"""
import bpy, math, sys
import numpy as np
from mathutils import Vector

V, F = [], []
DRESSED = []  # which faces are of ribs, arches and keys


def add(points, faces, dressed=False):
    i = len(V)
    V.extend(tuple(map(float, p)) for p in points)
    F.extend(tuple(i + k for k in f) for f in faces)
    DRESSED.extend([dressed] * (len(F) - len(DRESSED)))


def sheet(rows, toward=(0, 0, -1), dressed=False):
    """A surface through rows of points, that shows its face `toward`: from there it takes its light."""
    n = len(rows[0])
    P = np.array(rows, float)
    if (np.cross(P[:-1, 1:] - P[:-1, :-1], P[1:, :-1] - P[:-1, :-1]).sum((0, 1)) * toward).sum() < 0:
        rows = [r[::-1] for r in rows]
    add([p for r in rows for p in r], [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j) for i in range(len(rows) - 1) for j in range(n - 1)], dressed)


def pointed(u, half, low, high):
    """Height of a pointed arch at u from its middle."""
    rise = high - low
    R = max((half * half + rise * rise) / (2 * half), half)
    k = min(1, rise / math.sqrt(max(R * R - (R - half) ** 2, 1e-9)))
    return low + k * math.sqrt(max(R * R - (min(abs(u), half) + R - half) ** 2, 0))


def rib(line, wide=.30, deep=.34, sunk=.10):
    """A moulded rib hanging along a line: two chamfers and a roll."""
    line = [Vector(p) for p in line]
    shape = [(-.5, 0), (-.5, .45), (-.34, .62), (-.24, .64), (-.20, .86), (-.08, 1), (.08, 1), (.20, .86), (.24, .64), (.34, .62), (.5, .45), (.5, 0)]
    rows = []
    for i, p in enumerate(line):
        t = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
        flat = Vector((line[-1].x - line[0].x, line[-1].y - line[0].y, 0)).normalized()
        side = Vector((-flat.y, flat.x, 0))
        down = t.cross(side).normalized()
        if down.z > 0:
            down = -down
        rows.append([p + side * (a * wide) + down * (b * deep - sunk) for a, b in shape])
    sheet(rows, dressed=True)


def arch(axis, at, thick, a, b, low, high, ring=.55, n=40):
    """An arch of squared stone in a plane, with a smaller one beneath it."""
    mid, half = (a + b) / 2, (b - a) / 2
    put = (lambda u, w, z: (at + w, u, z)) if axis == 'x' else (lambda u, w, z: (u, at + w, z))
    U = [mid - half * math.cos(math.pi * i / n) for i in range(n + 1)]
    for t, out, lift in ((thick / 2, ring, 0), (thick * .29, .3, -.20)):
        rows = []
        for u in U:
            z = pointed(u - mid, half, low, high) + lift
            q = (u - mid) * (1 + (.0 if lift == 0 else -.055)) + mid
            zo = z + out
            rows.append([put(q, -t, zo), put(q, -t, z + .06), put(q, -t + .06, z), put(q, t - .06, z), put(q, t, z + .06), put(q, t, zo)])
        sheet(rows, dressed=True)


def wall(axis, at, thick, a, b, bottom, top, opening=None, n=48):
    """A wall in a plane up to top(u), with a pointed opening (from, to, spring, apex)."""
    put = (lambda u, w, z: (at + w, u, z)) if axis == 'x' else (lambda u, w, z: (u, at + w, z))
    top_ = top if callable(top) else (lambda u: top)
    U = list(np.linspace(a, b, n + 1))
    if opening:
        c, d, low, high = opening
        U = sorted(set([a, b] + list(np.linspace(a, c, 4)) + [(c + d) / 2 - (d - c) / 2 * math.cos(math.pi * i / n) for i in range(n + 1)] + list(np.linspace(d, b, 4))))

        def under(u):
            return bottom if u <= c + 1e-6 or u >= d - 1e-6 else max(bottom, pointed(u - (c + d) / 2, (d - c) / 2, low, high))
    else:
        under = lambda u: bottom
    for w in (-thick / 2, thick / 2):
        rows = []
        for u in U:
            lo, hi = under(u), max(top_(u), under(u) + .01)
            rows.append([put(u, w, lo + (hi - lo) * k / 6) for k in range(7)])
        sheet(rows, (w, 0, 0) if axis == 'x' else (0, w, 0))
    if opening:
        sheet([[put(u, -thick / 2, under(u)), put(u, thick / 2, under(u))] for u in U])


def key(x, y, z, r=.42):
    """The stone where the ribs meet."""
    rings = [(r * 1.0, .12), (r, -.30), (r * .86, -.40), (r * .62, -.42), (r * .50, -.34), (r * .28, -.40), (.01, -.42)]
    sheet([[(x + R * math.cos(2 * math.pi * k / 28), y + R * math.sin(2 * math.pi * k / 28), z + h) for k in range(29)] for R, h in rings], dressed=True)


def crossed(x0, x1, y0, y1, low, hx, hy, crown, ridges=False, wide=.30, n=14, m=22):
    """Ribs from corner to corner and four webs. hx, hy: how high the arches of its sides rise."""
    cx, cy, a, b = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    diagonal = lambda s: low + (crown - low) * math.sqrt(max(0, 1 - (1 - s) ** 2))
    for side in range(4):
        along, high, half = ((a, hx, b), (b, hy, a))[side % 2]
        sign = 1 if side < 2 else -1
        rows = []
        for i in range(n + 1):
            q = i / n
            zd, zr = diagonal(1 - q), crown + (high - crown) * (q ** 1.25)
            row = []
            for j in range(m + 1):
                w = -math.cos(math.pi * j / m)
                g = (pointed(w * along, along, low, high) - low) / (high - low)
                z = zd + (zr - zd) * g
                u, v = w * q * along, sign * q * half
                row.append((cx + u, cy + v, z) if side % 2 == 0 else (cx + v, cy + u, z))
            rows.append(row)
        sheet(rows)
        if ridges:
            rib([(cx, cy + sign * q * half, crown + (high - crown) * q ** 1.25) if side % 2 == 0 else (cx + sign * q * half, cy, crown + (high - crown) * q ** 1.25) for q in np.linspace(.03, 1, 12)], wide)
    for sx, sy in ((1, 1), (1, -1)):
        line = [(cx + sx * (2 * s - 1) * a, cy + sy * (2 * s - 1) * b, diagonal(1 - abs(2 * s - 1))) for s in (.5 - .5 * math.cos(math.pi * i / 44) for i in range(45))]
        rib(line, wide)
    key(cx, cy, crown, .5 if ridges else .36)


# The piers, measured: their middles, and half of what they are wide.
XL, XR, HALF = 30.85, 40.85, 1.05
ROWS = [38.75, 45.25, 51.65, 59.95]
L, R = 31.45, 40.2  # the faces of the walls of the nave
SPRING, AISLE = 9.15, 5.7

# Over the nave, two bays; over the presbytery, one.
for y0, y1 in ((ROWS[0], ROWS[1]), (ROWS[1], ROWS[2]), (ROWS[3], 67.2)):
    crossed(L, R, y0, y1, SPRING, 13.25, 11.9, 13.75)
    formeret = lambda y, y0=y0, y1=y1: pointed(y - (y0 + y1) / 2, (y1 - y0) / 2, SPRING, 11.9) + .05
    for x, out in ((L, -1), (R, 1)):
        if y0 < 58:
            wall('x', x + out * .55, 1.1, y0, y1, AISLE, formeret, (y0 + HALF - .1, y1 - HALF + .1, AISLE, 8.35))
        else:
            wall('x', x + out * .15, .3, y0, y1, SPRING - .1, formeret)
            sheet([[(x - out * .10, y, SPRING + .13), (x - out * .10, y, SPRING), (x + out * .02, y, SPRING - .14), (x + out * .5, y, SPRING - .14)] for y in np.linspace(y0, y1, 12)], (-out, 0, 0))
for y in ROWS + [67.2]:
    arch('y', y, 1.0, L + .35, R - .35, SPRING, 12.95)
    wall('y', y, .8, L - .1, R + .1, SPRING, lambda x: pointed(x - (L + R) / 2, (R - L) / 2, SPRING, 13.25) + .12, (L + .25, R - .25, SPRING, 13.1))
# Over the crossing, eight ribs and a pierced key.
crossed(L, R, ROWS[2], ROWS[3], SPRING, 13.25, 13.25, 13.75, ridges=True, wide=.34, n=18, m=26)
for x in (XL + .1, XR - .1):
    arch('x', x, 1.0, ROWS[2] + HALF - .15, ROWS[3] - HALF + .15, SPRING, 12.95)
# Over the arms, pointed barrels, from the end walls to the crossing.
S, N = 52.65, 59.85
for x0, x1 in ((22.0, XL + .5), (XR - .5, 50.1)):
    U = [(S + N) / 2 - (N - S) / 2 * math.cos(math.pi * i / 40) for i in range(41)]
    sheet([[(x, y, pointed(y - (S + N) / 2, (N - S) / 2, SPRING, 13.4)) for y in U] for x in np.linspace(x0, x1, 20)])
    x = XL + .1 if x0 < 30 else XR - .1
    # What closes the barrel over the arch.
    top = lambda y: pointed(y - (S + N) / 2, (N - S) / 2, SPRING, 13.4) + .03
    over = lambda y: max(top(y), pointed(y - (ROWS[2] + ROWS[3]) / 2, (ROWS[3] - ROWS[2]) / 2, SPRING, 13.25)) + .1
    wall('x', x, 1.1, ROWS[2], ROWS[3], SPRING, over, (ROWS[2] + HALF - .2, ROWS[3] - HALF + .2, SPRING, 13.2))
    # A moulding runs along the springing.
    for y, d in ((S, 1), (N, -1)):
        wall('y', y - d * .4, .8, x0, x1, 8.1 if d > 0 else 8.72, SPRING + .05)
        sheet([[(x_, y - d * .15, SPRING + .13), (x_, y + d * .12, SPRING + .13), (x_, y + d * .12, SPRING + .02), (x_, y + d * .03, SPRING - .12), (x_, y - d * .15, SPRING - .12)] for x_ in np.linspace(x0, x1, 14)], (0, d, 0))
# Over the aisles; and the arches that open them to the arms, and the chapels.
for x0, x1, a, b in ((25.0, L - 1.1, 25.35, 29.85), (R + 1.1, 47.1, 41.85, 46.8)):
    for y0, y1 in ((ROWS[0], ROWS[1]), (ROWS[1], ROWS[2])):
        crossed(x0, x1, y0, y1, AISLE, 8.25, 8.25, 8.65, wide=.24)
    arch('y', ROWS[1], .8, a, b, AISLE, 7.95, .7)
    wall('y', ROWS[2], .9, x0, x1, AISLE, SPRING + .1, (a, b, AISLE, 8.0))
# The chapels of the head keep their barrel and their quarter of a sphere.
for x0, x1, end, r in ((24.95, 29.45, 65.0, 0), (41.95, 46.55, 65.0, 0)):
    c, h = (x0 + x1) / 2, (x1 - x0) / 2
    U = [c - h * math.cos(math.pi * i / 30) for i in range(31)]
    sheet([[(x, y, pointed(x - c, h, 5.9, 8.65)) for x in U] for y in np.linspace(59.9, end, 9)])
    rows = []
    for i in range(13):
        s = math.sin(math.pi / 2 * i / 12)
        rows.append([(c - h * s * math.cos(math.pi * k / 24), end + h * s * math.sin(math.pi * k / 24), pointed(h * s, h, 5.9, 8.65)) for k in range(25)])
    sheet(rows)
    arch('y', end, .5, x0 + .25, x1 - .25, 5.9, 8.4, .4)
    wall('y', 60.1, .55, 24.6 if x0 < 30 else 41.2, 30.3 if x0 < 30 else 47.6, 5.9, SPRING + .1, (x0, x1, 5.9, 8.65))
# The apse: five webs that rise higher over the windows, four ribs and a key.
cx, cy, r, low, high = (L + R) / 2, 67.35, (R - L) / 2 + .12, 8.9, 13.3
for g in range(5):
    rows = []
    for i in range(15):
        s = math.sin(math.pi / 2 * i / 14)
        row = []
        for k in range(15):
            w = 2 * k / 14 - 1
            a = math.pi * (g + (w + 1) / 2) / 5
            z = pointed(r * s, r, low, high) + 1.55 * (1 - w * w) ** .8 * s ** 5
            row.append((cx - r * s * math.cos(a), cy + r * s * math.sin(a), z))
        rows.append(row)
    sheet(rows)
    if g:
        a = math.pi * g / 5
        rib([(cx - r * s * math.cos(a), cy + r * s * math.sin(a), pointed(r * s, r, low, high)) for s in (math.sin(math.pi / 2 * i / 26) for i in range(26, -1, -1))], .28)
key(cx, cy + .25, high, .4)

if __name__ == '__main__':
    source, target = sys.argv[-2:]
    bpy.ops.wm.open_mainfile(filepath=source)
    for o in [o for o in bpy.data.objects if o.name.startswith(('Arcos igleisa', 'Entramado de madera cubierta'))]:
        bpy.data.objects.remove(o)
    mesh = bpy.data.meshes.new('bovedas iglesia')
    mesh.from_pydata(V, [], F)
    mesh.attributes.new('dressed', 'BOOLEAN', 'FACE').data.foreach_set('value', DRESSED)
    made = bpy.data.objects.new('bovedas iglesia', mesh)
    bpy.context.scene.collection.objects.link(made)
    print('vaults', len(V), len(F))
    bpy.ops.wm.save_as_mainfile(filepath=target)
