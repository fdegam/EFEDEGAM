import * as THREE from "three";

/**
 * The cursor stirs the clouds of points as a hand stirs smoke. A small real
 * fluid (a grid over the screen, on the processor: ~2 ms, only while it moves)
 * is dragged by the cursor, curls and dies away. Every cell remembers how
 * far the fluid has carried what rests there; the clouds (figure.js,
 * painting.js) read it in their vertex shader with `SMOKE`, so the points
 * travel with the fluid, trail behind in wisps and come slowly home.
 */
const CELLS = 5600;

export const SMOKE = /* glsl */ `
  uniform sampler2D uSmoke;
  uniform vec2 uSmokeView; // aspect of the screen, time
  // Moves a projected point; reach: the farthest it may go, in screen
  // heights; seed 0-1. Returns how stirred the smoke is there.
  float waft(inout vec4 clip, float seed, float reach) {
    if (clip.w <= 0.0) return 0.0;
    vec2 at = clip.xy / clip.w * 0.5 + 0.5, wide = vec2(uSmokeView.x, 1.0);
    if (at.x < -0.1 || at.y < -0.1 || at.x > 1.1 || at.y > 1.1) return 0.0;
    // Neighbours are not carried alike: the cloud frays instead of bending.
    vec2 loose = fract(sin(vec2(seed * 419.2 + 1.3, seed * 733.7 + 4.1)) * 43758.5453) - 0.5;
    vec4 s = texture2D(uSmoke, at + loose * 0.035 / wide);
    vec2 d = s.xy;
    float far = length(d);
    float moved = far / (far + reach);
    vec2 q = at * wide * 8.0;
    float t = uSmokeView.y;
    vec2 wisp = vec2(sin(q.y * 1.7 + t * 0.9 + 1.6 * sin(q.x * 1.1 - t * 0.5)), sin(q.x * 1.9 - t * 0.7 + 1.6 * sin(q.y * 1.3 + t * 0.6)));
    // Most of them hardly give way, so the shape stays; the lightest go far.
    float light = fract(seed * 57.31);
    light = 0.1 + 1.5 * light * light * light;
    d = (d * reach / (far + reach) + (wisp * 0.42 + loose * 0.8) * reach * moved * s.z) * light;
    clip.xy += 2.0 * d / wide * clip.w;
    return min(1.0, s.z);
  }`;

export function createSmoke() {
  let cols = 0,
    rows = 0,
    size = 0, // side of a cell, in screen heights
    u, v, u2, v2, heat, heat2, press, div, curl, dx, dy, texels;
  const uniforms = { uSmoke: { value: null }, uSmokeView: { value: new THREE.Vector2(1, 0) } };
  let time = 0,
    active = false,
    stir = 0,
    now = null, // the cursor
    last = null;
  function build(aspect) {
    rows = Math.round(Math.sqrt(CELLS / aspect));
    cols = Math.round(rows * aspect);
    size = 1 / rows;
    const n = cols * rows;
    [u, v, u2, v2, heat, heat2, press, div, curl, dx, dy] = Array.from({ length: 11 }, () => new Float32Array(n));
    texels = new Uint16Array(n * 4);
    uniforms.uSmoke.value?.dispose();
    const map = new THREE.DataTexture(texels, cols, rows, THREE.RGBAFormat, THREE.HalfFloatType);
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    uniforms.uSmoke.value = map;
    uniforms.uSmokeView.value.x = aspect;
  }
  build(16 / 9);
  /** `field` at a place given in cells. */
  function sample(field, x, y) {
    x = Math.min(cols - 1.001, Math.max(0, x));
    y = Math.min(rows - 1.001, Math.max(0, y));
    const i = x | 0,
      j = y | 0,
      a = x - i,
      b = y - j,
      k = j * cols + i;
    return (field[k] * (1 - a) + field[k + 1] * a) * (1 - b) + (field[k + cols] * (1 - a) + field[k + cols + 1] * a) * b;
  }
  /** The cursor drags the fluid along its way, however fast it went. */
  function drag(dt) {
    if (!now || !last) return;
    const mx = now.x - last.x,
      my = now.y - last.y,
      way = Math.hypot(mx, my);
    if (way < 1e-5) return;
    const speed = Math.min(2.2, way / dt),
      gx = (mx / way) * speed,
      gy = (my / way) * speed,
      radius = 0.06;
    stir = Math.max(stir, Math.min(1, speed * 0.9));
    const i0 = Math.max(1, Math.floor((Math.min(now.x, last.x) - radius * 2.2) / size)),
      i1 = Math.min(cols - 2, Math.ceil((Math.max(now.x, last.x) + radius * 2.2) / size)),
      j0 = Math.max(1, Math.floor((Math.min(now.y, last.y) - radius * 2.2) / size)),
      j1 = Math.min(rows - 2, Math.ceil((Math.max(now.y, last.y) + radius * 2.2) / size));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * size - last.x,
          y = (j + 0.5) * size - last.y,
          t = Math.min(1, Math.max(0, (x * mx + y * my) / (way * way)));
        const w = Math.exp(-((x - mx * t) ** 2 + (y - my * t) ** 2) / (radius * radius)),
          k = j * cols + i,
          grip = w * 0.55;
        u[k] += (gx - u[k]) * grip;
        v[k] += (gy - v[k]) * grip;
        heat[k] = Math.max(heat[k], w * Math.min(1, speed * 1.4));
      }
    active = true;
  }
  function flow(dt) {
    // It curls (small eddies are given back their strength) and rises a little.
    for (let j = 1; j < rows - 1; j++)
      for (let i = 1; i < cols - 1; i++) {
        const k = j * cols + i;
        curl[k] = (v[k + 1] - v[k - 1] - u[k + cols] + u[k - cols]) * 0.5;
      }
    for (let j = 2; j < rows - 2; j++)
      for (let i = 2; i < cols - 2; i++) {
        const k = j * cols + i;
        const gx = Math.abs(curl[k + 1]) - Math.abs(curl[k - 1]),
          gy = Math.abs(curl[k + cols]) - Math.abs(curl[k - cols]),
          l = Math.hypot(gx, gy) + 1e-5;
        u[k] += (gy / l) * curl[k] * dt * 13;
        v[k] += (-gx / l) * curl[k] * dt * 13 + heat[k] * dt * 0.22;
        div[k] = (u[k + 1] - u[k - 1] + v[k + cols] - v[k - cols]) * 0.5;
      }
    for (let n = 0; n < 16; n++)
      for (let j = 1; j < rows - 1; j++)
        for (let i = 1; i < cols - 1; i++) {
          const k = j * cols + i;
          press[k] += ((press[k - 1] + press[k + 1] + press[k - cols] + press[k + cols] - div[k]) * 0.25 - press[k]) * 1.6;
        }
    for (let j = 1; j < rows - 1; j++)
      for (let i = 1; i < cols - 1; i++) {
        const k = j * cols + i;
        u[k] -= (press[k + 1] - press[k - 1]) * 0.5;
        v[k] -= (press[k + cols] - press[k - cols]) * 0.5;
      }
    const slow = Math.exp(-dt * 1.1),
      cool = Math.exp(-dt * 0.8),
      step = dt / size;
    for (let j = 1; j < rows - 1; j++)
      for (let i = 1; i < cols - 1; i++) {
        const k = j * cols + i,
          x = i - u[k] * step,
          y = j - v[k] * step;
        u2[k] = sample(u, x, y) * slow;
        v2[k] = sample(v, x, y) * slow;
        heat2[k] = sample(heat, x, y) * cool;
      }
    [u, u2, v, v2, heat, heat2] = [u2, u, v2, v, heat2, heat];
  }
  /** What rests in each cell rides the fluid, and a soft spring brings it home. */
  function carry(dt, calm) {
    const home = Math.exp(-dt * (calm ? 5 : 1.25));
    let most = 0;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i,
          x = i + dx[k] / size,
          y = j + dy[k] / size;
        dx[k] = (dx[k] + sample(u, x, y) * dt) * home;
        dy[k] = (dy[k] + sample(v, x, y) * dt) * home;
        most = Math.max(most, Math.abs(dx[k]), Math.abs(dy[k]), heat[k] * 0.02);
      }
    const half = THREE.DataUtils.toHalfFloat;
    active = most > 4e-4;
    if (!active) for (const f of [u, v, heat, press, dx, dy]) f.fill(0);
    for (let k = 0; k < dx.length; k++) {
      texels[k * 4] = half(dx[k]);
      texels[k * 4 + 1] = half(dy[k]);
      texels[k * 4 + 2] = half(heat[k]);
    }
    uniforms.uSmoke.value.needsUpdate = true;
  }
  return {
    uniforms,
    /** How strongly it is being stirred (0-1), for the sound. */
    get stir() {
      return stir;
    },
    get active() {
      return active;
    },
    /** How far what rests at a point of the screen (0-1) is, in heights. */
    at(x, y) {
      return Math.hypot(sample(dx, x * cols - 0.5, y * rows - 0.5), sample(dy, x * cols - 0.5, y * rows - 0.5));
    },
    /** The cursor on the screen: 0-1 from the lower left, or null. */
    setPointer(x, y) {
      if (x === null) return void (now = last = null);
      now = { x: x * uniforms.uSmokeView.value.x, y };
      last ??= now;
    },
    /** `calm`: the view is travelling, and the smoke settles at once. */
    update(dt, { aspect, calm = false }) {
      if (Math.abs(aspect - uniforms.uSmokeView.value.x) > 0.01) {
        build(aspect);
        now = last = null;
      }
      stir *= Math.exp(-dt * 1.6);
      if (dt <= 0) return active;
      time += dt;
      uniforms.uSmokeView.value.y = time;
      if (calm) last = now;
      drag(Math.max(dt, 1 / 120));
      last = now;
      if (!active) return false;
      // Slow machines: several short steps, so that it moves the same.
      const steps = Math.min(3, Math.ceil(dt / 0.024));
      for (let i = 0; i < steps; i++) flow(Math.min(0.03, dt / steps));
      carry(Math.min(0.09, dt), calm);
      return active;
    },
  };
}
