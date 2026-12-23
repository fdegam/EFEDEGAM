import * as THREE from "three";

/**
 * EFEDEGAM in liquid mercury, behind the Modulor. It comes in from the edges
 * of the screen in ropes that stretch into threads and break into beads, and
 * runs together into the letters; when the camera rushes in, it lets go.
 *
 * Every rope is a row of soft blobs that slides along one path: from beyond
 * the edge to its stroke, and along the stroke to its end. The blobs are
 * added up in a small buffer (height and slope of the liquid at each pixel),
 * so whatever touches melts together by itself. A second pass turns that into
 * metal: a mirror of this same room (its tubes, its carpet, the archive, the
 * person of light), with the blue of the liquid ball on its edges.
 *
 * Everything is a function of the time: it can be stopped at any instant.
 */
export const MERCURY = {
  start: 2500, // ms of the entrance: the first ropes come in…
  closed: 5900, // …the letters are whole…
  loose: 7150, // …the rush makes them let go…
  gone: 8100, // …and the camera is through the drops
};
const PLANE = 2.72; // z, in metres: right behind the figure (z = 3.35)
const HEIGHT = 1.24; // of the middle of the letters
const THICK = 0.066; // radius of a stroke, for letters 1 unit high

/*
 * The letters: [x, y, thickness] along each stroke, 1 unit high. Drawn for
 * this, by hand: threads, drops and pointed tails, on the bones of a letter.
 */
const LETTERS = {
  E: { width: 0.66, strokes: [
    [[0.68, 0.86, 1.5], [0.57, 0.99, 0.75], [0.3, 1.0, 0.42], [0.1, 0.9, 1.05], [0.04, 0.68, 1.55], [0.1, 0.46, 0.7], [0.04, 0.24, 1.05], [0.14, 0.04, 1.5], [0.38, -0.01, 0.62], [0.6, 0.07, 0.42], [0.74, 0.25, 0.22]],
    [[0.08, 0.5, 0.7], [0.26, 0.54, 0.4], [0.45, 0.5, 1.3], [0.56, 0.42, 0.3]],
  ] },
  F: { width: 0.62, strokes: [
    [[0.72, 0.86, 0.25], [0.57, 1.0, 1.25], [0.32, 0.98, 0.45], [0.12, 0.92, 1.1], [0.06, 0.7, 1.55], [0.11, 0.44, 0.65], [0.07, 0.2, 1.25], [0.0, -0.12, 0.22]],
    [[0.09, 0.5, 0.7], [0.27, 0.53, 0.4], [0.45, 0.48, 1.35], [0.52, 0.38, 0.3]],
  ] },
  D: { width: 0.7, strokes: [
    [[-0.04, 1.08, 0.22], [0.09, 0.9, 1.1], [0.07, 0.56, 0.55], [0.11, 0.26, 1.35], [0.07, 0.0, 0.9]],
    [[0.09, 0.92, 0.6], [0.28, 1.0, 0.62], [0.54, 0.87, 1.4], [0.69, 0.56, 0.7], [0.62, 0.24, 1.6], [0.38, 0.03, 0.62], [0.07, 0.0, 0.8]],
  ] },
  G: { width: 0.72, strokes: [
    [[0.7, 0.84, 1.5], [0.57, 0.99, 0.7], [0.32, 0.99, 0.42], [0.11, 0.82, 1.25], [0.04, 0.52, 0.72], [0.11, 0.2, 1.6], [0.32, 0.0, 0.7], [0.56, 0.04, 0.55], [0.72, 0.22, 1.45], [0.69, 0.43, 0.6], [0.48, 0.47, 0.85], [0.32, 0.4, 0.25]],
  ] },
  A: { width: 0.76, strokes: [
    [[-0.05, -0.1, 0.22], [0.09, 0.16, 1.35], [0.2, 0.55, 0.6], [0.31, 0.9, 0.95], [0.39, 1.02, 1.1], [0.47, 0.88, 1.0], [0.56, 0.5, 0.6], [0.66, 0.17, 1.5], [0.83, -0.08, 0.22]],
    [[0.13, 0.3, 0.6], [0.36, 0.26, 0.4], [0.61, 0.33, 0.8]],
  ] },
  M: { width: 0.88, strokes: [
    [[-0.04, -0.1, 0.22], [0.06, 0.18, 1.35], [0.06, 0.6, 0.6], [0.13, 0.97, 1.4], [0.28, 0.7, 0.6], [0.43, 0.34, 1.4], [0.58, 0.7, 0.6], [0.74, 0.98, 1.4], [0.82, 0.6, 0.6], [0.82, 0.18, 1.35], [0.95, -0.09, 0.22]],
  ] },
};
const WORD = ["E", "F", "E", "D", null, "E", "G", "A", "M"]; // null: where the Modulor stands
const GAP = 0.17;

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

/** The ropes and drops for a view of `half` = [width, height] metres each way from `centre`. */
function layOut(half, centre) {
  const roll = dice(71);
  const letters = WORD.filter(Boolean).reduce((sum, l) => sum + LETTERS[l].width, 0) + GAP * 6;
  const wide = Math.min(4.9, half[0] * 1.8);
  const stand = Math.min(0.36, wide * 0.09); // metres left for the figure
  const unit = (wide - stand) / letters;
  const ropes = [];
  let x = -wide / 2;
  WORD.forEach((name, place) => {
    if (!name) return void (x += stand - GAP * unit);
    const { width, strokes } = LETTERS[name];
    strokes.forEach((stroke, k) => {
      const home = stroke.map(([a, b, w]) => [x + a * unit, HEIGHT + (b - 0.5) * unit, w]);
      const [sx, sy] = home[0];
      // Each one from its own edge: the outer letters from the sides, the
      // rest from above and below by turns.
      const side = Math.sign(sx) || 1;
      const outer = Math.abs(sx) > wide * 0.36 && k === 0;
      const up = (place + k) % 2 === 0 ? 1 : -1;
      const from = outer
        ? [centre[0] + side * half[0] * 1.1, centre[1] + half[1] * (roll() * 1.1 - 0.55)]
        : [sx * 1.25 + (roll() - 0.5) * half[0] * 0.7, centre[1] + up * half[1] * 1.12];
      const dx = home[1][0] - sx,
        dy = home[1][1] - sy,
        away = Math.hypot(dx, dy) || 1,
        reach = Math.hypot(from[0] - sx, from[1] - sy);
      // It winds on the way, and arrives in the direction of the stroke.
      const before = [sx - (dx / away) * reach * 0.16, sy - (dy / away) * reach * 0.16];
      const wind = (t, wide) => {
        const px = from[0] + (before[0] - from[0]) * t,
          py = from[1] + (before[1] - from[1]) * t,
          nx = -(before[1] - from[1]) / reach,
          ny = (before[0] - from[0]) / reach;
        return [px + nx * wide * reach, py + ny * wide * reach];
      };
      const turn = roll() < 0.5 ? 1 : -1;
      const way = trace([from, wind(0.28, 0.13 * turn), wind(0.55, -0.11 * turn), wind(0.8, 0.06 * turn), before, home[0].slice(0, 2)], 90);
      const end = trace(home, 90);
      const thick = THICK * unit;
      ropes.push({
        way,
        end,
        thick,
        count: Math.ceil(end.length / (thick * 0.2)),
        delay: outer ? roll() * 0.12 : 0.1 + roll() * 0.3,
        phase: roll() * 20,
        out: [from[0] - before[0], from[1] - before[1]].map((v) => v / reach),
      });
    });
    x += (width + GAP) * unit;
  });
  // Loose drops, that find their way to a stroke and sink into it.
  const drops = Array.from({ length: 64 }, () => {
    const rope = ropes[Math.floor(roll() * ropes.length)];
    const to = rope.end.points[Math.floor(roll() * 90)];
    const angle = roll() * Math.PI * 2;
    const reach = 1.15 / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
    return {
      from: [centre[0] + Math.cos(angle) * reach * half[0], centre[1] + Math.sin(angle) * reach * half[1]],
      to,
      bend: (roll() - 0.5) * 0.7,
      size: unit * (0.02 + 0.045 * roll() * roll()),
      delay: roll() * 0.4,
      phase: roll() * 20,
    };
  });
  return { ropes, drops, unit, total: ropes.reduce((n, r) => n + r.count, 0) + drops.length };
}

/** Where on its path [way + stroke] a blob is; before the edge, it waits outside. */
function follow(rope, far, out) {
  const { way, end } = rope;
  if (far <= 0) {
    out[0] = way.points[0][0] + rope.out[0] * -far;
    out[1] = way.points[0][1] + rope.out[1] * -far;
    return;
  }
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
const METAL_VERTEX = /* glsl */ `
  uniform mat4 uUnproject; varying vec3 vFar;
  void main() {
    vec4 p = uUnproject * vec4(position.xy, 1.0, 1.0);
    vFar = p.xyz / p.w;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;
const METAL_FRAGMENT = /* glsl */ `
  uniform sampler2D uField; uniform vec2 uRes; uniform vec3 uEye;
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
    } else if (t == m.y) c = vec3(0.012, 0.030, 0.020); // the carpet
    else if (t == m.z && r.z < 0.0) { // the archive
      vec2 k = vec2(q.x / 0.52 + 0.5, q.y / 0.2333);
      c = vec3(0.50, 0.52, 0.54) * (0.35 + 0.65 * bay(k.x, 0.07) * bay(k.y, 0.12));
    } else if (t == m.z) c = mix(vec3(0.03, 0.034, 0.042), vec3(0.62, 0.64, 0.68), smoothstep(0.9, 2.5, q.y))
      + vec3(0.9, 0.95, 1.0) * smoothstep(0.32, 0.1, abs(abs(q.x) - 1.5)) * smoothstep(0.2, 0.6, q.y); // the entrance: shade, and two tall lights
    else c = vec3(0.62, 0.64, 0.67) * (0.12 + 0.88 * smoothstep(0.2, 2.4, q.y));
    c *= uPower;
    // The person of light, a white line standing in front of it.
    vec2 axis = vec2(0.0, 3.35) - p.xz, dir = normalize(r.xz + 1e-5);
    float along = dot(axis, dir), past = length(axis - dir * along);
    float high = p.y + r.y / max(length(r.xz), 1e-3) * along;
    c += vec3(0.75, 0.85, 1.0) * 0.55 * step(0.0, along) * exp(-past * past * 26.0) * smoothstep(0.0, 0.2, high) * smoothstep(2.0, 1.7, high);
    return c;
  }
  void main() {
    vec4 f = liquid(gl_FragCoord.xy / uRes);
    if (f.r < 0.25) discard;
    vec3 ray = normalize(vFar - uEye);
    vec3 at = uEye + ray * ((uPlane - uEye.z) / ray.z);
    // Its edge, one pixel soft whatever its size.
    float steep = max(length(f.gb), 1e-3), pixel = length(dFdx(at)) + 1e-6;
    float cover = clamp(0.5 + (f.r - 1.0) / (steep * pixel), 0.0, 1.0);
    if (cover <= 0.0) discard;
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
    vec3 blue = vec3(0.16, 0.42, 1.0);
    col += blue * (pow(1.0 - c, 2.0) * 0.75 + pow(max(dot(r, normalize(vec3(-0.45, -0.62, 0.64))), 0.0), 6.0) * 0.26
      + pow(max(dot(r, normalize(vec3(0.75, -0.1, 0.65))), 0.0), 14.0) * 0.35) * dark;
    col += vec3(0.75, 0.88, 1.0) * pow(max(dot(r, normalize(vec3(-0.35, 0.75, 0.55))), 0.0), 60.0) * (0.5 + 1.2 * uPower);
    col = col * (1.0 + col * 0.12) / (1.0 + col * 0.55); // a camera's shoulder
    gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), cover * uShow);
  }`;

/** @param eye  where the camera waits during the entrance (it sets the view's edges) */
export function createMercury(renderer, camera, eye) {
  const target = new THREE.WebGLRenderTarget(2, 2, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  const uniforms = {
    uField: { value: target.texture },
    uRes: { value: new THREE.Vector2(1, 1) },
    uEye: { value: new THREE.Vector3() },
    uUnproject: { value: new THREE.Matrix4() },
    uPlane: { value: PLANE },
    uPower: { value: 1 },
    uTime: { value: 0 },
    uShow: { value: 1 },
  };
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const field = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { uPlane: uniforms.uPlane },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      vertexShader: FIELD_VERTEX,
      fragmentShader: FIELD_FRAGMENT,
    }),
  );
  field.frustumCulled = false;
  const pool = new THREE.Scene();
  pool.add(field);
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
  }
  const here = [0, 0],
    next = [0, 0];
  /** Puts every blob where it is `ms` into the entrance; `melt`: 0 whole, 1 undone. */
  function place(ms, melt) {
    const { ropes, drops, unit } = plan;
    const now = (ms - MERCURY.start) / (MERCURY.closed - MERCURY.start);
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
      const { way, end, thick, count, delay, phase } = rope;
      const mine = (now - delay) / (0.98 - delay);
      const step = end.length / count;
      // The head sets off first and slides to the end of the stroke; the tail
      // is the last to let go of the edge of the screen.
      const far = (q) => {
        const u = clamp01((mine - (1 - q) * 0.36) / 0.64);
        const eased = u < 1 ? 1 - Math.pow(1 - u, 2.4) * (1 + 1.4 * u) : 1;
        return -0.35 * unit * (1 - eased) + (way.length + q * end.length) * eased - (1 - q) * 0.25 * unit * (1 - eased);
      };
      const settle = smooth((mine - 0.72) / 0.28);
      for (let i = 0; i < count; i++) {
        const q = (i + 0.5) / count,
          f = far(q);
        follow(rope, f, here);
        follow(rope, far(q + 0.5 / count), next);
        const ahead = Math.hypot(next[0] - here[0], next[1] - here[1]) * 2;
        const nx = -(next[1] - here[1]) / (ahead || 1),
          ny = (next[0] - here[0]) / (ahead || 1);
        // Pulled, it thins into a thread, and gathers in beads.
        const pull = Math.max(1, ahead / step);
        const beads = ripple(f / (unit * 0.055) + phase + t * 1.5);
        const thin = Math.pow(pull, -0.42) * (1 + (0.85 - 0.6 * settle) * beads);
        // At rest: as drawn, breathing a little.
        const drawn = end.points[Math.round(q * 90)][2] * (1 + 0.1 * ripple(q * 14 + phase + t * 0.9));
        let size = thick * Math.max(0.16, thin) * (1 + (drawn - 1) * settle);
        // It sways as it closes, less and less.
        const sway = unit * (0.05 * (1 - settle) + 0.006) * ripple(q * 6 + t * 3.2 + phase);
        let x = here[0] + nx * sway * 2,
          y = here[1] + ny * sway * 2;
        if (melt > 0) {
          // Let go: it is thrown outwards, in lumps, and breaks up.
          const lump = 0.6 + 0.8 * Math.abs(ripple(q * 9 + phase * 3));
          const throwing = melt * melt * lump * 1.5;
          x += (x * 0.9 + ripple(q * 13 + phase) * unit * 0.7) * throwing;
          y += ((y - eye.y) * 0.9 + ripple(q * 11 + phase + 2) * unit * 0.7) * throwing;
          size *= Math.pow(1 - melt, 0.7) * (1 - 0.5 * melt * (1 - beads));
        }
        const apart = Math.max(ahead, step * 0.5) / (size * 1.7725);
        put(x, y, mine > 0 ? size : 0, Math.min(2.9, 2.718 * apart));
      }
    }
    for (const drop of drops) {
      const u = clamp01((now - drop.delay) / (0.92 - drop.delay)),
        e = u * u * (3 - 2 * u);
      const { from, to } = drop;
      const bend = Math.sin(e * Math.PI) * drop.bend;
      const x = from[0] + (to[0] - from[0]) * e - (to[1] - from[1]) * bend * 0.4,
        y = from[1] + (to[1] - from[1]) * e + (to[0] - from[0]) * bend * 0.4;
      const alive = u > 0 ? 1 - smooth((u - 0.9) / 0.1) : 0;
      put(x, y, melt > 0 ? 0 : drop.size * alive * (1 + 0.15 * Math.sin(t * 7 + drop.phase)), 2.7);
    }
    blobs.needsUpdate = true;
  }

  const size = new THREE.Vector2(),
    clear = new THREE.Color();
  // Ready beforehand, for the very buffer it draws on: no hitch when it comes in.
  renderer.setRenderTarget(target);
  renderer.compile(pool, camera);
  renderer.setRenderTarget(null);
  prepare();
  return {
    object: metal,
    get visible() {
      return metal.visible;
    },
    /** Draws the liquid for this frame. Before the room is rendered. */
    update(ms, { power = 1 } = {}) {
      metal.visible = ms > MERCURY.start && ms < MERCURY.gone;
      if (!metal.visible) return;
      prepare();
      const melt = clamp01((ms - MERCURY.loose) / (MERCURY.gone - MERCURY.loose));
      place(ms, melt);
      camera.updateMatrixWorld();
      uniforms.uEye.value.setFromMatrixPosition(camera.matrixWorld);
      uniforms.uUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      uniforms.uTime.value = ms / 1000;
      uniforms.uPower.value = power;
      renderer.getDrawingBufferSize(size);
      uniforms.uRes.value.copy(size);
      // Half the pixels are enough for the liquid: its edge is worked out later.
      const w = Math.max(2, Math.round(size.x * 0.6)),
        h = Math.max(2, Math.round(size.y * 0.6));
      if (target.width !== w || target.height !== h) target.setSize(w, h);
      const before = renderer.getRenderTarget(),
        alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.render(pool, camera);
      renderer.setRenderTarget(before);
      renderer.setClearColor(clear, alpha);
    },
    /** Its memory goes back once the visitor is in. */
    dispose() {
      metal.removeFromParent();
      metal.visible = false;
      for (const mesh of [metal, field]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      target.dispose();
    },
  };
}
