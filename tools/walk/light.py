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
SIDE = 2048
say = lambda *a: print(f'{time.time() - T0:6.1f}', *a, flush=True)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def parts():
    model, data, first = json.load(open(S + 'm.json')), np.fromfile(S + 'm.bin', np.uint8), 0
    for p in model['parts']:
        n = p['t'] // 3
        yield p['m'], first, data[p['p']:p['p'] + p['n'] * 12].view(np.float32).reshape(-1, 3), data[p['i']:p['i'] + p['t'] * 4].view(np.uint32).reshape(-1, 3)
        first += n


def unfold():
    import bpy, xatlas
    from mathutils import Vector
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    from mathutils.bvhtree import BVHTree
    q = np.load(S + ROOM + '.pieces.npz')
    at = [r['id'] for r in json.load(open(S + 'rooms.json'))].index(ROOM)
    seen, gone = np.fromfile(S + f'vis/room_{at}.u8', np.uint8) > 0, np.fromfile(S + ROOM + '.gone.u8', np.uint8) > 0
    old = np.concatenate([P[I[(seen & gone)[a:a + len(I)]]] for _, a, P, I in parts()])
    tree = BVHTree.FromPolygons([Vector(x) for x in old.reshape(-1, 3)], [(i, i + 1, i + 2) for i in range(0, len(old) * 3, 3)])
    c = q['V'][q['F']]
    n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    area = np.linalg.norm(n, axis=1) / 2
    n = unit(n)
    keep, r = np.zeros(len(c), bool), np.random.default_rng(2)
    for t in range(len(c)):
        k = 4 + int(min(60, area[t] * 40))
        u, v = r.random((2, k))
        u, v = np.where(u + v > 1, 1 - u, u), np.where(u + v > 1, 1 - v, v)
        u[0] = v[0] = 1 / 3
        for p in c[t, 0] + (c[t, 1] - c[t, 0]) * u[:, None] + (c[t, 2] - c[t, 0]) * v[:, None]:
            _, m, _, d = tree.find_nearest(Vector(p), .012)
            if d is not None and abs(m.dot(Vector(n[t]))) > .6:
                keep[t] = True
                break
    # a face is kept whole, and so is what closes a piece between faces that are seen
    _, w = np.unique((q['V'] * 1000).round().astype(np.int64), axis=0, return_inverse=True)
    w = w.ravel()
    F = w[q['F']]
    used = np.zeros(w.max() + 1, bool)
    used[F[keep]] = True
    keep |= used[F].all(1)
    # and whatever is seen from somewhere on the walk, with the whole side of the stone it belongs to
    others = np.concatenate([P_[I_[~gone[a_:a_ + len(I_)]]] for m_, a_, P_, I_ in parts() if m_ not in ('film', 'glass', 'shaft')])
    lo, hi = c.reshape(-1, 3).min(0) - 1, c.reshape(-1, 3).max(0) + 1
    others = others[(others.max(1) > lo).all(1) & (others.min(1) < hi).all(1)]
    whole = np.concatenate([c, others]).reshape(-1, 3)
    solid = BVHTree.FromPolygons([Vector(v) for v in whole], [(i, i + 1, i + 2) for i in range(0, len(whole), 3)])
    eyes = np.array(json.load(open(S + 'rooms.json'))[at]['eyes']) + [0, 0, 1.6]
    found = 0
    for t in np.where(~keep)[0]:
        for w3 in ((1 / 3, 1 / 3, 1 / 3), (.8, .1, .1), (.1, .8, .1), (.1, .1, .8)):
            p = Vector(w3 @ c[t])
            for e in eyes + r.normal(size=eyes.shape) * [.5, .3, .1]:
                d = p - Vector(e)
                h = solid.ray_cast(Vector(e), d)
                if h[2] == t or h[0] is not None and d.length - h[3] < .001:
                    keep[t] = True
                    break
            if keep[t]:
                found += 1
                break
    say('se iban y se ven', found)
    side = np.unique(np.c_[q['kind'], q['ident'][q['F'][:, 0]], (n * 20).round()].astype(np.int64), axis=0, return_inverse=True)[1].ravel()
    share = np.bincount(side, area * keep) / np.maximum(np.bincount(side, area), 1e-12)
    keep |= ((share[side] > .5) | (area < .004) & (share[side] > 0)) & np.isin(q['kind'], [i for i, m in enumerate(q['names']) if m in ('stone', 'floor')])
    if q['strips']:
        keep[np.where(q['kind'] == list(q['names']).index('stone'))[0][-int(q['strips']):]] = True  # the last of the stone: what closes its slits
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
    # how near one gets to see each of them says how finely it is lit
    every = np.concatenate([q['V'][q['F']], *(P_[I_[~gone[a_:a_ + len(I_)]]] for m_, a_, P_, I_ in parts() if m_ not in ('film', 'glass', 'shaft'))])
    box = (every.max(1) > old.reshape(-1, 3).min(0) - 1).all(1) & (every.min(1) < old.reshape(-1, 3).max(0) + 1).all(1)
    every = every[box]
    solid = BVHTree.FromPolygons([Vector(v) for v in every.reshape(-1, 3)], [(i, i + 1, i + 2) for i in range(0, len(every) * 3, 3)])
    eyes = np.array(json.load(open(S + 'rooms.json'))[at]['eyes']) + [0, 0, 1.6]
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
    soft = np.array([{'kalwall': .45, 'ply': .55, 'canopy': .5, 'beam': .55, 'node': .5, 'steel': .45, 'tank': .7, 'rail': .6, 'deck': .7}.get(str(m), 1.) for m in q['names']])[kind]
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
    for _ in range(9):
        pack.texels_per_unit = 1.
        y = xatlas.Atlas()
        y.add_uv_mesh((uv * per).astype(np.float32), I.astype(np.uint32))
        y.generate(chart, pack, False)
        say('texeles por metro', round(per, 1), 'hojas', y.atlas_count, y.width, y.height, 'islas', y.chart_count, 'uso', round(y.utilization, 2))
        if y.atlas_count == 1 and y.width <= SIDE and y.height <= SIDE:
            break
        per *= .95 if y.atlas_count < 3 else .8
    _, J, laid = y[0]
    laid = laid * [y.width / SIDE, y.height / SIDE]
    say('fuera de la hoja', int((laid.max(1) > 1).sum()))
    corner = F.ravel()
    for i, m in enumerate(q['names']):
        k = kind == i
        w = np.unique(who[k])
        say(m, 'tri', k.sum(), 'islas', len(w), 'texeles con borde', int(((big[w] * per + 5).prod(1)).sum()), 'm2', round(area[k].sum()), 'cerca', round(area[k & (near < 39)].sum()))
    np.savez(S + ROOM + '.flat.npz', names=q['names'], kind=kind, V=q['V'][corner], N=q['N'][corner], L=q['L'][corner], high=q['high'][corner], ident=q['ident'][corner], uv=laid[J.ravel()], near=near, per=per)
    say('hecho')


def finish():
    """Without grain, as an image, and the pieces as pack.mjs takes them."""
    import oidn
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
    lum = total[mask].max(-1)
    top = float(np.percentile(lum, 99.7))
    v = (np.sqrt(np.clip(total / top, 0, 1)) * 255).round().clip(0, 255).astype(np.uint8)
    Image.fromarray(v[::-1]).save(f'{OUT}/{ROOM}.webp', quality=60, method=6)
    import os
    say('imagen', os.path.getsize(f'{OUT}/{ROOM}.webp') // 1000, 'kB, fuerza', round(top, 3))
    L = f['L'].copy()
    L[np.abs(L - f['V']).max(1) < 1e-6] = 0  # bent and moulded things have no inside of their own
    plain = np.repeat(np.isin(f['names'][f['kind']], ('steel', 'node', 'kalwall', 'canopy', 'deck')), 3)  # drawn the same all over
    L[plain] = 0
    fine = np.repeat(np.where(np.isin(f['names'][f['kind']], ('stone', 'floor')), 512, 128), 3)[:, None]  # the grain asks for less than the joints
    L = (L * fine).round() / fine
    high, ident = np.where(plain, 0, f['high']), np.where(plain, 0, f['ident'])
    print('  fuera de medida', int((np.abs(L) > 15.99).any(1).sum()))
    rows = np.c_[(f['V'] * 4000).round(), (f['N'] * 400).round(), (L * 512).round(), (high * 1000).round(), ident, (f['uv'] * 8191).round()].astype(np.int64)
    head, blob = dict(light=round(top, 4), hall=hall(f), meshes=[]), b''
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


def hall(f):
    """The box of the room, for what is reflected: in each direction, the plane with most surface."""
    c = f['V'].reshape(-1, 3, 3)
    n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    a = np.linalg.norm(n, axis=1) * (f['near'] < 12)
    n, res = unit(n), []
    for s in (1, -1):
        for j in range(3):
            k = n[:, j] * s > .98
            z = (c[k][:, :, j].mean(1) * 5).round().astype(int)
            res.append(round(float((np.bincount(z - z.min(), a[k]).argmax() + z.min()) / 5), 2))
    return res


def fill(img, mask):
    """What is empty takes the colour of what is around, from near to far."""
    lv = [(img * mask[..., None], mask.astype(np.float32))]
    while lv[-1][0].shape[0] > 1:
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
        k = {'thing': 'dark', 'inox': 'steel', 'spiral': 'steel', 'lamp': 'steel'}.get(m, m)
        return looks.get(m) or looks.get(k) or looks['stone']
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
    glow = next((x for x in looks['glow'].node_tree.nodes if x.type == 'EMISSION'), None)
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
        glow.inputs[1].default_value, bg.inputs[1].default_value, sun.energy, sc.cycles.samples = 16 * sky, sky, s, n
        bpy.ops.object.bake(type='DIFFUSE', pass_filter=flt)
        a = np.empty(SIDE * SIDE * 4, np.float32)
        img.pixels.foreach_get(a)
        res.append(a.reshape(SIDE, SIDE, 4).copy())
        say('luz', 'cielo' if sky else 'sol', res[-1][..., :3][res[-1][..., 3] > 0].mean(0).round(3))
    np.savez(S + ROOM + '.raw.npz', sky=res[0].astype(np.float16), sun=res[1].astype(np.float16))


{'unfold': unfold, 'bake': bake, 'finish': finish}[STAGE]()
