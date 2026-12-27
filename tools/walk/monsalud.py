"""The stonework of Monsalud, drawn from its measures: shafts, capitals, ribs and webs.

As its chapter house is described (L. Torres Balbás) and photographed: monolithic
shafts on octagonal bases, capitals of leaves under a tall octagonal abacus where
every rib is born on its own, a roll for a profile, no boss where they cross and
webs of long ashlars. pieces.py gives `add`, `loose` and `lay`, and says where.
"""
import math
import numpy as np

unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


class Mason:
    def __init__(self, add, loose, hash_):
        self.add, self.loose, self.hash = add, loose, hash_

    # -------------------------------------------------------------- the column
    def rings(self, m, c, profile, chamfer=.012):
        """Octagons over one another, their corners a little worn: [(apothem, height)]."""
        V, k = [], 16 if chamfer else 8
        for a, z in profile:
            e = min(chamfer, a * .2) * 1.414
            s = a * math.tan(math.pi / 8)  # half a side
            for i in range(8):
                t = i * math.pi / 4
                n, d = np.array([math.cos(t), math.sin(t)]), np.array([-math.sin(t), math.cos(t)])
                for x in (-(s - e / 2), s - e / 2)[2 - k // 8:]:
                    V.append([*(np.array(c) + n * a + d * x), z])
        F = []
        for i in range(len(profile) - 1):
            for j in range(k):
                a, b = i * k + j, i * k + (j + 1) % k
                F += [(a, b, b + k), (a, b + k, a + k)]
        for i, s in ((0, -1), (len(profile) - 1, 1)):
            V.append([*c, profile[i][1]])
            F += [(len(V) - 1, i * k + j, i * k + (j + 1) % k)[::s] for j in range(k)]
        V, F = np.array(V, float), np.array(F)
        self.loose(m, V, F, V[F], 40)

    def lathe(self, m, c, profile, k, inside=None):
        """Turned on the axis of the column: [(radius, height)]."""
        V = np.array([[c[0] + r * math.cos(t), c[1] + r * math.sin(t), z] for r, z in profile for t in np.arange(k) / k * 2 * math.pi])
        F = np.array([t for i in range(len(profile) - 1) for j in range(k) for a, b in ((i * k + j, i * k + (j + 1) % k),) for t in ((a, b, b + k), (a, b + k, a + k))])
        L = V[F] if inside is None else np.stack([np.full((len(F), 3), 1.), V[F][..., 2] + 3, np.full((len(F), 3), inside)], -1)
        self.loose(m, V, F, L, 50)

    def leaf(self, c, t, bell, z0, high, wide, scale, nu, nv, hook):
        """A leaf that climbs the bell, opens in lobes and rolls over at its tip like a crook."""
        V = []
        stem = round(nv * .58)
        r0 = (.034 if hook else .020) * scale
        for j in range(nv + 1):
            if j <= stem:
                v = j / stem
                z, out = z0 + high * v, bell(z0 + high * v) + .006 * scale + .010 * scale * v
                look = np.array([1., 0.])  # which way its face looks: out, up
                w, deep = wide * (.80 + .30 * math.sin(math.pi * v ** .8) - .22 * v), 1 - .35 * v
            else:
                v = 1
                a = (j - stem) / (nv - stem) * math.radians(290 if hook else 190)
                r = r0 * (1 - .10 * a / math.pi)
                z, out = z0 + high + r * math.sin(a), bell(z0 + high) + .016 * scale + r0 - r * math.cos(a)
                look = np.array([math.cos(a), -math.sin(a)])
                w, deep = wide * .88 * (1 - (.42 if hook else .70) * (j - stem) / (nv - stem)), .35
            for i in range(nu + 1):
                u = i / nu * 2 - 1
                y = j / stem
                fold = math.cos(2 * math.pi * (3 * y - .75 * abs(u)))
                lobe = 1 + .13 * math.cos(2 * math.pi * 3 * y - 1.2) * max(0, abs(u) - .5) / .5 * (j <= stem)
                rib = scale * (.010 * math.exp(-(u / .2) ** 2) + .0075 * fold * abs(u) ** .7 * deep - .020 * abs(u) ** 5)
                p, h = out + look[0] * rib, z + look[1] * rib
                a_ = t + u * w * lobe / max(out, 1e-3)
                V.append([c[0] + p * math.cos(a_), c[1] + p * math.sin(a_), h])
        k = nu + 1
        F = np.array([t_ for j in range(nv) for i in range(nu) for t_ in ((j * k + i, j * k + i + 1, (j + 1) * k + i + 1), (j * k + i, (j + 1) * k + i + 1, (j + 1) * k + i))])
        V = np.array(V)
        self.loose('stone', V, F, V[F], 80)

    def column(self, c, ground, foot, spring, shaft, abacus, scale, towards=None):
        """Base, shaft, capital and abacus. `towards`: the room, if it stands against a wall."""
        s = scale
        big = s > .8
        k, few, worn = (20, 5, .012) if big else (12, 3, 0)
        neck, top = spring - .60 * s, spring - .235 * s
        a = abacus * .93
        self.rings('stone', c, [(a, ground), (a, foot + .20 * s), (a - .012, foot + .215 * s), (a - .035 * s, foot + .225 * s), (a - .035 * s, foot + .30 * s), (a - .055 * s, foot + .335 * s), (a - .085 * s, foot + .35 * s)], worn)
        r, z = shaft, foot + .35 * s
        self.lathe('stone', c, [(0, z), (r + .055 * s, z), *[(r + .055 * s + .028 * s * math.sin(t), z + .032 * s - .032 * s * math.cos(t)) for t in np.linspace(.3, 2.84, few)],
                                (r + .032 * s, z + .070 * s), (r + .022 * s, z + .085 * s), *[(r + .024 * s + .016 * s * math.sin(t), z + .104 * s - .018 * s * math.cos(t)) for t in np.linspace(.2, 2.9, few - 1)], (r, z + .128 * s)], k)
        z += .125 * s
        self.lathe('drum', c, [(r, z), *[(r * (1 - .05 * f), z + (neck - z) * f) for f in (.33, .66)], (r * .95, neck)], k, 12.)
        r *= .95
        self.lathe('stone', c, [(r - .01, neck - .002), *[(r + .020 * s * math.sin(t), neck + .018 * s - .018 * s * math.cos(t)) for t in np.linspace(0, math.pi, few)], (r - .01, neck + .037 * s)], k)
        low, wide = neck + .034 * s, a - .055 * s - .01
        bell = lambda y: r + (wide - r) * max(0, min(1, (y - low) / (top - low))) ** 2.1
        self.lathe('stone', c, [(bell(y), y) for y in np.linspace(low, top + .01, few)], k)
        self.rings('stone', c, [(a - .06 * s, top - .012 * s), (a - .045 * s, top), (a - .045 * s, top + .05 * s), (a - .040 * s, top + .058 * s), (a - .030 * s, top + .085 * s), (a - .004 * s, top + .112 * s), (a - .004 * s, top + .128 * s), (a + .020 * s, top + .150 * s), (abacus + .012 * s, top + .163 * s), (abacus + .012 * s, spring - .014 * s), (abacus, spring)], worn)
        res = (5, 13) if big else (3, 8)
        for tier in (0, 1):
            for i in range(8):
                t = (i + .5 * (tier == 1)) * math.pi / 4 + math.pi / 8 * 0
                if towards is not None and math.cos(t) * towards[0] + math.sin(t) * towards[1] < -.2:
                    continue
                tall = (top - low) * (.50 if tier == 0 else .80)
                self.leaf(c, t, bell, low + .002, tall, (.063 if tier == 0 else .070) * s * (r / .157 / s) ** .5, s, *res, tier == 1)

    # -------------------------------------------------------------- the vault
    @staticmethod
    def arch(p, q, high, pointed):
        """From p to the crown over the middle of p and q, as functions of 0..1: where, and which way is out."""
        p, q = np.array(p, float), np.array(q, float)
        d = q - p
        a = np.linalg.norm(d) / 2
        d = d / (2 * a)
        up = np.array([0, 0, 1.])
        if pointed and high > a:
            R = (a * a + high * high) / (2 * a)
            end = math.asin(high / R)
            at = lambda s: (p + d * R * (1 - math.cos(s * end)) + up * R * math.sin(s * end), unit(-d * math.cos(s * end) + up * math.sin(s * end)))
        else:
            at = lambda s: (p + d * a * (1 - math.cos(s * math.pi / 2)) + up * high * math.sin(s * math.pi / 2), unit(-d * high * math.cos(s * math.pi / 2) + up * a * math.sin(s * math.pi / 2)))
        return at, d, a

    def rib(self, at, d, seed, half=.075, roll=.052, drop=.135, wall=0, thin=0):
        """Half an arch in voussoirs: two shoulders and a roll that hangs from them."""
        side = np.cross(d, [0, 0, 1.])
        # across the rib and out of it (out is up into the web), in runs that bend softly
        b = drop - roll
        ring = [(math.sin(t) * roll, -b - math.cos(t) * roll) for t in np.linspace(-1.95, 1.95, 7 - thin)]
        right = [(half, .10), (half, -.030), (roll * .92, -.046)]
        left = [(-x, y) for x, y in right[::-1]]
        if wall:  # against a wall it reaches the wall
            if wall > 0:
                right[0], right[1] = (.20, -.0), (half, -.002)
            else:
                left[-1], left[-2] = (-.20, -.0), (-half, -.002)
        neck = roll * math.sin(1.95)
        runs = [[left[-1], left[-2]], [left[-2], left[-3]], [left[-3], (-neck, ring[0][1])], ring, [(neck, ring[-1][1]), right[-1]], [right[-1], right[-2]], [right[-2], right[-3]]]
        steps = np.linspace(0, 1, 60)
        pts = np.array([at(s)[0] for s in steps])
        run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
        k = max(5, round(run[-1] / .31))
        cuts = np.interp(np.linspace(0, run[-1], k + 1) + np.r_[0, [(self.hash(seed, i) - .5) * .07 for i in range(1, k)], 0], run, steps)
        for i in range(k):
            ident = int(self.hash(seed, i, 5) * 255)
            s = np.linspace(cuts[i], cuts[i + 1], 2)
            length = np.interp(cuts[i + 1], steps, run) - np.interp(cuts[i], steps, run)
            w0 = 0
            for r in runs:
                r = np.array(r)
                e = np.linalg.norm(np.diff(r, axis=0), axis=1)
                if len(r) == 2:
                    t = unit(r[1] - r[0])
                    N2 = np.tile([-t[1], t[0]], (2, 1)) * -1
                    if N2[0] @ (r.mean(0) - [0, .3]) < 0 and abs(N2[0][0]) < .3:
                        N2 = -N2
                else:
                    N2 = unit(r - [0, -b])
                V, N, L = [], [], []
                for a_, x in enumerate(s):
                    p, out = at(x)
                    for j, (u, w) in enumerate(r):
                        V.append(p + side * u + out * w)
                        N.append(side * N2[j][0] + out * N2[j][1])
                        L.append([length * a_, 1 + w0 + (e[:j].sum()), length])
                w0 += e.sum()
                n = len(r)
                F = [t for a_ in range(1) for j in range(n - 1) for t in ((a_ * n + j, a_ * n + j + 1, (a_ + 1) * n + j + 1), (a_ * n + j, (a_ + 1) * n + j + 1, (a_ + 1) * n + j))]
                V, N = np.array(V), np.array(N)
                self.add('stone', V, N, L, F, 3., ident)

    def web(self, A, D, seed, inside, course=.29, K=6, swell=.05):
        """The stones between an arch and a diagonal, from the springing up; every course lies from one to the other."""
        S = np.linspace(0, 1, 50)
        p = np.array([(A(s)[0] + D(s)[0]) / 2 for s in S])
        run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
        k = max(5, round(run[-1] / course))
        rows = np.interp(np.linspace(0, run[-1], k + 1) + np.r_[0, [(self.hash(seed, i, 2) - .5) * .06 for i in range(1, k)], 0], run, S)

        def at(s, t):
            a, d = A(s)[0], D(s)[0]
            l = np.linalg.norm(d - a)
            return a + (d - a) * t + np.array([0, 0, 1.]) * swell * 4 * t * (1 - t) * min(1, l / 1.2) * (.3 + .7 * s)

        def normal(s, t):
            h = .02
            s0, s1, t0, t1 = max(s - h, 0), min(s + h, 1), max(t - h, 0), min(t + h, 1)
            s1, s0 = (max(s1, .06), s0) if s < .05 else (s1, s0)
            n = np.cross(at(s1, t) - at(s0, t), at(max(s, .05), t1) - at(max(s, .05), t0))
            n = unit(n)
            return n if n @ (np.array(inside) - at(s, t)) > 0 else -n
        P = np.array([[at(s, j / K) for j in range(K + 1)] for s in rows])
        N = np.array([[normal(s, j / K) for j in range(K + 1)] for s in rows])
        for i in range(k):
            long_ = np.linalg.norm(P[i:i + 2, -1] - P[i:i + 2, 0], axis=1).mean()
            n = max(1, min(4, round(long_ / (.62 + .25 * self.hash(seed, i, 3)))))
            cut = [0] + [int(round(K * (j + .36 * (self.hash(seed, i, 10 + j) - .5) + .18 * (i % 2 - .5)) / n)) for j in range(1, n)] + [K]
            cut = sorted(set(min(K, max(0, x)) for x in cut))
            high = np.linalg.norm(P[i + 1, K // 2] - P[i, K // 2])
            for j0, j1 in zip(cut, cut[1:]):
                q = P[i:i + 2, j0:j1 + 1]
                wide = np.linalg.norm(np.diff(q, axis=1), axis=2).sum(1)
                L = []
                for r in range(2):
                    x = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q[r], axis=0), axis=1))]
                    # joints stay as wide as they are while a course narrows
                    L += [[wide.mean() * a / max(wide[r], 1e-6), high * r, wide.mean()] for a in x]
                w = j1 - j0 + 1
                F = [t for j in range(w - 1) for t in ((j, j + 1, w + j + 1), (j, w + j + 1, w + j))]
                self.add('stone', q.reshape(-1, 3), N[i:i + 2, j0:j1 + 1].reshape(-1, 3), L, F, high, int(self.hash(seed, i, j0, 9) * 255))


def chapter(add, loose, hash_, X, Y, wall, ground, foot, spring, crown):
    """The chapter house: a grid of columns, those of the edge against the wall. wall: x0, y0, x1, y1."""
    m = Mason(add, loose, hash_)
    X, Y = list(X), list(Y)
    X[0], X[-1], Y[0], Y[-1] = wall[0] + .16, wall[2] - .16, wall[1] + .16, wall[3] - .16
    edge = lambda i, j: (i in (0, len(X) - 1)) + (j in (0, len(Y) - 1))
    for i, x in enumerate(X):
        for j, y in enumerate(Y):
            if edge(i, j):
                d = unit(np.array([(i == 0) - (i == len(X) - 1), (j == 0) - (j == len(Y) - 1)], float))
                m.column((x, y), ground, foot, spring, .092, .275, .74, d)
            else:
                m.column((x, y), ground, foot, spring, .165, .355, 1.)
    born = lambda i, j: .20 if not edge(i, j) else .13
    node = lambda i, j: np.array([X[i], Y[j], spring])

    def half(a, b, high, pointed):
        """The arch from column a towards column b, that starts beside a's axis."""
        d, p = node(*b) - node(*a), node(*a)
        l = np.linalg.norm(d)
        d = d / l
        return m.arch(p + d * born(*a), p + d * (l - born(*a)), high, pointed)  # both halves meet right in the middle
    rise, top = crown - spring, crown - spring + .10
    n = 0
    for i in range(len(X)):
        for j in range(len(Y)):
            for di, dj in ((1, 0), (0, 1), (-1, 0), (0, -1)):
                b = (i + di, j + dj)
                if 0 <= b[0] < len(X) and 0 <= b[1] < len(Y):
                    at, d, _ = half((i, j), b, rise, True)
                    s = np.cross(d, [0, 0, 1.])
                    w = 0
                    if di and j in (0, len(Y) - 1):
                        w = np.sign(s[1]) * (-1 if j == 0 else 1)
                    if dj and i in (0, len(X) - 1):
                        w = np.sign(s[0]) * (-1 if i == 0 else 1)
                    n += 1
                    m.rib(at, d, n, wall=w)
            for di, dj in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
                b = (i + di, j + dj)
                if 0 <= b[0] < len(X) and 0 <= b[1] < len(Y):
                    # the two halves of a diagonal meet over the middle of the bay
                    D, d, _ = half((i, j), b, top, False)
                    n += 1
                    m.rib(D, d, n)
                    mid = (node(i, j) + node(*b)) / 2 + [0, 0, -.8]
                    for c in ((i + di, j), (i, j + dj)):
                        A = half((i, j), c, rise, True)[0]
                        n += 1
                        m.web(A, D, n, mid)


# ------------------------------------------------------------------ the cloister
CAVETTO = lambda w, h: [  # a late rib: fillet, hollow and a flat nose; half of it, from the web down
    ([(w, .05), (w, -.022)], False),
    ([(w * .94, -.030), (w * .50, -h * .42), (w * .36, -h)], True)]


def moulded(m, pts, outs, runs, seed, stone=.60):
    """A rib along any line: `pts` where it hangs from, `outs` up into the web, `runs` its profile on one side."""
    pts, outs = np.asarray(pts, float), np.asarray(outs, float)
    run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    whole = [(np.array(r), s) for r, s in runs]
    nose = whole[-1][0][-1]
    whole = whole + [(np.array([nose, [-nose[0], nose[1]]]), False)] + [(r[::-1] * [-1, 1], s) for r, s in whole[::-1]]
    k = max(1, round(run[-1] / stone))
    steps = max(1, math.ceil((len(pts) - 1) / k / 2))
    cut = np.linspace(0, run[-1], k + 1) + np.r_[0, [(m.hash(seed, i) - .5) * .08 for i in range(1, k)], 0]
    pick = lambda x, a: np.stack([np.interp(x, run, a[:, j]) for j in range(3)], -1)
    for i in range(k):
        s = np.linspace(cut[i], cut[i + 1], steps + 1)
        P, O = pick(s, pts), unit(pick(s, outs))
        T = unit(pick(np.minimum(s + .02, run[-1]), pts) - pick(np.maximum(s - .02, 0), pts))
        side, w0, ident = unit(np.cross(T, O)), 0, int(m.hash(seed, i, 5) * 255)
        for r, soft in whole:
            e = np.diff(r, axis=0)
            n2 = unit(np.c_[e[:, 1], -e[:, 0]]) * -1  # out of the stone
            if soft:
                n2 = unit(np.r_[n2[:1], n2[:-1] + n2[1:], n2[-1:]])
            else:
                n2 = np.r_[n2, n2[-1:]]
            if n2[0] @ (r.mean(0) - [0, -.02]) < 0:
                n2 = -n2
            long_ = np.r_[0, np.cumsum(np.linalg.norm(e, axis=1))]
            n, V, N, L = len(r), [], [], []
            for a in range(steps + 1):
                for j in range(n):
                    V.append(P[a] + side[a] * r[j, 0] + O[a] * r[j, 1])
                    N.append(side[a] * n2[j, 0] + O[a] * n2[j, 1])
                    L.append([s[a] - s[0], 1 + w0 + long_[j], s[-1] - s[0]])
            w0 += long_[-1]
            F = [t for a in range(steps) for j in range(n - 1) for t in ((a * n + j, a * n + j + 1, (a + 1) * n + j + 1), (a * n + j, (a + 1) * n + j + 1, (a + 1) * n + j))]
            m.add('stone', V, N, L, F, 3., ident)


def boss(m, c, r, low, high, petals=8, k=24):
    """The stone where the ribs meet, with a flower on its face."""
    V = []
    prof = [(0, .012), (.30, .020), (.42, -.002), (.80, .018), (.90, -.002), (1., .010), (1., .045), (.86, .075)]
    if k < 12:  # the small ones: the flower and its rim
        prof = [(0, .020), (.42, -.002), (.90, .016), (1., .045)]
    for f, z in prof:
        for t in np.arange(k) / k * 2 * math.pi:
            carve = .016 * math.cos(petals * t) * (.35 < f < .85)
            V.append([c[0] + r * f * math.cos(t), c[1] + r * f * math.sin(t), low - .03 + z + carve])
    V += [[c[0] + r * .86 * math.cos(t), c[1] + r * .86 * math.sin(t), high] for t in np.arange(k) / k * 2 * math.pi]
    F = [t for i in range(len(prof)) for j in range(k) for a, b in ((i * k + j, i * k + (j + 1) % k),) for t in ((a, b, b + k), (a, b + k, a + k))]
    V, F = np.array(V), np.array(F)
    m.loose('stone', V, F, V[F], 42)


def course(m, path, profile, closed=False, stone=.9, seed=0):
    """A moulding along a line of the plan (what it stands out from on its right), with its corners mitred."""
    p = np.asarray(path, float)
    n = len(p)
    seg = [(i, (i + 1) % n) for i in range(n if closed else n - 1)]
    d = np.array([unit(p[b] - p[a]) for a, b in seg])
    o = np.c_[-d[:, 1], d[:, 0]]
    at = []
    for i in range(n):
        a, b = (i - 1) % len(seg) if closed or i else 0, min(i, len(seg) - 1)
        at.append((o[a] + o[b]) / (1 + o[a] @ o[b]))
    q = np.array(profile, float)
    if not closed:
        for i, s in ((0, -1), (n - 1, 1)):
            V = np.array([[*(p[i] + at[i] * x), z] for x, z in q])
            m.add('stone', V, np.tile([*(d[min(i, len(seg) - 1)] * s), 0], (len(q), 1)), np.zeros((len(q), 3)), [(0, j, j + 1) for j in range(1, len(q) - 1)])
    for s, (a, b) in enumerate(seg):
        long_ = np.linalg.norm(p[b] - p[a])
        k = max(1, round(long_ / stone))
        for i in range(k):
            ends = []
            for f in (i / k, (i + 1) / k):
                base = p[a] * (1 - f) + p[b] * f
                out = at[a] if f == 0 else at[b] if f == 1 else o[s]
                ends += [[*(base + out * x), z] for x, z in q]
            V, w = np.array(ends), len(q)
            F = np.array([t for j in range(w - 1) for t in ((j, w + j, w + j + 1), (j, w + j + 1, j + 1))])
            y = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
            L = np.c_[np.r_[np.zeros(w), np.full(w, long_ / k)], 1 + np.r_[y, y], np.full(2 * w, long_ / k)]
            # each run of the profile keeps its own light
            for j in range(w - 1):
                e = q[j + 1] - q[j]
                nn = np.array([*(o[s] * e[1]), -e[0]])
                nn = nn if nn[:2] @ o[s] > 1e-9 or (abs(nn[:2] @ o[s]) <= 1e-9 and (nn[2] > 0) == (j > w / 2)) else -nn
                c = [j, w + j, w + j + 1, j + 1]
                m.add('stone', V[c], np.tile(unit(nn), (4, 1)), L[c], [(0, 1, 2), (0, 2, 3)], 3., int(m.hash(seed, s, i) * 255))


def panel(m, o, X, Y, n, wide, high, border=.10, rise=.022, bevel=.02):
    """A sunken panel: a frame that stands out from the face."""
    o, X, Y, n = (np.asarray(v, float) for v in (o, X, Y, n))
    P = lambda i, h: np.array([o + X * x + Y * y + n * h for x, y in ((i, i), (wide - i, i), (wide - i, high - i), (i, high - i))])
    a, b, c, z = P(0, rise), P(border, rise), P(border + bevel, .001), P(0, -.01)
    for j in range(4):
        k = (j + 1) % 4
        side = unit(np.cross(a[k] - a[j], n))
        for quad, nn in (((a[j], a[k], b[k], b[j]), n), ((b[j], b[k], c[k], c[j]), unit(n * bevel - side * rise)), ((z[j], z[k], a[k], a[j]), side)):
            q = np.array(quad)
            l = np.linalg.norm(q[1] - q[0])
            L = np.c_[(q - q[0]) @ unit(q[1] - q[0]), 1 + np.array([0, 0, .1, .1]), np.full(4, l)]
            m.add('stone', q, np.tile(nn, (4, 1)), L, [(0, 1, 2), (0, 2, 3)], 3., int(m.hash(o[0] + o[1], j, o[2]) * 255))


class Stars:
    """Star vaults over a walk: every rib is born from a corner with the same curve, and the web lies on them."""
    def __init__(self, m, z0, rise, R):
        self.m, self.z0, self.rise, self.R, self.n = m, z0, rise, R, 0

    def high(self, r):
        return self.z0 + self.rise * math.sqrt(max(0, 1 - (1 - min(r, self.R) / self.R) ** 2))

    def ray(self, p, q):
        """From the corner p to the point q of the plan: where, and which way is out, for 0..1."""
        p, q = np.array(p, float), np.array(q, float)
        l = np.linalg.norm(q - p)
        d, end = (q - p) / l, math.acos(max(-1, 1 - min(l, self.R) / self.R))

        def at(s):
            a = s * end
            r = self.R * (1 - math.cos(a)) if l <= self.R else self.R * (1 - math.cos(a)) * l / self.R
            out = unit(np.array([*(-d * self.rise * math.cos(a)), self.R * math.sin(a)]))
            return np.array([*(p + d * r), self.z0 + self.rise * math.sin(a)]), out
        return at

    def rib(self, at, w, h, a=0., b=1., n=13, stone=.60):
        self.n += 1
        s = np.linspace(a, b, n)
        moulded(self.m, [at(x)[0] for x in s], [at(x)[1] for x in s], CAVETTO(w, h), self.n, stone)

    def on(self, x, y, box_):
        c = min(math.hypot(x - a, y - b) for a in box_[::2] for b in box_[1::2])
        return np.array([x, y, self.high(c)])

    def bay(self, x0, y0, x1, y1, petals=False, wall=()):
        """wall: the sides (W E S N) that are against one, with their rib."""
        box_, cx, cy = (x0, y0, x1, y1), (x0 + x1) / 2, (y0 + y1) / 2
        w, l = x1 - x0, y1 - y0
        keys = [(cx, cy - l / 4), (cx, cy + l / 4), (cx - w / 4, cy), (cx + w / 4, cy)]
        for sx, sy in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
            ky = keys[0] if sy == y0 else keys[1]
            kx = keys[2] if sx == x0 else keys[3]
            ends = [(cx, sy), ky, (cx, cy), kx, (sx, cy)]
            rays = [self.ray((sx, sy), e) for e in ends]
            for r in rays[1:4]:
                self.rib(r, .078, .150)
            if ('S' if sy == y0 else 'N') in wall:
                self.rib(rays[0], .07, .085)
            if ('W' if sx == x0 else 'E') in wall:
                self.rib(rays[4], .07, .085)
            for a, b in zip(rays, rays[1:]):
                self.n += 1
                self.m.web(a, b, self.n, (cx, cy, self.z0), course=.40, K=2, swell=.035)
        up = np.array([0, 0, 1.])
        long_y = l > w * .5
        for a, b in (((cx, y0), keys[0]), (keys[0], (cx, cy)), ((cx, cy), keys[1]), (keys[1], (cx, y1)), (keys[2], (cx, cy)), ((cx, cy), keys[3])):
            p = [self.on(*(np.array(a) * (1 - s) + np.array(b) * s), box_) for s in np.linspace(0, 1, 5)]
            self.n += 1
            moulded(self.m, p, [up] * 5, CAVETTO(.072, .135), self.n, .5)
        if petals:
            for ky in keys[:2]:
                for kx in keys[2:]:
                    a, b, c = np.array(kx), np.array(ky), np.array([kx[0], ky[1]])
                    far = c + (c - np.array([cx, cy])) * .12
                    t = np.linspace(0, 1, 13)[:, None]
                    q = a * (1 - t) ** 2 + 2 * t * (1 - t) * (2 * far - (a + b) / 2) + b * t ** 2
                    self.n += 1
                    moulded(self.m, [self.on(*x, box_) for x in q], [up] * 13, CAVETTO(.066, .125), self.n, .5)
        top = self.on(cx, cy, box_)
        boss(self.m, (cx, cy), .20, top[2] - .175, top[2] - .02, 8, 16)
        for k in keys:
            boss(self.m, k, .135, self.on(*k, box_)[2] - .165, self.on(*k, box_)[2] - .02, 4, 8)

    def corbel(self, c, k=10):
        z = self.z0
        f = [(.0, z - .50), (.05, z - .46), (.125, z - .30), (.145, z - .23), (.18, z - .20), (.165, z - .16), (.225, z - .075), (.245, z - .07), (.245, z)]
        self.m.lathe('stone', c, f, k)


# ------------------------------------------------------------------ the gatehouse and the front of the church
def arc_course(m, c, r, profile, a0, a1, frame, seed, k=24, stone=.34):
    """A moulding round an arch. profile: (away from the centre, out of the wall); frame: along, up, out."""
    X, Y, Z = (np.asarray(v, float) for v in frame)
    c, q = np.asarray(c, float), np.array(profile, float)
    e = np.diff(q, axis=0)
    run = np.r_[0, np.cumsum(np.linalg.norm(e, axis=1))]
    n2 = unit(np.c_[-e[:, 1], e[:, 0]])
    n2 *= np.sign((n2 * (q[:-1] + q[1:] - 2 * np.array([q[:, 0].mean(), -.05]))).sum(1))[:, None] + 1e-9
    parts = max(1, round(abs(a1 - a0) * r / stone))
    each = max(1, round(k / parts))
    for s in range(parts):
        t = np.linspace(a0 + (a1 - a0) * s / parts, a0 + (a1 - a0) * (s + 1) / parts, each + 1)
        ident, long_ = int(m.hash(seed, s, 4) * 255), abs(t[-1] - t[0]) * r
        for j in range(len(q) - 1):
            V, N, L = [], [], []
            for i, a in enumerate(t):
                d = X * math.cos(a) + Y * math.sin(a)
                for h in (j, j + 1):
                    V.append(c + d * (r + q[h, 0]) + Z * q[h, 1])
                    N.append(d * n2[j, 0] + Z * n2[j, 1])
                    L.append([long_ * i / each, 1 + run[h], long_])
            m.add('stone', V, N, L, [x for i in range(each) for x in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))], 3., ident)


def strip(m, line, section, frame, seed, stone=.7):
    """A band that runs over a wall along any line drawn on it. section: (across, out)."""
    O, X, Y, Z = (np.asarray(v, float) for v in frame)
    p = np.asarray(line, float)
    d = np.gradient(p, axis=0)
    d = unit(d)
    o = np.c_[-d[:, 1], d[:, 0]]
    run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    q = np.array(section, float)
    V = np.array([[O + X * (a[0] + b[0] * x) + Y * (a[1] + b[1] * x) + Z * z for x, z in q] for a, b in zip(p, o)])
    for j in range(len(q) - 1):
        e = q[j + 1] - q[j]
        n = unit(np.array([-e[1], e[0]]))
        n = n if n[1] > 1e-6 or (abs(n[1]) <= 1e-6 and n[0] * (q[j, 0] - q[:, 0].mean()) > 0) else -n
        N = np.array([X * b[0] * n[0] + Y * b[1] * n[0] + Z * n[1] for b in o])
        W = np.concatenate([V[:, j], V[:, j + 1]])
        k = len(p)
        m.add('stone', W, np.r_[N, N], np.c_[np.r_[run, run] % 99, np.full(2 * k, 1.), np.zeros(2 * k)], [x for i in range(k - 1) for x in ((i, i + 1, k + i + 1), (i, k + i + 1, k + i))], 0., int(m.hash(seed, 7) * 255))


def ball(m, c, r, k=16):
    a = np.linspace(-math.pi / 2, math.pi / 2, k // 2 + 1)
    m.lathe('stone', c[:2], [(r * math.cos(t), c[2] + r * math.sin(t)) for t in a], k)


def block(m, lo, hi, seed, skip=()):
    """A plain stone; skip: the faces nobody sees, as 'x-' or 'z+'."""
    lo, hi = np.array(lo, float), np.array(hi, float)
    for a in range(3):
        for s, w in ((-1, '-'), (1, '+')):
            if 'xyz'[a] + w in skip:
                continue
            b, c = [x for x in range(3) if x != a]
            P = np.zeros((4, 3))
            P[:, a] = lo[a] if s < 0 else hi[a]
            P[:, b], P[:, c] = np.array([lo[b], hi[b], hi[b], lo[b]]), np.array([lo[c], lo[c], hi[c], hi[c]])
            n = np.eye(3)[a] * s
            m.add('stone', P, np.tile(n, (4, 1)), np.c_[P[:, b] - lo[b], 1 + P[:, c] - lo[c], np.full(4, hi[b] - lo[b])], [(0, 1, 2), (0, 2, 3)], 3., int(m.hash(seed, 3) * 255))


# A relief is carved from a solid: what the chisel would find from the front.
def soft(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def ellipsoid(p, c, r):
    q = (p - c) / r
    k = np.linalg.norm(q, axis=-1)
    return k * (k - 1) / np.maximum(np.linalg.norm(q / r, axis=-1), 1e-6)


def limb(p, a, b, r0, r1):
    a, b = np.array(a, float), np.array(b, float)
    h = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - a - h[..., None] * (b - a), axis=-1) - (r0 + (r1 - r0) * h)


def hoop(p, c, R, r, tilt=0.):
    q = p - c
    y, z = q[..., 1] * math.cos(tilt) - q[..., 2] * math.sin(tilt), q[..., 1] * math.sin(tilt) + q[..., 2] * math.cos(tilt)
    return np.hypot(np.hypot(q[..., 0], z) - R, y) - r


def monk(p, beard, side):
    """Half a figure in a cowl, a staff in the arm: u across, v up, w out; a metre is as tall as it is."""
    q = p * [side, 1, 1]
    fold = .011 * np.sin(q[..., 0] * 46 + 5 * q[..., 1] + 2 * np.sin(q[..., 1] * 7)) * np.clip((.62 - q[..., 1]) * 3, 0, 1)
    body = ellipsoid(q, [0, .20, .0], [.235, .52, .17]) - fold
    body = soft(body, ellipsoid(q, [0, .56, .02], [.21, .13, .13]), .06)
    body = soft(body, hoop(q, [0, .665, .045], .085, .038, .35), .03)  # the hood, fallen on the shoulders
    face = ellipsoid(q, [.0, .80, .075], [.074, .098, .088])
    face = soft(face, ellipsoid(q, [0, .792, .162], [.016, .030, .024]), .012)  # nose
    face = np.maximum(face, -ellipsoid(q, [.032, .818, .158], [.021, .015, .026]))
    face = np.maximum(face, -ellipsoid(q, [-.032, .818, .158], [.021, .015, .026]))
    face = soft(face, ellipsoid(q, [0, .755, .140], [.026, .010, .022]), .008)  # mouth
    face = soft(face, hoop(q, [0, .850, .070], .066, .015, .15), .012)  # what is left of the hair
    if beard:
        b = ellipsoid(q, [0, .69, .125], [.062, .125, .055]) - .006 * np.sin(q[..., 0] * 170 + 12 * q[..., 1])
        face = soft(face, b, .02)
    arms = np.minimum(limb(q, [.19, .52, .03], [.235, .27, .08], .070, .078), limb(q, [-.19, .52, .03], [-.225, .27, .08], .070, .078))
    crease = .006 * np.sin(q[..., 1] * 90 + q[..., 0] * 60)
    arms = soft(arms, limb(q, [.225, .26, .09], [.035, .33, .19], .080, .055) - crease, .02)
    arms = soft(arms, limb(q, [-.215, .26, .09], [-.05, .30, .185], .080, .055) - crease, .02)
    hands = np.minimum(limb(q, [.03, .335, .20], [-.03, .40, .20], .030, .020), limb(q, [-.045, .305, .20], [.0, .385, .215], .030, .018))
    d = soft(soft(body, arms, .02), hands, .008)
    d = np.minimum(d, face)
    x = -.245 if beard else -.20
    staff = limb(q, [x, -.2, .13], [x - (.02 if beard else -.06), .86, .11], .016, .016)
    top = np.array([x - (.02 if beard else -.06), .93, .11])
    crook = hoop(np.stack([q[..., 0], q[..., 2], q[..., 1]], -1), [top[0], top[2], top[1]], .055, .017)
    crook = np.minimum(crook, ellipsoid(q, [top[0] + .012, top[1] - .008, top[2]], [.030, .030, .028]))
    return np.minimum(d, np.minimum(staff, crook))


def arms_of(p, _, side):
    """A coat of arms: a shield with its border, rolled leather round it and a crown above."""
    u, v, w = p[..., 0], p[..., 1], p[..., 2]
    half = np.where(v > .30, .30, .30 * np.sqrt(np.clip(1 - ((.30 - v) / .34) ** 2, 0, 1)))
    edge = np.maximum(np.abs(u) - half, np.maximum(v - .72, -.04 - v))
    bulge = .10 * np.cos(np.clip(u / .36, -1, 1) * 1.2)
    shield = np.maximum(edge, w - .03 - bulge + .02 * (edge > -.045) * 0)
    border = np.maximum(np.abs(edge + .022) - .018, w - .055 - bulge)
    d = np.minimum(shield, border)
    cross = np.maximum(np.minimum(np.abs(u) - .030, np.abs(v - .40) - .030), np.maximum(edge + .06, w - .050 - bulge))
    d = np.minimum(d, cross)
    for x, y in ((-.14, .55), (.14, .55), (-.13, .24), (.13, .24)):
        d = np.minimum(d, ellipsoid(p, [x, y, .10], [.05, .06, .045]))
    for s in (-1, 1):
        for y, r in ((.70, .085), (.36, .075), (.06, .080)):
            c = np.array([s * (.36 if y > .2 else .25), y, .02])
            rr = np.linalg.norm(p - c, axis=-1)
            d = np.minimum(d, np.maximum(np.abs(np.hypot(u - c[0], v - y) - r * .62) - .028, np.abs(w - .02) - .06))
    crown = np.maximum(np.maximum(np.abs(u) - .25, np.abs(v - .80) - .045), w - .11 - .05 * np.cos(np.clip(u / .3, -1, 1) * 1.4))
    d = np.minimum(d, crown)
    for x in (-.22, -.11, 0, .11, .22):
        d = np.minimum(d, ellipsoid(p, [x, .89 + .03 * (x == 0), .09], [.036, .055, .045]))
    return d


def relief(m, what, frame, box_, size, res, deep=.30, floor=.0, *args):
    """The solid `what`, seen from the front, as a skin over a wall. box_: u0, v0, u1, v1 in its own measure."""
    O, X, Y, Z = (np.asarray(v, float) for v in frame)
    u0, v0, u1, v1 = box_
    nu, nv = round((u1 - u0) / res), round((v1 - v0) / res)
    U, W = np.meshgrid(np.linspace(u0, u1, nu + 1), np.linspace(v0, v1, nv + 1))
    z = np.full(U.shape, deep)
    for _ in range(46):
        z = z - what(np.stack([U, W, z], -1), *args) * .75
        z = np.maximum(z, floor)
    z[z < floor + .004] = floor - .02
    P = O + (U[..., None] * X + W[..., None] * Y + z[..., None] * Z) * size
    i = np.arange((nu + 1) * (nv + 1)).reshape(nv + 1, nu + 1)
    a, b, c, d = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, 1:].ravel(), i[1:, :-1].ravel()
    F = np.r_[np.c_[a, b, c], np.c_[a, c, d]]
    F = F[(z.ravel()[F] > floor - .01).any(1)]
    V = P.reshape(-1, 3)
    m.loose('stone', V, F, V[F], 70)


def spiral(c, r, turns, start, way, k=26):
    t = np.linspace(0, 1, k)
    a = start + way * t * turns * 2 * math.pi
    q = r * (1 - .86 * t)
    return np.c_[c[0] + q * np.cos(a), c[1] + q * np.sin(a)]


def scroll(m, frame, s, seed):
    """The long volutes at the sides of the niche, rolled up at both ends. s: which side."""
    up, low, r = np.array([.98, 4.98]), np.array([1.92, 3.78]), .155
    a = spiral(up, r, 1.45, math.radians(-8), 1)[::-1]
    b = spiral(low, r, 1.45, math.radians(195), 1)
    t = np.linspace(0, 1, 16)[1:-1, None]
    p0, p3 = a[-1], b[0]
    p1, p2 = p0 + [-.03, -.42], p3 + [-.42, .10] + np.array([.05, .16])
    mid = p0 * (1 - t) ** 3 + 3 * p1 * t * (1 - t) ** 2 + 3 * p2 * t ** 2 * (1 - t) + p3 * t ** 3
    line = np.r_[a, mid, b]
    line = np.c_[line[:, 0] * s, line[:, 1]]
    strip(m, line, [(-.040, .0), (-.040, .085), (-.024, .10), (-.010, .078), (.010, .078), (.024, .10), (.040, .085), (.040, .0)], frame, seed)


def shell(m, frame, c, half, deep, low, seed):
    """A niche with a scallop for a vault. c: where it springs, on the wall."""
    O, X, Y, Z = (np.asarray(v, float) for v in frame)
    c = np.array(c, float)
    n = 24
    t = np.linspace(0, math.pi, n + 1)
    # the round wall, in stones
    rows = np.linspace(low, c[1], 4)
    for i in range(3):
        for j0 in range(0, n, 8):
            w = t[j0:j0 + 9]
            V = [O + X * (c[0] - half * math.cos(a)) + Y * y - Z * deep * math.sin(a) for y in rows[i:i + 2] for a in w]
            N = [X * math.cos(a) + Z * math.sin(a) for _ in (0, 1) for a in w]
            l = half * 1.05 * (w - w[0])
            L = [[x, 1 + (rows[i + 1] - rows[i]) * k * 0 + k * .0, l[-1]] for k in (0, 1) for x in l]
            L = [[x, (rows[i + 1] - rows[i]) * k, l[-1]] for k in (0, 1) for x in l]
            m.add('stone', V, N, L, [x for q in range(8) for x in ((q, q + 1, 10 + q), (q, 10 + q, 9 + q))], rows[1] - rows[0], int(m.hash(seed, i, j0) * 255))
    seat = [O + X * (c[0] - half * math.cos(a)) + Y * (low + .002) - Z * deep * math.sin(a) for a in t]
    m.add('stone', seat, np.tile(Y, (len(t), 1)), np.zeros((len(t), 3)), [(0, i, i + 1) for i in range(1, n)])
    V, k = [], 10
    fine = np.linspace(0, math.pi, 67)
    for j in range(k + 1):  # from the hinge at the bottom to the rim
        f = j / k
        for a in fine:
            wave = .020 * f * abs(math.cos(a * 11)) ** .7
            r = f
            x, y = -math.cos(a) * r * half, math.sin(a) * r * half
            V.append(O + X * (c[0] + x) + Y * (c[1] + y) - Z * (deep * math.sqrt(max(0, 1 - r * r)) - wave))
    w = len(fine)
    F = np.array([x for j in range(k) for i in range(w - 1) for x in ((j * w + i, j * w + i + 1, (j + 1) * w + i + 1), (j * w + i, (j + 1) * w + i + 1, (j + 1) * w + i))])
    V = np.array(V)
    m.loose('stone', V, F, V[F], 75)


def gatehouse(m, lay, Polygon, wall=30.98, mid=-15.185):
    """What its front has in Monsalud and the model did not: niche, volutes, saints, arms, columns."""
    F = (np.array([wall, mid, 0.]), np.array([0, 1., 0]), np.array([0, 0, 1.]), np.array([1., 0, 0]))
    at = lambda u, z, o=0.: F[0] + F[1] * u + F[2] * z + F[3] * o
    B = lambda u0, z0, u1, z1, o, seed, o0=-.01: block(m, [wall + o0, mid + u0, z0], [wall + o, mid + u1, z1], seed, ('x-',))
    # the niche between two pilasters, under its own pediment
    shell(m, F, (0, 4.62), .36, .34, 3.72, 5)
    B(-.80, 3.44, .80, 3.60, .10, 1)
    B(-.86, 3.60, .86, 3.70, .17, 2)
    for s in (-1, 1):
        lo, hi = sorted((s * .47, s * .70))
        B(lo - .03, 3.70, hi + .03, 3.80, .13, 3 + s)
        B(lo, 3.80, hi, 4.92, .09, 5 + s)
        panel(m, at(lo + .0, 3.86, .09), F[1], F[2], F[3], hi - lo, 1.0, .045, .015, .012)
        B(lo - .025, 4.92, hi + .025, 4.97, .115, 8 + s)
        B(lo - .045, 4.97, hi + .045, 5.02, .135, 11 + s)
    arc_course(m, at(0, 4.62), .36, [(0, 0), (0, .035), (.045, .035), (.055, .015), (.085, .015), (.085, 0)], 0, math.pi, F[1:], 21, 28, .3)
    B(-.75, 5.02, .75, 5.17, .10, 14)
    B(-.80, 5.17, .80, 5.20, .13, 15)
    B(-.86, 5.20, .86, 5.255, .18, 16)
    for s in (-1, 1):  # its slopes
        a, b = np.array([s * .88, 5.255]), np.array([0, 5.60])
        d = unit(b - a)
        o = np.array([-d[1], d[0]]) * (1 if s > 0 else -1) * -1
        o = o if o[1] > 0 else -o
        for h0, h1, out in ((-.0, .045, .12), (.045, .10, .18)):
            q = [a + o * h0, b + [0, h0 / abs(d[0])], b + [0, h1 / abs(d[0])], a + o * h1]
            V = np.array([at(*p, out) for p in q])
            W = np.array([at(*p, -.01) for p in q])
            m.add('stone', V, np.tile(F[3], (4, 1)), np.zeros((4, 3)), [(0, 1, 2), (0, 2, 3)])
            for i, j, n in ((0, 1, -o), (2, 3, o), (3, 0, -d)):
                m.add('stone', [V[i], V[j], W[j], W[i]], np.tile(F[1] * n[0] + F[2] * n[1], (4, 1)), np.zeros((4, 3)), [(0, 1, 2), (0, 2, 3)])
    m.add('stone', [at(-.84, 5.25, .03), at(.84, 5.25, .03), at(0, 5.60, .03)], np.tile(F[3], (3, 1)), np.zeros((3, 3)), [(0, 1, 2)])
    for u, z in ((0, 5.83), (-.66, 5.59), (.66, 5.59)):
        ball(m, at(u, z, .09), .098)
        m.lathe('stone', at(u, 0, .09)[:2], [(0, z - .17), (.075, z - .17), (.075, z - .145), (.045, z - .115), (.04, z - .08)], 10)
    for s in (-1, 1):
        scroll(m, F, s, 30 + s)
    # Saint Benedict and Saint Bernard, each in his frame
    for s, beard in ((-1, True), (1, False)):
        c = s * 3.10
        for u0, z0, u1, z1 in ((-.74, 3.62, -.50, 4.92), (.50, 3.62, .74, 4.92), (-.50, 4.72, .50, 4.92)):
            B(c + u0, z0, c + u1, z1, .075, 40 + s + u0)
        B(c - .52, 4.68, c + .52, 4.72, .045, 43)
        B(c - .80, 3.50, c + .80, 3.62, .15, 44 + s)
        B(c - .72, 3.33, c + .72, 3.50, .09, 46 + s)
        relief(m, monk, (at(c, 3.62), *F[1:]), (-.42, .0, .42, 1.04), 1.0, .0115, .34, .012, beard, -s)
        for u in (-.62, 0, .62):
            ball(m, at(c + u, 5.045, .06), .078, 14)
            m.lathe('stone', at(c + u, 0, .06)[:2], [(0, 4.92), (.062, 4.92), (.062, 4.94), (.035, 4.965), (.03, 4.985)], 8)
    # two small figures and a globe near the top
    B(-.62, 6.02, .42, 6.10, .11, 60)
    relief(m, monk, (at(-.42, 6.10), *F[1:]), (-.40, .0, .40, 1.04), .50, .024, .34, .012, True, 1)
    relief(m, monk, (at(.02, 6.10), *F[1:]), (-.40, .0, .40, 1.04), .56, .024, .34, .012, True, -1)
    ball(m, at(.42, 6.27, .07), .115)
    # the arms, over the cornice, and the console the arch ends in
    relief(m, arms_of, (at(0, 2.50, .36), *F[1:]), (-.48, -.10, .48, 1.0), 1.02, .0155, .30, -.02, 0, 1)
    B(-.36, 2.44, .36, 3.30, .37, 63)
    for z0, z1, o, h in ((1.78, 1.90, .16, .15), (1.90, 2.30, .13, .13), (2.30, 2.40, .22, .16), (2.40, 2.46, .27, .20)):
        B(-h, z0, h, z1, o + .06, 64 + z0)
    for s in (-1, 1):  # round bosses at the sides of the arch
        u, z = s * 1.62, 1.95
        for r0, z0 in ((.17, .0),):
            for (ra, oa), (rb, ob) in zip([(.17, 0), (.17, .05), (.145, .065), (.125, .045), (.10, .06), (.07, .095), (.03, .112)], [(.17, .05), (.145, .065), (.125, .045), (.10, .06), (.07, .095), (.03, .112), (0, .115)]):
                t = np.linspace(0, 2 * math.pi, 21)
                V = [at(u + r * math.cos(a), z + r * math.sin(a), o + .02) for r, o in ((ra, oa), (rb, ob)) for a in t]
                e = unit(np.array([ob - oa, ra - rb]))
                N = [F[1] * math.cos(a) * e[0] + F[2] * math.sin(a) * e[0] + F[3] * e[1] for _ in (0, 1) for a in t]
                m.add('stone', V, N, np.zeros((42, 3)), [x for i in range(20) for x in ((i, i + 1, 22 + i), (i, 22 + i, 21 + i))])
    for u in (-2.864, 2.856):  # the small niches between the columns keep their jambs
        shell(m, F, (u, -.926), .297, .24, -1.70, 88 + u)
        for s in (-1, 1):
            a, b = sorted((s * .297, s * .39))
            B(u + a, -1.72, u + b, -.90, .05, 90 + s + u)
        arc_course(m, at(u, -.926), .297, [(0, 0), (0, .05), (.09, .05), (.09, 0)], 0, math.pi, F[1:], 95 + u, 16, .3)
        B(u - .46, -1.80, u + .46, -1.70, .10, 97 + u)
    # four columns, in drums, with their bases and capitals
    for y in (-18.645, -17.445, -12.925, -11.725):
        c = (wall - .005, y)
        z0, z1, r = -3.89, 2.59, .375
        block(m, [wall - .1, y - .47, z0 - .02], [wall + .465, y + .47, z0 + .16], y, ('x-',))
        block(m, [wall - .1, y - .43, z0 - 1.7], [wall + .425, y + .43, z0 - .02], y + 2, ('x-', 'z-', 'z+'))
        m.lathe('stone', c, [(.44, z0 + .16), *[(.425 + .045 * math.sin(t), z0 + .215 - .055 * math.cos(t)) for t in np.linspace(.2, 2.9, 5)], (.415, z0 + .285), (.395, z0 + .31), *[(.395 + .03 * math.sin(t), z0 + .345 - .035 * math.cos(t)) for t in np.linspace(.2, 2.9, 4)], (r, z0 + .40)], 32)
        cuts = np.linspace(z0 + .40, z1 - .36, 11) + np.r_[0, [(m.hash(y, i) - .5) * .09 for i in range(9)], 0]
        size = lambda z: r - .045 * ((z - z0) / (z1 - z0)) ** 1.6
        t = np.linspace(-math.pi / 2 - .12, math.pi / 2 + .12, 25)
        for i in range(10):
            h = cuts[i + 1] - cuts[i]
            V = [[c[0] + size(z) * math.cos(a), c[1] + size(z) * math.sin(a), z] for z in cuts[i:i + 2] for a in t]
            N = [[math.cos(a), math.sin(a), .01] for _ in (0, 1) for a in t]
            L = [[(a + 2) * r, q * h, 9.] for q in (0, 1) for a in t]
            m.add('stone', V, N, L, [x for j in range(24) for x in ((j, j + 1, 26 + j), (j, 26 + j, 25 + j))], h, int(m.hash(y, i, 2) * 255))
        e = z1 - .36
        s = size(e)
        m.lathe('stone', c, [(s, e), *[(s + .022 * math.sin(a), e + .022 - .022 * math.cos(a)) for a in np.linspace(.2, 2.9, 4)], (s, e + .05), (s, e + .16), (s + .02, e + .17), (s + .02, e + .19), *[(s + .02 + .075 * math.sin(a), e + .19 + .075 * (1 - math.cos(a))) for a in np.linspace(.2, 1.45, 4)]], 32)
        block(m, [wall - .1, y - s - .115, e + .262], [wall + s + .115, y + s + .115, z1 + .005], y + 1, ('x-', 'z+'))


def church_front(m):
    """The front of the church: roll mouldings, hoods and caps where the model had them flat."""
    out = np.array([0, -1., 0])
    F = (np.array([1., 0, 0]), np.array([0, 0, 1.]), out)
    roll = lambda r, a0=0, w=0: [(w + r * (1 - math.cos(t)) , a0 + r * math.sin(t)) for t in np.linspace(0, math.pi, 6)]
    wall = 38.46
    # the round windows: three rolls and a hollow, one inside another
    c = [36.278, wall, 9.247]
    arc_course(m, c, 1.196, [(-.02, .0), (-.02, .06), *[(x + .0, y + .05) for x, y in roll(.05)], (.13, .035), *[(x + .14, y + .03) for x, y in roll(.045)], (.26, .02), *[(x + .27, y + .015) for x, y in roll(.05)], (.40, .0)], 0, 2 * math.pi, F, 71, 48, .42)
    # over the door, the blind niche: hood, jambs and sill
    x, z = 36.262, 5.80
    arc_course(m, [x, wall, z], .47, [(0, 0), (0, .05), *[(a + .02, b + .05) for a, b in roll(.04)], (.12, .03), (.12, .12), (.19, .13), (.20, .0)], 0, math.pi, F, 73, 28, .3)
    for s in (-1, 1):
        a, b = sorted((x + s * .47, x + s * .60))
        block(m, [a, wall - .06, 5.03], [b, wall + .01, z], 75 + s, ('y+',))
        a, b = sorted((x + s * .47, x + s * .74))
        block(m, [a, wall - .13, z - .09], [b, wall + .01, z], 77 + s, ('y+',))
        block(m, [x + s * 1.02 - .10, wall - .16, z - .16], [x + s * 1.02 + .10, wall + .01, z + .04], 78 + s, ('y+',))
    course(m, [(39.63, wall), (31.99, wall)][::-1], [(0, 4.86), (.04, 4.88), (.09, 4.945), (.11, 4.97), (.11, 5.01), (0, 5.05)], seed=79)
    # upright rolls that frame the middle of the front
    for u in (32.12, 39.50):
        m.lathe('stone', (u, wall - .01), [(.085, -1.2), (.085, 14.45)], 12)
    # the door: what its arches rest on
    for s in (-1, 1):
        for i, (u, y) in enumerate(((1.24, 38.46), (1.42, 38.40))):
            a, b = sorted((36.262 + s * (u - .16), 36.262 + s * (u + .12)))
            block(m, [a, y - .10 - .02 * i, 2.62], [b, y + .10, 2.70], 81 + s + i, ('y+',))
            block(m, [a - .02, y - .13 - .02 * i, 2.70], [b + .02, y + .10, 2.77], 83 + s + i, ('y+',))
