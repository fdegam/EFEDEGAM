import * as THREE from "../../vendor/three/build/three.module.min.js";
import { MeshoptDecoder } from "../../vendor/three/addons/libs/meshopt_decoder.module.js";
import { material, SHEETS } from "./walk-materials.js";

/**
 * The walk through the monastery. Nothing is there beforehand: the space is
 * read around whoever walks (columns of stretched light first, then grains,
 * then stone and wood) and comes undone behind them. It begins in the air: the
 * whole monastery, drawn in points as an axonometric in the dark; walking
 * comes down from there to the ground. It follows a path in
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
    for (const name of ["1.bin", "sombra.bin", "nube1.bin"]) json.file(name).catch(() => delete json.files[name]);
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

/** The part under the egg-box roof, where the sky is seen from inside. */
const WINERY = 2;
/** Where its end glazing stands, clear from floor to roof. */
const PANE = -34.72;
/** The middle of it all, and how much walking the descent takes, in metres. */
const MIDDLE = new THREE.Vector3(5, 1, -43),
  DESCENT = 15;

/** How far from being solid a place is: 0, solid; 1, only points. */
const READ = /* glsl */ `
  uniform vec3 me, ahead;
  uniform float reach, time;
  float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h(i), h(i + 1.), f); }
  float vn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float unread(vec3 p, vec2 foot) {
    vec3 r = p - me;
    // The same all along each line, so that it comes and goes with the building itself.
    float n = .28 * vn2(foot * 13.) + .36 * vn2(foot * 2.6) + .36 * vn2(foot * .6);
    n = .5 + (n - .5) * 1.7;
    float far = length(r * vec3(1., .62, 1.));
    // The floor is read first; the heights, last. What lies behind, sooner undone.
    float e = far * (1. - .26 * dot(normalize(r), ahead)) + .26 * max(r.y - .6, 0.) + (n - .5) * reach * .8;
    return mix(1., smoothstep(reach * .60, reach * 1.45, e), smoothstep(.0, .6, reach));
  }`;

/**
 * The monastery as points, all of it and always there, near and far, also
 * behind what is already solid. The code passes and turns it into stone.
 */
const CLOUD = {
  vertexShader: /* glsl */ `
    ${READ}
    attribute vec4 q;
    uniform vec3 corner;
    uniform float size, unit, share, exposure, flight, born, zoom, air;
    uniform vec3 middle;
    uniform sampler2D depths;
    uniform mat4 unproject;
    varying vec3 tint;
    void main() {
      vec3 p = q.xyz * size + corner;
      p = vec3(p.x, p.z, -p.y);
      float w = floor(q.w * 65535. + .5), both = floor(w / 256.), kind = mod(both, 4.), made = floor(both / 4.), light = mod(w, 256.) / 255.;
      float id = h(dot(q.xyz, vec3(913., 377., 611.)));
      float d = unread(p, p.xz);
      // As the code passes, its points run down the column and find their place.
      float loose = smoothstep(.16, .45, d) * smoothstep(.92, .55, d);
      p.y += loose * (fract(id * 7. - time * (.12 + .2 * id)) - .25) * (.35 + 1.5 * h2(floor(p.xz * 4.)));
      // Some leave the surface and rise, so that above there is air and not nothing.
      float loss = step(.88, id), up = fract(id * 53. + time * .018);
      p.y += loss * up * up * 22. * smoothstep(.45, .9, d) * (1. - .6 * flight);
      // Seen from the air it all comes loose towards the edges.
      float out_ = length(p.xz - middle.xz) + 16. * (vn2(p.xz * .11) - .5), loose2 = smoothstep(42., 92., out_);
      p.y += flight * loose2 * id * id * 16.;
      p.xz += loss * up * 1.6 * sin(id * vec2(300., 500.) + time * .2);
      p += .035 * sin(time * vec3(.7, .9, .6) + id * vec3(40., 70., 90.)) * smoothstep(.5, 1., d);
      vec4 v = viewMatrix * vec4(p, 1.);
      gl_Position = projectionMatrix * v;
      float far = -v.z / zoom;
      gl_PointSize = clamp(unit * (kind > 1.5 ? 20. : 26.) * (.6 + .8 * id) / far, 1.5 * unit, 5.5 * unit);
      // Seen through walls, fainter.
      vec2 s = gl_Position.xy / gl_Position.w * .5 + .5;
      float z = texture2D(depths, s).r;
      vec4 b = unproject * vec4(vec3(s, z) * 2. - 1., 1.);
      float hidden = smoothstep(.25, 1.2, length(p - cameraPosition) - length(b.xyz / b.w - cameraPosition)) * (1. - flight);
      float near = smoothstep(.9, 2.6, far), mist = mix(mix(1., .16, smoothstep(14., 95., far)), 1., flight);
      float shine = 2.6 * (.42 + 1.4 * light * exposure) * (1. - .55 * loss * up) * (kind > 1.5 ? 1.45 : kind > .5 ? .55 : 1.);
      shine *= .72 + .5 * step(.965, fract(id * 31. + time * .11)) * 3. + .28 * sin(time * 1.3 + id * 60.);
      float warm = (1. - smoothstep(.30, .72, d + .3 * (id - .5))) + .20 * step(.93, id);
      vec3 cool = mix(vec3(.06, .25, .80), vec3(.16, .70, .92), clamp(light * 1.5 + .35 * (id - .5), 0., 1.));
      tint = mix(cool, vec3(1., .66, .30), clamp(warm, 0., 1.)) * shine * mist * near * mix(1., .42, hidden) * smoothstep(.10, .34, d) * share;
      // From the air, each thing in its own colour under a light that opens
      // from the cloister outwards.
      vec3 own = made < .5 ? vec3(.92, .80, .62) : made < 1.5 ? vec3(.86, .50, .24) : made < 2.5 ? vec3(.26, .62, .10) : made < 3.5 ? vec3(.80, .92, 1.) : made < 4.5 ? vec3(.62, .74, .86) : made < 5.5 ? vec3(.86, .34, .18) : made < 6.5 ? vec3(.30, .34, .16) : vec3(2.6, 1.6, .8);
      float pool = .16 + 1.25 * exp(-out_ * out_ / 1900.);
      own *= (.16 + 1.25 * light) * pool * (kind > 1.5 ? 1.5 : 1.) * (.6 + .8 * id) * (1. - .93 * loose2);
      own = mix(own, vec3(.10, .34, .80) * dot(own, vec3(.5)), .55 * smoothstep(25., 70., out_));
      tint = mix(tint, own * air, flight) * smoothstep(0., .22, born * 1.5 - out_ / 88. - .22 * id);
      if (d < .1 || far < .3) gl_Position = vec4(2., 2., 2., 1.);
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 tint;
    void main() {
      float o = length(gl_PointCoord - .5) * 2.;
      gl_FragColor = vec4(tint * (1. - smoothstep(.35, 1., o)), 1.);
    }`,
};

/**
 * Here and there in the cloud a glint: a short fall of light that breaks into
 * filaments where it lands, its colours slightly apart, as through a prism.
 * Each stays in its place, so that walking past them tells near from far.
 */
const GLINT = {
  vertexShader: /* glsl */ `
    ${READ}
    uniform float flight, born;
    attribute vec3 foot;
    attribute float seed;
    varying vec2 at;
    varying float id, glow;
    void main() {
      float life = time / (3.5 + 6. * h(seed * 17.)) + h(seed * 5.), turn = floor(life);
      life = fract(life);
      id = h(seed * 91. + turn * .37);
      vec3 p = vec3(foot.x, foot.z, -foot.y);
      p.y += 3.5 * id * id;
      float d = unread(p, p.xz), far = length(p - cameraPosition);
      // It lights up quickly and goes out slowly, and most of the time it is not there.
      glow = smoothstep(.0, .05, life) * smoothstep(.42, .08, life) * smoothstep(.45, .85, d) * smoothstep(2., 5., far) * mix(1., .35, smoothstep(20., 80., far)) * (1. - flight) * born;
      at = position.xy * 2.;
      vec3 side = normalize(cross(vec3(0., 1., 0.), p - cameraPosition));
      float tall = (.9 + 2.6 * h(seed * 29.)) * (.6 + far * .035);
      p += side * position.x * tall * .55 + vec3(0., position.y * tall, 0.);
      gl_Position = glow < .004 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);
    }`,
  fragmentShader: /* glsl */ `
    varying vec2 at;
    varying float id, glow;
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    float one(vec2 p) {
      // Fine lines falling from above, or rising, and brightest where they land.
      float y = (p.y + .45) * (id > .3 ? 1. : -1.), lines = pow(vn(vec2(p.x * 13. + id * 90., id * 7.)), 3.);
      float fall = lines * exp(-p.x * p.x * 26.) * smoothstep(-.03, .02, y) * exp(-max(y, 0.) * 3.4) * 1.5;
      // There, thin branches.
      vec2 q = vec2(p.x * 4.2, (p.y + .45) * 9.) + id * 60.;
      q += 1.1 * vec2(vn(q * 1.3), vn(q * 1.3 + 9.));
      float vein = pow(1. - abs(vn(q * 1.7) * 2. - 1.), 22.);
      float spot = exp(-(p.x * p.x * 9. + (p.y + .45) * (p.y + .45) * 120.));
      return fall + vein * spot * 1.6 + .10 * spot;
    }
    void main() {
      vec3 light = vec3(one(at + vec2(.012, .050)), one(at), one(at - vec2(.012, .050)));
      gl_FragColor = vec4(light * glow * vec3(.95, .95, 1.1) * smoothstep(1., .75, max(abs(at.x), abs(at.y))), 1.);
    }`,
};

/** Reads the space around the walker; `reach` is how far it is solid. */
const READING = /* glsl */ `
  uniform sampler2D colours, depths, cloud;
  uniform vec2 grid;
  uniform mat4 unproject, project;
  uniform vec3 eye, along;
  uniform float exposure, dark, day, flight;
  ${READ}
  float h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973) + .013); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  vec3 tone(vec3 x) { x *= exposure; x = (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14); return pow(clamp(x, 0., 1.), vec3(1. / 2.2)); }
  vec3 seen(vec2 u) { u.y = 1. - abs(1. - abs(u.y)); u.x = clamp(u.x, .001, .999); return tone(clamp(texture2D(colours, u).rgb, 0., 8.)); }
  vec3 world(vec2 u, out float z) { z = texture2D(depths, u).r; vec4 q = unproject * vec4(vec3(u, z) * 2. - 1., 1.); return q.xyz / q.w; }
  const vec3 LUM = vec3(.3, .59, .11);
  void main() {
    vec2 px = gl_FragCoord.xy, u = px / grid;
    float unit = grid.y / 720.;
    float z; vec3 p = world(u, z);
    bool sky = z > .99999;
    // Which way the surface faces, taken from the neighbour that lies on it.
    vec2 one = 1. / grid; float w;
    vec3 a = world(u + vec2(one.x, 0.), w) - p, b = p - world(u - vec2(one.x, 0.), w), e = world(u + vec2(0., one.y), w) - p, f = p - world(u - vec2(0., one.y), w);
    vec3 N = normalize(cross(dot(a, a) < dot(b, b) ? a : b, dot(e, e) < dot(f, f) ? e : f) + 1e-9);
    float d;
    // What is seen through the end glazing of the winery is read on the glass:
    // the garden beyond appears with it, however far away it is.
    vec3 beyond = p - eye;
    if (day > .5 && eye.x > PANE && p.x < PANE - .1 && eye.y + beyond.y * (PANE - eye.x) / beyond.x < 10.) {
      p = eye + beyond * (PANE - eye.x) / beyond.x;
      N = vec3(1., 0., 0.);
      sky = false;
    }
    if (sky) {
      // By day, over the winery, the sky is one more surface: it lies on the roof.
      vec3 ray = normalize(p - eye);
      p = eye + ray * min((12. - eye.y) / max(ray.y, 1e-3), 400.);
      N = vec3(0., -1., 0.);
    }
    if (dot(N, eye - p) < 0.) N = -N;
    float far = length((p - me) * vec3(1., .62, 1.)), deep_ = length(p - eye);

    // 1. The code. It runs over the building: plumb down the walls, down the
    // slope of the roofs, lying on the floors; its lines are so many
    // centimetres wide, and so they close up as they go away.
    float turn = floor(atan(N.x, N.z) / .3927 + .5) * .3927, lift = floor(asin(clamp(N.y, -1., 1.)) / .3927 + .5) * .3927;
    vec3 out_ = vec3(sin(turn), 0., cos(turn)), side_ = vec3(out_.z, 0., -out_.x), fall = vec3(-out_.x * sin(lift), cos(lift), -out_.z * sin(lift));
    if (abs(lift) > 1.2) { fall = along; side_ = vec3(along.z, 0., -along.x); }
    vec3 plane = cross(side_, fall), foot = p - fall * dot(p, fall);
    d = sky && (day < .5 || p.y < eye.y + .5) ? 1. : unread(p, foot.xz);
    float width = exp2(2. * floor(log2(max(deep_, .7) * .0105) * .5)), m = dot(p, side_), run_ = dot(p, fall) / width;
    float x = m / width + 57. * turn + 31. * lift, col = floor(x), wideCol = floor(x / 4.);
    // Each line holds on to the brightest it finds on the same surface.
    float len = pow(d, 1.4) * (.25 + 2.4 * h(col + 17.)) * step(.10, h(col + 4.)), best = -1.;
    vec2 by = u;
    if (d > .02 && d < .995 && !sky) {
      vec4 c0 = project * vec4(p, 1.), c1 = project * vec4(p + fall * len * (h(col + 31.) > .72 ? -1. : 1.), 1.);
      for (int k = 0; k < STEPS; k++) {
        float s = float(k) / float(STEPS);
        vec4 c = mix(c0, c1, s);
        vec2 v = c.xy / c.w * .5 + .5;
        if (c.w < .1 || v.x < .001 || v.x > .999 || v.y < .001 || v.y > .999) break;
        float vz; vec3 there = world(v, vz);
        if (abs(dot(there - p, plane)) > .30) continue;
        float l = dot(texture2D(colours, v).rgb * exposure, LUM);
        l = l / (l + .35) * (1. - s * .62) + .05 * h2(vec2(col, floor(s * 40.))) * d;
        if (l > best) { best = l; by = v; }
      }
    }
    float apart = (.0012 + .010 * abs(u.x - .5)) * d * (1.25 - d);
    vec3 pulled = vec3(seen(vec2(by.x + apart, by.y)).r, seen(by).g, seen(vec2(by.x - apart, by.y)).b);
    float lum = dot(pulled, LUM);
    float patch_ = .5 * vn(m * 1.1 - time * .16) + .3 * vn(m * 4.6 + time * .25) + .2 * h(col);
    float lit = smoothstep(.40, .74, patch_);
    float hold = vn(run_ * width * 1.3 + h(floor(x / 2.)) * 40. + time * .9);
    float distant = mix(1., .16, smoothstep(reach, reach + 30., far));
    // Blue as long as it is only read; honey where it is about to be stone.
    float cold = smoothstep(.30, .85, d + .5 * (vn(m * 1.7 + 11. + time * .05) - .5));
    vec3 honey = mix(vec3(1., .52, .18), vec3(1., .84, .58), lit * lum);
    vec3 blue = mix(mix(vec3(.05, .20, .62), vec3(.10, .52, .66), vn(m * 2.4 + 40.)), vec3(.66, .92, 1.), smoothstep(.40, 1., lum) * (.25 + .45 * lit));
    vec3 tint = mix(honey, blue * 1.25, cold);
    vec3 thread = tint * (.03 + .05 * cold + 1.25 * pow(lum, 1.15)) * (.30 + .85 * lit) * (.55 + .6 * hold) * distant * (.55 + .6 * h(col + 3.));
    // Written in stretches, with nothing between them, that run along each line.
    float pace = (h(col + 5.) > .35 ? 1. : -.6) * (.5 + 2.2 * h(col + 8.));
    float line = run_ / mix(26., 8., h(col + 2.)) + time * pace + h(col) * 50.;
    float written = smoothstep(.0, .16, fract(line)) * smoothstep(1., .55, fract(line)) * step(.36, h2(vec2(col, floor(line))));
    thread *= (.10 + 1.15 * written) * smoothstep(.5, .36, abs(fract(x) - .5));
    // And along some, ticks of light: what is being read.
    float slot = fract(x / 4.), run = run_ / 2.2 + time * (2. + 7. * h(wideCol + 5.)) * (h(wideCol) > .5 ? 1. : -1.);
    float word = step(.45, h2(vec2(wideCol, floor(run / 7.))));
    float tick = step(.70, h(wideCol + 9.)) * step(.25, slot) * step(slot, mix(.42, .85, h2(vec2(wideCol, floor(run) + .5)))) * step(.42, fract(run)) * step(.30, h2(vec2(wideCol, floor(run)))) * word;
    thread += tick * mix(vec3(1., .78, .46), vec3(.55, .90, 1.), cold * step(.22, h(wideCol + 21.))) * (.14 + .75 * lum) * distant * smoothstep(.35, .8, d);
    thread = 1. - exp(-thread * 1.3);
    float passing = smoothstep(.16, .46, d) * (1. - smoothstep(.70, .99, d));
    thread *= sky ? 0. : passing;

    // Behind it all, the cloud, in a dark that is blue and not empty.
    vec3 deep = vec3(.006, .015, .034) + vec3(.004, .020, .046) * (1. - abs(u.y - .45))*.5;
    vec3 cloudy = deep + texture2D(cloud, u).rgb;
    cloudy = 1. - exp(-(cloudy - deep * .8 * flight) * 1.35);

    // 2. In grains: points of light that lie on the surface itself.
    float cell = exp2(floor(log2(max(deep_, .8) * .009)));
    vec3 g = p / cell, id = floor(g);
    float grain = h3(id), size = .42 - .24 * grain;
    float point = 1. - smoothstep(size * .55, size, length(fract(g) - .5 - .42 * (vec3(grain, h3(id + 3.), h3(id + 5.)) - .5)));
    point *= step(.24 + .3 * sin(time * 1.7 + grain * 40.) * grain, grain * .8 + .28);
    vec3 solid = vec3(seen(vec2(u.x + apart, u.y)).r, seen(u).g, seen(vec2(u.x - apart, u.y)).b);
    float own = dot(solid, LUM);
    float chill = smoothstep(.16, .62, d + .45 * (vn(m * 1.7 + 11. + time * .05) - .5));
    vec3 grains = mix(mix(vec3(1., .55, .20), vec3(1., .88, .66), own), mix(vec3(.10, .42, .85), vec3(.60, .92, 1.), own), chill) * (.10 + 1.7 * own) * point * (.75 + 1.3 * step(.93, grain));

    // 3. And solid.
    float rough = .16 * (h3(id + 7.) - .5) * smoothstep(.01, .08, d);
    vec3 read = cloudy + thread + (sky ? 0. : 1.) * grains * (1. - smoothstep(.42, .80, d + rough));
    vec3 c = mix(solid, read + solid * .30 * mix(vec3(1., .78, .52), vec3(.30, .60, 1.), chill) * (1. - smoothstep(.30, .62, d)), smoothstep(.03, .36, d + rough));
    float edge = d * (1. - d) * 4.;
    c += edge * step(.991, h2(floor(px / (1.5 * unit)) + floor(time * 12.))) * mix(vec3(1., .74, .40), vec3(.5, .86, 1.), chill) * (.08 + .4 * own);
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
  const daylight = { value: 0 };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(2500, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { s: { value: sun }, day: daylight },
      vertexShader: "varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec3 d;uniform vec3 s;uniform float day;void main(){vec3 v=normalize(d);float h=max(v.y,0.);vec3 c=mix(vec3(.16,.095,.045),vec3(.012,.010,.009),pow(h,.35));c+=vec3(1.,.6,.25)*pow(max(dot(v,s),0.),10.)*.10;c=mix(c,mix(vec3(.50,.68,.80),vec3(.16,.38,.68),pow(h,.6))+vec3(1.,.9,.7)*pow(max(dot(v,s),0.),24.)*.8,day);gl_FragColor=vec4(c,1.);}",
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
    const turf = mesh.m === "lawn",
      o = turf ? new THREE.InstancedMesh(geometry, look, SHEETS + 1) : new THREE.Mesh(geometry, look);
    if (turf) for (let i = 0; i <= SHEETS; i++) o.setMatrixAt(i, new THREE.Matrix4());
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
    project: { value: new THREE.Matrix4() },
    eye: { value: new THREE.Vector3() },
    along: { value: new THREE.Vector3(0, 0, 1) },
    day: { value: 0 },
    flight: { value: 1 },
    born: { value: 0 },
    zoom: { value: 1 },
    air: { value: 1 },
    middle: { value: MIDDLE },
    time: { value: 0 },
    exposure: { value: 1 },
    dark: { value: 0 },
    cloud: { value: null },
  };
  const veil = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false });
  U.cloud.value = veil.texture;
  const mist = new THREE.Scene();
  const mistLook = new THREE.ShaderMaterial({
    ...CLOUD,
    uniforms: { ...U, corner: { value: new THREE.Vector3(...json.cloud.lo) }, size: { value: json.cloud.size }, unit: { value: 1 }, share: { value: 1.35 } },
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    depthTest: false,
    depthWrite: false,
  });
  const glintLook = new THREE.ShaderMaterial({
    ...GLINT,
    uniforms: U,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    depthTest: false,
    depthWrite: false,
  });
  /** The cloud comes in two: the first is already all of it, thinner. */
  function rise(k) {
    json.file(`nube${k + 1}.bin`).then((bytes) => {
      if (closed) return;
      const n = json.cloud.n[k],
        out = new Uint8Array(n * 8);
      MeshoptDecoder.decodeVertexBuffer(out, n, 8, new Uint8Array(bytes));
      const g = new THREE.BufferGeometry();
      g.setAttribute("q", new THREE.BufferAttribute(new Uint16Array(out.buffer), 4, true));
      g.setDrawRange(0, n);
      const points = new THREE.Points(g, mistLook);
      points.frustumCulled = false;
      mist.add(points);
      mistLook.uniforms.share.value = k ? 1 : 1.35;
      if (!k) {
        // The glints, on some of its points.
        const many = phone ? 260 : 520,
          foot = new Float32Array(many * 3),
          seed = new Float32Array(many),
          q = new Uint16Array(out.buffer);
        for (let i = 0; i < many; i++) {
          const from = Math.floor(((i + 0.5) * n) / many) * 4;
          for (let j = 0; j < 3; j++) foot[i * 3 + j] = json.cloud.lo[j] + (q[from + j] / 65535) * json.cloud.size;
          seed[i] = (i * 0.618) % 1;
        }
        const quad = new THREE.InstancedBufferGeometry();
        quad.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
        quad.setIndex([0, 1, 2, 0, 2, 3]);
        quad.setAttribute("foot", new THREE.InstancedBufferAttribute(foot, 3));
        quad.setAttribute("seed", new THREE.InstancedBufferAttribute(seed, 1));
        quad.instanceCount = many;
        const glints = new THREE.Mesh(quad, glintLook);
        glints.frustumCulled = false;
        mist.add(glints);
      }
      if (!k && !phone) rise(1);
    }).catch(() => {});
  }
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ depthTest: false, uniforms: U, defines: { STEPS: phone ? 9 : 20, PANE: `(${PANE})` }, vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: READING }),
  );
  const paper = new THREE.Scene().add(screen),
    flat = new THREE.Camera();

  /* Who walks. */
  const me = { fly: 0, land: 0, born: 0, part: 0, d: 0, speed: 0, turn: 0, tilt: 0, still: 0, open: 0, over: 0, time: 0 };
  const keys = new Set();
  let held = null,
    closed = false,
    leaving = false,
    shown = -1,
    frame = 0,
    last = 0,
    quality = 1,
    lens = 55,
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
    veil.setSize(s.x, s.y);
    mistLook.uniforms.unit.value = (s.y / 720) * 1.25;
    U.grid.value.copy(s);
    camera.aspect = w / h;
    lens = w < h ? 68 : 55;
  }
  /** +1 if it looks along the path, -1 if it has turned round. */
  const heading = () => {
    if (me.fly < 1) return 1;
    const at = parts[me.part].track.read(me.d);
    return Math.cos(at.yaw + me.turn - at.way) >= 0 ? 1 : -1;
  };
  function advance(dt) {
    me.time += dt;
    const { track: path, group } = parts[me.part];
    const above = !me.part && me.fly < 1;
    if (!group && !above) return; // still on its way
    if (mist.children.length) me.born = Math.min(1, me.born + dt / 3.4);
    me.land += (smoothstep(me.fly, 0.88, 1) - me.land) * (1 - Math.exp(-1.5 * dt));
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
      if (above) me.speed += me.fly > 0.72 ? (me.speed < -0.1 ? -1 : 1) * 2.4 * dt : 0;
      else if (toEnd < 1.4 && me.part < parts.length - 1) me.speed += (me.speed < -0.1 ? -1 : 1) * 3.2 * dt;
      else if (toStart < 1.4 && me.part) me.speed += (me.speed < -0.1 ? -1 : 1) * 3.2 * dt;
    }
    me.speed = clamp(me.speed, -5.5, 5.5);
    // On a tight bend it slows down: nobody turns their head that fast.
    let bend = 0.01;
    for (const off of [-0.6, -0.3, 0, 0.3, 0.6]) bend = Math.max(bend, Math.abs(path.read(me.d + off + 0.15).yaw - path.read(me.d + off - 0.15).yaw) / 0.3);
    if (above) {
      // Coming down, or going back up; the ground waits until it is there.
      me.fly += (me.speed * dt) / DESCENT;
      if (!group) me.fly = Math.min(me.fly, 0.85);
      if (me.fly > 1) me.fly = 1;
      if (me.fly < 0) {
        me.over += me.fly * DESCENT;
        me.fly = 0;
      }
    } else me.d += Math.sign(me.speed) * Math.min(Math.abs(me.speed), 1.25 / bend) * dt;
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
        me.fly = Math.max(0, 1 + me.d / DESCENT);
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
      const rest = !above && Math.abs(around(me.turn)) > 2 ? Math.PI * Math.sign(around(me.turn)) : 0;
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
      rise = Math.tan(clamp(at.pitch + me.tilt, -0.5, 0.62));
    const sway = Math.min(1, Math.abs(me.speed) / 2);
    camera.position.set(at.x, at.y + EYE + 0.018 * sway * Math.sin(me.d * 4.4), at.z);
    const low = me.part ? 1 : me.fly,
      flight = 1 - low;
    // It never leans: to look up, the lens slides up, as architects photograph,
    // and the verticals of the building stay vertical.
    const half = Math.tan((lens * Math.PI) / 360);
    let open = half,
      face = yaw,
      lift = rise,
      flat_ = 1,
      close = 0.08;
    if (flight) {
      // From the air it is an axonometric: a lens so long that nothing
      // converges. On the way down it becomes the eye of someone standing.
      const e = low * low * (3 - 2 * low),
        wide = Math.max(88, 100 / camera.aspect),
        down = clamp(lerp(0.66, 0, e) - me.tilt * flight, 0.05, 1.2) * smoothstep(flight, 0, 0.12);
      open = Math.exp(lerp(Math.log(0.05), Math.log(half), e));
      face = yaw + (0.74 + 0.07 * Math.sin(me.time * 0.16)) * (1 - e);
      const tall = Math.exp(lerp(Math.log(wide), Math.log(12 * half), e));
      // The smaller it is seen, the more points fall together: each gives less light.
      U.air.value = clamp((88 / tall) ** 2 * (mistLook.uniforms.share.value > 1 ? 3 : 1), 0.1, mistLook.uniforms.share.value);
      const away = tall / (2 * open),
        near_ = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(6).add(camera.position);
      near_.lerp(MIDDLE, 1 - e);
      camera.position.set(near_.x - Math.sin(face) * away, near_.y + Math.tan(down) * away, near_.z + Math.cos(face) * away);
      lift = lerp(-Math.tan(down), rise - Math.tan(down), e);
      flat_ = Math.cos(down);
      close = Math.max(0.08, away * 0.06);
    }
    camera.near = close;
    camera.fov = (Math.atan(open) * 360) / Math.PI;
    camera.updateProjectionMatrix();
    camera.rotation.set(0, -face, 0);
    camera.updateMatrixWorld();
    camera.projectionMatrix.elements[5] *= flat_;
    camera.projectionMatrix.elements[9] = (lift / open) * flat_;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    U.flight.value = smoothstep(flight, 0.04, 0.7);
    U.zoom.value = half / open;
    U.born.value = me.born * (1 - smoothstep(Math.abs(Math.min(0, me.over)), 0, 3));
    if (!me.part && group) group.visible = low > 0.85;
    sky.position.copy(camera.position);
    lamp.value = at.l;
    // Between two parts everything is undone, and there is an instant of dark.
    const first = me.part === 0,
      final = me.part === parts.length - 1;
    const near = Math.min(first ? 9 : me.d, final ? 9 : path.length - me.d);
    const breath = 1 + 0.5 * me.still + 0.05 * Math.sin(me.time * 0.9) * me.still;
    const ready = shown === me.part ? 1 : 0;
    U.reach.value = Math.max(0.02, 1.4 * at.r * breath * (me.part ? 1 : me.land) * smoothstep(near, 0.4, 4.5) * me.open * ready * (1 - smoothstep(Math.abs(me.over), 0, 3)));
    U.dark.value = smoothstep(near, 0, 1.1) * Math.min(1, me.open * 3);
    U.exposure.value = at.ex;
    U.day.value = daylight.value = me.part === WINERY ? 1 : 0;
    U.time.value = me.time;
    U.unproject.value.copy(camera.projectionMatrixInverse).premultiply(camera.matrixWorld);
    U.project.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    U.eye.value.copy(camera.position);
    U.me.value.copy(camera.position);
    if (Math.abs(Math.sin(at.way)) > 0.8) U.along.value.set(1, 0, 0);
    else if (Math.abs(Math.sin(at.way)) < 0.6) U.along.value.set(0, 0, 1);
    U.me.value.y -= 1.2;
    U.ahead.value.set(Math.sin(face), 0, -Math.cos(face));
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(veil);
    renderer.render(mist, camera);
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
      me.tilt = clamp(me.tilt + dy * 0.0026, -0.62, 0.62);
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
    veil.dispose();
    mistLook.dispose();
    glintLook.dispose();
    mist.traverse((o) => o.geometry?.dispose());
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

  rise(0);
  load(0);
  const behind = [...document.body.children].filter((other) => !other.inert);
  for (const other of behind) other.inert = true;
  document.body.append(wrap);
  document.documentElement.classList.add("is-walking");
  resize();
  canvas.focus({ preventScroll: true });
  setTimeout(() => wrap.classList.add("is-in"), 60);
  frame = requestAnimationFrame(tick);
  if (new URLSearchParams(location.search).has("debug")) window.__walk = { mist, me, parts, advance, draw, load, leave, U, renderer, camera, canvas, resize };
  return left;
}
