/**
 * What grows in the gardens and by the gate: tall grass, shrubs, some flowers, small trees of
 * several stems and cypresses. All of it grown here from a few seeds, as points; nothing to
 * download. Up is +z, as in the rest of the monastery.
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

/** The bushes of the field: `field`, what each is, [x, y, z, reach]. Of points, round and in rows. */
export function field({ field: rows, dots }) {
  const r = dice(7),
    crop = [], sown = [];
  for (const [x, y, z, wide] of rows) {
    const tall = wide * (1.15 + 0.5 * r()), lobes = Array.from({ length: 5 }, () => [r() * TAU, 0.45 + 0.5 * r()]);
    for (let i = 0; i < 210 * dots; i++) {
      const a = r() * TAU, h = r() ** 0.8, bark = r() < 0.1;
      const lobe = lobes.reduce((m, [b, q]) => Math.max(m, q * Math.cos(a - b) ** 2), 0.55);
      const o = bark ? wide * 0.45 * h * r() : wide * (0.72 + 0.4 * lobe) * Math.sqrt(1 - (h * 0.94) ** 2) * (0.72 + 0.32 * r());
      crop.push(x + Math.cos(a) * o, y + Math.sin(a) * o, z + tall * (bark ? h * 0.6 : 0.06 + h * (0.85 + 0.25 * lobe)));
      sown.push(Math.floor(r() * 30000) * 2 + (bark ? 1 : 0));
    }
  }
  return { position: new Float32Array(crop), seed: new Float32Array(sown) };
}

/**
 * A garden of the monastery (the cloister, the entrance, the apiary), as in the pictures of the
 * project: tall grass along the boards, shrubs behind it, some in flower, a few trees, and, where
 * there is a cornice, green that hangs from it.
 * Of points and nothing else, like the trees outside.
 * `free`: the soil, a grid of bits (cells of `d` metres from `x`, `y`; `wide` by `deep`); `z`: its height;
 * `trees`: how many, how far from boards and walls, how far from one another, their size;
 * `edge`: the cornice, [x0, y0, x1, y1] and its height on each side. A flower's seed is from 60000 on.
 */
export function plot({ x, y, d, wide, deep, free, z, edge, seed, trees: [many, off, apart, size], dots }) {
  const r = dice(seed),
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
  const p = [], seeds = [], fill = (beds.length * d * d) / 158.7; // as much as in the cloister, to the metre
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
  const bushes = place(92 * fill, Math.min(0.45, off), 9, 0.85, () => ({ wide: 0.95 + 0.5 * r(), tall: 0.8 + 0.8 * r() }));
  kinds([tree(r, 1700), tree(r, 1700)], place(many, off, 9, apart, () => ({ wide: size * (1 + 0.25 * r()), tall: 1.05 + 0.3 * r() })), 9000 * size);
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
  const tufts = place(760 * fill, 0.12, 0.7, 0.16, () => ({})).concat(place(200 * fill, 0.7, 9, 0.4, () => ({})));
  for (const q of tufts) for (let k = 0; k < 17 * Math.sqrt(dots); k++) {
    const a = r() * TAU, off = 0.13 * Math.sqrt(r()), tall = 0.55 + 0.6 * r(), lean = 0.06 + 0.42 * r() * r(), c = Math.cos(a), e = Math.sin(a), own = Math.floor(r() * 29000) * 2, many = 13 * Math.sqrt(dots);
    for (let n = 0; n < many; n++) {
      const t = (n + r() * 0.6) / many, o = off + lean * tall * t * t;
      p.push(q.x + c * o, q.y + e * o, z + tall * (t - 0.2 * lean * t * t));
      seeds.push(own);
    }
  }
  // What hangs from the cornice, thick in some places and none in others: in strings.
  const [x0, y0, x1, y1] = edge ?? [], long = [x1 - x0, deep * d, x1 - x0, deep * d];
  for (let k = 0; edge && k < 420; k++) {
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

/**
 * The trees by the gate: `trees`, what each is, its foot [x, y, z], how tall and how wide.
 * A cypress is a bundle of plumes that all go up, close to one another; of points too. What is
 * deeper within, or lower on a plume, gets less light: that goes in what is left of its number.
 */
export function avenue({ trees, dots }) {
  const r = dice(41), p = [], seeds = [];
  const put = (x, y, z, bark, shade) => {
    p.push(x, y, z);
    seeds.push(Math.floor(r() * 29000) * 2 + bark + Math.min(0.48, Math.max(0, shade) * 0.48));
  };
  for (const [kind, x, y, z, tall, wide] of trees) {
    if (kind === "cypress") {
      const lean = [0.02 * (r() - 0.5), 0.02 * (r() - 0.5)], bulge = [r() * TAU, r() * TAU],
        // How far out it goes at each height: slender foot, widest at a third, and a long point.
        out = (h, a) => (wide / 2) * Math.min(1, 0.42 + h * 3.4) * Math.pow(1 - h, 0.66) * 1.16 * (1 + 0.10 * Math.sin(a * 2 + bulge[0] + h * 5) + 0.07 * Math.sin(a * 5 + bulge[1] - h * 9)),
        plumes = Math.round(26 * tall * Math.sqrt(wide));
      for (let k = 0; k < plumes; k++) {
        const h0 = 0.03 + 0.9 * Math.pow(r(), 1.25), a = r() * TAU, long = Math.min((0.10 + 0.09 * r()) * (1.15 - 0.6 * h0) * 1.3, 1.02 - h0), off = 0.82 + 0.26 * r(), thick = wide * (0.075 + 0.05 * r()),
          many = Math.round(1100 * long * dots);
        for (let n = 0; n < many; n++) {
          const t = Math.pow(r(), 0.85), h = h0 + long * t, R = out(Math.min(h, 0.995), a) * off * (0.80 + 0.2 * Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.5)), w = thick * (1 - 0.86 * t) * Math.sqrt(r()), b = r() * TAU,
            ox = Math.cos(a) * R + Math.cos(b) * w, oy = Math.sin(a) * R + Math.sin(b) * w, up = h * tall;
          // Dark where it leaves the trunk and between plumes, clear at its tip.
          put(x + ox + lean[0] * up, y + oy + lean[1] * up, z + up, 0, 0.92 - 0.75 * t - 0.25 * (Math.cos(b - a) * w) / thick);
        }
      }
      // What is within: nothing goes through to the other side.
      for (let n = 0; n < 420 * tall * dots; n++) {
        const h = 0.05 + 0.88 * r(), a = r() * TAU, R = out(h, a) * 0.72 * Math.sqrt(r());
        put(x + Math.cos(a) * R + lean[0] * h * tall, y + Math.sin(a) * R + lean[1] * h * tall, z + h * tall, 0, 1);
      }
      for (let n = 0; n < 200 * dots; n++) {
        const a = r() * TAU, h = r() * 0.07 * tall;
        put(x + Math.cos(a) * 0.045 * wide, y + Math.sin(a) * 0.045 * wide, z + h, 1, 0.2);
      }
    } else {
      // A broad one: many small sprays over an uneven crown, wide below and narrower above, on boughs that fork from a short trunk.
      const skew = [r() * TAU, r() * TAU, r() * TAU],
        out = (h, a) => (wide / 2) * Math.pow(Math.sin(Math.PI * Math.pow(h, 0.62)), 0.55) * (1.02 - 0.42 * h) * (1 + 0.16 * Math.sin(a * 2 + skew[0] + h * 4) + 0.12 * Math.sin(a * 3 - skew[1] + h * 9) + 0.07 * Math.sin(a * 7 + skew[2] - h * 14)),
        foot = 0.2, sprays = 230;
      for (let k = 0; k < sprays; k++) {
        const h = 0.02 + 0.95 * Math.pow(r(), 0.9), a = r() * TAU, deep = 0.55 + 0.45 * Math.sqrt(r()), R = out(h, a) * deep,
          cx = Math.cos(a) * R, cy = Math.sin(a) * R, cz = (foot + (1 - foot) * h) * tall, size = wide * (0.055 + 0.05 * r()), own = 0.2 * r();
        for (let n = 0; n < 330 * dots; n++) {
          const b = r() * TAU, u = 2 * r() - 1, q = size * Math.cbrt(r()) * (1 + 0.5 * r() * r()), e = Math.sqrt(1 - u * u);
          // Its underside, and what is deeper in, gets less light.
          put(x + cx + Math.cos(b) * e * q * 1.25, y + cy + Math.sin(b) * e * q * 1.25, z + cz + u * q * 0.7, 0, 0.62 - 0.32 * u + 0.7 * (1 - deep) + own - 0.25 * h);
        }
        if (k % 5) continue;
        for (let n = 0; n < 60 * dots; n++) {
          const t = r(), w = 0.04 * (1 - 0.8 * t), b = r() * TAU;
          put(x + cx * t * t + Math.cos(b) * w, y + cy * t * t + Math.sin(b) * w, z + 0.14 * tall + (cz - 0.14 * tall) * t, 1, 0.3);
        }
      }
      for (let n = 0; n < 1100 * dots; n++) {
        const t = r(), a = r() * TAU, w = 0.11 - 0.05 * t;
        put(x + Math.cos(a) * w + 0.05 * Math.sin(t * 5), y + Math.sin(a) * w, z + 0.24 * tall * t, 1, 0.2);
      }
    }
  }
  return { position: new Float32Array(p), seed: new Float32Array(seeds) };
}
