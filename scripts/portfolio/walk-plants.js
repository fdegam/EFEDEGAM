/**
 * The garden of the apiary: tall grass by the boards, ferns, shrubs, some flowers
 * and small trees of several stems. All of it grown here from a few seeds; nothing
 * to download. Up is +z, as in the rest of the monastery.
 */
import * as THREE from "../../vendor/three/build/three.module.min.js";

const TAU = Math.PI * 2;
function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Triangles with what each corner is: `kind` 0 leaf, 1 wood, 2 flower; how much it stirs, and its own tone. */
function sprout() {
  const p = [], n = [], k = [], index = [];
  return {
    p, n, k, index,
    put(x, y, z, nx, ny, nz, kind, stir, tone) {
      p.push(x, y, z);
      n.push(nx, ny, nz);
      k.push(kind, stir, tone);
      return p.length / 3 - 1;
    },
    /** A leaf from a place, along a direction: folded on its nerve, wide in the middle. */
    leaf(o, d, long, wide, kind, stir, tone, roll = 0) {
      const l = Math.hypot(...d) || 1,
        [x, y, z] = d.map((v) => v / l);
      let s = [-y, x, 0],
        q = Math.hypot(...s);
      s = q < 0.05 ? [1, 0, 0] : s.map((v) => v / q);
      const u = [y * s[2] - z * s[1], z * s[0] - x * s[2], x * s[1] - y * s[0]].map((v) => -v),
        c = Math.cos(roll),
        e = Math.sin(roll),
        side = s.map((v, i) => v * c + u[i] * e),
        up = u.map((v, i) => v * c - s[i] * e),
        at = (a, b, h) => [0, 1, 2].map((i) => o[i] + d[i] / l * long * a + side[i] * wide * b + up[i] * wide * h);
      const add = (a, b, h, lean) => this.put(...at(a, b, h), ...up.map((v, i) => v + side[i] * lean), kind, stir, tone);
      const r = add(0, 0, 0, 0), a = add(0.45, 0.5, 0.22, -0.6), b = add(0.45, -0.5, 0.22, 0.6), t = add(1, 0, -0.15, 0), m = add(0.45, 0, 0, 0);
      index.push(r, a, m, r, m, b, a, t, m, m, t, b);
    },
    /** A stem through several places, thinner at each. */
    stem(path, radius, sides, stir) {
      let last;
      path.forEach(([x, y, z], i) => {
        const [ax, ay, az] = path[Math.max(0, i - 1)],
          [bx, by, bz] = path[Math.min(path.length - 1, i + 1)],
          d = new THREE.Vector3(bx - ax, by - ay, bz - az).normalize(),
          u = new THREE.Vector3(0.3, 1, 0.1).cross(d).normalize(),
          v = d.clone().cross(u),
          ring = [];
        for (let j = 0; j < sides; j++) {
          const a = (j / sides) * TAU,
            w = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)),
            r = radius[i];
          ring.push(this.put(x + w.x * r, y + w.y * r, z + w.z * r, w.x, w.y, w.z, 1, stir * (i / path.length), 0.5));
        }
        if (last) for (let j = 0; j < sides; j++) {
          const q = (j + 1) % sides;
          index.push(last[j], last[q], ring[j], ring[j], last[q], ring[q]);
        }
        last = ring;
      });
    },
    done() {
      return { position: new Float32Array(p), normal: new Float32Array(n), what: new Float32Array(k), index: new Uint16Array(index) };
    },
  };
}

function grass(r, blades) {
  const s = sprout();
  for (let i = 0; i < blades; i++) {
    const a = r() * TAU, off = 0.17 * Math.sqrt(r()), tall = 0.55 + 0.5 * r(), lean = 0.08 + 0.5 * r() * r(), w = 0.006 + 0.005 * r(), tone = r(),
      b = a + (r() - 0.5) * 1.6, x = Math.cos(a) * off, y = Math.sin(a) * off, sx = -Math.sin(b), sy = Math.cos(b);
    let l, m;
    for (let j = 0; j < 4; j++) {
      const t = j / 3, h = tall * (t - 0.18 * lean * t * t), o = lean * tall * t * t, wide = w * (1 - t * 0.55);
      const c = [x + Math.cos(b) * o, y + Math.sin(b) * o, h], stir = t * t;
      if (j === 3) {
        const e = s.put(...c, Math.cos(b) * 0.7, Math.sin(b) * 0.7, 0.7, 0, stir, tone);
        s.index.push(l, m, e);
      } else {
        const e = s.put(c[0] + sx * wide, c[1] + sy * wide, h, sx * 0.5 + Math.cos(b) * 0.6, sy * 0.5 + Math.sin(b) * 0.6, 0.6, 0, stir, tone),
          f = s.put(c[0] - sx * wide, c[1] - sy * wide, h, -sx * 0.5 + Math.cos(b) * 0.6, -sy * 0.5 + Math.sin(b) * 0.6, 0.6, 0, stir, tone);
        if (j) s.index.push(l, m, e, e, m, f);
        [l, m] = [e, f];
      }
    }
  }
  return s;
}
function fern(r, fronds) {
  const s = sprout();
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * TAU + r() * 0.5, long = 0.6 + 0.35 * r(), rise = 0.75 + 0.5 * r(), tone = r(), c = Math.cos(a), d = Math.sin(a), many = 13;
    for (let j = 1; j <= many; j++) {
      const t = j / many, o = long * t, h = long * (rise * t - 1.0 * t * t), size = 0.17 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.12));
      for (const q of [1, -1]) s.leaf([c * o, d * o, 0.04 + h], [c * 0.45 - d * q, d * 0.45 + c * q, -0.25], size, size * 0.3, 0, t * 0.6, tone * 0.6 + 0.4 * t);
    }
    s.stem([0, 0.33, 0.66, 1].map((t) => [c * long * t, d * long * t, 0.04 + long * (rise * t - t * t)]), [0.007, 0.005, 0.004, 0.002], 3, 0.6);
  }
  return s;
}
function shrub(r, leaves, bloom) {
  const s = sprout(), twigs = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + r(), out = 0.25 + 0.35 * r(), up = 0.55 + 0.6 * r();
    const path = [0, 0.4, 0.75, 1].map((t) => [Math.cos(a) * out * t ** 0.8 + 0.05 * (r() - 0.5), Math.sin(a) * out * t ** 0.8 + 0.05 * (r() - 0.5), up * t]);
    s.stem(path, [0.012, 0.009, 0.006, 0.003], 4, 0.35);
    twigs.push(path);
  }
  for (let i = 0; i < leaves; i++) {
    const path = twigs[i % 9], t = 0.7 + 2.3 * Math.sqrt(r()), j = Math.min(2, Math.floor(t)), f = t - j, b = r() * TAU, w = 0.2 * r();
    const o = [0, 1, 2].map((q) => path[j][q] + (path[j + 1][q] - path[j][q]) * f);
    o[0] += Math.cos(b) * w; o[1] += Math.sin(b) * w; o[2] += (r() - 0.4) * 0.2;
    const flower = r() < bloom && t > 2;
    s.leaf(o, [Math.cos(b), Math.sin(b), 0.5 - r()], flower ? 0.04 : 0.06 + 0.05 * r(), flower ? 0.045 : 0.032, flower ? 2 : 0, 0.2 + 0.15 * t, r(), r() * 2 - 1);
  }
  return s;
}
function spikes(r, many) {
  const s = sprout();
  for (let i = 0; i < many; i++) {
    const a = r() * TAU, o = 0.13 * Math.sqrt(r()), lean = 0.12 + 0.25 * r(), h = 0.38 + 0.25 * r(), c = Math.cos(a), d = Math.sin(a), tone = r();
    const at = (t) => [c * (o + lean * t * t), d * (o + lean * t * t), h * t];
    s.leaf([c * o, d * o, 0], [c * 0.6, d * 0.6, 1], 0.2, 0.014, 0, 0.3, tone);
    s.stem([at(0), at(0.6), at(1)], [0.003, 0.0025, 0.002], 3, 0.8);
    for (let j = 0; j < 5; j++) s.leaf(at(0.66 + j * 0.085), [Math.cos(j * 2.4 + a), Math.sin(j * 2.4 + a), 0.9], 0.03, 0.024, 2, 0.8, tone);
  }
  return s;
}
/** Of several stems that open as they rise, like those drawn in the section. */
function tree(r, leaves) {
  const s = sprout(), tips = [];
  const grow = (from, dir, long, radius, depth) => {
    const path = [from], many = depth ? 4 : 3;
    let d = dir;
    for (let i = 1; i <= many; i++) {
      d = [d[0] + (r() - 0.5) * 0.32, d[1] + (r() - 0.5) * 0.32, d[2] + 0.06].map((v) => v);
      const l = Math.hypot(...d);
      path.push(path[i - 1].map((v, j) => v + (d[j] / l) * (long / many)));
    }
    s.stem(path, path.map((_, i) => radius * (1 - (0.45 * i) / many)), depth > 1 ? 6 : 4, 0.12 * (3 - depth));
    if (!depth) return tips.push(path);
    if (depth === 1) tips.push(path);
    const forks = depth === 2 ? 3 : 3;
    for (let i = 0; i < forks; i++) {
      const a = r() * TAU, open = 0.55 + 0.35 * r(), end = path[many - (i > 1 ? 1 : 0)];
      grow(end, [d[0] * 0.6 + Math.cos(a) * open, d[1] * 0.6 + Math.sin(a) * open, 0.75], long * (0.62 + 0.15 * r()), radius * 0.55, depth - 1);
    }
  };
  const stems = 2;
  for (let i = 0; i < stems; i++) {
    const a = (i / stems) * TAU + r();
    grow([Math.cos(a) * 0.08, Math.sin(a) * 0.08, -0.05], [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 1], 1.75, 0.055, 2);
  }
  for (let i = 0; i < leaves; i++) {
    const path = tips[Math.floor(r() * tips.length)], t = 0.8 + r() * (path.length - 1.81), j = Math.floor(t), f = t - j, b = r() * TAU, w = 0.42 * Math.sqrt(r());
    const o = [0, 1, 2].map((q) => path[j][q] + (path[j + 1][q] - path[j][q]) * f + (q < 2 ? [Math.cos(b), Math.sin(b)][q] * w : (r() - 0.5) * 0.5));
    s.leaf(o, [Math.cos(b), Math.sin(b), -0.1 - 0.7 * r()], 0.1 + 0.06 * r(), 0.055, 0, 0.45, r(), r() * 2 - 1);
  }
  return s;
}

/**
 * The plants of `garden`, ready to be drawn.
 */
export function planted(plants, { sun, time }) {
  const group = new THREE.Group(),
    look = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { time, sun: { value: sun } },
      vertexShader: /* glsl */ `
        attribute vec3 what;
        attribute vec4 where, how;
        uniform float time;
        varying vec3 n, at, w3;
        varying vec3 kind;
        varying float own;
        void main() {
          float c = cos(where.w), s = sin(where.w);
          mat2 turn = mat2(c, s, -s, c);
          vec3 p = position * vec3(how.xx, how.y);
          p.xy = turn * p.xy;
          // It leans away from the boards, and the air comes in waves.
          p.xy += how.zw * p.z * p.z;
          vec3 g = where.xyz + p;
          float air = sin(time * .9 + g.x * .8 + g.y * .5) + .5 * sin(time * 2.3 + g.x * 2.1 - g.y * 1.7 + what.z * 6.);
          g.xy += air * what.y * vec2(.022, .015);
          n = vec3(turn * normal.xy, normal.z);
          at = g;
          w3 = position;
          kind = what;
          own = fract(sin(dot(where.xy, vec2(12.99, 78.2))) * 43758.5);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(g, 1.);
          n = mat3(modelMatrix) * n;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 sun;
        varying vec3 n, at, w3, kind;
        varying float own;
        void main() {
          vec3 m = normalize(n);
          float wood = step(.5, kind.x) * step(kind.x, 1.5), bloom = step(1.5, kind.x);
          float up = .5 + .5 * m.y, tall = clamp((at.z - 1.9) / 1.1, 0., 1.);
          // Among the leaves, down at the foot, hardly any light comes.
          float open = mix(.10, 1., tall * tall * (3. - 2. * tall)) * mix(.62, 1., clamp((at.z - 2.6) / 3., 0., 1.));
          vec3 deep = mix(vec3(.022, .050, .020), vec3(.060, .115, .030), kind.z);
          deep = mix(deep, mix(vec3(.030, .075, .045), vec3(.105, .130, .032), kind.z), own);
          vec3 c = mix(deep, vec3(.115, .080, .055), wood);
          c = mix(c, mix(vec3(.34, .24, .52), vec3(.80, .74, .62), step(.55, own)), bloom);
          // The skylights above, what goes through a leaf, and the warm lamps.
          float through = (1. - wood) * pow(clamp(1. - abs(dot(m, normalize(cameraPosition - vec3(at.x, at.z, -at.y)))), 0., 1.), 2.);
          vec3 light = vec3(.95, 1., 1.05) * (.35 + .95 * up) * open;
          float beam = .5 + .5 * sin(at.x * 1.3 + at.z * .7) * sin(at.y * 1.1 - at.z * .5);
          light += vec3(1.5, 1.2, .8) * open * smoothstep(.45, .9, beam) * (abs(dot(m, sun)) * .8 + through * .7);
          light += vec3(1., .62, .32) * .32 * exp(-abs(abs(at.y - 55.1) - 1.1) * 1.4) * exp(-max(at.z - 2., 0.) * 1.6);
          gl_FragColor = vec4(c * light * 2.3, 1.);
        }`,
    });
  for (const { position, normal, what, index, where, how } of plants) {
    const g = new THREE.InstancedBufferGeometry();
    for (const [name, data, size] of [["position", position, 3], ["normal", normal, 3], ["what", what, 3]]) g.setAttribute(name, new THREE.BufferAttribute(data, size));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.setAttribute("where", new THREE.InstancedBufferAttribute(where, 4));
    g.setAttribute("how", new THREE.InstancedBufferAttribute(how, 4));
    g.instanceCount = where.length / 4;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
    const mesh = new THREE.Mesh(g, look);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

/**
 * `beds`: where it grows, [x0, y0, x1, y1]; `z`: its height; `keep`: what must stay clear, [x, y, reach].
 * `field`: the bushes outside, [x, y, z, reach]. Gives back the plants, the same plants as
 * points for when one looks from afar, and the bushes, which are always points: all of
 * it plain numbers, so that they can be grown aside.
 */
export function garden({ beds, field, z: ground, keep, side, phone, dots }) {
  const r = dice(7),
    group = [];
  const free = (x, y, reach) => keep.every(([a, b, q]) => Math.hypot(x - a, y - b) > q + reach);
  const points = [], seeds = [];
  const wood = (v) => v * 2 + 1;
  function plant(kinds, spots) {
    kinds.forEach((s, i) => {
      const mine = spots.filter((_, j) => j % kinds.length === i);
      if (!mine.length) return;
      const g = s.done(),
        where = new Float32Array(mine.length * 4),
        how = new Float32Array(mine.length * 4);
      mine.forEach((q, j) => {
        where.set([q.x, q.y, ground - 0.03, q.turn], j * 4);
        how.set([q.wide, q.tall, 0, q.lean ?? 0], j * 4);
        for (let e = 0; e < q.dots * dots; e++) {
          const v = Math.floor(r() * (s.p.length / 3)), c = Math.cos(q.turn), d = Math.sin(q.turn), x = s.p[v * 3] * q.wide, y = s.p[v * 3 + 1] * q.wide, z = s.p[v * 3 + 2] * q.tall;
          points.push(q.x + c * x - d * y, q.y + d * x + c * y + (q.lean ?? 0) * z * z, where[j * 4 + 2] + z);
          seeds.push(s.k[v * 3] === 1 ? wood(Math.floor(r() * 30000)) : Math.floor(r() * 30000) * 2);
        }
      });
      group.push({ ...g, where, how });
    });
  }
  const few = phone ? 0.42 : 1,
    anywhere = (reach) => {
      for (let i = 0; i < 40; i++) {
        const [x0, y0, x1, y1] = beds[r() < 0.5 ? 0 : 1], x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0);
        if (free(x, y, reach)) return [x, y];
      }
      return null;
    };
  // The trees first, apart from one another; each keeps the others off its foot.
  const trees = [];
  for (let i = 0; i < 400 && trees.length < 11; i++) {
    const q = anywhere(0.5);
    if (q && Math.abs(q[1] - side) > 1.9 && trees.every((t) => Math.hypot(t.x - q[0], t.y - q[1]) > 2.7)) trees.push({ x: q[0], y: q[1], turn: r() * TAU, wide: 0.9 + 0.3 * r(), tall: 1 + 0.45 * r(), dots: 420 });
  }
  plant([tree(r, phone ? 900 : 2300), tree(r, phone ? 900 : 2300)], trees);
  const shrubs = [];
  for (let i = 0; i < 700 && shrubs.length < 84 * (phone ? 0.6 : 1); i++) {
    const q = anywhere(0.4);
    if (q && Math.abs(q[1] - side) > 1.75 && shrubs.every((t) => Math.hypot(t.x - q[0], t.y - q[1]) > 0.72)) shrubs.push({ x: q[0], y: q[1], turn: r() * TAU, wide: 0.9 + 0.6 * r(), tall: 0.8 + 0.8 * r(), dots: 60 });
  }
  plant([shrub(r, phone ? 170 : 330, 0), shrub(r, phone ? 170 : 330, 0.12), shrub(r, phone ? 170 : 330, 0)], shrubs);
  const low = (many, near, make) => Array.from({ length: Math.round(many * few) }, () => {
    const q = anywhere(0.12);
    return q && Math.abs(q[1] - side) > near ? make(q) : null;
  }).filter(Boolean);
  plant([fern(r, phone ? 7 : 10), fern(r, phone ? 7 : 10)], low(110, 1.5, ([x, y]) => ({ x, y, turn: r() * TAU, wide: 0.7 + 0.6 * r(), tall: 0.8 + 0.6 * r(), dots: 14 })));
  plant([spikes(r, phone ? 9 : 16)], low(80, 1.35, ([x, y]) => ({ x, y, turn: r() * TAU, wide: 1 + 0.4 * r(), tall: 1 + 0.4 * r(), dots: 6 })));
  // Grass everywhere, and thick along the boards.
  const [x0, , x1] = beds[0], turf = low(430, 1.2, ([x, y]) => ({ x, y, turn: r() * TAU, wide: 1 + 0.5 * r(), tall: 0.6 + 0.6 * r(), dots: 4 }));
  for (let i = 0, many = 420 * few; i < many; i++) {
    const q = i % 2 ? 1 : -1, x = x0 + r() * (x1 - x0), y = side + q * (1.24 + 0.55 * r() * r());
    if (free(x, y, 0.05)) turf.push({ x, y, turn: r() * TAU, wide: 1 + 0.4 * r(), tall: 0.7 + 0.45 * r(), lean: q * 0.12, dots: 4 });
  }
  plant([grass(r, phone ? 26 : 44), grass(r, phone ? 26 : 44), grass(r, phone ? 26 : 44)], turf);
  // The field outside: round bushes in rows, of nothing but points.
  const crop = [], sown = [];
  for (const [x, y, z, wide] of field) {
    const tall = wide * (1.15 + 0.5 * r()), lobes = Array.from({ length: 5 }, () => [r() * TAU, 0.45 + 0.5 * r()]);
    for (let i = 0; i < 210 * dots; i++) {
      const a = r() * TAU, h = r() ** 0.8, bark = r() < 0.1;
      const lobe = lobes.reduce((m, [b, q]) => Math.max(m, q * Math.cos(a - b) ** 2), 0.55);
      const o = bark ? wide * 0.45 * h * r() : wide * (0.72 + 0.4 * lobe) * Math.sqrt(1 - (h * 0.94) ** 2) * (0.72 + 0.32 * r());
      crop.push(x + Math.cos(a) * o, y + Math.sin(a) * o, z + tall * (bark ? h * 0.6 : 0.06 + h * (0.85 + 0.25 * lobe)));
      sown.push(Math.floor(r() * 30000) * 2 + (bark ? 1 : 0));
    }
  }
  const cloud = (p, s) => ({ position: new Float32Array(p), seed: new Float32Array(s) });
  return { plants: group, cloud: cloud(points, seeds), crop: cloud(crop, sown) };
}

/**
 * The garden of the cloister, as in the pictures of the project: tall grass along the boards,
 * shrubs behind it, some in flower, a few trees, and green that hangs from the cornice.
 * Of points and nothing else, like the trees outside.
 * `free`: the soil, a grid of bits (cells of `d` metres from `x`, `y`; `wide` by `deep`); `z`: its height;
 * `edge`: the cornice, [x0, y0, x1, y1] and its height on each side. A flower's seed is from 60000 on.
 */
export function courtyard({ x, y, d, wide, deep, free, z, edge, dots }) {
  const r = dice(23),
    bits = Uint8Array.from(atob(free), (c) => c.charCodeAt(0)),
    soil = (i, j) => i >= 0 && j >= 0 && i < wide && j < deep && (bits[(j * wide + i) >> 3] >> (7 - ((j * wide + i) & 7))) & 1;
  // How far each cell is from the boards and the walls.
  const far = new Float32Array(wide * deep), beds = [];
  for (let j = 0; j < deep; j++) for (let i = 0; i < wide; i++) {
    if (!soil(i, j)) continue;
    let near = 1.6;
    for (let b = -8; b <= 8; b++) for (let a = -8; a <= 8; a++) if (!soil(i + a, j + b)) near = Math.min(near, Math.hypot(a, b) * d);
    far[j * wide + i] = near;
    beds.push(j * wide + i);
  }
  const p = [], seeds = [];
  /** So many points of a plant, over its leaves and its stems. */
  const sow = (s, q, many) => {
    const c = Math.cos(q.turn), e = Math.sin(q.turn), three = s.index.length / 3;
    for (let n = 0; n < many * dots; n++) {
      const t = Math.floor(r() * three) * 3;
      let u = r(), v = r();
      if (u + v > 1) (u = 1 - u), (v = 1 - v);
      const [A, B, C] = [s.index[t] * 3, s.index[t + 1] * 3, s.index[t + 2] * 3], at = (k) => s.p[A + k] + (s.p[B + k] - s.p[A + k]) * u + (s.p[C + k] - s.p[A + k]) * v,
        X = at(0) * q.wide, Y = at(1) * q.wide, kind = s.k[A];
      p.push(q.x + c * X - e * Y, q.y + e * X + c * Y, (q.z ?? z) + at(2) * q.tall);
      seeds.push(kind === 2 ? 60000 + Math.floor(r() * 2500) * 2 : Math.floor(r() * 29000) * 2 + (kind === 1 ? 1 : 0));
    }
  };
  const place = (many, from, to, apart, size) => {
    const out = [];
    for (let k = 0; k < many * 30 && out.length < many; k++) {
      const cell = beds[Math.floor(r() * beds.length)];
      if (far[cell] < from || far[cell] > to) continue;
      const q = { x: x + ((cell % wide) + r()) * d, y: y + (Math.floor(cell / wide) + r()) * d, turn: r() * TAU, ...size() };
      if (out.every((t) => Math.hypot(t.x - q.x, t.y - q.y) > apart)) out.push(q);
    }
    return out;
  };
  const kinds = (make, spots, many) => spots.forEach((q, i) => sow(make[i % make.length], q, many));
  const bushes = place(92, 0.45, 9, 0.85, () => ({ wide: 0.95 + 0.5 * r(), tall: 0.8 + 0.8 * r() }));
  kinds([tree(r, 1700), tree(r, 1700)], place(6, 1.2, 9, 4.6, () => ({ wide: 1 + 0.25 * r(), tall: 1.05 + 0.3 * r() })), 9000);
  kinds([shrub(r, 520, 0), shrub(r, 520, 0), shrub(r, 520, 0)], bushes, 950);
  // Flowers in bunches at the end of some branches, on one shrub in three.
  bushes.forEach((q, i) => {
    if (i % 3) return;
    for (let k = 0; k < 9; k++) {
      const a = r() * TAU, out = (0.2 + 0.4 * r()) * q.wide, up = (0.62 + 0.42 * r()) * q.tall, long = 0.12 + 0.1 * r();
      for (let n = 0; n < 34 * dots; n++) {
        const t = r(), w = 0.035 * (1 - t * 0.7), b = r() * TAU;
        p.push(q.x + Math.cos(a) * (out + t * 0.05) + Math.cos(b) * w, q.y + Math.sin(a) * (out + t * 0.05) + Math.sin(b) * w, z + up + t * long);
        seeds.push(60000 + Math.floor(r() * 2500) * 2);
      }
    }
  });
  // Grass, blade by blade: each one a line of points that bends over at its end.
  const tufts = place(760, 0.12, 0.7, 0.16, () => ({})).concat(place(200, 0.7, 9, 0.4, () => ({})));
  for (const q of tufts) for (let k = 0; k < 17 * Math.sqrt(dots); k++) {
    const a = r() * TAU, off = 0.13 * Math.sqrt(r()), tall = 0.55 + 0.6 * r(), lean = 0.06 + 0.42 * r() * r(), c = Math.cos(a), e = Math.sin(a), own = Math.floor(r() * 29000) * 2, many = 13 * Math.sqrt(dots);
    for (let n = 0; n < many; n++) {
      const t = (n + r() * 0.6) / many, o = off + lean * tall * t * t;
      p.push(q.x + c * o, q.y + e * o, z + tall * (t - 0.2 * lean * t * t));
      seeds.push(own);
    }
  }
  // What hangs from the cornice, thick in some places and none in others: in strings.
  const [x0, y0, x1, y1] = edge, long = [x1 - x0, deep * d, x1 - x0, deep * d];
  for (let k = 0; k < 420; k++) {
    const side = k % 4, a = ((Math.floor(r() * 6) + 0.15 + 0.7 * r() * r()) / 6) * long[side], drop = 0.2 + 1.3 * r() ** 2.4, turn = r() * TAU, sway = 0.05 + 0.08 * r(),
      foot = [[x0 + a, y0], [x1, y0 + a], [x0 + a, y1], [x0, y0 + a]][side], out = [[0, 1], [-1, 0], [0, -1], [1, 0]][side], top = edge[4 + side];
    for (let n = 0; n < 44 * drop * dots + 3; n++) {
      const t = r(), w = 0.045 * r(), b = r() * TAU, off = 0.09 * Math.min(1, t * drop * 5), s = sway * Math.sin(turn + t * drop * 5);
      p.push(foot[0] + out[0] * off + out[1] * s + Math.cos(b) * w, foot[1] + out[1] * off + out[0] * s + Math.sin(b) * w, top + 0.05 - t * drop);
      seeds.push(Math.floor(r() * 29000) * 2);
    }
  }
  return { position: new Float32Array(p), seed: new Float32Array(seeds) };
}
