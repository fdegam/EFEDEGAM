import * as THREE from "../../vendor/three/build/three.module.min.js";
import { ringOfPanels } from "./panels.js";
import { pointsOf } from "./bottle-points.js";

/**
 * The bottle of mead, raised from the project's own elevation: its outline,
 * the printed label at full size and the two inks of the photograph. The
 * glass bends what is behind it, and the mead inside keeps its volume: it
 * finds its level when the bottle is tilted, late and swaying. All of it is
 * seen as a cloud of points (bottle-points.js).
 * Drag to turn it, or by the neck to tilt it; press it to go through the cup on
 * its label into the monastery (walk.js) or, where that can't be, to come
 * close, and again to step back. A second later the project's panels come out from behind it
 * (panels.js): drag them round, and press one to see it whole.
 */

// The outline, measured on the elevation: [height, radius]; the body's radius is 1.
const PX = 257,
  MID = 1060;
const OUTLINE = [
  [128, 98], [150, 100], [178, 107], [195, 108], [205, 104], [213, 98.5], [232, 98.5], [255, 100.5], [280, 104],
  [330, 110.5], [380, 117.5], [430, 124.5], [480, 131], [530, 137], [570, 140], [615, 140], [655, 139], [682, 141],
  [706, 147], [730, 158], [755, 173.5], [780, 191.5], [805, 211], [830, 227.5], [855, 241], [880, 250], [905, 256.5],
  [930, 260.5], [955, 262], [984, 262], [1000, 260], [1012, 257.4], [1040, 257], [1200, 257], [1400, 257], [1600, 257],
  [1780, 257], [1802, 257.4], [1816, 260], [1830, 263], [1860, 264.5], [1905, 264.5], [1938, 261], [1965, 253],
  [1986, 239], [2001, 217], [2008, 188], [2008, 150], [2000, 105], [1994, 50], [1992, 0],
].map(([y, r]) => [(MID - y) / PX, r / PX]);
const TOP = OUTLINE[0][0];
const BOTTOM = (MID - 2008) / PX;
const MEAD = (MID - 442) / PX; // where the mead reaches in the neck
const LABEL = { y: (MID - 1426) / PX, height: 762 / PX, angle: 322 / PX };
const FRONT = 0.05; // seen from slightly above
// The sky in the nearer cup on the label.
const SKY = { angle: (0.61 - 0.5) * LABEL.angle, y: LABEL.y + (0.5 - 0.52) * LABEL.height, height: LABEL.height * 0.09 };

/** What surrounds the bottle: a bright wall behind, a tall window, and black. */
const STUDIO = /* glsl */ `
  uniform mat3 turn;
  uniform float grain;
  float band(float x, float a, float b, float s) { return smoothstep(a - s, a + s, x) * (1. - smoothstep(b - s, b + s, x)); }
  float wall(vec3 d) {
    float a = atan(d.x, -d.z), e = d.y;
    float w = .90 * (1. - smoothstep(.04, .76, abs(a - .10))) + .07 * band(a, -.8, .8, .3);
    return w * (1. - .45 * smoothstep(.0, .75, abs(e + .05))) + .15 * smoothstep(.25, .9, abs(e));
  }
  float window_(vec3 d, float y, float soft) {
    float a = atan(d.x, d.z);
    float up = d.y + y * .10;
    float w = band(a, -1.72, -.78, soft) * band(up, -.26, .93, soft * 1.4) * (.92 + .08 * smoothstep(-.9, -1.6, a));
    return w + .20 * band(a, 1.75, 2.25, soft * 1.6) * band(up, -.5, .8, .1);
  }
  float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 inks(float l) {
    vec2 g = floor(gl_FragCoord.xy / grain);
    l += (noise(g) + noise(g + 7.3) - 1.) * .085 * (.35 + smoothstep(0., .4, l));
    return mix(vec3(.050, .048, .036), vec3(.905, .880, .800), clamp(l, 0., 1.));
  }`;
const VERTEX = /* glsl */ `
  varying vec3 P;
  varying vec3 N;
  varying vec2 U;
  void main() {
    P = position; N = normal; U = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;
const GLASS = /* glsl */ `
  varying vec3 P;
  varying vec3 N;
  uniform vec3 eye;       // the camera, seen from the bottle
  uniform vec4 mead;      // the level of the mead: a plane, seen from the bottle
  uniform vec3 ripple;    // height, phase, and how far it climbs when spun
  uniform sampler2D outline;
  uniform sampler2D label;
  uniform vec3 paper;     // middle height, height, angle of the label
  uniform vec2 ends;
  ${STUDIO}
  float radius(float y) { return texture2D(outline, vec2((y - ends.x) / (ends.y - ends.x), .5)).r; }
  /** Along d until the glass on the other side. */
  float across(vec3 p, vec3 d) {
    float s = .04, last = 0.;
    for (int i = 0; i < 56; i++) {
      vec3 q = p + d * s;
      float gap = radius(q.y) - length(q.xz);
      if (gap < 0. || q.y < ends.x || q.y > ends.y) {
        for (int k = 0; k < 9; k++) {
          float m = (last + s) * .5;
          q = p + d * m;
          if (radius(q.y) < length(q.xz) || q.y < ends.x || q.y > ends.y) s = m; else last = m;
        }
        break;
      }
      last = s;
      s += max(gap * .5, .028);
    }
    return s;
  }
  vec3 outward(vec3 q) {
    float h = .012;
    return normalize(vec3(q.xz / max(length(q.xz), .001), (radius(q.y - h) - radius(q.y + h)) / (2. * h)).xzy);
  }
  /** The back of the label, against the light. */
  float behind(vec3 q) {
    float a = atan(q.x, q.z) / paper.z + .5, y = (q.y - paper.x) / paper.y + .5;
    if (a < 0. || a > 1. || y < 0. || y > 1.) return 0.;
    return texture2D(label, vec2(a, y)).a;
  }
  void main() {
    vec3 n = normalize(N), v = normalize(P - eye);
    float c = max(-dot(v, n), 0.);
    float fresnel = .04 + .96 * pow(1. - c, 5.);
    vec3 flat_ = turn * P;
    float level = dot(mead.xyz, P) - mead.w;
    level -= ripple.x * (sin(flat_.x * 7. + ripple.y) + .6 * sin(flat_.z * 9. - ripple.y * 1.3)) + ripple.z * (dot(P.xz, P.xz) * 3.2 - .5);
    float slope = dot(mead.xyz, v);
    float l;
    float rim = smoothstep(.05, .66, c); // the thickness of the glass, seen on edge
    if (level > 0.) {
      vec3 d = v;
      float s = across(P, d);
      float down = -level / slope;
      if (slope < 0. && down < s) {
        // From above, the surface of the mead.
        vec3 up = turn * reflect(d, mead.xyz);
        l = .05 + .30 * wall(vec3(up.x, up.y * .3, -abs(up.z)));
      } else {
        vec3 q = P + d * s;
        l = (wall(turn * d) * .56 + .04) * smoothstep(.0, .6, abs(dot(d, outward(q))));
      }
      l *= rim;
    } else {
      vec3 d = refract(v, n, 1. / 1.38), p = P;
      float s = across(p, d), way = s;
      float up = dot(mead.xyz, d), t = -level / max(up, 1e-4);
      if (up > 0. && t < s) {
        // From below, the surface is a mirror.
        p += d * t;
        d = reflect(d, mead.xyz);
        s = across(p - mead.xyz * .01, d);
        way = t + s;
      }
      vec3 q = p + d * s, m = outward(q);
      vec3 o = refract(d, -m, 1.38);
      float through = dot(o, o) < .5 ? .02 : wall(turn * o);
      through *= smoothstep(ends.x + .02, ends.x + .95, q.y) * .80 + .20; // the thick base
      float back = behind(q);
      through = mix(through, .20 + .16 * max((turn * m).x * -.6 + .5, 0.) + .10 * through, back);
      l = through * exp(-.16 * way) * mix(.55, 1., rim);
    }
    l *= 1. - .62 * smoothstep(3.27, 3.36, P.y); // the thick mouth
    // A dark line where the mead touches the glass.
    l *= 1. - .92 * (1. - smoothstep(.012, .040, abs(level)));
    l += .16 * rim * smoothstep(.035, .06, -level) * (1. - smoothstep(.06, .17, -level));
    vec3 r = turn * reflect(v, n);
    float shine = window_(r, P.y, .035);
    l = mix(l, shine, clamp(shine * 1.1, 0., .9)) + fresnel * .10 * wall(vec3(r.x, r.y, -r.z));
    gl_FragColor = vec4(inks(l), 1.);
  }`;
const METAL = /* glsl */ `
  varying vec3 P;
  varying vec3 N;
  uniform vec3 eye;
  ${STUDIO}
  void main() {
    vec3 n = normalize(N), v = normalize(P - eye);
    vec3 r = turn * reflect(v, n), w = turn * n;
    float l = .06 + 1.05 * window_(r, P.y - 1., .26) + .46 * smoothstep(.25, 1., r.y) + .26 * band(atan(r.x, r.z), .55, 1.25, .2) + .10 * max(w.z, 0.);
    gl_FragColor = vec4(inks(l), 1.);
  }`;
const PAPER = /* glsl */ `
  varying vec3 P;
  varying vec3 N;
  varying vec2 U;
  uniform vec3 eye;
  uniform sampler2D label;
  ${STUDIO}
  void main() {
    vec4 ink = texture2D(label, U);
    if (ink.a < .01) discard;
    vec3 n = normalize(N), w = turn * n;
    vec3 r = turn * reflect(normalize(P - eye), n);
    // The printed colour stays as it is; light only falls away towards the edges.
    float light = mix(.42, 1., smoothstep(-.25, .72, w.z)) * (1. - .16 * smoothstep(.15, .95, w.x));
    float sheen = window_(r, P.y, .42) * .17;
    gl_FragColor = vec4(mix(ink.rgb * light, vec3(1., .95, .87), sheen), ink.a);
  }`;

/** The outline as smooth points, base to mouth. */
function smoothOutline() {
  const curve = new THREE.CatmullRomCurve3(
    OUTLINE.map(([y, r]) => new THREE.Vector3(r, y, 0)),
    false,
    "centripetal",
  );
  return curve.getPoints(620).map((p) => new THREE.Vector2(Math.max(p.x, 0), p.y)).reverse();
}
/** Radius for each height, for the shader. */
function outlineTexture(points) {
  const side = points.filter((p, i) => i === 0 || p.x > 0.7 || p.y > 0).sort((a, b) => a.y - b.y);
  const size = 1024,
    data = new Float32Array(size);
  let k = 0;
  for (let i = 0; i < size; i++) {
    const y = BOTTOM + ((TOP - BOTTOM) * i) / (size - 1);
    while (k < side.length - 2 && side[k + 1].y < y) k++;
    const a = side[k],
      b = side[k + 1];
    data[i] = THREE.MathUtils.lerp(a.x, b.x, THREE.MathUtils.clamp((y - a.y) / (b.y - a.y || 1), 0, 1));
  }
  const half = new Uint16Array(size);
  for (let i = 0; i < size; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
  const texture = new THREE.DataTexture(half, size, 1, THREE.RedFormat, THREE.HalfFloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
/** A crown cap: twenty-one teeth. */
function crownCap() {
  const rings = [
    [80, 0, 0], [80, 60, 0], [81.5, 82, 0], [85, 93, 0], [91, 100, 0.0], [99, 103.5, 0.012], [108, 105, 0.03],
    [118, 107, 0.05], [127, 109.5, 0.066], [132, 110.5, 0.07], [131, 104, 0.06],
  ];
  const around = 21 * 14,
    position = [],
    index = [];
  for (const [y, r, depth] of rings)
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2;
      const tooth = Math.abs(Math.cos((a * 21) / 2)) ** 1.5; // sharp valleys, round crests
      const radius = r / PX - depth * (1 - tooth);
      position.push(Math.sin(a) * radius, (MID - y) / PX, Math.cos(a) * radius);
    }
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < around; i++) {
      const a = j * (around + 1) + i,
        b = a + around + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Where the level is for a tilt, so that the mead is always the same amount.
 * `up` is the vertical seen from the bottle.
 */
function levels(points) {
  const slices = [],
    step = (TOP - BOTTOM) / 90,
    inside = points.filter((p, i) => i % 3 === 0 && p.x > 0);
  for (let y = BOTTOM + step / 2; y < TOP; y += step) {
    let nearest = inside[0];
    for (const p of inside) if (Math.abs(p.y - y) < Math.abs(nearest.y - y) || (Math.abs(p.y - y) < step / 3 && p.x > nearest.x)) nearest = p;
    slices.push([y, nearest.x * 0.96]);
  }
  const amount = (up, w) => {
    const side = Math.hypot(up.x, up.z);
    let sum = 0;
    for (const [y, r] of slices) {
      const h = w - up.y * y; // the chord of this slice, times `side`
      if (h >= side * r) sum += Math.PI * r * r;
      else if (h > -side * r) {
        const k = h / (side * r);
        sum += r * r * (Math.PI - Math.acos(k) + k * Math.sqrt(1 - k * k));
      }
    }
    return sum;
  };
  const full = amount({ x: 0, y: 1, z: 0 }, MEAD);
  return (up) => {
    let low = -5,
      high = 5;
    for (let i = 0; i < 18; i++) {
      const w = (low + high) / 2;
      if (amount(up, w) < full) low = w;
      else high = w;
    }
    return (low + high) / 2;
  };
}

export async function raise(figure) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const canvas = Object.assign(document.createElement("canvas"), { className: "bottle", tabIndex: 0 });
  canvas.setAttribute("role", "application");
  canvas.setAttribute("aria-label", `${figure.querySelector("img").alt} Flechas para girarla, Intro para acercarse.`);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  const label = await new THREE.TextureLoader().loadAsync(figure.dataset.bottle);
  label.anisotropy = renderer.capabilities.getMaxAnisotropy();
  // The figures go to the screen as printed: no conversion.
  label.colorSpace = THREE.NoColorSpace;

  const points = smoothOutline();
  const shared = {
    turn: { value: new THREE.Matrix3() },
    eye: { value: new THREE.Vector3() },
    grain: { value: 1 },
    label: { value: label },
  };
  const material = (fragmentShader, uniforms = {}, options = {}) =>
    new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: { ...shared, ...uniforms }, ...options });
  const mead = { value: new THREE.Vector4(0, 1, 0, MEAD) };
  const ripple = { value: new THREE.Vector3() };
  const levelFor = levels(points);
  const glass = new THREE.Mesh(
    new THREE.LatheGeometry(points, 160),
    material(GLASS, {
      mead,
      ripple,
      outline: { value: outlineTexture(points) },
      paper: { value: new THREE.Vector3(LABEL.y, LABEL.height, LABEL.angle) },
      ends: { value: new THREE.Vector2(BOTTOM, TOP) },
    }),
  );
  const paper = new THREE.Mesh(
    new THREE.CylinderGeometry(1.004, 1.004, LABEL.height, 48, 1, true, -LABEL.angle / 2, LABEL.angle),
    material(PAPER, {}, { transparent: true }),
  );
  paper.geometry.translate(0, LABEL.y, 0);
  const bottle = new THREE.Group();
  const cap = new THREE.Mesh(crownCap(), material(METAL));
  bottle.add(glass, cap, paper);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 3),
    new THREE.ShaderMaterial({
      vertexShader: "varying vec2 U; void main() { U = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader:
        "varying vec2 U; uniform float strength; void main() { float d = length(U * vec2(1., 1.)); gl_FragColor = vec4(.10, .09, .07, strength * pow(smoothstep(1., .12, d), 1.7)); }",
      uniforms: { strength: { value: 0.5 } },
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = BOTTOM - 0.02;
  // A simple body to take hold of.
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 5.4, 12), new THREE.MeshBasicMaterial());
  body.position.y = BOTTOM + 2.7;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.9, TOP - BOTTOM - 5.2, 12), body.material);
  neck.position.y = (TOP + BOTTOM + 5.4) / 2;
  const grip = new THREE.Group();
  grip.add(body, neck);
  grip.visible = false;
  bottle.add(grip);
  const links = [...figure.querySelectorAll(".panels a")];
  const ring = ringOfPanels(links, { reduced: () => reduced.matches, anisotropy: label.anisotropy });
  ring.changed = () => invalidate();
  const scene = new THREE.Scene();
  // The bottle itself is drawn apart, and gives its colours to the points.
  const apart = new THREE.Scene();
  apart.add(bottle);
  const truth = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
  const small = matchMedia("(pointer: coarse)").matches;
  const cloud = pointsOf(
    [
      { geometry: glass.geometry, share: 0.5, skip: (p) => p.z > 0 && Math.abs(Math.atan2(p.x, p.z)) < LABEL.angle / 2 - 0.02 && Math.abs(p.y - LABEL.y) < LABEL.height / 2 - 0.02 },
      { geometry: cap.geometry, share: 0.06 },
      { geometry: paper.geometry, share: 0.44 },
    ],
    small ? 300000 : 600000,
  );
  cloud.uniforms.truth.value = truth.texture;
  cloud.uniforms.cup.value.set(SKY.angle, SKY.y, 1, 0);
  cloud.uniforms.come.value = reduced.matches ? 1 : 0;
  cloud.points.renderOrder = 5;
  scene.add(shadow, cloud.points, ring.group);
  const camera = new THREE.PerspectiveCamera(20, 1, 0.5, 60);

  const state = { yaw: reduced.matches ? 0 : -1.25, pitch: FRONT, roll: 0, near: 0, focus: 0, dive: 0, slosh: [0, 0], swirl: 0, stir: 0 };
  const speed = { yaw: 0, pitch: 0, roll: 0, slosh: [0, 0] };
  const goal = { yaw: 0, near: 0, focus: LABEL.y };
  let walk = null, // where the walk is kept, if there is one
    away = false, // walking: here nothing moves
    diving = 0; // into the cup (1), out of it (-1)
  let held = null,
    settling = true, // turning by itself towards goal.yaw
    visible = false,
    angle = 0, // of the swirl
    phase = 0,
    upright = false,
    lift = 0, // on a phone, the bottle makes room for the panels
    frame = 0,
    last = 0,
    drawn = ""; // how the bottle stood when it was last drawn whole
  const level = new THREE.Vector3(),
    inverse = new THREE.Matrix3(),
    tan = Math.tan(THREE.MathUtils.degToRad(10));

  const seen = { roll: 0, pitch: FRONT }; // where the mead last saw the glass

  function resize() {
    const { width, height } = figure.querySelector(".stage-box").getBoundingClientRect();
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio, 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    truth.setSize(Math.round(width * ratio), Math.round(height * ratio));
    shared.grain.value = Math.max(1, ratio * 0.75);
    cloud.uniforms.fine.value = 0.95 * ratio ** 0.75;
    drawn = "";
    camera.aspect = width / height;
    // Upright, the panels pass below the bottle; else, on both sides of it.
    upright = camera.aspect < 0.95;
    const half = ((upright ? 12.6 : 8.5) * camera.aspect) / 2;
    if (upright) ring.layout({ height: 4.1, y: BOTTOM - 0.55 - 2.05, back: 0, radius: 9, half, behind: false });
    else ring.layout({ height: 6.5, y: 0.05, back: -4.2, radius: 12, half: half * 1.15, behind: true });
    invalidate();
  }
  /** How much height is seen, and where its middle is. */
  function view() {
    return upright ? { whole: 8.5 + 4.1 * lift, middle: -2.25 * lift } : { whole: 8.5, middle: 0 };
  }
  function invalidate() {
    if (!frame && visible && !away && !document.hidden && !document.querySelector("dialog[open]")) frame = requestAnimationFrame(draw);
  }
  /** Moves everything on by dt; true while something still moves. */
  function advance(dt) {
    if (!held) {
      if (settling) {
        speed.yaw += (-(state.yaw - goal.yaw) * 9 - speed.yaw * 5.4) * dt;
      } else speed.yaw *= Math.exp(-1.5 * dt);
      state.yaw += speed.yaw * dt;
      speed.pitch += (-(state.pitch - FRONT * (1 - goal.near)) * 46 - speed.pitch * 8.5) * dt;
      state.pitch += speed.pitch * dt;
    }
    // Turned fast, it leans as if held by the neck.
    if (!held?.neck) {
      const lean = THREE.MathUtils.clamp(-speed.yaw * 0.03, -0.24, 0.24) * (1 - state.near);
      speed.roll += (-(state.roll - lean) * 46 - speed.roll * 6.5) * dt;
      state.roll += speed.roll * dt;
    }
    // The mead goes along with the glass at first, then falls back and sways.
    const moved = [-(state.roll - seen.roll), state.pitch - seen.pitch];
    Object.assign(seen, { roll: state.roll, pitch: state.pitch });
    angle += speed.yaw * dt;
    state.swirl += (THREE.MathUtils.clamp(Math.abs(speed.yaw) / 9, 0, 1) - state.swirl) * (1 - Math.exp(-2.2 * dt));
    const spun = [Math.cos(angle), Math.sin(angle)];
    for (const i of [0, 1]) {
      speed.slosh[i] += (-state.slosh[i] * 90 - speed.slosh[i] * 1.9 + spun[i] * state.swirl * 26) * dt;
      state.slosh[i] = THREE.MathUtils.clamp(state.slosh[i] + speed.slosh[i] * dt + moved[i] * 0.55, -0.62, 0.62);
    }
    const shaken = Math.min(1, Math.hypot(...speed.slosh) * 0.35);
    state.stir = Math.max(shaken, state.stir * Math.exp(-1.6 * dt));
    phase += 11 * dt;
    const ease = 1 - Math.exp(-6 * dt);
    state.near += (goal.near - state.near) * ease;
    state.focus += (goal.focus * goal.near - state.focus) * ease;
    state.dive = THREE.MathUtils.clamp(state.dive + (diving * dt) / 1.25, 0, 1);
    return (
      (state.dive > 0 && state.dive < 1) ||
      Math.abs(goal.near - state.near) + Math.abs(goal.focus * goal.near - state.focus) > 0.002 ||
      Math.abs(speed.yaw) + Math.abs(speed.pitch) + Math.abs(speed.roll) > 0.004 ||
      Math.abs(speed.slosh[0]) + Math.abs(speed.slosh[1]) + Math.abs(state.slosh[0]) + Math.abs(state.slosh[1]) > 0.004 ||
      state.stir + state.swirl > 0.02
    );
  }
  function place() {
    // Near enough for the label to fill the width.
    const across = 2 * (3.85 * Math.abs(Math.sin(state.roll)) + 1.1);
    const { whole: least, middle } = view();
    const whole = Math.max(least, across / camera.aspect),
      close = Math.max(1.62 / camera.aspect, 2.3);
    const into = state.dive * state.dive * (3 - 2 * state.dive);
    const near = whole * (close / whole) ** state.near;
    // Into the cup: until its sky is all there is.
    const height = near * (Math.min(SKY.height, (SKY.height * 1.7) / camera.aspect) / near) ** into;
    const y = state.focus + middle * (1 - state.near);
    camera.position.set(0, y, height / 2 / tan + state.near);
    camera.updateProjectionMatrix();
    camera.lookAt(0, y, 0);
    camera.updateMatrixWorld();
    bottle.rotation.set(state.pitch, state.yaw, state.roll, "ZXY");
    bottle.updateMatrixWorld();
    shared.turn.value.setFromMatrix4(bottle.matrixWorld);
    shared.eye.value.copy(camera.position);
    bottle.worldToLocal(shared.eye.value);
    level.set(state.slosh[0], 1, state.slosh[1]).normalize();
    level.applyMatrix3(inverse.copy(shared.turn.value).transpose());
    mead.value.set(level.x, level.y, level.z, levelFor(level));
    ripple.value.set(state.stir * 0.022, phase, state.swirl * 0.16);
    shadow.material.uniforms.strength.value = 0.5 * Math.max(0, 1 - (Math.abs(state.pitch - FRONT) + Math.abs(state.roll)) * 1.1);
    ring.place(state.near);
    const stands = [...bottle.matrixWorld.elements, ...mead.value.toArray(), ...ripple.value.toArray(), y, height].map((n) => n.toFixed(5)).join();
    if (stands !== drawn) {
      drawn = stands;
      renderer.setRenderTarget(truth);
      renderer.setClearColor(0x000000, 0);
      renderer.render(apart, camera);
      renderer.setRenderTarget(null);
    }
    cloud.points.matrixWorld.copy(bottle.matrixWorld);
    cloud.uniforms.scale.value = (truth.height / 2) * camera.projectionMatrix.elements[5];
    cloud.uniforms.burst.value = THREE.MathUtils.smoothstep(state.dive, 0.45, 1);
    // Behind the points that open there is the dark where the walk begins.
    renderer.setClearColor(0x000000, THREE.MathUtils.smoothstep(state.dive, 0.5, 0.8));
    renderer.render(scene, camera);
  }
  function draw(time) {
    frame = 0;
    const dt = Math.min((time - (last || time - 16)) / 1000, 0.05);
    last = time;
    if (step(dt) || held) invalidate();
    else last = 0;
  }
  function step(dt) {
    const passed = dt;
    let still = true,
      moving = ring.advance(dt, goal.near);
    const room = ring.out < 0 ? 0 : 1;
    lift += (room - lift) * (reduced.matches ? 1 : 1 - Math.exp(-3 * dt));
    if (Math.abs(room - lift) > 0.002) moving = true;
    if (reduced.matches) {
      if (!held) state.yaw = settling ? goal.yaw : state.yaw;
      Object.assign(state, { pitch: held ? state.pitch : FRONT, near: goal.near, focus: goal.focus * goal.near });
      Object.assign(state, { roll: held ? state.roll : 0, slosh: [0, 0], stir: 0, swirl: 0 });
      Object.assign(speed, { yaw: 0, pitch: 0, roll: 0, slosh: [0, 0] });
    } else for (; dt > 0; dt -= 0.008) still = !advance(Math.min(dt, 0.008));
    // As the figure in the room, it is alive: it gathers, breathes and calls.
    const { time, come, call } = cloud.uniforms;
    if (reduced.matches) Object.assign(come, { value: 1 }), (call.value = 0);
    else {
      time.value += passed;
      come.value = Math.min(1, come.value + passed / 1.9);
      call.value += ((walk && come.value === 1 && !diving ? 1 : 0) - call.value) * (1 - Math.exp(-2 * passed));
      moving = true;
    }
    place();
    return moving || !still;
  }
  const nearest = (yaw) => Math.round(yaw / (Math.PI * 2)) * Math.PI * 2;
  function approach(on, y = LABEL.y) {
    if (diving > 0) return;
    if (on && walk) import("./walk.js").then(({ prepare }) => prepare(walk)).catch(() => {});
    goal.near = on ? 1 : 0;
    canvas.classList.toggle("is-near", on);
    if (on) {
      goal.focus = THREE.MathUtils.clamp(y, BOTTOM + 0.5, TOP - 0.3);
      const front = nearest(state.yaw);
      // Pressing the label brings it to the front.
      if (Math.abs(state.yaw - front) < 1.3 && Math.abs(goal.focus - LABEL.y) < LABEL.height / 2 + 0.1) {
        goal.yaw = front;
        settling = true;
      }
    }
    invalidate();
  }

  const canEnter = () => !!walk && !reduced.matches;
  /** Through the cup on the label, into the monastery; and back out of it. */
  async function enter() {
    if (diving > 0) return;
    diving = 1;
    Object.assign(goal, { near: 1, yaw: nearest(state.yaw) - SKY.angle, focus: SKY.y });
    settling = true;
    invalidate();
    try {
      const [{ prepare, enter: walkIn }] = await Promise.all([import("./walk.js"), new Promise((done) => setTimeout(done, 1050))]);
      await prepare(walk);
      const left = walkIn(walk);
      setTimeout(() => (away = diving > 0), 700);
      await left;
    } catch {
      walk = null; // it could not be: nothing is promised any more
      invite(false);
    }
    away = false;
    diving = -1;
    last = 0;
    Object.assign(goal, { yaw: nearest(state.yaw), near: walk ? 0 : 1, focus: LABEL.y });
    canvas.focus({ preventScroll: true });
    invalidate();
  }

  const ray = new THREE.Raycaster(),
    spot = new THREE.Vector2();
  /** What is under the pointer: the bottle, one of the panels or nothing. */
  function under(event) {
    const box = canvas.getBoundingClientRect();
    spot.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    ray.setFromCamera(spot, camera);
    if (goal.near) return { bottle: true };
    const [touched] = ray.intersectObjects(grip.children, false);
    if (touched) return { bottle: true, neck: bottle.worldToLocal(touched.point).y > 1.2 };
    const shown = ring.panels.filter((p) => p.mesh.visible).map((p) => p.mesh);
    const [sheet] = ray.intersectObjects(shown, false);
    return { panel: sheet && ring.panels.find((p) => p.mesh === sheet.object) };
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button || held || diving > 0) return;
    canvas.setPointerCapture(event.pointerId);
    held = { id: event.pointerId, x: event.clientX, y: event.clientY, t: event.timeStamp, far: 0, ...under(event) };
    // The neck tilts it; the body turns it; anywhere else, the panels go round.
    if (held.bottle) {
      settling = false;
      speed.yaw = 0;
    } else {
      Object.assign(ring.move, { held: true, speed: 0, to: null });
    }
    canvas.classList.add("is-held");
    invalidate();
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!held && event.pointerType === "mouse") {
      const { panel, bottle: ours } = under(event);
      canvas.classList.toggle("on-bottle", !!ours && canEnter());
      canvas.classList.toggle("on-panel", !!panel);
      ring.move.pause = !!panel;
      return;
    }
    if (event.pointerId !== held?.id) return;
    const dx = event.clientX - held.x,
      dy = event.clientY - held.y,
      dt = Math.max((event.timeStamp - held.t) / 1000, 0.004);
    held.far += Math.hypot(dx, dy);
    if (held.far < 6) return;
    if (!held.bottle) {
      const along = (-dx * 2 * tan * camera.position.z) / canvas.clientHeight;
      ring.move.at += along;
      ring.move.speed += (along / dt - ring.move.speed) * 0.4;
      Object.assign(held, { x: event.clientX, y: event.clientY, t: event.timeStamp });
      return invalidate();
    }
    const turn = THREE.MathUtils.lerp(0.0095, 0.0026, state.near);
    if (held.neck) {
      const to = THREE.MathUtils.clamp(state.roll - dx * 0.006, -1.45, 1.45);
      speed.roll += ((to - state.roll) / dt - speed.roll) * 0.4;
      state.roll = to;
    } else {
      state.yaw += dx * turn;
      speed.yaw += ((dx * turn) / dt - speed.yaw) * 0.4;
    }
    if (goal.near) {
      const unit = (2 * tan * camera.position.z) / canvas.clientHeight;
      goal.focus = THREE.MathUtils.clamp(goal.focus + dy * unit, BOTTOM + 0.5, TOP - 0.3);
      state.focus = goal.focus;
    } else {
      const to = THREE.MathUtils.clamp(state.pitch + dy * 0.006, -1.1, 1.2);
      speed.pitch += ((to - state.pitch) / dt - speed.pitch) * 0.4;
      state.pitch = to;
    }
    Object.assign(held, { x: event.clientX, y: event.clientY, t: event.timeStamp });
    invalidate();
  });
  function release(event, cancelled) {
    if (event.pointerId !== held?.id) return;
    const { far, t, bottle: ours, panel } = held;
    held = null;
    canvas.classList.remove("is-held");
    if (!ours) {
      ring.move.held = false;
      if (event.timeStamp - t > 90) ring.move.speed = 0;
      if (!cancelled && far < 6 && panel) panel.link.click();
      return invalidate();
    }
    if (event.timeStamp - t > 90) Object.assign(speed, { yaw: 0, pitch: 0, roll: 0 }); // stopped before letting go
    if (cancelled) return invalidate();
    if (far < 6 && canEnter()) return enter();
    if (far < 6) {
      const r = canvas.getBoundingClientRect();
      const up = 0.5 - (event.clientY - r.top) / r.height;
      approach(!goal.near, state.focus + up * 2 * tan * camera.position.z);
    }
    invalidate();
  }
  canvas.addEventListener("pointerup", (event) => release(event, false));
  canvas.addEventListener("pointercancel", (event) => release(event, true));
  canvas.addEventListener("keydown", (event) => {
    const turn = { ArrowLeft: -0.35, ArrowRight: 0.35 }[event.key];
    const move = { ArrowUp: 0.4, ArrowDown: -0.4 }[event.key];
    if (turn) {
      goal.yaw = (settling ? goal.yaw : state.yaw) + turn;
      settling = true;
    } else if (move && goal.near) goal.focus = THREE.MathUtils.clamp(goal.focus + move, BOTTOM + 0.5, TOP - 0.3);
    else if (event.key === "Enter" || event.key === " ") canEnter() ? enter() : approach(!goal.near);
    else if (event.key === "Escape" && goal.near) approach(false);
    else return;
    event.preventDefault();
    invalidate();
  });
  canvas.addEventListener("webglcontextlost", () => {
    figure.classList.remove("is-raised");
    figure.classList.add("is-flat");
    canvas.remove();
  });
  // A sideways swipe on the trackpad also takes the panels round.
  canvas.addEventListener(
    "wheel",
    (event) => {
      if (goal.near || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      Object.assign(ring.move, { at: ring.move.at + event.deltaX * 0.01, to: null });
      invalidate();
    },
    { passive: false },
  );
  // From the keyboard, the panel in turn comes to the front, marked.
  links.forEach((link, i) => {
    link.addEventListener("focus", () => {
      if (!link.matches(":focus-visible")) return;
      if (goal.near) approach(false);
      ring.pick(i);
      ring.bring(i);
      ring.move.pause = true;
      invalidate();
    });
    link.addEventListener("blur", () => {
      ring.pick(-1);
      ring.move.pause = false;
      invalidate();
    });
  });
  document.addEventListener("close", () => ((last = 0), invalidate()), true); // back from a panel seen whole
  document.addEventListener("visibilitychange", () => ((last = 0), invalidate()));

  figure.querySelector(".stage-box").append(canvas);
  new ResizeObserver(resize).observe(figure.querySelector(".stage-box"));
  resize();
  place();
  figure.classList.add("is-raised");
  // It only opens, and is only spoken of, if the walk is there.
  const says = canvas.getAttribute("aria-label");
  function invite(on) {
    figure.querySelector(".stage-walk").hidden = !on;
    figure.querySelector(".stage-near").hidden = on;
    canvas.setAttribute("aria-label", on ? says.replace("Intro para acercarse", "Intro para entrar en el monasterio") : says);
  }
  if (figure.dataset.walk && !reduced.matches)
    fetch(`${figure.dataset.walk}paseo.json`, { method: "HEAD" }).then(
      ({ ok }) => {
        if (!ok) return;
        walk = figure.dataset.walk;
        invite(true);
        invalidate();
      },
      () => {},
    );
  let waiting = 0;
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      last = 0;
      if (!visible && goal.near) {
        approach(false);
        Object.assign(state, { near: 0, focus: 0 });
      }
      invalidate();
      // The bottle first, alone; a second later, the panels.
      if (visible) waiting ||= setTimeout(() => (ring.comeOut(), invalidate()), 1000);
    },
    { threshold: 0.25 },
  ).observe(canvas);
  if (new URLSearchParams(location.search).has("debug")) {
    const show = (values) => (Object.assign(state, values), (goal.near = state.near), (goal.focus = state.focus || LABEL.y), place());
    window.__bottle = { enter, under, state, goal, speed, show, step, advance, place, approach, canvas, ring, camera, mead: mead.value };
  }
}
