import * as THREE from "../../vendor/three/build/three.module.min.js";
import { MeshoptDecoder } from "../../vendor/three/addons/libs/meshopt_decoder.module.js";
import { material } from "./walk-materials.js";

/**
 * The walk through the monastery. Nothing is there beforehand: the space is
 * read around whoever walks (columns of stretched light first, then grains,
 * then stone and wood) and comes undone behind them. It follows a path in
 * five parts, each loaded while walking through the one before.
 * Wheel, arrows or a finger to walk; drag to look around. Escape, the
 * browser's back, or walking back out through the start, to leave.
 */
const EYE = 1.62;
const PLACES = ["Portada, claustro y sala capitular", "Iglesia", "Bodega", "Barricas", "Escalera, planta primera y laboratorio"];
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const around = (a) => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;

let index = null; // asked for only once
export function prepare(base) {
  index ??= Promise.all([
    fetch(`${base}paseo.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error("paseo")))),
    MeshoptDecoder.ready,
  ]).then(([json]) => {
    json.files = [];
    json.file = (name) => (json.files[name] ??= fetch(base + name).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(name)))));
    for (const name of ["1.bin", "sombra.bin"]) json.file(name).catch(() => delete json.files[name]);
    return json;
  });
  index.catch(() => (index = null));
  return index;
}

/** What is seen at each step of a part: place, gaze, reach, light. */
function track(leg) {
  const STEP = 0.1;
  const P = leg.path,
    far = [0];
  for (let i = 1; i < P.length; i++) far.push(far[i - 1] + Math.hypot(...P[i].map((v, k) => v - P[i - 1][k])));
  const length = far.at(-1),
    n = Math.floor(length / STEP) + 1;
  const raw = [];
  for (let i = 0, k = 0; i < n; i++) {
    const d = i * STEP;
    while (k < P.length - 2 && far[k + 1] < d) k++;
    const f = clamp((d - far[k]) / (far[k + 1] - far[k] || 1), 0, 1);
    const [x, y, z] = P[k].map((v, j) => lerp(v, P[k + 1][j], f));
    raw.push([x, z, -y]);
  }
  /** Rounds off a list of numbers: `reach` steps to each side. */
  const soft = (list, reach) =>
    list.map((_, i) => {
      let sum = 0,
        all = 0;
      const wide = Math.min(reach, i, list.length - 1 - i); // the ends stay
      for (let j = -wide; j <= wide; j++) {
        const w = 1 + Math.cos((Math.PI * j) / (wide + 1));
        sum += w * list[i + j];
        all += w;
      }
      return sum / all;
    });
  const place = [0, 1, 2].map((k) => soft(raw.map((p) => p[k]), k === 1 ? 6 : 8));
  const at = (i) => place.map((list) => list[clamp(i, 0, n - 1)]);
  const last = at(n - 1).map((v, k) => (v - at(n - 9)[k]) / 8);
  const yaw = [],
    pitch = [],
    value = { r: [], ex: [], l: [] };
  for (let i = 0; i < n; i++) {
    const d = i * STEP,
      here = at(i);
    let to = [0, 0, 0];
    for (const ahead of [12, 24, 38]) {
      const over = Math.max(0, i + ahead - (n - 1));
      at(i + ahead).forEach((v, k) => (to[k] += (v + last[k] * over - here[k]) / 3));
    }
    let lift = 0.7;
    const gaze = leg.gaze.find((g) => d >= g.a && d < g.b)?.look ?? leg.stops.find((s) => d >= Math.min(s.d, length) - s.near && d < s.d + 0.4)?.look;
    if (gaze) {
      to = [gaze[0] - here[0], gaze[2] - here[1] - EYE, -gaze[1] - here[2]];
      lift = 1;
    }
    const turn = Math.atan2(to[0], -to[2]);
    yaw.push(i ? yaw[i - 1] + around(turn - yaw[i - 1]) : turn);
    pitch.push(Math.atan2(to[1], Math.hypot(to[0], to[2])) * lift);
    const now = leg.seg.findLast((s) => d >= s.d);
    for (const k in value) value[k].push(now[k]);
  }
  const all = { x: place[0], y: place[1], z: place[2], yaw: soft(yaw, 24), pitch: soft(pitch, 24) };
  // Which way it goes, whatever it looks at.
  const way = soft(yaw.map((_, i) => { const a = at(i - 4), b = at(i + 4); return Math.atan2(b[0] - a[0], -(b[2] - a[2])); }).reduce((l, v) => (l.push(l.length ? l.at(-1) + around(v - l.at(-1)) : v), l), []), 10);
  for (const k in value) all[k] = soft(value[k], 25);
  all.way = way;
  return {
    length: (n - 1) * STEP,
    read(d) {
      const f = clamp(d / STEP, 0, n - 1.001),
        i = Math.floor(f);
      const out = {};
      for (const k in all) out[k] = lerp(all[k][i], all[k][i + 1], f - i);
      return out;
    },
  };
}

function caskShape(sides) {
  const outline = [[0, -0.452], [0.262, -0.452], [0.262, -0.47], [0.292, -0.47]];
  for (let k = 0; k <= 10; k++) {
    const y = -0.47 + 0.094 * k;
    outline.push([0.292 + 0.053 * (1 - (y / 0.47) ** 2), y]);
  }
  outline.push([0.292, 0.47], [0.262, 0.47], [0.262, 0.452], [0, 0.452]);
  const shape = new THREE.LatheGeometry(outline.map((p) => new THREE.Vector2(...p)), sides).rotateX(Math.PI / 2).toNonIndexed();
  shape.computeVertexNormals();
  const { position, normal } = shape.attributes,
    v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++)
    if (Math.abs(normal.getZ(i)) < 0.75) {
      v.fromBufferAttribute(position, i);
      const r = Math.hypot(v.x, v.y) || 1;
      v.set(v.x / r, v.y / r, (0.106 * v.z) / 0.2209).normalize();
      normal.setXYZ(i, v.x, v.y, v.z);
    }
  return shape;
}

/** Reads the space around the walker; `reach` is how far it is solid. */
const READING = /* glsl */ `
  uniform sampler2D colours, depths;
  uniform vec2 grid;
  uniform mat4 unproject;
  uniform vec3 me, ahead;
  uniform float reach, yaw, wide, time, exposure, dark;
  float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973) + .013); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float vn(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h(i), h(i + 1.), f); }
  vec3 tone(vec3 x) { x *= exposure; x = (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14); return pow(clamp(x, 0., 1.), vec3(1. / 2.2)); }
  vec3 seen(vec2 u) { u.y = 1. - abs(1. - abs(u.y)); u.x = clamp(u.x, .001, .999); return tone(clamp(texture2D(colours, u).rgb, 0., 8.)); }
  vec3 world(vec2 u, out float z) { z = texture2D(depths, u).r; vec4 q = unproject * vec4(vec3(u, z) * 2. - 1., 1.); return q.xyz / q.w; }
  const vec3 LUM = vec3(.3, .59, .11);
  void main() {
    vec2 px = gl_FragCoord.xy, u = px / grid;
    float unit = grid.y / 720.;
    // Columns stay with the space when looking around.
    float x = (atan((u.x * 2. - 1.) * wide) + yaw) * 640. / atan(1.0);
    float col = floor(x / 2.6), wideCol = floor(x / 21.);
    float n = .30 * h(col) + .30 * vn(x * .09) + .40 * vn(x * .017 + 3.);
    float z; vec3 p = world(u, z), r = p - me;
    float far = length(r * vec3(1., .62, 1.));
    if (z > .99999) far = 400.;
    // The floor is read first; the heights, last. What lies behind, sooner undone.
    float e = far * (1. - .26 * dot(normalize(r), ahead)) + .26 * max(r.y - .6, 0.) + (n - .5) * reach * .8;
    float d = smoothstep(reach * .60, reach * 1.45, e);
    d = mix(1., d, smoothstep(.0, .6, reach));

    // 1. Stretched: each column holds on to the brightest it finds, above or below.
    float len = pow(d, 1.6) * (.16 + .95 * n) * step(.10, n), best = -1., by = u.y, side = z > .99999 || h(col + 31.) > .72 ? -1. : 1.;
    if (z > .99999) len = max(len, .35 + .6 * n);
    if (d > .02) for (int k = 0; k < STEPS; k++) {
      float s = float(k) / float(STEPS), y = max(u.y + side * len * s, .001);
      float l = dot(texture2D(colours, vec2(u.x, 1. - abs(1. - abs(y)))).rgb * exposure, LUM);
      l = l / (l + .35) * (1. - s * .62) + .05 * h2(vec2(col, floor(y * 120.))) * d;
      if (l > best) { best = l; by = y; }
    }
    float apart = (.0016 + .018 * abs(u.x - .5)) * d * (1.25 - d);
    vec3 pulled = vec3(seen(vec2(u.x + apart, by)).r, seen(vec2(u.x, by)).g, seen(vec2(u.x - apart, by)).b);
    float lum = dot(pulled, LUM);
    float patch_ = .5 * vn(x * .013 - time * .16) + .3 * vn(x * .055 + time * .25) + .2 * h(col);
    float lit = smoothstep(.40, .74, patch_);
    float hold = vn(u.y * 2.6 + h(floor(x / 3.)) * 40. + time * .9);
    float distant = mix(1., .22, smoothstep(reach * 1.1, reach * 1.1 + 34., far));
    vec3 honey = mix(vec3(1., .46, .12), vec3(1., .84, .56), lit * lum);
    vec3 thread = honey * (.03 + 1.7 * pow(lum, 1.25)) * (.05 + 2.2 * lit * lit) * (.22 + 1.1 * hold) * distant * (.35 + .9 * h(col + 3.));
    // Along some columns run beads of light, the code of what is being read.
    float run = u.y * 95. + time * (2. + 7. * h(wideCol + 5.)) * (h(wideCol) > .5 ? 1. : -1.);
    float bead = step(.90, h(wideCol + 9.)) * step(.30, fract(x / 21.)) * step(fract(x / 21.), .52) * step(.38, fract(run)) * step(.42, h2(vec2(wideCol, floor(run))));
    thread += bead * vec3(1., .80, .48) * (.25 + lum) * .9 * distant * smoothstep(.45, .9, d);
    thread = 1. - exp(-thread * 1.3);

    // 2. In grains: points of light that lie on the surface itself.
    float cell = exp2(floor(log2(max(far, .8) * .011)));
    vec3 g = p / cell, id = floor(g);
    float grain = h3(id), size = .5 - .28 * grain;
    float point = 1. - smoothstep(size * .55, size, length((fract(g) - .5) * vec3(1., 1., 1.)) * .82);
    point *= step(.24 + .3 * sin(time * 1.7 + grain * 40.) * grain, grain * .8 + .28);
    vec3 solid = vec3(seen(vec2(u.x + apart, u.y)).r, seen(u).g, seen(vec2(u.x - apart, u.y)).b);
    float own = dot(solid, LUM);
    vec3 grains = mix(vec3(1., .55, .20), vec3(1., .88, .66), own) * (.10 + 1.7 * own) * point * (.75 + 1.3 * step(.93, grain));

    // 3. And solid.
    float rough = .16 * (h3(id + 7.) - .5) * smoothstep(.01, .08, d);
    vec3 c = mix(solid, grains + solid * .22 * vec3(1., .72, .42), smoothstep(.03, .24, d + rough));
    c = mix(c, thread, smoothstep(.52, .86, d + rough));
    float edge = d * (1. - d) * 4.;
    c += edge * step(.991, h2(floor(px / (1.5 * unit)) + floor(time * 12.))) * vec3(1., .74, .40) * (.08 + .4 * own);
    c *= 1. - .82 * dot(u - .5, u - .5);
    c += (h2(px + fract(time)) - .5) * .02;
    gl_FragColor = vec4(c * dark, 1.);
  }`;

/** Opens the walk over the page. Resolves when it has been left. */
export async function enter(base) {
  const json = await prepare(base);
  const phone = matchMedia("(pointer: coarse)").matches;
  const wrap = document.createElement("div");
  wrap.className = "walk";
  wrap.setAttribute("role", "dialog");
  wrap.setAttribute("aria-modal", "true");
  wrap.setAttribute("aria-label", "Paseo por el monasterio");
  wrap.innerHTML = `<canvas tabindex="0" role="application" aria-label="Flechas arriba y abajo para andar, izquierda y derecha para mirar. Escape para salir."></canvas>
    <p class="walk-hint">${phone ? "Desliza hacia arriba para andar y a los lados para mirar." : "Rueda o flechas para andar. Arrastra para mirar."}</p>
    <p class="walk-place" aria-live="polite"></p>`;
  const canvas = wrap.querySelector("canvas"),
    hint = wrap.querySelector(".walk-hint"),
    said = wrap.querySelector(".walk-place");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene(),
    root = new THREE.Group();
  root.rotation.x = -Math.PI / 2; // the model's height is z
  scene.add(root);
  scene.fog = new THREE.FogExp2(new THREE.Color(0.1, 0.062, 0.03), 0.012);
  const sun = new THREE.Vector3(json.sun[0], json.sun[2], -json.sun[1]);
  const light = new THREE.DirectionalLight(new THREE.Color(1, 0.88, 0.7), 4);
  light.target.position.set(4, 2, -32);
  light.position.copy(light.target.position).addScaledVector(sun, 150);
  light.castShadow = true;
  Object.assign(light.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 10, far: 300 });
  light.shadow.mapSize.setScalar(phone ? 2048 : 4096);
  light.shadow.normalBias = 0.06;
  light.shadow.bias = -0.0005;
  scene.add(light, light.target);
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(2500, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { s: { value: sun } },
      vertexShader: "varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec3 d;uniform vec3 s;void main(){vec3 v=normalize(d);float h=max(v.y,0.);vec3 c=mix(vec3(.16,.095,.045),vec3(.012,.010,.009),pow(h,.35));c+=vec3(1.,.6,.25)*pow(max(dot(v,s),0.),10.)*.10;gl_FragColor=vec4(c,1.);}",
    }),
  );
  scene.add(sky);
  const camera = new THREE.PerspectiveCamera(72, 1, 0.08, 4000);

  /* The five parts. */
  const lamp = { value: 0 };
  const unpack = (bytes, mesh, key, count, stride) => {
    const [from, size] = mesh[key],
      out = new Uint8Array(count * stride);
    if (key === "i") MeshoptDecoder.decodeIndexBuffer(out, count, stride, new Uint8Array(bytes, from, size));
    else MeshoptDecoder.decodeVertexBuffer(out, count, stride, new Uint8Array(bytes, from, size));
    return out.buffer;
  };
  const place = (geometry, look, mesh) => {
    const o = new THREE.Mesh(geometry, look);
    o.position.set(...mesh.lo);
    o.scale.setScalar(mesh.sc * 65535);
    o.frustumCulled = false;
    return o;
  };
  const shape = (bytes, mesh) => {
    const g = new THREE.BufferGeometry();
    const p = new THREE.InterleavedBuffer(new Uint16Array(unpack(bytes, mesh, "p", mesh.n, 8)), 4);
    g.setAttribute("position", new THREE.InterleavedBufferAttribute(p, 3, 0, true));
    if (mesh.l) {
      g.setAttribute("bent", new THREE.InterleavedBufferAttribute(p, 1, 3, true));
      const l = new THREE.InterleavedBuffer(new Uint8Array(unpack(bytes, mesh, "l", mesh.n, 8)), 8);
      g.setAttribute("la", new THREE.InterleavedBufferAttribute(l, 4, 0, true));
      g.setAttribute("lb", new THREE.InterleavedBufferAttribute(l, 4, 4, true));
    }
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(unpack(bytes, mesh, "i", mesh.t, 4)), 1));
    return g;
  };
  const shownOnce = () => shown >= 0;
  const cask = caskShape(phone ? 16 : 24);
  const looks = {};
  const lookOf = (name) => (looks[name] ??= material(name, { sun: json.sun, lamp }));
  const parts = json.legs.map((leg) => ({ leg, track: track(leg), group: null, asked: false }));
  function load(i) {
    const part = parts[i];
    if (!part || part.asked) return;
    part.asked = true;
    json.file(`${i + 1}.bin`).then(
      (bytes) => {
        if (closed) return;
        const group = new THREE.Group();
        for (const mesh of part.leg.meshes) {
          const o = place(shape(bytes, mesh), material(mesh.m, { sun: json.sun, lamp, packed: { corner: new THREE.Vector3(...mesh.lo), size: mesh.sc * 65535 } }), mesh);
          o.receiveShadow = true;
          group.add(o);
        }
        const casks = new THREE.InstancedMesh(cask, lookOf("cask"), part.leg.barrels.length),
          m = new THREE.Matrix4(),
          q = new THREE.Quaternion();
        part.leg.barrels.forEach(([x, y, z, axis], k) => {
          q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(+(axis === 0), +(axis === 1), +(axis === 2)));
          casks.setMatrixAt(k, m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)));
        });
        casks.castShadow = casks.receiveShadow = true;
        casks.frustumCulled = false;
        group.add(casks);
        group.visible = false;
        root.add(group);
        // Its materials are made ready first, so that it does not stop when it appears.
        renderer.setRenderTarget(target);
        const ready = renderer.compileAsync(group, camera, scene);
        renderer.setRenderTarget(null);
        return ready.then(() => (part.group = group));
      },
    ).catch(() => {
      delete json.files[`${i + 1}.bin`];
      if (closed) return;
      if (!i && !shownOnce()) return leave();
      setTimeout(() => (part.asked = false), 3000);
    });
  }
  json.file("sombra.bin").then((bytes) => {
    if (closed) return;
    const hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    for (const mesh of json.shade.meshes) {
      const o = place(shape(bytes, mesh), hidden, mesh);
      o.castShadow = true;
      root.add(o);
    }
    renderer.shadowMap.needsUpdate = true;
  }).catch(() => {}); // without it, the sun simply casts no shadows

  /* How it is read. */
  const target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: phone ? 2 : 4, depthTexture: new THREE.DepthTexture(8, 8, THREE.UnsignedIntType) });
  const U = {
    colours: { value: target.texture },
    depths: { value: target.depthTexture },
    grid: { value: new THREE.Vector2() },
    unproject: { value: new THREE.Matrix4() },
    me: { value: new THREE.Vector3() },
    ahead: { value: new THREE.Vector3() },
    reach: { value: 0 },
    yaw: { value: 0 },
    wide: { value: 1 },
    time: { value: 0 },
    exposure: { value: 1 },
    dark: { value: 0 },
  };
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ depthTest: false, uniforms: U, defines: { STEPS: phone ? 18 : 40 }, vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: READING }),
  );
  const paper = new THREE.Scene().add(screen),
    flat = new THREE.Camera();

  /* Who walks. */
  const me = { part: 0, d: 0.4, speed: 3, turn: 0, tilt: 0, still: 0, open: 0, over: 0, time: 0 };
  const keys = new Set();
  let held = null,
    closed = false,
    leaving = false,
    shown = -1,
    frame = 0,
    last = 0,
    quality = 1,
    slow = 0;

  function resize() {
    const w = wrap.clientWidth || innerWidth,
      h = wrap.clientHeight || innerHeight;
    const budget = (phone ? 0.75e6 : 1.5e6) * quality;
    const ratio = Math.min(devicePixelRatio, Math.sqrt(budget / (w * h)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    target.setSize(s.x, s.y);
    U.grid.value.copy(s);
    camera.aspect = w / h;
    camera.fov = w < h ? 84 : 72;
    camera.updateProjectionMatrix();
    U.wide.value = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
  }
  /** +1 if it looks along the path, -1 if it has turned round. */
  const heading = () => {
    const at = parts[me.part].track.read(me.d);
    return Math.cos(at.yaw + me.turn - at.way) >= 0 ? 1 : -1;
  };
  function advance(dt) {
    me.time += dt;
    const { track: path, group } = parts[me.part];
    if (!group) return; // still on its way
    if (keys.size) {
      const go = (keys.has("ArrowUp") || keys.has("w") ? 1 : 0) - (keys.has("ArrowDown") || keys.has("s") ? 1 : 0);
      if (go) me.speed += (go * me.way * 3 - me.speed) * (1 - Math.exp(-3 * dt));
      const look = (keys.has("ArrowRight") || keys.has("d") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("a") ? 1 : 0);
      me.turn += look * 1.5 * dt;
    }
    if (held?.walking && performance.now() - held.t > 70) me.speed *= Math.exp(-9 * dt); // the finger has stopped
    if (!held?.walking) {
      if (!keys.size || Math.abs(me.speed) > 3.2) me.speed *= Math.exp(-1.5 * dt);
      // It does not stay in the dark between two parts.
      const toStart = me.d,
        toEnd = path.length - me.d;
      if (toEnd < 1.4 && me.part < parts.length - 1) me.speed += (me.speed < -0.1 ? -1 : 1) * 3.2 * dt;
      else if (toStart < 1.4 && me.part) me.speed += (me.speed < -0.1 ? -1 : 1) * 3.2 * dt;
    }
    me.speed = clamp(me.speed, -5.5, 5.5);
    // On a tight bend it slows down: nobody turns their head that fast.
    let bend = 0.01;
    for (const off of [-0.6, -0.3, 0, 0.3, 0.6]) bend = Math.max(bend, Math.abs(path.read(me.d + off + 0.15).yaw - path.read(me.d + off - 0.15).yaw) / 0.3);
    me.d += Math.sign(me.speed) * Math.min(Math.abs(me.speed), 1.25 / bend) * dt;
    if (me.d > path.length) {
      if (me.part === parts.length - 1) {
        me.over += me.d - path.length;
        me.d = path.length;
      } else if (parts[me.part + 1].group) {
        me.part++;
        me.d = 0;
        me.turn = around(me.turn);
      } else me.d = path.length;
    } else if (me.d < 0) {
      if (me.part) {
        me.part--;
        me.d = parts[me.part].track.length;
      } else {
        me.over += me.d;
        me.d = 0;
      }
    }
    // Walking on past the last room, or back out through the start, it all
    // comes undone little by little; insisting leaves, stopping brings it back.
    if (me.over * me.speed < 0) {
      me.over += me.speed * dt;
      me.d = me.over > 0 ? path.length : me.d;
    }
    if (Math.abs(me.speed) < 0.5) me.over *= Math.exp(-1.2 * dt);
    if (Math.abs(me.over) > 3) leave();
    const going = Math.abs(me.speed);
    me.still += ((going < 0.12 ? 1 : 0) - me.still) * (1 - Math.exp(-(going < 0.12 ? 0.5 : 2.5) * dt));
    // Walking, the gaze goes back to the path, whichever way it goes.
    if (!held && going > 0.35 && !keys.has("ArrowLeft") && !keys.has("ArrowRight")) {
      const rest = Math.abs(around(me.turn)) > 2 ? Math.PI * Math.sign(around(me.turn)) : 0;
      const pull = 1 - Math.exp(-0.32 * going * dt);
      me.turn += (rest - around(me.turn)) * pull;
      me.tilt += (0 - me.tilt) * pull;
    }
    if (me.d / path.length > 0.3) load(me.part + 1);
    if (me.d / path.length < 0.5) load(me.part - 1);
    me.open += ((leaving ? 0 : 1) - me.open) * (1 - Math.exp(-(leaving ? 4 : 1.1) * dt));
  }
  function draw() {
    const { track: path, group } = parts[me.part];
    if (shown !== me.part && group) {
      parts.forEach((p, i) => p.group && (p.group.visible = i === me.part));
      shown = me.part;
      said.textContent = PLACES[me.part];
      renderer.shadowMap.needsUpdate = true;
    }
    const at = path.read(me.d);
    const yaw = at.yaw + me.turn,
      pitch = clamp(at.pitch + me.tilt, -1.3, 1.3);
    const sway = Math.min(1, Math.abs(me.speed) / 2);
    camera.position.set(at.x, at.y + EYE + 0.018 * sway * Math.sin(me.d * 4.4), at.z);
    camera.rotation.set(pitch, -yaw, 0, "YXZ");
    camera.updateMatrixWorld();
    sky.position.copy(camera.position);
    lamp.value = at.l;
    // Between two parts everything is undone, and there is an instant of dark.
    const first = me.part === 0,
      final = me.part === parts.length - 1;
    const near = Math.min(first ? 9 : me.d, final ? 9 : path.length - me.d);
    const breath = 1 + 0.5 * me.still + 0.05 * Math.sin(me.time * 0.9) * me.still;
    const ready = shown === me.part ? 1 : 0;
    U.reach.value = Math.max(0.02, at.r * breath * smoothstep(near, 0.4, 4.5) * me.open * ready * (1 - smoothstep(Math.abs(me.over), 0, 3)));
    U.dark.value = smoothstep(near, 0, 1.1) * Math.min(1, me.open * 3);
    U.exposure.value = at.ex;
    U.yaw.value = yaw;
    U.time.value = me.time;
    U.unproject.value.copy(camera.projectionMatrixInverse).premultiply(camera.matrixWorld);
    U.me.value.copy(camera.position);
    U.me.value.y -= 1.2;
    U.ahead.value.set(Math.sin(yaw), 0, -Math.cos(yaw));
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(paper, flat);
  }
  function tick(now) {
    if (closed) return;
    frame = requestAnimationFrame(tick);
    const dt = Math.min((now - (last || now - 16)) / 1000, 0.05);
    // If it does not keep up, fewer points rather than fewer frames.
    slow = lerp(slow, now - last > 30 && now - last < 400 ? 1 : 0, 0.03);
    if (slow > 0.6 && quality > 0.3) {
      quality *= 0.72;
      slow = 0;
      resize();
    }
    last = now;
    advance(dt);
    draw();
    if (leaving && me.open < 0.03) finish();
  }

  /* Hands. */
  me.way = 1;
  const listen = new AbortController(),
    on = (target_, type, act, options) => target_.addEventListener(type, act, { signal: listen.signal, ...options });
  const begun = () => hint.classList.add("is-gone");
  on(wrap, "wheel", (event) => {
    event.preventDefault();
    if (Math.abs(me.speed) < 0.4) me.way = heading();
    const step = event.deltaMode ? event.deltaY * 32 : event.deltaY;
    me.speed += clamp(step, -140, 140) * 0.012 * me.way;
    me.turn += clamp(event.deltaX, -60, 60) * 0.002;
    begun();
  }, { passive: false });
  on(canvas, "pointerdown", (event) => {
    if (held || event.button) return;
    canvas.setPointerCapture(event.pointerId);
    const touch = event.pointerType !== "mouse";
    held = { id: event.pointerId, x: event.clientX, y: event.clientY, t: event.timeStamp, touch, far: 0 };
    if (touch) {
      me.speed *= 0.3;
      me.way = heading();
    }
    canvas.classList.add("is-held");
  });
  on(canvas, "pointermove", (event) => {
    if (event.pointerId !== held?.id) return;
    const dx = event.clientX - held.x,
      dy = event.clientY - held.y,
      dt = Math.max((event.timeStamp - held.t) / 1000, 0.004);
    if (held.touch) {
      // A finger walks upwards and looks sideways: whichever it began with.
      held.far += Math.hypot(dx, dy);
      held.upright = (held.upright ?? 0) + Math.abs(dy) - Math.abs(dx);
      if (held.far > 8) {
        held.walking = held.upright > 0;
        if (held.walking) {
          const step = -dy * 0.014 * me.way;
          me.speed = lerp(me.speed, clamp(step / dt, -5.5, 5.5), 0.35);
        } else me.turn -= dx * 0.005;
        begun();
      }
    } else {
      me.turn -= dx * 0.0032;
      me.tilt = clamp(me.tilt + dy * 0.0026, -1.1, 1.1);
    }
    Object.assign(held, { x: event.clientX, y: event.clientY, t: event.timeStamp });
  });
  const drop = (event) => {
    if (event.pointerId !== held?.id) return;
    held = null;
    canvas.classList.remove("is-held");
  };
  on(canvas, "pointerup", drop);
  on(canvas, "pointercancel", drop);
  on(window, "keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      return leave();
    }
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (event.key === "Tab") return event.preventDefault(); // nothing else here to go to
    if (!/^(Arrow(Up|Down|Left|Right)|[wasd])$/.test(key) || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    if (!keys.size && Math.abs(me.speed) < 0.4) me.way = heading();
    keys.add(key);
    begun();
  }, { capture: true });
  on(window, "keyup", (event) => keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key));
  on(window, "blur", () => keys.clear());
  on(window, "resize", resize);
  on(document, "visibilitychange", () => (last = 0));
  on(canvas, "webglcontextlost", () => leave(true));

  /* In and out. The browser's back also leaves. */
  let done;
  const left = new Promise((resolve) => (done = resolve));
  history.pushState({ ...history.state, paseo: true }, "");
  let gone = false;
  on(window, "popstate", () => {
    gone = true;
    leave();
  });
  function leave(now) {
    if (leaving && !now) return;
    leaving = true;
    if (!gone) history.back();
    gone = true;
    if (now === true) finish();
  }
  function finish() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(frame);
    listen.abort();
    scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose?.();
      o.dispose?.();
    });
    screen.geometry.dispose();
    screen.material.dispose();
    target.dispose();
    renderer.dispose();
    // First to the white of the cup; then, from it, to the bottle.
    wrap.classList.remove("is-in");
    setTimeout(() => {
      renderer.forceContextLoss();
      for (const other of behind) other.inert = false;
      document.documentElement.classList.remove("is-walking");
      wrap.classList.add("is-out");
      setTimeout(() => wrap.remove(), 700);
      done();
    }, 600);
  }

  load(0);
  const behind = [...document.body.children].filter((other) => !other.inert);
  for (const other of behind) other.inert = true;
  document.body.append(wrap);
  document.documentElement.classList.add("is-walking");
  resize();
  canvas.focus({ preventScroll: true });
  setTimeout(() => wrap.classList.add("is-in"), 60);
  frame = requestAnimationFrame(tick);
  if (new URLSearchParams(location.search).has("debug")) window.__walk = { me, parts, advance, draw, load, leave, U, renderer, camera, canvas, resize };
  return left;
}
