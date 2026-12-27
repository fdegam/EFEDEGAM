import * as THREE from "../../vendor/three/build/three.module.min.js";
import { MeshoptDecoder } from "../../vendor/three/addons/libs/meshopt_decoder.module.js";
import { material, SHEETS, skin, grove } from "./walk-materials.js";
import { dress, indoors, nothing, SHEER } from "./walk-finish.js";

/**
 * The walk through the monastery, free: whoever enters goes wherever they like,
 * room by room. The room they are in is there whole, from floor to roof; what
 * is not in it is undone, and is not even drawn: only a cloud of points is
 * left of it, always there. Going through a door, the next room is read from
 * the door outwards while the one behind comes apart. It begins in the air:
 * the whole monastery in points, as an axonometric in the dark, and comes
 * down by itself to the ground. Where one can stand was worked out beforehand (tools/walk).
 * W A S D or the arrows walk, dragging looks around, a press on the floor
 * goes there. Only Escape or the browser's back leave.
 */
const EYE = 1.62;
/** How fast one walks, in metres a second, and how long the descent takes, in seconds. */
const PACE = 2.5,
  DESCENT = 6;
/** Rooms that can be in sight at once (the one here, those coming undone) and the boxes that make one. */
const SLOTS = 3,
  BOXES = 5;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const around = (a) => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;

// The files of the walk come squeezed (gzip): the first two bytes say so.
async function open(r) {
  if (!r.ok) throw new Error(r.url);
  const bytes = await r.arrayBuffer(),
    [a, b] = new Uint8Array(bytes, 0, 2);
  return a === 31 && b === 139 ? new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : bytes;
}

let index = null; // asked for only once
export function prepare(base) {
  index ??= Promise.all([
    fetch(`${base}paseo.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error("paseo")))),
    MeshoptDecoder.ready,
  ]).then(([json]) => {
    json.files = [];
    json.base = base;
    json.file = (name) => (json.files[name] ??= fetch(base + name).then(open));
    for (const name of ["sur.bin", "suelo.bin", "sombra.bin", "nube1.bin"]) json.file(name).catch(() => delete json.files[name]);
    return json;
  });
  index.catch(() => (index = null));
  return index;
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

/** The middle of it all, seen from the air. */
const MIDDLE = new THREE.Vector3(5, 1, -43),
  NOWHERE = new THREE.Vector3(0, 9999, 0);

/** How far from being solid a place is: 0, solid; 1, only points. */
const READ = /* glsl */ `
  uniform vec3 me, lo[${SLOTS * BOXES}], hi[${SLOTS * BOXES}], from[${SLOTS}];
  uniform float front[${SLOTS}], time;
  float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h(i), h(i + 1.), f); }
  float vn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  // Each room is a few boxes: inside them it turns solid as its front passes,
  // floor first, and beyond its walls nothing does.
  float unread(vec3 p, vec2 foot) {
    // The same all along each line, so that it comes and goes with the building itself.
    float n = .28 * vn2(foot * 13.) + .36 * vn2(foot * 2.6) + .36 * vn2(foot * .6);
    n = (n - .5) * 1.7;
    float best = 1.;
    for (int s = 0; s < ${SLOTS}; s++) {
      if (front[s] <= 0.) continue;
      float beyond = 1e3;
      for (int b = 0; b < ${BOXES}; b++) {
        vec3 q = max(lo[s * ${BOXES} + b] - p, p - hi[s * ${BOXES} + b]);
        beyond = min(beyond, length(max(q, 0.)));
      }
      if (beyond > 3.) continue;
      vec3 r = p - from[s];
      float wide = 1.4 + .24 * min(front[s], 60.), e = length(r * vec3(1., .7, 1.)) + .3 * max(r.y - .6, 0.) + n * wide - front[s];
      best = min(best, max(smoothstep(-wide, wide * .7, e), smoothstep(.1, 1.9, beyond + n * .7 * step(.01, beyond))));
    }
    return best;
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

/** Reads the space: what is solid, what is code and what is only points. */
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
    if (sky) {
      // Where there is a sky to see, it is one more surface, not far away.
      p = eye + normalize(p - eye) * 24.;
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
    d = sky ? mix(1., unread(p, p.xz), day) : unread(p, foot.xz);
    // What is indoors, seen from outdoors, is never more than read.
    if (!sky) d = max(d, .74 * step(texture2D(colours, u).a, .3));
    if (d < .002) {
      // Whole: nothing else to work out.
      vec3 c = seen(u) * (1. - .82 * dot(u - .5, u - .5)) + (h2(px + fract(time)) - .5) * .02;
      gl_FragColor = vec4(c * dark, 1.);
      return;
    }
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
    float distant = mix(1., .16, smoothstep(12., 45., far));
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
  wrap.innerHTML = `<canvas tabindex="0" role="application" aria-label="W A S D o flechas para andar, izquierda y derecha para girar. Escape para salir."></canvas>
    <p class="walk-hint">${
      phone
        ? "<span>Toca el suelo para ir</span><span>Arrastra para mirar</span><span>Atrás para salir</span>"
        : "<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> andar</span><span>Arrastra para mirar</span><span>Pulsa el suelo para ir</span><span><kbd>Esc</kbd> salir</span>"
    }</p>
    <p class="walk-place" aria-live="polite"><button type="button" aria-expanded="false" aria-controls="walk-rooms"></button></p>
    <ul class="walk-rooms" id="walk-rooms" aria-label="Espacios" hidden></ul>
    ${phone ? '<i class="walk-stick" aria-hidden="true"><b></b></i>' : ""}`;
  const canvas = wrap.querySelector("canvas"),
    hint = wrap.querySelector(".walk-hint"),
    said = wrap.querySelector(".walk-place button"),
    list = wrap.querySelector(".walk-rooms"),
    stick = wrap.querySelector(".walk-stick");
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

  /* The rooms. */
  const lamp = { value: 0 },
    time = { value: 0 };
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
      if (mesh.made) {
        // Its place in the light's image, where it is in its own piece, how tall that stone is, and where it faces.
        const b = unpack(bytes, mesh, "l", mesh.n, 16),
          u = new THREE.InterleavedBuffer(new Uint16Array(b), 8),
          i = new THREE.InterleavedBuffer(new Int16Array(b), 8);
        g.setAttribute("map", new THREE.InterleavedBufferAttribute(u, 2, 0, true));
        g.setAttribute("inner", new THREE.InterleavedBufferAttribute(i, 3, 2, true));
        g.setAttribute("tall", new THREE.InterleavedBufferAttribute(u, 1, 5, true));
        g.setAttribute("turn", new THREE.InterleavedBufferAttribute(i, 2, 6, true));
        g.setIndex(new THREE.BufferAttribute(new Uint32Array(unpack(bytes, mesh, "i", mesh.t, 4)), 1));
        return g;
      }
      const l = new THREE.InterleavedBuffer(new Uint8Array(unpack(bytes, mesh, "l", mesh.n, 8)), 8);
      g.setAttribute("la", new THREE.InterleavedBufferAttribute(l, 4, 0, true));
      g.setAttribute("lb", new THREE.InterleavedBufferAttribute(l, 4, 4, true));
    }
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(unpack(bytes, mesh, "i", mesh.t, 4)), 1));
    return g;
  };
  const cask = caskShape(phone ? 16 : 24);
  const looks = {};
  const lookOf = (name) => (looks[name] ??= material(name, { sun: json.sun, lamp, time }));
  // What is hidden behind something else is not worked out: first the depth alone, then the colour.
  const first = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  const thin = new Set(["glass", "film", "shaft", "lawn", "leaf"]);
  // Of what is seen through, only the nearest sheet: its depth goes after everything solid, and its colour after that.
  const veiled = first.clone();
  veiled.transparent = true;
  const world = ([x, y, z]) => new THREE.Vector3(x, z, -y);
  const rooms = json.rooms.map((data) => ({
    ...data,
    out: ["sur", "norte", "oeste"].includes(data.id),
    open: ["sur", "norte", "oeste", "mirador", "apiario"].includes(data.id),
    lo: data.solid.map((b) => new THREE.Vector3(b[0], b[2], -b[4])),
    hi: data.solid.map((b) => new THREE.Vector3(b[3], b[5], -b[1])),
    from: new THREE.Vector3(),
    front: 0, // how far from there it is solid, in metres
    whole: 60, // from where on there is nothing left to read
    group: null,
    asked: false,
  }));
  // On every screen of the laboratory and the offices, the front page of EFEDEGAM.
  const cover = { value: null };
  const screens = () => {
    if (cover.asked) return;
    cover.asked = true;
    new THREE.TextureLoader().load(`${json.base}pantalla.webp`, (t) => {
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 4;
      cover.value = t;
    });
  };
  // The light of a room that was modelled again, and the room itself as it is reflected.
  const lightOf = (room) =>
    new THREE.TextureLoader().loadAsync(`${json.base}${room.id}.webp`).then((light) => {
      light.flipY = true;
      light.generateMipmaps = true;
      light.minFilter = THREE.LinearMipmapLinearFilter;
      light.anisotropy = phone ? 1 : 4;
      const [x0, y0, z0, x1, y1, z1] = room.hall;
      return {
        light: { value: light },
        power: { value: room.light },
        mirror: { value: nothing },
        shine: { value: 0 },
        probe: { value: new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, z0 + Math.min(3.9, (z1 - z0) * 0.55)) },
        lo: { value: new THREE.Vector3(x0, y0, z0) },
        hi: { value: new THREE.Vector3(x1, y1, z1) },
      };
    });
  // It is looked at once, from its middle, when it is first shown: that is what its steel and its varnish give back.
  function look(room) {
    const { lit, group } = room,
      cube = new THREE.WebGLCubeRenderTarget(phone ? 64 : 128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }),
      eye = new THREE.CubeCamera(0.1, 4000, cube),
      shown = scene.children.map((o) => o.visible),
      among = root.children.map((o) => o.visible),
      was = [group.visible, lamp.value, daylight.value];
    for (const o of scene.children) if (!o.isLight && o !== root && o !== sky) o.visible = false;
    for (const o of root.children) o.visible = o === group || o.castShadow;
    lamp.value = 0;
    daylight.value = 1;
    root.visible = sky.visible = group.visible = true;
    const [x, y, z] = lit.probe.value;
    eye.position.set(x, z, -y);
    sky.position.copy(eye.position);
    eye.updateMatrixWorld();
    eye.update(renderer, scene);
    scene.children.forEach((o, k) => (o.visible = shown[k]));
    root.children.forEach((o, k) => (o.visible = among[k]));
    [group.visible, lamp.value, daylight.value] = was;
    lit.mirror.value = cube.texture;
    lit.shine.value = 1;
    room.lit = null;
    room.cube = cube;
  }
  // The office chair is one, repeated; each with the light there is where it stands.
  let stool = null;
  function sit(room, group, lit) {
    stool ??= json.file("silla.bin").then((bytes) => shape(bytes, json.chair));
    stool.then((g) => {
      if (closed) return;
      const own = g.clone(),
        { lo, sc } = json.chair,
        size = sc * 65535,
        many = room.chairs.length;
      own.setAttribute("tone", new THREE.InstancedBufferAttribute(new Float32Array(room.chairs.flatMap((c) => c.slice(4))), 3));
      const chairs = new THREE.InstancedMesh(own, dress("chair", { sun: json.sun, lamp, time, packed: { corner: new THREE.Vector3(...lo), size }, room: lit, phone, cover }), many),
        inside = new THREE.Matrix4().compose(new THREE.Vector3(...lo), new THREE.Quaternion(), new THREE.Vector3(size, size, size));
      room.chairs.forEach(([x, y, z, a], k) => chairs.setMatrixAt(k, new THREE.Matrix4().makeRotationZ(a).setPosition(x, y, z).multiply(inside)));
      chairs.receiveShadow = true;
      chairs.frustumCulled = false;
      group.add(chairs);
    });
  }
  function load(i) {
    const room = rooms[i];
    if (room.asked) return;
    room.asked = true;
    Promise.all([json.file(`${room.id}.bin`), room.light ? lightOf(room) : null]).then(([bytes, lit]) => {
      if (closed) return;
      const group = new THREE.Group();
      if (room.meshes.some((mesh) => mesh.made && mesh.m === "thing")) screens();
      for (const mesh of room.meshes) {
        const packed = { corner: new THREE.Vector3(...mesh.lo), size: mesh.sc * 65535 };
        const o = place(shape(bytes, mesh), mesh.made ? dress(mesh.m, { sun: json.sun, lamp, time, packed, room: lit, phone, cover }) : material(mesh.m, { sun: json.sun, lamp, time, packed }), mesh);
        o.receiveShadow = true;
        if (o.material.transparent) o.renderOrder = 3;
        group.add(o);
        if (!thin.has(mesh.m)) {
          const depth = place(o.geometry, first, mesh);
          depth.renderOrder = -1;
          if (mesh.made && SHEER.has(mesh.m)) {
            depth.material = veiled;
            depth.renderOrder = 1;
            o.renderOrder = 2;
          }
          group.add(depth);
        }
      }
      if (room.chairs) sit(room, group, lit);
      if (room.barrels.length) {
        const casks = new THREE.InstancedMesh(cask, lookOf("cask"), room.barrels.length),
          m = new THREE.Matrix4(),
          q = new THREE.Quaternion();
        room.barrels.forEach(([x, y, z, axis, turn = 0], k) => {
          q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(axis === 0 ? Math.cos(turn) : 0, axis === 0 ? Math.sin(turn) : +(axis === 1), +(axis === 2)));
          casks.setMatrixAt(k, m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)));
        });
        casks.receiveShadow = true;
        casks.frustumCulled = false;
        group.add(casks);
      }
      group.visible = false;
      root.add(group);
      // Its materials are made ready first, so that it does not stop when it appears.
      renderer.setRenderTarget(target);
      const ready = renderer.compileAsync(group, camera, scene);
      renderer.setRenderTarget(null);
      delete json.files[`${room.id}.bin`]; // it is on the graphics card now
      return ready.then(() => {
        room.group = group;
        room.lit = room.hall && room.hall[3] - room.hall[0] < 119 ? lit : null; // outdoors there is only the sky to reflect
        room.glow = lit?.light.value;
        outdoors();
      });
    }).catch(() => {
      delete json.files[`${room.id}.bin`];
      if (!closed) setTimeout(() => (room.asked = false), 3000);
    });
  }

  /* Things that belong to no room. What is indoors, as seen through the
     windows from outdoors, which is only ever read as code; and the trees,
     which are points and nothing else. And the garden of the apiary: points too
     from afar, and leaves for whoever goes in. */
  // Within the apiary, its own inside is no skin.
  const home = { value: new THREE.Vector4(1, 0, 0, 0) };
  let within = null,
    trees = null,
    bed = null,
    haze = null,
    field = null,
    patio = null;
  function outdoors() {
    if (outdoors.asked) return;
    outdoors.asked = true;
    json.file("dentro.bin").then((bytes) => {
      if (closed) return;
      const group = new THREE.Group(),
        look = skin(home);
      for (const mesh of json.inside.meshes) group.add(place(shape(bytes, mesh), look, mesh));
      group.visible = false;
      root.add(group);
      within = group;
    }).catch(() => {});
    json.file("arboles.bin").then((bytes) => {
      if (closed) return;
      const { n, some, lo, size } = json.trees,
        out = new Uint8Array(n * 8),
        g = new THREE.BufferGeometry();
      MeshoptDecoder.decodeVertexBuffer(out, n, 8, new Uint8Array(bytes));
      const q = new THREE.InterleavedBuffer(new Uint16Array(out.buffer), 4);
      g.setAttribute("position", new THREE.InterleavedBufferAttribute(q, 3, 0, true));
      g.setAttribute("seed", new THREE.InterleavedBufferAttribute(q, 1, 3));
      g.setDrawRange(0, phone ? some : n);
      trees = new THREE.Points(g, grove({ sun, time, unit: U.unit, share: phone ? 1.6 : 1 }));
      trees.position.set(...lo);
      trees.scale.setScalar(size);
      trees.frustumCulled = false;
      trees.visible = false;
      root.add(trees);
    }).catch(() => {});
    import("./walk-plants.js").then(({ garden, courtyard }) => {
      if (closed) return;
      const { group, cloud, crop } = garden({ ...json.garden, ground: () => json.garden.z, phone, sun, time, dots: phone ? 0.5 : 1 });
      bed = group;
      const dots = grove({ sun, time, unit: U.unit, share: phone ? 1 : 0.7 });
      haze = new THREE.Points(cloud, dots);
      field = new THREE.Points(crop, dots);
      haze.frustumCulled = field.frustumCulled = false;
      bed.visible = haze.visible = field.visible = false;
      root.add(bed, haze, field);
      const own = rooms.find((room) => room.id === "claustro"),
        grown = { from: { value: own.from }, front: { value: 0 } };
      patio = new THREE.Points(courtyard({ ...json.patio, dots: phone ? 0.42 : 1 }), grove({ sun, time, unit: U.unit, share: phone ? 0.75 : 0.45, room: grown }));
      patio.frustumCulled = patio.visible = false;
      patio.onBeforeRender = () => (grown.front.value = own.front);
      root.add(patio);
    }).catch(() => {});
  }

  /* The floor: every place where one can stand, with its height and its room. */
  let floor = null;
  json.file("suelo.bin").then((bytes) => {
    const { n, x, y, d } = json.floor,
      out = new Uint8Array(n * 8);
    MeshoptDecoder.decodeVertexBuffer(out, n, 8, new Uint8Array(bytes));
    const q = new Uint16Array(out.buffer);
    let wide = 0,
      deep = 0;
    for (let k = 0; k < n; k++) (wide = Math.max(wide, q[k * 4] + 1)), (deep = Math.max(deep, q[k * 4 + 1] + 1));
    const starts = new Int32Array(wide * deep + 1).fill(-1),
      height = new Float32Array(n);
    for (let k = n - 1; k >= 0; k--) (starts[q[k * 4] * deep + q[k * 4 + 1]] = k), (height[k] = q[k * 4 + 2] / 1000 - 20);
    const column = (i, j) => (i < 0 || j < 0 || i >= wide || j >= deep ? -1 : starts[i * deep + j]);
    /** The cell at (i, j) nearest to a height, or -1. */
    const cell = (i, j, z, step = 0.4) => {
      let best = -1,
        off = step;
      for (let k = column(i, j); k >= 0 && k < n && q[k * 4] === i && q[k * 4 + 1] === j; k++)
        if (Math.abs(height[k] - z) <= off) (off = Math.abs(height[k] - z)), (best = k);
      return best;
    };
    const at = (px, py, z, step) => cell(Math.floor((px - x) / d), Math.floor((py - y) / d), z, step);
    floor = {
      at,
      room: (k) => q[k * 4 + 3],
      middle: (k) => [x + (q[k * 4] + 0.5) * d, y + (q[k * 4 + 1] + 0.5) * d, height[k]],
      /** The height there, evened out between the cells around. */
      height(px, py, z) {
        const a = (px - x) / d - 0.5,
          b = (py - y) / d - 0.5,
          i = Math.floor(a),
          j = Math.floor(b);
        let sum = 0,
          all = 0;
        for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const k = cell(i + u, j + v, z, 0.55),
            w = (u ? a - i : 1 - a + i) * (v ? b - j : 1 - b + j);
          if (k >= 0) (sum += w * height[k]), (all += w);
        }
        return all > 0.01 ? sum / all : z;
      },
      /** The nearest place to stand, no more than `reach` metres away. */
      near(px, py, z, reach, step) {
        const r = Math.ceil(reach / d);
        let best = -1,
          off = reach;
        for (let i = -r; i <= r; i++)
          for (let j = -r; j <= r; j++) {
            const far = Math.hypot(i, j) * d;
            if (far >= off) continue;
            const k = at(px + i * d, py + j * d, z, step);
            if (k >= 0) (off = far), (best = k);
          }
        return best;
      },
      /** Whether one can walk straight from a place to a cell. */
      straight(ax, ay, az, b) {
        const [bx, by] = this.middle(b),
          many = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.08);
        let z = az;
        for (let k = 1; k <= many; k++) {
          const c = at(lerp(ax, bx, k / many), lerp(ay, by, k / many), z);
          if (c < 0) return false;
          z = height[c];
        }
        return Math.abs(z - height[b]) < 0.5;
      },
      /** The way from a cell to another, round the walls: a list of places, or null. */
      way(a, b) {
        const cost = new Map([[a, 0]]),
          back = new Map(),
          heap = [[0, a]],
          [bx, by] = this.middle(b);
        const push = (item) => {
          let k = heap.push(item) - 1;
          while (k && heap[(k - 1) >> 1][0] > item[0]) (heap[k] = heap[(k - 1) >> 1]), (k = (k - 1) >> 1);
          heap[k] = item;
        };
        const pop = () => {
          const top = heap[0],
            item = heap.pop();
          if (heap.length) {
            let k = 0;
            for (let c; (c = 2 * k + 1) < heap.length; k = c) {
              if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
              if (heap[c][0] >= item[0]) break;
              heap[k] = heap[c];
            }
            heap[k] = item;
          }
          return top[1];
        };
        while (heap.length && cost.size < 150000) {
          const k = pop();
          if (k === b) break;
          const i = q[k * 4],
            j = q[k * 4 + 1],
            all = [];
          let open = 0;
          for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const c = cell(i + u, j + v, height[k]);
            if (c >= 0) all.push(c), open++;
          }
          for (const c of all) {
            const sum = cost.get(k) + 1 + (4 - open) * 0.6; // not brushing the walls
            if (sum >= (cost.get(c) ?? Infinity)) continue;
            cost.set(c, sum);
            back.set(c, k);
            push([sum + (Math.abs(x + (q[c * 4] + 0.5) * d - bx) + Math.abs(y + (q[c * 4 + 1] + 0.5) * d - by)) / d, c]);
          }
        }
        if (!back.has(b)) return null;
        const list = [b];
        while (list[0] !== a) list.unshift(back.get(list[0]));
        return list;
      },
    };
  }).catch(() => leave());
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
  const target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: phone ? 2 : 4, stencilBuffer: true, depthTexture: new THREE.DepthTexture(8, 8, THREE.UnsignedInt248Type, undefined, undefined, undefined, undefined, undefined, undefined, THREE.DepthStencilFormat) });
  const U = {
    colours: { value: target.texture },
    depths: { value: target.depthTexture },
    grid: { value: new THREE.Vector2() },
    unproject: { value: new THREE.Matrix4() },
    me: { value: new THREE.Vector3() },
    lo: { value: Array.from({ length: SLOTS * BOXES }, () => new THREE.Vector3()) },
    hi: { value: Array.from({ length: SLOTS * BOXES }, () => new THREE.Vector3()) },
    from: { value: Array.from({ length: SLOTS }, () => new THREE.Vector3()) },
    front: { value: Array.from({ length: SLOTS }, () => 0) },
    project: { value: new THREE.Matrix4() },
    eye: { value: new THREE.Vector3() },
    along: { value: new THREE.Vector3(0, 0, 1) },
    day: { value: 0 },
    flight: { value: 1 },
    born: { value: 0 },
    zoom: { value: 1 },
    unit: { value: 1 },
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
    uniforms: { ...U, corner: { value: new THREE.Vector3(...json.cloud.lo) }, size: { value: json.cloud.size }, share: { value: 1.35 } },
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
    }).catch(() => {});
  }
  let more = !phone; // the second half of the cloud, if this machine is up to it
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ depthTest: false, uniforms: U, defines: { STEPS: phone ? 9 : 20 }, vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: READING }),
  );
  const paper = new THREE.Scene().add(screen),
    flat = new THREE.Camera();

  /* A ring of light on the floor: where a press would lead. */
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.2, 0.25, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.15, 0.6), transparent: true, opacity: 0, depthWrite: false, fog: false }),
  );
  ring.renderOrder = 9;
  scene.add(ring);
  /* What the camera sees at a point of the screen, as a distance: read back from the picture, without waiting for it. */
  const probe = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }),
    probed = new Uint8Array(4),
    asks = { depths: U.depths, spot: { value: new THREE.Vector2() } };
  const probeScene = new THREE.Scene().add(
    new THREE.Mesh(
      screen.geometry,
      new THREE.ShaderMaterial({
        depthTest: false,
        uniforms: asks,
        vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}",
        fragmentShader:
          "uniform sampler2D depths;uniform vec2 spot;void main(){vec4 e=fract(texture2D(depths,spot).r*vec4(1.,255.,65025.,16581375.));e-=e.yzww*vec4(1./255.,1./255.,1./255.,0.);gl_FragColor=e;}",
      }),
    ),
  );
  let probing = false;
  /** The cell of the floor under a point of the screen, or -1. */
  async function pick(event) {
    if (probing || !floor || me.fly < 1) return -1;
    probing = true;
    const box = canvas.getBoundingClientRect(),
      u = (event.clientX - box.left) / box.width,
      v = 1 - (event.clientY - box.top) / box.height,
      back = U.unproject.value.clone();
    asks.spot.value.set(u, v);
    renderer.setRenderTarget(probe);
    renderer.render(probeScene, flat);
    renderer.setRenderTarget(null);
    await renderer.readRenderTargetPixelsAsync(probe, 0, 0, 1, 1, probed).catch(() => {});
    probing = false;
    const z = probed[0] / 255 + probed[1] / 65025 + probed[2] / 16581375 + probed[3] / 4228250625;
    if (closed || z > 0.99999 || !z) return -1;
    const p = new THREE.Vector3(u * 2 - 1, v * 2 - 1, z * 2 - 1).applyMatrix4(back);
    // On the floor, there; on a wall, at its foot.
    const flatly = floor.near(p.x, -p.z, p.y, 1.1, 0.5);
    return flatly >= 0 ? flatly : floor.near(p.x, -p.z, p.y - 1.4, 2.6, 1.7);
  }

  /* Who walks. */
  const START = json.floor.start;
  const me = { fly: 0, land: 0, born: 0, room: -1, x: START[0], y: START[1], z: START[2], yaw: START[3], tilt: 0, vx: 0, vy: 0, spin: 0, dolly: 0, far: 0, ex: rooms.find((r) => r.id === "sur").ex, l: 0, day: 0, open: 0, time: 0, hurry: false };
  const keys = new Set();
  let held = null,
    push = null, // the stick under the thumb: [aside, forwards]
    route = null, // where it goes by itself
    aloft = false, // up in the air again, where one arrived from
    landing = null, // where it comes down, if it is not at the gate
    flight = null, // on its way to another place, without walking
    crossing = 0, // how far it has gone into another room
    closed = false,
    leaving = false,
    frame = 0,
    last = 0,
    quality = 1,
    lens = 55,
    slow = 0,
    fine = 0;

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
    U.unit.value = (s.y / 720) * 1.25;
    U.grid.value.copy(s);
    camera.aspect = w / h;
    lens = w < h ? 68 : 55;
  }
  /** Into a room: it is read from here outwards, and the others come undone. */
  function into(i, [x, y, z] = [me.x, me.y, me.z]) {
    if (me.room === i) return;
    me.room = i;
    const here = new THREE.Vector3(x, z + 0.6, -y);
    for (const [k, room] of rooms.entries()) {
      if (k !== i && !room.front) continue;
      if (k === i && room.front) continue; // it had not gone yet
      room.from.copy(here);
      // Up to its farthest corner, and a little more for what comes late.
      let far = 0;
      for (const b of [0, 1])
        if (room.lo[b]) far = Math.max(far, Math.hypot(...["x", "y", "z"].map((c) => Math.max(Math.abs(room.lo[b][c] - here[c]), Math.abs(room.hi[b][c] - here[c])) * (c === "y" ? 1 : 1))));
      room.whole = Math.min(far, 70) * 1.5 + 6;
      room.front = k === i ? 0.4 : Math.min(room.front, room.whole);
    }
    load(i);
    for (const k of rooms[i].next) load(k);
    name_(rooms[i].name || "Espacios", rooms[i].id);
  }
  /** To another place without walking there: what was here comes undone, one crosses the points and it is read on arrival. */
  function travel(x, y, z, yaw) {
    if (!floor || flight || (me.fly < 1 && !aloft)) return;
    const k = floor.near(x, y, z, 1.5, 0.8);
    if (k < 0) return;
    const to = floor.middle(k);
    if (aloft) {
      aloft = false;
      wrap.classList.remove("is-aloft");
      me.hurry = true;
      landing = { room: floor.room(k), from: [me.x, me.y, me.z, me.yaw], to, yaw, start: me.fly };
      if (me.room >= 0) me.room = -1;
      return load(landing.room);
    }
    const      far = Math.hypot(to[0] - me.x, to[1] - me.y, to[2] - me.z);
    route = null;
    mark(-1);
    me.vx = me.vy = me.spin = me.dolly = 0;
    flight = { t: 0, time: clamp(1 + far * 0.022, 1.2, 2.6), up: far > 12 ? Math.min(9, far * 0.14) : 0, from: [me.x, me.y, me.z, me.yaw, me.tilt], to, yaw, room: floor.room(k) };
    into(flight.room, to);
  }
  /** Up to where the whole monastery is seen; and from there, down again. */
  function soar() {
    if (me.fly < 1 || flight) return;
    aloft = [me.x, me.y, me.z, me.yaw];
    route = null;
    mark(-1);
    me.vx = me.vy = me.spin = me.dolly = 0;
    name_(json.floor.air, "aire");
    wrap.classList.add("is-aloft");
  }
  const down = () => aloft && travel(...aloft);
  function name_(name, id) {
    said.textContent = name;
    for (const b of list.querySelectorAll("button")) b.toggleAttribute("aria-current", b.value === id);
  }
  function fly(dt) {
    const { from, to, yaw, up, room } = flight;
    flight.t += dt / flight.time;
    if (!rooms[room].group) flight.t = Math.min(flight.t, 0.8); // it waits until there is somewhere to arrive
    const e = smoothstep(flight.t, 0, 1);
    me.x = lerp(from[0], to[0], e);
    me.y = lerp(from[1], to[1], e);
    me.z = lerp(from[2], to[2], e) + up * Math.sin(Math.PI * e);
    me.yaw = from[3] + around(yaw - from[3]) * e;
    me.tilt = from[4] * (1 - e);
    if (flight.t < 1) return;
    [me.x, me.y, me.ground] = to;
    me.z = floor.height(me.x, me.y, me.ground);
    flight = null;
  }
  /** Nobody climbs a spiral stair step by step: it takes one to the floor where it lands. */
  function lift() {
    for (const [x, y, reach, z, ...to] of json.floor.lifts)
      if (Math.abs(me.ground - z) < 0.7 && Math.hypot(me.x - x, me.y - y) < reach) return travel(...to);
  }
  /** One step, sliding along what is in the way. */
  function step(dx, dy) {
    const far = Math.hypot(dx, dy);
    if (far < 1e-5) return 0;
    const face = Math.atan2(dy, dx);
    // Out of doors a ledge is no wall: one is lifted onto it, or set down from it.
    const ledge = (up) => {
      const [x0, y0, x1, y1] = json.floor.stair;
      if (rooms[me.room]?.out && !(me.x > x0 && me.x < x1 && me.y > y0 - 0.9 && me.y < y1 + 0.9))
        for (const reach of [0.3, 0.55, 0.8]) {
          const k = floor.at(me.x + (dx / far) * reach, me.y + (dy / far) * reach, me.ground + (up ? 1.25 : -1.25), 0.9);
          if (k < 0) continue;
          [me.x, me.y, me.ground] = floor.middle(k);
          if (floor.room(k) !== me.room) into(floor.room(k));
          return true;
        }
    };
    for (const off of [0, 0.35, -0.35, 0.75, -0.75, 1.15, -1.15]) {
      if (off === 0.35 && ledge(true)) return far;
      const go = far * Math.cos(off),
        x = me.x + Math.cos(face + off) * go,
        y = me.y + Math.sin(face + off) * go,
        k = floor.at(x, y, me.ground);
      if (k < 0) continue;
      me.x = x;
      me.y = y;
      me.ground = floor.middle(k)[2];
      const r = floor.room(k);
      if (r === me.room) crossing = 0;
      else if ((crossing += go) > 0.35 || me.room < 0) (crossing = 0), into(r);
      return go;
    }
    if (ledge(false)) return far;
    return 0;
  }
  function advance(dt) {
    me.time += dt;
    me.open += ((leaving ? 0 : 1) - me.open) * (1 - Math.exp(-(leaving ? 4 : 1.1) * dt));
    if (mist.children.length) me.born = Math.min(1, me.born + dt / 2.2);
    const start = landing ? rooms[landing.room] : rooms.find((r) => r.id === "sur");
    if (aloft) {
      // Up, turning to the side one saw it from first; there it stays until one goes somewhere.
      if (me.fly > 0) me.yaw += around(START[3] - me.yaw) * (1 - Math.exp(-1.8 * dt));
      me.tilt *= Math.exp(-3 * dt);
      me.fly = Math.max(0, me.fly - dt / (DESCENT * 0.55));
      if (me.fly < 0.9) me.room = -1;
    } else if (me.fly < 1) {
      // It comes down by itself, once it has been seen whole; a press makes haste.
      if (me.born > (me.hurry ? 0.3 : 0.92)) me.fly += (dt / DESCENT) * (me.hurry ? 2.2 : 1);
      if (!start.group || !floor) me.fly = Math.min(me.fly, 0.8); // the ground waits until it is there
      if (me.fly > 0.84 && me.room < 0) (me.ground = me.z), into(rooms.indexOf(start));
      if (landing) {
        const { from, to, yaw, start: low } = landing,
          e = smoothstep(me.fly, low, 1);
        for (const [i, k] of ["x", "y", "z"].entries()) me[k] = lerp(from[i], to[i], e);
        me.yaw = from[3] + around(yaw - from[3]) * e;
        me.ground = to[2];
      }
      if (me.fly >= 1) (me.fly = 1), (landing = null), wrap.classList.add("is-down");
    } else if (flight) fly(dt);
    else {
      const has = (...all) => (all.some((k) => keys.has(k)) ? 1 : 0);
      let go = has("w", "ArrowUp") - has("s", "ArrowDown"),
        side = has("d") - has("a");
      const look = has("ArrowRight", "e") - has("ArrowLeft", "q"),
        run = keys.has("Shift") ? 2.1 : 1;
      if (push) [side, go] = push;
      if (go || side || look) route = null;
      me.spin += (look * 1.5 - me.spin) * (1 - Math.exp(-9 * dt));
      me.yaw += me.spin * dt;
      const size = Math.max(1, Math.hypot(go, side)),
        s = Math.sin(me.yaw),
        c = Math.cos(me.yaw);
      let vx = ((s * go + c * side) / size) * PACE * run,
        vy = ((c * go - s * side) / size) * PACE * run;
      // The wheel: some steps forwards or back, and no more.
      me.dolly *= Math.exp(-4 * dt);
      vx += s * me.dolly;
      vy += c * me.dolly;
      if (route) {
        // Towards the farthest place that can be reached straight.
        let aim = Math.min(route.length - 1, 24);
        while (aim > 0 && !floor.straight(me.x, me.y, me.ground, route[aim])) aim--;
        if (aim) route = Object.assign(route.slice(aim), { time: route.time, looked: route.looked, stuck: route.stuck });
        const [tx, ty] = floor.middle(route[0]),
          left = Math.hypot(tx - me.x, ty - me.y);
        route.time ??= route.length * 0.2 + 8;
        if ((route.length < 2 && left < 0.2) || (route.time -= dt) < 0) route = null;
        else {
          const pace = PACE * 1.25 * Math.min(1, (left + route.length * 0.2) / 0.9);
          vx = ((tx - me.x) / left) * pace;
          vy = ((ty - me.y) / left) * pace;
          // It looks where it goes, unless whoever walks is looking elsewhere.
          if (!held && !route.looked) me.yaw += around(Math.atan2(vx, vy) - me.yaw) * (1 - Math.exp(-1.7 * dt)), (me.tilt *= Math.exp(-0.8 * dt));
        }
      }
      const grip = 1 - Math.exp(-(vx || vy ? 7 : 9) * dt);
      me.vx += (vx - me.vx) * grip;
      me.vy += (vy - me.vy) * grip;
      const fast = Math.hypot(me.vx, me.vy),
        many = Math.ceil((fast * dt) / 0.12);
      let went = 0;
      for (let k = 0; k < many; k++) went += step((me.vx * dt) / many, (me.vy * dt) / many);
      me.far += went;
      if (went) lift();
      if (route) {
        // Caught on a corner: to the middle of where it is, and on from there.
        route.stuck = went < 0.3 * PACE * dt ? (route.stuck ?? 0) + dt : 0;
        if (route.stuck > 0.4) {
          const here = floor.at(me.x, me.y, me.ground),
            again = here >= 0 && floor.way(here, route.at(-1));
          if (here >= 0) [me.x, me.y] = floor.middle(here);
          route = again ? Object.assign(again, { time: route.time - 1, looked: route.looked }) : null;
        }
      }
      if (went > 0.001) me.walked = (me.walked ?? 0) + dt;
      if (me.walked > 2.5) hint.classList.add("is-gone");
      const up = flight ? 0 : floor.height(me.x, me.y, me.ground) - me.z;
      me.z += up * (1 - Math.exp(-(Math.abs(up) > 0.5 ? 3.5 : 9) * dt));
    }
    // What is solid spreads through the room; what was left behind comes undone.
    rooms.forEach((room, i) => {
      if (i === me.room) {
        if (room.group && room.front < room.whole) room.front += (4 + room.front * 1.15) * dt;
      } else if (room.front) room.front = Math.max(0, room.front - (3 + room.front * 1.3) * dt * (flight ? 2.5 : 1));
    });
    const now = rooms[me.room] ?? start,
      ease = 1 - Math.exp(-1.6 * dt);
    me.ex += (now.ex - me.ex) * ease;
    me.l += (now.l - me.l) * ease;
    me.day += ((now.id === "bodega" && now.front > 12 ? 1 : 0) - me.day) * ease;
  }
  function draw() {
    const yaw = me.yaw,
      rise = Math.tan(clamp(me.tilt, -0.75, 0.75));
    const sway = Math.min(1, Math.hypot(me.vx, me.vy) / 2);
    camera.position.set(me.x, me.z + EYE + 0.014 * sway * Math.sin(me.far * 4.4), -me.y);
    const low = me.fly,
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
        down = clamp(lerp(0.66, 0, e), 0.05, 1.2) * smoothstep(flight, 0, 0.12);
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
    U.born.value = me.born * me.open;
    sky.position.copy(camera.position);
    lamp.value = me.l;
    // Only what is solid, or on its way, is drawn.
    let slot = 0;
    const order = [...rooms].sort((a, b) => (b === rooms[me.room]) - (a === rooms[me.room]) || b.front - a.front);
    for (const room of order) {
      const on = room.front > 0 && !!room.group && slot < SLOTS;
      if (room.group) {
        if (on && !room.seen) renderer.shadowMap.needsUpdate = room.seen = true;
        room.group.visible = on;
      }
      if (!on) continue;
      U.from.value[slot].copy(room.from);
      U.front.value[slot] = (room.front >= room.whole ? 1e4 : room.front) * (leaving ? 0.002 + me.open * 0.01 : 1);
      for (let b = 0; b < BOXES; b++) {
        U.lo.value[slot * BOXES + b].copy(room.lo[b] ?? NOWHERE);
        U.hi.value[slot * BOXES + b].copy(room.hi[b] ?? NOWHERE);
      }
      slot++;
    }
    for (; slot < SLOTS; slot++) U.front.value[slot] = 0;
    home.value.set(...(rooms[me.room]?.id === "apiario" ? [75, 47, 100, 63] : [1, 0, 0, 0]));
    indoors.value = rooms[me.room]?.open ? 0 : 1;
    if (within) within.visible = !!rooms[me.room]?.open && rooms.every((room) => room.open || !room.front);
    if (bed) {
      const near = rooms.find((room) => room.id === "apiario").front > 0;
      bed.visible = near;
      field.visible = rooms.some((room) => room.front > 0 && ["sur", "norte", "apiario"].includes(room.id));
      haze.visible = !near && rooms.some((room) => room.front > 0 && room.open && room.id !== "mirador");
    }
    if (patio) patio.visible = rooms.some((room) => room.id === "claustro" && room.front > 0);
    if (trees) trees.visible = rooms.some((room) => room.front > 0 && (room.open || room.id === "bodega"));
    U.dark.value = Math.min(1, me.open * 3);
    U.exposure.value = me.ex;
    U.day.value = daylight.value = me.day;
    U.time.value = time.value = me.time;
    U.unproject.value.copy(camera.projectionMatrixInverse).premultiply(camera.matrixWorld);
    U.project.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    U.eye.value.copy(camera.position);
    U.me.value.copy(camera.position);
    U.me.value.y -= 1.2;
    U.along.value.set(+(rooms[me.room]?.axis === "x"), 0, +(rooms[me.room]?.axis !== "x"));
    for (const room of rooms) if (room.lit && room.group.visible) look(room);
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
      if (mist.children.length > 2) mist.children.at(-1).visible = false;
      quality *= 0.72;
      slow = 0;
      resize();
    }
    if (more && me.fly === 1 && (fine += slow < 0.05 ? dt : -dt) > 5) (more = false), rise(1);
    last = now;
    advance(dt);
    draw();
    if (leaving && me.open < 0.03) finish();
  }

  /* Hands. */
  const listen = new AbortController(),
    on = (target_, type, act, options) => target_.addEventListener(type, act, { signal: listen.signal, ...options });
  on(wrap, "wheel", (event) => {
    if (list.contains(event.target)) return; // it scrolls
    event.preventDefault();
    const by = event.deltaMode ? event.deltaY * 32 : event.deltaY;
    if (me.fly < 1) return void (me.hurry = true);
    route = null;
    me.dolly = clamp(me.dolly - clamp(by, -120, 120) * 0.02, -5, 5);
    me.spin += clamp(event.deltaX, -60, 60) * 0.006;
  }, { passive: false });
  on(wrap, "contextmenu", (event) => event.preventDefault());
  /** Goes by itself to where it was pressed. */
  async function go(event) {
    const to = await pick(event);
    if (to < 0 || flight) return;
    const here = floor.at(me.x, me.y, me.ground);
    route = here >= 0 ? floor.way(here, to) : null;
    if (route) mark(to, 1);
    else if (here >= 0) travel(...floor.middle(to), me.yaw); // only a spiral stair leads there
  }
  function mark(cell, light) {
    if (cell >= 0) {
      const [x, y, z] = floor.middle(cell);
      ring.position.set(x, z + 0.05, -y);
    }
    ring.material.opacity = cell < 0 ? 0 : light;
  }
  /* The rooms, under the name of the one here: pressing one goes there. */
  for (const id of ["aire", ...json.floor.list]) {
    const name = id === "aire" ? json.floor.air : rooms.find((room) => room.id === id).name,
      item = document.createElement("li"),
      b = document.createElement("button");
    Object.assign(b, { type: "button", value: id, textContent: name });
    item.append(b);
    list.append(item);
  }
  function unfold(open) {
    if (list.hidden !== open) return;
    list.hidden = !open;
    said.setAttribute("aria-expanded", open);
    wrap.classList.toggle("is-choosing", open);
    keys.clear();
    if (open) route = null;
    (open ? (list.querySelector("[aria-current]") ?? list.querySelector("button")) : canvas).focus({ preventScroll: true });
  }
  const still = () => me.fly === 1 || !!aloft;
  on(said, "click", () => still() && unfold(list.hidden));
  on(list, "click", (event) => {
    const id = event.target.closest("button")?.value;
    unfold(false);
    if (id === "aire") soar();
    else if (id) travel(...rooms.find((room) => room.id === id).arrive);
  });

  let over = 0;
  on(canvas, "pointerdown", (event) => {
    if (!list.hidden) return unfold(false);
    canvas.focus({ preventScroll: true });
    if (!still()) return void (me.hurry = true);
    const touch = event.pointerType !== "mouse",
      box = canvas.getBoundingClientRect(),
      x = event.clientX - box.left,
      y = event.clientY - box.top;
    canvas.setPointerCapture(event.pointerId);
    // The left thumb walks; anywhere else, one looks.
    if (touch && !aloft && !push && x < 170 && y > box.height - 190) {
      push = [0, 0];
      push.id = event.pointerId;
      push.at = [event.clientX, event.clientY];
      Object.assign(stick.style, { left: `${x}px`, top: `${y}px`, bottom: "auto" });
      return stick.classList.add("is-held");
    }
    if (held) return;
    held = { id: event.pointerId, x: event.clientX, y: event.clientY, t: event.timeStamp, touch, far: 0, button: event.button };
  });
  on(canvas, "pointermove", (event) => {
    if (event.pointerId === push?.id) {
      const dx = event.clientX - push.at[0],
        dy = event.clientY - push.at[1],
        k = Math.min(1, Math.hypot(dx, dy) / 46) / (Math.hypot(dx, dy) || 1);
      [push[0], push[1]] = [dx * k, -dy * k];
      stick.firstElementChild.style.transform = `translate(${dx * k * 34}px, ${dy * k * 34}px)`;
      return;
    }
    if (event.pointerId !== held?.id) {
      if (event.pointerType === "mouse" && !held && !route && event.timeStamp - over > 90) {
        over = event.timeStamp;
        pick(event).then((cell) => !held && !route && !closed && mark(cell, 0.45));
      }
      return;
    }
    const dx = event.clientX - held.x,
      dy = event.clientY - held.y;
    held.far += Math.hypot(dx, dy);
    if (held.far > 6) {
      canvas.classList.add("is-held");
      if (!route) mark(-1);
      if (route) route.looked = true;
      // The mouse takes the gaze with it; a finger drags the space.
      const way = held.touch ? -1.5 : 1;
      me.yaw += dx * 0.0034 * way;
      me.tilt = clamp(me.tilt - dy * 0.003 * way, -0.75, 0.75);
    }
    Object.assign(held, { x: event.clientX, y: event.clientY });
  });
  const drop = (event) => {
    if (event.pointerId === push?.id) {
      push = null;
      stick.classList.remove("is-held");
      stick.removeAttribute("style");
      stick.firstElementChild.removeAttribute("style");
      return;
    }
    if (event.pointerId !== held?.id) return;
    const pressed = event.type === "pointerup" && held.far <= 6 && !held.button && event.timeStamp - held.t < 600;
    held = null;
    canvas.classList.remove("is-held");
    if (pressed) aloft ? down() : go(event);
  };
  on(canvas, "pointerup", drop);
  on(canvas, "pointercancel", drop);
  on(window, "keydown", (event) => {
    const chosen = !list.hidden;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      return chosen ? unfold(false) : leave();
    }
    // The keyboard goes from the walk to the name of the room, and among the rooms once they are open.
    const step_ = { Tab: event.shiftKey ? -1 : 1, ...(chosen && { ArrowDown: 1, ArrowUp: -1 }) }[event.key];
    if (step_) {
      event.preventDefault();
      const all = chosen ? [...list.querySelectorAll("button")] : still() ? [canvas, said] : [canvas];
      return all[(all.indexOf(document.activeElement) + step_ + all.length) % all.length].focus({ preventScroll: true });
    }
    if (chosen) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (!/^(Arrow(Up|Down|Left|Right)|Shift|[wasdqe])$/.test(key) || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    if (aloft) return down();
    if (me.fly < 1) me.hurry = true;
    keys.add(key);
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
    for (const room of rooms) room.cube?.dispose(), room.glow?.dispose();
    scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose?.();
      o.dispose?.();
    });
    screen.geometry.dispose();
    screen.material.dispose();
    target.dispose();
    veil.dispose();
    probe.dispose();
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
  load(rooms.findIndex((r) => r.id === "sur"));
  const behind = [...document.body.children].filter((other) => !other.inert);
  for (const other of behind) other.inert = true;
  document.body.append(wrap);
  document.documentElement.classList.add("is-walking");
  resize();
  canvas.focus({ preventScroll: true });
  setTimeout(() => wrap.classList.add("is-in"), 60);
  frame = requestAnimationFrame(tick);
  if (new URLSearchParams(location.search).has("debug")) window.__walk = { mist, me, rooms, into, step, advance, draw, load, leave, U, renderer, camera, canvas, resize, keys, ring, travel, soar, unfold, get aloft() { return aloft; }, get garden() { return bed && trees; }, get flight() { return flight; }, get floor() { return floor; }, get route() { return route; }, goto: (way) => (route = way) };
  return left;
}
