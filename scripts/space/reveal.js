import * as THREE from "three";

/**
 * The archive builds itself when the page opens: a luminous wave grows from
 * drawer 023 through the room. Its front is no line: it is a cloud of points,
 * like the figure, taken from the room's own surfaces and edges; they arrive
 * loose, glow and settle. Ahead of it only a faint blueprint exists, behind
 * it the real surfaces appear, dissolving in from grains. A grid
 * scans the floor as the wave crosses it; then the ceiling panels come on,
 * zone by zone, flickering like fluorescent tubes.
 *
 * Inspired by the owner's reference (bricelab.dev), rebuilt for this room.
 * All shared state lives in `U` (uniform objects passed to every shader).
 */
export const BUILD = 3800; // ms, before the existing entrance
const T = {
  wave: [300, 2600],
  zones: [2400, 2750, 3100], // Z1 (archive) → Z3 (entrance)
  flicker: 380,
  fade: [3250, 3800],
};
/** When each construction zone's tubes come on (ms), for the sound. */
export const BUILD_ZONES = { wave: T.wave, zones: T.zones, flicker: T.flicker };
const GLOW = new THREE.Color("#bcd8ff"); // cold white, leaning blue (bricelab.dev)
const FULL = 1e4; // radius once built: no fragment is ever discarded

export const sharedUniforms = {
  uRevealCenter: { value: new THREE.Vector3() },
  uRevealRadius: { value: FULL },
  uRevealBand: { value: 0.12 },
  uRevealNoise: { value: 0.22 },
  // Surfaces only get a faint cold hint: the light is in the points.
  uRevealGlow: { value: GLOW.clone().multiplyScalar(0.05) },
  uRevealPower: { value: 1 },
  uLineOpacity: { value: 0 },
  uLineLead: { value: 0.9 },
};
const U = sharedUniforms;
const zoneUniforms = [1, 2, 3].map(() => ({ value: 1 }));
/** Construction zones Z1–Z3 (two rows of panels each), for other shaders. */
export const zoneLight = zoneUniforms;

/*
 * Light switch (the «Ctrl» key). Each of the 36 ceiling panels (6 × 6,
 * 1.13 × 1.2 m) gets its own delay and its own stutter every time the
 * switch is pressed, so the tubes never go out — or come back — together.
 * JS decides the delays and passes them to the shader, so the room's light
 * level, computed here, follows exactly the panels you see.
 */
const PANELS = 36;
const L = {
  uLightsTime: { value: 1e6 },
  uLightsOn: { value: 1 },
  uPanelDelay: { value: new Array(PANELS).fill(0) },
  uPanelVary: { value: new Array(PANELS).fill(0.5) },
  // What the ivy leaves of each tube as it burns them out (ivy.js).
  uPanelBurn: { value: new Array(PANELS).fill(1) },
  // A random tube failing for a moment (every 10 s, scripts/space/app.js).
  uFlickerA: { value: -1 },
  uFlickerB: { value: -1 },
  uFlickerTime: { value: 1e6 },
};
export const lightUniforms = L;
const flicker = { start: -1e6, panels: [] };
// Brightness of a failing tube over FLICKER_MS: dips, a dead stretch, back.
const FLICKER_STEPS = [1, 0.15, 0.95, 1, 0.3, 0.05, 0.85, 0.2, 1, 0.6, 1, 1];
const FLICKER_MS = 900;
const lights = { on: true, start: -1e6 };
const DARK = 0.03; // with every tube out, the architecture is barely there
const ON_STEPS = [0, 0.9, 0.08, 0.55, 0.15, 1, 0.7, 1];
const OFF_STEPS = [1, 0.25, 0.9, 0.05, 0.6, 0, 0.3, 0];
function flickerValue(i, t) {
  if (!flicker.panels.includes(i) || t < 0 || t >= FLICKER_MS) return 1;
  return FLICKER_STEPS[Math.floor((t / FLICKER_MS) * FLICKER_STEPS.length)];
}
/** Brightness of panel `i` at `t` ms after the switch (mirrors the GLSL). */
function panelValue(i, t, on) {
  const local = t - L.uPanelDelay.value[i];
  const vary = L.uPanelVary.value[i];
  if (on) {
    if (local <= 0) return 0;
    const k = local / (300 + vary * 260);
    return k >= 1 ? 1 : ON_STEPS[Math.min(7, Math.floor(k * 8))];
  }
  if (local <= 0) return 1;
  const k = local / (110 + vary * 300);
  return k >= 1 ? 0 : OFF_STEPS[Math.min(7, Math.floor(k * 8))];
}
/** Returns each tube's delay (ms), so the sound can follow them. */
export function switchLights(on, now, instant = false) {
  lights.on = on;
  lights.start = instant ? now - 1e5 : now;
  for (let i = 0; i < PANELS; i++) {
    L.uPanelDelay.value[i] = Math.random() * (on ? 1000 : 1100);
    L.uPanelVary.value[i] = Math.random();
  }
  L.uLightsOn.value = on ? 1 : 0;
  return instant ? [] : [...L.uPanelDelay.value];
}
/** Advances the switch; returns true while tubes are still changing. */
export function updateLights(now, burn = null) {
  if (burn) for (let i = 0; i < PANELS; i++) L.uPanelBurn.value[i] = burn[i];
  const t = now - lights.start;
  L.uLightsTime.value = t;
  let sum = 0,
    left = 0; // of the tubes themselves: burnt out, not even the glimmer stays
  const f = now - flicker.start;
  L.uFlickerTime.value = f;
  for (let i = 0; i < PANELS; i++) {
    sum += panelValue(i, t, lights.on) * flickerValue(i, f) * L.uPanelBurn.value[i];
    left += Math.min(1, L.uPanelBurn.value[i]);
  }
  U.uRevealPower.value = DARK * (0.15 + 0.85 * (left / PANELS)) + (1 - DARK) * (sum / PANELS);
  const flickering = f < FLICKER_MS + 50;
  if (!flickering && flicker.panels.length) {
    flicker.panels = [];
    L.uFlickerA.value = L.uFlickerB.value = -1;
  }
  return t < 1900 || flickering;
}
export function lightsState() {
  return {
    on: lights.on,
    power: U.uRevealPower.value,
    flickering: flicker.panels.length > 0,
  };
}
/**
 * Makes one panel (sometimes two neighbours apart) fail for a moment.
 * Returns the panel indices and their FLICKER_STEPS timeline for the sound.
 */
export function flickerPanels(now, panels = null) {
  const a = Math.floor(Math.random() * PANELS);
  flicker.panels =
    panels ?? (Math.random() < 0.3 ? [a, (a + 7 + Math.floor(Math.random() * 20)) % PANELS] : [a]);
  flicker.start = now;
  L.uFlickerA.value = flicker.panels[0];
  L.uFlickerB.value = flicker.panels[1] ?? -1;
  return { panels: flicker.panels, steps: FLICKER_STEPS, duration: FLICKER_MS };
}
export const PANEL_COUNT = PANELS;
export const PANEL_GLSL = /* glsl */ `
uniform float uLightsTime, uLightsOn, uFlickerA, uFlickerB, uFlickerTime;
const float FLICKER_STEPS[${FLICKER_STEPS.length}] = float[${FLICKER_STEPS.length}](${FLICKER_STEPS.map((v) => v.toFixed(2)).join(", ")});
uniform float uPanelDelay[${PANELS}];
uniform float uPanelVary[${PANELS}];
uniform float uPanelBurn[${PANELS}];
const float ON_STEPS[8] = float[8](${ON_STEPS.map((v) => v.toFixed(2)).join(", ")});
const float OFF_STEPS[8] = float[8](${OFF_STEPS.map((v) => v.toFixed(2)).join(", ")});
int panelIndex(vec3 p) {
  int ix = int(clamp(floor((p.x + 3.39) / 1.13), 0.0, 5.0));
  int iz = int(clamp(floor((p.z - 0.009) / 1.2), 0.0, 5.0));
  return ix + 6 * iz;
}
float panelFlicker(int i) {
  float fi = float(i);
  if ((abs(fi - uFlickerA) > 0.5 && abs(fi - uFlickerB) > 0.5) || uFlickerTime < 0.0 || uFlickerTime >= ${FLICKER_MS.toFixed(1)}) return 1.0;
  return FLICKER_STEPS[int(floor(uFlickerTime / ${FLICKER_MS.toFixed(1)} * ${FLICKER_STEPS.length.toFixed(1)}))];
}
float panelSwitch(int i) {
  float local = uLightsTime - uPanelDelay[i];
  float vary = uPanelVary[i];
  if (uLightsOn > 0.5) {
    if (local <= 0.0) return 0.0;
    float k = local / (300.0 + vary * 260.0);
    return k >= 1.0 ? 1.0 : ON_STEPS[int(min(7.0, floor(k * 8.0)))];
  }
  if (local <= 0.0) return 1.0;
  float k = local / (110.0 + vary * 300.0);
  return k >= 1.0 ? 0.0 : OFF_STEPS[int(min(7.0, floor(k * 8.0)))];
}
float panelLight(vec3 p) {
  int i = panelIndex(p);
  return panelSwitch(i) * panelFlicker(i) * uPanelBurn[i];
}
`;

const NOISE = /* glsl */ `
varying vec3 vRevealPos;
uniform vec3 uRevealCenter;
uniform float uRevealRadius, uRevealBand, uRevealNoise;
float revealHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float revealNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(revealHash(i), revealHash(i + vec3(1, 0, 0)), f.x),
                 mix(revealHash(i + vec3(0, 1, 0)), revealHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(revealHash(i + vec3(0, 0, 1)), revealHash(i + vec3(1, 0, 1)), f.x),
                 mix(revealHash(i + vec3(0, 1, 1)), revealHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float revealDistance() {
  return distance(vRevealPos, uRevealCenter)
    + (revealNoise(vRevealPos * 2.6) - 0.5) * uRevealNoise;
}
`;
const VERTEX_DECL = "varying vec3 vRevealPos;";
const VERTEX_POS = `
  #ifdef USE_INSTANCING
    vRevealPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  #else
    vRevealPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #endif`;

/**
 * Adds the wave to a lit material's shader (call inside onBeforeCompile).
 * `zone` (1–3) marks a ceiling panel: its emission follows that zone's
 * flicker; every other surface follows the global light level.
 */
export function applyReveal(shader, zone = 0) {
  Object.assign(shader.uniforms, U, L);
  shader.uniforms.uRevealZone = zone ? zoneUniforms[zone - 1] : U.uRevealPower;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${VERTEX_DECL}`)
    .replace(
      "#include <project_vertex>",
      `#include <project_vertex>\n${VERTEX_POS}`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>\n${NOISE}\n${zone ? PANEL_GLSL : ""}\nuniform vec3 uRevealGlow;\nuniform float uRevealPower, uRevealZone;`,
    )
    .replace(
      "#include <clipping_planes_fragment>",
      `#include <clipping_planes_fragment>
      float revealD = revealDistance();
      // While it is being built, the surface comes in grains, not cut by a line.
      if (uRevealRadius < 100.0) revealD += revealHash(floor(vRevealPos * 90.0)) * 0.3;
      if (revealD > uRevealRadius) discard;
      float revealBand = 1.0 - smoothstep(0.0, uRevealBand, uRevealRadius - revealD);`,
    )
    .replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      totalEmissiveRadiance = totalEmissiveRadiance * uRevealZone${zone ? " * panelLight(vRevealPos)" : ""} + uRevealGlow * revealBand;`,
    )
    .replace(
      "#include <lights_fragment_maps>",
      `#include <lights_fragment_maps>
      irradiance *= uRevealPower;
      #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
        iblIrradiance *= uRevealPower;
        radiance *= uRevealPower;
      #endif`,
    );
}
/** Ceiling panels are not patched elsewhere: give them the wave and a zone. */
export function patchCeiling(material) {
  const zone = Number(/LUZ_ZONA_(\d)/.exec(material.name)?.[1] ?? 0);
  material.onBeforeCompile = (shader) => applyReveal(shader, zone);
  material.customProgramCacheKey = () => `efedegam-ceiling-${zone}`;
}

function linesMaterial() {
  const m = new THREE.LineBasicMaterial({
    color: GLOW,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false, // keep the pulse a crisp cold white
  });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_DECL}`)
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>\n${VERTEX_POS}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\n${NOISE}\nuniform float uLineOpacity, uLineLead;`,
      )
      .replace(
        "#include <opaque_fragment>",
        `float rd = revealDistance();
        float ahead = rd - uRevealRadius;
        // A barely visible blueprint ahead of the front, a dim trace left
        // behind: the light of the front itself is made of points.
        float blueprint = ahead > 0.0 ? 0.05 * (1.0 - smoothstep(0.0, 6.0, ahead)) + 0.02 : 0.0;
        float trace = ahead <= 0.0 ? 0.06 * (1.0 - smoothstep(0.0, 1.2, -ahead)) + 0.02 : 0.0;
        diffuseColor.a *= uLineOpacity * (blueprint + trace);
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => "efedegam-reveal-lines";
  return m;
}

/**
 * The front of the wave: points scattered over the triangles and along the
 * edges of the room's meshes, denser near `center`, where the front is small.
 */
function frontPoints(meshes, edges, center) {
  let r = 7;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const few = matchMedia("(pointer: coarse)").matches ? 0.6 : 1;
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    mid = new THREE.Vector3();
  const near = (p) => 1 + 9 * Math.exp(-p.distanceTo(center) / 0.9);
  /** Picks `count` pieces (`stride` numbers each) by weight, and a point in each. */
  const scatter = (pieces, stride, weights, count, put) => {
    let sum = 0;
    const until = weights.map((w) => (sum += w));
    for (let i = 0, k = 0; i < count; i++) {
      const goal = ((i + rnd()) / count) * sum; // in order: no search
      while (k < until.length - 1 && until[k] < goal) k++;
      put(pieces, k * stride);
    }
  };
  const at = [];
  const faces = [],
    areas = [];
  for (const { geometry, matrixWorld } of meshes) {
    const { position } = geometry.attributes,
      { index } = geometry,
      count = index ? index.count : position.count;
    const corner = (v, i) => v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrixWorld);
    for (let i = 0; i + 2 < count; i += 3) {
      corner(a, i), corner(b, i + 1), corner(c, i + 2);
      mid.copy(a).add(b).add(c).divideScalar(3);
      faces.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      areas.push((b.sub(a).cross(c.sub(a)).length() / 2) * near(mid));
    }
  }
  scatter(faces, 9, areas, Math.round(110000 * few), (f, i) => {
    let u = rnd(),
      v = rnd();
    if (u + v > 1) (u = 1 - u), (v = 1 - v);
    const w = 1 - u - v;
    for (let n = 0; n < 3; n++) at.push(f[i + n] * w + f[i + 3 + n] * u + f[i + 6 + n] * v);
  });
  const lines = [],
    lengths = [];
  for (const { geometry, matrix } of edges) {
    const { position } = geometry.attributes;
    for (let i = 0; i + 1 < position.count; i += 2) {
      a.fromBufferAttribute(position, i).applyMatrix4(matrix);
      b.fromBufferAttribute(position, i + 1).applyMatrix4(matrix);
      lines.push(a.x, a.y, a.z, b.x, b.y, b.z);
      lengths.push(a.distanceTo(b) * near(mid.copy(a).add(b).divideScalar(2)));
    }
  }
  scatter(lines, 6, lengths, Math.round(80000 * few), (f, i) => {
    const u = rnd();
    for (let n = 0; n < 3; n++) at.push(f[i + n] * (1 - u) + f[i + 3 + n] * u);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(Array.from({ length: at.length / 3 }, rnd), 1));
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...U, uTime: { value: 0 }, uTall: { value: 600 }, uColor: { value: GLOW } },
      vertexShader: `${NOISE}
        attribute float aSeed;
        uniform float uLineOpacity, uTime, uTall;
        varying float vA, vHot;
        void main() {
          vRevealPos = position;
          float ahead = revealDistance() - uRevealRadius;
          float s2 = fract(aSeed * 57.31), s3 = fract(aSeed * 913.7);
          // The front, where all glow; before it, the first ones to arrive;
          // behind it, some that take a while to go out.
          float front = exp(-pow((ahead - 0.1) / (ahead > 0.1 ? 0.26 : 0.17), 2.0));
          float early = step(0.72, s2) * smoothstep(0.75 + 0.5 * s3, 0.1, ahead) * step(0.0, ahead);
          float late = step(0.55, s3) * smoothstep(-0.25 - 0.9 * s2 * s2, 0.0, ahead) * step(ahead, 0.0);
          vHot = front;
          vA = uLineOpacity * max(front, 0.6 * max(early, late)) * (0.6 + 0.4 * s3) * (0.8 + 0.2 * sin(uTime * 9.0 + aSeed * 40.0));
          if (vA < 0.012) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
          // Loose in the air as they come, on their place as they settle.
          float loose = smoothstep(-0.12, 0.8, ahead);
          vec3 drift = sin(vec3(7.1, 5.3, 6.7) * position.yzx + vec3(aSeed * 40.0, s2 * 40.0, s3 * 40.0) + uTime * 1.7);
          vec4 mv = viewMatrix * vec4(position + drift * (0.006 + 0.16 * loose), 1.0);
          mv.xyz *= 0.997; // a little in front of its surface
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((0.007 + 0.009 * s2 * s2 + 0.005 * front) * projectionMatrix[1][1] * uTall * 0.5 / -mv.z, 1.0, 7.0);
        }`,
      fragmentShader: `
        uniform vec3 uColor; varying float vA, vHot;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.45, r) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(mix(uColor * vec3(0.55, 0.78, 1.0), vec3(0.94, 0.98, 1.0), vHot), a);
        }`,
    }),
  );
  points.frustumCulled = false;
  points.renderOrder = 4;
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => {
    points.material.uniforms.uTall.value = renderer.getDrawingBufferSize(size).y;
  };
  return points;
}

function floorGrid(bounds) {
  const size = new THREE.Vector3();
  bounds.getSize(size);
  const geo = new THREE.PlaneGeometry(size.x, size.z);
  geo.rotateX(-Math.PI / 2);
  geo.translate(
    (bounds.min.x + bounds.max.x) / 2,
    0.003,
    (bounds.min.z + bounds.max.z) / 2,
  );
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { ...U, uTime: { value: 0 }, uColor: { value: GLOW } },
    vertexShader: `${VERTEX_DECL}
      void main() {
        vec3 transformed = position;
        ${VERTEX_POS}
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `${NOISE}
      uniform float uLineOpacity, uTime;
      uniform vec3 uColor;
      void main() {
        vec2 p = vRevealPos.xz / 0.5;               // 50 cm cells
        vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
        float line = 1.0 - min(min(g.x, g.y), 1.0);
        vec2 c = abs(fract(p) - 0.5);                // small squares at the crossings
        float dotMark = step(max(c.x, c.y), 0.045);
        float rd = revealDistance();
        float ahead = rd - uRevealRadius;
        float scan = pow(0.5 + 0.5 * sin((rd * 1.4 - uTime * 2.2) * 6.2831), 9.0);
        // Visible up to 2.4 m ahead of the wave, gone 1.2 m behind it.
        float zone = (1.0 - smoothstep(0.0, 2.4, ahead)) * (1.0 - smoothstep(0.0, 1.2, -ahead));
        float a = uLineOpacity * zone * (line * (0.35 + 0.9 * scan) + dotMark * 0.55);
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.renderOrder = 2;
  return mesh;
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t) => Math.min(1, Math.max(0, t));
// A fluorescent tube coming on: two stutters, then steady.
const FLICKER = [0, 0.9, 0.08, 0.55, 0.15, 1, 0.7, 1];
function tube(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const i = Math.floor(t * FLICKER.length);
  return FLICKER[Math.min(i, FLICKER.length - 1)];
}

/**
 * Builds the overlay objects (lines, floor grid) for `meshes`, centred on
 * `center`. Returns { update(ms), finish() } for the entrance timeline.
 */
export function createReveal(scene, meshes, center, { onFinish } = {}) {
  U.uRevealCenter.value.copy(center);
  const group = new THREE.Group();
  group.name = "Reveal_Overlay";
  const lineMat = linesMaterial();
  const bounds = new THREE.Box3(),
    drawn = [];
  for (const mesh of meshes) {
    mesh.updateMatrixWorld(true);
    const edges = new THREE.EdgesGeometry(mesh.geometry, 25);
    const lines = new THREE.LineSegments(edges, lineMat);
    lines.matrixAutoUpdate = false;
    lines.matrix.copy(mesh.matrixWorld);
    lines.renderOrder = 3;
    group.add(lines);
    drawn.push(lines);
    bounds.expandByObject(mesh);
  }
  const grid = floorGrid(bounds);
  group.add(grid);
  const front = frontPoints(meshes, drawn, center);
  group.add(front);
  scene.add(group);
  let finished = false;
  const background = scene.background;
  const dark = new THREE.Color("#090b0a");

  function update(ms) {
    if (finished) return;
    scene.background = dark;
    const [w0, w1] = T.wave;
    const k = ease(clamp01((ms - w0) / (w1 - w0)));
    // Radius: from inside the drawer to beyond the entrance wall.
    U.uRevealRadius.value = ms < w0 ? -1 : 0.05 + k * 11;
    const fadeIn = clamp01(ms / 900);
    U.uLineOpacity.value =
      fadeIn * fadeIn * (3 - 2 * fadeIn) *
      (1 - clamp01((ms - T.fade[0]) / (T.fade[1] - T.fade[0])));
    const zones = T.zones.map((z, i) => {
      const v = tube((ms - z) / T.flicker);
      zoneUniforms[i].value = v;
      return v;
    });
    // While the wave runs the built room is barely lit; then it follows the panels.
    U.uRevealPower.value =
      0.1 + 0.9 * (zones[0] * 0.45 + zones[1] * 0.33 + zones[2] * 0.22);
    grid.material.uniforms.uTime.value = front.material.uniforms.uTime.value = ms / 1000;
  }
  function finish() {
    if (finished) return;
    finished = true;
    U.uRevealRadius.value = FULL;
    U.uRevealPower.value = 1;
    U.uLineOpacity.value = 0;
    zoneUniforms.forEach((z) => (z.value = 1));
    scene.background = background;
    scene.remove(group);
    group.traverse((o) => o.geometry?.dispose());
    lineMat.dispose();
    grid.material.dispose();
    front.material.dispose();
    onFinish?.();
  }
  return {
    update,
    finish,
    get finished() {
      return finished;
    },
  };
}
/** Present state, read by tests: is any part of the room still hidden? */
export function revealState() {
  return {
    radius: U.uRevealRadius.value,
    power: U.uRevealPower.value,
    lines: U.uLineOpacity.value,
  };
}
