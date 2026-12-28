"""Works out the light of a room modelled by pieces.py and keeps it in an image.

    python tools/walk/light.py unfold MODEL ROOM                  needs bpy, xatlas
    python tools/walk/light.py bake MODEL ROOM SCENE [rays]       SCENE: the .blend with the sun and the sky
    python tools/walk/light.py finish MODEL ROOM OUT              needs oidn, PIL

unfold keeps what can be seen from where one walks and lays it flat: MODEL/ROOM.flat.npz.
bake lights it with Cycles, sky and lamps first and then what the sun sends back from
floors and walls; the sun itself is worked out while walking. finish writes OUT/ROOM.webp
and MODEL/ROOM.new.json and .bin, the pieces for pack.mjs.
"""
import json, math, sys, time
import numpy as np

STAGE, S, ROOM, T0 = sys.argv[1], sys.argv[2] + '/', sys.argv[3], time.time()
SIDE = 1536 if ROOM in ('capitular', 'sacristia', 'cilla', 'escalera', 'zaguan', 'apiario') else 2048  # the small rooms need less
OUT = ('sur', 'norte', 'oeste', 'mirador')
VEILED = (*OUT, 'claustro')  # where one sees through the wavy front
say = lambda *a: print(f'{time.time() - T0:6.1f}', *a, flush=True)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def parts():
    model, data, first = json.load(open(S + 'm.json')), np.fromfile(S + 'm.bin', np.uint8), 0
    for p in model['parts']:
        n = p['t'] // 3
        yield p['m'], first, data[p['p']:p['p'] + p['n'] * 12].view(np.float32).reshape(-1, 3), data[p['i']:p['i'] + p['t'] * 4].view(np.uint32).reshape(-1, 3)
        first += n


def stand(room):
    """Every place of a room where one can be, at the height of the eyes."""
    f, g = np.fromfile(S + 'floor.u16', np.uint16).reshape(-1, 4), json.load(open(S + 'floor.json'))
    p = np.c_[g['x'] + (f[:, 0] + .5) * g['d'], g['y'] + (f[:, 1] + .5) * g['d'], f[:, 2] / 1000 - 20]
    k = np.any([((p > np.array(b[:3]) - [0, 0, .3]) & (p < np.array(b[3:]) - [0, 0, 1])).all(1) for b in room['solid'][:2]], axis=0)
    if ROOM in OUT:  # and what the walk itself takes for outdoors
        names = [r['id'] for r in json.load(open(S + 'rooms.json'))]
        k &= np.isin(f[:, 3], [names.index(r) for r in OUT])
        k |= f[:, 3] == names.index(ROOM)
    return np.concatenate([p[k], np.array(room['eyes'])]) + [0, 0, 1.6]


SEARCH = None


def run_search(job):
    return SEARCH(job)


def unfold():
    import bpy, xatlas
    from mathutils import Vector
    from scipy.sparse import coo_matrix
    from scipy.spatial import cKDTree
    from scipy.sparse.csgraph import connected_components
    from mathutils.bvhtree import BVHTree
    q = dict(np.load(S + ROOM + '.pieces.npz'))
    at = [r['id'] for r in json.load(open(S + 'rooms.json'))].index(ROOM)
    seen, gone = np.fromfile(S + f'vis/room_{at}.u8', np.uint8) > 0, np.fromfile(S + ROOM + '.gone.u8', np.uint8) > 0
    c = q['V'][q['F']]
    n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    area = np.linalg.norm(n, axis=1) / 2
    n = unit(n)
    # What is seen from somewhere on the walk, and nothing else: rays from every place where one can stand.
    others = np.concatenate([P_[I_[~gone[a_:a_ + len(I_)]]] for m_, a_, P_, I_ in parts() if m_ not in ('film', 'glass', 'shaft')])
    lo, hi = c.reshape(-1, 3).min(0) - 1, c.reshape(-1, 3).max(0) + 1
    others = others[(others.max(1) > lo).all(1) & (others.min(1) < hi).all(1)]
    whole = np.concatenate([c, others]).reshape(-1, 3)
    solid = BVHTree.FromPolygons([Vector(v) for v in whole], [(i, i + 1, i + 2) for i in range(0, len(whole), 3)])
    # and the frame behind the wavy front, which one sees through
    veil = np.where(q['kind'] == (list(q['names']) + ['kalwall']).index('kalwall'))[0]
    clear = BVHTree.FromPolygons([Vector(v) for v in whole], [(i * 3, i * 3 + 1, i * 3 + 2) for i in np.setdiff1d(np.arange(len(whole) // 3), veil).tolist()]) if ROOM in VEILED else None
    frame = np.isin(q['names'][q['kind']], ('steel', 'node', 'beam', 'stone', 'inox', 'glow'))
    room = json.load(open(S + 'rooms.json'))[at]
    head = stand(room)
    say('sitios desde donde se mira', len(head))

    def turned_(t, pts, behind):
        # some vaults have in the model only the face that looks up, and it is their back that is seen
        for p, e in zip(pts, behind):
            h = solid.ray_cast(Vector(e), Vector(p) - Vector(e))
            if h[2] == t:
                return [-t - 1]
        return []

    def search(job):
        ts, r, res = job, np.random.default_rng(int(job[0])), []
        for t in ts:
            many = 60 + int(min(240, area[t] * 400))
            u, v = r.random((2, many))
            u, v = np.where(u + v > 1, 1 - u, u), np.where(u + v > 1, 1 - v, v)
            pts = c[t, 0] + (c[t, 1] - c[t, 0]) * u[:, None] + (c[t, 2] - c[t, 0]) * v[:, None]
            # of the places it faces, half near by, which is where small things are seen from, and half anywhere
            every_ = head[r.integers(len(head), size=many * 6)]
            side = (every_ - pts[0]) @ n[t]
            who = every_[side > .02]
            behind = every_[side < -.02][:many // 2]
            if not len(who):
                res += turned_(t, pts, behind)
                continue
            who = who[np.argsort(((who - pts[0]) ** 2).sum(1))]
            who = np.concatenate([who[np.arange(many // 2) % len(who)], who[r.integers(len(who), size=many - many // 2)]])
            for p, e in zip(pts, who + r.normal(size=(many, 3)) * [.08, .08, .12]):
                e = Vector(e)
                d = Vector(p) - e
                h = (clear if clear and frame[t] else solid).ray_cast(e, d)
                # (what is left of the old model lies on top of the new: it hides nothing)
                if h[2] == t or clear and frame[t] and h[0] is not None and d.length - h[3] < .002 or h[0] is not None and d.length - h[3] < (.001 if h[2] < len(c) else .06):
                    res.append(t)
                    break
            else:
                res += turned_(t, pts, behind)
        return res
    keep, back = np.zeros(len(c), bool), []
    mine = np.where(q['names'][q['kind']] != 'chair')[0]
    global SEARCH
    SEARCH = search
    import multiprocessing as mp
    with mp.get_context('fork').Pool(4) as pool:
        for x in pool.imap_unordered(run_search, np.array_split(np.random.default_rng(1).permutation(mine), 64)):
            x = np.array(x, int)
            keep[np.where(x < 0, -x - 1, x)] = True
            back += x[x < 0].tolist()

    def look(seed):
        # and the other way about: whatever the eye meets, wherever one stands and looks, stays
        r, res = np.random.default_rng(seed), set()
        e_ = head[r.integers(len(head), size=60000)] + r.normal(size=(60000, 3)) * [.15, .15, .15]
        for e, d in zip(e_, unit(r.normal(size=(60000, 3)))):
            e, d = Vector(e), Vector(d)
            for tree in (solid, clear) if clear else (solid,):
                h = tree.ray_cast(e, d)
                if h[2] is not None and h[2] < len(c):
                    res.add(h[2])
        return list(res)
    SEARCH = look
    before = keep.sum()
    with mp.get_context('fork').Pool(4) as pool:
        for x in pool.imap_unordered(run_search, range(48)):
            x = np.array(x, int)
            keep[x[area[x] > 1e-5]] = True
    say('recuperadas mirando', keep.sum() - before)
    if back:
        # a sheet is seen as a whole from one side or from the other
        back = -np.array(back) - 1
        side = np.zeros(len(c))
        side[keep] = area[keep]
        side[back] *= -1
        w = np.unique((q['V'] * 1000).round().astype(np.int64), axis=0, return_inverse=True)[1].ravel()[q['F']]
        e = np.sort(np.concatenate([w[:, [0, 1]], w[:, [1, 2]], w[:, [2, 0]]]), axis=1)
        t = np.tile(np.arange(len(c)), 3)
        o = np.lexsort((e[:, 1], e[:, 0]))
        e, t = e[o], t[o]
        k = np.where((e[1:] == e[:-1]).all(1))[0]
        k = k[((n[t[k]] * n[t[k + 1]]).sum(1) > .5) & (q['kind'][t[k]] == q['kind'][t[k + 1]])]
        lab = connected_components(coo_matrix((np.ones(len(k)), (t[k], t[k + 1])), (len(c),) * 2), False)[1]
        back = np.where(keep & (np.bincount(lab, side)[lab] < 0))[0]
    if len(back):
        a_ = q['F'][back][:, ::-1].ravel()
        o_ = len(q['V'])
        for k_ in ('V', 'N', 'L', 'high', 'ident'):
            q[k_] = np.concatenate([q[k_], -q[k_][a_] if k_ == 'N' else q[k_][a_]])
        q['F'] = q['F'].copy()
        q['F'][back] = o_ + np.arange(len(a_)).reshape(-1, 3)
        c, n = q['V'][q['F']], n.copy()
        n[back] *= -1
    say('vueltas', len(back), 'm2', round(area[back].sum(), 1) if len(back) else 0)
    say('se ven de verdad', keep.sum(), 'de', len(keep))
    # what a small thing has between faces that are seen is kept too, and so is the whole side of a stone
    _, w = np.unique((q['V'] * 1000).round().astype(np.int64), axis=0, return_inverse=True)
    F = w.ravel()[q['F']]
    used = np.zeros(F.max() + 1, bool)
    used[F[keep]] = True
    keep |= used[F].all(1) & (area < .01)
    once = q['kind'] == (list(q['names']) + ['chair']).index('chair')  # drawn elsewhere, all from one
    side = np.unique(np.c_[q['kind'], q['ident'][q['F'][:, 0]], (n * 20).round()].astype(np.int64), axis=0, return_inverse=True)[1].ravel()
    share = np.bincount(side, area * keep) / np.maximum(np.bincount(side, area), 1e-12)
    keep |= ((share[side] > .6) & (area < .15) | (area < .006) & (share[side] > .2)) & np.isin(q['kind'], [i for i, m in enumerate(q['names']) if m in ('stone', 'floor', 'rubble', 'arch')])
    keep |= (used[F].sum(1) > 1) & np.isin(q['kind'], [i for i, m in enumerate(q['names']) if m in ('kalwall', 'canopy')])  # and the next strip of a bent sheet
    if q['strips']:
        k = np.where(q['kind'] == list(q['names']).index('stone'))[0][-int(q['strips']):]  # the last of the stone: what closes its slits
        keep[k[np.any([((c[k] > np.array(b[:3]) - .4) & (c[k] < np.array(b[3:]) + .4)).all((1, 2)) for b in room['solid'][:2]], axis=0)]] = True
    keep &= ~once
    say('se ven', keep.sum(), 'de', len(keep), 'm2', area[keep].sum().round())
    F, kind = q['F'][keep], q['kind'][keep]
    # laid flat: corners at the same place looking the same way are one
    row = np.c_[(q['V'] * 2000).round(), (unit(q['N']) * 24).round()].astype(np.int64)
    _, a, b = np.unique(row, axis=0, return_index=True, return_inverse=True)
    b = b.ravel()
    chart, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    chart.max_iterations, chart.max_cost, chart.normal_deviation_weight = 1, 3., 2.
    pack.resolution, pack.padding, pack.bilinear, pack.blockAlign, pack.bruteForce = SIDE, 2, True, True, False
    G, per = b[F], float(sys.argv[4]) if len(sys.argv) > 4 else 44.
    ok = (G[:, 0] != G[:, 1]) & (G[:, 1] != G[:, 2]) & (G[:, 0] != G[:, 2])
    F, G, kind = F[ok], G[ok], kind[ok]
    u, G = np.unique(G, return_inverse=True)
    G = G.reshape(-1, 3).astype(np.uint32)
    P, N = q['V'][a[u]].astype(np.float32), unit(q['N'][a[u]]).astype(np.float32)
    x = xatlas.Atlas()
    x.add_mesh(P.copy(), G.copy(), N.copy())
    x.generate(chart, pack, False)
    _, I, uv = x[0]
    uv = uv * [x.width, x.height] / x.texels_per_unit  # in metres
    isle = connected_components(coo_matrix((np.ones(len(I) * 2), (np.r_[I[:, 0], I[:, 0]], np.r_[I[:, 1], I[:, 2]])), (len(uv),) * 2), False)[1]
    say('islas', x.chart_count, isle.max() + 1)
    if isle.max() > 30000:  # so many that their borders would take it all
        pack.blockAlign, pack.padding = False, 1
    # how near one gets to see each of them says how finely it is lit
    every = np.concatenate([q['V'][q['F']], *(P_[I_[~gone[a_:a_ + len(I_)]]] for m_, a_, P_, I_ in parts() if m_ not in ('film', 'glass', 'shaft'))])
    k = c[keep].reshape(-1, 3)
    every = every[(every.max(1) > k.min(0) - 1).all(1) & (every.min(1) < k.max(0) + 1).all(1)]
    solid = BVHTree.FromPolygons([Vector(v) for v in every.reshape(-1, 3)], [(i, i + 1, i + 2) for i in range(0, len(every) * 3, 3)])
    eyes = np.concatenate([np.array(room['eyes']) + [0, 0, 1.6], head[np.random.default_rng(4).permutation(len(head))[:180]]])
    c = P[G]
    n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    area = np.linalg.norm(n, axis=1) / 2
    n = unit(n)
    near = np.full(len(c), 40.)
    for w3 in ((1 / 3, 1 / 3, 1 / 3), (.8, .1, .1), (.1, .8, .1), (.1, .1, .8)):
        p = (c * np.array(w3)[None, :, None]).sum(1)
        for t in np.where((near > 39) | (area > .2))[0]:
            d = eyes - p[t]
            l = np.linalg.norm(d, axis=1)
            o = np.where((d @ n[t] > .03 * l) & (l < near[t]))[0]
            for e in o[np.argsort(l[o])[:14]]:
                if solid.ray_cast(Vector(p[t] + n[t] * .004), Vector(d[e] / l[e]), l[e] - .01)[0] is None:
                    near[t] = l[e]
                    break
    say('vistas de verdad', round(area[near < 39].sum()), 'm2 de', round(area.sum()), 'ojos', len(eyes))
    soft = np.array([{'kalwall': .45, 'ply': .55, 'canopy': .5, 'dais': .7, 'beam': .55, 'node': .5, 'steel': .45, 'tank': .7, 'rail': .6, 'deck': .7}.get(str(m), 1.) for m in q['names']])[kind]
    fine = np.where(near > 39, .10, np.clip(4.5 / near, .25, 1.)) * soft
    size = np.zeros(isle.max() + 1)
    who = isle[I[:, 0]]
    area = area.astype(float) + 1e-12
    total = np.bincount(who, area, len(size))
    o = np.lexsort((fine, who))
    run = np.cumsum(area[o]) - np.r_[0, np.cumsum(total)][who[o]]
    k = run >= .7 * total[who[o]] - 1e-9
    first = np.unique(who[o][k], return_index=True)
    assert len(first[0]) == len(np.unique(who))
    size[first[0]] = fine[o][k][first[1]]
    low = np.full((len(size), 2), 1e9)
    np.minimum.at(low, isle, uv)
    uv = (uv - low[isle]) * size[isle][:, None]
    # first on shelves, apart from one another; then as close as they fit
    big = np.zeros_like(low)
    np.maximum.at(big, isle, uv)
    x_, y_, tall, ground = 0., 0., 0., np.zeros_like(low)
    for i in np.argsort(-big[:, 1]):
        if x_ + big[i, 0] > 60:
            x_, y_, tall = 0., y_ + tall + .2, 0.
        ground[i] = x_, y_
        x_, tall = x_ + big[i, 0] + .2, max(tall, big[i, 1])
    uv += ground[isle]
    room_, lo_, hi_ = SIDE * SIDE * .93, 1., per  # about how fine it can be: every piece with its border
    for _ in range(24):
        mid = (lo_ + hi_) / 2
        lo_, hi_ = (mid, hi_) if (np.ceil(big * mid + 1 + pack.padding)).prod(1).sum() < room_ else (lo_, mid)
    per = min(per, hi_)
    for _ in range(30):
        pack.texels_per_unit = 1.
        y = xatlas.Atlas()
        y.add_uv_mesh((uv * per).astype(np.float32), I.astype(np.uint32))
        y.generate(chart, pack, False)
        say('texeles por metro', round(per, 1), 'hojas', y.atlas_count, y.width, y.height, 'islas', y.chart_count, 'uso', round(y.utilization, 2))
        if y.atlas_count == 1 and y.width <= SIDE and y.height <= SIDE:
            break
        per *= .96 if y.atlas_count < 3 else .85
    _, J, laid = y[0]
    laid = laid * [y.width / SIDE, y.height / SIDE]
    # a sliver with no width in the image is left out of it: it takes the light of the face next to it
    e = uv[I][:, 1:] - uv[I][:, :1]
    flat_ = abs(e[:, 0, 0] * e[:, 1, 1] - e[:, 0, 1] * e[:, 1, 0]) * per * per < 1e-4
    lost = np.where((laid[J] > 1.0001).any((1, 2)) | flat_)[0]
    good = np.setdiff1d(np.arange(len(J)), lost)
    if len(lost):
        beside = cKDTree(c[good].mean(1)).query(c[lost].mean(1))[1]
        laid = np.concatenate([laid, laid[J[good[beside]]].mean(1)])
        J = J.copy()
        J[lost] = np.arange(len(laid) - len(lost), len(laid))[:, None]
        say('sin ancho en la imagen', len(lost), 'la mayor', round(float(area[lost].max()) * 1e4, 2), 'cm2')
    assert laid[J].max() <= 1.0001, f'no cabe {laid[J].max()}'
    corner = F.ravel()
    for i, m in enumerate(q['names']):
        k = kind == i
        w = np.unique(who[k])
        say(m, 'tri', k.sum(), 'islas', len(w), 'texeles con borde', int(((big[w] * per + 5).prod(1)).sum()), 'm2', round(area[k].sum()), 'cerca', round(area[k & (near < 39)].sum()))
    np.savez(S + ROOM + '.flat.npz', names=q['names'], kind=kind, V=q['V'][corner], N=q['N'][corner], L=q['L'][corner], high=q['high'][corner], ident=q['ident'][corner], uv=laid[J.ravel()], near=near, per=per)
    say('hecho')


def finish():
    """Without grain, as an image, and the pieces as pack.mjs takes them."""
    import os
    import oidn
    from scipy.spatial import cKDTree
    from PIL import Image
    OUT = sys.argv[4]
    f, raw = np.load(S + ROOM + '.flat.npz'), np.load(S + ROOM + '.raw.npz')
    total = np.zeros((SIDE, SIDE, 3), np.float32)
    dev = oidn.NewDevice()
    oidn.CommitDevice(dev)
    for k in ('sky', 'sun'):
        a = np.nan_to_num(raw[k].astype(np.float32))
        mask = a[..., 3] > .5
        img = a[..., :3].copy()
        # corners of a piece that are inside another one have no light of their own: they take that around them
        lum = img.sum(-1)
        img = fill(img, mask & (lum > 1e-4))
        out = np.zeros_like(img)
        t = oidn.NewFilter(dev, 'RTLightmap')
        img = np.ascontiguousarray(img)
        oidn.SetSharedFilterImage(t, 'color', img, oidn.FORMAT_FLOAT3, SIDE, SIDE)
        oidn.SetSharedFilterImage(t, 'output', out, oidn.FORMAT_FLOAT3, SIDE, SIDE)
        oidn.CommitFilter(t)
        oidn.ExecuteFilter(t)
        say(k, oidn.GetDeviceError(dev), 'media', img[mask].mean(0).round(3), out[mask].mean(0).round(3))
        total += fill(np.maximum(out, 0), mask)
    # (the walks of the cloister are lit a little more than they are, so that their vaults are seen)
    asis = total * (1.4 if ROOM == 'claustro' else 1)
    # As the eye gets used to the dark: lifted here, before the image has so few steps left for it.
    y = (asis @ np.float32([.3, .59, .11]))[..., None]
    hue = asis / np.maximum(y, 1e-6)
    # And as it does not tell colours there either: what little light arrives has the tint of the room, not the stains of a few rays.
    sure = np.clip((y - .001) / .035, 0, 1) ** .5
    tint = np.median(hue[mask], axis=0)
    stain = hue - tint
    stain *= np.minimum(1, (.16 + 1.5 * y) / np.maximum(np.abs(stain).max(-1, keepdims=True), 1e-6))
    total = y * (tint + stain * sure) * np.maximum(1, .32 / np.sqrt(y + .004))
    lum = total[mask].max(-1)
    # (right by a lamp it burns out, as in a photograph: the steps of the image are for the rest of the room)
    top = float(min(np.percentile(lum, 99.7), 1.6 * np.percentile(lum, 98)))
    v = (np.sqrt(np.clip(total / top, 0, 1)) * 255).round().clip(0, 255).astype(np.uint8)
    Image.fromarray(v[::-1]).save(f'{OUT}/{ROOM}.webp', quality=60, method=6)
    say('imagen', os.path.getsize(f'{OUT}/{ROOM}.webp') // 1000, 'kB, fuerza', round(top, 3))
    L = f['L'].copy()
    L[np.abs(L - f['V']).max(1) < 1e-6] = 0  # bent and moulded things have no inside of their own
    plain = np.repeat(np.isin(f['names'][f['kind']], ('steel', 'node', 'kalwall', 'canopy', 'dais', 'deck')), 3)  # drawn the same all over
    L[plain | np.repeat(f['names'][f['kind']] == 'rubble', 3)] = 0  # and rubble goes by where it is
    high, ident = np.where(plain, 0, f['high']), np.where(plain, 0, f['ident'])
    print('  fuera de medida', int((np.abs(L) > 15.99).any(1).sum()))
    far = np.r_[f['V'].min(0) - 60, f['V'].max(0) + 60].round(1).tolist()  # outdoors there is no wall to throw a reflection on
    head, blob = dict(light=round(top, 4), hall=far if ROOM in ('sur', 'norte', 'oeste', 'mirador') else hall(f), meshes=[]), b''
    if ROOM == 'capitular':  # its vaults are new, and the old ones still give the shade: a lid over both
        head['lid'] = [[4.9, 50.0, 4.36, 15.2, 57.7, 4.4]]
    if ROOM == 'claustro':
        head['lid'] = [[-3.6, 21.2, 4.58, .7, 49.1, 4.62], [20.4, 21.2, 4.58, 24.3, 49.1, 4.62], [.7, 21.2, 4.58, 20.4, 25.3, 4.62]]
    if ROOM in ('barricas', 'cilla') and os.path.exists(S + 'rails.json'):  # the carts go from one light to another
        px, near = (f['uv'] * SIDE).astype(int).clip(0, SIDE - 1), cKDTree(f['V'] + f['N'] * .3)
        head['carts'] = []
        for q in json.load(open(S + 'rails.json')):
            k = [near.query_ball_point([x, y, q['z']], 2.1) for x, y, _ in q['way']]
            head['carts'].append([np.median(asis[px[w][:, 1], px[w][:, 0]], axis=0).round(4).tolist() if len(w) > 60 else None for w in k])
    if os.path.exists(S + ROOM + '.chairs.json'):  # each one with the light there is around it
        px = (f['uv'] * SIDE).astype(int).clip(0, SIDE - 1)
        near = f['V'] + f['N'] * .3
        head['chairs'] = []
        for x, y, z, a in json.load(open(S + ROOM + '.chairs.json')):
            k = np.linalg.norm(near - [x, y, z + .5], axis=1) < 1.3
            if k.any():
                head['chairs'].append([x, y, z, a, *(float(v_) for v_ in np.median(asis[px[k][:, 1], px[k][:, 0]], axis=0).round(4))])
    if ROOM in ('sur', 'norte', 'oeste', 'mirador'):  # what faces a room, through a window, is for the code to tell
        f, L, high, ident = outside(f, L, high, ident)
    f, L, high, ident = fewer(f, L, high, ident)
    fine = np.repeat(np.where(np.isin(f['names'][f['kind']], ('stone', 'floor', 'rubble')), 512, 128), 3)[:, None]  # the grain asks for less than the joints
    L = (L * fine).round() / fine
    rows = np.c_[(f['V'] * 4000).round(), (f['N'] * 400).round(), (L * 512).round(), (high * 1000).round(), ident, (f['uv'] * 8191).round()].astype(np.int64)
    for i, m in enumerate(f['names']):
        k = np.repeat(f['kind'] == i, 3)
        if not k.any():
            continue
        _, a, b = np.unique(rows[k], axis=0, return_index=True, return_inverse=True)
        w = np.where(k)[0][a]
        data = np.c_[f['V'][w], f['N'][w], L[w].clip(-15.99, 15.99), high[w], ident[w], f['uv'][w]].astype(np.float32)
        head['meshes'].append(dict(m=str(m), n=len(w), t=int(k.sum()), v=len(blob), i=len(blob) + data.nbytes))
        blob += data.tobytes() + b.ravel().astype(np.uint32).tobytes()
    json.dump(head, open(S + ROOM + '.new.json', 'w'))
    open(S + ROOM + '.new.bin', 'wb').write(blob)
    say('esquinas', sum(x['n'] for x in head['meshes']), 'triangulos', sum(x['t'] for x in head['meshes']) // 3)


def fewer(f, L, high, ident):
    """Each flat stone or board with no more triangles than its outline asks for, a millimetre over its neighbours so that no light comes between."""
    import shapely
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    n_, V, N, uv = len(f['kind']), f['V'].reshape(-1, 3, 3).astype(float), f['N'].reshape(-1, 3, 3), f['uv'].reshape(-1, 3, 2).astype(float)
    L, high, ident = L.reshape(-1, 3, 3).astype(float), high.reshape(-1, 3), ident.reshape(-1, 3)
    g = np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0])
    size = np.linalg.norm(g, axis=1)
    n = unit(N.mean(1))
    even = (np.abs(N - n[:, None]).max((1, 2)) < .004) & (np.abs((unit(g) * n).sum(1)) > .9995) & (size > 1e-9) & (np.ptp(high, axis=1) == 0) & (np.ptp(uv, axis=1).max(1) > 0)
    of = np.c_[f['kind'], ident[:, 0], (high[:, 0] * 1000).round(), (n * 300).round(), ((V.mean(1) * n).sum(1) * 1000).round()]
    row = np.concatenate([np.c_[of, (V[:, j] * 5000).round(), (uv[:, j] * SIDE * 8).round(), (L[:, j] * 200).round()] for j in range(3)]).astype(np.int64)
    _, w = np.unique(row, axis=0, return_inverse=True)
    w = w.ravel().reshape(3, -1).T
    lab = connected_components(coo_matrix((np.ones(n_ * 2), (np.r_[w[:, 0], w[:, 0]], np.r_[w[:, 1], w[:, 2]])), (w.max() + 1,) * 2), False)[1][w[:, 0]]
    # where a corner is, from the largest triangle of its stone: everything else has to follow from there
    o = np.lexsort((-size, lab))
    first = o[np.r_[True, np.diff(lab[o]) > 0]]
    lead = np.empty(lab.max() + 1, int)
    lead[lab[first]] = first
    t = lead[lab]
    x = unit(V[t, 1] - V[t, 0])
    y = np.cross(n[t], x)
    P = np.stack([((V - V[t, 0][:, None]) * a[:, None]).sum(-1) for a in (x, y)], -1)
    M = np.linalg.pinv(np.stack([P[t, 1] - P[t, 0], P[t, 2] - P[t, 0]], 1))  # from the plane to the two sides of that triangle
    all_ = np.concatenate([uv * SIDE / 100, L], -1)  # a hundred texels weigh as a metre
    G = M @ np.stack([all_[t, 1] - all_[t, 0], all_[t, 2] - all_[t, 0]], 1)
    off = np.abs(all_[t, 0][:, None] + P @ G - all_)
    fits = even & (off[..., :2].max((1, 2)) < .004) & (off[..., 2:].max((1, 2)) < .004)
    good = np.ones(len(lead), bool)
    np.logical_and.at(good, lab, fits)
    many = np.bincount(lab)
    good &= many > 2
    over = max(.0008, 1.7 * np.ptp(V.reshape(-1, 3), axis=0).max() / 65535)  # no less than what pack.mjs rounds a corner by
    k = np.where(good[lab])[0]
    k = k[np.argsort(lab[k], kind='stable')]
    _, idx = np.unique(lab[k], return_inverse=True)
    ones = np.unique(lab[k])
    whole = shapely.multipolygons(shapely.polygons(P[k]), indices=idx)
    whole = shapely.normalize(shapely.simplify(shapely.buffer(whole, 0), .0007))  # normalize: outlines one way round, holes the other
    c, r = shapely.get_coordinates(whole), shapely.get_rings(shapely.get_parts(whole))
    r = np.repeat(np.arange(len(r)), shapely.get_num_coordinates(r))
    if len(r) == len(c):
        one = np.r_[True, np.diff(r) > 0]  # the first of each ring, and its last, which is the same
        last = np.r_[one[1:], True]
        start, end = np.where(one)[0][np.cumsum(one) - 1], np.where(last)[0][np.cumsum(one) - 1]
        i = np.arange(len(c))
        d1, d2 = unit(c - c[np.where(one, end - 1, i - 1)]), unit(c[np.where(last, start + 1, np.minimum(i + 1, len(c) - 1))] - c)
        out = np.stack([-d1[:, 1] - d2[:, 1], d1[:, 0] + d2[:, 0]], -1)  # they go clockwise: outwards is to the left
        whole = shapely.set_coordinates(whole, c + unit(out) * np.minimum(over * 2 / np.maximum(np.linalg.norm(out, axis=1), .8), over * 2)[:, None])
    fine = np.where(shapely.is_valid(whole) & ~shapely.is_empty(whole))[0]
    T, at = shapely.get_parts(shapely.constrained_delaunay_triangles(whole[fine]), return_index=True)
    at = fine[at]
    less = np.bincount(at, minlength=len(ones))
    better = (less > 0) & (less < many[ones])
    T, at = T[better[at]], at[better[at]]
    q = shapely.get_coordinates(T).reshape(-1, 4, 2)[:, :3]
    a = lead[ones[at]]
    new = dict(V=V[a, 0][:, None] + q[..., :1] * x[a][:, None] + q[..., 1:] * y[a][:, None], N=np.repeat(n[a][:, None], 3, 1), all_=all_[a, 0][:, None] + q @ G[a])
    turned_ = (np.cross(new['V'][:, 1] - new['V'][:, 0], new['V'][:, 2] - new['V'][:, 0]) * n[a]).sum(1) < 0
    for v in new.values():
        v[turned_] = v[turned_][:, ::-1]
    stay = np.ones(n_, bool)
    stay[np.isin(lab, ones[better])] = False
    join = lambda old, add: np.concatenate([old[stay], add]).reshape(-1, *old.shape[2:])
    say('caras llanas', len(ones), 'triangulos', n_, '->', stay.sum() + len(T))
    return (dict(kind=np.r_[f['kind'][stay], f['kind'][a]], names=f['names'], V=join(V, new['V']), N=join(N, new['N']), uv=join(uv, new['all_'][..., :2] / SIDE * 100).clip(0, 1)),
            join(L, new['all_'][..., 2:]), join(high, high[a]), join(ident, ident[a]))


def outside(f, L, high, ident):
    """Only what has the air of outdoors before it (indoors.py): the far side of a wall, seen through its windows, is let go."""
    q = np.load(S + 'air.npz')
    size, lo, D = q['size'], q['lo'], float(q['d'])
    air = np.unpackbits(q['air'])[:np.prod(size)].reshape(size).astype(bool)
    c, n = f['V'].reshape(-1, 3, 3), f['N'].reshape(-1, 3, 3).mean(1)
    seen, all_ = np.zeros(len(c)), np.linalg.norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1) / 2
    spots = [(i / 6, j / 6, 1 - (i + j) / 6) for i in range(1, 5) for j in range(1, 6 - i)]
    for w in spots:
        p = (c * np.array(w)[None, :, None]).sum(1)
        hit = np.zeros(len(c), bool)
        for s in (.2, .45, .7):
            k = ((p + unit(n) * s - lo) / D).astype(int)
            far = ((k < 0) | (k >= size)).any(1)
            k = np.clip(k, 0, size - 1)
            hit |= far | air[k[:, 0], k[:, 1], k[:, 2]]
        seen += hit
    names = f['names'][f['kind']]
    keep = (seen > 0) | ~np.isin(names, ('stone', 'floor', 'rubble', 'deck', 'thing', 'white', 'ply', 'dark', 'tile'))
    # On the terrace, and around it, all there is belongs to it: its awnings hide it from the air.
    keep |= (c[:, :, 2].mean(1) > 11) & (c[:, :, 1].mean(1) > 46) & (c[:, :, 0].mean(1) < 22)
    # And the ground goes on under the skirting and the stairs, wherever one walks beside it.
    floor, walked = json.load(open(S + 'floor.json')), np.fromfile(S + 'floor.u16', np.uint16).reshape(-1, 4).astype(int)
    who = [k for k, r in enumerate(json.load(open(S + 'rooms.json'))) if r['id'] in ('sur', 'norte', 'oeste')]
    walked = walked[np.isin(walked[:, 3], who)]
    flat = np.where(~keep & (names == 'floor') & (n[:, 2] > .9))[0]
    if len(flat):
        from scipy.spatial import cKDTree
        beside = cKDTree(np.c_[floor['x'] + (walked[:, 0] + .5) * floor['d'], floor['y'] + (walked[:, 1] + .5) * floor['d'], (walked[:, 2] / 1000 - 20) * 6])
        keep[flat] = beside.query(c[flat].mean(1) * [1, 1, 6], distance_upper_bound=2.2)[0] < 2.2
    print('  de dentro, fuera', int((~keep).sum()), 'de', len(keep), 'm2', round(float(all_[~keep].sum())), {str(m): round(float(all_[~keep & (names == m)].sum())) for m in np.unique(names[~keep])})
    three = np.repeat(keep, 3)
    n_ = len(keep)
    size_ = {k: len(f[k]) if np.ndim(f[k]) else 0 for k in f}
    new = {k: f[k][three] if m == 3 * n_ else f[k][keep] if m == n_ else f[k] for k, m in size_.items()}
    pick = lambda v: v[three] if len(v) == 3 * n_ else v[keep]
    return new, pick(L), pick(high), pick(ident)


def hall(f):
    """The box of the room, for what is reflected: on each side of whoever walks it, the plane with most surface."""
    who = [r for r in json.load(open(S + 'rooms.json')) if r['id'] == ROOM][0]
    eye = np.median(np.array(who['eyes'], float), 0) + [0, 0, 1.6]
    c = f['V'].reshape(-1, 3, 3)
    n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    a = np.linalg.norm(n, axis=1) * (f['near'] < 12)
    n, res = unit(n), []
    for s in (1, -1):
        for j in range(3):
            k = (n[:, j] * s > .98) & ((eye[j] - c[:, :, j].mean(1)) * s > .9)
            if not k.any():
                res.append(round(float(who['solid'][0][j + (0 if s > 0 else 3)]), 2))
                continue
            z = (c[k][:, :, j].mean(1) * 5).round().astype(int)
            size = np.bincount(z - z.min(), a[k])
            if j == 2 and s < 0 and size.max() < .1 * a[n[:, 2] > .98].sum():  # nothing level overhead: a roof that slopes
                res.append(round(float(who['solid'][0][5]), 2))
                continue
            res.append(round(float((size.argmax() + z.min()) / 5), 2))
    return res


def fill(img, mask):
    """What is empty takes the colour of what is around, from near to far."""
    lv = [(img * mask[..., None], mask.astype(np.float32))]
    while lv[-1][0].shape[0] % 2 == 0:
        c, w = lv[-1]
        h = c.shape[0] // 2
        lv.append((c.reshape(h, 2, h, 2, -1).sum((1, 3)), w.reshape(h, 2, h, 2).sum((1, 3))))
        c, w = lv[-1]
        c /= np.maximum(w, 1e-9)[..., None]
        lv[-1] = (c * (w > 0)[..., None], (w > 0).astype(np.float32))
    c = lv[-1][0]
    for d, w in lv[-2::-1]:
        c = np.repeat(np.repeat(c, 2, 0), 2, 1)
        c = np.where(w[..., None] > 0, d, c)
    return c.astype(np.float32)


def bake():
    import bpy
    from mathutils import Vector
    SCENE, rays = sys.argv[4], int(sys.argv[5]) if len(sys.argv) > 5 else 48
    bpy.ops.wm.open_mainfile(filepath=SCENE)
    sc = bpy.context.scene
    looks = {m.name.split('.')[0]: m for m in bpy.data.materials}
    for o in list(bpy.data.objects):
        if o.type == 'MESH':
            bpy.data.objects.remove(o)
    gone, q = np.fromfile(S + ROOM + '.gone.u8', np.uint8) > 0, np.load(S + ROOM + '.pieces.npz')

    def build(name, V, F, look, uv=None, N=None):
        me = bpy.data.meshes.new(name)
        me.from_pydata(V.tolist(), [], F.tolist())
        me.materials.append(look)
        if uv is not None:
            me.uv_layers.new(name='Lightmap').data.foreach_set('uv', uv.astype(np.float32).ravel())
        if N is not None:
            me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
            me.normals_split_custom_set([tuple(x) for x in N.tolist()])
        o = bpy.data.objects.new(name, me)
        sc.collection.objects.link(o)
        return o

    def look(m):
        k = {'thing': 'dark', 'inox': 'steel', 'spiral': 'steel', 'lamp': 'steel', 'chair': 'steel'}.get(m, m)
        return looks.get(m) or looks.get(k) or looks['stone']
    for m in ('canopy', 'cloth'):  # awnings: half of the sun goes through
        next(x for x in looks[m].node_tree.nodes if x.type == 'MIX_SHADER').inputs[0].default_value = .5
    looks['dais'] = looks['canopy'].copy()
    next(x for x in looks['dais'].node_tree.nodes if x.type == 'MIX_SHADER').inputs[0].default_value = 0
    miss = set()
    for m, a, P, I in parts():
        k = ~gone[a:a + len(I)]
        if m in ('film', 'glass', 'shaft') or not k.any():
            continue
        if m not in looks:
            miss.add(m)
        u, F = np.unique(I[k], return_inverse=True)
        build(m, P[u], F.reshape(-1, 3), look(m))
    say('escena', len(bpy.data.objects), 'sin material propio', miss)
    # what is not seen still gives shade: the whole pieces, and among them the seen ones, laid flat
    f = np.load(S + ROOM + '.flat.npz')
    c = lambda x: {tuple(r) for r in (x * 500).round().astype(np.int64).tolist()}
    key = lambda v: (np.sort((v.reshape(-1, 3, 3) * 1000).round().astype(np.int64).view('i8,i8,i8')[..., 0], axis=1)).copy()
    A, B = key(q['V'][q['F']]), key(f['V'])
    seen = {x.tobytes() for x in B}
    rest = np.array([x.tobytes() not in seen for x in A])
    names = [str(x) for x in q['names']]
    for i, m in enumerate(names):
        k = rest & (q['kind'] == i)
        if k.any():
            u, F = np.unique(q['F'][k], return_inverse=True)
            build(m + '_', q['V'][u], F.reshape(-1, 3), look(m))
    img = bpy.data.images.new('luz', SIDE, SIDE, float_buffer=True, is_data=True)
    me = bpy.data.meshes.new('todo')
    me.from_pydata(f['V'].tolist(), [], np.arange(len(f['V'])).reshape(-1, 3).tolist())
    for m in names:
        mat = look(m).copy()
        t = mat.node_tree.nodes.new('ShaderNodeTexImage')
        t.image = img
        mat.node_tree.nodes.active = t
        me.materials.append(mat)
    me.polygons.foreach_set('material_index', f['kind'].astype(np.int32))
    me.uv_layers.new(name='Lightmap').data.foreach_set('uv', f['uv'].astype(np.float32).ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(f['kind']), bool))
    me.normals_split_custom_set([tuple(x) for x in f['N'].tolist()])
    o = bpy.data.objects.new('todo', me)
    sc.collection.objects.link(o)
    new = [o]
    say('piezas', len(me.materials), 'ocultas', int(rest.sum()))
    glow = [x for m in bpy.data.materials if m.name.startswith('glow') and m.node_tree for x in m.node_tree.nodes if x.type == 'EMISSION']
    here, lamps = (f['V'].min(0) - 6, f['V'].max(0) + 6), []
    for k, x, y, z, *way, watts in json.load(open(S + 'lamps.json')):
        o = Vector((x, y, z))
        if any(o[j] < here[0][j] or o[j] > here[1][j] for j in range(3)):
            continue
        spot = bpy.data.lights.new('foco', 'SPOT' if k in ('up', 'down') else 'POINT')
        spot.color, spot.energy, spot.shadow_soft_size = (1., .76, .50), watts, .03
        if spot.type == 'SPOT':
            spot.spot_size, spot.spot_blend = math.radians(76), .7
        o_ = bpy.data.objects.new('foco', spot)
        way = Vector(way).normalized()
        # a bulb would keep its own light in: that of the rings comes from right under theirs
        o_.location, o_.rotation_euler = o + (Vector((0, 0, -.09)) if k in ('ring', 'bulb') else way * (.09 if k == 'step' else .02)), way.to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(o_)
        lamps.append((spot, watts))
    say('focos', len(lamps))
    bg = sc.world.node_tree.nodes['Background']
    sun = next(x for x in bpy.data.lights if x.type == 'SUN')
    sc.render.engine = 'CYCLES'
    sc.cycles.device, sc.cycles.use_denoising = 'CPU', False
    sc.render.bake.target, sc.render.bake.margin, sc.render.bake.use_selected_to_active = 'IMAGE_TEXTURES', 0, False
    for o in bpy.data.objects:
        o.select_set(o in new)
    bpy.context.view_layer.objects.active = new[0]
    sc.cycles.sample_clamp_indirect, sc.cycles.sample_clamp_direct, sc.cycles.use_light_tree = 3., 6., True
    res = []
    for sky, s, flt, n in ((1., 0., {'DIRECT', 'INDIRECT'}, rays), (0., 4., {'INDIRECT'}, max(8, rays * 2 // 3))):
        for x in glow:
            x.inputs[1].default_value = 16 * sky
        for x, watts in lamps:
            x.energy = watts * sky
        bg.inputs[1].default_value, sun.energy, sc.cycles.samples = sky, s, n
        bpy.ops.object.bake(type='DIFFUSE', pass_filter=flt)
        a = np.empty(SIDE * SIDE * 4, np.float32)
        img.pixels.foreach_get(a)
        res.append(a.reshape(SIDE, SIDE, 4).copy())
        say('luz', 'cielo' if sky else 'sol', res[-1][..., :3][res[-1][..., 3] > 0].mean(0).round(3))
    np.savez(S + ROOM + '.raw.npz', sky=res[0].astype(np.float16), sun=res[1].astype(np.float16))


{'unfold': unfold, 'bake': bake, 'finish': finish}[STAGE]()
