import * as THREE from "three";

/**
 * PLANTIMANÍA: an ivy that draws itself.
 *
 * It is made of strokes, like the owner's references: a landscape that frays
 * into ink and lime lines, and one that crumbles into fine contours over
 * black. Stage 1 (drawer opened): the strokes spill out and climb over the
 * neighbouring drawers. Stage 2 (drawer pressed again): they take the whole
 * room, the ceiling tubes burn out one by one as they pass, and what was ink
 * on white becomes light on black; behind the front the strokes thicken into
 * foliage. Then it grows over the camera and settles in the green of the
 * Plantimanía site (#47622f with paper grain), which it opens.
 *
 * Everything is a pure function of one clock, `uTime` (stage 1: 0–4 s, stage
 * 2: 4–14 s). Closing the drawer runs it backwards: the drawing is undrawn
 * and the tubes come back.
 */
export const PLANTIMANIA_URL = "https://fdegam.github.io/Plantimania-a/";
export const PLANTIMANIA_GREEN = "#47622f";
const CELL = 0.07; // metres between knots of the drawing on the room's surfaces
const STAGE1 = { end: 4, radius: 0.95 };
const STAGE2 = { start: 4.2, end: 11 };
const OVERLAY = { start: 10.5, end: 13.3, green: 13.7, leave: 13.75 };
const RETREAT = 1200; // ms

const rand = (() => {
  let s = 20260118;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
})();
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const wild = (k) => [(rand() - 0.5) * k, (rand() - 0.5) * k, (rand() - 0.5) * k];

/** Smooth noise through the room (0–1): where the wood is thick, and where it
    only is a drawing. The same for strokes and foliage, around the corners. */
const lattice = Float32Array.from({ length: 4096 }, rand);
function noise(p, scale) {
  const at = p.map((v) => v * scale + 100),
    c = at.map(Math.floor),
    f = at.map((v, k) => (v - c[k]) ** 2 * (3 - 2 * (v - c[k])));
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    const o = [i & 1, (i >> 1) & 1, i >> 2];
    const value = lattice[((c[0] + o[0]) & 15) + 16 * ((c[1] + o[1]) & 15) + 256 * ((c[2] + o[2]) & 15)];
    sum += value * o.reduce((w, on, k) => w * (on ? f[k] : 1 - f[k]), 1);
  }
  return sum;
}
const thickness = (p) => {
  const v = clamp01((0.62 * noise(p, 1.05) + 0.38 * noise(p, 3.1) - 0.36) / 0.26);
  return v * v * (3 - 2 * v);
};

/* --- the ceiling tubes burn out ---------------------------------------- */
const TUBES = 36;
const BURN = 0.62; // s from the first stutter to dead
/** A tube burning out: it surges, stutters and dies. */
export const BURN_STEPS = [1, 1.25, 0.3, 1.1, 0.1, 0.75, 0.05, 0.4, 0, 0.16, 0, 0];

/* --- where it can grow: a grid over the room's surfaces ----------------- */
// Inner faces of the room (three.js space: archive wall at z≈0, entrance at z=7.2).
const SURFACES = [
  { o: [-3.36, 0.05, 0.017], u: [6.72, 0, 0], v: [0, 2.6, 0], n: [0, 0, 1] }, // archive
  { o: [-3.378, 0.02, 0.05], u: [0, 0, 7.12], v: [0, 2.64, 0], n: [1, 0, 0] }, // left
  { o: [3.378, 0.02, 0.05], u: [0, 0, 7.12], v: [0, 2.64, 0], n: [-1, 0, 0] }, // right
  { o: [-3.36, 0.02, 7.192], u: [6.72, 0, 0], v: [0, 2.64, 0], n: [0, 0, -1] }, // entrance
  { o: [-3.36, 2.665, 0.05], u: [6.72, 0, 0], v: [0, 0, 7.12], n: [0, -1, 0] }, // ceiling
  { o: [-3.36, 0.007, 0.05], u: [6.72, 0, 0], v: [0, 0, 7.12], n: [0, 1, 0] }, // floor
].map((s) => ({
  ...s,
  nu: Math.round(Math.hypot(...s.u) / CELL),
  nv: Math.round(Math.hypot(...s.v) / CELL),
}));
const CEILING = 4,
  FLOOR = 5;
const onSurface = (s, a, b) => [0, 1, 2].map((k) => s.o[k] + s.u[k] * a + s.v[k] * b);
function roomCells() {
  const cells = [];
  SURFACES.forEach((s, surface) => {
    s.first = cells.length;
    for (let j = 0; j < s.nv; j++)
      for (let i = 0; i < s.nu; i++)
        cells.push({
          p: onSurface(s, (i + 0.5 + (rand() - 0.5) * 0.9) / s.nu, (j + 0.5 + (rand() - 0.5) * 0.9) / s.nv),
          n: s.n,
          surface,
        });
  });
  return cells;
}
/** Random-weight shortest paths from the seeds: branches with a fingered front. */
function growthTree(cells, seeds) {
  const reach = CELL * 1.7;
  const key = (x, y, z) => (x + 64) * 65536 + (y + 64) * 256 + (z + 64);
  const at = (p) => p.map((v) => Math.floor(v / reach));
  const grid = new Map();
  cells.forEach((c, i) => {
    const k = key(...at(c.p));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  });
  const dist = new Float64Array(cells.length).fill(Infinity);
  const parent = new Int32Array(cells.length).fill(-1);
  const heap = []; // binary heap of [distance, index]
  const push = (d, i) => {
    let k = heap.push([d, i]) - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0],
      last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ; ) {
        const l = 2 * k + 1,
          r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  for (const [i, d] of seeds) {
    dist[i] = d;
    push(d, i);
  }
  while (heap.length) {
    const [d, i] = pop();
    if (d > dist[i]) continue;
    const p = cells[i].p;
    const [gx, gy, gz] = at(p);
    for (let x = gx - 1; x <= gx + 1; x++)
      for (let y = gy - 1; y <= gy + 1; y++)
        for (let z = gz - 1; z <= gz + 1; z++)
          for (const j of grid.get(key(x, y, z)) ?? []) {
            const q = cells[j].p;
            const len = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
            if (len === 0 || len > reach) continue;
            // Heavy-tailed random cost: some branches race ahead.
            const w = len * (0.7 + Math.pow(rand(), 3) * 4);
            if (d + w < dist[j]) {
              dist[j] = d + w;
              parent[j] = i;
              push(d + w, j);
            }
          }
  }
  return { dist, parent };
}

/* --- textures ----------------------------------------------------------- */
/**
 * A tile of hatching. Red: in which order each stroke is drawn, so foliage
 * can appear stroke by stroke; green: the stroke's own tone.
 */
function hatching() {
  const N = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d");
  g.fillStyle = "rgb(250,128,0)";
  g.fillRect(0, 0, N, N);
  g.lineCap = "round";
  const w = (Math.PI * 2) / N;
  for (let i = 0; i < 15000; i++) {
    const x = rand() * N,
      y = rand() * N;
    // The hand follows a slow, periodic field, and often strays from it.
    const a = 1.1 + 1.3 * Math.sin(x * w + 2 * Math.sin(y * w)) + 0.9 * Math.cos(2 * y * w + x * w) + (rand() - 0.5) * 1.5;
    const len = 14 + 74 * rand() * rand(),
      bend = (rand() - 0.5) * len * 0.9;
    const dx = Math.cos(a) * len,
      dy = Math.sin(a) * len;
    g.strokeStyle = `rgb(${Math.floor(rand() * 245)},${Math.floor(rand() * 255)},0)`;
    g.lineWidth = 1 + 2 * rand() * rand();
    for (const ox of x + len * 1.5 > N ? [0, -N] : x - len * 1.5 < 0 ? [0, N] : [0])
      for (const oy of y + len * 1.5 > N ? [0, -N] : y - len * 1.5 < 0 ? [0, N] : [0]) {
        g.beginPath();
        g.moveTo(x + ox - dx / 2, y + oy - dy / 2);
        g.quadraticCurveTo(x + ox - dy * (bend / len), y + oy + dx * (bend / len), x + ox + dx / 2, y + oy + dy / 2);
        g.stroke();
      }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
/** A tile of wooded hillside seen from afar: crowns, their light and shade. */
function hillside(renderer) {
  const target = new THREE.WebGLRenderTarget(1024, 1024, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    depthBuffer: false,
  });
  target.texture.anisotropy = 4;
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      vec3 hash(vec2 p, float n) { // periodic every n cells
        p = mod(p, n);
        vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + n * 0.013);
        q += dot(q, q.yxz + 33.33);
        return fract((q.xxy + q.yzz) * q.zyx);
      }
      float noise(vec2 p, float n) {
        p *= n; vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i, n).x, hash(i + vec2(1, 0), n).x, f.x), mix(hash(i + vec2(0, 1), n).x, hash(i + vec2(1, 1), n).x, f.x), f.y);
      }
      // Rounded crowns, the nearer ones over those behind: height, seed, light.
      vec3 crowns(vec2 p, float n) {
        p *= n; vec2 i = floor(p), f = fract(p); vec3 best = vec3(-1.0, 0.0, 0.0);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 o = vec2(x, y); vec3 h = hash(i + o, n);
          vec2 d = (o + h.xy - f) / (0.62 + 0.4 * h.z);
          float up = 1.0 - dot(d, d);
          if (up > 0.0) { float z = sqrt(up) * (0.6 + 0.4 * h.z); if (z > best.x) best = vec3(z, h.z, dot(vec3(-d, sqrt(up)), normalize(vec3(-0.45, 0.75, 0.55)))); }
        }
        return best;
      }
      void main() {
        vec2 p = vUv + 0.03 * (vec2(noise(vUv, 23.0), noise(vUv + 0.37, 23.0)) - 0.5);
        p += 0.011 * (vec2(noise(vUv, 91.0), noise(vUv + 0.61, 91.0)) - 0.5);
        vec3 big = crowns(p, 17.0), mid = crowns(p + 0.21, 47.0), leaf = crowns(p + 0.43, 128.0);
        float seed = fract(big.y * 7.3 + mid.y * 0.6);
        vec3 c = mix(vec3(0.17, 0.21, 0.07), vec3(0.41, 0.45, 0.13), seed);       // oak, new leaf
        c = mix(c, vec3(0.09, 0.13, 0.08), step(0.72, fract(big.y * 13.7)));       // pine
        c = mix(c, vec3(0.36, 0.29, 0.21), 0.7 * step(0.86, fract(big.y * 29.1)));  // still bare
        c = mix(c, vec3(0.55, 0.60, 0.17), 0.7 * step(0.86, fract(mid.y * 17.9))); // lime shoots
        c = mix(c, vec3(0.42, 0.25, 0.16), 0.5 * smoothstep(0.72, 0.86, noise(vUv + 0.13, 5.0))); // earth
        float light = 0.3 + 0.42 * max(0.0, big.z) * smoothstep(-0.1, 0.5, big.x) + 0.55 * max(0.0, mid.z);
        light *= 0.55 + 0.75 * max(0.0, leaf.z) * smoothstep(0.0, 0.35, leaf.x);
        light *= 0.8 + 0.4 * noise(vUv, 211.0);
        gl_FragColor = vec4(c * light * 1.3, noise(vUv + 0.71, 4.0) * 0.6 + noise(vUv + 0.29, 11.0) * 0.4);
      }`,
  });
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(before);
  quad.geometry.dispose();
  material.dispose();
  return target.texture;
}

/* --- materials ---------------------------------------------------------- */
// Colours are written as they are seen (sRGB), like ink on the picture.
const FOLIAGE = /* glsl */ `
  uniform sampler2D uHatch, uHill;
  uniform float uRevealPower;
  // By day, the landscape; in the dark it keeps a cold light of its own.
  vec3 foliage(vec2 at) {
    vec3 c = texture2D(uHill, at).rgb;
    float grey = dot(c, vec3(0.3, 0.59, 0.11));
    vec3 night = mix(vec3(grey), c, 0.7) * vec3(0.82, 1.0, 1.02) * 0.95;
    return mix(night, c * 1.05, uRevealPower);
  }`;
const INK = 0,
  GREEN = 1,
  LIME = 2,
  TRACE = 3;

function strokeMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aFrom, aBend, aTo;
      attribute vec4 aPen; // birth, duration, width (m), kind + seed
      uniform float uTime, uRevealPower;
      uniform vec2 uSize;
      varying vec4 vInk;
      varying float vSide;
      vec3 along(vec3 b, vec3 c, float t) { return mix(mix(aFrom, b, t), mix(b, c, t), t); }
      void main() {
        float g = clamp((uTime - aPen.x) / aPen.y, 0.0, 1.0);
        if (g <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        g = 1.0 - (1.0 - g) * (1.0 - g);
        float kind = floor(aPen.w), seed = fract(aPen.w);
        // While it is drawn, the hand trembles: each line is redrawn a little.
        float redraw = floor(uTime * 7.0 + seed * 7.0);
        vec3 shake = (fract(sin(vec3(12.9, 78.2, 37.7) * (seed * 91.0 + redraw)) * 43758.5) - 0.5) * (kind > 2.5 ? 0.0 : 0.012);
        float t = position.x * g;
        vec3 p = along(aBend + shake, aTo + shake * 0.6, t), q = along(aBend + shake, aTo + shake * 0.6, t + 0.02);
        vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.0), b = projectionMatrix * viewMatrix * vec4(q, 1.0);
        if (a.w < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec2 way = (b.xy / max(b.w, 0.05) - a.xy / a.w) * uSize;
        way = length(way) > 1e-4 ? normalize(way) : vec2(1.0, 0.0);
        // Thinner than a pixel, a line gets paler instead.
        float px = aPen.z * projectionMatrix[1][1] * uSize.y * 0.5 / a.w;
        float least = 1.15 * uSize.y / max(uSize.y / 2.0, 700.0);
        float wide = clamp(px, least, 9.0);
        float tip = kind > 2.5 ? 1.0 : 0.35 + 0.65 * sin(3.1416 * pow(position.x, 0.7));
        a.xy += vec2(-way.y, way.x) * position.y * (wide * tip + 1.0) / uSize * a.w;
        vSide = position.y;
        vec3 day, night; float strength = 0.92;
        if (kind < 0.5) { day = mix(vec3(0.04, 0.055, 0.04), vec3(0.17, 0.19, 0.15), seed); night = mix(vec3(0.24, 0.30, 0.34), vec3(0.60, 0.68, 0.74), seed * seed); }
        else if (kind < 1.5) { day = mix(vec3(0.13, 0.19, 0.06), vec3(0.36, 0.44, 0.12), seed); night = mix(vec3(0.20, 0.30, 0.14), vec3(0.50, 0.64, 0.27), seed); }
        else if (kind < 2.5) { day = mix(vec3(0.52, 0.62, 0.10), vec3(0.74, 0.82, 0.24), seed); night = mix(vec3(0.62, 0.76, 0.28), vec3(0.86, 0.95, 0.58), seed); }
        else { day = vec3(0.24, 0.27, 0.29); night = mix(vec3(0.36, 0.42, 0.47), vec3(0.75, 0.82, 0.88), seed * seed); strength = 0.75; }
        vInk = vec4(mix(night, day, smoothstep(0.04, 0.26, uRevealPower)), strength * clamp(px / least, 0.2, 1.0));
        gl_Position = a;
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vInk;
      varying float vSide;
      void main() { gl_FragColor = vec4(vInk.rgb, vInk.a * smoothstep(1.0, 0.35, abs(vSide))); }`,
  });
}
/** Behind the front, the wood itself, appearing stroke by stroke. */
function woodMaterial(uniforms, arrival, tile) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uArrival: { value: arrival }, uTile: { value: tile } },
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${FOLIAGE}
      uniform sampler2D uArrival;
      uniform vec4 uTile;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 at = vUv * uTile.xy + uTile.zw;
        vec2 when = texture2D(uArrival, vUv).rg; // and how thick it gets
        float age = uTime - when.r - 0.35;
        if (age <= 0.0) discard;
        // Seen from afar the strokes blur together: keep them apart.
        vec2 hatch = texture2D(uHatch, at * 1.1, -1.2).rg;
        float order = clamp((hatch.r - 0.5) * 1.35 + 0.5, 0.01, 0.99);
        float cover = (1.0 - exp(-age * 0.95)) * mix(0.16, 1.1, when.g);
        float a = smoothstep(0.0, 0.06, cover - order);
        if (a <= 0.0) discard;
        gl_FragColor = vec4(foliage(at) * (0.6 + 0.8 * hatch.g), a);
      }`,
  });
}
function blossomMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 aAt; // place, birth
      attribute vec2 aLook; // size, seed
      uniform float uTime, uRevealPower;
      varying vec2 vAt; varying float vSeed; varying vec3 vColor;
      void main() {
        float g = clamp((uTime - aAt.w) / 0.5, 0.0, 1.0);
        g = g * (2.0 - g) * (1.0 + 0.35 * sin(g * 3.1416));
        vec4 p = viewMatrix * vec4(aAt.xyz, 1.0);
        float c = cos(aLook.y * 40.0), s = sin(aLook.y * 40.0);
        p.xy += mat2(c, s * (0.5 + 0.5 * aLook.y), -s, c) * position.xy * aLook.x * g;
        vAt = position.xy * 2.0; vSeed = aLook.y;
        vColor = mix(vec3(0.86, 0.93, 1.0), vec3(0.97, 0.97, 0.94), uRevealPower);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vAt; varying float vSeed; varying vec3 vColor;
      void main() {
        float r = length(vAt), a = atan(vAt.y, vAt.x);
        float edge = 0.62 + 0.36 * abs(cos(a * 2.5));
        float in_ = 1.0 - smoothstep(edge - 0.12, edge, r);
        if (in_ <= 0.0) discard;
        float shade = 0.74 + 0.26 * smoothstep(0.1, 0.6, r) - 0.12 * smoothstep(0.75, 1.0, abs(sin(a * 2.5)));
        gl_FragColor = vec4(mix(vec3(0.62, 0.66, 0.30), vColor, smoothstep(0.08, 0.24, r)) * shade, in_);
      }`,
  });
}
/** The last growth, over the camera: from the edges of the screen inwards. */
function screenMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${FOLIAGE}
      uniform float uOver;
      uniform vec2 uSize;
      uniform vec3 uGreen;
      varying vec2 vUv;
      void main() {
        vec2 at = (vUv - 0.5) * uSize / min(uSize.x, uSize.y);
        vec2 edge = min(vUv, 1.0 - vUv) * uSize / min(uSize.x, uSize.y);
        float inwards = min(min(edge.x, edge.y), 0.5) * 2.0;
        float far = texture2D(uHill, at * 0.55 + 0.2).a;
        float age = uOver * 2.5 - inwards * 0.9 - (far - 0.3) * 1.3;
        if (age <= 0.0) discard;
        vec2 near = texture2D(uHatch, at * 0.9).rg, fine = texture2D(uHatch, at * 1.9 + 0.31).rg;
        float order = min(near.r, fine.r * 1.15), cover = age * 1.05;
        float a = smoothstep(0.0, 0.05, cover - order);
        if (a <= 0.0) discard;
        // The first strokes are lines of light and lime; then, the wood.
        float line = 1.0 - smoothstep(0.1, 0.5, age);
        vec3 pen = near.g > 0.6 ? vec3(0.66, 0.78, 0.34) : near.g > 0.3 ? vec3(0.25, 0.35, 0.16) : vec3(0.62, 0.70, 0.75);
        vec3 c = mix(foliage(at * 1.15) * (0.55 + 0.9 * near.g), pen, line * 0.8);
        c = mix(c, uGreen, smoothstep(0.45, 1.0, uOver));
        gl_FragColor = vec4(c, a);
      }`,
  });
}

/**
 * @param scene     three.js scene
 * @param drawer    the PLANTIMANÍA drawer ({ node }) — the ivy comes out of it
 * @param uniforms  shared uniforms providing uRevealPower (room light)
 * @param onBurn    called when a ceiling tube starts to burn out (its sound)
 */
export function createIvy(scene, drawer, uniforms, { renderer, camera, onGreen, onBurn } = {}) {
  const U = {
    uTime: { value: 0 },
    uOver: { value: 0 },
    uSize: { value: new THREE.Vector2(1, 1) },
    uHatch: { value: null },
    uHill: { value: null },
    uGreen: { value: new THREE.Color().setStyle(PLANTIMANIA_GREEN, THREE.LinearSRGBColorSpace) },
    uRevealPower: uniforms.uRevealPower,
  };
  const burnAt = new Float32Array(TUBES).fill(Infinity);
  const burning = new Array(TUBES).fill(1);
  let group = null,
    screen = null,
    count = 0,
    stage = 0, // 0 asleep, 1 drawer, 2 room, 3 green
    t0 = 0,
    from = 0,
    to = 0,
    retreat = null,
    left = false,
    veil = null;

  function build() {
    if (group) return;
    const few = matchMedia("(pointer: coarse)").matches ? 0.55 : 1;
    U.uHatch.value = hatching();
    U.uHill.value = hillside(renderer);
    drawer.node.updateMatrixWorld(true);
    const mouth = drawer.node.getWorldPosition(new THREE.Vector3());
    const cells = roomCells();
    // Seeds: the archive wall around the drawer's opening.
    const seeds = [];
    cells.forEach((c, i) => {
      if (c.surface !== 0) return;
      const dx = Math.abs(c.p[0] - mouth.x),
        dy = Math.abs(c.p[1] - mouth.y);
      if (dx < 0.29 && dy < 0.14 && (dx > 0.2 || dy > 0.07)) seeds.push([i, rand() * 0.12]);
    });
    const { dist, parent } = growthTree(cells, seeds);
    let furthest = 0;
    for (const d of dist) if (isFinite(d)) furthest = Math.max(furthest, d);
    // When the front reaches each knot. The invasion speeds up, like a plague.
    const arrival = Float32Array.from(dist, (d, i) => {
      if (!isFinite(d)) return 99;
      if (cells[i].surface === 0 && d < STAGE1.radius) return 0.7 + (d / STAGE1.radius) * (STAGE1.end - 1.1);
      const k = clamp01((d - STAGE1.radius * 0.8) / (furthest - STAGE1.radius * 0.8));
      return STAGE2.start + Math.pow(k, 0.72) * (STAGE2.end - STAGE2.start);
    });

    // All the wood round the drawer is thick; elsewhere, in patches.
    const thick = Float32Array.from(cells, (c, i) => Math.max(thickness(c.p), c.surface === 0 ? clamp01(1.3 - dist[i] / 0.7) : 0));

    /* The strokes. */
    const pen = { from: [], bend: [], to: [], pen: [] };
    const draw = (a, b, c, birth, time, width, kind) => {
      pen.from.push(...a);
      pen.bend.push(...b);
      pen.to.push(...c);
      pen.pen.push(birth, time, width, kind + rand() * 0.98);
      count++;
    };
    const colour = () => {
      const r = rand();
      return r < 0.52 ? INK : r < 0.86 ? GREEN : LIME;
    };
    // Out of the open drawer, over its front, up and to the sides.
    const lip = mouth.z + 0.36;
    for (let i = 0; i < 620; i++) {
      const x = mouth.x + (rand() - 0.5) * 0.46;
      const a = [x, mouth.y - 0.05 + rand() * 0.1, mouth.z + 0.04 + rand() * 0.3];
      const side = (rand() - 0.5) * 0.7;
      const over = rand() < 0.4; // hanging from the front, or curling up
      const c = over
        ? [x + side * 0.35, mouth.y - 0.05 - rand() * rand() * 0.55, lip + 0.01 + rand() * 0.05]
        : [x + side, mouth.y + 0.08 + rand() * 0.3, mouth.z + 0.04 + rand() * 0.34];
      const b = [(a[0] + c[0]) / 2 + (rand() - 0.5) * 0.1, mouth.y + 0.12 + rand() * 0.2, over ? lip : (a[2] + c[2]) / 2 + 0.05];
      draw(a, b, c, rand() * 1.5, 0.5 + rand() * 0.7, 0.0012 + rand() * 0.0016, colour());
    }
    cells.forEach((cell, i) => {
      const up = parent[i];
      if (up < 0) return;
      const birth = arrival[i];
      const early = birth < STAGE1.end; // near the drawer it is seen from close by
      const p = cell.p,
        q = cells[up].p;
      const way = add(p, q, -1);
      const lift = 0.006 + rand() * rand() * 0.05;
      const off = (v, k) => add(v, cell.n, k);
      // The branch itself, from the knot before to this one.
      if (rand() < 0.8 * few + 0.2)
        draw(off(q, 0.008), off(add(add(q, way, 0.5), wild(0.05)), lift), off(add(p, way, 0.25), 0.008), birth - 0.1, 0.28, rand() < 0.12 ? 0.004 : 0.0018, rand() < 0.75 ? INK : GREEN);
      // Long sweeps along several knots, as with the whole arm.
      if (rand() < (p[2] > 5.4 ? 0.08 : 0.3) * few) {
        let mid = up,
          far = up;
        for (let n = 0, long = 4 + rand() * 9; n < long && parent[far] >= 0; n++) {
          far = parent[far];
          if (n % 2) mid = parent[mid];
        }
        const out = add(way, wild(0.12)).map((v, n) => (cell.n[n] ? 0 : v * (0.6 + rand() * 1.6)));
        draw(off(cells[far].p, 0.01), off(add(cells[mid].p, wild(0.12)), 0.02 + rand() * 0.09), off(add(p, out), 0.01 + rand() * rand() * 0.12), arrival[far], Math.max(0.3, birth - arrival[far] + 0.2), 0.0014 + rand() * 0.0022, colour());
      }
      // And the scribble around it: hatching that follows the branch, or not.
      // Behind the visitor, who looks at the archive, a few are enough.
      const many = (early ? 4.5 : p[2] > 5.4 ? 0.4 : 0.6 + 2.6 * thick[i]) * few;
      for (let k = rand(); k < many; k++) {
        const flat = wild(1).map((v, n) => (cell.n[n] ? 0 : v));
        const long = (early ? 0.03 : 0.06) + (early ? 0.2 : 0.3) * rand() * rand();
        const dir = add(way, flat, 0.09).map((v) => (v / CELL) * long);
        const a = off(add(p, flat, 0.05), 0.004 + rand() * 0.02);
        const c = off(add(a, dir), rand() * rand() * 0.07);
        draw(a, add(add(a, dir, 0.5), wild(long * 0.8)), c, birth + rand() * 0.9, 0.15 + rand() * 0.35, (early ? 0.0008 : 0.0011) + rand() * 0.0016, colour());
      }
      // It hangs from the ceiling and stands on the floor.
      if (cell.surface === CEILING && p[2] < 5.4 && rand() < 0.1 * few) {
        const down = 0.15 + rand() * rand() * 0.95;
        draw(p, add(p, [(rand() - 0.5) * 0.2, -down * 0.6, (rand() - 0.5) * 0.2]), add(p, [(rand() - 0.5) * 0.24, -down, (rand() - 0.5) * 0.24]), birth + rand() * 0.5, 0.6 + down, 0.0022, colour());
      }
      if (cell.surface === FLOOR && p[2] < 5.4 && rand() < 0.4 * few) {
        const high = 0.05 + rand() * rand() * 0.38;
        draw(p, add(p, [(rand() - 0.5) * 0.06, high * 0.7, (rand() - 0.5) * 0.06]), add(p, [(rand() - 0.5) * 0.24, high, (rand() - 0.5) * 0.24]), birth + rand() * 0.7, 0.4 + high, 0.002, rand() < 0.4 ? LIME : colour());
      }
    });
    // Ahead of it all, thin straight traces: contours that turn at right
    // angles, and rectangles inside rectangles, like the drawers.
    const nearest = (s, a, b) =>
      arrival[s.first + Math.min(s.nu - 1, Math.max(0, Math.floor(a * s.nu))) + s.nu * Math.min(s.nv - 1, Math.max(0, Math.floor(b * s.nv)))];
    const line = (s, a, b, c, d, birth) => {
      const p = add(onSurface(s, a, b), s.n, 0.012),
        q = add(onSurface(s, c, d), s.n, 0.012);
      draw(p, add(p, add(q, p, -1), 0.5), q, birth, 0.12 + rand() * 0.15, 0.0014, TRACE);
    };
    SURFACES.forEach((s) => {
      const lu = Math.hypot(...s.u),
        lv = Math.hypot(...s.v);
      for (let i = 0; i < lu * lv * 7 * few; i++) {
        let a = rand(),
          b = rand(),
          birth = Math.max(0.5, nearest(s, a, b) - 0.75 * rand());
        if (birth > 90) continue;
        if (rand() < 0.35) {
          const w = (0.05 + rand() * 0.28) / lu,
            h = (0.03 + rand() * 0.16) / lv;
          for (let r = 0, rings = 1 + rand() * 4; r < rings; r++) {
            const x = Math.max(0, w - (r * 0.014) / lu),
              y = Math.max(0, h - (r * 0.014) / lv);
            if (!x || !y || a + x > 1 || a - x < 0 || b + y > 1 || b - y < 0) break;
            line(s, a - x, b - y, a + x, b - y, birth + r * 0.06);
            line(s, a + x, b - y, a + x, b + y, birth + r * 0.06 + 0.1);
            line(s, a + x, b + y, a - x, b + y, birth + r * 0.06 + 0.2);
            line(s, a - x, b + y, a - x, b - y, birth + r * 0.06 + 0.3);
          }
        } else
          for (let k = 0, turns = 3 + rand() * 8; k < turns; k++) {
            const step = (rand() < 0.5 ? -1 : 1) * (0.02 + 0.4 * rand() * rand());
            const c = k % 2 ? a : clamp01(a + step / lu),
              d = k % 2 ? clamp01(b + step / lv) : b;
            line(s, a, b, c, d, (birth += 0.05));
            (a = c), (b = d);
          }
      }
    });

    group = new THREE.Group();
    group.name = "Plantimania_Ivy";
    const addMesh = (geometry, material, order) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      group.add(mesh);
      return mesh;
    };
    const instanced = (index, position, n) => {
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.setIndex(index);
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
      geometry.instanceCount = n;
      return geometry;
    };
    const per = (array, size) => new THREE.InstancedBufferAttribute(new Float32Array(array), size);
    // One ribbon, bent by the shader into each stroke.
    const PIECES = 6;
    const ribbon = [],
      faces = [];
    for (let i = 0; i <= PIECES; i++) {
      ribbon.push(i / PIECES, -1, 0, i / PIECES, 1, 0);
      if (i) faces.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
    }
    const strokes = instanced(faces, ribbon, count);
    strokes.setAttribute("aFrom", per(pen.from, 3));
    strokes.setAttribute("aBend", per(pen.bend, 3));
    strokes.setAttribute("aTo", per(pen.to, 3));
    strokes.setAttribute("aPen", per(pen.pen, 4));
    const lines = addMesh(strokes, strokeMaterial(U), 3);
    lines.onBeforeRender = (r) => r.getDrawingBufferSize(U.uSize.value);

    /* The wood behind the front, one sheet per surface. */
    SURFACES.forEach((s, si) => {
      const when = new Uint16Array(s.nu * s.nv * 2);
      for (let i = 0; i < s.nu * s.nv; i++) {
        when[2 * i] = THREE.DataUtils.toHalfFloat(arrival[s.first + i]);
        when[2 * i + 1] = THREE.DataUtils.toHalfFloat(thick[s.first + i]);
      }
      const texture = new THREE.DataTexture(when, s.nu, s.nv, THREE.RGFormat, THREE.HalfFloatType);
      texture.minFilter = texture.magFilter = THREE.LinearFilter;
      texture.needsUpdate = true;
      const sheet = new THREE.BufferGeometry();
      const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
      sheet.setAttribute("position", new THREE.Float32BufferAttribute(corners.flatMap(([a, b]) => add(onSurface(s, a, b), s.n, 0.007)), 3));
      sheet.setAttribute("uv", new THREE.Float32BufferAttribute(corners.flat(), 2));
      sheet.setIndex([0, 1, 2, 0, 2, 3]);
      const material = woodMaterial(U, texture, new THREE.Vector4(Math.hypot(...s.u) / 1.7, Math.hypot(...s.v) / 1.7, si * 0.37, si * 0.23));
      material.side = THREE.DoubleSide;
      addMesh(sheet, material, 2);
    });

    /* White blossom along some branches. */
    const at = [],
      look = [];
    for (let i = 0; i < 260 * few; i++) {
      // The first ones near the drawer; the rest, anywhere in sight.
      let k = Math.floor(rand() * (i < 14 ? SURFACES[0].nu * SURFACES[0].nv : cells.length));
      if (i < 14) for (let n = 0; n < 200 && arrival[k] > 2.6; n++) k = Math.floor(rand() * SURFACES[0].nu * SURFACES[0].nv);
      if (cells[k].p[2] > 5.4) continue;
      for (let n = 0, long = 5 + rand() * 9; n < long && k >= 0; n++, k = parent[k])
        for (let m = 0; m < 3; m++) {
          at.push(...add(add(cells[k].p, wild(0.05)), cells[k].n, 0.025 + rand() * 0.05), arrival[k] + 0.7 + rand() * 0.8);
          look.push((arrival[k] < STAGE1.end ? 0.011 : 0.018) + rand() * 0.016, rand());
        }
    }
    const blossom = instanced([0, 1, 2, 0, 2, 3], [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], look.length / 2);
    blossom.setAttribute("aAt", per(at, 4));
    blossom.setAttribute("aLook", per(look, 2));
    addMesh(blossom, blossomMaterial(U), 5);

    screen = addMesh(new THREE.PlaneGeometry(2, 2), screenMaterial(U), 1000);
    screen.visible = false;
    group.visible = false;
    scene.add(group);

    /* The tubes die in the order in which the ivy reaches them: two while it
       is still by its drawer, the last ones a moment before it covers all. */
    const c = SURFACES[CEILING];
    const reached = Array.from({ length: TUBES }, (_, i) => {
      const x = (i % 6) + 0.5,
        z = Math.floor(i / 6) + 0.5;
      return [nearest(c, x / 6, z / 6) + rand() * 1.4, i];
    }).sort((a, b) => a[0] - b[0]);
    reached.forEach(([, i], order) => {
      burnAt[i] = order < 2 ? 2.3 + order * 0.8 : STAGE2.start + 0.5 + Math.pow((order - 2) / (TUBES - 3), 0.8) * 4.3 + rand() * 0.15;
    });

    veil = document.createElement("div");
    veil.className = "ivy-veil";
    veil.setAttribute("aria-hidden", "true");
    document.body.append(veil);
  }
  function play(fromT, toT, now) {
    from = fromT;
    to = toT;
    t0 = now;
  }
  /** Puts the drawing, the tubes and the screen at `t` seconds. */
  function set(t, silent = false) {
    const before = U.uTime.value;
    U.uTime.value = t;
    for (let i = 0; i < TUBES; i++) {
      const k = (t - burnAt[i]) / BURN;
      burning[i] = k <= 0 ? 1 : k >= 1 ? 0 : BURN_STEPS[Math.floor(k * BURN_STEPS.length)];
      if (!silent && before < burnAt[i] && t >= burnAt[i]) onBurn?.(i, BURN * 1000);
    }
    U.uOver.value = clamp01((t - OVERLAY.start) / (OVERLAY.end - OVERLAY.start));
    screen.visible = U.uOver.value > 0;
    veil.style.opacity = String(clamp01((t - OVERLAY.end) / (OVERLAY.green - OVERLAY.end)));
  }
  return {
    get stage() {
      return stage;
    },
    get strokes() {
      return count;
    },
    /** 0–1: how far the invasion has gone (the rest of the room steps back). */
    get taken() {
      return stage >= 2 ? clamp01((U.uTime.value - STAGE2.start) / 3) : 0;
    },
    /** 0–1: how far out of hand it is, from the first shoot to the green (the
        sound follows it; closing the drawer takes it back). */
    get wild() {
      if (!stage) return 0;
      const t = U.uTime.value;
      return t < STAGE1.end ? 0.05 + (0.2 * t) / STAGE1.end : 0.25 + 0.75 * clamp01((t - STAGE1.end) / (OVERLAY.end - STAGE1.end));
    },
    /** The last moment before Plantimanía opens. */
    get ending() {
      return stage >= 2 && U.uTime.value > OVERLAY.leave - 0.35;
    },
    /** Brightness left in each ceiling tube (0–1), for updateLights(). */
    get tubes() {
      return burning;
    },
    /** Builds it and compiles its shaders ahead, so opening does not wait. */
    prepare() {
      if (group) return;
      build();
      group.visible = screen.visible = true;
      const ready = renderer.compileAsync(scene, camera).catch(() => {});
      group.visible = stage > 0;
      screen.visible = false;
      return ready;
    },
    /** Stage 1: the drawer was opened. */
    grow(now, instant = false) {
      build();
      const resume = retreat ? U.uTime.value : 0; // caught while it went back
      retreat = null;
      stage = 1;
      play(resume, STAGE1.end, instant ? now - 1e5 : now);
      group.visible = true;
    },
    /** Stage 2: it takes the whole room. */
    invade(now, instant = false) {
      if (stage !== 1 || retreat) return;
      stage = 2;
      play(U.uTime.value, OVERLAY.leave, instant ? now - 1e5 : now);
      document.body.classList.add("ivy-invasion");
    },
    /** Back into the drawer (closing it during stage 1). */
    retreat(now) {
      if (!group || stage !== 1 || retreat) return;
      retreat = { start: now, from: U.uTime.value };
    },
    /** Advances; returns true while something still moves. */
    update(now) {
      if (!group || stage === 0) return false;
      if (retreat) {
        const k = clamp01((now - retreat.start) / RETREAT);
        set(retreat.from * (1 - k * k * (3 - 2 * k)), true);
        if (k === 1) {
          stage = 0;
          retreat = null;
          group.visible = false;
        }
        return true; // once more at the end, with every tube back
      }
      const t = Math.min(to, from + Math.max(0, now - t0) / 1000);
      const still = t === U.uTime.value && stage === 1;
      set(t, now - t0 > 9e4);
      if (stage === 1) return !still;
      if (t >= OVERLAY.green) stage = 3;
      if (t >= OVERLAY.leave) {
        if (!left) onGreen?.();
        left = true;
        return false;
      }
      return true;
    },
    /** Debug: freeze the ivy timeline at `seconds`. */
    at(seconds) {
      build();
      retreat = null;
      group.visible = true;
      stage = seconds >= STAGE2.start ? 2 : 1;
      document.body.classList.toggle("ivy-invasion", stage === 2);
      from = to = seconds;
      t0 = 0;
      set(seconds, true);
    },
  };
}
