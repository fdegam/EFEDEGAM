import * as THREE from "../../vendor/three/build/three.module.min.js";
import { ask } from "./walk-files.js";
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
/** How long the whole monastery is seen from the air, once it is all there, in seconds. */
const LOOKED = 2;
/** Rooms that can be in sight at once (the one here, those coming undone) and the boxes that make one. */
const SLOTS = 3,
  BOXES = 5;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const around = (a) => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;

let index = null; // asked for only once
/**
 * Brings what the walk begins with before it is wanted. `little`: only what the view
 * from the air is made of, for whoever has not even touched the bottle yet.
 */
export function prepare(base, little = false) {
  base = new URL(base, document.baseURI).href;
  index ??= fetch(`${base}paseo.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("paseo"))))
    .then((json) => Object.assign(json, { base }));
  index.catch(() => (index = null));
  for (const name of ["nube1.bin", "suelo.bin", ...(little ? [] : ["sur.bin", "sombra.bin"])]) ask("bring", { url: base + name }).catch(() => {});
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
// Onto the screen, at all the sharpness it has: the edges in steps are smoothed along their
// way, and what is within them comes back as crisp as it was drawn.
const PRINT = /* glsl */ `
  uniform sampler2D sheet;
  uniform vec2 grid, full;
  vec3 t(vec2 u) { return textureLod(sheet, u, 0.).rgb; }
  float l(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
  void main() {
    vec2 u = gl_FragCoord.xy / full, o = 1. / grid;
    vec3 m = t(u), n = t(u + vec2(0., o.y)), s = t(u - vec2(0., o.y)), e = t(u + vec2(o.x, 0.)), w = t(u - vec2(o.x, 0.));
    float a = l(t(u + vec2(-o.x, o.y))), b = l(t(u + o)), c = l(t(u - o)), d = l(t(u + vec2(o.x, -o.y))), k = l(m),
      least = min(k, min(min(a, b), min(c, d))), most = max(k, max(max(a, b), max(c, d)));
    vec3 low = min(m, min(min(n, s), min(e, w))), high = max(m, max(max(n, s), max(e, w)));
    vec3 crisp = clamp(m + (m - (n + s + e + w) * .25) * .55, low, high);
    if (most - least < max(.045, most * .14)) { gl_FragColor = vec4(crisp, 1.); return; }
    vec2 way = vec2((c + d) - (a + b), (a + c) - (b + d));
    way = clamp(way / (min(abs(way.x), abs(way.y)) + max((a + b + c + d) * .03, .008)), -7., 7.) * o;
    vec3 near_ = .5 * (t(u - way / 6.) + t(u + way / 6.)), wide = near_ * .5 + .25 * (t(u - way * .5) + t(u + way * .5));
    float q = l(wide);
    gl_FragColor = vec4(mix(crisp, q < least || q > most ? near_ : wide, smoothstep(.05, .16, most - least)), 1.);
  }`;
const READING = /* glsl */ `
  uniform sampler2D colours, depths, cloud;
  uniform vec2 grid;
  uniform mat4 unproject, project;
  uniform vec3 eye, along;
  uniform float exposure, dark, day, flight;
  ${READ}
  float h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973) + .013); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  vec3 tone(vec3 x) { x *= exposure; x = (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14); return pow(clamp(x, 0., 1.), vec3(1. / 2.2)); }
  vec3 seen(vec2 u) { u.y = 1. - abs(1. - abs(u.y)); u.x = clamp(u.x, .001, .999); return tone(clamp(textureLod(colours, u, 0.).rgb, 0., 8.)); }
  vec3 world(vec2 u, out float z) { z = textureLod(depths, u, 0.).r; vec4 q = unproject * vec4(vec3(u, z) * 2. - 1., 1.); return q.xyz / q.w; }
  const vec3 LUM = vec3(.3, .59, .11);
  void whole(vec2 u, vec2 px) { gl_FragColor = vec4((seen(u) * (1. - .82 * dot(u - .5, u - .5)) + (h2(px + fract(time)) - .5) * .02) * dark, 1.); }
  void main() {
    vec2 px = gl_FragCoord.xy, u = px / grid;
    float unit = grid.y / 720.;
    float z; vec3 p = world(u, z);
    bool sky = z > .99999;
    float inside = texture2D(colours, u).a;
    // Within a room that is all there, everything is whole: nothing to work out.
    if (!sky && front[0] > 9e3 && inside >= .3) {
      for (int b = 0; b < ${BOXES}; b++) {
        vec3 q = max(lo[b] - p, p - hi[b]);
        if (max(q.x, max(q.y, q.z)) <= 0.) { whole(u, px); return; }
      }
    }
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
    if (!sky) d = max(d, .74 * step(inside, .3));
    if (d < .002) {
      whole(u, px);
      return;
    }
    // Behind it all, the cloud, in a dark that is blue and not empty.
    vec3 deep = vec3(.006, .015, .034) + vec3(.004, .020, .046) * (1. - abs(u.y - .45))*.5;
    vec3 cloudy = deep + texture2D(cloud, u).rgb;
    cloudy = 1. - exp(-(cloudy - deep * .8 * flight) * 1.35);
    if (d > .9999) {
      // And where nothing has been read there is only that.
      gl_FragColor = vec4((cloudy * (1. - .82 * dot(u - .5, u - .5)) + (h2(px + fract(time)) - .5) * .02) * dark, 1.);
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
        float l = dot(textureLod(colours, v, 0.).rgb * exposure, LUM);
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
  // Asking whether each material is right makes the machine wait for it.
  renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has("debug");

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
  const place = (geometry, look, mesh) => {
    const turf = mesh.m === "lawn",
      o = turf ? new THREE.InstancedMesh(geometry, look, SHEETS + 1) : new THREE.Mesh(geometry, look);
    if (turf) for (let i = 0; i <= SHEETS; i++) o.setMatrixAt(i, new THREE.Matrix4());
    o.position.set(...mesh.lo);
    o.scale.setScalar(mesh.sc * 65535);
    o.frustumCulled = false;
    return o;
  };
  const file = (what, name, job) => ask(what, { url: json.base + name, ...job });
  /** The bunches of a shape: each a shape too, with the same numbers. `reach`: how far beyond itself it can be. */
  const bunches = (g, parts, reach = [0, 0]) =>
    parts.map(({ from, count, ball, lo, hi }) => {
      const one = new THREE.BufferGeometry();
      Object.assign(one, { attributes: g.attributes, index: g.index });
      one.setDrawRange(from, count);
      if (!ball) {
        const a = new THREE.Vector3(lo[0] - reach[0], lo[1] - reach[0], lo[2] - reach[0]),
          b = new THREE.Vector3(hi[0] + reach[0], hi[1] + reach[0], hi[2] + reach[1]);
        ball = [...a.clone().add(b).multiplyScalar(0.5), a.distanceTo(b) / 2];
      }
      one.boundingSphere = new THREE.Sphere(new THREE.Vector3(...ball), ball[3]);
      return one;
    });
  const shape = ({ p: places, l: extra, i: corners, parts }, mesh) => {
    const g = new THREE.BufferGeometry();
    const p = new THREE.InterleavedBuffer(new Uint16Array(places), 4);
    g.setAttribute("position", new THREE.InterleavedBufferAttribute(p, 3, 0, true));
    if (mesh.l) g.setAttribute("bent", new THREE.InterleavedBufferAttribute(p, 1, 3, true));
    if (mesh.made) {
      // Its place in the light's image, where it is in its own piece, how tall that stone is, and where it faces.
      const u = new THREE.InterleavedBuffer(new Uint16Array(extra), 8),
        i = new THREE.InterleavedBuffer(new Int16Array(extra), 8);
      g.setAttribute("map", new THREE.InterleavedBufferAttribute(u, 2, 0, true));
      g.setAttribute("inner", new THREE.InterleavedBufferAttribute(i, 3, 2, true));
      g.setAttribute("tall", new THREE.InterleavedBufferAttribute(u, 1, 5, true));
      g.setAttribute("turn", new THREE.InterleavedBufferAttribute(i, 2, 6, true));
    } else if (mesh.l) {
      const l = new THREE.InterleavedBuffer(new Uint8Array(extra), 8);
      g.setAttribute("la", new THREE.InterleavedBufferAttribute(l, 4, 0, true));
      g.setAttribute("lb", new THREE.InterleavedBufferAttribute(l, 4, 4, true));
    }
    g.setIndex(new THREE.BufferAttribute(mesh.n < 65536 ? new Uint16Array(corners) : new Uint32Array(corners), 1));
    return bunches(g, parts);
  };
  const cask = caskShape(phone ? 16 : 24);
  const looks = {};
  const lookOf = (name) => (looks[name] ??= material(name, { sun: json.sun, lamp, time }));
  // What is hidden behind something else is not worked out: first the depth alone, then the colour.
  const first = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  const thin = new Set(["glass", "film", "shaft", "lawn", "leaf"]);
  // Of what is seen through, only the nearest sheet: its depth goes after everything solid, and its colour after that.
  const veiled = first.clone();
  // And what is only code (skin: nothing in the fourth channel) goes dark behind it, as a room at night.
  Object.assign(veiled, { transparent: true, colorWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.DstAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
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
  /* Getting ready. Whoever walks never waits for the next room: it is opened aside,
     its materials are made ready while something else is looked at, and it goes to
     the graphics card a little in each frame. Only then is it there. */
  const chores = [];
  const chore = (act) => new Promise((done, fail) => chores.push(() => {
    try {
      done(act());
    } catch (error) {
      fail(error);
    }
  }));
  /** Has the materials of something made ready, without stopping for them. */
  const ready = (thing, where = scene, on = target) => {
    renderer.setRenderTarget(on);
    const done = renderer.compileAsync(thing, camera, where);
    renderer.setRenderTarget(null);
    return done;
  };
  /** Draws only these things of the model, in a corner of the picture that is about to be drawn over: that takes them to the card. */
  function rehearse(things) {
    const stage = things[0].parent,
      shown = scene.children.map((o) => o.visible),
      among = root.children.map((o) => o.visible),
      own = stage === root ? [] : stage.children.map((o) => o.visible);
    for (const o of scene.children) if (!o.isLight && o !== root) o.visible = false;
    for (const o of root.children) o.visible = o === stage;
    for (const o of stage.children) if (stage !== root) o.visible = false;
    for (const o of things) o.visible = true;
    target.viewport.set(0, 0, 4, 4);
    target.scissor.set(0, 0, 4, 4);
    target.scissorTest = true;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    target.viewport.set(0, 0, target.width, target.height);
    target.scissor.set(0, 0, target.width, target.height);
    target.scissorTest = false;
    if (stage !== root) stage.children.forEach((o, k) => (o.visible = own[k]));
    root.children.forEach((o, k) => (o.visible = among[k]));
    scene.children.forEach((o, k) => (o.visible = shown[k]));
  }
  /** All of that for a group, a bit at a time; `hurried`, while someone waits for it. */
  async function settle(things, before = [], hurried = () => false) {
    const acts = [...before];
    let some = [],
      size = 0;
    for (const o of things) {
      some.push(o);
      size += o.geometry.drawRange.count === Infinity ? o.geometry.attributes.position.count : o.geometry.drawRange.count / 2;
      if (size > 40000) acts.push(rehearse.bind(null, some)), (some = []), (size = 0);
    }
    if (some.length) acts.push(rehearse.bind(null, some));
    while (acts.length && !closed) await chore(() => acts.splice(0, hurried() ? 3 : 1).forEach((act) => act()));
    for (const o of things) if (o.geometry.boundingSphere && !o.geometry.isInstancedBufferGeometry && !o.isInstancedMesh) o.frustumCulled = true;
  }

  // On every screen of the laboratory and the offices, the front page of EFEDEGAM.
  const cover = { value: null };
  const image = (name) => file("picture", name).then((picture) => {
    const t = new THREE.Texture(picture);
    t.flipY = false;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = phone ? 1 : 4;
    t.needsUpdate = true;
    return t;
  });
  const screens = () => {
    if (cover.asked) return;
    cover.asked = true;
    image("pantalla.webp").then((t) => chore(() => (t.anisotropy = 4, renderer.initTexture((cover.value = t))))).catch(() => {});
  };
  // The light of a room that was modelled again, and the room itself as it is reflected:
  // seen once from its middle, long before (tools/walk/mirrors.cjs), and thrown on the box it is.
  async function lightOf(room) {
    const [light, sides] = await Promise.all([image(`${room.id}.webp`), room.mirror ? file("sides", `${room.id}.espejo.webp`).catch(() => null) : null]),
      [x0, y0, z0, x1, y1, z1] = room.hall;
    let mirror = nothing;
    if (sides) {
      mirror = new THREE.CubeTexture(sides);
      mirror.flipY = false;
      mirror.colorSpace = THREE.SRGBColorSpace;
      mirror.generateMipmaps = true;
      mirror.minFilter = THREE.LinearMipmapLinearFilter;
      mirror.needsUpdate = true;
    }
    return {
      light: { value: light },
      power: { value: room.light },
      mirror: { value: mirror },
      shine: { value: sides ? room.mirror : 0 },
      probe: { value: new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, z0 + Math.min(3.9, (z1 - z0) * 0.55)) },
      lo: { value: new THREE.Vector3(x0, y0, z0) },
      hi: { value: new THREE.Vector3(x1, y1, z1) },
      // In the cloister one is out of doors: its wavy front is seen through, as from the fields.
      ...(room.id === "claustro" ? { in_: { value: 0 } } : {}),
    };
  }
  const packing = (mesh) => ({ corner: new THREE.Vector3(...mesh.lo), size: mesh.sc * 65535 });
  const clothe = (mesh, lit) => (mesh.made ? dress(mesh.m, { sun: json.sun, lamp, time, packed: packing(mesh), room: lit, phone, cover }) : material(mesh.m, { sun: json.sun, lamp, time, packed: packing(mesh) }));
  // The office chair is one, repeated; each with the light there is where it stands.
  let stool = null;
  const chair = () => (stool ??= file("meshes", "silla.bin", { meshes: [json.chair] }).then(([one]) => {
    // (all of it: it is small, and there are many)
    const [g] = shape({ ...one, parts: [{ from: 0, count: json.chair.t, ball: [0, 0, 0, 1] }] }, json.chair);
    return g;
  }));
  function sit(room, own, lit) {
    own = own.clone();
    const { lo } = json.chair,
      { size } = packing(json.chair);
    own.setAttribute("tone", new THREE.InstancedBufferAttribute(new Float32Array(room.chairs.flatMap((c) => c.slice(4))), 3));
    const chairs = new THREE.InstancedMesh(own, dress("chair", { sun: json.sun, lamp, time, packed: packing(json.chair), room: lit, phone, cover }), room.chairs.length),
      inside = new THREE.Matrix4().compose(new THREE.Vector3(...lo), new THREE.Quaternion(), new THREE.Vector3(size, size, size));
    room.chairs.forEach(([x, y, z, a], k) => chairs.setMatrixAt(k, new THREE.Matrix4().makeRotationZ(a).setPosition(x, y, z).multiply(inside)));
    chairs.receiveShadow = true;
    chairs.frustumCulled = false;
    return chairs;
  }
  // The carts of the barrel room come and go: they belong to the two rooms their rails cross.
  let rails = null;
  async function hang(lit) {
    const { meshes, runs } = json.carts,
      files = await file("meshes", "carros.bin", { meshes }),
      shapes = files.map((one, k) => shape({ ...one, parts: [{ from: 0, count: meshes[k].t, ball: [0, 0, 0, 1] }] }, meshes[k])[0]),
      { carts } = await import("./walk-carts.js");
    const all = carts({
      runs: runs.map((run) => ({ ...run })), shapes, cask, wood: lookOf("cask"), corners: meshes.map(packing),
      looks: meshes.map((mesh) => dress("cart", { sun: json.sun, lamp, time, packed: packing(mesh), room: lit, phone, cover })),
    });
    all.group.visible = false;
    root.add(all.group);
    await ready(all.group);
    for (const o of shapes) o.dispose();
    if (closed) return;
    rails = Object.assign(all, { rooms: rooms.filter((room) => room.id === "barricas" || room.id === "cilla") });
  }
  async function build(room) {
    const [files, lit, seat] = await Promise.all([file("meshes", `${room.id}.bin`, { meshes: room.meshes }), room.light ? lightOf(room) : null, room.chairs && chair()]);
    if (closed) return;
    const group = new THREE.Group();
    if (room.meshes.some((mesh) => mesh.made && mesh.m === "thing")) screens();
    room.meshes.forEach((mesh, k) => {
      const look = clothe(mesh, lit);
      for (const part of shape(files[k], mesh)) {
        const o = place(part, look, mesh);
        o.receiveShadow = true;
        if (look.transparent) o.renderOrder = 3;
        group.add(o);
        if (thin.has(mesh.m)) continue;
        const depth = place(part, first, mesh);
        depth.renderOrder = -1;
        if (mesh.made && SHEER.has(mesh.m)) {
          depth.material = veiled;
          depth.renderOrder = 1;
          o.renderOrder = 2;
        }
        group.add(depth);
      }
    });
    if (seat) group.add(sit(room, seat, lit));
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
    await ready(group);
    const images = lit ? [lit.light.value, lit.mirror.value].filter((t) => t !== nothing) : [];
    await settle([...group.children], images.map((t) => () => renderer.initTexture(t)), () => rooms[me.room] === room || flight?.room === i_(room) || me.fly < 1);
    if (closed) return;
    room.lit = lit;
    room.images = images;
    room.group = group;
    if (room.id === "barricas" && json.carts) hang(lit).catch(() => {});
    outdoors();
  }
  const i_ = (room) => rooms.indexOf(room);
  let building = 0;
  const wanted = new Set(); // the rooms next door
  /** A room, at once. */
  function load(i) {
    const room = rooms[i];
    if (room.asked) return;
    room.asked = true;
    wanted.delete(i);
    building++;
    build(room)
      .then(() => closed || gauged || room.id !== "sur" || gauge())
      .catch(() => {
        // It is asked for again a little later, a few times.
        room.tries = (room.tries ?? 0) + 1;
        if (!closed && room.tries < 6) setTimeout(() => closed || ((room.asked = false), wanted.add(i), onwards()), 3000);
      })
      .finally(() => (building--, closed || onwards()));
  }
  /** Then those next door, one after another: first the one that is nearest and ahead. */
  function onwards() {
    if (building) return;
    let best = -1,
      least = Infinity;
    for (const i of wanted) {
      const room = rooms[i];
      if (room.asked) wanted.delete(i);
      else {
        let far = Infinity;
        for (const [x0, y0, , x1, y1] of room.solid) {
          const dx = clamp(me.x, x0, x1) - me.x,
            dy = clamp(me.y, y0, y1) - me.y,
            off = Math.hypot(dx, dy) || 1;
          far = Math.min(far, off * (1.6 - (dx * Math.sin(me.yaw) + dy * Math.cos(me.yaw)) / off));
        }
        if (far < least) (least = far), (best = i);
      }
    }
    if (best >= 0) return load(best);
    learn();
    if (phone) forget();
  }
  /** The materials of the rooms to come, while there is nothing better to do: they are what takes longest. */
  let lessons = null;
  const known = new Set(),
    masters = [];
  async function learn() {
    if (lessons) return;
    lessons = [];
    const stub = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
      return g;
    };
    const blank = { light: { value: null }, power: { value: 1 }, mirror: { value: nothing }, shine: { value: 0 }, probe: { value: new THREE.Vector3() }, lo: { value: new THREE.Vector3() }, hi: { value: new THREE.Vector3() } };
    for (const room of rooms) for (const mesh of room.meshes) {
      const key = mesh.m + !!mesh.made;
      if (known.has(key)) continue;
      known.add(key);
      if (closed) return;
      await chore(() => {
        const o = place(stub(), clothe(mesh, blank), mesh);
        o.receiveShadow = true;
        masters.push(o);
        return ready(o);
      }).catch(() => {});
    }
  }
  /** A phone does not keep every room it has been in: those that are far come again when they are wanted. */
  function forget() {
    const near = new Set([me.room, ...(rooms[me.room]?.next ?? [])]);
    let kept = rooms.filter((room) => room.group).length;
    rooms.forEach((room, i) => {
      if (kept <= 7 || !room.group || room.front || near.has(i) || flight?.room === i || landing?.room === i) return;
      kept--;
      root.remove(room.group);
      if (room.id === "barricas" && rails) {
        root.remove(rails.group);
        for (const o of rails.group.children) o.dispose(), o.geometry !== cask && (o.geometry.dispose(), o.material.dispose());
        rails = null;
      }
      room.group.traverse((o) => {
        if (!o.isMesh) return;
        if (o.geometry !== cask) o.geometry.dispose();
        if (![first, veiled, lookOf("cask")].includes(o.material)) o.material.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
      for (const t of room.images) t.dispose();
      Object.assign(room, { group: null, lit: null, images: [], asked: false });
    });
  }

  /* Things that belong to no room. What is indoors, as seen through the
     windows from outdoors, which is only ever read as code; and the trees,
     which are points and nothing else. And the gardens: points too, fewer of
     them when the apiary is seen from afar. */
  // Within the apiary, its own inside is no skin.
  const home = { value: new THREE.Vector4(1, 0, 0, 0) };
  let within = null,
    trees = null,
    avenue = null, // those by the gate
    field = null,
    haze = null; // what is seen of the apiary's from outdoors
  const beds = []; // the gardens, each with its room
  function outdoors() {
    if (outdoors.asked) return;
    outdoors.asked = true;
    const later = (o, thing) => {
      o.visible = false;
      root.add(o);
      return ready(o).then(() => settle(o.isGroup ? [...o.children] : [o])).then(() => closed || thing(o));
    };
    const cloud = (position, seed, parts, look, reach) => {
      const g = new THREE.BufferGeometry(),
        group = new THREE.Group();
      g.setAttribute("position", position.isInterleavedBufferAttribute ? position : new THREE.BufferAttribute(position, 3));
      g.setAttribute("seed", seed.isInterleavedBufferAttribute ? seed : new THREE.BufferAttribute(seed, 1));
      for (const part of bunches(g, parts, reach)) {
        const o = new THREE.Points(part, look);
        o.frustumCulled = false;
        group.add(o);
      }
      return group;
    };
    file("meshes", "dentro.bin", { meshes: json.inside.meshes }).then((files) => {
      if (closed) return;
      const group = new THREE.Group(),
        look = skin(home);
      json.inside.meshes.forEach((mesh, k) => shape(files[k], mesh).forEach((part) => group.add(place(part, look, mesh))));
      return later(group, (o) => (within = o));
    }).catch(() => {});
    const { n, some, lo, size } = json.trees;
    file("dots", "arboles.bin", { n, drawn: phone ? some : n }).then(({ dots, parts }) => {
      if (closed) return;
      const q = new THREE.InterleavedBuffer(new Uint16Array(dots), 4),
        o = cloud(new THREE.InterleavedBufferAttribute(q, 3, 0, true), new THREE.InterleavedBufferAttribute(q, 1, 3), parts, grove({ sun, time, unit: U.unit, share: phone ? 1.6 : 1 }), [4 / size, 0]);
      o.position.set(...lo);
      o.scale.setScalar(size);
      return later(o, (o) => (trees = o));
    }).catch(() => {});
    ask("plants", {
      field: { field: json.garden.field, dots: phone ? 0.5 : 1 },
      plots: json.plots.map((plot) => ({ ...plot, dots: phone ? 0.42 : 1, far: plot.id === "apiario" ? 8 : 0 })),
      avenue: { trees: json.avenue, dots: phone ? 0.34 : 1 },
    }).then(async (grown) => {
      if (closed) return;
      const look = (share, room) => grove({ sun, time, unit: U.unit, share, room }),
        dots = look(phone ? 1 : 0.7);
      await later(cloud(grown.avenue.position, grown.avenue.seed, grown.avenue.parts, look(phone ? 1.9 : 1.45), [4, 0]), (o) => (avenue = o));
      await later(cloud(grown.field.position, grown.field.seed, grown.field.parts, dots, [4, 0]), (o) => (field = o));
      for (const { id, z, position, seed, parts, haze: some } of grown.plots) {
        if (closed) return;
        const room = rooms.find((room) => room.id === id),
          there = { from: { value: room.from }, front: { value: 0 }, foot: { value: z } },
          own = cloud(position, seed, parts, look(phone ? 0.75 : 0.45, there), [4, 0]);
        if (some) await later(cloud(some.position, some.seed, some.parts, dots, [4, 0]), (o) => (haze = o));
        for (const o of own.children) o.onBeforeRender = () => (there.front.value = room.front);
        await later(own, (o) => beds.push({ room, own: o }));
      }
    }).catch(() => {});
  }

  /* The floor: every place where one can stand, with its height and its room. */
  let floor = null;
  file("floor", "suelo.bin", { n: json.floor.n }).then(({ cells, wide, deep, ...rest }) => {
    const { n, x, y, d } = json.floor,
      q = new Uint16Array(cells),
      starts = new Int32Array(rest.starts),
      height = new Float32Array(rest.height);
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
  file("meshes", "sombra.bin", { meshes: json.shade.meshes }).then((files) => {
    if (closed) return;
    const hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }),
      casts = json.shade.meshes.flatMap((mesh, k) =>
        shape(files[k], mesh).map((part) => {
          const o = place(part, hidden, mesh);
          o.castShadow = true;
          root.add(o);
          return o;
        }),
      );
    // The sun stands still and so does the building: its shadows are cast once, and what casts them is not drawn again.
    return chore(() => {
      renderer.shadowMap.needsUpdate = true;
      rehearse(casts);
      for (const o of casts) root.remove(o), o.geometry.dispose();
    });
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
    return file("dots", `nube${k + 1}.bin`, { n: json.cloud.n[k], drawn: json.cloud.n[k] }).then(async ({ dots: bytes, parts }) => {
      if (closed) return;
      const n = json.cloud.n[k],
        dots = new Uint16Array(bytes);
      const g = new THREE.BufferGeometry(),
        { lo, size } = json.cloud,
        points = new THREE.Group();
      g.setAttribute("q", new THREE.BufferAttribute(dots, 4, true));
      // What rises from them goes up to some twenty metres.
      const spread = (v, j) => v * size + lo[j];
      for (const part of bunches(g, parts.map((p) => ({ ...p, lo: p.lo.map(spread), hi: p.hi.map(spread) })), [3, 24])) {
        const { center } = part.boundingSphere;
        center.set(center.x, center.z, -center.y);
        points.add(new THREE.Points(part, mistLook));
      }
      mist.add(points);
      mistLook.uniforms.share.value = k ? 1 : 1.35;
      if (!k) {
        // The glints, on some of its points.
        const many = phone ? 260 : 520,
          foot = new Float32Array(many * 3),
          seed = new Float32Array(many),
          q = dots;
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
        quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
        const glints = new THREE.Mesh(quad, glintLook);
        glints.frustumCulled = false;
        mist.add(glints);
        await Promise.all([ready(mist, mist, veil), ready(paper, paper, null)]);
      }
    });
  }
  let more = !phone; // the second half of the cloud, if this machine is up to it
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ depthTest: false, uniforms: U, defines: { STEPS: phone ? 9 : 20 }, vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: READING }),
  );
  const paper = new THREE.Scene().add(screen),
    flat = new THREE.Camera();

  // It is drawn on a sheet of its own size, and from there onto the screen.
  const sheet = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }),
    print = new THREE.Mesh(
      screen.geometry,
      new THREE.ShaderMaterial({ depthTest: false, uniforms: { sheet: { value: sheet.texture }, grid: U.grid, full: { value: new THREE.Vector2() } }, vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: PRINT }),
    ),
    press_ = new THREE.Scene().add(print);
  print.frustumCulled = false;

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
  // It begins up in the air, and comes down before the gate: seen from the front, whole up to its top.
  const AIR = json.floor.start[3],
    slim = wrap.clientWidth < wrap.clientHeight,
    gate = rooms.find((room) => room.id === "sur");
  if (slim) gate.arrive[3] = gate.arrive[5]; // where there is no room for what is beside it
  const START = gate.arrive;
  const me = { fly: 0, land: 0, born: 0, seen: 0, room: -1, x: START[0], y: START[1], z: START[2], yaw: AIR, tilt: 0, vx: 0, vy: 0, spin: 0, dolly: 0, far: 0, ex: rooms.find((r) => r.id === "sur").ex, l: 0, day: 0, open: 0, time: 0, hurry: false };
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
    quality = 1, // so many times the pixels there are to begin with
    lens = 55,
    slow = 0,
    fine = 0,
    empty = false, // nothing solid has been drawn
    gauged = 0, // what a picture of the first room takes, in thousandths of a second
    begun = false; // the points are there

  const pixels = phone ? 0.75e6 : 1.5e6,
    LEAST = phone ? 0.5 : 0.7; // it never gets coarser than this
  function resize() {
    const w = wrap.clientWidth || innerWidth,
      h = wrap.clientHeight || innerHeight;
    slow = 0;
    // The screen, as fine as it is; and what is drawn, as fine as this machine can.
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt((phone ? 2e6 : 8e6) / (w * h))));
    renderer.setSize(w, h, false);
    renderer.getDrawingBufferSize(print.material.uniforms.full.value);
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt((pixels * quality) / (w * h))),
      s = new THREE.Vector2(Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio)));
    target.setSize(s.x, s.y);
    sheet.setSize(s.x, s.y);
    empty = false;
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
    wanted.clear();
    for (const k of rooms[i].next) if (!rooms[k].asked) wanted.add(k);
    onwards();
    name_(rooms[i].name || "Espacios", rooms[i].id);
  }
  /** To another place without walking there: what was here comes undone, one crosses the points and it is read on arrival. */
  function travel(x, y, z, yaw, tilt = 0) {
    if (!floor || flight || (me.fly < 1 && !aloft)) return;
    const k = floor.near(x, y, z, 1.5, 0.8);
    if (k < 0) return;
    const to = floor.middle(k);
    if (aloft) {
      aloft = false;
      wrap.classList.remove("is-aloft");
      me.hurry = true;
      landing = { room: floor.room(k), from: [me.x, me.y, me.z, me.yaw], to, yaw, tilt, start: me.fly };
      if (me.room >= 0) me.room = -1;
      return load(landing.room);
    }
    const      far = Math.hypot(to[0] - me.x, to[1] - me.y, to[2] - me.z);
    route = null;
    mark(-1);
    me.vx = me.vy = me.spin = me.dolly = 0;
    flight = { t: 0, time: clamp(1 + far * 0.022, 1.2, 2.6), up: far > 12 ? Math.min(9, far * 0.14) : 0, from: [me.x, me.y, me.z, me.yaw, me.tilt], to, yaw, tilt, room: floor.room(k) };
    into(flight.room, to);
  }
  /** Up to where the whole monastery is seen; and from there, down again. */
  function soar() {
    if (me.fly < 1 || flight) return;
    aloft = [me.x, me.y, me.z, me.yaw, me.tilt];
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
    const { from, to, yaw, tilt, up, room } = flight;
    flight.t += dt / flight.time;
    if (!rooms[room].group) flight.t = Math.min(flight.t, 0.8); // it waits until there is somewhere to arrive
    const e = smoothstep(flight.t, 0, 1);
    me.x = lerp(from[0], to[0], e);
    me.y = lerp(from[1], to[1], e);
    me.z = lerp(from[2], to[2], e) + up * Math.sin(Math.PI * e);
    me.yaw = from[3] + around(yaw - from[3]) * e;
    me.tilt = lerp(from[4], tilt, e);
    me.given = !!tilt;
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
    if (me.born < 1) me.born = Math.min(1, me.born + dt / 2.2);
    else me.seen += dt;
    const start = landing ? rooms[landing.room] : rooms.find((r) => r.id === "sur");
    if (aloft) {
      // Up, turning to the side one saw it from first; there it stays until one goes somewhere.
      if (me.fly > 0) me.yaw += around(AIR - me.yaw) * (1 - Math.exp(-1.8 * dt));
      me.tilt *= Math.exp(-3 * dt);
      me.fly = Math.max(0, me.fly - dt / (DESCENT * 0.55));
      if (me.fly < 0.9) me.room = -1;
    } else if (me.fly < 1) {
      // It stays up there until it has been seen whole and there is somewhere to
      // arrive; then it comes down by itself. From then on, a press makes haste.
      const there = start.group && floor && gauged;
      if (landing || (there && me.seen > (me.hurry ? 0.4 : LOOKED))) me.fly += (dt / DESCENT) * (me.hurry ? 2.2 : 1);
      if (!there) me.fly = Math.min(me.fly, 0.8);
      if (me.fly > 0.84 && me.room < 0) (me.ground = me.z), into(rooms.indexOf(start));
      if (landing) {
        const { from, to, yaw, tilt, start: low } = landing,
          e = smoothstep(me.fly, low, 1);
        for (const [i, k] of ["x", "y", "z"].entries()) me[k] = lerp(from[i], to[i], e);
        me.yaw = from[3] + around(yaw - from[3]) * e;
        me.tilt = tilt * e;
        me.given = !!tilt;
        me.ground = to[2];
      } else {
        // Round to the front of the gate as it comes down.
        const e = smoothstep(me.fly, 0, 1);
        me.yaw = AIR + around(START[3] - AIR) * e;
        me.tilt = START[4] * e;
        me.given = true;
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
      // It was given to look up at the gate; on the way in, the eyes come down by themselves.
      if (went > 0.001 && me.given) me.tilt *= Math.exp(-0.45 * dt);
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
    if (rails?.rooms.some((room) => room.front)) rails.advance(dt, rails.rooms.includes(rooms[me.room]) ? me : null);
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
    if (rails) rails.group.visible = rails.rooms.some((room) => room.group?.visible);
    const slots = slot;
    for (; slot < SLOTS; slot++) U.front.value[slot] = 0;
    home.value.set(...(rooms[me.room]?.id === "apiario" ? [75, 47, 100, 63] : [1, 0, 0, 0]));
    indoors.value = rooms[me.room]?.open ? 0 : 1;
    if (within) within.visible = !!rooms[me.room]?.open && rooms.every((room) => room.open || !room.front);
    for (const { room, own } of beds) own.visible = room.front > 0;
    if (field) field.visible = rooms.some((room) => room.front > 0 && ["sur", "norte", "apiario"].includes(room.id));
    if (haze) haze.visible = rooms.some((room) => room.front > 0 && room.open && room.id !== "mirador");
    if (avenue) avenue.visible = rooms.some((room) => room.front > 0 && (room.id === "sur" || room.id === "mirador"));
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
    // Where nothing is solid there is nothing to draw but the points.
    if (slots || !empty) {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    }
    empty = !slots;
    renderer.setRenderTarget(veil);
    renderer.render(mist, camera);
    renderer.setRenderTarget(sheet);
    renderer.render(paper, flat);
    renderer.setRenderTarget(null);
    renderer.render(press_, flat);
  }
  function tick(now) {
    if (closed) return;
    frame = requestAnimationFrame(tick);
    const dt = Math.min((now - (last || now - 16)) / 1000, 0.05);
    // How sharp it is was settled from the air. Only if it cannot keep up at all, for a
    // good while, does it give a little: first the finer points, then the pixels.
    slow = lerp(slow, now - last > (quality > 1 ? 24 : 42) && now - last < 400 ? 1 : 0, 0.01);
    if (slow > 0.75 && me.fly === 1 && quality > LEAST) {
      const finer = mist.children[2];
      if (quality <= 1 && finer?.visible) finer.visible = false;
      else (quality = Math.max(quality > 1 ? 1 : LEAST, quality * 0.8)), resize();
      slow = 0;
    }
    meter?.(now - last);
    if (more && me.fly === 1 && (fine += slow < 0.05 ? dt : -dt) > 5) (more = false), rise(1).catch(() => {});
    last = now;
    chores.shift()?.();
    if (begun) advance(dt), draw();
    if (leaving && (me.open < 0.03 || !begun)) finish();
  }

  /** Only with ?debug: how it is going, to read it on the machine itself. */
  let meter = null;
  if (new URLSearchParams(location.search).has("debug")) {
    const box = document.createElement("output"),
      times = [];
    box.className = "walk-meter";
    wrap.append(box);
    const info = renderer.getContext().getExtension("WEBGL_debug_renderer_info"),
      card = info ? renderer.getContext().getParameter(info.UNMASKED_RENDERER_WEBGL) : "";
    let told = 0,
      worst = 0;
    meter = (ms) => {
      if (!(ms > 0 && ms < 1e4)) return;
      times.push(ms);
      worst = Math.max(worst, ms);
      if ((told += ms) < 500) return;
      told = 0;
      const lately = times.splice(0),
        mean = lately.reduce((a, b) => a + b) / lately.length,
        s = U.grid.value,
        { x, y } = print.material.uniforms.full.value;
      box.textContent = [
        `${Math.round(1000 / mean)} fps · peor ${Math.round(Math.max(...lately))} ms · peor de todos ${Math.round(worst)} ms`,
        `${s.x}×${s.y} en ${x}×${y} · nitidez ${Math.round((s.x / x) * 100)} % · prueba ${Math.round(gauged)} ms`,
        `${rooms[me.room]?.id ?? "aire"} · ${rooms.filter((r) => r.group).length} salas · ${chores.length} en cola`,
        card,
      ].join("\n");
    };
  }
  /**
   * How sharp the pictures can be on this machine: draws the first room as it will be
   * seen, while one is still in the air, and waits for it. Settled once, and kept.
   */
  function gauge() {
    const gl = renderer.getContext(),
      pixel = new Uint8Array(4),
      room = rooms.find((r) => r.id === "sur"),
      front = room.front;
    let best = Infinity;
    const look = () => {
      if (closed || me.fly > 0) return;
      const kept = { ...me };
      Object.assign(me, { fly: 1, open: 1, born: 1, x: START[0], y: START[1], z: START[2], ground: START[2], yaw: START[3], tilt: START[4], room: rooms.indexOf(room) });
      room.front = room.whole;
      const from = performance.now();
      draw();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      best = Math.min(best, performance.now() - from);
      room.front = front;
      Object.assign(me, { ground: undefined }, kept);
      draw(); // what is seen is still the view from the air
    };
    const decide = () => {
      gauged = best;
      // A sixtieth of a second, with some to spare: there are rooms that take longer than this one.
      quality = clamp(11 / best, LEAST, phone ? 1.6 : 4);
      if (Math.abs(quality - 1) > 0.05) resize();
    };
    // The first one warms up; a slow machine is not asked too often. Before any other chore.
    chores.unshift(look, look, () => best < 60 && look(), decide);
  }

  /** An impatient press comes down sooner, but never before there has been something to see. */
  const hasten = () => void (me.hurry ||= me.born === 1);

  /* Hands. */
  const listen = new AbortController(),
    on = (target_, type, act, options) => target_.addEventListener(type, act, { signal: listen.signal, ...options });
  on(wrap, "wheel", (event) => {
    if (list.contains(event.target)) return; // it scrolls
    event.preventDefault();
    const by = event.deltaMode ? event.deltaY * 32 : event.deltaY;
    if (me.fly < 1) return hasten();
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
  list.insertAdjacentHTML("beforeend", '<li class="walk-exit"><button type="button" value="salir">Salir</button></li>');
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
    if (id === "salir") leave();
    else if (id === "aire") soar();
    else if (id) travel(...rooms.find((room) => room.id === id).arrive);
  });

  let over = 0;
  on(canvas, "pointerdown", (event) => {
    if (!list.hidden) return unfold(false);
    canvas.focus({ preventScroll: true });
    if (!still()) return hasten();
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
      me.given = false;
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
    if (me.fly < 1) hasten();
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
    for (const room of rooms) for (const t of room.images ?? []) t.dispose();
    for (const o of masters) o.geometry.dispose(), o.material.dispose();
    scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose?.();
      o.dispose?.();
    });
    screen.geometry.dispose();
    screen.material.dispose();
    target.dispose();
    veil.dispose();
    sheet.dispose();
    print.material.dispose();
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

  const behind = [...document.body.children].filter((other) => !other.inert);
  for (const other of behind) other.inert = true;
  document.body.append(wrap);
  document.documentElement.classList.add("is-walking");
  resize();
  canvas.focus({ preventScroll: true });
  // First the points it is seen in from the air, and nothing is counted until they are there; then the ground.
  rise(0)
    .catch(() => {})
    .then(() => {
      if (closed) return;
      begun = true;
      last = 0;
      wrap.classList.add("is-in");
      load(rooms.findIndex((r) => r.id === "sur"));
    });
  frame = requestAnimationFrame(tick);
  if (new URLSearchParams(location.search).has("debug")) window.__walk = { THREE, scene, root, sky, lamp, daylight, indoors, mist, me, rooms, into, step, advance, draw, load, leave, U, renderer, camera, canvas, resize, keys, ring, travel, soar, unfold, get aloft() { return aloft; }, get garden() { return beds.length === json.plots.length && trees; }, get flight() { return flight; }, get floor() { return floor; }, get gauged() { return gauged; }, get route() { return route; }, get rails() { return rails; }, goto: (way) => (route = way) };
  return left;
}
