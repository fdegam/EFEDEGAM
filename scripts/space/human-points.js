/**
 * The point cloud of the person of light (scripts/space/figure.js), with
 * no dependencies, so it can be computed in a Web Worker while the room
 * downloads (scripts/space/points-worker.js), or on the main thread as a
 * fallback. Deterministic: the same figure on every visit.
 */
// Le Corbusier's Modulor: a 1.83 m man, his navel at 1.13 m (the golden
// section of his height) and his raised hand at 2.26 m, twice the navel.
export const NAVEL = 1.13;
export const REACH = 2.26;

const rand = (() => {
  let s = 1492; // deterministic: the same figure on every visit
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
})();

/* --- signed distance primitives (Inigo Quilez) ------------------------ */
const len = (x, y, z) => Math.hypot(x, y, z);
function ellipsoid(p, c, r) {
  const x = (p[0] - c[0]) / r[0],
    y = (p[1] - c[1]) / r[1],
    z = (p[2] - c[2]) / r[2];
  const k0 = len(x, y, z);
  const k1 = len(x / r[0], y / r[1], z / r[2]);
  return (k0 * (k0 - 1)) / Math.max(k1, 1e-6);
}
/** A rounded cone from `a` to `b`; `f` flattens it from front to back. */
function cone(p, a, b, ra, rb, f = 1) {
  const bx = b[0] - a[0],
    by = b[1] - a[1],
    bz = b[2] - a[2];
  const px = p[0] - a[0],
    py = p[1] - a[1],
    pz = a[2] + (p[2] - a[2]) / f - a[2];
  const h = Math.min(
    1,
    Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)),
  );
  return len(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
}
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/**
 * The Modulor's stance, modelled in the round (it turns): a small head on a
 * long neck, broad shoulders over a narrow waist, one arm raised with the
 * hand open and the thumb apart, the other hanging to the hip, strong legs
 * planted apart with the feet turned out. Metres; +x is the raised arm.
 */
function body() {
  const parts = [];
  const E = (c, r) => parts.push({ kind: "e", c, r });
  const C = (a, b, ra, rb, f = 1) =>
    parts.push({ kind: "c", a: [a[0], a[1], a[2] ?? 0], b: [b[0], b[1], b[2] ?? 0], ra, rb, f });
  E([-0.014, 1.742, 0.006], [0.053, 0.088, 0.074]); // head
  C([-0.018, 1.69], [-0.027, 1.5], 0.041, 0.034); // neck
  C([-0.19, 1.435], [0.11, 1.43], 0.088, 0.09, 0.8); // shoulders
  C([-0.065, 1.38], [-0.015, 1.09], 0.112, 0.08, 0.8); // trunk
  C([0.065, 1.38], [0.035, 1.09], 0.112, 0.08, 0.8);
  C([0.012, 1.1], [0.012, 0.95], 0.095, 0.125, 0.85); // waist to pelvis
  C([-0.07, 0.87], [0.095, 0.87], 0.11, 0.11, 0.9); // hips
  // The hanging arm, bent a little, its hand at the hip.
  C([-0.205, 1.485], [-0.245, 1.39], 0.076, 0.054);
  C([-0.245, 1.39], [-0.21, 1.28], 0.054, 0.04);
  C([-0.212, 1.28], [-0.204, 1.13], 0.045, 0.034);
  C([-0.204, 1.13], [-0.207, 1.03], 0.034, 0.041);
  C([-0.207, 1.03], [-0.165, 0.87, 0.03], 0.041, 0.026);
  // The raised arm: shoulder, elbow, wrist, open hand and thumb.
  C([0.118, 1.505], [0.228, 1.7], 0.074, 0.054);
  C([0.232, 1.7], [0.284, 1.825], 0.054, 0.045);
  C([0.284, 1.83], [0.249, 2.02], 0.045, 0.029);
  C([0.247, 2.02], [0.245, 2.11], 0.031, 0.037, 0.6);
  C([0.245, 2.11], [0.205, 2.224], 0.037, 0.034, 0.6);
  C([0.225, 2.075], [0.137, 2.083], 0.021, 0.015);
  C([0.13, 2.085], [0.125, 2.14], 0.016, 0.013);
  // Legs: heavy thighs, thin knees, full calves; feet turned out.
  C([-0.075, 0.83], [-0.107, 0.62], 0.1, 0.077);
  C([-0.107, 0.62], [-0.107, 0.48], 0.077, 0.049);
  C([-0.108, 0.47], [-0.118, 0.34], 0.05, 0.062);
  C([-0.118, 0.34], [-0.163, 0.2], 0.062, 0.043);
  C([-0.163, 0.2], [-0.178, 0.06], 0.043, 0.036);
  C([-0.172, 0.04, 0.01], [-0.3, 0.02, 0.07], 0.042, 0.018);
  C([0.115, 0.83], [0.162, 0.62], 0.102, 0.08);
  C([0.162, 0.62], [0.192, 0.46], 0.08, 0.044);
  C([0.194, 0.45], [0.208, 0.33], 0.046, 0.063);
  C([0.208, 0.33], [0.244, 0.2], 0.062, 0.037);
  C([0.244, 0.2], [0.25, 0.06], 0.036, 0.034);
  C([0.252, 0.04, 0.01], [0.325, 0.022, 0.07], 0.042, 0.02);
  return parts;
}
function sdf(parts, p) {
  let d = Infinity;
  for (const q of parts) {
    const v =
      q.kind === "e" ? ellipsoid(p, q.c, q.r) : cone(p, q.a, q.b, q.ra, q.rb, q.f);
    d = d === Infinity ? v : smin(d, v, 0.028);
  }
  return d;
}
/**
 * Samples `count` points spread evenly over the skin of the union of
 * `parts`: random points close to it (found through a coarse grid, so few
 * are wasted) are moved onto it along the gradient.
 */
function sampleBody(parts, count, normals = []) {
  const CELL = 0.04,
    BAND = 0.012;
  const cells = [];
  for (let x = -0.36; x < 0.38; x += CELL)
    for (let y = -0.02; y < 2.3; y += CELL)
      for (let z = -0.16; z < 0.18; z += CELL)
        if (Math.abs(sdf(parts, [x, y, z])) < CELL + BAND) cells.push([x, y, z]);
  const out = [];
  const e = 1e-3;
  let guard = count * 20;
  while (out.length < count * 3 && guard--) {
    const cell = cells[Math.floor(rand() * cells.length)];
    const p = cell.map((v) => v + (rand() - 0.5) * CELL);
    let d = sdf(parts, p);
    if (Math.abs(d) > BAND) continue;
    let n = [0, 1, 0];
    for (let k = 0; k < 2; k++) {
      const gx = sdf(parts, [p[0] + e, p[1], p[2]]) - d,
        gy = sdf(parts, [p[0], p[1] + e, p[2]]) - d,
        gz = sdf(parts, [p[0], p[1], p[2] + e]) - d;
      const gl = len(gx, gy, gz) || 1;
      n = [gx / gl, gy / gl, gz / gl];
      for (let i = 0; i < 3; i++) p[i] -= d * n[i];
      d = sdf(parts, p);
    }
    // The navel, the centre of the Modulor, is left open.
    if (Math.hypot(p[0] - 0.01, p[1] - NAVEL) < 0.024 && Math.abs(n[2]) > 0.5) continue;
    if (Math.abs(d) < 0.004 && p[1] > 0) {
      out.push(...p);
      normals.push(...n);
    }
  }
  return out;
}

/**
 * The Modulor made of light: points over the skin and a little below
 * it (so the body reads as a volume), and a halo of faint, wide sparks just
 * outside the silhouette. Layers: 0 body, 1 halo.
 */
export function humanPoints() {
  const parts = body();
  const normals = [];
  const skin = sampleBody(parts, 40000, normals);
  const pts = [];
  const layers = [];
  for (let i = 0; i < skin.length; i += 3) {
    const depth = Math.pow(rand(), 2) * 0.04; // most on the skin, some inside
    for (let k = 0; k < 3; k++) pts.push(skin[i + k] - normals[i + k] * depth);
    layers.push(0);
  }
  const haloNormals = [];
  const halo = sampleBody(parts, 7000, haloNormals);
  for (let i = 0; i < halo.length; i += 3) {
    const out = 0.012 + rand() * 0.05;
    for (let k = 0; k < 3; k++)
      pts.push(halo[i + k] + haloNormals[i + k] * out);
    layers.push(1);
  }
  return { points: new Float32Array(pts), layers: new Float32Array(layers) };
}

