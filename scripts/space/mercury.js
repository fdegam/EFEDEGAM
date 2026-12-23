import * as THREE from "three";

/**
 * EFEDEGAM in liquid mercury, behind the Modulor. When the ball of the
 * entrance bursts, some motes of its light stay in the air. They drift to
 * the edges of the screen and melt: mercury grows from the corners like a
 * baroque creeper (curls, thorns, webs of bone). Then slow columns come down
 * and rise like in a lava lamp, unbroken, and melt together into the word.
 * When the camera rushes in, it all lets go.
 *
 * Every rope is a row of soft blobs. They are added up in a small buffer
 * (height and slope of the liquid at each pixel), so whatever touches melts
 * together by itself. A second pass turns that into metal: a mirror of this
 * same room (its tubes, its carpet, the archive, the person of light), with
 * a faint blue from the liquid ball on it.
 *
 * Everything is a function of the time: it can be stopped at any instant.
 */
export const MERCURY = {
  motes: 120, // ms of the entrance: light left in the air by the burst…
  start: 1500, // …it melts, and the creeper grows from the corners…
  word: 2900, // …the columns set off…
  closed: 6400, // …the word is whole…
  loose: 7750, // …the rush makes it let go…
  gone: 8700, // …and the camera is through it
};
const PLANE = 2.72; // z, in metres: right behind the figure (z = 3.35)
const HEIGHT = 1.02; // of the middle of the word
const THICK = 0.088; // radius of a stroke, for letters 1 unit wide

/*
 * The letters: [x, y, thickness] along each stroke, 1 unit high. Drawn for
 * this, by hand: full bodies, and blades that end in a point. The `spurs` are
 * more points, that shoot out of the body as the letter closes.
 */
const LETTERS = {
  E: { width: 0.78, strokes: [
    [[0.88, 1.04, 0.16], [0.68, 0.95, 0.72], [0.44, 0.9, 0.9], [0.2, 0.86, 1.3], [0.1, 0.66, 1.5], [0.13, 0.47, 1.0], [0.09, 0.26, 1.6], [0.26, 0.09, 1.4], [0.52, 0.05, 0.9], [0.74, 0.1, 0.62], [0.93, 0.27, 0.16]],
    [[0.12, 0.47, 0.9], [0.32, 0.5, 0.62], [0.5, 0.48, 0.95], [0.72, 0.38, 0.16]],
  ], spurs: [[[0.16, 0.86, 1.1], [0.02, 0.98, 0.6], [-0.13, 1.13, 0.14]], [[0.14, 0.14, 1.1], [0.0, 0.03, 0.6], [-0.15, -0.12, 0.14]]] },
  F: { width: 0.74, strokes: [
    [[0.9, 1.08, 0.16], [0.68, 0.96, 0.8], [0.44, 0.9, 0.9], [0.2, 0.85, 1.35], [0.11, 0.62, 1.5], [0.14, 0.4, 0.95], [0.11, 0.17, 1.5], [0.06, -0.03, 0.8], [-0.02, -0.24, 0.16]],
    [[0.13, 0.45, 0.9], [0.32, 0.49, 0.62], [0.5, 0.46, 1.0], [0.7, 0.34, 0.16]],
  ], spurs: [[[0.16, 0.86, 1.1], [0.02, 0.98, 0.6], [-0.13, 1.13, 0.14]]] },
  D: { width: 0.8, strokes: [
    [[0.12, 0.9, 1.2], [0.14, 0.62, 0.95], [0.11, 0.34, 1.3], [0.13, 0.08, 1.2]],
    [[0.12, 0.9, 1.0], [0.36, 0.95, 0.9], [0.63, 0.82, 1.45], [0.76, 0.52, 1.15], [0.66, 0.2, 1.7], [0.39, 0.04, 0.95], [0.13, 0.08, 1.0]],
  ], spurs: [[[0.14, 0.88, 1.1], [0.0, 1.0, 0.6], [-0.15, 1.14, 0.14]], [[0.15, 0.12, 1.1], [0.0, 0.0, 0.6], [-0.15, -0.14, 0.14]]] },
  G: { width: 0.84, strokes: [
    [[0.95, 1.05, 0.16], [0.76, 0.9, 0.95], [0.52, 0.95, 0.9], [0.27, 0.88, 1.3], [0.1, 0.6, 1.6], [0.13, 0.28, 1.5], [0.32, 0.06, 1.35], [0.58, 0.06, 1.0], [0.77, 0.22, 1.5], [0.72, 0.42, 0.95], [0.54, 0.46, 0.62], [0.35, 0.38, 0.16]],
  ], spurs: [[[0.76, 0.34, 1.0], [0.88, 0.45, 0.5], [1.0, 0.6, 0.14]], [[0.76, 0.2, 1.1], [0.86, 0.03, 0.55], [0.96, -0.14, 0.14]]] },
  A: { width: 0.88, strokes: [
    [[-0.17, -0.16, 0.16], [0.03, 0.03, 1.3], [0.17, 0.32, 1.05], [0.29, 0.64, 0.95], [0.43, 0.95, 1.3], [0.56, 0.64, 1.05], [0.68, 0.32, 1.2], [0.83, 0.03, 1.5], [1.07, -0.16, 0.16]],
    [[0.17, 0.27, 0.8], [0.42, 0.3, 0.55], [0.68, 0.27, 0.8]],
  ], spurs: [[[0.43, 0.95, 1.2], [0.4, 1.1, 0.6], [0.34, 1.27, 0.14]]] },
  M: { width: 0.98, strokes: [
    [[-0.12, -0.18, 0.16], [0.06, 0.05, 1.4], [0.08, 0.42, 0.95], [0.16, 0.86, 1.5], [0.33, 0.6, 0.9], [0.49, 0.28, 1.4], [0.65, 0.6, 0.9], [0.83, 0.88, 1.5], [0.91, 0.42, 0.95], [0.94, 0.05, 1.4], [1.14, -0.18, 0.16]],
  ], spurs: [[[0.16, 0.88, 1.2], [0.06, 1.02, 0.6], [-0.05, 1.18, 0.14]], [[0.84, 0.88, 1.2], [0.93, 1.02, 0.6], [1.05, 1.18, 0.14]], [[0.49, 0.28, 1.1], [0.5, 0.14, 0.55], [0.52, -0.03, 0.14]]] },
};
const WORD = [..."EFEDEGAM"];
const GAP = 0.14;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => ((v = clamp01(v)), v * v * (3 - 2 * v));
/** The same dice every time: the title is always the same one. */
function dice(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
/** Soft noise along a line, −1…1. */
const ripple = (v) => 0.5 * Math.sin(v) + 0.3 * Math.sin(v * 2.17 + 1.3) + 0.2 * Math.sin(v * 3.71 + 4.1);

/** A smooth curve through `points`, as `n + 1` evenly spaced [x, y, thickness]. */
function trace(points, n) {
  const at = (i) => points[Math.min(points.length - 1, Math.max(0, i))];
  const axes = points[0].map((_, i) => i);
  const dense = [];
  for (let i = 0; i < points.length - 1; i++)
    for (let k = 0; k < 24; k++) {
      const t = k / 24,
        [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      dense.push(axes.map((x) => 0.5 * (2 * b[x] + (c[x] - a[x]) * t + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * t * t + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * t * t * t)));
    }
  dense.push(at(points.length - 1));
  const far = [0];
  for (let i = 1; i < dense.length; i++) far.push(far[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const length = far.at(-1);
  const out = [];
  for (let i = 0, k = 0; i <= n; i++) {
    const want = (length * i) / n;
    while (k < dense.length - 2 && far[k + 1] < want) k++;
    const t = (want - far[k]) / (far[k + 1] - far[k] || 1);
    out.push(axes.map((x) => dense[k][x] + (dense[k + 1][x] - dense[k][x]) * t));
  }
  return { points: out, length };
}

/** The ropes for a view of `half` = [width, height] metres each way from `centre`. */
function layOut(half, centre) {
  const roll = dice(71);
  const letters = WORD.reduce((sum, l) => sum + LETTERS[l].width, 0) + GAP * (WORD.length - 1);
  const wide = Math.min(4.6, half[0] * (half[0] > half[1] ? 1.7 : 1.74));
  const unit = wide / letters;
  // Tall letters; on a phone, where the word is narrow, taller still.
  const tall = Math.min(2.1, Math.max(1.45, (half[1] * 0.5) / unit));
  const spot = (x, [a, b, w]) => [x + a * unit, HEIGHT + (b - 0.5) * unit * tall, w];
  const plump = half[1] > half[0] ? 1.75 : 1; // on a phone the letters are small, the columns not
  const skip = (n) => { while (n--) roll(); }; // the dice of glints that are gone: the drawing stays as approved
  const ropes = [];
  let x = -wide / 2;
  WORD.forEach((name, place) => {
    const { width, strokes, spurs } = LETTERS[name];
    strokes.forEach((stroke, k) => {
      const home = stroke.map((p) => spot(x, p));
      const [sx, sy] = home[0];
      skip(2);
      // Columns, like in a lava lamp: by turns from above and from below.
      const up = (place + k) % 2 === 0 ? 1 : -1;
      const from = [sx * 1.08 + (roll() - 0.5) * unit * 0.5, centre[1] + up * half[1] * 1.12];
      const dx = home[1][0] - sx,
        dy = home[1][1] - sy,
        away = Math.hypot(dx, dy) || 1,
        reach = Math.hypot(from[0] - sx, from[1] - sy);
      // It sways on the way, and arrives in the direction of the stroke.
      const before = [sx - (dx / away) * reach * 0.16, sy - (dy / away) * reach * 0.16];
      const wind = (t, wide) => {
        const px = from[0] + (before[0] - from[0]) * t,
          py = from[1] + (before[1] - from[1]) * t,
          nx = -(before[1] - from[1]) / reach,
          ny = (before[0] - from[0]) / reach;
        return [px + nx * wide * reach, py + ny * wide * reach];
      };
      const turn = roll() < 0.5 ? 1 : -1;
      const way = trace([from, wind(0.3, 0.07 * turn), wind(0.66, -0.07 * turn), before, home[0].slice(0, 2)], 90);
      const end = trace(home, 90);
      const thick = THICK * unit;
      ropes.push({
        way,
        end,
        thick,
        fat: (k ? 0.72 : 1) * plump, // the bars are lighter
        lip: half[1] * 0.12, // where it comes into the screen
        // Enough for it never to break into beads, however far it stretches.
        count: Math.ceil(Math.max(end.length / (thick * 0.14), (way.length + end.length) / (thick * 0.26 * plump))),
        delay: roll() * 0.2,
        phase: roll() * 20,
      });
    });
    for (const spur of spurs) {
      const end = trace(spur.map((p) => spot(x, p)), 90);
      skip(1);
      ropes.push({ spur: true, way: { points: end.points, length: 0 }, end, thick: THICK * unit, count: Math.ceil(end.length / (THICK * unit * 0.1)), delay: 0.62 + roll() * 0.14, phase: roll() * 20 });
    }
    x += (width + GAP) * unit;
  });
  return { ropes, unit, tall, wide, total: ropes.reduce((n, r) => n + r.count, 0) };
}

/**
 * The creeper: [x, y, size, weight] and [birth, throw x, throw y, phase] of
 * each of its blobs. Its stems leave the corners, wind up into curls, and
 * throw out branches, thorns, and thin bridges that leave holes, like bone.
 */
function creeper(half, centre, { unit, tall, wide }) {
  const roll = dice(2025);
  const blobs = [],
    life = [];
  const between = (a, b) => a + (b - a) * roll();
  const put = (x, y, size, step, birth) => {
    blobs.push(x, y, size, Math.min(2.9, (2.718 * step) / (size * 1.7725)));
    const lump = 0.8 + 0.4 * ripple(x * 2.3 + y * 1.9);
    life.push(birth, (x - centre[0]) * 0.55 * lump, (y - centre[1]) * 0.55 * lump, roll() * 6.28);
  };
  /** Branches, thorns and bridges along `points` ([x, y, angle, size, birth]). */
  const dress = (points, { length, inside, depth, pace, dense = 1, reach }) => {
    for (let u = between(0.04, 0.1); u < 0.86; u += (between(0.07, 0.15) * 1.1) / dense) {
      const from = Math.floor(u * points.length),
        [px, py, pa, size, at] = points[from];
      const out = roll() < 0.8 ? inside : -inside;
      if (roll() < 0.38) {
        // A thorn: short, bent, sharp.
        branch({ x: px, y: py, a: pa + out * between(0.5, 1.0), length: size * between(4, 7.5), thick: size * 0.8, curl: -out * between(0.5, 1.1), wind: 0, birth: at + 0.12, pace: 1.6, depth: 0 });
        continue;
      }
      const child = branch({
        x: px, y: py, a: pa + out * between(0.3, 0.62), length: (reach ?? length) * between(0.3, 0.52) * (1 - 0.5 * u), thick: size * 0.8,
        curl: (roll() < 0.8 ? out : -out) * between(0.8, 1.15), wind: between(14, 23), birth: at + 0.08, pace: pace * 1.15, depth: depth - 1,
      });
      // Bridges back to the stem: the holes between them are round.
      for (const [near, far] of [[0.03, 0.1], [0.06, 0.2]]) {
        const p = points[Math.min(points.length - 1, from + Math.floor(near * points.length * between(0.8, 1.3)))],
          q = child[Math.min(child.length - 1, Math.floor(far * child.length))];
        const gap = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (gap > size * 9 || gap < size) continue;
        const thin = Math.max(0.0045, size * 0.4),
          n = Math.ceil(gap / (thin * 0.45));
        for (let k = 0; k <= n; k++) {
          const t = k / n,
            sag = Math.sin(t * Math.PI) * gap * 0.16;
          put(p[0] + (q[0] - p[0]) * t + Math.cos(pa) * sag, p[1] + (q[1] - p[1]) * t + Math.sin(pa) * sag, thin * (1 + 0.8 * Math.pow(2 * t - 1, 2)), gap / n, Math.max(p[4], q[4]) + 0.1);
        }
      }
    }
    roll(), roll(); // (the same: two dice of a glint that is gone)
  };
  /** A branch that leaves [x, y] towards `a` and winds up; returns its points. */
  const branch = ({ x, y, a, length, thick, curl, wind = 20, birth, pace, depth }) => {
    const points = [];
    const phase = roll() * 20;
    for (let s = 0; s < length; ) {
      const u = s / length;
      const bead = wind > 8 ? 1.5 * Math.exp(-Math.pow(((u - 1) * length) / (thick * 0.7), 2)) : 0;
      const size = Math.max(0.0045, thick * (0.1 + 0.9 * Math.pow(1 - u, 0.85)) * (1 + 0.22 * ripple(s / (thick * 4) + phase)) + thick * 0.16 * bead);
      const step = Math.max(0.0032, size * 0.42);
      const at = birth + pace * s * (1 - 0.25 * u);
      put(x, y, size, step, at);
      points.push([x, y, a, size, at]);
      a += (curl / length) * (0.8 + wind * Math.pow(u, 3.1)) * step;
      x += Math.cos(a) * step;
      y += Math.sin(a) * step;
      s += step;
    }
    if (depth > 0) dress(points, { length, inside: -Math.sign(curl), depth, pace, dense: depth > 1 ? 1 : 0.7 });
    return points;
  };
  /** A strand of the frame: it runs from `from` to `to`, swaying, with swells and waists. */
  const strand = ({ from, to, sway, waves, phase, thick, birth, pace, inside, dense, reach }) => {
    const points = [];
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]),
      dx = (to[0] - from[0]) / length,
      dy = (to[1] - from[1]) / length;
    const own = roll() * 20;
    const at = (s) => {
      const off = sway * (Math.sin((s / length) * waves * Math.PI + phase) + 0.35 * ripple(s * 5 + own));
      return [from[0] + dx * s - dy * off, from[1] + dy * s + dx * off];
    };
    for (let s = 0; s < length; ) {
      const u = s / length;
      const size = thick * (1 - 0.5 * u) * (1 + 0.55 * ripple(s / (thick * 7) + own)) * Math.min(1, (1 - u) * 9 + 0.15);
      const step = size * 0.4;
      const [x, y] = at(s),
        [nx, ny] = at(s + 0.004);
      const born = birth + pace * s;
      put(x, y, size, step, born);
      points.push([x, y, Math.atan2(ny - y, nx - x), size, born]);
      s += step;
    }
    if (dense) dress(points, { length, inside, depth: 2, pace, dense, reach });
    return points;
  };
  // The frame: from each corner, two strands that cross one another run along
  // both edges to the middle, where they meet those of the next corner.
  const [W, H] = half,
    least = Math.min(W, H),
    body = Math.min(H * 0.03, W * 0.046),
    edge = least * 0.085,
    sway = least * 0.055;
  const first = MERCURY.start / 1000;
  const upright = H > W; // a phone: the word needs the whole width, and the frame opens for it
  for (const [sx, sy, late] of [[-1, 1, 0], [1, -1, 0.1], [1, 1, 0.22], [-1, -1, 0.32]]) {
    const cx = centre[0] + sx * (W - edge),
      cy = centre[1] + sy * (H - edge);
    const turn = sx * sy; // towards the inside of the screen, along the top or bottom
    const birth = first + late,
      pace = 1.9 / Math.max(W, H);
    const across = { from: [cx + sx * edge * 1.6, cy], to: [centre[0] - sx * W * between(0.02, 0.12), cy + sy * edge * 0.2], inside: turn, waves: W > H ? 4.6 : 2.4 },
      along = { from: [cx, cy + sy * edge * 1.6], to: [cx + sx * edge * 0.25, upright ? HEIGHT + sy * unit * tall * 0.86 : centre[1] - sy * H * between(0.02, 0.12)], inside: -turn, waves: W > H ? 2.4 : 4.6 };
    for (const line of [across, along]) {
      const phase = roll() * 6;
      strand({ ...line, sway, phase, thick: body, birth, pace, dense: 1.15, reach: least * 0.72 });
      strand({ ...line, sway: sway * 1.15, phase: phase + 2.5, thick: body * 0.6, birth: birth + 0.16, pace, dense: 0.35, reach: least * 0.4 });
    }
    // And the corner itself: one large curl, the richest of all.
    branch({ x: cx + sx * edge, y: cy + sy * edge, a: (sx > 0 ? Math.PI : 0) + turn * between(0.62, 0.86), length: least * between(0.95, 1.1), thick: body * 1.05, curl: roll() < 0.5 ? turn : -turn, wind: 22, birth: birth + 0.2, pace, depth: 2 });
  }
  // Flourishes of the word itself, out of its first and last letters.
  const end = MERCURY.closed / 1000 - 0.7;
  for (const side of [-1, 1])
    for (const v of [-1, 1])
      branch({
        x: side * wide * 0.462, y: HEIGHT + v * unit * tall * 0.4, a: side > 0 ? Math.PI - v * 1.0 : v * 1.0, length: wide * between(0.4, 0.46), thick: unit * 0.05,
        curl: v * side * 1.25, wind: 15, birth: end, pace: 0.9 / (wide * 0.42), depth: 1,
      });
  return { blobs: new Float32Array(blobs), life: new Float32Array(life) };
}

/** Where a blob is, `far` along its path [way + stroke]. */
function follow(rope, far, out) {
  const { way, end } = rope;
  const on = far < way.length ? way : end;
  const t = clamp01((on === way ? far : far - way.length) / on.length) * 90,
    i = Math.min(89, Math.floor(t)),
    a = on.points[i],
    b = on.points[i + 1];
  out[0] = a[0] + (b[0] - a[0]) * (t - i);
  out[1] = a[1] + (b[1] - a[1]) * (t - i);
}

const FIELD_VERTEX = /* glsl */ `
  attribute vec4 aBlob; // x, y, size, weight
  varying vec2 vAt; varying float vSize, vWeight;
  uniform float uPlane;
  void main() {
    vSize = max(aBlob.z, 1e-4); vWeight = aBlob.w;
    vAt = position.xy * 2.9;
    gl_Position = aBlob.z <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0)
      : projectionMatrix * viewMatrix * vec4(aBlob.xy + vAt * vSize, uPlane, 1.0);
  }`;
const FIELD_FRAGMENT = /* glsl */ `
  varying vec2 vAt; varying float vSize, vWeight;
  void main() {
    float g = vWeight * max(0.0, exp(-dot(vAt, vAt)) - 0.0002);
    gl_FragColor = vec4(g, -2.0 * vAt / vSize * g, g * vSize);
  }`;
/** The creeper needs no work from the processor: it grows on the card. */
const CREEPER_VERTEX = /* glsl */ `
  attribute vec4 aBlob, aLife;
  varying vec2 vAt; varying float vSize, vWeight;
  uniform float uPlane, uTime, uMelt;
  void main() {
    float age = uTime - aLife.x;
    // It arrives as a drop, that settles into the stem.
    float grown = smoothstep(0.0, 0.4, age) * (1.0 + 0.9 * exp(-age * 5.0)) * pow(max(1.0 - uMelt, 0.0), 0.7);
    vSize = max(aBlob.z * grown, 1e-4);
    vWeight = min(2.9 + 2.0 * uMelt, aBlob.w * (1.0 + 1.3 * uMelt * uMelt) / max(grown, 0.3));
    vec2 at = aBlob.xy + 0.0035 * vec2(sin(uTime * 1.9 + aBlob.y * 5.0), cos(uTime * 1.6 + aBlob.x * 5.0)) + aLife.yz * uMelt * uMelt * 2.2;
    vAt = position.xy * 2.9;
    gl_Position = age <= 0.0 || uMelt >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(at + vAt * vSize, uPlane, 1.0);
  }`;
/** What the ball leaves in the air: it flies out, floats, and goes to melt. */
const MOTE_VERTEX = /* glsl */ `
  attribute vec4 aMote; // where it melts, when, phase
  varying vec2 vAt; varying float vLit;
  uniform float uPlane, uTime, uFrom; uniform vec2 uSource;
  void main() {
    vAt = position.xy;
    float t = uTime - uFrom, p = aMote.w, end = aMote.z - uFrom;
    float flown = 1.0 - exp(-max(t, 0.0) * (1.5 + fract(p * 3.7)));
    vec2 away = aMote.xy - uSource, float_ = uSource + away * (0.45 + 0.4 * fract(p * 5.1)) + 0.16 * vec2(sin(p * 9.0), cos(p * 13.0));
    vec2 at = mix(uSource, float_, flown) + 0.05 * flown * vec2(sin(t * 1.3 + p * 6.0), cos(t * 1.1 + p * 4.0));
    float home = smoothstep(end - 0.9, end, t);
    at = mix(at, aMote.xy, home * home * (3.0 - 2.0 * home)) - vec2(0.0, 0.05 * sin(home * 3.14159));
    vLit = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(end, end + 0.35, t)) * (0.55 + 0.45 * sin(t * 7.0 + p * 11.0));
    float size = (0.022 + 0.05 * pow(fract(p * 2.9), 3.0)) * (1.0 + 0.8 * home);
    gl_Position = vLit < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(at + vAt * size, uPlane + 0.02, 1.0);
  }`;
const MOTE_FRAGMENT = /* glsl */ `
  varying vec2 vAt; varying float vLit;
  void main() {
    float r = dot(vAt, vAt), core = exp(-r * 38.0), halo = exp(-r * 5.0) * smoothstep(1.0, 0.6, r);
    gl_FragColor = vec4(mix(vec3(0.25, 0.55, 1.0), vec3(0.95, 0.98, 1.0), clamp(core * 1.6, 0.0, 1.0)), clamp(core * 1.4 + halo * 0.55, 0.0, 1.0) * vLit);
  }`;
/** A small, soft copy of the liquid: its shadow and its glow. */
const SOFT_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap; uniform vec2 uStep; varying vec2 vUv;
  void main() {
    float sum = 0.0, all = 0.0;
    for (int i = -6; i <= 6; i++) {
      float w = exp(-float(i * i) * 0.09);
      sum += w * min(texture2D(uMap, vUv + uStep * float(i)).r, 1.0); all += w;
    }
    gl_FragColor = vec4(sum / all);
  }`;
const METAL_VERTEX = /* glsl */ `
  uniform mat4 uUnproject; varying vec3 vFar;
  void main() {
    vec4 p = uUnproject * vec4(position.xy, 1.0, 1.0);
    vFar = p.xyz / p.w;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;
const METAL_FRAGMENT = /* glsl */ `
  uniform sampler2D uField, uSoft, uRoom; uniform vec2 uRes; uniform vec3 uEye;
  uniform float uPlane, uPower, uTime, uShow;
  varying vec3 vFar;
  // A bay of the room between its joints; from afar they blur, never dotted.
  float bay(float v, float edge) {
    float w = fwidth(v), f = fract(v), e = edge + w * 1.5;
    return mix(smoothstep(0.0, e, f) * smoothstep(0.0, e, 1.0 - f), 1.0 - edge, smoothstep(0.12, 0.4, w));
  }
  // The liquid, smooth between the pixels of its small buffer.
  vec4 liquid(vec2 uv) {
    vec2 s = 0.5 / vec2(textureSize(uField, 0));
    return 0.25 * (texture2D(uField, uv + s) + texture2D(uField, uv - s)
      + texture2D(uField, uv + vec2(s.x, -s.y)) + texture2D(uField, uv + vec2(-s.x, s.y)));
  }
  // What the metal sees from \`p\` towards \`r\`: this room, wall by wall.
  vec3 room(vec3 p, vec3 r) {
    vec3 a = (vec3(-3.39, 0.0, 0.0) - p) / r, b = (vec3(3.39, 2.8, 7.2) - p) / r, m = max(a, b);
    float t = min(m.x, min(m.y, m.z));
    vec3 q = p + r * t, c;
    if (t == m.y && r.y > 0.0) { // the ceiling: 6 × 6 panels of light
      vec2 k = vec2((q.x + 3.39) / 1.13, q.z / 1.2);
      c = mix(vec3(0.10, 0.11, 0.12), vec3(2.1, 2.2, 2.35), bay(k.x, 0.12) * bay(k.y, 0.12));
    } else if (t == m.y) c = vec3(0.060, 0.074, 0.074); // the carpet, silvered
    else if (t == m.z && r.z < 0.0) { // the archive
      vec2 k = vec2(q.x / 0.52 + 0.5, q.y / 0.2333);
      c = vec3(0.50, 0.52, 0.54) * (0.35 + 0.65 * bay(k.x, 0.07) * bay(k.y, 0.12));
    } else if (t == m.z) { // the entrance: near black, and tall lights in it
      c = mix(vec3(0.012, 0.015, 0.022), vec3(0.16, 0.18, 0.22), smoothstep(1.2, 2.7, q.y));
      c += vec3(1.5, 1.6, 1.75) * smoothstep(0.3, 0.2, abs(abs(q.x) - 1.55)) * smoothstep(0.3, 0.5, q.y);
    } else c = mix(vec3(0.03, 0.035, 0.045), vec3(0.85, 0.89, 0.95), smoothstep(0.9, 2.1, q.y)); // the side walls
    c *= uPower;
    // The person of light, a white line standing in front of it.
    vec2 axis = vec2(0.0, 3.35) - p.xz, dir = normalize(r.xz + 1e-5);
    float along = dot(axis, dir), past = length(axis - dir * along);
    float high = p.y + r.y / max(length(r.xz), 1e-3) * along;
    c += vec3(0.75, 0.85, 1.0) * 0.55 * step(0.0, along) * exp(-past * past * 26.0) * smoothstep(0.0, 0.2, high) * smoothstep(2.0, 1.7, high);
    return c;
  }
  void main() {
    vec2 uv = gl_FragCoord.xy / uRes, tall = vec2(uRes.y / uRes.x, 1.0);
    vec4 f = liquid(uv);
    // Its shadow in the air of the room, down and to the right; and its glow.
    float shade = texture2D(uSoft, uv + tall * vec2(-0.012, 0.014)).r * 0.42 * uShow, glow = texture2D(uSoft, uv).r * uShow;
    if (f.r < 0.004 && shade + glow < 0.004) discard;
    // Space gives way around it: the room bends and ripples, and its colours part.
    float near = smoothstep(0.004, 0.75, f.r), radius = f.a / max(f.r, 1e-4);
    vec2 away = -f.gb / max(length(f.gb), 1e-4);
    float ring = 1.0 + 0.55 * sin(near * 11.0 - uTime * 3.2);
    vec2 bend = -away * tall * near * (0.35 * radius + 0.004) * ring;
    vec3 space = vec3(texture2D(uRoom, uv + bend * 0.86).r, texture2D(uRoom, uv + bend).g, texture2D(uRoom, uv + bend * 1.16).b);
    space *= 1.0 - shade * vec3(1.0, 0.98, 0.94);
    space = 1.0 - (1.0 - space) * (1.0 - glow * vec3(0.26, 0.30, 0.38) * (0.8 + 0.2 * sin(uTime * 2.3)));
    if (f.r < 0.25) {
      gl_FragColor = vec4(space, 1.0);
      return;
    }
    vec3 ray = normalize(vFar - uEye);
    vec3 at = uEye + ray * ((uPlane - uEye.z) / ray.z);
    // Its edge, one pixel soft whatever its size.
    float steep = max(length(f.gb), 1e-3), pixel = length(dFdx(at)) + 1e-6;
    float cover = clamp(0.5 + (f.r - 1.0) / (steep * pixel), 0.0, 1.0);
    float size = f.a / f.r, high = sqrt(max(log(max(f.r, 1.0)), 0.004));
    vec2 slope = size * f.gb / (2.0 * f.r * high);
    vec3 n = normalize(vec3(-slope, 1.0));
    // The skin of the liquid is never quite still.
    n.xy += 0.05 * vec2(sin(at.y * 23.0 + uTime * 2.1 + at.x * 9.0), sin(at.x * 19.0 - uTime * 1.7 + at.y * 12.0)) * n.z;
    n = normalize(n);
    vec3 p = at + vec3(0.0, 0.0, size * high);
    float c = clamp(dot(n, -ray), 0.0, 1.0), rim = pow(1.0 - c, 2.0);
    vec3 r = reflect(ray, n);
    r += 1e-4;
    vec3 col = room(p, r) * mix(vec3(0.80, 0.84, 0.90), vec3(1.0), rim);
    // The light of the liquid ball: cold blue, on the edges and in a soft
    // glow from below, stronger while the room is still dark.
    float dark = 1.0 - 0.45 * uPower;
    vec3 blue = vec3(0.30, 0.44, 0.74);
    col += blue * (pow(1.0 - c, 2.0) * 0.42 + pow(max(dot(r, normalize(vec3(-0.45, -0.62, 0.64))), 0.0), 6.0) * 0.16
      + pow(max(dot(r, normalize(vec3(0.75, -0.1, 0.65))), 0.0), 14.0) * 0.2) * dark;
    col += vec3(0.75, 0.88, 1.0) * pow(max(dot(r, normalize(vec3(-0.35, 0.75, 0.55))), 0.0), 60.0) * (0.5 + 1.2 * uPower);
    // Where the light of the ball falls full on it: silver, barely blue.
    float hot = pow(max(dot(r, normalize(vec3(-0.62, -0.28, 0.73))), 0.0), 26.0) + 0.8 * pow(max(dot(r, normalize(vec3(0.55, -0.5, 0.67))), 0.0), 40.0);
    col += vec3(0.34, 0.44, 0.62) * hot * 0.9 + vec3(0.7, 0.74, 0.8) * hot * hot * 0.7;
    col = col * (1.0 + col * 0.12) / (1.0 + col * 0.5); // a camera's shoulder
    col = mix(col, col * col * (3.0 - 2.0 * col), 0.45); // chrome: deep darks, clean whites
    vec3 body = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
    // Here and there it lets the room through, turned over like in a drop.
    vec2 over = uv - n.xy * tall * (0.05 + 0.5 * radius);
    vec3 through = vec3(texture2D(uRoom, over * 1.004).r, texture2D(uRoom, over).g, texture2D(uRoom, over * 0.996).b);
    body = mix(body, through * vec3(0.92, 0.95, 1.0), 0.34 * smoothstep(0.55, 0.95, c));
    gl_FragColor = vec4(mix(space, body, cover), 1.0);
  }`;

/**
 * @param eye     where the camera waits during the entrance (it sets the view's edges)
 * @param source  where the ball bursts: its motes come from there
 */
export function createMercury(renderer, camera, eye, source) {
  const target = new THREE.WebGLRenderTarget(2, 2, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  const soft = [0, 1].map(() => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }));
  const blur = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { uMap: { value: null }, uStep: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: SOFT_FRAGMENT,
    }),
  );
  blur.frustumCulled = false;
  const uniforms = {
    uSoft: { value: soft[1].texture },
    uField: { value: target.texture },
    uRoom: { value: null }, // the room just as it is drawn, to bend it
    uRes: { value: new THREE.Vector2(1, 1) },
    uEye: { value: new THREE.Vector3() },
    uUnproject: { value: new THREE.Matrix4() },
    uPlane: { value: PLANE },
    uPower: { value: 1 },
    uTime: { value: 0 },
    uShow: { value: 1 },
    uMelt: { value: 0 },
    uFrom: { value: MERCURY.motes / 1000 },
    uSource: { value: new THREE.Vector2(source.x, source.y).sub(eye).multiplyScalar((eye.z - PLANE) / (eye.z - source.z)).add(eye) },
  };
  const quad = () => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    return geometry;
  };
  const sprites = (vertexShader, fragmentShader, more) => {
    const mesh = new THREE.Mesh(quad(), new THREE.ShaderMaterial({ uniforms, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, vertexShader, fragmentShader, ...more }));
    mesh.frustumCulled = false;
    return mesh;
  };
  const adding = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
  const field = sprites(FIELD_VERTEX, FIELD_FRAGMENT, adding),
    growth = sprites(CREEPER_VERTEX, FIELD_FRAGMENT, adding),
    motes = sprites(MOTE_VERTEX, MOTE_FRAGMENT);
  const geometry = field.geometry;
  const pool = new THREE.Scene();
  pool.add(growth, field);
  const metal = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: false, // from beyond the walls and from under the carpet
      depthWrite: false,
      toneMapped: false,
      vertexShader: METAL_VERTEX,
      fragmentShader: METAL_FRAGMENT,
    }),
  );
  metal.name = "Mercury_Title";
  metal.frustumCulled = false;
  metal.renderOrder = 3; // over the room, under the figure (4)
  metal.visible = false;
  const size = new THREE.Vector2(),
    clear = new THREE.Color();
  metal.onBeforeRender = () => {
    renderer.getDrawingBufferSize(size);
    let room = uniforms.uRoom.value;
    if (room?.image.width !== size.x || room.image.height !== size.y) {
      room?.dispose();
      room = uniforms.uRoom.value = new THREE.FramebufferTexture(size.x, size.y);
      room.minFilter = room.magFilter = THREE.LinearFilter;
    }
    renderer.copyFramebufferToTexture(room);
  };
  motes.renderOrder = 5; // over everything
  const object = new THREE.Group();
  object.add(metal, motes);
  object.visible = false;

  let plan = null,
    aspect = 0,
    fov = 0,
    blobs = null;
  function prepare() {
    if (plan && camera.aspect === aspect && camera.fov === fov) return;
    ({ aspect, fov } = camera);
    const high = (eye.z - PLANE) * Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    plan = layOut([high * aspect, high], [0, eye.y]);
    blobs = new THREE.InstancedBufferAttribute(new Float32Array(plan.total * 4), 4);
    blobs.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aBlob", blobs);
    geometry.instanceCount = plan.total;
    const grown = creeper([high * aspect, high], [0, eye.y], plan);
    const fill = (mesh, list) => {
      for (const [name, array] of Object.entries(list)) mesh.geometry.setAttribute(name, new THREE.InstancedBufferAttribute(array, 4));
      mesh.geometry.instanceCount = Object.values(list)[0].length / 4;
    };
    fill(growth, { aBlob: grown.blobs, aLife: grown.life });
    const roll = dice(9);
    // A mote for this and that point of the creeper: there it melts, as it is born.
    // Only of the frame: once the word is there, no light is left in the air.
    const born = grown.life.findIndex((at, i) => i % 4 === 0 && at >= MERCURY.closed / 1000 - 0.7);
    const count = (born < 0 ? grown.life.length : born) / 4;
    fill(motes, {
      aMote: Float32Array.from({ length: 220 * 4 }, (_, i) => {
        const k = Math.floor((((Math.floor(i / 4) * 0.618034) % 1) * count)) * 4;
        return [grown.blobs[k], grown.blobs[k + 1], grown.life[k], roll() * 6.28][i % 4];
      }),
    });
  }
  const here = [0, 0],
    next = [0, 0];
  /** Puts every blob where it is `ms` into the entrance; `melt`: 0 whole, 1 undone. */
  function place(ms, melt) {
    const { ropes, unit } = plan;
    const now = (ms - MERCURY.word) / (MERCURY.closed - MERCURY.word);
    const t = ms / 1000;
    let k = 0;
    const put = (x, y, size, weight) => {
      const i = k++ * 4;
      blobs.array[i] = x;
      blobs.array[i + 1] = y;
      blobs.array[i + 2] = size;
      blobs.array[i + 3] = weight;
    };
    for (const rope of ropes) {
      const { way, end, thick, count, delay, phase, fat, lip } = rope;
      const mine = (now - delay) / (0.98 - delay);
      // The head sets off, slow and heavy, and draws the whole stroke; the
      // tail hangs from the edge of the screen a while, and then follows it.
      const head = rope.spur ? 0 : (way.length + end.length) * smooth(mine / 0.86),
        tail = rope.spur ? 0 : way.length * smooth((mine - 0.3) / 0.7);
      const settle = rope.spur ? 1 : smooth((mine - 0.66) / 0.34);
      // A spur is drawn out of the body, a little too far, and springs back.
      const grow = rope.spur && mine > 0 ? 1 - Math.exp(-mine * 6.5) * Math.cos(mine * 8) : 1;
      const long = rope.spur ? end.length * grow : head - tail,
        step = long / count;
      // Stretched, it gets thinner: the liquid is always the same.
      const lean = 0.8 + 0.5 * Math.min(1, (end.length * 1.3) / Math.max(long, 1e-3));
      const held = 1 - smooth(tail / (unit * 0.5)); // to the edge of the screen
      for (let i = 0; i < count; i++) {
        const q = (i + 0.5) / count,
          f = tail + q * long;
        follow(rope, f, here);
        follow(rope, f + thick * 0.1, next);
        const ahead = Math.hypot(next[0] - here[0], next[1] - here[1]) || 1;
        const nx = -(next[1] - here[1]) / ahead,
          ny = (next[0] - here[0]) / ahead;
        // Lava: a fat round head, a neck behind it, slow long swells that
        // travel along the column, and a wide foot while it holds the edge.
        const swell = ripple(f / (unit * 0.26) + phase - t * 1.5);
        const front = (long - q * long) / thick,
          back = (q * long) / thick;
        const bulb = Math.exp(-Math.pow((front - 2.6) / 2.9, 2)),
          foot = held * Math.exp(-Math.pow((f - lip) / (unit * 0.2), 2));
        const lava = fat * lean * (1 + 0.42 * swell) * (1 + 1.5 * bulb + 1.9 * foot) * Math.sqrt(Math.min(1, 0.12 + front / 3)) * (held + (1 - held) * (0.25 + 0.75 * smooth(back / 8)));
        // At rest: as drawn, breathing a little.
        const drawn = end.points[Math.round(q * 90)][2] * (1 + 0.07 * ripple(q * 14 + phase + t * 0.9));
        let size = thick * (rope.spur ? Math.min(1, mine * 5) * drawn : lava + (drawn - lava) * settle);
        // It sways as it closes, less and less.
        const sway = unit * (0.045 * (1 - settle) + 0.004) * ripple(f / (unit * 0.6) + t * 1.3 + phase);
        let x = here[0] + nx * sway * 2,
          y = here[1] + ny * sway * 2;
        if (melt > 0) {
          // Let go: it is drawn outwards in long threads, thinner and thinner.
          const lump = 0.7 + 0.6 * Math.abs(ripple(q * 3 + phase * 3));
          const throwing = melt * melt * lump * 1.5;
          x += (x * 0.9 + ripple(q * 4 + phase) * unit * 0.8) * throwing;
          y += ((y - eye.y) * 0.9 + ripple(q * 3.4 + phase + 2) * unit * 0.8) * throwing;
          size *= Math.pow(1 - melt, 0.7) * (1 + 0.4 * melt * swell);
        }
        const apart = Math.max(step, thick * 0.03) * (1 + 1.6 * melt * melt) / (size * 1.7725);
        put(x, y, mine > 0 ? size : 0, Math.min(2.9, 2.718 * apart));
      }
    }
    blobs.needsUpdate = true;
  }

  // Ready beforehand, for the very buffer it draws on: no hitch when it comes in.
  renderer.setRenderTarget(target);
  renderer.compile(pool, camera);
  renderer.compile(blur, camera);
  renderer.setRenderTarget(null);
  prepare();
  return {
    object,
    get visible() {
      return metal.visible;
    },
    /** Draws the liquid for this frame. Before the room is rendered. */
    update(ms, { power = 1 } = {}) {
      object.visible = ms > MERCURY.motes && ms < MERCURY.gone;
      metal.visible = object.visible && ms > MERCURY.start;
      uniforms.uTime.value = ms / 1000;
      if (!object.visible) return;
      prepare();
      if (!metal.visible) return;
      const melt = clamp01((ms - MERCURY.loose) / (MERCURY.gone - MERCURY.loose));
      uniforms.uMelt.value = melt;
      field.visible = ms > MERCURY.word;
      if (field.visible) place(ms, melt);
      camera.updateMatrixWorld();
      uniforms.uEye.value.setFromMatrixPosition(camera.matrixWorld);
      uniforms.uUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      uniforms.uPower.value = power;
      renderer.getDrawingBufferSize(size);
      uniforms.uRes.value.copy(size);
      // On a fine screen fewer pixels are enough: the edge is worked out later.
      const share = Math.min(1, Math.max(0.6, 1 / renderer.getPixelRatio()));
      const w = Math.max(2, Math.round(size.x * share)),
        h = Math.max(2, Math.round(size.y * share));
      if (target.width !== w || target.height !== h) {
        target.setSize(w, h);
        for (const t of soft) t.setSize(Math.ceil((160 * size.x) / size.y), 160);
      }
      const before = renderer.getRenderTarget(),
        alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.render(pool, camera);
      const { uMap, uStep } = blur.material.uniforms;
      soft.forEach((to, i) => {
        uMap.value = (i ? soft[0] : target).texture;
        uStep.value.set(i ? 0 : 0.0062 * (size.y / size.x), i ? 0.0062 : 0);
        renderer.setRenderTarget(to);
        renderer.render(blur, camera);
      });
      renderer.setRenderTarget(before);
      renderer.setClearColor(clear, alpha);
    },
    /** Its memory goes back once the visitor is in. */
    dispose() {
      object.removeFromParent();
      metal.visible = false;
      for (const mesh of [metal, field, growth, motes, blur]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      for (const t of [target, ...soft]) t.dispose();
      uniforms.uRoom.value?.dispose();
    },
  };
}
